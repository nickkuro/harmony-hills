import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type ButtonInteraction,
  type Client,
  type Guild,
  type GuildTextBasedChannel,
  type Message,
  type OverwriteResolvable,
  type PartialMessage,
  type StringSelectMenuInteraction,
  type TextChannel,
} from "discord.js";
import * as store from "./db/store.js";
import { keepDiscordReply } from "./db/publicStore.js";
import { applicantRefusal, blockFor } from "./ops/hiringBlocks.js";
import { closedMessageFor, filledReason, trackIsOpen, trackLabel, trackPingRoleIds } from "./tracks.js";
import {
  helpTextFor,
  optionsForQuestion,
  questionsForTrack,
  validateAnswer,
  type Question,
} from "./questions.js";
import { renderTemplate, sanitiseChannelName, sanitiseThreadName } from "./naming.js";
import { mentionRoles } from "./permissions.js";
import { publishApplication, relayApplicantReply } from "./review.js";
import { handleAmendMessage } from "./amend.js";
import { updatePersonnelRecord } from "./personnel.js";
import { logAction } from "./audit.js";
import { env } from "./config.js";
import {
  EMPLOYMENT_STATUS_META,
  STATUS_META,
  type ApplicationRow,
  type GuildConfig,
  type Track,
} from "./types.js";

export const ANSWER_PREFIX = "app:answer";
export const CANCEL_PREFIX = "app:cancel";
export const HELP_PREFIX = "app:help";

export function answerSelectId(applicationId: number, questionId: string): string {
  return `${ANSWER_PREFIX}:${applicationId}:${questionId}`;
}

export function cancelButtonId(applicationId: number): string {
  return `${CANCEL_PREFIX}:${applicationId}`;
}

export function helpButtonId(applicationId: number): string {
  return `${HELP_PREFIX}:${applicationId}`;
}

// ---------------------------------------------------------------------------
// Eligibility
// ---------------------------------------------------------------------------

export type Eligibility = { ok: true } | { ok: false; reason: string };

/** Whether somebody may start an application on a track. Shared with the website. */
export function checkEligibility(
  config: GuildConfig,
  guildId: string,
  userId: string,
  track: Track,
): Eligibility {
  const open = trackIsOpen(config, track) ? 1 : 0;
  if (!open) return { ok: false, reason: closedMessageFor(config, track) };

  // Banned out of character: whichever character they'd apply as.
  const banned = blockFor(guildId, { userId });
  if (banned) return { ok: false, reason: applicantRefusal(banned) };

  // Open, but with every posting on it filled.
  const filled = filledReason(config, track);
  if (filled) return { ok: false, reason: filled };

  if (!config.reviewForumId) {
    return {
      ok: false,
      reason:
        "(( The application system hasn't finished being set up. No review channel is configured yet. Please let a member of staff know. ))",
    };
  }

  const active = store.getActiveInterview(guildId, userId);
  if (active) {
    const where = active.workspaceId ? `<#${active.workspaceId}>` : "your open application";
    return {
      ok: false,
      reason: `We've already got an application open with you over in ${where}. Do carry on there and finish it off, or close it first if you'd rather start again.`,
    };
  }

  if (!config.allowMultipleOpen) {
    const openApplications = store.getOpenApplications(guildId, userId);
    if (openApplications.length > 0) {
      const existing = openApplications[0]!;
      const where = existing.workspaceId ? `<#${existing.workspaceId}>` : "your open application";
      return {
        ok: false,
        reason: `You've already got an application with us awaiting a decision (${where}). Let us get through that one first and we'll be in touch.`,
      };
    }
  }

  const lastDecided = store.getLastDecidedApplication(guildId, userId, track);
  if (lastDecided) {
    if (!config.allowReapply) {
      return {
        ok: false,
        reason:
          "Our records show we've already reached a decision on an application from you for this position, and we're not taking repeat applications at the moment. Do speak to a member of the team if you think that's in error.",
      };
    }
    if (config.reapplyCooldownHours > 0) {
      const readyAt =
        lastDecided.updatedAt + config.reapplyCooldownHours * 60 * 60 * 1000;
      if (Date.now() < readyAt) {
        return {
          ok: false,
          reason: `We'd ask you to leave it a little longer before applying for this position again. You'd be welcome to try <t:${Math.floor(readyAt / 1000)}:R>.`,
        };
      }
    }
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Starting an application
// ---------------------------------------------------------------------------

export async function startInterview(
  interaction: ButtonInteraction,
  track: Track,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const config = store.getConfig(interaction.guildId);
  const eligibility = checkEligibility(
    config,
    interaction.guildId,
    interaction.user.id,
    track,
  );

  if (!eligibility.ok) {
    await interaction.editReply({ content: eligibility.reason });
    return;
  }

  const application = store.createApplication({
    guildId: interaction.guildId,
    userId: interaction.user.id,
    track,
    workspaceMode: config.workspaceMode,
  });

  let workspace: GuildTextBasedChannel;
  try {
    workspace = await createWorkspace(
      interaction.guild,
      config,
      application,
      interaction.user.id,
      interaction.user.username,
      interaction.member?.displayName ?? interaction.user.username,
    );
  } catch (error) {
    store.updateApplication(application.id, { state: "cancelled" });
    console.error("[interview] failed to create workspace", error);
    await interaction.editReply({
      content:
        "(( I couldn't open your application thread. This usually means the bot is missing permissions in the configured channel. Please let a member of staff know. ))",
    });
    return;
  }

  const updated = store.updateApplication(application.id, {
    workspaceId: workspace.id,
  })!;

  await interaction.editReply({
    content: `We've opened a file for you in <#${workspace.id}>. Head over and one of our team will take your details.`,
  });

  await postIntro(workspace, config, updated, interaction.user.id);
  await askQuestion(interaction.client, updated);
}

/** Opens the applicant's thread or channel. Shared with the website. */
export async function createWorkspace(
  guild: Guild,
  config: GuildConfig,
  application: ApplicationRow,
  userId: string,
  username: string,
  displayName: string,
): Promise<GuildTextBasedChannel> {
  const namingContext = {
    application,
    answers: new Map<string, string>(),
    username,
    displayName,
  };
  const rendered = renderTemplate(config.threadNameTemplate, namingContext);
  const fallback = `${application.track}-${application.sequence}`;

  if (config.workspaceMode === "channel") {
    const overwrites: OverwriteResolvable[] = [
      {
        id: guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: userId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
        ],
      },
    ];

    for (const roleId of config.staffRoleIds) {
      if (!guild.roles.cache.has(roleId)) continue;
      overwrites.push({
        id: roleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageMessages,
        ],
      });
    }

    return guild.channels.create({
      name: sanitiseChannelName(rendered, fallback),
      type: ChannelType.GuildText,
      parent: config.workspaceCategoryId ?? undefined,
      permissionOverwrites: overwrites,
      reason: `Application #${application.sequence} opened by ${username}`,
    });
  }

  const parentId = config.applicationChannelId ?? config.panelChannelId;
  if (!parentId) {
    throw new Error("No application channel or panel channel is configured.");
  }

  const parent = await guild.channels.fetch(parentId);
  if (!parent || parent.type !== ChannelType.GuildText) {
    throw new Error(`Channel ${parentId} is not a text channel threads can live in.`);
  }

  const thread = await (parent as TextChannel).threads.create({
    name: sanitiseThreadName(rendered, fallback),
    type:
      config.workspaceMode === "public_thread"
        ? ChannelType.PublicThread
        : ChannelType.PrivateThread,
    invitable: false,
    autoArchiveDuration: 10080,
    reason: `Application #${application.sequence} opened by ${username}`,
  });

  await thread.members.add(userId);
  return thread;
}

async function postIntro(
  workspace: GuildTextBasedChannel,
  config: GuildConfig,
  application: ApplicationRow,
  userId: string,
): Promise<void> {
  const total = questionsForTrack(application.track).length;
  const label = trackLabel(application.track);

  const lines = [
    `## ${label} Application`,
    `Thank you for your interest in ${config.organisationName}, <@${userId}>.`,
    "",
    `You're through to our Human Resources department. We'll take you through **${total} questions** covering your details and background. It shouldn't take more than a few minutes.`,
    "",
    "Everything you tell us is held in confidence and used only to process your application. A criminal record is **not** a barrier to working with us.",
    "",
    "(( Answer each question as an ordinary message in this thread, or use the dropdown when one is offered. Your answers save as you go, so you can pick up where you left off. ))",
    `(( Press **Cancel Application** at any point to stop. If the thread goes quiet for **${config.inactivityTimeoutMinutes} minutes** it closes on its own and you can start again from the panel. ))`,
    "(( Stuck on a question, or something isn't making sense? Press **Get help** and somebody from Human Resources will be called in. ))",
  ];

  /*
   * Nobody is paged by this message.
   *
   * Opening a thread used to ping the Human Resources roles, which meant every
   * curious press of the panel button pulled a person away from what they were
   * doing — for an application that, more often than not, was abandoned two
   * questions in. The submission still pings them on the staff post, which is
   * the moment there is actually something to read, and **Get help** below
   * covers the applicant who needs somebody before then.
   */
  await workspace.send({
    content: lines.join("\n"),
    allowedMentions: { users: [userId], roles: [] },
  });
}

// ---------------------------------------------------------------------------
// Asking questions
// ---------------------------------------------------------------------------

/** Posts the question the application is currently sitting on. */
export async function askQuestion(
  client: Client,
  application: ApplicationRow,
): Promise<void> {
  const workspace = await fetchWorkspace(client, application);
  if (!workspace) return;

  const config = store.getConfig(application.guildId);
  const questions = questionsForTrack(application.track);
  const question = questions[application.questionIndex];
  if (!question) return;

  const help = helpTextFor(question, { track: application.track, config });

  const body = [
    `**Question ${application.questionIndex + 1} of ${questions.length}**`,
    `### ${question.prompt}`,
  ];
  if (help) body.push(help);
  if (question.kind === "select" && question.allowCustom) {
    body.push("*(( Pick an option below, or type your own answer. ))*");
  }
  if (question.kind === "paragraph") {
    body.push("*(( Take as much space as you need, but send it as one message. ))*");
  }

  const components: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] = [];

  const choices =
    question.kind === "select"
      ? optionsForQuestion(question, { track: application.track, config })
      : [];

  if (choices.length > 0) {
    components.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(answerSelectId(application.id, question.id))
          .setPlaceholder("Choose an option…")
          .addOptions(
            choices.slice(0, 25).map((option) => {
              const builder = new StringSelectMenuOptionBuilder()
                .setLabel(option.label)
                .setValue(option.value);
              if (option.description) builder.setDescription(option.description);
              return builder;
            }),
          ),
      ) as ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>,
    );
  }

  /*
   * Help sits beside Cancel, and only on the question being asked.
   *
   * Answering a question seals its message and strips these, so there is
   * exactly one live pair in the thread at any time — the applicant cannot
   * page anybody from a question they answered an hour ago, and does not have
   * to scroll to find the button either. Cancel stays last: the destructive
   * one should not be the one under your thumb.
   */
  components.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(helpButtonId(application.id))
        .setLabel("Get help")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(cancelButtonId(application.id))
        .setLabel("Cancel Application")
        .setStyle(ButtonStyle.Danger),
    ) as ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>,
  );

  const message = await workspace.send({
    content: body.join("\n"),
    components,
  });

  store.updateApplication(application.id, { lastQuestionMessageId: message.id });
}

/** Rewrites the question message as a record of the answer given. */
async function sealQuestionMessage(
  client: Client,
  application: ApplicationRow,
  question: Question,
  value: string,
): Promise<void> {
  if (!application.lastQuestionMessageId) return;

  const workspace = await fetchWorkspace(client, application);
  if (!workspace) return;

  try {
    const message = await workspace.messages.fetch(
      application.lastQuestionMessageId,
    );
    const trimmed = value.length > 900 ? `${value.slice(0, 900)}…` : value;

    // Taken, but queried: an answer that is valid and probably not what was
    // meant. See `note` on the question.
    const note = question.note?.(value);

    await message.edit({
      content: [
        `### ${question.prompt}`,
        `✅ **${question.label}:** ${trimmed}`,
        ...(note ? [note] : []),
      ].join("\n"),
      components: [],
    });
  } catch {
    // The message was deleted or is otherwise unreachable; nothing to seal.
  }
}

// ---------------------------------------------------------------------------
// Receiving answers
// ---------------------------------------------------------------------------

/**
 * How long after sending a message an edit to it is still worth relaying.
 *
 * Generous, because the case this exists for is somebody writing a letter in
 * two passes and the case after that is noticing a wrong time an hour later.
 * Bounded, because an edit to something from a fortnight ago pinging the
 * handler reads as a fault rather than as news.
 */
const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * What was last carried through for each message.
 *
 * Discord fires an update for things that are not edits — a link unfurling,
 * a pin, an embed resolving — and where the original was never cached there is
 * nothing to compare against to tell those apart. Remembering what was relayed
 * means the same words are never relayed twice however the event arrived.
 */
const relayed = new Map<string, { content: string; at: number }>();

function alreadyRelayed(messageId: string, content: string): boolean {
  const now = Date.now();
  for (const [id, seen] of relayed) {
    if (now - seen.at > EDIT_WINDOW_MS) relayed.delete(id);
  }

  if (relayed.get(messageId)?.content === content) return true;

  relayed.set(messageId, { content, at: now });
  return false;
}

/**
 * An applicant editing something they already sent.
 *
 * The bot used to hear a message once, at the moment it arrived, and never
 * again — so somebody who sent "Dear Kirsten," and then edited that message to
 * add the rest of the letter had exactly "Dear Kirsten," carried through to
 * the people handling their application. The staff post was frozen on a
 * greeting, the letter sat in a thread most staff cannot open, and the handler
 * had no way to know there was anything more to read.
 *
 * So an edit is relayed like a reply, marked as an edit. Both routes in are
 * covered, because both froze the same way: the applicant's own thread, and a
 * reply sent to the bot by DM.
 */
export async function handleEditedMessage(
  message: Message | PartialMessage,
): Promise<void> {
  /*
   * discord.js types this event's message as complete, and for an edit it
   * usually is. A message the bot has not cached arrives hollow instead —
   * which for something sent hours ago, or before the last restart, is the
   * ordinary case rather than the odd one. Hence `Partials.Message` on the
   * client, and hence the fetch: nothing below can be decided without the
   * author and the words.
   */
  const full = message.partial
    ? await message.fetch().catch(() => null)
    : message;
  if (!full || full.author.bot) return;

  /*
   * Discord sets this only when somebody actually edited the words. An embed
   * resolving or a pin fires the same event and leaves it alone, which is the
   * cheapest way to tell an edit from everything else wearing its clothes.
   */
  if (!full.editedTimestamp) return;

  if (Date.now() - full.createdTimestamp > EDIT_WINDOW_MS) return;

  const content = full.content.trim();

  // A reply sent to the bot directly, then corrected there.
  if (!full.inGuild()) {
    const open = store
      .getSubmittedApplicationsByUser(full.author.id)
      .find((row) => !STATUS_META[row.status].terminal);

    if (!open || alreadyRelayed(full.id, content)) return;

    keepReply(open, full, "dm", true);
    await relayApplicantReply(
      full.client,
      open,
      content,
      full.attachments.map((attachment) => attachment.url),
      null,
      { edited: true },
    );
    return;
  }

  const application = store.getApplicationByWorkspace(full.channelId);
  if (!application || application.userId !== full.author.id) return;

  /*
   * Only once it is with staff, matching the reply path exactly.
   *
   * An application still being filled in has its answers sealed into the
   * question message as they are given; editing the message that answered
   * question four does not change the answer on file, and relaying it as
   * though it were a letter to the handler would say it had.
   */
  if (application.state !== "submitted") return;
  if (alreadyRelayed(full.id, content)) return;

  keepReply(application, full, "thread", true);
  await relayApplicantReply(
    full.client,
    application,
    content,
    full.attachments.map((attachment) => attachment.url),
    full.url,
    { edited: true },
  );
}

/**
 * An applicant's reply, kept as it's relayed, so the application's dashboard
 * page shows their side of the conversation beside Human Resources'. An edit
 * rewrites the one kept. Failing to keep it never stops it reaching Human
 * Resources.
 */
function keepReply(application: ApplicationRow, message: Message, source: "thread" | "dm", edited: boolean): void {
  try {
    keepDiscordReply({
      applicationId: application.id,
      source,
      messageId: message.id,
      body: message.content.trim(),
      attachments: message.attachments.map((attachment) => attachment.url),
      jumpUrl: source === "thread" ? message.url : null,
      sentAt: message.createdTimestamp,
      edited,
    });
  } catch (error) {
    console.error("[interview] failed to keep an applicant's reply", error);
  }
}

/** Handles a plain message sent by the applicant in their workspace. */
export async function handleAnswerMessage(message: Message): Promise<void> {
  if (message.author.bot) return;

  // A reply to the bot's DM, which is the natural thing to do when staff have
  // just written to you there.
  if (!message.inGuild()) {
    await handleDirectMessage(message);
    return;
  }

  const application = store.getApplicationByWorkspace(message.channelId);
  if (!application) return;
  // Staff talking in the applicant's thread is left alone; only the applicant's
  // own messages are answers or replies.
  if (application.userId !== message.author.id) return;

  // A new hire replying with their banking details after acceptance.
  if (application.awaitingRouting) {
    await handleRoutingReply(message, application);
    return;
  }

  // Mid-amendment, so the message is a question number or a new answer rather
  // than something to pass to staff.
  if (application.editingQuestion) {
    const consumed = await handleAmendMessage(message, application);
    if (consumed) return;
  }

  if (application.state !== "in_progress") {
    // Submitted and waiting on staff: carry it through to the review thread
    // rather than letting it sit where nobody is looking.
    if (application.state === "submitted") {
      const text = message.content.trim();

      // Written down as carried, so an edit that puts the words back how they
      // were doesn't announce itself as news.
      alreadyRelayed(message.id, text);

      keepReply(application, message, "thread", false);
      await relayApplicantReply(
        message.client,
        application,
        text,
        message.attachments.map((attachment) => attachment.url),
        message.url,
      );
    }
    return;
  }

  const config = store.getConfig(application.guildId);
  const questions = questionsForTrack(application.track);
  const question = questions[application.questionIndex];
  if (!question) return;

  if (question.kind === "select" && !question.allowCustom) {
    await message.reply({
      content: "(( Please choose one of the options from the dropdown above. ))",
      allowedMentions: { repliedUser: false },
    });
    return;
  }

  const raw = message.content.trim();
  if (!raw) {
    await message.reply({
      content:
        "(( I can only read written answers, so please type yours as a message. ))",
      allowedMentions: { repliedUser: false },
    });
    return;
  }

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

  await recordAnswer(message.client, application, question, raw, result.value);
}

/**
 * Handles a DM sent to the bot.
 *
 * Staff replies arrive as a DM with a name and avatar on them, so replying to
 * that DM is the obvious thing for an applicant to do. Before this those
 * messages went nowhere at all: the applicant got no error, assumed they had
 * been heard, and waited for an answer nobody knew to write.
 */
/**
 * One pointer per person per half a day.
 *
 * The bot's DMs are open to the whole server and most of what lands there is
 * not a question — a thanks, a test, somebody who clicked the wrong name. One
 * helpful line is worth sending; a running commentary on every message
 * afterwards is exactly the chatter this is here to stop. In memory rather
 * than in the database on purpose: a restart forgetting who it has answered
 * costs one extra line to one person.
 */
const DM_POINTER_COOLDOWN_MS = 12 * 60 * 60 * 1000;
const pointedAt = new Map<string, number>();

function shouldPoint(userId: string): boolean {
  const last = pointedAt.get(userId) ?? 0;
  if (Date.now() - last < DM_POINTER_COOLDOWN_MS) return false;
  pointedAt.set(userId, Date.now());
  return true;
}

/** The first guild the bot shares with them. Nearly always the only one. */
async function sharedGuild(message: Message): Promise<Guild | null> {
  for (const guild of message.client.guilds.cache.values()) {
    // The cache first: a member who has spoken recently is already here, and
    // this saves the round trip on the common case.
    if (guild.members.cache.has(message.author.id)) return guild;

    const member = await guild.members
      .fetch(message.author.id)
      .catch(() => null);
    if (member) return guild;
  }
  return null;
}

/** Where to go to apply, as a sentence, or null when nothing is set up. */
function whereToApply(config: GuildConfig, guildId: string): string | null {
  if (!config.panelChannelId) return null;

  // A jump link where there is a message to jump to, so the button is one
  // click away rather than somewhere in a channel they have to scroll.
  const link = config.panelMessageId
    ? `https://discord.com/channels/${guildId}/${config.panelChannelId}/${config.panelMessageId}`
    : null;

  return link
    ? `You can apply here: ${link}`
    : `Applications are opened from <#${config.panelChannelId}>.`;
}

/**
 * A direct message to the bot.
 *
 * Three kinds of person send one, and they want three different things.
 *
 * **Somebody mid-application** is answering staff, and their message is
 * carried through to the people handling it. That is the path this exists for
 * and it is unconditional — no cooldown, no pointer, just the relay.
 *
 * **Somebody who works here** is usually saying thanks to a reminder, or
 * trying to do something the dashboard does. They get a hello and a way in.
 *
 * **Everybody else** gets told where to apply, once.
 *
 * What none of them gets any more is the old answer: "I can't match you to an
 * open application." True, unhelpful, and sent to a hired member of staff who
 * had simply replied to a shift reminder. And a decided application is not an
 * open one — relaying a hired member's DM into the archived thread of the
 * application that hired them pings whoever handled it, weeks later, in a
 * place nobody is reading.
 */
async function handleDirectMessage(message: Message): Promise<void> {
  const text = message.content.trim();

  const open = store
    .getSubmittedApplicationsByUser(message.author.id)
    .find((row) => !STATUS_META[row.status].terminal);

  if (open) {
    alreadyRelayed(message.id, text);

    keepReply(open, message, "dm", false);
    await relayApplicantReply(
      message.client,
      open,
      text,
      message.attachments.map((attachment) => attachment.url),
      null,
    );

    await message
      .reply(
        "Thank you. That's been passed to the person handling your application, and they'll come back to you here.",
      )
      .catch(() => undefined);
    return;
  }

  /*
   * The cooldown is checked before anything is looked up, so a run of messages
   * costs one member lookup rather than one each. Somebody who is not in the
   * server at all has their slot spent on a message that is never sent, which
   * is the right way round: it rate-limits the work rather than the person.
   */
  if (!shouldPoint(message.author.id)) return;

  const guild = await sharedGuild(message);
  if (!guild) return;

  const config = store.getConfig(guild.id);
  const record = store.getPersonnelRecord(guild.id, message.author.id);
  const employed =
    record !== null && !EMPLOYMENT_STATUS_META[record.employmentStatus].former;

  const lines = employed
    ? [
        `Hello — nothing to worry about, I just don't read messages here.`,
        "",
        `Anything you need is either in the server or on the dashboard: your hours and what you're owed, filing a leave, and the rest of it.`,
        ...(env.web
          ? [
              "",
              `**The dashboard:** ${env.web.publicUrl}/dashboard`,
              "Run `/dashboard` in the server and I'll sort your sign-in out.",
            ]
          : []),
        "",
        // Deliberately not naming a rank: which job title somebody should ask
        // is a thing every server arranges differently, and this file is not
        // where that gets decided.
        `And if it's something for ${config.organisationName} rather than for me, ask in the server — somebody there will see it.`,
      ]
    : [
        `Hello — I don't read messages here, I'm afraid, so nobody will see this one.`,
        "",
        ...(whereToApply(config, guild.id)
          ? [
              `If you'd like to join ${config.organisationName}, start an application and you'll get a thread of your own where we can talk properly.`,
              "",
              whereToApply(config, guild.id)!,
            ]
          : [
              `If you'd like to join ${config.organisationName}, look for the application post in the server and you'll get a thread of your own where we can talk properly.`,
            ]),
        "",
        "Once one is open, anything you send me here reaches the people handling it.",
      ];

  await message.reply(lines.join("\n")).catch(() => undefined);
}

/**
 * Accepts the routing number a new hire sends after being taken on, updates
 * their personnel record, and closes the thread now the exchange is finished.
 */
async function handleRoutingReply(
  message: Message,
  application: ApplicationRow,
): Promise<void> {
  const raw = message.content.trim();
  const digits = raw.replace(/\D/g, "");

  if (!raw || digits.length < 4 || raw.length > 32) {
    await message.reply({
      content:
        "That doesn't look like a routing number. Could you check it and send it again?\n(( Run **/banking** in game, or see <https://banking.gta.world>. ))",
      allowedMentions: { repliedUser: false },
    });
    return;
  }

  const updated = store.updateApplication(application.id, {
    routingNumber: raw,
    awaitingRouting: 0,
  })!;

  const filed = await updatePersonnelRecord(message.client, updated);

  await message.reply({
    content: [
      "Thank you. That's been added to your file and payroll can be set up.",
      "",
      "Welcome to the team.",
      filed
        ? ""
        : "\n(( Your personnel record couldn't be updated automatically; staff have been notified. ))",
    ]
      .join("\n")
      .trim(),
    allowedMentions: { repliedUser: false },
  });

  // Let staff know it arrived, on the review post.
  if (updated.staffThreadId) {
    const thread = await message.client.channels
      .fetch(updated.staffThreadId)
      .catch(() => null);
    if (thread?.isThread()) {
      await thread
        .send({
          content: `💳 <@${updated.userId}> supplied their routing number. Personnel record ${filed ? "updated" : "**not** updated, please check it"}.`,
          allowedMentions: { users: [] },
        })
        .catch(() => undefined);
    }
  }

  await closeWorkspace(
    message.client,
    updated,
    "Onboarding complete. Routing number received.",
  );
}

/** Handles a dropdown selection for the current question. */
export async function handleAnswerSelect(
  interaction: StringSelectMenuInteraction,
  applicationId: number,
  questionId: string,
): Promise<void> {
  const application = store.getApplication(applicationId);

  if (!application || application.state !== "in_progress") {
    await interaction.reply({
      content: "This application is no longer open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (application.userId !== interaction.user.id) {
    await interaction.reply({
      content: "This isn't your application.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(application.guildId);
  const questions = questionsForTrack(application.track);
  const question = questions[application.questionIndex];

  if (!question || question.id !== questionId) {
    await interaction.reply({
      content: "That question has already been answered.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const raw = interaction.values[0] ?? "";
  const result = validateAnswer(question, raw, {
    track: application.track,
    config,
  });

  if (!result.ok) {
    await interaction.reply({
      content: `⚠️ ${result.error}`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferUpdate();
  await recordAnswer(interaction.client, application, question, raw, result.value);
}

/** Saves an answer and moves the interview forward. */
async function recordAnswer(
  client: Client,
  application: ApplicationRow,
  question: Question,
  raw: string,
  value: string,
): Promise<void> {
  store.saveAnswer(application.id, question.id, raw, value);
  await sealQuestionMessage(client, application, question, value);

  const questions = questionsForTrack(application.track);
  const nextIndex = application.questionIndex + 1;

  const advanced = store.updateApplication(application.id, {
    questionIndex: nextIndex,
    lastQuestionMessageId: null,
  })!;

  if (nextIndex < questions.length) {
    await askQuestion(client, advanced);
    return;
  }

  await submitApplication(client, advanced);
}

// ---------------------------------------------------------------------------
// Cancelling and finishing
// ---------------------------------------------------------------------------

/**
 * How long one press of **Get help** holds off the next.
 *
 * Long enough that a nervous double-press, or a second thought thirty seconds
 * later, is one call rather than three. Short enough that somebody still stuck
 * half an hour on can ask again and be heard.
 */
const HELP_COOLDOWN_MS = 10 * 60_000;

/**
 * When each application last called somebody in.
 *
 * In memory rather than on the record: it exists to stop a burst of presses
 * becoming a burst of pings, and a restart forgetting one costs at most a
 * single extra ping on a thread where somebody is already asking for help.
 */
const helpAsked = new Map<number, number>();

/**
 * The applicant asking for a person.
 *
 * This is the only thing in an application thread that pings Human Resources.
 * The alternative — pinging on every thread opened — spent people's attention
 * on applications nobody had written a word into yet, and taught everybody to
 * ignore the ping by the time one of them mattered.
 */
export async function handleHelpRequest(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  const application = store.getApplication(applicationId);

  if (!application || application.state !== "in_progress") {
    await interaction.reply({
      content: "This application is no longer open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Staff pressing it would page their own colleagues on somebody else's
  // behalf, which is not what the button is for — they are already here.
  if (application.userId !== interaction.user.id) {
    await interaction.reply({
      content:
        "That button is the applicant's. If they need a hand, you're already in the thread — just say so.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const now = Date.now();
  for (const [id, at] of helpAsked) {
    if (now - at > HELP_COOLDOWN_MS) helpAsked.delete(id);
  }

  const last = helpAsked.get(application.id);
  if (last !== undefined && now - last < HELP_COOLDOWN_MS) {
    await interaction.reply({
      content:
        "Human Resources have already been called for this thread and it hasn't been long. Hold tight — somebody will be with you. Anything you want to add, type it here and they'll see it.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  helpAsked.set(application.id, now);

  const config = store.getConfig(application.guildId);
  const roles = trackPingRoleIds(config, application.track);

  // Where they are, so whoever arrives knows what they are arriving at
  // without reading the whole thread back.
  const questions = questionsForTrack(application.track);
  const question = questions[application.questionIndex];
  const where = question
    ? `They're on question ${application.questionIndex + 1} of ${questions.length}: **${question.label}**.`
    : "They've answered everything and are waiting on the last step.";

  await interaction.reply({
    content: [
      roles.length > 0
        ? `${mentionRoles(roles)}: <@${application.userId}> has asked for help on application **#${application.sequence}**.`
        : `<@${application.userId}> has asked for help on application **#${application.sequence}**.`,
      where,
      "",
      "(( Somebody will be with you shortly. In the meantime, say what you're stuck on and they'll read it when they arrive. ))",
    ].join("\n"),
    // The applicant pressed the button; pinging them back would be absurd.
    allowedMentions: { roles, users: [] },
  });

  /*
   * Logged as important, not minor.
   *
   * A server with no ping roles set for the track has just called for a person
   * and reached nobody, and the log channel is then the only place that says
   * so. Quiet traffic this is not: at the other end of it is somebody sitting
   * in a thread waiting.
   */
  logAction(interaction.client, {
    guildId: application.guildId,
    actorId: application.userId,
    action: "application.help",
    summary: `Asked for help on #${application.sequence}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    details: [
      { name: "Where", value: question?.label ?? "Finished the questions" },
      ...(roles.length === 0
        ? [{ name: "⚠️ Nobody paged", value: "No ping roles are set for this track." }]
        : []),
    ],
  });
}

export async function handleCancel(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  const application = store.getApplication(applicationId);

  if (!application || application.state !== "in_progress") {
    await interaction.reply({
      content: "This application is no longer open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const isApplicant = application.userId === interaction.user.id;
  if (!isApplicant) {
    await interaction.reply({
      content: "Only the applicant can cancel this application.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  store.updateApplication(application.id, {
    state: "cancelled",
    status: "withdrawn",
  });

  logAction(interaction.client, {
    guildId: application.guildId,
    actorId: interaction.user.id,
    action: "application.cancelled",
    summary: "Cancelled their own application",
    level: "minor",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
  });

  await interaction.update({ components: [] });
  await interaction.followUp({
    content:
      "That's no trouble. Your application has been closed and nothing was sent on. You'd be welcome to apply again whenever you're ready.\n\n(( Start a new one from the application panel any time. ))",
  });

  await closeWorkspace(
    interaction.client,
    application,
    "Application cancelled by the applicant.",
    true,
  );
}

/**
 * Submits a completed application and hands it to staff.
 *
 * The one way an application reaches Human Resources, whether its questions
 * were answered in a Discord thread or on the website: the same review post,
 * the same status history, the same line in the audit log.
 */
export async function submitApplication(
  client: Client,
  application: ApplicationRow,
): Promise<void> {
  const config = store.getConfig(application.guildId);
  const submitted = store.updateApplication(application.id, {
    state: "submitted",
    status: "pending",
    submittedAt: Date.now(),
  })!;

  store.addStatusHistory(
    application.id,
    null,
    "pending",
    application.userId,
    "Application submitted.",
  );

  logAction(client, {
    guildId: application.guildId,
    actorId: application.userId,
    action: "application.submitted",
    summary: `Submitted a ${trackLabel(application.track)} application${application.source === "web" ? " on the website" : ""}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
  });

  const workspace = await fetchWorkspace(client, submitted);

  if (config.renameOnSubmit && workspace) {
    await renameWorkspace(client, config, submitted, workspace);
  }

  let published = false;
  try {
    await publishApplication(client, submitted);
    published = true;
  } catch (error) {
    console.error("[interview] failed to publish application to review forum", error);
  }

  if (workspace) {
    const lines = [
      "## ✅ Application received",
      `Thank you, <@${submitted.userId}>, that's everything we need. Your ${trackLabel(submitted.track)} application has gone through to our Human Resources department at ${config.organisationName}.`,
      "",
      "Someone will look it over and come back to you here. If anything changes in the meantime, or you have questions, just leave a message in this thread.",
    ];

    if (!published) {
      lines.push(
        "",
        "(( ⚠️ The application couldn't be filed automatically. Staff have been alerted and will pick it up manually. Nothing you entered has been lost. ))",
      );
    }

    await workspace.send({
      content: lines.join("\n"),
      allowedMentions: { users: [submitted.userId] },
    });
  }
}

async function renameWorkspace(
  client: Client,
  config: GuildConfig,
  application: ApplicationRow,
  workspace: GuildTextBasedChannel,
): Promise<void> {
  try {
    const guild = await client.guilds.fetch(application.guildId);
    const member = await guild.members.fetch(application.userId).catch(() => null);
    const answers = store.getAnswerMap(application.id);

    const rendered = renderTemplate(config.threadNameSubmittedTemplate, {
      application,
      answers,
      username: member?.user.username ?? "applicant",
      displayName: member?.displayName ?? "Applicant",
    });

    const fallback = `${application.track}-${application.sequence}`;
    const name =
      workspace.type === ChannelType.GuildText
        ? sanitiseChannelName(rendered, fallback)
        : sanitiseThreadName(rendered, fallback);

    if (name !== workspace.name) {
      await workspace.setName(name, "Application submitted");
    }
  } catch (error) {
    console.error("[interview] failed to rename workspace", error);
  }
}

/**
 * Locks and archives the applicant's workspace.
 *
 * Staff decisions honour the `lockOnDecision` setting; cancellations and
 * timeouts pass `force` because those threads are dead either way and leaving
 * them open only invites the applicant to type into a channel nothing reads.
 */
export async function closeWorkspace(
  client: Client,
  application: ApplicationRow,
  reason: string,
  force = false,
): Promise<void> {
  const config = store.getConfig(application.guildId);
  if (!force && !config.lockOnDecision) return;

  // Re-read: acceptance may have flagged this thread as awaiting a routing
  // number after the caller loaded its copy of the row. Locking now would stop
  // the new hire replying at all.
  const current = store.getApplication(application.id) ?? application;
  if (!force && current.awaitingRouting) return;

  const workspace = await fetchWorkspace(client, application);
  if (!workspace) return;

  try {
    if (workspace.isThread()) {
      await workspace.setLocked(true, reason);
      await workspace.setArchived(true, reason);
    } else if (workspace.type === ChannelType.GuildText) {
      await workspace.permissionOverwrites.edit(
        application.userId,
        { SendMessages: false },
        { reason },
      );
    }
  } catch (error) {
    console.error("[interview] failed to close workspace", error);
  }
}

// ---------------------------------------------------------------------------
// Timeout sweep
// ---------------------------------------------------------------------------

/**
 * Closes interviews that have gone quiet. Runs on an interval from index.ts;
 * each guild's timeout is read from its own config.
 */
export async function sweepStaleInterviews(client: Client): Promise<void> {
  // The widest possible timeout is used for the initial query, then each
  // application is re-checked against its own guild's configured value.
  const candidates = store.getStaleInterviews(Date.now());

  for (const application of candidates) {
    const config = store.getConfig(application.guildId);
    const cutoff = Date.now() - config.inactivityTimeoutMinutes * 60 * 1000;
    if (application.updatedAt >= cutoff) continue;

    store.updateApplication(application.id, {
      state: "cancelled",
      status: "withdrawn",
    });

    const workspace = await fetchWorkspace(client, application);
    if (workspace) {
      await workspace
        .send({
          content: `⌛ We've closed this application for now, as we hadn't heard back in a while. Nothing was sent on, and you'd be very welcome to apply again when it suits you.\n\n(( Timed out after ${config.inactivityTimeoutMinutes} minutes of inactivity. Start a new one from the application panel. ))`,
        })
        .catch(() => undefined);
    }

    await closeWorkspace(client, application, "Application timed out.", true);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export async function fetchWorkspace(
  client: Client,
  application: ApplicationRow,
): Promise<GuildTextBasedChannel | null> {
  if (!application.workspaceId) return null;
  try {
    const channel = await client.channels.fetch(application.workspaceId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return null;
    return channel as GuildTextBasedChannel;
  } catch {
    return null;
  }
}
