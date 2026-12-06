import {
  EmbedBuilder,
  MessageFlags,
  type ChatInputCommandInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { accessName, hasFeature } from "../permissions.js";
import * as scheduleOps from "../ops/schedule.js";
import { accessForSubcommand, buildShiftEmbed } from "../shifts.js";
import { discordTime, parseDuration } from "../shiftTime.js";
import {
  ATTENDANCE_META,
  RSVP_META,
  SHIFT_KIND_META,
  isAttendanceStatus,
  type ShiftRow,
} from "../types.js";
import { outcomeReply } from "../retry.js";

/**
 * Charity events.
 *
 * The third kind on the shift engine, and the thinnest of the three: it has no
 * minutes to write up and no bulk picker of its own, so every subcommand is a
 * call into `scheduleOps`. It exists separately because payroll pays it
 * separately — see `PositionPay`.
 */

const EVENT = SHIFT_KIND_META.event;

export async function handleEventCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const subcommand = interaction.options.getSubcommand();
  const config = store.getConfig(interaction.guildId);
  const readOnly = subcommand === "list" || subcommand === "view";

  const needs = accessForSubcommand("event", subcommand);
  if (!readOnly && !hasFeature(interaction.member, config, needs)) {
    await interaction.reply({
      content: `That needs **${accessName(needs)}**, which your position doesn't open.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (subcommand) {
    case "schedule":
      await scheduleEvent(interaction);
      return;
    case "list":
      await listEvents(interaction);
      return;
    case "view":
      await viewEvent(interaction);
      return;
    case "edit":
      await editEvent(interaction);
      return;
    case "cancel":
      await cancelEvent(interaction);
      return;
    case "conclude":
      await concludeEvent(interaction);
      return;
    case "attendance":
      await recordOne(interaction);
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

async function scheduleEvent(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.schedule(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
    "event",
    {
      title: interaction.options.getString("title", true),
      starts: interaction.options.getString("starts", true),
      duration: interaction.options.getString("duration"),
      description: interaction.options.getString("description"),
      publicDescription: interaction.options.getString("public-description"),
      publicArrival: interaction.options.getString("public-arrival"),
      location: interaction.options.getString("location"),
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

async function listEvents(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const past = interaction.options.getBoolean("past") ?? false;
  const events = past
    ? store.getPastShifts(interaction.guildId, "event")
    : store.getUpcomingShifts(interaction.guildId, "event");

  if (events.length === 0) {
    await interaction.reply({
      content: past ? "No events have been held yet." : "Nothing scheduled.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const lines = events.map((row) => {
    const coming = store
      .getRsvps(row.id)
      .filter((rsvp) => rsvp.response === "attending").length;
    const recorded = store.getAttendance(row.id).length;

    return [
      `\`#${row.id}\` **${row.title}** — ${discordTime(row.startsAt, "f")}`,
      past
        ? `   ${recorded > 0 ? `✅ ${recorded} recorded` : "⚠️ attendance not recorded"}`
        : `   ${RSVP_META.attending.emoji} ${coming} coming · ${discordTime(row.startsAt, "R")}`,
    ].join("\n");
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle(past ? "Past events" : "Upcoming events")
        .setColor(EVENT.color)
        .setDescription(lines.join("\n").slice(0, 4000)),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

async function viewEvent(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const row = await resolveEvent(interaction);
  if (!row) return;

  const attendance = store.getAttendance(row.id);
  const embed = buildShiftEmbed(row);

  if (attendance.length > 0) {
    const byStatus = new Map<string, string[]>();
    for (const record of attendance) {
      const list = byStatus.get(record.status) ?? [];
      list.push(`<@${record.userId}>`);
      byStatus.set(record.status, list);
    }

    embed.addFields({
      name: "Attendance recorded",
      value: [...byStatus.entries()]
        .map(([status, people]) => {
          const meta = ATTENDANCE_META[status as keyof typeof ATTENDANCE_META];
          return `${meta.emoji} **${meta.label}** — ${people.join(" ")}`;
        })
        .join("\n")
        .slice(0, 1024),
    });
  }

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

async function cancelEvent(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const row = await resolveEvent(interaction);
  if (!row) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.cancel(
    interaction.client,
    interaction.user.id,
    row,
    interaction.options.getString("reason"),
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

async function concludeEvent(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const row = await resolveEvent(interaction);
  if (!row) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.conclude(
    interaction.client,
    interaction.user.id,
    row,
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    // The notes name the poster; the prompt in the channel is what pings them.
    allowedMentions: { users: [], roles: [] },
  });
}

async function recordOne(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const row = await resolveEvent(interaction);
  if (!row) return;

  const status = interaction.options.getString("status", true);
  if (!isAttendanceStatus(status)) {
    await interaction.reply({
      content: "Unknown attendance status.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const rawMinutes = interaction.options.getString("minutes");
  const minutes = rawMinutes ? parseDuration(rawMinutes) : null;
  if (rawMinutes && minutes === null) {
    await interaction.reply({
      content: "I couldn't read that as a length. Try `90`, `1h30m` or `2h`.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.recordAttendance(
    interaction.client,
    interaction.user.id,
    row,
    {
      userId: interaction.options.getUser("user", true).id,
      status,
      minutes,
    },
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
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
async function editEvent(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const row = await resolveEvent(interaction);
  if (!row) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.edit(
    interaction.client,
    interaction.user.id,
    row,
    {
      title: interaction.options.getString("title"),
      starts: interaction.options.getString("starts"),
      duration: interaction.options.getString("duration"),
      description: interaction.options.getString("description"),
      publicDescription: interaction.options.getString("public-description"),
      publicArrival: interaction.options.getString("public-arrival"),
      location: interaction.options.getString("location"),
      capExempt: interaction.options.getBoolean("cap-exempt"),
    },
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

/** Looks one up, refusing anything that isn't an event in this server. */
async function resolveEvent(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<ShiftRow | null> {
  const id = interaction.options.getInteger("id", true);
  const row = store.getShift(id);

  // The kind check is a permission boundary as well as a lookup: without it,
  // `/event view` would render a board meeting to somebody holding only
  // `events`.
  if (!row || row.guildId !== interaction.guildId || row.kind !== "event") {
    await interaction.reply({
      content: `No event with ID \`${id}\` in this server.`,
      flags: MessageFlags.Ephemeral,
    });
    return null;
  }

  return row;
}
