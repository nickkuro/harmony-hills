import { getDatabase } from "./schema.js";
import { categoriesOf, setItemCategories } from "./categoryStore.js";
import { readSeasons, type Season } from "../seasons.js";

/**
 * The shop: the market's own catalogue for anybody signed in on the website,
 * kept apart from the wholesale catalogue businesses order from, and the
 * orders placed from it.
 *
 * An order is priced by staff before it's paid: they confirm it, set the
 * total (delivery included), and send a Fleeca link, which the payment watcher
 * settles. Every link is kept against its order, as wholesale orders do.
 */

// --- Settings ------------------------------------------------------------------------

export interface ShopSettings {
  guildId: string;
  /** Taking orders at all. Closed, the shop still shows what's on it. */
  open: boolean;
  collectOpen: boolean;
  deliveryOpen: boolean;
  /** Added to a delivery order's total when it's placed. */
  deliveryFee: number;
  /** A few words at the top of the shop. */
  intro: string | null;
  /** When and where to collect, shown beside the choice. */
  collectNote: string | null;
}

const DEFAULTS: Omit<ShopSettings, "guildId"> = {
  open: true,
  collectOpen: true,
  deliveryOpen: true,
  deliveryFee: 0,
  intro: null,
  collectNote: null,
};

export function getShopSettings(guildId: string): ShopSettings {
  const row = getDatabase().prepare("SELECT * FROM shop_settings WHERE guild_id = ?").get(guildId) as
    | {
        open: number;
        collect_open: number;
        delivery_open: number;
        delivery_fee: number;
        intro: string | null;
        collect_note: string | null;
      }
    | undefined;
  if (!row) return { guildId, ...DEFAULTS };
  return {
    guildId,
    open: row.open === 1,
    collectOpen: row.collect_open === 1,
    deliveryOpen: row.delivery_open === 1,
    deliveryFee: row.delivery_fee,
    intro: row.intro,
    collectNote: row.collect_note,
  };
}

export function saveShopSettings(settings: ShopSettings, actorId: string): void {
  getDatabase()
    .prepare(
      `INSERT INTO shop_settings (guild_id, open, collect_open, delivery_open, delivery_fee, intro, collect_note, updated_by, updated_at)
       VALUES (@guildId, @open, @collectOpen, @deliveryOpen, @deliveryFee, @intro, @collectNote, @actorId, @now)
       ON CONFLICT (guild_id) DO UPDATE SET
         open = excluded.open, collect_open = excluded.collect_open, delivery_open = excluded.delivery_open,
         delivery_fee = excluded.delivery_fee, intro = excluded.intro, collect_note = excluded.collect_note,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .run({
      guildId: settings.guildId,
      open: settings.open ? 1 : 0,
      collectOpen: settings.collectOpen ? 1 : 0,
      deliveryOpen: settings.deliveryOpen ? 1 : 0,
      deliveryFee: settings.deliveryFee,
      intro: settings.intro,
      collectNote: settings.collectNote,
      actorId,
      now: Date.now(),
    });
}

// --- Items --------------------------------------------------------------------------

export interface ShopItem {
  id: number;
  guildId: string;
  name: string;
  description: string | null;
  unit: string;
  /** Per unit, in dollars. */
  price: number;
  /** The most one order can have of it. */
  maxQty: number;
  active: boolean;
  sortOrder: number;
  /** The categories it's in (categoryStore.ts), in the categories' order. */
  categoryIds: number[];
  /** The seasons it's in, for the website's In season section; none for all year. */
  seasons: Season[];
  /** Whether the In season section may show it. */
  showcase: boolean;
}

interface ItemRow {
  id: number;
  guild_id: string;
  name: string;
  description: string | null;
  unit: string;
  price: number;
  max_qty: number;
  active: number;
  sort_order: number;
  seasons: string;
  showcase: number;
}

const toItem = (row: ItemRow): ShopItem => ({
  id: row.id,
  guildId: row.guild_id,
  name: row.name,
  description: row.description,
  unit: row.unit,
  price: row.price,
  maxQty: row.max_qty,
  active: row.active === 1,
  sortOrder: row.sort_order,
  categoryIds: [],
  seasons: readSeasons(row.seasons),
  showcase: row.showcase !== 0,
});

/** Items with their categories filled in. */
function withCategories(items: ShopItem[]): ShopItem[] {
  const map = categoriesOf("shop", items.map((item) => item.id));
  return items.map((item) => ({ ...item, categoryIds: map.get(item.id) ?? [] }));
}

export function listShopItems(guildId: string, activeOnly = false): ShopItem[] {
  const items = (
    getDatabase()
      .prepare(
        `SELECT * FROM shop_items WHERE guild_id = ? ${activeOnly ? "AND active = 1" : ""}
          ORDER BY active DESC, sort_order, name COLLATE NOCASE`,
      )
      .all(guildId) as ItemRow[]
  ).map(toItem);
  return withCategories(items);
}

export function getShopItem(id: number): ShopItem | null {
  const row = getDatabase().prepare("SELECT * FROM shop_items WHERE id = ?").get(id) as ItemRow | undefined;
  return row ? withCategories([toItem(row)])[0]! : null;
}

export function createShopItem(input: Omit<ShopItem, "id" | "active">): ShopItem {
  const result = getDatabase()
    .prepare(
      `INSERT INTO shop_items (guild_id, name, description, unit, price, max_qty, sort_order, seasons, showcase, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(input.guildId, input.name, input.description, input.unit, input.price, input.maxQty, input.sortOrder, JSON.stringify(input.seasons), input.showcase ? 1 : 0, Date.now());
  const id = Number(result.lastInsertRowid);
  setItemCategories("shop", id, input.categoryIds);
  return getShopItem(id)!;
}

export function updateShopItem(id: number, patch: Omit<ShopItem, "id" | "guildId">): void {
  getDatabase()
    .prepare(
      "UPDATE shop_items SET name = ?, description = ?, unit = ?, price = ?, max_qty = ?, active = ?, sort_order = ?, seasons = ?, showcase = ? WHERE id = ?",
    )
    .run(patch.name, patch.description, patch.unit, patch.price, patch.maxQty, patch.active ? 1 : 0, patch.sortOrder, JSON.stringify(patch.seasons), patch.showcase ? 1 : 0, id);
  setItemCategories("shop", id, patch.categoryIds);
}

// --- Orders -------------------------------------------------------------------------

export const SHOP_STATUSES = ["submitted", "confirmed", "ready", "completed", "declined", "cancelled"] as const;
export type ShopStatus = (typeof SHOP_STATUSES)[number];

export const SHOP_STATUS_META: Record<
  ShopStatus,
  { label: string; emoji: string; colour: number; open: boolean; customerNote: string }
> = {
  submitted: { label: "Submitted", emoji: "🧺", colour: 0xe5ad45, open: true, customerNote: "We've got it, and we'll confirm it and send the total." },
  confirmed: { label: "Confirmed", emoji: "🌱", colour: 0x6b7447, open: true, customerNote: "Confirmed. Pay below, and we'll get it ready." },
  ready: { label: "Ready", emoji: "📦", colour: 0xc84e06, open: true, customerNote: "Ready for you." },
  completed: { label: "Done", emoji: "✅", colour: 0x2f8a4c, open: false, customerNote: "All done. Thank you!" },
  declined: { label: "Declined", emoji: "⛔", colour: 0x9c3b25, open: false, customerNote: "We can't fill this one, sorry." },
  cancelled: { label: "Cancelled", emoji: "🚪", colour: 0x6b6e5c, open: false, customerNote: "Cancelled." },
};

export function isShopStatus(value: string): value is ShopStatus {
  return (SHOP_STATUSES as readonly string[]).includes(value);
}

export type Fulfilment = "collect" | "delivery";

export interface ShopLine {
  itemId: number | null;
  name: string;
  unit: string;
  quantity: number;
  priceEach: number;
}

export interface ShopOrder {
  id: number;
  guildId: string;
  gtawId: number;
  characterId: number;
  characterName: string;
  status: ShopStatus;
  fulfilment: Fulfilment;
  /** When they'd like it: free text, like "Saturday morning". */
  whenText: string | null;
  /** Where to deliver, for a delivery. */
  address: string | null;
  phone: string | null;
  notes: string | null;
  /** The delivery fee as it stood when they ordered. */
  deliveryFee: number;
  /** What staff confirmed, delivery included. Null until then. */
  total: number | null;
  staffNote: string | null;
  handledBy: string | null;
  channelId: string | null;
  messageId: string | null;
  createdAt: number;
  updatedAt: number;
  lines: ShopLine[];
}

interface OrderRow {
  id: number;
  guild_id: string;
  gtaw_id: number;
  character_id: number;
  character_name: string;
  status: string;
  fulfilment: string;
  when_text: string | null;
  address: string | null;
  phone: string | null;
  notes: string | null;
  delivery_fee: number;
  total: number | null;
  staff_note: string | null;
  handled_by: string | null;
  channel_id: string | null;
  message_id: string | null;
  created_at: number;
  updated_at: number;
}

function linesOf(orderId: number): ShopLine[] {
  return (
    getDatabase().prepare("SELECT * FROM shop_order_lines WHERE order_id = ? ORDER BY rowid").all(orderId) as {
      item_id: number | null;
      name: string;
      unit: string;
      quantity: number;
      price_each: number;
    }[]
  ).map((row) => ({ itemId: row.item_id, name: row.name, unit: row.unit, quantity: row.quantity, priceEach: row.price_each }));
}

const toOrder = (row: OrderRow): ShopOrder => ({
  id: row.id,
  guildId: row.guild_id,
  gtawId: row.gtaw_id,
  characterId: row.character_id,
  characterName: row.character_name,
  status: isShopStatus(row.status) ? row.status : "submitted",
  fulfilment: row.fulfilment === "delivery" ? "delivery" : "collect",
  whenText: row.when_text,
  address: row.address,
  phone: row.phone,
  notes: row.notes,
  deliveryFee: row.delivery_fee,
  total: row.total,
  staffNote: row.staff_note,
  handledBy: row.handled_by,
  channelId: row.channel_id,
  messageId: row.message_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  lines: linesOf(row.id),
});

/** The items at the prices they were ordered at, before delivery. */
export function subtotalOf(order: { lines: ShopLine[] }): number {
  return order.lines.reduce((total, line) => total + line.quantity * line.priceEach, 0);
}

/** What the order comes to at its prices: the items, and delivery where it's delivered. */
export function listTotalOf(order: ShopOrder): number {
  return subtotalOf(order) + (order.fulfilment === "delivery" ? order.deliveryFee : 0);
}

export function createShopOrder(input: {
  guildId: string;
  gtawId: number;
  characterId: number;
  characterName: string;
  fulfilment: Fulfilment;
  whenText: string | null;
  address: string | null;
  phone: string | null;
  notes: string | null;
  deliveryFee: number;
  lines: ShopLine[];
}): ShopOrder {
  const db = getDatabase();
  const now = Date.now();
  const id = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO shop_orders (guild_id, gtaw_id, character_id, character_name, fulfilment, when_text, address, phone, notes,
                                  delivery_fee, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.guildId,
        input.gtawId,
        input.characterId,
        input.characterName,
        input.fulfilment,
        input.whenText,
        input.address,
        input.phone,
        input.notes,
        input.deliveryFee,
        now,
        now,
      );
    const orderId = Number(result.lastInsertRowid);
    const line = db.prepare(
      "INSERT INTO shop_order_lines (order_id, item_id, name, unit, quantity, price_each) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const one of input.lines) line.run(orderId, one.itemId, one.name, one.unit, one.quantity, one.priceEach);
    return orderId;
  })();
  return getShopOrder(id)!;
}

export function getShopOrder(id: number): ShopOrder | null {
  const row = getDatabase().prepare("SELECT * FROM shop_orders WHERE id = ?").get(id) as OrderRow | undefined;
  return row ? toOrder(row) : null;
}

export function listShopOrders(guildId: string, filter: { open?: boolean; characterId?: number }, limit = 200): ShopOrder[] {
  const clauses = ["guild_id = ?"];
  const args: (string | number)[] = [guildId];
  if (filter.characterId !== undefined) {
    clauses.push("character_id = ?");
    args.push(filter.characterId);
  }
  if (filter.open !== undefined) {
    const open = SHOP_STATUSES.filter((status) => SHOP_STATUS_META[status].open);
    clauses.push(`status ${filter.open ? "IN" : "NOT IN"} (${open.map(() => "?").join(", ")})`);
    args.push(...open);
  }
  return (
    getDatabase()
      .prepare(`SELECT * FROM shop_orders WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT ?`)
      .all(...args, limit) as OrderRow[]
  ).map(toOrder);
}

/** Orders nobody has confirmed yet, for the dashboard's badge. */
export function countNewShopOrders(guildId: string): number {
  return (
    getDatabase().prepare("SELECT COUNT(*) AS n FROM shop_orders WHERE guild_id = ? AND status = 'submitted'").get(guildId) as {
      n: number;
    }
  ).n;
}

export function updateShopOrder(
  id: number,
  patch: Partial<Pick<ShopOrder, "status" | "total" | "staffNote" | "handledBy" | "channelId" | "messageId">>,
): ShopOrder | null {
  const columns: Record<string, string> = {
    status: "status",
    total: "total",
    staffNote: "staff_note",
    handledBy: "handled_by",
    channelId: "channel_id",
    messageId: "message_id",
  };
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  for (const [key, column] of Object.entries(columns)) {
    if (key in patch) {
      sets.push(`${column} = ?`);
      args.push((patch as Record<string, string | number | null>)[key] ?? null);
    }
  }
  if (sets.length > 0) {
    sets.push("updated_at = ?");
    args.push(Date.now());
    getDatabase().prepare(`UPDATE shop_orders SET ${sets.join(", ")} WHERE id = ?`).run(...args, id);
  }
  return getShopOrder(id);
}

// --- Payments ------------------------------------------------------------------------

export interface ShopPayment {
  paymentId: string;
  orderId: number;
  guildId: string;
  link: string;
  amount: number;
  madeBy: string;
  createdAt: number;
  paidAt: number | null;
}

interface PaymentRow {
  payment_id: string;
  order_id: number;
  guild_id: string;
  link: string;
  amount: number;
  made_by: string;
  created_at: number;
  paid_at: number | null;
}

const toPayment = (row: PaymentRow): ShopPayment => ({
  paymentId: row.payment_id,
  orderId: row.order_id,
  guildId: row.guild_id,
  link: row.link,
  amount: row.amount,
  madeBy: row.made_by,
  createdAt: row.created_at,
  paidAt: row.paid_at,
});

export function addShopPayment(input: Omit<ShopPayment, "paidAt" | "createdAt">): ShopPayment {
  getDatabase()
    .prepare(
      `INSERT INTO shop_order_payments (payment_id, order_id, guild_id, link, amount, made_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(input.paymentId, input.orderId, input.guildId, input.link, input.amount, input.madeBy, Date.now());
  return shopPaymentsFor(input.orderId)[0]!;
}

/** Newest first. */
export function shopPaymentsFor(orderId: number): ShopPayment[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM shop_order_payments WHERE order_id = ? ORDER BY created_at DESC, rowid DESC")
      .all(orderId) as PaymentRow[]
  ).map(toPayment);
}

export function shopPaymentsWithIds(ids: readonly string[]): Map<string, ShopPayment> {
  if (ids.length === 0) return new Map();
  const rows = getDatabase()
    .prepare(`SELECT * FROM shop_order_payments WHERE payment_id IN (${ids.map(() => "?").join(", ")})`)
    .all(...ids) as PaymentRow[];
  return new Map(rows.map((row) => [row.payment_id, toPayment(row)]));
}

/** Whether any link is waiting to be paid, so the watcher knows to read the bank. */
export function anyUnpaidShopLinks(): boolean {
  return Boolean(getDatabase().prepare("SELECT 1 FROM shop_order_payments WHERE paid_at IS NULL LIMIT 1").get());
}

export function markShopPaymentPaid(paymentId: string, paidAt: number): boolean {
  return (
    getDatabase()
      .prepare("UPDATE shop_order_payments SET paid_at = ? WHERE payment_id = ? AND paid_at IS NULL")
      .run(paidAt, paymentId).changes > 0
  );
}

/** When the order was first paid, or null. */
export function shopPaidAt(orderId: number): number | null {
  const row = getDatabase()
    .prepare("SELECT MIN(paid_at) AS at FROM shop_order_payments WHERE order_id = ? AND paid_at IS NOT NULL")
    .get(orderId) as { at: number | null };
  return row.at;
}
