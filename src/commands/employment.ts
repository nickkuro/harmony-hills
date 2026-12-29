import {
  ActionRowBuilder,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type ModalSubmitInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { env } from "../config.js";
import { hasFeature, isStaff } from "../permissions.js";
import * as employmentOps from "../ops/employment.js";
import { requestReimbursement } from "../ops/reimbursements.js";
import { LEAVE_DECLINE_MODAL_PREFIX } from "../ops/employment.js";
import type { OpResult } from "../ops/types.js";
import { trackLabel } from "../tracks.js";
import { newToken } from "../web/auth.js";
import { formatMoney } from "../treasury.js";
import { describeForMember, probationProgress } from "../probation.js";
import {
  EMPLOYMENT_STATUS_META,
  LEAVE_KIND_META,
  isLeaveKind,
} from "../types.js";
import {
  IC_REASON_HINT,
  IC_REASON_LABEL,
  OOC_REASON_LABEL,
} from "../leaves.js";
import { outcomeReply } from "../retry.js";

/** Carries the kind through, since a modal can't see the command's options. */
export const LEAVE_MODAL_PREFIX = "app:leave";

/**
 * `/employment` and `/dashboard`.
 *
 * The one command set aimed at ordinary staff rather than management. Every
 * subcommand acts on the caller's own record, looked up from their Discord id —
 * there is no `user:` option anywhere here, deliberately, because that is the
 * difference between this and `/personnel`.
 */

const EMPLOYMENT_COLOUR = 0xc84e06;

export async function handleEmploymentCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const record = store.getPersonnelRecord(interaction.guildId, interaction.user.id);

  if (!record) {
    await interaction.reply({
      content:
        "You don't have a personnel record here, so there's no employment to show. If you've been taken on and this looks wrong, ask whoever handled your application.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (interaction.options.getSubcommand()) {
    case "view":
      await viewEmployment(interaction, record.id);
      return;
    case "leave":
      await askWhy(interaction, interaction.options.getString("kind", true));
      return;
    case "return":
      await runOwnAction(interaction, (client) =>
        employmentOps.returnFromLeave(client, record),
      );
      return;
    case "resign":
      await runOwnAction(interaction, (client) =>
        employmentOps.requestResignation(
          client,
          record,
          interaction.options.getString("reason"),
        ),
      );
      return;
    case "reimburse":
      await runOwnAction(interaction, (client) =>
        requestReimbursement(client, interaction.guildId, interaction.user.id, {
          amount: String(interaction.options.getInteger("amount", true)),
          category: interaction.options.getString("category") ?? "Supplies",
          description: interaction.options.getString("for", true),
          receiptUrl: interaction.options.getString("receipt") ?? "",
          spentAt: interaction.options.getString("date") ?? "",
        }),
      );
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

/** Shared shape: defer, run the op, report whatever it said. */
async function runOwnAction<T>(
  interaction: ChatInputCommandInteraction<"cached">,
  run: (client: Client) => Promise<OpResult<T>>,
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await run(interaction.client);

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

/**
 * Asks the two questions, in a modal.
 *
 * A modal rather than two more command options, because these are paragraphs.
 * A slash-command string option is one line in a box the width of the chat
 * bar; "my character is travelling to Liberty City for her sister's wedding
 * and won't be reachable" belongs somewhere you can see what you have written.
 *
 * The kind rides in the custom id, since a modal shown in response to a
 * command cannot carry the command's options through to the submit.
 */
async function askWhy(
  interaction: ChatInputCommandInteraction<"cached">,
  kind: string,
): Promise<void> {
  if (!isLeaveKind(kind)) {
    await interaction.reply({
      content: "I don't know that kind of leave.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const meta = LEAVE_KIND_META[kind];

  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`${LEAVE_MODAL_PREFIX}:${kind}`)
      .setTitle(meta.label.slice(0, 45))
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("ic")
            .setLabel(IC_REASON_LABEL.slice(0, 45))
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(600)
            .setRequired(true)
            .setPlaceholder(IC_REASON_HINT.slice(0, 100)),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("ooc")
            .setLabel(OOC_REASON_LABEL.slice(0, 45))
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(600)
            .setRequired(true)
            .setPlaceholder("(( Staff only. As much or as little as you like. ))"),
        ),
      ),
  );
}

/** Files it, once they've answered both. */
export async function handleLeaveModal(
  interaction: ModalSubmitInteraction,
  kind: string,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const record = store.getPersonnelRecord(interaction.guildId, interaction.user.id);
  if (!record) {
    await interaction.reply({
      content: "You don't have a personnel record here, so there's nothing to file against.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await employmentOps.fileLeave(interaction.client, record, {
    kind,
    icReason: interaction.fields.getTextInputValue("ic"),
    oocReason: interaction.fields.getTextInputValue("ooc"),
  });

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

/**
 * Approve or decline, from the post the request arrived in.
 *
 * Staff acting on somebody else's record, so this checks `personnel` — the
 * only thing in this file that does. Everything else here is a member acting
 * on their own.
 */
export async function handleLeaveDecision(
  interaction: ButtonInteraction,
  leaveId: number,
  approve: boolean,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  if (!hasFeature(interaction.member, config, "personnel.standing")) {
    await interaction.reply({
      content: "Deciding leave requests needs **Change standing**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const leave = store.getLeaveRequest(leaveId);
  if (!leave || leave.guildId !== interaction.guildId) {
    await interaction.reply({
      content: "I can't find that request any more.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Declining is told to the member word for word, so it has to say something.
  // Approving does not: agreeing is the whole message.
  if (!approve) {
    await interaction.showModal(
      new ModalBuilder()
        .setCustomId(`${LEAVE_DECLINE_MODAL_PREFIX}:${leave.id}`)
        .setTitle("Decline the request")
        .addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("note")
              .setLabel("Why — they're told this word for word")
              .setStyle(TextInputStyle.Paragraph)
              .setMaxLength(400)
              .setRequired(true),
          ),
        ),
    );
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await employmentOps.decideLeave(
    interaction.client,
    interaction.user.id,
    leave,
    true,
    null,
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

/** Files the decline, once a reason has been given. */
export async function handleLeaveDeclineModal(
  interaction: ModalSubmitInteraction,
  leaveId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  if (!hasFeature(interaction.member, config, "personnel.standing")) {
    await interaction.reply({
      content: "Deciding leave requests needs **Change standing**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const leave = store.getLeaveRequest(leaveId);
  if (!leave || leave.guildId !== interaction.guildId) {
    await interaction.reply({
      content: "I can't find that request any more.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await employmentOps.decideLeave(
    interaction.client,
    interaction.user.id,
    leave,
    false,
    interaction.fields.getTextInputValue("note"),
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

async function viewEmployment(
  interaction: ChatInputCommandInteraction<"cached">,
  applicationId: number,
): Promise<void> {
  // Re-read rather than reusing the row from the dispatcher: `summarise` reads
  // money off it and a stale standing would be reported as fact.
  const record = store.getApplication(applicationId)!;
  const summary = employmentOps.summarise(interaction.guildId, record);
  const meta = EMPLOYMENT_STATUS_META[record.employmentStatus];

  const embed = new EmbedBuilder()
    .setTitle("Your employment")
    .setColor(meta.color)
    .setDescription(
      [
        `${meta.emoji} **${meta.label}** · ${record.currentPosition ?? trackLabel(record.track)} · ${trackLabel(record.track)}`,
        "",
        ...employmentOps.describeMoney(summary),
      ].join("\n"),
    )
    .setFooter({ text: `Record #${record.sequence}` });

  if (summary.accruing.components.length > 0) {
    embed.addFields({
      name: `How ${summary.accruing.periodKey} is adding up`,
      value: summary.accruing.components
        .map(
          (component) =>
            `${component.detail ? `${component.label}: ${component.detail}` : `${component.count} × ${formatMoney(component.rate)} ${component.label.toLowerCase()}`} — **${formatMoney(component.amount)}**${
              component.cappedAt !== null
                ? ` *(capped at ${formatMoney(component.cappedAt)})*`
                : ""
            }`,
        )
        .join("\n")
        .slice(0, 1024),
    });
  }

  const probation = probationProgress(record, store.getConfig(interaction.guildId));
  if (probation) {
    embed.addFields({
      name: "🟡 On probation",
      value: [
        describeForMember(record, probation),
        "Any leave or reduced activity you file goes to management to agree first.",
      ].join("\n"),
    });
  }

  if (employmentOps.hasOpenResignation(record)) {
    embed.addFields({
      name: "📄 Resignation requested",
      value:
        "Management have your request and haven't actioned it yet. Nothing on your record has changed.",
    });
  }

  const dashboard = env.web
    ? `\n\nThe full picture, including every payment, is on the dashboard: ${env.web.publicUrl}/employment`
    : "";

  await interaction.reply({
    embeds: [embed],
    content: dashboard || undefined,
    flags: MessageFlags.Ephemeral,
  });
}

/** How long a connect link is good for. Long enough to read, short enough to matter. */
const LINK_TTL_MS = 10 * 60 * 1000;

/**
 * The sign-in half of the `/dashboard` reply.
 *
 * With GTA:W on, somebody who hasn't connected their account yet gets a
 * single-use link. That link is the one thing here that must never be posted
 * publicly, so the public form only ever names the site and tells people to run
 * the command themselves.
 */
function signInLines(
  guildId: string,
  userId: string,
  publicly: boolean,
): string[] {
  const web = env.web;
  if (!web) return [];

  if (!env.gtaw) {
    return [
      `${web.publicUrl}/dashboard`,
      "",
      "Sign in with Discord. Your roles decide what you can see, exactly as they do for the slash commands.",
    ];
  }

  if (publicly) {
    return [
      `${web.publicUrl}/dashboard`,
      "",
      "Sign in with your GTA:W account. Run `/dashboard` yourself the first time and I'll send you a link to connect it.",
    ];
  }

  if (store.getGtawLinkByUserId(guildId, userId)) {
    return [
      `${web.publicUrl}/dashboard`,
      "",
      "Sign in with your GTA:W account. Your Discord roles decide what you can see, exactly as they do for the slash commands.",
    ];
  }

  const token = newToken();
  store.createGtawLinkToken({
    token,
    guildId,
    userId,
    expiresAt: Date.now() + LINK_TTL_MS,
  });

  return [
    `${web.publicUrl}/link/${token}`,
    "",
    "Open that to connect your GTA:W account. It's good for one use and runs out in ten minutes, so keep it to yourself.",
    "",
    "After that you sign in at the address above with GTA:W. Your Discord roles still decide what you can see.",
  ];
}

/**
 * `/dashboard` — hands out the link.
 *
 * Open to everyone, because everyone with a record now has a reason to go
 * there. Ephemeral unless a staff member asks for it publicly, matching how
 * `/help` behaves.
 */
export async function handleDashboardCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);

  if (!env.web) {
    await interaction.reply({
      content:
        "The dashboard isn't switched on for this server. *(Staff: set `WEB_ENABLED` and the rest of the web settings, then restart.)*",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const staff = isStaff(interaction.member, config);
  const publicly = (interaction.options.getBoolean("public") ?? false) && staff;
  const hasRecord = Boolean(
    store.getPersonnelRecord(interaction.guildId, interaction.user.id),
  );

  const embed = new EmbedBuilder()
    .setTitle(`${config.organisationName} — staff dashboard`)
    .setColor(EMPLOYMENT_COLOUR)
    .setURL(`${env.web.publicUrl}/dashboard`)
    .setDescription(
      [
        signInLines(interaction.guildId, interaction.user.id, publicly).join("\n"),
        "",
        hasRecord || publicly
          ? "**Your employment** shows what you've earned, what's still owed, and lets you file a leave or ask to resign, with no staff permissions needed."
          : "You'll need a personnel record to get in.",
      ].join("\n"),
    );

  await interaction.reply({
    embeds: [embed],
    ...(publicly ? {} : { flags: MessageFlags.Ephemeral }),
  });
}
