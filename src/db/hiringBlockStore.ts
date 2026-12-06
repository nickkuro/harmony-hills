import { getDatabase } from "./schema.js";

/**
 * Who can't be hired: the employment blacklist and the OOC ban list.
 *
 * Kept apart from the personnel files on purpose. A blacklisted character may
 * never have had a file, and an OOC ban is about the person at the keyboard,
 * whichever character they turn up as.
 */

export type HiringBlockKind = "blacklist" | "ooc";

export interface HiringBlock {
  id: number;
  guildId: string;
  kind: HiringBlockKind;
  /** The Discord account: banned, for an OOC ban; the file's owner, for a blacklisting. */
  userId: string | null;
  /** The personnel file it was marked from, if any. */
  recordId: number | null;
  characterId: number | null;
  /** The character's name, for a blacklisting; who they are, for an OOC ban. */
  name: string;
  reason: string;
  addedBy: string;
  addedAt: number;
  liftedBy: string | null;
  liftedAt: number | null;
  liftNote: string | null;
}

interface HiringBlockDbRow {
  id: number;
  guild_id: string;
  kind: string;
  user_id: string | null;
  record_id: number | null;
  character_id: number | null;
  name: string;
  reason: string;
  added_by: string;
  added_at: number;
  lifted_by: string | null;
  lifted_at: number | null;
  lift_note: string | null;
}

function toBlock(row: HiringBlockDbRow): HiringBlock {
  return {
    id: row.id,
    guildId: row.guild_id,
    kind: row.kind === "ooc" ? "ooc" : "blacklist",
    userId: row.user_id,
    recordId: row.record_id,
    characterId: row.character_id,
    name: row.name,
    reason: row.reason,
    addedBy: row.added_by,
    addedAt: row.added_at,
    liftedBy: row.lifted_by,
    liftedAt: row.lifted_at,
    liftNote: row.lift_note,
  };
}

export function addBlock(input: {
  guildId: string;
  kind: HiringBlockKind;
  userId: string | null;
  recordId: number | null;
  characterId: number | null;
  name: string;
  reason: string;
  addedBy: string;
}): HiringBlock {
  const result = getDatabase()
    .prepare(
      `INSERT INTO hiring_blocks
         (guild_id, kind, user_id, record_id, character_id, name, reason, added_by, added_at)
       VALUES (@guildId, @kind, @userId, @recordId, @characterId, @name, @reason, @addedBy, @addedAt)`,
    )
    .run({ ...input, addedAt: Date.now() });
  return getBlock(Number(result.lastInsertRowid))!;
}

export function getBlock(id: number): HiringBlock | null {
  const row = getDatabase().prepare("SELECT * FROM hiring_blocks WHERE id = ?").get(id) as
    | HiringBlockDbRow
    | undefined;
  return row ? toBlock(row) : null;
}

/** Newest first. Lifted ones too, unless `activeOnly`. */
export function listBlocks(guildId: string, kind: HiringBlockKind, activeOnly = false): HiringBlock[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM hiring_blocks
          WHERE guild_id = ? AND kind = ? ${activeOnly ? "AND lifted_at IS NULL" : ""}
          ORDER BY added_at DESC, id DESC`,
      )
      .all(guildId, kind) as HiringBlockDbRow[]
  ).map(toBlock);
}

export function liftBlock(id: number, liftedBy: string, note: string | null): HiringBlock | null {
  getDatabase()
    .prepare(
      "UPDATE hiring_blocks SET lifted_by = ?, lifted_at = ?, lift_note = ? WHERE id = ? AND lifted_at IS NULL",
    )
    .run(liftedBy, Date.now(), note, id);
  return getBlock(id);
}
