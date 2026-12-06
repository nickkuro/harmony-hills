import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import {
  stripEmploymentRoles,
  syncPositionRoles,
  syncTrackRoles,
} from "../acceptance.js";
import {
  filePersonnelRecord,
  syncPersonnelThreadName,
  updatePersonnelRecord,
  type RenameResult,
} from "../personnel.js";
import { trackIsPaid, trackLabel, trackPicksPosition } from "../tracks.js";
import { getQuestion, validateAnswer } from "../questions.js";
import {
  isPositionName,
  paidPositions,
  positionNames,
  positionsForTrack,
  startingVolunteerPosition,
} from "../positions.js";
import {
  EMPLOYMENT_STATUS_META,
  PROBATION_MEASURE_META,
  hasOocInfo,
  isEmploymentStatus,
  isProbationMeasure,
  isTrack,
  type ApplicationRow,
  type EmploymentStatus,
  type OocInfo,
  type Track,
} from "../types.js";
import {
  PROBATION_TARGET_MAX,
  describeEnding,
  describeProgress,
  describeTerms,
  isOnProbation,
  probationProgress,
  probationTerms,
} from "../probation.js";
import { featuresForPosition, hasFeature, hasPower, mayOverrideProbation } from "../permissions.js";
import { positionRank, powersOf } from "../positions.js";
import { seniorRefusal } from "./seniority.js";
import { candidateOf, hiringRefusal } from "./hiringBlocks.js";
import { POWER_META } from "../types.js";
import { fail, ok, type OpResult } from "./types.js";
import { sendDetailsPrompt } from "../detailsPrompt.js";

/**
 * Personnel operations, shared by the slash commands and the dashboard.
 *
 * The building blocks were already client-first — `syncPositionRoles`,
 * `updatePersonnelRecord` and the rest. What was trapped in the command
 * handlers was the sequencing between them, which is what moved here.
 */

/**
 * Whether this actor may move this person into or out of these positions,
 * or why not.
 *
 * Access comes from positions alone, so handing out a position is handing
 * out access. Without a guard, anybody with Personnel could promote themselves
 * to Founder. The owner and anybody with Configuration (who can make positions
 * anyway) may do anything. Everybody else:
 *
 *   - can't change their own position;
 *   - can only move people into or out of positions below their own in the
 *     order, so nobody can move their seniors;
 *   - can't hand out a position that opens Configuration or carries a power
 *     they don't hold themselves.
 */
async function positionGuard(
  client: Client,
  guildId: string,
  actorId: string,
  targetUserId: string,
  involved: (string | null)[],
  giving: string | null,
): Promise<string | null> {
  const config = store.getConfig(guildId);
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const member = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  if (!member) return "I couldn't check what you're allowed to change, so nothing was changed.";
  if (member.id === member.guild.ownerId) return null;

  const senior = await seniorRefusal(client, guildId, actorId, [...involved, giving], "move people into or out of it");
  if (senior) return senior;

  if (hasFeature(member, config, "config")) return null;

  if (targetUserId === actorId) {
    return "You can't change your own position. Ask somebody with Configuration.";
  }

  const mine = store.getPersonnelRecord(guildId, actorId)?.currentPosition ?? null;
  const myRank = positionRank(config, mine);
  for (const name of involved) {
    if (!name) continue;
    if (positionRank(config, name) <= myRank) {
      return `**${name}** isn't below your own position, so only somebody senior to it, or with Configuration, can move people into or out of it.`;
    }
  }

  if (giving) {
    if (featuresForPosition(config, giving).includes("config")) {
      return `**${giving}** opens Configuration, so only somebody with Configuration can hand it out.`;
    }
    const lacking = powersOf(config, giving).filter((power) => !hasPower(member, config, power));
    if (lacking.length > 0) {
      return `**${giving}** carries ${lacking.map((power) => POWER_META[power].label).join(", ")}, which you don't hold, so only somebody with Configuration can hand it out.`;
    }
  }

  return null;
}

/** Answer fields staff may correct directly on a record. */
export const EDITABLE_FIELDS: Record<string, string> = {
  title: "Title",
  first_name: "First Name",
  surname: "Surname",
  dob: "Date of Birth",
  address: "Address",
  city: "City",
  state: "State",
  phone: "Phone Number",
  gender: "Gender",
  race: "Race",
};

/**
 * Turns a rename outcome into a line worth showing, or nothing.
 *
 * Surface-neutral, so it lives with the ops rather than with either caller.
 */
export function describeRename(result: RenameResult): string[] {
  if ("failed" in result) {
    return ["⚠️ Couldn't rename the personnel thread."];
  }
  if (!result.changed) return [];
  if ("queued" in result) {
    return [
      `Renaming the thread to **${result.name}**. Discord limits thread renames to two per ten minutes, so it may take a moment.`,
    ];
  }
  return [`Thread renamed to **${result.name}**`];
}

// ---------------------------------------------------------------------------
// Position
// ---------------------------------------------------------------------------

export async function changePosition(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  input: {
    position: string;
    note: string | null;
    lateral: boolean;
    /** Keep doing the job they're leaving, as a second job. */
    keepPrevious?: boolean;
  },
): Promise<OpResult<ApplicationRow>> {
  const position = input.position.trim();
  if (!position) return fail("We'll need a position to move them to.");
  const config = store.getConfig(record.guildId);
  if (!isPositionName(config, position)) {
    return fail(
      `**${position}** isn't one of our positions. Pick one of: ${positionNames(config).join(", ")}. New ones are made on the dashboard's Positions page.`,
    );
  }
  if (position === record.currentPosition) {
    return fail(`They already hold **${position}**.`);
  }
  const refused = await positionGuard(
    client,
    record.guildId,
    actorId,
    record.userId,
    [record.currentPosition, position],
    position,
  );
  if (refused) return fail(refused);

  const previous = record.currentPosition;
  /*
   * The job they're leaving becomes their second job when asked; a second
   * job that is now their position stops being a second one; anything else
   * they already did on the side carries on.
   */
  const alsoPosition =
    input.keepPrevious && previous && previous !== position
      ? previous
      : record.alsoPosition === position
        ? null
        : record.alsoPosition;
  const updated = store.updateApplication(record.id, {
    currentPosition: position,
    alsoPosition,
  })!;

  store.addPersonnelEvent(
    record.id,
    input.lateral ? "transferred" : "promoted",
    previous,
    position,
    actorId,
    input.note,
  );

  logAction(client, {
    guildId: record.guildId,
    actorId,
    action: input.lateral ? "personnel.transfer" : "personnel.promote",
    summary: `${input.lateral ? "Moved" : "Promoted"} to ${position}`,
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: [
      { name: "From", value: previous ?? "—" },
      { name: "To", value: position },
      ...(alsoPosition ? [{ name: "Still also", value: alsoPosition }] : []),
      ...(input.note ? [{ name: "Note", value: input.note }] : []),
    ],
  });

  if (alsoPosition !== record.alsoPosition) {
    store.addPersonnelEvent(record.id, "second_job", record.alsoPosition, alsoPosition, actorId, null);
  }

  const roleNotes = await syncPositionRoles(client, updated);
  const filed = await updatePersonnelRecord(client, updated);
  const renamed = await syncPersonnelThreadName(client, updated);

  return ok(updated, [
    `**${previous ?? "—"} → ${position}** recorded for <@${record.userId}>.`,
    ...(alsoPosition && alsoPosition !== record.alsoPosition
      ? [`They still work as **${alsoPosition}** too: its roles, its farm jobs, and its pay where it's higher.`]
      : []),
    ...roleNotes,
    filed ? "Personnel record updated." : "*No personnel record to update.*",
    ...describeRename(renamed),
  ]);
}

/**
 * A second job, kept alongside their position, or taken away.
 *
 * For somebody moved into one role who still does another: an HR hire still
 * working the farm. They hold both positions' roles and dashboard access, are
 * called for both positions' farm jobs, and are paid at whichever rate is
 * higher of the two for each kind of work. Rank comes from their position
 * alone.
 */
export async function setSecondJob(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  input: { position: string | null; note: string | null },
): Promise<OpResult<ApplicationRow>> {
  const position = input.position?.trim() || null;
  if (position !== null && !paidPositions(store.getConfig(record.guildId)).includes(position)) {
    return fail("A second job has to be one of the paid positions.");
  }
  if (position !== null && position === record.currentPosition) {
    return fail(`**${position}** is already their position.`);
  }
  if (position === record.alsoPosition) {
    return fail(position ? `They already work as **${position}** too.` : "They have no second job to take away.");
  }
  const refused = await positionGuard(
    client,
    record.guildId,
    actorId,
    record.userId,
    [record.currentPosition, record.alsoPosition, position],
    position,
  );
  if (refused) return fail(refused);

  const previous = record.alsoPosition;
  const updated = store.updateApplication(record.id, { alsoPosition: position })!;
  store.addPersonnelEvent(record.id, "second_job", previous, position, actorId, input.note);

  logAction(client, {
    guildId: record.guildId,
    actorId,
    action: "personnel.second_job",
    summary: position ? `Also works as ${position}` : `No longer also works as ${previous}`,
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: [
      { name: "Position", value: record.currentPosition ?? "—" },
      { name: "Second job", value: position ?? "none" },
      ...(input.note ? [{ name: "Note", value: input.note }] : []),
    ],
  });

  const roleNotes = await syncPositionRoles(client, updated);
  const filed = await updatePersonnelRecord(client, updated);

  return ok(updated, [
    position
      ? `<@${record.userId}> still works as **${position}** alongside **${record.currentPosition ?? "their position"}**: its roles, its farm jobs, and its pay where it's higher.`
      : `<@${record.userId}> no longer works as **${previous}** on the side.`,
    ...roleNotes,
    filed ? "Personnel record updated." : "*No personnel record to update.*",
  ]);
}

// ---------------------------------------------------------------------------
// Track
// ---------------------------------------------------------------------------

export async function changeTrack(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  input: { track: Track; position: string | null; note: string | null },
): Promise<OpResult<ApplicationRow>> {
  // Onto the volunteer track with no position named: the starting volunteer
  // position, rather than keeping a paid title they no longer hold.
  const position =
    input.position?.trim() ||
    (input.track === "volunteer" && record.track !== "volunteer"
      ? startingVolunteerPosition(store.getConfig(record.guildId))
      : null);
  if (position) {
    const offered = positionsForTrack(store.getConfig(record.guildId), input.track);
    if (!offered.includes(position)) {
      return fail(
        offered.length > 0
          ? `**${position}** isn't a ${trackLabel(input.track).toLowerCase()} position. Pick one of: ${offered.join(", ")}.`
          : `The ${trackLabel(input.track).toLowerCase()} track has no positions.`,
      );
    }
  }

  if (input.track === record.track && !position) {
    return fail(`They're already on the **${trackLabel(input.track)}** track.`);
  }
  const refused = await positionGuard(
    client,
    record.guildId,
    actorId,
    record.userId,
    [record.currentPosition, position],
    position,
  );
  if (refused) return fail(refused);

  const previousTrack = record.track;
  const previousPosition = record.currentPosition;

  const updated = store.updateApplication(record.id, {
    track: input.track,
    ...(position ? { currentPosition: position } : {}),
  })!;

  if (input.track !== previousTrack) {
    store.addPersonnelEvent(
      record.id,
      "track",
      trackLabel(previousTrack),
      trackLabel(input.track),
      actorId,
      input.note,
    );
  }

  if (position && position !== previousPosition) {
    store.addPersonnelEvent(
      record.id,
      "transferred",
      previousPosition,
      position,
      actorId,
      input.note,
    );
  }

  logAction(client, {
    guildId: record.guildId,
    actorId,
    action: "personnel.track",
    summary: `Moved to the ${trackLabel(input.track)} track`,
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: [
      { name: "From", value: trackLabel(previousTrack) },
      { name: "To", value: trackLabel(input.track) },
      ...(position ? [{ name: "Position", value: position }] : []),
      ...(input.note ? [{ name: "Note", value: input.note }] : []),
    ],
  });

  const roleNotes =
    input.track === previousTrack
      ? []
      : await syncTrackRoles(client, updated, previousTrack, input.track);

  if (position && position !== previousPosition) {
    roleNotes.push(
      ...(await syncPositionRoles(client, updated)),
    );
  }

  const filed = await updatePersonnelRecord(client, updated);
  const renamed = await syncPersonnelThreadName(client, updated);

  const notes = [
    input.track === previousTrack
      ? `Position updated for <@${record.userId}>.`
      : `<@${record.userId}> moved **${trackLabel(previousTrack)} → ${trackLabel(input.track)}**.`,
  ];

  // Payroll is the consequence people forget, so it is said outright.
  if (trackIsPaid(previousTrack) && !trackIsPaid(input.track)) {
    notes.push("💸 They're **off the payroll** now, and won't appear in a payment run.");
  } else if (!trackIsPaid(previousTrack) && trackIsPaid(input.track)) {
    notes.push(
      "💸 They're **on the payroll** now. Set a salary for their position with `/treasury salary` if there isn't one.",
    );
  }

  if (position) notes.push(`Position set to **${position}**.`);
  notes.push(...roleNotes);
  notes.push(filed ? "Personnel record updated." : "*No personnel record to update.*");
  notes.push(...describeRename(renamed));

  return ok(updated, notes);
}

// ---------------------------------------------------------------------------
// Standing
// ---------------------------------------------------------------------------

export async function changeStanding(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  input: { status: EmploymentStatus; note: string | null },
): Promise<OpResult<ApplicationRow>> {
  if (input.status === record.employmentStatus) {
    return fail(
      `They're already marked **${EMPLOYMENT_STATUS_META[input.status].label}**.`,
    );
  }
  // Suspending or terminating somebody takes their access away, so it is
  // held to the same seniority as moving them.
  const refused = await positionGuard(
    client,
    record.guildId,
    actorId,
    record.userId,
    [record.currentPosition],
    null,
  );
  if (refused) {
    return fail(
      refused.replace("change your own position", "change your own standing").replace(
        "move people into or out of it",
        "change the standing of people who hold it",
      ),
    );
  }

  const previous = record.employmentStatus;
  const meta = EMPLOYMENT_STATUS_META[input.status];
  const now = Date.now();

  // Bringing somebody back who has left is taking them on again.
  if (EMPLOYMENT_STATUS_META[previous].former && !meta.former) {
    const barred = hiringRefusal(record.guildId, candidateOf(record));
    if (barred) return fail(barred);
  }

  /*
   * Probation is held apart from the standing, so moving the standing has to
   * say what happens to it.
   *
   * - **To Probation**, for somebody not already part-way through one, starts
   *   a fresh one. Somebody who is — back from a leave staff put them on —
   *   picks up where they left off.
   * - **To Active** is a pass. Whoever chose Active over Probation decided
   *   they were done, and a probation left open underneath an Active standing
   *   would surface again the next time they went on leave.
   * - Anything else pauses it, and the sweep leaves them until they are back.
   */
  const wasOnProbation = isOnProbation(record);
  const probation: Partial<ApplicationRow> =
    input.status === "probation" && !wasOnProbation
      ? { probationStartedAt: now, probationPassedAt: null }
      : input.status === "active" &&
          record.probationStartedAt !== null &&
          record.probationPassedAt === null
        ? { probationPassedAt: now }
        : {};

  /*
   * Correcting how somebody left — Resigned to Terminated, say — is not a
   * second departure: the date they went stays the date they went, and the
   * roles have already been taken back.
   */
  const alreadyGone = EMPLOYMENT_STATUS_META[previous].former;
  const updated = store.updateApplication(record.id, {
    employmentStatus: input.status,
    employmentEndedAt: meta.former
      ? alreadyGone
        ? (record.employmentEndedAt ?? now)
        : now
      : null,
    ...probation,
  })!;

  store.addPersonnelEvent(
    record.id,
    "status",
    EMPLOYMENT_STATUS_META[previous].label,
    meta.label,
    actorId,
    input.note,
  );

  logAction(client, {
    guildId: record.guildId,
    actorId,
    action: "personnel.status",
    summary: `Standing changed to ${meta.label}`,
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    danger: meta.former,
    details: [
      { name: "From", value: EMPLOYMENT_STATUS_META[previous].label },
      { name: "To", value: meta.label },
      ...(input.note ? [{ name: "Note", value: input.note }] : []),
    ],
  });

  const notes = [`<@${record.userId}> marked ${meta.emoji} **${meta.label}**.`];

  if (input.status === "probation") {
    notes.push(
      wasOnProbation
        ? "They pick their probation up where they left off."
        : `Their probation starts now. ${describeEnding(probationTerms(updated, store.getConfig(record.guildId)))}`,
    );
  } else if (wasOnProbation && input.status === "active") {
    notes.push("That **passes their probation** — it won't come back if they go on leave.");
  } else if (wasOnProbation && !meta.former) {
    notes.push("Their probation is **paused** until they're back.");
  }

  // Someone who has left shouldn't keep the roles the job gave them.
  if (meta.former && !alreadyGone) {
    notes.push(...(await stripEmploymentRoles(client, updated)));
  }

  const filed = await updatePersonnelRecord(client, updated);
  notes.push(filed ? "Personnel record updated." : "*No personnel record to update.*");

  return ok(updated, notes);
}

// ---------------------------------------------------------------------------
// Probation
// ---------------------------------------------------------------------------

const NOT_HR =
  "Setting somebody's probation is for Human Resources and management. Ask one of them.";

/**
 * Sets one person's probation terms, or puts them back on the default.
 *
 * `measure` null clears both halves; `manual` needs no amount. The rank check
 * is here rather than on the surfaces, the same way paying outside the cap is:
 * both the slash command and the dashboard pass through this, and it fails
 * closed if the member can't be looked up.
 */
export async function setProbationTerms(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  input: { measure: string | null; target: number | null },
): Promise<OpResult<ApplicationRow>> {
  const guild = await client.guilds.fetch(record.guildId).catch(() => null);
  const actor = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  const config = store.getConfig(record.guildId);
  if (!actor || !mayOverrideProbation(actor, config)) return fail(NOT_HR);

  if (!isOnProbation(record)) {
    return fail(
      record.probationPassedAt !== null
        ? "They've already come off probation, so there are no terms left to set."
        : "They aren't on probation. Set their standing to **Probation** first if they should be.",
    );
  }

  const measure = input.measure?.trim() || null;
  if (measure !== null && !isProbationMeasure(measure)) {
    return fail("Pick what their probation is measured in.");
  }

  let target: number | null = null;
  if (measure !== null && measure !== "manual") {
    target = input.target;
    const max = PROBATION_TARGET_MAX[measure];
    if (target === null || !Number.isInteger(target) || target < 1 || target > max) {
      return fail(
        `Give a whole number of ${PROBATION_MEASURE_META[measure].many} between 1 and ${max}.`,
      );
    }
  }

  const before = probationTerms(record, config);
  const updated = store.updateApplication(record.id, {
    probationMeasure: measure,
    probationTarget: target,
  })!;
  const after = probationTerms(updated, config);

  if (describeTerms(before) === describeTerms(after) && before.own === after.own) {
    return fail(`Their probation is already **${describeTerms(after)}**.`);
  }

  const summary = after.own
    ? `Probation set to ${describeTerms(after)}`
    : `Probation back to the default of ${describeTerms(after)}`;

  store.addPersonnelEvent(record.id, "note", null, null, actorId, summary);

  logAction(client, {
    guildId: record.guildId,
    actorId,
    action: "personnel.probation",
    summary,
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: [
      { name: "Was", value: `${describeTerms(before)}${before.own ? "" : " (default)"}` },
      { name: "Now", value: `${describeTerms(after)}${after.own ? "" : " (default)"}` },
    ],
  });

  const progress = probationProgress(updated, config);
  const notes = [`${summary} for <@${record.userId}>.`];
  if (progress) {
    notes.push(`So far: **${describeProgress(progress)}**.`);
    if (progress.met && !progress.held) {
      notes.push("That's already enough — they'll be passed within the minute.");
    } else if (progress.held) {
      notes.push(`It won't end by itself yet: ${progress.held}`);
    }
  }

  return ok(updated, notes);
}

// ---------------------------------------------------------------------------
// Notes and corrections
// ---------------------------------------------------------------------------

export async function addNote(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  note: string,
): Promise<OpResult<ApplicationRow>> {
  const trimmed = note.trim();
  if (!trimmed) return fail("There was nothing to add.");

  store.addPersonnelEvent(record.id, "note", null, null, actorId, trimmed);

  logAction(client, {
    guildId: record.guildId,
    actorId,
    action: "personnel.note",
    summary: "Note added to a personnel record",
    level: "minor",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: [{ name: "Note", value: trimmed }],
  });

  const filed = await updatePersonnelRecord(client, record);

  return ok(record, [
    `Note added to <@${record.userId}>'s record.`,
    ...(filed ? [] : ["*The filed record couldn't be updated.*"]),
  ]);
}

/**
 * Corrects any number of details in one go.
 *
 * Whatever is typed goes through the same validator the question used when it
 * was first asked, so a date corrected on the dashboard is held to the standard
 * a date given in the interview was, and is stored in the same shape. Before
 * this, a correction bypassed all of that: staff could put anything at all in
 * a date of birth, and the age printed beside it would quietly stop making
 * sense.
 *
 * All or nothing. One bad date leaves every other field untouched rather than
 * saving eight of nine and reporting a failure — the person would have no way
 * to tell which half went in.
 *
 * A blank box means "leave this one alone" rather than "clear it". Every field
 * here is part of somebody's identity on file, and none of them is better
 * empty; the single-field form below still refuses an empty value outright,
 * since there a blank is the whole submission.
 */
export async function editFields(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  updates: Record<string, string>,
): Promise<OpResult<ApplicationRow>> {
  const answers = store.getAnswerMap(record.id);
  const ctx = { track: record.track, config: store.getConfig(record.guildId) };

  const changes: { field: string; label: string; from: string; to: string }[] = [];

  for (const [field, raw] of Object.entries(updates)) {
    const label = EDITABLE_FIELDS[field];
    if (!label) return fail("Unknown field.");

    const typed = raw.trim();
    if (!typed) continue;

    /*
     * Validated through the question rather than here. The validators
     * normalise as well as check — a name comes back with its capitals put
     * right, a date in whichever format somebody typed comes back as
     * DD/MMM/YYYY — so the value that lands on the record is the same shape
     * however it arrived.
     */
    const question = getQuestion(field);
    let value = typed;
    if (question) {
      const checked = validateAnswer(question, typed, ctx);
      if (!checked.ok) return fail(`**${label}:** ${checked.error}`);
      value = checked.value;
    }

    const before = answers.get(field) ?? "";
    if (value === before) continue;

    changes.push({ field, label, from: before || "—", to: value });
  }

  if (changes.length === 0) {
    return fail("Nothing to save — everything is already as you've typed it.");
  }

  for (const change of changes) {
    store.saveAnswer(record.id, change.field, change.to, change.to);
  }

  logAction(client, {
    guildId: record.guildId,
    actorId,
    action: "personnel.edit",
    summary:
      changes.length === 1
        ? `${changes[0]!.label} corrected on a personnel record`
        : `${changes.length} details corrected on a personnel record`,
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: changes.map((change) => ({
      name: change.label,
      value: `${change.from} → ${change.to}`,
    })),
  });

  /*
   * Written onto the record's own history as well as the audit log. The log
   * is where somebody goes when they already suspect something; the history is
   * what a Foreman actually reads, and "who changed this date of birth, and
   * when" is a question about the record rather than about the server.
   */
  store.addPersonnelEvent(
    record.id,
    "note",
    null,
    null,
    actorId,
    `Details updated: ${changes.map((change) => change.label).join(", ")}`,
  );

  const filed = await updatePersonnelRecord(client, record);

  const notes = [
    ...changes.map(
      (change) => `**${change.label}** set to \`${change.to}\`.`,
    ),
    ...(filed ? [] : ["*The filed record couldn't be updated.*"]),
  ];

  // A corrected name changes the thread title too, if the template uses it.
  if (changes.some((change) => change.field === "first_name" || change.field === "surname")) {
    notes.push(...describeRename(await syncPersonnelThreadName(client, record)));
  }

  return ok(record, notes);
}

export async function editField(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  input: { field: string; value: string },
): Promise<OpResult<ApplicationRow>> {
  if (!EDITABLE_FIELDS[input.field]) return fail("Unknown field.");
  if (!input.value.trim()) return fail("We'll need something to set it to.");

  return editFields(client, actorId, record, { [input.field]: input.value });
}

// ---------------------------------------------------------------------------
// Bank routing number
// ---------------------------------------------------------------------------

/**
 * Records a routing number by hand — for someone who can't answer in their
 * own thread, or whose reply there needs correcting.
 *
 * Kept separate from `editField`: the README is explicit that a routing
 * number isn't one of the `EDITABLE_FIELDS` a form can touch, since it's
 * financial rather than a corrected detail. No shape check here either — this
 * is the manual override for whatever the applicant's own reply in
 * `interview.ts` was refused for, so it has to accept what a person types
 * rather than repeat that gate.
 */
export async function setRoutingNumber(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  routingNumber: string,
): Promise<OpResult<ApplicationRow>> {
  const value = routingNumber.trim();
  if (!value) return fail("There was nothing to save.");

  store.updateApplication(record.id, {
    routingNumber: value,
    awaitingRouting: 0,
  });
  const updated = store.getApplication(record.id)!;

  logAction(client, {
    guildId: updated.guildId,
    actorId,
    action: "personnel.routing",
    summary: "Recorded a routing number by hand",
    level: "important",
    target: `Record #${updated.sequence}`,
    targetUserId: updated.userId,
  });

  const filed = await updatePersonnelRecord(client, updated);

  return ok(updated, [
    `Routing number recorded for application #${updated.sequence}.`,
    filed
      ? "Their personnel record has been updated."
      : "*No personnel record to update — file one with `/appconfig channels personnel:` set, or check I can still reach it.*",
  ]);
}

// ---------------------------------------------------------------------------
// Out-of-character details
// ---------------------------------------------------------------------------

export async function setOocInfo(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  info: OocInfo,
): Promise<OpResult<ApplicationRow>> {
  const clean = (value: string | null): string | null => value?.trim() || null;

  const oocInfo: OocInfo = {
    forumName: clean(info.forumName),
    discordName: clean(info.discordName),
    timezone: clean(info.timezone),
  };

  store.updateApplication(record.id, { oocInfo });
  const updated = store.getApplication(record.id)!;

  logAction(client, {
    guildId: record.guildId,
    actorId,
    action: "personnel.ooc",
    summary: `Updated OOC details on record #${record.sequence}`,
    level: "minor",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: [
      { name: "Forum", value: oocInfo.forumName ?? "—" },
      { name: "Discord", value: oocInfo.discordName ?? "—" },
      { name: "Timezone", value: oocInfo.timezone ?? "—" },
    ],
  });

  const filed = await updatePersonnelRecord(client, updated);

  return ok(updated, [
    `(( OOC details saved for <@${record.userId}>. ))`,
    `**GTA:W forums:** ${oocInfo.forumName ?? "—"}`,
    `**Discord:** ${oocInfo.discordName ?? "—"}`,
    `**Timezone:** ${oocInfo.timezone ?? "—"}`,
    filed ? "The filed record has been updated." : "*No filed record to update yet.*",
  ]);
}
// ---------------------------------------------------------------------------
// Opening a record for somebody who predates the bot
// ---------------------------------------------------------------------------

/**
 * What a surface collects to open a record by hand.
 *
 * Everything past the first four is optional and can be filled in later. A
 * Discord modal caps at five rows, so it sends `address` as one line and skips
 * the OOC block; the dashboard has room for the lot. Both land here.
 */
export interface NewPersonnelInput {
  userId: string;
  track: string;
  position: string;
  fullName: string;
  dob?: string | null;
  phone?: string | null;
  /** Either a street on its own, or "street, city, state" as one line. */
  address?: string | null;
  city?: string | null;
  state?: string | null;
  routingNumber?: string | null;
  employmentStatus?: string | null;
  ooc?: Partial<OocInfo> | null;
  /** Why the record is being opened by hand, for the history. */
  note?: string | null;
  /**
   * DM them a form for their own details, rather than staff typing them. The
   * name can then be left for them to give.
   */
  askDetails?: boolean;
}

/**
 * Opens a personnel record for somebody already working here.
 *
 * Deliberately not an acceptance: no roles are granted and nobody is DMed.
 * Someone who predates the bot already has whatever roles they were given by
 * hand, and re-granting them would be noise at best. Use `/personnel promote`
 * or the record page afterwards if the roles do need putting right.
 */
export async function addToRoster(
  client: Client,
  actorId: string,
  guildId: string,
  input: NewPersonnelInput,
): Promise<OpResult<ApplicationRow>> {
  if (!/^\d{17,20}$/.test(input.userId.trim())) {
    return fail("That doesn't look like a Discord user ID.");
  }
  const userId = input.userId.trim();

  if (!isTrack(input.track)) return fail("Unknown track.");
  const track = input.track;

  const fullName = input.fullName.trim().replace(/\s+/g, " ");
  if (!fullName && !input.askDetails) {
    return fail("They'll need a name, or tick **Ask them to fill in their own details** for them to give it.");
  }
  if (fullName.length > 96) return fail("That name is too long for a record.");

  const config = store.getConfig(guildId);
  // A volunteer named with no position is taken on as the starting one, the
  // same as an accepted volunteer application.
  const position =
    input.position.trim() || (track === "volunteer" ? startingVolunteerPosition(config) : "");
  const offered = positionsForTrack(config, track);

  if (offered.length > 0 && !offered.includes(position)) {
    return fail(
      `**${position || "Nothing"}** isn't a ${trackLabel(track).toLowerCase()} position. Pick one of: ${offered.join(", ")}.`,
    );
  }

  const barred = hiringRefusal(guildId, { userId, name: fullName });
  if (barred) return fail(barred);

  if (position) {
    const refused = await positionGuard(client, guildId, actorId, userId, [position], position);
    if (refused) return fail(refused);
  }

  const employmentStatus = input.employmentStatus?.trim() || "active";
  if (!isEmploymentStatus(employmentStatus)) {
    return fail("Unknown employment status.");
  }

  // The one thing that must not happen twice. A second record would split
  // their history and leave the roster showing them under two entries.
  const existing = store.getPersonnelRecord(guildId, userId);
  if (existing) {
    return fail(
      `<@${userId}> already has a record (\`#${existing.sequence}\`). Change that one rather than opening another.`,
    );
  }

  const record = store.createApplication({
    guildId,
    userId,
    track,
    workspaceMode: "private_thread",
  });

  const [firstName, ...rest] = fullName.split(" ");

  const answers: Record<string, string> = {
    first_name: firstName || fullName,
    surname: rest.join(" "),
    dob: input.dob?.trim() ?? "",
    phone: input.phone?.trim() ?? "",
    city: input.city?.trim() ?? "",
    state: input.state?.trim() ?? "",
    ...(trackPicksPosition(track) ? { position } : {}),
  };

  // A single-line address is split back out into the fields the record uses,
  // so the Discord modal's one row and the dashboard's three agree.
  const address = input.address?.trim() ?? "";
  if (address) {
    const parts = address.split(",").map((part) => part.trim());
    answers.address = parts[0] ?? address;
    if (!answers.city && parts[1]) answers.city = parts[1];
    if (!answers.state && parts[2]) answers.state = parts[2];
  }

  for (const [key, value] of Object.entries(answers)) {
    if (value) store.saveAnswer(record.id, key, value, value);
  }

  const oocInfo: OocInfo = {
    forumName: input.ooc?.forumName?.trim() || null,
    discordName: input.ooc?.discordName?.trim() || null,
    timezone: input.ooc?.timezone?.trim() || null,
  };

  const updated = store.updateApplication(record.id, {
    state: "submitted",
    status: "accepted",
    submittedAt: Date.now(),
    currentPosition: trackPicksPosition(track) || track === "volunteer" ? position || null : null,
    employmentStatus,
    // Somebody added as Probation is on one from today, like a new hire.
    // Anything else predates the system and is left off it.
    ...(employmentStatus === "probation"
      ? { probationStartedAt: Date.now(), probationPassedAt: null }
      : {}),
    routingNumber: input.routingNumber?.trim() || null,
    ...(hasOocInfo(oocInfo) ? { oocInfo } : {}),
  })!;

  const note = input.note?.trim() || "Added by hand. Predates the application system.";

  store.addStatusHistory(record.id, null, "accepted", actorId, note);
  store.addPersonnelEvent(
    record.id,
    "hired",
    null,
    position || trackLabel(track),
    actorId,
    note,
  );

  logAction(client, {
    guildId,
    actorId,
    action: "personnel.add",
    summary: "Opened a personnel record for an existing member of staff",
    level: "important",
    target: `Record #${updated.sequence}`,
    targetUserId: userId,
    details: [
      { name: "Name", value: fullName || "for them to give" },
      { name: "Position", value: position || "—" },
      { name: "Type", value: trackLabel(track) },
      { name: "Standing", value: EMPLOYMENT_STATUS_META[employmentStatus].label },
    ],
  });

  const filed = await filePersonnelRecord(client, updated);
  const asked = input.askDetails ? await sendDetailsPrompt(client, updated) : null;

  return ok(updated, [
    `Personnel record \`#${updated.sequence}\` opened for <@${userId}>${position ? ` as **${position}**` : ""}.`,
    filed
      ? filed.note
      : "*No personnel channel is configured, so nothing was filed.*",
    ...(asked === null
      ? []
      : asked
        ? ["📝 They've been DMed a form to fill in their own details, and can change them after on the dashboard."]
        : ["⚠️ *Couldn't DM them the details form: their DMs may be closed. Ask them to open **Your account** on the dashboard, or send it again from their file.*"]),
    "*No roles were granted: this records somebody who was already here. Change their position if the roles need putting right.*",
  ]);
}

/** Sending the details form again, from their file. */
export async function askForDetails(
  client: Client,
  actorId: string,
  record: ApplicationRow,
): Promise<OpResult<null>> {
  if (record.status !== "accepted" || EMPLOYMENT_STATUS_META[record.employmentStatus].former) {
    return fail("Only somebody on the books can be asked for their details.");
  }
  if (!(await sendDetailsPrompt(client, record))) {
    return fail("Couldn't DM them: their DMs may be closed. They can fill in their details under **Your account** on the dashboard instead.");
  }
  logAction(client, {
    guildId: record.guildId,
    actorId,
    action: "personnel.ask_details",
    summary: "Asked somebody to fill in their own details",
    level: "minor",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
  });
  return ok(null, [`📝 DMed <@${record.userId}> a form for their details. What they send goes straight onto their file.`]);
}
