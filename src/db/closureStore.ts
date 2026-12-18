import { getDatabase } from "./schema.js";
import { isTrack, type Track } from "../types.js";

/**
 * Applications closed on a schedule, as stored. See `application_closures`
 * in the schema; scheduling, cancelling and the sweep are in
 * `src/closures.ts`.
 */

export type ClosureState = "upcoming" | "active" | "over";

export interface Closure {
  id: number;
  guildId: string;
  tracks: Track[];
  startsAt: number;
  endsAt: number;
  /** What it's for, as applicants read it: "the holidays". */
  reason: string;
  /** Comes round again next year when it ends. */
  yearly: boolean;
  /** What the sweep last saw. */
  state: ClosureState;
  createdBy: string;
  createdAt: number;
  cancelledBy: string | null;
  cancelledAt: number | null;
}

interface ClosureDbRow {
  id: number;
  guild_id: string;
  tracks: string;
  starts_at: number;
  ends_at: number;
  reason: string;
  yearly: number;
  state: string;
  created_by: string;
  created_at: number;
  cancelled_by: string | null;
  cancelled_at: number | null;
}

function parseTracks(raw: string): Track[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((track): track is Track => typeof track === "string" && isTrack(track)) : [];
  } catch {
    return [];
  }
}

function toClosure(row: ClosureDbRow): Closure {
  return {
    id: row.id,
    guildId: row.guild_id,
    tracks: parseTracks(row.tracks),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    reason: row.reason,
    yearly: row.yearly === 1,
    state: row.state === "active" || row.state === "over" ? row.state : "upcoming",
    createdBy: row.created_by,
    createdAt: row.created_at,
    cancelledBy: row.cancelled_by,
    cancelledAt: row.cancelled_at,
  };
}

export function addClosure(input: {
  guildId: string;
  tracks: Track[];
  startsAt: number;
  endsAt: number;
  reason: string;
  yearly: boolean;
  createdBy: string;
}): Closure {
  const result = getDatabase()
    .prepare(
      `INSERT INTO application_closures (guild_id, tracks, starts_at, ends_at, reason, yearly, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.guildId,
      JSON.stringify(input.tracks),
      input.startsAt,
      input.endsAt,
      input.reason,
      input.yearly ? 1 : 0,
      input.createdBy,
      Date.now(),
    );
  return getClosure(Number(result.lastInsertRowid))!;
}

export function getClosure(id: number): Closure | null {
  const row = getDatabase().prepare("SELECT * FROM application_closures WHERE id = ?").get(id) as ClosureDbRow | undefined;
  return row ? toClosure(row) : null;
}

/** Closures not cancelled, soonest first: still to come or running, and with `past`, ended ones too. */
export function listClosures(guildId: string, options: { past?: boolean; now?: number } = {}): Closure[] {
  const now = options.now ?? Date.now();
  const rows = getDatabase()
    .prepare(
      options.past
        ? "SELECT * FROM application_closures WHERE guild_id = ? AND cancelled_at IS NULL ORDER BY starts_at ASC"
        : "SELECT * FROM application_closures WHERE guild_id = ? AND cancelled_at IS NULL AND ends_at > ? ORDER BY starts_at ASC",
    )
    .all(...(options.past ? [guildId] : [guildId, now])) as ClosureDbRow[];
  return rows.map(toClosure);
}

/** Closures that have ended or were cancelled, newest first. */
export function pastClosures(guildId: string, limit = 10, now = Date.now()): Closure[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM application_closures WHERE guild_id = ? AND (cancelled_at IS NOT NULL OR ends_at <= ?)
          ORDER BY COALESCE(cancelled_at, ends_at) DESC LIMIT ?`,
      )
      .all(guildId, now, limit) as ClosureDbRow[]
  ).map(toClosure);
}

/** Every closure the sweep has to look at: not cancelled, in any guild. */
export function liveClosures(): Closure[] {
  return (
    getDatabase().prepare("SELECT * FROM application_closures WHERE cancelled_at IS NULL").all() as ClosureDbRow[]
  ).map(toClosure);
}

export function cancelClosure(id: number, by: string): void {
  getDatabase().prepare("UPDATE application_closures SET cancelled_at = ?, cancelled_by = ? WHERE id = ?").run(Date.now(), by, id);
}

export function setClosureState(id: number, state: ClosureState): void {
  getDatabase().prepare("UPDATE application_closures SET state = ? WHERE id = ?").run(state, id);
}

/** A yearly closure, moved to next year's dates and waiting again. */
export function moveClosure(id: number, startsAt: number, endsAt: number): void {
  getDatabase()
    .prepare("UPDATE application_closures SET starts_at = ?, ends_at = ?, state = 'upcoming' WHERE id = ?")
    .run(startsAt, endsAt, id);
}

/**
 * The closure keeping a track shut right now, or null. Where two overlap, the
 * one that ends last: that's when the track actually opens again.
 */
export function activeClosureFor(guildId: string, track: Track, now = Date.now()): Closure | null {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM application_closures
        WHERE guild_id = ? AND cancelled_at IS NULL AND starts_at <= ? AND ends_at > ?
        ORDER BY ends_at DESC`,
    )
    .all(guildId, now, now) as ClosureDbRow[];
  return rows.map(toClosure).find((closure) => closure.tracks.includes(track)) ?? null;
}
