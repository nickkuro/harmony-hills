import { getDatabase } from "./schema.js";

/**
 * Finished background checks: the record LSPD sends back, uploaded against
 * the application it was for. Kept in the database itself, so it lives on
 * this server alone and is only ever handed to signed-in staff.
 */

export interface BackgroundCheckFile {
  id: number;
  guildId: string;
  applicationId: number;
  /** As uploaded, for the list and the download. */
  name: string;
  /** What it really is, read from its bytes. */
  mime: string;
  size: number;
  uploadedBy: string;
  uploadedAt: number;
}

interface FileDbRow {
  id: number;
  guild_id: string;
  application_id: number;
  name: string;
  mime: string;
  size: number;
  uploaded_by: string;
  uploaded_at: number;
}

function toFile(row: FileDbRow): BackgroundCheckFile {
  return {
    id: row.id,
    guildId: row.guild_id,
    applicationId: row.application_id,
    name: row.name,
    mime: row.mime,
    size: row.size,
    uploadedBy: row.uploaded_by,
    uploadedAt: row.uploaded_at,
  };
}

/** Everything but the bytes, which only the download reads. */
const COLUMNS = "id, guild_id, application_id, name, mime, size, uploaded_by, uploaded_at";

export function addFile(input: {
  guildId: string;
  applicationId: number;
  name: string;
  mime: string;
  bytes: Buffer;
  uploadedBy: string;
}): BackgroundCheckFile {
  const result = getDatabase()
    .prepare(
      `INSERT INTO background_check_files
         (guild_id, application_id, name, mime, size, bytes, uploaded_by, uploaded_at)
       VALUES (@guildId, @applicationId, @name, @mime, @size, @bytes, @uploadedBy, @now)`,
    )
    .run({ ...input, size: input.bytes.length, now: Date.now() });
  return getFile(Number(result.lastInsertRowid))!;
}

export function getFile(id: number): BackgroundCheckFile | null {
  const row = getDatabase()
    .prepare(`SELECT ${COLUMNS} FROM background_check_files WHERE id = ?`)
    .get(id) as FileDbRow | undefined;
  return row ? toFile(row) : null;
}

export function getFileBytes(id: number): Buffer | null {
  const row = getDatabase().prepare("SELECT bytes FROM background_check_files WHERE id = ?").get(id) as
    | { bytes: Buffer }
    | undefined;
  return row ? row.bytes : null;
}

/** An application's files, oldest first, as they were uploaded. */
export function filesFor(applicationId: number): BackgroundCheckFile[] {
  return (
    getDatabase()
      .prepare(`SELECT ${COLUMNS} FROM background_check_files WHERE application_id = ? ORDER BY uploaded_at, id`)
      .all(applicationId) as FileDbRow[]
  ).map(toFile);
}

export function countFor(applicationId: number): number {
  const row = getDatabase()
    .prepare("SELECT COUNT(*) AS n FROM background_check_files WHERE application_id = ?")
    .get(applicationId) as { n: number };
  return row.n;
}

export function deleteFile(id: number): void {
  getDatabase().prepare("DELETE FROM background_check_files WHERE id = ?").run(id);
}
