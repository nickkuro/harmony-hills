import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import { trackLabel } from "../tracks.js";
import { mayMassEdit, type Permission } from "../permissions.js";
import { isOnProbation } from "../probation.js";
import {
  EMPLOYMENT_STATUS_META,
  PROBATION_MEASURE_META,
  isEmploymentStatus,
  isProbationMeasure,
  isTrack,
  type ApplicationRow,
  type EmploymentStatus,
  type ProbationMeasure,
  type Track,
} from "../types.js";
import {
  addNote,
  changePosition,
  changeStanding,
  changeTrack,
  setProbationTerms,
} from "./personnel.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Changing many records at once.
 *
 * Not a second set of rules. Every change here is made by the same op a single
 * record's page calls, one person at a time, so a standing set in bulk strips
 * roles, writes history and files the record exactly as it would have done one
 * by one — and each of them lands in the audit log under its own name, with a
 * summary entry on top saying they were done together.
 *
 * Two steps, because the lever is big: `previewBulk` says what would happen to
 * whom and changes nothing, then `applyBulk` does it. The surface carries a
 * single-use token between the two.
 */

/** The most one change will touch. The records list shows two hundred. */
export const BULK_LIMIT = 200;

export type BulkAction =
  | { kind: "standing"; status: EmploymentStatus; note: string | null }
  | { kind: "position"; position: string; lateral: boolean; note: string | null }
  | { kind: "track"; track: Track; note: string | null }
  | { kind: "note"; note: string }
  | { kind: "probation"; measure: ProbationMeasure | null; target: number | null };

export const BULK_KINDS = ["standing", "position", "track", "note", "probation"] as const;

/**
 * Which list the change was made from.
 *
 * `current` is the records list, everybody still on the books; `archive` is
 * everybody who has left. Each only ever touches its own — an id from the
 * other list is dropped — and the archive only offers what makes sense for
 * somebody who has gone: their standing (to reinstate them, or to correct how
 * they left) and a note. A position or a track for a leaver changes nothing
 * anybody would notice, and probation has ended by definition.
 */
export type BulkScope = "current" | "archive";

export function isBulkScope(value: string): value is BulkScope {
  return value === "current" || value === "archive";
}

const ARCHIVE_KINDS: readonly BulkAction["kind"][] = ["standing", "note"];

/** The raw fields a form sends, read into one action or a reason it can't be. */
/** The permission each kind of bulk change needs, the same as one at a time. */
export function bulkAccess(action: BulkAction): Permission {
  switch (action.kind) {
    case "standing":
      return "personnel.standing";
    case "position":
    case "track":
      return "personnel.positions";
    default:
      return "personnel.edit";
  }
}

export function readBulkAction(input: {
  kind: string;
  status?: string;
  position?: string;
  lateral?: boolean;
  track?: string;
  note?: string;
  measure?: string;
  target?: string;
}): OpResult<BulkAction> {
  const note = input.note?.trim() || null;
  if (note && note.length > 300) return fail("Keep the note under 300 characters.");

  switch (input.kind) {
    case "standing": {
      const status = input.status ?? "";
      if (!isEmploymentStatus(status)) return fail("Pick the standing to set.");
      return ok({ kind: "standing", status, note });
    }
    case "position": {
      const position = input.position?.trim() ?? "";
      if (!position) return fail("Say which position to move them to.");
      if (position.length > 60) return fail("That position name is too long.");
      return ok({ kind: "position", position, lateral: input.lateral === true, note });
    }
    case "track": {
      const track = input.track ?? "";
      if (!isTrack(track)) return fail("Pick the track to move them to.");
      return ok({ kind: "track", track, note });
    }
    case "note":
      if (!note) return fail("Write the note to add.");
      return ok({ kind: "note", note });
    case "probation": {
      const measure = input.measure?.trim() || null;
      if (measure !== null && !isProbationMeasure(measure)) {
        return fail("Pick what their probation is counted in.");
      }
      const raw = input.target?.trim() ?? "";
      const target = raw === "" ? null : Number(raw);
      if (target !== null && !Number.isInteger(target)) {
        return fail("The probation length has to be a whole number.");
      }
      return ok({ kind: "probation", measure, target });
    }
    default:
      return fail("Pick what to change.");
  }
}

/** One line saying what the change is, for the preview and the log. */
export function describeBulk(action: BulkAction): string {
  switch (action.kind) {
    case "standing":
      return `Set standing to ${EMPLOYMENT_STATUS_META[action.status].label}`;
    case "position":
      return `${action.lateral ? "Move" : "Promote"} to ${action.position}`;
    case "track":
      return `Move to the ${trackLabel(action.track)} track`;
    case "note":
      return `Add a note: "${action.note}"`;
    case "probation":
      return action.measure === null
        ? "Put their probation back on the default terms"
        : action.measure === "manual"
          ? "Set their probation to end only when somebody passes them"
          : `Set their probation to ${action.target ?? "?"} ${PROBATION_MEASURE_META[action.measure].many}`;
  }
}

export interface BulkPlanRow {
  record: ApplicationRow;
  /** What happens to them, or why nothing will. */
  change: string;
  /** False where the change would do nothing, so they are left out. */
  applies: boolean;
}

export interface BulkPlan {
  action: BulkAction;
  rows: BulkPlanRow[];
  /** Said above the list: what the change does beyond what the rows say. */
  warning: string | null;
  /** Whether it can't be undone by changing it back — a departure. */
  danger: boolean;
}

/**
 * Who is being changed and what happens to each, without changing anybody.
 *
 * Only records in this server that are still on the books; an id for anybody
 * else is dropped rather than refused, since a list posted from a stale page is
 * the likely cause and the rest of it is still good.
 */
export function previewBulk(
  guildId: string,
  recordIds: number[],
  action: BulkAction,
  scope: BulkScope = "current",
): OpResult<BulkPlan> {
  if (scope === "archive" && !ARCHIVE_KINDS.includes(action.kind)) {
    return fail("For people who have left, it's their standing or a note.");
  }

  const ids = [...new Set(recordIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (ids.length === 0) return fail("Tick at least one person first.");
  if (ids.length > BULK_LIMIT) {
    return fail(`That's more than ${BULK_LIMIT} people. Narrow the list and do it in parts.`);
  }

  const records = ids
    .map((id) => store.getApplication(id))
    .filter(
      (record): record is ApplicationRow =>
        record !== null &&
        record.guildId === guildId &&
        record.status === "accepted" &&
        EMPLOYMENT_STATUS_META[record.employmentStatus].former === (scope === "archive"),
    );

  if (records.length === 0) {
    return fail(
      scope === "archive"
        ? "None of those are in the archive any more."
        : "None of those are on the books any more.",
    );
  }

  const rows = records.map((record) => ({ record, ...plan(record, action) }));

  const departing = action.kind === "standing" && EMPLOYMENT_STATUS_META[action.status].former;
  const warning =
    scope === "archive" && action.kind === "standing" && !departing
      ? `This brings them back as ${EMPLOYMENT_STATUS_META[action.status].label} and clears their leaving date. It doesn't give back the roles the job took away when they left — set each one's position on their record to put those right.`
      : scope === "archive" && departing
        ? "This only changes how their leaving is recorded. Their leaving dates stay as they were."
        : departing
          ? `${EMPLOYMENT_STATUS_META[action.status].label} is a departure: it stamps a leaving date and takes back the roles the job gave each of them. Undoing it means reinstating them from the archive.`
          : action.kind === "track"
            ? "Changing track swaps the roles each track grants, and moves people on or off the payroll."
            : null;

  return ok({ action, rows, warning, danger: departing && scope === "current" });
}

function plan(record: ApplicationRow, action: BulkAction): { change: string; applies: boolean } {
  switch (action.kind) {
    case "standing": {
      const from = EMPLOYMENT_STATUS_META[record.employmentStatus].label;
      const to = EMPLOYMENT_STATUS_META[action.status].label;
      return record.employmentStatus === action.status
        ? { change: `Already ${to}`, applies: false }
        : { change: `${from} → ${to}`, applies: true };
    }
    case "position":
      return record.currentPosition === action.position
        ? { change: `Already ${action.position}`, applies: false }
        : { change: `${record.currentPosition ?? "—"} → ${action.position}`, applies: true };
    case "track":
      return record.track === action.track
        ? { change: `Already ${trackLabel(action.track)}`, applies: false }
        : { change: `${trackLabel(record.track)} → ${trackLabel(action.track)}`, applies: true };
    case "note":
      return { change: "Note added to their history", applies: true };
    case "probation":
      return isOnProbation(record)
        ? { change: "New probation terms", applies: true }
        : { change: "Not on probation", applies: false };
  }
}

/**
 * Makes the change, one person at a time, and says how each one went.
 *
 * The rank check is here rather than on the page, like every other big lever:
 * the page hiding the form is a courtesy, this is the rule, and it fails
 * closed if the member can't be looked up. One person failing doesn't stop the
 * rest — each is its own change, as it would have been by hand.
 */
export async function applyBulk(
  client: Client,
  actorId: string,
  guildId: string,
  recordIds: number[],
  action: BulkAction,
  scope: BulkScope = "current",
): Promise<OpResult<{ changed: number; failed: number }>> {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const actor = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  if (!actor || !mayMassEdit(actor, store.getConfig(guildId))) {
    return fail("Changing records in bulk is for the Founder, the Co-Founder, and anybody with the Config permission.");
  }

  const preview = previewBulk(guildId, recordIds, action, scope);
  if (!preview.ok) return preview;

  const lines: string[] = [];
  let changed = 0;
  let failed = 0;
  let skipped = 0;

  for (const row of preview.value.rows) {
    if (!row.applies) {
      skipped += 1;
      continue;
    }

    // Re-read: an earlier change in this same loop can't have touched them,
    // but a page left open for ten minutes can be well out of date.
    const record = store.getApplication(row.record.id);
    if (!record) continue;

    const result = await run(client, actorId, record, action);
    const name = nameOf(record);
    if (result.ok) {
      changed += 1;
      lines.push(`✅ ${name} — ${row.change}`);
    } else {
      failed += 1;
      lines.push(`⚠️ ${name} — ${result.reason}`);
    }
  }

  logAction(client, {
    guildId,
    actorId,
    action: "personnel.bulk",
    summary: `${describeBulk(action)} — ${changed} changed in one go${scope === "archive" ? ", from the archive" : ""}`,
    level: "important",
    danger: action.kind === "standing" && EMPLOYMENT_STATUS_META[action.status].former,
    details: [
      { name: "Changed", value: String(changed) },
      ...(failed ? [{ name: "Failed", value: String(failed) }] : []),
      ...(skipped ? [{ name: "Already so", value: String(skipped) }] : []),
      { name: "Who", value: lines.join("\n").slice(0, 1000) || "Nobody" },
    ],
  });

  const shown = lines.slice(0, 30);
  return ok({ changed, failed }, [
    `**${describeBulk(action)}** — ${changed} changed${failed ? `, ${failed} couldn't be` : ""}${skipped ? `, ${skipped} already so` : ""}.`,
    ...shown,
    ...(lines.length > shown.length ? [`…and ${lines.length - shown.length} more, in the audit log.`] : []),
  ]);
}

async function run(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  action: BulkAction,
): Promise<OpResult<unknown>> {
  switch (action.kind) {
    case "standing":
      return changeStanding(client, actorId, record, { status: action.status, note: action.note });
    case "position":
      return changePosition(client, actorId, record, {
        position: action.position,
        note: action.note,
        lateral: action.lateral,
      });
    case "track":
      return changeTrack(client, actorId, record, {
        track: action.track,
        position: null,
        note: action.note,
      });
    case "note":
      return addNote(client, actorId, record, action.note);
    case "probation":
      return setProbationTerms(client, actorId, record, {
        measure: action.measure,
        target: action.target,
      });
  }
}

/** The name on the file, as the records list shows it. */
export function nameOf(record: ApplicationRow): string {
  const answers = store.getAnswerMap(record.id);
  return (
    [answers.get("first_name"), answers.get("surname")].filter(Boolean).join(" ").trim() ||
    `Record #${record.sequence}`
  );
}
