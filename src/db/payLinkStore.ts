import { getDatabase } from "./schema.js";
import { rowsWithIds } from "./byIds.js";

/**
 * Named public payment links: `/pay/<name>` on the website, which makes a
 * fresh Fleeca link for a set amount on every visit and sends the visitor
 * straight to it. Printed or posted in-game for an event's tickets or entry,
 * or for giving a set amount.
 *
 * Every Fleeca link made is kept against its pay link, so a payment is known
 * to be a ticket rather than a donation whenever it is paid.
 */

export interface PayLink {
  id: number;
  guildId: string;
  /** The address part: `/pay/<name>`. Unique per server. */
  name: string;
  /** What the payer sees on the bank's page, if not made up from the rest. */
  label: string | null;
  amount: number;
  /** The event it belongs to, if any. */
  shiftId: number | null;
  /** Whether what's paid through it counts as giving. */
  donation: boolean;
  enabled: boolean;
  /** How many times it has sent somebody to the bank. */
  visits: number;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

interface PayLinkDbRow {
  id: number;
  guild_id: string;
  name: string;
  label: string | null;
  amount: number;
  shift_id: number | null;
  donation: number;
  enabled: number;
  visits: number;
  created_by: string;
  created_at: number;
  updated_at: number;
}

function toLink(row: PayLinkDbRow): PayLink {
  return {
    id: row.id,
    guildId: row.guild_id,
    name: row.name,
    label: row.label,
    amount: row.amount,
    shiftId: row.shift_id,
    donation: row.donation === 1,
    enabled: row.enabled === 1,
    visits: row.visits,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface PayLinkFields {
  name: string;
  label: string | null;
  amount: number;
  shiftId: number | null;
  donation: boolean;
}

export function createLink(input: PayLinkFields & { guildId: string; createdBy: string }): PayLink {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO pay_links (guild_id, name, label, amount, shift_id, donation, enabled, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
    )
    .run(
      input.guildId,
      input.name,
      input.label,
      input.amount,
      input.shiftId,
      input.donation ? 1 : 0,
      input.createdBy,
      now,
      now,
    );
  return getLink(Number(result.lastInsertRowid))!;
}

export function getLink(id: number): PayLink | null {
  const row = getDatabase().prepare("SELECT * FROM pay_links WHERE id = ?").get(id) as PayLinkDbRow | undefined;
  return row ? toLink(row) : null;
}

export function linkByName(guildId: string, name: string): PayLink | null {
  const row = getDatabase()
    .prepare("SELECT * FROM pay_links WHERE guild_id = ? AND name = ?")
    .get(guildId, name) as PayLinkDbRow | undefined;
  return row ? toLink(row) : null;
}

/** By name, or only those for one event. */
export function listLinks(guildId: string, shiftId?: number): PayLink[] {
  const rows =
    shiftId === undefined
      ? getDatabase().prepare("SELECT * FROM pay_links WHERE guild_id = ? ORDER BY name").all(guildId)
      : getDatabase()
          .prepare("SELECT * FROM pay_links WHERE guild_id = ? AND shift_id = ? ORDER BY name")
          .all(guildId, shiftId);
  return (rows as PayLinkDbRow[]).map(toLink);
}

export function updateLink(id: number, patch: Partial<PayLinkFields & { enabled: boolean }>): PayLink | null {
  const columns: Record<string, string> = {
    name: "name",
    label: "label",
    amount: "amount",
    shiftId: "shift_id",
    donation: "donation",
    enabled: "enabled",
  };
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column || value === undefined) continue;
    sets.push(`${column} = ?`);
    values.push(typeof value === "boolean" ? (value ? 1 : 0) : value);
  }
  if (sets.length === 0) return getLink(id);
  sets.push("updated_at = ?");
  values.push(Date.now(), id);
  getDatabase().prepare(`UPDATE pay_links SET ${sets.join(", ")} WHERE id = ?`).run(...values);
  return getLink(id);
}

/** Its Fleeca links stay behind, so a ticket paid later is still known for one. */
export function deleteLink(id: number): void {
  getDatabase().prepare("DELETE FROM pay_links WHERE id = ?").run(id);
}

/** A visit that was sent to the bank, with the link it was given. */
export function recordVisit(link: PayLink, paymentId: string): void {
  const db = getDatabase();
  db.transaction(() => {
    db.prepare(
      `INSERT OR IGNORE INTO pay_link_payments (payment_id, link_id, guild_id, amount, donation, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(paymentId, link.id, link.guildId, link.amount, link.donation ? 1 : 0, Date.now());
    db.prepare("UPDATE pay_links SET visits = visits + 1 WHERE id = ?").run(link.id);
  })();
}

export interface PayLinkPayment {
  paymentId: string;
  linkId: number;
  guildId: string;
  amount: number;
  donation: boolean;
  createdAt: number;
  paidAt: number | null;
}

interface PaymentDbRow {
  payment_id: string;
  link_id: number;
  guild_id: string;
  amount: number;
  donation: number;
  created_at: number;
  paid_at: number | null;
}

/** The Fleeca links pay links made, in any server, among these payment ids. */
export function paymentsWithIds(ids: readonly string[]): Map<string, PayLinkPayment> {
  const rows = rowsWithIds<PaymentDbRow>("pay_link_payments", "payment_id", ids);
  return new Map(
    rows.map((row) => [
      row.payment_id,
      {
        paymentId: row.payment_id,
        linkId: row.link_id,
        guildId: row.guild_id,
        amount: row.amount,
        donation: row.donation === 1,
        createdAt: row.created_at,
        paidAt: row.paid_at,
      },
    ]),
  );
}

/**
 * Whether a link made lately is still unpaid: worth reading the bank for even
 * where nobody watches donations. Older than a week, it's taken as abandoned.
 */
export function anyRecentUnpaid(): boolean {
  return Boolean(
    getDatabase()
      .prepare("SELECT 1 FROM pay_link_payments WHERE paid_at IS NULL AND created_at > ? LIMIT 1")
      .get(Date.now() - 7 * 24 * 60 * 60 * 1000),
  );
}

/** With what the bank says was paid, which is what the totals add up. */
export function markPaid(paymentId: string, paidAt: number, amount: number): boolean {
  return (
    getDatabase()
      .prepare("UPDATE pay_link_payments SET paid_at = ?, amount = ? WHERE payment_id = ? AND paid_at IS NULL")
      .run(paidAt, amount, paymentId).changes > 0
  );
}

export interface PayLinkTotals {
  paid: number;
  taken: number;
}

/** Payments made and money taken, per pay link. */
export function totalsFor(guildId: string): Map<number, PayLinkTotals> {
  const rows = getDatabase()
    .prepare(
      `SELECT link_id, COUNT(*) AS paid, COALESCE(SUM(amount), 0) AS taken
       FROM pay_link_payments WHERE guild_id = ? AND paid_at IS NOT NULL GROUP BY link_id`,
    )
    .all(guildId) as { link_id: number; paid: number; taken: number }[];
  return new Map(rows.map((row) => [row.link_id, { paid: row.paid, taken: row.taken }]));
}
