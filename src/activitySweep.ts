import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
} from "discord.js";
import * as store from "./db/store.js";
import { logAction } from "./audit.js";
import { sendActivityCheck } from "./discipline.js";
import { hasFeature } from "./permissions.js";
import { newPendingId } from "./ids.js";
import {
  DISCIPLINARY_META,
  EMPLOYMENT_STATUS_META,
  isEmploymentStatus,
  type ApplicationRow,
  type DisciplinaryRow,
  type EmploymentStatus,
} from "./types.js";

/**
 * Checking the whole roster at once.
 *
 * Doing this one person at a time is the reason it never gets done, so this
 * takes the roster in a single pass. It is still the most outward-facing thing
 * the bot does — a DM to every member of staff — so it previews who would be
 * contacted and waits for a confirmation before sending anything.
 */

export const SWEEP_CONFIRM_PREFIX = "app:acsweep";
export const SWEEP_CANCEL_PREFIX = "app:acsweepx";

const SWEEP_COLOUR = DISCIPLINARY_META.activity_check.color;

/** How long a previewed sweep stays confirmable. */
const SWEEP_TTL_MS = 5 * 60_000;

/**
 * Discord's DM rate limit is generous but not unlimited, and a burst of them
 * looks like spam. A short gap keeps a large roster inside safe territory.
 */
const DM_GAP_MS = 1_100;

/** Matches the note `handleActivityResponse` writes for the break answer. */
const BREAK_NOTE = /taking a break/i;

interface PendingSweep {
  guildId: string;
  actorId: string;
  userIds: string[];
  days: number;
  note: string | null;
  expiresAt: number;
}

const pendingSweeps = new Map<string, PendingSweep>();

function stash(sweep: Omit<PendingSweep, "expiresAt">): string {
  const now = Date.now();
  for (const [key, value] of pendingSweeps) {
    if (value.expiresAt <= now) pendingSweeps.delete(key);
  }

  const id = newPendingId();
  pendingSweeps.set(id, { ...sweep, expiresAt: now + SWEEP_TTL_MS });
  return id;
}

interface Candidate {
  record: ApplicationRow;
  name: string;
}

interface SkipReason {
  name: string;
  why: string;
}

/**
 * Works out who a sweep would contact.
 *
 * Anyone already mid-check is left alone, as is anyone who answered inside the
 * quiet window: nagging somebody who confirmed last week is how a check stops
 * being taken seriously.
 */
export function planSweep(
  guildId: string,
  options: {
    statuses: EmploymentStatus[];
    quietDays: number;
  },
): { candidates: Candidate[]; skipped: SkipReason[] } {
  const candidates: Candidate[] = [];
  const skipped: SkipReason[] = [];

  const quietSince = Date.now() - options.quietDays * 86_400_000;
  // One query covers the whole roster; a per-person lookup would be N queries.
  const recentChecks = store.getActivityChecks(guildId, quietSince);
  const latestByUser = new Map<string, DisciplinaryRow>();
  for (const check of recentChecks) {
    if (!latestByUser.has(check.userId)) latestByUser.set(check.userId, check);
  }

  for (const status of options.statuses) {
    for (const record of store.getRoster(guildId, status)) {
      const answers = store.getAnswerMap(record.id);
      const name =
        [answers.get("first_name"), answers.get("surname")]
          .filter(Boolean)
          .join(" ")
          .trim() || `<@${record.userId}>`;

      const existing = latestByUser.get(record.userId);
      if (existing?.state === "pending") {
        skipped.push({ name, why: "already waiting on a check" });
        continue;
      }
      if (existing) {
        skipped.push({
          name,
          why: `answered <t:${Math.floor(existing.issuedAt / 1000)}:R>`,
        });
        continue;
      }

      candidates.push({ record, name });
    }
  }

  return { candidates, skipped };
}

export async function handleActivitySweep(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);
  const days = interaction.options.getInteger("days") ?? config.activityCheckDays;
  const quietDays = interaction.options.getInteger("quiet-days") ?? 30;
  const note = interaction.options.getString("note");
  const statusOption = interaction.options.getString("status");

  // Former staff are never swept: they've left, and asking whether they're
  // still around would be a strange message to receive.
  const statuses: EmploymentStatus[] =
    statusOption && isEmploymentStatus(statusOption)
      ? [statusOption]
      : (["active", "probation"] as EmploymentStatus[]);

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const { candidates, skipped } = planSweep(interaction.guildId, {
    statuses,
    quietDays,
  });

  const scope = statuses
    .map((status) => `${EMPLOYMENT_STATUS_META[status].emoji} ${EMPLOYMENT_STATUS_META[status].label}`)
    .join(", ");

  if (candidates.length === 0) {
    await interaction.editReply({
      content: [
        `Nobody to check under ${scope}.`,
        skipped.length > 0
          ? `${skipped.length} skipped: ${skipped.slice(0, 10).map((entry) => `${entry.name} (${entry.why})`).join(", ")}`
          : "The roster is empty for that filter.",
      ].join("\n"),
    });
    return;
  }

  const token = stash({
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    userIds: candidates.map((entry) => entry.record.userId),
    days,
    note,
  });

  const embed = new EmbedBuilder()
    .setTitle("📡 Activity sweep — ready to send")
    .setColor(SWEEP_COLOUR)
    .setDescription(
      [
        `**${candidates.length}** ${candidates.length === 1 ? "person" : "people"} will be DMed an out-of-character check.`,
        `**Scope:** ${scope}`,
        `**They have:** ${days} day${days === 1 ? "" : "s"} to answer`,
        `**Left alone:** anyone checked in the last ${quietDays} days`,
        note ? `**Note to them:** ${note}` : "",
        "",
        `This takes about ${Math.ceil((candidates.length * DM_GAP_MS) / 1000)}s to send, so the DMs land steadily rather than as a burst.`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .addFields({
      name: `Will be checked (${candidates.length})`,
      value: truncateList(candidates.map((entry) => entry.name)),
    });

  if (skipped.length > 0) {
    embed.addFields({
      name: `Skipped (${skipped.length})`,
      value: truncateList(skipped.map((entry) => `${entry.name} — ${entry.why}`)),
    });
  }

  await interaction.editReply({
    embeds: [embed],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${SWEEP_CONFIRM_PREFIX}:${token}`)
          .setLabel(`Send ${candidates.length} check${candidates.length === 1 ? "" : "s"}`)
          .setEmoji("📡")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`${SWEEP_CANCEL_PREFIX}:${token}`)
          .setLabel("Cancel")
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
  });
}

export async function handleSweepCancel(
  interaction: ButtonInteraction,
  token: string,
): Promise<void> {
  pendingSweeps.delete(token);
  await interaction.update({
    content: "Cancelled. Nothing was sent.",
    embeds: [],
    components: [],
  });
}

export async function handleSweepConfirm(
  interaction: ButtonInteraction,
  token: string,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const sweep = pendingSweeps.get(token);
  if (!sweep || sweep.expiresAt <= Date.now()) {
    pendingSweeps.delete(token);
    await interaction.update({
      content: "That sweep expired before it was confirmed, so nothing was sent. Run it again.",
      embeds: [],
      components: [],
    });
    return;
  }

  if (interaction.user.id !== sweep.actorId) {
    await interaction.reply({
      content: "Only whoever started this sweep can send it.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(sweep.guildId);
  if (!hasFeature(interaction.member, config, "discipline.issue")) {
    await interaction.reply({
      content: "Activity checks need **File conduct records**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Consumed straight away so a double-click can't send twice.
  pendingSweeps.delete(token);

  await interaction.update({
    content: `📡 Sending ${sweep.userIds.length} check${sweep.userIds.length === 1 ? "" : "s"}…`,
    embeds: [],
    components: [],
  });

  const result = await runSweep(interaction.client, sweep);

  const embed = new EmbedBuilder()
    .setTitle("📡 Activity sweep sent")
    .setColor(SWEEP_COLOUR)
    .setDescription(
      [
        `✅ **${result.delivered}** delivered`,
        result.failed.length > 0
          ? `❌ **${result.failed.length}** couldn't be DMed, and are marked as no reply straight away`
          : "",
        "",
        `They have ${sweep.days} day${sweep.days === 1 ? "" : "s"}. Anyone who doesn't answer is flagged to the disciplinary channel, and nothing happens to their record automatically.`,
      ]
        .filter(Boolean)
        .join("\n"),
    );

  if (result.failed.length > 0) {
    embed.addFields({
      name: "DMs closed",
      value: truncateList(result.failed.map((id) => `<@${id}>`)),
    });
  }

  await interaction.followUp({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

async function runSweep(
  client: Client,
  sweep: PendingSweep,
): Promise<{ delivered: number; failed: string[] }> {
  let delivered = 0;
  const failed: string[] = [];
  const deadlineAt = Date.now() + sweep.days * 86_400_000;

  for (const [index, userId] of sweep.userIds.entries()) {
    const record = store.getPersonnelRecord(sweep.guildId, userId);
    const created = store.createDisciplinary({
      guildId: sweep.guildId,
      userId,
      applicationId: record?.id ?? null,
      type: "activity_check",
      reason: sweep.note ?? "Routine activity check",
      notes: null,
      issuedBy: sweep.actorId,
      expiresAt: null,
      deadlineAt,
      state: "pending",
    });

    const sent = await sendActivityCheck(client, created);
    if (sent) {
      delivered += 1;
    } else {
      // A check nobody could receive shouldn't sit waiting for a reply.
      store.updateDisciplinary(created.id, { state: "no_response" });
      failed.push(userId);
    }

    if (index < sweep.userIds.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, DM_GAP_MS));
    }
  }

  logAction(client, {
    guildId: sweep.guildId,
    actorId: sweep.actorId,
    action: "discipline.activity_sweep",
    summary: `Swept ${sweep.userIds.length} people for activity`,
    level: "important",
    details: [
      { name: "Delivered", value: String(delivered) },
      { name: "DMs closed", value: String(failed.length) },
      { name: "Deadline", value: `${sweep.days} days` },
      ...(sweep.note ? [{ name: "Note", value: sweep.note }] : []),
    ],
  });

  return { delivered, failed };
}

/**
 * How the last round went.
 *
 * Sending checks is only half of it: without somewhere to read the answers back
 * the sweep is a pile of DMs nobody collates.
 */
export async function handleActivityReport(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const days = interaction.options.getInteger("days") ?? 30;
  const since = Date.now() - days * 86_400_000;
  const checks = store.getActivityChecks(interaction.guildId, since);

  if (checks.length === 0) {
    await interaction.reply({
      content: `No activity checks in the last ${days} days. Start one with \`/personnel activity-sweep\`.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Only the newest per person, so a re-checked member appears once.
  const latest = new Map<string, DisciplinaryRow>();
  for (const check of checks) {
    if (!latest.has(check.userId)) latest.set(check.userId, check);
  }

  const buckets: Record<string, string[]> = {
    active: [],
    break: [],
    pending: [],
    no_response: [],
  };

  for (const check of latest.values()) {
    const line = `<@${check.userId}>`;
    if (check.state === "pending") {
      buckets.pending!.push(line);
    } else if (check.state === "no_response") {
      buckets.no_response!.push(line);
    } else if (check.state === "acknowledged") {
      // Both answers land on "acknowledged"; which button they pressed is only
      // recorded in the note, so that's what separates them.
      if (BREAK_NOTE.test(check.notes ?? "")) buckets.break!.push(line);
      else buckets.active!.push(line);
    } else {
      buckets.pending!.push(line);
    }
  }

  const embed = new EmbedBuilder()
    .setTitle(`📡 Activity checks — last ${days} days`)
    .setColor(SWEEP_COLOUR)
    .setDescription(
      `**${latest.size}** ${latest.size === 1 ? "person" : "people"} checked. Nothing here changes anyone's standing on its own; use \`/personnel status\` when you've decided.`,
    );

  const sections: [string, string[]][] = [
    [`✅ Still active (${buckets.active!.length})`, buckets.active!],
    [`🌙 Taking a break (${buckets.break!.length})`, buckets.break!],
    [`🕓 Yet to answer (${buckets.pending!.length})`, buckets.pending!],
    [`⚠️ No reply (${buckets.no_response!.length})`, buckets.no_response!],
  ];

  for (const [name, entries] of sections) {
    if (entries.length === 0) continue;
    embed.addFields({ name, value: truncateList(entries) });
  }

  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

/** Keeps a list inside an embed field, saying how many were left out. */
function truncateList(entries: string[]): string {
  const text = entries.join(", ");
  if (text.length <= 1024) return text || "*none*";

  const kept: string[] = [];
  let length = 0;
  for (const entry of entries) {
    if (length + entry.length + 2 > 950) break;
    kept.push(entry);
    length += entry.length + 2;
  }
  return `${kept.join(", ")} … and ${entries.length - kept.length} more`;
}
