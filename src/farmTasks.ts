import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  type Client,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "./db/store.js";
import { formatMoney } from "./treasury.js";
import { mentionRoles } from "./permissions.js";
import { rolesForAgency } from "./agencies.js";
import {
  ALL_WEEKDAYS,
  FARM_TASK_TRIGGER_META,
  FARM_TASK_URGENCY_META,
  formatMinuteOfDay,
  matchSeasonPreset,
  seasonBoundAt,
  seasonBoundLabel,
  SEASON_PRESETS,
  withinRange,
  type SeasonRange,
  type FarmTaskRow,
  type FarmTaskRunRow,
  type GuildConfig,
} from "./types.js";

/**
 * Jobs around the farm.
 *
 * A `FarmTaskRow` describes something that could need doing and when it might
 * come up; the sweep raises one every so often and posts it for whoever is on.
 * Nothing here is binding — the whole point is to give people a reason to be
 * somewhere doing something, so a job nobody takes simply passes.
 */

export const FARM_CLAIM_PREFIX = "app:ftclaim";
export const FARM_DONE_PREFIX = "app:ftdone";
export const FARM_DROP_PREFIX = "app:ftdrop";
/** Carries no id: it toggles the reader's own notifications, not this job. */
export const FARM_NOTIFY_PREFIX = "app:ftnotify";
/** Turning a job that came up into a shift somebody is rostered onto. */
export const FARM_SHIFT_PREFIX = "app:ftshift";

/**
 * Standings whose holders can be handed a job.
 *
 * Reduced activity is in: they are still working, and a job is an offer rather
 * than an order — somebody around less can take one or leave it, which is
 * exactly what reduced activity means. The two leaves are out.
 */
const AVAILABLE_STANDINGS = ["active", "probation", "reduced"];

// ---------------------------------------------------------------------------
// Who gets called
// ---------------------------------------------------------------------------

/**
 * Role IDs to ping for a job.
 *
 * One opt-in role, and nothing else.
 *
 * Jobs used to ping whatever roles their positions mapped to, which meant
 * holding a job role was the same thing as consenting to be pinged by it. A
 * farmhand who wanted the work but not the notifications had no way to say so
 * short of giving up the role, and a busy day read as noise nobody could turn
 * off. Now the ping goes to a role people put themselves in, with the button
 * on every job post.
 *
 * The positions and agencies a job names still decide who it is *for*, and are
 * still shown on the card. They just no longer decide who gets tapped on the
 * shoulder about it.
 */
export function audienceRoleIds(config: GuildConfig): string[] {
  return config.farmTaskPingRoleIds;
}

/**
 * The roles of the partner organisations a job calls on.
 *
 * These *are* pinged, and the opt-in rule above is not being quietly undone by
 * it. That rule exists because a farmhand holding a job role had no way to want
 * the work without wanting the notifications, and the answer was a role they
 * put themselves in. An agency hand is not on our roster and will never be in
 * that role, so a job naming SanFire reached them by not reaching them at all —
 * it sat in a channel hoping somebody wandered past.
 *
 * Naming an agency on a job is also a narrower act than holding a position: it
 * is one job, addressed to one organisation, by somebody deciding this is work
 * for them. That is closer to asking a person by name than to a broadcast.
 */
export function agencyRoleIdsFor(
  config: GuildConfig,
  task: Pick<FarmTaskRow, "agencies">,
): string[] {
  return [
    ...new Set(task.agencies.flatMap((name) => rolesForAgency(config, name))),
  ];
}

/** Everything a job's call-out should mention, with nothing said twice. */
export function mentionRoleIdsFor(
  config: GuildConfig,
  task: Pick<FarmTaskRow, "agencies">,
): string[] {
  return [...new Set([...audienceRoleIds(config), ...agencyRoleIdsFor(config, task)])];
}

/**
 * Everyone on the roster a job could be handed to.
 *
 * Narrowed to the named positions when it names any. Nobody on leave,
 * suspended or gone is offered work.
 */
export function candidatesFor(
  guildId: string,
  task: FarmTaskRow,
): { userId: string; position: string }[] {
  return store
    .getRoster(guildId)
    .filter((record) => AVAILABLE_STANDINGS.includes(record.employmentStatus))
    .filter(
      (record) =>
        task.positions.length === 0 ||
        (record.currentPosition !== null &&
          task.positions.includes(record.currentPosition)) ||
        // A second job counts: an HR hire still on the farm is still called.
        (record.alsoPosition !== null && task.positions.includes(record.alsoPosition)),
    )
    .map((record) => ({
      userId: record.userId,
      position:
        task.positions.length > 0 && record.alsoPosition && !task.positions.includes(record.currentPosition ?? "")
          ? record.alsoPosition
          : record.currentPosition ?? "Unassigned",
    }));
}

// ---------------------------------------------------------------------------
// When it may come up
// ---------------------------------------------------------------------------

/** Minutes past midnight UTC, and the weekday, for a moment. */
export function clockAt(at: number): { minute: number; weekday: number } {
  const date = new Date(at);
  return {
    minute: date.getUTCHours() * 60 + date.getUTCMinutes(),
    weekday: date.getUTCDay(),
  };
}

/**
 * Whether a random job's window is open right now.
 *
 * Only the random triggers have a window: a scheduled job's time of day *is*
 * its schedule, so a window around it could only ever contradict it. That used
 * to be enforced by refusing to save the contradiction; not having it at all is
 * better than validating it away.
 *
 * A window that wraps past midnight (22:00 to 04:00) is read as two pieces
 * rather than as an empty range, because that is what somebody setting a
 * night-shift job means by it.
 */
export function withinWindow(task: FarmTaskRow, at: number): boolean {
  if (FARM_TASK_TRIGGER_META[task.trigger].scheduled) return true;

  const { minute, weekday } = clockAt(at);

  const days = task.weekdays.length > 0 ? task.weekdays : ALL_WEEKDAYS;
  if (!days.includes(weekday)) return false;

  if (task.activeFrom === task.activeUntil) return true;
  if (task.activeFrom < task.activeUntil) {
    return minute >= task.activeFrom && minute < task.activeUntil;
  }
  return minute >= task.activeFrom || minute < task.activeUntil;
}

/**
 * Whether the time of year suits a job at all.
 *
 * Checked before anything else, so a harvest job set to run daily simply does
 * nothing for the nine months it makes no sense in, rather than needing to be
 * paused and resumed by hand twice a year.
 *
 * A range that wraps the year end (1 December to 28 February) is read as two
 * pieces, the same way a night-shift time window is. Getting that backwards
 * would make every winter job read as "never".
 */
export function withinSeason(task: FarmTaskRow, at: number): boolean {
  if (task.seasons.length === 0) return true;

  const today = seasonBoundAt(at);
  return task.seasons.some((range) => withinRange(range, today));
}

/** Whether enough time has passed since this one last came up. */
export function offCooldown(task: FarmTaskRow, at: number): boolean {
  if (task.lastFiredAt === null) return true;
  return at - task.lastFiredAt >= task.cooldownMinutes * 60_000;
}

/** Midnight UTC on the day containing a moment. */
export function startOfUtcDay(at: number): number {
  const date = new Date(at);
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
}

/**
 * The chance of a `chance` job coming up on a single sweep tick.
 *
 * The operator sets a figure they can reason about — "roughly a one-in-five
 * chance each hour" — and this converts it to the per-tick probability that
 * actually produces that rate. Rolling the hourly figure once a minute would
 * fire it sixty times as often; rolling only on the hour would skip an hour
 * entirely whenever the bot restarted across the boundary.
 */
export function perTickChance(
  chancePercent: number,
  ticksPerHour: number,
): number {
  const hourly = Math.min(Math.max(chancePercent, 0), 100) / 100;
  if (hourly <= 0) return 0;
  if (hourly >= 1) return 1;
  return 1 - Math.pow(1 - hourly, 1 / ticksPerHour);
}

/**
 * Whether a scheduled job is due: today is one of its days, the time has come,
 * and it hasn't already gone out today.
 *
 * Shared by `daily`, `weekly` and `monthly`, which differ only in which days
 * count. Catching up rather than skipping is deliberate: a bot that was down at
 * 09:00 raises the job when it comes back, which beats the day passing in
 * silence.
 */
export function scheduledDue(task: FarmTaskRow, at: number): boolean {
  if (task.dailyMinute === null) return false;
  if (clockAt(at).minute < task.dailyMinute) return false;
  if (!onScheduledDay(task, at)) return false;

  const dayStart = startOfUtcDay(at);
  return task.lastFiredAt === null || task.lastFiredAt < dayStart;
}

/** Whether the date suits a scheduled job's recurrence. */
export function onScheduledDay(task: FarmTaskRow, at: number): boolean {
  switch (task.trigger) {
    case "weekly": {
      const days = task.weekdays.length > 0 ? task.weekdays : ALL_WEEKDAYS;
      return days.includes(clockAt(at).weekday);
    }
    case "monthly":
      // Capped at 28 when it goes in, so every month has the day and no
      // February quietly skips a job.
      return task.monthDay !== null && new Date(at).getUTCDate() === task.monthDay;
    default:
      return true;
  }
}

/** Whether an `interval` job has waited long enough. */
export function intervalDue(task: FarmTaskRow, at: number): boolean {
  if (task.intervalMinutes === null) return false;
  if (task.lastFiredAt === null) return true;
  return at - task.lastFiredAt >= task.intervalMinutes * 60_000;
}

/** Picks one from a weighted list. */
export function weightedPick<T extends { weight: number }>(
  items: T[],
  roll: () => number,
): T | null {
  const total = items.reduce((sum, item) => sum + Math.max(item.weight, 1), 0);
  if (items.length === 0 || total <= 0) return null;

  let cursor = roll() * total;
  for (const item of items) {
    cursor -= Math.max(item.weight, 1);
    if (cursor < 0) return item;
  }
  return items[items.length - 1] ?? null;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function buildTaskEmbed(
  task: FarmTaskRow,
  run: FarmTaskRunRow,
): EmbedBuilder {
  const meta = FARM_TASK_URGENCY_META[task.urgency];

  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} ${task.title}`)
    .setDescription(task.body)
    .setColor(run.doneAt ? 0x6b7280 : meta.color);

  if (task.location) {
    embed.addFields({ name: "Where", value: task.location, inline: true });
  }

  const called = [...task.positions, ...task.agencies];
  if (called.length > 0) {
    embed.addFields({ name: "Who", value: called.join(", "), inline: true });
  }

  // What it pays, while it's still to do.
  if (task.pay > 0 && !run.doneAt) {
    embed.addFields({ name: "Pays", value: `${formatMoney(task.pay)}, once proof is approved`, inline: true });
  }

  if (run.assignedTo) {
    embed.addFields({
      name: "Asked of",
      value: `<@${run.assignedTo}>`,
      inline: true,
    });
  }

  if (run.doneAt) {
    embed.addFields({
      name: "Done",
      value: `<@${run.claimedBy ?? run.assignedTo ?? "?"}> saw to it <t:${Math.floor(run.doneAt / 1000)}:R>.${task.pay > 0 ? " Proof is with staff." : ""}`,
    });
  } else if (run.claimedBy) {
    embed.addFields({
      name: "Taken",
      value: `<@${run.claimedBy}> picked this up <t:${Math.floor((run.claimedAt ?? run.postedAt) / 1000)}:R>.`,
    });
  }

  embed.setFooter({ text: `${meta.label} · job #${run.id}` });
  return embed;
}

/**
 * The buttons under a job.
 *
 * The opt-in toggle is on every post, including finished ones and jobs nobody
 * can claim. Opting *out* has to be reachable from whatever post prompted
 * somebody to want out, and a card with no buttons at all would be a dead end.
 */
export function buildTaskComponents(
  task: FarmTaskRow,
  run: FarmTaskRunRow,
): ActionRowBuilder<ButtonBuilder>[] {
  const row = new ActionRowBuilder<ButtonBuilder>();

  if (task.claimable === 1 && !run.doneAt) {
    addClaimButtons(row, run);
  }

  /*
   * The staff half. Shown while the job is still live and hidden once it is
   * done, because a shift for work already finished is nobody's idea of one.
   *
   * A shared message cannot label itself per reader, so this sits there for
   * everybody and the handler turns away anyone without the shifts permission.
   * That is the same bargain every button on a public post makes here; the
   * label says plainly enough who it is for.
   */
  if (!run.doneAt) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`${FARM_SHIFT_PREFIX}:${run.id}`)
        .setLabel("Make a shift of it")
        .setEmoji("🗓️")
        .setStyle(ButtonStyle.Secondary),
    );
  }

  row.addComponents(
    new ButtonBuilder()
      .setCustomId(FARM_NOTIFY_PREFIX)
      .setLabel("Ping me for jobs")
      .setEmoji("🔔")
      .setStyle(ButtonStyle.Secondary),
  );

  return [row];
}

/** The claim/done/drop half, which only a live claimable job gets. */
function addClaimButtons(
  row: ActionRowBuilder<ButtonBuilder>,
  run: FarmTaskRunRow,
): void {
  if (run.claimedBy) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`${FARM_DONE_PREFIX}:${run.id}`)
        .setLabel("Done")
        .setEmoji("✅")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`${FARM_DROP_PREFIX}:${run.id}`)
        .setLabel("Can't do it after all")
        .setStyle(ButtonStyle.Secondary),
    );
  } else {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`${FARM_CLAIM_PREFIX}:${run.id}`)
        .setLabel("I'll take it")
        .setEmoji("🧑‍🌾")
        .setStyle(ButtonStyle.Primary),
    );
  }
}

/** The line above the card, carrying whatever ping the job earns. */
export function buildTaskContent(
  config: GuildConfig,
  task: Pick<FarmTaskRow, "agencies">,
  run: FarmTaskRunRow,
): string {
  const agencies = agencyRoleIdsFor(config, task);

  // Someone asked by name is pinged by name, opt-in or not: it was addressed
  // to them personally rather than broadcast. An agency the job names is still
  // called in alongside them — whoever ends up carrying it out, the job was
  // written as work that organisation helps with, and that does not stop being
  // true because one of ours was handed it.
  if (run.assignedTo) {
    const named = `<@${run.assignedTo}>`;
    return agencies.length > 0 ? `${named} ${mentionRoles(agencies)}` : named;
  }

  const roles = mentionRoleIdsFor(config, task);
  return roles.length > 0 ? mentionRoles(roles) : "";
}

/** Re-renders a posted job in place. Quiet when the message is gone. */
export async function refreshTaskPost(
  client: Client,
  task: FarmTaskRow,
  run: FarmTaskRunRow,
): Promise<void> {
  if (!run.channelId || !run.messageId) return;

  try {
    const channel = await client.channels.fetch(run.channelId);
    if (!channel || !channel.isTextBased()) return;

    const message = await (channel as GuildTextBasedChannel).messages.fetch(
      run.messageId,
    );

    await message.edit({
      embeds: [buildTaskEmbed(task, run)],
      components: buildTaskComponents(task, run),
    });
  } catch {
    // Deleted, or we've lost sight of the channel. Nothing to put right.
  }
}

/**
 * Posts a job and writes down that it happened.
 *
 * The run row is written first so the message can carry its number, then
 * updated with the message id. A failure to post leaves a run with no message,
 * which reads correctly as "this was raised and didn't land" rather than
 * pretending it never happened.
 */
export async function publishTask(
  client: Client,
  task: FarmTaskRow,
  input: { reason: string; assignedTo: string | null },
): Promise<FarmTaskRunRow> {
  const config = store.getConfig(task.guildId);
  const channelId = config.farmTaskChannelId;

  const run = store.recordFarmTaskRun({
    taskId: task.id,
    guildId: task.guildId,
    channelId,
    messageId: null,
    reason: input.reason,
    assignedTo: input.assignedTo,
  });

  if (!channelId) return run;

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || channel.type !== ChannelType.GuildText) return run;

  const content = buildTaskContent(config, task, run);

  const message = await channel.send({
    ...(content ? { content } : {}),
    embeds: [buildTaskEmbed(task, run)],
    components: buildTaskComponents(task, run),
    allowedMentions: {
      // Only what the line above actually says, so a role named in the body of
      // a job can never turn into a ping nobody asked for.
      roles: run.assignedTo
        ? agencyRoleIdsFor(config, task)
        : mentionRoleIdsFor(config, task),
      users: run.assignedTo ? [run.assignedTo] : [],
    },
  });

  return store.updateFarmTaskRun(run.id, { messageId: message.id }) ?? run;
}

/** The days a job names, as "Mon, Wed, Fri". */
function listDays(weekdays: number[]): string {
  if (weekdays.length === 0 || weekdays.length === 7) return "every day";
  return weekdays
    .slice()
    .sort((a, b) => a - b)
    .map((day) => WEEKDAY_NAMES[day] ?? "?")
    .join(", ");
}

/** Adds the ordinal, so a monthly job reads as "the 3rd". */
function ordinal(day: number): string {
  const suffix =
    day % 100 >= 11 && day % 100 <= 13
      ? "th"
      : ["th", "st", "nd", "rd"][day % 10] ?? "th";
  return `${day}${suffix}`;
}

/** One line describing when a job comes up, for a list. */
export function describeTrigger(task: FarmTaskRow): string {
  const at =
    task.dailyMinute === null ? null : `${formatMinuteOfDay(task.dailyMinute)} UTC`;

  switch (task.trigger) {
    case "daily":
      return at === null ? "every day (no time set)" : `every day at ${at}`;
    case "weekly":
      return at === null
        ? `${listDays(task.weekdays)} (no time set)`
        : `${listDays(task.weekdays)} at ${at}`;
    case "monthly":
      return task.monthDay === null || at === null
        ? "monthly (not set up)"
        : `the ${ordinal(task.monthDay)} of the month at ${at}`;
    case "interval":
      return task.intervalMinutes === null
        ? "on a cycle (none set)"
        : `every ${describeMinutes(task.intervalMinutes)}`;
    case "manual":
      return "only when called";
    default:
      return `${task.chancePercent}% chance an hour`;
  }
}

/**
 * The hours and days a random job is held to.
 *
 * Empty for a scheduled one: its trigger already says when it happens, and
 * repeating a window it doesn't read would be a lie in the list.
 */
export function describeWindow(task: FarmTaskRow): string {
  if (FARM_TASK_TRIGGER_META[task.trigger].scheduled) return "";

  const hours =
    task.activeFrom === task.activeUntil
      ? "any time"
      : `${formatMinuteOfDay(task.activeFrom)}–${formatMinuteOfDay(task.activeUntil)} UTC`;

  return `${listDays(task.weekdays)}, ${hours}`;
}

/** One range, named when it matches a season. */
export function describeRange(range: SeasonRange): string {
  const preset = matchSeasonPreset(range);
  if (preset) return SEASON_PRESETS[preset]!.label;

  return `${seasonBoundLabel(range.from)} to ${seasonBoundLabel(range.until)}`;
}

/** Every time of year the job applies, named where they match seasons. */
export function describeSeason(task: FarmTaskRow): string {
  if (task.seasons.length === 0) return "all year";
  return task.seasons.map(describeRange).join(", ");
}

/** Whether a job is out of season right now, for a "dormant" marker. */
export function isDormant(task: FarmTaskRow, at = Date.now()): boolean {
  return !withinSeason(task, at);
}

export const WEEKDAY_NAMES = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
];

export function describeMinutes(minutes: number): string {
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? "day" : `${days} days`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "hour" : `${hours} hours`;
  }
  return `${minutes} minutes`;
}
