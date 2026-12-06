import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import {
  fileDisciplinary,
  notifyMember,
  sendActivityCheck,
} from "../discipline.js";
import {
  DISCIPLINARY_META,
  type DisciplinaryRow,
  type DisciplinaryType,
} from "../types.js";
import { fail, ok, type OpResult } from "./types.js";
import { dropMessage } from "./discordCleanup.js";

/** Conduct records and OOC activity checks, shared by both surfaces. */

export async function fileConductRecord(
  client: Client,
  actorId: string,
  guildId: string,
  input: {
    userId: string;
    type: DisciplinaryType;
    reason: string;
    notes: string | null;
    expiresDays: number | null;
  },
): Promise<OpResult<DisciplinaryRow>> {
  if (input.type === "activity_check") {
    return fail(
      "Use an activity check for that. They work differently and are answered by the player.",
    );
  }

  const reason = input.reason.trim();
  if (!reason) return fail("We'll need a reason. It goes on their record.");

  const record = store.getPersonnelRecord(guildId, input.userId);
  const created = store.createDisciplinary({
    guildId,
    userId: input.userId,
    applicationId: record?.id ?? null,
    type: input.type,
    reason,
    notes: input.notes?.trim() || null,
    issuedBy: actorId,
    expiresAt: input.expiresDays
      ? Date.now() + input.expiresDays * 86_400_000
      : null,
    deadlineAt: null,
    state: "active",
  });

  const meta = DISCIPLINARY_META[input.type];
  const filed = await fileDisciplinary(client, created);
  const told = await notifyMember(client, created);

  logAction(client, {
    guildId,
    actorId,
    action: "discipline.issue",
    summary: `Issued a ${meta.label}`,
    level: "important",
    danger: meta.counts,
    target: `Record #${created.id}`,
    targetUserId: input.userId,
    details: [
      { name: "Type", value: meta.label },
      { name: "Reason", value: reason.slice(0, 1000) },
    ],
  });

  return ok(
    created,
    [
      `${meta.emoji} **${meta.label}** recorded against <@${input.userId}> as record \`#${created.id}\`.`,
      filed
        ? "Filed in the disciplinary channel."
        : "*No disciplinary channel configured.*",
      told
        ? "They've been told by DM."
        : "*Couldn't DM them. They may have DMs closed.*",
      ...(record
        ? []
        : ["*They have no personnel record, so this isn't attached to one.*"]),
    ],
  );
}

/**
 * Withdraws a record.
 *
 * It stays on file marked as rescinded rather than being deleted, so the
 * history remains honest about what was issued and later withdrawn.
 */
export async function rescindRecord(
  client: Client,
  actorId: string,
  guildId: string,
  input: { id: number; reason: string | null },
): Promise<OpResult<DisciplinaryRow>> {
  const record = store.getDisciplinary(input.id);
  if (!record || record.guildId !== guildId) {
    return fail(`No record with ID \`${input.id}\` in this server.`);
  }
  if (record.state === "voided") {
    return fail("That record has already been rescinded.");
  }

  const reason = input.reason?.trim() || null;

  const updated = store.updateDisciplinary(record.id, {
    state: "voided",
    voidedBy: actorId,
    voidedAt: Date.now(),
    voidReason: reason,
  })!;

  logAction(client, {
    guildId,
    actorId,
    action: "discipline.rescind",
    summary: `Rescinded a ${DISCIPLINARY_META[record.type].label}`,
    level: "important",
    target: `Record #${record.id}`,
    targetUserId: record.userId,
    details: reason ? [{ name: "Reason", value: reason }] : [],
  });

  return ok(updated, [
    `Record \`#${record.id}\` rescinded. It stays on file marked as withdrawn rather than being deleted.`,
  ]);
}

/**
 * Deletes a conduct record or activity check outright, and its post in the
 * disciplinary channel when asked to and it's known.
 *
 * Rescinding keeps a withdrawn mark on file, honest about what was issued;
 * this is for one that shouldn't be on file at all, like one filed against
 * the wrong person. The audit log keeps the line saying it was, and by whom.
 */
export async function deleteRecord(
  client: Client,
  actorId: string,
  record: DisciplinaryRow,
  options: { removePost: boolean },
): Promise<OpResult<null>> {
  const meta = DISCIPLINARY_META[record.type];

  // Logged first, like deleting an application: it's all that will be left.
  logAction(client, {
    guildId: record.guildId,
    actorId,
    action: "discipline.delete",
    summary: `Deleted a ${meta.label}`,
    level: "important",
    target: `Record #${record.id}`,
    targetUserId: record.userId,
    danger: true,
    details: [
      { name: "Type", value: meta.label },
      { name: "State", value: record.state },
      { name: "Reason", value: record.reason.slice(0, 1000) },
    ],
  });

  const postGone = options.removePost && (await dropMessage(client, record.channelId, record.messageId));

  if (!store.deleteDisciplinary(record.id)) {
    return fail("Couldn't delete it. It may have gone already.");
  }

  const notes = [`🗑️ ${meta.emoji} **${meta.label}** record \`#${record.id}\` against <@${record.userId}> has been deleted.`];
  if (options.removePost) {
    notes.push(postGone ? "Its post in the disciplinary channel went with it." : "*There was no post of it left to delete.*");
  }
  notes.push("This can't be undone.");
  return ok(null, notes);
}

export async function startActivityCheck(
  client: Client,
  actorId: string,
  guildId: string,
  input: { userId: string; days: number | null; note: string | null },
): Promise<OpResult<DisciplinaryRow>> {
  const config = store.getConfig(guildId);
  const days = input.days ?? config.activityCheckDays;

  const record = store.getPersonnelRecord(guildId, input.userId);
  const created = store.createDisciplinary({
    guildId,
    userId: input.userId,
    applicationId: record?.id ?? null,
    type: "activity_check",
    reason: input.note?.trim() || "Routine activity check",
    notes: null,
    issuedBy: actorId,
    deadlineAt: Date.now() + days * 86_400_000,
    expiresAt: null,
    state: "pending",
  });

  const delivered = await sendActivityCheck(client, created);

  if (!delivered) {
    // A check nobody could receive shouldn't sit waiting for a reply.
    store.updateDisciplinary(created.id, { state: "no_response" });
  }

  logAction(client, {
    guildId,
    actorId,
    action: "discipline.activity_check",
    summary: "Started an OOC activity check",
    level: "important",
    target: `Record #${created.id}`,
    targetUserId: input.userId,
    details: [
      { name: "Deadline", value: `${days} days` },
      { name: "DM", value: delivered ? "delivered" : "failed" },
    ],
  });

  return ok(
    store.getDisciplinary(created.id)!,
    delivered
      ? [
          `📡 Activity check sent to <@${input.userId}> as record \`#${created.id}\`.`,
          `They have **${days} days** to answer. You'll be told in the disciplinary channel either way.`,
          "*Nothing changes on their record automatically. A no-reply is only flagged.*",
        ]
      : [
          `⚠️ Couldn't DM <@${input.userId}>. They likely have DMs closed, so record \`#${created.id}\` is marked as no reply straight away.`,
        ],
  );
}
