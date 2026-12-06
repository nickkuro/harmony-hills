import { monthNumber } from "./dates.js";
import type { TreasuryPeriod } from "./types.js";

/**
 * Calendar pay periods.
 *
 * Payroll is tracked against discrete, nameable periods — `2026-08`, `2026-W33`
 * — rather than a rolling window, because "has August been paid?" has to have an
 * answer. All boundaries are UTC, matching the rest of the bot.
 */

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export interface PeriodBounds {
  key: string;
  /** Inclusive start, epoch ms. */
  start: number;
  /** Exclusive end, epoch ms. */
  end: number;
  label: string;
}

/** Monday 00:00 UTC of the ISO week containing `ms`. */
function isoWeekStart(ms: number): number {
  const date = new Date(ms);
  const day = date.getUTCDay() || 7; // Sunday is 7, not 0
  const monday = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
  return monday - (day - 1) * 86_400_000;
}

/** ISO-8601 week number and week-year for a timestamp. */
function isoWeekOf(ms: number): { year: number; week: number } {
  const monday = new Date(isoWeekStart(ms));
  // The ISO week-year is the year containing that week's Thursday.
  const thursday = new Date(monday.getTime() + 3 * 86_400_000);
  const year = thursday.getUTCFullYear();

  const firstThursday = new Date(Date.UTC(year, 0, 4));
  const firstMonday = isoWeekStart(firstThursday.getTime());
  const week = Math.round((monday.getTime() - firstMonday) / (7 * 86_400_000)) + 1;

  return { year, week };
}

/** The key for whichever period contains `ms`. */
export function periodKeyFor(period: TreasuryPeriod, ms: number): string {
  if (period === "monthly") {
    const date = new Date(ms);
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  const { year, week } = isoWeekOf(ms);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Resolves a key to its bounds. Returns null if the key isn't valid. */
export function boundsForKey(
  period: TreasuryPeriod,
  key: string,
): PeriodBounds | null {
  if (period === "monthly") {
    const match = key.match(/^(\d{4})-(\d{2})$/);
    if (!match) return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12) return null;

    const start = Date.UTC(year, month - 1, 1);
    const end = Date.UTC(year, month, 1);
    return { key, start, end, label: `${MONTH_NAMES[month - 1]} ${year}` };
  }

  const match = key.match(/^(\d{4})-W(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const week = Number(match[2]);
  if (week < 1 || week > 53) return null;

  // Week 1 is the week containing 4 January.
  const firstMonday = isoWeekStart(Date.UTC(year, 0, 4));
  const start = firstMonday + (week - 1) * 7 * 86_400_000;
  const end = start + 7 * 86_400_000;

  // Guard against week 53 in a year that only has 52.
  if (periodKeyFor("weekly", start) !== key) return null;

  const from = new Date(start);
  const to = new Date(end - 86_400_000);
  const label =
    `Week ${week}, ${year} (${from.getUTCDate()} ${MONTH_NAMES[from.getUTCMonth()]!.slice(0, 3)}` +
    ` – ${to.getUTCDate()} ${MONTH_NAMES[to.getUTCMonth()]!.slice(0, 3)})`;

  return { key, start, end, label };
}

/** The period currently in progress. */
export function currentPeriod(
  period: TreasuryPeriod,
  now = Date.now(),
): PeriodBounds {
  return boundsForKey(period, periodKeyFor(period, now))!;
}

/**
 * The most recently completed period — the default for a payment run, since
 * you normally pay for a period once it has finished.
 */
export function previousPeriod(
  period: TreasuryPeriod,
  now = Date.now(),
): PeriodBounds {
  const current = currentPeriod(period, now);
  // One millisecond before this period began falls inside the previous one.
  return boundsForKey(period, periodKeyFor(period, current.start - 1))!;
}

/**
 * Reads a period from user input: `current`, `last`, a month as `AUG/2026`
 * or `08/2026`, or an explicit key like `2026-08` / `2026-W33`. Returns null
 * when it can't be understood — a month asked of a weekly scale among them.
 */
export function resolvePeriod(
  period: TreasuryPeriod,
  input: string | null,
  now = Date.now(),
): PeriodBounds | null {
  const text = (input ?? "last").trim().toLowerCase();

  if (text === "last" || text === "previous") return previousPeriod(period, now);
  if (text === "current" || text === "this") return currentPeriod(period, now);

  // A month written the way dates are written here, AUG/2026 or AUG 2026,
  // or month first in numbers, 08/2026. Read as the key it names.
  const named = /^([a-z]{3,9})[\s/.-]+(\d{4})$/.exec(text);
  const numeric = /^(\d{1,2})\/(\d{4})$/.exec(text);
  const month = named ? monthNumber(named[1]!) : numeric ? Number(numeric[1]) : undefined;
  const year = named?.[2] ?? numeric?.[2];
  if (month !== undefined && year && month >= 1 && month <= 12) {
    return boundsForKey(period, `${year}-${String(month).padStart(2, "0")}`);
  }

  // Accept a lowercase w from typing, and a bare month like 2026-8.
  const normalised = text
    .toUpperCase()
    .replace(/^(\d{4})-(\d)$/, (_m, y: string, m: string) => `${y}-0${m}`)
    .replace(/^(\d{4})-W(\d)$/, (_m, y: string, w: string) => `${y}-W0${w}`);

  return boundsForKey(period, normalised);
}
