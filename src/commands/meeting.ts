import {
  EmbedBuilder,
  MessageFlags,
  type ChatInputCommandInteraction,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "./../db/store.js";
import { accessName, hasFeature } from "../permissions.js";
import { logAction } from "../audit.js";
import * as scheduleOps from "../ops/schedule.js";
import { accessForSubcommand, buildShiftEmbed, refreshShiftPost } from "../shifts.js";
import {
  discordTime,
} from "../shiftTime.js";
import {
  ATTENDANCE_META,
  RSVP_META,
  SHIFT_KIND_META,
  type ShiftRow,
} from "../types.js";
import { outcomeReply } from "../retry.js";

/**
 * Meetings.
 *
 * These ride the shift engine — sign-ups, reminders and attendance are the same
 * mechanics — and differ in wording, which channel they post to, which roles
 * they summon, and that they can be minuted afterwards.
 */

const MEETING = SHIFT_KIND_META.meeting;

export async function handleMeetingCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const subcommand = interaction.options.getSubcommand();
  const config = store.getConfig(interaction.guildId);
  const readOnly = subcommand === "list" || subcommand === "view";

  const needs = accessForSubcommand("meeting", subcommand);
  if (!readOnly && !hasFeature(interaction.member, config, needs)) {
    await interaction.reply({
      content: `That needs **${accessName(needs)}**, which your position doesn't open.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (subcommand) {
    case "schedule":
      await scheduleMeeting(interaction);
      return;
    case "list":
      await listMeetings(interaction);
      return;
    case "view":
      await viewMeeting(interaction);
      return;
    case "edit":
      await editMeeting(interaction);
      return;
    case "cancel":
      await cancelMeeting(interaction);
      return;
    case "conclude":
      await concludeMeeting(interaction);
      return;
    case "minutes":
      await recordMinutes(interaction);
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

/** "Human Resources, Nursery Manager" as a list. */
function listOf(typed: string | null): string[] {
  return (typed ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

async function scheduleMeeting(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.schedule(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
    "meeting",
    {
      title: interaction.options.getString("title", true),
      starts: interaction.options.getString("starts", true),
      duration: interaction.options.getString("duration"),
      // The option is called agenda on the command; it was read as
      // "description", which doesn't exist there, so agendas were dropped.
      description: interaction.options.getString("agenda"),
      location: interaction.options.getString("location"),
      positions: listOf(interaction.options.getString("for")),
      pingRoleIds: interaction.options.getRole("ping") ? [interaction.options.getRole("ping")!.id] : [],
      channelId: interaction.options.getChannel("channel")?.id ?? null,
      // The op checks the rank itself, so a non-board member who reaches for
      // this gets a refusal rather than a shift they weren't allowed to make.
      capExempt: interaction.options.getBoolean("cap-exempt") ?? false,
    },
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

async function listMeetings(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const past = interaction.options.getBoolean("past") ?? false;
  const meetings = past
    ? store.getPastShifts(interaction.guildId, "meeting")
    : store.getUpcomingShifts(interaction.guildId, "meeting");

  if (meetings.length === 0) {
    await interaction.reply({
      content: past ? "No meetings have been held yet." : "Nothing scheduled.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const lines = meetings.map((meeting) => {
    const coming = store
      .getRsvps(meeting.id)
      .filter((rsvp) => rsvp.response === "attending").length;
    const recorded = store.getAttendance(meeting.id).length;

    return [
      `\`#${meeting.id}\` **${meeting.title}** — ${discordTime(meeting.startsAt, "f")}`,
      past
        ? `   ${recorded > 0 ? `✅ ${recorded} attended` : "⚠️ attendance not recorded"}`
        : `   ${RSVP_META.attending.emoji} ${coming} coming · ${discordTime(meeting.startsAt, "R")}`,
    ].join("\n");
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle(past ? "Past meetings" : "Upcoming meetings")
        .setColor(MEETING.color)
        .setDescription(lines.join("\n").slice(0, 4000)),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Changes something already posted.
 *
 * Every option is optional, and one left out is left alone — so fixing a typo
 * in the title cannot wipe the location. The op does the rest: it re-renders
 * the post, resets the reminders if the time moved, and DMs the people coming
 * when the change is one they need to know about.
 */
async function editMeeting(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const meeting = await resolveMeeting(interaction);
  if (!meeting) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.edit(
    interaction.client,
    interaction.user.id,
    meeting,
    {
      title: interaction.options.getString("title"),
      starts: interaction.options.getString("starts"),
      duration: interaction.options.getString("duration"),
      description: interaction.options.getString("description"),
      location: interaction.options.getString("location"),
      capExempt: interaction.options.getBoolean("cap-exempt"),
      // A dash means everybody again; absent leaves it as it is.
      positions: (() => {
        const typed = interaction.options.getString("for");
        if (typed === null) return null;
        return typed.trim() === "-" ? [] : listOf(typed);
      })(),
      pingRoleIds: interaction.options.getRole("ping")
        ? [interaction.options.getRole("ping")!.id]
        : interaction.options.getBoolean("usual-ping")
          ? []
          : null,
    },
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

async function resolveMeeting(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<ShiftRow | null> {
  const id = interaction.options.getInteger("id", true);
  const meeting = store.getShift(id);

  if (!meeting || meeting.guildId !== interaction.guildId || meeting.kind !== "meeting") {
    await interaction.reply({
      content: `No meeting with ID \`${id}\` in this server.`,
      flags: MessageFlags.Ephemeral,
    });
    return null;
  }

  return meeting;
}

async function viewMeeting(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const meeting = await resolveMeeting(interaction);
  if (!meeting) return;

  const embed = buildShiftEmbed(meeting);
  const attendance = store.getAttendance(meeting.id);

  if (attendance.length > 0) {
    const grouped = new Map<string, string[]>();
    for (const record of attendance) {
      const list = grouped.get(record.status) ?? [];
      list.push(`<@${record.userId}>`);
      grouped.set(record.status, list);
    }

    embed.addFields({
      name: "Attendance",
      value: [...grouped.entries()]
        .map(([status, people]) => {
          const meta = ATTENDANCE_META[status as keyof typeof ATTENDANCE_META];
          return `${meta.emoji} **${meta.label}** — ${people.join(" ")}`;
        })
        .join("\n")
        .slice(0, 1024),
    });
  }

  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

async function cancelMeeting(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const meeting = await resolveMeeting(interaction);
  if (!meeting) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const cancelled = store.updateShift(meeting.id, { state: "cancelled" })!;
  await refreshShiftPost(interaction.client, cancelled);

  const reason = interaction.options.getString("reason");
  const attendees = store
    .getRsvps(meeting.id)
    .filter((rsvp) => RSVP_META[rsvp.response].remind);

  let notified = 0;
  for (const rsvp of attendees) {
    const user = await interaction.client.users
      .fetch(rsvp.userId)
      .catch(() => null);
    if (!user) continue;
    const sent = await user
      .send({
        content: [
          `**${meeting.title}** on ${discordTime(meeting.startsAt, "f")} has been cancelled.`,
          reason ? `\n> ${reason}` : "",
        ].join(""),
      })
      .then(() => true)
      .catch(() => false);
    if (sent) notified += 1;
  }

  logAction(interaction.client, {
    guildId: meeting.guildId,
    actorId: interaction.user.id,
    action: "meeting.cancel",
    summary: `Cancelled "${meeting.title}"`,
    level: "important",
    target: `Meeting #${meeting.id}`,
    danger: true,
    details: reason ? [{ name: "Reason", value: reason }] : [],
  });

  await interaction.editReply({
    content: `Meeting \`#${meeting.id}\` cancelled. ${notified} of ${attendees.length} attendees notified by DM.`,
  });
}

async function concludeMeeting(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const meeting = await resolveMeeting(interaction);
  if (!meeting) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.conclude(
    interaction.client,
    interaction.user.id,
    meeting,
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    // The notes name the poster; the prompt in the channel is what pings them.
    allowedMentions: { users: [], roles: [] },
  });
}

/** Writes up what was decided, posted where the meeting was or to a minutes channel. */
async function recordMinutes(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const meeting = await resolveMeeting(interaction);
  if (!meeting) return;

  const text = interaction.options.getString("notes", true);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const config = store.getConfig(interaction.guildId);
  const target =
    config.meetingMinutesChannelId ?? meeting.channelId ?? config.meetingChannelId;

  const embed = new EmbedBuilder()
    .setTitle(`📄 Minutes — ${meeting.title}`)
    .setColor(MEETING.color)
    .setDescription(text.slice(0, 4000))
    .addFields({
      name: "Meeting",
      value: [
        `Held ${discordTime(meeting.startsAt, "f")}`,
        `Minuted by <@${interaction.user.id}>`,
        `${store.getAttendance(meeting.id).filter((a) => a.status === "present" || a.status === "late").length} attended`,
      ].join(" · "),
    })
    .setFooter({ text: `Meeting #${meeting.id}` })
    .setTimestamp();

  let posted = false;
  if (target) {
    try {
      const channel = await interaction.client.channels.fetch(target);
      if (channel?.isTextBased() && !channel.isDMBased()) {
        await (channel as GuildTextBasedChannel).send({
          embeds: [embed],
          allowedMentions: { parse: [] },
        });
        posted = true;
      }
    } catch (error) {
      console.error("[meeting] failed to post minutes", error);
    }
  }

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: "meeting.minutes",
    summary: `Minuted "${meeting.title}"`,
    level: "important",
    target: `Meeting #${meeting.id}`,
  });

  await interaction.editReply({
    content: posted
      ? `Minutes posted for meeting \`#${meeting.id}\`.`
      : "I couldn't find anywhere to post the minutes. Set one with `/appconfig meetings minutes-channel:`.",
    embeds: posted ? [] : [embed],
  });
}
