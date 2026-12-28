import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import { sendActivityCheck } from "../discipline.js";
import { recordName } from "../characters.js";
import { EMPLOYMENT_STATUS_META, type DisciplinaryRow } from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Activity checks from the dashboard's activity page: tick the people, or
 * everybody gone quiet, see who'd be asked, then send.
 *
 * The same check `/personnel activity-check` and the sweep send: an OOC DM
 * with "I'm still active" and "Taking a break", a deadline, and a flag to the
 * disciplinary channel if nobody answers. Nothing happens to anybody's record
 * on its own.
 */

/** Most in one go: a DM to everybody on the roster at once is a sweep's job. */
export const CHECK_LIMIT = 60;

/** A gap between DMs, so a batch lands steadily rather than as a burst. */
export const DM_GAP_MS = 1_100;

export interface CheckCandidate {
  userId: string;
  recordId: number;
  name: string;
  position: string | null;
  /** Their last check, answered, if they've had one. */
  lastAnswered: DisciplinaryRow | null;
}

export interface CheckSkip {
  userId: string;
  name: string;
  why: string;
}

/** The latest activity check for each person, from one query. */
export function latestChecks(guildId: string, sinceMs = 0): Map<string, DisciplinaryRow> {
  const latest = new Map<string, DisciplinaryRow>();
  for (const check of store.getActivityChecks(guildId, sinceMs)) {
    if (!latest.has(check.userId)) latest.set(check.userId, check);
  }
  return latest;
}

/**
 * Who'd be asked, and who's left out and why: nobody who's left, nobody not on
 * our books, and nobody still waiting on a check already.
 */
export function planChecks(guildId: string, userIds: string[]): OpResult<{ candidates: CheckCandidate[]; skipped: CheckSkip[] }> {
  const wanted = [...new Set(userIds.filter((id) => /^\d{5,20}$/.test(id)))];
  if (wanted.length === 0) return fail("Tick at least one person first.");
  if (wanted.length > CHECK_LIMIT) return fail(`That's more than ${CHECK_LIMIT} people. Check them in parts, or use the sweep in Discord.`);

  const latest = latestChecks(guildId);
  const candidates: CheckCandidate[] = [];
  const skipped: CheckSkip[] = [];
  for (const userId of wanted) {
    const record = store.getPersonnelRecord(guildId, userId);
    if (!record) {
      skipped.push({ userId, name: userId, why: "not on our books" });
      continue;
    }
    const name = recordName(record) || `Record #${record.sequence}`;
    if (EMPLOYMENT_STATUS_META[record.employmentStatus].former) {
      skipped.push({ userId, name, why: "has left" });
      continue;
    }
    const last = latest.get(userId) ?? null;
    if (last?.state === "pending") {
      skipped.push({ userId, name, why: "already waiting on a check" });
      continue;
    }
    candidates.push({ userId, recordId: record.id, name, position: record.currentPosition, lastAnswered: last });
  }
  return ok({ candidates, skipped });
}

export function readCheckDays(raw: string, fallback: number): OpResult<number> {
  const text = raw.trim();
  if (!text) return ok(fallback);
  const days = Number(text);
  if (!Number.isInteger(days) || days < 1 || days > 30) return fail("Give them between 1 and 30 days to answer.");
  return ok(days);
}

/**
 * Files a check for each, straight away, then sends the DMs in the background,
 * a little apart. Each starts out waiting; one that can't be delivered is
 * marked no reply, as anywhere else a check is sent.
 */
export function startChecks(
  client: Client,
  actorId: string,
  guildId: string,
  input: { userIds: string[]; days: number; note: string | null },
  gapMs = DM_GAP_MS,
): OpResult<{ sent: number; skipped: CheckSkip[]; done: Promise<{ delivered: number; failed: string[] }> }> {
  const plan = planChecks(guildId, input.userIds);
  if (!plan.ok) return plan;
  const { candidates, skipped } = plan.value;
  if (candidates.length === 0) return fail("Nobody to check: everybody ticked is already waiting on one, or isn't on our books.");
  const note = input.note?.trim().slice(0, 500) || null;
  const deadlineAt = Date.now() + input.days * 86_400_000;

  const filed = candidates.map((candidate) =>
    store.createDisciplinary({
      guildId,
      userId: candidate.userId,
      applicationId: candidate.recordId,
      type: "activity_check",
      reason: note ?? "Routine activity check",
      notes: null,
      issuedBy: actorId,
      expiresAt: null,
      deadlineAt,
      state: "pending",
    }),
  );

  const done = (async () => {
    let delivered = 0;
    const failed: string[] = [];
    for (const [index, check] of filed.entries()) {
      const sent = await sendActivityCheck(client, check).catch(() => false);
      if (sent) delivered += 1;
      else {
        store.updateDisciplinary(check.id, { state: "no_response" });
        failed.push(check.userId);
      }
      if (index < filed.length - 1) await new Promise((resolve) => setTimeout(resolve, gapMs));
    }
    logAction(client, {
      guildId,
      actorId,
      action: "discipline.activity_sweep",
      summary: `Sent ${filed.length === 1 ? "an activity check" : `${filed.length} activity checks`} from the activity page`,
      level: "important",
      details: [
        { name: "Delivered", value: String(delivered) },
        { name: "DMs closed", value: String(failed.length) },
        { name: "Deadline", value: `${input.days} days` },
        { name: "Who", value: candidates.map((candidate) => candidate.name).join(", ").slice(0, 1000) },
        ...(note ? [{ name: "Note", value: note }] : []),
      ],
    });
    return { delivered, failed };
  })();

  const seconds = Math.ceil(((filed.length - 1) * gapMs) / 1000);
  return ok({ sent: filed.length, skipped, done }, [
    `📡 ${filed.length === 1 ? "An activity check is" : `${filed.length} activity checks are`} on the way${seconds > 1 ? `, landing over the next ${seconds} seconds` : ""}.`,
    `They have **${input.days} day${input.days === 1 ? "" : "s"}** to answer. Anybody whose DMs are shut is marked no reply straight away.`,
    ...(skipped.length > 0 ? [`Left out: ${skipped.map((skip) => `${skip.name} (${skip.why})`).join(", ")}.`] : []),
  ]);
}
