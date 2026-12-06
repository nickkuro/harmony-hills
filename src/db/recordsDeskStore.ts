import { getDatabase } from "./schema.js";
import type { PersonnelEventRow, PersonnelEventType } from "../types.js";

/** The Records Desk's notices, as stored. See `records_desk` in the schema. */

export interface Notice {
  id: number;
  guildId: string;
  /** Its number on the desk, one more than the last. */
  sequence: number;
  kind: string;
  /** The personnel history entry it was filed from, or null if added by hand. */
  eventId: number | null;
  applicationId: number | null;
  employeeName: string;
  employeePosition: string | null;
  /** For a promotion, demotion or transfer: where they were before. */
  previousPosition: string | null;
  employeeTrack: string | null;
  issuerId: string;
  issuerName: string;
  issuerPosition: string | null;
  reason: string | null;
  /** Anything more the issuer wrote, beyond the reason. */
  details: string | null;
  actionAt: number;
  createdAt: number;
  hidden: boolean;
}

interface NoticeDbRow {
  id: number;
  guild_id: string;
  sequence: number;
  kind: string;
  event_id: number | null;
  application_id: number | null;
  employee_name: string;
  employee_position: string | null;
  previous_position: string | null;
  employee_track: string | null;
  issuer_id: string;
  issuer_name: string;
  issuer_position: string | null;
  reason: string | null;
  details: string | null;
  action_at: number;
  created_at: number;
  hidden: number;
}

function toNotice(row: NoticeDbRow): Notice {
  return {
    id: row.id,
    guildId: row.guild_id,
    sequence: row.sequence,
    kind: row.kind,
    eventId: row.event_id,
    applicationId: row.application_id,
    employeeName: row.employee_name,
    employeePosition: row.employee_position,
    previousPosition: row.previous_position,
    employeeTrack: row.employee_track,
    issuerId: row.issuer_id,
    issuerName: row.issuer_name,
    issuerPosition: row.issuer_position,
    reason: row.reason,
    details: row.details,
    actionAt: row.action_at,
    createdAt: row.created_at,
    hidden: row.hidden === 1,
  };
}

export type NewNotice = Omit<Notice, "id" | "sequence" | "createdAt" | "hidden">;

/** Files a notice under the next number. Null if its history entry is already filed. */
export function addNotice(input: NewNotice): Notice | null {
  const db = getDatabase();
  return db.transaction(() => {
    if (input.eventId !== null) {
      const filed = db.prepare("SELECT 1 FROM records_desk WHERE event_id = ?").get(input.eventId);
      if (filed) return null;
    }
    const { max } = db
      .prepare("SELECT COALESCE(MAX(sequence), 0) AS max FROM records_desk WHERE guild_id = ?")
      .get(input.guildId) as { max: number };
    const result = db
      .prepare(
        `INSERT INTO records_desk
           (guild_id, sequence, kind, event_id, application_id, employee_name, employee_position, previous_position,
            employee_track, issuer_id, issuer_name, issuer_position, reason, details, action_at, created_at)
         VALUES (@guildId, @sequence, @kind, @eventId, @applicationId, @employeeName, @employeePosition, @previousPosition,
            @employeeTrack, @issuerId, @issuerName, @issuerPosition, @reason, @details, @actionAt, @now)`,
      )
      .run({ ...input, sequence: max + 1, now: Date.now() });
    return getNotice(Number(result.lastInsertRowid));
  })();
}

export function getNotice(id: number): Notice | null {
  const row = getDatabase().prepare("SELECT * FROM records_desk WHERE id = ?").get(id) as NoticeDbRow | undefined;
  return row ? toNotice(row) : null;
}

/** The desk, newest action first: narrowed to some kinds, a search, and hidden ones or not. */
export function listNotices(
  guildId: string,
  options: { kinds?: string[]; query?: string; includeHidden?: boolean; applicationId?: number; limit?: number } = {},
): Notice[] {
  const where = ["guild_id = @guildId"];
  if (!options.includeHidden) where.push("hidden = 0");
  if (options.kinds && options.kinds.length > 0) {
    where.push(`kind IN (${options.kinds.map((_, i) => `@k${i}`).join(", ")})`);
  }
  if (options.applicationId !== undefined) where.push("application_id = @applicationId");
  const query = options.query?.trim().toLowerCase() ?? "";
  if (query) {
    where.push(
      `(LOWER(employee_name) LIKE @q OR LOWER(COALESCE(employee_position, '')) LIKE @q OR LOWER(issuer_name) LIKE @q
        OR LOWER(COALESCE(reason, '')) LIKE @q OR LOWER(kind) LIKE @q)`,
    );
  }
  const params: Record<string, unknown> = {
    guildId,
    q: `%${query.replace(/[%_]/g, "")}%`,
    applicationId: options.applicationId ?? null,
    limit: options.limit ?? 200,
  };
  options.kinds?.forEach((kind, i) => (params[`k${i}`] = kind));
  return (
    getDatabase()
      .prepare(`SELECT * FROM records_desk WHERE ${where.join(" AND ")} ORDER BY action_at DESC, id DESC LIMIT @limit`)
      .all(params) as NoticeDbRow[]
  ).map(toNotice);
}

export function setHidden(id: number, hidden: boolean): void {
  getDatabase().prepare("UPDATE records_desk SET hidden = ? WHERE id = ?").run(hidden ? 1 : 0, id);
}

/** Notices of some kinds, with the status the history entry behind each moved from, if one did. */
export function noticesOfKinds(guildId: string, kinds: string[]): (Notice & { fromValue: string | null })[] {
  if (kinds.length === 0) return [];
  const rows = getDatabase()
    .prepare(
      `SELECT r.*, e.from_value AS from_value FROM records_desk r LEFT JOIN personnel_events e ON e.id = r.event_id
        WHERE r.guild_id = ? AND r.kind IN (${kinds.map(() => "?").join(", ")})`,
    )
    .all(guildId, ...kinds) as (NoticeDbRow & { from_value: string | null })[];
  return rows.map((row) => ({ ...toNotice(row), fromValue: row.from_value }));
}

/** Takes notices off the desk for good. */
export function deleteNotices(ids: number[]): void {
  const remove = getDatabase().prepare("DELETE FROM records_desk WHERE id = ?");
  getDatabase().transaction(() => ids.forEach((id) => remove.run(id)))();
}

/** Personnel history entries of the given kinds in a guild not yet on the desk, oldest first. */
export function unfiledEvents(guildId: string, types: PersonnelEventType[]): PersonnelEventRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT e.* FROM personnel_events e JOIN applications a ON a.id = e.application_id
        WHERE a.guild_id = ? AND e.type IN (${types.map(() => "?").join(", ")})
          AND NOT EXISTS (SELECT 1 FROM records_desk r WHERE r.event_id = e.id)
        ORDER BY e.created_at ASC, e.id ASC`,
    )
    .all(guildId, ...types) as {
    id: number;
    application_id: number;
    type: string;
    from_value: string | null;
    to_value: string | null;
    actor_id: string;
    note: string | null;
    created_at: number;
  }[];
  return rows.map((row) => ({
    id: row.id,
    applicationId: row.application_id,
    type: row.type as PersonnelEventType,
    fromValue: row.from_value,
    toValue: row.to_value,
    actorId: row.actor_id,
    note: row.note,
    createdAt: row.created_at,
  }));
}
