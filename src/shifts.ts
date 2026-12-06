import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type ButtonInteraction,
  type Client,
  type GuildMember,
  type GuildTextBasedChannel,
  type StringSelectMenuInteraction,
} from "discord.js";
import * as store from "./db/store.js";
import { mentionRoles, type Feature, type Permission } from "./permissions.js";
import {
  identitiesFor,
  soleIdentity,
  OWN_IDENTITY,
  type Identity,
} from "./agencies.js";
import { discordTime, formatDuration } from "./shiftTime.js";
import {
  RSVP_META,
  SHIFT_KIND_META,
  EMPLOYMENT_STATUS_META,
  type GuildConfig,
  type ShiftKind,
  type RsvpResponse,
  type ShiftRow,
  publicStart,
} from "./types.js";

export const RSVP_PREFIX = "app:rsvp";
/** Follow-up select shown when somebody holds more than one hat. */
export const RSVP_AS_PREFIX = "app:rsvpas";
/** Select value standing for our own staff, since an agency name is a string. */
const OWN_VALUE = "__own__";
export const ATTENDANCE_PREFIX = "app:attend";

const CANCELLED_COLOUR = 0x6b7280;
const STARTED_COLOUR = 0x3b82f6;
const COMPLETED_COLOUR = 0x22c55e;

/**
 * Which config each kind reads, and which permission governs it.
 *
 * A table of accessors rather than a chain of ternaries: a new kind fails to
 * compile until it is given a row here, instead of quietly inheriting the
 * shift channel and posting a board meeting to the yard.
 */
const KIND_CONFIG: Record<
  ShiftKind,
  {
    channelId: (config: GuildConfig) => string | null;
    pingRoleIds: (config: GuildConfig) => string[];
    defaultMinutes: (config: GuildConfig) => number;
    feature: Feature;
  }
> = {
  shift: {
    channelId: (config) => config.shiftChannelId,
    pingRoleIds: (config) => config.shiftPingRoleIds,
    defaultMinutes: (config) => config.defaultShiftMinutes,
    feature: "shifts",
  },
  meeting: {
    channelId: (config) => config.meetingChannelId,
    pingRoleIds: (config) => config.meetingPingRoleIds,
    defaultMinutes: (config) => config.defaultMeetingMinutes,
    feature: "meetings",
  },
  event: {
    channelId: (config) => config.eventChannelId,
    pingRoleIds: (config) => config.eventPingRoleIds,
    defaultMinutes: (config) => config.defaultEventMinutes,
    feature: "events",
  },
};

/**
 * Roles to ping for one shift, meeting or event.
 *
 * A custom role set on it wins. Failing that, one for certain positions pings
 * those positions' own roles (and nobody, where they have none), since pinging
 * the whole meeting list for a meeting only Human Resources may attend would
 * summon everybody to something they can't sign up to. Otherwise, each kind
 * summons its usual group.
 */
export function pingRolesFor(config: GuildConfig, shift: ShiftRow): string[] {
  if (shift.pingRoleIds.length > 0) return shift.pingRoleIds;
  if (shift.positions.length > 0) {
    return [...new Set(shift.positions.flatMap((name) => config.positionRoleIds[name] ?? []))];
  }
  return KIND_CONFIG[shift.kind].pingRoleIds(config);
}

/**
 * Whether somebody may sign up: anybody, unless it's for certain positions,
 * when it's their holders (as a position or second job, on any current
 * record of theirs) and whoever posted it.
 */
export function maySignUp(shift: ShiftRow, userId: string): boolean {
  if (shift.positions.length === 0 || userId === shift.createdBy) return true;
  return store
    .getPersonnelRecordsForUser(shift.guildId, userId)
    .filter((record) => !EMPLOYMENT_STATUS_META[record.employmentStatus].former)
    .some(
      (record) =>
        (record.currentPosition !== null && shift.positions.includes(record.currentPosition)) ||
        (record.alsoPosition !== null && shift.positions.includes(record.alsoPosition)),
    );
}

/** The configured channel for this kind. */
export function channelFor(config: GuildConfig, kind: ShiftKind): string | null {
  return KIND_CONFIG[kind].channelId(config);
}

/** Default length for this kind, when none is given. */
export function defaultMinutesFor(config: GuildConfig, kind: ShiftKind): number {
  return KIND_CONFIG[kind].defaultMinutes(config);
}

/**
 * The permission that governs one kind.
 *
 * Reached from the attendance button as well as the commands, and the three
 * kinds sit behind three different permissions — so this must follow the row's
 * kind rather than assuming shifts.
 */
export function featureFor(kind: ShiftKind): Feature {
  return KIND_CONFIG[kind].feature;
}

/**
 * What a shift, meeting or event subcommand needs.
 *
 * Closing sign-ups, recording who came and writing minutes are Record
 * attendance; totals are reading; everything else changes the schedule.
 */
export function accessForSubcommand(kind: ShiftKind, subcommand: string): Permission {
  const feature = featureFor(kind);
  if (["conclude", "attendance", "minutes"].includes(subcommand)) return `${feature}.attendance`;
  if (subcommand === "totals") return `${feature}.view`;
  return `${feature}.schedule`;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function buildShiftEmbed(shift: ShiftRow): EmbedBuilder {
  const rsvps = store.getRsvps(shift.id);
  const endsAt = shift.startsAt + shift.durationMinutes * 60_000;
  const started = Date.now() >= shift.startsAt;

  const badge =
    shift.state === "cancelled"
      ? "🚫 "
      : shift.state === "completed"
        ? "✅ "
        : `${SHIFT_KIND_META[shift.kind].emoji} `;

  const embed = new EmbedBuilder()
    .setTitle(`${badge}${shift.title}`)
    .setColor(
      shift.state === "cancelled"
        ? CANCELLED_COLOUR
        : shift.state === "completed"
          ? COMPLETED_COLOUR
          : started
            ? STARTED_COLOUR
            : SHIFT_KIND_META[shift.kind].color,
    )
    .setFooter({ text: `${SHIFT_KIND_META[shift.kind].label} #${shift.id}` });

  // An event whose workers come first says both: workers read this post, and
  // need to know when the public arrive too.
  const details =
    shift.publicStartsAt !== null
      ? [
          `**Workers arrive:** ${discordTime(shift.startsAt)} (${discordTime(shift.startsAt, "R")})`,
          `**Public arrive:** ${discordTime(shift.publicStartsAt, "t")}`,
          `**Until:** ${discordTime(endsAt, "t")} · ${formatDuration(shift.durationMinutes)} for workers`,
        ]
      : [
          `**When:** ${discordTime(shift.startsAt)} (${discordTime(shift.startsAt, "R")})`,
          `**Until:** ${discordTime(endsAt, "t")} · ${formatDuration(shift.durationMinutes)}`,
        ];
  if (shift.location) details.push(`**Where:** ${shift.location}`);
  if (shift.positions.length > 0) details.push(`**For:** ${shift.positions.join(", ")}`);
  details.push(`**Posted by:** <@${shift.createdBy}>`);

  /*
   * Said on the post, not only on the dashboard.
   *
   * Whoever is deciding whether to sign up is reading this and nothing else,
   * and "this one is paid on top of your weekly ceiling" is the single most
   * relevant fact about it to them.
   */
  if (shift.capExempt) {
    details.push(
      "**Pay:** outside the usual cap, by the board — this one is paid on top of your ceiling.",
    );
  }

  if (shift.state === "cancelled") {
    details.unshift(
      `### This ${SHIFT_KIND_META[shift.kind].label.toLowerCase()} has been cancelled.`,
    );
  } else if (shift.state === "completed") {
    details.unshift(
      `### This ${SHIFT_KIND_META[shift.kind].label.toLowerCase()} has concluded.`,
    );
  }

  embed.setDescription(
    [shift.description, details.join("\n")].filter(Boolean).join("\n\n"),
  );

  // One field per response so the head-count is readable at a glance.
  for (const response of ["attending", "maybe", "declined"] as RsvpResponse[]) {
    const meta = RSVP_META[response];
    const people = rsvps.filter((rsvp) => rsvp.response === response);
    const names = people.map((rsvp) => `<@${rsvp.userId}>`).join(" ");

    embed.addFields({
      name: `${meta.emoji} ${meta.label} — ${people.length}`,
      value: names.length > 1024 ? `${people.length} people` : names || "—",
      inline: true,
    });
  }

  return embed;
}

export function buildShiftComponents(
  shift: ShiftRow,
): ActionRowBuilder<ButtonBuilder>[] {
  // Nothing to press on a cancelled one: it isn't happening, so there is no
  // attendance to record either.
  if (shift.state === "cancelled") return [];

  const rsvpRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    ...(["attending", "maybe", "declined"] as RsvpResponse[]).map((response) =>
      new ButtonBuilder()
        .setCustomId(`${RSVP_PREFIX}:${shift.id}:${response}`)
        .setLabel(RSVP_META[response].label)
        .setEmoji(RSVP_META[response].emoji)
        .setStyle(
          response === "attending"
            ? ButtonStyle.Success
            : response === "maybe"
              ? ButtonStyle.Secondary
              : ButtonStyle.Danger,
        ),
    ),
  );

  const staffRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    attendanceButton(shift),
  );

  // Concluded: sign-ups are closed, but attendance is the whole point of
  // having concluded it, so that button stays.
  return shift.state === "completed" ? [staffRow] : [rsvpRow, staffRow];
}

/** The staff button that opens the roster picker. */
function attendanceButton(shift: ShiftRow): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId(`${ATTENDANCE_PREFIX}:${shift.id}`)
    .setLabel("Record attendance")
    .setEmoji("🗒️")
    .setStyle(ButtonStyle.Primary);
}

/**
 * Asks the person who posted it to record who turned up.
 *
 * Sent to the channel rather than by DM on purpose: the picker this button
 * opens calls `interaction.inCachedGuild()`, so the same button pressed in a
 * DM would do nothing at all. Replying to the original post keeps it attached
 * to what it's about, and `failIfNotExists: false` means a deleted post
 * downgrades this to a plain message instead of throwing.
 */
export async function postAttendancePrompt(
  client: Client,
  shift: ShiftRow,
): Promise<boolean> {
  if (!shift.channelId) return false;

  const meta = SHIFT_KIND_META[shift.kind];

  try {
    const channel = await client.channels.fetch(shift.channelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return false;

    await (channel as GuildTextBasedChannel).send({
      content: [
        `<@${shift.createdBy}>, **${shift.title}** is done.`,
        `Record who turned up and it'll be credited towards their hours. Everyone selected is marked present with ${formatDuration(shift.durationMinutes)} credited; anyone who signed up but isn't selected is a no-show.`,
      ].join("\n"),
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(attendanceButton(shift)),
      ],
      allowedMentions: { users: [shift.createdBy] },
      ...(shift.messageId
        ? { reply: { messageReference: shift.messageId, failIfNotExists: false } }
        : {}),
    });

    return true;
  } catch (error) {
    console.error(`[${meta.label.toLowerCase()}] failed to post attendance prompt`, error);
    return false;
  }
}

/**
 * Re-renders the shift post after an RSVP or a change. Whether it could, so
 * a change made on purpose can say when the post didn't follow.
 *
 * Edited by its id rather than fetched first: editing the bot's own message
 * needs only that it wrote it, where fetching it needs Read Message History
 * too, which a channel set up just for posting often doesn't give. Without
 * this a moved event kept showing its old time, while the sign-up buttons,
 * which answer the press in place, went on working.
 */
export async function refreshShiftPost(
  client: Client,
  shift: ShiftRow,
): Promise<boolean> {
  if (!shift.channelId || !shift.messageId) return true;

  try {
    const channel = await client.channels.fetch(shift.channelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return false;

    await channel.messages.edit(shift.messageId, {
      embeds: [buildShiftEmbed(shift)],
      components: buildShiftComponents(shift),
    });
    return true;
  } catch (error) {
    console.error("[shifts] failed to refresh post", error);
    return false;
  }
}

/**
 * Re-renders the post of every shift still to come or under way, at start-up,
 * so a change to how a post is drawn reaches the ones already up. One at a
 * time: a queue of edits is no hurry, and Discord's rate limit is easier on
 * a line than a crowd.
 */
export async function refreshLiveShiftPosts(client: Client): Promise<number> {
  const live = store.getLiveShiftPosts(Date.now() - LIVE_AFTER_END_MS);
  for (const shift of live) await refreshShiftPost(client, shift);
  return live.length;
}

/** How long after a shift ends its post still counts as live: a day, for attendance. */
const LIVE_AFTER_END_MS = 24 * 60 * 60 * 1000;

/** Posts a newly created shift and stores where it landed. */
export async function publishShift(
  client: Client,
  shift: ShiftRow,
  channelId: string,
): Promise<ShiftRow> {
  const config = store.getConfig(shift.guildId);
  const channel = await client.channels.fetch(channelId);

  // isTextBased() already excludes forums — a forum's posts live in its threads.
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    throw new Error("Shifts must be posted to a normal text channel.");
  }

  const roles = pingRolesFor(config, shift);
  const message = await (channel as GuildTextBasedChannel).send({
    content:
      roles.length > 0
        ? `${mentionRoles(roles)}: a ${SHIFT_KIND_META[shift.kind].label.toLowerCase()} has been scheduled.`
        : undefined,
    embeds: [buildShiftEmbed(shift)],
    components: buildShiftComponents(shift),
    allowedMentions: { roles },
  });

  return store.updateShift(shift.id, {
    channelId: channel.id,
    messageId: message.id,
  })!;
}

// ---------------------------------------------------------------------------
// RSVPs
// ---------------------------------------------------------------------------

export async function handleRsvp(
  interaction: ButtonInteraction,
  shiftId: number,
  response: string,
): Promise<void> {
  const shift = store.getShift(shiftId);

  // Concluded counts as closed too. The buttons come off the post, but a
  // client holding a stale copy can still send the press.
  if (!shift || shift.state === "cancelled" || shift.state === "completed") {
    await interaction.reply({
      content: "That is no longer open for sign-ups.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!isRsvpResponse(response)) {
    await interaction.reply({
      content: "Unknown response.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!maySignUp(shift, interaction.user.id)) {
    await interaction.reply({
      content: `This ${SHIFT_KIND_META[shift.kind].label.toLowerCase()} is for **${shift.positions.join(", ")}** only, so the buttons are theirs to answer.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const existing = store
    .getRsvps(shift.id)
    .find((rsvp) => rsvp.userId === interaction.user.id);

  // Pressing the same button again withdraws the response.
  const withdrawing = existing?.response === response;

  if (withdrawing) {
    store.clearRsvp(shift.id, interaction.user.id);
  } else {
    /*
     * One account can play several characters, and which one turned up decides
     * whether the work is ours to pay for. Somebody with more than one hat is
     * asked; everybody else is recorded without a question they have only one
     * answer to.
     */
    const config = store.getConfig(shift.guildId);
    const member = interaction.member as GuildMember | null;

    const identities = member
      ? identitiesFor(member, config, shift.guildId)
      : [OWN_IDENTITY];
    const sole = soleIdentity(identities);

    if (!sole) {
      await askWhichIdentity(interaction, shift, response, identities);
      return;
    }

    // An existing sign-up keeps the hat it was made in: they are changing their
    // answer, not who they are.
    store.setRsvp(
      shift.id,
      interaction.user.id,
      response,
      existing?.asAgency ?? sole.agency,
    );
  }

  await interaction.deferUpdate();
  await refreshShiftPost(interaction.client, shift);

  const meta = RSVP_META[response];
  await interaction
    .followUp({
      content: withdrawing
        ? `Removed your **${meta.label}** for **${shift.title}**.`
        : `You're down as ${meta.emoji} **${meta.label}** for **${shift.title}**, ${discordTime(shift.startsAt, "R")}.` +
          (meta.remind ? "\n(( You'll get a reminder before it starts. ))" : ""),
      flags: MessageFlags.Ephemeral,
    })
    .catch(() => undefined);
}

function isRsvpResponse(value: string): value is RsvpResponse {
  return value === "attending" || value === "maybe" || value === "declined";
}

// ---------------------------------------------------------------------------
// Reminders
// ---------------------------------------------------------------------------

/** How far ahead the sweep looks for shifts needing a reminder. */
const REMINDER_HORIZON_MS = 25 * 60 * 60 * 1000;

/**
 * Fires any reminder whose offset has been reached and not yet sent.
 *
 * Offsets already sent are stored on the shift, so a restart can't repeat a
 * reminder and a bot that was down through one still sends it late rather than
 * skipping it silently.
 */
/**
 * Asks which character is signing up.
 *
 * A select rather than buttons: the list is as long as however many partner
 * organisations exist, and a row of buttons would need rebuilding each time one
 * is added.
 */
async function askWhichIdentity(
  interaction: ButtonInteraction,
  shift: ShiftRow,
  response: RsvpResponse,
  identities: Identity[],
): Promise<void> {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${RSVP_AS_PREFIX}:${shift.id}:${response}`)
    .setPlaceholder("Which of you is coming?")
    .addOptions(
      identities.map((identity) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(identity.label)
          .setDescription(
            identity.agency === null
              ? "Counts towards your hours and your pay"
              : `On behalf of ${identity.agency}, so not on our payroll`,
          )
          .setValue(identity.agency ?? OWN_VALUE),
      ),
    );

  await interaction.reply({
    content: `You hold more than one hat, so which one is coming to **${shift.title}**?`,
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

/** Records the sign-up once they have said which character it is. */
export async function handleRsvpIdentity(
  interaction: StringSelectMenuInteraction,
  shiftId: number,
  response: string,
): Promise<void> {
  const shift = store.getShift(shiftId);

  if (!shift || shift.state === "cancelled" || shift.state === "completed") {
    await interaction.update({
      content: "That is no longer open for sign-ups.",
      components: [],
    });
    return;
  }

  if (!isRsvpResponse(response)) {
    await interaction.update({ content: "Unknown response.", components: [] });
    return;
  }

  const chosen = interaction.values[0] ?? OWN_VALUE;
  const asAgency = chosen === OWN_VALUE ? null : chosen;

  store.setRsvp(shift.id, interaction.user.id, response, asAgency);
  await refreshShiftPost(interaction.client, shift);

  const meta = RSVP_META[response];

  await interaction.update({
    content: [
      `You're down as ${meta.emoji} **${meta.label}** for **${shift.title}**, ${discordTime(shift.startsAt, "R")}.`,
      asAgency === null
        ? "Recorded as one of ours, so it counts towards your hours."
        : `Recorded on behalf of **${asAgency}**, so it won't touch our payroll.`,
      meta.remind ? "(( You'll get a reminder before it starts. ))" : "",
    ]
      .filter(Boolean)
      .join("\n"),
    components: [],
  });
}

export async function sweepShiftReminders(client: Client): Promise<void> {
  await sweepPublicReminders(client);
  for (const shift of store.getShiftsNeedingReminders(REMINDER_HORIZON_MS)) {
    const config = store.getConfig(shift.guildId);
    const offsets = [...config.shiftReminderOffsets].sort((a, b) => b - a);

    const due = offsets.filter(
      (offset) =>
        !shift.remindersSent.includes(offset) &&
        Date.now() >= shift.startsAt - offset * 60_000,
    );

    if (due.length === 0) continue;

    // Only the most urgent outstanding reminder is actually sent; the rest are
    // marked done so a late start-up doesn't fire three pings at once.
    const toSend = Math.min(...due);
    await sendReminder(client, shift, toSend, config);

    store.updateShift(shift.id, {
      remindersSent: [...new Set([...shift.remindersSent, ...due])],
    });
  }
}

/**
 * Reminders for the public, for an event where they arrive after the workers:
 * from their own time, to those who pressed Interested and aren't working it
 * (who have the workers' reminders). Same offsets, kept apart so neither set
 * stops the other.
 */
async function sweepPublicReminders(client: Client): Promise<void> {
  for (const shift of store.getEventsNeedingPublicReminders(REMINDER_HORIZON_MS)) {
    const at = publicStart(shift);
    const config = store.getConfig(shift.guildId);
    const offsets = [...config.shiftReminderOffsets].sort((a, b) => b - a);
    const due = offsets.filter((offset) => !shift.publicRemindersSent.includes(offset) && Date.now() >= at - offset * 60_000);
    if (due.length === 0) continue;

    const toSend = Math.min(...due);
    const working = new Set(
      store
        .getRsvps(shift.id)
        .filter((rsvp) => RSVP_META[rsvp.response].remind)
        .map((rsvp) => rsvp.userId),
    );
    const embed = new EmbedBuilder()
      .setTitle(toSend === 0 ? `${shift.title} is starting now` : `${shift.title} starts in ${formatDuration(toSend)}`)
      .setColor(SHIFT_KIND_META.event.color)
      .setDescription(
        [`${discordTime(at)} · ${discordTime(at, "R")}`, shift.location ? `**Where:** ${shift.location}` : ""]
          .filter(Boolean)
          .join("\n"),
      )
      .setFooter({ text: `${config.organisationName} • Event #${shift.id}` });
    for (const interest of store.getEventInterest(shift.id)) {
      if (working.has(interest.userId)) continue;
      const user = await client.users.fetch(interest.userId).catch(() => null);
      if (user) await user.send({ embeds: [embed] }).catch(() => undefined);
    }

    store.updateShift(shift.id, { publicRemindersSent: [...new Set([...shift.publicRemindersSent, ...due])] });
  }
}

/**
 * The thread on the post where reminders are sent, opening one if needed.
 *
 * Reminders go in a thread rather than the channel so a busy week doesn't bury
 * the channel under pings: everything about one shift stays under the post it
 * belongs to, and people can talk there without cluttering the yard.
 *
 * Resolved lazily and remembered. Four cases it has to survive, because all
 * four happen in a live server:
 *
 * - **Archived.** Discord archives quiet threads on its own, and posting to an
 *   archived thread fails, so it is un-archived first — the same treatment the
 *   audit log gives its own thread.
 * - **Deleted.** The stored id is cleared and a new thread opened, rather than
 *   every remaining reminder for that shift failing.
 * - **Somebody got there first.** A message carries at most one thread, so an
 *   existing one is adopted instead of throwing.
 * - **Post gone.** Nothing to hang a thread from, so the caller falls back to
 *   the channel. A reminder nobody sees is worse than a reminder in the wrong
 *   place.
 */
async function reminderThread(
  client: Client,
  shift: ShiftRow,
): Promise<GuildTextBasedChannel | null> {
  if (shift.reminderThreadId) {
    const existing = await client.channels
      .fetch(shift.reminderThreadId)
      .catch(() => null);

    if (existing?.isThread()) {
      if (existing.archived) {
        await existing.setArchived(false, "Shift reminder").catch(() => undefined);
      }
      return existing;
    }

    // Gone. Fall through and open a fresh one.
    store.updateShift(shift.id, { reminderThreadId: null });
  }

  if (!shift.channelId || !shift.messageId) return null;

  try {
    const channel = await client.channels.fetch(shift.channelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return null;

    const message = await (channel as GuildTextBasedChannel).messages.fetch(
      shift.messageId,
    );

    /*
     * A message can only carry one thread, and `startThread` throws if it
     * already has one — which it will if a member started talking under the
     * post before the first reminder fired. Adopt theirs rather than failing:
     * a conversation about the shift is exactly where the reminder belongs.
     */
    const existing = message.hasThread ? message.thread : null;
    const thread =
      existing ??
      (await message.startThread({
        // Discord caps a thread name at 100 characters.
        name: `🔔 ${shift.title}`.slice(0, 100),
        autoArchiveDuration: 1440,
        reason: `Reminders for ${SHIFT_KIND_META[shift.kind].label.toLowerCase()} #${shift.id}`,
      }));

    if (thread.archived) {
      await thread.setArchived(false, "Shift reminder").catch(() => undefined);
    }

    store.updateShift(shift.id, { reminderThreadId: thread.id });
    return thread;
  } catch (error) {
    console.error("[shifts] couldn't open the reminder thread", error);
    return null;
  }
}

async function sendReminder(
  client: Client,
  shift: ShiftRow,
  offsetMinutes: number,
  config: GuildConfig,
): Promise<void> {
  const rsvps = store
    .getRsvps(shift.id)
    .filter((rsvp) => RSVP_META[rsvp.response].remind);

  const kindLabel = SHIFT_KIND_META[shift.kind].label.toLowerCase();
  const starting = offsetMinutes === 0;
  const heading = starting
    ? `## 🔔 ${shift.title} is starting now`
    : `## 🔔 ${shift.title} starts in ${formatDuration(offsetMinutes)}`;

  const body = [
    heading,
    starting ? `The ${kindLabel} is beginning.` : "",
    shift.publicStartsAt !== null
      ? `Workers arrive ${discordTime(shift.startsAt)} · ${discordTime(shift.startsAt, "R")}`
      : `${discordTime(shift.startsAt)} · ${discordTime(shift.startsAt, "R")}`,
    shift.publicStartsAt !== null ? `The public arrive ${discordTime(shift.publicStartsAt, "t")}.` : "",
  ].filter(Boolean);
  if (shift.location) body.push(`**Where:** ${shift.location}`);

  /*
   * Into the thread on the post where possible, and only into the channel when
   * there is no post to hang one from.
   *
   * `channelFor` rather than `config.shiftChannelId`: the fallback used to read
   * the shift channel whatever the kind, so a meeting whose own post had gone
   * would have been announced in the yard.
   */
  const thread = await reminderThread(client, shift);
  const fallbackId = shift.channelId ?? channelFor(config, shift.kind);
  const target =
    thread ??
    (fallbackId
      ? await client.channels
          .fetch(fallbackId)
          .then((found) =>
            found?.isTextBased() && !found.isDMBased()
              ? (found as GuildTextBasedChannel)
              : null,
          )
          .catch(() => null)
      : null);

  if (target) {
    try {
      const roles = pingRolesFor(config, shift);
      const attendees = rsvps.map((rsvp) => `<@${rsvp.userId}>`).join(" ");

      await target.send({
        content: [
          roles.length > 0 ? mentionRoles(roles) : "",
          body.join("\n"),
          attendees ? `\n**Signed up:** ${attendees}` : "",
          // Only worth a jump link from the channel. Inside the thread the post
          // is already the thing above it.
          !thread && shift.messageId && shift.channelId
            ? `\nhttps://discord.com/channels/${shift.guildId}/${shift.channelId}/${shift.messageId}`
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
        allowedMentions: {
          roles,
          users: rsvps.map((rsvp) => rsvp.userId).slice(0, 100),
        },
      });
    } catch (error) {
      console.error("[shifts] failed to post reminder", error);
    }
  }

  // Direct messages to everyone coming or maybe.
  const embed = new EmbedBuilder()
    .setTitle(heading.replace("## 🔔 ", ""))
    .setColor(SHIFT_KIND_META[shift.kind].color)
    .setDescription(body.slice(1).join("\n"))
    // Named by its own kind: a meeting reminder that called itself a shift was
    // confusing, and there are three kinds now.
    .setFooter({
      text: `${config.organisationName} • ${SHIFT_KIND_META[shift.kind].label} #${shift.id}`,
    });

  /*
   * Everyone who asked to be told, staff and public alike, and each of them
   * once.
   *
   * A member can perfectly well have pressed Interested on the public post and
   * then signed up on the staff one — they saw the announcement first, like
   * everybody else — and two identical reminders would be the bot's fault, not
   * theirs. The sign-ups come first so the set keeps them where both apply.
   */
  const told = new Set(rsvps.map((rsvp) => rsvp.userId));
  // The public have their own reminders where they arrive at their own time.
  if (shift.publicStartsAt === null) {
    for (const interest of store.getEventInterest(shift.id)) {
      told.add(interest.userId);
    }
  }

  for (const userId of told) {
    const user = await client.users.fetch(userId).catch(() => null);
    if (!user) continue;
    await user.send({ embeds: [embed] }).catch(() => undefined);
  }
}
