import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Client,
  type ModalSubmitInteraction,
} from "discord.js";
import * as store from "./db/store.js";
import { logAction } from "./audit.js";
import { fetchWorkspace } from "./interview.js";
import { refreshStaffPost } from "./review.js";
import { discordTime } from "./shiftTime.js";
import { STATUS_META, type ApplicationRow, type GuildConfig } from "./types.js";

/**
 * Interview appointments, and the reminders for them.
 *
 * Not to be confused with `interview.ts`, which is the question-and-answer the
 * applicant works through. This is the other sense of the word: a time in the
 * diary, two people, and a place.
 *
 * The thing this exists to stop is the commonest way an application dies —
 * nobody turning up. An interview arranged four days ago is an interview both
 * sides have half-forgotten, and the applicant has no way of nudging anybody
 * without feeling like a nuisance. So the bot does the nudging, to both of
 * them, and it tells the applicant the same thing it tells the interviewer.
 */

export const INTERVIEW_RSVP_PREFIX = "app:interviewrsvp";
/** The button that opens the box, and the box itself. Two ids, as elsewhere:
    the router dispatches on the interaction type, but one name for both would
    make a customId collision look intentional. */
export const INTERVIEW_MOVE_PREFIX = "app:interviewmove";
export const INTERVIEW_MOVE_MODAL_PREFIX = "app:interviewmovemodal";

/** Colour of anything about an interview, matching the status it belongs to. */
const COLOUR = STATUS_META.interview.color;

/** How far ahead the sweep looks. A day and a bit, so the day-before lands. */
export const REMINDER_HORIZON_MS = 26 * 60 * 60 * 1000;

/** The details, as both sides are told them. */
function detailLines(application: ApplicationRow): string[] {
  const lines = [
    `**When:** ${discordTime(application.interviewAt!)} (${discordTime(application.interviewAt!, "R")})`,
  ];

  if (application.interviewWith) {
    lines.push(`**Who you're seeing:** <@${application.interviewWith}>`);
  }
  if (application.interviewLocation) {
    lines.push(`**Where:** ${application.interviewLocation}`);
  }

  return lines;
}

/**
 * The two buttons under the applicant's copy.
 *
 * Both of them exist because of the same thing: an applicant who cannot make
 * the time given is, right now, choosing between saying so to a room of staff
 * and simply not turning up — and plenty of people pick the second. A button
 * that says "can we move it" costs them nothing and is the difference between
 * a rearranged interview and a lost candidate.
 *
 * Confirming is not required and nothing is refused for want of it. It is
 * there so the person interviewing knows, the night before, whether anybody is
 * coming.
 */
export function buildApplicantButtons(
  application: ApplicationRow,
): ActionRowBuilder<ButtonBuilder>[] {
  // Nothing left to answer once it has been called off.
  if (!application.interviewAt) return [];

  const confirmed = application.interviewConfirmedAt !== null;

  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`${INTERVIEW_RSVP_PREFIX}:${application.id}`)
        .setLabel(confirmed ? "You said you'll be there" : "I'll be there")
        .setEmoji(confirmed ? "✅" : "👍")
        .setStyle(confirmed ? ButtonStyle.Secondary : ButtonStyle.Success)
        .setDisabled(confirmed),
      new ButtonBuilder()
        .setCustomId(`${INTERVIEW_MOVE_PREFIX}:${application.id}`)
        .setLabel("Ask to move it")
        .setEmoji("🕓")
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

/** Where the record stands, for anything staff read. */
export function interviewState(application: ApplicationRow): string | null {
  if (!application.interviewAt) return null;
  if (application.interviewMoveNote) return "asked to move it";
  if (application.interviewConfirmedAt) return "confirmed";
  return "not confirmed yet";
}

/**
 * What the applicant is sent.
 *
 * Written to be read by somebody who has been waiting and is now nervous. It
 * says what will happen, when, and what to do if they can't make it — that
 * last line matters more than the rest: an applicant who cannot make a time
 * and has not been told how to say so simply doesn't turn up.
 */
export function buildApplicantInvite(
  config: GuildConfig,
  application: ApplicationRow,
  reminder: boolean,
): EmbedBuilder {
  const body = [
    reminder
      ? `This is a reminder about your interview with ${config.organisationName}.`
      : `Your application has reached the interview stage, and we'd like to see you.`,
    "",
    ...detailLines(application),
  ];

  if (application.interviewNote) {
    body.push("", application.interviewNote);
  }

  body.push(
    "",
    application.interviewConfirmedAt
      ? "You've said you'll be there. If that changes, press **Ask to move it** — far better to move it than to miss it."
      : "Press **I'll be there** so we know to expect you. If that time doesn't work, press **Ask to move it** and say when does — far better to move it than to miss it.",
  );

  return new EmbedBuilder()
    .setTitle(reminder ? "🗣️ Your interview is coming up" : "🗣️ Interview arranged")
    .setDescription(body.join("\n"))
    .setColor(COLOUR)
    .setFooter({ text: `${config.organisationName} • Application #${application.sequence}` });
}

/** What whoever is holding it is sent. Shorter: they know how this works. */
export function buildInterviewerNote(
  config: GuildConfig,
  application: ApplicationRow,
  name: string,
  reminder: boolean,
): EmbedBuilder {
  const body = [
    reminder
      ? `You're interviewing **${name}** shortly.`
      : `You're down to interview **${name}**.`,
    "",
    ...detailLines(application),
  ];

  if (application.interviewNote) body.push("", application.interviewNote);

  const state = stateLine(application);
  if (state) body.push("", state);

  return new EmbedBuilder()
    .setTitle(reminder ? "🗣️ Interview coming up" : "🗣️ Interview in your diary")
    .setDescription(body.join("\n"))
    .setColor(COLOUR)
    .setFooter({ text: `${config.organisationName} • Application #${application.sequence}` });
}

/** The name on the application, for anything addressed to staff. */
export function applicantName(application: ApplicationRow): string {
  const answers = store.getAnswerMap(application.id);
  return (
    [answers.get("first_name"), answers.get("surname")].filter(Boolean).join(" ") ||
    "the applicant"
  );
}

/** Sends one person an embed, and says whether it landed. */
async function dm(
  client: Client,
  userId: string,
  embed: EmbedBuilder,
  components: ActionRowBuilder<ButtonBuilder>[] = [],
): Promise<boolean> {
  const user = await client.users.fetch(userId).catch(() => null);
  if (!user) return false;
  return user
    .send({ embeds: [embed], components })
    .then(() => true)
    .catch(() => false);
}

export interface Delivery {
  applicantDm: boolean;
  applicantThread: boolean;
  interviewerDm: boolean;
}

/**
 * Tells both sides, wherever they can be reached.
 *
 * The applicant gets it twice on purpose — once in their own thread and once
 * by DM — because those two fail in different ways. A closed DM is common and
 * silent; a thread they have muted is just as silent. Neither on its own is
 * something to rely on for an appointment somebody has to turn up to, and the
 * caller is told which of them worked so it can say so.
 */
export async function announceInterview(
  client: Client,
  application: ApplicationRow,
  reminder: boolean,
): Promise<Delivery> {
  const config = store.getConfig(application.guildId);
  const delivery: Delivery = {
    applicantDm: false,
    applicantThread: false,
    interviewerDm: false,
  };

  if (!application.interviewAt) return delivery;

  const invite = buildApplicantInvite(config, application, reminder);

  const buttons = buildApplicantButtons(application);

  const workspace = await fetchWorkspace(client, application);
  if (workspace) {
    delivery.applicantThread = await workspace
      .send({
        content: `<@${application.userId}>`,
        embeds: [invite],
        components: buttons,
        allowedMentions: { users: [application.userId] },
      })
      .then(() => true)
      .catch(() => false);
  }

  delivery.applicantDm = await dm(client, application.userId, invite, buttons);

  if (application.interviewWith) {
    delivery.interviewerDm = await dm(
      client,
      application.interviewWith,
      buildInterviewerNote(config, application, applicantName(application), reminder),
    );
  }

  return delivery;
}

/** The line about where things stand, added to what the interviewer is sent. */
function stateLine(application: ApplicationRow): string | null {
  if (application.interviewMoveNote) {
    return `⚠️ **They've asked to move it:** ${application.interviewMoveNote}`;
  }
  if (application.interviewConfirmedAt) return "✅ They've confirmed.";
  return "*They haven't confirmed yet.*";
}

/**
 * Tells whoever is holding it that the applicant has answered.
 *
 * By DM and on the staff post, not in the applicant's thread: a request to
 * move a time is between the two of them, and an applicant watching staff
 * discuss their rearrangement in their own thread is an applicant reading a
 * conversation that wasn't for them.
 */
async function tellTheInterviewer(
  client: Client,
  application: ApplicationRow,
  line: string,
): Promise<void> {
  if (application.interviewWith) {
    await client.users
      .fetch(application.interviewWith)
      .then((user) => user.send(line))
      .catch(() => undefined);
  }

  const thread = application.staffThreadId
    ? await client.channels.fetch(application.staffThreadId).catch(() => null)
    : null;

  if (thread?.isTextBased() && !thread.isDMBased()) {
    await thread
      .send({
        content: application.interviewWith
          ? `<@${application.interviewWith}> ${line}`
          : line,
        allowedMentions: application.interviewWith
          ? { users: [application.interviewWith] }
          : { parse: [] },
      })
      .catch(() => undefined);
  }

  await refreshStaffPost(client, application);
}

/** The applicant's own copy, re-rendered after they have answered it. */
async function updateTheirCopy(
  interaction: ButtonInteraction | ModalSubmitInteraction,
  application: ApplicationRow,
): Promise<void> {
  const config = store.getConfig(application.guildId);

  await interaction.message
    ?.edit({
      embeds: [buildApplicantInvite(config, application, false)],
      components: buildApplicantButtons(application),
    })
    .catch(() => undefined);
}

/**
 * Whichever application the press belongs to, if the presser may answer it.
 *
 * Only the applicant. The buttons ride on a message in their own thread, which
 * staff can see and could press, and "the applicant has confirmed" arriving
 * because a General Manager pressed a button is worse than no confirmation at all.
 */
async function forApplicant(
  interaction: ButtonInteraction | ModalSubmitInteraction,
  applicationId: number,
): Promise<ApplicationRow | null> {
  const application = store.getApplication(applicationId);

  if (!application) {
    await interaction.reply({
      content: "I can't find that application any more.",
      flags: MessageFlags.Ephemeral,
    });
    return null;
  }

  if (application.userId !== interaction.user.id) {
    await interaction.reply({
      content: "That's somebody else's interview.",
      flags: MessageFlags.Ephemeral,
    });
    return null;
  }

  if (!application.interviewAt) {
    await interaction.reply({
      content:
        "There's no interview arranged at the moment. If one was called off, somebody will be in touch about a new time.",
      flags: MessageFlags.Ephemeral,
    });
    return null;
  }

  return application;
}

/** "I'll be there." */
export async function handleInterviewConfirm(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  const application = await forApplicant(interaction, applicationId);
  if (!application) return;

  if (application.interviewConfirmedAt) {
    await interaction.reply({
      content: "You've already said you'll be there. Nothing else to do.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Confirming withdraws an outstanding request to move: somebody who asks to
  // move it and then presses the other button has changed their mind, and
  // leaving both on the record would have staff rearranging an interview the
  // applicant has just agreed to.
  const updated =
    store.updateApplication(application.id, {
      interviewConfirmedAt: Date.now(),
      interviewMoveNote: null,
    }) ?? application;

  await interaction.deferUpdate();
  await updateTheirCopy(interaction, updated);

  await interaction.followUp({
    content: `Thanks — you're down as coming. ${discordTime(updated.interviewAt!, "F")}. If anything changes, press **Ask to move it** and we'll sort something out.`,
    flags: MessageFlags.Ephemeral,
  }).catch(() => undefined);

  await tellTheInterviewer(
    interaction.client,
    updated,
    `✅ **${applicantName(updated)}** has confirmed the interview on ${discordTime(updated.interviewAt!)}.`,
  );

  logAction(interaction.client, {
    guildId: updated.guildId,
    actorId: updated.userId,
    action: "application.interview.confirmed",
    summary: `Applicant confirmed the interview on application #${updated.sequence}`,
    level: "minor",
    target: `Application #${updated.sequence}`,
    targetUserId: updated.userId,
  });
}

/** "Ask to move it" — the modal. */
export async function showInterviewMoveModal(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  const application = await forApplicant(interaction, applicationId);
  if (!application) return;

  const modal = new ModalBuilder()
    .setCustomId(`${INTERVIEW_MOVE_MODAL_PREFIX}:${application.id}`)
    .setTitle("Ask to move the interview")
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("note")
          .setLabel("When could you make it?")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(600)
          // No apology asked for and none wanted. What staff need is the times
          // that work, and a box that invites an explanation gets one instead.
          .setPlaceholder("Any evening after 8, or the weekend. No need to explain."),
      ),
    );

  await interaction.showModal(modal);
}

export async function handleInterviewMoveModal(
  interaction: ModalSubmitInteraction,
  applicationId: number,
): Promise<void> {
  const application = await forApplicant(interaction, applicationId);
  if (!application) return;

  const note = interaction.fields.getTextInputValue("note").trim();

  const updated =
    store.updateApplication(application.id, {
      interviewMoveNote: note,
      // Whatever they said before, this is the current answer.
      interviewConfirmedAt: null,
    }) ?? application;

  await interaction.reply({
    content: [
      "Passed on — somebody will come back to you with a new time.",
      "The one in your diary still stands until they do, so don't worry about it in the meantime.",
    ].join("\n"),
    flags: MessageFlags.Ephemeral,
  });

  await updateTheirCopy(interaction, updated);

  await tellTheInterviewer(
    interaction.client,
    updated,
    [
      `🕓 **${applicantName(updated)}** has asked to move the interview on ${discordTime(updated.interviewAt!)}.`,
      `> ${note.replace(/\n/g, "\n> ")}`,
    ].join("\n"),
  );

  logAction(interaction.client, {
    guildId: updated.guildId,
    actorId: updated.userId,
    action: "application.interview.move",
    summary: `Applicant asked to move the interview on application #${updated.sequence}`,
    level: "important",
    target: `Application #${updated.sequence}`,
    targetUserId: updated.userId,
    details: [{ name: "They said", value: note.slice(0, 1000) }],
  });
}

/**
 * Sends whatever reminders have come due.
 *
 * Runs on the same one-minute sweep as everything else. Only the most urgent
 * outstanding one is actually sent and the rest are marked done, so a bot that
 * was off overnight sends "in an hour" rather than "tomorrow" followed a
 * moment later by "in an hour" — the same rule the shift reminders follow, for
 * the same reason.
 */
export async function sweepInterviewReminders(client: Client): Promise<void> {
  for (const application of store.getInterviewsNeedingReminders(REMINDER_HORIZON_MS)) {
    const config = store.getConfig(application.guildId);
    const offsets = [...config.interviewReminderOffsets].sort((a, b) => b - a);

    const due = offsets.filter(
      (offset) =>
        !application.interviewRemindersSent.includes(offset) &&
        Date.now() >= application.interviewAt! - offset * 60_000,
    );

    if (due.length === 0) continue;

    await announceInterview(client, application, true);

    store.updateApplication(application.id, {
      interviewRemindersSent: [
        ...new Set([...application.interviewRemindersSent, ...due]),
      ],
    });
  }
}
