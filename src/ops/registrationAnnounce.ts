import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, type Client } from "discord.js";
import * as store from "../db/store.js";
import * as registrations from "../db/registrationStore.js";
import * as site from "../db/siteStore.js";
import type { Registration } from "../db/registrationStore.js";
import { readBlocks } from "../public/blocks.js";
import { env } from "../config.js";
import { formatMoney } from "../treasury.js";
import { headline, PLACE_EMOJI, PLACE_LABEL, voteState, winners } from "./registrationJudging.js";

/**
 * Contests announced in Discord, where a registration asks for it: voting
 * opening, its last day, and the results. Posted to the public events
 * channel, or the events channel where there's no public one, with a button
 * to the page that shows it. Each is posted once.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
// The market's barn orange, as on every other post.
const COLOUR = 0xc84e06;

/** The channel announcements go to, if one is set. */
export function announceChannel(guildId: string): string | null {
  const config = store.getConfig(guildId);
  return config.eventPublicChannelId ?? config.eventChannelId ?? null;
}

/** The website page showing a registration, if a page's Registration form section names it. */
export function pageFor(registration: Registration): string | null {
  if (!env.web) return null;
  const page = site
    .getSitePages(registration.guildId)
    .find((one) =>
      readBlocks(one.published).some(
        (block) => block.type === "registration" && String(block.registration ?? "").trim().toLowerCase() === registration.slug,
      ),
    );
  return page ? `${env.web.publicUrl}/${page.slug}` : null;
}

async function post(client: Client, registration: Registration, embed: EmbedBuilder, label: string): Promise<boolean> {
  const channelId = announceChannel(registration.guildId);
  if (!channelId) return false;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !("send" in channel)) return false;
  const url = pageFor(registration);
  const components = url
    ? [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setLabel(label).setURL(url).setStyle(ButtonStyle.Link))]
    : [];
  embed.setColor(COLOUR).setFooter({ text: store.getConfig(registration.guildId).organisationName });
  return channel
    .send({ embeds: [embed], components })
    .then(() => true)
    .catch(() => false);
}

const stamp = (ms: number) => `<t:${Math.floor(ms / 1000)}:f> (<t:${Math.floor(ms / 1000)}:R>)`;

function priceLine(registration: Registration): string {
  return registration.voteFee > 0
    ? `Each vote costs **${formatMoney(registration.voteFee)}**, and you can buy as many as you like.`
    : "Sign in on the website with GTA:World: one vote each.";
}

/** Voting opening, and its last day: checked every minute. */
export async function sweepRegistrationAnnouncements(client: Client): Promise<void> {
  const now = Date.now();
  for (const registration of registrations.allLiveRegistrations()) {
    if (!registration.announce || registration.judging !== "vote" || registration.resultsAt !== null) continue;
    if (!client.guilds.cache.has(registration.guildId)) continue;
    if (voteState(registration, now) !== "open") continue;

    if (registration.announcedOpenAt === null) {
      // Marked first, so a slow post can't be sent twice by the next minute's sweep.
      registrations.markAnnounced(registration.id, "open");
      await post(
        client,
        registration,
        new EmbedBuilder()
          .setTitle(`🗳️ Voting is open: ${registration.title}`)
          .setDescription(
            [priceLine(registration), registration.voteClosesAt ? `Voting closes ${stamp(registration.voteClosesAt)}.` : ""]
              .filter(Boolean)
              .join("\n"),
          ),
        "Vote on the website",
      );
      continue;
    }
    const closes = registration.voteClosesAt;
    if (
      closes !== null &&
      registration.announcedClosingAt === null &&
      closes - now <= DAY_MS &&
      closes - (registration.voteOpensAt ?? 0) > DAY_MS
    ) {
      registrations.markAnnounced(registration.id, "closing");
      await post(
        client,
        registration,
        new EmbedBuilder()
          .setTitle(`⏰ One day left to vote: ${registration.title}`)
          .setDescription([`Voting closes ${stamp(closes)}.`, priceLine(registration)].join("\n")),
        "Vote on the website",
      );
    }
  }
}

/** The results, when they're announced. */
export async function announceResultsInDiscord(client: Client, registration: Registration): Promise<boolean> {
  if (!registration.announce || registration.announcedResultsAt !== null) return false;
  registrations.markAnnounced(registration.id, "results");
  const lines = winners(registration).map((entry) => {
    const what = headline(registration, entry);
    return `${PLACE_EMOJI[entry.place!]} **${PLACE_LABEL[entry.place!]}**: ${what ? `“${what.slice(0, 120)}”, ` : ""}by ${entry.name}`;
  });
  return post(
    client,
    registration,
    new EmbedBuilder().setTitle(`🏆 The results: ${registration.title}`).setDescription(`${lines.join("\n")}\n\nThank you to everybody who took part.`.slice(0, 4000)),
    "See the results",
  );
}
