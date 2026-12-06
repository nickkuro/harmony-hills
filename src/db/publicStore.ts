import { getDatabase } from "./schema.js";
import type { GtawCharacterRef } from "../types.js";

/**
 * What the public website keeps: who is signed in with GTA:World, the codes
 * that tie an account to Discord, applications still being written, and what
 * applicants wrote back from the site.
 *
 * Apart from `store.ts` because none of it is read by the bot or the staff
 * dashboard, and a public session in particular must never be mistaken for a
 * staff one.
 */

function parseCharacters(raw: string): GtawCharacterRef[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is GtawCharacterRef =>
        typeof entry === "object" &&
        entry !== null &&
        Number.isInteger((entry as GtawCharacterRef).id),
    );
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export interface PublicSessionRow {
  id: string;
  guildId: string;
  gtawId: number;
  username: string;
  characters: GtawCharacterRef[];
  characterId: number | null;
  csrfToken: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
}

interface PublicSessionDbRow {
  id: string;
  guild_id: string;
  gtaw_id: number;
  username: string;
  characters: string;
  character_id: number | null;
  csrf_token: string;
  created_at: number;
  last_seen_at: number;
  expires_at: number;
}

function toSession(row: PublicSessionDbRow): PublicSessionRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    gtawId: row.gtaw_id,
    username: row.username,
    characters: parseCharacters(row.characters),
    characterId: row.character_id,
    csrfToken: row.csrf_token,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at,
  };
}

export function createPublicSession(input: {
  id: string;
  guildId: string;
  gtawId: number;
  username: string;
  characters: GtawCharacterRef[];
  characterId: number | null;
  csrfToken: string;
  expiresAt: number;
}): PublicSessionRow {
  const now = Date.now();
  getDatabase()
    .prepare(
      `INSERT INTO public_sessions
         (id, guild_id, gtaw_id, username, characters, character_id, csrf_token,
          created_at, last_seen_at, expires_at)
       VALUES (@id, @guildId, @gtawId, @username, @characters, @characterId, @csrfToken,
               @now, @now, @expiresAt)`,
    )
    .run({ ...input, characters: JSON.stringify(input.characters), now });
  return getPublicSession(input.id)!;
}

export function getPublicSession(id: string): PublicSessionRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM public_sessions WHERE id = ?")
    .get(id) as PublicSessionDbRow | undefined;
  return row ? toSession(row) : null;
}

export function touchPublicSession(id: string): void {
  getDatabase()
    .prepare("UPDATE public_sessions SET last_seen_at = ? WHERE id = ?")
    .run(Date.now(), id);
}

/** Only a character the session's own account lists may be chosen. */
export function choosePublicCharacter(id: string, characterId: number): boolean {
  const session = getPublicSession(id);
  if (!session || !session.characters.some((entry) => entry.id === characterId)) {
    return false;
  }
  getDatabase()
    .prepare("UPDATE public_sessions SET character_id = ? WHERE id = ?")
    .run(characterId, id);
  rememberCharacterChoice(session.guildId, session.gtawId, characterId);
  return true;
}

/** Remembers the character an account chose, for its next sign-in. */
export function rememberCharacterChoice(guildId: string, gtawId: number, characterId: number): void {
  getDatabase()
    .prepare(
      `INSERT INTO public_character_choices (guild_id, gtaw_id, character_id, chosen_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (guild_id, gtaw_id) DO UPDATE SET
         character_id = excluded.character_id, chosen_at = excluded.chosen_at`,
    )
    .run(guildId, gtawId, characterId, Date.now());
}

/** Forgets an account's chosen character, for signing out completely. */
export function forgetCharacterChoice(guildId: string, gtawId: number): void {
  getDatabase()
    .prepare("DELETE FROM public_character_choices WHERE guild_id = ? AND gtaw_id = ?")
    .run(guildId, gtawId);
}

/** Ends every website session an account has, in every browser. */
export function deletePublicSessionsForAccount(guildId: string, gtawId: number): number {
  return getDatabase()
    .prepare("DELETE FROM public_sessions WHERE guild_id = ? AND gtaw_id = ?")
    .run(guildId, gtawId).changes;
}

/** The character an account last chose, if it has chosen one. */
export function rememberedCharacterChoice(guildId: string, gtawId: number): number | null {
  const row = getDatabase()
    .prepare("SELECT character_id FROM public_character_choices WHERE guild_id = ? AND gtaw_id = ?")
    .get(guildId, gtawId) as { character_id: number } | undefined;
  return row?.character_id ?? null;
}

export function deletePublicSession(id: string): void {
  getDatabase().prepare("DELETE FROM public_sessions WHERE id = ?").run(id);
}

export function prunePublicSessions(idleMs: number): number {
  const now = Date.now();
  return getDatabase()
    .prepare("DELETE FROM public_sessions WHERE expires_at <= ? OR last_seen_at <= ?")
    .run(now, now - idleMs).changes;
}

// ---------------------------------------------------------------------------
// Link codes
// ---------------------------------------------------------------------------

export interface LinkCodeRow {
  code: string;
  guildId: string;
  gtawId: number;
  username: string;
  characters: GtawCharacterRef[];
  createdAt: number;
  expiresAt: number;
}

interface LinkCodeDbRow {
  code: string;
  guild_id: string;
  gtaw_id: number;
  username: string;
  characters: string;
  created_at: number;
  expires_at: number;
}

function toCode(row: LinkCodeDbRow): LinkCodeRow {
  return {
    code: row.code,
    guildId: row.guild_id,
    gtawId: row.gtaw_id,
    username: row.username,
    characters: parseCharacters(row.characters),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

/** The account's live code, if it has one that hasn't run out. */
export function getLinkCodeFor(guildId: string, gtawId: number): LinkCodeRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM gtaw_link_codes WHERE guild_id = ? AND gtaw_id = ? AND expires_at > ?")
    .get(guildId, gtawId, Date.now()) as LinkCodeDbRow | undefined;
  return row ? toCode(row) : null;
}

/** Replaces whatever code the account held with a new one. */
export function saveLinkCode(input: {
  code: string;
  guildId: string;
  gtawId: number;
  username: string;
  characters: GtawCharacterRef[];
  expiresAt: number;
}): LinkCodeRow {
  const db = getDatabase();
  db.prepare("DELETE FROM gtaw_link_codes WHERE guild_id = ? AND gtaw_id = ?").run(
    input.guildId,
    input.gtawId,
  );
  db.prepare(
    `INSERT INTO gtaw_link_codes (code, guild_id, gtaw_id, username, characters, created_at, expires_at)
     VALUES (@code, @guildId, @gtawId, @username, @characters, @now, @expiresAt)`,
  ).run({ ...input, characters: JSON.stringify(input.characters), now: Date.now() });
  return getLinkCodeFor(input.guildId, input.gtawId)!;
}

/**
 * Redeems a code once. Deleted whatever the outcome, so it can't be tried
 * again; an expired one reads as unknown.
 */
export function takeLinkCode(guildId: string, code: string): LinkCodeRow | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM gtaw_link_codes WHERE guild_id = ? AND code = ?")
    .get(guildId, code) as LinkCodeDbRow | undefined;
  if (!row) return null;
  db.prepare("DELETE FROM gtaw_link_codes WHERE code = ?").run(row.code);
  return row.expires_at > Date.now() ? toCode(row) : null;
}

export function pruneLinkCodes(): number {
  return getDatabase()
    .prepare("DELETE FROM gtaw_link_codes WHERE expires_at <= ?")
    .run(Date.now()).changes;
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

export interface WebDraftRow {
  guildId: string;
  gtawId: number;
  characterId: number;
  position: string;
  answers: Record<string, string>;
  updatedAt: number;
}

interface WebDraftDbRow {
  guild_id: string;
  gtaw_id: number;
  character_id: number;
  position: string;
  answers: string;
  updated_at: number;
}

function toDraft(row: WebDraftDbRow): WebDraftRow {
  let answers: Record<string, string> = {};
  try {
    const parsed: unknown = JSON.parse(row.answers);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      answers = Object.fromEntries(
        Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
      );
    }
  } catch {
    // A mangled draft starts again empty rather than failing the page.
  }
  return {
    guildId: row.guild_id,
    gtawId: row.gtaw_id,
    characterId: row.character_id,
    position: row.position,
    answers,
    updatedAt: row.updated_at,
  };
}

export function getWebDraft(
  guildId: string,
  gtawId: number,
  characterId: number,
  position: string,
): WebDraftRow | null {
  const row = getDatabase()
    .prepare(
      "SELECT * FROM web_drafts WHERE guild_id = ? AND gtaw_id = ? AND character_id = ? AND position = ?",
    )
    .get(guildId, gtawId, characterId, position) as WebDraftDbRow | undefined;
  return row ? toDraft(row) : null;
}

export function getWebDraftsFor(guildId: string, gtawId: number, characterId: number): WebDraftRow[] {
  return (
    getDatabase()
      .prepare(
        "SELECT * FROM web_drafts WHERE guild_id = ? AND gtaw_id = ? AND character_id = ? ORDER BY updated_at DESC",
      )
      .all(guildId, gtawId, characterId) as WebDraftDbRow[]
  ).map(toDraft);
}

export function saveWebDraft(input: {
  guildId: string;
  gtawId: number;
  characterId: number;
  position: string;
  answers: Record<string, string>;
}): void {
  getDatabase()
    .prepare(
      `INSERT INTO web_drafts (guild_id, gtaw_id, character_id, position, answers, updated_at)
       VALUES (@guildId, @gtawId, @characterId, @position, @answers, @now)
       ON CONFLICT (guild_id, gtaw_id, character_id, position) DO UPDATE SET
         answers = excluded.answers,
         updated_at = excluded.updated_at`,
    )
    .run({ ...input, answers: JSON.stringify(input.answers), now: Date.now() });
}

export function deleteWebDraft(
  guildId: string,
  gtawId: number,
  characterId: number,
  position: string,
): void {
  getDatabase()
    .prepare(
      "DELETE FROM web_drafts WHERE guild_id = ? AND gtaw_id = ? AND character_id = ? AND position = ?",
    )
    .run(guildId, gtawId, characterId, position);
}

/** Drafts nobody has touched in a long while. */
export function pruneWebDrafts(olderThanMs: number): number {
  return getDatabase()
    .prepare("DELETE FROM web_drafts WHERE updated_at <= ?")
    .run(Date.now() - olderThanMs).changes;
}

// ---------------------------------------------------------------------------
// Applicants writing back
// ---------------------------------------------------------------------------

/** Where an applicant's reply came from: the website, their Discord thread, or a DM to the bot. */
export type ApplicantMessageSource = "web" | "thread" | "dm";

export interface ApplicantMessageRow {
  id: number;
  applicationId: number;
  body: string;
  source: ApplicantMessageSource;
  /** The Discord message, for one sent there. */
  messageId: string | null;
  /** Where to see it in Discord, for one sent in their thread. */
  jumpUrl: string | null;
  /** What they attached, as Discord's addresses for it. */
  attachments: string[];
  editedAt: number | null;
  createdAt: number;
}

interface ApplicantMessageDbRow {
  id: number;
  application_id: number;
  body: string;
  source: string;
  message_id: string | null;
  jump_url: string | null;
  attachments: string;
  edited_at: number | null;
  created_at: number;
}

function toApplicantMessage(row: ApplicantMessageDbRow): ApplicantMessageRow {
  let attachments: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.attachments);
    if (Array.isArray(parsed)) attachments = parsed.filter((one): one is string => typeof one === "string");
  } catch {
    // Left empty.
  }
  return {
    id: row.id,
    applicationId: row.application_id,
    body: row.body,
    source: row.source === "thread" || row.source === "dm" ? row.source : "web",
    messageId: row.message_id,
    jumpUrl: row.jump_url,
    attachments,
    editedAt: row.edited_at,
    createdAt: row.created_at,
  };
}

/** A reply from the website. */
export function addApplicantMessage(applicationId: number, body: string): void {
  getDatabase()
    .prepare("INSERT INTO applicant_messages (application_id, body, source, created_at) VALUES (?, ?, 'web', ?)")
    .run(applicationId, body, Date.now());
}

/**
 * A reply sent on Discord, kept as it was relayed. An edit to one already
 * kept rewrites it and says when; one sent before replies were kept, edited
 * since, is kept as it now reads.
 */
export function keepDiscordReply(input: {
  applicationId: number;
  source: "thread" | "dm";
  messageId: string;
  body: string;
  attachments: string[];
  jumpUrl: string | null;
  sentAt: number;
  edited: boolean;
}): void {
  const db = getDatabase();
  const attachments = JSON.stringify(input.attachments);
  if (input.edited) {
    const changed = db
      .prepare("UPDATE applicant_messages SET body = ?, attachments = ?, edited_at = ? WHERE message_id = ? AND application_id = ?")
      .run(input.body, attachments, Date.now(), input.messageId, input.applicationId);
    if (changed.changes > 0) return;
  }
  db.prepare(
    `INSERT INTO applicant_messages (application_id, body, source, message_id, jump_url, attachments, edited_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.applicationId,
    input.body,
    input.source,
    input.messageId,
    input.jumpUrl,
    attachments,
    input.edited ? Date.now() : null,
    input.sentAt,
  );
}

export function getApplicantMessages(applicationId: number): ApplicantMessageRow[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM applicant_messages WHERE application_id = ? ORDER BY created_at ASC, id ASC")
      .all(applicationId) as ApplicantMessageDbRow[]
  ).map(toApplicantMessage);
}

/** How many the applicant has sent from the website in the last while, to slow a flood. */
export function countRecentApplicantMessages(applicationId: number, sinceMs: number): number {
  return (
    getDatabase()
      .prepare("SELECT COUNT(*) AS n FROM applicant_messages WHERE application_id = ? AND source = 'web' AND created_at > ?")
      .get(applicationId, Date.now() - sinceMs) as { n: number }
  ).n;
}

// ---------------------------------------------------------------------------
// Applications, as the website sees them
// ---------------------------------------------------------------------------

/** Application ids filed under any of these characters, newest first. */
export function applicationIdsForCharacters(guildId: string, characterIds: number[]): number[] {
  if (characterIds.length === 0) return [];
  const marks = characterIds.map(() => "?").join(", ");
  return (
    getDatabase()
      .prepare(
        `SELECT id FROM applications
         WHERE guild_id = ? AND gtaw_character_id IN (${marks}) AND state != 'in_progress'
         ORDER BY id DESC`,
      )
      .all(guildId, ...characterIds) as { id: number }[]
  ).map((row) => row.id);
}
