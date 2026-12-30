import { getDatabase } from "./schema.js";

/**
 * In-character mail, as stored. See `mailboxes`, `mail_messages` and
 * `mail_items` in the schema; the rules live in `src/mail.ts`.
 */

/**
 * A person's own mailbox, a team's shared one, or a distribution group: an
 * address that delivers to everybody in some positions, read by nobody as
 * itself, and written to only by the positions allowed.
 */
export type MailboxKind = "person" | "shared" | "group";

export interface Mailbox {
  id: number;
  guildId: string;
  kind: MailboxKind;
  /** `elena.rousseau@harmonyhills.com`, lower-case. */
  address: string;
  displayName: string;
  /** The staff file it belongs to. */
  applicationId: number | null;
  /** The GTA:World character it belongs to, where known. */
  characterId: number | null;
  /** An agency member on file it was opened for, until they claim it. */
  agencyMemberId: number | null;
  /** Who to DM about new mail. */
  userId: string | null;
  notify: boolean;
  signature: string | null;
  /** A shared mailbox's channel for short notices of new mail. */
  alertChannelId: string | null;
  createdAt: number;
  /** Set once its owner has left: nothing more is delivered to it. */
  closedAt: number | null;
}

interface MailboxDbRow {
  id: number;
  guild_id: string;
  kind: string;
  address: string;
  display_name: string;
  application_id: number | null;
  character_id: number | null;
  agency_member_id: number | null;
  user_id: string | null;
  notify: number;
  signature: string | null;
  alert_channel_id: string | null;
  created_at: number;
  closed_at: number | null;
}

function toMailbox(row: MailboxDbRow): Mailbox {
  return {
    id: row.id,
    guildId: row.guild_id,
    kind: row.kind === "shared" || row.kind === "group" ? row.kind : "person",
    address: row.address,
    displayName: row.display_name,
    applicationId: row.application_id,
    characterId: row.character_id,
    agencyMemberId: row.agency_member_id,
    userId: row.user_id,
    notify: row.notify === 1,
    signature: row.signature,
    alertChannelId: row.alert_channel_id,
    createdAt: row.created_at,
    closedAt: row.closed_at,
  };
}

export interface NewMailbox {
  guildId: string;
  kind: MailboxKind;
  address: string;
  displayName: string;
  applicationId?: number | null;
  characterId?: number | null;
  agencyMemberId?: number | null;
  userId?: string | null;
}

export function createMailbox(input: NewMailbox): Mailbox {
  const result = getDatabase()
    .prepare(
      `INSERT INTO mailboxes (guild_id, kind, address, display_name, application_id, character_id, agency_member_id, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.guildId,
      input.kind,
      input.address.toLowerCase(),
      input.displayName,
      input.applicationId ?? null,
      input.characterId ?? null,
      input.agencyMemberId ?? null,
      input.userId ?? null,
      Date.now(),
    );
  return getMailbox(Number(result.lastInsertRowid))!;
}

export function getMailbox(id: number): Mailbox | null {
  const row = getDatabase().prepare("SELECT * FROM mailboxes WHERE id = ?").get(id) as MailboxDbRow | undefined;
  return row ? toMailbox(row) : null;
}

export function getMailboxByAddress(guildId: string, address: string): Mailbox | null {
  const row = getDatabase()
    .prepare("SELECT * FROM mailboxes WHERE guild_id = ? AND address = ?")
    .get(guildId, address.trim().toLowerCase()) as MailboxDbRow | undefined;
  return row ? toMailbox(row) : null;
}

export function mailboxForApplication(applicationId: number): Mailbox | null {
  const row = getDatabase()
    .prepare("SELECT * FROM mailboxes WHERE application_id = ? ORDER BY id LIMIT 1")
    .get(applicationId) as MailboxDbRow | undefined;
  return row ? toMailbox(row) : null;
}

/** A character's own mailbox from outside: not a staff file's. */
export function mailboxForCharacter(guildId: string, characterId: number): Mailbox | null {
  const row = getDatabase()
    .prepare(
      "SELECT * FROM mailboxes WHERE guild_id = ? AND character_id = ? AND application_id IS NULL AND kind = 'person' ORDER BY id LIMIT 1",
    )
    .get(guildId, characterId) as MailboxDbRow | undefined;
  return row ? toMailbox(row) : null;
}

export function mailboxForAgencyMember(agencyMemberId: number): Mailbox | null {
  const row = getDatabase()
    .prepare("SELECT * FROM mailboxes WHERE agency_member_id = ? ORDER BY id LIMIT 1")
    .get(agencyMemberId) as MailboxDbRow | undefined;
  return row ? toMailbox(row) : null;
}

export function listMailboxes(guildId: string, options: { kind?: MailboxKind; open?: boolean } = {}): Mailbox[] {
  const where = ["guild_id = ?"];
  const params: unknown[] = [guildId];
  if (options.kind) {
    where.push("kind = ?");
    params.push(options.kind);
  }
  if (options.open) where.push("closed_at IS NULL");
  return (
    getDatabase()
      .prepare(`SELECT * FROM mailboxes WHERE ${where.join(" AND ")} ORDER BY display_name COLLATE NOCASE`)
      .all(...params) as MailboxDbRow[]
  ).map(toMailbox);
}

export function addressTaken(guildId: string, address: string): boolean {
  return Boolean(
    getDatabase().prepare("SELECT 1 FROM mailboxes WHERE guild_id = ? AND address = ?").get(guildId, address.toLowerCase()),
  );
}

const MAILBOX_COLUMNS = {
  address: "address",
  displayName: "display_name",
  characterId: "character_id",
  agencyMemberId: "agency_member_id",
  userId: "user_id",
  notify: "notify",
  signature: "signature",
  alertChannelId: "alert_channel_id",
  closedAt: "closed_at",
} as const;

export function updateMailbox(
  id: number,
  patch: Partial<Pick<Mailbox, keyof typeof MAILBOX_COLUMNS>>,
): void {
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const [key, column] of Object.entries(MAILBOX_COLUMNS) as [keyof typeof MAILBOX_COLUMNS, string][]) {
    if (!(key in patch)) continue;
    const value = patch[key];
    sets.push(`${column} = ?`);
    params.push(typeof value === "boolean" ? (value ? 1 : 0) : key === "address" ? String(value).toLowerCase() : (value ?? null));
  }
  if (sets.length === 0) return;
  getDatabase().prepare(`UPDATE mailboxes SET ${sets.join(", ")} WHERE id = ?`).run(...params, id);
}

/** Takes a mailbox away with everything in it, and any message nobody else holds. */
export function deleteMailbox(id: number): void {
  const db = getDatabase();
  db.transaction(() => {
    db.prepare("DELETE FROM mail_items WHERE mailbox_id = ?").run(id);
    db.prepare("DELETE FROM mailboxes WHERE id = ?").run(id);
    pruneMessages();
  })();
}

export function positionsFor(mailboxId: number): string[] {
  return (
    getDatabase().prepare("SELECT position FROM mailbox_positions WHERE mailbox_id = ? ORDER BY position").all(mailboxId) as {
      position: string;
    }[]
  ).map((row) => row.position);
}

export function setPositions(mailboxId: number, positions: string[]): void {
  const db = getDatabase();
  db.transaction(() => {
    db.prepare("DELETE FROM mailbox_positions WHERE mailbox_id = ?").run(mailboxId);
    const add = db.prepare("INSERT OR IGNORE INTO mailbox_positions (mailbox_id, position) VALUES (?, ?)");
    for (const position of positions) add.run(mailboxId, position);
  })();
}

/**
 * Moves everything in one mailbox into another, folders and all, then removes
 * the first: for a staff member who'd been writing from a visitor's mailbox on
 * the website before the site knew who they were. What they sent from it
 * reads as theirs, from the mailbox it's now in.
 */
export function mergeMailbox(fromId: number, toId: number): number {
  const db = getDatabase();
  let moved = 0;
  db.transaction(() => {
    db.prepare("UPDATE mail_folders SET mailbox_id = ? WHERE mailbox_id = ?").run(toId, fromId);
    moved = db.prepare("UPDATE mail_items SET mailbox_id = ? WHERE mailbox_id = ?").run(toId, fromId).changes;
    db.prepare("UPDATE mail_messages SET from_mailbox_id = ? WHERE from_mailbox_id = ?").run(toId, fromId);
    db.prepare("DELETE FROM mailboxes WHERE id = ?").run(fromId);
  })();
  return moved;
}

// --- Distribution groups -------------------------------------------------------

/** Every position's holders, in a group's rules: everybody on the books. */
export const EVERYONE = "*";

export interface GroupRules {
  /** Whose mailboxes it delivers to, by position; EVERYONE for all. */
  members: string[];
  /** Who may write to it, by position; EVERYONE for all. The board always may. */
  senders: string[];
}

export function groupRules(mailboxId: number): GroupRules {
  const rows = getDatabase()
    .prepare("SELECT role, position FROM mail_group_rules WHERE mailbox_id = ? ORDER BY position")
    .all(mailboxId) as { role: string; position: string }[];
  return {
    members: rows.filter((row) => row.role === "member").map((row) => row.position),
    senders: rows.filter((row) => row.role === "sender").map((row) => row.position),
  };
}

export function setGroupRules(mailboxId: number, rules: GroupRules): void {
  const db = getDatabase();
  db.transaction(() => {
    db.prepare("DELETE FROM mail_group_rules WHERE mailbox_id = ?").run(mailboxId);
    const add = db.prepare("INSERT OR IGNORE INTO mail_group_rules (mailbox_id, role, position) VALUES (?, ?, ?)");
    for (const position of rules.members) add.run(mailboxId, "member", position);
    for (const position of rules.senders) add.run(mailboxId, "sender", position);
  })();
}

// --- Folders -----------------------------------------------------------------

export interface MailFolder {
  id: number;
  mailboxId: number;
  name: string;
}

export function listFolders(mailboxId: number): MailFolder[] {
  return (
    getDatabase()
      .prepare("SELECT id, mailbox_id, name FROM mail_folders WHERE mailbox_id = ? ORDER BY name COLLATE NOCASE")
      .all(mailboxId) as { id: number; mailbox_id: number; name: string }[]
  ).map((row) => ({ id: row.id, mailboxId: row.mailbox_id, name: row.name }));
}

export function getFolder(id: number): MailFolder | null {
  const row = getDatabase().prepare("SELECT id, mailbox_id, name FROM mail_folders WHERE id = ?").get(id) as
    | { id: number; mailbox_id: number; name: string }
    | undefined;
  return row ? { id: row.id, mailboxId: row.mailbox_id, name: row.name } : null;
}

export function createFolder(mailboxId: number, name: string): MailFolder {
  const result = getDatabase()
    .prepare("INSERT INTO mail_folders (mailbox_id, name, created_at) VALUES (?, ?, ?)")
    .run(mailboxId, name, Date.now());
  return getFolder(Number(result.lastInsertRowid))!;
}

export function renameFolder(id: number, name: string): void {
  getDatabase().prepare("UPDATE mail_folders SET name = ? WHERE id = ?").run(name, id);
}

/** Takes a folder away; what was in it goes back to the Inbox. */
export function deleteFolder(folder: MailFolder): void {
  const db = getDatabase();
  db.transaction(() => {
    db.prepare("UPDATE mail_items SET folder = 'inbox', moved_at = ? WHERE mailbox_id = ? AND folder = ?").run(
      Date.now(),
      folder.mailboxId,
      `f:${folder.id}`,
    );
    db.prepare("DELETE FROM mail_folders WHERE id = ?").run(folder.id);
  })();
}

// --- Messages ----------------------------------------------------------------

export interface Recipient {
  mailboxId: number;
  name: string;
  address: string;
  /** On the Cc line rather than To. */
  cc: boolean;
}

export type Importance = "normal" | "high";

export interface MailMessage {
  id: number;
  guildId: string;
  threadKey: string;
  inReplyTo: number | null;
  fromMailboxId: number;
  fromName: string;
  fromAddress: string;
  recipients: Recipient[];
  subject: string;
  body: string;
  importance: Importance;
  writtenByUserId: string | null;
  createdAt: number;
  /** Null for a draft. */
  sentAt: number | null;
}

interface MessageDbRow {
  id: number;
  guild_id: string;
  thread_key: string;
  in_reply_to: number | null;
  from_mailbox_id: number;
  from_name: string;
  from_address: string;
  recipients: string;
  subject: string;
  body: string;
  importance: string;
  written_by_user_id: string | null;
  created_at: number;
  sent_at: number | null;
}

function parseRecipients(raw: string): Recipient[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as Recipient[]) : [];
  } catch {
    return [];
  }
}

function toMessage(row: MessageDbRow): MailMessage {
  return {
    id: row.id,
    guildId: row.guild_id,
    threadKey: row.thread_key,
    inReplyTo: row.in_reply_to,
    fromMailboxId: row.from_mailbox_id,
    fromName: row.from_name,
    fromAddress: row.from_address,
    recipients: parseRecipients(row.recipients),
    subject: row.subject,
    body: row.body,
    importance: row.importance === "high" ? "high" : "normal",
    writtenByUserId: row.written_by_user_id,
    createdAt: row.created_at,
    sentAt: row.sent_at,
  };
}

export type NewMessage = Omit<MailMessage, "id" | "createdAt">;

export function insertMessage(input: NewMessage): MailMessage {
  const result = getDatabase()
    .prepare(
      `INSERT INTO mail_messages
         (guild_id, thread_key, in_reply_to, from_mailbox_id, from_name, from_address, recipients, subject, body,
          importance, written_by_user_id, created_at, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.guildId,
      input.threadKey,
      input.inReplyTo,
      input.fromMailboxId,
      input.fromName,
      input.fromAddress,
      JSON.stringify(input.recipients),
      input.subject,
      input.body,
      input.importance,
      input.writtenByUserId,
      Date.now(),
      input.sentAt,
    );
  return getMessage(Number(result.lastInsertRowid))!;
}

/** A draft, rewritten, or sent at last. */
export function updateMessage(
  id: number,
  patch: Pick<MailMessage, "recipients" | "subject" | "body" | "importance" | "sentAt" | "writtenByUserId">,
): void {
  getDatabase()
    .prepare(
      "UPDATE mail_messages SET recipients = ?, subject = ?, body = ?, importance = ?, sent_at = ?, written_by_user_id = ? WHERE id = ?",
    )
    .run(JSON.stringify(patch.recipients), patch.subject, patch.body, patch.importance, patch.sentAt, patch.writtenByUserId, id);
}

export function getMessage(id: number): MailMessage | null {
  const row = getDatabase().prepare("SELECT * FROM mail_messages WHERE id = ?").get(id) as MessageDbRow | undefined;
  return row ? toMessage(row) : null;
}

/** The sent messages of a conversation a mailbox holds a copy of, oldest first. */
export function threadFor(mailboxId: number, guildId: string, threadKey: string): MailMessage[] {
  return (
    getDatabase()
      .prepare(
        `SELECT m.* FROM mail_messages m
          WHERE m.guild_id = ? AND m.thread_key = ? AND m.sent_at IS NOT NULL
            AND EXISTS (SELECT 1 FROM mail_items i WHERE i.message_id = m.id AND i.mailbox_id = ? AND i.folder <> 'deleted')
          ORDER BY m.sent_at ASC, m.id ASC`,
      )
      .all(guildId, threadKey, mailboxId) as MessageDbRow[]
  ).map(toMessage);
}

/** How many messages a mailbox has sent since a moment. */
export function sentSince(mailboxId: number, since: number): number {
  const row = getDatabase()
    .prepare("SELECT COUNT(*) AS n FROM mail_messages WHERE from_mailbox_id = ? AND sent_at >= ?")
    .get(mailboxId, since) as { n: number };
  return row.n;
}

/** Messages nobody holds a copy of any more. */
function pruneMessages(): void {
  getDatabase()
    .prepare("DELETE FROM mail_messages WHERE NOT EXISTS (SELECT 1 FROM mail_items i WHERE i.message_id = mail_messages.id)")
    .run();
}

// --- Items: each mailbox's copy -----------------------------------------------

export interface MailItem {
  id: number;
  mailboxId: number;
  messageId: number;
  /** `inbox`, `drafts`, `sent`, `archive`, `deleted`, or `f:<id>` for a folder of their own. */
  folder: string;
  readAt: number | null;
  flagged: boolean;
  movedAt: number;
  alertedAt: number | null;
}

export type ItemWithMessage = MailItem & { message: MailMessage };

interface ItemDbRow {
  id: number;
  mailbox_id: number;
  message_id: number;
  folder: string;
  read_at: number | null;
  flagged: number;
  moved_at: number;
  alerted_at: number | null;
}

function toItem(row: ItemDbRow): MailItem {
  return {
    id: row.id,
    mailboxId: row.mailbox_id,
    messageId: row.message_id,
    folder: row.folder,
    readAt: row.read_at,
    flagged: row.flagged === 1,
    movedAt: row.moved_at,
    alertedAt: row.alerted_at,
  };
}

/** A row joining an item to its message, with the message's columns prefixed `m_`. */
const JOINED = `SELECT i.*, m.id AS m_id, m.guild_id AS m_guild_id, m.thread_key AS m_thread_key, m.in_reply_to AS m_in_reply_to,
  m.from_mailbox_id AS m_from_mailbox_id, m.from_name AS m_from_name, m.from_address AS m_from_address,
  m.recipients AS m_recipients, m.subject AS m_subject, m.body AS m_body, m.importance AS m_importance,
  m.written_by_user_id AS m_written_by_user_id, m.created_at AS m_created_at, m.sent_at AS m_sent_at
  FROM mail_items i JOIN mail_messages m ON m.id = i.message_id`;

function toJoined(row: Record<string, unknown>): ItemWithMessage {
  const message: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) if (key.startsWith("m_")) message[key.slice(2)] = value;
  return { ...toItem(row as unknown as ItemDbRow), message: toMessage(message as unknown as MessageDbRow) };
}

export function addItem(
  mailboxId: number,
  messageId: number,
  folder: string,
  options: { read?: boolean; alerted?: boolean } = {},
): MailItem {
  const now = Date.now();
  const result = getDatabase()
    .prepare("INSERT INTO mail_items (mailbox_id, message_id, folder, read_at, moved_at, alerted_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(mailboxId, messageId, folder, options.read ? now : null, now, options.alerted ? now : null);
  return toItem(getDatabase().prepare("SELECT * FROM mail_items WHERE id = ?").get(Number(result.lastInsertRowid)) as ItemDbRow);
}

export function getItem(id: number): ItemWithMessage | null {
  const row = getDatabase().prepare(`${JOINED} WHERE i.id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? toJoined(row) : null;
}

/** A mailbox's copy of a message. */
export function itemFor(mailboxId: number, messageId: number): ItemWithMessage | null {
  const row = getDatabase().prepare(`${JOINED} WHERE i.mailbox_id = ? AND i.message_id = ? ORDER BY i.id LIMIT 1`).get(
    mailboxId,
    messageId,
  ) as Record<string, unknown> | undefined;
  return row ? toJoined(row) : null;
}

export type ListFilter = "all" | "unread" | "flagged";

/** A folder's messages, newest first: narrowed to unread or flagged, and by a search. */
export function listItems(
  mailboxId: number,
  folder: string,
  options: { filter?: ListFilter; query?: string; limit?: number } = {},
): ItemWithMessage[] {
  const where = ["i.mailbox_id = @mailboxId", "i.folder = @folder"];
  if (options.filter === "unread") where.push("i.read_at IS NULL");
  if (options.filter === "flagged") where.push("i.flagged = 1");
  const query = (options.query ?? "").trim().toLowerCase().replace(/[%_]/g, "");
  if (query) {
    where.push(
      `(LOWER(m.subject) LIKE @q OR LOWER(m.body) LIKE @q OR LOWER(m.from_name) LIKE @q OR LOWER(m.from_address) LIKE @q
        OR LOWER(m.recipients) LIKE @q)`,
    );
  }
  return (
    getDatabase()
      .prepare(
        `${JOINED} WHERE ${where.join(" AND ")} ORDER BY COALESCE(m.sent_at, m.created_at) DESC, i.id DESC LIMIT @limit`,
      )
      .all({ mailboxId, folder, q: `%${query}%`, limit: options.limit ?? 300 }) as Record<string, unknown>[]
  ).map(toJoined);
}

/**
 * Mail across several mailboxes and every folder but Deleted Items, newest
 * first: for the dashboard's search, over the mailboxes the reader can open.
 */
export function searchMail(mailboxIds: number[], query: string, limit = 20): ItemWithMessage[] {
  const q = query.trim().toLowerCase().replace(/[%_]/g, "");
  if (!q || mailboxIds.length === 0) return [];
  const boxes = mailboxIds.map((id) => Number(id)).filter(Number.isInteger).join(",");
  return (
    getDatabase()
      .prepare(
        `${JOINED} WHERE i.mailbox_id IN (${boxes}) AND i.folder != 'deleted'
           AND (LOWER(m.subject) LIKE @q OR LOWER(m.body) LIKE @q OR LOWER(m.from_name) LIKE @q
             OR LOWER(m.from_address) LIKE @q OR LOWER(m.recipients) LIKE @q)
         ORDER BY COALESCE(m.sent_at, m.created_at) DESC, i.id DESC LIMIT @limit`,
      )
      .all({ q: `%${q}%`, limit }) as Record<string, unknown>[]
  ).map(toJoined);
}

/** A mailbox's own items among some ids: anything else is quietly left out. */
export function itemsIn(mailboxId: number, ids: number[]): MailItem[] {
  if (ids.length === 0) return [];
  return (
    getDatabase()
      .prepare(`SELECT * FROM mail_items WHERE mailbox_id = ? AND id IN (${ids.map(() => "?").join(", ")})`)
      .all(mailboxId, ...ids) as ItemDbRow[]
  ).map(toItem);
}

export function moveItems(ids: number[], folder: string): void {
  const move = getDatabase().prepare("UPDATE mail_items SET folder = ?, moved_at = ? WHERE id = ?");
  const now = Date.now();
  getDatabase().transaction(() => ids.forEach((id) => move.run(folder, now, id)))();
}

export function setRead(ids: number[], read: boolean): void {
  const update = getDatabase().prepare("UPDATE mail_items SET read_at = ? WHERE id = ?");
  const at = read ? Date.now() : null;
  getDatabase().transaction(() => ids.forEach((id) => update.run(at, id)))();
}

export function setFlag(ids: number[], flagged: boolean): void {
  const update = getDatabase().prepare("UPDATE mail_items SET flagged = ? WHERE id = ?");
  getDatabase().transaction(() => ids.forEach((id) => update.run(flagged ? 1 : 0, id)))();
}

/** Takes copies away for good, and any message nobody holds after. */
export function removeItems(ids: number[]): void {
  const db = getDatabase();
  const remove = db.prepare("DELETE FROM mail_items WHERE id = ?");
  db.transaction(() => {
    ids.forEach((id) => remove.run(id));
    pruneMessages();
  })();
}

/** Unread copies per folder in a mailbox. */
export function unreadByFolder(mailboxId: number): Map<string, number> {
  const rows = getDatabase()
    .prepare("SELECT folder, COUNT(*) AS n FROM mail_items WHERE mailbox_id = ? AND read_at IS NULL GROUP BY folder")
    .all(mailboxId) as { folder: string; n: number }[];
  return new Map(rows.map((row) => [row.folder, row.n]));
}

/** Copies per folder in a mailbox. */
export function countByFolder(mailboxId: number): Map<string, number> {
  const rows = getDatabase()
    .prepare("SELECT folder, COUNT(*) AS n FROM mail_items WHERE mailbox_id = ? GROUP BY folder")
    .all(mailboxId) as { folder: string; n: number }[];
  return new Map(rows.map((row) => [row.folder, row.n]));
}

/** Unread mail in the Inboxes of some mailboxes, all told. */
export function unreadInboxes(mailboxIds: number[]): number {
  if (mailboxIds.length === 0) return 0;
  const row = getDatabase()
    .prepare(
      `SELECT COUNT(*) AS n FROM mail_items WHERE folder = 'inbox' AND read_at IS NULL AND mailbox_id IN (${mailboxIds.map(() => "?").join(", ")})`,
    )
    .get(...mailboxIds) as { n: number };
  return row.n;
}

/** Unread copies nobody has been told about yet, oldest first, for the sweep. */
export function unalerted(guildId: string): ItemWithMessage[] {
  return (
    getDatabase()
      .prepare(
        `${JOINED} JOIN mailboxes b ON b.id = i.mailbox_id
          WHERE b.guild_id = ? AND i.alerted_at IS NULL AND i.read_at IS NULL AND i.folder = 'inbox'
          ORDER BY i.id ASC LIMIT 500`,
      )
      .all(guildId) as Record<string, unknown>[]
  ).map(toJoined);
}

export function markAlerted(ids: number[]): void {
  const update = getDatabase().prepare("UPDATE mail_items SET alerted_at = ? WHERE id = ?");
  const now = Date.now();
  getDatabase().transaction(() => ids.forEach((id) => update.run(now, id)))();
}

/** Copies left in Deleted Items since before a moment, in a guild. */
export function deletedBefore(guildId: string, before: number): number[] {
  return (
    getDatabase()
      .prepare(
        `SELECT i.id FROM mail_items i JOIN mailboxes b ON b.id = i.mailbox_id
          WHERE b.guild_id = ? AND i.folder = 'deleted' AND i.moved_at < ?`,
      )
      .all(guildId, before) as { id: number }[]
  ).map((row) => row.id);
}
