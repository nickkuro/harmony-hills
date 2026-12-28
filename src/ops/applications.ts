import { appliedPosition, seniorRefusal } from "./seniority.js";
import { candidateOf, hiringRefusal } from "./hiringBlocks.js";
import { EmbedBuilder, type Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import { fetchWorkspace } from "../interview.js";
import { applyStatusChange, refreshStaffPost } from "../review.js";
import { offerAmendment, parseHoldReasons } from "../amend.js";
import { expandCannedReplies, type CannedContext } from "../cannedReplies.js";
import {
  AUTHORISED_COMPANY,
  buildRecordRequest,
  isValidConsentUrl,
  type PortalField,
} from "../backgroundCheck.js";
import { STATUS_META, type ApplicationRow, type Status } from "../types.js";
import { discordTime, parseShiftStart } from "../shiftTime.js";
import {
  announceInterview,
  applicantName,
  type Delivery,
} from "../interviewTimes.js";
import { hasFeature } from "../permissions.js";
import { fail, ok, type OpResult } from "./types.js";
import { dropChannel } from "./discordCleanup.js";

/**
 * Application operations, shared by the slash commands and the dashboard.
 *
 * The status change itself already lived in `review.ts` as a client-first
 * function; what was trapped in the interaction handlers was everything
 * around it. These are those, moved out unchanged.
 */

function truncate(value: string, limit: number): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1)}…`;
}

/** Reads the sender's own name and job title, for the signature on a letter. */
async function senderContext(
  client: Client,
  application: ApplicationRow,
  actorId: string,
): Promise<{ context: CannedContext; displayName: string; avatarUrl: string | undefined }> {
  const config = store.getConfig(application.guildId);
  const guild = await client.guilds.fetch(application.guildId).catch(() => null);
  const member = guild
    ? await guild.members.fetch(actorId).catch(() => null)
    : null;
  const user = member ? null : await client.users.fetch(actorId).catch(() => null);

  const displayName = member?.displayName ?? user?.username ?? "Staff";
  const record = store.getPersonnelRecord(application.guildId, actorId);
  const answers = store.getAnswerMap(application.id);

  return {
    context: {
      config,
      staffName: displayName,
      staffPosition: record?.currentPosition?.trim() || config.signatureTitle,
      applicantName: answers.get("first_name")?.trim() ?? "",
    },
    displayName,
    avatarUrl: (member ?? user)?.displayAvatarURL(),
  };
}

// ---------------------------------------------------------------------------
// Claiming
// ---------------------------------------------------------------------------

export async function setClaim(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  claiming: boolean,
): Promise<OpResult<ApplicationRow>> {
  if (claiming && application.claimedBy && application.claimedBy !== actorId) {
    return fail(
      `This application is claimed by <@${application.claimedBy}>. Ask them to release it first.`,
    );
  }
  if (!claiming && application.claimedBy && application.claimedBy !== actorId) {
    return fail(
      `This application is claimed by <@${application.claimedBy}>, not you.`,
    );
  }
  if (claiming === (application.claimedBy === actorId)) {
    return fail(claiming ? "You already have this one." : "You don't hold this one.");
  }

  const updated = store.updateApplication(application.id, {
    claimedBy: claiming ? actorId : null,
  })!;

  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.claim",
    summary: `${claiming ? "Claimed" : "Released"} application #${application.sequence}`,
    level: "minor",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
  });

  await refreshStaffPost(client, updated);

  return ok(updated, [
    claiming
      ? "Claimed. Your name is on the review post."
      : "Released. Anyone can pick it up now.",
  ]);
}

/**
 * Puts somebody else's name on an application, or takes one off.
 *
 * Claiming is self-service and stays that way: it is how the people doing the
 * work divide it up between them, and the refusals in `setClaim` are what stop
 * two of them writing to the same applicant. This is the other thing — a
 * manager handing work out, or unsticking an application whose handler has
 * gone quiet — so it overrides rather than negotiates. The caller checks the
 * rank; by the time it gets here the decision has been made.
 *
 * Whoever gains it is told, and whoever loses it is told, because an
 * application changing hands silently is how two people both assume the other
 * has it.
 */
export async function assignHandler(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  handlerId: string | null,
): Promise<OpResult<ApplicationRow>> {
  const previous = application.claimedBy;

  // The dashboard collects this as typed text, so the shape is checked here
  // rather than there: a mistyped id would otherwise be stored and shown as a
  // mention that renders as a raw number nobody can look up.
  if (handlerId !== null && !/^\d{17,20}$/.test(handlerId)) {
    return fail(
      "That isn't a Discord user ID. Turn on Developer Mode, right-click somebody and Copy User ID — or leave it empty to take everyone off it.",
    );
  }

  if (previous === handlerId) {
    return fail(
      handlerId
        ? `<@${handlerId}> already has this one.`
        : "Nobody has this one as it is.",
    );
  }

  const updated = store.updateApplication(application.id, {
    claimedBy: handlerId,
  })!;

  /*
   * Checked and reported rather than refused. A server may well want somebody
   * named on an application who works through a colleague, and refusing that
   * would be this file deciding how a hiring team is organised. But an
   * assignment to somebody who cannot open the thing is worth saying out loud
   * at the moment it is made.
   */
  const notes: string[] = [];
  if (handlerId) {
    const guild = await client.guilds.fetch(application.guildId).catch(() => null);
    const member = guild
      ? await guild.members.fetch(handlerId).catch(() => null)
      : null;

    if (!member) {
      notes.push(
        `⚠️ <@${handlerId}> isn't in the server, so they won't see any of this.`,
      );
    } else if (
      !hasFeature(member, store.getConfig(application.guildId), "applications.work")
    ) {
      notes.push(
        `⚠️ <@${handlerId}> can't work on applications, so they won't be able to act on it.`,
      );
    }
  }

  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.handler",
    summary: handlerId
      ? `Put ${previous ? "a new handler" : "a handler"} on application #${application.sequence}`
      : `Took the handler off application #${application.sequence}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    details: [
      { name: "Was", value: previous ? `<@${previous}>` : "unclaimed" },
      { name: "Now", value: handlerId ? `<@${handlerId}>` : "unclaimed" },
    ],
  });

  const name = nameOn(updated);

  if (handlerId && handlerId !== actorId) {
    await client.users
      .fetch(handlerId)
      .then((user) =>
        user.send(
          [
            `You've been put on **application #${updated.sequence} — ${name}** by <@${actorId}>.`,
            updated.staffThreadId
              ? `https://discord.com/channels/${updated.guildId}/${updated.staffThreadId}`
              : "",
          ]
            .filter(Boolean)
            .join("\n"),
        ),
      )
      .catch(() => undefined);
  }

  if (previous && previous !== actorId) {
    await client.users
      .fetch(previous)
      .then((user) =>
        user.send(
          handlerId
            ? `**Application #${updated.sequence} — ${name}** has been passed to <@${handlerId}>. Nothing needed from you.`
            : `You've been taken off **application #${updated.sequence} — ${name}**.`,
        ),
      )
      .catch(() => undefined);
  }

  await refreshStaffPost(client, updated);

  return ok(updated, [
    handlerId
      ? `<@${handlerId}> is now handling this one${previous ? `, taking over from <@${previous}>` : ""}. They've been told.`
      : `Taken off <@${previous}>. Anyone can pick it up now.`,
    ...notes,
  ]);
}

// ---------------------------------------------------------------------------
// Replying
// ---------------------------------------------------------------------------

export interface ReplyOutcome {
  application: ApplicationRow;
  body: string;
  deliveredToThread: boolean;
  deliveredToDm: boolean;
}

/**
 * Why this person can't accept or deny, or null where they can.
 *
 * Checked here rather than on each surface: the status menu, the dashboard,
 * a canned letter and the deny box all come through these ops. Fails closed if
 * they can't be looked up.
 */
async function decisionRefusal(
  client: Client,
  guildId: string,
  actorId: string,
): Promise<string | null> {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const member = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  if (member && hasFeature(member, store.getConfig(guildId), "applications.decide")) return null;
  return "Accepting and denying needs **Accept and deny**, which your position doesn't open.";
}

/** A denial's reason fits in the applicant's letter and its embed with room to spare. */
export const MAX_DENIAL_REASON = 1000;

function cleanDenialReason(raw: string | null): string | null {
  const reason = (raw ?? "").trim().replace(/\n{3,}/g, "\n\n");
  return reason || null;
}

/**
 * Writes to the applicant, in their thread and by DM.
 *
 * Canned tags are expanded here rather than by the caller, so both surfaces
 * get the same letters and the same signature. A template that carries a
 * status applies it *after* delivery: a final decision locks the thread, and
 * locking first would leave the letter undeliverable.
 */
export async function sendReply(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  typed: string,
  rawReason: string | null = null,
): Promise<OpResult<ReplyOutcome>> {
  const trimmed = typed.trim();
  if (!trimmed) return fail("There was nothing to send.");
  const reason = cleanDenialReason(rawReason);
  if (reason && reason.length > MAX_DENIAL_REASON) {
    return fail(`Keep the reason under ${MAX_DENIAL_REASON} characters.`);
  }

  const config = store.getConfig(application.guildId);
  const { context, displayName, avatarUrl } = await senderContext(
    client,
    application,
    actorId,
  );

  const expansion = expandCannedReplies(trimmed, { ...context, reason });
  // Checked before anything is sent: the letter gives the reason, so it can't
  // go out without one.
  if (expansion.status === "accepted" || expansion.status === "denied") {
    const refused = await decisionRefusal(client, application.guildId, actorId);
    if (refused) return fail(`${refused} Nothing was sent.`);
  }
  if (expansion.needsReason.length > 0 && !reason) {
    return fail(
      `${expansion.needsReason.map((key) => `\`[${key}]\``).join(", ")} needs a reason. They're told it in the letter.`,
    );
  }
  const body = expansion.body;

  const guild = await client.guilds.fetch(application.guildId).catch(() => null);

  const embed = new EmbedBuilder()
    .setTitle("📩 A reply from our Human Resources department")
    .setAuthor({
      name: `${displayName} — ${config.organisationName}`,
      ...(avatarUrl ? { iconURL: avatarUrl } : {}),
    })
    .setDescription(truncate(body, 4000))
    .setColor(STATUS_META[application.status].color)
    .setFooter({ text: `Application #${application.sequence}` })
    .setTimestamp();

  let deliveredToThread = false;
  const workspace = await fetchWorkspace(client, application);
  if (workspace) {
    try {
      await workspace.send({
        content: `<@${application.userId}> — you have a reply below. Answer here in this thread and it'll reach the person handling your application.`,
        embeds: [embed],
        allowedMentions: { users: [application.userId] },
      });
      deliveredToThread = true;
    } catch {
      deliveredToThread = false;
    }
  }

  let deliveredToDm = false;
  const user = await client.users.fetch(application.userId).catch(() => null);
  if (user) {
    try {
      await user.send({
        embeds: [
          EmbedBuilder.from(embed.data).setFooter({
            text: `${guild?.name ?? config.organisationName} • Application #${application.sequence}`,
          }),
        ],
      });
      deliveredToDm = true;
    } catch {
      deliveredToDm = false;
    }
  }

  store.addReply(application.id, actorId, body, deliveredToThread, deliveredToDm);

  // Remembered so their reply pings the right person, even unclaimed.
  store.updateApplication(application.id, { lastRepliedBy: actorId });

  // Leave a copy in the staff thread so the conversation is on the record.
  if (application.staffThreadId) {
    const thread = await client.channels
      .fetch(application.staffThreadId)
      .catch(() => null);
    if (thread?.isThread()) {
      await thread
        .send({
          embeds: [
            EmbedBuilder.from(embed.data).setFooter({
              text: `Sent to applicant • thread: ${deliveredToThread ? "✅" : "❌"} • DM: ${deliveredToDm ? "✅" : "❌"}`,
            }),
          ],
        })
        .catch(() => undefined);
    }
  }

  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.reply",
    summary: `Replied to application #${application.sequence}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    details: [
      { name: "Message", value: body.slice(0, 1000) },
      { name: "Thread", value: deliveredToThread ? "delivered" : "failed" },
      { name: "DM", value: deliveredToDm ? "delivered" : "failed" },
    ],
  });

  const notes = [
    deliveredToThread
      ? "✅ Posted in their application thread."
      : "❌ Couldn't post in their application thread.",
    deliveredToDm
      ? "✅ Sent as a DM."
      : "❌ DM failed. They likely have DMs closed.",
  ];

  if (expansion.used.length > 0) {
    notes.push(`📄 Used ${expansion.used.map((key) => `\`[${key}]\``).join(", ")}.`);
  }
  if (expansion.unknown.length > 0) {
    notes.push(
      `⚠️ ${expansion.unknown.map((key) => `\`[${key}]\``).join(", ")} isn't a template, so it was sent as written.`,
    );
  }

  const seniorBlock =
    expansion.status === "accepted"
      ? (hiringRefusal(application.guildId, candidateOf(application)) ??
        (await seniorRefusal(
          client,
          application.guildId,
          actorId,
          [appliedPosition(application.id)],
          "accept somebody into it",
        )))
      : null;
  if (seniorBlock) {
    notes.push(`⚠️ The reply went out, but the status wasn't changed: ${seniorBlock}`);
  }

  if (expansion.status && expansion.status !== application.status && !seniorBlock) {
    if (expansion.conflictingStatus) {
      notes.push(
        `⚠️ Those templates set different outcomes. Went with **${STATUS_META[expansion.status].label}**.`,
      );
    }

    const result = await applyStatusChange(
      client,
      application,
      expansion.status,
      actorId,
      // The reason goes on the history too, so it's there after the letter.
      { notifyApplicant: false, ...(expansion.status === "denied" && reason ? { note: reason } : {}) },
    );

    notes.push(
      `${STATUS_META[expansion.status].emoji} Status set to **${STATUS_META[expansion.status].label}**, with no separate message on top of your reply.`,
    );

    if (result.acceptanceNotes.length > 0) {
      notes.push(
        result.hadProblem
          ? "**Acceptance actions: needs attention**"
          : "**Acceptance actions**",
        ...result.acceptanceNotes.map((note) => `• ${note}`),
      );
    }
  } else if (expansion.status) {
    notes.push(
      `${STATUS_META[expansion.status].emoji} Already **${STATUS_META[expansion.status].label}**, so the status was left as it was.`,
    );
  }

  return ok(
    {
      application: store.getApplication(application.id) ?? application,
      body,
      deliveredToThread,
      deliveredToDm,
    },
    notes,
  );
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

/**
 * Moves an application, for every status except On Hold.
 *
 * A hold has to say why, so it has its own op below rather than being a
 * special case buried in this one.
 */
export async function setStatus(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  next: Status,
  rawReason: string | null = null,
): Promise<OpResult<ApplicationRow>> {
  if (next === application.status) {
    return fail(`Already ${STATUS_META[next].label}.`);
  }
  if (next === "on_hold") {
    return fail("A hold needs a reason. Use the hold form instead.");
  }
  if (next === "accepted" || next === "denied") {
    const refused = await decisionRefusal(client, application.guildId, actorId);
    if (refused) return fail(refused);
  }
  const reason = cleanDenialReason(rawReason);
  if (next === "denied") {
    if (!reason) return fail("Denying an application needs a reason. They're told it.");
    if (reason.length > MAX_DENIAL_REASON) {
      return fail(`Keep the reason under ${MAX_DENIAL_REASON} characters.`);
    }
  }
  if (next === "accepted") {
    const barred = hiringRefusal(application.guildId, candidateOf(application));
    if (barred) return fail(barred);
    const refused = await seniorRefusal(
      client,
      application.guildId,
      actorId,
      [appliedPosition(application.id)],
      "accept somebody into it",
    );
    if (refused) return fail(refused);
  }

  const result = await applyStatusChange(client, application, next, actorId, {
    notifyApplicant: true,
    ...(next === "denied" && reason ? { note: reason } : {}),
  });

  const notes = [
    `${STATUS_META[next].emoji} Status set to **${STATUS_META[next].label}**. They've been told${next === "denied" ? ", with the reason" : ""}.`,
  ];

  if (result.acceptanceNotes.length > 0) {
    notes.push(
      result.hadProblem
        ? "**Acceptance actions: needs attention**"
        : "**Acceptance actions**",
      ...result.acceptanceNotes.map((note) => `• ${note}`),
    );
  }

  return ok(result.updated, notes);
}

/**
 * Places an application on hold, with the reasons that caused it.
 *
 * The letter is the notification, so the generic status message is suppressed
 * and the applicant gets the amend button instead.
 */
export async function holdApplication(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  rawReasons: string,
): Promise<OpResult<ApplicationRow>> {
  const reasons = parseHoldReasons(rawReasons);
  if (reasons.length === 0) {
    return fail("Nothing was set out, so the application hasn't been moved.");
  }

  const { context } = await senderContext(client, application, actorId);

  await applyStatusChange(client, application, "on_hold", actorId, {
    notifyApplicant: false,
    note: reasons.join("\n"),
  });

  const updated = store.getApplication(application.id) ?? application;
  const offered = await offerAmendment(client, updated, reasons, context);

  return ok(updated, [
    `⏸️ Set to **On Hold** with ${reasons.length} point${reasons.length === 1 ? "" : "s"}.`,
    offered
      ? "✅ They've been sent the letter and can amend their answers from their thread."
      : "❌ Couldn't reach their thread, so the button isn't there. Check the DM landed, or tell them another way.",
    ...reasons.map((reason) => `• ${reason}`),
  ]);
}

// ---------------------------------------------------------------------------
// Interviews
// ---------------------------------------------------------------------------

/** "day", "3 hours", "45 minutes": a span of minutes, said the way people say it. */
function describeMinutes(minutes: number): string {
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? "day" : `${days} days`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "hour" : `${hours} hours`;
  }
  return `${minutes} minutes`;
}

/**
 * A reminder offset as it reads in a sentence.
 *
 * `describeMinutes` gives "day" and "hour" for the round ones, and "reminded
 * day and hour beforehand" needs the articles putting back.
 */
function lead(offset: number): string {
  const text = describeMinutes(offset);
  if (/^\d/.test(text)) return text;
  // Sound, not spelling: "an hour" has a silent h, and a rule that only looks
  // at the first letter writes "a hour" every time.
  return /^(?:[aeiou]|hour)/i.test(text) ? `an ${text}` : `a ${text}`;
}

/** How the delivery of an announcement reads back to whoever arranged it. */
function deliveryNotes(delivery: Delivery, withId: string | null): string[] {
  const notes: string[] = [];

  if (delivery.applicantThread && delivery.applicantDm) {
    notes.push("They've been told in their thread and by DM.");
  } else if (delivery.applicantThread) {
    notes.push(
      "Posted in their thread. **Their DMs are closed**, so the thread is the only place they'll see it.",
    );
  } else if (delivery.applicantDm) {
    notes.push("Sent to them by DM. Their application thread couldn't be reached.");
  } else {
    notes.push(
      "⚠️ **Couldn't reach the applicant at all** — no thread and no DMs. Tell them another way before the day.",
    );
  }

  if (withId && !delivery.interviewerDm) {
    notes.push(
      `⚠️ Couldn't DM <@${withId}> about it. They'll see it on the application, but not in their messages.`,
    );
  }

  return notes;
}

/**
 * Puts an interview in the diary and tells both sides.
 *
 * The point of the whole thing is the reminders, so the awkward cases are the
 * ones worth spelling out:
 *
 * - **Booked at short notice.** Any reminder window that has already gone by
 *   is marked as sent rather than left to fire, or arranging something for an
 *   hour's time would send "your interview is in an hour" the moment it was
 *   arranged, right underneath the message saying so.
 * - **Moved.** A new time clears the record of what has been sent, because the
 *   reminders that went out were about the old one.
 * - **Not at that stage yet.** Arranging an interview moves the application to
 *   Interview, quietly — the applicant is told about the interview rather than
 *   getting a bare "your application is now at Interview" a second beforehand.
 */
export async function setInterview(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  input: {
    when: string;
    withId?: string | null;
    location?: string | null;
    note?: string | null;
  },
): Promise<OpResult<ApplicationRow>> {
  if (STATUS_META[application.status].terminal) {
    return fail(
      `This application is already ${STATUS_META[application.status].label}, so there's nothing left to interview for.`,
    );
  }

  const parsed = parseShiftStart(input.when);
  if (!parsed.ok) return fail(parsed.error);

  const at = parsed.startsAt;
  const withId = input.withId?.trim() || application.claimedBy || actorId;
  const location = input.location?.trim() || null;
  const note = input.note?.trim() || null;

  if (note && note.length > 900) {
    return fail("Keep the note under 900 characters.");
  }

  const config = store.getConfig(application.guildId);
  const alreadyPast = config.interviewReminderOffsets.filter(
    (offset) => Date.now() >= at - offset * 60_000,
  );

  store.updateApplication(application.id, {
    interviewAt: at,
    interviewWith: withId,
    interviewLocation: location,
    interviewNote: note,
    interviewRemindersSent: alreadyPast,
    // A new time is a new question. Whatever they said about the old one —
    // agreed to it, or asked to move it — is not an answer to this one.
    interviewConfirmedAt: null,
    interviewMoveNote: null,
  });

  let updated = store.getApplication(application.id)!;
  const moved = application.status !== "interview";

  if (moved) {
    await applyStatusChange(client, updated, "interview", actorId, {
      notifyApplicant: false,
      note: `Interview arranged for ${new Date(at).toUTCString()}`,
    });
    updated = store.getApplication(application.id) ?? updated;
  }

  const delivery = await announceInterview(client, updated, false);
  await refreshStaffPost(client, updated);

  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.interview",
    summary: `Interview arranged for application #${application.sequence}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    details: [
      { name: "When", value: new Date(at).toUTCString() },
      { name: "With", value: `<@${withId}>` },
      { name: "Where", value: location ?? "—" },
    ],
  });

  const remaining = config.interviewReminderOffsets.filter(
    (offset) => !alreadyPast.includes(offset),
  );

  const notes = [
    `🗣️ Interview set for ${discordTime(at)} (${discordTime(at, "R")}), with <@${withId}>.`,
    ...(location ? [`**Where:** ${location}`] : []),
    ...deliveryNotes(delivery, withId),
    remaining.length > 0
      ? `Both of you will be reminded ${remaining
          .sort((one, two) => two - one)
          .map(lead)
          .join(" and ")} beforehand.`
      : "It's too close for a reminder, so this message is the only warning either of you gets.",
  ];

  if (moved) notes.push("The application has moved to **Interview**.");

  return ok(updated, notes);
}

/**
 * Calls it off.
 *
 * Tells both sides rather than quietly clearing the field: the whole reason
 * this exists is that people turn up to things, and the one thing worse than
 * forgetting an interview is turning up to one that was cancelled.
 */
export async function clearInterview(
  client: Client,
  actorId: string,
  application: ApplicationRow,
): Promise<OpResult<ApplicationRow>> {
  if (!application.interviewAt) {
    return fail("There's no interview arranged on this one.");
  }

  const was = application.interviewAt;
  const withId = application.interviewWith;

  store.updateApplication(application.id, {
    interviewAt: null,
    interviewWith: null,
    interviewLocation: null,
    interviewNote: null,
    interviewRemindersSent: [],
    interviewConfirmedAt: null,
    interviewMoveNote: null,
  });

  const updated = store.getApplication(application.id)!;
  const config = store.getConfig(application.guildId);

  const embed = new EmbedBuilder()
    .setTitle("Interview called off")
    .setDescription(
      [
        `The interview arranged for ${discordTime(was)} is no longer going ahead.`,
        "",
        "Your application is still open, and somebody will be in touch about a new time.",
      ].join("\n"),
    )
    .setColor(STATUS_META.on_hold.color)
    .setFooter({
      text: `${config.organisationName} • Application #${application.sequence}`,
    });

  const workspace = await fetchWorkspace(client, updated);
  await workspace
    ?.send({
      content: `<@${updated.userId}>`,
      embeds: [embed],
      allowedMentions: { users: [updated.userId] },
    })
    .catch(() => undefined);

  await client.users
    .fetch(updated.userId)
    .then((user) => user.send({ embeds: [embed] }))
    .catch(() => undefined);

  if (withId && withId !== actorId) {
    await client.users
      .fetch(withId)
      .then((user) =>
        user.send(
          `The interview you were down for with **${applicantName(updated)}** (${discordTime(was)}) has been called off.`,
        ),
      )
      .catch(() => undefined);
  }

  await refreshStaffPost(client, updated);

  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.interview.clear",
    summary: `Interview called off for application #${application.sequence}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    details: [{ name: "Was", value: new Date(was).toUTCString() }],
  });

  return ok(updated, [
    `Interview called off. Both of you have been told, and the application stays where it is.`,
  ]);
}

// ---------------------------------------------------------------------------
// Deletion
// ---------------------------------------------------------------------------

/** The name on the record, for the log entry written before it goes. */
function nameOn(application: ApplicationRow): string {
  const answers = store.getAnswerMap(application.id);
  return (
    [answers.get("first_name"), answers.get("surname")]
      .filter(Boolean)
      .join(" ") || "no name given"
  );
}

/**
 * Erases an application, and optionally the threads it created.
 *
 * This exists for test applications — the half-finished ones left behind while
 * a server is being set up — and it is deliberately the only thing on the
 * dashboard that destroys anything outright. Everything else moves a record to
 * a status; this takes it off the books, with its answers, its letters, its
 * history and its warnings.
 *
 * The applicant is not told. There is no version of "your application has been
 * deleted" that reads as anything but a slammed door, and where this is used
 * properly there is nobody on the other end to read it.
 *
 * Refused where money has moved. Everything else — accepted, on the roster,
 * mid-interview — is allowed, because the board asked for it and the
 * confirmation page has already said in plain words what it costs.
 */
export async function deleteApplication(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  options: { removeThreads: boolean },
): Promise<OpResult<null>> {
  const trail = store.countApplicationTrail(application.id);

  if (trail.payments > 0) {
    return fail(
      `This record has ${trail.payments} payment line${trail.payments === 1 ? "" : "s"} against it, so it can't be deleted — a payroll run would be left pointing at nothing. Retire the record instead.`,
    );
  }

  const name = nameOn(application);

  /*
   * Logged before the deletion rather than after it. The entry is the only
   * thing that will survive this, so it is written while there is still
   * something to write it from — and if the delete then fails, a log saying
   * somebody tried is the honest record of what happened.
   */
  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.delete",
    summary: `Deleted application #${application.sequence} — ${name}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    danger: true,
    details: [
      { name: "Track", value: application.track },
      { name: "Status", value: STATUS_META[application.status].label },
      {
        name: "Filed on it",
        value:
          [
            `${trail.answers} answers`,
            `${trail.replies} replies`,
            `${trail.history} status changes`,
            `${trail.events} record events`,
            `${trail.leaves} leave requests`,
            `${trail.discipline} warnings`,
          ].join(", ") || "nothing",
      },
    ],
  });

  const removed: string[] = [];
  if (options.removeThreads) {
    if (await dropChannel(client, application.staffThreadId)) removed.push("the staff thread");
    if (await dropChannel(client, application.workspaceId)) removed.push("their own thread");
    if (await dropChannel(client, application.personnelThreadId)) removed.push("the personnel thread");
  }

  if (!store.deleteApplication(application.id)) {
    return fail("Couldn't delete it. Nothing has been changed.");
  }

  const notes = [
    `🗑️ **Application #${application.sequence} — ${name}** has been deleted, along with everything filed on it.`,
  ];
  if (options.removeThreads) {
    notes.push(
      removed.length > 0
        ? `Also deleted ${removed.join(" and ")}.`
        : "There were no threads left to delete.",
    );
  }
  notes.push("This can't be undone.");

  return ok(null, notes);
}

// ---------------------------------------------------------------------------
// Background check
// ---------------------------------------------------------------------------

export interface BackgroundCheck {
  /** The LSPD portal's criminal history request, field by field in its order. */
  fields: PortalField[];
}

/** Fills in the LSPD criminal history request from the application, ready to copy. */
export function generateBackgroundCheck(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  input: { consentUrl: string; signedBy: string },
): OpResult<BackgroundCheck> {
  const consentUrl = input.consentUrl.trim();
  const signedBy = input.signedBy.trim();

  // Needed until the market is an authorised company: the portal rejects a
  // request without the signed authorisation. Optional after that.
  if (!consentUrl && !AUTHORISED_COMPANY) {
    return fail("We'll need the consent link: the portal rejects the request without the signed authorisation.");
  }
  if (consentUrl && !isValidConsentUrl(consentUrl)) {
    return fail(
      "That consent link doesn't look like a valid URL. It needs to start with `http://` or `https://`.",
    );
  }
  if (!signedBy) {
    return fail("We'll need your own name: the portal asks who is filing it, and you sign it.");
  }

  const config = store.getConfig(application.guildId);
  const answers = store.getAnswerMap(application.id);

  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.background_check",
    summary: `Generated the LSPD criminal history request for application #${application.sequence}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    details: [
      { name: "Consent link", value: consentUrl || "none" },
      { name: "Filed by (employee)", value: signedBy },
    ],
  });

  return ok({
    fields: buildRecordRequest({
      answers,
      organisationName: config.organisationName,
      consentUrl,
      filedBy: signedBy,
    }),
  });
}
