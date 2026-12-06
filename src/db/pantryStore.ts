import { getDatabase } from "./schema.js";

/**
 * Pantry partners: businesses that would host a food pantry, where we deliver
 * the food and their staff hand it out.
 *
 * One row per expression of interest, from the website's form or a thread on
 * Discord, or added by hand on the dashboard. The Discord one is filled in a
 * question at a time, so it carries how far through it is; the others arrive
 * whole.
 */

export type PantrySource = "web" | "discord" | "dashboard";

/** Where one came from, as a column heading reads it and as a sentence does. */
export const PANTRY_SOURCE_META: Record<PantrySource, { label: string; from: string }> = {
  web: { label: "Website", from: "the website" },
  discord: { label: "Discord", from: "Discord" },
  dashboard: { label: "Added by hand", from: "the dashboard" },
};
export type PantryState = "in_progress" | "submitted" | "cancelled";
export type PantryStatus = "new" | "talking" | "accepted" | "declined";

export const PANTRY_STATUSES: PantryStatus[] = ["new", "talking", "accepted", "declined"];

export const PANTRY_STATUS_META: Record<
  PantryStatus,
  { label: string; emoji: string; colour: number; theirNote: string }
> = {
  new: {
    label: "New",
    emoji: "🆕",
    colour: 0x3b82f6,
    theirNote: "We've got it, and somebody will be in touch soon.",
  },
  talking: {
    label: "In talks",
    emoji: "💬",
    colour: 0xf59e0b,
    theirNote: "We're talking it through with you.",
  },
  accepted: {
    label: "Partner",
    emoji: "🤝",
    colour: 0x16a34a,
    theirNote: "You're one of our pantry partners, listed on our website for anybody looking for food. Thank you!",
  },
  declined: {
    label: "Not going ahead",
    emoji: "⛔",
    colour: 0x6b7280,
    theirNote: "We're not able to go ahead for now.",
  },
};

export function isPantryStatus(value: string): value is PantryStatus {
  return (PANTRY_STATUSES as string[]).includes(value);
}

export interface PantryInterest {
  id: number;
  guildId: string;
  source: PantrySource;
  state: PantryState;
  status: PantryStatus;
  /** The Discord account, where known: always on Discord, when linked on the website. */
  userId: string | null;
  gtawId: number | null;
  characterId: number | null;
  name: string;
  business: string;
  footTraffic: string;
  contacts: string;
  /** How far through the Discord questions they are. */
  questionIndex: number;
  /** Their Discord thread. */
  workspaceId: string | null;
  reviewChannelId: string | null;
  reviewMessageId: string | null;
  /** A line from staff, shown to them. */
  staffNote: string | null;
  handledBy: string | null;
  /** Where to find it, on the website's Pantry providers page once it's a partner. */
  listingAddress: string | null;
  /** When it's open, on the same page. */
  listingHours: string | null;
  /** The portal partner whose characters may ask for refills. */
  partnerId: number | null;
  createdAt: number;
  submittedAt: number | null;
  updatedAt: number;
}

interface PantryDbRow {
  id: number;
  guild_id: string;
  source: string;
  state: string;
  status: string;
  user_id: string | null;
  gtaw_id: number | null;
  character_id: number | null;
  name: string;
  business: string;
  foot_traffic: string;
  contacts: string;
  question_index: number;
  workspace_id: string | null;
  review_channel_id: string | null;
  review_message_id: string | null;
  staff_note: string | null;
  handled_by: string | null;
  listing_address: string | null;
  listing_hours: string | null;
  partner_id: number | null;
  created_at: number;
  submitted_at: number | null;
  updated_at: number;
}

function toInterest(row: PantryDbRow): PantryInterest {
  return {
    id: row.id,
    guildId: row.guild_id,
    source: row.source === "discord" || row.source === "dashboard" ? row.source : "web",
    state: row.state as PantryState,
    status: isPantryStatus(row.status) ? row.status : "new",
    userId: row.user_id,
    gtawId: row.gtaw_id,
    characterId: row.character_id,
    name: row.name,
    business: row.business,
    footTraffic: row.foot_traffic,
    contacts: row.contacts,
    questionIndex: row.question_index,
    workspaceId: row.workspace_id,
    reviewChannelId: row.review_channel_id,
    reviewMessageId: row.review_message_id,
    staffNote: row.staff_note,
    handledBy: row.handled_by,
    listingAddress: row.listing_address,
    listingHours: row.listing_hours,
    partnerId: row.partner_id,
    createdAt: row.created_at,
    submittedAt: row.submitted_at,
    updatedAt: row.updated_at,
  };
}

export function createInterest(input: {
  guildId: string;
  source: PantrySource;
  state: PantryState;
  userId: string | null;
  gtawId?: number | null;
  characterId?: number | null;
  name?: string;
  business?: string;
  footTraffic?: string;
  contacts?: string;
}): PantryInterest {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO pantry_interests
         (guild_id, source, state, user_id, gtaw_id, character_id, name, business, foot_traffic, contacts,
          created_at, submitted_at, updated_at)
       VALUES (@guildId, @source, @state, @userId, @gtawId, @characterId, @name, @business, @footTraffic, @contacts,
          @now, @submittedAt, @now)`,
    )
    .run({
      guildId: input.guildId,
      source: input.source,
      state: input.state,
      userId: input.userId,
      gtawId: input.gtawId ?? null,
      characterId: input.characterId ?? null,
      name: input.name ?? "",
      business: input.business ?? "",
      footTraffic: input.footTraffic ?? "",
      contacts: input.contacts ?? "",
      now,
      submittedAt: input.state === "submitted" ? now : null,
    });
  return getInterest(Number(result.lastInsertRowid))!;
}

export function getInterest(id: number): PantryInterest | null {
  const row = getDatabase().prepare("SELECT * FROM pantry_interests WHERE id = ?").get(id) as
    | PantryDbRow
    | undefined;
  return row ? toInterest(row) : null;
}

const COLUMNS: Record<string, string> = {
  state: "state",
  status: "status",
  userId: "user_id",
  name: "name",
  business: "business",
  footTraffic: "foot_traffic",
  contacts: "contacts",
  questionIndex: "question_index",
  workspaceId: "workspace_id",
  reviewChannelId: "review_channel_id",
  reviewMessageId: "review_message_id",
  staffNote: "staff_note",
  handledBy: "handled_by",
  listingAddress: "listing_address",
  listingHours: "listing_hours",
  partnerId: "partner_id",
  submittedAt: "submitted_at",
};

export function updateInterest(
  id: number,
  patch: Partial<
    Pick<
      PantryInterest,
      | "state"
      | "status"
      | "userId"
      | "name"
      | "business"
      | "footTraffic"
      | "contacts"
      | "questionIndex"
      | "workspaceId"
      | "reviewChannelId"
      | "reviewMessageId"
      | "staffNote"
      | "handledBy"
      | "listingAddress"
      | "listingHours"
      | "partnerId"
      | "submittedAt"
    >
  >,
): PantryInterest | null {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const column = COLUMNS[key];
    if (!column || value === undefined) continue;
    sets.push(`${column} = ?`);
    values.push(value);
  }
  if (sets.length === 0) return getInterest(id);
  sets.push("updated_at = ?");
  values.push(Date.now(), id);
  getDatabase().prepare(`UPDATE pantry_interests SET ${sets.join(", ")} WHERE id = ?`).run(...values);
  return getInterest(id);
}

/** Submitted ones, newest first, optionally one status. */
export function listInterests(guildId: string, status?: PantryStatus): PantryInterest[] {
  const rows = status
    ? getDatabase()
        .prepare(
          "SELECT * FROM pantry_interests WHERE guild_id = ? AND state = 'submitted' AND status = ? ORDER BY submitted_at DESC, id DESC",
        )
        .all(guildId, status)
    : getDatabase()
        .prepare(
          "SELECT * FROM pantry_interests WHERE guild_id = ? AND state = 'submitted' ORDER BY submitted_at DESC, id DESC",
        )
        .all(guildId);
  return (rows as PantryDbRow[]).map(toInterest);
}

/**
 * The pantries open to the public: every partner marked accepted, by name.
 * The website's Pantry providers page lists these, so marking one a partner
 * puts it there, and moving it on takes it off.
 */
export function listActivePantries(guildId: string): PantryInterest[] {
  return (
    getDatabase()
      .prepare(
        "SELECT * FROM pantry_interests WHERE guild_id = ? AND state = 'submitted' AND status = 'accepted' ORDER BY business COLLATE NOCASE, id",
      )
      .all(guildId) as PantryDbRow[]
  ).map(toInterest);
}

export function countNew(guildId: string): number {
  const row = getDatabase()
    .prepare("SELECT COUNT(*) AS n FROM pantry_interests WHERE guild_id = ? AND state = 'submitted' AND status = 'new'")
    .get(guildId) as { n: number };
  return row.n;
}

/** The one a Discord thread belongs to. */
export function interestByWorkspace(workspaceId: string): PantryInterest | null {
  const row = getDatabase()
    .prepare("SELECT * FROM pantry_interests WHERE workspace_id = ? ORDER BY id DESC LIMIT 1")
    .get(workspaceId) as PantryDbRow | undefined;
  return row ? toInterest(row) : null;
}

/** Somebody's Discord one still being filled in. */
export function inProgressFor(guildId: string, userId: string): PantryInterest | null {
  const row = getDatabase()
    .prepare(
      "SELECT * FROM pantry_interests WHERE guild_id = ? AND user_id = ? AND state = 'in_progress' ORDER BY id DESC LIMIT 1",
    )
    .get(guildId, userId) as PantryDbRow | undefined;
  return row ? toInterest(row) : null;
}

/** What a website character has sent, newest first. */
export function interestsForCharacter(guildId: string, characterId: number): PantryInterest[] {
  return (
    getDatabase()
      .prepare(
        "SELECT * FROM pantry_interests WHERE guild_id = ? AND character_id = ? AND state = 'submitted' ORDER BY id DESC",
      )
      .all(guildId, characterId) as PantryDbRow[]
  ).map(toInterest);
}

/** What a Discord account has sent and is still open, newest first. */
export function openForUser(guildId: string, userId: string): PantryInterest[] {
  return (
    getDatabase()
      .prepare(
        "SELECT * FROM pantry_interests WHERE guild_id = ? AND user_id = ? AND state = 'submitted' AND status IN ('new', 'talking') ORDER BY id DESC",
      )
      .all(guildId, userId) as PantryDbRow[]
  ).map(toInterest);
}

/** Gone for good. They may register again. */
export function deleteInterest(id: number): void {
  getDatabase().prepare("DELETE FROM pantry_interests WHERE id = ?").run(id);
}

/**
 * The accepted pantries a website character may ask refills for: the one
 * they registered themselves, one registered from the Discord account their
 * GTA:World account is linked to, or one staff tied to the portal partner
 * they order for.
 */
export function pantriesRunBy(
  guildId: string,
  who: { characterId: number; userId: string | null; partnerId: number | null },
): PantryInterest[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM pantry_interests
          WHERE guild_id = ? AND state = 'submitted' AND status = 'accepted'
            AND (character_id = ? OR (? IS NOT NULL AND user_id = ?) OR (? IS NOT NULL AND partner_id = ?))
          ORDER BY business COLLATE NOCASE, id`,
      )
      .all(guildId, who.characterId, who.userId, who.userId, who.partnerId, who.partnerId) as PantryDbRow[]
  ).map(toInterest);
}

// --- Refills ----------------------------------------------------------------------

/** How empty it is, as they say it. */
export type RefillLevel = "low" | "empty";

export const REFILL_LEVEL_META: Record<RefillLevel, { label: string; emoji: string }> = {
  low: { label: "Running low", emoji: "🟡" },
  empty: { label: "Empty", emoji: "🔴" },
};

export type RefillStatus = "requested" | "planned" | "done" | "cancelled";

export const REFILL_STATUSES: RefillStatus[] = ["requested", "planned", "done", "cancelled"];

export const REFILL_STATUS_META: Record<
  RefillStatus,
  { label: string; emoji: string; colour: number; open: boolean; theirNote: string }
> = {
  requested: {
    label: "Asked",
    emoji: "🆕",
    colour: 0x3b82f6,
    open: true,
    theirNote: "We've got it, and we'll arrange a delivery with you.",
  },
  planned: {
    label: "On its way",
    emoji: "🚚",
    colour: 0xf59e0b,
    open: true,
    theirNote: "A refill is planned. Our note says when.",
  },
  done: {
    label: "Refilled",
    emoji: "✅",
    colour: 0x16a34a,
    open: false,
    theirNote: "Refilled. Thank you for hosting!",
  },
  cancelled: {
    label: "Cancelled",
    emoji: "⛔",
    colour: 0x6b7280,
    open: false,
    theirNote: "This one was cancelled.",
  },
};

export function isRefillStatus(value: string): value is RefillStatus {
  return (REFILL_STATUSES as string[]).includes(value);
}

export function isRefillLevel(value: string): value is RefillLevel {
  return value === "low" || value === "empty";
}

export interface PantryRefill {
  id: number;
  guildId: string;
  pantryId: number;
  /** The character who asked, on the website. */
  characterId: number;
  characterName: string;
  /** Their Discord account, where their GTA:World account is linked to one, to tell them by DM. */
  userId: string | null;
  level: RefillLevel;
  /** What's running out. */
  needs: string | null;
  notes: string | null;
  status: RefillStatus;
  /** A line from staff, shown to them. */
  staffNote: string | null;
  handledBy: string | null;
  /** The post in the pantry channel. */
  channelId: string | null;
  messageId: string | null;
  createdAt: number;
  updatedAt: number;
}

interface RefillDbRow {
  id: number;
  guild_id: string;
  pantry_id: number;
  character_id: number;
  character_name: string;
  user_id: string | null;
  level: string;
  needs: string | null;
  notes: string | null;
  status: string;
  staff_note: string | null;
  handled_by: string | null;
  channel_id: string | null;
  message_id: string | null;
  created_at: number;
  updated_at: number;
}

function toRefill(row: RefillDbRow): PantryRefill {
  return {
    id: row.id,
    guildId: row.guild_id,
    pantryId: row.pantry_id,
    characterId: row.character_id,
    characterName: row.character_name,
    userId: row.user_id,
    level: row.level === "empty" ? "empty" : "low",
    needs: row.needs,
    notes: row.notes,
    status: isRefillStatus(row.status) ? row.status : "requested",
    staffNote: row.staff_note,
    handledBy: row.handled_by,
    channelId: row.channel_id,
    messageId: row.message_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createRefill(input: {
  guildId: string;
  pantryId: number;
  characterId: number;
  characterName: string;
  userId: string | null;
  level: RefillLevel;
  needs: string | null;
  notes: string | null;
}): PantryRefill {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO pantry_refills
         (guild_id, pantry_id, character_id, character_name, user_id, level, needs, notes, created_at, updated_at)
       VALUES (@guildId, @pantryId, @characterId, @characterName, @userId, @level, @needs, @notes, @now, @now)`,
    )
    .run({ ...input, now });
  return getRefill(Number(result.lastInsertRowid))!;
}

export function getRefill(id: number): PantryRefill | null {
  const row = getDatabase().prepare("SELECT * FROM pantry_refills WHERE id = ?").get(id) as RefillDbRow | undefined;
  return row ? toRefill(row) : null;
}

const REFILL_COLUMNS: Record<string, string> = {
  status: "status",
  staffNote: "staff_note",
  handledBy: "handled_by",
  channelId: "channel_id",
  messageId: "message_id",
};

export function updateRefill(
  id: number,
  patch: Partial<Pick<PantryRefill, "status" | "staffNote" | "handledBy" | "channelId" | "messageId">>,
): PantryRefill | null {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const column = REFILL_COLUMNS[key];
    if (!column || value === undefined) continue;
    sets.push(`${column} = ?`);
    values.push(value);
  }
  if (sets.length === 0) return getRefill(id);
  sets.push("updated_at = ?");
  values.push(Date.now(), id);
  getDatabase().prepare(`UPDATE pantry_refills SET ${sets.join(", ")} WHERE id = ?`).run(...values);
  return getRefill(id);
}

/** One pantry's refills, newest first. */
export function refillsFor(pantryId: number, limit = 50): PantryRefill[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM pantry_refills WHERE pantry_id = ? ORDER BY created_at DESC, id DESC LIMIT ?")
      .all(pantryId, limit) as RefillDbRow[]
  ).map(toRefill);
}

/** A pantry's refill still being dealt with, if it has one. */
export function openRefillFor(pantryId: number): PantryRefill | null {
  const row = getDatabase()
    .prepare(
      "SELECT * FROM pantry_refills WHERE pantry_id = ? AND status IN ('requested', 'planned') ORDER BY id DESC LIMIT 1",
    )
    .get(pantryId) as RefillDbRow | undefined;
  return row ? toRefill(row) : null;
}

/** Every refill still being dealt with, oldest first: the order to get round them in. */
export function listOpenRefills(guildId: string): PantryRefill[] {
  return (
    getDatabase()
      .prepare(
        "SELECT * FROM pantry_refills WHERE guild_id = ? AND status IN ('requested', 'planned') ORDER BY created_at ASC, id ASC",
      )
      .all(guildId) as RefillDbRow[]
  ).map(toRefill);
}

/** Refills nobody has picked up yet, for the dashboard's menu. */
export function countRequestedRefills(guildId: string): number {
  const row = getDatabase()
    .prepare("SELECT COUNT(*) AS n FROM pantry_refills WHERE guild_id = ? AND status = 'requested'")
    .get(guildId) as { n: number };
  return row.n;
}
