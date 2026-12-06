import { EmbedBuilder, type Client, type GuildTextBasedChannel } from "discord.js";
import * as store from "../db/store.js";
import * as pantry from "../db/pantryStore.js";
import * as partners from "../db/partnerStore.js";
import {
  REFILL_LEVEL_META,
  REFILL_STATUS_META,
  isRefillLevel,
  type PantryInterest,
  type PantryRefill,
  type RefillStatus,
} from "../db/pantryStore.js";
import { logAction } from "../audit.js";
import { env } from "../config.js";
import { labelled } from "../cannedReplies.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Pantry refills: a pantry partner's pantry is running low, and they ask us
 * to top it up from the website's portal.
 *
 * Whoever runs the pantry asks: the character who registered it, somebody
 * whose GTA:World account is linked to the Discord account that did, or a
 * character who orders for the portal partner staff tied it to. Each one is
 * posted to the pantry channel and handled on the pantry's dashboard page,
 * and they're told how it's going on the portal and, where there's a Discord
 * account, by DM. One at a time per pantry, so a second click doesn't send a
 * second van.
 */

/** Who's asking, as the portal knows them. */
export interface RefillAsker {
  characterId: number;
  characterName: string;
  /** The Discord account their GTA:World account is linked to, if any. */
  userId: string | null;
  /** The portal partner they order for, if any. */
  partnerId: number | null;
}

/** A website character, as somebody who might ask for refills. */
export function askerFor(guildId: string, character: { id: number; name: string }, userId: string | null): RefillAsker {
  return {
    characterId: character.id,
    characterName: character.name,
    userId,
    partnerId: partners.membershipOf(guildId, character.id)?.partnerId ?? null,
  };
}

/** The pantries somebody on the portal may ask refills for. */
export function pantriesFor(guildId: string, who: RefillAsker): PantryInterest[] {
  return pantry.pantriesRunBy(guildId, who);
}

export async function requestRefill(
  client: Client,
  guildId: string,
  who: RefillAsker,
  input: { pantryId: number; level: string; needs: string; notes: string },
): Promise<OpResult<PantryRefill>> {
  const interest = pantriesFor(guildId, who).find((one) => one.id === input.pantryId);
  if (!interest) return fail("That isn't a pantry you can ask refills for.");
  if (!isRefillLevel(input.level)) return fail("Say how full it is: running low, or empty.");

  const needs = input.needs.trim().replace(/\s+/g, " ");
  const notes = input.notes.trim();
  if (needs.length > 300) return fail("Keep what's running out under 300 characters.");
  if (notes.length > 500) return fail("Keep anything else under 500 characters.");

  const open = pantry.openRefillFor(interest.id);
  if (open) {
    return fail(
      `There's already a refill asked for ${interest.business} (#${open.id}), and it's ${REFILL_STATUS_META[open.status].label.toLowerCase()}. You'll see how it's going here.`,
    );
  }

  const refill = pantry.createRefill({
    guildId,
    pantryId: interest.id,
    characterId: who.characterId,
    characterName: who.characterName,
    userId: who.userId,
    level: input.level,
    needs: needs || null,
    notes: notes || null,
  });

  logAction(client, {
    guildId,
    actorId: who.userId ?? client.user?.id ?? "website",
    action: "pantry.refill.request",
    summary: `${who.characterName} asked for ${interest.business}'s pantry to be refilled (${REFILL_LEVEL_META[refill.level].label.toLowerCase()})`,
    level: "important",
    target: `Refill #${refill.id}`,
    targetUserId: who.userId,
    details: [
      { name: "Pantry", value: `${interest.business} (#${interest.id})` },
      { name: "How full", value: REFILL_LEVEL_META[refill.level].label },
      ...(refill.needs ? [{ name: "Running out", value: refill.needs }] : []),
    ],
  });
  await postRefill(client, refill, interest);

  return ok(refill, [
    `Thank you! We've got your refill for ${interest.business} (#${refill.id}), and we'll arrange a delivery with you.`,
  ]);
}

/** Them taking it back, before anybody has planned it. */
export async function cancelRefill(
  client: Client,
  guildId: string,
  who: RefillAsker,
  refillId: number,
): Promise<OpResult<PantryRefill>> {
  const refill = pantry.getRefill(refillId);
  const interest = refill ? pantriesFor(guildId, who).find((one) => one.id === refill.pantryId) : undefined;
  if (!refill || refill.guildId !== guildId || !interest) return fail("That refill isn't one of yours.");
  if (refill.status !== "requested") {
    return fail(
      refill.status === "planned"
        ? "That one's already planned. Get in touch with us if you no longer need it."
        : `That one's already ${REFILL_STATUS_META[refill.status].label.toLowerCase()}.`,
    );
  }

  const cancelled = pantry.updateRefill(refill.id, { status: "cancelled" })!;
  logAction(client, {
    guildId,
    actorId: who.userId ?? client.user?.id ?? "website",
    action: "pantry.refill.cancel",
    summary: `${who.characterName} cancelled the refill for ${interest.business}`,
    level: "minor",
    target: `Refill #${refill.id}`,
    targetUserId: who.userId,
  });
  await postRefill(client, cancelled, interest);
  return ok(cancelled, [`Cancelled the refill for ${interest.business}.`]);
}

/** Staff moving one along: planned, done, or cancelled, with a note they're shown. */
export async function setRefillStatus(
  client: Client,
  actorId: string,
  refill: PantryRefill,
  input: { status: RefillStatus; note: string | null },
): Promise<OpResult<PantryRefill>> {
  const note = input.note?.trim().slice(0, 500) || null;
  if (input.status === refill.status && note === refill.staffNote) {
    return fail("Nothing there was any different.");
  }
  const interest = pantry.getInterest(refill.pantryId);
  if (!interest) return fail("That pantry has been removed.");

  const updated = pantry.updateRefill(refill.id, { status: input.status, staffNote: note, handledBy: actorId })!;
  const meta = REFILL_STATUS_META[updated.status];

  logAction(client, {
    guildId: refill.guildId,
    actorId,
    action: "pantry.refill.status",
    summary: `Refill for ${interest.business} marked ${meta.label}`,
    level: updated.status === "done" ? "important" : "minor",
    target: `Refill #${refill.id}`,
    targetUserId: refill.userId,
    details: [
      { name: "From", value: REFILL_STATUS_META[refill.status].label },
      { name: "To", value: meta.label },
      ...(note ? [{ name: "Note", value: note }] : []),
    ],
  });
  await postRefill(client, updated, interest);

  // Told of a new note as well as a new status: "Saturday at three" matters.
  const told = await tellThem(client, updated, interest);
  return ok(updated, [
    `${meta.emoji} The refill for ${interest.business} is now **${meta.label}**.`,
    told ? "They've been told by DM, and on the portal." : "They'll see it on the portal.",
  ]);
}

/**
 * Ties a pantry to a portal partner, so the characters who order for it can
 * ask for refills: for one added by hand, say, with nobody's account on it.
 */
export function setPantryPartner(
  client: Client,
  actorId: string,
  interest: PantryInterest,
  raw: string,
): OpResult<PantryInterest> {
  const partnerId = raw.trim() ? Number(raw) : null;
  let partner: partners.Partner | null = null;
  if (partnerId !== null) {
    partner = Number.isInteger(partnerId) ? partners.getPartner(partnerId) : null;
    if (!partner || partner.guildId !== interest.guildId || partner.removedAt !== null) return fail("Pick a partner.");
  }
  if (partnerId === interest.partnerId) return fail("Nothing there was any different.");

  const updated = pantry.updateInterest(interest.id, { partnerId })!;
  logAction(client, {
    guildId: interest.guildId,
    actorId,
    action: "pantry.partner",
    summary: partner
      ? `Let ${partner.name}'s characters ask for ${interest.business}'s refills on the portal`
      : `Untied ${interest.business}'s pantry from its portal partner`,
    level: "minor",
    target: `Pantry #${interest.id}`,
  });
  return ok(updated, [
    partner
      ? `Anybody who orders for **${partner.name}** on the portal can now ask for refills here.`
      : "No portal partner now. Whoever registered it can still ask.",
  ]);
}

export function buildRefillEmbed(refill: PantryRefill, interest: PantryInterest): EmbedBuilder {
  const meta = REFILL_STATUS_META[refill.status];
  const level = REFILL_LEVEL_META[refill.level];
  const lines = [`**How full:** ${level.emoji} ${level.label}`];
  if (refill.needs) lines.push(labelled("**Running out:**", refill.needs));
  if (refill.notes) lines.push(labelled("**Anything else:**", refill.notes));
  if (interest.listingAddress) lines.push(`**Where:** ${interest.listingAddress}`);
  lines.push(`**Asked by:** ${refill.characterName}${refill.userId ? ` (<@${refill.userId}>)` : ""}`);
  if (refill.staffNote) lines.push("", labelled("**Our note to them:**", refill.staffNote));
  const embed = new EmbedBuilder()
    .setTitle(`🥫 Refill: ${interest.business || "a pantry"}`)
    .setDescription(lines.join("\n").slice(0, 4000))
    .setColor(meta.colour)
    .setFooter({ text: `Refill #${refill.id} · ${meta.emoji} ${meta.label} · Pantry #${interest.id}` })
    .setTimestamp(refill.createdAt);
  if (env.web) embed.setURL(`${env.web.publicUrl}/pantry/${interest.id}#refill-${refill.id}`);
  return embed;
}

/** Posts it to the pantry channel, or brings the post up to date. */
async function postRefill(client: Client, refill: PantryRefill, interest: PantryInterest): Promise<void> {
  try {
    const embed = buildRefillEmbed(refill, interest);
    if (refill.channelId && refill.messageId) {
      const channel = await client.channels.fetch(refill.channelId).catch(() => null);
      if (channel && channel.isTextBased()) {
        const message = await channel.messages.fetch(refill.messageId).catch(() => null);
        if (message) {
          await message.edit({ embeds: [embed], allowedMentions: { parse: [] } });
          return;
        }
      }
    }
    // Only a new one is posted fresh; one whose post has gone isn't brought back.
    if (refill.status !== "requested") return;
    const channelId = store.getConfig(refill.guildId).pantryChannelId;
    if (!channelId) return;
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;
    const message = await (channel as GuildTextBasedChannel).send({ embeds: [embed], allowedMentions: { parse: [] } });
    pantry.updateRefill(refill.id, { channelId: channel.id, messageId: message.id });
  } catch (error) {
    console.error("[pantry] couldn't post a refill for staff", error);
  }
}

async function tellThem(client: Client, refill: PantryRefill, interest: PantryInterest): Promise<boolean> {
  if (!refill.userId) return false;
  const meta = REFILL_STATUS_META[refill.status];
  const config = store.getConfig(refill.guildId);
  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Pantry refill: ${meta.label}`)
    .setDescription(
      [
        `For ${interest.business}: ${meta.theirNote}`,
        refill.staffNote ? `\n${labelled("**From us:**", refill.staffNote)}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .setColor(meta.colour)
    .setFooter({ text: config.organisationName });
  if (env.web) embed.setURL(`${env.web.publicUrl}/portal#refill-${refill.id}`);
  const user = await client.users.fetch(refill.userId).catch(() => null);
  if (!user) return false;
  return user
    .send({ embeds: [embed] })
    .then(() => true)
    .catch(() => false);
}
