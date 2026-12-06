/**
 * Making sense of what people typed when asked where they play from.
 *
 * The box is free text, deliberately — it is an out-of-character courtesy, not
 * a form to be got right, and a dropdown of four hundred IANA zones would put
 * people off answering at all. The cost of that is what lands in it: `GMT+1`,
 * `+1`, `CET`, `Europe/Paris`, `uk`, `US Eastern`, `somewhere in Asia`.
 *
 * So this reads the ones it can, groups the rest by what was written, and
 * never throws any of it away. The point of the breakdown it feeds is "is
 * there anybody about at eight in the morning my time", and for that, five
 * people who all wrote something unreadable are still five people worth
 * knowing about.
 */

/** What one answer turned out to be. */
export interface ZoneReading {
  /**
   * Minutes east of UTC, or null when it could not be read.
   *
   * Minutes rather than hours because half-hour and quarter-hour zones are
   * real places with real people in them — India, Newfoundland, Nepal.
   */
  offsetMinutes: number | null;
  /** How the group reads: `UTC−5`, or their own words where unrecognised. */
  label: string;
}

const MINUTE_NAMES = new Map<string, number>([
  // Fixed abbreviations. Standard and summer time are listed separately and
  // taken at face value: somebody who wrote EST in January meant −5, and
  // second-guessing them would be worse than believing them.
  ["utc", 0],
  ["gmt", 0],
  ["z", 0],
  ["bst", 60],
  ["wet", 0],
  ["west", 60],
  ["cet", 60],
  ["cest", 120],
  ["eet", 120],
  ["eest", 180],
  ["msk", 180],
  ["ast", -240],
  ["adt", -180],
  ["nst", -210],
  ["ndt", -150],
  ["est", -300],
  ["edt", -240],
  ["cst", -360],
  ["cdt", -300],
  ["mst", -420],
  ["mdt", -360],
  ["pst", -480],
  ["pdt", -420],
  ["akst", -540],
  ["akdt", -480],
  ["hst", -600],
  ["brt", -180],
  ["sast", 120],
  ["ist", 330],
  ["pkt", 300],
  ["wib", 420],
  ["jst", 540],
  ["kst", 540],
  ["awst", 480],
  ["acst", 570],
  ["acdt", 630],
  ["aest", 600],
  ["aedt", 660],
  ["nzst", 720],
  ["nzdt", 780],
]);

/**
 * The phrases people actually type instead of a zone.
 *
 * Kept short on purpose. Every entry here is a guess on somebody's behalf, and
 * a wrong guess is worse than leaving their own words on the screen — so this
 * covers only the ones where there is no real ambiguity. "Australia" is not on
 * it, because Australia is three zones and picking one would put somebody in
 * the wrong half of the country.
 */
const PHRASES: [RegExp, number][] = [
  [/\b(uk|british|britain|england|london|scotland|wales)\b/, 0],
  [/\b(ireland|irish|dublin)\b/, 0],
  [/\b(us|usa|american?)?\s*eastern\b|\beast coast\b/, -300],
  [/\bus\s*central\b|\bcentral (us|time)\b/, -360],
  [/\bmountain\b/, -420],
  [/\b(us|usa)?\s*pacific\b|\bwest coast\b/, -480],
];

/** Whether the runtime recognises an IANA zone name, e.g. `Europe/Paris`. */
function ianaOffset(value: string, now: Date): number | null {
  if (!/^[A-Za-z]+\/[A-Za-z0-9_+\-/]+$/.test(value)) return null;

  try {
    const formatted = new Intl.DateTimeFormat("en-GB", {
      timeZone: value,
      timeZoneName: "longOffset",
    }).format(now);

    // "04/09/2026, GMT-04:00", or plain "GMT" at zero.
    const match = /GMT([+-])(\d{2}):(\d{2})/.exec(formatted);
    if (!match) return /GMT\b/.test(formatted) ? 0 : null;

    const sign = match[1] === "-" ? -1 : 1;
    return sign * (Number(match[2]) * 60 + Number(match[3]));
  } catch {
    // An unknown zone throws rather than returning anything, which is the
    // only way to ask this question.
    return null;
  }
}

/** `UTC`, `UTC+1`, `UTC−3:30`. A real minus sign, since it is being read. */
export function formatOffset(minutes: number): string {
  if (minutes === 0) return "UTC";

  const sign = minutes < 0 ? "−" : "+";
  const total = Math.abs(minutes);
  const hours = Math.floor(total / 60);
  const rest = total % 60;

  return `UTC${sign}${hours}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
}

/** Collapses whitespace and trims to something that will fit on a row. */
function tidy(raw: string): string {
  const text = raw.trim().replace(/\s+/g, " ");
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
}

/**
 * Reads one answer.
 *
 * Tried in order of how sure each step is: an exact zone name, then an
 * explicit offset, then an abbreviation, then a phrase. Anything left keeps
 * the words it came with.
 */
export function readTimezone(raw: string, now = new Date()): ZoneReading | null {
  const text = raw.trim();
  if (!text) return null;

  const iana = ianaOffset(text, now);
  if (iana !== null) {
    return { offsetMinutes: iana, label: formatOffset(iana) };
  }

  const lower = text.toLowerCase().replace(/\s+/g, " ");

  /*
   * An offset, however it was written: `utc+1`, `gmt -5`, `+05:30`, `-8`.
   * The hour is capped at 14 because that is as far east as anywhere is, and
   * an uncapped read would turn "GMT+2000" into a bucket of its own.
   */
  const offset = /^(?:utc|gmt)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/.exec(lower);
  if (offset) {
    const hours = Number(offset[2]);
    const minutes = Number(offset[3] ?? 0);
    if (hours <= 14 && minutes < 60) {
      const total = (offset[1] === "-" ? -1 : 1) * (hours * 60 + minutes);
      return { offsetMinutes: total, label: formatOffset(total) };
    }
  }

  /*
   * Abbreviations, but only where there are no digits left over. Without that
   * guard, stripping the punctuation out of "GMT+2000" leaves "gmt" and files
   * somebody who typed nonsense under UTC — a wrong answer wearing the
   * confidence of a right one. Anything with a number in it that got this far
   * was not an offset this understands, so it keeps its own words.
   */
  if (!/\d/.test(lower)) {
    const named = MINUTE_NAMES.get(lower.replace(/[^a-z]/g, ""));
    if (named !== undefined) {
      return { offsetMinutes: named, label: formatOffset(named) };
    }
  }

  for (const [pattern, minutes] of PHRASES) {
    if (pattern.test(lower)) {
      return { offsetMinutes: minutes, label: formatOffset(minutes) };
    }
  }

  return { offsetMinutes: null, label: tidy(text) };
}

/** One row of the breakdown. */
export interface ZoneGroup {
  label: string;
  count: number;
  /** Null for the groups that are somebody's own words. */
  offsetMinutes: number | null;
}

export interface ZoneBreakdown {
  groups: ZoneGroup[];
  /** How many said something, and how many were asked. */
  answered: number;
  total: number;
}

/**
 * Counts a set of answers into rows, west to east.
 *
 * The ones that could be read come first in offset order, which puts them in
 * the order of a map and makes "who overlaps with whom" a matter of looking
 * down the list. Everything else follows, commonest first, because those rows
 * are a list of things somebody might want to go and tidy up.
 */
export function breakdown(
  answers: (string | null | undefined)[],
  now = new Date(),
): ZoneBreakdown {
  const counts = new Map<string, ZoneGroup>();
  let answered = 0;

  for (const answer of answers) {
    const reading = answer ? readTimezone(answer, now) : null;
    if (!reading) continue;

    answered += 1;
    const key =
      reading.offsetMinutes === null
        ? `raw:${reading.label.toLowerCase()}`
        : `off:${reading.offsetMinutes}`;

    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { ...reading, count: 1 });
  }

  const groups = [...counts.values()].sort((one, two) => {
    if (one.offsetMinutes !== null && two.offsetMinutes !== null) {
      return one.offsetMinutes - two.offsetMinutes;
    }
    if (one.offsetMinutes !== null) return -1;
    if (two.offsetMinutes !== null) return 1;
    return two.count - one.count || one.label.localeCompare(two.label);
  });

  return { groups, answered, total: answers.length };
}
