import { isPositionName, positionNames } from "../positions.js";
import { ChannelType, type Client } from "discord.js";
import * as store from "../db/store.js";
import { agencyForAttendance } from "../agencies.js";
import { logAction } from "../audit.js";
import {
  channelFor,
  defaultMinutesFor,
  postAttendancePrompt,
  publishShift,
  refreshShiftPost,
} from "../shifts.js";
import { publishPublicEvent, refreshPublicEvent } from "../publicEvents.js";
import {
  discordTime,
  formatDuration,
  parseDuration,
  parseAfter,
  parseShiftStart,
} from "../shiftTime.js";
import {
  ATTENDANCE_META,
  RSVP_META,
  SHIFT_KIND_META,
  type AttendanceStatus,
  type GuildConfig,
  type ShiftKind,
  type ShiftRow,
} from "../types.js";
import { isBoard } from "../permissions.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Shifts and meetings.
 *
 * One table with a `kind` discriminator, so one set of ops — but the callers
 * keep them apart, because they sit behind different permissions and a query
 * that forgot the kind would leak across that boundary.
 */

// Both of these were duplicating the lookups in `shifts.ts`, which is where
// the per-kind table now lives. Two copies of "which channel does a meeting go
// to" is one copy too many the moment a third kind exists.
const defaultChannel = channelFor;
const defaultMinutes = defaultMinutesFor;

/**
 * Whether the actor is on the board, asked of Discord rather than of the
 * caller.
 *
 * The exemption is the one control here that lets somebody be paid more than
 * the agreed scale, so the check sits in the op rather than only on the
 * surface that offered the box. A surface that forgets to hide the box, or a
 * body with an extra field in it, still gets nowhere.
 *
 * A lookup that fails is a no. Being unable to prove somebody is on the board
 * is not the same as their being on it, and the safe direction is obvious.
 */
async function actorOnTheBoard(
  client: Client,
  guildId: string,
  actorId: string,
): Promise<boolean> {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const member = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  return member ? isBoard(member, store.getConfig(guildId)) : false;
}

/** What to say when somebody who isn't on the board reaches for it. */
const NOT_THE_BOARD =
  "Paying outside the cap is the board's decision alone. Schedule it as normal and ask them to mark it exempt.";

export async function schedule(
  client: Client,
  actorId: string,
  guildId: string,
  kind: ShiftKind,
  input: {
    title: string;
    starts: string;
    duration: string | null;
    description: string | null;
    /** What the public sees, on the website and the public post. Events only. */
    publicDescription?: string | null;
    /**
     * When the public arrive, for an event whose workers come first: a time
     * after `starts`, which is then the workers'. Events only; empty for
     * everybody together.
     */
    publicArrival?: string | null;
    /** Who it's for: positions whose holders may sign up. Meetings only. */
    positions?: string[];
    /** Roles to ping instead of the usual ones. Meetings only. */
    pingRoleIds?: string[];
    location: string | null;
    channelId: string | null;
    /** Paid outside the position's ceiling. The board's decision alone. */
    capExempt?: boolean;
  },
): Promise<OpResult<ShiftRow>> {
  const config = store.getConfig(guildId);
  const meta = SHIFT_KIND_META[kind];

  const title = input.title.trim();
  if (!title) return fail("We'll need a title.");

  if (input.capExempt && !(await actorOnTheBoard(client, guildId, actorId))) {
    return fail(NOT_THE_BOARD);
  }

  const parsed = parseShiftStart(input.starts);
  if (!parsed.ok) return fail(parsed.error);

  const audience = kind === "meeting" ? checkAudience(config, input.positions ?? [], input.pingRoleIds ?? []) : null;
  if (audience && !audience.ok) return fail(audience.reason);

  const duration = input.duration
    ? parseDuration(input.duration)
    : defaultMinutes(config, kind);

  if (duration === null) {
    return fail(
      "I couldn't read that duration. Try `90`, `1h30m` or `2h` (max 24 hours).",
    );
  }

  const publicArrival =
    kind === "event" && input.publicArrival?.trim() ? checkPublicArrival(input.publicArrival, parsed.startsAt, duration) : null;
  if (publicArrival && !publicArrival.ok) return fail(publicArrival.reason);

  const channelId = input.channelId ?? defaultChannel(config, kind);
  if (!channelId) {
    return fail(
      kind === "meeting"
        ? "Pick a channel, or set a default with `/appconfig meetings channel:`."
        : "Pick a channel, or set a default with `/appconfig shifts channel:`.",
    );
  }

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || channel.type !== ChannelType.GuildText) {
    return fail("That needs to be a text channel I can post in.");
  }

  const created = store.createShift({
    guildId,
    kind,
    title,
    description: input.description?.trim() || null,
    publicDescription: kind === "event" ? input.publicDescription?.trim() || null : null,
    positions: audience?.ok ? audience.positions : [],
    pingRoleIds: audience?.ok ? audience.pingRoleIds : [],
    location: input.location?.trim() || null,
    startsAt: parsed.startsAt,
    publicStartsAt: publicArrival?.ok ? publicArrival.value : null,
    durationMinutes: duration,
    createdBy: actorId,
    capExempt: input.capExempt === true,
  });

  try {
    const staffPost = await publishShift(client, created, channel.id);
    // Events also get a public announcement, where a channel is configured for
    // one. It never throws and returns the row unchanged when there is nowhere
    // to post, so nothing below has to know whether one was made.
    const published = await publishPublicEvent(client, staffPost);

    logAction(client, {
      guildId,
      actorId,
      action: `${kind}.create`,
      summary: `Scheduled "${published.title}"`,
      level: "important",
      target: `${meta.label} #${published.id}`,
      details: [
        { name: published.publicStartsAt ? "Workers arrive" : "Starts", value: discordTime(published.startsAt) },
        ...(published.publicStartsAt ? [{ name: "Public arrive", value: discordTime(published.publicStartsAt) }] : []),
        { name: "Duration", value: formatDuration(published.durationMinutes) },
        ...(published.location
          ? [{ name: "Where", value: published.location }]
          : []),
        ...(published.capExempt
          ? [{ name: "Pay", value: "Outside the cap, by the board" }]
          : []),
      ],
      link: `<#${channel.id}>`,
    });

    const offsets = config.shiftReminderOffsets
      .filter((offset) => offset > 0)
      .sort((a, b) => b - a);

    return ok(published, [
      `**${published.title}** posted in <#${channel.id}> as ${meta.label.toLowerCase()} \`#${published.id}\`.`,
      published.publicStartsAt
        ? `Workers arrive ${discordTime(published.startsAt)} (${discordTime(published.startsAt, "R")}), the public ${discordTime(published.publicStartsAt, "t")}, running ${formatDuration(published.durationMinutes)} in all.`
        : `Starts ${discordTime(published.startsAt)} (${discordTime(published.startsAt, "R")}), running ${formatDuration(published.durationMinutes)}.`,
      "All times are read as UTC, the server's time. Check the time above shows what you meant: Discord shows it in each reader's own.",
      offsets.length > 0
        ? `Reminders at ${offsets.map((o) => formatDuration(o)).join(", ")} before, and at the start.`
        : "Reminder at the start.",
      ...publicNote(published, config),
    ]);
  } catch (error) {
    console.error(`[${kind}] failed to publish`, error);
    // A post nobody can see is worse than none: mark it cancelled rather than
    // leaving a phantom that reminders would still fire for.
    store.updateShift(created.id, { state: "cancelled" });
    return fail(
      "I couldn't post it there. Check I can view and send messages in that channel.",
    );
  }
}

/**
 * Changes something already posted.
 *
 * The awkward part of editing a scheduled thing is not the writing — it is
 * that people have already arranged their evening around what it used to say.
 * So:
 *
 * - Every field is optional and `null` means *leave it*. An empty string, or a
 *   lone dash from a slash command that cannot send one, clears the field
 *   instead. Without that distinction a form that only meant to fix a typo in
 *   the title would wipe the location.
 * - Moving the start puts the reminders back in play. They are stored as
 *   offsets already fired, and an event moved from six o'clock to nine would
 *   otherwise never remind anyone again because the two-hour reminder went out
 *   under the old time.
 * - Anybody coming is told, and only when it is worth telling them: a
 *   corrected typo is not worth a direct message to thirty people, a new time
 *   or a new venue is.
 *
 * Cancelled and concluded are left alone. Editing the details of something
 * that is not going to happen, or already has, is a state worth refusing
 * rather than quietly allowing — cancel it and post the replacement.
 */
export async function edit(
  client: Client,
  actorId: string,
  shift: ShiftRow,
  input: {
    title: string | null;
    starts: string | null;
    duration: string | null;
    description: string | null;
    /** What the public sees. Events only; null or absent leaves it alone. */
    publicDescription?: string | null;
    /**
     * When the public arrive. Events only; null or absent leaves it where it
     * is (moving with the start, if that moves), a dash clears it.
     */
    publicArrival?: string | null;
    /** Who it's for. Meetings only; null or absent leaves it alone, empty is everybody. */
    positions?: string[] | null;
    /** Roles pinged instead of the usual. Meetings only; null or absent leaves it alone. */
    pingRoleIds?: string[] | null;
    location: string | null;
    /**
     * Paid outside the position's ceiling, or not. Null leaves it alone, so a
     * surface that never offers the box cannot clear it by omission.
     */
    capExempt?: boolean | null;
  },
): Promise<OpResult<ShiftRow>> {
  const meta = SHIFT_KIND_META[shift.kind];

  if (shift.state === "cancelled") {
    return fail(
      `That ${meta.label.toLowerCase()} is cancelled. Post a new one rather than editing this.`,
    );
  }
  if (shift.state === "completed") {
    return fail(
      `That ${meta.label.toLowerCase()} has already been held, so there is nothing left to change.`,
    );
  }

  const patch: Parameters<typeof store.updateShift>[1] = {};
  const changes: string[] = [];
  /** Changes worth a direct message: when it is, and where. */
  let material = false;

  if (input.title !== null) {
    const title = input.title.trim();
    if (!title) return fail("It still needs a title.");
    if (title !== shift.title) {
      patch.title = title;
      changes.push(`Title → **${title}**`);
    }
  }

  if (input.starts !== null && input.starts.trim() !== "") {
    const parsed = parseShiftStart(input.starts);
    if (!parsed.ok) return fail(parsed.error);

    if (parsed.startsAt !== shift.startsAt) {
      patch.startsAt = parsed.startsAt;
      // Back to none sent. See the note above: offsets already fired refer to
      // a time that no longer exists.
      patch.remindersSent = [];
      changes.push(`${shift.publicStartsAt !== null ? "Workers arrive" : "Starts"} → ${discordTime(parsed.startsAt)}`);
      material = true;
    }
  }

  if (input.duration !== null && input.duration.trim() !== "") {
    const duration = parseDuration(input.duration);
    if (duration === null) {
      return fail(
        "I couldn't read that duration. Try `90`, `1h30m` or `2h` (max 24 hours).",
      );
    }
    if (duration !== shift.durationMinutes) {
      patch.durationMinutes = duration;
      changes.push(`Runs for → ${formatDuration(duration)}`);
    }
  }

  if (shift.kind === "event") {
    const start = patch.startsAt ?? shift.startsAt;
    const minutes = patch.durationMinutes ?? shift.durationMinutes;
    let publicAt = shift.publicStartsAt;
    const given = input.publicArrival !== null && input.publicArrival !== undefined;
    if (given) {
      if (clearable(input.publicArrival!) === null) {
        publicAt = null;
      } else {
        const checked = checkPublicArrival(input.publicArrival!, start, minutes);
        if (!checked.ok) return fail(checked.reason);
        publicAt = checked.value;
      }
    } else if (publicAt !== null && patch.startsAt !== undefined) {
      // Moved with the workers, keeping the gap between them.
      publicAt += start - shift.startsAt;
    }
    if (publicAt !== null && publicAt >= start + minutes * 60_000) {
      return fail(
        `The public would arrive after it's over: it now ends ${discordTime(start + minutes * 60_000, "t")}. Make it longer, or give the public an earlier time.`,
      );
    }
    if (publicAt !== shift.publicStartsAt) {
      patch.publicStartsAt = publicAt;
      patch.publicRemindersSent = [];
      changes.push(
        publicAt === null
          ? "Public arrive → with the workers"
          : `Public arrive → ${discordTime(publicAt)}${given ? "" : " (moved with the workers)"}`,
      );
      material = true;
    }
  }

  if (input.location !== null) {
    const location = clearable(input.location);
    if (location !== shift.location) {
      patch.location = location;
      changes.push(location ? `Where → ${location}` : "Where → cleared");
      material = true;
    }
  }

  if (
    input.capExempt !== null &&
    input.capExempt !== undefined &&
    (input.capExempt ? 1 : 0) !== shift.capExempt
  ) {
    if (!(await actorOnTheBoard(client, shift.guildId, actorId))) {
      return fail(NOT_THE_BOARD);
    }

    patch.capExempt = input.capExempt ? 1 : 0;
    changes.push(
      input.capExempt
        ? "Pay → **outside the cap**"
        : "Pay → back inside the cap",
    );
  }

  if (input.description !== null) {
    const description = clearable(input.description);
    if (description !== shift.description) {
      patch.description = description;
      changes.push(description ? "Description rewritten" : "Description cleared");
    }
  }

  if (
    shift.kind === "meeting" &&
    ((input.positions !== null && input.positions !== undefined) ||
      (input.pingRoleIds !== null && input.pingRoleIds !== undefined))
  ) {
    const audience = checkAudience(
      store.getConfig(shift.guildId),
      input.positions ?? shift.positions,
      input.pingRoleIds ?? shift.pingRoleIds,
    );
    if (!audience.ok) return fail(audience.reason);
    if (audience.positions.join("|") !== shift.positions.join("|")) {
      patch.positions = audience.positions;
      changes.push(
        audience.positions.length > 0 ? `For → ${audience.positions.join(", ")}` : "For → everybody",
      );
    }
    if (audience.pingRoleIds.join("|") !== shift.pingRoleIds.join("|")) {
      patch.pingRoleIds = audience.pingRoleIds;
      changes.push(
        audience.pingRoleIds.length > 0
          ? `Pings → ${audience.pingRoleIds.map((id) => `<@&${id}>`).join(" ")}`
          : "Pings → the usual",
      );
    }
  }

  if (
    shift.kind === "event" &&
    input.publicDescription !== null &&
    input.publicDescription !== undefined
  ) {
    const publicDescription = clearable(input.publicDescription);
    if (publicDescription !== shift.publicDescription) {
      patch.publicDescription = publicDescription;
      changes.push(
        publicDescription ? "Public description rewritten" : "Public description cleared",
      );
    }
  }

  if (changes.length === 0) {
    return fail("Nothing there was any different, so nothing was changed.");
  }

  const updated = store.updateShift(shift.id, patch)!;
  const staffPost = await refreshShiftPost(client, updated);
  const publicPost = await refreshPublicEvent(client, updated);

  logAction(client, {
    guildId: shift.guildId,
    actorId,
    action: `${shift.kind}.edit`,
    summary: `Changed "${updated.title}"`,
    level: "important",
    target: `${meta.label} #${shift.id}`,
    details: [{ name: "Changed", value: changes.join("\n") }],
  });

  const notes = [
    `${meta.label} \`#${shift.id}\` updated: ${changes.join(" · ")}.`,
  ];
  // Saved either way; said, so nobody trusts a post that still shows the old details.
  if (!staffPost) {
    notes.push(
      `⚠️ Couldn't update the post${updated.channelId ? ` in <#${updated.channelId}>` : ""}. The change is saved: check I can still see that channel, or that the post hasn't been deleted.`,
    );
  }
  if (!publicPost) {
    notes.push("⚠️ Couldn't update the public announcement. The change is saved, and the website shows it.");
  }

  if (material) {
    const audience = new Set(
      store
        .getRsvps(shift.id)
        .filter((rsvp) => RSVP_META[rsvp.response].remind)
        .map((rsvp) => rsvp.userId),
    );
    for (const interest of store.getEventInterest(shift.id)) {
      audience.add(interest.userId);
    }

    let told = 0;
    for (const userId of audience) {
      const user = await client.users.fetch(userId).catch(() => null);
      if (!user) continue;
      const sent = await user
        .send({
          content: [
            `**${updated.title}** has changed.`,
            ...changes.map((line) => `> ${line}`),
            "",
            updated.publicStartsAt !== null
              ? `Workers now arrive ${discordTime(updated.startsAt)} (${discordTime(updated.startsAt, "R")}), and the public ${discordTime(updated.publicStartsAt, "t")}.`
              : `It now starts ${discordTime(updated.startsAt)} (${discordTime(updated.startsAt, "R")}).`,
            updated.location ? `Where: ${updated.location}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        })
        .then(() => true)
        .catch(() => false);
      if (sent) told += 1;
    }

    notes.push(
      audience.size === 0
        ? "Nobody had signed up yet, so there was nobody to tell."
        : `${told} of ${audience.size} told by DM.`,
    );

    if (patch.startsAt !== undefined) {
      notes.push("Reminders were reset, so they'll fire against the new time.");
    }
  } else {
    notes.push("Nobody was DMed — the time and the place are unchanged.");
  }

  return ok(updated, notes);
}

export async function cancel(
  client: Client,
  actorId: string,
  shift: ShiftRow,
  reason: string | null,
): Promise<OpResult<ShiftRow>> {
  if (shift.state === "cancelled") {
    return fail("That's already cancelled.");
  }

  const meta = SHIFT_KIND_META[shift.kind];
  const cancelled = store.updateShift(shift.id, { state: "cancelled" })!;
  await refreshShiftPost(client, cancelled);
  await refreshPublicEvent(client, cancelled);

  /*
   * Tell everyone who was planning to come — the sign-ups, and anyone who
   * pressed Interested on the public post.
   *
   * The interested are told for the same reason the sign-ups are: they asked
   * to be reminded about a thing that is now not happening, and finding that
   * out by turning up is the outcome this exists to prevent. Cancelling is the
   * one message they get that isn't a reminder.
   */
  const rsvps = store
    .getRsvps(shift.id)
    .filter((rsvp) => RSVP_META[rsvp.response].remind);

  const audience = new Set(rsvps.map((rsvp) => rsvp.userId));
  for (const interest of store.getEventInterest(shift.id)) {
    audience.add(interest.userId);
  }

  let notified = 0;
  for (const userId of audience) {
    const user = await client.users.fetch(userId).catch(() => null);
    if (!user) continue;
    const sent = await user
      .send({
        content: [
          `**${shift.title}** on ${discordTime(shift.startsAt, "f")} has been cancelled.`,
          reason ? `\n> ${reason}` : "",
        ].join(""),
      })
      .then(() => true)
      .catch(() => false);
    if (sent) notified += 1;
  }

  logAction(client, {
    guildId: shift.guildId,
    actorId,
    action: `${shift.kind}.cancel`,
    summary: `Cancelled "${shift.title}"`,
    level: "important",
    target: `${meta.label} #${shift.id}`,
    danger: true,
    details: reason ? [{ name: "Reason", value: reason }] : [],
  });

  return ok(cancelled, [
    `${meta.label} \`#${shift.id}\` cancelled. ${notified} of ${audience.size} notified by DM.`,
  ]);
}

/**
 * Marks a shift or meeting done once it's happened, and asks whoever posted it
 * to record who turned up.
 *
 * The bulk attendance picker on Discord already sets this state as a side
 * effect of marking a roster. Concluding is the other way round — it closes
 * sign-ups first and then chases the attendance, which is the order things
 * actually happen in: the shift ends, and only then does anyone know who was
 * there. Credited time is what payroll reads, so a concluded shift with no
 * attendance recorded is the one state worth prompting about.
 *
 * Nobody signed up is DMed. Unlike a cancellation, they don't need telling
 * that the thing they turned up to took place.
 */
export async function conclude(
  client: Client,
  actorId: string,
  shift: ShiftRow,
): Promise<OpResult<ShiftRow>> {
  if (shift.state === "cancelled") {
    return fail("That's cancelled, not something to conclude.");
  }
  if (shift.state === "completed") {
    return fail("That's already concluded.");
  }

  const meta = SHIFT_KIND_META[shift.kind];
  const concluded = store.updateShift(shift.id, { state: "completed" })!;
  await refreshShiftPost(client, concluded);
  await refreshPublicEvent(client, concluded);

  logAction(client, {
    guildId: shift.guildId,
    actorId,
    action: `${shift.kind}.conclude`,
    summary: `Concluded "${shift.title}"`,
    level: "minor",
    target: `${meta.label} #${shift.id}`,
  });

  const recorded = store.getAttendance(shift.id).length;
  // Only chase it where there is nothing on file. Concluding a shift whose
  // attendance was already taken one person at a time is just closing it out,
  // and a prompt there would be asking for work already done.
  const prompted =
    recorded === 0 ? await postAttendancePrompt(client, concluded) : false;

  const notes = [`${meta.label} \`#${shift.id}\` marked concluded. Sign-ups are closed.`];

  if (recorded > 0) {
    notes.push(`Attendance is already recorded for ${recorded}.`);
  } else if (prompted) {
    notes.push(
      `<@${shift.createdBy}> has been asked in the channel to record who turned up.`,
    );
  } else {
    notes.push(
      "⚠️ Couldn't post the attendance prompt — record it with the button on the post instead.",
    );
  }

  return ok(concluded, notes);
}

export async function recordAttendance(
  client: Client,
  actorId: string,
  shift: ShiftRow,
  input: {
    userId: string;
    status: AttendanceStatus;
    minutes: number | null;
    /** Overrides what they signed up as, when staff know better. */
    asAgency?: string | null;
  },
): Promise<OpResult<ShiftRow>> {
  const meta = ATTENDANCE_META[input.status];
  // Only Present and Late earn credited time, so anything else is zero
  // regardless of what was passed in.
  const minutes = meta.paid ? (input.minutes ?? shift.durationMinutes) : 0;

  if (minutes < 0 || minutes > 24 * 60) {
    return fail("Credited time must be between 0 and 24 hours.");
  }

  store.setAttendance({
    shiftId: shift.id,
    userId: input.userId,
    status: input.status,
    minutes,
    recordedBy: actorId,
    note: null,
    asAgency: input.asAgency ?? agencyForAttendance(shift.id, input.userId),
  });

  logAction(client, {
    guildId: shift.guildId,
    actorId,
    action: `${shift.kind}.attendance`,
    summary: `Recorded ${meta.label} for "${shift.title}"`,
    level: "minor",
    target: `${SHIFT_KIND_META[shift.kind].label} #${shift.id}`,
    targetUserId: input.userId,
    details: [
      { name: "Status", value: meta.label },
      { name: "Credited", value: minutes > 0 ? formatDuration(minutes) : "none" },
    ],
  });

  return ok(shift, [
    `<@${input.userId}> recorded ${meta.emoji} **${meta.label}** for **${shift.title}**${
      minutes > 0 ? `, ${formatDuration(minutes)} credited` : ", no time credited"
    }.`,
  ]);
}

/** One row of the dashboard's attendance table, as it should stand. */
export interface AttendanceChange {
  userId: string;
  /** Null for nothing on file: a record there is taken off. */
  status: AttendanceStatus | null;
  /** Blank for the full length. Only Present and Late earn any. */
  minutes: number | null;
}

/** More than a shift ever has, and enough to stop a pasted list running away. */
const BULK_ATTENDANCE_MAX = 200;

/**
 * Everybody's attendance at once, from the table on the dashboard.
 *
 * Each row says how it should stand, so only the ones that differ from
 * what's on file are written, and whoever recorded the rest stays as they
 * were. A row set to nothing takes its record off, for somebody marked by
 * mistake. The hat they wore and the character they played are kept from
 * the record already there, or from their sign-up for a new one. Concluding
 * in the same go is offered, since it's usually the last thing done.
 */
export async function recordAttendanceBulk(
  client: Client,
  actorId: string,
  shift: ShiftRow,
  input: { rows: AttendanceChange[]; conclude: boolean },
): Promise<OpResult<ShiftRow>> {
  if (input.rows.length > BULK_ATTENDANCE_MAX) {
    return fail(`That's more than ${BULK_ATTENDANCE_MAX} people at once. Save it in parts.`);
  }

  const onFile = new Map(store.getAttendance(shift.id).map((entry) => [entry.userId, entry]));
  const seen = new Set<string>();
  const writes: { userId: string; status: AttendanceStatus; minutes: number }[] = [];
  const removals: string[] = [];

  for (const row of input.rows) {
    // The first word on somebody wins: the table comes before anything typed
    // under it.
    if (seen.has(row.userId)) continue;
    seen.add(row.userId);
    if (!/^\d{17,20}$/.test(row.userId)) {
      return fail(`\`${row.userId.slice(0, 30)}\` doesn't look like a Discord user ID.`);
    }

    const before = onFile.get(row.userId);
    if (row.status === null) {
      if (before) removals.push(row.userId);
      continue;
    }

    const minutes = ATTENDANCE_META[row.status].paid ? (row.minutes ?? shift.durationMinutes) : 0;
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 24 * 60) {
      return fail(`Credited time for <@${row.userId}> must be between 0 and 24 hours, in whole minutes.`);
    }
    if (before && before.status === row.status && before.minutes === minutes) continue;
    writes.push({ userId: row.userId, status: row.status, minutes });
  }

  const concluding = input.conclude && shift.state === "scheduled";
  if (writes.length === 0 && removals.length === 0 && !concluding) {
    return fail("Nothing there was any different.");
  }

  for (const write of writes) {
    const before = onFile.get(write.userId);
    store.setAttendance({
      shiftId: shift.id,
      userId: write.userId,
      status: write.status,
      minutes: write.minutes,
      recordedBy: actorId,
      note: before?.note ?? null,
      asAgency: before ? before.asAgency : agencyForAttendance(shift.id, write.userId),
      characterId: before?.characterId ?? null,
    });
  }
  for (const userId of removals) store.clearAttendance(shift.id, userId);

  const notes: string[] = [];
  if (writes.length > 0 || removals.length > 0) {
    const lines = [
      ...writes.map(
        (write) =>
          `<@${write.userId}>: ${ATTENDANCE_META[write.status].label}${write.minutes > 0 ? `, ${formatDuration(write.minutes)}` : ""}`,
      ),
      ...removals.map((userId) => `<@${userId}>: taken off`),
    ];
    logAction(client, {
      guildId: shift.guildId,
      actorId,
      action: `${shift.kind}.attendance`,
      summary: `Recorded attendance for "${shift.title}": ${writes.length + removals.length} changed`,
      level: "minor",
      target: `${SHIFT_KIND_META[shift.kind].label} #${shift.id}`,
      details: [{ name: "Changes", value: lines.join("\n").slice(0, 1024) }],
    });

    const counts = new Map<AttendanceStatus, number>();
    for (const write of writes) counts.set(write.status, (counts.get(write.status) ?? 0) + 1);
    const summary = [...counts.entries()]
      .map(([status, count]) => `${ATTENDANCE_META[status].emoji} ${count} ${ATTENDANCE_META[status].label}`)
      .join(" · ");
    if (writes.length > 0) {
      notes.push(`Saved attendance for ${writes.length} ${writes.length === 1 ? "person" : "people"} on **${shift.title}**: ${summary}.`);
    }
    if (removals.length > 0) {
      notes.push(`Took ${removals.length === 1 ? "one record" : `${removals.length} records`} off.`);
    }
    const unchanged = seen.size - writes.length - removals.length;
    if (unchanged > 0 && onFile.size > 0) notes.push(`The other ${unchanged} were left as they were.`);
  }

  if (concluding) {
    const done = await conclude(client, actorId, store.getShift(shift.id)!);
    if (done.ok) notes.push(done.notes[0]!);
    else notes.push(`⚠️ It wasn't concluded: ${done.reason}`);
  }

  return ok(store.getShift(shift.id)!, notes);
}

/** Writes up what was decided, for a meeting. */
export async function recordMinutes(
  client: Client,
  actorId: string,
  shift: ShiftRow,
  notes: string,
): Promise<OpResult<ShiftRow>> {
  if (shift.kind !== "meeting") {
    return fail("Only meetings have minutes.");
  }

  const trimmed = notes.trim();
  if (!trimmed) return fail("There was nothing to write up.");

  const config = store.getConfig(shift.guildId);
  const channelId = config.meetingMinutesChannelId ?? shift.channelId;

  if (!channelId) {
    return fail(
      "I couldn't find anywhere to post the minutes. Set one with `/appconfig meetings minutes-channel:`.",
    );
  }

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    return fail("The minutes channel is gone or isn't one I can post in.");
  }

  const attendance = store.getAttendance(shift.id);
  const present = attendance.filter((row) => ATTENDANCE_META[row.status].paid);

  await channel.send({
    content: [
      `## 📄 Minutes — ${shift.title}`,
      `${discordTime(shift.startsAt, "F")} · ${present.length} attending`,
      "",
      trimmed,
    ].join("\n"),
    allowedMentions: { parse: [] },
  });

  logAction(client, {
    guildId: shift.guildId,
    actorId,
    action: "meeting.minutes",
    summary: `Minuted "${shift.title}"`,
    level: "important",
    target: `Meeting #${shift.id}`,
    link: `<#${channelId}>`,
  });

  return ok(shift, [`Minutes posted in <#${channelId}>.`]);
}

/**
 * Reads a field that can be blanked as well as changed.
 *
 * Empty is the dashboard's way of saying "nothing here", since a cleared text
 * box sends an empty string. A lone dash is the slash command's, because
 * Discord gives no way to send an empty option — leaving it out means leave it
 * alone, so clearing needs a value that means "clear".
 */
/**
 * Who a meeting is for, and who it pings, checked.
 *
 * Positions have to be real ones; a custom ping has to be role IDs. Neither is
 * required: no positions is everybody, and no custom ping is the usual one.
 */
function checkAudience(
  config: GuildConfig,
  positions: string[],
  pingRoleIds: string[],
): { ok: true; positions: string[]; pingRoleIds: string[] } | { ok: false; reason: string } {
  const named = [...new Set(positions.map((name) => name.trim()).filter(Boolean))];
  const unknown = named.filter((name) => !isPositionName(config, name));
  if (unknown.length > 0) {
    return {
      ok: false,
      reason: `${unknown.map((name) => `**${name}**`).join(", ")} ${unknown.length === 1 ? "isn't a position" : "aren't positions"}. They are: ${positionNames(config).join(", ")}.`,
    };
  }
  const roles = [...new Set(pingRoleIds.map((id) => id.trim()).filter(Boolean))];
  const bad = roles.find((id) => !/^\d{17,20}$/.test(id));
  if (bad) return { ok: false, reason: `\`${bad}\` isn't a Discord role.` };
  // Kept in the server's own order, so the post reads most senior first.
  const ordered = positionNames(config).filter((name) => named.includes(name));
  return { ok: true, positions: ordered, pingRoleIds: roles };
}

/**
 * When the public arrive, read against when the workers do: between then and
 * the end. Null where it's the same moment, which is arriving together.
 */
function checkPublicArrival(raw: string, workersAt: number, minutes: number): OpResult<number | null> {
  const parsed = parseAfter(raw, workersAt);
  if (!parsed.ok) return fail(parsed.error);
  const endsAt = workersAt + minutes * 60_000;
  if (parsed.startsAt < workersAt) {
    return fail(`The public can't arrive before the workers, at ${discordTime(workersAt, "t")}. Give the workers an earlier time.`);
  }
  if (parsed.startsAt >= endsAt) {
    return fail(
      `The public would arrive after it's over, at ${discordTime(endsAt, "t")}. Make it longer, or give the public an earlier time.`,
    );
  }
  return ok(parsed.startsAt === workersAt ? null : parsed.startsAt);
}

function clearable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" || trimmed === "-" ? null : trimmed;
}

/**
 * Posts the public announcement for an event that hasn't got one.
 *
 * Needed because the two are configured at different times: an event
 * scheduled before anybody set a public channel has no announcement, and
 * neither has one whose post was deleted or whose channel the bot couldn't
 * reach at the time. Without this the only way to get one would be to cancel
 * the event and post it again, which would DM everybody signed up for no
 * reason at all.
 */
export async function announce(
  client: Client,
  actorId: string,
  shift: ShiftRow,
): Promise<OpResult<ShiftRow>> {
  if (shift.kind !== "event") {
    return fail("Only events get a public announcement.");
  }
  if (shift.state !== "scheduled") {
    return fail("That event isn't happening any more, so there's nothing to announce.");
  }
  if (shift.publicMessageId) {
    return fail("That's already been announced publicly.");
  }

  const config = store.getConfig(shift.guildId);
  if (!config.eventPublicChannelId) {
    return fail(
      "There's nowhere to announce it. Set a public events channel in the settings first.",
    );
  }

  const announced = await publishPublicEvent(client, shift);
  if (!announced.publicMessageId) {
    return fail(
      `I couldn't post in <#${config.eventPublicChannelId}>. Check I can see it and send messages there.`,
    );
  }

  logAction(client, {
    guildId: shift.guildId,
    actorId,
    action: "event.announce",
    summary: `Announced "${shift.title}" publicly`,
    level: "minor",
    target: `Event #${shift.id}`,
    link: `<#${announced.publicChannelId}>`,
  });

  return ok(announced, publicNote(announced, config));
}

/**
 * What to say about the public announcement, if anything.
 *
 * Silent where events are staff-facing only, which is every server that has
 * not configured a public channel: a line explaining a feature nobody has
 * switched on is noise on every single event post.
 */
function publicNote(shift: ShiftRow, config: GuildConfig): string[] {
  if (shift.kind !== "event") return [];

  if (shift.publicMessageId && shift.publicChannelId) {
    return [
      `📣 Announced in <#${shift.publicChannelId}>, where anyone can press **Interested** to be reminded.`,
    ];
  }

  // Configured but not posted means the send failed — a deleted channel, or
  // permissions. Worth saying, because the silence would otherwise look like
  // the setting had never been made.
  if (config.eventPublicChannelId) {
    return [
      `⚠️ Couldn't post the public announcement in <#${config.eventPublicChannelId}>. Check I can see it and send messages there.`,
    ];
  }

  return [];
}
