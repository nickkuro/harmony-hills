/**
 * The two strings every clock on the dashboard is written in.
 *
 * `toUTCString` is specified down to the character — `Sat, 22 Aug 2026
 * 03:22:52 GMT`, in English, in UTC, in every engine — so both halves can be
 * cut straight out of it with no month table and no locale formatter. That
 * matters more than it looks: the browser script takes over from whatever the
 * server rendered, and a formatter that read the machine's locale would have
 * the two disagree the moment the reader's differed from the server's.
 *
 * `web/scripts.ts` cuts the same two slices out of the same call. It is not
 * shared with this: that file is a string served as an asset, not a module
 * anything can import.
 *
 * Sits at the root rather than under `web/` because `/time` in Discord writes
 * the same face as the dashboard does, and the two surfaces disagreeing about
 * what the hour looks like is exactly the sort of small wrongness nobody
 * reports. Unrelated to `dates.ts`, which parses the calendar dates people
 * type into a record; this only ever formats an instant.
 */

/** `03:22:52`. */
export function utcTime(now: Date): string {
  return now.toUTCString().slice(17, 25);
}

/** `03:22:52` as `3:22:52 AM`, for somebody who reads a 12-hour clock. */
export function twelveHour(face: string): string {
  const [h, m, s] = face.split(":");
  const hours = Number(h);
  return `${hours % 12 || 12}:${m}${s !== undefined ? `:${s}` : ""} ${hours < 12 ? "AM" : "PM"}`;
}

/** `22/Aug/2026`. */
export function utcDate(now: Date): string {
  return now.toUTCString().slice(5, 16).replace(/ /g, "/").toUpperCase();
}
