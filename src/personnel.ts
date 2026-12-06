import {
  ChannelType,
  ContainerBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type Client,
  type ForumChannel,
  type GuildMember,
  type TextChannel,
} from "discord.js";
import * as store from "./db/store.js";
import { trackLabel } from "./tracks.js";
import { calculateAge, parseDate } from "./dates.js";
import { env } from "./config.js";
import { linkForRecord } from "./characters.js";
import { renderTemplate, sanitiseThreadName } from "./naming.js";
import {
  EMPLOYMENT_STATUS_META,
  hasOocInfo,
  type ApplicationRow,
  type GuildConfig,
  type OocInfo,
  type PersonnelEventRow,
} from "./types.js";

/**
 * The personnel record filed when someone is taken on.
 *
 * It is a live document rather than a snapshot — the routing number arrives
 * after acceptance, so the record is posted immediately and edited in place
 * once the new hire supplies it.
 */

/** Placeholder shown for details that haven't been supplied yet. */
const PENDING = "*pending*";

/**
 * Builds the record as a Components V2 container.
 *
 * V2 replaced the embed so the record can carry proper headings, separators and
 * a clearly-fenced OOC block, none of which an embed's field grid does well. A
 * message must be created with the `IsComponentsV2` flag to use these, which is
 * why records filed by an older build need `/personnel rebuild-records`.
 */
export function buildPersonnelContainer(
  config: GuildConfig,
  application: ApplicationRow,
  answers: Map<string, string>,
  member: GuildMember | null,
): ContainerBuilder {
  const get = (key: string): string => answers.get(key)?.trim() || "—";

  const title = get("title");
  const firstName = get("first_name");
  const surname = get("surname");
  const fullName = [firstName, surname].filter(Boolean).join(" ");
  const position = answers.get("position");

  const dob = answers.get("dob");
  const parsedDob = dob ? parseDate(dob) : null;
  const age = parsedDob ? `${calculateAge(parsedDob)}` : "—";

  const hiredAt = Math.floor((application.submittedAt ?? Date.now()) / 1000);

  const employment = EMPLOYMENT_STATUS_META[application.employmentStatus];
  const currentPosition =
    application.currentPosition ?? position ?? trackLabel(application.track);

  const heading = [
    `**Position:** ${currentPosition}`,
    ...(application.alsoPosition ? [`**Also works as:** ${application.alsoPosition}`] : []),
    `**Type:** ${trackLabel(application.track)}`,
    `**Standing:** ${employment.emoji} ${employment.label}`,
  ];

  /*
   * Whether a GTA:W character stands behind this file, and nothing more.
   *
   * The dashboard says which account, to the people who may see that. This is
   * a forum post: it is read by whoever can open the channel, it stays there,
   * and it names a person outside the fiction if it says any more than yes.
   * Yes is also all this reader needs — it answers "is this file real" without
   * answering "who is behind it".
   *
   * Left off entirely where GTA:W sign-in is not on, rather than reported as a
   * no. Nobody has linked anything, so a row of red crosses down every record
   * would be describing a setting rather than the people.
   */
  if (env.gtaw) {
    heading.push(
      `**GTA:World:** ${
        linkForRecord(application.guildId, application).linked
          ? "✅ Linked"
          : "⚠️ Not linked"
      }`,
    );
  }

  if (employment.former && application.employmentEndedAt) {
    heading.push(
      `**Left:** <t:${Math.floor(application.employmentEndedAt / 1000)}:D>`,
    );
  }

  const container = new ContainerBuilder().setAccentColor(employment.color);

  const nameLine = `# ${employment.former ? "🗄️ " : ""}${title !== "—" ? `${title} ` : ""}${fullName || "Unnamed"}`;

  // The avatar sits beside the heading rather than as a thumbnail, which is
  // the whole reason for using a section here.
  if (member) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [nameLine, ...heading].join("\n"),
          ),
        )
        .setThumbnailAccessory(
          new ThumbnailBuilder().setURL(member.displayAvatarURL({ size: 128 })),
        ),
    );
  } else {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent([nameLine, ...heading].join("\n")),
    );
  }

  container.addSeparatorComponents(
    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
  );

  // Sections are merged into single text displays rather than one apiece.
  // A container is capped at ten children, and `###` headings inside one
  // display look identical while leaving room to add a block later.
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [
        "### Identity",
        `**Title:** ${title}`,
        `**Forename:** ${firstName}`,
        `**Surname:** ${surname}`,
        `**Date of Birth:** ${get("dob")} (age ${age})`,
        `**Gender:** ${get("gender")}`,
        `**Race:** ${get("race")}`,
        "",
        "### Contact",
        `**Address:** ${get("address")}`,
        `**City:** ${get("city")}`,
        `**State:** ${get("state")}`,
        `**Phone:** ${get("phone")}`,
        "",
        "### Employment",
        `**Routing Number:** ${application.routingNumber ?? PENDING}`,
        `**Member:** ${member ? `<@${member.id}>` : `<@${application.userId}>`}`,
        `**Application:** #${application.sequence}`,
        `**Taken on:** <t:${hiredAt}:D>`,
        `**Background consent:** ${
          application.consentUrl
            ? `[on file](${application.consentUrl})`
            : answers.get("consent_signature")
              ? `signed by ${answers.get("consent_signature")}`
              : "—"
        }`,
      ].join("\n"),
    ),
  );

  const history = formatHistory(store.getPersonnelEvents(application.id));
  if (history) {
    container.addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
    );
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`### Service history\n${history}`),
    );
  }

  // Fenced in (( )) and kept last, so nothing above it can be mistaken for
  // something the character would know.
  container.addSeparatorComponents(
    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large),
  );
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [
        oocBlock(application.oocInfo),
        "",
        `-# ${config.organisationName} • Personnel record • updated <t:${Math.floor(Date.now() / 1000)}:R>`,
      ].join("\n"),
    ),
  );

  return container;
}

/** The out-of-character block. Always present, so a gap is visibly a gap. */
function oocBlock(info: OocInfo): string {
  if (!hasOocInfo(info)) {
    return [
      "### (( Out of character ))",
      "*(( Nothing recorded. Add it with `/personnel ooc`. ))*",
    ].join("\n");
  }

  return [
    "### (( Out of character ))",
    `(( **GTA:W forums:** ${info.forumName ?? "—"} ))`,
    `(( **Discord:** ${info.discordName ?? "—"} ))`,
    `(( **Timezone:** ${info.timezone ?? "—"} ))`,
  ].join("\n");
}

/**
 * The service history, newest last, trimmed to fit an embed field. Older
 * entries are dropped rather than the newest, since recent changes matter most.
 */
function formatHistory(events: PersonnelEventRow[]): string | null {
  if (events.length === 0) return null;

  const lines = events.map((event) => {
    const when = `<t:${Math.floor(event.createdAt / 1000)}:d>`;
    const by = `<@${event.actorId}>`;
    const note = event.note ? ` — *${event.note}*` : "";

    switch (event.type) {
      case "hired":
        return `${when} · **Taken on** as ${event.toValue ?? "—"} by ${by}${note}`;
      case "promoted":
        return `${when} · **Promoted** ${event.fromValue ?? "—"} → **${event.toValue ?? "—"}** by ${by}${note}`;
      case "transferred":
        return `${when} · **Moved** ${event.fromValue ?? "—"} → **${event.toValue ?? "—"}** by ${by}${note}`;
      case "status":
        return `${when} · **${event.toValue ?? "—"}** (was ${event.fromValue ?? "—"}) by ${by}${note}`;
      case "track":
        return `${when} · **Track changed** ${event.fromValue ?? "—"} → **${event.toValue ?? "—"}** by ${by}${note}`;
      case "second_job":
        return event.toValue
          ? `${when} · **Also works as** ${event.toValue} by ${by}${note}`
          : `${when} · **No longer also works as** ${event.fromValue ?? "—"} by ${by}${note}`;
      default:
        return `${when} · ${by}${note || " — *note*"}`;
    }
  });

  let text = lines.join("\n");
  while (text.length > 1024 && lines.length > 1) {
    lines.shift();
    text = `*…earlier entries omitted*\n${lines.join("\n")}`;
  }

  return text.slice(0, 1024);
}

/**
 * Files the personnel record. A forum channel gets a thread per person so the
 * record can be discussed and found later; a text channel gets one message.
 */
export async function filePersonnelRecord(
  client: Client,
  application: ApplicationRow,
): Promise<{ ok: boolean; note: string } | null> {
  const config = store.getConfig(application.guildId);
  if (!config.personnelChannelId) return null;

  try {
    const channel = await client.channels.fetch(config.personnelChannelId);
    if (!channel) {
      return { ok: false, note: "⚠️ The personnel channel no longer exists." };
    }

    const guild = await client.guilds.fetch(application.guildId);
    const member = await guild.members
      .fetch(application.userId)
      .catch(() => null);
    const answers = store.getAnswerMap(application.id);
    const container = buildPersonnelContainer(config, application, answers, member);

    if (channel.type === ChannelType.GuildForum) {
      const name = sanitiseThreadName(
        renderTemplate(config.personnelTitleTemplate, {
          application,
          answers,
          username: member?.user.username ?? "member",
          displayName: member?.displayName ?? "Member",
        }),
        `Personnel record #${application.sequence}`,
      );

      const thread = await (channel as ForumChannel).threads.create({
        name,
        message: {
          components: [container],
          flags: MessageFlags.IsComponentsV2,
        },
        reason: `Personnel record for application #${application.sequence}`,
      });

      const starter = await thread.fetchStarterMessage().catch(() => null);
      store.updateApplication(application.id, {
        personnelThreadId: thread.id,
        personnelMessageId: starter?.id ?? null,
      });

      return { ok: true, note: `✅ Personnel record filed in <#${thread.id}>` };
    }

    if (channel.isTextBased() && !channel.isDMBased()) {
      const message = await (channel as TextChannel).send({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
      store.updateApplication(application.id, {
        personnelThreadId: null,
        personnelMessageId: message.id,
      });
      return {
        ok: true,
        note: `✅ Personnel record filed in <#${channel.id}>`,
      };
    }

    return {
      ok: false,
      note: "⚠️ The personnel channel must be a forum or a text channel.",
    };
  } catch (error) {
    console.error("[personnel] failed to file record", error);
    return {
      ok: false,
      note: "⚠️ Couldn't file the personnel record. Check I can post in that channel.",
    };
  }
}

/** How long to wait for a rename before replying anyway. */
const RENAME_TIMEOUT_MS = 5_000;

export type RenameResult =
  | { changed: false }
  | { changed: true; name: string }
  | { changed: true; name: string; queued: true }
  | { failed: true };

/**
 * Brings the personnel thread's title back in line with its template.
 *
 * Rather than looking for a `{position}` token, the template is simply
 * re-rendered and compared: if the title doesn't actually change — because the
 * template has no position token in it — nothing is renamed. That covers name
 * corrections too, without special-casing each token.
 *
 * Discord allows only two thread renames per ten minutes, and discord.js waits
 * out that limit rather than failing. The wait is capped here so a rapid second
 * promotion can't leave the command hanging; the rename still lands afterwards.
 */
export async function syncPersonnelThreadName(
  client: Client,
  application: ApplicationRow,
): Promise<RenameResult> {
  if (!application.personnelThreadId) return { changed: false };

  try {
    const thread = await client.channels.fetch(application.personnelThreadId);
    if (!thread || !thread.isThread()) return { changed: false };

    const config = store.getConfig(application.guildId);
    const guild = await client.guilds.fetch(application.guildId);
    const member = await guild.members
      .fetch(application.userId)
      .catch(() => null);
    const answers = store.getAnswerMap(application.id);

    const desired = sanitiseThreadName(
      renderTemplate(config.personnelTitleTemplate, {
        application,
        answers,
        username: member?.user.username ?? "member",
        displayName: member?.displayName ?? "Member",
      }),
      `Personnel record #${application.sequence}`,
    );

    if (desired === thread.name) return { changed: false };

    const rename = thread.setName(desired, "Position changed");
    const timedOut = Symbol("timeout");
    const outcome = await Promise.race([
      rename.then(() => "done" as const),
      new Promise<typeof timedOut>((resolve) =>
        setTimeout(() => resolve(timedOut), RENAME_TIMEOUT_MS),
      ),
    ]);

    // Don't let a rejection after the race resolves become an unhandled error.
    void rename.catch((error: unknown) => {
      console.error("[personnel] thread rename failed", error);
    });

    return outcome === timedOut
      ? { changed: true, name: desired, queued: true }
      : { changed: true, name: desired };
  } catch (error) {
    console.error("[personnel] failed to rename personnel thread", error);
    return { failed: true };
  }
}

/** Rewrites an existing personnel record, e.g. once routing details arrive. */
export async function updatePersonnelRecord(
  client: Client,
  application: ApplicationRow,
): Promise<boolean> {
  if (!application.personnelMessageId) return false;

  const config = store.getConfig(application.guildId);
  const channelId = application.personnelThreadId ?? config.personnelChannelId;
  if (!channelId) return false;

  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return false;

    const message = await channel.messages.fetch(application.personnelMessageId);
    const guild = await client.guilds.fetch(application.guildId);
    const member = await guild.members
      .fetch(application.userId)
      .catch(() => null);

    const container = buildPersonnelContainer(
      config,
      application,
      store.getAnswerMap(application.id),
      member,
    );

    // Clearing embeds is what lets a record filed before Components V2 pick up
    // the flag on edit; a message can gain it but never lose it.
    await message.edit({
      components: [container],
      embeds: [],
      content: null,
      flags: MessageFlags.IsComponentsV2,
    });
    return true;
  } catch (error) {
    console.error("[personnel] failed to update record", error);
    return false;
  }
}
