import { isPositionName, positionNames } from "../positions.js";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { accessName, hasFeature, type Access } from "../permissions.js";
import { newPendingId } from "../ids.js";
import { logAction } from "../audit.js";
import {
  buildPayrollCsv,
  csvField,
  csvFileName,
  formatMoney,
} from "../treasury.js";
import * as treasuryOps from "../ops/treasury.js";
import { recordExpense } from "../ops/budget.js";
import { postDonationPanel } from "../panelManager.js";
import {
  createPaymentLink,
  getBalance,
  isFleecaConfigured,
} from "../fleeca.js";
import { formatDuration } from "../shiftTime.js";
import {
  EMPTY_POSITION_PAY,
  TREASURY_PERIODS,
  type PayrollLine,
  type PayrollRunRow,
  type PositionPay,
  type TreasuryPeriod,
} from "../types.js";
import { outcomeReply } from "../retry.js";

const TREASURY_COLOUR = 0x16a34a;

export const SEND_CONFIRM_PREFIX = "app:tsend";
export const SEND_CANCEL_PREFIX = "app:tsendx";

/** How long a pending manual payment stays confirmable. */
const SEND_TTL_MS = 5 * 60_000;

interface PendingSend {
  guildId: string;
  actorId: string;
  routing: string;
  amount: number;
  reason: string;
  /** The member being paid, when one was picked. */
  targetUserId: string | null;
  expiresAt: number;
}

/**
 * Manual payments awaiting confirmation.
 *
 * Held in memory rather than the database on purpose: a pending send is only
 * meaningful for the couple of minutes between asking and confirming, and a
 * restart losing one is the safe failure — nobody is paid by accident.
 */
const pendingSends = new Map<string, PendingSend>();

function stashSend(send: Omit<PendingSend, "expiresAt">): string {
  // Drop anything stale so the map can't grow without bound.
  const now = Date.now();
  for (const [key, value] of pendingSends) {
    if (value.expiresAt <= now) pendingSends.delete(key);
  }

  const id = newPendingId();
  pendingSends.set(id, { ...send, expiresAt: now + SEND_TTL_MS });
  return id;
}

/** What each subcommand needs. Anything unlisted changes settings: Rates, budget and donations. */
const TREASURY_ACCESS: Record<string, Access> = {
  generate: "treasury.pay",
  confirm: "treasury.pay",
  cancel: "treasury.pay",
  pay: "treasury.pay",
  send: "treasury.pay",
  runs: "treasury.view",
  donations: "treasury.view",
  rates: "treasury.view",
  balance: "treasury.view",
  expense: "treasury.manage",
};

export async function handleTreasuryCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  const subcommand = interaction.options.getSubcommand();
  const needs = TREASURY_ACCESS[subcommand] ?? "treasury.manage";
  if (!hasFeature(interaction.member, config, needs)) {
    await interaction.reply({
      content: `That needs **${accessName(needs)}**, which your position doesn't open.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (subcommand) {
    case "generate":
      await generate(interaction);
      return;
    case "confirm":
      await confirm(interaction);
      return;
    case "cancel":
      await cancelRun(interaction);
      return;
    case "pay":
      await payViaApi(interaction);
      return;
    case "send":
      await manualSend(interaction);
      return;
    case "expense":
      await recordExpenseCommand(interaction);
      return;
    case "runs":
      await listRuns(interaction);
      return;
    case "donations":
      await listDonations(interaction);
      return;
    case "donation-link":
      await createDonationLink(interaction);
      return;
    case "donation-panel":
      await postDonationPanelCommand(interaction);
      return;
    case "salary":
      await setSalary(interaction);
      return;
    case "override":
      await setOverride(interaction);
      return;
    case "rates":
      await showRates(interaction);
      return;
    case "balance":
      await showBalance(interaction);
      return;
    case "settings":
      await setSettings(interaction);
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

/** `/treasury expense`: money out, written down for the Budget page. */
async function recordExpenseCommand(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const result = recordExpense(interaction.client, interaction.user.id, interaction.guildId, {
    amount: String(interaction.options.getInteger("amount", true)),
    category: interaction.options.getString("category", true),
    description: interaction.options.getString("for", true),
    paidTo: interaction.options.getString("paid-to") ?? "",
    receiptUrl: interaction.options.getString("receipt") ?? "",
    spentAt: interaction.options.getString("date") ?? "",
  });

  await interaction.reply({
    content: outcomeReply(interaction, result),
    flags: MessageFlags.Ephemeral,
    allowedMentions: { users: [] },
  });
}

// ---------------------------------------------------------------------------
// Generating
// ---------------------------------------------------------------------------

async function generate(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const drafted = await treasuryOps.draftRun(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
    interaction.options.getString("period"),
  );

  if (!drafted.ok) {
    await interaction.editReply({ content: drafted.reason });
    return;
  }

  const { run, bounds, stored } = drafted.value;

  const embed = new EmbedBuilder()
    .setTitle(`Payment run — ${run.periodLabel}`)
    .setColor(TREASURY_COLOUR)
    .setDescription(
      [
        `**Period:** \`${run.periodKey}\` · <t:${Math.floor(run.since / 1000)}:d> → <t:${Math.floor(bounds.end / 1000)}:d>`,
        bounds.end > Date.now() ? "*This period hasn't finished yet.*" : "",
        `**To pay:** ${run.payable.length} · **${formatMoney(run.totalAmount)}**`,
        run.alreadyPaid.length > 0
          ? `**Already paid this period:** ${run.alreadyPaid.length} (skipped)`
          : "",
        stored ? `**Run:** \`#${stored.id}\` (draft)` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );

  if (run.payable.length > 0) {
    embed.addFields({
      name: `✅ Included (${run.payable.length})`,
      value: truncateList(
        run.payable.map(
          (line) =>
            `**${line.name}** — ${formatMoney(line.amount)} · ${line.position}\n` +
            `  ↳ ${describeComponents(line)}`,
        ),
      ),
    });
  }

  addExclusionField(embed, run.excluded, "no_routing", "⚠️ No routing number (not in the CSV)", (line) =>
    `**${line.name}** — ${formatMoney(line.amount)} owed · ${line.position}`,
  );
  addExclusionField(embed, run.excluded, "no_work", "⏭️ Nothing earned this period (skipped)", (line) =>
    `**${line.name}** — ${line.position}`,
  );
  addExclusionField(embed, run.excluded, "no_salary", "❓ No pay configured for their position", (line) =>
    `**${line.name}** — ${line.position}`,
  );

  /*
   * Applications closed by somebody other than whoever claimed them.
   *
   * The fee follows the claimer, so the engine won't pay it to the closer and
   * won't guess. It goes here rather than in a log nobody reads, because the
   * money is owed and only a person can decide to whom.
   */
  if (run.unclaimedClosures.length > 0) {
    embed.addFields({
      name: `🖐️ Closed by somebody who hadn't claimed it (${run.unclaimedClosures.length})`,
      value:
        truncateList(
          run.unclaimedClosures.map(
            (closure) =>
              `**#${closure.sequence}** — closed by <@${closure.closedBy}>, ` +
              (closure.claimedBy
                ? `claimed by <@${closure.claimedBy}>`
                : "never claimed"),
          ),
        ) +
        "\n*No application fee was paid for these. Settle by hand with `/treasury send` if one is owed.*",
    });
  }

  if (run.alreadyPaid.length > 0) {
    embed.addFields({
      name: `💸 Already paid for ${run.periodKey} (${run.alreadyPaid.length})`,
      value: truncateList(run.alreadyPaid.map((line) => `**${line.name}**`)),
    });
  }

  const files =
    run.payable.length > 0
      ? [
          new AttachmentBuilder(
            Buffer.from(buildPayrollCsv(run), "utf8"),
            {
              name: csvFileName(run),
              description: `Bulk transfer for ${run.payable.length} payment(s)`,
            },
          ),
        ]
      : [];

  const next = stored
    ? isFleecaConfigured()
      ? `\n**Next:** \`/treasury pay run:${stored.id}\` to send it through Fleeca, or upload the CSV and run \`/treasury confirm run:${stored.id}\`.`
      : `\n**Next:** upload the CSV to the banking app, then \`/treasury confirm run:${stored.id}\` to mark this period paid.`
    : "";

  await interaction.editReply({
    content:
      (run.payable.length > 0
        ? "Upload the attached CSV to the banking app's bulk transfer."
        : "Nothing to pay, so no CSV was generated.") + next,
    embeds: [embed],
    files,
  });
}

// ---------------------------------------------------------------------------
// Settling
// ---------------------------------------------------------------------------

/** Resolves a draft run from the `run:` option. */
function resolveDraft(
  interaction: ChatInputCommandInteraction<"cached">,
): { run: PayrollRunRow } | { error: string } {
  const resolved = treasuryOps.openDraft(
    interaction.guildId,
    interaction.options.getInteger("run", true),
  );
  return resolved.ok ? { run: resolved.value } : { error: resolved.reason };
}

/** Manual settlement, after the CSV has been uploaded by hand. */
async function confirm(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const resolved = resolveDraft(interaction);
  if ("error" in resolved) {
    await interaction.reply({
      content: resolved.error,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { users: [] },
    });
    return;
  }

  const settled = await treasuryOps.confirmRun(
    interaction.client,
    interaction.user.id,
    resolved.run,
  );

  await interaction.reply({
    content: settled.ok ? settled.notes.join("\n") : settled.reason,
    flags: MessageFlags.Ephemeral,
  });
}

/** Throws away a draft that was built against the wrong period or stale rates. */
async function cancelRun(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const result = treasuryOps.cancelDraft(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
    interaction.options.getInteger("run", true),
  );

  await interaction.reply({
    content: outcomeReply(interaction, result),
    flags: MessageFlags.Ephemeral,
    allowedMentions: { users: [] },
  });
}

/** Automatic settlement via the Fleeca outbound transfers endpoint. */
async function payViaApi(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (!isFleecaConfigured()) {
    await interaction.reply({
      content: [
        "No Fleeca API key is configured, so I can't send payments directly.",
        "",
        "Set `FLEECA_API_KEY` from the [Merchant Center](https://banking.gta.world/merchant-center) and restart me. Until then, use the CSV and `/treasury confirm`.",
      ].join("\n"),
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const resolved = resolveDraft(interaction);
  if ("error" in resolved) {
    await interaction.reply({
      content: resolved.error,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { users: [] },
    });
    return;
  }

  const { run } = resolved;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await treasuryOps.payRun(
    interaction.client,
    interaction.user.id,
    run,
  );

  if (!result.ok) {
    await interaction.editReply({ content: `❌ ${result.reason}` });
    return;
  }

  const { succeeded, failed, failures, newBalance } = result.value;

  const embed = new EmbedBuilder()
    .setTitle(`Payroll sent — ${run.periodKey}`)
    .setColor(failed > 0 ? 0xf59e0b : TREASURY_COLOUR)
    .setDescription(
      [
        `✅ Paid: **${succeeded}**`,
        failed > 0 ? `❌ Failed: **${failed}**` : "",
        newBalance !== null ? `**Balance now:** ${formatMoney(newBalance)}` : "",
        result.value.run.state === "paid"
          ? ""
          : "*Every transfer failed, so the run is still a draft. Fix the problem and try again.*",
      ]
        .filter(Boolean)
        .join("\n"),
    );

  if (failures.length > 0) {
    embed.addFields({
      name: "Failed transfers (still owed)",
      value: truncateList(failures),
    });
  }

  await interaction.editReply({ embeds: [embed] });
}

// ---------------------------------------------------------------------------
// Manual payments
// ---------------------------------------------------------------------------

/**
 * A one-off payment outside payroll — a bonus, an expense, a reimbursement.
 *
 * Deliberately kept out of the paid-period tracking: this is not salary, so it
 * must not mark anyone as paid for a month and quietly drop them from the next
 * run. The audit log is its record.
 */
async function manualSend(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const user = interaction.options.getUser("user");
  const explicitRouting = interaction.options.getString("routing");
  const amount = interaction.options.getInteger("amount", true);
  const reason =
    interaction.options.getString("reason")?.trim() || "Manual payment";

  const destination = treasuryOps.resolveRouting(interaction.guildId, {
    userId: user?.id ?? null,
    routing: explicitRouting,
  });

  if (!destination.ok) {
    await interaction.reply({
      content: destination.reason,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { users: [] },
    });
    return;
  }

  const { routing, from: resolvedFrom } = destination.value;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const config = store.getConfig(interaction.guildId);

  // No API key means no way to send — fall back to a one-row CSV, which is the
  // same path payroll takes and moves no money on its own.
  if (!isFleecaConfigured()) {
    const csv = [
      "destination_routing,amount,comment",
      [routing, String(amount), csvField(reason)].join(","),
      "",
    ].join("\n");

    await interaction.editReply({
      content: [
        `Fleeca isn't connected, so here's a one-row CSV for the banking app instead.`,
        `**${formatMoney(amount)}** → \`${routing}\`${user ? ` (<@${user.id}>)` : ""} — *${reason}*`,
        "*Nothing has been sent; uploading the CSV is what moves the money.*",
      ].join("\n"),
      files: [
        new AttachmentBuilder(Buffer.from(csv, "utf8"), {
          name: `manual_payment_${routing}.csv`,
          description: reason.slice(0, 100),
        }),
      ],
      allowedMentions: { users: [] },
    });
    return;
  }

  // Showing the balance makes an obvious mistake — a stray zero — visible
  // before the money leaves rather than after.
  const balance = await getBalance();

  const pendingId = stashSend({
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    routing,
    amount,
    reason,
    targetUserId: user?.id ?? null,
  });

  const embed = new EmbedBuilder()
    .setTitle("Confirm payment")
    .setColor(0xf59e0b)
    .setDescription(
      [
        `**Amount:** ${formatMoney(amount)}`,
        `**To:** \`${routing}\`${user ? ` — <@${user.id}>` : ""}`,
        `**Reason:** ${reason}`,
        `-# Routing ${resolvedFrom}`,
        "",
        balance.ok
          ? balance.data.balance >= amount
            ? `Balance now **${formatMoney(balance.data.balance)}** → **${formatMoney(balance.data.balance - amount)}** after.`
            : `⚠️ **Balance is only ${formatMoney(balance.data.balance)}.** This transfer will likely fail.`
          : `-# Couldn't read the balance: ${balance.error}`,
        "",
        "**This sends real money immediately. There is no undo.**",
      ].join("\n"),
    )
    .setFooter({ text: `${config.organisationName} • expires in 5 minutes` });

  const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${SEND_CONFIRM_PREFIX}:${pendingId}`)
      .setLabel(`Send ${formatMoney(amount)}`)
      .setEmoji("💸")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`${SEND_CANCEL_PREFIX}:${pendingId}`)
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Secondary),
  );

  await interaction.editReply({
    embeds: [embed],
    components: [buttons],
    allowedMentions: { users: [] },
  });
}

/** Cancels a pending manual payment. */
export async function handleSendCancel(
  interaction: ButtonInteraction,
  pendingId: string,
): Promise<void> {
  pendingSends.delete(pendingId);
  await interaction.update({
    content: "Cancelled. Nothing was sent.",
    embeds: [],
    components: [],
  });
}

/** Carries out a confirmed manual payment. */
export async function handleSendConfirm(
  interaction: ButtonInteraction,
  pendingId: string,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const pending = pendingSends.get(pendingId);

  if (!pending || pending.expiresAt <= Date.now()) {
    pendingSends.delete(pendingId);
    await interaction.update({
      content:
        "That payment expired before it was confirmed, so nothing was sent. Run `/treasury send` again.",
      embeds: [],
      components: [],
    });
    return;
  }

  // The person confirming must be the person who asked, and still permitted.
  const config = store.getConfig(interaction.guildId);
  if (
    pending.actorId !== interaction.user.id ||
    !hasFeature(interaction.member, config, "treasury.pay")
  ) {
    await interaction.reply({
      content: "Only whoever started this payment can confirm it.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Consumed up front so a double-click can't send twice.
  pendingSends.delete(pendingId);

  await interaction.update({
    content: "Sending…",
    embeds: [],
    components: [],
  });

  const result = await treasuryOps.sendPayment(
    interaction.client,
    pending.actorId,
    pending.guildId,
    {
      routing: pending.routing,
      amount: pending.amount,
      reason: pending.reason,
      targetUserId: pending.targetUserId,
    },
  );

  if (!result.ok) {
    await interaction.editReply({ content: `❌ ${result.reason}` });
    return;
  }

  await interaction.editReply({
    content: [
      `✅ Sent **${formatMoney(result.value.amount)}** to \`${result.value.routing}\`${result.value.recipientName ? ` — **${result.value.recipientName}**` : ""}.`,
      pending.targetUserId ? `Recipient: <@${pending.targetUserId}>` : "",
      `Reason: *${pending.reason}*`,
      result.value.newBalance !== null
        ? `Balance now **${formatMoney(result.value.newBalance)}**.`
        : "",
      "",
      "*This was a one-off. It doesn't count as salary and won't affect a payroll run.*",
    ]
      .filter(Boolean)
      .join("\n"),
    allowedMentions: { users: [] },
  });
}

async function listRuns(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const runs = store.getPayrollRuns(interaction.guildId);

  if (runs.length === 0) {
    await interaction.reply({
      content: "No payment runs yet. Start with `/treasury generate`.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const lines = runs.map((run) => {
    const state =
      run.state === "paid"
        ? `✅ paid <t:${Math.floor((run.paidAt ?? 0) / 1000)}:d>${run.method === "api" ? " (Fleeca)" : ""}`
        : "📝 draft";
    return `\`#${run.id}\` **${run.periodKey}** — ${run.headcount} × ${formatMoney(run.totalAmount)} · ${state}`;
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle("Payment runs")
        .setColor(TREASURY_COLOUR)
        .setDescription(lines.join("\n").slice(0, 4000))
        .setFooter({ text: "Drafts can be confirmed or paid; paid runs are final." }),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

// ---------------------------------------------------------------------------
// Donations
// ---------------------------------------------------------------------------

async function listDonations(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const flaggedOnly = interaction.options.getBoolean("flagged") ?? false;
  const days = interaction.options.getInteger("days");
  const since = days ? Date.now() - days * 86_400_000 : null;

  // Filtered after the query, so the window is applied before the 25 shown.
  const donations = store
    .getDonations(interaction.guildId, { flaggedOnly, limit: 200 })
    .filter((d) => !since || (d.paidAt ?? d.seenAt) >= since)
    .slice(0, 25);

  const config = store.getConfig(interaction.guildId);
  const total = store.getDonationTotal(interaction.guildId, since);

  if (donations.length === 0) {
    await interaction.reply({
      content: flaggedOnly
        ? "Nothing flagged."
        : isFleecaConfigured()
          ? "No payments recorded yet."
          : "No payments recorded. Fleeca isn't connected, so nothing is being watched.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const lines = donations.map((donation) => {
    const when = donation.paidAt ?? donation.seenAt;
    const mark = donation.flagged
      ? donation.reviewedAt
        ? "✅"
        : "🚩"
      : "💚";
    const link = donation.channelId ? ` — <#${donation.channelId}>` : "";
    return `${mark} **${formatMoney(donation.amount)}** from ${donation.payerName ?? "*unknown*"} · <t:${Math.floor(when / 1000)}:d>${link}`;
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle(flaggedOnly ? "Flagged payments" : "Payments received")
        .setColor(TREASURY_COLOUR)
        .setDescription(lines.join("\n").slice(0, 4000))
        .setFooter({
          text: `${formatMoney(total)} received${days ? ` in the last ${days} days` : " in total"} · flagging at ${formatMoney(config.donationThreshold)}`,
        }),
    ],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

/**
 * Creates a hosted payment link.
 *
 * Payments only become visible to the watcher when they come through a link
 * like this — a direct bank transfer to the routing number is invisible to the
 * API, so donations that need tracking have to be taken this way.
 */
/**
 * Posts the self-service donation panel.
 *
 * Same shape as `/application panel`: a channel argument, falling back to the
 * one already configured, and posting again moves the panel rather than
 * leaving two of them live.
 */
async function postDonationPanelCommand(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);
  const channel =
    interaction.options.getChannel("channel") ??
    (config.donationPanelChannelId
      ? await interaction.client.channels
          .fetch(config.donationPanelChannelId)
          .catch(() => null)
      : null);

  if (!channel || channel.type !== ChannelType.GuildText) {
    await interaction.reply({
      content:
        "Pick a text channel to post the panel in, or set one first in the dashboard settings under Channels.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    await postDonationPanel(interaction.client, interaction.guildId, channel.id);
  } catch (error) {
    console.error("[treasury] failed to post the donation panel", error);
    await interaction.editReply({
      content:
        "I couldn't post it there. Check I can view and send messages in that channel.",
    });
    return;
  }

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: "donation.panel",
    summary: "Posted the donation panel",
    level: "minor",
    link: `<#${channel.id}>`,
  });

  await interaction.editReply({
    content: [
      `Donation panel posted in <#${channel.id}>.`,
      // Worth saying here rather than leaving them to find out when the first
      // person presses it: the button is useless without a key, and the panel
      // posts perfectly happily either way.
      isFleecaConfigured()
        ? "Anyone can press **Donate**, name an amount, and get a live payment link for it."
        : "⚠️ **No Fleeca API key is set**, so the button can't make links yet. Set `FLEECA_API_KEY` from the Merchant Center.",
    ].join("\n"),
  });
}

async function createDonationLink(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (!isFleecaConfigured()) {
    await interaction.reply({
      content:
        "No Fleeca API key is configured, so I can't create payment links. Set `FLEECA_API_KEY` from the Merchant Center.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const amount = interaction.options.getInteger("amount", true);
  const description =
    interaction.options.getString("description")?.trim() ||
    `Donation to ${store.getConfig(interaction.guildId).organisationName}`;
  /*
   * Live unless somebody deliberately asks for a test.
   *
   * It was the other way round, and the default was wrong: nearly every link
   * anybody makes is for a real donor standing in front of them, and one made
   * without thinking about the option handed that donor a sandbox link that
   * takes their money nowhere. Getting it wrong this way round costs a test;
   * getting it wrong the other way costs a donation.
   */
  const sandbox = interaction.options.getBoolean("sandbox") ?? false;
  const live = !sandbox;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await createPaymentLink(amount, description, live);

  if (!result.ok) {
    await interaction.editReply({ content: `❌ ${result.error}` });
    return;
  }

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: "donation.link",
    summary: `Created a ${formatMoney(amount)} payment link${live ? "" : " (sandbox)"}`,
    level: "important",
    details: [
      { name: "Amount", value: formatMoney(amount) },
      { name: "Mode", value: live ? "live" : "sandbox" },
      { name: "Reference", value: description },
    ],
  });

  await interaction.editReply({
    content: [
      live
        ? `**${formatMoney(amount)} payment link — real money.** Share this with the donor.`
        : `**${formatMoney(amount)} payment link (SANDBOX).** Completes instantly and moves no money, so it is no use to a real donor. Run it again without \`sandbox:\` for one that is.`,
      result.data.paymentLink,
      "",
      `*Reference: ${description}*`,
      "The payer must be signed in to Fleeca. Once they pay, it'll appear in the payments channel within a minute.",
    ].join("\n"),
  });
}

async function showBalance(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (!isFleecaConfigured()) {
    await interaction.reply({
      content:
        "No Fleeca API key is configured. Set `FLEECA_API_KEY` from the Merchant Center to read the balance.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await getBalance();

  await interaction.editReply({
    content: result.ok
      ? `**${result.data.accountName}** (\`${result.data.routingNumber}\`)\nBalance: **${formatMoney(result.data.balance)}**`
      : `❌ ${result.error}`,
  });
}

// ---------------------------------------------------------------------------
// Rates and settings
// ---------------------------------------------------------------------------

async function setSalary(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const position = interaction.options.getString("position", true).trim();
  const config = store.getConfig(interaction.guildId);
  const scale = { ...config.positionPay };

  if (interaction.options.getBoolean("clear")) {
    delete scale[position];
    store.updateConfig(interaction.guildId, { positionPay: scale });

    logAction(interaction.client, {
      guildId: interaction.guildId,
      actorId: interaction.user.id,
      action: "treasury.salary",
      summary: `Cleared the ${position} pay scale`,
      level: "important",
      details: [{ name: "Position", value: position }],
    });

    await interaction.reply({
      content: `Cleared the pay for **${position}**. They won't appear in a run.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!isPositionName(config, position) && !scale[position]) {
    await interaction.reply({
      content: `**${position}** isn't one of our positions. They are: ${positionNames(config).join(", ")}. New ones are made on the dashboard's Positions page.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Only what was given changes; anything omitted keeps its current figure.
  const current = scale[position] ?? EMPTY_POSITION_PAY;
  const patch: Array<[keyof PositionPay, string]> = [
    ["shiftRate", "per-shift"],
    ["meetingRate", "per-meeting"],
    ["eventRate", "per-event"],
    ["applicationRate", "per-application"],
    ["attendanceCap", "cap"],
    ["meetingCap", "meeting-cap"],
    ["applicationCap", "application-cap"],
  ];

  const next: PositionPay = { ...current };
  const changed: string[] = [];

  for (const [field, option] of patch) {
    const given = interaction.options.getInteger(option);
    if (given === null) continue;
    next[field] = given;
    changed.push(`${option} → ${formatMoney(given)}`);
  }

  if (changed.length === 0) {
    await interaction.reply({
      content:
        "Nothing to change. Give at least one rate or cap, or pass `clear:True` to remove the position.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  scale[position] = next;
  store.updateConfig(interaction.guildId, { positionPay: scale });

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: "treasury.salary",
    summary: `Updated the ${position} pay scale`,
    level: "important",
    details: [
      { name: "Position", value: position },
      { name: "Changed", value: changed.join("\n") },
    ],
  });

  await interaction.reply({
    content: [`Updated **${position}**:`, ...changed.map((line) => `• ${line}`)].join(
      "\n",
    ),
    flags: MessageFlags.Ephemeral,
  });
}

async function setOverride(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const user = interaction.options.getUser("user", true);
  const amount = interaction.options.getInteger("amount", true);
  const record = store.getPersonnelRecord(interaction.guildId, user.id);

  if (!record) {
    await interaction.reply({
      content: `<@${user.id}> has no personnel record.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { users: [] },
    });
    return;
  }

  store.updateApplication(record.id, {
    salaryOverride: amount > 0 ? amount : null,
  });

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: "treasury.override",
    summary:
      amount > 0
        ? `Set a personal salary of ${formatMoney(amount)}`
        : "Cleared a personal salary",
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: user.id,
  });

  await interaction.reply({
    content:
      amount > 0
        ? `<@${user.id}> now earns **${formatMoney(amount)}**, overriding their position's figure.`
        : `<@${user.id}> is back on their position's salary.`,
    flags: MessageFlags.Ephemeral,
    allowedMentions: { users: [] },
  });
}

async function showRates(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);
  const per = config.treasuryPeriod === "weekly" ? "week" : "month";

  // Sorted by the ceiling where there is one, since that is the figure people
  // actually quote, falling back to the shift rate for uncapped positions.
  const positions = Object.entries(config.positionPay).sort(
    (a, b) =>
      (b[1].attendanceCap || b[1].shiftRate) - (a[1].attendanceCap || a[1].shiftRate),
  );
  const overrides = store
    .getRoster(interaction.guildId)
    .filter((record) => record.salaryOverride !== null);

  /** One position's scale, as a single readable line. */
  const describe = (pay: PositionPay): string => {
    const parts: string[] = [];
    if (pay.shiftRate > 0) parts.push(`${formatMoney(pay.shiftRate)}/shift`);
    if (pay.eventRate > 0) parts.push(`${formatMoney(pay.eventRate)}/event`);
    if (pay.meetingRate > 0) parts.push(`${formatMoney(pay.meetingRate)}/meeting`);
    if (pay.applicationRate > 0) {
      parts.push(`${formatMoney(pay.applicationRate)}/application`);
    }
    if (parts.length === 0) parts.push("nothing set");

    const caps: string[] = [];
    if (pay.attendanceCap > 0) {
      caps.push(`shift and event pay capped at ${formatMoney(pay.attendanceCap)}`);
    }
    if (pay.meetingCap > 0) {
      caps.push(`meetings capped at ${formatMoney(pay.meetingCap)}`);
    }
    if (pay.applicationCap > 0) {
      caps.push(`applications capped at ${formatMoney(pay.applicationCap)}`);
    }

    return [parts.join(" · "), ...caps.map((cap) => `  ↳ ${cap} / ${per}`)].join("\n");
  };

  const embed = new EmbedBuilder()
    .setTitle("Pay scale")
    .setColor(TREASURY_COLOUR)
    .setDescription(
      [
        `Paid **${config.treasuryPeriod}**, by calendar ${per}.`,
        "Pay is earned per shift, meeting, event and application closed — not a flat wage.",
        `Minimum credited time before attendance pay is earned: **${formatDuration(config.treasuryMinMinutes)}**.`,
        isFleecaConfigured()
          ? "Fleeca is connected. Runs can be sent with `/treasury pay`."
          : "Fleeca isn't connected. Runs settle by CSV and `/treasury confirm`.",
      ].join("\n"),
    )
    .addFields({
      name: "By position",
      value:
        positions.length > 0
          ? positions
              .map(([name, pay]) => `**${name}**\n${describe(pay)}`)
              .join("\n\n")
          : "*None set. Use `/treasury salary` or the dashboard.*",
    });

  if (overrides.length > 0) {
    embed.addFields({
      name: "Personal overrides",
      value: truncateList(
        overrides.map(
          (record) =>
            `<@${record.userId}> — ${formatMoney(record.salaryOverride!)} / ${per}`,
        ),
      ),
    });
  }

  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

async function setSettings(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const changes: string[] = [];
  const patch: Record<string, unknown> = {};

  const period = interaction.options.getString("period");
  if (period && (TREASURY_PERIODS as string[]).includes(period)) {
    patch.treasuryPeriod = period as TreasuryPeriod;
    changes.push(`Pay period → **${period}**`);
  }

  const minMinutes = interaction.options.getInteger("min-minutes");
  if (minMinutes !== null) {
    patch.treasuryMinMinutes = minMinutes;
    changes.push(`Minimum credited time → **${formatDuration(minMinutes)}**`);
  }

  if (changes.length === 0) {
    await interaction.reply({
      content: "Nothing to change. Supply at least one option.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  store.updateConfig(interaction.guildId, patch);

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: "treasury.settings",
    summary: "Changed payroll settings",
    level: "important",
    details: changes.map((line, index) => ({
      name: index === 0 ? "Changes" : "​",
      value: line,
    })),
  });

  await interaction.reply({
    content: changes.map((line) => `• ${line}`).join("\n"),
    flags: MessageFlags.Ephemeral,
  });
}

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

/**
 * One line explaining how a figure was reached.
 *
 * Shown against every payable line, because "3 × $15,000" answers the question
 * a bare total invites, and a capped payslip that doesn't say it was capped
 * looks like an underpayment.
 */
function describeComponents(line: PayrollLine): string {
  if (line.components.length === 0) return "no breakdown";

  return line.components
    .map((component) => {
      const base = `${component.count} × ${formatMoney(component.rate)} ${component.label.toLowerCase()}`;
      return component.cappedAt !== null
        ? `${base} (capped at ${formatMoney(component.cappedAt)})`
        : base;
    })
    .join(" · ");
}

function addExclusionField(
  embed: EmbedBuilder,
  lines: PayrollLine[],
  reason: PayrollLine["excluded"],
  title: string,
  render: (line: PayrollLine) => string,
): void {
  const matching = lines.filter((line) => line.excluded === reason);
  if (matching.length === 0) return;

  embed.addFields({
    name: `${title} (${matching.length})`,
    value: truncateList(matching.map(render)),
  });
}

/** Keeps a list inside an embed field, noting anything dropped. */
function truncateList(lines: string[]): string {
  const text = lines.join("\n");
  if (text.length <= 1024) return text || "—";

  const kept: string[] = [];
  let length = 0;
  for (const line of lines) {
    if (length + line.length + 40 > 1024) break;
    kept.push(line);
    length += line.length + 1;
  }
  return `${kept.join("\n")}\n*…and ${lines.length - kept.length} more*`;
}
