import {
  AUTHORISED_COMPANY,
  LSPD_RECORD_REQUEST_URL,
  recordRequestSections,
  type PortalField,
} from "./backgroundCheck.js";
import { appliedPosition, seniorRefusal } from "./ops/seniority.js";
import { countFor as countBackgroundCheckFiles } from "./db/backgroundCheckStore.js";
import { candidateOf, hiringRefusal } from "./ops/hiringBlocks.js";
import { createHash } from "node:crypto";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  escapeMarkdown,
  type ButtonInteraction,
  type Client,
  type ForumChannel,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  type ThreadChannel,
} from "discord.js";
import * as store from "./db/store.js";
import { signingName } from "./characters.js";
import { interviewState } from "./interviewTimes.js";
import { trackLabel, trackPingRoleIds } from "./tracks.js";
import { questionsForTrack } from "./questions.js";
import { renderTemplate, sanitiseThreadName } from "./naming.js";
import { hasFeature, mentionRoles } from "./permissions.js";
import { closeWorkspace, fetchWorkspace } from "./interview.js";
import { applyAcceptance } from "./acceptance.js";
import { logAction } from "./audit.js";
import { consentFileName, renderConsentPng } from "./consentImage.js";
import { CANNED_REPLIES, labelled } from "./cannedReplies.js";
import {
  MAX_DENIAL_REASON,
  generateBackgroundCheck,
  holdApplication,
  sendReply,
  setClaim,
  setStatus,
} from "./ops/applications.js";
import { isZiplineConfigured, uploadConsentRecord } from "./zipline.js";
import {
  STATUSES,
  STATUS_META,
  isStatus,
  type ApplicationRow,
  type GuildConfig,
  type Status,
} from "./types.js";
import { outcomeReply } from "./retry.js";
import { env } from "./config.js";

export const STATUS_PREFIX = "app:status";
export const REPLY_PREFIX = "app:reply";
export const REPLY_MODAL_PREFIX = "app:replymodal";
export const BGC_PREFIX = "app:bgc";
export const BGC_MODAL_PREFIX = "app:bgcmodal";
export const CLAIM_PREFIX = "app:claim";
export const CONSENT_PREFIX = "app:consent";
export const RECORDING_PREFIX = "app:rec";
export const HOLD_MODAL_PREFIX = "app:holdmodal";
export const DENY_MODAL_PREFIX = "app:denymodal";

const EMBED_FIELD_LIMIT = 1024;

function truncate(value: string, limit: number): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1)}…`;
}

/**
 * Discord's cap on the grey hint inside a text box.
 *
 * Worth naming, because going over it does not truncate — the builder throws,
 * and the throw happens when somebody presses the button rather than when the
 * code is written. A 116-character hold placeholder shipped that way and broke
 * putting an application on hold entirely.
 */
const PLACEHOLDER_LIMIT = 100;

// ---------------------------------------------------------------------------
// Publishing
// ---------------------------------------------------------------------------

/** Creates the staff forum post for a freshly submitted application. */
export async function publishApplication(
  client: Client,
  application: ApplicationRow,
): Promise<void> {
  const config = store.getConfig(application.guildId);
  if (!config.reviewForumId) {
    throw new Error("No review forum configured for this guild.");
  }

  const channel = await client.channels.fetch(config.reviewForumId);
  if (!channel || channel.type !== ChannelType.GuildForum) {
    throw new Error(`Channel ${config.reviewForumId} is not a forum channel.`);
  }

  const forum = channel as ForumChannel;
  const guild = await client.guilds.fetch(application.guildId);
  const member = await guild.members.fetch(application.userId).catch(() => null);
  const answers = store.getAnswerMap(application.id);

  const name = sanitiseThreadName(
    renderTemplate(config.reviewPostTemplate, {
      application,
      answers,
      username: member?.user.username ?? "applicant",
      displayName: member?.displayName ?? "Applicant",
    }),
    `Application #${application.sequence}`,
  );

  const pingRoleIds =
    trackPingRoleIds(config, application.track);

  const thread = await forum.threads.create({
    name,
    appliedTags: resolveTags(forum, application.track, "pending"),
    message: {
      content:
        pingRoleIds.length > 0
          ? `${mentionRoles(pingRoleIds)}: new ${trackLabel(application.track)} application from <@${application.userId}>.`
          : `New ${trackLabel(application.track)} application from <@${application.userId}>.`,
      embeds: [buildApplicationEmbed(config, application, answers, member?.user.tag ?? null)],
      components: buildManagementRows(application),
      allowedMentions: { roles: pingRoleIds, users: [] },
    },
    reason: `Application #${application.sequence} submitted`,
  });

  const starter = await thread.fetchStarterMessage().catch(() => null);

  store.updateApplication(application.id, {
    staffThreadId: thread.id,
    staffMessageId: starter?.id ?? null,
  });

  // The signed consent record, as its own message so it has a stable permalink
  // staff can point at while handling the background check.
  const png = renderConsentRecord(
    application,
    answers,
    config,
    member?.user.tag ?? application.userId,
  );

  if (png) {
    const { url: hostedUrl } = await syncHostedConsent(application, png);

    await thread
      .send({
        content: hostedUrl
          ? `**Signed background consent.** Permanent link: ${hostedUrl}\nThis is pre-filled into the background check for you.`
          : isZiplineConfigured()
            ? "**Signed background consent.** The upload failed, so re-host this image before linking it. Discord's own attachment links expire."
            : "**Signed background consent.** Re-host this image before linking it; Discord's own attachment links expire.",
        files: [
          new AttachmentBuilder(png, {
            name: consentFileName(application.sequence),
            description: `Signed background consent for application #${application.sequence}`,
          }),
        ],
      })
      .catch((error: unknown) => {
        console.error("[review] failed to post consent record", error);
      });
  }

  // The felony answer can exceed an embed field, so post it in full separately.
  const felony = answers.get("felony");
  if (felony && felony.length > EMBED_FIELD_LIMIT) {
    await thread.send({
      embeds: [
        new EmbedBuilder()
          .setTitle("Felony Charges (OOC) — full answer")
          .setDescription(truncate(felony, 4096))
          .setColor(STATUS_META.pending.color),
      ],
    });
  }
}

/**
 * Renders the signed consent statement to PNG bytes. Returns null when the
 * application has no signature, and never throws — a rasterisation failure must
 * not take the whole review post down with it.
 */
function renderConsentRecord(
  application: ApplicationRow,
  answers: Map<string, string>,
  config: GuildConfig,
  applicantTag: string,
): Buffer | null {
  const signature = answers.get("consent_signature");
  if (!signature) return null;

  try {
    return renderConsentPng({
      organisationName: config.organisationName,
      track: application.track,
      signature,
      signedDate: answers.get("consent_date") ?? "—",
      applicationSequence: application.sequence,
      applicantTag,
      applicantId: application.userId,
      recordedAt: new Date(application.submittedAt ?? Date.now()),
    });
  } catch (error) {
    console.error("[review] failed to render consent image", error);
    return null;
  }
}

/**
 * Ensures the hosted consent record matches the image just rendered.
 *
 * The image is re-rendered from current code every time, so a layout fix or a
 * corrected answer changes it. Comparing a hash of the bytes against the one
 * stored with the URL re-uploads exactly when it has actually changed, rather
 * than on every press (which would litter the instance with duplicates) or
 * never (which leaves the link pointing at a stale render).
 */
async function syncHostedConsent(
  application: ApplicationRow,
  png: Buffer,
): Promise<{ url: string | null; reuploaded: boolean }> {
  const hash = createHash("sha256").update(png).digest("hex");

  if (application.consentUrl && application.consentHash === hash) {
    return { url: application.consentUrl, reuploaded: false };
  }

  const uploaded = await uploadConsentRecord(
    png,
    consentFileName(application.sequence),
  );

  if (!uploaded) {
    // Upload unavailable or failed; keep whatever link we already had.
    return { url: application.consentUrl, reuploaded: false };
  }

  store.updateApplication(application.id, {
    consentUrl: uploaded,
    consentHash: hash,
  });

  return { url: uploaded, reuploaded: application.consentUrl !== null };
}

/** Re-sends the consent record on demand. */
export async function handleConsentRecord(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const application = store.getApplication(applicationId);
  if (!application) {
    await interaction.reply({
      content: "That application no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(application.guildId);
  if (!hasFeature(interaction.member, config, "applications.work")) {
    await interaction.reply({
      content: "That needs **Work on applications**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const member = await interaction.guild.members
    .fetch(application.userId)
    .catch(() => null);

  const png = renderConsentRecord(
    application,
    store.getAnswerMap(application.id),
    config,
    member?.user.tag ?? application.userId,
  );

  if (!png) {
    await interaction.editReply({
      content:
        "There's no consent signature recorded on this application, so nothing can be generated.",
    });
    return;
  }

  // Upload when there is no link yet, and also when the rendered image no
  // longer matches what was uploaded — otherwise the hosted copy silently
  // stays on an older render while the attachment below shows the current one.
  const { url: hostedUrl, reuploaded } = await syncHostedConsent(application, png);

  await interaction.editReply({
    content: hostedUrl
      ? `Signed background consent for application #${application.sequence}.\nPermanent link: ${hostedUrl}${reuploaded ? "\n*(Re-uploaded, as the hosted copy was out of date.)*" : ""}`
      : `Signed background consent for application #${application.sequence}.\n*No permanent link. Re-host this before using it, as Discord attachment links expire.*`,
    files: [
      new AttachmentBuilder(png, {
        name: consentFileName(application.sequence),
        description: `Signed background consent for application #${application.sequence}`,
      }),
    ],
  });
}

/** Builds the main application embed shown to staff. */
export function buildApplicationEmbed(
  config: GuildConfig,
  application: ApplicationRow,
  answers: Map<string, string>,
  userTag: string | null,
): EmbedBuilder {
  const meta = STATUS_META[application.status];
  const firstName = answers.get("first_name") ?? "";
  const surname = answers.get("surname") ?? "";
  const fullName = [firstName, surname].filter(Boolean).join(" ") || "Unnamed applicant";
  const position = answers.get("position");

  const description: string[] = [
    `**Applicant:** <@${application.userId}>${userTag ? ` (\`${userTag}\`)` : ""}`,
    `**Applying for:** ${trackLabel(application.track)}${position ? ` — ${position}` : ""}`,
    `**Status:** ${meta.emoji} ${meta.label}`,
    `**Claimed by:** ${application.claimedBy ? `<@${application.claimedBy}>` : "*unclaimed*"}`,
    `**Submitted:** ${application.submittedAt ? `<t:${Math.floor(application.submittedAt / 1000)}:F>` : "—"}${application.source === "web" ? " · 🌐 on the website" : ""}`,
  ];

  // Only once there is one. A line reading "Interview: none" on every
  // application in the forum would be five hundred words nobody needs.
  if (application.interviewAt) {
    description.push(
      `**Interview:** <t:${Math.floor(application.interviewAt / 1000)}:F> (<t:${Math.floor(application.interviewAt / 1000)}:R>)` +
        (application.interviewWith ? ` with <@${application.interviewWith}>` : "") +
        (application.interviewLocation ? ` — ${application.interviewLocation}` : "") +
        ` · *${interviewState(application)}*`,
    );

    // The whole message, not a summary: it is one line, it is the applicant's
    // own words, and it is the thing somebody reading this post has to act on.
    if (application.interviewMoveNote) {
      description.push(
        `> ${truncate(application.interviewMoveNote, 300).replace(/\n/g, " ")}`,
      );
    }
  }

  /*
   * The interview log gets a line, never the log.
   *
   * An embed stops at 4,096 characters and a scene does not, which is the
   * whole reason the thing lives on the dashboard. What belongs here is the
   * answer to "has it been written up?", and the address of where it was.
   */
  const filed = store.countInterviewRecordings(application.id);
  if (filed > 0) {
    const where = env.web
      ? ` — [read ${filed === 1 ? "it" : "them"}](${env.web.publicUrl}/applications/${application.id})`
      : "";
    description.push(
      `**Interview log:** ${filed === 1 ? "1 sitting" : `${filed} sittings`} filed${where}`,
    );
  }

  // Likewise the finished background check: that it's on file, and where.
  // It's somebody's criminal record, so it never leaves the dashboard.
  const checks = countBackgroundCheckFiles(application.id);
  if (checks > 0) {
    const where = env.web ? ` — [read it](${env.web.publicUrl}/applications/${application.id}#background-check)` : "";
    description.push(`**Background check:** on file${where}`);
  }

  const body = description.join("\n");

  const embed = new EmbedBuilder()
    .setTitle(truncate(`Application #${application.sequence} — ${fullName}`, 256))
    .setDescription(body)
    .setColor(meta.color)
    .setFooter({
      text: `${config.organisationName} • Application #${application.sequence}`,
    });

  for (const question of questionsForTrack(application.track)) {
    // Position is already surfaced in the description.
    if (question.id === "position") continue;

    const value = answers.get(question.id);
    embed.addFields({
      name: question.label,
      value: value ? truncate(value, EMBED_FIELD_LIMIT) : "—",
      inline: question.kind !== "paragraph" && question.id !== "consent_signature",
    });
  }

  return embed;
}

/** Status dropdown plus the reply / background-check / claim buttons. */
export function buildManagementRows(
  application: ApplicationRow,
): ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] {
  const meta = STATUS_META[application.status];
  const filed = store.countInterviewRecordings(application.id);

  const statusRow = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`${STATUS_PREFIX}:${application.id}`)
      .setPlaceholder(`Status: ${meta.emoji} ${meta.label}`)
      .addOptions(
        STATUSES.map((status) =>
          new StringSelectMenuOptionBuilder()
            .setLabel(STATUS_META[status].label)
            .setValue(status)
            .setEmoji(STATUS_META[status].emoji)
            .setDefault(status === application.status),
        ),
      ),
  );

  const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${REPLY_PREFIX}:${application.id}`)
      .setLabel("Reply to Applicant")
      .setEmoji("💬")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`${BGC_PREFIX}:${application.id}`)
      .setLabel("Generate Background Check")
      .setEmoji("📄")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${CONSENT_PREFIX}:${application.id}`)
      .setLabel("Consent Record")
      .setEmoji("🖊️")
      .setStyle(ButtonStyle.Secondary),
    /*
     * The interview log lives on the dashboard, so this button hands out the
     * address of the page that takes it rather than opening a modal. A modal
     * field stops at 4,000 characters; an interview does not.
     *
     * The count rides on the label, because "has the interview been written
     * up?" is a question somebody asks of this post, and the honest answer
     * should not require opening anything.
     */
    new ButtonBuilder()
      .setCustomId(`${RECORDING_PREFIX}:${application.id}`)
      .setLabel(filed > 0 ? `Interview Log (${filed})` : "Interview Log")
      .setEmoji("📼")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${CLAIM_PREFIX}:${application.id}`)
      .setLabel(application.claimedBy ? "Release" : "Claim")
      .setEmoji("🙋")
      .setStyle(application.claimedBy ? ButtonStyle.Secondary : ButtonStyle.Success),
  );

  return [
    statusRow as ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>,
    actionRow as ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>,
  ];
}

/** Re-renders the staff post after a status, claim or other change. */
export async function refreshStaffPost(
  client: Client,
  application: ApplicationRow,
): Promise<void> {
  if (!application.staffThreadId || !application.staffMessageId) return;

  try {
    const config = store.getConfig(application.guildId);
    const thread = await client.channels.fetch(application.staffThreadId);
    if (!thread || !thread.isThread()) return;

    const message = await thread.messages.fetch(application.staffMessageId);
    const guild = await client.guilds.fetch(application.guildId);
    const member = await guild.members.fetch(application.userId).catch(() => null);
    const answers = store.getAnswerMap(application.id);

    await message.edit({
      embeds: [
        buildApplicationEmbed(config, application, answers, member?.user.tag ?? null),
      ],
      components: buildManagementRows(application),
    });
  } catch (error) {
    console.error("[review] failed to refresh staff post", error);
  }
}

/**
 * Maps the track and status onto existing forum tags by name. Tags are never
 * created implicitly — `/appconfig setup-tags` does that explicitly.
 */
function resolveTags(
  forum: ForumChannel,
  track: string,
  status: Status,
): string[] {
  const wanted = [
    STATUS_META[status].label.toLowerCase(),
    trackLabel(track as ApplicationRow["track"]).toLowerCase(),
  ];

  return forum.availableTags
    .filter((tag) => wanted.includes(tag.name.toLowerCase()))
    .map((tag) => tag.id)
    .slice(0, 5);
}

async function applyStatusTag(
  thread: ThreadChannel,
  application: ApplicationRow,
  status: Status,
): Promise<void> {
  const parent = thread.parent;
  if (!parent || parent.type !== ChannelType.GuildForum) return;

  try {
    await thread.setAppliedTags(
      resolveTags(parent as ForumChannel, application.track, status),
    );
  } catch {
    // Missing permission or no matching tags; the embed still shows the status.
  }
}

// ---------------------------------------------------------------------------
// Status changes
// ---------------------------------------------------------------------------

export async function handleStatusSelect(
  interaction: StringSelectMenuInteraction,
  applicationId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const application = store.getApplication(applicationId);
  if (!application) {
    await interaction.reply({
      content: "That application no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(application.guildId);
  if (!hasFeature(interaction.member, config, "applications.work")) {
    await interaction.reply({
      content: "That needs **Work on applications**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const next = interaction.values[0] ?? "";
  if (!isStatus(next)) {
    await interaction.reply({
      content: "Unknown status.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (next === application.status) {
    await interaction.deferUpdate();
    return;
  }

  if ((next === "accepted" || next === "denied") && !hasFeature(interaction.member, config, "applications.decide")) {
    await interaction.reply({
      content: "Accepting and denying needs **Accept and deny**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (next === "accepted") {
    const refused =
      hiringRefusal(application.guildId, candidateOf(application)) ??
      (await seniorRefusal(
        interaction.client,
        application.guildId,
        interaction.user.id,
        [appliedPosition(application.id)],
        "accept somebody into it",
      ));
    if (refused) {
      await interaction.reply({ content: refused, flags: MessageFlags.Ephemeral });
      return;
    }
  }

  // A denial says why too. The applicant is told it, and it stays on the history.
  if (next === "denied") {
    await interaction.showModal(
      new ModalBuilder()
        .setCustomId(`${DENY_MODAL_PREFIX}:${application.id}`)
        .setTitle(`Deny — Application #${application.sequence}`)
        .addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("reason")
              .setLabel("Why? They'll be told this")
              .setStyle(TextInputStyle.Paragraph)
              .setMaxLength(MAX_DENIAL_REASON)
              .setRequired(true)
              .setPlaceholder("Not enough availability for the shifts we need covering"),
          ),
        ),
    );
    return;
  }

  // A hold is the other status that needs saying why: the applicant is told, and
  // they're offered the chance to fix whatever caused it.
  if (next === "on_hold") {
    await interaction.showModal(
      new ModalBuilder()
        .setCustomId(`${HOLD_MODAL_PREFIX}:${application.id}`)
        .setTitle(`On Hold — Application #${application.sequence}`)
        .addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("reason")
              .setLabel("What needs fixing? One per line")
              .setStyle(TextInputStyle.Paragraph)
              .setMaxLength(1000)
              .setRequired(true)
              // Discord caps a placeholder at 100 characters and throws over
              // it, which took the whole interaction down. Examples only now:
              // the label above already says one per line.
              .setPlaceholder(
                "Date of birth doesn't match your forum age\nAddress is missing a street name",
              ),
          ),
        ),
    );
    return;
  }

  await interaction.deferUpdate();

  const result = await applyStatusChange(
    interaction.client,
    application,
    next,
    interaction.user.id,
    { notifyApplicant: true },
  );

  if (result.acceptanceNotes.length > 0) {
    await interaction
      .followUp({
        content: [
          result.hadProblem
            ? "**Acceptance actions: needs attention**"
            : "**Acceptance actions**",
          ...result.acceptanceNotes.map((note) => `• ${note}`),
        ].join("\n"),
        allowedMentions: { roles: [], users: [] },
      })
      .catch(() => undefined);
  }

  await interaction.followUp({
    content: `Status set to ${STATUS_META[next].emoji} **${STATUS_META[next].label}** by <@${interaction.user.id}>.`,
    allowedMentions: { users: [] },
  });
}

/**
 * Moves an application to a new status and does everything that follows:
 * history, the staff post, the forum tag, acceptance actions, the applicant's
 * notification, and locking the thread on a final decision.
 *
 * `notifyApplicant` is off when a canned reply drove the change, because the
 * letter the applicant just received already says it. Sending the generic
 * "your application has been approved" underneath would read as a bot talking
 * over the person who wrote to them.
 */
export async function applyStatusChange(
  client: Client,
  application: ApplicationRow,
  next: Status,
  actorId: string,
  options: { notifyApplicant: boolean; note?: string },
): Promise<{
  updated: ApplicationRow;
  acceptanceNotes: string[];
  hadProblem: boolean;
}> {
  const previous = application.status;
  // Leaving a hold ends any amendment in progress. A stale editing state would
  // otherwise swallow their next message as if it were a question number.
  const updated = store.updateApplication(application.id, {
    status: next,
    ...(next === "on_hold" ? {} : { editingQuestion: null }),
  })!;
  store.addStatusHistory(
    application.id,
    previous,
    next,
    actorId,
    options.note ?? null,
  );

  await refreshStaffPost(client, updated);

  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.status",
    summary: `Application #${application.sequence} marked ${STATUS_META[next].label}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    danger: next === "denied",
    details: [
      { name: "From", value: STATUS_META[previous].label },
      { name: "To", value: STATUS_META[next].label },
      ...(options.note ? [{ name: "Reason", value: options.note.slice(0, 1000) }] : []),
    ],
    link: application.staffThreadId ? `<#${application.staffThreadId}>` : null,
  });

  if (application.staffThreadId) {
    const thread = await client.channels
      .fetch(application.staffThreadId)
      .catch(() => null);
    if (thread?.isThread()) await applyStatusTag(thread, updated, next);
  }

  // Roles and nickname first, so the applicant is set up before they're told.
  let acceptanceNotes: string[] = [];
  let hadProblem = false;
  if (next === "accepted") {
    const outcome = await applyAcceptance(client, updated, actorId);
    acceptanceNotes = outcome.notes;
    hadProblem = outcome.hadProblem;
  }

  if (options.notifyApplicant) {
    await notifyApplicantOfStatus(client, updated, next, options.note);
  }

  if (STATUS_META[next].terminal) {
    await closeWorkspace(
      client,
      updated,
      `Application ${STATUS_META[next].label.toLowerCase()}.`,
    );
  }

  return { updated: store.getApplication(application.id) ?? updated, acceptanceNotes, hadProblem };
}

/**
 * Applies a hold once staff have said why.
 *
 * The reason is recorded on the status history, shown to the applicant instead
 * of the generic hold wording, and followed by the amend button so they can put
 * right whatever caused it.
 */
export async function handleHoldModal(
  interaction: ModalSubmitInteraction,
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

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await holdApplication(
    interaction.client,
    interaction.user.id,
    application,
    interaction.fields.getTextInputValue("reason"),
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
  });
}

export async function handleDenyModal(
  interaction: ModalSubmitInteraction,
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

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const reason = interaction.fields.getTextInputValue("reason");
  const result = await setStatus(
    interaction.client,
    interaction.user.id,
    application,
    "denied",
    reason,
  );

  await interaction.editReply({ content: outcomeReply(interaction, result) });
  if (result.ok) {
    await interaction
      .followUp({
        content: `Status set to ${STATUS_META.denied.emoji} **${STATUS_META.denied.label}** by <@${interaction.user.id}>.\n${labelled("**Why:**", truncate(reason.trim(), 1800))}`,
        allowedMentions: { users: [] },
      })
      .catch(() => undefined);
  }
}

/** Tells the applicant about a status change in-thread and by DM. */
async function notifyApplicantOfStatus(
  client: Client,
  application: ApplicationRow,
  status: Status,
  note?: string,
): Promise<void> {
  const config = store.getConfig(application.guildId);
  const meta = STATUS_META[status];
  const guild = await client.guilds.fetch(application.guildId).catch(() => null);

  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Application ${meta.label}`)
    .setDescription(
      [
        `Your ${trackLabel(application.track).toLowerCase()} application to ${config.organisationName} ${meta.applicantNote}`,
        note ? `\n**Why**\n${note}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .setColor(meta.color)
    .setFooter({ text: `Application #${application.sequence}` });

  const workspace = await fetchWorkspace(client, application);
  if (workspace) {
    await workspace
      .send({
        content: `<@${application.userId}>`,
        embeds: [embed],
        allowedMentions: { users: [application.userId] },
      })
      .catch(() => undefined);
  }

  const user = await client.users.fetch(application.userId).catch(() => null);
  if (user) {
    const dmEmbed = EmbedBuilder.from(embed.data).setFooter({
      text: `${guild?.name ?? config.organisationName} • Application #${application.sequence}`,
    });
    await user.send({ embeds: [dmEmbed] }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// The interview log
// ---------------------------------------------------------------------------

/**
 * Hands out the address of the page that takes an interview log.
 *
 * Deliberately not a modal. Discord caps a text input at 4,000 characters and
 * a message at 2,000, and an interview played out properly is several times
 * either — so the one thing that must not happen is somebody being handed a
 * box that silently refuses the end of the scene they just spent an hour in.
 *
 * The link is an ordinary dashboard address rather than a token: it needs a
 * session, the session is the person, and what they file is signed with their
 * name rather than with whoever was handed the link. Anybody not signed in is
 * sent to sign in and put back on this page afterwards.
 */
export async function handleRecordingLink(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const application = store.getApplication(applicationId);
  if (!application) {
    await interaction.reply({
      content: "That application no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(application.guildId);
  if (!hasFeature(interaction.member, config, "applications.work")) {
    await interaction.reply({
      content: "That needs **Work on applications**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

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
      filed > 0
        ? `\nThere ${filed === 1 ? "is already **1 sitting**" : `are already **${filed} sittings**`} filed. Filing another adds to them rather than replacing them: ${env.web.publicUrl}/applications/${application.id}`
        : "",
      "\n*(( Sign in with GTA:W if you aren't already — you'll land back on the same page. ))*",
    ]
      .filter(Boolean)
      .join("\n"),
    flags: MessageFlags.Ephemeral,
  });
}

// ---------------------------------------------------------------------------
// Claiming
// ---------------------------------------------------------------------------

export async function handleClaim(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const application = store.getApplication(applicationId);
  if (!application) {
    await interaction.reply({
      content: "That application no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(application.guildId);
  if (!hasFeature(interaction.member, config, "applications.work")) {
    await interaction.reply({
      content: "That needs **Work on applications**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const claiming = application.claimedBy === null;

  const result = await setClaim(
    interaction.client,
    interaction.user.id,
    application,
    claiming,
  );

  if (!result.ok) {
    await interaction.reply({
      content: result.reason,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { users: [] },
    });
    return;
  }

  await interaction.deferUpdate();
}

// ---------------------------------------------------------------------------
// Replying
// ---------------------------------------------------------------------------

export async function showReplyModal(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const application = store.getApplication(applicationId);
  if (!application) {
    await interaction.reply({
      content: "That application no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(application.guildId);
  if (!hasFeature(interaction.member, config, "applications.work")) {
    await interaction.reply({
      content: "That needs **Work on applications**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const kept = takeHeldReply(interaction.user.id, application.id);
  const body = new TextInputBuilder()
    .setCustomId("body")
    .setLabel("Message to the applicant")
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(1800)
    .setRequired(true);
  if (kept) body.setValue(kept);

  const modal = new ModalBuilder()
    .setCustomId(`${REPLY_MODAL_PREFIX}:${application.id}`)
    .setTitle(`Reply — Application #${application.sequence}`)
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        body
          // Truncated rather than trusted: this grows by one entry every time
          // a canned reply is added, and the one that tips it over 100 would
          // otherwise break the reply modal for everybody.
          .setPlaceholder(
            truncate(
              `Sent to their thread and by DM. Templates: ${CANNED_REPLIES.map((reply) => `[${reply.key}]`).join(" ")}`,
              PLACEHOLDER_LIMIT,
            ),
          ),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("reason")
          .setLabel("Reason, if you use [denied]")
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(MAX_DENIAL_REASON)
          .setRequired(false)
          .setPlaceholder("The letter gives them this. Leave it empty otherwise."),
      ),
    );

  await interaction.showModal(modal);
}

/**
 * A reply refused for want of a reason, held so pressing **Add the reason**
 * reopens the box with it already typed. In memory, per person and
 * application, for a quarter of an hour: losing one to a restart costs a
 * retype, not a letter.
 */
const heldReplies = new Map<string, { body: string; at: number }>();
const HELD_REPLY_MS = 15 * 60_000;

function holdReply(userId: string, applicationId: number, body: string): void {
  const now = Date.now();
  for (const [key, held] of heldReplies) if (now - held.at > HELD_REPLY_MS) heldReplies.delete(key);
  heldReplies.set(`${userId}:${applicationId}`, { body: body.slice(0, 1800), at: now });
}

function takeHeldReply(userId: string, applicationId: number): string | null {
  const key = `${userId}:${applicationId}`;
  const held = heldReplies.get(key);
  heldReplies.delete(key);
  return held && Date.now() - held.at <= HELD_REPLY_MS ? held.body : null;
}

export async function handleReplyModal(
  interaction: ModalSubmitInteraction,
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

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const typed = interaction.fields.getTextInputValue("body");
  const result = await sendReply(
    interaction.client,
    interaction.user.id,
    application,
    typed,
    interaction.fields.getTextInputValue("reason"),
  );

  if (!result.ok) {
    // Nothing was sent. Keep what they wrote, and offer the box back with it in.
    const wantsReason = /needs a reason/.test(result.reason);
    if (wantsReason) holdReply(interaction.user.id, application.id, typed);
    await interaction.editReply({
      content: wantsReason ? `${result.reason} Nothing was sent.` : result.reason,
      components: wantsReason
        ? [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder()
                .setCustomId(`${REPLY_PREFIX}:${application.id}`)
                .setLabel("Add the reason")
                .setStyle(ButtonStyle.Primary),
            ),
          ]
        : [],
    });
    return;
  }

  await interaction.editReply({
    content: `Reply sent.\n${result.notes.join("\n")}`,
  });
}

/** How long one edit ping holds off the next, per application. */
const EDIT_PING_COOLDOWN_MS = 10 * 60_000;

/** When each application last pinged its handler about an edit. */
const editPinged = new Map<number, number>();

/**
 * Whether an edit on this application is worth a ping yet.
 *
 * In memory rather than on the record: it exists to keep a burst of edits from
 * becoming a burst of pings, and a restart forgetting one costs a single extra
 * ping on a thread somebody is already being written to about.
 */
function mayPingForEdit(applicationId: number, now = Date.now()): boolean {
  for (const [id, at] of editPinged) {
    if (now - at > EDIT_PING_COOLDOWN_MS) editPinged.delete(id);
  }

  const last = editPinged.get(applicationId);
  if (last !== undefined && now - last < EDIT_PING_COOLDOWN_MS) return false;

  editPinged.set(applicationId, now);
  return true;
}

/**
 * Carries an applicant's reply into the staff thread and pings whoever is
 * handling it.
 *
 * Without this the message sits in a thread nobody is watching. Staff only see
 * it by chance, which makes the reply button feel like a one-way announcement
 * rather than a conversation.
 *
 * Only the applicant's own messages reach here. Staff talking among themselves
 * in the review thread is deliberately inert: that thread is their workspace,
 * and relaying it back to the applicant would leak internal discussion.
 */
export async function relayApplicantReply(
  client: Client,
  application: ApplicationRow,
  content: string,
  attachmentUrls: string[],
  jumpUrl: string | null,
  options: { edited?: boolean } = {},
): Promise<void> {
  if (!application.staffThreadId) return;

  const thread = await client.channels
    .fetch(application.staffThreadId)
    .catch(() => null);
  if (!thread?.isThread()) return;

  const config = store.getConfig(application.guildId);
  const handler = application.claimedBy ?? application.lastRepliedBy;

  const user = await client.users.fetch(application.userId).catch(() => null);

  /*
   * An edit is said plainly, and above the words rather than only in the
   * title. What somebody skimming a thread needs to know is not "this is new"
   * — it is that the thing they read earlier is no longer what was said, and a
   * title alone is exactly the part of a post a skimmer's eye slides over.
   */
  const lead = options.edited
    ? "*They've changed what they sent earlier. This is how it reads now.*\n\n"
    : "";

  const embed = new EmbedBuilder()
    .setTitle(
      options.edited ? "✏️ They've edited their reply" : "💬 The applicant has replied",
    )
    .setAuthor({
      name: user?.username ?? "Applicant",
      iconURL: user?.displayAvatarURL(),
    })
    .setDescription(lead + truncate(content || "*(no text)*", 4000 - lead.length))
    .setColor(STATUS_META[application.status].color)
    .setFooter({ text: `Application #${application.sequence}` })
    .setTimestamp();

  if (attachmentUrls.length > 0) {
    embed.addFields({
      name: "Attachments",
      value: truncate(
        attachmentUrls.map((url, index) => `[${index + 1}](${url})`).join(" · "),
        EMBED_FIELD_LIMIT,
      ),
    });
  }

  if (jumpUrl) {
    embed.addFields({ name: "In context", value: `[Jump to it](${jumpUrl})` });
  }

  // Fall back to the ping roles when nobody has touched it yet, so a reply on
  // an unclaimed application still reaches someone.
  const ping = handler
    ? `<@${handler}>`
    : mentionRoles(
        application.track === "paid"
          ? config.paidPingRoleIds
          : config.volunteerPingRoleIds,
      );

  /*
   * A run of edits posts every time and pings once.
   *
   * Somebody writing a letter in three passes, or fixing their own spelling
   * twice, would otherwise ping the handler for each — and a handler who
   * learns that this ping means "they changed a comma" is a handler who stops
   * reading it. The post still goes up every time, so the thread never holds a
   * version of what was said that has since been overtaken.
   */
  const announce = !options.edited || mayPingForEdit(application.id);

  await thread
    .send({
      content: announce ? ping || undefined : undefined,
      embeds: [embed],
      allowedMentions: !announce
        ? { parse: [] }
        : handler
        ? { users: [handler] }
        : {
            roles:
              application.track === "paid"
                ? config.paidPingRoleIds
                : config.volunteerPingRoleIds,
          },
    })
    .catch(() => undefined);

  logAction(client, {
    guildId: application.guildId,
    actorId: application.userId,
    action: options.edited
      ? "application.applicant_edit"
      : "application.applicant_reply",
    summary: options.edited
      ? `Applicant edited their reply on #${application.sequence}`
      : `Applicant replied on #${application.sequence}`,
    level: "minor",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    details: [{ name: "Message", value: content.slice(0, 1000) || "(no text)" }],
  });
}

// ---------------------------------------------------------------------------
// Background check
// ---------------------------------------------------------------------------

export async function showBackgroundCheckModal(
  interaction: ButtonInteraction,
  applicationId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const application = store.getApplication(applicationId);
  if (!application) {
    await interaction.reply({
      content: "That application no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(application.guildId);
  if (!hasFeature(interaction.member, config, "applications.work")) {
    await interaction.reply({
      content: "That needs **Work on applications**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const consentInput = new TextInputBuilder()
    .setCustomId("consent_url")
    .setLabel(AUTHORISED_COMPANY ? "Consent link (optional)" : "Consent link (the signed authorisation)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(400)
    .setRequired(!AUTHORISED_COMPANY)
    .setPlaceholder("https://…");

  // Prefer this application's own uploaded consent record; fall back to the
  // guild-wide default link when there isn't one.
  const prefill = application.consentUrl ?? config.defaultConsentUrl;
  if (prefill) {
    consentInput.setValue(prefill);
  }

  /*
   * Your name, not the applicant's.
   *
   * The portal asks for the person filing the request, and has them sign the
   * declaration: that is the staff member, on the charity's behalf. The
   * applicant's own signature is on the consent record the link points at, and
   * is never edited here. Labelling it plainly is the difference between
   * signing your own name and signing theirs.
   *
   * Prefilled from the personnel file rather than the Discord display name, so
   * it is the character they are acting as. The display name is only a fallback
   * for somebody with no file of their own.
   */
  const signedByInput = new TextInputBuilder()
    .setCustomId("signed_by")
    .setLabel("Your name (the employee filing it)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(96)
    .setRequired(true)
    .setPlaceholder("Your own name as it is on your file, not the applicant's")
    .setValue(
      signingName(
        application.guildId,
        interaction.user.id,
        interaction.member.displayName,
      ),
    );

  const modal = new ModalBuilder()
    .setCustomId(`${BGC_MODAL_PREFIX}:${application.id}`)
    .setTitle(`Background Check — #${application.sequence}`)
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(consentInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(signedByInput),
    );

  await interaction.showModal(modal);
}

export async function handleBackgroundCheckModal(
  interaction: ModalSubmitInteraction,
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

  const result = generateBackgroundCheck(
    interaction.client,
    interaction.user.id,
    application,
    {
      consentUrl: interaction.fields.getTextInputValue("consent_url"),
      signedBy: interaction.fields.getTextInputValue("signed_by"),
    },
  );

  if (!result.ok) {
    await interaction.reply({
      content: result.reason,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // Nothing in it should ping anybody: the notes quote what the applicant typed.
  const [first, ...rest] = recordRequestMessages(application.sequence, result.value.fields);
  await interaction.editReply({ content: first, allowedMentions: { parse: [] } });
  for (const content of rest) {
    await interaction.followUp({
      content,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
  }
}

/** Discord's cap on one message. */
const MESSAGE_LIMIT = 2000;

/**
 * A value in a code span of its own, so a tap on a phone copies it whole.
 *
 * Doubled backticks for a value that holds one, which Discord reads as the
 * same span rather than ending it early.
 */
function copyable(value: string): string {
  return value.includes("`") ? `\`\` ${value} \`\`` : `\`${value}\``;
}

/** One field as a line or two: the label, then what to do with it. */
function recordRequestLine(field: PortalField): string {
  const what =
    field.input === "tick"
      ? `Tick the box: *${field.label}*`
      : field.input === "blank"
        ? `${field.label}: leave blank`
        : !field.value
          ? `${field.label}: —`
          : field.input === "choice"
            ? `${field.label}: pick **${field.value}**`
            : `${field.label}: ${copyable(field.value)}`;

  if (!field.note || field.input === "blank") return what;
  const note = escapeMarkdown(field.note);
  return `${what}\n${field.flagged ? `⚠️ ${note}` : `-# ${note}`}`;
}

/**
 * The LSPD criminal history request for Discord, in the portal's own order.
 *
 * Every value to type is in a code span of its own, and every choice is named
 * as the portal words it, so it can be filled in from a phone with one tap per
 * field. Split on the portal's sections when it runs past one message, which
 * only long answers make it do.
 */
export function recordRequestMessages(sequence: number, fields: PortalField[]): string[] {
  const blocks = [
    [
      `**Criminal history request — Application #${sequence}**`,
      `This goes to the **LSPD**: fill it in on their Community Portal, signed in as yourself. <${LSPD_RECORD_REQUEST_URL}>`,
      "It's in the portal's own order and words. Tap a value to copy it. Nothing has been sent for you.",
    ].join("\n"),
    ...recordRequestSections(fields).map((section) =>
      [`**${section.title}**`, ...section.fields.map(recordRequestLine)].join("\n"),
    ),
  ];

  const messages: string[] = [];
  for (const block of blocks) {
    const last = messages[messages.length - 1];
    if (last !== undefined && last.length + 2 + block.length <= MESSAGE_LIMIT) {
      messages[messages.length - 1] = `${last}\n\n${block}`;
    } else {
      messages.push(block.slice(0, MESSAGE_LIMIT));
    }
  }
  return messages;
}
