import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as proofs from "../db/farmProofStore.js";
import type { FarmProof } from "../db/farmProofStore.js";
import { logAction } from "../audit.js";
import { recordName } from "../characters.js";
import { env } from "../config.js";
import { isDormant, refreshTaskPost } from "../farmTasks.js";
import { formatMoney } from "../treasury.js";
import { postProof, refreshProofPost } from "../farmProofPosts.js";
import { trackIsPaid } from "../tracks.js";
import { EMPLOYMENT_STATUS_META, type ApplicationRow, type FarmTaskRow, type FarmTaskRunRow } from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Farm jobs somebody does on their own and is paid for.
 *
 * Besides waiting for the caller to post a job, anybody on our books can pick
 * one from the catalogue, go and do it, and send in proof: a screenshot or
 * two, a line about it, and who they brought along. Staff look it over; once
 * approved, the job's pay goes on the next payroll run, with a flat bonus for
 * bringing others, to the one who did it and to each paid employee they
 * brought. A job posted by the caller and taken from the board is paid the
 * same way when it's finished.
 *
 * A job with no pay works as it always did: a press marks it done.
 */

/** How long a picked job is held before it's put back, unfinished. */
export const PICK_HOLD_MS = 24 * 60 * 60 * 1000;
/** How many unfinished jobs somebody may hold at once. */
export const MAX_OPEN_JOBS = 3;
/** The least time between somebody picking the same job twice, whatever its own cooldown. */
const MIN_REPICK_MS = 60 * 60 * 1000;
const MAX_HELPERS = 6;
const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const NOTE_MAX = 500;
export const PROOF_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

/** Standings that can take work on: the same ones a posted job can be asked of. */
const AVAILABLE = ["active", "probation", "reduced"];

/** Somebody's file, if they're on our books and able to take work on. */
function workerFile(guildId: string, userId: string): ApplicationRow | null {
  const record = store.getPersonnelRecord(guildId, userId);
  if (!record || record.status !== "accepted" || !AVAILABLE.includes(record.employmentStatus)) return null;
  return record;
}

/** Jobs anybody may pick right now: switched on, takeable, and in season. Best paid first. */
export function pickableJobs(guildId: string, at = Date.now()): FarmTaskRow[] {
  return store
    .getFarmTasks(guildId)
    .filter((task) => task.enabled === 1 && task.claimable === 1 && !isDormant(task, at))
    .sort((a, b) => b.pay - a.pay || a.title.localeCompare(b.title));
}

/** When somebody may pick a job again, after doing it: its own cooldown, an hour at least. */
function repickAt(guildId: string, userId: string, task: FarmTaskRow): number | null {
  const last = proofs.lastPickedAt(guildId, userId, task.id);
  return last === null ? null : last + Math.max(task.cooldownMinutes * 60_000, MIN_REPICK_MS);
}

/** The jobs one person can pick right now: not already on the go, and not done too lately. */
export function pickableFor(guildId: string, userId: string, at = Date.now()): FarmTaskRow[] {
  const open = proofs.openJobsFor(guildId, userId);
  return pickableJobs(guildId, at).filter((task) => {
    if (open.some((run) => run.taskId === task.id)) return false;
    const again = repickAt(guildId, userId, task);
    return again === null || at >= again;
  });
}

/** "$300", or "unpaid". */
export function payLabel(pay: number): string {
  return pay > 0 ? formatMoney(pay) : "unpaid";
}

/** How to send proof, said the same way wherever it's said. */
export function proofHowTo(runId: number): string {
  const site = env.web ? ` or on the dashboard: **Your employment → Farm jobs**` : "";
  return `Send proof with \`/farmtask proof job:${runId}\` and a screenshot${site}.`;
}

/** Somebody picks a job from the catalogue to do on their own. */
export async function pickJob(
  client: Client | null,
  userId: string,
  guildId: string,
  taskId: number,
  now = Date.now(),
): Promise<OpResult<FarmTaskRunRow>> {
  if (!workerFile(guildId, userId)) return fail("Farm jobs are for people on our books who are about: not on leave or gone.");
  const task = store.getFarmTask(taskId);
  if (!task || task.guildId !== guildId) return fail("That job isn't in the catalogue.");
  if (task.enabled !== 1 || task.claimable !== 1) return fail("That job isn't open to pick up.");
  if (isDormant(task, now)) return fail("That job is out of season just now.");

  const open = proofs.openJobsFor(guildId, userId);
  if (open.some((run) => run.taskId === task.id)) return fail(`You've already got **${task.title}** on the go.`);
  if (open.length >= MAX_OPEN_JOBS) {
    return fail(`You've got ${open.length} jobs on the go already. Finish or put one back first.`);
  }
  const again = repickAt(guildId, userId, task);
  if (again !== null && now < again) {
    return fail(`You did **${task.title}** not long ago. It's yours to pick again <t:${Math.floor(again / 1000)}:R>.`);
  }

  const run = proofs.recordPickedRun(task.id, guildId, userId);
  if (client) {
    logAction(client, {
      guildId,
      actorId: userId,
      action: "farmtask.pick",
      summary: `Picked "${task.title}" to do`,
      level: "minor",
      target: `Job #${run.id}`,
    });
  }
  return ok(run, [
    `🧑‍🌾 **${task.title}** is yours for the next 24 hours${task.pay > 0 ? `, and pays **${formatMoney(task.pay)}** once proof is approved` : ""}.`,
    ...(task.pay > 0 ? [proofHowTo(run.id)] : ["It's unpaid: mark it done with `/farmtask proof` when you're finished."]),
  ]);
}

/** Puts a picked job back, unfinished. */
export async function putBack(userId: string, run: FarmTaskRunRow): Promise<OpResult<null>> {
  if (run.reason !== proofs.PICKED) return fail("That job came from the board: use its own button to put it back.");
  if (run.claimedBy !== userId) return fail("That job isn't yours.");
  if (run.doneAt || run.clearedAt) return fail("That job's already finished or put back.");
  proofs.clearRun(run.id);
  const task = store.getFarmTask(run.taskId);
  return ok(null, [`Put back: **${task?.title ?? "the job"}** is off your list.`]);
}

export interface ProofInput {
  note: string;
  /** Discord accounts of whoever came along. */
  helpers: string[];
  images: { contentType: string; data: Buffer }[];
}

/**
 * Proof that a job was done. For a paid job it goes to staff; for an unpaid
 * one it simply marks it done. Whoever sends it is who did it: their own
 * picked job, one they took from the board, or one on the board nobody took.
 */
export async function submitProof(
  client: Client | null,
  userId: string,
  run: FarmTaskRunRow,
  input: ProofInput,
): Promise<OpResult<FarmProof | null>> {
  // As it stands now, not as the caller last saw it: a form sent twice
  // must not file the proof twice.
  run = store.getFarmTaskRun(run.id) ?? run;
  if (proofs.getProof(run.id)) return fail("Proof for that job has already been sent.");
  if (run.clearedAt) return fail("That job was put back, so there's nothing to send proof for.");
  if (run.doneAt) return fail("That job's already been marked done.");
  if (run.claimedBy && run.claimedBy !== userId) return fail(`That job is <@${run.claimedBy}>'s.`);
  if (!workerFile(run.guildId, userId)) return fail("Farm jobs are paid to people on our books who are about.");
  const task = store.getFarmTask(run.taskId);
  if (!task) return fail("That job has been taken out of the catalogue.");

  const config = store.getConfig(run.guildId);
  const note = input.note.trim();
  if (note.length > NOTE_MAX) return fail(`Keep the note to ${NOTE_MAX} characters.`);

  // Who came along: on our books, not gone, not themselves, each once.
  const helpers = [...new Set(input.helpers.filter((id) => id && id !== userId))];
  if (helpers.length > MAX_HELPERS) return fail(`${MAX_HELPERS} people at most can be named as helping.`);
  const strangers = helpers.filter((id) => {
    const record = store.getPersonnelRecord(run.guildId, id);
    return !record || record.status !== "accepted" || EMPLOYMENT_STATUS_META[record.employmentStatus].former;
  });
  if (strangers.length > 0) {
    return fail(`${strangers.map((id) => `<@${id}>`).join(", ")} ${strangers.length === 1 ? "isn't" : "aren't"} on our books, so can't be named as helping.`);
  }

  if (task.pay <= 0) {
    // Unpaid: done is done, as it always was.
    proofs.markRunDone(run.id, userId);
    const done = store.getFarmTaskRun(run.id)!;
    if (client) await refreshTaskPost(client, task, done).catch(() => undefined);
    return ok(null, [`**${task.title}** marked done. Nice one.`]);
  }

  if (input.images.length === 0) return fail("Add a screenshot of the job done: that's the proof.");
  if (input.images.length > MAX_IMAGES) return fail(`${MAX_IMAGES} screenshots at most.`);
  for (const image of input.images) {
    if (!PROOF_TYPES.includes(image.contentType)) return fail("Screenshots need to be PNG, JPEG, WebP or GIF.");
    if (image.data.length > MAX_IMAGE_BYTES) return fail("Each screenshot can be 4 MB at most.");
    if (image.data.length === 0) return fail("One of those screenshots was empty.");
  }

  proofs.markRunDone(run.id, userId);
  const proof = proofs.addProof({
    runId: run.id,
    guildId: run.guildId,
    doerId: userId,
    helpers,
    note: note || null,
    pay: task.pay,
    bonus: config.farmHelperBonus,
  });
  for (const image of input.images) proofs.addImage(run.id, image.contentType, image.data);

  if (client) {
    await refreshTaskPost(client, task, store.getFarmTaskRun(run.id)!).catch(() => undefined);
    logAction(client, {
      guildId: run.guildId,
      actorId: userId,
      action: "farmtask.proof",
      summary: `Sent proof for "${task.title}"`,
      level: "minor",
      target: `Job #${run.id}`,
    });
    await postProof(client, proof, { title: task.title, value: proofValue(proof) });
  }

  const paidHelpers = helpers.filter((id) => {
    const record = store.getPersonnelRecord(run.guildId, id);
    return record ? trackIsPaid(record.track) : false;
  });
  const bonusLine =
    helpers.length > 0 && config.farmHelperBonus > 0
      ? ` Bringing ${helpers.length === 1 ? "someone" : `${helpers.length} people`} along adds **${formatMoney(config.farmHelperBonus)}** for you${
          paidHelpers.length > 0 ? `, and the same for ${paidHelpers.map((id) => `<@${id}>`).join(", ")}` : ""
        }.`
      : "";
  return ok(proof, [`📸 Proof sent for **${task.title}**: **${formatMoney(task.pay)}** once staff approve it.${bonusLine}`]);
}

/** What a proof is worth, to the one who did it and to each paid helper. */
export function proofValue(proof: FarmProof): { doer: number; each: number } {
  const bonus = proof.helpers.length > 0 ? proof.bonus : 0;
  return { doer: proof.pay + bonus, each: bonus };
}

async function tell(client: Client | null, userId: string, content: string): Promise<void> {
  if (!client) return;
  const user = await client.users.fetch(userId).catch(() => null);
  await user?.send({ content, allowedMentions: { parse: [] } }).catch(() => null);
}

/** Staff approve or reject proof. Approved, it's paid on the next run; either way, they're told. */
export async function reviewProof(
  client: Client | null,
  actorId: string,
  guildId: string,
  runId: number,
  approve: boolean,
  noteRaw: string,
): Promise<OpResult<FarmProof>> {
  const proof = proofs.getProof(runId);
  if (!proof || proof.guildId !== guildId) return fail("There's no proof for that job.");
  if (proof.state !== "pending") return fail(`That proof was already ${proof.state}.`);
  if (proof.doerId === actorId) return fail("Somebody else has to look over your own proof.");
  const note = noteRaw.trim().slice(0, 300);
  if (!approve && !note) return fail("Say why it's rejected: they're told.");

  proofs.setReview(runId, approve ? "approved" : "rejected", actorId, note || null);
  const run = store.getFarmTaskRun(runId);
  const task = run ? store.getFarmTask(run.taskId) : null;
  const title = task?.title ?? "a farm job";
  const value = proofValue(proof);

  if (client) {
    await refreshProofPost(client, proofs.getProof(runId)!, { title, value });
    logAction(client, {
      guildId,
      actorId,
      action: approve ? "farmtask.proof.approved" : "farmtask.proof.rejected",
      summary: `${approve ? "Approved" : "Rejected"} proof for "${title}"`,
      level: "minor",
      target: `Job #${runId}`,
      targetUserId: proof.doerId,
      ...(note ? { details: [{ name: "Note", value: note }] } : {}),
    });
  }
  await tell(
    client,
    proof.doerId,
    approve
      ? `✅ Your proof for **${title}** was approved: **${formatMoney(value.doer)}** goes on the next payroll run.${note ? `\n> ${note}` : ""}`
      : `❌ Your proof for **${title}** wasn't approved.\n> ${note}`,
  );
  if (approve && value.each > 0) {
    for (const helper of proof.helpers) {
      const record = store.getPersonnelRecord(guildId, helper);
      if (record && trackIsPaid(record.track)) {
        await tell(client, helper, `✅ You helped with **${title}**: a **${formatMoney(value.each)}** bonus goes on the next payroll run.`);
      }
    }
  }
  return ok(proofs.getProof(runId)!, [approve ? `Approved: ${formatMoney(value.doer)} to the one who did it.` : "Rejected, and they've been told why."]);
}

/** Every minute: picked jobs held a day without proof go back. */
export function expirePicks(now = Date.now()): number {
  const stale = proofs.stalePicks(now - PICK_HOLD_MS);
  for (const run of stale) proofs.clearRun(run.id);
  return stale.length;
}

/** Somebody's name for a list: their character's, or their Discord account. */
export function workerName(guildId: string, userId: string): string {
  const record = store.getPersonnelRecord(guildId, userId);
  return (record && recordName(record)) || `<@${userId}>`;
}
