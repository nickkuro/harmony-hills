import {
  ActionRowBuilder,
  EmbedBuilder,
  MessageFlags,
  UserSelectMenuBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type UserSelectMenuInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { agencyForAttendance } from "../agencies.js";
import { accessName, hasFeature } from "../permissions.js";
import { logAction } from "../audit.js";
import * as scheduleOps from "../ops/schedule.js";
import { accessForSubcommand, buildShiftEmbed } from "../shifts.js";
import { discordTime, formatDuration, parseDuration } from "../shiftTime.js";
import {
  ATTENDANCE_META,
  RSVP_META,
  isAttendanceStatus,
  type ShiftRow,
} from "../types.js";
import { outcomeReply } from "../retry.js";

export const ATTENDANCE_SELECT_PREFIX = "app:attendsel";

/** Discord caps a user select at 25 choices. */
const MAX_ROSTER = 25;

export async function handleShiftCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const subcommand = interaction.options.getSubcommand();

  // Only viewing is open to everyone; the rest changes records.
  const config = store.getConfig(interaction.guildId);
  const readOnly = subcommand === "list" || subcommand === "view";

  const needs = accessForSubcommand("shift", subcommand);
  if (!readOnly && !hasFeature(interaction.member, config, needs)) {
    await interaction.reply({
      content: `That needs **${accessName(needs)}**, which your position doesn't open.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (subcommand) {
    case "create":
      await createShift(interaction);
      return;
    case "list":
      await listShifts(interaction);
      return;
    case "view":
      await viewShift(interaction);
      return;
    case "edit":
      await editShift(interaction);
      return;
    case "cancel":
      await cancelShift(interaction);
      return;
    case "conclude":
      await concludeShift(interaction);
      return;
    case "attendance":
      await recordOne(interaction);
      return;
    case "totals":
      await showTotals(interaction);
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

// ---------------------------------------------------------------------------
// Creating
// ---------------------------------------------------------------------------

async function createShift(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.schedule(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
    "shift",
    {
      title: interaction.options.getString("title", true),
      starts: interaction.options.getString("starts", true),
      duration: interaction.options.getString("duration"),
      description: interaction.options.getString("description"),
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

// ---------------------------------------------------------------------------
// Listing and viewing
// ---------------------------------------------------------------------------

async function listShifts(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const past = interaction.options.getBoolean("past") ?? false;
  const shifts = past
    ? store.getPastShifts(interaction.guildId, "shift")
    : store.getUpcomingShifts(interaction.guildId, "shift");

  if (shifts.length === 0) {
    await interaction.reply({
      content: past ? "No shifts have run yet." : "Nothing scheduled.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const lines = shifts.map((shift) => {
    const rsvps = store.getRsvps(shift.id);
    const coming = rsvps.filter((r) => r.response === "attending").length;
    const recorded = store.getAttendance(shift.id).length;

    return [
      `\`#${shift.id}\` **${shift.title}** — ${discordTime(shift.startsAt, "f")}`,
      past
        ? `   ${recorded > 0 ? `✅ ${recorded} recorded` : "⚠️ attendance not recorded"}`
        : `   ${RSVP_META.attending.emoji} ${coming} coming · ${discordTime(shift.startsAt, "R")}`,
    ].join("\n");
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle(past ? "Past shifts" : "Upcoming shifts")
        .setColor(0x1abc9c)
        .setDescription(lines.join("\n").slice(0, 4000)),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

async function viewShift(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const shift = await resolveShift(interaction);
  if (!shift) return;

  const attendance = store.getAttendance(shift.id);
  const embed = buildShiftEmbed(shift);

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
        .map(
          ([status, people]) =>
            `${ATTENDANCE_META[status as keyof typeof ATTENDANCE_META].emoji} **${ATTENDANCE_META[status as keyof typeof ATTENDANCE_META].label}** — ${people.join(" ")}`,
        )
        .join("\n")
        .slice(0, 1024),
    });
  }

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

async function cancelShift(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const shift = await resolveShift(interaction);
  if (!shift) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.cancel(
    interaction.client,
    interaction.user.id,
    shift,
    interaction.options.getString("reason"),
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

async function concludeShift(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const shift = await resolveShift(interaction);
  if (!shift) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.conclude(
    interaction.client,
    interaction.user.id,
    shift,
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    // The notes name the poster; the prompt in the channel is what pings them.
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
async function editShift(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const shift = await resolveShift(interaction);
  if (!shift) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await scheduleOps.edit(
    interaction.client,
    interaction.user.id,
    shift,
    {
      title: interaction.options.getString("title"),
      starts: interaction.options.getString("starts"),
      duration: interaction.options.getString("duration"),
      description: interaction.options.getString("description"),
      location: interaction.options.getString("location"),
      capExempt: interaction.options.getBoolean("cap-exempt"),
    },
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

async function resolveShift(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<ShiftRow | null> {
  const id = interaction.options.getInteger("id", true);
  const shift = store.getShift(id);

  if (!shift || shift.guildId !== interaction.guildId) {
    await interaction.reply({
      content: `No shift with ID \`${id}\` in this server.`,
      flags: MessageFlags.Ephemeral,
    });
    return null;
  }

  return shift;
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------

/** Opens the roster picker, pre-ticked with everyone who said they'd come. */
export async function showAttendancePicker(
  interaction: ButtonInteraction,
  shiftId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const shift = store.getShift(shiftId);
  if (!shift) {
    await interaction.reply({
      content: "That shift no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(shift.guildId);
  if (!hasFeature(interaction.member, config, accessForSubcommand(shift.kind, "attendance"))) {
    await interaction.reply({
      content: `That needs **${accessName(accessForSubcommand(shift.kind, "attendance"))}**, which your position doesn't open.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const expected = store
    .getRsvps(shift.id)
    .filter((rsvp) => RSVP_META[rsvp.response].remind)
    .map((rsvp) => rsvp.userId);

  const already = store.getAttendance(shift.id);
  const preselected =
    already.length > 0
      ? already.filter((a) => a.status === "present").map((a) => a.userId)
      : expected;

  const select = new UserSelectMenuBuilder()
    .setCustomId(`${ATTENDANCE_SELECT_PREFIX}:${shift.id}`)
    .setPlaceholder("Select everyone who actually turned up")
    .setMinValues(0)
    .setMaxValues(MAX_ROSTER);

  if (preselected.length > 0) {
    select.setDefaultUsers(preselected.slice(0, MAX_ROSTER));
  }

  await interaction.reply({
    content: [
      `**${shift.title}** — ${discordTime(shift.startsAt, "f")}`,
      "",
      expected.length > 0
        ? `Pre-ticked with the ${expected.length} who signed up. Untick anyone who didn't show, and add anyone who turned up without signing up.`
        : "Nobody signed up. Pick whoever turned up.",
      "",
      `Everyone selected is recorded **present** with ${formatDuration(shift.durationMinutes)} credited. Anyone who signed up but isn't selected is recorded as a **no-show**.`,
      "*(( Use `/shift attendance` afterwards for late, excused, or a different amount of time. ))*",
    ].join("\n"),
    components: [
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(select),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

/** Records the roster picked above. */
export async function handleAttendanceSelect(
  interaction: UserSelectMenuInteraction,
  shiftId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const shift = store.getShift(shiftId);
  if (!shift) {
    await interaction.update({
      content: "That shift no longer exists.",
      components: [],
    });
    return;
  }

  const config = store.getConfig(shift.guildId);
  if (!hasFeature(interaction.member, config, accessForSubcommand(shift.kind, "attendance"))) {
    await interaction.reply({
      content: `That needs **${accessName(accessForSubcommand(shift.kind, "attendance"))}**, which your position doesn't open.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferUpdate();

  const present = new Set(interaction.values);
  const expected = store
    .getRsvps(shift.id)
    .filter((rsvp) => RSVP_META[rsvp.response].remind)
    .map((rsvp) => rsvp.userId);

  for (const userId of present) {
    store.setAttendance({
      shiftId: shift.id,
      userId,
      status: "present",
      minutes: shift.durationMinutes,
      recordedBy: interaction.user.id,
      note: null,
      asAgency: agencyForAttendance(shift.id, userId),
    });
  }

  // Anyone who said they'd come but wasn't ticked is a no-show.
  const noShows = expected.filter((userId) => !present.has(userId));
  for (const userId of noShows) {
    store.setAttendance({
      shiftId: shift.id,
      userId,
      status: "absent",
      minutes: 0,
      recordedBy: interaction.user.id,
      note: null,
      asAgency: agencyForAttendance(shift.id, userId),
    });
  }

  store.updateShift(shift.id, { state: "completed" });

  logAction(interaction.client, {
    guildId: shift.guildId,
    actorId: interaction.user.id,
    action: "shift.attendance",
    summary: `Recorded attendance for "${shift.title}"`,
    level: "important",
    target: `Shift #${shift.id}`,
    details: [
      { name: "Present", value: String(present.size) },
      { name: "No-show", value: String(noShows.length) },
      { name: "Credited each", value: formatDuration(shift.durationMinutes) },
    ],
  });

  await interaction.editReply({
    content: [
      `**Attendance recorded for ${shift.title}.**`,
      `${ATTENDANCE_META.present.emoji} Present: **${present.size}** — ${formatDuration(shift.durationMinutes)} credited each`,
      `${ATTENDANCE_META.absent.emoji} No-show: **${noShows.length}**`,
      "",
      "*Credited time is stored against each person for payouts.*",
    ].join("\n"),
    components: [],
  });
}

/** Per-person correction, for late arrivals, excused absences and part shifts. */
async function recordOne(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const shift = await resolveShift(interaction);
  if (!shift) return;

  const user = interaction.options.getUser("user", true);
  const status = interaction.options.getString("status", true);

  if (!isAttendanceStatus(status)) {
    await interaction.reply({
      content: "Unknown status.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const minutesInput = interaction.options.getString("minutes");
  const parsedMinutes = minutesInput ? parseDuration(minutesInput) : null;

  if (minutesInput && parsedMinutes === null) {
    await interaction.reply({
      content: "⚠️ I couldn't read that duration. Try `90`, `1h30m` or `2h`.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const meta = ATTENDANCE_META[status];
  const minutes =
    parsedMinutes ?? (meta.paid ? shift.durationMinutes : 0);

  store.setAttendance({
    shiftId: shift.id,
    userId: user.id,
    status,
    minutes,
    recordedBy: interaction.user.id,
    note: interaction.options.getString("note"),
    // `on-behalf-of` overrides what they signed up as, for the case where
    // somebody turned up wearing the other hat after all.
    asAgency:
      interaction.options.getString("on-behalf-of") ??
      agencyForAttendance(shift.id, user.id),
  });

  logAction(interaction.client, {
    guildId: shift.guildId,
    actorId: interaction.user.id,
    action: "shift.attendance_one",
    summary: `Marked ${meta.label} for "${shift.title}"`,
    level: "important",
    target: `Shift #${shift.id}`,
    targetUserId: user.id,
    details: [
      { name: "Status", value: meta.label },
      { name: "Credited", value: formatDuration(minutes) },
    ],
  });

  await interaction.reply({
    content: `<@${user.id}> recorded ${meta.emoji} **${meta.label}** for **${shift.title}**${meta.paid ? `, ${formatDuration(minutes)} credited` : ", no time credited"}.`,
    flags: MessageFlags.Ephemeral,
    allowedMentions: { users: [] },
  });
}

/** Credited time per person — the figures a payout feature will read. */
async function showTotals(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const days = interaction.options.getInteger("days");
  const user = interaction.options.getUser("user");
  const since = days ? Date.now() - days * 86400000 : null;

  const totals = store.getAttendanceTotals(
    interaction.guildId,
    since,
    user?.id,
  );

  if (totals.length === 0) {
    await interaction.reply({
      content: "No credited time in that period.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const lines = totals
    .slice(0, 40)
    .map(
      (row, index) =>
        `${index + 1}. <@${row.userId}> — **${formatDuration(row.minutes)}** across ${row.shifts} shift${row.shifts === 1 ? "" : "s"}`,
    );

  const grandTotal = totals.reduce((sum, row) => sum + row.minutes, 0);

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle(days ? `Credited time — last ${days} days` : "Credited time")
        .setColor(0x1abc9c)
        .setDescription(lines.join("\n").slice(0, 4000))
        .setFooter({
          text: `${formatDuration(grandTotal)} across ${totals.length} people`,
        }),
    ],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { users: [] },
  });
}
