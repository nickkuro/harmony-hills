import { EmbedBuilder, type Client, type GuildTextBasedChannel } from "discord.js";
import * as store from "../db/store.js";
import * as partners from "../db/partnerStore.js";
import {
  ORDER_STATUS_META,
  estimateOf,
  type CatalogueItem,
  type OrderLine,
  type OrderStatus,
  type Partner,
  type PartnerKind,
  type PartnerOrder,
} from "../db/partnerStore.js";
import { createHash } from "node:crypto";
import * as site from "../db/siteStore.js";
import { MAX_IMAGE_BYTES, sniffImage } from "../public/images.js";
import { isPortalAccent, type PortalAccent } from "../db/partnerStore.js";
import { logAction } from "../audit.js";
import { formatMoney } from "../treasury.js";
import { createPaymentLink, isFleecaConfigured, type FleecaPayment } from "../fleeca.js";
import { newlyPaid } from "./fleecaLinks.js";
import { env } from "../config.js";
import { readCategory } from "./categories.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Partners and their bulk orders.
 *
 * Staff set partners up on the dashboard and say which characters order for
 * them; those characters order on the website's portal. Every order is posted
 * to the orders channel, where one is set, and the post follows the order as
 * staff move it along.
 */

const MAX_LINES = 25;
const MAX_QTY = 100_000;

const clean = (value: string | null | undefined, max: number): string | null => {
  const text = (value ?? "").replace(/\r\n/g, "\n").trim();
  return text ? text.slice(0, max) : null;
};

// --- Partners -------------------------------------------------------------------

export function savePartner(
  client: Client,
  actorId: string,
  guildId: string,
  input: { id?: number; name: string; kind: string; notes: string; active?: boolean },
): OpResult<Partner> {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return fail("A partner needs a name.");
  if (name.length > 80) return fail("Keep the name to 80 characters.");
  const kind: PartnerKind = input.kind === "local" ? "local" : "partner";
  const notes = clean(input.notes, 1000);

  if (input.id === undefined) {
    const partner = partners.createPartner({ guildId, name, kind, notes, createdBy: actorId });
    logAction(client, {
      guildId,
      actorId,
      action: "partners.create",
      summary: `Added the partner ${name}`,
      level: "important",
    });
    return ok(partner, [`Added **${name}**. Now add the characters who order for them.`]);
  }

  const existing = partners.getPartner(input.id);
  if (!existing || existing.guildId !== guildId || existing.removedAt !== null) {
    return fail("That partner doesn't exist any more.");
  }
  const active = input.active ?? existing.active;
  partners.updatePartner(existing.id, { name, kind, notes, active });
  logAction(client, {
    guildId,
    actorId,
    action: "partners.update",
    summary: `Changed the partner ${name}${active === existing.active ? "" : active ? " (reopened)" : " (paused)"}`,
    level: "minor",
  });
  return ok(partners.getPartner(existing.id)!, [
    active === existing.active
      ? `Saved **${name}**.`
      : active
        ? `**${name}** can order again.`
        : `**${name}** is paused: their characters can see their orders but can't place new ones.`,
  ]);
}

export function addPartnerMember(
  client: Client,
  actorId: string,
  guildId: string,
  input: { partnerId: number; characterId: number; name?: string },
): OpResult<null> {
  const partner = partners.getPartner(input.partnerId);
  if (!partner || partner.guildId !== guildId || partner.removedAt !== null) {
    return fail("That partner doesn't exist any more.");
  }
  if (!Number.isInteger(input.characterId) || input.characterId <= 0) {
    return fail("Pick a character, or give their GTA:World character ID.");
  }

  const seen = partners.seenCharacter(guildId, input.characterId);
  const name = seen?.name ?? clean(input.name, 60);
  if (!name) {
    return fail(
      "That character hasn't signed in to the website yet, so I don't know their name. Type it in beside the ID.",
    );
  }

  const already = partners.membershipOf(guildId, input.characterId);
  if (already) {
    const other = partners.getPartner(already.partnerId);
    return fail(
      already.partnerId === partner.id
        ? `**${name}** already orders for ${partner.name}.`
        : `**${name}** already orders for ${other?.name ?? "another partner"}. Remove them there first.`,
    );
  }

  partners.addMember({ guildId, partnerId: partner.id, characterId: input.characterId, name, addedBy: actorId });
  logAction(client, {
    guildId,
    actorId,
    action: "partners.member",
    summary: `${name} now orders for ${partner.name}`,
    level: "important",
  });
  return ok(null, [`**${name}** can now order for ${partner.name} on the website.`]);
}

export function removePartnerMember(
  client: Client,
  actorId: string,
  guildId: string,
  characterId: number,
): OpResult<null> {
  const member = partners.membershipOf(guildId, characterId);
  if (!member) return fail("They don't order for anybody.");
  const partner = partners.getPartner(member.partnerId);
  partners.removeMember(guildId, characterId);
  logAction(client, {
    guildId,
    actorId,
    action: "partners.member",
    summary: `${member.name} no longer orders for ${partner?.name ?? "a partner"}`,
    level: "important",
  });
  return ok(null, [`**${member.name}** no longer orders for ${partner?.name ?? "them"}.`]);
}

/**
 * Takes a partner off the list. Their characters lose the portal; their past
 * orders stay, still under their name. Refused while an order is still open,
 * so nothing they're waiting on is left with nobody to answer for it.
 */
export function removePartner(
  client: Client,
  actorId: string,
  guildId: string,
  id: number,
): OpResult<null> {
  const partner = partners.getPartner(id);
  if (!partner || partner.guildId !== guildId || partner.removedAt !== null) {
    return fail("That partner doesn't exist any more.");
  }
  const open = partners
    .listOrders(guildId, { partnerId: id }, 500)
    .filter((order) => ORDER_STATUS_META[order.status].open);
  if (open.length > 0) {
    return fail(
      `**${partner.name}** still has ${open.length === 1 ? "an open order" : `${open.length} open orders`} (${open
        .map((order) => `#${order.id}`)
        .join(", ")}). Deliver, decline or cancel ${open.length === 1 ? "it" : "them"} first, or pause the partner instead.`,
    );
  }
  const who = partners.membersOf(id).length;
  partners.removePartner(id);
  logAction(client, {
    guildId,
    actorId,
    action: "partners.remove",
    summary: `Removed the partner ${partner.name}`,
    level: "important",
    danger: true,
  });
  return ok(null, [
    `Removed **${partner.name}**.${who > 0 ? ` ${who === 1 ? "The character who ordered for them" : `The ${who} characters who ordered for them`} can't use the portal any more.` : ""} Their past orders are kept.`,
  ]);
}

// --- A business's own portal -----------------------------------------------------

/**
 * How a business's portal looks to them: a welcome line, an accent, and their
 * logo, plus the delivery details their orders start from.
 *
 * The logo goes into the website's photo library, where the site serves its
 * other pictures from, so it's on the site's own address and the image
 * policy lets it show. The same picture uploaded twice is stored once.
 */
export function savePartnerPortal(
  client: Client,
  actorId: string,
  guildId: string,
  input: {
    id: number;
    welcome: string;
    accent: string;
    logo: { bytes: Buffer; name: string } | null;
    removeLogo: boolean;
    defaultDelivery: string;
    defaultNotes: string;
  },
): OpResult<Partner> {
  const partner = partners.getPartner(input.id);
  if (!partner || partner.guildId !== guildId || partner.removedAt !== null) return fail("That partner doesn't exist any more.");
  const accent: PortalAccent = isPortalAccent(input.accent) ? input.accent : "barn";
  const welcome = clean(input.welcome, 500);

  let logoAssetId = input.removeLogo ? null : partner.logoAssetId;
  const notes: string[] = [];
  if (input.logo && input.logo.bytes.length > 0) {
    if (input.logo.bytes.length > MAX_IMAGE_BYTES) return fail("That logo is over 10 MB. Save it smaller and try again.");
    const info = sniffImage(input.logo.bytes);
    if (!info) return fail("The logo has to be a PNG, JPEG or WebP image.");
    const hash = createHash("sha256").update(input.logo.bytes).digest("hex");
    const asset =
      site.getSiteAssetByHash(guildId, hash) ??
      site.createSiteAsset({
        guildId,
        hash,
        mime: info.mime,
        bytes: input.logo.bytes,
        width: info.width,
        height: info.height,
        alt: `${partner.name} logo`,
        name: input.logo.name.trim().slice(0, 120) || `${partner.name} logo`,
        uploadedBy: actorId,
      });
    logoAssetId = asset.id;
    notes.push("Logo uploaded. It's in the website's photo library too.");
  }

  partners.updatePartnerPortal(partner.id, { welcome, accent, logoAssetId });
  partners.updatePartnerDefaults(partner.id, {
    defaultDelivery: clean(input.defaultDelivery, 200),
    defaultNotes: clean(input.defaultNotes, 1000),
  });
  logAction(client, {
    guildId,
    actorId,
    action: "partners.portal",
    summary: `Changed ${partner.name}'s order portal`,
    level: "minor",
  });
  return ok(partners.getPartner(partner.id)!, [`Saved ${partner.name}'s portal.`, ...notes]);
}

/**
 * A business's own prices, typed against each catalogue item. Blank is the
 * standard price; anything else is a whole number of dollars.
 */
export function savePartnerPrices(
  client: Client,
  actorId: string,
  guildId: string,
  partnerId: number,
  typed: Map<number, string>,
): OpResult<Map<number, number>> {
  const partner = partners.getPartner(partnerId);
  if (!partner || partner.guildId !== guildId || partner.removedAt !== null) return fail("That partner doesn't exist any more.");
  const prices = new Map<number, number>();
  for (const [itemId, raw] of typed) {
    const text = raw.replace(/[$,\s]/g, "");
    if (text === "") continue;
    const item = partners.getItem(itemId);
    if (!item || item.guildId !== guildId) continue;
    const price = Number(text);
    if (!Number.isInteger(price) || price < 0 || price > 100_000_000) {
      return fail(`${partner.name}'s price for **${item.name}** has to be a whole number of dollars, or blank for the standard price.`);
    }
    prices.set(itemId, price);
  }
  partners.setPricesFor(partner.id, prices, actorId);
  logAction(client, {
    guildId,
    actorId,
    action: "partners.prices",
    summary: `Set ${partner.name}'s own prices (${prices.size} item${prices.size === 1 ? "" : "s"})`,
    level: "important",
  });
  return ok(prices, [
    prices.size === 0
      ? `${partner.name} pays the standard prices.`
      : `Saved ${partner.name}'s own price for ${prices.size} item${prices.size === 1 ? "" : "s"}. Everything else is at the standard price.`,
  ]);
}

/**
 * What a past order would be again: its items still in the catalogue, by
 * how many, and where it went. For the portal's "Order this again".
 */
export function againFrom(
  guildId: string,
  characterId: number,
  orderId: number,
): { quantities: Map<number, string>; neededBy: string; delivery: string; notes: string; dropped: string[] } | null {
  const order = partners.getOrder(orderId);
  const member = partners.membershipOf(guildId, characterId);
  if (!order || order.guildId !== guildId || !member || member.partnerId !== order.partnerId) return null;
  const quantities = new Map<number, string>();
  const dropped: string[] = [];
  for (const line of order.lines) {
    const item = line.itemId !== null ? partners.getItem(line.itemId) : null;
    if (item && item.active && item.guildId === guildId) {
      const before = Number(quantities.get(item.id) ?? "0");
      quantities.set(item.id, String(before + line.quantity));
    } else {
      dropped.push(line.name);
    }
  }
  return { quantities, neededBy: "", delivery: order.delivery ?? "", notes: order.notes ?? "", dropped };
}

// --- Catalogue ------------------------------------------------------------------

export function saveItem(
  client: Client,
  actorId: string,
  guildId: string,
  input: { id?: number; name: string; unit: string; price: string; minQty: string; active?: boolean; category?: string },
): OpResult<CatalogueItem> {
  const name = input.name.trim().replace(/\s+/g, " ");
  const unit = input.unit.trim().replace(/\s+/g, " ") || "each";
  if (!name) return fail("An item needs a name.");
  if (name.length > 80 || unit.length > 40) return fail("Keep the name to 80 characters and the unit to 40.");

  const priceText = input.price.replace(/[$,\s]/g, "");
  const price = priceText === "" ? null : Number(priceText);
  if (price !== null && (!Number.isInteger(price) || price < 0 || price > 100_000_000)) {
    return fail("The price has to be a whole number of dollars, or blank to quote per order.");
  }
  const minQty = input.minQty.trim() === "" ? 1 : Number(input.minQty);
  if (!Number.isInteger(minQty) || minQty < 1 || minQty > MAX_QTY) {
    return fail("The smallest order has to be a whole number, 1 or more.");
  }

  const category = readCategory(guildId, input.category);
  if (typeof category === "object" && category !== null) return fail(category.error);

  if (input.id === undefined) {
    const item = partners.createItem({ guildId, name, unit, price, minQty, categoryId: category ?? null });
    logAction(client, { guildId, actorId, action: "partners.catalogue", summary: `Added ${name} to the catalogue`, level: "minor" });
    return ok(item, [`Added **${name}** to the catalogue.`]);
  }

  const existing = partners.getItem(input.id);
  if (!existing || existing.guildId !== guildId) return fail("That item doesn't exist any more.");
  partners.updateItem(existing.id, {
    name,
    unit,
    price,
    minQty,
    active: input.active ?? existing.active,
    categoryId: category === undefined ? existing.categoryId : category,
  });
  logAction(client, { guildId, actorId, action: "partners.catalogue", summary: `Changed ${name} in the catalogue`, level: "minor" });
  return ok(partners.getItem(existing.id)!, [`Saved **${name}**.`]);
}

// --- Orders ---------------------------------------------------------------------

/**
 * An order from the portal, for the partner the character orders for.
 *
 * `quantities` maps catalogue item ids to how many. Prices are copied onto
 * the order as they stand, so a later price change doesn't rewrite it.
 */
export async function placeOrder(
  client: Client,
  guildId: string,
  character: { id: number; name: string },
  input: { quantities: Map<number, string>; neededBy: string; delivery: string; notes: string; remember?: boolean },
): Promise<OpResult<PartnerOrder>> {
  const member = partners.membershipOf(guildId, character.id);
  const partner = member ? partners.getPartner(member.partnerId) : null;
  if (!member || !partner) return fail("This character doesn't order for any of our partners.");
  if (!partner.active) return fail(`Orders for ${partner.name} are paused at the moment. Get in touch with us.`);

  // Their own prices where staff have set them; the standard price otherwise.
  const own = partners.pricesFor(partner.id);
  const lines: OrderLine[] = [];
  for (const [itemId, raw] of input.quantities) {
    const text = raw.trim();
    if (!text || text === "0") continue;
    const quantity = Number(text);
    const item = partners.getItem(itemId);
    if (!item || item.guildId !== guildId || !item.active) {
      return fail("Something on the form isn't in the catalogue any more. Reload the page and try again.");
    }
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QTY) {
      return fail(`How many **${item.name}**? A whole number, please.`);
    }
    if (quantity < item.minQty) {
      return fail(`**${item.name}** is ordered ${item.minQty} at a time or more.`);
    }
    lines.push({ itemId: item.id, name: item.name, unit: item.unit, quantity, priceEach: partners.priceFor(item, own) });
  }
  if (lines.length === 0) return fail("Say how many of something you'd like.");
  if (lines.length > MAX_LINES) return fail(`Keep an order to ${MAX_LINES} different items.`);

  const order = partners.createOrder({
    guildId,
    partnerId: partner.id,
    characterId: character.id,
    characterName: character.name,
    neededBy: clean(input.neededBy, 60),
    delivery: clean(input.delivery, 200),
    notes: clean(input.notes, 1000),
    lines,
  });

  logAction(client, {
    guildId,
    actorId: client.user?.id ?? "website",
    action: "orders.placed",
    summary: `${character.name} placed order #${order.id} for ${partner.name}`,
    level: "important",
  });

  // "Remember these details": what they typed becomes what their next order
  // starts from, for everybody who orders for the same business.
  const notes = [`Order #${order.id} is in. We'll be in touch.`];
  if (input.remember) {
    partners.updatePartnerDefaults(partner.id, { defaultDelivery: order.delivery, defaultNotes: order.notes });
    notes.push(`Saved as ${partner.name}'s usual delivery details.`);
  }

  await postOrder(client, order);
  return ok(order, notes);
}

/** A partner's own cancellation, while nobody has started on it. */
export async function cancelOrder(
  client: Client,
  guildId: string,
  characterId: number,
  orderId: number,
): Promise<OpResult<PartnerOrder>> {
  const order = partners.getOrder(orderId);
  const member = partners.membershipOf(guildId, characterId);
  if (!order || order.guildId !== guildId || !member || member.partnerId !== order.partnerId) {
    return fail("That order isn't one of yours.");
  }
  if (order.status !== "submitted") {
    return fail("We've already started on that one. Get in touch with us to change it.");
  }
  const updated = partners.updateOrder(order.id, { status: "cancelled" })!;
  logAction(client, {
    guildId,
    actorId: client.user?.id ?? "website",
    action: "orders.cancelled",
    summary: `${order.characterName} cancelled order #${order.id}`,
    level: "minor",
  });
  await postOrder(client, updated);
  return ok(updated, [`Order #${order.id} is cancelled.`]);
}

/** Staff moving an order along, with a note the partner sees and a quote. */
export async function updateOrderStatus(
  client: Client,
  actorId: string,
  guildId: string,
  orderId: number,
  input: { status: OrderStatus; staffNote: string; quote: string },
): Promise<OpResult<PartnerOrder>> {
  const order = partners.getOrder(orderId);
  if (!order || order.guildId !== guildId) return fail("That order doesn't exist any more.");

  const quoteText = input.quote.replace(/[$,\s]/g, "");
  const quoteTotal = quoteText === "" ? null : Number(quoteText);
  if (quoteTotal !== null && (!Number.isInteger(quoteTotal) || quoteTotal < 0 || quoteTotal > 1_000_000_000)) {
    return fail("The total has to be a whole number of dollars, or blank.");
  }
  const staffNote = clean(input.staffNote, 1000);

  const changes: string[] = [];
  if (input.status !== order.status) changes.push(`Status → ${ORDER_STATUS_META[input.status].label}`);
  if (quoteTotal !== order.quoteTotal) changes.push(quoteTotal === null ? "Total cleared" : `Total → ${formatMoney(quoteTotal)}`);
  if (staffNote !== order.staffNote) changes.push(staffNote ? "Note for the partner updated" : "Note cleared");
  if (changes.length === 0) return fail("Nothing there was any different, so nothing was changed.");

  const updated = partners.updateOrder(order.id, {
    status: input.status,
    quoteTotal,
    staffNote,
    handledBy: actorId,
  })!;
  logAction(client, {
    guildId,
    actorId,
    action: "orders.update",
    summary: `Order #${order.id}: ${changes.join(", ")}`,
    level: "important",
  });
  await postOrder(client, updated);
  return ok(updated, changes);
}

// --- Payment ------------------------------------------------------------------------

/** What an order would be charged: the total staff set, or its list price. */
export function chargeFor(order: PartnerOrder): number | null {
  return order.quoteTotal ?? estimateOf(order);
}

/**
 * A Fleeca payment link for an order, at its total.
 *
 * Every link made is kept against the order, so a link sent earlier and paid
 * later still settles it, and its payment never lands among the donations.
 */
export async function makePaymentLink(
  client: Client,
  actorId: string,
  guildId: string,
  orderId: number,
): Promise<OpResult<partners.OrderPayment>> {
  if (!isFleecaConfigured()) return fail("Fleeca isn't set up, so there's no way to take a payment.");
  const order = partners.getOrder(orderId);
  if (!order || order.guildId !== guildId) return fail("That order doesn't exist any more.");
  if (order.status === "cancelled" || order.status === "declined") {
    return fail(`That order is ${ORDER_STATUS_META[order.status].label.toLowerCase()}, so there's nothing to pay.`);
  }
  if (partners.paidAt(order.id) !== null) return fail("That order is already paid.");
  const amount = chargeFor(order);
  if (amount === null || amount <= 0) {
    return fail("Set the order's total first: some of it is quoted rather than priced.");
  }

  const latest = partners.paymentsFor(order.id)[0];
  if (latest && latest.paidAt === null && latest.amount === amount) {
    return fail(`There's already a link for ${formatMoney(amount)} waiting to be paid. It's on the order and their portal.`);
  }

  const partner = partners.getPartner(order.partnerId);
  const organisation = store.getConfig(guildId).organisationName;
  const result = await createPaymentLink(
    amount,
    `Order #${order.id} — ${partner?.name ?? "partner order"} — ${organisation}`,
    true,
  );
  if (!result.ok) return fail(`Fleeca refused it: ${result.error}`);

  const payment = partners.addPayment({
    paymentId: result.data.paymentId,
    orderId: order.id,
    guildId,
    link: result.data.paymentLink,
    amount,
    madeBy: actorId,
  });
  logAction(client, {
    guildId,
    actorId,
    action: "orders.payment_link",
    summary: `Payment link for order #${order.id}: ${formatMoney(amount)}`,
    level: "important",
  });
  await postOrder(client, partners.getOrder(order.id)!);
  return ok(payment, [
    `Made a payment link for ${formatMoney(amount)}. It's on their portal as **Pay now**, and below to send yourself.`,
  ]);
}

/**
 * Settles orders from the payments Fleeca reports, and says which payments
 * were orders, so the donation watcher can leave them out.
 */
export async function settleOrderPayments(
  client: Client,
  payments: FleecaPayment[],
): Promise<Set<string>> {
  // Whether the order was already paid by another link, read as each link is
  // marked: two paid in the same minute are a double payment once, not twice.
  const paidBefore = new Map<string, boolean>();
  const { ours, paid } = newlyPaid(payments, partners.orderPaymentsWithIds, (link, paidAt) => {
    const before = partners.paidAt(link.orderId) !== null;
    if (!partners.markPaymentPaid(link.paymentId, paidAt)) return false;
    paidBefore.set(link.paymentId, before);
    return true;
  });
  for (const { made: link, payment } of paid) {
    const alreadyPaid = paidBefore.get(link.paymentId) === true;
    const order = partners.getOrder(link.orderId);
    if (!order) continue;
    logAction(client, {
      guildId: order.guildId,
      actorId: client.user?.id ?? "fleeca",
      action: "orders.paid",
      summary: alreadyPaid
        ? `Order #${order.id} was paid again (${formatMoney(payment.amount)}): check for a double payment`
        : `Order #${order.id} paid: ${formatMoney(payment.amount)}`,
      level: "important",
      danger: alreadyPaid,
    });
    await postOrder(client, order);
  }
  return new Set(ours.keys());
}

// --- The Discord post -------------------------------------------------------------

export function buildOrderEmbed(order: PartnerOrder, partner: Partner | null): EmbedBuilder {
  const meta = ORDER_STATUS_META[order.status];
  const estimate = estimateOf(order);
  const lines = order.lines.map(
    (line) =>
      `• **${line.quantity}** × ${line.name} (${line.unit})${line.priceEach !== null ? ` · ${formatMoney(line.priceEach)} each` : ""}`,
  );
  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Order #${order.id} — ${partner?.name ?? "A partner"}`)
    .setColor(meta.colour)
    .setDescription(lines.join("\n").slice(0, 3500))
    .addFields(
      { name: "Status", value: meta.label, inline: true },
      { name: "Ordered by", value: order.characterName, inline: true },
      {
        name: "Total",
        value:
          order.quoteTotal !== null
            ? formatMoney(order.quoteTotal)
            : estimate !== null
              ? `${formatMoney(estimate)} at list prices`
              : "To be quoted",
        inline: true,
      },
    )
    .setTimestamp(order.createdAt);
  const paid = partners.paidAt(order.id);
  const link = partners.paymentsFor(order.id)[0];
  if (paid !== null) {
    embed.addFields({ name: "Payment", value: `✅ Paid <t:${Math.floor(paid / 1000)}:R>`, inline: true });
  } else if (link) {
    embed.addFields({ name: "Payment", value: `Link sent for ${formatMoney(link.amount)}, not paid yet`, inline: true });
  }
  if (order.neededBy) embed.addFields({ name: "Needed by", value: order.neededBy, inline: true });
  if (order.delivery) embed.addFields({ name: "Delivery", value: order.delivery.slice(0, 1000) });
  if (order.notes) embed.addFields({ name: "Their notes", value: order.notes.slice(0, 1000) });
  if (order.staffNote) embed.addFields({ name: "Our note to them", value: order.staffNote.slice(0, 1000) });
  if (env.web) embed.setURL(`${env.web.publicUrl}/orders/${order.id}`);
  return embed;
}

/** Posts a new order, or brings its post up to date. Never throws. */
export async function postOrder(client: Client, order: PartnerOrder): Promise<void> {
  try {
    const partner = partners.getPartner(order.partnerId);
    const embed = buildOrderEmbed(order, partner);

    if (order.channelId && order.messageId) {
      const channel = await client.channels.fetch(order.channelId).catch(() => null);
      if (channel && channel.isTextBased()) {
        const message = await channel.messages.fetch(order.messageId).catch(() => null);
        if (message) {
          await message.edit({ embeds: [embed], allowedMentions: { parse: [] } });
          return;
        }
      }
    }

    const channelId = store.getConfig(order.guildId).ordersChannelId;
    if (!channelId) return;
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;
    const message = await (channel as GuildTextBasedChannel).send({
      embeds: [embed],
      allowedMentions: { parse: [] },
    });
    partners.updateOrder(order.id, { channelId: channel.id, messageId: message.id });
  } catch (error) {
    console.error("[orders] couldn't post an order", error);
  }
}
