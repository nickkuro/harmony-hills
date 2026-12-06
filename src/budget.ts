import * as store from "./db/store.js";
import { currentPeriod, type PeriodBounds } from "./periods.js";
import type { TreasuryPeriod } from "./types.js";

/**
 * What a period cost, against what it was meant to cost.
 *
 * Payroll already answers "what did we pay people". This answers the question
 * that comes after it, which is the one a treasurer is actually asked at a
 * board meeting: money in, money out, what the difference was, and which
 * category ate it.
 *
 * Everything here is read from what already happened — donations the bank saw,
 * payroll runs somebody settled, expenses somebody wrote down. Nothing is
 * projected and nothing is stored: the picture is rebuilt each time the page
 * is opened, so a receipt entered five minutes ago is in it.
 */

export interface BudgetLine {
  category: string;
  /** Spent in the window. Zero where the category is planned but untouched. */
  spent: number;
  /** How many receipts that was. */
  count: number;
  /** Planned for one period, or null where nobody has said. */
  target: number | null;
}

export interface BudgetPicture {
  period: TreasuryPeriod;
  bounds: PeriodBounds;
  /** Donations received in the window. */
  received: number;
  receivedCount: number;
  /** Salaries settled in the window. */
  payroll: number;
  payrollRuns: number;
  /** Everything else, from the receipts. */
  spent: number;
  spentCount: number;
  /** Payroll and receipts together. */
  out: number;
  /** In minus out. Negative is the normal state of a charity, not an alarm. */
  net: number;
  /** The categories, biggest spend first, planned-but-unspent last. */
  lines: BudgetLine[];
  /** Everything planned, for the categories that have a figure. */
  planned: number;
  /**
   * How far through the period we are, 0 to 1.
   *
   * A month that is a third gone having spent half its feed budget is not over
   * budget yet, and saying so would train people to ignore the page. This is
   * what lets the bar say "ahead of pace" instead of "over".
   */
  elapsed: number;
}

/** Where a category stands against its plan, once pace is taken into account. */
export type BudgetStanding = "over" | "ahead" | "within" | "unplanned";

export function standingFor(line: BudgetLine, elapsed: number): BudgetStanding {
  if (line.target === null) return "unplanned";
  if (line.spent > line.target) return "over";
  // A tenth of the period's slack, so a category does not flicker between
  // states every time somebody buys a bag of feed on a Tuesday.
  if (line.spent > line.target * Math.min(1, elapsed + 0.1)) return "ahead";
  return "within";
}

/**
 * Assembles the period's picture.
 *
 * `now` is only ever passed by tests; the elapsed fraction is the one thing
 * here that depends on the clock rather than on the window.
 */
export function buildBudget(
  guildId: string,
  period: TreasuryPeriod,
  bounds: PeriodBounds,
  now = Date.now(),
): BudgetPicture {
  const donations = store.getDonationTotalBetween(guildId, bounds.start, bounds.end);
  const payroll = store.getPayrollPaidBetween(guildId, bounds.start, bounds.end);
  const totals = store.getExpenseTotals(guildId, bounds.start, bounds.end);
  const targets = store.getBudgetTargets(guildId);

  const planFor = new Map(targets.map((target) => [target.category, target.amount]));

  const lines: BudgetLine[] = totals.map((row) => ({
    category: row.category,
    spent: row.total,
    count: row.count,
    target: planFor.get(row.category) ?? null,
  }));

  // A category budgeted and not spent is the most useful row on the page — it
  // is the money still there — so it is listed rather than left out for having
  // no receipts against it.
  for (const target of targets) {
    if (!lines.some((line) => line.category === target.category)) {
      lines.push({
        category: target.category,
        spent: 0,
        count: 0,
        target: target.amount,
      });
    }
  }

  const spent = lines.reduce((sum, line) => sum + line.spent, 0);
  const spentCount = lines.reduce((sum, line) => sum + line.count, 0);
  const out = payroll.total + spent;

  const span = bounds.end - bounds.start;
  const elapsed =
    span <= 0 ? 1 : Math.min(1, Math.max(0, (now - bounds.start) / span));

  return {
    period,
    bounds,
    received: donations.total,
    receivedCount: donations.count,
    payroll: payroll.total,
    payrollRuns: payroll.count,
    spent,
    spentCount,
    out,
    net: donations.total - out,
    lines,
    planned: targets.reduce((sum, target) => sum + target.amount, 0),
    elapsed,
  };
}

/**
 * The handful of periods worth offering in a picker.
 *
 * Backwards from the one in progress. Twelve months is a year of history and
 * twelve weeks is a quarter, which is about as far back as anybody looks
 * without knowing the exact key they want.
 */
export function recentPeriods(
  period: TreasuryPeriod,
  count = 12,
  now = Date.now(),
): PeriodBounds[] {
  const out: PeriodBounds[] = [currentPeriod(period, now)];

  while (out.length < count) {
    const previous = out[out.length - 1]!;
    // A millisecond before this one began falls inside the one before it.
    out.push(currentPeriod(period, previous.start - 1));
  }

  return out;
}
