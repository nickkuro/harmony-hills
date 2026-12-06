import { parseDate, startOfDate } from "./dates.js";

/**
 * Parsing and formatting for shift times.
 *
 * Everything is UTC, matching how the bot already records consent dates. Posts
 * render as Discord timestamps, so members see their own local time regardless
 * of what staff typed.
 */

export type TimeParseResult =
  | { ok: true; startsAt: number }
  | { ok: false; error: string };

const RELATIVE = /^(?:in\s+|\+)?((?:\d+\s*[dhm]\s*)+)$/i;

/** What staff add to say a time is the server's: dropped, since every time here is. */
const ZONE = /(?:\s+|\s*\()(?:utc|gmt|server\s*time)\s*\)?\s*$/i;

/** A 12-hour time: `7pm`, `7 PM`, `7:30pm`, `7.30 p.m.`. */
const TWELVE_HOUR = /\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?\s*m\.?(?=\s|,|$)/gi;

/**
 * The time as typed, with any 12-hour time made 24-hour (`7:30pm` → `19:30`)
 * and a trailing "UTC" or "server time" taken off, ready for the readers
 * below; or why it can't be.
 */
function normalise(input: string): { ok: true; text: string } | { ok: false; error: string } {
  let bad = false;
  const text = input
    .trim()
    .replace(ZONE, "")
    .replace(TWELVE_HOUR, (_match, h: string, m: string | undefined, half: string) => {
      const hours = Number(h);
      const minutes = Number(m ?? 0);
      if (hours < 1 || hours > 12 || minutes > 59) bad = true;
      const pm = half.toLowerCase() === "p";
      const hours24 = (hours % 12) + (pm ? 12 : 0);
      return `${String(hours24).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
    })
    .trim();
  return bad ? { ok: false, error: "That isn't a valid time of day: 12-hour times run from 1 to 12, like `7pm`." } : { ok: true, text };
}
const RELATIVE_PART = /(\d+)\s*([dhm])/gi;

/**
 * Accepts, all in UTC (the server's time):
 *   `in 2h`, `+90m`, `1h30m`   — relative to now
 *   `25/SEP/2026 19:00`        — absolute date and time, the GTA:World way
 *   `09/25/2026 19:00`         — or American, month first
 *   `19:00 25/SEP/2026`        — either way round
 *   `2026-09-25 19:00`         — or ISO
 *   `19:00`                    — today, or tomorrow if it has passed
 *   `7pm`, `7:30 PM`           — 12-hour, anywhere a 24-hour time goes
 *   `1786595300`               — a raw Unix timestamp in seconds
 *   `<t:1786595300:F>`         — a Discord timestamp, pasted in
 * A trailing `UTC` or `server time` is fine, and changes nothing.
 */
export function parseShiftStart(input: string, now = Date.now()): TimeParseResult {
  const normalised = normalise(input);
  if (!normalised.ok) return normalised;
  const text = normalised.text;
  if (!text) return { ok: false, error: "No start time given." };

  // Discord timestamp markup, e.g. <t:1786595300:F>
  const discordStamp = text.match(/^<t:(\d+)(?::[a-zA-Z])?>$/);
  if (discordStamp) {
    return finalise(Number(discordStamp[1]) * 1000, now);
  }

  // Bare Unix seconds. Bounded so a stray year like "2026" isn't read as one.
  if (/^\d{9,11}$/.test(text)) {
    return finalise(Number(text) * 1000, now);
  }

  const relative = text.match(RELATIVE);
  if (relative) {
    let ms = 0;
    let matched = false;
    for (const part of relative[1]!.matchAll(RELATIVE_PART)) {
      matched = true;
      const value = Number(part[1]);
      const unit = part[2]!.toLowerCase();
      ms += value * (unit === "d" ? 86400000 : unit === "h" ? 3600000 : 60000);
    }
    if (matched && ms > 0) return finalise(now + ms, now);
  }

  // YYYY-MM-DD HH:MM (or with T, and optional seconds)
  const absolute = text.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?$/,
  );
  if (absolute) {
    const [, y, mo, d, h, mi, s] = absolute;
    const ms = Date.UTC(
      Number(y),
      Number(mo) - 1,
      Number(d),
      Number(h),
      Number(mi),
      Number(s ?? 0),
    );
    if (Number.isNaN(ms)) {
      return { ok: false, error: "That date doesn't exist." };
    }
    return finalise(ms, now);
  }

  // A date in any form `parseDate` reads — 25/SEP/2026, 09/25/2026, 25 Sep
  // 2026 — beside a time, on either side of it.
  const dateThenTime = text.match(/^(.+?)[\s,]+(\d{1,2}):(\d{2})(?:\s*utc)?$/i);
  const timeThenDate = text.match(/^(\d{1,2}):(\d{2})(?:\s*utc)?[\s,]+(.+)$/i);
  const pair = dateThenTime
    ? { date: dateThenTime[1]!, hours: dateThenTime[2]!, minutes: dateThenTime[3]! }
    : timeThenDate
      ? { date: timeThenDate[3]!, hours: timeThenDate[1]!, minutes: timeThenDate[2]! }
      : null;
  if (pair) {
    const date = parseDate(pair.date);
    const hours = Number(pair.hours);
    const minutes = Number(pair.minutes);
    if (!date) {
      return {
        ok: false,
        error: "I couldn't read that date. Write it as `25/SEP/2026`, or `09/25/2026` month first.",
      };
    }
    if (hours > 23 || minutes > 59) {
      return { ok: false, error: "That isn't a valid time of day." };
    }
    return finalise(startOfDate(date) + hours * 3600000 + minutes * 60000, now);
  }

  // HH:MM — today if still ahead, otherwise tomorrow.
  const timeOnly = text.match(/^(\d{1,2}):(\d{2})$/);
  if (timeOnly) {
    const hours = Number(timeOnly[1]);
    const minutes = Number(timeOnly[2]);
    if (hours > 23 || minutes > 59) {
      return { ok: false, error: "That isn't a valid time of day." };
    }

    const today = new Date(now);
    let ms = Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate(),
      hours,
      minutes,
    );
    if (ms <= now) ms += 86400000;
    return finalise(ms, now);
  }

  return {
    ok: false,
    error:
      "I couldn't read that time. Try `7pm`, `19:00`, `in 2h`, or `25/SEP/2026 7pm`. All times are UTC, the server's time.",
  };
}

/**
 * A time that comes after `base`, like the public's arrival after the
 * workers': `in 1h` or `1h` is that long after it, `18:00` is that time on
 * base's day (or the day after, if that's earlier than base), and anything
 * with a date is read as it stands.
 */
export function parseAfter(input: string, base: number): TimeParseResult {
  const normalised = normalise(input);
  if (!normalised.ok) return normalised;
  const text = normalised.text;
  const relative = text.match(RELATIVE);
  if (relative) {
    let ms = 0;
    for (const part of relative[1]!.matchAll(RELATIVE_PART)) {
      const value = Number(part[1]);
      const unit = part[2]!.toLowerCase();
      ms += value * (unit === "d" ? 86400000 : unit === "h" ? 3600000 : 60000);
    }
    return ms > 0 ? { ok: true, startsAt: base + ms } : { ok: false, error: "That isn't a length of time." };
  }
  const timeOnly = text.match(/^(\d{1,2}):(\d{2})(?:\s*utc)?$/i);
  if (timeOnly) {
    const hours = Number(timeOnly[1]);
    const minutes = Number(timeOnly[2]);
    if (hours > 23 || minutes > 59) return { ok: false, error: "That isn't a valid time of day." };
    const day = new Date(base);
    let ms = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hours, minutes);
    if (ms < base) ms += 86400000;
    return { ok: true, startsAt: ms };
  }
  return parseShiftStart(text);
}

function finalise(ms: number, now: number): TimeParseResult {
  if (!Number.isFinite(ms)) {
    return { ok: false, error: "That isn't a valid time." };
  }
  if (ms < now - 60_000) {
    return { ok: false, error: "That time has already passed." };
  }
  if (ms > now + 365 * 86400000) {
    return { ok: false, error: "That's more than a year away." };
  }
  return { ok: true, startsAt: ms };
}

/** `<t:…:F>` — an absolute time rendered in each viewer's own timezone. */
export function discordTime(ms: number, style: "F" | "f" | "R" | "t" = "F"): string {
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}

/** Human duration, e.g. `2h 30m`. */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours && mins) return `${hours}h ${mins}m`;
  if (hours) return `${hours}h`;
  return `${mins}m`;
}

/** Parses a duration option like `90`, `1h30m`, `2h`. Returns null if unreadable. */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase();
  if (!text) return null;

  if (/^\d+$/.test(text)) {
    const value = Number(text);
    return value > 0 && value <= 1440 ? value : null;
  }

  let total = 0;
  let matched = false;
  for (const part of text.matchAll(/(\d+)\s*([hm])/g)) {
    matched = true;
    total += Number(part[1]) * (part[2] === "h" ? 60 : 1);
  }

  return matched && total > 0 && total <= 1440 ? total : null;
}
