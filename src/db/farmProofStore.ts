import { getDatabase } from "./schema.js";
import { getFarmTaskRun } from "./store.js";
import type { FarmTaskRunRow } from "../types.js";

/**
 * Farm jobs somebody picked for themselves, and the proof sent in for paid
 * ones. See `farm_job_proofs` and `farm_proof_images` in the schema; the
 * rules are in `src/ops/farmPay.ts`.
 */

/** The reason a run carries when somebody picked it rather than the caller raising it. */
export const PICKED = "picked";

/**
 * A job picked by somebody, as a run of its own: claimed by them from the
 * start, with no post. Unlike a call-out it doesn't touch the job's cooldown
 * or count: the caller carries on as if nothing happened.
 */
export function recordPickedRun(taskId: number, guildId: string, userId: string): FarmTaskRunRow {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO farm_task_runs (task_id, guild_id, channel_id, message_id, reason, assigned_to, posted_at, claimed_by, claimed_at)
       VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?)`,
    )
    .run(taskId, guildId, PICKED, userId, now, userId, now);
  return getFarmTaskRun(Number(result.lastInsertRowid))!;
}

interface RunDbRow {
  id: number;
}

const ids = (rows: RunDbRow[]): FarmTaskRunRow[] =>
  rows.map((row) => getFarmTaskRun(row.id)).filter((run): run is FarmTaskRunRow => run !== null);

/**
 * Somebody's jobs still to finish: picked or claimed from the board, not yet
 * done, not cleared. Newest first.
 */
export function openJobsFor(guildId: string, userId: string): FarmTaskRunRow[] {
  return ids(
    getDatabase()
      .prepare(
        `SELECT id FROM farm_task_runs
          WHERE guild_id = ? AND claimed_by = ? AND done_at IS NULL AND cleared_at IS NULL
          ORDER BY claimed_at DESC`,
      )
      .all(guildId, userId) as RunDbRow[],
  );
}

/** When somebody last picked a job, for its cooldown. Null if never. */
export function lastPickedAt(guildId: string, userId: string, taskId: number): number | null {
  const row = getDatabase()
    .prepare("SELECT MAX(posted_at) AS at FROM farm_task_runs WHERE guild_id = ? AND claimed_by = ? AND task_id = ? AND reason = ?")
    .get(guildId, userId, taskId, PICKED) as { at: number | null };
  return row.at;
}

/** Picked jobs left unfinished since before a moment, for the sweep to put back. */
export function stalePicks(before: number): FarmTaskRunRow[] {
  return ids(
    getDatabase()
      .prepare(
        `SELECT id FROM farm_task_runs
          WHERE reason = ? AND done_at IS NULL AND cleared_at IS NULL AND claimed_at < ?`,
      )
      .all(PICKED, before) as RunDbRow[],
  );
}

export function clearRun(runId: number): void {
  getDatabase().prepare("UPDATE farm_task_runs SET cleared_at = ? WHERE id = ?").run(Date.now(), runId);
}

/** Marks a run done by somebody, now. */
export function markRunDone(runId: number, userId: string): void {
  const now = Date.now();
  getDatabase()
    .prepare(
      `UPDATE farm_task_runs SET claimed_by = COALESCE(claimed_by, ?), claimed_at = COALESCE(claimed_at, ?), done_at = ? WHERE id = ?`,
    )
    .run(userId, now, now, runId);
}

// --- Proof --------------------------------------------------------------------

export type ProofState = "pending" | "approved" | "rejected";

export interface FarmProof {
  runId: number;
  guildId: string;
  /** Who did it, and is paid for it. */
  doerId: string;
  /** Who they brought along. */
  helpers: string[];
  note: string | null;
  /** The job's pay when it was sent in. */
  pay: number;
  /** The bonus each, when it was sent in; earned only with helpers. */
  bonus: number;
  state: ProofState;
  submittedAt: number;
  reviewedBy: string | null;
  reviewedAt: number | null;
  reviewNote: string | null;
  /** Where it was posted for staff in Discord, if it was. */
  postChannelId: string | null;
  postMessageId: string | null;
}

interface ProofDbRow {
  run_id: number;
  guild_id: string;
  doer_id: string;
  helpers: string;
  note: string | null;
  pay: number;
  bonus: number;
  state: string;
  submitted_at: number;
  reviewed_by: string | null;
  reviewed_at: number | null;
  review_note: string | null;
  post_channel_id: string | null;
  post_message_id: string | null;
}

function toProof(row: ProofDbRow): FarmProof {
  let helpers: string[] = [];
  try {
    const parsed = JSON.parse(row.helpers) as unknown;
    if (Array.isArray(parsed)) helpers = parsed.filter((id): id is string => typeof id === "string");
  } catch {
    helpers = [];
  }
  return {
    runId: row.run_id,
    guildId: row.guild_id,
    doerId: row.doer_id,
    helpers,
    note: row.note,
    pay: row.pay,
    bonus: row.bonus,
    state: row.state === "approved" || row.state === "rejected" ? row.state : "pending",
    submittedAt: row.submitted_at,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
    postChannelId: row.post_channel_id ?? null,
    postMessageId: row.post_message_id ?? null,
  };
}

export function addProof(input: {
  runId: number;
  guildId: string;
  doerId: string;
  helpers: string[];
  note: string | null;
  pay: number;
  bonus: number;
}): FarmProof {
  getDatabase()
    .prepare(
      `INSERT INTO farm_job_proofs (run_id, guild_id, doer_id, helpers, note, pay, bonus, state, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    )
    .run(input.runId, input.guildId, input.doerId, JSON.stringify(input.helpers), input.note, input.pay, input.bonus, Date.now());
  return getProof(input.runId)!;
}

export function getProof(runId: number): FarmProof | null {
  const row = getDatabase().prepare("SELECT * FROM farm_job_proofs WHERE run_id = ?").get(runId) as ProofDbRow | undefined;
  return row ? toProof(row) : null;
}

/** Proof in one state, oldest first for the queue, newest first once decided. */
export function listProofs(guildId: string, state: ProofState, limit = 100): FarmProof[] {
  const order = state === "pending" ? "submitted_at ASC" : "reviewed_at DESC";
  return (
    getDatabase()
      .prepare(`SELECT * FROM farm_job_proofs WHERE guild_id = ? AND state = ? ORDER BY ${order} LIMIT ?`)
      .all(guildId, state, limit) as ProofDbRow[]
  ).map(toProof);
}

export function countPendingProofs(guildId: string): number {
  const row = getDatabase()
    .prepare("SELECT COUNT(*) AS n FROM farm_job_proofs WHERE guild_id = ? AND state = 'pending'")
    .get(guildId) as { n: number };
  return row.n;
}

/** Somebody's own proof, newest first, for their employment page. */
export function proofsBy(guildId: string, userId: string, limit = 20): FarmProof[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM farm_job_proofs WHERE guild_id = ? AND doer_id = ? ORDER BY submitted_at DESC LIMIT ?")
      .all(guildId, userId, limit) as ProofDbRow[]
  ).map(toProof);
}

export function setReview(runId: number, state: "approved" | "rejected", by: string, note: string | null): void {
  getDatabase()
    .prepare("UPDATE farm_job_proofs SET state = ?, reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE run_id = ?")
    .run(state, by, Date.now(), note, runId);
}

/** Where the proof was posted for staff in Discord. */
export function setProofPost(runId: number, channelId: string, messageId: string): void {
  getDatabase()
    .prepare("UPDATE farm_job_proofs SET post_channel_id = ?, post_message_id = ? WHERE run_id = ?")
    .run(channelId, messageId, runId);
}

/** Proof approved within a window, for payroll: paid in the period it was approved in. */
export function approvedBetween(guildId: string, since: number, until: number): FarmProof[] {
  return (
    getDatabase()
      .prepare(
        "SELECT * FROM farm_job_proofs WHERE guild_id = ? AND state = 'approved' AND reviewed_at >= ? AND reviewed_at < ?",
      )
      .all(guildId, since, until) as ProofDbRow[]
  ).map(toProof);
}

// --- Images -------------------------------------------------------------------

export interface ProofImage {
  id: number;
  runId: number;
  contentType: string;
  data: Buffer;
}

export function addImage(runId: number, contentType: string, data: Buffer): number {
  const result = getDatabase()
    .prepare("INSERT INTO farm_proof_images (run_id, content_type, data, created_at) VALUES (?, ?, ?, ?)")
    .run(runId, contentType, data, Date.now());
  return Number(result.lastInsertRowid);
}

export function getImage(id: number): ProofImage | null {
  const row = getDatabase().prepare("SELECT * FROM farm_proof_images WHERE id = ?").get(id) as
    | { id: number; run_id: number; content_type: string; data: Buffer }
    | undefined;
  return row ? { id: row.id, runId: row.run_id, contentType: row.content_type, data: row.data } : null;
}

/** The ids of a run's proof images, in the order sent. */
export function imageIdsFor(runId: number): number[] {
  return (
    getDatabase().prepare("SELECT id FROM farm_proof_images WHERE run_id = ? ORDER BY id").all(runId) as { id: number }[]
  ).map((row) => row.id);
}
