import { getDatabase } from "./schema.js";

/** A note staff keep on an application for each other. The applicant never sees these. */
export interface CaseNote {
  id: number;
  applicationId: number;
  guildId: string;
  authorId: string;
  /** Their name as it was when they wrote it: the one on their file, or their Discord name. */
  authorName: string;
  body: string;
  createdAt: number;
}

interface CaseNoteDbRow {
  id: number;
  application_id: number;
  guild_id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: number;
}

const toNote = (row: CaseNoteDbRow): CaseNote => ({
  id: row.id,
  applicationId: row.application_id,
  guildId: row.guild_id,
  authorId: row.author_id,
  authorName: row.author_name,
  body: row.body,
  createdAt: row.created_at,
});

export function addNote(input: Omit<CaseNote, "id" | "createdAt">): CaseNote {
  const result = getDatabase()
    .prepare(
      `INSERT INTO application_notes (application_id, guild_id, author_id, author_name, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(input.applicationId, input.guildId, input.authorId, input.authorName, input.body, Date.now());
  return getNote(Number(result.lastInsertRowid))!;
}

export function getNote(id: number): CaseNote | null {
  const row = getDatabase().prepare("SELECT * FROM application_notes WHERE id = ?").get(id) as CaseNoteDbRow | undefined;
  return row ? toNote(row) : null;
}

/** Newest first: the latest word is the one somebody opening it wants. */
export function notesFor(applicationId: number): CaseNote[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM application_notes WHERE application_id = ? ORDER BY created_at DESC, id DESC")
      .all(applicationId) as CaseNoteDbRow[]
  ).map(toNote);
}

export function deleteNote(id: number): void {
  getDatabase().prepare("DELETE FROM application_notes WHERE id = ?").run(id);
}
