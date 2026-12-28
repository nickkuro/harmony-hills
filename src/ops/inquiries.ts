import { EmbedBuilder, type Client, type GuildTextBasedChannel } from "discord.js";
import * as store from "../db/store.js";
import * as partners from "../db/partnerStore.js";
import * as inquiries from "../db/inquiryStore.js";
import { INQUIRY_STATUS_META, type Inquiry, type InquiryStatus } from "../db/inquiryStore.js";
import type { PartnerOrder } from "../db/partnerStore.js";
import { logAction } from "../audit.js";
import { formatMoney } from "../treasury.js";
import { postOrder } from "./partners.js";
import { env } from "../config.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * A business asking for something the catalogue doesn't carry.
 *
 * Asked on their portal, as the character that orders for them. Staff look
 * into it and answer on the dashboard, and where it can be had they turn it
 * into an order at a price they set: it goes on the business's portal like
 * any other order, to pay through the same link. Posted to the orders channel
 * beside the orders, and kept up to date.
 */

/** How many unsettled requests one business can have at once. */
export const MAX_OPEN_PER_PARTNER = 10;

const clean = (value: string | null | undefined, max: number): string | null => {
  const text = (value ?? "").replace(/\r\n/g, "\n").trim();
  return text ? text.slice(0, max) : null;
};

/** The business this character orders for, if they may ask on its behalf. */
function partnerFor(guildId: string, characterId: number): partners.Partner | null {
  const member = partners.membershipOf(guildId, characterId);
  const partner = member ? partners.getPartner(member.partnerId) : null;
  return partner && partner.removedAt === null ? partner : null;
}

export async function ask(
  client: Client,
  guildId: string,
  character: { id: number; name: string },
  input: { item: string; quantity: string; neededBy: string; notes: string },
): Promise<OpResult<Inquiry>> {
  const partner = partnerFor(guildId, character.id);
  if (!partner) return fail("This character doesn't order for any of our partners.");
  if (!partner.active) return fail(`Orders for ${partner.name} are paused at the moment. Get in touch with us.`);
  const item = clean(input.item, 200);
  if (!item) return fail("Say what you're after.");
  const open = inquiries.listInquiries(guildId, { partnerId: partner.id, open: true }, MAX_OPEN_PER_PARTNER + 1);
  if (open.length >= MAX_OPEN_PER_PARTNER) {
    return fail(`${partner.name} has ${open.length} requests waiting already. Once we've answered one you can ask another.`);
  }
  const inquiry = inquiries.createInquiry({
    guildId,
    partnerId: partner.id,
    characterId: character.id,
    characterName: character.name,
    item,
    quantity: clean(input.quantity, 80),
    neededBy: clean(input.neededBy, 60),
    notes: clean(input.notes, 1000),
  });
  logAction(client, {
    guildId,
    actorId: client.user?.id ?? "website",
    action: "orders.inquiry",
    summary: `${character.name} asked for "${item}" for ${partner.name} (request #${inquiry.id})`,
    level: "important",
  });
  await postInquiry(client, inquiry);
  return ok(inquiry, [`Request #${inquiry.id} is in. We'll look into it and answer here.`]);
}

/** The business's own withdrawal, until it's settled. */
export async function withdraw(client: Client, guildId: string, characterId: number, inquiryId: number): Promise<OpResult<Inquiry>> {
  const inquiry = inquiries.getInquiry(inquiryId);
  const partner = partnerFor(guildId, characterId);
  if (!inquiry || inquiry.guildId !== guildId || !partner || partner.id !== inquiry.partnerId) {
    return fail("That request isn't one of yours.");
  }
  if (!INQUIRY_STATUS_META[inquiry.status].open) return fail("That request is settled already.");
  const updated = inquiries.updateInquiry(inquiry.id, { status: "withdrawn" })!;
  logAction(client, {
    guildId,
    actorId: client.user?.id ?? "website",
    action: "orders.inquiry_withdrawn",
    summary: `${inquiry.characterName} withdrew request #${inquiry.id}`,
    level: "minor",
  });
  await postInquiry(client, updated);
  return ok(updated, [`Request #${inquiry.id} is withdrawn.`]);
}

/** Staff answering: a status, and a reply the business reads on its portal. */
export async function answer(
  client: Client,
  actorId: string,
  guildId: string,
  inquiryId: number,
  input: { status: InquiryStatus; reply: string },
): Promise<OpResult<Inquiry>> {
  const inquiry = inquiries.getInquiry(inquiryId);
  if (!inquiry || inquiry.guildId !== guildId) return fail("That request doesn't exist any more.");
  if (input.status === "ordered" && inquiry.orderId === null) {
    return fail("Use **Make it an order** to turn it into an order, so it has a price.");
  }
  if (input.status === "withdrawn" && inquiry.status !== "withdrawn") return fail("Only the business can withdraw a request.");
  const reply = clean(input.reply, 1000);
  const changes: string[] = [];
  if (input.status !== inquiry.status) changes.push(`Status → ${INQUIRY_STATUS_META[input.status].label}`);
  if (reply !== inquiry.staffReply) changes.push(reply ? "Reply updated" : "Reply cleared");
  if (changes.length === 0) return fail("Nothing there was any different, so nothing was changed.");
  const updated = inquiries.updateInquiry(inquiry.id, { status: input.status, staffReply: reply, handledBy: actorId })!;
  logAction(client, {
    guildId,
    actorId,
    action: "orders.inquiry_answer",
    summary: `Request #${inquiry.id}: ${changes.join(", ")}`,
    level: "minor",
  });
  await postInquiry(client, updated);
  return ok(updated, changes);
}

/**
 * Turns a request into an order for the business: the thing, how many, and
 * the price each, so it has a total to pay. The order goes on their portal,
 * accepted, with a payment link to come from the order's own page.
 */
export async function makeOrder(
  client: Client,
  actorId: string,
  guildId: string,
  inquiryId: number,
  input: { name: string; unit: string; quantity: string; priceEach: string; note: string },
): Promise<OpResult<PartnerOrder>> {
  const inquiry = inquiries.getInquiry(inquiryId);
  if (!inquiry || inquiry.guildId !== guildId) return fail("That request doesn't exist any more.");
  if (inquiry.orderId !== null) return fail(`It's order #${inquiry.orderId} already.`);
  if (inquiry.status === "withdrawn") return fail("The business withdrew that request.");
  const partner = partners.getPartner(inquiry.partnerId);
  if (!partner || partner.removedAt !== null) return fail("That business isn't on the list any more.");

  const name = (clean(input.name, 80) ?? inquiry.item.slice(0, 80)).replace(/\s+/g, " ");
  const unit = clean(input.unit, 40) ?? "each";
  const quantity = Number(input.quantity.trim());
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) return fail("How many has to be a whole number, 1 or more.");
  const priceText = input.priceEach.replace(/[$,\s]/g, "");
  const priceEach = Number(priceText);
  if (priceText === "" || !Number.isInteger(priceEach) || priceEach < 0 || priceEach > 100_000_000) {
    return fail("The price each has to be a whole number of dollars.");
  }
  const note = clean(input.note, 1000);

  const created = partners.createOrder({
    guildId,
    partnerId: partner.id,
    characterId: inquiry.characterId,
    characterName: inquiry.characterName,
    neededBy: inquiry.neededBy,
    delivery: partner.defaultDelivery,
    notes: `From request #${inquiry.id}: ${inquiry.item}`.slice(0, 1000),
    lines: [{ itemId: null, name, unit, quantity, priceEach }],
  });
  const order = partners.updateOrder(created.id, {
    status: "accepted",
    quoteTotal: quantity * priceEach,
    staffNote: note,
    handledBy: actorId,
  })!;
  const updated = inquiries.updateInquiry(inquiry.id, {
    status: "ordered",
    orderId: order.id,
    staffReply: note ?? `We can get it: order #${order.id}, ${formatMoney(quantity * priceEach)}.`,
    handledBy: actorId,
  })!;
  logAction(client, {
    guildId,
    actorId,
    action: "orders.inquiry_ordered",
    summary: `Request #${inquiry.id} became order #${order.id} for ${partner.name}: ${quantity} × ${name} at ${formatMoney(priceEach)}`,
    level: "important",
  });
  await postOrder(client, order);
  await postInquiry(client, updated);
  return ok(order, [
    `Made order #${order.id} for ${partner.name}: ${formatMoney(quantity * priceEach)}. Make its payment link from the order when you're ready.`,
  ]);
}

// --- The Discord post ----------------------------------------------------------------

export function buildInquiryEmbed(inquiry: Inquiry, partner: partners.Partner | null): EmbedBuilder {
  const meta = INQUIRY_STATUS_META[inquiry.status];
  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Request #${inquiry.id} — ${partner?.name ?? "A partner"}`)
    .setColor(meta.colour)
    .setDescription(inquiry.item.slice(0, 1000))
    .addFields(
      { name: "Status", value: meta.label, inline: true },
      { name: "Asked by", value: inquiry.characterName, inline: true },
    )
    .setTimestamp(inquiry.createdAt);
  if (inquiry.quantity) embed.addFields({ name: "How much", value: inquiry.quantity, inline: true });
  if (inquiry.neededBy) embed.addFields({ name: "Needed by", value: inquiry.neededBy, inline: true });
  if (inquiry.notes) embed.addFields({ name: "Their notes", value: inquiry.notes.slice(0, 1000) });
  if (inquiry.staffReply) embed.addFields({ name: "Our answer", value: inquiry.staffReply.slice(0, 1000) });
  if (inquiry.orderId !== null) embed.addFields({ name: "Order", value: `#${inquiry.orderId}`, inline: true });
  if (env.web) embed.setURL(`${env.web.publicUrl}/orders/requests/${inquiry.id}`);
  return embed;
}

/** Posts a new request, or brings its post up to date. Never throws. */
export async function postInquiry(client: Client, inquiry: Inquiry): Promise<void> {
  try {
    const embed = buildInquiryEmbed(inquiry, partners.getPartner(inquiry.partnerId));
    if (inquiry.channelId && inquiry.messageId) {
      const channel = await client.channels.fetch(inquiry.channelId).catch(() => null);
      if (channel && channel.isTextBased()) {
        const message = await channel.messages.fetch(inquiry.messageId).catch(() => null);
        if (message) {
          await message.edit({ embeds: [embed], allowedMentions: { parse: [] } });
          return;
        }
      }
    }
    const channelId = store.getConfig(inquiry.guildId).ordersChannelId;
    if (!channelId) return;
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;
    const message = await (channel as GuildTextBasedChannel).send({ embeds: [embed], allowedMentions: { parse: [] } });
    inquiries.updateInquiry(inquiry.id, { channelId: channel.id, messageId: message.id });
  } catch (error) {
    console.error("[orders] couldn't post a request", error);
  }
}
