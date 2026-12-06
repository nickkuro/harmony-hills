import { getDatabase } from "./schema.js";

/** One changelog entry: a release of the bot, or a note staff wrote. */
export interface ChangelogEntry {
  id: number;
  guildId: string;
  /** Set for the bot's own release notes; null for a note written by staff. */
  releaseKey: string | null;
  title: string;
  body: string;
  authorId: string | null;
  createdAt: number;
  postState: "pending" | "posted" | "skipped" | "failed";
  attempts: number;
  channelId: string | null;
  messageId: string | null;
}

interface ChangelogDbRow {
  id: number;
  guild_id: string;
  release_key: string | null;
  title: string;
  body: string;
  author_id: string | null;
  created_at: number;
  post_state: string;
  attempts: number;
  channel_id: string | null;
  message_id: string | null;
}

function toEntry(row: ChangelogDbRow): ChangelogEntry {
  return {
    id: row.id,
    guildId: row.guild_id,
    releaseKey: row.release_key,
    title: row.title,
    body: row.body,
    authorId: row.author_id,
    createdAt: row.created_at,
    postState: row.post_state as ChangelogEntry["postState"],
    attempts: row.attempts,
    channelId: row.channel_id,
    messageId: row.message_id,
  };
}

export function addEntry(input: {
  guildId: string;
  releaseKey: string | null;
  title: string;
  body: string;
  authorId: string | null;
  createdAt: number;
  postState?: ChangelogEntry["postState"];
}): ChangelogEntry {
  const result = getDatabase()
    .prepare(
      `INSERT INTO changelog_entries
         (guild_id, release_key, title, body, author_id, created_at, post_state)
       VALUES (@guildId, @releaseKey, @title, @body, @authorId, @createdAt, @postState)`,
    )
    .run({ ...input, postState: input.postState ?? "pending" });
  return getEntry(Number(result.lastInsertRowid))!;
}

export function getEntry(id: number): ChangelogEntry | null {
  const row = getDatabase()
    .prepare("SELECT * FROM changelog_entries WHERE id = ?")
    .get(id) as ChangelogDbRow | undefined;
  return row ? toEntry(row) : null;
}

/** Newest first. */
export function listEntries(guildId: string, limit = 100): ChangelogEntry[] {
  return (
    getDatabase()
      .prepare(
        "SELECT * FROM changelog_entries WHERE guild_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
      )
      .all(guildId, limit) as ChangelogDbRow[]
  ).map(toEntry);
}

/** The release keys this server already has an entry for. */
export function releaseKeys(guildId: string): Set<string> {
  const rows = getDatabase()
    .prepare(
      "SELECT release_key FROM changelog_entries WHERE guild_id = ? AND release_key IS NOT NULL",
    )
    .all(guildId) as { release_key: string }[];
  return new Set(rows.map((row) => row.release_key));
}

/** A server's entry for one of the bot's releases, if it has one. */
export function entryForRelease(guildId: string, releaseKey: string): ChangelogEntry | null {
  const row = getDatabase()
    .prepare("SELECT * FROM changelog_entries WHERE guild_id = ? AND release_key = ?")
    .get(guildId, releaseKey) as ChangelogDbRow | undefined;
  return row ? toEntry(row) : null;
}

/** New wording for an entry, as when a release's notes are corrected after it shipped. */
export function updateText(id: number, title: string, body: string): void {
  getDatabase().prepare("UPDATE changelog_entries SET title = ?, body = ? WHERE id = ?").run(title, body, id);
}

/**
 * New wording, posted afresh: the entry goes back in the queue as if new,
 * forgetting the post it made, which the caller has taken down.
 */
export function requeueWithText(id: number, title: string, body: string): void {
  getDatabase()
    .prepare(
      `UPDATE changelog_entries
       SET title = ?, body = ?, post_state = 'pending', attempts = 0, channel_id = NULL, message_id = NULL
       WHERE id = ?`,
    )
    .run(title, body, id);
}

/** Entries waiting to be posted, oldest first so the channel reads in order. */
export function pendingEntries(guildId: string): ChangelogEntry[] {
  return (
    getDatabase()
      .prepare(
        "SELECT * FROM changelog_entries WHERE guild_id = ? AND post_state = 'pending' ORDER BY created_at ASC, id ASC",
      )
      .all(guildId) as ChangelogDbRow[]
  ).map(toEntry);
}

export function markPosted(id: number, channelId: string, messageId: string): void {
  getDatabase()
    .prepare(
      "UPDATE changelog_entries SET post_state = 'posted', channel_id = ?, message_id = ? WHERE id = ?",
    )
    .run(channelId, messageId, id);
}

export function markAttempt(id: number, giveUp: boolean): void {
  getDatabase()
    .prepare(
      `UPDATE changelog_entries
       SET attempts = attempts + 1, post_state = CASE WHEN ? THEN 'failed' ELSE post_state END
       WHERE id = ?`,
    )
    .run(giveUp ? 1 : 0, id);
}

export function markSkipped(ids: number[]): void {
  const statement = getDatabase().prepare(
    "UPDATE changelog_entries SET post_state = 'skipped' WHERE id = ?",
  );
  for (const id of ids) statement.run(id);
}

export function deleteEntry(id: number): void {
  getDatabase().prepare("DELETE FROM changelog_entries WHERE id = ?").run(id);
}
