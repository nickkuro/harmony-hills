import { getDatabase } from "./schema.js";

/**
 * People from partner agencies on file: who they are, and which agency they
 * turn up for. See `agency_members` in the schema.
 */

export interface AgencyMember {
  id: number;
  guildId: string;
  agency: string;
  userId: string;
  /** Their character's name. */
  name: string;
  note: string | null;
  addedBy: string;
  addedAt: number;
  removedBy: string | null;
  removedAt: number | null;
}

interface AgencyMemberDbRow {
  id: number;
  guild_id: string;
  agency: string;
  user_id: string;
  name: string;
  note: string | null;
  added_by: string;
  added_at: number;
  removed_by: string | null;
  removed_at: number | null;
}

function toMember(row: AgencyMemberDbRow): AgencyMember {
  return {
    id: row.id,
    guildId: row.guild_id,
    agency: row.agency,
    userId: row.user_id,
    name: row.name,
    note: row.note,
    addedBy: row.added_by,
    addedAt: row.added_at,
    removedBy: row.removed_by,
    removedAt: row.removed_at,
  };
}

export function addMember(input: {
  guildId: string;
  agency: string;
  userId: string;
  name: string;
  note: string | null;
  addedBy: string;
}): AgencyMember {
  const result = getDatabase()
    .prepare(
      `INSERT INTO agency_members (guild_id, agency, user_id, name, note, added_by, added_at)
       VALUES (@guildId, @agency, @userId, @name, @note, @addedBy, @now)`,
    )
    .run({ ...input, now: Date.now() });
  return getMember(Number(result.lastInsertRowid))!;
}

export function getMember(id: number): AgencyMember | null {
  const row = getDatabase().prepare("SELECT * FROM agency_members WHERE id = ?").get(id) as AgencyMemberDbRow | undefined;
  return row ? toMember(row) : null;
}

/** Everybody on file, by agency then name; the removed too, if asked. */
export function listMembers(guildId: string, includeRemoved = false): AgencyMember[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM agency_members WHERE guild_id = ? ${includeRemoved ? "" : "AND removed_at IS NULL"}
         ORDER BY agency COLLATE NOCASE, name COLLATE NOCASE`,
      )
      .all(guildId) as AgencyMemberDbRow[]
  ).map(toMember);
}

/** Somebody's file with one agency, while it's open. */
export function activeMember(guildId: string, agency: string, userId: string): AgencyMember | null {
  const row = getDatabase()
    .prepare("SELECT * FROM agency_members WHERE guild_id = ? AND agency = ? AND user_id = ? AND removed_at IS NULL")
    .get(guildId, agency, userId) as AgencyMemberDbRow | undefined;
  return row ? toMember(row) : null;
}

/** The agencies a Discord account is on file with. */
export function activeAgenciesFor(guildId: string, userId: string): string[] {
  return (
    getDatabase()
      .prepare("SELECT agency FROM agency_members WHERE guild_id = ? AND user_id = ? AND removed_at IS NULL ORDER BY agency")
      .all(guildId, userId) as { agency: string }[]
  ).map((row) => row.agency);
}

export function removeMember(id: number, by: string): boolean {
  return (
    getDatabase()
      .prepare("UPDATE agency_members SET removed_by = ?, removed_at = ? WHERE id = ? AND removed_at IS NULL")
      .run(by, Date.now(), id).changes > 0
  );
}

/** What one person turned up for, as one agency, since a moment. */
export interface Contribution {
  agency: string;
  userId: string;
  /** Present or late. */
  attended: number;
  /** Of those, events rather than shifts or meetings. */
  events: number;
  /** Recorded as no-shows. */
  noShows: number;
  /** Minutes worked: as recorded, or the length of the shift where none was. */
  minutes: number;
  lastAt: number | null;
}

/**
 * Attendance recorded as one agency or another, per person, since a moment:
 * how much each agency's people actually turned up for. Counted from the
 * attendance, so anybody who turned up wearing the agency's hat is in it,
 * whether or not they're on file.
 */
export function contributions(guildId: string, since: number): Contribution[] {
  return (
    getDatabase()
      .prepare(
        `SELECT a.as_agency AS agency, a.user_id AS userId,
                SUM(CASE WHEN a.status IN ('present', 'late') THEN 1 ELSE 0 END) AS attended,
                SUM(CASE WHEN a.status IN ('present', 'late') AND s.kind = 'event' THEN 1 ELSE 0 END) AS events,
                SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) AS noShows,
                SUM(CASE WHEN a.status IN ('present', 'late')
                         THEN CASE WHEN a.minutes > 0 THEN a.minutes ELSE s.duration_minutes END
                         ELSE 0 END) AS minutes,
                MAX(CASE WHEN a.status IN ('present', 'late') THEN s.starts_at END) AS lastAt
           FROM shift_attendance a JOIN shifts s ON s.id = a.shift_id
          WHERE s.guild_id = ? AND a.as_agency IS NOT NULL AND s.starts_at >= ?
          GROUP BY a.as_agency, a.user_id`,
      )
      .all(guildId, since) as Contribution[]
  );
}
