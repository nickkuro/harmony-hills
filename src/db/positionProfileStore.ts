import { getDatabase } from "./schema.js";

/**
 * What the website says about each position, written on the dashboard: the
 * line on its card on the positions page, and the words on its own page.
 * Keyed by the position's name (the volunteer listing by "Volunteer"), and
 * carried along when a position is renamed.
 */

export interface PositionProfile {
  guildId: string;
  position: string;
  /** The line on its card. */
  summary: string;
  /** A sentence or two on what the role is, at the top of its page. */
  about: string;
  /** What you'll do, in Markdown. */
  duties: string;
  /** What an applicant needs, in Markdown. */
  requirements: string;
  updatedAt: number;
  updatedBy: string | null;
}

export type ProfileFields = Pick<PositionProfile, "summary" | "about" | "duties" | "requirements">;

interface ProfileDbRow {
  guild_id: string;
  position: string;
  summary: string;
  about: string;
  duties: string;
  requirements: string;
  updated_at: number;
  updated_by: string | null;
}

const toProfile = (row: ProfileDbRow): PositionProfile => ({
  guildId: row.guild_id,
  position: row.position,
  summary: row.summary,
  about: row.about,
  duties: row.duties,
  requirements: row.requirements,
  updatedAt: row.updated_at,
  updatedBy: row.updated_by,
});

export function getProfile(guildId: string, position: string): PositionProfile | null {
  const row = getDatabase()
    .prepare("SELECT * FROM position_profiles WHERE guild_id = ? AND position = ?")
    .get(guildId, position) as ProfileDbRow | undefined;
  return row ? toProfile(row) : null;
}

/** Every position's words, by name. */
export function profilesFor(guildId: string): Map<string, PositionProfile> {
  const rows = getDatabase().prepare("SELECT * FROM position_profiles WHERE guild_id = ?").all(guildId) as ProfileDbRow[];
  return new Map(rows.map((row) => [row.position, toProfile(row)]));
}

export function saveProfile(guildId: string, position: string, fields: ProfileFields, by: string | null): PositionProfile {
  getDatabase()
    .prepare(
      `INSERT INTO position_profiles (guild_id, position, summary, about, duties, requirements, updated_at, updated_by)
       VALUES (@guildId, @position, @summary, @about, @duties, @requirements, @now, @by)
       ON CONFLICT (guild_id, position) DO UPDATE SET
         summary = excluded.summary, about = excluded.about, duties = excluded.duties,
         requirements = excluded.requirements, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    )
    .run({ guildId, position, ...fields, now: Date.now(), by });
  return getProfile(guildId, position)!;
}

/** A position renamed: its words go with it. */
export function renameProfile(guildId: string, from: string, to: string): void {
  getDatabase()
    .prepare("UPDATE OR REPLACE position_profiles SET position = ? WHERE guild_id = ? AND position = ?")
    .run(to, guildId, from);
}
