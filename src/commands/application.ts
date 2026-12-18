import { hireablePostings } from "../positions.js";
import {
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  type ChatInputCommandInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { trackLabel } from "../tracks.js";
import * as closureOps from "../closures.js";
import * as closureStore from "../db/closureStore.js";
import { discordTime, parseAfter, parseShiftStart } from "../shiftTime.js";
import { accessName, hasFeature, isManagement, type Access } from "../permissions.js";
import { postPanel, refreshPanel } from "../panelManager.js";
import { buildApplicationEmbed } from "../review.js";
import { logAction } from "../audit.js";
import * as personnelOps from "../ops/personnel.js";
import * as applicationOps from "../ops/applications.js";
import { env } from "../config.js";

import {
  STATUSES,
  STATUS_META,
  type ApplicationRow,
  type Track,
} from "../types.js";
import { outcomeReply } from "../retry.js";

/** What each subcommand needs. Anything unlisted needs Work on applications. */
const SUBCOMMAND_ACCESS: Record<string, Access> = {
  open: "applications.manage",
  close: "applications.manage",
  "closure:schedule": "applications.manage",
  "closure:cancel": "applications.manage",
  "closure:list": "applications.view",
  filled: "applications.manage",
  panel: "applications.manage",
  refresh: "applications.manage",
  view: "applications.view",
  lookup: "applications.view",
  stats: "applications.view",
};

export async function handleApplicationCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  // A group's subcommands are kept apart by its name: `closure:schedule`.
  const group = interaction.options.getSubcommandGroup(false);
  const subcommand = group ? `${group}:${interaction.options.getSubcommand()}` : interaction.options.getSubcommand();
  const needs = SUBCOMMAND_ACCESS[subcommand] ?? "applications.work";
  if (!hasFeature(interaction.member, config, needs)) {
    await interaction.reply({
      content: `That needs **${accessName(needs)}**, which your position doesn't open.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (subcommand) {
    case "closure:schedule":
      await scheduleClosureCommand(interaction);
      return;
    case "closure:list":
      await listClosuresCommand(interaction);
      return;
    case "closure:cancel":
      await cancelClosureCommand(interaction);
      return;
    case "open":
      await setTrackOpen(interaction, true);
      return;
    case "close":
      await setTrackOpen(interaction, false);
      return;
    case "filled":
      await setPositionFilled(interaction);
      return;
    case "panel":
      await postPanelCommand(interaction);
      return;
    case "refresh":
      await refreshPanelCommand(interaction);
      return;
    case "view":
      await viewApplication(interaction);
      return;
    case "lookup":
      await lookupApplications(interaction);
      return;
    case "stats":
      await showStats(interaction);
      return;
    case "routing":
      await setRoutingNumber(interaction);
      return;
    case "handler":
      await setHandler(interaction);
      return;
    case "recording":
      await sendRecordingLink(interaction);
      return;
    case "interview":
      await arrangeInterview(interaction);
      return;
    case "interview-cancel":
      await callOffInterview(interaction);
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

// --- Scheduled closures ---------------------------------------------------

/** `/application closure schedule`: closed from one time to another, then open again. */
async function scheduleClosureCommand(interaction: ChatInputCommandInteraction<"cached">): Promise<void> {
  const track = interaction.options.getString("track", true);
  const from = parseShiftStart(interaction.options.getString("from", true));
  if (!from.ok) {
    await interaction.reply({ content: `**from:** ${from.error}`, flags: MessageFlags.Ephemeral });
    return;
  }
  const until = parseAfter(interaction.options.getString("until", true), from.startsAt);
  if (!until.ok) {
    await interaction.reply({ content: `**until:** ${until.error}`, flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await closureOps.scheduleClosure(interaction.client, interaction.user.id, interaction.guildId, {
    tracks: track === "both" ? closureOps.ALL_TRACKS : [track as Track],
    startsAt: from.startsAt,
    endsAt: until.startsAt,
    reason: interaction.options.getString("reason", true),
    yearly: interaction.options.getBoolean("yearly") === true,
  });
  if (!result.ok) {
    await interaction.editReply({ content: result.reason });
    return;
  }
  const closure = result.value;
  await interaction.editReply({
    content: [
      ...result.notes,
      `**Closure #${closure.id}:** ${discordTime(closure.startsAt)} → ${discordTime(closure.endsAt)} (${discordTime(closure.startsAt, "R")}).`,
      "-# Anybody partway through an application can still finish it. Cancel with `/application closure cancel`.",
    ].join("\n"),
  });
}

/** `/application closure list`: what's running and what's coming. */
async function listClosuresCommand(interaction: ChatInputCommandInteraction<"cached">): Promise<void> {
  const now = Date.now();
  const list = closureStore.listClosures(interaction.guildId, { now });
  await interaction.reply({
    content: list.length
      ? [
          "**Scheduled closures**",
          ...list.map(
            (closure) =>
              `${closureOps.stateAt(closure, now) === "active" ? "🔒 **Now**" : "🗓️"} **#${closure.id}** ${closureOps.tracksLabel(closure.tracks)} for ${closure.reason}: ${discordTime(closure.startsAt)} → ${discordTime(closure.endsAt)}${closure.yearly ? " · every year" : ""}`,
          ),
        ].join("\n")
      : "No closures scheduled. Add one with `/application closure schedule`.",
    flags: MessageFlags.Ephemeral,
  });
}

/** `/application closure cancel`: called off, and reopened now if it was running. */
async function cancelClosureCommand(interaction: ChatInputCommandInteraction<"cached">): Promise<void> {
  const closure = closureStore.getClosure(interaction.options.getInteger("id", true));
  if (!closure || closure.guildId !== interaction.guildId) {
    await interaction.reply({ content: "There's no closure with that number. See `/application closure list`.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await closureOps.cancelScheduledClosure(interaction.client, interaction.user.id, closure);
  await interaction.editReply({ content: result.ok ? result.notes.join("\n") : result.reason });
}

async function setTrackOpen(
  interaction: ChatInputCommandInteraction<"cached">,
  open: boolean,
): Promise<void> {
  const track = interaction.options.getString("track", true);
  const value = open ? 1 : 0;

  const patch: Record<string, number> = {};
  if (track === "volunteer" || track === "both") patch.volunteerOpen = value;
  if (track === "paid" || track === "both") patch.paidOpen = value;
  if (track === "exempt" || track === "both") patch.exemptOpen = value;

  store.updateConfig(interaction.guildId, patch);

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: open ? "application.opened" : "application.closed",
    summary: `${open ? 'Opened' : 'Closed'} applications (${track})`,
    level: "important",
    details: [{ name: "Track", value: track }],
  });

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const refreshed = await refreshPanel(interaction.client, interaction.guildId);

  const label =
    track === "both"
      ? "All applications"
      : `${trackLabel(track as Track)} applications`;

  await interaction.editReply({
    content: [
      `${label} are now **${open ? "OPEN" : "CLOSED"}**.`,
      refreshed
        ? "The panel has been updated."
        : "*No panel is currently posted. Run `/application panel` to post one.*",
    ].join("\n"),
  });
}

/**
 * One posting filled, or taking applications again.
 *
 * Just that posting: its track stays open for the rest. It goes from the
 * position list in Discord and shows as Filled on the website.
 */
async function setPositionFilled(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const position = interaction.options.getString("position", true).trim();
  const filled = interaction.options.getBoolean("filled") ?? true;
  const config = store.getConfig(interaction.guildId);
  const postings = hireablePostings(config);
  if (!postings.includes(position)) {
    await interaction.reply({
      content: `That isn't a position people apply for. They are: ${postings.join(", ")}.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const already = config.filledPositions.includes(position);
  if (already === filled) {
    await interaction.reply({
      content: `**${position}** is already ${filled ? "marked filled" : "taking applications"}.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const next = filled
    ? postings.filter((name) => name === position || config.filledPositions.includes(name))
    : config.filledPositions.filter((name) => name !== position);
  store.updateConfig(interaction.guildId, { filledPositions: [...next] });

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: filled ? "application.position.filled" : "application.position.reopened",
    summary: filled ? `Marked ${position} filled` : `Opened ${position} to applications again`,
    level: "important",
    details: [{ name: "Filled now", value: next.join(", ") || "none" }],
  });

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const refreshed = await refreshPanel(interaction.client, interaction.guildId);

  await interaction.editReply({
    content: [
      filled
        ? `**${position}** is marked filled. It's no longer offered in Discord and shows as Filled on the website.`
        : `**${position}** is taking applications again, in Discord and on the website.`,
      `Filled now: ${next.length > 0 ? next.join(", ") : "none"}.`,
      refreshed ? "The panel has been updated." : "*No panel is currently posted.*",
    ].join("\n"),
  });
}

async function postPanelCommand(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);
  const channel =
    interaction.options.getChannel("channel") ??
    (config.panelChannelId
      ? await interaction.client.channels.fetch(config.panelChannelId).catch(() => null)
      : null);

  if (!channel || channel.type !== ChannelType.GuildText) {
    await interaction.reply({
      content:
        "Pick a text channel to post the panel in, or set one first with `/appconfig channels panel:#channel`.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    await postPanel(interaction.client, interaction.guildId, channel.id);
    logAction(interaction.client, {
      guildId: interaction.guildId,
      actorId: interaction.user.id,
      action: "config.panel",
      summary: "Posted the application panel",
      level: "minor",
      link: `<#${channel.id}>`,
    });
    await interaction.editReply({
      content: `Panel posted in <#${channel.id}>.`,
    });
  } catch (error) {
    console.error("[command] failed to post panel", error);
    await interaction.editReply({
      content:
        "I couldn't post the panel there. Check I can view and send messages in that channel.",
    });
  }
}

async function refreshPanelCommand(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const refreshed = await refreshPanel(interaction.client, interaction.guildId);

  await interaction.editReply({
    content: refreshed
      ? "Panel refreshed."
      : "There's no panel posted yet (or I can't reach it). Run `/application panel` to post one.",
  });
}

async function viewApplication(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const application = await findByIdOption(interaction);
  if (!application) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const config = store.getConfig(interaction.guildId);
  const answers = store.getAnswerMap(application.id);
  const member = await interaction.guild.members
    .fetch(application.userId)
    .catch(() => null);

  const embed = buildApplicationEmbed(
    config,
    application,
    answers,
    member?.user.tag ?? null,
  );

  const links: string[] = [];
  if (application.staffThreadId) links.push(`Review post: <#${application.staffThreadId}>`);
  if (application.workspaceId) links.push(`Applicant thread: <#${application.workspaceId}>`);

  await interaction.editReply({
    content: links.length > 0 ? links.join(" • ") : undefined,
    embeds: [embed],
  });
}

async function lookupApplications(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const user = interaction.options.getUser("user", true);
  const applications = store.getApplicationsForUser(
    interaction.guildId,
    user.id,
  );

  if (applications.length === 0) {
    await interaction.reply({
      content: `<@${user.id}> hasn't applied yet.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { users: [] },
    });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle(`Applications — ${user.tag}`)
    .setColor(STATUS_META.pending.color)
    .setDescription(applications.map(describeApplication).join("\n"))
    .setFooter({ text: `${applications.length} application(s)` });

  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
  });
}

function describeApplication(application: ApplicationRow): string {
  const meta = STATUS_META[application.status];
  const state =
    application.state === "in_progress"
      ? "✏️ in progress"
      : application.state === "cancelled"
        ? "🚫 cancelled"
        : `${meta.emoji} ${meta.label}`;

  const when = application.submittedAt ?? application.createdAt;
  const link = application.staffThreadId ? ` — <#${application.staffThreadId}>` : "";

  return `\`#${application.sequence}\` **${trackLabel(application.track)}** · ${state} · <t:${Math.floor(when / 1000)}:d>${link}`;
}

/** Manual fallback for when the new hire can't supply the number themselves. */
async function setRoutingNumber(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const number = interaction.options.getString("number", true);
  const application = await findByIdOption(interaction);
  if (!application) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // Shared with the dashboard's personnel page, so the record ends up in the
  // same state and the audit trail reads identically either way.
  const result = await personnelOps.setRoutingNumber(
    interaction.client,
    interaction.user.id,
    application,
    number,
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
  });
}

/**
 * Management putting somebody's name on an application.
 *
 * The rank is checked here rather than by the feature gate at the top: every
 * one of these subcommands needs the applications permission, and this one
 * needs something more on top.
 */
async function setHandler(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);

  if (!isManagement(interaction.member, config)) {
    await interaction.reply({
      content:
        "Handing applications out is management's. You can still claim or release one yourself with the buttons on its post.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const application = await findByIdOption(interaction);
  if (!application) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await applicationOps.assignHandler(
    interaction.client,
    interaction.user.id,
    application,
    interaction.options.getUser("user")?.id ?? null,
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
  });
}

/**
 * The address of the page that takes an interview log.
 *
 * The same thing the **Interview Log** button on the review post hands out,
 * for anybody working from a phone or from a channel the post is not in. The
 * log itself never travels through Discord: a modal caps a field at 4,000
 * characters and a message at 2,000, and an interview is several times either.
 */
async function sendRecordingLink(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const application = await findByIdOption(interaction);
  if (!application) return;

  if (!env.web) {
    await interaction.reply({
      content:
        "The dashboard isn't switched on for this server, and an interview log has nowhere else to go — Discord won't hold one. *(Staff: set `WEB_ENABLED` and the rest of the web settings, then restart.)*",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const filed = store.countInterviewRecordings(application.id);

  await interaction.reply({
    content: [
      `**Interview log — application #${application.sequence}**`,
      `${env.web.publicUrl}/applications/${application.id}/recording`,
      "",
      "Open that and paste the whole scene in. It's kept in full, shown on the record, and never sent to the applicant.",
      ...(filed > 0
        ? [
            "",
            `${filed === 1 ? "One sitting is" : `${filed} sittings are`} already filed, and this adds to them: ${env.web.publicUrl}/applications/${application.id}`,
          ]
        : []),
    ].join("\n"),
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * The application named by an `id:` option, or a complaint about it.
 *
 * Shared by the subcommands that take one. The work each of them then does is
 * in `ops/applications`, alongside the dashboard's, so an interview arranged
 * from a phone in Discord and one arranged from the dashboard put the same
 * thing in the same two diaries and read the same in the log.
 */
/**
 * The application an `id:` option names: its number, the "#12" staff see on
 * its review post, thread and dashboard page. Replies and returns null where
 * there's no such application here.
 */
async function findByIdOption(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<ApplicationRow | null> {
  const number = interaction.options.getInteger("id", true);
  const application = store.getApplicationByNumber(interaction.guildId, number);

  if (!application) {
    await interaction.reply({
      content: `There's no application #${number} in this server.`,
      flags: MessageFlags.Ephemeral,
    });
    return null;
  }

  return application;
}

/** Which application a reply is about, so a mistyped number shows straight away. */
function about(application: ApplicationRow): string {
  return `**Application #${application.sequence}** · <@${application.userId}>`;
}

async function arrangeInterview(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const application = await findByIdOption(interaction);
  if (!application) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await applicationOps.setInterview(
    interaction.client,
    interaction.user.id,
    application,
    {
      when: interaction.options.getString("when", true),
      withId: interaction.options.getUser("with")?.id ?? null,
      location: interaction.options.getString("where"),
      note: interaction.options.getString("note"),
    },
  );

  await interaction.editReply({
    content: `${about(application)}\n${outcomeReply(interaction, result)}`,
    allowedMentions: { parse: [] },
  });
}

async function callOffInterview(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const application = await findByIdOption(interaction);
  if (!application) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await applicationOps.clearInterview(
    interaction.client,
    interaction.user.id,
    application,
  );

  await interaction.editReply({
    content: `${about(application)}\n${outcomeReply(interaction, result)}`,
    allowedMentions: { parse: [] },
  });
}

async function showStats(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const counts = store.countByStatus(interaction.guildId);
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);

  const lines = STATUSES.map((status) => {
    const meta = STATUS_META[status];
    return `${meta.emoji} **${meta.label}** — ${counts.get(status) ?? 0}`;
  });

  const embed = new EmbedBuilder()
    .setTitle("Application statistics")
    .setColor(STATUS_META.under_review.color)
    .setDescription(lines.join("\n"))
    .setFooter({ text: `${total} submitted application(s) in total` });

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}
