import { EmbedBuilder, type Client, type GuildTextBasedChannel } from "discord.js";
import * as store from "./db/store.js";
import * as changelog from "./db/changelogStore.js";
import type { ChangelogEntry } from "./db/changelogStore.js";
import { env } from "./config.js";

/**
 * What's changed, on the dashboard and in a Discord channel.
 *
 * Two kinds of entry. The bot's own release notes are written here, with each
 * update, and every server picks up the ones it hasn't seen the next time the
 * bot starts. Staff can also write their own notes on the dashboard's
 * Changelog page. Either is shown on the dashboard and posted once to the
 * changelog channel, where one is set.
 */

export interface Release {
  /** Never changes once shipped: it's how a server knows it has seen this one. */
  key: string;
  /** When it shipped, UTC. */
  at: string;
  title: string;
  /** Discord markdown, shown as-is on the dashboard and in the post. */
  body: string;
  /**
   * When its wording is corrected, take the old post down and post it again
   * rather than editing it in place, so the channel sees the new wording as
   * news. Harmless to leave on: it only acts while the wording differs.
   */
  repost?: boolean;
}

/** Newest first. Add to the top with every update worth telling staff about. */
export const RELEASES: Release[] = [
  {
    key: "2026-12-06-harmony-hills",
    at: "2026-12-06T12:00:00Z",
    title: "Welcome to Harmony Hills",
    body: [
      "The **Harmony Hills Farmers Market** system is up: applications, personnel files, shifts and payroll, farm jobs, mail and the website, all in one place.",
      "- **Applications** open with a button on the panel and run in a private thread, one question at a time. Owner and Co-Owner are appointed; General Manager, Human Resources, Store Clerk and Part Time Clerk are hired.",
      "- **Shifts, meetings and market events** carry sign-ups, reminders and attendance, and attendance is what payroll pays on.",
      "- **Sales** watches the bank for payments as they come in, and **Wholesale orders** takes bulk orders from business customers on the website.",
      "- **The website** starts with Home, About, Our produce, Visit us, Positions, What's on, FAQ and News, ready to be written in the editor.",
    ].join("\n"),
  },
];

/** A post this long is cut short, with the rest on the dashboard. */
const MAX_BODY = 3800;

/** How many times a post is tried before it's given up on. */
const MAX_ATTEMPTS = 5;

/** A backlog longer than this posts only its newest; the rest stay on the dashboard. */
const MAX_BACKLOG = 3;

export function buildChangelogEmbed(entry: ChangelogEntry, authorName: string | null): EmbedBuilder {
  const body =
    entry.body.length > MAX_BODY ? `${entry.body.slice(0, MAX_BODY).trimEnd()}…` : entry.body;
  const embed = new EmbedBuilder()
    .setTitle(entry.title)
    .setDescription(body || null)
    .setColor(0xc84e06)
    .setTimestamp(entry.createdAt)
    .setFooter({
      text: entry.releaseKey ? "Changelog · bot update" : `Changelog${authorName ? ` · ${authorName}` : ""}`,
    });
  if (env.web) embed.setURL(`${env.web.publicUrl}/changelog`);
  return embed;
}

/**
 * Adds any release this server hasn't got yet.
 *
 * The first time a server sees releases at all, only the newest is posted:
 * the history is there to read on the dashboard, and a channel that fills
 * with a backlog the moment the bot updates is a bad surprise.
 */
export function seedReleases(guildId: string): void {
  const have = changelog.releaseKeys(guildId);
  const firstTime = have.size === 0;
  const newest = RELEASES[0]?.key;
  for (const release of [...RELEASES].reverse()) {
    if (have.has(release.key)) continue;
    changelog.addEntry({
      guildId,
      releaseKey: release.key,
      title: release.title,
      body: release.body,
      authorId: null,
      createdAt: Date.parse(release.at),
      postState: firstTime && release.key !== newest ? "skipped" : "pending",
    });
  }
}

/**
 * One posting run at a time per server.
 *
 * A note written on the dashboard posts straight away, and the minute sweep
 * posts whatever is waiting. Run side by side, both would read the same entry
 * as pending and post it twice; queued, the second finds it already posted.
 */
const queues = new Map<string, Promise<void>>();

/** Posts whatever is waiting, if a changelog channel is set. */
export function postPending(client: Client, guildId: string): Promise<void> {
  return queued(guildId, () => postNow(client, guildId));
}

function queued(guildId: string, work: () => Promise<void>): Promise<void> {
  const run = (queues.get(guildId) ?? Promise.resolve())
    .catch(() => undefined)
    .then(work);
  queues.set(guildId, run);
  void run
    .catch(() => undefined)
    .finally(() => {
      if (queues.get(guildId) === run) queues.delete(guildId);
    });
  return run;
}

async function postNow(client: Client, guildId: string): Promise<void> {
  const config = store.getConfig(guildId);
  if (!config.changelogChannelId) return;

  let pending = changelog.pendingEntries(guildId);
  if (pending.length === 0) return;
  if (pending.length > MAX_BACKLOG) {
    changelog.markSkipped(pending.slice(0, -MAX_BACKLOG).map((entry) => entry.id));
    pending = pending.slice(-MAX_BACKLOG);
  }

  const channel = await client.channels.fetch(config.changelogChannelId).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    for (const entry of pending) changelog.markAttempt(entry.id, entry.attempts + 1 >= MAX_ATTEMPTS);
    return;
  }

  for (const entry of pending) {
    try {
      const author = entry.authorId
        ? await client.users.fetch(entry.authorId).then((user) => user.username).catch(() => null)
        : null;
      const message = await (channel as GuildTextBasedChannel).send({
        embeds: [buildChangelogEmbed(entry, author)],
        allowedMentions: { parse: [] },
      });
      changelog.markPosted(entry.id, channel.id, message.id);
    } catch (error) {
      console.error("[changelog] couldn't post an entry", error);
      changelog.markAttempt(entry.id, entry.attempts + 1 >= MAX_ATTEMPTS);
    }
  }
}

/**
 * Releases whose notes were corrected after they shipped.
 *
 * The key stays the same, so it isn't a new release: the wording on the
 * dashboard is brought up to date, and so is the post it already made, edited
 * in place. A release marked `repost` instead has its old post taken down and
 * goes back in the queue, to be posted afresh with the new wording. A post that has gone, or a channel the bot
 * can no longer see, leaves nothing to edit. An edit that fails is tried
 * again on the next sweep.
 */
async function syncCorrections(client: Client, guildId: string): Promise<void> {
  for (const release of RELEASES) {
    const entry = changelog.entryForRelease(guildId, release.key);
    if (!entry || (entry.title === release.title && entry.body === release.body)) continue;

    if (release.repost) {
      // Deleted by id, which needs no Read Message History. One already gone,
      // or out of reach, is no reason not to post the new wording.
      if (entry.postState === "posted" && entry.channelId && entry.messageId) {
        const channel = await client.channels.fetch(entry.channelId).catch(() => null);
        if (channel && channel.isTextBased() && !channel.isDMBased()) {
          await channel.messages.delete(entry.messageId).catch(() => undefined);
        }
      }
      changelog.requeueWithText(entry.id, release.title, release.body);
      continue;
    }

    if (entry.postState === "posted" && entry.channelId && entry.messageId) {
      const channel = await client.channels.fetch(entry.channelId).catch(() => null);
      const message =
        channel && channel.isTextBased() ? await channel.messages.fetch(entry.messageId).catch(() => null) : null;
      if (message) {
        try {
          await message.edit({
            embeds: [buildChangelogEmbed({ ...entry, title: release.title, body: release.body }, null)],
            allowedMentions: { parse: [] },
          });
        } catch (error) {
          console.error("[changelog] couldn't edit a corrected release's post", error);
          continue;
        }
      }
    }
    changelog.updateText(entry.id, release.title, release.body);
  }
}

/** Every server the bot is in: new releases in, corrections made, anything waiting out. */
export async function sweepChangelog(client: Client): Promise<void> {
  for (const guildId of client.guilds.cache.keys()) {
    seedReleases(guildId);
    await queued(guildId, () => syncCorrections(client, guildId));
    await postPending(client, guildId);
  }
}
