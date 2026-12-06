import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type Client,
  type Message,
} from "discord.js";
import * as store from "./db/store.js";
import { logAction } from "./audit.js";
import { trackPingRoleIds } from "./tracks.js";
import {
  helpTextFor,
  questionsForTrack,
  validateAnswer,
  type Question,
} from "./questions.js";
import { signature, type CannedContext } from "./cannedReplies.js";
import type { ApplicationRow } from "./types.js";

/**
 * Letting an applicant correct their own answers while on hold.
 *
 * A hold usually means something needs fixing rather than that the applicant
 * has failed, so this hands the fix back to the person who knows the answer,
 * instead of having staff retype it from a DM.
 *
 * The conversation runs in their existing thread rather than a modal, because a
 * modal can only carry five fields and would have to be rebuilt for every
 * question. State lives in `editingQuestion`: null when idle, "?" while waiting
 * for a number, and otherwise the question awaiting a new answer.
 */

export const AMEND_PREFIX = "app:amend";
export const AMEND_CANCEL_PREFIX = "app:amendx";

/** Sentinel stored while waiting for the applicant to pick a question. */
const AWAITING_NUMBER = "?";

const AMEND_COLOUR = 0xf59e0b;

/** The questions an applicant may amend, in the order they were asked. */
function amendableQuestions(application: ApplicationRow): Question[] {
  return questionsForTrack(application.track);
}

export function buildAmendButton(
  application: ApplicationRow,
): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${AMEND_PREFIX}:${application.id}`)
      .setLabel("Amend my application")
      .setEmoji("📝")
      .setStyle(ButtonStyle.Primary),
  );
}

/**
 * Splits what staff typed into one reason per line.
 *
 * Bullets somebody added themselves are stripped, so pasting a list that
 * already reads "- thing" doesn't come back out as "• - thing".
 */
export function parseHoldReasons(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•‣·]|\d+[.)])\s*/, "").trim())
    .filter((line) => line.length > 0);
}

/**
 * The letter an applicant gets when their application is put on hold.
 *
 * Written in the same voice as the reply templates and signed the same way,
 * because from the applicant's side there's no difference between a letter a
 * person typed and one the status flow produced.
 */
export function buildHoldLetter(
  reasons: string[],
  context: CannedContext,
): string {
  return [
    "### APPLICATION – ON HOLD",
    "",
    "Following a review of your application, we have placed it on hold pending some further attention from yourself. This is not a rejection, and no decision has been made against you.",
    "",
    reasons.length === 1
      ? "The following requires your attention:"
      : "The following require your attention:",
    "",
    ...reasons.map((reason) => `• ${reason}`),
    "",
    "You may correct any of your answers yourself using the **Amend my application** button below. Send the number of the answer you wish to change, followed by your revised response.",
    "",
    "Once you have made the necessary changes we will pick your application back up. If anything above is unclear, reply here and we will explain.",
    "",
    signature(context),
  ].join("\n");
}

/**
 * Posts the hold letter and the amend button into the applicant's thread, and
 * DMs a copy. Returns false when the thread couldn't be reached.
 */
export async function offerAmendment(
  client: Client,
  application: ApplicationRow,
  reasons: string[],
  context: CannedContext,
): Promise<boolean> {
  const { fetchWorkspace } = await import("./interview.js");
  const workspace = await fetchWorkspace(client, application);

  const config = store.getConfig(application.guildId);
  const guild = await client.guilds.fetch(application.guildId).catch(() => null);

  const embed = new EmbedBuilder()
    .setTitle("⏸️ Your application has been placed on hold")
    .setColor(AMEND_COLOUR)
    .setAuthor({ name: `${context.staffName} — ${config.organisationName}` })
    .setDescription(buildHoldLetter(reasons, context).slice(0, 4000))
    .setFooter({ text: `Application #${application.sequence}` })
    .setTimestamp();

  // The DM can't carry a working button, so it points back at the thread.
  const user = await client.users.fetch(application.userId).catch(() => null);
  if (user) {
    await user
      .send({
        embeds: [
          EmbedBuilder.from(embed.data).setFooter({
            text: `${guild?.name ?? config.organisationName} • Application #${application.sequence} • Amend it from your application thread`,
          }),
        ],
      })
      .catch(() => undefined);
  }

  if (!workspace) return false;

  await workspace.send({
    content: `<@${application.userId}>`,
    embeds: [embed],
    components: [buildAmendButton(application)],
    allowedMentions: { users: [application.userId] },
  });

  return true;
}

/** Numbered list of their current answers, so they can pick one. */
function buildAnswerList(application: ApplicationRow): EmbedBuilder {
  const answers = store.getAnswerMap(application.id);
  const questions = amendableQuestions(application);

  const lines = questions.map((question, index) => {
    const current = answers.get(question.id)?.trim();
    const shown = current ? truncate(current, 70) : "*not answered*";
    return `**${index + 1}.** ${question.label}\n   ${shown}`;
  });

  return new EmbedBuilder()
    .setTitle("📝 Which answer would you like to change?")
    .setColor(AMEND_COLOUR)
    .setDescription(
      [
        ...lines,
        "",
        "Send the **number** of the answer you'd like to change.",
        "(( Or send `cancel` to stop. ))",
      ].join("\n"),
    )
    .setFooter({ text: `Application #${application.sequence}` });
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

export async function handleAmendStart(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  const application = store.getApplication(applicationId);
  if (!application) {
    await interaction.reply({
      content: "That application no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Their own application only: the button sits in a thread staff can see too.
  if (interaction.user.id !== application.userId) {
    await interaction.reply({
      content: "Only the applicant can amend their own application.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (application.status !== "on_hold") {
    await interaction.reply({
      content:
        "(( This application isn't on hold any more, so it can't be edited from here. Reply in the thread and staff will pick it up. ))",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  store.updateApplication(application.id, { editingQuestion: AWAITING_NUMBER });

  await interaction.reply({
    embeds: [buildAnswerList(application)],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${AMEND_CANCEL_PREFIX}:${application.id}`)
          .setLabel("Never mind")
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
  });
}

export async function handleAmendCancel(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  const application = store.getApplication(applicationId);
  if (!application || interaction.user.id !== application.userId) {
    await interaction.reply({
      content: "That isn't yours to cancel.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  store.updateApplication(application.id, { editingQuestion: null });

  await interaction.update({
    content: "No changes made. Use the button above whenever you're ready.",
    embeds: [],
    components: [],
  });
}

/**
 * Handles a message while the applicant is amending.
 *
 * Returns true when the message was consumed, so the caller knows not to treat
 * it as an ordinary reply to staff.
 */
export async function handleAmendMessage(
  message: Message,
  application: ApplicationRow,
): Promise<boolean> {
  const state = application.editingQuestion;
  if (!state) return false;

  const raw = message.content.trim();

  if (/^(cancel|stop|nevermind|never mind)$/i.test(raw)) {
    store.updateApplication(application.id, { editingQuestion: null });
    await message.reply({
      content: "No changes made. Use **Amend my application** whenever you like.",
      allowedMentions: { repliedUser: false },
    });
    return true;
  }

  if (state === AWAITING_NUMBER) {
    await pickQuestion(message, application, raw);
    return true;
  }

  await applyNewAnswer(message, application, state, raw);
  return true;
}

async function pickQuestion(
  message: Message,
  application: ApplicationRow,
  raw: string,
): Promise<void> {
  const questions = amendableQuestions(application);
  const index = Number.parseInt(raw, 10);

  if (
    !/^\d+$/.test(raw) ||
    Number.isNaN(index) ||
    index < 1 ||
    index > questions.length
  ) {
    await message.reply({
      content: `(( Send a number between 1 and ${questions.length}, or \`cancel\` to stop. ))`,
      allowedMentions: { repliedUser: false },
    });
    return;
  }

  const question = questions[index - 1]!;
  store.updateApplication(application.id, { editingQuestion: question.id });

  const config = store.getConfig(application.guildId);
  const current = store.getAnswerMap(application.id).get(question.id);
  const help = helpTextFor(question, { track: application.track, config });

  const body = [
    `**${index}. ${question.prompt}**`,
    help ? `*${help}*` : "",
    "",
    `**Currently:** ${current?.trim() || "*not answered*"}`,
    "",
    "Send your new answer, or `cancel` to stop.",
  ]
    .filter(Boolean)
    .join("\n");

  await message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(AMEND_COLOUR)
        .setDescription(body)
        .setFooter({ text: `Application #${application.sequence}` }),
    ],
    allowedMentions: { repliedUser: false },
  });
}

async function applyNewAnswer(
  message: Message,
  application: ApplicationRow,
  questionId: string,
  raw: string,
): Promise<void> {
  const questions = amendableQuestions(application);
  const question = questions.find((entry) => entry.id === questionId);

  if (!question) {
    // The question set changed under them; drop back to the list.
    store.updateApplication(application.id, { editingQuestion: AWAITING_NUMBER });
    await message.reply({
      content: "(( That question is no longer part of the form. Pick another number. ))",
      allowedMentions: { repliedUser: false },
    });
    return;
  }

  if (!raw) {
    await message.reply({
      content: "(( I can only read written answers, so please type yours as a message. ))",
      allowedMentions: { repliedUser: false },
    });
    return;
  }

  const config = store.getConfig(application.guildId);
  const result = validateAnswer(question, raw, {
    track: application.track,
    config,
  });

  if (!result.ok) {
    await message.reply({
      content: `⚠️ ${result.error}`,
      allowedMentions: { repliedUser: false },
    });
    return;
  }

  const previous = store.getAnswerMap(application.id).get(question.id) ?? "";
  if (previous === result.value) {
    store.updateApplication(application.id, { editingQuestion: AWAITING_NUMBER });
    await message.reply({
      embeds: [buildAnswerList(application)],
      content: "That's the same as what's on file, so nothing changed.",
      allowedMentions: { repliedUser: false },
    });
    return;
  }

  store.saveAnswer(application.id, question.id, raw, result.value);
  store.updateApplication(application.id, { editingQuestion: AWAITING_NUMBER });

  await propagateAmendment(message.client, application, question, previous, result.value);

  await message.reply({
    content: `✅ **${question.label}** updated to **${result.value}**. That's been passed to the team.`,
    embeds: [buildAnswerList(store.getApplication(application.id) ?? application)],
    allowedMentions: { repliedUser: false },
  });
}

/**
 * Pushes an amended answer everywhere it already appears.
 *
 * The staff post and any personnel record are rebuilt from the stored answers,
 * so refreshing them is enough. The consent record is a rendered image that was
 * signed at submission, so it is deliberately not regenerated behind anyone's
 * back — staff are told to reissue it when a field it carries has changed.
 */
async function propagateAmendment(
  client: Client,
  application: ApplicationRow,
  question: Question,
  previous: string,
  next: string,
): Promise<void> {
  const { refreshStaffPost } = await import("./review.js");
  const { updatePersonnelRecord } = await import("./personnel.js");

  const current = store.getApplication(application.id) ?? application;

  await refreshStaffPost(client, current);
  if (current.personnelMessageId || current.personnelThreadId) {
    await updatePersonnelRecord(client, current).catch(() => undefined);
  }

  const handler = current.claimedBy ?? current.lastRepliedBy;
  const config = store.getConfig(current.guildId);

  if (current.staffThreadId) {
    const thread = await client.channels
      .fetch(current.staffThreadId)
      .catch(() => null);

    if (thread?.isThread()) {
      const embed = new EmbedBuilder()
        .setTitle("📝 The applicant amended their application")
        .setColor(AMEND_COLOUR)
        .setDescription(
          [
            `**${question.label}**`,
            `Was: ${previous || "*not answered*"}`,
            `Now: **${next}**`,
            CONSENT_FIELDS.has(question.id)
              ? "\n⚠️ This appears on the signed consent record. Use **Consent Record** to reissue it before sending a background check."
              : "",
          ]
            .filter(Boolean)
            .join("\n"),
        )
        .setFooter({ text: `Application #${current.sequence}` });

      const pingRoles =
        trackPingRoleIds(config, current.track);

      await thread
        .send({
          content: handler
            ? `<@${handler}>`
            : pingRoles.map((id) => `<@&${id}>`).join(" ") || undefined,
          embeds: [embed],
          allowedMentions: handler ? { users: [handler] } : { roles: pingRoles },
        })
        .catch(() => undefined);
    }
  }

  logAction(client, {
    guildId: current.guildId,
    actorId: current.userId,
    action: "application.amended",
    summary: `Applicant amended ${question.label} on #${current.sequence}`,
    level: "important",
    target: `Application #${current.sequence}`,
    targetUserId: current.userId,
    details: [
      { name: "Field", value: question.label },
      { name: "Was", value: previous.slice(0, 500) || "(blank)" },
      { name: "Now", value: next.slice(0, 500) },
    ],
  });
}

/**
 * Answers that are printed onto the signed consent image. Changing one makes
 * the existing render stale, which matters because it's the document the LSPD
 * background check is submitted against.
 */
const CONSENT_FIELDS = new Set([
  "title",
  "first_name",
  "surname",
  "dob",
  "address",
  "city",
  "state",
  "phone",
  "gender",
  "race",
  "consent_signature",
  "consent_date",
]);
