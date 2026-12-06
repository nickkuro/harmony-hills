/**
 * Date parsing and formatting.
 *
 * GTA:World writes dates as `DD/MMM/YYYY` — `25/SEP/2026` — and so does
 * everything here: every date shown, and the form every date box asks for.
 * People type dates freely all the same, so the parser takes that first and
 * American `MM/DD/YYYY` second; an all-numbers date is always read the
 * American way round, since `05/09/2026` has to mean one thing and that is the
 * one the form applicants are used to. ISO `2026-09-25` is read as well.
 */

const MONTH_NAMES = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

const MONTH_ALIASES: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

export interface ParsedDate {
  day: number;
  month: number;
  year: number;
}

function isValidDate(day: number, month: number, year: number): boolean {
  if (month < 1 || month > 12) return false;
  if (year < 1 || year > 9999) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day >= 1 && day <= daysInMonth;
}

/**
 * Parses a human-typed date. Returns null when the input can't be read as one.
 *
 * Accepted: `06/04/1990`, `6-4-1990`, `1990-06-04`, `04/JUN/1990`,
 * `4 June 1990`, `June 4, 1990`, `June 4 1990`.
 */
export function parseDate(input: string): ParsedDate | null {
  const text = input.trim().replace(/\s+/g, " ");
  if (!text) return null;

  // ISO-ish: YYYY-MM-DD or YYYY/MM/DD
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    return isValidDate(day, month, year) ? { day, month, year } : null;
  }

  // Numeric US ordering: MM/DD/YYYY (also accepts 2-digit years)
  const numeric = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (numeric) {
    const month = Number(numeric[1]);
    const day = Number(numeric[2]);
    const year = expandYear(Number(numeric[3]), numeric[3]!.length);
    return isValidDate(day, month, year) ? { day, month, year } : null;
  }

  // DD/MMM/YYYY and DD MMM YYYY
  const dayFirstNamed = text.match(
    /^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ,]+(\d{2,4})$/,
  );
  if (dayFirstNamed) {
    const day = Number(dayFirstNamed[1]);
    const month = MONTH_ALIASES[dayFirstNamed[2]!.toLowerCase()];
    const year = expandYear(Number(dayFirstNamed[3]), dayFirstNamed[3]!.length);
    if (month && isValidDate(day, month, year)) return { day, month, year };
    return null;
  }

  // MMM DD, YYYY
  const monthFirstNamed = text.match(
    /^([A-Za-z]{3,9})[-/. ]+(\d{1,2})(?:st|nd|rd|th)?[-/. ,]+(\d{2,4})$/,
  );
  if (monthFirstNamed) {
    const month = MONTH_ALIASES[monthFirstNamed[1]!.toLowerCase()];
    const day = Number(monthFirstNamed[2]);
    const year = expandYear(
      Number(monthFirstNamed[3]),
      monthFirstNamed[3]!.length,
    );
    if (month && isValidDate(day, month, year)) return { day, month, year };
    return null;
  }

  return null;
}

/** Turns a 2-digit year into a 4-digit one, biased to the past for birthdays. */
function expandYear(value: number, digits: number): number {
  if (digits >= 3) return value;
  const currentTwoDigit = new Date().getUTCFullYear() % 100;
  return value <= currentTwoDigit ? 2000 + value : 1900 + value;
}

/** Formats as `DD/MMM/YYYY`, e.g. `04/JUN/1990`. */
export function formatDate(date: ParsedDate): string {
  const day = String(date.day).padStart(2, "0");
  const month = MONTH_NAMES[date.month - 1];
  return `${day}/${month}/${date.year}`;
}

/**
 * A moment's UTC day, the GTA:World way: `25/SEP/2026`.
 *
 * Every date anybody reads is written like this, so a date on a record, a
 * date in a filter box and a date in a letter are all the same shape.
 */
export function formatDay(ms: number): string {
  const at = new Date(ms);
  return formatDate({
    day: at.getUTCDate(),
    month: at.getUTCMonth() + 1,
    year: at.getUTCFullYear(),
  });
}

/** A moment in UTC to the minute: `25/SEP/2026 19:00`. */
export function formatMoment(ms: number): string {
  const at = new Date(ms);
  const hh = String(at.getUTCHours()).padStart(2, "0");
  const mm = String(at.getUTCMinutes()).padStart(2, "0");
  return `${formatDay(ms)} ${hh}:${mm}`;
}

/** Midnight UTC at the start of a date. */
export function startOfDate(date: ParsedDate): number {
  return Date.UTC(date.year, date.month - 1, date.day);
}

/** The short name of a month, `SEP`, for anything that writes one. */
export function monthName(month: number): string {
  return MONTH_NAMES[month - 1] ?? "?";
}

/** A month name or abbreviation as its number, or undefined. */
export function monthNumber(name: string): number | undefined {
  return MONTH_ALIASES[name.toLowerCase()];
}

/** Today in the bot's timezone, as a `ParsedDate`. */
export function today(): ParsedDate {
  const now = new Date();
  return {
    day: now.getUTCDate(),
    month: now.getUTCMonth() + 1,
    year: now.getUTCFullYear(),
  };
}

/** Whole years between a date of birth and today. */
export function calculateAge(dob: ParsedDate, asOf: ParsedDate = today()): number {
  let age = asOf.year - dob.year;
  if (asOf.month < dob.month || (asOf.month === dob.month && asOf.day < dob.day)) {
    age -= 1;
  }
  return age;
}

/** True when the date is in the future relative to today. */
export function isFuture(date: ParsedDate, asOf: ParsedDate = today()): boolean {
  if (date.year !== asOf.year) return date.year > asOf.year;
  if (date.month !== asOf.month) return date.month > asOf.month;
  return date.day > asOf.day;
}
