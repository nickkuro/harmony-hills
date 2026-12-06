import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import { mayMassEdit } from "../permissions.js";
import {
  FARM_TASK_URGENCY_META,
  isFarmTaskUrgency,
  type FarmTaskRow,
  type FarmTaskUrgency,
} from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Changing several farm jobs at once.
 *
 * Only jobs that are live: a paused job is one somebody put away on purpose,
 * and a change aimed at "the jobs coming up this month" has no business
 * rewriting it behind their back. It sits beside "Set every job at once",
 * which is the whole-catalogue switch; this is the finer tool — these five
 * harvest jobs are urgent now, those three go to only-when-called.
 *
 * Same two steps as the records: `previewFarmBulk` says what would change and
 * changes nothing, `applyFarmBulk` does it, with the rank check inside.
 */

export type FarmBulkAction =
  | { kind: "pause" }
  | { kind: "urgency"; urgency: FarmTaskUrgency }
  | { kind: "category"; category: string | null }
  | { kind: "cooldown"; minutes: number }
  | { kind: "weight"; weight: number }
  | { kind: "claimable"; claimable: boolean }
  | { kind: "trigger"; mode: "manual" | "chance"; chancePercent: number | null };

export const FARM_BULK_LIMIT = 200;

function whole(raw: string | undefined, min: number, max: number, label: string): number | string {
  const text = raw?.trim() ?? "";
  const value = Number(text);
  if (text === "" || !Number.isInteger(value)) return `${label} has to be a whole number.`;
  if (value < min || value > max) return `${label} has to be between ${min} and ${max}.`;
  return value;
}

/** The raw fields a form sends, read into one action or a reason it can't be. */
export function readFarmBulkAction(input: {
  kind: string;
  urgency?: string;
  category?: string;
  cooldownHours?: string;
  weight?: string;
  claimable?: string;
  mode?: string;
  chance?: string;
}): OpResult<FarmBulkAction> {
  switch (input.kind) {
    case "pause":
      return ok({ kind: "pause" });
    case "urgency": {
      const urgency = input.urgency ?? "";
      if (!isFarmTaskUrgency(urgency)) return fail("Pick how urgent they should be.");
      return ok({ kind: "urgency", urgency });
    }
    case "category": {
      const category = input.category?.trim() || null;
      if (category && category.length > 40) return fail("Keep the category under 40 characters.");
      return ok({ kind: "category", category });
    }
    case "cooldown": {
      const hours = whole(input.cooldownHours, 0, 336, "The cooldown");
      if (typeof hours === "string") return fail(hours);
      return ok({ kind: "cooldown", minutes: hours * 60 });
    }
    case "weight": {
      const weight = whole(input.weight, 1, 100, "The weight");
      if (typeof weight === "string") return fail(weight);
      return ok({ kind: "weight", weight });
    }
    case "claimable":
      if (input.claimable !== "1" && input.claimable !== "0") {
        return fail("Say whether they should carry the button.");
      }
      return ok({ kind: "claimable", claimable: input.claimable === "1" });
    case "trigger": {
      if (input.mode === "manual") return ok({ kind: "trigger", mode: "manual", chancePercent: null });
      if (input.mode !== "chance") return fail("Pick how they should come up.");
      // Demanded rather than defaulted, like the whole-catalogue switch: a
      // quietly assumed 15% across a dozen jobs is exactly what goes unnoticed.
      const chance = whole(input.chance, 1, 100, "The chance");
      if (typeof chance === "string") return fail(chance);
      return ok({ kind: "trigger", mode: "chance", chancePercent: chance });
    }
    default:
      return fail("Pick what to change.");
  }
}

export function describeFarmBulk(action: FarmBulkAction): string {
  switch (action.kind) {
    case "pause":
      return "Pause them";
    case "urgency":
      return `Mark them ${FARM_TASK_URGENCY_META[action.urgency].label.toLowerCase()}`;
    case "category":
      return action.category ? `File them under ${action.category}` : "Take them out of their category";
    case "cooldown":
      return `Set the cooldown to ${action.minutes / 60} hour${action.minutes === 60 ? "" : "s"}`;
    case "weight":
      return `Set the weight to ${action.weight}`;
    case "claimable":
      return action.claimable ? "Give them a button to take them on" : "Take the button off them";
    case "trigger":
      return action.mode === "manual"
        ? "Only when called"
        : `Come up by chance, ${action.chancePercent}% an hour`;
  }
}

export interface FarmBulkRow {
  task: FarmTaskRow;
  change: string;
  applies: boolean;
}

/** What each ticked, still-live job would become. Changes nothing. */
export function previewFarmBulk(
  guildId: string,
  taskIds: number[],
  action: FarmBulkAction,
): OpResult<{ action: FarmBulkAction; rows: FarmBulkRow[]; warning: string | null }> {
  const ids = [...new Set(taskIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (ids.length === 0) return fail("Tick at least one job first.");
  if (ids.length > FARM_BULK_LIMIT) return fail(`That's more than ${FARM_BULK_LIMIT} jobs. Do it in parts.`);

  const tasks = ids
    .map((id) => store.getFarmTask(id))
    .filter(
      (task): task is FarmTaskRow =>
        task !== null && task.guildId === guildId && task.enabled === 1,
    );
  if (tasks.length === 0) return fail("None of those are live any more — paused jobs are left alone.");

  const rows = tasks.map((task) => ({ task, ...plan(task, action) }));
  const warning =
    action.kind === "pause"
      ? "Paused jobs stop coming up, and drop off this list until somebody resumes them from their own page."
      : action.kind === "trigger"
        ? "Each keeps its own schedule underneath, so switching one back to it later on its page brings back what it had."
        : null;

  return ok({ action, rows, warning });
}

function plan(task: FarmTaskRow, action: FarmBulkAction): { change: string; applies: boolean } {
  const same = (applies: boolean, change: string) => ({ change, applies });
  switch (action.kind) {
    case "pause":
      return same(true, "Live → paused");
    case "urgency":
      return task.urgency === action.urgency
        ? same(false, `Already ${FARM_TASK_URGENCY_META[action.urgency].label.toLowerCase()}`)
        : same(true, `${FARM_TASK_URGENCY_META[task.urgency].label} → ${FARM_TASK_URGENCY_META[action.urgency].label}`);
    case "category":
      return (task.category ?? null) === action.category
        ? same(false, action.category ? `Already under ${action.category}` : "Already uncategorised")
        : same(true, `${task.category ?? "Everything else"} → ${action.category ?? "Everything else"}`);
    case "cooldown":
      return task.cooldownMinutes === action.minutes
        ? same(false, "Already that cooldown")
        : same(true, `${hours(task.cooldownMinutes)} → ${hours(action.minutes)}`);
    case "weight":
      return task.weight === action.weight
        ? same(false, `Already weight ${action.weight}`)
        : same(true, `Weight ${task.weight} → ${action.weight}`);
    case "claimable":
      return (task.claimable === 1) === action.claimable
        ? same(false, action.claimable ? "Already has the button" : "Already has no button")
        : same(true, action.claimable ? "Gets the button" : "Loses the button");
    case "trigger":
      if (action.mode === "manual") {
        return task.trigger === "manual"
          ? same(false, "Already only when called")
          : same(true, "→ only when called");
      }
      return task.trigger === "chance" && task.chancePercent === action.chancePercent
        ? same(false, `Already ${action.chancePercent}% an hour`)
        : same(true, `→ by chance, ${action.chancePercent}% an hour`);
  }
}

function hours(minutes: number): string {
  const value = Math.round((minutes / 60) * 10) / 10;
  return `${value} hour${value === 1 ? "" : "s"}`;
}

/** Makes the change to every ticked live job, and says how it went. */
export async function applyFarmBulk(
  client: Client,
  actorId: string,
  guildId: string,
  taskIds: number[],
  action: FarmBulkAction,
): Promise<OpResult<number>> {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const actor = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  if (!actor || !mayMassEdit(actor, store.getConfig(guildId))) {
    return fail("Changing jobs in bulk is for the Founder, the Co-Founder, and anybody with the Config permission.");
  }

  const preview = previewFarmBulk(guildId, taskIds, action);
  if (!preview.ok) return preview;

  const lines: string[] = [];
  let skipped = 0;

  for (const row of preview.value.rows) {
    if (!row.applies) {
      skipped += 1;
      continue;
    }
    store.updateFarmTask(row.task.id, patchFor(action));
    lines.push(`✅ #${row.task.id} ${row.task.title} — ${row.change}`);
  }

  logAction(client, {
    guildId,
    actorId,
    action: "farmtask.bulk",
    summary: `${describeFarmBulk(action)} — ${lines.length} job${lines.length === 1 ? "" : "s"} changed in one go`,
    level: "important",
    target: `${lines.length} job${lines.length === 1 ? "" : "s"}`,
    details: [
      { name: "Changed", value: String(lines.length) },
      ...(skipped ? [{ name: "Already so", value: String(skipped) }] : []),
      { name: "Which", value: lines.join("\n").slice(0, 1000) || "None" },
    ],
  });

  const shown = lines.slice(0, 30);
  return ok(lines.length, [
    `**${describeFarmBulk(action)}** — ${lines.length} changed${skipped ? `, ${skipped} already so` : ""}.`,
    ...shown,
    ...(lines.length > shown.length ? [`…and ${lines.length - shown.length} more, in the audit log.`] : []),
  ]);
}

function patchFor(action: FarmBulkAction): Parameters<typeof store.updateFarmTask>[1] {
  switch (action.kind) {
    case "pause":
      return { enabled: 0 };
    case "urgency":
      return { urgency: action.urgency };
    case "category":
      return { category: action.category };
    case "cooldown":
      return { cooldownMinutes: action.minutes };
    case "weight":
      return { weight: action.weight };
    case "claimable":
      return { claimable: action.claimable ? 1 : 0 };
    case "trigger":
      return action.mode === "manual"
        ? { trigger: "manual" }
        : { trigger: "chance", chancePercent: action.chancePercent! };
  }
}
