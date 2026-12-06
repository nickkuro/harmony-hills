import { getDatabase } from "./schema.js";

/**
 * Reimbursements: money an employee spent for the charity, out of their own
 * pocket, and is asking to have back. Canned goods for a pantry run, fuel for
 * a delivery.
 */

export type ReimbursementStatus = "pending" | "approved" | "denied" | "paid";

export const REIMBURSEMENT_STATUS_META: Record<ReimbursementStatus, { label: string; emoji: string; open: boolean }> = {
  pending: { label: "Waiting", emoji: "🕓", open: true },
  approved: { label: "Approved, to pay", emoji: "👍", open: true },
  denied: { label: "Denied", emoji: "⛔", open: false },
  paid: { label: "Paid", emoji: "✅", open: false },
};

export interface Reimbursement {
  id: number;
  guildId: string;
  userId: string;
  /** Their personnel file, when they asked. */
  recordId: number | null;
  /** The name on that file, kept so the request still reads right later. */
  name: string;
  amount: number;
  category: string;
  description: string;
  receiptUrl: string | null;
  spentAt: number;
  status: ReimbursementStatus;
  decidedBy: string | null;
  decidedAt: number | null;
  /** Why, on a denial; anything staff want to say, on an approval. */
  decisionNote: string | null;
  paidBy: string | null;
  paidAt: number | null;
  /** "fleeca" or "hand". */
  paidHow: string | null;
  /** The budget expense paying it recorded. */
  expenseId: number | null;
  createdAt: number;
}

interface ReimbursementDbRow {
  id: number;
  guild_id: string;
  user_id: string;
  record_id: number | null;
  name: string;
  amount: number;
  category: string;
  description: string;
  receipt_url: string | null;
  spent_at: number;
  status: string;
  decided_by: string | null;
  decided_at: number | null;
  decision_note: string | null;
  paid_by: string | null;
  paid_at: number | null;
  paid_how: string | null;
  expense_id: number | null;
  created_at: number;
}

function toReimbursement(row: ReimbursementDbRow): Reimbursement {
  return {
    id: row.id,
    guildId: row.guild_id,
    userId: row.user_id,
    recordId: row.record_id,
    name: row.name,
    amount: row.amount,
    category: row.category,
    description: row.description,
    receiptUrl: row.receipt_url,
    spentAt: row.spent_at,
    status: (["pending", "approved", "denied", "paid"].includes(row.status) ? row.status : "pending") as ReimbursementStatus,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at,
    decisionNote: row.decision_note,
    paidBy: row.paid_by,
    paidAt: row.paid_at,
    paidHow: row.paid_how,
    expenseId: row.expense_id,
    createdAt: row.created_at,
  };
}

export function createReimbursement(input: {
  guildId: string;
  userId: string;
  recordId: number | null;
  name: string;
  amount: number;
  category: string;
  description: string;
  receiptUrl: string | null;
  spentAt: number;
}): Reimbursement {
  const result = getDatabase()
    .prepare(
      `INSERT INTO reimbursements
         (guild_id, user_id, record_id, name, amount, category, description, receipt_url, spent_at, created_at)
       VALUES (@guildId, @userId, @recordId, @name, @amount, @category, @description, @receiptUrl, @spentAt, @now)`,
    )
    .run({ ...input, now: Date.now() });
  return getReimbursement(Number(result.lastInsertRowid))!;
}

export function getReimbursement(id: number): Reimbursement | null {
  const row = getDatabase().prepare("SELECT * FROM reimbursements WHERE id = ?").get(id) as
    | ReimbursementDbRow
    | undefined;
  return row ? toReimbursement(row) : null;
}

export function decide(id: number, status: "approved" | "denied", by: string, note: string | null): Reimbursement | null {
  getDatabase()
    .prepare("UPDATE reimbursements SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ?")
    .run(status, by, Date.now(), note, id);
  return getReimbursement(id);
}

export function markPaid(id: number, by: string, how: "fleeca" | "hand", expenseId: number): Reimbursement | null {
  getDatabase()
    .prepare("UPDATE reimbursements SET status = 'paid', paid_by = ?, paid_at = ?, paid_how = ?, expense_id = ? WHERE id = ?")
    .run(by, Date.now(), how, expenseId, id);
  return getReimbursement(id);
}

/** Every request, still-open ones first, newest first within each. */
export function listReimbursements(guildId: string, limit = 200): Reimbursement[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM reimbursements WHERE guild_id = ?
          ORDER BY status IN ('pending', 'approved') DESC, created_at DESC LIMIT ?`,
      )
      .all(guildId, limit) as ReimbursementDbRow[]
  ).map(toReimbursement);
}

export function reimbursementsFor(guildId: string, userId: string, limit = 50): Reimbursement[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM reimbursements WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(guildId, userId, limit) as ReimbursementDbRow[]
  ).map(toReimbursement);
}

/** Waiting on a decision or on payment: the dashboard's count. */
export function countOpen(guildId: string): number {
  const row = getDatabase()
    .prepare("SELECT COUNT(*) AS n FROM reimbursements WHERE guild_id = ? AND status IN ('pending', 'approved')")
    .get(guildId) as { n: number };
  return row.n;
}
