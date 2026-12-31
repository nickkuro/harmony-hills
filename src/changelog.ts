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
    key: "2026-12-31-in-season",
    at: "2026-12-31T12:00:00Z",
    title: "What's in season, filled from the shop",
    body: [
      "The Our produce page now fills itself from the shop.",
      "- On the dashboard, each shop item can be marked with the seasons it's in (none for all year), and kept off the page if you like.",
      "- The website's new **In season** section shows boxes, each tied to a shop category, with a few of its items picked at random from what's in season right now.",
      "- Set each box's title, icon, category and how many it shows in the page editor; prices and an Order button to the shop are optional.",
      "- The placeholder cards on Our produce have been swapped for it.",
    ].join("\n"),
  },
  {
    key: "2026-12-30-mail-website-staff",
    at: "2026-12-30T22:00:00Z",
    title: "Mail sent from the website now finds its way",
    body: [
      "If you're on staff and wrote mail from the website, it may have gone from a separate website mailbox rather than your staff one, so replies seemed to vanish.",
      "- Link your GTA:World account to your Discord one (on the website: your name, then **Discord account**). The website then sends you straight to your staff mail.",
      "- Anything you sent or received in that website mailbox moves into your staff mailbox automatically once you've linked.",
      "- Until you link, the website tells you where your mail is rather than opening a second mailbox.",
    ].join("\n"),
  },
  {
    key: "2026-12-30-mail-visible",
    at: "2026-12-30T20:00:00Z",
    title: "Mail, front and centre",
    body: [
      "Mail is easier to get to on the dashboard.",
      "- It has its own place on the top menu, beside Overview, with your unread count.",
      "- An envelope in the top bar shows what's unread from any page.",
      "- The Overview now opens with **Your mail**: the newest unread messages, from your own mailbox and your teams', with buttons to open your mail or write a new message.",
    ].join("\n"),
  },
  {
    key: "2026-12-30-mail-groups",
    at: "2026-12-30T18:00:00Z",
    title: "Distribution groups in Mail",
    body: [
      "Mail can now go to a whole group at once, like **allstaff@** or **managers@**.",
      "- A message to a group lands in the Inbox of everybody in the positions it's set up for.",
      "- Only the positions chosen can send to it (the board always can), so announcements stay announcements.",
      "- Config sets them up under **Mail → Setup → Distribution groups**.",
    ].join("\n"),
  },
  {
    key: "2026-12-30-mail-redesign",
    at: "2026-12-30T16:00:00Z",
    title: "A fresh look for Mail",
    body: [
      "Mail has been tidied up and is easier to find your way around.",
      "- Search and **New message** sit across the top.",
      "- Your folders and every team inbox you can open are down the side, each with its unread count.",
      "- **Conversations** keeps a back-and-forth together as one row, with how many messages it holds. **Messages** shows them one by one.",
      "- Mail is grouped by Today, Yesterday, This week and so on, 20 to a page, with quick buttons to mark read or unread, archive or delete what you tick.",
    ].join("\n"),
  },
  {
    key: "2026-12-30-formatting-toolbar",
    at: "2026-12-30T14:00:00Z",
    title: "A formatting toolbar",
    body: [
      "Text boxes that take formatting now have buttons for it: bold, italic, underline, strikethrough, headings, lists, quotes, links, code and small print.",
      "- Select some words and press a button; press it again to take it off. Ctrl+B, I, U and K work too.",
      "- **Preview** shows exactly how it will look before you save or send.",
      "- It's on mail, application replies, shift and event descriptions, policies, news, the website editor and more.",
      "- Numbered lists now show as numbered lists on the website and dashboard, as they do in Discord.",
    ].join("\n"),
  },
  {
    key: "2026-12-30-mail-several",
    at: "2026-12-30T12:00:00Z",
    title: "Mail to several people at once",
    body: [
      "Choosing who a letter goes to is easier now, however many there are.",
      "- To and Cc turn each person into a tag. Type a name and pick from the suggestions, as many as you need, and take anybody off with the ×.",
      "- **Reply all** keeps everybody in the conversation, with Cc still on Cc.",
      "- Works the same on the dashboard and in your mail on the website.",
    ].join("\n"),
  },
  {
    key: "2026-12-29-were-open",
    at: "2026-12-29T23:00:00Z",
    title: "Buttons to say we're open",
    body: [
      "Supervisors and up can now say the market has opened, in one press.",
      "- **On the dashboard**, a button on the Overview pings the staff that we're open, so they come in.",
      "- **In Discord**, a *We're open* button posts the public notice in its channel.",
      "- Each is held back for a while after it goes, so it's only sent once. Set it all up under **Scheduling → We're open**, and tick **Say we're open** for the positions that should have it.",
    ].join("\n"),
  },
  {
    key: "2026-12-29-many-categories",
    at: "2026-12-29T22:00:00Z",
    title: "Products in more than one category",
    body: [
      "A product can now be in as many categories as suit it: apples under Fruit and Seasonal, say.",
      "- Tick its categories on the item's form in either catalogue.",
      "- On the website it shows under each of them, with one place to say how many, so it can't be ordered twice by accident.",
      "- There's no longer a limit on how many categories there can be.",
    ].join("\n"),
  },
  {
    key: "2026-12-29-no-exempt-track",
    at: "2026-12-29T21:00:00Z",
    title: "One track: every position is paid",
    body: [
      "The Exempt track is gone. Owner and Co-Owner are paid positions now, from the pay scale like everybody else.",
      "- Nobody can apply for them: board positions are left off the panel, the website and the position question, and filled by putting somebody in them by hand.",
      "- The panel has just the one section, and `/appconfig`, `/application` and the dashboard no longer offer Exempt. `/personnel track` is gone too.",
      "- Give Owner and Co-Owner a rate on the pay scale, or payroll will flag them as having none.",
    ].join("\n"),
  },
  {
    key: "2026-12-29-product-categories",
    at: "2026-12-29T20:00:00Z",
    title: "Product categories",
    body: [
      "Products can now be filed under categories, such as Fruit, Vegetables and Bakery.",
      "- Set the categories up under **Orders → Product categories**: one list for the shop and the wholesale catalogue.",
      "- Pick each item's category on its form in either catalogue.",
      "- The shop on the website shows items under their headings, with links to jump to each, and the wholesale portal does the same.",
    ].join("\n"),
  },
  {
    key: "2026-12-29-sales-bonus",
    at: "2026-12-29T18:00:00Z",
    title: "A sales bonus for whoever runs an opening",
    body: [
      "A position can now earn a share of each opening's takings: set it on the pay scale (General Manager, 30%, say).",
      "- The bot reads the bank balance when an opening starts and ends, and asks for the till to be counted when it's over.",
      "- Whoever closes up enters what the till took with a screenshot of it, on the opening's page under **Treasury → Sales bonus**.",
      "- Whoever of that position worked the opening gets their share of the count, split if two worked it, on that week's payroll as its own line.",
      "- Payroll can now run itself each week too: drafted for somebody to pay, or sent straight through Fleeca.",
    ].join("\n"),
  },
  {
    key: "2026-12-29-venue-requests",
    at: "2026-12-29T12:00:00Z",
    title: "Book the venue",
    body: [
      "People can now ask to hold their own event at our venue, on the website under **Book the venue**.",
      "- They pick a day and time, how long, how many guests and what they'll need, signed in with GTA:World, and follow their request there.",
      "- Staff answer on the dashboard under **Scheduling → Venue requests**: looking into it, approved or declined, with a reply and a hire fee. A request that clashes with a booking already approved says so.",
      "- Approving one can put it straight on the events calendar.",
      "- Set the venue's name, capacity and how far ahead people can ask on the same page. New requests are posted to the events channel.",
    ].join("\n"),
  },
  {
    key: "2026-12-28-no-volunteers",
    at: "2026-12-28T20:00:00Z",
    title: "Two tracks: Paid and Exempt",
    body: [
      "The volunteer track is gone. Applications, the panel, `/appconfig`, `/application`, `/personnel` and the website now offer **Paid** and **Exempt** only.",
      "- Its settings (ping and acceptance roles, panel wording, minimum age, hiding it) are gone from Settings and `/appconfig`.",
      "- The website has no volunteering card or Paid/Volunteer filter.",
      "- Its old settings are dropped from the database the first time the bot starts on this version.",
      "- Anybody somehow still on the volunteer track counts as paid.",
    ].join("\n"),
  },
  {
    key: "2026-12-28-order-portals",
    at: "2026-12-28T18:00:00Z",
    title: "Order online, and every business its own portal",
    body: [
      "**The shop**",
      "- Anybody can order from the market on the website: **Order online**, at the top of every page. Collect at the stalls or have it delivered.",
      "- Staff confirm each order on **Orders → Shop orders**, which sends the customer a pay link for the total. It's marked paid when the bank says so.",
      "- The shop has its own catalogue and settings, apart from wholesale: what's on it, delivery and its fee, and when to collect.",
      "",
      "**Wholesale portal**",
      "- Each business gets its own portal: its logo, a welcome line and an accent colour, set under **Their portal** on the business.",
      "- Their own prices for any item, under **Their prices**.",
      "- Their usual delivery details are filled in on every order, and **Order this again** refills any past order.",
      "- **Can't find it? Ask us**: a business can ask for something we don't carry. Answer it under **Orders → Wholesale orders → Requests**, or make it an order at your price.",
    ].join("\n"),
  },
  {
    key: "2026-12-28-market-update",
    at: "2026-12-28T12:00:00Z",
    title: "Contests, refunds and a monthly report",
    body: [
      "**Registrations for any event**",
      "- Each asks its own questions, and can be free or paid, take several entries each, and pick winners by a staff pick or a public vote, at a time set up front.",
      "- Votes can cost money, entries can be checked before they go up, and openings and results are announced in Discord. Entries export to a spreadsheet.",
      "",
      "**Money**",
      "- **Treasury → Refunds**: money owed back is noted by the bot, and sent through Fleeca, marked refunded by hand, or kept with a reason.",
      "- **Treasury → Monthly report**: what came in and from where, what went out, and the year so far.",
      "- Every event gets a **wrap-up**: who worked it, what it took in, who won, and sentences for a news post.",
      "",
      "**The dashboard**",
      "- **Search** finds people, applications, entries, incidents, policies and your mail. **Who can do what** lists every permission and who holds it.",
      "- Applications open as cards, with private **case notes**. Activity checks are sent from the Activity page.",
      "- Applications can be **closed on a schedule**, for holidays and the like.",
      "- What the website says about each position is written on the dashboard, and each can have a photo.",
      "- The bot tidies away Discord's \"started a thread\" notices.",
    ].join("\n"),
  },
  {
    key: "2026-12-06-harmony-hills",
    at: "2026-12-06T12:00:00Z",
    title: "Welcome to Harmony Hills",
    body: [
      "The **Harmony Hills Farmers Market** system is up: applications, personnel files, shifts and payroll, mail and the website, all in one place.",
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
