import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type TextChannel,
} from "discord.js";
import * as store from "./db/store.js";
import { logAction } from "./audit.js";
import { hasFeature } from "./permissions.js";
import { newPendingId } from "./ids.js";
import {
  buildPersonnelContainer,
  filePersonnelRecord,
  syncPersonnelThreadName,
} from "./personnel.js";
import {
  EMPLOYMENT_STATUSES,
  type ApplicationRow,
  type EmploymentStatus,
} from "./types.js";

/**
 * Bringing every filed record up to the current layout.
 *
 * Records posted before Components V2 were sent as embeds. A message can gain
 * the V2 flag on an edit but never lose it, so most old records convert in
 * place. Where an edit is refused the record is re-posted and the stored
 * message id repointed, which is why this exists as a command rather than
 * something that quietly happens on the next update.
 */

export const REBUILD_CONFIRM_PREFIX = "app:rebuild";
export const REBUILD_CANCEL_PREFIX = "app:rebuildx";

const REBUILD_COLOUR = 0x8b5cf6;
const REBUILD_TTL_MS = 5 * 60_000;

/** Gap between edits, to stay clear of the per-channel edit rate limit. */
const EDIT_GAP_MS = 900;

interface PendingRebuild {
  guildId: string;
  actorId: string;
  applicationIds: number[];
  rename: boolean;
  expiresAt: number;
}

const pending = new Map<string, PendingRebuild>();

function stash(job: Omit<PendingRebuild, "expiresAt">): string {
  const now = Date.now();
  for (const [key, value] of pending) {
    if (value.expiresAt <= now) pending.delete(key);
  }
  const id = newPendingId();
  pending.set(id, { ...job, expiresAt: now + REBUILD_TTL_MS });
  return id;
}

export interface RebuildOutcome {
  /** Edited in place, keeping its message id. */
  updated: number;
  /** Re-posted because the old message couldn't be edited or was gone. */
  reposted: number;
  /** Had no record filed, so one was created. */
  filed: number;
  /** Threads re-titled to match the current template. */
  renamed: number;
  failed: { name: string; why: string }[];
}

/** Everyone with a record worth touching, oldest first so numbering is stable. */
export function rebuildTargets(
  guildId: string,
  statuses: EmploymentStatus[],
): ApplicationRow[] {
  const seen = new Set<number>();
  const out: ApplicationRow[] = [];

  for (const status of statuses) {
    for (const record of store.getRoster(guildId, status)) {
      if (seen.has(record.id)) continue;
      seen.add(record.id);
      out.push(record);
    }
  }

  return out.sort((a, b) => a.sequence - b.sequence);
}

export async function handleRebuildCommand(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const statusOption = interaction.options.getString("status");
  const rename = interaction.options.getBoolean("rename") ?? false;
  const includeFormer = interaction.options.getBoolean("include-former") ?? false;

  const statuses: EmploymentStatus[] = statusOption
    ? [statusOption as EmploymentStatus]
    : includeFormer
      ? [...EMPLOYMENT_STATUSES]
      : ([
          "active",
          "probation",
          "reduced",
          "on_leave",
          "long_leave",
          "suspended",
        ] as EmploymentStatus[]);

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const config = store.getConfig(interaction.guildId);
  if (!config.personnelChannelId) {
    await interaction.editReply({
      content:
        "No personnel channel is set, so there's nowhere to file records. Set one with `/appconfig channels personnel:`.",
    });
    return;
  }

  const targets = rebuildTargets(interaction.guildId, statuses);
  if (targets.length === 0) {
    await interaction.editReply({
      content: "No personnel records match that filter.",
    });
    return;
  }

  const missing = targets.filter((record) => !record.personnelMessageId).length;

  const token = stash({
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    applicationIds: targets.map((record) => record.id),
    rename,
  });

  const embed = new EmbedBuilder()
    .setTitle("🧱 Rebuild personnel records")
    .setColor(REBUILD_COLOUR)
    .setDescription(
      [
        `**${targets.length}** record${targets.length === 1 ? "" : "s"} will be rewritten to the current layout, including the OOC block.`,
        missing > 0
          ? `**${missing}** of those have never been filed and will be created.`
          : "",
        rename ? "Threads will also be re-titled from the current template." : "",
        "",
        `This takes about ${Math.ceil((targets.length * EDIT_GAP_MS) / 1000)}s.`,
        "",
        "*Records are rewritten from what's stored, so nothing is invented and nothing is lost. Any that can't be edited in place are re-posted and the old message removed.*",
      ]
        .filter(Boolean)
        .join("\n"),
    );

  await interaction.editReply({
    embeds: [embed],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${REBUILD_CONFIRM_PREFIX}:${token}`)
          .setLabel(`Rebuild ${targets.length}`)
          .setEmoji("🧱")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`${REBUILD_CANCEL_PREFIX}:${token}`)
          .setLabel("Cancel")
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
  });
}

export async function handleRebuildCancel(
  interaction: ButtonInteraction,
  token: string,
): Promise<void> {
  pending.delete(token);
  await interaction.update({
    content: "Cancelled. Nothing was changed.",
    embeds: [],
    components: [],
  });
}

export async function handleRebuildConfirm(
  interaction: ButtonInteraction,
  token: string,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const job = pending.get(token);
  if (!job || job.expiresAt <= Date.now()) {
    pending.delete(token);
    await interaction.update({
      content: "That rebuild expired before it was confirmed. Run it again.",
      embeds: [],
      components: [],
    });
    return;
  }

  if (interaction.user.id !== job.actorId) {
    await interaction.reply({
      content: "Only whoever started this rebuild can run it.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(job.guildId);
  if (!hasFeature(interaction.member, config, "personnel.edit")) {
    await interaction.reply({
      content: "That needs **Edit records**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  pending.delete(token);

  await interaction.update({
    content: `🧱 Rebuilding ${job.applicationIds.length} record${job.applicationIds.length === 1 ? "" : "s"}…`,
    embeds: [],
    components: [],
  });

  const outcome = await runRebuild(interaction.client, job);

  const embed = new EmbedBuilder()
    .setTitle("🧱 Personnel records rebuilt")
    .setColor(REBUILD_COLOUR)
    .setDescription(
      [
        `✏️ **${outcome.updated}** updated in place`,
        outcome.reposted > 0 ? `♻️ **${outcome.reposted}** re-posted` : "",
        outcome.filed > 0 ? `🆕 **${outcome.filed}** filed for the first time` : "",
        outcome.renamed > 0 ? `🏷️ **${outcome.renamed}** threads re-titled` : "",
        outcome.failed.length > 0
          ? `⚠️ **${outcome.failed.length}** couldn't be done`
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );

  if (outcome.failed.length > 0) {
    embed.addFields({
      name: "Needs a look",
      value: outcome.failed
        .slice(0, 10)
        .map((entry) => `• **${entry.name}** — ${entry.why}`)
        .join("\n")
        .slice(0, 1024),
    });
  }

  await interaction.followUp({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

async function runRebuild(
  client: Client,
  job: PendingRebuild,
): Promise<RebuildOutcome> {
  const outcome: RebuildOutcome = {
    updated: 0,
    reposted: 0,
    filed: 0,
    renamed: 0,
    failed: [],
  };

  const config = store.getConfig(job.guildId);

  for (const [index, id] of job.applicationIds.entries()) {
    const record = store.getApplication(id);
    if (!record) continue;

    const answers = store.getAnswerMap(record.id);
    const name =
      [answers.get("first_name"), answers.get("surname")]
        .filter(Boolean)
        .join(" ")
        .trim() || `#${record.sequence}`;

    try {
      const result = await rebuildOne(client, record, config.personnelChannelId);
      if (result === "updated") outcome.updated += 1;
      else if (result === "reposted") outcome.reposted += 1;
      else if (result === "filed") outcome.filed += 1;
      else outcome.failed.push({ name, why: result });

      if (job.rename && result !== "filed") {
        const renamed = await syncPersonnelThreadName(
          client,
          store.getApplication(record.id) ?? record,
        );
        if ("changed" in renamed && renamed.changed) outcome.renamed += 1;
      }
    } catch (error) {
      console.error("[personnel] rebuild failed", error);
      outcome.failed.push({ name, why: "unexpected error, see the logs" });
    }

    if (index < job.applicationIds.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, EDIT_GAP_MS));
    }
  }

  logAction(client, {
    guildId: job.guildId,
    actorId: job.actorId,
    action: "personnel.rebuild",
    summary: `Rebuilt ${job.applicationIds.length} personnel records`,
    level: "important",
    details: [
      { name: "Updated", value: String(outcome.updated) },
      { name: "Re-posted", value: String(outcome.reposted) },
      { name: "Filed", value: String(outcome.filed) },
      { name: "Failed", value: String(outcome.failed.length) },
    ],
  });

  return outcome;
}

type RebuildResult = "updated" | "reposted" | "filed" | string;

/**
 * Rewrites one record.
 *
 * Tries an in-place edit first, since keeping the message id keeps every link
 * and pin pointing at the record. Discord's docs confirm the V2 flag can't be
 * removed but don't say whether it can be added on edit, so a refusal is
 * treated as expected rather than exceptional and falls through to re-posting.
 */
async function rebuildOne(
  client: Client,
  record: ApplicationRow,
  personnelChannelId: string | null,
): Promise<RebuildResult> {
  if (!record.personnelMessageId) {
    const filed = await filePersonnelRecord(client, record);
    if (!filed) return "no personnel channel configured";
    return filed.ok ? "filed" : filed.note.replace(/^⚠️\s*/, "");
  }

  const config = store.getConfig(record.guildId);
  const channelId = record.personnelThreadId ?? personnelChannelId;
  if (!channelId) return "no personnel channel configured";

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    return "the personnel channel is gone";
  }

  const guild = await client.guilds.fetch(record.guildId);
  const member = await guild.members.fetch(record.userId).catch(() => null);
  const container = buildPersonnelContainer(
    config,
    record,
    store.getAnswerMap(record.id),
    member,
  );

  const message = await channel.messages
    .fetch(record.personnelMessageId)
    .catch(() => null);

  if (message) {
    try {
      await message.edit({
        components: [container],
        embeds: [],
        content: null,
        flags: MessageFlags.IsComponentsV2,
      });
      return "updated";
    } catch {
      // Falls through to re-posting below.
    }
  }

  // Either the old message is gone, or it refused the flag. Post a fresh one
  // and repoint the record at it.
  const posted = await (channel as TextChannel)
    .send({ components: [container], flags: MessageFlags.IsComponentsV2 })
    .catch(() => null);

  if (!posted) return "couldn't post in the personnel channel";

  store.updateApplication(record.id, { personnelMessageId: posted.id });

  // The superseded copy is deleted so two contradictory records can't sit side
  // by side. A forum starter message can't be removed without taking the whole
  // thread with it, so that one is left alone.
  if (message && !message.thread?.id && message.id !== posted.id) {
    const isStarter =
      channel.isThread() && channel.id === message.id;
    if (!isStarter) await message.delete().catch(() => undefined);
  }

  return "reposted";
}
