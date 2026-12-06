import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import { parseDate } from "../dates.js";
import { formatMoney } from "../treasury.js";
import { EXPENSE_CATEGORIES, type ExpenseRow } from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Writing down what was spent.
 *
 * Deliberately small: an expense is one figure, one category and one line
 * saying what it was for. The one approval step there is lives in
 * reimbursements (src/ops/reimbursements.ts), for money staff spent out of
 * their own pockets; paying one back records it here like any other.
 */

/** The biggest single expense the form will take, as a guard against a typo. */
const MAX_AMOUNT = 100_000_000;

/** Reads a typed figure. Accepts `$1,200` as readily as `1200`. */
function readMoney(input: string): number | null {
  const text = input.trim().replace(/[$,\s]/g, "");
  if (!text) return null;

  const value = Number(text);
  if (!Number.isFinite(value)) return null;

  // Whole dollars. Fleeca deals in them and so does everything else here.
  return Math.round(value);
}

/** Categories to suggest: the ones in use, then the usual headings. */
export function categorySuggestions(guildId: string): string[] {
  const used = store.getExpenseCategories(guildId);
  const seen = new Set(used.map((name) => name.toLowerCase()));
  return [...used, ...EXPENSE_CATEGORIES.filter((name) => !seen.has(name.toLowerCase()))];
}

export interface ExpenseInput {
  amount: string;
  category: string;
  description: string;
  paidTo: string;
  receiptUrl: string;
  /** A date, or empty for today. */
  spentAt: string;
}

/** An expense as it will be written down, checked. */
export interface CheckedExpense {
  amount: number;
  category: string;
  description: string | null;
  paidTo: string | null;
  receiptUrl: string | null;
  spentAt: number;
}

/**
 * Reads and checks a typed expense without writing anything. Shared with
 * reimbursement requests, which are an expense somebody else paid first.
 */
export function checkExpense(input: ExpenseInput): OpResult<CheckedExpense> {
  const amount = readMoney(input.amount);
  if (amount === null) {
    return fail("I couldn't read that amount. A plain figure like `1200` or `$1,200`.");
  }
  if (amount <= 0) {
    return fail("An expense has to be more than nothing. Money coming *in* is a donation.");
  }
  if (amount > MAX_AMOUNT) {
    return fail(
      `${formatMoney(amount)} is more than this will take in one go. If that is genuinely one payment, split it by what it was for.`,
    );
  }

  const category = input.category.trim().slice(0, 60);
  if (!category) {
    return fail(
      "Every expense needs a category — it is the whole point of the page. Anything you like: `Feed and seed`, `Fuel`, `Repairs`.",
    );
  }

  let spentAt = startOfToday();
  if (input.spentAt.trim()) {
    const parsed = parseDate(input.spentAt);
    if (!parsed) {
      return fail("I couldn't read that date. Write it as `08/SEP/2026`, or `09/08/2026` month first.");
    }
    spentAt = Date.UTC(parsed.year, parsed.month - 1, parsed.day);
  }

  // A month ahead, so a card payment dated tomorrow is fine and a year typed
  // wrong is not: an expense in 2126 would sit in no period anybody opens.
  if (spentAt > Date.now() + 31 * 86_400_000) {
    return fail("That date is in the future. An expense is something already spent.");
  }

  return ok({
    amount,
    category,
    description: input.description.trim().slice(0, 300) || null,
    paidTo: input.paidTo.trim().slice(0, 100) || null,
    receiptUrl: input.receiptUrl.trim().slice(0, 500) || null,
    spentAt,
  });
}

export function recordExpense(
  client: Client,
  actorId: string,
  guildId: string,
  input: ExpenseInput,
): OpResult<ExpenseRow> {
  const checked = checkExpense(input);
  if (!checked.ok) return checked;
  const { amount, category } = checked.value;

  const expense = store.recordExpense({ guildId, ...checked.value, recordedBy: actorId });

  logAction(client, {
    guildId,
    actorId,
    action: "budget.expense",
    summary: `Recorded ${formatMoney(amount)} spent on ${category}`,
    level: "important",
    target: `Expense #${expense.id}`,
    details: [
      { name: "Amount", value: formatMoney(amount) },
      { name: "Category", value: category },
      ...(expense.paidTo ? [{ name: "Paid to", value: expense.paidTo }] : []),
      ...(expense.description
        ? [{ name: "What for", value: expense.description }]
        : []),
    ],
  });

  return ok(expense, [
    `${formatMoney(amount)} recorded against **${category}**.`,
    ...(expense.receiptUrl ? [] : ["No receipt linked. Worth adding one while you remember where it is."]),
  ]);
}

/**
 * Strikes an expense off.
 *
 * A hard delete rather than a struck-through row: these are typed by hand and
 * the mistakes are typos, not disputed transactions. What it was stays in the
 * audit log, which is where a question about a vanished figure gets answered.
 */
export function removeExpense(
  client: Client,
  actorId: string,
  expense: ExpenseRow,
): OpResult<ExpenseRow> {
  if (!store.deleteExpense(expense.id)) {
    return fail("That expense is already gone.");
  }

  logAction(client, {
    guildId: expense.guildId,
    actorId,
    action: "budget.expense.remove",
    summary: `Removed ${formatMoney(expense.amount)} from ${expense.category}`,
    level: "important",
    target: `Expense #${expense.id}`,
    details: [
      { name: "Amount", value: formatMoney(expense.amount) },
      { name: "Category", value: expense.category },
      ...(expense.description
        ? [{ name: "What it said", value: expense.description }]
        : []),
    ],
  });

  return ok(expense, [
    `${formatMoney(expense.amount)} taken off **${expense.category}**.`,
  ]);
}

/** Sets what a category is meant to cost in a period. Zero clears it. */
export function setTarget(
  client: Client,
  actorId: string,
  guildId: string,
  input: { category: string; amount: string },
): OpResult<{ category: string; amount: number }> {
  const category = input.category.trim().slice(0, 60);
  if (!category) return fail("Which category is the figure for?");

  const amount = readMoney(input.amount);
  if (amount === null) {
    return fail("I couldn't read that figure. A plain number, or `0` to drop the plan.");
  }
  if (amount < 0) return fail("A plan cannot be a negative number.");
  if (amount > MAX_AMOUNT) return fail("That figure is larger than this will take.");

  store.setBudgetTarget({ guildId, category, amount, setBy: actorId });

  logAction(client, {
    guildId,
    actorId,
    action: "budget.target",
    summary:
      amount === 0
        ? `Dropped the plan for ${category}`
        : `Planned ${formatMoney(amount)} for ${category}`,
    level: "important",
    target: category,
    details: [{ name: "Planned", value: amount === 0 ? "nothing" : formatMoney(amount) }],
  });

  return ok({ category, amount }, [
    amount === 0
      ? `**${category}** no longer has a planned figure.`
      : `**${category}** is planned at ${formatMoney(amount)} a period.`,
  ]);
}

/** Midnight UTC today, the default date on the form. */
function startOfToday(now = Date.now()): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}
