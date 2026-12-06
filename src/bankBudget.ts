import { formatMoney } from "./treasury.js";

/**
 * How many payment links the bot asks Fleeca for, and how amounts are read.
 *
 * Fleeca allows ten requests a minute across the whole bot, one of which the
 * payment watcher needs every minute to notice money arriving. Everything
 * that makes a link (the website's pay links, wholesale orders, event
 * entries) spends from the same budget, so the budget is kept here, once.
 */

/**
 * Bounds on what somebody can ask for. Not policy: they only stop a typo
 * becoming a link for eleven million dollars, or for nothing at all.
 */
const MIN_AMOUNT = 1;
const MAX_AMOUNT = 10_000_000;

/**
 * The ceiling across everybody: eight of Fleeca's ten a minute, leaving the
 * watcher its one and a little room.
 *
 * In memory rather than in the database on purpose: a restart clearing the
 * window is the right outcome, and the alternative is a table that grows
 * forever to record something that stops mattering after a minute.
 */
const GUILD_LIMIT = 8;
const GUILD_WINDOW_MS = 60_000;

const recentAsks: number[] = [];

/** Whether the ceiling across everybody has been reached. */
export function bankBusy(): boolean {
  const now = Date.now();
  while (recentAsks.length > 0 && now - recentAsks[0]! > GUILD_WINDOW_MS) {
    recentAsks.shift();
  }
  return recentAsks.length >= GUILD_LIMIT;
}

/** Notes a call to the bank against the budget. */
export function noteBankCall(): void {
  recentAsks.push(Date.now());
}

/** The amount, or the sentence explaining why it isn't one. */
export function parseAmount(raw: string): number | string {
  // People type money the way they say it, so the separators and the sign come
  // off before anything else looks at it.
  const cleaned = raw.trim().replace(/^\$/, "").replace(/[, ]/g, "");

  if (!/^\d+$/.test(cleaned)) {
    return "That doesn't look like an amount. Give me a whole number of dollars, like `5000`.";
  }

  const amount = Number(cleaned);

  if (amount < MIN_AMOUNT) {
    return "It'll have to be at least $1.";
  }
  if (amount > MAX_AMOUNT) {
    return `That's more than a link can carry. The most I can make one for is ${formatMoney(MAX_AMOUNT)} — speak to a member of staff for anything larger.`;
  }

  return amount;
}
