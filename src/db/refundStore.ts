import { getDatabase } from "./schema.js";

/**
 * Money owed back, and what became of it.
 *
 * A refund is noted when the bot spots money it shouldn't keep without a
 * decision: a second payment for the same thing, votes paid after voting
 * closed, a paid entry cancelled, votes for an entry staff hid. Staff then
 * send it back through Fleeca, mark it refunded by hand, or keep it.
 */

export type RefundKind = "entry" | "votes" | "sponsor";
export type RefundCause = "paid-twice" | "late" | "over" | "cancelled" | "hidden" | "unapproved";
export type RefundStatus = "owed" | "sending" | "refunded" | "kept";

export interface Refund {
  id: number;
  guildId: string;
  kind: RefundKind;
  refId: number;
  cause: RefundCause;
  paymentId: string | null;
  amount: number;
  payerName: string | null;
  payerRouting: string | null;
  userId: string | null;
  reason: string;
  status: RefundStatus;
  how: "fleeca" | "hand" | null;
  transferId: string | null;
  note: string | null;
  settledBy: string | null;
  settledAt: number | null;
  createdAt: number;
}

interface RefundDbRow {
  id: number;
  guild_id: string;
  kind: string;
  ref_id: number;
  cause: string;
  payment_id: string | null;
  amount: number;
  payer_name: string | null;
  payer_routing: string | null;
  user_id: string | null;
  reason: string;
  status: string;
  how: string | null;
  transfer_id: string | null;
  note: string | null;
  settled_by: string | null;
  settled_at: number | null;
  created_at: number;
}

const toRefund = (row: RefundDbRow): Refund => ({
  id: row.id,
  guildId: row.guild_id,
  kind: row.kind as RefundKind,
  refId: row.ref_id,
  cause: row.cause as RefundCause,
  paymentId: row.payment_id,
  amount: row.amount,
  payerName: row.payer_name,
  payerRouting: row.payer_routing,
  userId: row.user_id,
  reason: row.reason,
  status: (["owed", "sending", "refunded", "kept"].includes(row.status) ? row.status : "owed") as RefundStatus,
  how: row.how === "fleeca" || row.how === "hand" ? row.how : null,
  transferId: row.transfer_id,
  note: row.note,
  settledBy: row.settled_by,
  settledAt: row.settled_at,
  createdAt: row.created_at,
});

/** Noted as owed, once: the same thing owed for the same reason and payment isn't noted twice. */
export function noteRefund(input: {
  guildId: string;
  kind: RefundKind;
  refId: number;
  cause: RefundCause;
  paymentId: string | null;
  amount: number;
  payerName: string | null;
  payerRouting: string | null;
  userId: string | null;
  reason: string;
}): Refund | null {
  const result = getDatabase()
    .prepare(
      `INSERT OR IGNORE INTO refunds
         (guild_id, kind, ref_id, cause, payment_id, amount, payer_name, payer_routing, user_id, reason, created_at)
       VALUES (@guildId, @kind, @refId, @cause, @paymentId, @amount, @payerName, @payerRouting, @userId, @reason, @now)`,
    )
    .run({ ...input, now: Date.now() });
  return result.changes > 0 ? getRefund(Number(result.lastInsertRowid)) : null;
}

export function getRefund(id: number): Refund | null {
  const row = getDatabase().prepare("SELECT * FROM refunds WHERE id = ?").get(id) as RefundDbRow | undefined;
  return row ? toRefund(row) : null;
}

/** Owed ones first, oldest first; then the rest, newest first. */
export function listRefunds(guildId: string, limit = 200): Refund[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM refunds WHERE guild_id = ?
         ORDER BY CASE status WHEN 'owed' THEN 0 WHEN 'sending' THEN 1 ELSE 2 END,
                  CASE WHEN status IN ('owed', 'sending') THEN created_at ELSE -COALESCE(settled_at, created_at) END
         LIMIT ?`,
      )
      .all(guildId, limit) as RefundDbRow[]
  ).map(toRefund);
}

export function countOwed(guildId: string): number {
  return (
    getDatabase().prepare("SELECT COUNT(*) AS n FROM refunds WHERE guild_id = ? AND status = 'owed'").get(guildId) as { n: number }
  ).n;
}

/** What's owed in all. */
export function owedTotal(guildId: string): number {
  return (
    getDatabase().prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM refunds WHERE guild_id = ? AND status = 'owed'").get(guildId) as {
      n: number;
    }
  ).n;
}

/** Claimed for sending: false if somebody else already has it, so it can't go twice. */
export function claimForSending(id: number): boolean {
  return getDatabase().prepare("UPDATE refunds SET status = 'sending' WHERE id = ? AND status = 'owed'").run(id).changes > 0;
}

/** Back to owed: the bank said no. */
export function releaseClaim(id: number, note: string): void {
  getDatabase().prepare("UPDATE refunds SET status = 'owed', note = ? WHERE id = ? AND status = 'sending'").run(note, id);
}

export function settleRefund(
  id: number,
  input: { status: "refunded" | "kept"; how: "fleeca" | "hand" | null; transferId: string | null; note: string | null; by: string | null; routing?: string | null },
): Refund | null {
  getDatabase()
    .prepare(
      `UPDATE refunds SET status = @status, how = @how, transfer_id = @transferId, note = @note, settled_by = @by,
              settled_at = @now, payer_routing = COALESCE(@routing, payer_routing)
       WHERE id = @id AND status IN ('owed', 'sending')`,
    )
    .run({ ...input, routing: input.routing ?? null, id, now: Date.now() });
  return getRefund(id);
}

/** Owed refunds for something, for a cause: to settle them when the cause goes away. */
export function owedFor(kind: RefundKind, refIds: readonly number[], cause: RefundCause): Refund[] {
  if (refIds.length === 0) return [];
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM refunds WHERE kind = ? AND cause = ? AND status = 'owed' AND ref_id IN (${refIds.map(() => "?").join(", ")})`,
      )
      .all(kind, cause, ...refIds) as RefundDbRow[]
  ).map(toRefund);
}

/** A donation given back: out of the totals and the donor's year. */
export function markDonationRefunded(paymentId: string): void {
  getDatabase().prepare("UPDATE donations SET refunded_at = ? WHERE payment_id = ? AND refunded_at IS NULL").run(Date.now(), paymentId);
}

/** The routing number the bank gave with a payment we recorded, if any. */
export function routingOfDonation(paymentId: string): string | null {
  const row = getDatabase().prepare("SELECT payer_routing FROM donations WHERE payment_id = ? LIMIT 1").get(paymentId) as
    | { payer_routing: string | null }
    | undefined;
  return row?.payer_routing ?? null;
}

/** Owed refunds nobody acted on, taken away because their reason has gone. */
export function dropOwed(ids: readonly number[]): void {
  if (ids.length === 0) return;
  getDatabase().prepare(`DELETE FROM refunds WHERE status = 'owed' AND id IN (${ids.map(() => "?").join(", ")})`).run(...ids);
}
