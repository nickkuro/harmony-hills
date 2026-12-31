import { EmbedBuilder, type Client, type GuildTextBasedChannel } from "discord.js";
import * as store from "../db/store.js";
import * as shop from "../db/shopStore.js";
import {
  SHOP_STATUS_META,
  listTotalOf,
  subtotalOf,
  type Fulfilment,
  type ShopItem,
  type ShopLine,
  type ShopOrder,
  type ShopSettings,
  type ShopStatus,
} from "../db/shopStore.js";
import { logAction } from "../audit.js";
import { formatMoney } from "../treasury.js";
import { createPaymentLink, isFleecaConfigured, type FleecaPayment } from "../fleeca.js";
import { bankBusy, noteBankCall } from "../bankBudget.js";
import { newlyPaid } from "./fleecaLinks.js";
import { env } from "../config.js";
import { readCategories } from "./categories.js";
import { readSeasons } from "../seasons.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * The shop: what the public orders from the website.
 *
 * Anybody signed in with GTA:World orders as one of their characters, to
 * collect at the market or to have delivered. Staff confirm the order and its
 * total, and a Fleeca link goes on the customer's page to pay; the payment
 * watcher settles it. Every order is posted to the orders channel beside the
 * wholesale ones, and the post follows it.
 */

const MAX_LINES = 30;
const MAX_TOTAL = 100_000_000;
/** How many unfinished orders one character can have at once. */
export const MAX_OPEN_PER_CHARACTER = 5;

const clean = (value: string | null | undefined, max: number): string | null => {
  const text = (value ?? "").replace(/\r\n/g, "\n").trim();
  return text ? text.slice(0, max) : null;
};

const dollars = (raw: string): number | null | "bad" => {
  const text = raw.replace(/[$,\s]/g, "");
  if (text === "") return null;
  const value = Number(text);
  return Number.isInteger(value) && value >= 0 && value <= MAX_TOTAL ? value : "bad";
};

// --- Settings and the catalogue ------------------------------------------------------

export function saveSettings(
  client: Client,
  actorId: string,
  guildId: string,
  input: { open: boolean; collectOpen: boolean; deliveryOpen: boolean; deliveryFee: string; intro: string; collectNote: string },
): OpResult<ShopSettings> {
  const fee = dollars(input.deliveryFee);
  if (fee === "bad") return fail("The delivery fee has to be a whole number of dollars, or blank for free.");
  if (input.open && !input.collectOpen && !input.deliveryOpen) {
    return fail("An open shop needs a way to get the order: collecting, delivery, or both.");
  }
  const settings: ShopSettings = {
    guildId,
    open: input.open,
    collectOpen: input.collectOpen,
    deliveryOpen: input.deliveryOpen,
    deliveryFee: fee ?? 0,
    intro: clean(input.intro, 1000),
    collectNote: clean(input.collectNote, 300),
  };
  shop.saveShopSettings(settings, actorId);
  logAction(client, {
    guildId,
    actorId,
    action: "shop.settings",
    summary: `Changed the shop's settings${settings.open ? "" : " (closed to orders)"}`,
    level: "minor",
  });
  return ok(settings, [settings.open ? "Saved the shop's settings." : "Saved. The shop shows its catalogue but takes no orders."]);
}

export function saveItem(
  client: Client,
  actorId: string,
  guildId: string,
  input: {
    id?: number;
    name: string;
    description: string;
    unit: string;
    price: string;
    maxQty: string;
    sortOrder: string;
    active?: boolean;
    /** Category ids, as many as ticked; left out, an edit keeps the item's. */
    categories?: string[];
    /** Seasons it's in, none for all year; left out, an edit keeps the item's. */
    seasons?: string[];
    /** Shown in the website's In season section; left out, an edit keeps it (a new one is). */
    showcase?: boolean;
  },
): OpResult<ShopItem> {
  const name = input.name.trim().replace(/\s+/g, " ");
  const unit = input.unit.trim().replace(/\s+/g, " ") || "each";
  if (!name) return fail("An item needs a name.");
  if (name.length > 80 || unit.length > 40) return fail("Keep the name to 80 characters and the unit to 40.");
  const price = dollars(input.price);
  if (price === null || price === "bad") return fail("The price has to be a whole number of dollars.");
  const maxQty = input.maxQty.trim() === "" ? 50 : Number(input.maxQty);
  if (!Number.isInteger(maxQty) || maxQty < 1 || maxQty > 10_000) return fail("The most in one order has to be a whole number from 1 to 10,000.");
  const sortOrder = input.sortOrder.trim() === "" ? 0 : Number(input.sortOrder);
  if (!Number.isInteger(sortOrder) || Math.abs(sortOrder) > 10_000) return fail("The order on the page has to be a whole number.");
  const description = clean(input.description, 300);
  const picked = readCategories(guildId, input.categories);
  if (picked !== undefined && !Array.isArray(picked)) return fail(picked.error);

  if (input.id === undefined) {
    const item = shop.createShopItem({ guildId, name, description, unit, price, maxQty, sortOrder, categoryIds: picked ?? [], seasons: readSeasons(input.seasons ?? []), showcase: input.showcase ?? true });
    logAction(client, { guildId, actorId, action: "shop.catalogue", summary: `Added ${name} to the shop`, level: "minor" });
    return ok(item, [`Added **${name}** to the shop.`]);
  }
  const existing = shop.getShopItem(input.id);
  if (!existing || existing.guildId !== guildId) return fail("That item doesn't exist any more.");
  shop.updateShopItem(existing.id, {
    name,
    description,
    unit,
    price,
    maxQty,
    sortOrder,
    active: input.active ?? existing.active,
    categoryIds: picked ?? existing.categoryIds,
    seasons: input.seasons === undefined ? existing.seasons : readSeasons(input.seasons),
    showcase: input.showcase ?? existing.showcase,
  });
  logAction(client, { guildId, actorId, action: "shop.catalogue", summary: `Changed ${name} in the shop`, level: "minor" });
  return ok(shop.getShopItem(existing.id)!, [`Saved **${name}**.`]);
}

// --- Ordering -------------------------------------------------------------------------

export interface Customer {
  gtawId: number;
  characterId: number;
  name: string;
}

export interface OrderTyped {
  quantities: Map<number, string>;
  fulfilment: string;
  whenText: string;
  address: string;
  phone: string;
  notes: string;
}

/**
 * An order from the shop. Prices are copied onto it as they stand, and the
 * delivery fee with them, so a later change doesn't rewrite it.
 */
export async function placeOrder(
  client: Client,
  guildId: string,
  customer: Customer,
  input: OrderTyped,
): Promise<OpResult<ShopOrder>> {
  const settings = shop.getShopSettings(guildId);
  if (!settings.open) return fail("The shop isn't taking orders just now. Do check back.");

  const fulfilment: Fulfilment | null =
    input.fulfilment === "delivery" ? "delivery" : input.fulfilment === "collect" ? "collect" : null;
  if (!fulfilment) return fail("Say whether you'll collect it or would like it delivered.");
  if (fulfilment === "collect" && !settings.collectOpen) return fail("We're only delivering at the moment.");
  if (fulfilment === "delivery" && !settings.deliveryOpen) return fail("We're not delivering at the moment: collect it from the market instead.");
  const address = clean(input.address, 200);
  if (fulfilment === "delivery" && !address) return fail("Say where we should deliver it.");

  const open = shop.listShopOrders(guildId, { characterId: customer.characterId, open: true }, MAX_OPEN_PER_CHARACTER + 1);
  if (open.length >= MAX_OPEN_PER_CHARACTER) {
    return fail(`You've ${open.length} orders on the go already. Once one is done you can place another.`);
  }

  const lines: ShopLine[] = [];
  for (const [itemId, raw] of input.quantities) {
    const text = raw.trim();
    if (!text || text === "0") continue;
    const item = shop.getShopItem(itemId);
    if (!item || item.guildId !== guildId || !item.active) {
      return fail("Something on the form isn't in the shop any more. Reload the page and try again.");
    }
    const quantity = Number(text);
    if (!Number.isInteger(quantity) || quantity < 0) return fail(`How many **${item.name}**? A whole number, please.`);
    if (quantity > item.maxQty) return fail(`**${item.name}** is up to ${item.maxQty} an order. For more, ask us about a bulk order.`);
    lines.push({ itemId: item.id, name: item.name, unit: item.unit, quantity, priceEach: item.price });
  }
  if (lines.length === 0) return fail("Say how many of something you'd like.");
  if (lines.length > MAX_LINES) return fail(`Keep an order to ${MAX_LINES} different items.`);

  const order = shop.createShopOrder({
    guildId,
    gtawId: customer.gtawId,
    characterId: customer.characterId,
    characterName: customer.name,
    fulfilment,
    whenText: clean(input.whenText, 80),
    address: fulfilment === "delivery" ? address : null,
    phone: clean(input.phone, 30),
    notes: clean(input.notes, 600),
    deliveryFee: fulfilment === "delivery" ? settings.deliveryFee : 0,
    lines,
  });
  logAction(client, {
    guildId,
    actorId: client.user?.id ?? "website",
    action: "shop.placed",
    summary: `${customer.name} placed shop order #${order.id} (${formatMoney(listTotalOf(order))}, ${fulfilment === "delivery" ? "delivery" : "to collect"})`,
    level: "important",
  });
  await postShopOrder(client, order);
  return ok(order, [`Order #${order.id} is in: ${formatMoney(listTotalOf(order))}. We'll confirm it, and you can pay here once we have.`]);
}

/** The customer's own cancellation, before it's paid or under way. */
export async function cancelOrder(
  client: Client,
  guildId: string,
  characterId: number,
  orderId: number,
): Promise<OpResult<ShopOrder>> {
  const order = shop.getShopOrder(orderId);
  if (!order || order.guildId !== guildId || order.characterId !== characterId) return fail("That order isn't one of yours.");
  if (shop.shopPaidAt(order.id) !== null) return fail("That one's paid already. Get in touch with us to change it.");
  if (order.status !== "submitted" && order.status !== "confirmed") {
    return fail("We've already got that one ready. Get in touch with us to change it.");
  }
  const updated = shop.updateShopOrder(order.id, { status: "cancelled" })!;
  logAction(client, {
    guildId,
    actorId: client.user?.id ?? "website",
    action: "shop.cancelled",
    summary: `${order.characterName} cancelled shop order #${order.id}`,
    level: "minor",
  });
  await postShopOrder(client, updated);
  return ok(updated, [`Order #${order.id} is cancelled.`]);
}

// --- Staff ---------------------------------------------------------------------------

/**
 * Staff moving an order along: its status, a note the customer reads, and
 * the total. Confirming an order with a total sends a pay link straight away
 * where Fleeca is set up, since that's what confirming it is for.
 */
export async function updateOrder(
  client: Client,
  actorId: string,
  guildId: string,
  orderId: number,
  input: { status: ShopStatus; total: string; staffNote: string },
): Promise<OpResult<ShopOrder>> {
  const order = shop.getShopOrder(orderId);
  if (!order || order.guildId !== guildId) return fail("That order doesn't exist any more.");
  const typedTotal = dollars(input.total);
  if (typedTotal === "bad") return fail("The total has to be a whole number of dollars, or blank for the order's own prices.");
  const total = typedTotal ?? (input.status === "confirmed" ? listTotalOf(order) : order.total);
  const staffNote = clean(input.staffNote, 600);

  const changes: string[] = [];
  if (input.status !== order.status) changes.push(`Status → ${SHOP_STATUS_META[input.status].label}`);
  if (total !== order.total) changes.push(total === null ? "Total cleared" : `Total → ${formatMoney(total)}`);
  if (staffNote !== order.staffNote) changes.push(staffNote ? "Note for the customer updated" : "Note cleared");
  if (changes.length === 0) return fail("Nothing there was any different, so nothing was changed.");

  let updated = shop.updateShopOrder(order.id, { status: input.status, total, staffNote, handledBy: actorId })!;
  logAction(client, {
    guildId,
    actorId,
    action: "shop.update",
    summary: `Shop order #${order.id}: ${changes.join(", ")}`,
    level: "important",
  });

  const notes = [...changes];
  const confirming = input.status === "confirmed" && order.status !== "confirmed";
  if (confirming && isFleecaConfigured() && shop.shopPaidAt(order.id) === null) {
    const link = await makePaymentLink(client, actorId, guildId, order.id, { quiet: true });
    notes.push(link.ok ? `Pay link for ${formatMoney(link.value.amount)} sent to their order page.` : `No pay link yet: ${link.reason}`);
    updated = shop.getShopOrder(order.id)!;
  }
  await postShopOrder(client, updated);
  return ok(updated, notes);
}

/** What an order would be charged: the confirmed total, or its own prices. */
export function chargeFor(order: ShopOrder): number {
  return order.total ?? listTotalOf(order);
}

export async function makePaymentLink(
  client: Client,
  actorId: string,
  guildId: string,
  orderId: number,
  options: { quiet?: boolean } = {},
): Promise<OpResult<shop.ShopPayment>> {
  if (!isFleecaConfigured()) return fail("Fleeca isn't set up, so there's no way to take a payment.");
  const order = shop.getShopOrder(orderId);
  if (!order || order.guildId !== guildId) return fail("That order doesn't exist any more.");
  if (order.status === "cancelled" || order.status === "declined") {
    return fail(`That order is ${SHOP_STATUS_META[order.status].label.toLowerCase()}, so there's nothing to pay.`);
  }
  if (shop.shopPaidAt(order.id) !== null) return fail("That order is already paid.");
  const amount = chargeFor(order);
  if (amount <= 0) return fail("The total is $0, so there's nothing to pay.");
  const latest = shop.shopPaymentsFor(order.id)[0];
  if (latest && latest.paidAt === null && latest.amount === amount) {
    return fail(`There's already a link for ${formatMoney(amount)} waiting to be paid, on their order page.`);
  }
  if (bankBusy()) return fail("The bank is busy just now. Give it a minute and try again.");

  const organisation = store.getConfig(guildId).organisationName;
  noteBankCall();
  const result = await createPaymentLink(amount, `Shop order #${order.id} — ${order.characterName} — ${organisation}`, true);
  if (!result.ok) return fail(`Fleeca refused it: ${result.error}`);
  const payment = shop.addShopPayment({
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
    action: "shop.payment_link",
    summary: `Pay link for shop order #${order.id}: ${formatMoney(amount)}`,
    level: "important",
  });
  if (!options.quiet) await postShopOrder(client, shop.getShopOrder(order.id)!);
  return ok(payment, [`Made a pay link for ${formatMoney(amount)}. It's on their order page as **Pay now**.`]);
}

/** Settles shop orders from what Fleeca reports, and says which payments were shop orders. */
export async function settleShopPayments(client: Client, payments: FleecaPayment[]): Promise<Set<string>> {
  const paidBefore = new Map<string, boolean>();
  const { ours, paid } = newlyPaid(payments, shop.shopPaymentsWithIds, (link, paidAt) => {
    const before = shop.shopPaidAt(link.orderId) !== null;
    if (!shop.markShopPaymentPaid(link.paymentId, paidAt)) return false;
    paidBefore.set(link.paymentId, before);
    return true;
  });
  for (const { made: link, payment } of paid) {
    const order = shop.getShopOrder(link.orderId);
    if (!order) continue;
    const twice = paidBefore.get(link.paymentId) === true;
    logAction(client, {
      guildId: order.guildId,
      actorId: client.user?.id ?? "fleeca",
      action: "shop.paid",
      summary: twice
        ? `Shop order #${order.id} was paid again (${formatMoney(payment.amount)}): check for a double payment`
        : `Shop order #${order.id} paid: ${formatMoney(payment.amount)}`,
      level: "important",
      danger: twice,
    });
    await postShopOrder(client, order);
  }
  return new Set(ours.keys());
}

// --- The Discord post ----------------------------------------------------------------

export function buildShopEmbed(order: ShopOrder): EmbedBuilder {
  const meta = SHOP_STATUS_META[order.status];
  const lines = order.lines.map((line) => `• **${line.quantity}** × ${line.name} (${line.unit}) · ${formatMoney(line.priceEach)} each`);
  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Shop order #${order.id} — ${order.characterName}`)
    .setColor(meta.colour)
    .setDescription(lines.join("\n").slice(0, 3500))
    .addFields(
      { name: "Status", value: meta.label, inline: true },
      {
        name: order.fulfilment === "delivery" ? "Delivery" : "Collect",
        value: (order.fulfilment === "delivery" ? (order.address ?? "No address") : "At the market").slice(0, 1000),
        inline: true,
      },
      {
        name: "Total",
        value:
          order.total !== null
            ? formatMoney(order.total)
            : `${formatMoney(listTotalOf(order))} at shop prices${order.fulfilment === "delivery" && order.deliveryFee > 0 ? `, ${formatMoney(order.deliveryFee)} delivery included` : ""}`,
        inline: true,
      },
    )
    .setTimestamp(order.createdAt);
  const paid = shop.shopPaidAt(order.id);
  const link = shop.shopPaymentsFor(order.id)[0];
  if (paid !== null) embed.addFields({ name: "Payment", value: `✅ Paid <t:${Math.floor(paid / 1000)}:R>`, inline: true });
  else if (link) embed.addFields({ name: "Payment", value: `Link sent for ${formatMoney(link.amount)}, not paid yet`, inline: true });
  if (order.whenText) embed.addFields({ name: "When", value: order.whenText, inline: true });
  if (order.phone) embed.addFields({ name: "Phone", value: order.phone, inline: true });
  if (order.notes) embed.addFields({ name: "Their notes", value: order.notes.slice(0, 1000) });
  if (order.staffNote) embed.addFields({ name: "Our note to them", value: order.staffNote.slice(0, 1000) });
  if (env.web) embed.setURL(`${env.web.publicUrl}/shop-orders/${order.id}`);
  return embed;
}

/** Posts a new order, or brings its post up to date. Never throws. */
export async function postShopOrder(client: Client, order: ShopOrder): Promise<void> {
  try {
    const embed = buildShopEmbed(order);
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
    const message = await (channel as GuildTextBasedChannel).send({ embeds: [embed], allowedMentions: { parse: [] } });
    shop.updateShopOrder(order.id, { channelId: channel.id, messageId: message.id });
  } catch (error) {
    console.error("[shop] couldn't post an order", error);
  }
}

/** The items' cost, before delivery: for pages that show the sum. */
export { subtotalOf };
