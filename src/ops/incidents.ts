import { EmbedBuilder, type Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import { buildIncidentEmbed, buildStatusRow } from "../commands/incident.js";
import {
  INCIDENT_META,
  INCIDENT_OUTCOME_META,
  type IncidentOutcome,
  type IncidentRow,
  type IncidentStatus,
} from "../types.js";
import { fail, ok, type OpResult } from "./types.js";
import { dropChannel, dropMessage } from "./discordCleanup.js";

/**
 * Handling an incident report.
 *
 * This existed twice: once behind `/incident status` and once behind the
 * dropdown on the post, and the two had drifted — the dropdown path never
 * recorded `actionTaken` or `outcome`, and logged different details. One
 * implementation, so they cannot disagree again.
 */

/** Rewrites the posted report after a change. */
export async function refreshIncidentPost(
  client: Client,
  incident: IncidentRow,
): Promise<void> {
  if (!incident.channelId || !incident.messageId) return;

  try {
    const channel = await client.channels.fetch(incident.channelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;

    const message = await channel.messages.fetch(incident.messageId);
    await message.edit({
      embeds: [buildIncidentEmbed(incident)],
      components: [buildStatusRow(incident)],
    });
  } catch (error) {
    console.error("[incident] failed to refresh post", error);
  }
}

/**
 * Tells whoever filed it, once it is closed.
 *
 * Reporting shouldn't feel like shouting into a void, so a closing status
 * always reaches the reporter with the outcome attached.
 */
export async function notifyReporter(
  client: Client,
  incident: IncidentRow,
): Promise<void> {
  if (!INCIDENT_META[incident.status].closed) return;

  const user = await client.users.fetch(incident.reporterId).catch(() => null);
  if (!user) return;

  const meta = INCIDENT_META[incident.status];
  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Incident #${incident.sequence} — ${meta.label}`)
    .setColor(meta.color)
    .setDescription(`Your report of **${incident.title}** ${meta.notice}`)
    .setTimestamp();

  if (incident.outcome) {
    embed.addFields({
      name: "Outcome",
      value: `${INCIDENT_OUTCOME_META[incident.outcome as IncidentOutcome].emoji} ${INCIDENT_OUTCOME_META[incident.outcome as IncidentOutcome].label}`,
    });
  }
  if (incident.actionTaken) {
    embed.addFields({
      name: "What was done",
      value: incident.actionTaken.slice(0, 1024),
    });
  }

  await user.send({ embeds: [embed] }).catch(() => undefined);
}

export async function applyIncidentStatus(
  client: Client,
  actorId: string,
  incident: IncidentRow,
  input: {
    status: IncidentStatus;
    actionTaken?: string | null;
    outcome?: IncidentOutcome | null;
  },
): Promise<OpResult<IncidentRow>> {
  const action = input.actionTaken?.trim() || null;
  const outcome = input.outcome ?? null;

  // Nothing to do, but not an error: the dropdown re-fires on re-render.
  if (
    input.status === incident.status &&
    !action &&
    !outcome
  ) {
    return fail(`Already ${INCIDENT_META[input.status].label}.`);
  }

  const updated = store.updateIncident(incident.id, {
    status: input.status,
    handledBy: actorId,
    ...(action ? { actionTaken: action } : {}),
    ...(outcome ? { outcome } : {}),
  })!;

  await refreshIncidentPost(client, updated);
  await notifyReporter(client, updated);

  logAction(client, {
    guildId: incident.guildId,
    actorId,
    action: "incident.status",
    summary: `Incident #${incident.sequence} marked ${INCIDENT_META[input.status].label}`,
    level: "important",
    target: `Incident #${incident.sequence}`,
    details: [
      ...(outcome
        ? [{ name: "Outcome", value: INCIDENT_OUTCOME_META[outcome].label }]
        : []),
      ...(action ? [{ name: "Action taken", value: action }] : []),
    ],
  });

  return ok(updated, [
    `Incident \`#${incident.sequence}\` marked ${INCIDENT_META[input.status].emoji} **${INCIDENT_META[input.status].label}**.`,
    ...(outcome
      ? [
          `Outcome: ${INCIDENT_OUTCOME_META[outcome].emoji} **${INCIDENT_OUTCOME_META[outcome].label}**`,
        ]
      : INCIDENT_META[input.status].closed
        ? ["*Worth recording how it was handled, with an outcome.*"]
        : []),
  ]);
}

/**
 * Deletes an incident report outright, and its Discord post and evidence
 * thread when asked to.
 *
 * In a forum the report is a post of its own, evidence and all, and goes
 * whole. In a text channel the report is a message with the evidence thread
 * hanging off it, and both go.
 */
export async function deleteIncident(
  client: Client,
  actorId: string,
  incident: IncidentRow,
  options: { removePost: boolean },
): Promise<OpResult<null>> {
  // Logged first, like deleting an application: it's all that will be left.
  logAction(client, {
    guildId: incident.guildId,
    actorId,
    action: "incident.delete",
    summary: `Deleted incident #${incident.sequence}: ${incident.title}`,
    level: "important",
    target: `Incident #${incident.sequence}`,
    danger: true,
    details: [
      { name: "Status", value: INCIDENT_META[incident.status].label },
      { name: "Reported by", value: `<@${incident.reporterId}>` },
      { name: "What happened", value: incident.description.slice(0, 1000) },
    ],
  });

  const removed: string[] = [];
  if (options.removePost) {
    const forumPost = incident.threadId !== null && incident.threadId === incident.channelId;
    if (forumPost) {
      if (await dropChannel(client, incident.threadId)) removed.push("its post");
    } else {
      if (await dropChannel(client, incident.threadId)) removed.push("its evidence thread");
      if (await dropMessage(client, incident.channelId, incident.messageId)) removed.push("its post");
    }
  }

  if (!store.deleteIncident(incident.id)) {
    return fail("Couldn't delete it. It may have gone already.");
  }

  const notes = [`🗑️ **Incident #${incident.sequence} — ${incident.title}** has been deleted.`];
  if (options.removePost) {
    notes.push(
      removed.length > 0
        ? `Also deleted ${removed.reverse().join(" and ")} on Discord.`
        : "*There was nothing of it left on Discord to delete.*",
    );
  }
  notes.push("This can't be undone. Its number won't be used again.");
  return ok(null, notes);
}
