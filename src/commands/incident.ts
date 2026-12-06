import {
  ActionRowBuilder,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ChatInputCommandInteraction,
  type Client,
  type ForumChannel,
  type GuildTextBasedChannel,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { hasFeature, mentionRoles } from "../permissions.js";
import { logAction } from "../audit.js";
import { applyIncidentStatus } from "../ops/incidents.js";
import { sanitiseThreadName } from "../naming.js";
import {
  INCIDENT_META,
  INCIDENT_OUTCOME_META,
  INCIDENT_STATUSES,
  isIncidentOutcome,
  isIncidentStatus,
  type IncidentRow,
} from "../types.js";
import { outcomeReply } from "../retry.js";

export const INCIDENT_MODAL_ID = "app:incidentmodal";
export const INCIDENT_STATUS_PREFIX = "app:incidentstatus";

export async function handleIncidentCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const subcommand = interaction.options.getSubcommand();

  // Reporting is open to everyone — barriers to reporting are the last thing
  // you want. Reading and handling reports is staff-only.
  if (subcommand === "report") {
    await showReportModal(interaction);
    return;
  }

  const config = store.getConfig(interaction.guildId);
  const needs = subcommand === "status" ? "incidents.handle" : "incidents.view";
  if (!hasFeature(interaction.member, config, needs)) {
    await interaction.reply({
      content: `That needs **${needs === "incidents.handle" ? "Handle incident reports" : "See incident reports"}**, which your position doesn't open.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (subcommand) {
    case "list":
      await listIncidents(interaction);
      return;
    case "view":
      await viewIncident(interaction);
      return;
    case "status":
      await setStatus(interaction);
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

async function showReportModal(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);

  if (!config.incidentChannelId) {
    await interaction.reply({
      content:
        "Incident reporting isn't set up yet. No channel is configured. Please let a member of staff know.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Discord caps a modal at five inputs, so "where" rides along with "when" to
  // free a slot for evidence — which is worth more than a separate field.
  const modal = new ModalBuilder()
    .setCustomId(INCIDENT_MODAL_ID)
    .setTitle("Incident report")
    .addComponents(
      row("title", "What happened, in a few words", TextInputStyle.Short, true, 100),
      row("occurred", "When and where did it happen?", TextInputStyle.Short, true, 150),
      row("involved", "Who was involved? (optional)", TextInputStyle.Short, false, 200),
      row("description", "Describe it in full", TextInputStyle.Paragraph, true, 1500),
      row(
        "proof",
        "Proof: links, or what you have",
        TextInputStyle.Paragraph,
        true,
        700,
      ),
    );

  await interaction.showModal(modal);
}

function row(
  id: string,
  label: string,
  style: TextInputStyle,
  required: boolean,
  maxLength: number,
): ActionRowBuilder<TextInputBuilder> {
  return new ActionRowBuilder<TextInputBuilder>().addComponents(
    new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label)
      .setStyle(style)
      .setRequired(required)
      .setMaxLength(maxLength),
  );
}

export async function handleIncidentModal(
  interaction: ModalSubmitInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const incident = store.createIncident({
    guildId: interaction.guildId,
    reporterId: interaction.user.id,
    title: interaction.fields.getTextInputValue("title").trim(),
    occurredAt: interaction.fields.getTextInputValue("occurred").trim(),
    location: null,
    involved: interaction.fields.getTextInputValue("involved").trim() || null,
    description: interaction.fields.getTextInputValue("description").trim(),
    proof: interaction.fields.getTextInputValue("proof").trim() || null,
  });

  const published = await publishIncident(interaction.client, incident);
  const thread = published
    ? store.getIncident(incident.id)?.threadId ?? null
    : null;

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: "incident.report",
    summary: `Reported an incident: ${incident.title}`,
    level: "important",
    target: `Incident #${incident.sequence}`,
    details: [
      { name: "When", value: incident.occurredAt },
      ...(incident.location ? [{ name: "Where", value: incident.location }] : []),
    ],
  });

  await interaction.editReply({
    content: [
      `Thank you. Your report has been filed as incident \`#${incident.sequence}\`.`,
      published
        ? "Management have been notified and will look into it."
        : "*⚠️ I couldn't post it to the incident channel. Staff have been alerted and nothing you wrote has been lost.*",
      thread
        ? `\n📎 **Please add your evidence in <#${thread}>.** Screenshots can be attached there.\n(( You can't attach images to a form, which is why there's a thread for it. ))`
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
  });
}

/** Posts the report. A forum gets a thread per incident; text gets a message. */
async function publishIncident(
  client: Client,
  incident: IncidentRow,
): Promise<boolean> {
  const config = store.getConfig(incident.guildId);
  if (!config.incidentChannelId) return false;

  try {
    const channel = await client.channels.fetch(config.incidentChannelId);
    if (!channel) return false;

    const embed = buildIncidentEmbed(incident);
    const components = [buildStatusRow(incident)];
    const ping =
      config.incidentPingRoleIds.length > 0
        ? `${mentionRoles(config.incidentPingRoleIds)}: a new incident has been reported.`
        : undefined;

    if (channel.type === ChannelType.GuildForum) {
      const thread = await (channel as ForumChannel).threads.create({
        name: sanitiseThreadName(
          `[#${incident.sequence}] ${incident.title}`,
          `Incident #${incident.sequence}`,
        ),
        message: {
          content: ping,
          embeds: [embed],
          components,
          allowedMentions: { roles: config.incidentPingRoleIds, users: [] },
        },
        reason: `Incident #${incident.sequence} reported`,
      });

      const starter = await thread.fetchStarterMessage().catch(() => null);
      // A forum post is already a thread, so evidence goes straight in it.
      store.updateIncident(incident.id, {
        channelId: thread.id,
        messageId: starter?.id ?? null,
        threadId: thread.id,
      });
      await postEvidencePrompt(thread, incident);
      return true;
    }

    if (channel.isTextBased() && !channel.isDMBased()) {
      const message = await (channel as GuildTextBasedChannel).send({
        content: ping,
        embeds: [embed],
        components,
        allowedMentions: { roles: config.incidentPingRoleIds, users: [] },
      });

      // In a text channel the message needs a thread hanging off it so evidence
      // has somewhere to live without burying the channel.
      const thread = await message
        .startThread({
          name: sanitiseThreadName(
            `Evidence — #${incident.sequence} ${incident.title}`,
            `Evidence — incident #${incident.sequence}`,
          ),
          autoArchiveDuration: 10080,
          reason: `Evidence for incident #${incident.sequence}`,
        })
        .catch((error: unknown) => {
          console.error("[incident] couldn't open an evidence thread", error);
          return null;
        });

      store.updateIncident(incident.id, {
        channelId: channel.id,
        messageId: message.id,
        threadId: thread?.id ?? null,
      });

      if (thread) await postEvidencePrompt(thread, incident);
      return true;
    }

    return false;
  } catch (error) {
    console.error("[incident] failed to publish", error);
    return false;
  }
}

/**
 * Asks for evidence where it can actually be supplied. A modal can't take an
 * attachment, so the form captures links and this thread takes the screenshots.
 */
async function postEvidencePrompt(
  thread: GuildTextBasedChannel,
  incident: IncidentRow,
): Promise<void> {
  await thread
    .send({
      content: [
        `📎 **Evidence — incident #${incident.sequence}**`,
        `<@${incident.reporterId}>, please attach anything that backs this up here: screenshots, chat logs, video links.`,
        "",
        "(( Attachments can't go in a form, which is why this thread exists. If you have nothing, just say so. A report without proof is still worth filing. ))",
        "",
        "*Staff: keep discussion of this incident in here so the report itself stays readable.*",
      ].join("\n"),
      allowedMentions: { users: [incident.reporterId] },
    })
    .catch((error: unknown) => {
      console.error("[incident] couldn't post the evidence prompt", error);
    });
}

export function buildIncidentEmbed(incident: IncidentRow): EmbedBuilder {
  const meta = INCIDENT_META[incident.status];

  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Incident #${incident.sequence} — ${incident.title}`)
    .setColor(meta.color)
    .setDescription(
      [
        `**Reported by:** <@${incident.reporterId}>`,
        `**When it happened:** ${incident.occurredAt}`,
        incident.location ? `**Where:** ${incident.location}` : "",
        incident.involved ? `**Involved:** ${incident.involved}` : "",
        `**Status:** ${meta.emoji} ${meta.label}`,
        incident.outcome
          ? `**Outcome:** ${INCIDENT_OUTCOME_META[incident.outcome].emoji} ${INCIDENT_OUTCOME_META[incident.outcome].label}`
          : "",
        incident.handledBy ? `**Handled by:** <@${incident.handledBy}>` : "",
        incident.threadId ? `**Evidence:** <#${incident.threadId}>` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .addFields({
      name: "What happened",
      value: incident.description.slice(0, 1024),
    })
    .setFooter({ text: `Filed <t:${Math.floor(incident.createdAt / 1000)}:f>` })
    .setTimestamp(incident.createdAt);

  embed.addFields({
    name: "📎 Proof offered",
    value: incident.proof
      ? incident.proof.slice(0, 1024)
      : "*None given. See the evidence thread.*",
  });

  if (incident.actionTaken) {
    embed.addFields({
      name: "Action taken",
      value: incident.actionTaken.slice(0, 1024),
    });
  }

  return embed;
}

export function buildStatusRow(
  incident: IncidentRow,
): ActionRowBuilder<StringSelectMenuBuilder> {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`${INCIDENT_STATUS_PREFIX}:${incident.id}`)
      .setPlaceholder(`Status: ${INCIDENT_META[incident.status].label}`)
      .addOptions(
        INCIDENT_STATUSES.map((status) =>
          new StringSelectMenuOptionBuilder()
            .setLabel(INCIDENT_META[status].label)
            .setValue(status)
            .setEmoji(INCIDENT_META[status].emoji)
            .setDefault(status === incident.status),
        ),
      ),
  );
}



// ---------------------------------------------------------------------------
// Handling
// ---------------------------------------------------------------------------

export async function handleIncidentStatusSelect(
  interaction: StringSelectMenuInteraction,
  incidentId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const incident = store.getIncident(incidentId);
  if (!incident) {
    await interaction.reply({
      content: "That incident no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(incident.guildId);
  if (!hasFeature(interaction.member, config, "incidents.handle")) {
    await interaction.reply({
      content: "That needs **Handle incident reports**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const next = interaction.values[0] ?? "";
  if (!isIncidentStatus(next) || next === incident.status) {
    await interaction.deferUpdate();
    return;
  }

  await interaction.deferUpdate();

  const result = await applyIncidentStatus(
    interaction.client,
    interaction.user.id,
    incident,
    { status: next },
  );

  if (!result.ok) return;

  await interaction.followUp({
    content: `Marked ${INCIDENT_META[next].emoji} **${INCIDENT_META[next].label}** by <@${interaction.user.id}>.`,
    allowedMentions: { parse: [] },
  });
}

/** Closing an incident is worth telling the person who reported it. */


async function listIncidents(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const status = interaction.options.getString("status");
  const incidents = store.getIncidents(
    interaction.guildId,
    status && isIncidentStatus(status) ? status : undefined,
  );

  if (incidents.length === 0) {
    await interaction.reply({
      content: status ? `No ${status} incidents.` : "No incidents reported.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const lines = incidents.map((incident) => {
    const meta = INCIDENT_META[incident.status];
    const link = incident.channelId ? ` — <#${incident.channelId}>` : "";
    return `\`#${incident.sequence}\` ${meta.emoji} **${incident.title}** · <t:${Math.floor(incident.createdAt / 1000)}:d> · by <@${incident.reporterId}>${link}`;
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle(status ? `Incidents — ${status}` : "Incidents")
        .setColor(INCIDENT_META.open.color)
        .setDescription(lines.join("\n").slice(0, 4000))
        .setFooter({ text: `${incidents.length} report(s)` }),
    ],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

async function viewIncident(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const sequence = interaction.options.getInteger("id", true);
  const incident = store
    .getIncidents(interaction.guildId, undefined, 500)
    .find((row) => row.sequence === sequence);

  if (!incident) {
    await interaction.reply({
      content: `No incident \`#${sequence}\` in this server.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.reply({
    content: incident.channelId ? `<#${incident.channelId}>` : undefined,
    embeds: [buildIncidentEmbed(incident)],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

async function setStatus(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const sequence = interaction.options.getInteger("id", true);
  const status = interaction.options.getString("status", true);
  const action = interaction.options.getString("action-taken");
  const outcome = interaction.options.getString("outcome");

  const incident = store
    .getIncidents(interaction.guildId, undefined, 500)
    .find((row) => row.sequence === sequence);

  if (!incident || !isIncidentStatus(status)) {
    await interaction.reply({
      content: `No incident \`#${sequence}\` in this server.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const outcomeValue =
    outcome && isIncidentOutcome(outcome) ? outcome : null;

  const result = await applyIncidentStatus(
    interaction.client,
    interaction.user.id,
    incident,
    { status, actionTaken: action, outcome: outcomeValue },
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
  });
}
