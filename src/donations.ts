import { settleOrderPayments } from "./ops/partners.js";
import { settleShopPayments } from "./ops/shop.js";
import { anyUnpaidShopLinks, shopPaymentsWithIds } from "./db/shopStore.js";
import { anyUnpaidLinks, orderPaymentsWithIds } from "./db/partnerStore.js";
import { settlePayLinkPayments } from "./ops/payLinks.js";
import { anyRecentUnpaid } from "./db/payLinkStore.js";
import { settleRegistrationPayments } from "./ops/registrations.js";
import { anyRecentUnpaidEntries } from "./db/registrationStore.js";
import { anyRecentUnpaidVoteLinks } from "./db/registrationFormStore.js";
import { settleVotePayments } from "./ops/registrationJudging.js";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type Client,
  type ForumChannel,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "./db/store.js";
import { logAction } from "./audit.js";
import { isFleecaConfigured, listPayments } from "./fleeca.js";
import { hasFeature } from "./permissions.js";
import { sanitiseThreadName } from "./naming.js";
import { formatMoney } from "./treasury.js";
import type { DonationRow, GuildConfig } from "./types.js";

/**
 * Watches for money coming in: the market's sales, and the payments that
 * settle wholesale orders, pay links and event entries.
 *
 * Fleeca is polled rather than webhooked because a Discord bot has no public
 * HTTP endpoint to receive callbacks on, and polling one endpoint a minute sits
 * well inside the ten-requests-per-minute limit.
 *
 * Only gateway payments are visible — money wired straight to the routing
 * number appears nowhere in the API, so it can't be caught here.
 */

export const DONATION_REVIEW_PREFIX = "app:donrev";

const FLAGGED_COLOUR = 0xf59e0b;
const NORMAL_COLOUR = 0x22c55e;

/** A payment only counts once it has actually succeeded, for real money. */
function isRealSuccess(status: string, mode: string): boolean {
  return status === "payment_successful" && mode === "live";
}

export function buildDonationEmbed(donation: DonationRow): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(
      `${donation.flagged ? "🚩" : "💚"} ${formatMoney(donation.amount)} received`,
    )
    .setColor(donation.flagged ? FLAGGED_COLOUR : NORMAL_COLOUR)
    .setDescription(
      [
        `**From:** ${donation.payerName ?? "*unknown*"}${
          donation.payerRouting ? ` — \`${donation.payerRouting}\`` : ""
        }`,
        donation.description ? `**Reference:** ${donation.description}` : "",
        donation.paidAt
          ? `**Paid:** <t:${Math.floor(donation.paidAt / 1000)}:F>`
          : "",
        donation.flagged
          ? "\n**Flagged for review.** At or above the configured threshold."
          : "",
        donation.reviewedAt
          ? `✅ Reviewed by <@${donation.reviewedBy}> <t:${Math.floor(donation.reviewedAt / 1000)}:R>`
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .setFooter({ text: `Payment ${donation.paymentId}` });

  return embed;
}

function buildReviewRow(
  donation: DonationRow,
): ActionRowBuilder<ButtonBuilder>[] {
  if (!donation.flagged || donation.reviewedAt) return [];

  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`${DONATION_REVIEW_PREFIX}:${donation.id}`)
        .setLabel("Mark reviewed")
        .setEmoji("✅")
        .setStyle(ButtonStyle.Success),
    ),
  ];
}

/**
 * Polls Fleeca and announces anything new.
 *
 * The first sync for a guild records history silently — announcing every past
 * payment the moment this is switched on would bury the channel and teach
 * everyone to ignore it.
 */
export async function sweepDonations(client: Client): Promise<void> {
  if (!isFleecaConfigured()) return;

  // One API call covers every guild, since the key belongs to one merchant.
  const watching = client.guilds.cache
    .map((guild) => store.getConfig(guild.id))
    .filter((config) => config.donationWatch === 1 && config.donationChannelId);

  // Partner orders paid by link are read from the same list, so an order is
  // settled even where nobody is watching donations.
  // So are the website's pay links, to count what's been paid through them,
  // and entries waiting on their fee.
  if (
    watching.length === 0 &&
    !anyUnpaidLinks() &&
    !anyUnpaidShopLinks() &&
    !anyRecentUnpaid() &&
    !anyRecentUnpaidEntries() &&
    !anyRecentUnpaidVoteLinks()
  ) {
    return;
  }

  const result = await listPayments();
  if (!result.ok) {
    console.error("[donations] couldn't read payments:", result.error);
    return;
  }

  // Settled first, and then left out below: an order's payment is a sale,
  // never counted under Sales twice.
  const orderPayments = await settleOrderPayments(client, result.data).catch((error: unknown) => {
    console.error("[donations] couldn't settle partner orders", error);
    return new Set(orderPaymentsWithIds(result.data.map((payment) => payment.paymentId)).keys());
  });
  // Shop orders, likewise: settled here, and left off the list below.
  const shopPayments = await settleShopPayments(client, result.data).catch((error: unknown) => {
    console.error("[sales] couldn't settle shop orders", error);
    return new Set(shopPaymentsWithIds(result.data.map((payment) => payment.paymentId)).keys());
  });
  // Tickets and entry sold through a pay link, likewise, unless the link was
  // made to count as a donation.
  const sales = settlePayLinkPayments(client, result.data);
  // And entry fees, settled with their registration.
  const entries = settleRegistrationPayments(client, result.data);
  // Votes bought are marked paid but left on the Sales list: a paid vote is a sale.
  try {
    settleVotePayments(client, result.data);
  } catch (error) {
    console.error("[sales] couldn't settle bought votes", error);
  }

  for (const config of watching) {
    const firstSync = config.donationSyncedAt === null;
    let backfilled = 0;

    for (const payment of result.data) {
      if (
        orderPayments.has(payment.paymentId) ||
        shopPayments.has(payment.paymentId) ||
        sales.has(payment.paymentId) ||
        entries.has(payment.paymentId)
      ) {
        continue;
      }
      const flagged =
        isRealSuccess(payment.status, payment.mode) &&
        payment.amount >= config.donationThreshold;

      const recorded = store.recordDonation({
        guildId: config.guildId,
        paymentId: payment.paymentId,
        amount: payment.amount,
        description: payment.description,
        payerRouting: payment.payerRouting,
        payerName: payment.payerName,
        status: payment.status,
        mode: payment.mode,
        paidAt: payment.paidAt,
        flagged,
      });

      // Already known — nothing to announce.
      if (!recorded) continue;

      // Backfill on first run: remember it, but don't announce it individually.
      if (firstSync) {
        backfilled += 1;
        continue;
      }

      if (!isRealSuccess(payment.status, payment.mode)) continue;
      if (!flagged && config.donationPostAll !== 1) continue;

      await announceDonation(client, recorded, config);
    }

    if (firstSync) {
      // Marked before announcing, so a failure to post can't leave the guild
      // stuck backfilling — and therefore silently eating real payments.
      store.updateConfig(config.guildId, { donationSyncedAt: Date.now() });

      console.log(
        `[donations] first sync for guild ${config.guildId}: ${backfilled} historical payment(s) recorded without announcing`,
      );
      await announceFirstSync(client, config, backfilled);
    }
  }
}

/**
 * Posts one summary when watching starts.
 *
 * The alternative — announcing nothing at all — is indistinguishable from the
 * feature being broken, and anyone who paid just before switching this on
 * would be left wondering why their money vanished into silence.
 */
async function announceFirstSync(
  client: Client,
  config: GuildConfig,
  backfilled: number,
): Promise<void> {
  if (!config.donationChannelId) return;

  const total = store.getDonationTotal(config.guildId, null);

  const embed = new EmbedBuilder()
    .setTitle("👀 Watching for payments")
    .setColor(NORMAL_COLOUR)
    .setDescription(
      [
        backfilled === 0
          ? "There were no payments on the account yet, so there's nothing to catch up on."
          : `**${backfilled}** payment${backfilled === 1 ? "" : "s"} ${backfilled === 1 ? "was" : "were"} already on the account, totalling **${formatMoney(total)}**. They've been recorded but not posted individually. See \`/treasury donations\`.`,
        "",
        `From now on, anything at or above **${formatMoney(config.donationThreshold)}** gets posted here for review${config.donationPostAll === 1 ? ", and every smaller payment is posted too" : ""}.`,
        "",
        "*Only payments made through a payment link are visible. Money sent straight to the routing number can't be seen by the bank's API. Use `/treasury payment-link` to take a trackable payment.*",
      ].join("\n"),
    );

  try {
    const channel = await client.channels.fetch(config.donationChannelId);
    if (!channel) return;

    if (channel.type === ChannelType.GuildForum) {
      await (channel as ForumChannel).threads.create({
        name: "Payment watching started",
        message: { embeds: [embed] },
        reason: "Payment watcher first sync",
      });
    } else if (channel.isTextBased() && !channel.isDMBased()) {
      await (channel as GuildTextBasedChannel).send({ embeds: [embed] });
    }
  } catch (error) {
    console.error("[donations] failed to post the first-sync summary", error);
  }
}

async function announceDonation(
  client: Client,
  donation: DonationRow,
  config: GuildConfig,
): Promise<void> {
  if (!config.donationChannelId) return;

  try {
    const channel = await client.channels.fetch(config.donationChannelId);
    if (!channel) return;

    const embed = buildDonationEmbed(donation);
    const components = buildReviewRow(donation);
    const ping =
      donation.flagged && config.donationPingRoleIds.length > 0
        ? `${config.donationPingRoleIds.map((id) => `<@&${id}>`).join(" ")}: a large payment has come in.`
        : undefined;

    if (channel.type === ChannelType.GuildForum) {
      const thread = await (channel as ForumChannel).threads.create({
        name: sanitiseThreadName(
          `${formatMoney(donation.amount)} — ${donation.payerName ?? "Unknown payer"}`,
          `Payment ${donation.paymentId.slice(0, 8)}`,
        ),
        message: {
          content: ping,
          embeds: [embed],
          components,
          allowedMentions: { roles: config.donationPingRoleIds, users: [] },
        },
        reason: "Incoming payment",
      });

      const starter = await thread.fetchStarterMessage().catch(() => null);
      store.updateDonation(donation.id, {
        channelId: thread.id,
        messageId: starter?.id ?? null,
      });
    } else if (channel.isTextBased() && !channel.isDMBased()) {
      const message = await (channel as GuildTextBasedChannel).send({
        content: ping,
        embeds: [embed],
        components,
        allowedMentions: { roles: config.donationPingRoleIds, users: [] },
      });

      store.updateDonation(donation.id, {
        channelId: channel.id,
        messageId: message.id,
      });
    }

    logAction(client, {
      guildId: donation.guildId,
      actorId: client.user?.id ?? "0",
      action: donation.flagged ? "donation.flagged" : "donation.received",
      summary: `${formatMoney(donation.amount)} received${donation.flagged ? " (flagged)" : ""}`,
      level: donation.flagged ? "important" : "minor",
      details: [
        { name: "Amount", value: formatMoney(donation.amount) },
        { name: "From", value: donation.payerName ?? "unknown" },
        ...(donation.description
          ? [{ name: "Reference", value: donation.description }]
          : []),
      ],
    });
  } catch (error) {
    console.error("[donations] failed to announce", error);
  }
}

/** Clears the flag on a payment once someone has looked at it. */
export async function handleDonationReview(
  interaction: ButtonInteraction,
  donationId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const donation = store.getDonation(donationId);
  if (!donation) {
    await interaction.reply({
      content: "That payment record no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(donation.guildId);
  if (!hasFeature(interaction.member, config, "treasury.manage")) {
    await interaction.reply({
      content: "Reviewing payments needs **Rates, budget and sales**, which your position doesn't open.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (donation.reviewedAt) {
    await interaction.reply({
      content: `Already reviewed by <@${donation.reviewedBy}>.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
    return;
  }

  const updated = store.updateDonation(donation.id, {
    reviewedBy: interaction.user.id,
    reviewedAt: Date.now(),
  })!;

  await interaction.update({
    embeds: [buildDonationEmbed(updated)],
    components: [],
  });

  logAction(interaction.client, {
    guildId: donation.guildId,
    actorId: interaction.user.id,
    action: "donation.reviewed",
    summary: `Reviewed a ${formatMoney(donation.amount)} payment`,
    level: "important",
    details: [{ name: "From", value: donation.payerName ?? "unknown" }],
  });
}
