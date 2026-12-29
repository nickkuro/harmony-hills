import { getDatabase } from "./schema.js";
import { categoriesOf, setItemCategories } from "./categoryStore.js";
import { rowsWithIds } from "./byIds.js";

/**
 * Partners, what they can order, and their orders.
 *
 * A partner is an organisation or a local who orders from us in bulk. The
 * characters who order for one are assigned on the dashboard; they place
 * orders on the website's portal once signed in with GTA:World.
 */

// --- Characters seen on the website -------------------------------------------

export interface SeenCharacter {
  characterId: number;
  gtawId: number;
  username: string;
  name: string;
  lastSeenAt: number;
}

export function rememberCharacters(
  guildId: string,
  gtawId: number,
  username: string,
  characters: { id: number; name: string }[],
): void {
  const statement = getDatabase().prepare(
    `INSERT INTO seen_characters (guild_id, character_id, gtaw_id, username, name, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (guild_id, character_id) DO UPDATE SET
       gtaw_id = excluded.gtaw_id, username = excluded.username,
       name = excluded.name, last_seen_at = excluded.last_seen_at`,
  );
  const now = Date.now();
  for (const character of characters) {
    statement.run(guildId, character.id, gtawId, username, character.name, now);
  }
}

/**
 * Fills in characters known from before the portal kept its own list: the
 * GTA:World accounts linked to Discord, and anybody still signed in to the
 * website. Never overwrites a character already seen.
 */
function backfillSeen(guildId: string): void {
  const db = getDatabase();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO seen_characters (guild_id, character_id, gtaw_id, username, name, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const rows = [
    ...(db
      .prepare("SELECT gtaw_id, username, characters, refreshed_at AS at FROM gtaw_links WHERE guild_id = ?")
      .all(guildId) as { gtaw_id: number; username: string; characters: string; at: number }[]),
    ...(db
      .prepare("SELECT gtaw_id, username, characters, last_seen_at AS at FROM public_sessions WHERE guild_id = ?")
      .all(guildId) as { gtaw_id: number; username: string; characters: string; at: number }[]),
  ];
  for (const row of rows) {
    let characters: unknown;
    try {
      characters = JSON.parse(row.characters);
    } catch {
      continue;
    }
    if (!Array.isArray(characters)) continue;
    for (const entry of characters as { id?: unknown; firstname?: unknown; lastname?: unknown }[]) {
      if (typeof entry?.id !== "number") continue;
      const name = `${String(entry.firstname ?? "")} ${String(entry.lastname ?? "")}`.trim();
      if (name) insert.run(guildId, entry.id, row.gtaw_id, row.username, name, row.at);
    }
  }
}

export function seenCharacters(guildId: string): SeenCharacter[] {
  backfillSeen(guildId);
  return (
    getDatabase()
      .prepare(
        "SELECT * FROM seen_characters WHERE guild_id = ? ORDER BY name COLLATE NOCASE",
      )
      .all(guildId) as {
      character_id: number;
      gtaw_id: number;
      username: string;
      name: string;
      last_seen_at: number;
    }[]
  ).map((row) => ({
    characterId: row.character_id,
    gtawId: row.gtaw_id,
    username: row.username,
    name: row.name,
    lastSeenAt: row.last_seen_at,
  }));
}

export function seenCharacter(guildId: string, characterId: number): SeenCharacter | null {
  return seenCharacters(guildId).find((one) => one.characterId === characterId) ?? null;
}

// --- Partners -------------------------------------------------------------------

export type PartnerKind = "partner" | "local";

/**
 * The accents a business's portal can wear, each a class in the website's
 * stylesheet. A fixed list rather than any colour typed in, because the
 * site's style policy drops inline styles, and so a chosen colour can only
 * ever arrive as a class.
 */
export const PORTAL_ACCENTS = ["barn", "olive", "hill", "gold", "rust", "berry", "sky"] as const;
export type PortalAccent = (typeof PORTAL_ACCENTS)[number];
export const PORTAL_ACCENT_LABEL: Record<PortalAccent, string> = {
  barn: "Barn orange",
  olive: "Olive",
  hill: "Hill green",
  gold: "Harvest gold",
  rust: "Rust",
  berry: "Berry",
  sky: "Sky blue",
};
export function isPortalAccent(value: string): value is PortalAccent {
  return (PORTAL_ACCENTS as readonly string[]).includes(value);
}

export interface Partner {
  id: number;
  guildId: string;
  name: string;
  kind: PartnerKind;
  notes: string | null;
  active: boolean;
  createdBy: string;
  createdAt: number;
  /** Taken off the Partners list. Kept so their past orders still say who they were. */
  removedAt: number | null;
  /** Their portal's welcome line, shown under their name. */
  welcome: string | null;
  /** Their portal's accent. */
  accent: PortalAccent;
  /** Their logo, from the website's photo library. */
  logoAssetId: number | null;
  /** Where their orders usually go, filled in on a new order. */
  defaultDelivery: string | null;
  /** Anything they usually say with an order, filled in likewise. */
  defaultNotes: string | null;
}

interface PartnerDbRow {
  id: number;
  guild_id: string;
  name: string;
  kind: string;
  notes: string | null;
  active: number;
  created_by: string;
  created_at: number;
  removed_at: number | null;
  welcome: string | null;
  accent: string | null;
  logo_asset_id: number | null;
  default_delivery: string | null;
  default_notes: string | null;
}

function toPartner(row: PartnerDbRow): Partner {
  return {
    id: row.id,
    guildId: row.guild_id,
    name: row.name,
    kind: row.kind === "local" ? "local" : "partner",
    notes: row.notes,
    active: row.active === 1,
    createdBy: row.created_by,
    createdAt: row.created_at,
    removedAt: row.removed_at ?? null,
    welcome: row.welcome ?? null,
    accent: row.accent && isPortalAccent(row.accent) ? row.accent : "barn",
    logoAssetId: row.logo_asset_id ?? null,
    defaultDelivery: row.default_delivery ?? null,
    defaultNotes: row.default_notes ?? null,
  };
}

export function createPartner(input: {
  guildId: string;
  name: string;
  kind: PartnerKind;
  notes: string | null;
  createdBy: string;
}): Partner {
  const result = getDatabase()
    .prepare(
      `INSERT INTO partners (guild_id, name, kind, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(input.guildId, input.name, input.kind, input.notes, input.createdBy, Date.now());
  return getPartner(Number(result.lastInsertRowid))!;
}

export function getPartner(id: number): Partner | null {
  const row = getDatabase().prepare("SELECT * FROM partners WHERE id = ?").get(id) as
    | PartnerDbRow
    | undefined;
  return row ? toPartner(row) : null;
}

/** The partners on the list. `includeRemoved` adds the ones taken off it, for naming old orders. */
export function listPartners(guildId: string, includeRemoved = false): Partner[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM partners WHERE guild_id = ? ${includeRemoved ? "" : "AND removed_at IS NULL"}
          ORDER BY active DESC, name COLLATE NOCASE`,
      )
      .all(guildId) as PartnerDbRow[]
  ).map(toPartner);
}

/**
 * Takes a partner off the list: their characters lose the portal, and the
 * row stays so their past orders still name them.
 */
export function removePartner(id: number): void {
  const db = getDatabase();
  db.transaction(() => {
    db.prepare("DELETE FROM partner_members WHERE partner_id = ?").run(id);
    db.prepare("UPDATE partners SET removed_at = ?, active = 0 WHERE id = ?").run(Date.now(), id);
  })();
}

export function updatePartner(
  id: number,
  patch: { name: string; kind: PartnerKind; notes: string | null; active: boolean },
): void {
  getDatabase()
    .prepare("UPDATE partners SET name = ?, kind = ?, notes = ?, active = ? WHERE id = ?")
    .run(patch.name, patch.kind, patch.notes, patch.active ? 1 : 0, id);
}

/** A business's portal: how it looks to them. */
export function updatePartnerPortal(
  id: number,
  patch: { welcome: string | null; accent: PortalAccent; logoAssetId: number | null },
): void {
  getDatabase()
    .prepare("UPDATE partners SET welcome = ?, accent = ?, logo_asset_id = ? WHERE id = ?")
    .run(patch.welcome, patch.accent, patch.logoAssetId, id);
}

/** The businesses whose portal shows this photo as their logo, by name. */
export function partnersUsingPhoto(guildId: string, assetId: number): string[] {
  return (
    getDatabase()
      .prepare("SELECT name FROM partners WHERE guild_id = ? AND logo_asset_id = ? AND removed_at IS NULL ORDER BY name")
      .all(guildId, assetId) as { name: string }[]
  ).map((row) => row.name);
}

/** The delivery details a business's new orders start from. */
export function updatePartnerDefaults(id: number, patch: { defaultDelivery: string | null; defaultNotes: string | null }): void {
  getDatabase()
    .prepare("UPDATE partners SET default_delivery = ?, default_notes = ? WHERE id = ?")
    .run(patch.defaultDelivery, patch.defaultNotes, id);
}

// --- A business's own prices -----------------------------------------------------

/** Their own price for each item that has one, by item id. */
export function pricesFor(partnerId: number): Map<number, number> {
  const rows = getDatabase()
    .prepare("SELECT item_id, price FROM partner_prices WHERE partner_id = ?")
    .all(partnerId) as { item_id: number; price: number }[];
  return new Map(rows.map((row) => [row.item_id, row.price]));
}

/** Replaces a business's own prices with these: an item left out goes back to the standard price. */
export function setPricesFor(partnerId: number, prices: Map<number, number>, setBy: string): void {
  const db = getDatabase();
  const now = Date.now();
  db.transaction(() => {
    db.prepare("DELETE FROM partner_prices WHERE partner_id = ?").run(partnerId);
    const insert = db.prepare("INSERT INTO partner_prices (partner_id, item_id, price, set_by, set_at) VALUES (?, ?, ?, ?, ?)");
    for (const [itemId, price] of prices) insert.run(partnerId, itemId, price, setBy, now);
  })();
}

/** What an item costs this business: their own price where they have one, or the standard price. */
export function priceFor(item: CatalogueItem, own: Map<number, number>): number | null {
  return own.get(item.id) ?? item.price;
}

// --- Members --------------------------------------------------------------------

export interface PartnerMember {
  characterId: number;
  partnerId: number;
  name: string;
  addedBy: string;
  addedAt: number;
}

interface MemberDbRow {
  character_id: number;
  partner_id: number;
  name: string;
  added_by: string;
  added_at: number;
}

function toMember(row: MemberDbRow): PartnerMember {
  return {
    characterId: row.character_id,
    partnerId: row.partner_id,
    name: row.name,
    addedBy: row.added_by,
    addedAt: row.added_at,
  };
}

export function membersOf(partnerId: number): PartnerMember[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM partner_members WHERE partner_id = ? ORDER BY name COLLATE NOCASE")
      .all(partnerId) as MemberDbRow[]
  ).map(toMember);
}

/** The partner a character orders for, if any. */
export function membershipOf(guildId: string, characterId: number): PartnerMember | null {
  const row = getDatabase()
    .prepare("SELECT * FROM partner_members WHERE guild_id = ? AND character_id = ?")
    .get(guildId, characterId) as MemberDbRow | undefined;
  return row ? toMember(row) : null;
}

export function addMember(input: {
  guildId: string;
  partnerId: number;
  characterId: number;
  name: string;
  addedBy: string;
}): void {
  getDatabase()
    .prepare(
      `INSERT INTO partner_members (guild_id, character_id, partner_id, name, added_by, added_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(input.guildId, input.characterId, input.partnerId, input.name, input.addedBy, Date.now());
}

export function removeMember(guildId: string, characterId: number): void {
  getDatabase()
    .prepare("DELETE FROM partner_members WHERE guild_id = ? AND character_id = ?")
    .run(guildId, characterId);
}

// --- Catalogue ------------------------------------------------------------------

export interface CatalogueItem {
  id: number;
  guildId: string;
  name: string;
  unit: string;
  /** Per unit, in dollars. Null where it's quoted per order. */
  price: number | null;
  minQty: number;
  active: boolean;
  /** The categories it's in (categoryStore.ts), in the categories' order. */
  categoryIds: number[];
}

interface ItemDbRow {
  id: number;
  guild_id: string;
  name: string;
  unit: string;
  price: number | null;
  min_qty: number;
  active: number;
}

function toItem(row: ItemDbRow): CatalogueItem {
  return {
    id: row.id,
    guildId: row.guild_id,
    name: row.name,
    unit: row.unit,
    price: row.price,
    minQty: row.min_qty,
    active: row.active === 1,
    categoryIds: [],
  };
}

/** Items with their categories filled in. */
function withCategories(items: CatalogueItem[]): CatalogueItem[] {
  const map = categoriesOf("wholesale", items.map((item) => item.id));
  return items.map((item) => ({ ...item, categoryIds: map.get(item.id) ?? [] }));
}

export function listItems(guildId: string, activeOnly = false): CatalogueItem[] {
  const items = (
    getDatabase()
      .prepare(
        `SELECT * FROM catalogue_items WHERE guild_id = ? ${activeOnly ? "AND active = 1" : ""}
         ORDER BY active DESC, name COLLATE NOCASE`,
      )
      .all(guildId) as ItemDbRow[]
  ).map(toItem);
  return withCategories(items);
}

export function getItem(id: number): CatalogueItem | null {
  const row = getDatabase().prepare("SELECT * FROM catalogue_items WHERE id = ?").get(id) as
    | ItemDbRow
    | undefined;
  return row ? withCategories([toItem(row)])[0]! : null;
}

export function createItem(input: {
  guildId: string;
  name: string;
  unit: string;
  price: number | null;
  minQty: number;
  categoryIds: number[];
}): CatalogueItem {
  const result = getDatabase()
    .prepare(
      `INSERT INTO catalogue_items (guild_id, name, unit, price, min_qty, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(input.guildId, input.name, input.unit, input.price, input.minQty, Date.now());
  const id = Number(result.lastInsertRowid);
  setItemCategories("wholesale", id, input.categoryIds);
  return getItem(id)!;
}

export function updateItem(
  id: number,
  patch: { name: string; unit: string; price: number | null; minQty: number; active: boolean; categoryIds: number[] },
): void {
  getDatabase()
    .prepare(
      "UPDATE catalogue_items SET name = ?, unit = ?, price = ?, min_qty = ?, active = ? WHERE id = ?",
    )
    .run(patch.name, patch.unit, patch.price, patch.minQty, patch.active ? 1 : 0, id);
  setItemCategories("wholesale", id, patch.categoryIds);
}

// --- Orders ---------------------------------------------------------------------

export const ORDER_STATUSES = [
  "submitted",
  "accepted",
  "ready",
  "delivered",
  "declined",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; emoji: string; colour: number; open: boolean; partnerNote: string }
> = {
  submitted: { label: "Submitted", emoji: "📨", colour: 0x3b82f6, open: true, partnerNote: "We've got it and will be in touch." },
  accepted: { label: "Accepted", emoji: "🌱", colour: 0x14b8a6, open: true, partnerNote: "We're on it." },
  ready: { label: "Ready", emoji: "📦", colour: 0xf59e0b, open: true, partnerNote: "Ready for you." },
  delivered: { label: "Delivered", emoji: "✅", colour: 0x22c55e, open: false, partnerNote: "Done. Thank you!" },
  declined: { label: "Declined", emoji: "⛔", colour: 0xef4444, open: false, partnerNote: "We can't fill this one." },
  cancelled: { label: "Cancelled", emoji: "🚪", colour: 0x6b7280, open: false, partnerNote: "Cancelled." },
};

export function isOrderStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value);
}

export interface OrderLine {
  itemId: number | null;
  name: string;
  unit: string;
  quantity: number;
  priceEach: number | null;
}

export interface PartnerOrder {
  id: number;
  guildId: string;
  partnerId: number;
  characterId: number;
  characterName: string;
  status: OrderStatus;
  neededBy: string | null;
  delivery: string | null;
  notes: string | null;
  quoteTotal: number | null;
  staffNote: string | null;
  handledBy: string | null;
  channelId: string | null;
  messageId: string | null;
  createdAt: number;
  updatedAt: number;
  lines: OrderLine[];
}

interface OrderDbRow {
  id: number;
  guild_id: string;
  partner_id: number;
  character_id: number;
  character_name: string;
  status: string;
  needed_by: string | null;
  delivery: string | null;
  notes: string | null;
  quote_total: number | null;
  staff_note: string | null;
  handled_by: string | null;
  channel_id: string | null;
  message_id: string | null;
  created_at: number;
  updated_at: number;
}

function linesOf(orderId: number): OrderLine[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM partner_order_lines WHERE order_id = ? ORDER BY rowid")
      .all(orderId) as {
      item_id: number | null;
      name: string;
      unit: string;
      quantity: number;
      price_each: number | null;
    }[]
  ).map((row) => ({
    itemId: row.item_id,
    name: row.name,
    unit: row.unit,
    quantity: row.quantity,
    priceEach: row.price_each,
  }));
}

function toOrder(row: OrderDbRow): PartnerOrder {
  return {
    id: row.id,
    guildId: row.guild_id,
    partnerId: row.partner_id,
    characterId: row.character_id,
    characterName: row.character_name,
    status: isOrderStatus(row.status) ? row.status : "submitted",
    neededBy: row.needed_by,
    delivery: row.delivery,
    notes: row.notes,
    quoteTotal: row.quote_total,
    staffNote: row.staff_note,
    handledBy: row.handled_by,
    channelId: row.channel_id,
    messageId: row.message_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lines: linesOf(row.id),
  };
}

export function createOrder(input: {
  guildId: string;
  partnerId: number;
  characterId: number;
  characterName: string;
  neededBy: string | null;
  delivery: string | null;
  notes: string | null;
  lines: OrderLine[];
}): PartnerOrder {
  const db = getDatabase();
  const id = db.transaction(() => {
    const now = Date.now();
    const result = db
      .prepare(
        `INSERT INTO partner_orders
           (guild_id, partner_id, character_id, character_name, needed_by, delivery, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.guildId,
        input.partnerId,
        input.characterId,
        input.characterName,
        input.neededBy,
        input.delivery,
        input.notes,
        now,
        now,
      );
    const orderId = Number(result.lastInsertRowid);
    const line = db.prepare(
      `INSERT INTO partner_order_lines (order_id, item_id, name, unit, quantity, price_each)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const entry of input.lines) {
      line.run(orderId, entry.itemId, entry.name, entry.unit, entry.quantity, entry.priceEach);
    }
    return orderId;
  })();
  return getOrder(id)!;
}

export function getOrder(id: number): PartnerOrder | null {
  const row = getDatabase().prepare("SELECT * FROM partner_orders WHERE id = ?").get(id) as
    | OrderDbRow
    | undefined;
  return row ? toOrder(row) : null;
}

export function listOrders(
  guildId: string,
  filter: { partnerId?: number; open?: boolean } = {},
  limit = 200,
): PartnerOrder[] {
  const open = ORDER_STATUSES.filter((status) => ORDER_STATUS_META[status].open);
  const clauses = ["guild_id = ?"];
  const params: unknown[] = [guildId];
  if (filter.partnerId !== undefined) {
    clauses.push("partner_id = ?");
    params.push(filter.partnerId);
  }
  if (filter.open !== undefined) {
    clauses.push(`status ${filter.open ? "IN" : "NOT IN"} (${open.map(() => "?").join(", ")})`);
    params.push(...open);
  }
  params.push(limit);
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM partner_orders WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT ?`,
      )
      .all(...params) as OrderDbRow[]
  ).map(toOrder);
}

export function countOpenOrders(guildId: string): number {
  return listOrders(guildId, { open: true }).filter((order) => order.status === "submitted").length;
}

export function updateOrder(
  id: number,
  patch: Partial<{
    status: OrderStatus;
    quoteTotal: number | null;
    staffNote: string | null;
    handledBy: string | null;
    channelId: string | null;
    messageId: string | null;
  }>,
): PartnerOrder | null {
  const columns: Record<string, string> = {
    status: "status",
    quoteTotal: "quote_total",
    staffNote: "staff_note",
    handledBy: "handled_by",
    channelId: "channel_id",
    messageId: "message_id",
  };
  const assignments = ["updated_at = @updatedAt"];
  const params: Record<string, unknown> = { id, updatedAt: Date.now() };
  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    params[key] = value;
  }
  getDatabase()
    .prepare(`UPDATE partner_orders SET ${assignments.join(", ")} WHERE id = @id`)
    .run(params);
  return getOrder(id);
}

/** What an order comes to at catalogue prices, where every line has one. */
export function estimateOf(order: { lines: OrderLine[] }): number | null {
  if (order.lines.length === 0 || order.lines.some((line) => line.priceEach === null)) return null;
  return order.lines.reduce((sum, line) => sum + line.quantity * (line.priceEach ?? 0), 0);
}

// --- Payment links ----------------------------------------------------------------

export interface OrderPayment {
  paymentId: string;
  orderId: number;
  guildId: string;
  link: string;
  amount: number;
  madeBy: string;
  createdAt: number;
  paidAt: number | null;
}

interface PaymentDbRow {
  payment_id: string;
  order_id: number;
  guild_id: string;
  link: string;
  amount: number;
  made_by: string;
  created_at: number;
  paid_at: number | null;
}

function toPayment(row: PaymentDbRow): OrderPayment {
  return {
    paymentId: row.payment_id,
    orderId: row.order_id,
    guildId: row.guild_id,
    link: row.link,
    amount: row.amount,
    madeBy: row.made_by,
    createdAt: row.created_at,
    paidAt: row.paid_at,
  };
}

export function addPayment(input: Omit<OrderPayment, "paidAt" | "createdAt">): OrderPayment {
  getDatabase()
    .prepare(
      `INSERT INTO partner_order_payments (payment_id, order_id, guild_id, link, amount, made_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(input.paymentId, input.orderId, input.guildId, input.link, input.amount, input.madeBy, Date.now());
  return paymentById(input.paymentId)!;
}

export function paymentById(paymentId: string): OrderPayment | null {
  const row = getDatabase()
    .prepare("SELECT * FROM partner_order_payments WHERE payment_id = ?")
    .get(paymentId) as PaymentDbRow | undefined;
  return row ? toPayment(row) : null;
}

/** Newest first. */
export function paymentsFor(orderId: number): OrderPayment[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM partner_order_payments WHERE order_id = ? ORDER BY created_at DESC")
      .all(orderId) as PaymentDbRow[]
  ).map(toPayment);
}

/** The links made for orders, in any server, among these payment ids. */
export function orderPaymentsWithIds(ids: readonly string[]): Map<string, OrderPayment> {
  return new Map(
    rowsWithIds<PaymentDbRow>("partner_order_payments", "payment_id", ids).map((row) => [row.payment_id, toPayment(row)]),
  );
}

/** Whether any order link is still waiting to be paid. */
export function anyUnpaidLinks(): boolean {
  return Boolean(
    getDatabase().prepare("SELECT 1 FROM partner_order_payments WHERE paid_at IS NULL LIMIT 1").get(),
  );
}

/** False if it was already marked. */
export function markPaymentPaid(paymentId: string, paidAt: number): boolean {
  return (
    getDatabase()
      .prepare("UPDATE partner_order_payments SET paid_at = ? WHERE payment_id = ? AND paid_at IS NULL")
      .run(paidAt, paymentId).changes > 0
  );
}

/** When an order was paid, if it has been: its first paid link. */
export function paidAt(orderId: number): number | null {
  const row = getDatabase()
    .prepare("SELECT MIN(paid_at) AS at FROM partner_order_payments WHERE order_id = ? AND paid_at IS NOT NULL")
    .get(orderId) as { at: number | null };
  return row.at;
}
