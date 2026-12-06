import { formatDay, parseDate, type ParsedDate } from "./dates.js";
import { formatOffset, readTimezone } from "./timezones.js";

/**
 * Turning a time somebody typed into the same instant somewhere else: their
 * own time into UTC, the server's time, or UTC into theirs.
 *
 * Read loosely, the way people write times in a chat: `7pm`, `7:30 pm`,
 * `19:00`, `1930`, `noon`, `midnight`, with a day if they like: `tomorrow
 * 8am`, `06/DEC 7pm`, `06/DEC/2026 19:00`. A timezone is read by
 * `readTimezone`, so `EST`, `GMT+1`, `+5:30` and `Europe/London` all work,
 * the last with its daylight saving on the day in question.
 */

/** A time of day, and which day if they said. */
export interface Clock {
  hour: number;
  minute: number;
  /** Days on from today: 1 for "tomorrow", −1 for "yesterday". */
  dayOffset: number;
  /** A date they wrote, if any. Wins over `dayOffset`. */
  date: ParsedDate | null;
}

const DAY_WORDS: [RegExp, number][] = [
  [/\btomorrow\b|\btmrw?\b/, 1],
  [/\byesterday\b/, -1],
  [/\btoday\b|\btonight\b/, 0],
];

/** `06/DEC`, `6 dec`, `06/DEC/2026`, `2026-12-06`: the date part, wherever it sits. */
const DATE_PART = /\b(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/. ][a-z]{3,9}(?:[-/. ,]+\d{4})?)\b/;

/** Reads what somebody typed as a time, and maybe a day. Null when it isn't one. */
export function parseClock(raw: string, now = new Date()): Clock | null {
  let text = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!text) return null;

  let dayOffset = 0;
  for (const [pattern, offset] of DAY_WORDS) {
    if (pattern.test(text)) {
      dayOffset = offset;
      text = text.replace(pattern, " ");
      break;
    }
  }

  let date: ParsedDate | null = null;
  const datePart = DATE_PART.exec(text);
  if (datePart) {
    const written = datePart[1]!;
    // A date with no year is this year's.
    const withYear = /[a-z]$/.test(written) ? `${written}/${now.getUTCFullYear()}` : written;
    date = parseDate(withYear.replace(/ /g, "/"));
    if (!date) return null;
    text = text.replace(written, " ");
  }

  text = text.replace(/\bat\b|,|\bon\b/g, " ").replace(/\s+/g, " ").trim();
  let hour: number;
  let minute = 0;
  if (text === "noon" || text === "midday") hour = 12;
  else if (text === "midnight") hour = 0;
  else {
    const twelve = /^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a|p)$/.exec(text);
    const colon = /^(\d{1,2})[:.](\d{2})$/.exec(text);
    const compact = /^(\d{2})(\d{2})$/.exec(text);
    if (twelve) {
      hour = Number(twelve[1]);
      minute = Number(twelve[2] ?? 0);
      if (hour < 1 || hour > 12) return null;
      const pm = twelve[3]!.startsWith("p");
      hour = (hour % 12) + (pm ? 12 : 0);
    } else if (colon || compact) {
      const parts = (colon ?? compact)!;
      hour = Number(parts[1]);
      minute = Number(parts[2]);
    } else if (/^\d{1,2}$/.test(text)) {
      hour = Number(text);
    } else {
      return null;
    }
  }
  if (hour > 23 || minute > 59) return null;
  return { hour, minute, dayOffset, date };
}

/** A zone as it was read: its offset at the moment in question, and how to say it. */
export interface ZoneAt {
  offsetMinutes: number;
  /** `UTC−5`, or the IANA name with its offset: `Europe/London (UTC+1)`. */
  label: string;
}

/** A timezone someone typed, at a moment. Null when it can't be read. */
export function zoneAt(raw: string, at: Date): ZoneAt | null {
  const reading = readTimezone(raw, at);
  if (!reading || reading.offsetMinutes === null) return null;
  const offset = formatOffset(reading.offsetMinutes);
  const typed = raw.trim();
  // Their own words when they're a name, with the offset after; a bare offset is just that.
  const label = /[a-z]/i.test(typed) && typed.toUpperCase() !== offset ? `${typed} (${offset})` : offset;
  return { offsetMinutes: reading.offsetMinutes, label };
}

/** Whether a timezone someone typed can be read at all. */
export function isReadableZone(raw: string): boolean {
  return zoneAt(raw, new Date()) !== null;
}

/** The date a clock falls on, given what "today" is in the zone it's read in. */
function dayOf(clock: Clock, todayInZone: Date): { y: number; m: number; d: number } {
  if (clock.date) return { y: clock.date.year, m: clock.date.month - 1, d: clock.date.day };
  const day = new Date(Date.UTC(todayInZone.getUTCFullYear(), todayInZone.getUTCMonth(), todayInZone.getUTCDate() + clock.dayOffset));
  return { y: day.getUTCFullYear(), m: day.getUTCMonth(), d: day.getUTCDate() };
}

export interface Converted {
  /** The instant, in milliseconds. */
  at: number;
  /** Their zone at that instant, when there is one. */
  zone: ZoneAt | null;
}

/**
 * Somebody's own time into the instant it is. The offset is read on the day
 * itself, then again at the answer, so a time either side of a daylight
 * saving change lands where a clock on the wall would put it.
 */
export function fromLocal(clock: Clock, zoneRaw: string, now = new Date()): Converted | null {
  const first = zoneAt(zoneRaw, now);
  if (!first) return null;
  const today = new Date(now.getTime() + first.offsetMinutes * 60_000);
  const { y, m, d } = dayOf(clock, today);
  const wall = Date.UTC(y, m, d, clock.hour, clock.minute);
  let zone = zoneAt(zoneRaw, new Date(wall - first.offsetMinutes * 60_000)) ?? first;
  let at = wall - zone.offsetMinutes * 60_000;
  const settled = zoneAt(zoneRaw, new Date(at));
  if (settled && settled.offsetMinutes !== zone.offsetMinutes) {
    zone = settled;
    at = wall - zone.offsetMinutes * 60_000;
  }
  return { at, zone };
}

/** A UTC time into the instant it is; the zone, if known, to say it in theirs. */
export function fromUtc(clock: Clock, zoneRaw: string | null, now = new Date()): Converted {
  const { y, m, d } = dayOf(clock, now);
  const at = Date.UTC(y, m, d, clock.hour, clock.minute);
  return { at, zone: zoneRaw ? zoneAt(zoneRaw, new Date(at)) : null };
}

/** `7:00 PM`. */
export function twelveHourClock(hour: number, minute: number): string {
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** `19:00`. */
export function twentyFourClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** An instant as a wall clock and date somewhere: `7:00 PM (19:00)`, `05/DEC/2026`. */
export function wallAt(at: number, offsetMinutes: number): { clock: string; day: string } {
  const shifted = new Date(at + offsetMinutes * 60_000);
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  return {
    clock: `${twelveHourClock(hour, minute)} (${twentyFourClock(hour, minute)})`,
    day: formatDay(shifted.getTime()),
  };
}
