import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import {
  agencyRoleIdsFor,
  audienceRoleIds,
  buildTaskComponents,
  buildTaskEmbed,
  candidatesFor,
  describeSeason,
  describeTrigger,
  isDormant,
  publishTask,
  refreshTaskPost,
} from "../farmTasks.js";
import { chooseAssignee } from "../farmTaskSweep.js";
import {
  ALL_WEEKDAYS,
  FARM_TASK_TRIGGER_META,
  FARM_TASK_URGENCY_META,
  isFarmTaskAssignment,
  isFarmTaskTrigger,
  isFarmTaskUrgency,
  parseMinuteOfDay,
  parseSeasonBound,
  SEASON_PRESETS,
  formatSeasonBound,
  matchSeasonPreset,
  type SeasonRange,
  triggerUses,
  type FarmTaskRow,
  type FarmTaskRunRow,
} from "../types.js";
import { fail, ok, type OpResult } from "./types.js";
import { proofHowTo } from "./farmPay.js";
import { formatMoney } from "../treasury.js";
import { dropMessage } from "./discordCleanup.js";
import { rolesForAgency } from "../agencies.js";
import { mayMassEdit } from "../permissions.js";

/**
 * Farm jobs: the catalogue, and raising one.
 *
 * Validation lives here rather than in either surface, because a job set up
 * from the dashboard and one set up from Discord have to behave identically —
 * the sweep can't tell them apart, and a job with a nonsense window would sit
 * there never firing with nothing to say why.
 */

/** What both surfaces hand in. Everything but title and body is optional. */
export interface TaskInput {
  title: string;
  body: string;
  location?: string | null;
  category?: string | null;
  urgency?: string;
  positions?: string[];
  agencies?: string[];
  assignment?: string;
  trigger?: string;
  chancePercent?: string | number | null;
  dailyAt?: string | null;
  monthDay?: string | number | null;
  intervalMinutes?: string | number | null;
  activeFrom?: string | null;
  activeUntil?: string | null;
  weekdays?: number[];
  /** Keys from `SEASON_PRESETS`, plus `custom` to use the dates below. */
  seasons?: string[];
  seasonFrom?: string | null;
  seasonUntil?: string | null;
  cooldownMinutes?: string | number | null;
  weight?: string | number | null;
  claimable?: boolean;
  /** Whole dollars, paid once proof is approved. Left out, a job keeps what it pays. */
  pay?: string | number | null;
  enabled?: boolean;
}

type Parsed = Omit<store.FarmTaskInput, "guildId" | "createdBy">;

/** Reads a number that may arrive as a string from a form. */
function readNumber(
  value: string | number | null | undefined,
  fallback: number,
  bounds: { min: number; max: number },
  label: string,
): number | string {
  if (value === null || value === undefined || value === "") return fallback;

  const parsed = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isInteger(parsed)) return `${label} has to be a whole number.`;
  if (parsed < bounds.min || parsed > bounds.max) {
    return `${label} has to be between ${bounds.min} and ${bounds.max}.`;
  }
  return parsed;
}

/**
 * Turns whatever a surface collected into a row, or says what's wrong with it.
 *
 * Trigger-specific fields are only demanded when that trigger is chosen, so
 * switching a job from `daily` to `chance` doesn't require clearing a time
 * that has stopped mattering.
 */
export function parseTask(input: TaskInput): OpResult<Parsed> {
  const title = input.title.trim();
  if (!title) return fail("It'll need a title.");
  if (title.length > 120) return fail("That title is too long for a heading.");

  const body = input.body.trim();
  if (!body) return fail("Say what the job actually is.");
  if (body.length > 3000) return fail("That's longer than a job card can hold.");

  // A form hands back an empty string for a field that wasn't on it, which is
  // "not given" rather than "given as nothing". Only a value that is actually
  // present and unrecognised is an error worth reporting.
  const urgency = input.urgency?.trim() || "routine";
  if (!isFarmTaskUrgency(urgency)) return fail("Unknown urgency.");

  const assignment = input.assignment?.trim() || "anyone";
  if (!isFarmTaskAssignment(assignment)) return fail("Unknown assignment.");

  const trigger = input.trigger?.trim() || "chance";
  if (!isFarmTaskTrigger(trigger)) return fail("Unknown trigger.");

  const chancePercent = readNumber(input.chancePercent, 15, { min: 1, max: 100 }, "The chance");
  if (typeof chancePercent === "string") return fail(chancePercent);

  const cooldownMinutes = readNumber(
    input.cooldownMinutes,
    720,
    { min: 0, max: 20160 },
    "The cooldown",
  );
  if (typeof cooldownMinutes === "string") return fail(cooldownMinutes);

  const weight = readNumber(input.weight, 1, { min: 1, max: 100 }, "The weight");
  if (typeof weight === "string") return fail(weight);

  // Every trigger-specific field is only demanded when that trigger is chosen,
  // so switching a job from weekly to by-chance doesn't require clearing a time
  // that has stopped mattering.
  let dailyMinute: number | null = null;
  if (triggerUses(trigger, "time")) {
    if (!input.dailyAt?.trim()) {
      return fail("A job on a schedule needs a time, as `HH:MM` in UTC.");
    }
    dailyMinute = parseMinuteOfDay(input.dailyAt);
    if (dailyMinute === null) return fail("Times go in as `HH:MM`, in UTC.");
  }

  let monthDay: number | null = null;
  if (triggerUses(trigger, "monthDay")) {
    // Capped at 28 so every month has the day. A job set for the 31st would
    // silently skip February, April, June, September and November.
    const parsed = readNumber(input.monthDay, 0, { min: 1, max: 28 }, "The day of the month");
    if (typeof parsed === "string") return fail(parsed);
    if (parsed === 0) {
      return fail("A monthly job needs a day of the month, 1 to 28.");
    }
    monthDay = parsed;
  }

  let intervalMinutes: number | null = null;
  if (triggerUses(trigger, "interval")) {
    const parsed = readNumber(
      input.intervalMinutes,
      0,
      { min: 15, max: 20160 },
      "The interval",
    );
    if (typeof parsed === "string") return fail(parsed);
    if (parsed === 0) return fail("A job on a cycle needs one, in minutes.");
    intervalMinutes = parsed;
  }

  const activeFrom = input.activeFrom?.trim()
    ? parseMinuteOfDay(input.activeFrom)
    : 0;
  if (activeFrom === null) return fail("The window start goes in as `HH:MM`.");

  const activeUntil = input.activeUntil?.trim()
    ? parseMinuteOfDay(input.activeUntil)
    : 0;
  if (activeUntil === null) return fail("The window end goes in as `HH:MM`.");

  const chosenDays = (input.weekdays ?? ALL_WEEKDAYS).filter(
    (day) => Number.isInteger(day) && day >= 0 && day <= 6,
  );

  // Only demanded of the triggers that read it. A monthly job has no use for
  // weekdays, and refusing to save one for want of them would be a rule
  // invented out of nothing.
  if (chosenDays.length === 0 && triggerUses(trigger, "weekdays")) {
    return fail(
      trigger === "weekly"
        ? "A weekly job needs at least one day to happen on."
        : "Leave at least one day it can come up on.",
    );
  }

  const weekdays = chosenDays.length > 0 ? chosenDays : ALL_WEEKDAYS;

  const seasons = parseSeasons(input);
  if (!seasons.ok) return seasons;

  // Only when it was given: an edit that doesn't mention pay mustn't zero it.
  let pay: number | undefined;
  if (input.pay !== undefined) {
    const read = readNumber(input.pay, 0, { min: 0, max: 1_000_000 }, "Pay");
    if (typeof read === "string") return fail(read);
    pay = read;
  }

  return ok({
    title,
    body,
    location: input.location?.trim() || null,
    category: input.category?.trim() || null,
    urgency,
    positions: (input.positions ?? []).map((p) => p.trim()).filter(Boolean),
    agencies: (input.agencies ?? []).map((a) => a.trim()).filter(Boolean),
    assignment,
    trigger,
    chancePercent,
    dailyMinute,
    monthDay,
    intervalMinutes,
    activeFrom,
    activeUntil,
    weekdays: [...new Set(weekdays)].sort((a, b) => a - b),
    seasons: seasons.value,
    cooldownMinutes,
    weight,
    claimable: input.claimable === false ? 0 : 1,
    ...(pay !== undefined ? { pay } : {}),
    enabled: input.enabled === false ? 0 : 1,
  });
}

/**
 * Reads the times of year a job applies.
 *
 * Several may be picked at once, because plenty of jobs run across more than
 * one stretch: pruning is spring *and* summer. Each named season contributes
 * its range and a custom pair contributes another, so nothing downstream has
 * to know the names and an empty list simply means all year.
 *
 * A range running backwards (December to February) is a wrap around the year
 * end, not a mistake, so it is left exactly as given.
 */
function parseSeasons(input: TaskInput): OpResult<SeasonRange[]> {
  const chosen = (input.seasons ?? [])
    .map((name) => name.trim())
    .filter(Boolean);

  const ranges: SeasonRange[] = [];

  for (const name of chosen) {
    if (name === "all" || name === "custom") continue;

    const preset = SEASON_PRESETS[name];
    if (!preset) return fail(`\`${name}\` isn't a season I know.`);

    ranges.push({ from: preset.from, until: preset.until });
  }

  const wantsCustom = chosen.includes("custom");
  const from = input.seasonFrom?.trim()
    ? parseSeasonBound(input.seasonFrom)
    : null;
  const until = input.seasonUntil?.trim()
    ? parseSeasonBound(input.seasonUntil)
    : null;

  // Dates left in the boxes only count when the custom range is actually
  // ticked, so unticking it is enough to drop them.
  if (wantsCustom) {
    if (from === null || until === null) {
      return fail(
        "A custom range needs both dates, as `DD/MMM` — `20/AUG` to `31/OCT` covers the harvest. Month first, `08/20`, works too.",
      );
    }
    ranges.push({ from, until });
  }

  // Two ticks of the same season would double a job's odds of nothing and
  // read oddly in the list.
  const seen = new Set<string>();
  return ok(
    ranges.filter((range) => {
      const key = `${range.from}-${range.until}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  );
}

export async function createTask(
  client: Client,
  actorId: string,
  guildId: string,
  input: TaskInput,
): Promise<OpResult<FarmTaskRow>> {
  const parsed = parseTask(input);
  if (!parsed.ok) return parsed;

  const task = store.createFarmTask({
    ...parsed.value,
    guildId,
    createdBy: actorId,
  });

  logAction(client, {
    guildId,
    actorId,
    action: "farmtask.create",
    summary: `Added the job "${task.title}"`,
    level: "important",
    target: `Job template #${task.id}`,
    details: [{ name: "Comes up", value: describeTrigger(task) }],
  });

  return ok(task, [
    `**${task.title}** added as job \`#${task.id}\`, ${describeTrigger(task)}.`,
    ...warnings(guildId, task),
  ]);
}

export async function updateTask(
  client: Client,
  actorId: string,
  task: FarmTaskRow,
  input: TaskInput,
): Promise<OpResult<FarmTaskRow>> {
  const parsed = parseTask(input);
  if (!parsed.ok) return parsed;

  const updated = store.updateFarmTask(task.id, parsed.value)!;

  logAction(client, {
    guildId: task.guildId,
    actorId,
    action: "farmtask.update",
    summary: `Changed the job "${updated.title}"`,
    level: "important",
    target: `Job template #${task.id}`,
    details: [{ name: "Comes up", value: describeTrigger(updated) }],
  });

  return ok(updated, [
    `**${updated.title}** saved, ${describeTrigger(updated)}.`,
    ...warnings(task.guildId, updated),
  ]);
}

export async function setEnabled(
  client: Client,
  actorId: string,
  task: FarmTaskRow,
  enabled: boolean,
): Promise<OpResult<FarmTaskRow>> {
  const updated = store.updateFarmTask(task.id, { enabled: enabled ? 1 : 0 })!;

  logAction(client, {
    guildId: task.guildId,
    actorId,
    action: enabled ? "farmtask.enable" : "farmtask.disable",
    summary: `${enabled ? "Resumed" : "Paused"} the job "${task.title}"`,
    level: "minor",
    target: `Job template #${task.id}`,
  });

  return ok(updated, [
    enabled
      ? `**${task.title}** can come up again, ${describeTrigger(updated)}.`
      : `**${task.title}** paused. It won't come up until it's resumed.`,
  ]);
}

// ---------------------------------------------------------------------------
// The whole catalogue at once
// ---------------------------------------------------------------------------

/**
 * What every job can be set to in one go.
 *
 * Three, not six. This is the switch for "the farm is quiet this month" or
 * "let's have things coming up again", and a bulk control offering every
 * trigger would be a way to wipe out a carefully built schedule with one
 * click. Anything finer than these three is a decision per job, which is what
 * the job's own page is for.
 */
export type BulkTrigger = "manual" | "chance" | "off";

export const BULK_TRIGGERS: BulkTrigger[] = ["chance", "manual", "off"];

export const BULK_TRIGGER_META: Record<
  BulkTrigger,
  { label: string; summary: string }
> = {
  chance: {
    label: "By chance",
    summary: "Every job may come up on its own, at the chance you set",
  },
  manual: {
    label: "Only when called",
    summary: "Nothing comes up on its own — you call jobs out by hand",
  },
  off: {
    label: "Off",
    summary: "Every job paused, keeping how it was set up",
  },
};

export function isBulkTrigger(value: string): value is BulkTrigger {
  return (BULK_TRIGGERS as string[]).includes(value);
}

/**
 * Sets every job in the catalogue at once.
 *
 * Manual and chance also switch the jobs back on, because the three read as
 * three positions of one switch — off, only when called, by chance — and
 * setting forty paused jobs to "by chance" and having nothing happen is not
 * what anybody pressing that meant. Off leaves the trigger alone, so switching
 * back on later restores what each job was set to rather than flattening the
 * catalogue.
 *
 * The chance is demanded rather than defaulted. A bulk change is exactly where
 * a quietly assumed 15% would go unnoticed across every job on the farm.
 */
export async function setAllTriggers(
  client: Client,
  actorId: string,
  guildId: string,
  input: { mode: string; chancePercent?: string | number | null },
): Promise<OpResult<number>> {
  const mode = input.mode?.trim() ?? "";
  if (!isBulkTrigger(mode)) return fail("Pick what the jobs should do.");

  const tasks = store.getFarmTasks(guildId, 1000);
  if (tasks.length === 0) return fail("There are no jobs to change.");

  let chancePercent: number | null = null;
  if (mode === "chance") {
    const raw = input.chancePercent;
    if (raw === null || raw === undefined || String(raw).trim() === "") {
      return fail("Say what the chance should be, between 1 and 100.");
    }
    const parsed = readNumber(raw, 15, { min: 1, max: 100 }, "The chance");
    if (typeof parsed === "string") return fail(parsed);
    chancePercent = parsed;
  }

  /*
   * Counted from the rows as they stand, before the write. SQLite reports a
   * row as changed when it is written with the value it already had, so the
   * only honest way to say how many actually moved is to look first.
   */
  const already = tasks.filter((task) => {
    if (mode === "off") return task.enabled === 0;
    if (mode === "manual") return task.enabled === 1 && task.trigger === "manual";
    return (
      task.enabled === 1 &&
      task.trigger === "chance" &&
      task.chancePercent === chancePercent
    );
  }).length;

  store.updateFarmTasksForGuild(
    guildId,
    mode === "off"
      ? { enabled: 0 }
      : mode === "manual"
        ? { enabled: 1, trigger: "manual" }
        : { enabled: 1, trigger: "chance", chancePercent: chancePercent! },
  );

  const moved = tasks.length - already;
  const description =
    mode === "off"
      ? "paused"
      : mode === "manual"
        ? "set to only come up when called"
        : `set to come up by chance, ${chancePercent}% an hour each`;

  logAction(client, {
    guildId,
    actorId,
    action: "farmtask.bulk",
    summary: `Set every farm job — ${description}`,
    level: "important",
    target: `${tasks.length} job${tasks.length === 1 ? "" : "s"}`,
    danger: true,
    details: [{ name: "Jobs changed", value: `${moved} of ${tasks.length}` }],
  });

  const notes = [
    `**${tasks.length} job${tasks.length === 1 ? "" : "s"}** ${description}.`,
  ];
  if (already > 0) {
    notes.push(
      `${already} ${already === 1 ? "was" : "were"} already, so ${moved === 0 ? "nothing" : `${moved}`} actually changed.`,
    );
  }
  if (mode !== "off") {
    notes.push("Any that were paused have been switched back on.");
  }

  const config = store.getConfig(guildId);
  if (mode === "chance" && config.farmTaskEnabled !== 1) {
    notes.push(
      "The caller is switched off, so nothing will come up on its own until it's turned on in the settings.",
    );
  }
  if (mode !== "off" && !config.farmTaskChannelId) {
    notes.push("No jobs channel is set, so there's nowhere to call them out.");
  }

  return ok(moved, notes);
}

export async function removeTask(
  client: Client,
  actorId: string,
  task: FarmTaskRow,
): Promise<OpResult<FarmTaskRow>> {
  store.deleteFarmTask(task.id);

  logAction(client, {
    guildId: task.guildId,
    actorId,
    action: "farmtask.delete",
    summary: `Removed the job "${task.title}"`,
    level: "important",
    target: `Job template #${task.id}`,
  });

  return ok(task, [
    `**${task.title}** removed. Jobs already called out stay where they are.`,
  ]);
}

/**
 * Calls a job out now, whatever its trigger says.
 *
 * Deliberately ignores the window, the cooldown and the daily cap: somebody
 * asked for this one, and second-guessing them would be the wrong call. It
 * does update `lastFiredAt`, so a random job won't come up again immediately
 * on its own.
 */
export async function fireTask(
  client: Client,
  actorId: string,
  task: FarmTaskRow,
): Promise<OpResult<FarmTaskRunRow>> {
  const config = store.getConfig(task.guildId);
  if (!config.farmTaskChannelId) {
    return fail(
      "There's nowhere to call it out. Set a jobs channel in the settings first.",
    );
  }

  const run = await publishTask(client, task, {
    reason: "manual",
    assignedTo: chooseAssignee(task.guildId, task, Math.random),
  });

  if (!run.messageId) {
    return fail(
      "I couldn't post to the jobs channel. Check I can see it and send messages there.",
    );
  }

  logAction(client, {
    guildId: task.guildId,
    actorId,
    action: "farmtask.fire",
    summary: `Called out "${task.title}" by hand`,
    level: "minor",
    target: `Job #${run.id}`,
    ...(run.assignedTo ? { targetUserId: run.assignedTo } : {}),
  });

  return ok(run, [
    `**${task.title}** called out in <#${config.farmTaskChannelId}>.`,
    ...(run.assignedTo ? [`Asked of <@${run.assignedTo}>.`] : []),
  ]);
}

/** Somebody takes a job on. */
export async function claimRun(
  client: Client,
  actorId: string,
  run: FarmTaskRunRow,
): Promise<OpResult<FarmTaskRunRow>> {
  if (run.doneAt) return fail("That one's already been seen to.");
  if (run.claimedBy && run.claimedBy !== actorId) {
    return fail(`<@${run.claimedBy}> picked that one up already.`);
  }
  if (run.claimedBy === actorId) return fail("You've already got that one.");

  const task = store.getFarmTask(run.taskId);
  if (!task) return fail("That job's template has been removed.");

  const updated = store.updateFarmTaskRun(run.id, {
    claimedBy: actorId,
    claimedAt: Date.now(),
  })!;

  await refreshTaskPost(client, task, updated);

  logAction(client, {
    guildId: run.guildId,
    actorId,
    action: "farmtask.claim",
    summary: `Took on "${task.title}"`,
    level: "minor",
    target: `Job #${run.id}`,
  });

  return ok(updated, [`You've got **${task.title}**. Have at it.`]);
}

/**
 * What a rebuild of the live posts did.
 *
 * Counted rather than listed: a server that has been running a while has
 * dozens of these, and a wall of job titles is not the answer to "did it
 * work?".
 */
export interface RestoredPosts {
  /** Jobs still on the board when this ran. */
  considered: number;
  /** Posts redrawn, and so now carrying every button they should. */
  redrawn: number;
  /** Posts nobody can reach any more: deleted, or in a channel we've lost. */
  unreachable: number;
  /** How many of the redrawn ones nobody has picked up. */
  unclaimed: number;
}

/**
 * Puts the current buttons back on jobs that were posted before they existed.
 *
 * **Make a shift of it** was added to the job card after a good many jobs had
 * already gone out, and a Discord message keeps whatever components it was
 * posted with: it is only redrawn when something about the run changes. So
 * every job raised before that day sits on the board with no way to turn it
 * into a shift, which is precisely the pile somebody would want to work
 * through — the ones nobody has picked up.
 *
 * This redraws the card for every job still live, from the same code that
 * draws a fresh one, so they come out identical to one posted today. Nothing
 * about the job itself changes: no claim, no completion, no new post, and a
 * job already carrying the button is simply redrawn the same.
 *
 * It cannot go further than that. Actually *making* the shift needs a time,
 * and only a person knows when the crew can be there — the button opens a form
 * asking for exactly that, and guessing on their behalf would put shifts on
 * the board that nobody agreed to.
 */
export async function restoreRunButtons(
  client: Client,
  actorId: string,
  guildId: string,
): Promise<OpResult<RestoredPosts>> {
  const runs = store.getLiveFarmTaskRuns(guildId);

  if (runs.length === 0) {
    return fail(
      "There are no jobs on the board to put right — every one that went out has been marked done, or none has been raised yet.",
    );
  }

  const result: RestoredPosts = {
    considered: runs.length,
    redrawn: 0,
    unreachable: 0,
    unclaimed: 0,
  };

  for (const run of runs) {
    // Removing a job takes its runs with it through ON DELETE CASCADE, so a
    // run with no template behind it should not exist. Counted with the
    // unreachable rather than given a category of its own: there is nothing
    // to draw either way, and a line in the reply for a case that cannot
    // happen is a line that has to be explained.
    const task = store.getFarmTask(run.taskId);

    // One at a time, and each failure kept to itself: a channel somebody
    // deleted should cost that job's card, not the rest of the sweep.
    const redrawn = task ? await redrawPost(client, task, run) : false;

    if (redrawn) {
      result.redrawn += 1;
      if (!run.claimedBy) result.unclaimed += 1;
    } else {
      result.unreachable += 1;
    }
  }

  logAction(client, {
    guildId,
    actorId,
    action: "farmtask.restore",
    summary: `Put the current buttons back on ${result.redrawn} farm ${result.redrawn === 1 ? "job" : "jobs"}`,
    level: "important",
    details: [
      { name: "Still on the board", value: `${result.considered}` },
      { name: "Redrawn", value: `${result.redrawn}` },
      { name: "Nobody has taken", value: `${result.unclaimed}` },
      ...(result.unreachable > 0
        ? [{ name: "Out of reach", value: `${result.unreachable}` }]
        : []),
    ],
  });

  const notes = [
    `Redrew **${result.redrawn}** of ${result.considered} ${result.considered === 1 ? "job" : "jobs"} still on the board. They all carry **Make a shift of it** now.`,
  ];

  if (result.unclaimed > 0) {
    notes.push(
      `**${result.unclaimed}** of them nobody has picked up, which is the pile worth a look.`,
    );
  }
  if (result.unreachable > 0) {
    notes.push(
      `${result.unreachable} couldn't be reached — the message or its channel has gone. Nothing to be done about those.`,
    );
  }

  return ok(result, notes);
}

/**
 * Redraws one card, and says whether it could.
 *
 * `refreshTaskPost` is deliberately silent about failure — everywhere else it
 * is called, a message somebody deleted is not worth mentioning — but a sweep
 * has to be able to report what it could not do.
 */
async function redrawPost(
  client: Client,
  task: FarmTaskRow,
  run: FarmTaskRunRow,
): Promise<boolean> {
  if (!run.channelId || !run.messageId) return false;

  try {
    const channel = await client.channels.fetch(run.channelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return false;

    const message = await channel.messages.fetch(run.messageId);
    await message.edit({
      embeds: [buildTaskEmbed(task, run)],
      components: buildTaskComponents(task, run),
    });
    return true;
  } catch {
    return false;
  }
}

/** How far back the clearing can be set to reach, as the form offers it. */
export const CLEAR_AGES: { hours: number; label: string }[] = [
  { hours: 6, label: "6 hours" },
  { hours: 24, label: "a day" },
  { hours: 72, label: "3 days" },
  { hours: 168, label: "a week" },
];

/**
 * Clears away jobs nobody took: called out longer ago than `olderThanHours`,
 * never picked up, never done. Each one's post comes down from the jobs
 * channel, and it stays on record, marked cleared, so the history still says
 * what went unanswered.
 *
 * Taken jobs are left alone, however old: somebody has their name on those.
 */
export async function clearUntakenRuns(
  client: Client,
  actorId: string,
  guildId: string,
  olderThanHours: number,
): Promise<OpResult<{ cleared: number }>> {
  const age = CLEAR_AGES.find((choice) => choice.hours === olderThanHours);
  if (!age) return fail("Pick how old a job has to be.");

  const runs = store.getUntakenFarmTaskRuns(guildId, Date.now() - olderThanHours * 3_600_000);
  if (runs.length === 0) {
    return fail(`Nothing to clear: every job on the board from before ${age.label} ago has been taken or done.`);
  }

  let cleared = 0;
  let unreachable = 0;
  const now = Date.now();
  for (const run of runs) {
    // Marked first: once it's off the board a press on a post that wouldn't
    // come down is turned away, rather than claiming a job nobody can see.
    if (!store.clearFarmTaskRun(run.id, now)) continue;
    cleared += 1;
    if (run.messageId && !(await dropMessage(client, run.channelId, run.messageId))) unreachable += 1;
  }

  logAction(client, {
    guildId,
    actorId,
    action: "farmtask.clear",
    summary: `Cleared ${cleared} farm ${cleared === 1 ? "job" : "jobs"} nobody took`,
    level: "important",
    details: [
      { name: "Older than", value: age.label },
      ...(unreachable > 0 ? [{ name: "Posts out of reach", value: `${unreachable}` }] : []),
    ],
  });

  const notes = [
    `🧹 Cleared **${cleared}** ${cleared === 1 ? "job" : "jobs"} nobody took, from before ${age.label} ago. ${cleared === 1 ? "Its post has" : "Their posts have"} come down from the jobs channel.`,
  ];
  if (unreachable > 0) {
    notes.push(
      `*${unreachable} ${unreachable === 1 ? "post" : "posts"} couldn't be reached (already deleted, or the channel's gone), so ${unreachable === 1 ? "it's" : "they're"} off the board here but may still be in Discord.*`,
    );
  }
  notes.push("They stay in **Called out lately**, marked cleared.");
  return ok({ cleared }, notes);
}

/** Handing it back, before it's done. */
export async function dropRun(
  client: Client,
  actorId: string,
  run: FarmTaskRunRow,
): Promise<OpResult<FarmTaskRunRow>> {
  if (run.doneAt) return fail("That one's already been seen to.");
  if (run.claimedBy !== actorId) {
    return fail("You can only put back a job you picked up.");
  }

  const task = store.getFarmTask(run.taskId);
  if (!task) return fail("That job's template has been removed.");

  const updated = store.updateFarmTaskRun(run.id, {
    claimedBy: null,
    claimedAt: null,
  })!;

  await refreshTaskPost(client, task, updated);

  return ok(updated, [`Put back. **${task.title}** is going again.`]);
}

/** Marking it seen to. */
export async function completeRun(
  client: Client,
  actorId: string,
  run: FarmTaskRunRow,
): Promise<OpResult<FarmTaskRunRow>> {
  if (run.doneAt) return fail("That one's already been marked done.");

  const task = store.getFarmTask(run.taskId);
  if (!task) return fail("That job's template has been removed.");

  // A paid job is finished by sending proof, so it can be paid.
  if (task.pay > 0) {
    if (run.claimedBy && run.claimedBy !== actorId) return fail(`That job is <@${run.claimedBy}>'s.`);
    return fail(`**${task.title}** pays **${formatMoney(task.pay)}**. ${proofHowTo(run.id)}`);
  }

  // Whoever finishes it gets the credit, even if somebody else claimed it and
  // wandered off. The point is that the work happened.
  const updated = store.updateFarmTaskRun(run.id, {
    claimedBy: run.claimedBy ?? actorId,
    claimedAt: run.claimedAt ?? Date.now(),
    doneAt: Date.now(),
  })!;

  await refreshTaskPost(client, task, updated);

  logAction(client, {
    guildId: run.guildId,
    actorId,
    action: "farmtask.done",
    summary: `Saw to "${task.title}"`,
    level: "minor",
    target: `Job #${run.id}`,
  });

  return ok(updated, [`**${task.title}** marked done. Nice one.`]);
}

/**
 * Things that are set up but won't work, said plainly at the point of saving.
 *
 * None of these are errors — a job with nobody to ping still posts, it just
 * won't reach anyone — so they're notes rather than refusals.
 */
/** "SANFIRE", or "SANFIRE and LSFD", or "A, B and C". */
function listAgencies(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`;
}

function warnings(guildId: string, task: FarmTaskRow): string[] {
  const config = store.getConfig(guildId);
  const notes: string[] = [];

  // Not a problem, but the most confusing thing a seasonal job can do is sit
  // silent for months while looking perfectly well set up.
  if (isDormant(task)) {
    notes.push(
      `Out of season, so it stays quiet until ${describeSeason(task)} comes round.`,
    );
  }

  if (config.farmTaskEnabled !== 1 && task.trigger !== "manual") {
    notes.push(
      "The caller is switched off, so this won't come up on its own yet.",
    );
  }

  if (!config.farmTaskChannelId) {
    notes.push("No jobs channel is set, so there's nowhere to call it out.");
  }

  /*
   * Only worth saying when the job really would reach nobody. A job that names
   * an agency pings that agency whether or not the opt-in role exists, so the
   * warning would be wrong on exactly the jobs most likely to carry one.
   */
  if (
    audienceRoleIds(config).length === 0 &&
    agencyRoleIdsFor(config, task).length === 0
  ) {
    notes.push(
      task.agencies.length > 0
        ? `Nobody will be pinged: no job-pings role is set, and ${listAgencies(task.agencies)} ${task.agencies.length === 1 ? "has" : "have"} no roles configured to call on.`
        : "Nobody will be pinged: no job-pings role is set, so the opt-in button has nothing to hand out.",
    );
  } else if (task.agencies.length > 0) {
    const unreachable = task.agencies.filter(
      (name) => rolesForAgency(config, name).length === 0,
    );

    if (unreachable.length > 0) {
      notes.push(
        `${listAgencies(unreachable)} won't be pinged: no roles are configured for ${unreachable.length === 1 ? "it" : "them"}. Set them with \`/appconfig agencies\`.`,
      );
    }
  }

  if (task.assignment === "random" && candidatesFor(guildId, task).length === 0) {
    notes.push(
      "Nobody on the roster matches it, so it'll go to the group instead of to one person.",
    );
  }

  return notes;
}

// ---------------------------------------------------------------------------
// The sheet: many jobs edited at once, a row each
// ---------------------------------------------------------------------------

/** `14:05`, from minutes past midnight. The end of the day reads as midnight. */
export function minuteToClock(minutes: number): string {
  const day = minutes >= 1440 ? 0 : minutes;
  const hours = Math.floor(day / 60);
  return `${String(hours).padStart(2, "0")}:${String(day % 60).padStart(2, "0")}`;
}

/** A job's seasons as the form takes them: named ones, and one custom pair. */
export function seasonInputFrom(seasons: SeasonRange[]): Partial<TaskInput> {
  const names: string[] = [];
  let custom: SeasonRange | null = null;
  for (const range of seasons) {
    const preset = matchSeasonPreset(range);
    if (preset) names.push(preset);
    else custom ??= range;
  }
  if (custom) names.push("custom");
  return {
    seasons: names,
    seasonFrom: custom ? formatSeasonBound(custom.from) : null,
    seasonUntil: custom ? formatSeasonBound(custom.until) : null,
  };
}

/** A job as it stands, written back out as input, so a change to part of it keeps the rest. */
export function inputFromTask(task: FarmTaskRow): TaskInput {
  return {
    title: task.title,
    body: task.body,
    location: task.location,
    category: task.category,
    urgency: task.urgency,
    positions: task.positions,
    agencies: task.agencies,
    assignment: task.assignment,
    trigger: task.trigger,
    chancePercent: task.chancePercent,
    dailyAt: task.dailyMinute === null ? null : minuteToClock(task.dailyMinute),
    monthDay: task.monthDay,
    intervalMinutes: task.intervalMinutes,
    activeFrom: minuteToClock(task.activeFrom),
    // A window running to the end of the day is the same as no window: 00:00 to 00:00.
    activeUntil: minuteToClock(task.activeUntil >= 1440 ? task.activeFrom : task.activeUntil),
    weekdays: task.weekdays,
    ...seasonInputFrom(task.seasons),
    cooldownMinutes: task.cooldownMinutes,
    weight: task.weight,
    claimable: task.claimable === 1,
    pay: task.pay,
    enabled: task.enabled === 1,
  };
}

/** One row of the sheet, as typed. */
export interface SheetRow {
  id: number;
  /** The job's `updatedAt` when the sheet was opened, so a change made elsewhere since isn't trodden on. */
  rev: number;
  title: string;
  category: string;
  location: string;
  urgency: string;
  pay: string;
  trigger: string;
  chance: string;
  at: string;
  every: string;
  cooldown: string;
  weight: string;
  claimable: boolean;
  enabled: boolean;
}

/** A sheet column, as the fill tool names it, and the cell it fills. */
const FILL_COLUMNS = {
  area: { field: "category", label: "Area" },
  where: { field: "location", label: "Where" },
  urgency: { field: "urgency", label: "Urgency" },
  pay: { field: "pay", label: "Pays" },
  trigger: { field: "trigger", label: "Comes up" },
  chance: { field: "chance", label: "Chance %" },
  at: { field: "at", label: "At (UTC)" },
  every: { field: "every", label: "Every (min)" },
  cooldown: { field: "cooldown", label: "Cooldown (min)" },
  weight: { field: "weight", label: "Weight" },
  takeable: { field: "claimable", label: "Takeable" },
  live: { field: "enabled", label: "Live" },
} as const satisfies Record<string, { field: keyof SheetRow; label: string }>;

export type FillColumn = keyof typeof FILL_COLUMNS;

export function isFillColumn(value: string): value is FillColumn {
  return Object.hasOwn(FILL_COLUMNS, value);
}

const YES = ["1", "yes", "y", "on", "true", "ticked"];
const NO = ["0", "no", "n", "off", "false", "unticked", ""];

/**
 * One value into the same column of every ticked row, as typed: nothing is
 * saved, so the sheet comes back with those cells marked changed, to look
 * over and save with everything else. Text goes in as it is (Save checks it,
 * as it checks anything typed); a pick or a tick has to be one it can be.
 */
export function fillSheetColumn(
  rows: SheetRow[],
  picked: number[],
  columnRaw: string,
  raw: string,
): OpResult<{ rows: SheetRow[]; filled: number; label: string }> {
  if (!isFillColumn(columnRaw)) return fail("Pick the column to fill.");
  const ticked = new Set(picked);
  const targets = rows.filter((row) => ticked.has(row.id));
  if (targets.length === 0) return fail("Tick the rows to fill first, in the box beside each job's name.");
  const { field, label } = FILL_COLUMNS[columnRaw];
  const typed = raw.trim();
  let value: string | boolean = typed;

  if (field === "urgency" || field === "trigger") {
    const meta: Record<string, { label: string }> = field === "urgency" ? FARM_TASK_URGENCY_META : FARM_TASK_TRIGGER_META;
    const key = Object.keys(meta).find(
      (option) => option === typed.toLowerCase() || meta[option]!.label.toLowerCase() === typed.toLowerCase(),
    );
    if (!key) {
      return fail(`${label} has to be one of: ${Object.values(meta).map((option) => option.label).join(", ")}.`);
    }
    value = key;
  } else if (field === "claimable" || field === "enabled") {
    const word = typed.toLowerCase();
    if (YES.includes(word)) value = true;
    else if (NO.includes(word)) value = false;
    else return fail(`${label} is yes or no.`);
  }

  const filled = rows.map((row) => (ticked.has(row.id) ? { ...row, [field]: value } : row));
  return ok({ rows: filled, filled: targets.length, label }, [
    `Filled ${label} for ${targets.length === 1 ? "1 row" : `${targets.length} rows`}. Nothing is saved until you press Save.`,
  ]);
}

/** The fields the sheet edits, to tell whether a row changed. */
const SHEET_FIELDS = [
  "title",
  "category",
  "location",
  "urgency",
  "pay",
  "trigger",
  "chancePercent",
  "dailyMinute",
  "intervalMinutes",
  "cooldownMinutes",
  "weight",
  "claimable",
  "enabled",
] as const;

export type SheetResult =
  | { ok: true; saved: number; notes: string[] }
  | { ok: false; reason: string; rowErrors: Record<number, string> };

/**
 * Saves the sheet: every row that changed, checked by the same rules as the
 * job's own page. All or nothing: if any row is wrong, none is saved, and
 * each wrong row says why, so the sheet can come back as it was typed.
 */
export async function saveSheet(client: Client, actorId: string, guildId: string, rows: SheetRow[]): Promise<SheetResult> {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const actor = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  if (!actor || !mayMassEdit(actor, store.getConfig(guildId))) {
    return { ok: false, reason: "Editing jobs in a sheet is for the Founder, the Co-Founder, and anybody with the Config permission.", rowErrors: {} };
  }
  const rowErrors: Record<number, string> = {};
  const changes: { task: FarmTaskRow; patch: Parameters<typeof store.updateFarmTask>[1] }[] = [];
  for (const row of rows) {
    const task = store.getFarmTask(row.id);
    if (!task || task.guildId !== guildId) {
      rowErrors[row.id] = "That job has been deleted since the sheet was opened.";
      continue;
    }
    const parsed = parseTask({
      ...inputFromTask(task),
      title: row.title,
      category: row.category,
      location: row.location,
      urgency: row.urgency,
      pay: row.pay.replace(/[$,\s]/g, "") || "0",
      trigger: row.trigger,
      chancePercent: row.chance,
      dailyAt: row.at || (task.dailyMinute === null ? null : minuteToClock(task.dailyMinute)),
      intervalMinutes: row.every,
      cooldownMinutes: row.cooldown,
      weight: row.weight,
      claimable: row.claimable,
      enabled: row.enabled,
    });
    if (!parsed.ok) {
      rowErrors[row.id] = parsed.reason;
      continue;
    }
    const value = parsed.value as Record<string, unknown>;
    const current = task as unknown as Record<string, unknown>;
    const changed = SHEET_FIELDS.filter((field) => (value[field] ?? null) !== (current[field] ?? null));
    if (changed.length === 0) continue;
    if (task.updatedAt !== row.rev) {
      rowErrors[row.id] = "Somebody changed this job since you opened the sheet. Reload it to see their change.";
      continue;
    }
    changes.push({ task, patch: Object.fromEntries(changed.map((field) => [field, value[field]])) });
  }

  const wrong = Object.keys(rowErrors).length;
  if (wrong > 0) {
    return {
      ok: false,
      reason: `Nothing was saved: ${wrong === 1 ? "one row needs" : `${wrong} rows need`} another look.`,
      rowErrors,
    };
  }
  if (changes.length === 0) return { ok: true, saved: 0, notes: ["Nothing had changed."] };

  for (const change of changes) store.updateFarmTask(change.task.id, change.patch);
  if (client) {
    logAction(client, {
      guildId,
      actorId,
      action: "farmtask.sheet",
      summary: `Changed ${changes.length === 1 ? "a job" : `${changes.length} jobs`} in the sheet`,
      level: "important",
      details: [{ name: "Jobs", value: changes.map((change) => change.task.title).join(", ").slice(0, 1000) }],
    });
  }
  return { ok: true, saved: changes.length, notes: [`Saved ${changes.length === 1 ? "1 job" : `${changes.length} jobs`}.`] };
}
