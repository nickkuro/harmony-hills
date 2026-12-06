import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type Client,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "./db/store.js";
import { logAction } from "./audit.js";
import {
  DISCIPLINARY_META,
  type DisciplinaryRow,
  type GuildConfig,
} from "./types.js";

/**
 * Disciplinary records, and the OOC activity check.
 *
 * Conduct records are in character — a warning the character receives. The
 * activity check is explicitly out of character: it asks the *player* whether
 * they're still around, and never changes anyone's employment on its own. A
 * non-reply is flagged for a human to decide on, because auto-dismissing
 * someone for missing a DM would be indefensible.
 */

export const ACTIVITY_ACK_PREFIX = "app:actack";
export const ACTIVITY_BREAK_PREFIX = "app:actbreak";

export function buildDisciplinaryEmbed(
  record: DisciplinaryRow,
  config: GuildConfig,
): EmbedBuilder {
  const meta = DISCIPLINARY_META[record.type];

  const lines = [
    `**Issued by:** <@${record.issuedBy}>`,
    `**When:** <t:${Math.floor(record.issuedAt / 1000)}:F>`,
  ];

  if (record.expiresAt) {
    lines.push(`**Expires:** <t:${Math.floor(record.expiresAt / 1000)}:D>`);
  }
  if (record.deadlineAt) {
    lines.push(`**Reply by:** <t:${Math.floor(record.deadlineAt / 1000)}:F>`);
  }
  if (record.state === "voided") {
    lines.push(
      `**Rescinded** by <@${record.voidedBy}>${record.voidReason ? `: *${record.voidReason}*` : ""}`,
    );
  }
  if (record.state === "acknowledged" && record.acknowledgedAt) {
    lines.push(
      `**Answered:** <t:${Math.floor(record.acknowledgedAt / 1000)}:R>`,
    );
  }
  if (record.state === "no_response") {
    lines.push("**No reply before the deadline.**");
  }

  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} ${meta.label}`)
    .setColor(record.state === "voided" ? 0x6b7280 : meta.color)
    .setDescription(
      [`**Member:** <@${record.userId}>`, ...lines].join("\n"),
    )
    .addFields({ name: "Reason", value: record.reason.slice(0, 1024) })
    .setFooter({ text: `${config.organisationName} • Record #${record.id}` })
    .setTimestamp(record.issuedAt);

  if (record.notes) {
    embed.addFields({ name: "Notes", value: record.notes.slice(0, 1024) });
  }

  return embed;
}

/** Posts a record to the disciplinary channel, if one is configured. */
export async function fileDisciplinary(
  client: Client,
  record: DisciplinaryRow,
): Promise<boolean> {
  const config = store.getConfig(record.guildId);
  if (!config.disciplinaryChannelId) return false;

  try {
    const channel = await client.channels.fetch(config.disciplinaryChannelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return false;

    const message = await (channel as GuildTextBasedChannel).send({
      embeds: [buildDisciplinaryEmbed(record, config)],
      allowedMentions: { parse: [] },
    });
    // Kept so deleting the record can take its post with it.
    store.setDisciplinaryPost(record.id, channel.id, message.id);
    return true;
  } catch (error) {
    console.error("[discipline] failed to file record", error);
    return false;
  }
}

/**
 * Tells the member about a conduct record. Best-effort — a closed DM must not
 * stop the record existing.
 */
export async function notifyMember(
  client: Client,
  record: DisciplinaryRow,
): Promise<boolean> {
  const config = store.getConfig(record.guildId);
  const meta = DISCIPLINARY_META[record.type];
  const guild = await client.guilds.fetch(record.guildId).catch(() => null);
  const user = await client.users.fetch(record.userId).catch(() => null);
  if (!user) return false;

  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} ${meta.label}`)
    .setColor(meta.color)
    .setDescription(
      meta.counts
        ? `This has been added to your record with ${config.organisationName}. If you believe it's mistaken, speak to a supervisor.`
        : `This has been noted on your record with ${config.organisationName}.`,
    )
    .addFields({ name: "Reason", value: record.reason.slice(0, 1024) })
    .setFooter({
      text: `${guild?.name ?? config.organisationName} • Record #${record.id}`,
    })
    .setTimestamp(record.issuedAt);

  return user
    .send({ embeds: [embed] })
    .then(() => true)
    .catch(() => false);
}

// ---------------------------------------------------------------------------
// Activity checks
// ---------------------------------------------------------------------------

/**
 * DMs the member an out-of-character prompt with two buttons. Returns false if
 * the DM couldn't be delivered, which is itself worth telling staff about.
 */
export async function sendActivityCheck(
  client: Client,
  record: DisciplinaryRow,
): Promise<boolean> {
  const config = store.getConfig(record.guildId);
  const guild = await client.guilds.fetch(record.guildId).catch(() => null);
  const user = await client.users.fetch(record.userId).catch(() => null);
  if (!user) return false;

  const deadline = record.deadlineAt
    ? `<t:${Math.floor(record.deadlineAt / 1000)}:F> (<t:${Math.floor(record.deadlineAt / 1000)}:R>)`
    : "soon";

  const embed = new EmbedBuilder()
    .setTitle("📡 Activity Check ((OOC))")
    .setColor(DISCIPLINARY_META.activity_check.color)
    .setDescription(
      [
        `(( This is an out-of-character check from **${guild?.name ?? config.organisationName}**. We're just making sure you're still around. ))`,
        "",
        `(( Please answer by **${deadline}**. ))`,
        "",
        "(( Nothing happens automatically if you don't reply. It's flagged for a human to look at, and taking a break is a perfectly fine answer. ))",
      ].join("\n"),
    );

  if (record.reason && record.reason !== "Routine activity check") {
    embed.addFields({ name: "Note from staff", value: record.reason.slice(0, 1024) });
  }

  const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${ACTIVITY_ACK_PREFIX}:${record.id}`)
      .setLabel("I'm still active")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${ACTIVITY_BREAK_PREFIX}:${record.id}`)
      .setLabel("Taking a break")
      .setEmoji("🌙")
      .setStyle(ButtonStyle.Secondary),
  );

  return user
    .send({ embeds: [embed], components: [buttons] })
    .then(() => true)
    .catch(() => false);
}

/** Handles either button on an activity check DM. */
export async function handleActivityResponse(
  interaction: ButtonInteraction,
  recordId: number,
  stillActive: boolean,
): Promise<void> {
  const record = store.getDisciplinary(recordId);

  if (!record) {
    await interaction.reply({
      content: "(( That check no longer exists. ))",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (record.userId !== interaction.user.id) {
    await interaction.reply({
      content: "(( That isn't your activity check. ))",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (record.state !== "pending") {
    await interaction.update({ components: [] });
    return;
  }

  // The answer is kept on the same record rather than a new one, so the check
  // and what came back stay together.
  const updated = store.updateDisciplinary(record.id, {
    state: "acknowledged",
    acknowledgedAt: Date.now(),
    notes: stillActive
      ? "Answered: still active."
      : "Answered: taking a break.",
  })!;

  await interaction.update({ components: [] });
  await interaction.followUp({
    content: stillActive
      ? "(( Thanks, you're marked as active. Nothing else to do. ))"
      : "(( Thanks for letting us know. Staff have been told you're taking a break. Nothing happens to your record automatically. ))",
  });

  const config = store.getConfig(record.guildId);
  await announceActivityResult(
    interaction.client,
    updated,
    config,
    stillActive ? "still active" : "taking a break",
  );

  logAction(interaction.client, {
    guildId: record.guildId,
    actorId: interaction.user.id,
    action: "discipline.activity_response",
    summary: `Answered an activity check: ${stillActive ? "still active" : "taking a break"}`,
    level: "important",
    target: `Record #${record.id}`,
    targetUserId: record.userId,
  });
}

async function announceActivityResult(
  client: Client,
  record: DisciplinaryRow,
  config: GuildConfig,
  answer: string,
): Promise<void> {
  if (!config.disciplinaryChannelId) return;

  try {
    const channel = await client.channels.fetch(config.disciplinaryChannelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;

    await (channel as GuildTextBasedChannel).send({
      content: `📡 <@${record.userId}> answered their activity check: **${answer}**. *(Record #${record.id})*`,
      allowedMentions: { parse: [] },
    });
  } catch {
    // Channel unreachable; the record itself still carries the answer.
  }
}

/**
 * Flags activity checks nobody answered.
 *
 * Deliberately does not change employment standing — it marks the record and
 * tells staff, leaving the decision to a person.
 */
export async function sweepActivityChecks(client: Client): Promise<void> {
  for (const record of store.getOverdueActivityChecks()) {
    store.updateDisciplinary(record.id, { state: "no_response" });

    const config = store.getConfig(record.guildId);
    if (!config.disciplinaryChannelId) continue;

    try {
      const channel = await client.channels.fetch(config.disciplinaryChannelId);
      if (!channel || !channel.isTextBased() || channel.isDMBased()) continue;

      await (channel as GuildTextBasedChannel).send({
        content: [
          `📡 <@${record.userId}> didn't answer their activity check by the deadline. *(Record #${record.id})*`,
          "Nothing has changed on their record. Decide what to do with `/personnel status`.",
        ].join("\n"),
        allowedMentions: { parse: [] },
      });
    } catch {
      // Nothing more to do; the record is already flagged.
    }
  }
}

/** Lapses conduct records that have passed their expiry date. */
export function sweepExpiredDisciplinary(): void {
  for (const record of store.getLapsedDisciplinary()) {
    store.updateDisciplinary(record.id, { state: "expired" });
  }
}

/** True when the configured channel exists and can be posted to. */
export async function disciplinaryChannelUsable(
  client: Client,
  config: GuildConfig,
): Promise<boolean> {
  if (!config.disciplinaryChannelId) return false;
  const channel = await client.channels
    .fetch(config.disciplinaryChannelId)
    .catch(() => null);
  return Boolean(channel && channel.isTextBased() && !channel.isDMBased());
}
