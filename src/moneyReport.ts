import { getDatabase } from "./db/schema.js";
import * as store from "./db/store.js";
import { csvCell } from "./registrationExport.js";

/**
 * A calendar month of money on one page: what came into the account and
 * from where, what went out (payroll, spending against the budget), refunds,
 * and how it compares with the months before. And the same as a spreadsheet,
 * a line per payment, for whoever keeps the books.
 *
 * Money in is what reached the Fleeca account, the same count the budget
 * uses: live, successful payments, less any refunded. Each payment is put
 * down to what it paid for by the link it came through; one that came
 * through none of ours is a direct payment.
 */

export type InSource = "donation" | "paylink-gift" | "paylink-sale" | "entry" | "vote" | "sponsor" | "order" | "shop";

export const IN_SOURCE_LABEL: Record<InSource, string> = {
  donation: "Direct payments",
  "paylink-gift": "Payment links (gifts)",
  "paylink-sale": "Payment links (sales)",
  entry: "Registration entries",
  vote: "Votes",
  sponsor: "Sponsors",
  order: "Wholesale orders",
  shop: "Shop orders",
};

/** Which of these were gifts rather than sales, for the "given" figure. */
const GIVING: InSource[] = ["paylink-gift", "sponsor"];

export interface MonthBounds {
  /** `2026-12`. */
  key: string;
  year: number;
  /** 1 to 12. */
  month: number;
  start: number;
  end: number;
  label: string;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function monthBounds(year: number, month: number): MonthBounds {
  const start = Date.UTC(year, month - 1, 1);
  const end = Date.UTC(year, month, 1);
  return { key: `${year}-${String(month).padStart(2, "0")}`, year, month, start, end, label: `${MONTHS[month - 1]} ${year}` };
}

/** The month a key names, or null for one that isn't a month. */
export function parseMonth(key: string | undefined): MonthBounds | null {
  const match = /^(\d{4})-(\d{2})$/.exec(key ?? "");
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  return monthBounds(year, month);
}

export function monthOf(ms: number): MonthBounds {
  const at = new Date(ms);
  return monthBounds(at.getUTCFullYear(), at.getUTCMonth() + 1);
}

export function previousMonth(bounds: MonthBounds): MonthBounds {
  return bounds.month === 1 ? monthBounds(bounds.year - 1, 12) : monthBounds(bounds.year, bounds.month - 1);
}

export function nextMonth(bounds: MonthBounds): MonthBounds {
  return bounds.month === 12 ? monthBounds(bounds.year + 1, 1) : monthBounds(bounds.year, bounds.month + 1);
}

export interface InLine {
  at: number;
  source: InSource;
  payer: string | null;
  description: string | null;
  amount: number;
  paymentId: string;
}

interface InRow {
  payment_id: string;
  amount: number;
  payer_name: string | null;
  description: string | null;
  at: number;
  link_donation: number | null;
  is_entry: number | null;
  is_vote: number | null;
  is_sponsor: number | null;
  is_order: number | null;
  is_shop: number | null;
}

/** Every payment into the account in a window, each put down to what it paid for. */
export function moneyIn(guildId: string, start: number, end: number): InLine[] {
  const rows = getDatabase()
    .prepare(
      `SELECT d.payment_id, d.amount, d.payer_name, d.description, COALESCE(d.paid_at, d.seen_at) AS at,
              pl.donation AS link_donation,
              (SELECT 1 FROM registration_payments r WHERE r.payment_id = d.payment_id) AS is_entry,
              (SELECT 1 FROM registration_vote_payments v WHERE v.payment_id = d.payment_id) AS is_vote,
              (SELECT 1 FROM sponsor_payments s WHERE s.payment_id = d.payment_id) AS is_sponsor,
              (SELECT 1 FROM partner_order_payments o WHERE o.payment_id = d.payment_id) AS is_order,
              (SELECT 1 FROM shop_order_payments sp WHERE sp.payment_id = d.payment_id) AS is_shop
         FROM donations d
         LEFT JOIN pay_link_payments pl ON pl.payment_id = d.payment_id
        WHERE d.guild_id = ? AND d.status = 'payment_successful' AND d.mode = 'live' AND d.refunded_at IS NULL
          AND COALESCE(d.paid_at, d.seen_at) >= ? AND COALESCE(d.paid_at, d.seen_at) < ?
        ORDER BY at`,
    )
    .all(guildId, start, end) as InRow[];
  return rows.map((row) => ({
    at: row.at,
    source:
      row.link_donation !== null
        ? row.link_donation
          ? "paylink-gift"
          : "paylink-sale"
        : row.is_entry
          ? "entry"
          : row.is_vote
            ? "vote"
            : row.is_sponsor
              ? "sponsor"
              : row.is_order
                ? "order"
                : row.is_shop
                  ? "shop"
                  : "donation",
    payer: row.payer_name,
    description: row.description,
    amount: row.amount,
    paymentId: row.payment_id,
  }));
}

export interface PayrollOut {
  id: number;
  periodKey: string;
  paidAt: number;
  headcount: number;
  total: number;
}

export interface ExpenseLine {
  category: string;
  spent: number;
  count: number;
  /** The budget's monthly line for it, if it has one. */
  target: number | null;
}

export interface MonthTotals {
  bounds: MonthBounds;
  in: number;
  out: number;
  net: number;
}

export interface MonthReport {
  bounds: MonthBounds;
  incoming: InLine[];
  bySource: { source: InSource; count: number; total: number }[];
  in: number;
  /** Of what came in, what was given rather than bought. */
  given: number;
  payroll: PayrollOut[];
  payrollTotal: number;
  expenses: ExpenseLine[];
  expensesTotal: number;
  /** Paid reimbursements, which are among the expenses. */
  reimbursed: { count: number; total: number };
  out: number;
  net: number;
  refunds: { sent: number; sentTotal: number; owedNow: number; owedTotal: number };
  /** The budget is monthly: its lines only line up with a month when it is. */
  budgetMonthly: boolean;
  /** The year to this month, oldest first. */
  trend: MonthTotals[];
}

function outTotals(guildId: string, start: number, end: number): number {
  return store.getPayrollPaidBetween(guildId, start, end).total + store.getExpenseTotals(guildId, start, end).reduce((total, row) => total + row.total, 0);
}

export function buildMonthReport(guildId: string, bounds: MonthBounds): MonthReport {
  const db = getDatabase();
  const incoming = moneyIn(guildId, bounds.start, bounds.end);
  const bySource = (Object.keys(IN_SOURCE_LABEL) as InSource[])
    .map((source) => {
      const lines = incoming.filter((line) => line.source === source);
      return { source, count: lines.length, total: lines.reduce((total, line) => total + line.amount, 0) };
    })
    .filter((row) => row.count > 0);
  const inTotal = incoming.reduce((total, line) => total + line.amount, 0);

  const payroll = (
    db
      .prepare(
        `SELECT id, period_key, paid_at, headcount, total_amount FROM payroll_runs
          WHERE guild_id = ? AND state = 'paid' AND paid_at >= ? AND paid_at < ? ORDER BY paid_at`,
      )
      .all(guildId, bounds.start, bounds.end) as { id: number; period_key: string; paid_at: number; headcount: number; total_amount: number }[]
  ).map((row) => ({ id: row.id, periodKey: row.period_key, paidAt: row.paid_at, headcount: row.headcount, total: row.total_amount }));
  const payrollTotal = payroll.reduce((total, run) => total + run.total, 0);

  const config = store.getConfig(guildId);
  const budgetMonthly = config.treasuryPeriod === "monthly";
  const targets = new Map(store.getBudgetTargets(guildId).map((target) => [target.category, target.amount]));
  const expenses: ExpenseLine[] = store.getExpenseTotals(guildId, bounds.start, bounds.end).map((row) => ({
    category: row.category,
    spent: row.total,
    count: row.count,
    target: budgetMonthly ? targets.get(row.category) ?? null : null,
  }));
  if (budgetMonthly) {
    for (const [category, amount] of targets) {
      if (!expenses.some((line) => line.category === category)) expenses.push({ category, spent: 0, count: 0, target: amount });
    }
  }
  expenses.sort((a, b) => b.spent - a.spent || a.category.localeCompare(b.category));
  const expensesTotal = expenses.reduce((total, line) => total + line.spent, 0);

  const reimbursed = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total FROM reimbursements
        WHERE guild_id = ? AND status = 'paid' AND paid_at >= ? AND paid_at < ?`,
    )
    .get(guildId, bounds.start, bounds.end) as { count: number; total: number };

  const sent = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total FROM refunds
        WHERE guild_id = ? AND status = 'refunded' AND settled_at >= ? AND settled_at < ?`,
    )
    .get(guildId, bounds.start, bounds.end) as { count: number; total: number };
  const owed = db
    .prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total FROM refunds WHERE guild_id = ? AND status IN ('owed', 'sending')`)
    .get(guildId) as { count: number; total: number };

  const trend: MonthTotals[] = [];
  let month = bounds;
  for (let i = 0; i < 12; i += 1) {
    const received = store.getDonationTotalBetween(guildId, month.start, month.end).total;
    const out = outTotals(guildId, month.start, month.end);
    trend.unshift({ bounds: month, in: received, out, net: received - out });
    month = previousMonth(month);
  }

  // Months before anything happened at all are left off, so a new account's
  // year doesn't open with a column of noughts. This month always stays.
  while (trend.length > 1 && trend[0]!.in === 0 && trend[0]!.out === 0) trend.shift();

  const out = payrollTotal + expensesTotal;
  return {
    bounds,
    incoming,
    bySource,
    in: inTotal,
    given: incoming.filter((line) => GIVING.includes(line.source)).reduce((total, line) => total + line.amount, 0),
    payroll,
    payrollTotal,
    expenses,
    expensesTotal,
    reimbursed,
    out,
    net: inTotal - out,
    refunds: { sent: sent.count, sentTotal: sent.total, owedNow: owed.count, owedTotal: owed.total },
    budgetMonthly,
    trend,
  };
}

const iso = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16);

/** The month a line at a time: every payment in, every payroll run, every expense. */
export function monthCsv(guildId: string, report: MonthReport): string {
  const rows: unknown[][] = [["Date (UTC)", "Direction", "Kind", "Who", "What", "Amount", "Reference"]];
  const lines: { at: number; row: unknown[] }[] = [];
  for (const line of report.incoming) {
    lines.push({ at: line.at, row: [iso(line.at), "In", IN_SOURCE_LABEL[line.source], line.payer ?? "", line.description ?? "", line.amount, line.paymentId] });
  }
  for (const run of report.payroll) {
    lines.push({ at: run.paidAt, row: [iso(run.paidAt), "Out", "Payroll", `${run.headcount} people`, `Payroll run #${run.id}, ${run.periodKey}`, -run.total, `run-${run.id}`] });
  }
  for (const expense of store.getExpenses(guildId, { start: report.bounds.start, end: report.bounds.end, limit: 10_000 })) {
    lines.push({ at: expense.spentAt, row: [iso(expense.spentAt), "Out", expense.category, expense.paidTo ?? "", expense.description ?? "", -expense.amount, `expense-${expense.id}`] });
  }
  lines.sort((a, b) => a.at - b.at);
  rows.push(...lines.map((line) => line.row));
  rows.push([], ["", "", "Total in", "", "", report.in, ""], ["", "", "Total out", "", "", -report.out, ""], ["", "", "Net", "", "", report.net, ""]);
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
