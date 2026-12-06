import { EmbedBuilder, type Client, type GuildTextBasedChannel } from "discord.js";
import * as store from "../db/store.js";
import * as pantry from "../db/pantryStore.js";
import {
  PANTRY_SOURCE_META,
  PANTRY_STATUS_META,
  isPantryStatus,
  type PantryInterest,
  type PantryStatus,
} from "../db/pantryStore.js";
import { logAction } from "../audit.js";
import { env } from "../config.js";
import { labelled } from "../cannedReplies.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Pantry partners: a business hosts a food pantry, we deliver the food, and
 * their staff are on hand when we do.
 *
 * Interest comes from the website's Pantry partners page, or from a thread on
 * Discord opened from the application panel, which asks the same questions a
 * message at a time. Either way it lands here, is posted for staff, and is
 * worked on the dashboard.
 */

export interface PantryQuestion {
  key: "name" | "business" | "footTraffic" | "contacts";
  label: string;
  /** As asked in the Discord thread. */
  prompt: string;
  /** Underneath, on the website and in the thread. */
  help: string;
  max: number;
  /** A paragraph box on the website rather than a line. */
  long?: boolean;
  placeholder: string;
}

export const PANTRY_QUESTIONS: PantryQuestion[] = [
  {
    key: "name",
    label: "Name",
    prompt: "What's your name?",
    help: "Who we should ask for.",
    max: 80,
    placeholder: "Firstname Lastname",
  },
  {
    key: "business",
    label: "Business name",
    prompt: "What's the name of your business?",
    help: "Where the pantry would be.",
    max: 100,
    placeholder: "The business's name",
  },
  {
    key: "footTraffic",
    label: "Foot traffic",
    prompt: "How busy is it? Roughly how many people come through in a day or a week?",
    help: "Roughly how many people come through in a day or a week.",
    max: 200,
    placeholder: "About 40 customers a day",
  },
  {
    key: "contacts",
    label: "Manager/Staff contacts",
    prompt: "Who are your manager or staff contacts?",
    help: "Staff or Managers assigned to help us when we deliver food.",
    max: 1000,
    long: true,
    placeholder: "Names, and how to reach them",
  },
];

export type PantryAnswers = Record<PantryQuestion["key"], string>;

/** One answer, tidied, or why not. */
export function checkAnswer(question: PantryQuestion, raw: string): OpResult<string> {
  const value = raw.trim().replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n");
  if (!value) return fail(`${question.label} is needed.`);
  if (value.length > question.max) return fail(`Keep ${question.label.toLowerCase()} under ${question.max} characters.`);
  return ok(value);
}

/** Every answer from the website's form, or the first problem with each. */
export function checkAnswers(raw: Partial<Record<string, string>>): {
  values: Partial<PantryAnswers>;
  errors: Partial<Record<PantryQuestion["key"], string>>;
} {
  const values: Partial<PantryAnswers> = {};
  const errors: Partial<Record<PantryQuestion["key"], string>> = {};
  for (const question of PANTRY_QUESTIONS) {
    const checked = checkAnswer(question, raw[question.key] ?? "");
    if (checked.ok) values[question.key] = checked.value;
    else errors[question.key] = checked.reason;
  }
  return { values, errors };
}

export const CLOSED = "We aren't taking on new pantry partners at the moment. Do check back.";

/** Interest from the website's form. */
export async function submitFromWeb(
  client: Client,
  guildId: string,
  input: {
    gtawId: number;
    characterId: number;
    userId: string | null;
    answers: Partial<Record<string, string>>;
  },
): Promise<OpResult<PantryInterest>> {
  if (store.getConfig(guildId).pantryOpen !== 1) return fail(CLOSED);

  const open = pantry
    .interestsForCharacter(guildId, input.characterId)
    .find((one) => one.status === "new" || one.status === "talking");
  if (open) {
    return fail(`We've already got ${open.business}'s details, and we're on it. You'll see how it's going here.`);
  }

  const { values, errors } = checkAnswers(input.answers);
  const problems = Object.values(errors);
  if (problems.length > 0) return fail(problems[0]!);

  const interest = pantry.createInterest({
    guildId,
    source: "web",
    state: "submitted",
    userId: input.userId,
    gtawId: input.gtawId,
    characterId: input.characterId,
    ...(values as PantryAnswers),
  });
  await announce(client, interest);
  return ok(interest, [
    `Thank you! We've got ${interest.business}'s details, and somebody from the team will be in touch.`,
  ]);
}

/**
 * A pantry partner added by hand on the dashboard: one agreed in person, say,
 * that never filled the form in. Only the business's name is needed; the rest
 * is whatever staff know. Nobody is told, as there's nobody on the other end,
 * but it's posted to the pantry channel like the others, and marked a partner
 * it's on the website's Pantry providers page straight away.
 */
export async function addPantryPartner(
  client: Client,
  actorId: string,
  guildId: string,
  input: { answers: Partial<Record<string, string>>; status: string; address: string; hours: string },
): Promise<OpResult<PantryInterest>> {
  const values: Partial<PantryAnswers> = {};
  for (const question of PANTRY_QUESTIONS) {
    const raw = input.answers[question.key] ?? "";
    if (question.key !== "business" && !raw.trim()) continue;
    const checked = checkAnswer(question, raw);
    if (!checked.ok) return checked;
    values[question.key] = checked.value;
  }
  if (!isPantryStatus(input.status)) return fail("Pick a status.");
  const address = input.address.trim().replace(/\s+/g, " ");
  const hours = input.hours.trim().replace(/\s+/g, " ");
  if (address.length > 200) return fail("Keep where to find it under 200 characters.");
  if (hours.length > 200) return fail("Keep the opening times under 200 characters.");

  const created = pantry.createInterest({ guildId, source: "dashboard", state: "submitted", userId: null, ...values });
  const interest = pantry.updateInterest(created.id, {
    status: input.status,
    handledBy: actorId,
    listingAddress: address || null,
    listingHours: hours || null,
  })!;
  const meta = PANTRY_STATUS_META[interest.status];

  logAction(client, {
    guildId,
    actorId,
    action: "pantry.added",
    summary: `Added ${interest.business} as a pantry partner by hand, marked ${meta.label}`,
    level: "important",
    target: `Pantry #${interest.id}`,
  });
  await postReview(client, interest);

  const notes = [`Added **${interest.business}**, marked ${meta.emoji} **${meta.label}**.`];
  if (interest.status === "accepted") {
    notes.push(
      interest.listingAddress
        ? "It's listed on the website's Pantry providers page."
        : "It's listed on the website's Pantry providers page. Add where to find it under **On the website**, so people can.",
    );
  }
  return ok(interest, notes);
}

/** The Discord thread's answers are all in: send it to staff. */
export async function submitFromDiscord(client: Client, interest: PantryInterest): Promise<PantryInterest> {
  const submitted = pantry.updateInterest(interest.id, { state: "submitted", submittedAt: Date.now() })!;
  await announce(client, submitted);
  return submitted;
}

async function announce(client: Client, interest: PantryInterest): Promise<void> {
  logAction(client, {
    guildId: interest.guildId,
    actorId: interest.userId ?? client.user?.id ?? "website",
    action: "pantry.submitted",
    summary: `${interest.business} registered interest in being a pantry partner${interest.source === "web" ? " on the website" : ""}`,
    level: "important",
    target: `Pantry #${interest.id}`,
    targetUserId: interest.userId,
  });
  await postReview(client, interest);
}

export function buildPantryEmbed(interest: PantryInterest): EmbedBuilder {
  const meta = PANTRY_STATUS_META[interest.status];
  const lines = PANTRY_QUESTIONS.map((question) =>
    labelled(`**${question.label}:**`, interest[question.key] || "—"),
  );
  if (interest.userId) lines.push(`**Discord:** <@${interest.userId}>`);
  if (interest.workspaceId) lines.push(`**Thread:** <#${interest.workspaceId}>`);
  if (interest.staffNote) lines.push("", labelled("**Our note to them:**", interest.staffNote));
  const embed = new EmbedBuilder()
    .setTitle(`🥫 Pantry partner: ${interest.business || "a business"}`)
    .setDescription(lines.join("\n").slice(0, 4000))
    .setColor(meta.colour)
    .setFooter({
      text: `Pantry #${interest.id} · ${meta.emoji} ${meta.label} · from ${PANTRY_SOURCE_META[interest.source].from}`,
    })
    .setTimestamp(interest.submittedAt ?? interest.createdAt);
  if (env.web) embed.setURL(`${env.web.publicUrl}/pantry/${interest.id}`);
  return embed;
}

/** Posts it for staff, or brings the post up to date. */
export async function postReview(client: Client, interest: PantryInterest): Promise<void> {
  try {
    const embed = buildPantryEmbed(interest);
    if (interest.reviewChannelId && interest.reviewMessageId) {
      const channel = await client.channels.fetch(interest.reviewChannelId).catch(() => null);
      if (channel && channel.isTextBased()) {
        const message = await channel.messages.fetch(interest.reviewMessageId).catch(() => null);
        if (message) {
          await message.edit({ embeds: [embed], allowedMentions: { parse: [] } });
          return;
        }
      }
    }
    const channelId = store.getConfig(interest.guildId).pantryChannelId;
    if (!channelId) return;
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;
    const message = await (channel as GuildTextBasedChannel).send({ embeds: [embed], allowedMentions: { parse: [] } });
    pantry.updateInterest(interest.id, { reviewChannelId: channel.id, reviewMessageId: message.id });
  } catch (error) {
    console.error("[pantry] couldn't post for staff", error);
  }
}

/**
 * Staff moving it along. They're told, in their thread and by DM where there's
 * a Discord account, and on the website's page for a website one.
 */
export async function setPantryStatus(
  client: Client,
  actorId: string,
  interest: PantryInterest,
  input: { status: PantryStatus; note: string | null },
): Promise<OpResult<PantryInterest>> {
  const note = input.note?.trim().slice(0, 1000) || null;
  if (input.status === interest.status && note === interest.staffNote) {
    return fail("Nothing there was any different.");
  }

  const updated = pantry.updateInterest(interest.id, {
    status: input.status,
    staffNote: note,
    handledBy: actorId,
  })!;
  const meta = PANTRY_STATUS_META[updated.status];

  logAction(client, {
    guildId: interest.guildId,
    actorId,
    action: "pantry.status",
    summary: `${updated.business} marked ${meta.label}`,
    level: "important",
    target: `Pantry #${updated.id}`,
    targetUserId: updated.userId,
    details: [
      { name: "From", value: PANTRY_STATUS_META[interest.status].label },
      { name: "To", value: meta.label },
      ...(note ? [{ name: "Note", value: note }] : []),
    ],
  });

  await postReview(client, updated);

  const notes = [`${meta.emoji} ${updated.business} is now **${meta.label}**.`];
  if (input.status !== interest.status) {
    const told = await tellThem(client, updated);
    notes.push(
      told
        ? "They've been told."
        : updated.source === "dashboard"
          ? "They were added by hand, so there's nobody here to tell."
          : "They'll see it on the website's Pantry partners page.",
    );
    if (updated.status === "accepted") {
      notes.push(
        updated.listingAddress
          ? "It's listed on the website's Pantry providers page."
          : "It's listed on the website's Pantry providers page. Add where to find it under **On the website**, so people can.",
      );
    } else if (interest.status === "accepted") {
      notes.push("It's off the website's Pantry providers page.");
    }
  }
  return ok(updated, notes);
}

/**
 * Where a pantry is and when it's open, for the website's Pantry providers
 * page. The form businesses fill in doesn't ask, so staff add it, usually
 * once they've agreed the spot.
 */
export function setPantryListing(
  client: Client,
  actorId: string,
  interest: PantryInterest,
  input: { address: string; hours: string },
): OpResult<PantryInterest> {
  const address = input.address.trim().replace(/\s+/g, " ");
  const hours = input.hours.trim().replace(/\s+/g, " ");
  if (address.length > 200) return fail("Keep where to find it under 200 characters.");
  if (hours.length > 200) return fail("Keep the opening times under 200 characters.");
  if ((address || null) === interest.listingAddress && (hours || null) === interest.listingHours) {
    return fail("Nothing there was any different.");
  }

  const updated = pantry.updateInterest(interest.id, { listingAddress: address || null, listingHours: hours || null })!;
  logAction(client, {
    guildId: interest.guildId,
    actorId,
    action: "pantry.listing",
    summary: `Updated where to find ${updated.business}'s pantry on the website`,
    level: "minor",
    target: `Pantry #${updated.id}`,
    details: [
      { name: "Where", value: address || "—" },
      { name: "When", value: hours || "—" },
    ],
  });
  return ok(updated, [
    updated.status === "accepted"
      ? "Saved. The Pantry providers page shows it now."
      : "Saved. It shows on the Pantry providers page once they're marked Partner.",
  ]);
}

/**
 * Takes a pantry partner off the list for good. The business can register
 * again; the staff post is marked removed rather than deleted, so the channel
 * still reads as a record, and the audit log keeps who and when.
 */
export async function removePantryInterest(
  client: Client,
  actorId: string,
  interest: PantryInterest,
): Promise<OpResult<null>> {
  if (interest.reviewChannelId && interest.reviewMessageId) {
    try {
      const channel = await client.channels.fetch(interest.reviewChannelId).catch(() => null);
      if (channel && channel.isTextBased()) {
        const message = await channel.messages.fetch(interest.reviewMessageId).catch(() => null);
        if (message) {
          await message.edit({
            embeds: [
              buildPantryEmbed(interest)
                .setTitle(`🗑️ Removed: ${interest.business || "a business"}`)
                .setColor(0x6b7280),
            ],
            allowedMentions: { parse: [] },
          });
        }
      }
    } catch (error) {
      console.error("[pantry] couldn't mark the staff post removed", error);
    }
  }

  pantry.deleteInterest(interest.id);
  logAction(client, {
    guildId: interest.guildId,
    actorId,
    action: "pantry.remove",
    summary: `Removed ${interest.business} from the pantry partners`,
    level: "important",
    target: `Pantry #${interest.id}`,
    targetUserId: interest.userId,
    danger: true,
  });
  return ok(null, [`Removed **${interest.business}**. They can register again if they want to.`]);
}

async function tellThem(client: Client, interest: PantryInterest): Promise<boolean> {
  const meta = PANTRY_STATUS_META[interest.status];
  const config = store.getConfig(interest.guildId);
  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Pantry partnership: ${meta.label}`)
    .setDescription(
      [
        `About ${interest.business}: ${meta.theirNote}`,
        interest.staffNote ? `\n${labelled("**From us:**", interest.staffNote)}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .setColor(meta.colour)
    .setFooter({ text: config.organisationName });

  let told = false;
  if (interest.workspaceId) {
    const thread = await client.channels.fetch(interest.workspaceId).catch(() => null);
    if (thread && thread.isTextBased() && !thread.isDMBased()) {
      await (thread as GuildTextBasedChannel)
        .send({
          content: interest.userId ? `<@${interest.userId}>` : undefined,
          embeds: [embed],
          allowedMentions: { users: interest.userId ? [interest.userId] : [] },
        })
        .then(() => (told = true))
        .catch(() => undefined);
    }
  }
  if (interest.userId) {
    const user = await client.users.fetch(interest.userId).catch(() => null);
    if (user) await user.send({ embeds: [embed] }).then(() => (told = true)).catch(() => undefined);
  }
  return told;
}
