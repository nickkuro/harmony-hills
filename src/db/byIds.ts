import { getDatabase } from "./schema.js";

/** Well under SQLite's limit on parameters in one statement. */
const BATCH = 500;

/**
 * The rows of `table` whose `column` is one of `ids`, asked for in batches.
 *
 * For matching what the bank reports against the links each kind of payment
 * keeps: the work is the size of the bank's list, not of every link ever
 * made. `table` and `column` are always this code's own names, never input.
 */
export function rowsWithIds<T>(table: string, column: string, ids: readonly string[]): T[] {
  const unique = [...new Set(ids)];
  const rows: T[] = [];
  for (let at = 0; at < unique.length; at += BATCH) {
    const batch = unique.slice(at, at + BATCH);
    rows.push(
      ...(getDatabase()
        .prepare(`SELECT * FROM ${table} WHERE ${column} IN (${batch.map(() => "?").join(", ")})`)
        .all(...batch) as T[]),
    );
  }
  return rows;
}
