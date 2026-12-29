import { getDatabase } from "./schema.js";

/**
 * The event venue: what people can ask to hold their event at, and their
 * requests.
 *
 * Somebody signed in on the website asks for a date and time; staff look into
 * it, approve or decline it with a reply (and a hire fee, where there is one),
 * and approving it can put it on the events calendar. The requester follows
 * each request on the website, and can withdraw one until it's settled.
 */

// --- Settings ------------------------------------------------------------------------

export interface VenueSettings {
  guildId: string;
  /** Taking requests at all. Closed, the page still says what the venue is. */
  open: boolean;
  /** What the venue is called: "The Barn". Blank for "our event venue". */
  name: string | null;
  /** A few words about it, in Discord markdown. */
  intro: string | null;
  /** The most guests it holds. 0 for no limit. */
  capacity: number;
  /** How far ahead a request may be for, in days. */
  maxDays: number;
}

const DEFAULTS: Omit<VenueSettings, "guildId"> = { open: true, name: null, intro: null, capacity: 0, maxDays: 90 };

export function getVenueSettings(guildId: string): VenueSettings {
  const row = getDatabase().prepare("SELECT * FROM venue_settings WHERE guild_id = ?").get(guildId) as
    | { open: number; name: string | null; intro: string | null; capacity: number; max_days: number }
    | undefined;
  if (!row) return { guildId, ...DEFAULTS };
  return { guildId, open: row.open === 1, name: row.name, intro: row.intro, capacity: row.capacity, maxDays: row.max_days };
}

export function saveVenueSettings(settings: VenueSettings, actorId: string): void {
  getDatabase()
    .prepare(
      `INSERT INTO venue_settings (guild_id, open, name, intro, capacity, max_days, updated_by, updated_at)
       VALUES (@guildId, @open, @name, @intro, @capacity, @maxDays, @actorId, @now)
       ON CONFLICT (guild_id) DO UPDATE SET
         open = excluded.open, name = excluded.name, intro = excluded.intro, capacity = excluded.capacity,
         max_days = excluded.max_days, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .run({ ...settings, open: settings.open ? 1 : 0, actorId, now: Date.now() });
}

/** The venue's name in a sentence: "The Barn", or "our event venue". */
export function venueName(settings: VenueSettings): string {
  return settings.name?.trim() || "our event venue";
}

// --- Requests ------------------------------------------------------------------------

export const VENUE_STATUSES = ["new", "looking", "approved", "declined", "withdrawn"] as const;
export type VenueStatus = (typeof VENUE_STATUSES)[number];

export const VENUE_STATUS_META: Record<
  VenueStatus,
  { label: string; emoji: string; colour: number; open: boolean; requesterNote: string }
> = {
  new: { label: "New", emoji: "📅", colour: 0xe5ad45, open: true, requesterNote: "We've got it, and we'll be in touch." },
  looking: { label: "Looking into it", emoji: "🔎", colour: 0x6b7447, open: true, requesterNote: "We're checking the date and what you'll need." },
  approved: { label: "Approved", emoji: "✅", colour: 0x2f8a4c, open: false, requesterNote: "It's booked. See you there!" },
  declined: { label: "Declined", emoji: "⛔", colour: 0x9c3b25, open: false, requesterNote: "Sorry, we can't host this one." },
  withdrawn: { label: "Withdrawn", emoji: "🚪", colour: 0x6b6e5c, open: false, requesterNote: "Withdrawn." },
};

export function isVenueStatus(value: string): value is VenueStatus {
  return (VENUE_STATUSES as readonly string[]).includes(value);
}

export interface VenueRequest {
  id: number;
  guildId: string;
  gtawId: number;
  characterId: number;
  characterName: string;
  /** Who it's for, where it's a business or group rather than themselves. */
  organiser: string | null;
  eventName: string;
  /** What kind of event: "Wedding reception". */
  kind: string | null;
  startsAt: number;
  durationMinutes: number;
  guests: number;
  /** What they'll need: tables, power, a stage. */
  needs: string | null;
  notes: string | null;
  phone: string | null;
  status: VenueStatus;
  staffReply: string | null;
  /** The hire fee staff quoted, in dollars. Null for none said. */
  fee: number | null;
  /** The event it became on the calendar, if it did. */
  shiftId: number | null;
  handledBy: string | null;
  channelId: string | null;
  messageId: string | null;
  createdAt: number;
  updatedAt: number;
}

interface Row {
  id: number;
  guild_id: string;
  gtaw_id: number;
  character_id: number;
  character_name: string;
  organiser: string | null;
  event_name: string;
  kind: string | null;
  starts_at: number;
  duration_min: number;
  guests: number;
  needs: string | null;
  notes: string | null;
  phone: string | null;
  status: string;
  staff_reply: string | null;
  fee: number | null;
  shift_id: number | null;
  handled_by: string | null;
  channel_id: string | null;
  message_id: string | null;
  created_at: number;
  updated_at: number;
}

const toRequest = (row: Row): VenueRequest => ({
  id: row.id,
  guildId: row.guild_id,
  gtawId: row.gtaw_id,
  characterId: row.character_id,
  characterName: row.character_name,
  organiser: row.organiser,
  eventName: row.event_name,
  kind: row.kind,
  startsAt: row.starts_at,
  durationMinutes: row.duration_min,
  guests: row.guests,
  needs: row.needs,
  notes: row.notes,
  phone: row.phone,
  status: isVenueStatus(row.status) ? row.status : "new",
  staffReply: row.staff_reply,
  fee: row.fee,
  shiftId: row.shift_id,
  handledBy: row.handled_by,
  channelId: row.channel_id,
  messageId: row.message_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export function createVenueRequest(input: {
  guildId: string;
  gtawId: number;
  characterId: number;
  characterName: string;
  organiser: string | null;
  eventName: string;
  kind: string | null;
  startsAt: number;
  durationMinutes: number;
  guests: number;
  needs: string | null;
  notes: string | null;
  phone: string | null;
}): VenueRequest {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO venue_requests (guild_id, gtaw_id, character_id, character_name, organiser, event_name, kind, starts_at,
                                   duration_min, guests, needs, notes, phone, created_at, updated_at)
       VALUES (@guildId, @gtawId, @characterId, @characterName, @organiser, @eventName, @kind, @startsAt,
               @durationMinutes, @guests, @needs, @notes, @phone, @now, @now)`,
    )
    .run({ ...input, now });
  return getVenueRequest(Number(result.lastInsertRowid))!;
}

export function getVenueRequest(id: number): VenueRequest | null {
  const row = getDatabase().prepare("SELECT * FROM venue_requests WHERE id = ?").get(id) as Row | undefined;
  return row ? toRequest(row) : null;
}

export function listVenueRequests(guildId: string, filter: { open?: boolean; characterId?: number }, limit = 200): VenueRequest[] {
  const clauses = ["guild_id = ?"];
  const args: (string | number)[] = [guildId];
  if (filter.characterId !== undefined) {
    clauses.push("character_id = ?");
    args.push(filter.characterId);
  }
  if (filter.open !== undefined) {
    const open = VENUE_STATUSES.filter((status) => VENUE_STATUS_META[status].open);
    clauses.push(`status ${filter.open ? "IN" : "NOT IN"} (${open.map(() => "?").join(", ")})`);
    args.push(...open);
  }
  // Open ones soonest first, since the date is what's pressing; settled ones newest first.
  const order = filter.open === true ? "starts_at ASC" : "created_at DESC";
  return (
    getDatabase()
      .prepare(`SELECT * FROM venue_requests WHERE ${clauses.join(" AND ")} ORDER BY ${order} LIMIT ?`)
      .all(...args, limit) as Row[]
  ).map(toRequest);
}

/** Requests nobody has answered yet, for the dashboard's badge. */
export function countNewVenueRequests(guildId: string): number {
  return (
    getDatabase().prepare("SELECT COUNT(*) AS n FROM venue_requests WHERE guild_id = ? AND status = 'new'").get(guildId) as {
      n: number;
    }
  ).n;
}

/**
 * Approved bookings that overlap a window, other than the one named: what
 * a request would clash with.
 */
export function approvedOverlapping(guildId: string, startsAt: number, endsAt: number, except?: number): VenueRequest[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM venue_requests
          WHERE guild_id = ? AND status = 'approved' AND id != ?
            AND starts_at < ? AND starts_at + duration_min * 60000 > ?
          ORDER BY starts_at`,
      )
      .all(guildId, except ?? -1, endsAt, startsAt) as Row[]
  ).map(toRequest);
}

export function updateVenueRequest(
  id: number,
  patch: Partial<Pick<VenueRequest, "status" | "staffReply" | "fee" | "shiftId" | "handledBy" | "channelId" | "messageId">>,
): VenueRequest | null {
  const columns: Record<string, string> = {
    status: "status",
    staffReply: "staff_reply",
    fee: "fee",
    shiftId: "shift_id",
    handledBy: "handled_by",
    channelId: "channel_id",
    messageId: "message_id",
  };
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  for (const [key, column] of Object.entries(columns)) {
    if (key in patch) {
      sets.push(`${column} = ?`);
      args.push((patch as Record<string, string | number | null>)[key] ?? null);
    }
  }
  if (sets.length > 0) {
    sets.push("updated_at = ?");
    args.push(Date.now());
    getDatabase().prepare(`UPDATE venue_requests SET ${sets.join(", ")} WHERE id = ?`).run(...args, id);
  }
  return getVenueRequest(id);
}
