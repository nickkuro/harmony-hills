import {
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { hasFeature } from "../permissions.js";
import * as farmOps from "../ops/farmTasks.js";
import * as farmPay from "../ops/farmPay.js";
import * as farmProofs from "../db/farmProofStore.js";
import * as scheduleOps from "../ops/schedule.js";
import {
  describeMinutes,
  describeSeason,
  describeTrigger,
  describeWindow,
} from "../farmTasks.js";
import {
  FARM_TASK_TRIGGER_META,
  FARM_TASK_URGENCY_META,
  type FarmTaskRow,
  type FarmTaskRunRow,
} from "../types.js";
import { outcomeReply } from "../retry.js";
import { FARM_PROOF_NO_MODAL_PREFIX } from "../farmProofPosts.js";

export const FARM_TASK_MODAL_PREFIX = "app:ftmodal";

const FARM_COLOUR = 0x22c55e;

export async function handleFarmTaskCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  // Doing jobs is for anybody on the books: the rules are in farmPay.
  switch (interaction.options.getSubcommand()) {
    case "pick":
      await pickCommand(interaction);
      return;
    case "proof":
      await proofCommand(interaction);
      return;
    case "mine":
      await mineCommand(interaction);
      return;
    case "putback":
      await putBackCommand(interaction);
      return;
  }
  const reading = ["list", "show", "history"].includes(interaction.options.getSubcommand());
  const needs = reading ? "farmtasks.view" : "farmtasks.manage";
  if (!hasFeature(interaction.member, config, needs)) {
    await interaction.reply({
      content: `That needs **${reading ? "See farm jobs" : "Manage farm jobs"}**, which your position doesn't open.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (interaction.options.getSubcommand()) {
    case "add":
      await showTaskModal(interaction, null);
      return;
    case "edit":
      await editTask(interaction);
      return;
    case "list":
      await listTasks(interaction);
      return;
    case "show":
      await showTask(interaction);
      return;
    case "fire":
      await fireTask(interaction);
      return;
    case "pause":
      await setPaused(interaction, true);
      return;
    case "resume":
      await setPaused(interaction, false);
      return;
    case "remove":
      await removeTask(interaction);
      return;
    case "history":
      await showHistory(interaction);
      return;
    case "refresh-posts":
      await refreshPosts(interaction);
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

// ---------------------------------------------------------------------------
// Doing a job yourself: picking it, sending proof, putting it back
// ---------------------------------------------------------------------------

async function pickCommand(interaction: ChatInputCommandInteraction<"cached">): Promise<void> {
  const taskId = Number(interaction.options.getString("job", true));
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await farmPay.pickJob(interaction.client, interaction.user.id, interaction.guildId, taskId);
  await interaction.editReply({ content: outcomeReply(interaction, result), allowedMentions: { users: [] } });
}

/** One of their jobs on the go, by its number, or a word about why not. */
async function ownRun(interaction: ChatInputCommandInteraction<"cached">): Promise<FarmTaskRunRow | null> {
  const run = store.getFarmTaskRun(interaction.options.getInteger("job", true));
  if (!run || run.guildId !== interaction.guildId) {
    await interaction.reply({ content: "There's no job with that number. See `/farmtask mine`.", flags: MessageFlags.Ephemeral });
    return null;
  }
  return run;
}

/** Why an attachment can't be proof, before fetching it: the wrong sort, or too big. */
function attachmentProblem(attachment: { contentType: string | null; size: number }): string | null {
  const contentType = (attachment.contentType ?? "").split(";")[0]!.trim();
  if (!farmPay.PROOF_TYPES.includes(contentType)) return "Screenshots need to be PNG, JPEG, WebP or GIF.";
  if (attachment.size > 4 * 1024 * 1024) return "Each screenshot can be 4 MB at most.";
  return null;
}

/** A Discord attachment, fetched while its link still works, for keeping as proof. */
async function download(attachment: { url: string; contentType: string | null }): Promise<{ contentType: string; data: Buffer }> {
  const response = await fetch(attachment.url);
  if (!response.ok) throw new Error(`fetching the screenshot failed: ${response.status}`);
  return { contentType: (attachment.contentType ?? "").split(";")[0]!.trim(), data: Buffer.from(await response.arrayBuffer()) };
}

async function proofCommand(interaction: ChatInputCommandInteraction<"cached">): Promise<void> {
  const run = await ownRun(interaction);
  if (!run) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const attachments = [interaction.options.getAttachment("screenshot"), interaction.options.getAttachment("screenshot2")].filter(
    (attachment): attachment is NonNullable<typeof attachment> => attachment !== null,
  );
  const problem = attachments.map(attachmentProblem).find(Boolean);
  if (problem) {
    await interaction.editReply({ content: problem });
    return;
  }
  let images: { contentType: string; data: Buffer }[];
  try {
    images = await Promise.all(attachments.map(download));
  } catch {
    await interaction.editReply({ content: "I couldn't fetch that screenshot from Discord. Try sending it again." });
    return;
  }
  const helpers = ["helper", "helper2", "helper3", "helper4"]
    .map((name) => interaction.options.getUser(name)?.id)
    .filter((id): id is string => Boolean(id));
  const result = await farmPay.submitProof(interaction.client, interaction.user.id, run, {
    note: interaction.options.getString("note") ?? "",
    helpers,
    images,
  });
  await interaction.editReply({ content: outcomeReply(interaction, result), allowedMentions: { users: [] } });
}

async function putBackCommand(interaction: ChatInputCommandInteraction<"cached">): Promise<void> {
  const run = await ownRun(interaction);
  if (!run) return;
  const result = await farmPay.putBack(interaction.user.id, run);
  await interaction.reply({ content: outcomeReply(interaction, result), flags: MessageFlags.Ephemeral });
}

async function mineCommand(interaction: ChatInputCommandInteraction<"cached">): Promise<void> {
  const open = farmProofs.openJobsFor(interaction.guildId, interaction.user.id);
  const sent = farmProofs.proofsBy(interaction.guildId, interaction.user.id, 8);
  const title = (taskId: number) => store.getFarmTask(taskId)?.title ?? "A job no longer in the catalogue";
  const lines = [
    "**On the go**",
    ...(open.length
      ? open.map((run) => {
          const task = store.getFarmTask(run.taskId);
          return `• **#${run.id}** ${title(run.taskId)} · ${farmPay.payLabel(task?.pay ?? 0)}`;
        })
      : ["Nothing. Pick one with `/farmtask pick`."]),
    "",
    "**Proof sent**",
    ...(sent.length
      ? sent.map((proof) => {
          const run = store.getFarmTaskRun(proof.runId);
          const mark = proof.state === "approved" ? "✅ Approved" : proof.state === "rejected" ? "❌ Not approved" : "⏳ With staff";
          return `• **#${proof.runId}** ${run ? title(run.taskId) : "A job"} · ${farmPay.payLabel(farmPay.proofValue(proof).doer)} · ${mark}${proof.reviewNote ? `: ${proof.reviewNote}` : ""}`;
        })
      : ["None yet."]),
  ];
  await interaction.reply({ content: lines.join("\n").slice(0, 1900), flags: MessageFlags.Ephemeral, allowedMentions: { users: [] } });
}

// ---------------------------------------------------------------------------
// Adding and editing
// ---------------------------------------------------------------------------

/**
 * Wording goes in a modal, mechanics go in slash options.
 *
 * A job card is a paragraph or two of flavour, which a slash option truncates
 * badly and can't hold newlines. The trigger and the window are short values
 * with a fixed shape, and are far better as options with choices than as more
 * free text to mistype.
 */
async function showTaskModal(
  interaction: ChatInputCommandInteraction<"cached">,
  existing: FarmTaskRow | null,
): Promise<void> {
  const modal = new ModalBuilder()
    .setCustomId(`${FARM_TASK_MODAL_PREFIX}:${existing?.id ?? 0}`)
    .setTitle(existing ? `Edit job #${existing.id}` : "New farm job");

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("title")
        .setLabel("Title")
        .setStyle(TextInputStyle.Short)
        .setMaxLength(120)
        .setRequired(true)
        .setValue(existing?.title ?? "")
        .setPlaceholder("The east polytunnel needs watering"),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("body")
        .setLabel("What needs doing")
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(3000)
        .setRequired(true)
        .setValue(existing?.body ?? "")
        .setPlaceholder(
          "Write it as a prompt somebody can roleplay, not as a ticket.",
        ),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("category")
        .setLabel("Area of the farm (optional)")
        .setStyle(TextInputStyle.Short)
        .setMaxLength(60)
        .setRequired(false)
        .setValue(existing?.category ?? "")
        .setPlaceholder("Apple Field"),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("location")
        .setLabel("Where (optional)")
        .setStyle(TextInputStyle.Short)
        .setMaxLength(100)
        .setRequired(false)
        .setValue(existing?.location ?? ""),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("positions")
        .setLabel("Positions, one per line (optional)")
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(400)
        .setRequired(false)
        .setValue(existing?.positions.join("\n") ?? "")
        .setPlaceholder("Store Clerk\nPart Time Clerk"),
    ),
  );

  await interaction.showModal(modal);
}

/**
 * Reads a job back from the modal.
 *
 * The mechanics were set by slash options at `/farmtask add` time, but a modal
 * arrives as its own interaction with no memory of them, so anything not in
 * the modal keeps whatever the existing row had — or takes its default on a
 * new one, which `/farmtask edit` then adjusts.
 */
export async function handleTaskModal(
  interaction: ModalSubmitInteraction,
  taskId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  if (!hasFeature(interaction.member, config, "farmtasks.manage")) {
    await interaction.reply({
      content: "That needs **Manage farm jobs**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const existing = taskId > 0 ? store.getFarmTask(taskId) : null;
  if (taskId > 0 && (!existing || existing.guildId !== interaction.guildId)) {
    await interaction.reply({
      content: "That job has gone.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const positions = interaction.fields
    .getTextInputValue("positions")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const input: farmOps.TaskInput = {
    title: interaction.fields.getTextInputValue("title"),
    body: interaction.fields.getTextInputValue("body"),
    location: interaction.fields.getTextInputValue("location"),
    category: interaction.fields.getTextInputValue("category"),
    positions,
    // Kept as they were; `/farmtask edit` is where these are changed.
    agencies: existing?.agencies,
    urgency: existing?.urgency,
    assignment: existing?.assignment,
    trigger: existing?.trigger,
    chancePercent: existing?.chancePercent,
    dailyAt:
      existing?.dailyMinute === null || existing?.dailyMinute === undefined
        ? null
        : minuteToClock(existing.dailyMinute),
    monthDay: existing?.monthDay,
    ...seasonInputFrom(existing?.seasons ?? []),
    intervalMinutes: existing?.intervalMinutes,
    activeFrom: existing ? minuteToClock(existing.activeFrom) : null,
    activeUntil: existing ? minuteToClock(existing.activeUntil) : null,
    weekdays: existing?.weekdays,
    cooldownMinutes: existing?.cooldownMinutes,
    weight: existing?.weight,
    claimable: existing ? existing.claimable === 1 : true,
    enabled: existing ? existing.enabled === 1 : true,
  };

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = existing
    ? await farmOps.updateTask(
        interaction.client,
        interaction.user.id,
        existing,
        input,
      )
    : await farmOps.createTask(
        interaction.client,
        interaction.user.id,
        interaction.guildId,
        input,
      );

  await interaction.editReply({
    content: result.ok
      ? [
          ...result.notes,
          existing
            ? ""
            : "Set when it comes up with `/farmtask edit`, or leave it on the default of a 15% chance an hour.",
        ]
          .filter(Boolean)
          .join("\n")
      : result.reason,
  });
}

/**
 * Turns stored ranges back into the shape the parser reads.
 *
 * Named seasons go back by name; anything else is a custom range. Only one
 * custom range survives a round trip, which is the trade for keeping the
 * slash options to three: the dashboard is where a job wants several odd
 * stretches of the year.
 */
const seasonInputFrom = farmOps.seasonInputFrom;

/** Reads `spring,summer` or `Spring Summer`. Unknown names are left in. */
export function parseSeasonNames(raw: string): string[] {
  return raw
    .split(/[,\s]+/)
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part && part !== "all");
}

const minuteToClock = farmOps.minuteToClock;

/** The mechanics, as options. Wording stays where it was. */
async function editTask(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const task = resolve(interaction);
  if (!task) {
    await interaction.reply({
      content: "No job with that ID here.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // With no options at all, this is a request to rewrite the wording.
  if (interaction.options.data[0]?.options?.length === 1) {
    await showTaskModal(interaction, task);
    return;
  }

  const weekdaysRaw = interaction.options.getString("days");

  const input: farmOps.TaskInput = {
    title: task.title,
    body: task.body,
    location: task.location,
    positions: task.positions,
    category: interaction.options.getString("area") ?? task.category,
    // A list replaces whatever was there; omitting it keeps them.
    agencies: interaction.options.getString("agencies")
      ? interaction.options
          .getString("agencies")!
          .split(/[,\n]/)
          .map((name) => name.trim())
          .filter(Boolean)
      : task.agencies,
    urgency: interaction.options.getString("urgency") ?? task.urgency,
    assignment: interaction.options.getString("who") ?? task.assignment,
    trigger: interaction.options.getString("trigger") ?? task.trigger,
    chancePercent:
      interaction.options.getInteger("chance") ?? task.chancePercent,
    dailyAt:
      interaction.options.getString("at") ??
      (task.dailyMinute === null ? null : minuteToClock(task.dailyMinute)),
    monthDay: interaction.options.getInteger("day") ?? task.monthDay,
    intervalMinutes:
      interaction.options.getInteger("every") ?? task.intervalMinutes,
    activeFrom: interaction.options.getString("from") ?? minuteToClock(task.activeFrom),
    activeUntil: interaction.options.getString("until") ?? minuteToClock(task.activeUntil),
    weekdays: weekdaysRaw ? parseWeekdays(weekdaysRaw) : task.weekdays,
    // `season:` replaces the lot, and takes a list so several fit:
    // `season:spring,summer`. Leaving it off keeps whatever was there.
    ...(interaction.options.getString("season")
      ? {
          seasons: parseSeasonNames(interaction.options.getString("season")!),
          seasonFrom: interaction.options.getString("season-from"),
          seasonUntil: interaction.options.getString("season-until"),
        }
      : seasonInputFrom(task.seasons)),
    cooldownMinutes:
      interaction.options.getInteger("cooldown") ?? task.cooldownMinutes,
    weight: interaction.options.getInteger("weight") ?? task.weight,
    claimable:
      interaction.options.getBoolean("claimable") ?? task.claimable === 1,
    pay: interaction.options.getInteger("pay") ?? task.pay,
    enabled: task.enabled === 1,
  };

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await farmOps.updateTask(
    interaction.client,
    interaction.user.id,
    task,
    input,
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
  });
}

/** Reads `mon,wed,fri` or `1,3,5`. Unknown names are ignored. */
export function parseWeekdays(raw: string): number[] {
  const names: Record<string, number> = {
    sun: 0, sunday: 0,
    mon: 1, monday: 1,
    tue: 2, tues: 2, tuesday: 2,
    wed: 3, weds: 3, wednesday: 3,
    thu: 4, thur: 4, thurs: 4, thursday: 4,
    fri: 5, friday: 5,
    sat: 6, saturday: 6,
  };

  const out = new Set<number>();
  for (const part of raw.split(/[,\s]+/)) {
    const token = part.trim().toLowerCase();
    if (!token) continue;

    if (token in names) {
      out.add(names[token]!);
      continue;
    }
    const numeric = Number(token);
    if (Number.isInteger(numeric) && numeric >= 0 && numeric <= 6) {
      out.add(numeric);
    }
  }
  return [...out].sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

function resolve(
  interaction: ChatInputCommandInteraction<"cached">,
): FarmTaskRow | null {
  const task = store.getFarmTask(interaction.options.getInteger("id", true));
  return task && task.guildId === interaction.guildId ? task : null;
}

async function listTasks(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);
  const tasks = store.getFarmTasks(interaction.guildId);

  const embed = new EmbedBuilder()
    .setTitle("Farm jobs")
    .setColor(FARM_COLOUR)
    .setDescription(
      tasks.length === 0
        ? "Nothing set up yet. Add one with `/farmtask add`."
        : tasks
            .map(
              (task) =>
                `\`#${task.id}\` ${FARM_TASK_URGENCY_META[task.urgency].emoji} **${task.title}**${task.enabled === 1 ? "" : " *(paused)*"}${task.category ? ` · ${task.category}` : ""}\n-# ${describeTrigger(task)} · ${describeSeason(task)} · called out ${task.fireCount}×`,
            )
            .join("\n")
            .slice(0, 4000),
    );

  embed.addFields({
    name: "The caller",
    value: [
      config.farmTaskEnabled === 1
        ? "**On.** Jobs come up on their own."
        : "**Off.** Only `/farmtask fire` posts anything.",
      config.farmTaskChannelId
        ? `Posting to <#${config.farmTaskChannelId}>.`
        : "*No channel set, so nothing can be posted.*",
      `Quiet for ${describeMinutes(config.farmTaskQuietMinutes)} after a random one, ${config.farmTaskDailyCap > 0 ? `at most ${config.farmTaskDailyCap} a day` : "no daily limit"}.`,
    ].join("\n"),
  });

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

async function showTask(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const task = resolve(interaction);
  if (!task) {
    await interaction.reply({
      content: "No job with that ID here.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const meta = FARM_TASK_URGENCY_META[task.urgency];

  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} ${task.title}`)
    .setDescription(task.body)
    .setColor(meta.color)
    .addFields(
      {
        name: "Comes up",
        value: `${FARM_TASK_TRIGGER_META[task.trigger].label} — ${describeTrigger(task)}`,
      },
      { name: "Time of year", value: describeSeason(task), inline: true },
      // Empty for a scheduled job, whose trigger already says when it happens.
      ...(describeWindow(task)
        ? [{ name: "Window", value: describeWindow(task), inline: true }]
        : []),
      {
        name: "Not again for",
        value: describeMinutes(task.cooldownMinutes),
        inline: true,
      },
      {
        name: "Put to",
        value:
          task.positions.length > 0 ? task.positions.join(", ") : "*everyone*",
        inline: true,
      },
      {
        name: "As",
        value:
          task.assignment === "random"
            ? "one person at random"
            : "an open call",
        inline: true,
      },
      {
        name: "Claimable",
        value: task.claimable === 1 ? "yes" : "no",
        inline: true,
      },
      {
        name: "Weight",
        value: `${task.weight}`,
        inline: true,
      },
    )
    .setFooter({
      text: `Job #${task.id} · called out ${task.fireCount}× · ${task.enabled === 1 ? "live" : "paused"}`,
    });

  if (task.location) {
    embed.addFields({ name: "Where", value: task.location, inline: true });
  }

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

/**
 * Puts the current buttons back on every job still on the board.
 *
 * For the jobs that went out before **Make a shift of it** existed. A Discord
 * message keeps the components it was posted with, so those cards are missing
 * it until something about the run changes — and the ones nobody has picked
 * up, which are exactly the ones worth making a shift of, are the ones where
 * nothing ever does.
 *
 * Gated on the **shifts** permission on top of farm jobs, matching the button
 * this exists to restore: it is the rota this is really for.
 */
async function refreshPosts(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (!mayRoster(interaction)) {
    await interaction.reply({
      content:
        "Putting the shift button back is for whoever runs the rota — it needs the shifts permission as well as this one.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Every card is an edit against Discord, so a board with fifty jobs on it
  // will take longer than the three seconds an interaction lives for.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await farmOps.restoreRunButtons(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
  );

  await interaction.editReply({ content: outcomeReply(interaction, result) });
}

async function showHistory(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const runs = store.getFarmTaskRuns(interaction.guildId, 20);
  const titles = new Map(
    store.getFarmTasks(interaction.guildId).map((task) => [task.id, task.title]),
  );

  const embed = new EmbedBuilder()
    .setTitle("Jobs called out lately")
    .setColor(FARM_COLOUR)
    .setDescription(
      runs.length === 0
        ? "Nothing has been called out yet."
        : runs
            .map((run) => {
              const state = run.doneAt
                ? `done by <@${run.claimedBy ?? "?"}>`
                : run.claimedBy
                  ? `taken by <@${run.claimedBy}>`
                  : "nobody took it";
              return `\`#${run.id}\` **${titles.get(run.taskId) ?? "a removed job"}** · <t:${Math.floor(run.postedAt / 1000)}:R> · ${state}`;
            })
            .join("\n")
            .slice(0, 4000),
    );

  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { users: [] },
  });
}

// ---------------------------------------------------------------------------
// Acting
// ---------------------------------------------------------------------------

async function fireTask(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const task = resolve(interaction);
  if (!task) {
    await interaction.reply({
      content: "No job with that ID here.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await farmOps.fireTask(
    interaction.client,
    interaction.user.id,
    task,
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [] },
  });
}

async function setPaused(
  interaction: ChatInputCommandInteraction<"cached">,
  paused: boolean,
): Promise<void> {
  const task = resolve(interaction);
  if (!task) {
    await interaction.reply({
      content: "No job with that ID here.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const result = await farmOps.setEnabled(
    interaction.client,
    interaction.user.id,
    task,
    !paused,
  );

  await interaction.reply({
    content: outcomeReply(interaction, result),
    flags: MessageFlags.Ephemeral,
  });
}

async function removeTask(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const task = resolve(interaction);
  if (!task) {
    await interaction.reply({
      content: "No job with that ID here.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const result = await farmOps.removeTask(
    interaction.client,
    interaction.user.id,
    task,
  );

  await interaction.reply({
    content: outcomeReply(interaction, result),
    flags: MessageFlags.Ephemeral,
  });
}

// ---------------------------------------------------------------------------
// The buttons on a posted job
// ---------------------------------------------------------------------------

/**
 * Taking a job on, putting it back, or marking it done.
 *
 * Open to anyone who can see the channel, deliberately: these are roleplay
 * prompts, and making people pass a permission check to say they watered the
 * polytunnel would defeat the point.
 */
export async function handleRunButton(
  interaction: ButtonInteraction,
  runId: number,
  action: "claim" | "drop" | "done",
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const run = store.getFarmTaskRun(runId);
  if (!run || run.guildId !== interaction.guildId || run.clearedAt) {
    await interaction.reply({
      content: run?.clearedAt ? "That job was cleared away, as nobody took it." : "That job has gone.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result =
    action === "claim"
      ? await farmOps.claimRun(interaction.client, interaction.user.id, run)
      : action === "drop"
        ? await farmOps.dropRun(interaction.client, interaction.user.id, run)
        : await farmOps.completeRun(
            interaction.client,
            interaction.user.id,
            run,
          );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [] },
  });
}

// ---------------------------------------------------------------------------
// Turning a job into a shift
// ---------------------------------------------------------------------------

export const FARM_SHIFT_MODAL_PREFIX = "app:ftshiftmodal";

/**
 * Whoever runs the rota, and nobody else.
 *
 * Gated on the **shifts** permission rather than on a rank, because that
 * permission already means exactly this — "may put a shift on the board" — and
 * a button gated on anything else would be a button that opens a form and then
 * refuses to save it. Whoever's position opens Shifts sees this work.
 */
function mayRoster(
  interaction:
    | ButtonInteraction<"cached">
    | ChatInputCommandInteraction<"cached">
    | ModalSubmitInteraction,
): boolean {
  if (!interaction.inCachedGuild() || !interaction.member) return false;
  return hasFeature(
    interaction.member,
    store.getConfig(interaction.guildId),
    "shifts",
  );
}

const NOT_YOURS =
  "Putting a shift on the board is for whoever runs the rota. You can still take this job on with the button beside it.";

/** The run behind a press, or a word about why there isn't one. */
async function runForShift(
  interaction: ButtonInteraction | ModalSubmitInteraction,
  runId: number,
): Promise<{ run: FarmTaskRunRow; task: FarmTaskRow } | null> {
  if (!interaction.inCachedGuild()) return null;

  const run = store.getFarmTaskRun(runId);
  const task = run ? store.getFarmTask(run.taskId) : null;

  if (!run || run.guildId !== interaction.guildId || !task || run.clearedAt) {
    await interaction.reply({
      content: "That job has gone, so there's nothing to make a shift from.",
      flags: MessageFlags.Ephemeral,
    });
    return null;
  }

  if (!mayRoster(interaction)) {
    await interaction.reply({ content: NOT_YOURS, flags: MessageFlags.Ephemeral });
    return null;
  }

  return { run, task };
}

/**
 * The form, filled in from the job.
 *
 * Everything except the time comes across already written, because the whole
 * point is that somebody looked at a job going past and thought "that wants a
 * crew and an hour set aside" — and having to retype what the job already says
 * is how that thought turns into not bothering.
 */
export async function showShiftModal(
  interaction: ButtonInteraction,
  runId: number,
): Promise<void> {
  const found = await runForShift(interaction, runId);
  if (!found) return;

  const { task } = found;

  const line = (
    id: string,
    label: string,
    style: TextInputStyle,
    options: {
      value?: string | null;
      placeholder?: string;
      required?: boolean;
      max?: number;
    } = {},
  ): ActionRowBuilder<TextInputBuilder> => {
    const input = new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label)
      .setStyle(style)
      .setRequired(options.required ?? false)
      .setMaxLength(options.max ?? 100);

    // Discord counts these to the character and refuses the whole modal over
    // by one, so both are clamped here rather than trusted to be short.
    if (options.value) input.setValue(options.value.slice(0, options.max ?? 100));
    if (options.placeholder) input.setPlaceholder(options.placeholder.slice(0, 100));

    return new ActionRowBuilder<TextInputBuilder>().addComponents(input);
  };

  const modal = new ModalBuilder()
    .setCustomId(`${FARM_SHIFT_MODAL_PREFIX}:${runId}`)
    .setTitle("Make a shift of this job")
    .addComponents(
      line("title", "Title", TextInputStyle.Short, {
        value: task.title,
        required: true,
      }),
      line("starts", "When — UTC", TextInputStyle.Short, {
        required: true,
        placeholder: "12/SEP/2026 18:00, 19:00, or in 2d",
      }),
      line("duration", "How long", TextInputStyle.Short, {
        placeholder: "90, 1h30m or 2h. Blank uses the default.",
        max: 16,
      }),
      line("location", "Where", TextInputStyle.Short, {
        value: task.location,
        max: 120,
      }),
      line("description", "What it is", TextInputStyle.Paragraph, {
        value: task.body,
        max: 900,
      }),
    );

  await interaction.showModal(modal);
}

export async function handleShiftModal(
  interaction: ModalSubmitInteraction,
  runId: number,
): Promise<void> {
  const found = await runForShift(interaction, runId);
  if (!found) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // The same op `/shift create` and the dashboard use, so a shift made from a
  // job is a shift like any other — sign-ups, reminders, attendance, payroll.
  const result = await scheduleOps.schedule(
    interaction.client,
    interaction.user.id,
    interaction.guildId!,
    "shift",
    {
      title: interaction.fields.getTextInputValue("title"),
      starts: interaction.fields.getTextInputValue("starts"),
      duration: interaction.fields.getTextInputValue("duration") || null,
      description: interaction.fields.getTextInputValue("description") || null,
      location: interaction.fields.getTextInputValue("location") || null,
      channelId: null,
    },
  );

  await interaction.editReply({
    content: result.ok
      ? [`Made from **${found.task.title}**.`, ...result.notes].join("\n")
      : result.reason,
    allowedMentions: { users: [] },
  });
}

/**
 * The opt-in toggle under every job.
 *
 * Jobs no longer ping the roles a position grants, so this role is the only
 * thing that gets tapped on the shoulder and people put themselves in it. One
 * button toggles both ways: a shared message cannot label itself per reader, so
 * the reply says which way it went rather than the button claiming to know.
 */
export async function handleNotifyButton(
  interaction: ButtonInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  const roleIds = config.farmTaskPingRoleIds;

  if (roleIds.length === 0) {
    await interaction.reply({
      content:
        "There's no job-pings role set up yet, so there's nothing to put you in. *(Staff: set one under Farm jobs in the settings, or with `/appconfig roles`.)*",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // Holding any of them counts as opted in, so a part-applied change from a
  // previous failure resolves towards off rather than sticking half-on.
  const holds = roleIds.some((roleId) =>
    interaction.member.roles.cache.has(roleId),
  );

  try {
    if (holds) {
      await interaction.member.roles.remove(roleIds, "Opted out of farm job pings");
    } else {
      await interaction.member.roles.add(roleIds, "Opted in to farm job pings");
    }
  } catch {
    await interaction.editReply({
      content:
        "I couldn't change your roles. My own role probably sits below that one. *(Staff: move it higher in Server Settings, Roles.)*",
    });
    return;
  }

  await interaction.editReply({
    content: holds
      ? "Done. You won't be pinged for farm jobs any more. Press it again whenever you want them back."
      : "Done. You'll be pinged when a job comes up. Press it again to stop.",
  });
}

// ---------------------------------------------------------------------------
// Proof posted for staff: Approve and Reject on the post itself
// ---------------------------------------------------------------------------

const PROOF_NEEDS = "Approving proof needs **Manage farm jobs**, which your position doesn't open.";

/** Whether this person may decide the proof, and the proof if so; replies when not. */
async function proofToDecide(
  interaction: ButtonInteraction | ModalSubmitInteraction,
  runId: number,
): Promise<farmProofs.FarmProof | null> {
  if (!interaction.inCachedGuild()) return null;
  if (!hasFeature(interaction.member, store.getConfig(interaction.guildId), "farmtasks.manage")) {
    await interaction.reply({ content: PROOF_NEEDS, flags: MessageFlags.Ephemeral });
    return null;
  }
  const proof = farmProofs.getProof(runId);
  if (!proof || proof.guildId !== interaction.guildId) {
    await interaction.reply({ content: "There's no proof for that job any more.", flags: MessageFlags.Ephemeral });
    return null;
  }
  if (proof.state !== "pending") {
    await interaction.reply({
      content: `That proof was already ${proof.state}${proof.reviewedBy ? ` by <@${proof.reviewedBy}>` : ""}.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
    return null;
  }
  if (proof.doerId === interaction.user.id) {
    await interaction.reply({ content: "Somebody else has to look over your own proof.", flags: MessageFlags.Ephemeral });
    return null;
  }
  return proof;
}

export async function handleProofApprove(interaction: ButtonInteraction, runId: number): Promise<void> {
  const proof = await proofToDecide(interaction, runId);
  if (!proof || !interaction.inCachedGuild()) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await farmPay.reviewProof(interaction.client, interaction.user.id, interaction.guildId, runId, true, "");
  await interaction.editReply({ content: result.ok ? result.notes.join("\n") : result.reason, allowedMentions: { parse: [] } });
}

export async function showProofRejectModal(interaction: ButtonInteraction, runId: number): Promise<void> {
  const proof = await proofToDecide(interaction, runId);
  if (!proof) return;
  const reason = new TextInputBuilder()
    .setCustomId("reason")
    .setLabel("Why not? They're told this")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(300)
    .setPlaceholder("The screenshot doesn't show the job finished, say");
  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`${FARM_PROOF_NO_MODAL_PREFIX}:${runId}`)
      .setTitle(`Reject proof for job #${runId}`.slice(0, 45))
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(reason)),
  );
}

export async function handleProofRejectModal(interaction: ModalSubmitInteraction, runId: number): Promise<void> {
  // Checked again: the proof may have been decided while the form was open.
  const proof = await proofToDecide(interaction, runId);
  if (!proof || !interaction.inCachedGuild()) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await farmPay.reviewProof(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
    runId,
    false,
    interaction.fields.getTextInputValue("reason"),
  );
  await interaction.editReply({ content: result.ok ? result.notes.join("\n") : result.reason, allowedMentions: { parse: [] } });
}
