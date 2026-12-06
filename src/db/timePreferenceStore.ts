import { getDatabase } from "./schema.js";

/**
 * How somebody likes times shown on the dashboard, kept per character: each
 * character is somebody played, and one may want a 12-hour clock where
 * another wants 24. Somebody acting as no character is kept by their Discord
 * account instead.
 *
 * Times are stored and typed in UTC, the server's time, whatever this says.
 * This only decides how they're read back: in 12 or 24 hours, and whether the
 * reader's own time follows in OOC brackets, (( like this )).
 */

export interface TimePreference {
  /** 12 or 24. */
  hours: 12 | 24;
  /** The reader's own time after the UTC one, in (( )). */
  showLocal: boolean;
}

/** As most would want it: 12-hour, with their own time beside. */
export const DEFAULT_TIME_PREFERENCE: TimePreference = { hours: 12, showLocal: true };

/** Whose preference it is: a character, or a Discord account with none. */
export function timeOwner(input: { characterId: number | null; userId: string }): string {
  return input.characterId !== null ? `character:${input.characterId}` : `user:${input.userId}`;
}

export function getTimePreference(guildId: string, owner: string): TimePreference {
  const row = getDatabase()
    .prepare("SELECT hours, show_local FROM time_preferences WHERE guild_id = ? AND owner = ?")
    .get(guildId, owner) as { hours: number; show_local: number } | undefined;
  if (!row) return DEFAULT_TIME_PREFERENCE;
  return { hours: row.hours === 24 ? 24 : 12, showLocal: row.show_local === 1 };
}

export function setTimePreference(guildId: string, owner: string, preference: TimePreference): void {
  getDatabase()
    .prepare(
      `INSERT INTO time_preferences (guild_id, owner, hours, show_local, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (guild_id, owner) DO UPDATE SET hours = excluded.hours, show_local = excluded.show_local,
         updated_at = excluded.updated_at`,
    )
    .run(guildId, owner, preference.hours, preference.showLocal ? 1 : 0, Date.now());
}

/**
 * The timezone somebody told `/time`, as they wrote it (`EST`, `Europe/London`).
 * Kept as words rather than an offset, so a named zone keeps its daylight saving.
 */
export function getUserTimezone(guildId: string, userId: string): string | null {
  const row = getDatabase()
    .prepare("SELECT zone FROM user_timezones WHERE guild_id = ? AND user_id = ?")
    .get(guildId, userId) as { zone: string } | undefined;
  return row?.zone ?? null;
}

export function setUserTimezone(guildId: string, userId: string, zone: string): void {
  getDatabase()
    .prepare(
      `INSERT INTO user_timezones (guild_id, user_id, zone, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (guild_id, user_id) DO UPDATE SET zone = excluded.zone, updated_at = excluded.updated_at`,
    )
    .run(guildId, userId, zone.trim().slice(0, 60), Date.now());
}
