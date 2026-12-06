import type { Client } from "discord.js";
import * as store from "./db/store.js";
import { logAction } from "./audit.js";
import {
  candidatesFor,
  intervalDue,
  offCooldown,
  perTickChance,
  publishTask,
  scheduledDue,
  startOfUtcDay,
  weightedPick,
  withinSeason,
  withinWindow,
} from "./farmTasks.js";
import {
  FARM_TASK_TRIGGER_META,
  type FarmTaskRow,
  type GuildConfig,
} from "./types.js";

/**
 * Deciding what needs doing around the farm.
 *
 * Runs on the same one-minute sweep as everything else. The shape of a tick is:
 * work out what is eligible, let the deliberate triggers through, then give the
 * random ones a single chance between them, so a quiet farm stays quiet and a
 * busy one doesn't turn into a wall of pings.
 */

/**
 * How often this sweep runs, in milliseconds.
 *
 * Passed in rather than restated, because the per-tick odds are derived from
 * it: a constant here that drifted from the real interval would quietly change
 * how often every random job comes up, with nothing to show for it.
 */
export type TickMs = number;

function ticksPerHour(tickMs: TickMs): number {
  return Math.max(1, 3_600_000 / tickMs);
}

export type DueReason = "daily" | "weekly" | "monthly" | "interval" | "chance";

export interface DuePlan {
  /** Raised regardless of the quiet window: somebody asked for these times. */
  scheduled: { task: FarmTaskRow; reason: DueReason }[];
  /** At most one, and only when the farm has been quiet enough. */
  random: { task: FarmTaskRow; reason: DueReason } | null;
  /** Why nothing is happening, when nothing is. */
  held: string | null;
}

/**
 * Works out what should come up now.
 *
 * Pure, and takes its randomness as an argument, so the whole decision can be
 * tested without a Discord client and without waiting an hour to see whether a
 * one-in-five chance behaves like one.
 */
export function planDueTasks(
  config: GuildConfig,
  tasks: FarmTaskRow[],
  context: {
    now: number;
    lastRunAt: number | null;
    runsToday: number;
    tickMs: TickMs;
    roll: () => number;
  },
): DuePlan {
  const empty: DuePlan = { scheduled: [], random: null, held: null };

  if (config.farmTaskEnabled !== 1) {
    return { ...empty, held: "the caller is switched off" };
  }
  if (!config.farmTaskChannelId) {
    return { ...empty, held: "no channel is set" };
  }
  if (config.farmTaskDailyCap > 0 && context.runsToday >= config.farmTaskDailyCap) {
    return { ...empty, held: "today's limit is reached" };
  }

  const eligible = tasks.filter(
    (task) =>
      task.enabled === 1 &&
      task.trigger !== "manual" &&
      // Season first: a job out of season is not a near miss, it does not
      // apply yet, and nothing after this point is worth asking about it.
      withinSeason(task, context.now) &&
      withinWindow(task, context.now) &&
      offCooldown(task, context.now),
  );

  const scheduled: { task: FarmTaskRow; reason: DueReason }[] = [];
  const candidates: FarmTaskRow[] = [];

  for (const task of eligible) {
    // Daily, weekly and monthly differ only in which dates count, so they
    // share one due-check and are told apart by the reason they carry.
    if (
      FARM_TASK_TRIGGER_META[task.trigger].scheduled &&
      scheduledDue(task, context.now)
    ) {
      scheduled.push({ task, reason: task.trigger as DueReason });
    } else if (task.trigger === "interval" && intervalDue(task, context.now)) {
      scheduled.push({ task, reason: "interval" });
    } else if (task.trigger === "chance") {
      candidates.push(task);
    }
  }

  // The quiet window holds back the random ones only. A job set for 09:00 is
  // somebody's decision about when it should happen, and a stray post ten
  // minutes earlier shouldn't cancel it.
  const quietUntil =
    (context.lastRunAt ?? 0) + config.farmTaskQuietMinutes * 60_000;

  if (context.now < quietUntil) {
    return { scheduled, random: null, held: "it has been busy lately" };
  }

  // Room for at most one more once the scheduled ones are counted.
  const remaining =
    config.farmTaskDailyCap > 0
      ? config.farmTaskDailyCap - context.runsToday - scheduled.length
      : 1;

  if (remaining <= 0 || candidates.length === 0) {
    return { scheduled, random: null, held: null };
  }

  // Rolled once for the group rather than once per job, so adding jobs to the
  // catalogue makes the farm more varied without making it noisier.
  const chance = candidates.reduce(
    (best, task) =>
      Math.max(
        best,
        perTickChance(task.chancePercent, ticksPerHour(context.tickMs)),
      ),
    0,
  );

  if (context.roll() >= chance) {
    return { scheduled, random: null, held: null };
  }

  const picked = weightedPick(candidates, context.roll);
  return {
    scheduled,
    random: picked ? { task: picked, reason: "chance" } : null,
    held: null,
  };
}

/**
 * Picks the person a job is put to, when it names one rather than the crew.
 *
 * Returns null when nobody suitable is on the roster, and the caller posts it
 * to the group instead. Silence would be the wrong answer: the job still wants
 * doing, it just has nobody's name on it.
 */
export function chooseAssignee(
  guildId: string,
  task: FarmTaskRow,
  roll: () => number,
): string | null {
  if (task.assignment !== "random") return null;

  const candidates = candidatesFor(guildId, task);
  if (candidates.length === 0) return null;

  const index = Math.min(
    Math.floor(roll() * candidates.length),
    candidates.length - 1,
  );
  return candidates[index]?.userId ?? null;
}

/** Raises everything a tick calls for, in one guild. */
export async function sweepFarmTasksForGuild(
  client: Client,
  guildId: string,
  tickMs: TickMs,
  now = Date.now(),
  roll: () => number = Math.random,
): Promise<number> {
  const config = store.getConfig(guildId);

  const plan = planDueTasks(config, store.getEnabledFarmTasks(guildId), {
    now,
    lastRunAt: store.getLastFarmTaskRunAt(guildId),
    runsToday: store.countFarmTaskRunsSince(guildId, startOfUtcDay(now)),
    tickMs,
    roll,
  });

  const due = [...plan.scheduled, ...(plan.random ? [plan.random] : [])];

  for (const { task, reason } of due) {
    try {
      const run = await publishTask(client, task, {
        reason,
        assignedTo: chooseAssignee(guildId, task, roll),
      });

      logAction(client, {
        guildId,
        actorId: client.user?.id ?? "bot",
        action: "farmtask.raised",
        summary: `Called out "${task.title}"`,
        level: "minor",
        target: `Job #${run.id}`,
        details: [
          { name: "Why", value: reason },
          ...(run.assignedTo
            ? [{ name: "Asked of", value: `<@${run.assignedTo}>` }]
            : []),
        ],
      });
    } catch (error) {
      console.error(`[farmtask] couldn't raise #${task.id}`, error);
    }
  }

  return due.length;
}

/** Every guild the bot is in. */
export async function sweepFarmTasks(
  client: Client,
  tickMs: TickMs,
): Promise<void> {
  for (const guildId of client.guilds.cache.keys()) {
    await sweepFarmTasksForGuild(client, guildId, tickMs).catch((error: unknown) => {
      console.error(`[farmtask] sweep failed for ${guildId}`, error);
    });
  }
}
