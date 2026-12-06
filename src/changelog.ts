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
    key: "2026-12-05-time-converter",
    at: "2026-12-05T22:30:00Z",
    title: "Convert a time with /time",
    body: [
      "**/time** now converts times, both ways.",
      "- `time:7pm` turns your time into UTC. `from:UTC → my time` turns a UTC time, like a shift's, into yours. A day works too: `tomorrow 8am`, `06/DEC 7pm`.",
      "- `now:True` shows your time right now beside UTC.",
      "- Tell it where you are once with `timezone:` (EST, GMT+1, Europe/London) and it remembers. Staff who gave a timezone when they applied don't need to.",
      "- Every answer comes with a `<t:…>` stamp to paste into a post, so everybody reads it in their own time.",
      "",
      "The dashboard's **Time** page has the same converter under its clocks, with a **Use my current time** button.",
    ].join("\n"),
  },
  {
    key: "2026-11-04-mail",
    at: "2026-11-04T05:00:00Z",
    title: "Mail: in-character email, Outlook-style",
    body: [
      "**Mail** is new, under **Charity Ops**: in-character email between our staff, our teams and the people we work with. It's laid out like Outlook, with folders on the left, your messages in the middle and the open message on the right. Nothing in it is real email; it never leaves the site.",
      "- Everybody on the books has an address, like `elena.rousseau@sustainablehorizons.org`.",
      "- **Team mailboxes** such as `hr@` are shared by the positions they're set up for, and replies go out as the team.",
      "- Reply, Reply all and Forward, drafts, flags, your own folders, search, and High importance. Deleted Items empties itself after 30 days.",
      "- New mail sends you a short DM: who it's from and the subject, never what it says. Switch it off, or add a signature, in **Mailbox settings**.",
      "",
      "**On the website**, everybody else gets mail too. Sign in with GTA:World and pick **Mail** from your account menu to write to our staff and teams. Partners and agency members on file have a mailbox waiting, so we can write to them first.",
    ].join("\n"),
  },
  {
    key: "2026-11-04-records-desk",
    at: "2026-11-04T04:00:00Z",
    title: "The Records Desk, and Charity Ops on the menu",
    body: [
      "**The Records Desk** is the official record of changes across our staff. Every promotion, demotion, reassignment, suspension, reinstatement, separation, termination and retirement gets a dated, numbered notice, set out like a letter and signed by whoever issued it. Appointments to Exempt and board-filled positions get one too.",
      "- Notices file themselves within a minute of the change, and the desk starts with everything already in our personnel history.",
      "- Everybody can read it. Filter it by kind, or search it. Your own notices are also listed on **Your employment**.",
      "- Staff who can edit personnel can **+ Add entry** by hand, or hide a notice filed in error.",
      "- Leave of any kind, and hires to ordinary positions, stay off it.",
      "- With thanks to **ThePlod**, whose work inspired it.",
      "**Charity Ops** replaces Your employment on the menu, and holds **Your employment** and the **Records Desk**.",
      "",
      "**Agencies has moved to Partners.** Its settings moved with it, out of Settings and into a **Setup** tab on the Agencies page.",
    ].join("\n"),
  },
  {
    key: "2026-11-02-agencies-and-details",
    at: "2026-11-02T21:00:00Z",
    title: "Agency members on file, and new staff fill in their own details",
    body: [
      "**Partner agencies on file.** **Personnel → Agencies** keeps people from agencies like SANFIRE on file: just their agency, Discord and character's name. They're unpaid, with no access, and kept off our roster and payroll.",
      "- They sign up to shifts as their agency, and the page counts what each agency turns up for: turn-ups, hours, people, events and no-shows, over 30 days, 90 days, a year or all time.",
      "- Putting somebody on file can give them the agency's Discord role.",
      "**Adding somebody by hand** can now leave their details to them: tick **Ask them to fill in their own details** and the bot DMs them a form. They can change it later under **Your account** on the dashboard. Any file can send the form again.",
    ].join("\n"),
  },
  {
    key: "2026-11-02-clear-farm-jobs",
    at: "2026-11-02T18:00:00Z",
    title: "Clear away farm jobs nobody took",
    body: [
      "Old farm jobs nobody picked up can now be cleared in one go: **Clear jobs nobody took** on the dashboard's **Farm jobs** page.",
      "- Pick how old: 6 hours, a day, 3 days or a week. Their posts come down from the jobs channel.",
      "- Jobs somebody has taken are left alone. Cleared ones stay in the history, marked cleared.",
    ].join("\n"),
  },
  {
    key: "2026-11-02-site-look",
    at: "2026-11-02T12:00:00Z",
    title: "A new look for the website",
    body: [
      "The public website has a fresh look in our own teal and gold: a dark night sky with a few stars, glass panels, bigger numbers, and glowing buttons.",
      "- Dark is now the website's default. Visitors who prefer it can still pick **Light** in the footer.",
      "- With thanks to **ThePlod**, whose work inspired it.",
    ].join("\n"),
    repost: true,
  },
  {
    key: "2026-11-01-top-menu",
    at: "2026-11-01T17:00:00Z",
    title: "A new menu across the top",
    body: [
      "The sidebar is gone. The dashboard's menu now runs **across the top**: Overview, Your employment, then **Personnel**, **Scheduling**, **Treasury**, **Partners** and **Administration**.",
      "- Each section opens a panel of its pages, with their icons. Point at it to open it, or click.",
      "- **The section you're in sits right under the menu**, with every page in it, so moving around a section is one click.",
      "- Light or dark is now in the menu under your name. On a phone the menu folds away behind a **☰ Menu** bar, its sections two to a row.",
    ].join("\n"),
  },
  {
    key: "2026-10-29-application-archive",
    at: "2026-10-29T02:00:00Z",
    title: "Older decided applications move to an Archived tab",
    body: [
      "The **Applications** page now has **Current** and **Archived** tabs. Applications marked **Accepted**, **Denied** or **Withdrawn** move to Archived 30 days after they were marked, so the queue keeps to what's live.",
      "- Nothing about them changes: they open as before, and anybody accepted is still on the roster. The archive has the same filters.",
      "- The **Discipline** page's tabs now look the same.",
    ].join("\n"),
  },
  {
    key: "2026-10-28-delete-and-archive",
    at: "2026-10-29T00:00:00Z",
    title: "Delete incident reports and conduct records, and an archive for discipline",
    body: [
      "**Incident reports can be deleted** from their page on the dashboard, with their Discord post and evidence thread if you like.",
      "**Conduct records can be deleted** too, whenever you need, from the Discipline page or a personnel file. Records filed from now on take their post in the disciplinary channel with them.",
      "- The **Discipline** page now has **Current** and **Archived** tabs. Records move to Archived 30 days after they're filed, or later if they're still running.",
      "- Both need a new permission, **Delete incident reports** or **Delete conduct records**, ticked on the Positions page. A page asks before anything goes, and the audit log keeps a line saying who deleted what.",
    ].join("\n"),
  },
  {
    key: "2026-10-28-website-times",
    at: "2026-10-28T23:00:00Z",
    title: "The website shows times the dashboard's way",
    body: [
      "Times on the public website, from events to applications and race entries, now read like the dashboard's: **UTC first**, with the reader's own after it in (( )).",
      "- Signed in, **Times** is in the menu under the character's name. It's the same choice as the dashboard's, so 24-hour on one is 24-hour on the other for that character.",
    ].join("\n"),
  },
  {
    key: "2026-10-28-dashboard-times",
    at: "2026-10-28T21:00:00Z",
    title: "Dashboard times in UTC, with yours in (( ))",
    body: [
      "Times on the dashboard now show **UTC, the server's time**, with your own after them in OOC brackets: `5:29 PM UTC (( 12:29 PM your time ))`. They used to show only your own, unlabelled.",
      "- **Times** in the menu under your name, top right, picks **12-hour** or **24-hour**, and whether your own time shows. The clock in the top bar follows it.",
      "- It's saved per character, so each character you act as can have its own.",
    ].join("\n"),
  },
  {
    key: "2026-10-28-event-arrivals",
    at: "2026-10-28T18:00:00Z",
    title: "Workers and public arrive at different times, and 12-hour times",
    body: [
      "**Events can have a public arrival.** Where workers come first to set up, give the public their own time: `public-arrival:` on `/event schedule` and `/event edit`, or **Public arrive** on the dashboard, as a time (`8pm`) or how long after the workers (`1h`).",
      "- `starts:` is then when the **workers** arrive. Their post, reminders, attendance and pay run from it, and the staff post shows both times.",
      "- The public post, the website and the reminders for people who pressed **Interested** use the public's time. Moving the workers moves the public with them; a dash puts them back together.",
      "",
      "**12-hour times work everywhere you schedule:** shifts, meetings, events and interviews take `7pm`, `7:30 PM` and `12am` as well as `19:00`.",
      "- Times are still **UTC, the server's time, not your own**. Every form and command says so, and the reply after scheduling reminds you to check the time it shows.",
    ].join("\n"),
  },
  {
    key: "2026-10-26-sponsors",
    at: "2026-10-26T21:00:00Z",
    title: "Sponsors for the 5K",
    body: [
      "Businesses can now ask to **sponsor the 5K**: they give money and get a booth on the day. There's a **Sponsor the 5K** section on its page.",
      "- They apply signed in with GTA:World: the business, what they'd give, and what they'd do at their booth. Nothing is paid yet.",
      "- Answer them under **Scheduling → Registrations**, in the 5K's **Sponsors** section: approve or decline, with a note they're shown. The menu counts those waiting.",
      "- Approved, they pay on the website through a link of their own, and once the bank says it's paid their booth is confirmed and the page thanks them by name. What a sponsor gives is recorded with the donations.",
      "- Set the least a sponsor gives and how many booths there are when you change the registration.",
    ].join("\n"),
  },
  {
    key: "2026-10-26-registrations",
    at: "2026-10-26T18:00:00Z",
    title: "Sign up for the 5K, and pay online",
    body: [
      "The website has a **5K Run** page, in the menu, where anybody signed in with GTA:World can enter for **$1,000** and pay online.",
      "- Entering sends them to a Fleeca link made for their entry alone. When the bank says it's paid, the entry is marked paid and given its runner number, which they see on the page. Nobody's word is taken for it.",
      "- See who's entered, who's paid and the money taken under **Scheduling → Registrations**. Mark cash taken in person as paid by hand there too.",
      "- **Participants list**: everybody who's paid, by number, with their phone and notes, and a copy of it as text to paste into Discord. Linked from the registration, the list of them, and its event's page.",
      "- Set a number of places, tie it to an event so entries close when it starts, or close it by hand.",
      "- The page's words are placeholders: change them in the site editor. Any page can take a sign-up with a **Registration form** section, so the next race or gala works the same way.",
    ].join("\n"),
  },
  {
    key: "2026-10-22-attendance-table",
    at: "2026-10-22T20:00:00Z",
    title: "Attendance for everybody at once, on the dashboard",
    body: [
      "**Record attendance** on a shift, meeting or event's dashboard page is now a table, rather than one person at a time.",
      "- A row for everybody who signed up, and anybody already recorded, with their Discord ID under their name. Each starts as what's on file, or **Present** for anybody who said they're coming: change the ones that went differently and save once.",
      "- **Set everyone to** sets every row in one click. Credited minutes can be changed per person; blank is the full length.",
      "- Paste the IDs or mentions of anybody who turned up without signing up, and tick **Mark it concluded** to close it out in the same go.",
      "- **Not recorded** takes somebody's record off, for anyone marked by mistake.",
    ].join("\n"),
  },
  {
    key: "2026-10-22-pantry-refills",
    at: "2026-10-22T18:00:00Z",
    title: "Pantry refills, asked for on the portal",
    body: [
      "Pantry partners can now ask for their pantry to be refilled from the website's portal: how full it is, what's running out, and anything else we should know.",
      "- Whoever registered the pantry on the website can ask, and so can anybody whose GTA:World account is linked to the Discord account that registered it. For one added by hand, pick a **Portal partner** on its dashboard page, and anybody who orders for that partner can ask too.",
      "- A host who doesn't order from us gets a **Pantry refills** page and menu link of their own. A partner who also hosts a pantry finds it under their orders.",
      "- Each request is posted to the pantry channel and listed under **Refills to do** on **Pantry partners**. Open it to mark it **On its way** or **Refilled** and write them a note, which they see on the portal, and by DM where they have Discord linked.",
      "- One at a time per pantry. They can take it back until it's planned.",
    ].join("\n"),
  },
  {
    key: "2026-10-22-facebrowser",
    at: "2026-10-22T12:00:00Z",
    title: "Facebrowser, from the dashboard",
    body: [
      "Our Facebrowser page can now be run from the dashboard: **Administration → Facebrowser**.",
      "- Post as the page: words, up to 10 photos, or both. See its posts with their likes and comments, edit or delete them, and comment as the page.",
      "- Share the website's news there: a published article has **Share on Facebrowser**, and publishing one can share it in the same go, with its headline, summary, photo and a link. Edit the article and **Update its words** to match.",
      "- It needs a Facebrowser API key, made at face.gta.world under API keys by somebody who runs the page.",
      "- Tick **Facebrowser** (under Website) on the Positions page for whoever runs it. Sharing an article is for whoever can write news.",
    ].join("\n"),
  },
  {
    key: "2026-10-21-background-check-files",
    at: "2026-10-21T22:00:00Z",
    title: "Upload the finished background check",
    body: [
      "When the LSPD send a background check back, upload it to the application: the new **Background check** section on its dashboard page.",
      "- A PDF, or screenshots of it as PNG, JPEG, WebP or GIF, up to 10 MB each. Anything else is refused.",
      "- It's kept on our own server, for staff only, and never posted to Discord. The review thread is told it's there, with a link, and the review post says it's on file.",
      "- It shows on their personnel file too, once they're hired.",
    ].join("\n"),
  },
  {
    key: "2026-10-21-pantry-providers",
    at: "2026-10-21T18:00:00Z",
    title: "Pantry providers on the website",
    body: [
      "The website now lists our food pantries, for anybody looking for one: the new **Pantry providers** page.",
      "- It isn't in the menu. Instead a **Need food?** section under the home page's hero has a **Find a food pantry** button, which shows how many are open.",
      "- It keeps itself up to date: every pantry partner marked **Partner** on the dashboard is listed as **Active**, and one moved on is taken off.",
      "- Add **where to find it** and **when it's open** under **On the website** on a pantry partner's dashboard page, so people can find it.",
      "- Both are sections in the site editor, so the wording can be changed like any other page.",
    ].join("\n"),
  },
  {
    key: "2026-10-21-criminal-history",
    at: "2026-10-21T12:00:00Z",
    title: "Background checks, ready for the LSPD portal",
    body: [
      "Criminal history requests now go through the LSPD's **Community Portal** form, so **Generate Background Check** now lays out exactly what that form asks for.",
      "- Every field is in the portal's own order and under its own labels, with the applicant's answer already in the shape the portal takes: the date of birth as it wants it, and Title, Gender and Race as the option to pick.",
      "- On the dashboard each value has a **Copy** button, and there's a button to open the portal form. In Discord each value is in its own box, so one tap copies it on a phone.",
      "- **You** are the one asking, as the employee filing it, so it's your name and your signature on the declaration. The applicant's own signature stays on their consent record.",
      "- We **aren't an authorised company** with the LSPD yet, so it says to pick **A company without an authorisation contract**, and the applicant's consent link is still needed: the portal rejects the request without it. Once we're authorised, that changes over and the consent link becomes optional.",
      "- Anything missing from their application, or anything the portal would refuse (such as an Imgur link), is flagged before you get there.",
    ].join("\n"),
  },
  {
    key: "2026-10-20-reimbursements",
    at: "2026-10-20T12:00:00Z",
    title: "Reimbursements, and quicker expenses",
    body: [
      "Spent your own money on something for us, like canned goods for a pantry run? Ask for it back.",
      "- Ask with `/employment reimburse amount: for:`, or in the new **Reimbursements** section of your Your employment page. Add a receipt link and the category if you like.",
      "- Requests wait under **Treasury → Reimbursements**. Whoever has **Rates, budget and donations** approves or denies them (a denial needs a reason); whoever can **Run payroll and send money** pays them, through Fleeca to the routing number on your file, or marks them paid by hand.",
      "- Paying records it on the **Budget** automatically, under its category. You're told by DM at each step, and nobody handles their own.",
      "- Money going out is quicker to write down too: `/treasury expense amount: category: for:` in Discord, with categories suggested as you type. Supplies, Travel, Personnel and Fringe benefits are now among the suggested categories.",
    ].join("\n"),
  },
  {
    key: "2026-10-19-news",
    at: "2026-10-19T12:00:00Z",
    title: "News on the website",
    body: [
      "Write news for the public website from the dashboard: **Administration → News**.",
      "- Each article has a headline, a summary, the article itself (Discord-style formatting works), an optional photo from the website's photos, and a byline.",
      "- It saves as a draft first; **Publish** puts it on the website's new **News** page and at its own address. You can preview a draft, take an article down, or delete it.",
      "- The site editor has a **News** section too, to show the latest few on any page, like the home page.",
      "- Tick **Write news** (under Website) on the Positions page for whoever writes them. It doesn't open the site editor.",
    ].join("\n"),
  },
  {
    key: "2026-10-17-payment-links",
    at: "2026-10-17T18:00:00Z",
    title: "Payment links",
    body: [
      "Put a payment address on a poster or post it in-game, and whoever opens it goes straight to the bank to pay a set amount: a ticket, an entry fee, or a set donation.",
      "- Make them on the dashboard under **Treasury → Payment links**. Give each a name, which is the end of its address (`/pay/summer-gala`), and an amount. Names are lowercase letters, numbers and hyphens, and no two links can share one.",
      "- Every visit gets a fresh payment page from Fleeca, so one address does for everybody. Nobody has to sign in.",
      "- Tie one to an event and it's listed on the event's page too, where you can make one for it.",
      "- What's paid through a link is a sale and stays out of the donations, unless you tick **Counts as a donation** on it.",
      "- Each link shows how many times it's been opened and how many have paid. Switch one off and it shows a \"not taking payments\" page instead.",
      "- Seeing them needs any payroll permission; making and changing them needs **Rates, budget and donations**.",
    ].join("\n"),
  },
  {
    key: "2026-10-17-pantry-partners",
    at: "2026-10-17T12:00:00Z",
    title: "Pantry partners",
    body: [
      "Businesses can now offer to host a food pantry: we deliver the food, and their staff are on hand when we do.",
      "- The website has a new **Pantry partners** page, in the navigation, with a form for their name, business name, foot traffic and manager or staff contacts. Edit its wording in the site editor.",
      "- On Discord, **Become a pantry partner** on the application panel opens a thread and asks the same questions, the way a staff application does.",
      "- Both are posted to the pantry channel (**Settings → Channels**) and listed on the dashboard under **Treasury → Pantry partners**, where you move them along and leave them a note they can see.",
      "- Tick **See pantry partners** and **Handle pantry partners** on the Positions page for whoever looks after them.",
    ].join("\n"),
  },
  {
    key: "2026-10-16-single-permissions",
    at: "2026-10-16T12:00:00Z",
    title: "Permissions, one action at a time",
    body: [
      "Each position on **Administration → Positions** now ticks exactly what it may do in each part of the dashboard, not just which parts it opens.",
      "- **Applications:** See, Work on (claim, reply, interviews, holds, background checks), Accept and deny, and Open and close hiring.",
      "- **Personnel:** See records, Edit records, Change positions, Change standing.",
      "- Shifts, meetings and events split into See, Schedule and Record attendance. Payroll splits into See, Rates/budget/donations, and Run payroll and send money. Discipline, incidents, farm jobs and partner orders split the same way.",
      "- Any one permission in an area lets somebody into it. Buttons and forms they can't use aren't shown, and the bot refuses them anyway in Discord and on the dashboard.",
      "- **Nothing changes until you change it:** every position keeps everything it opened before. `/permissions show` lists who holds each permission.",
    ].join("\n"),
  },
  {
    key: "2026-10-15-denial-reasons",
    at: "2026-10-15T18:00:00Z",
    title: "Denying an application asks why",
    body: [
      "- Picking **Denied** in Discord opens a box for the reason. On the dashboard, **Deny** has its own form under Manage, next to **Put on hold**.",
      "- `[denied]` needs the new **Reason** field in the reply box filled in, and the letter gives it. Sent without one, nothing goes out, and **Add the reason** reopens the box with your message still in it.",
      "- The applicant is told the reason, it's kept on the application's history, and website applicants see it under My applications.",
    ].join("\n"),
  },
  {
    key: "2026-10-15-blacklist",
    at: "2026-10-15T12:00:00Z",
    title: "The blacklist and the OOC ban list",
    body: [
      "**Personnel → Blacklist** keeps who can't be hired. It's the board's alone: nobody else sees it or the reasons.",
      "- **Employment blacklist:** mark a character unhireable from their personnel file (**Hiring · board only**), or add one by name. They can't apply on the website, be accepted, be added by hand or be brought back. Their player's other characters aren't affected.",
      "- **OOC ban list:** add a Discord account, and whoever plays it can't apply or be hired as any character.",
      "- Anybody else trying to accept or add them is told which list they're on and to ask the board. Lifting an entry keeps it as history.",
    ].join("\n"),
  },
  {
    key: "2026-10-14-meetings-for-positions",
    at: "2026-10-14T12:00:00Z",
    title: "Meetings for some positions only",
    body: [
      "A meeting can now be for certain positions. Tick them on the dashboard's schedule form, or use `for:` on `/meeting schedule` and `/meeting edit`.",
      "- Only people holding one of those positions (or a second job in one) and whoever posted the meeting can press its sign-up buttons.",
      "- It pings those positions' own roles instead of the usual meeting ping. To ping a different role, pick it on the form or use `ping:`.",
      "- `/meeting schedule` now saves the agenda you give it, which it had been dropping.",
    ].join("\n"),
  },
  {
    key: "2026-10-12-order-payments",
    at: "2026-10-12T20:00:00Z",
    title: "Payment links for partner orders",
    body: [
      "- Open an order and press **Generate a payment link** to charge its total through Fleeca. Partners see **Pay now** on their portal, and the order is marked **Paid** by itself once it clears.",
      "- Order payments are kept out of donations, so they never count towards anybody's giving.",
      "- **Partner orders** now shows in the website's account menu whenever any character on the account is a partner, and the portal offers to switch to them.",
      "- Characters linked or signed in before the portal existed can now be picked on the Partners tab, and a character ID nobody has signed in with is flagged.",
    ].join("\n"),
  },
  {
    key: "2026-10-12-partner-portal",
    at: "2026-10-12T16:00:00Z",
    title: "The partner portal",
    body: [
      "Long-term partners and regular locals can now place bulk orders on the website.",
      "- **Treasury → Partner orders** on the dashboard: add a partner, then the characters who order for them (anybody who has signed in to the website can be picked by name). Fill the **Catalogue** with what they can order, priced or quoted.",
      "- Those characters find **Partner orders** in their account menu on the website, order from the catalogue, and follow each order there.",
      "- New orders post to the orders channel (**Settings → Channels → Partner orders**) and the post follows the order as you accept, quote, ready and deliver it. A note you add shows on their portal.",
      "- The new **Partner orders** permission is ticked per position on the Positions page.",
    ].join("\n"),
  },
  {
    key: "2026-10-11-senior-positions",
    at: "2026-10-11T23:00:00Z",
    title: "The board handles senior positions",
    body: [
      "A position that sits on the board, is management, or opens Configuration is now **senior**, and marked so on the Positions page. Only the board can:",
      "- accept an applicant into one;",
      "- promote, demote or move anybody into or out of one;",
      "- suspend, terminate or otherwise change the standing of somebody who holds one.",
      "Human Resources still accept and move everybody else.",
    ].join("\n"),
  },
  {
    key: "2026-10-11-safety-fixes",
    at: "2026-10-11T22:00:00Z",
    title: "Safety fixes",
    body: [
      "- Nobody can change their own position or standing, or act on anybody at or above their own position, unless they're the owner or have Configuration.",
      "- Unticking a Discord role from a position now takes it off everybody who holds it.",
      "- Position names are capped at 40 characters, so `/personnel add` always works.",
      "- Fixed a few smaller issues on the website and the changelog.",
    ].join("\n"),
  },
  {
    key: "2026-10-11-changelog",
    at: "2026-10-11T20:00:00Z",
    title: "A changelog",
    body: [
      "What's changed now has a home: **Administration → Changelog** on the dashboard, and a Discord channel of your choosing.",
      "- Each update to the bot adds its own entry, posted to the channel when the bot next starts.",
      "- Anybody with Configuration can write their own notes on the Changelog page, which post the same way.",
      "- Pick the channel in **Settings → Channels → Changelog**, or `/appconfig channels changelog:`. With none set, entries show on the dashboard only.",
    ].join("\n"),
  },
  {
    key: "2026-10-11-volunteer-positions",
    at: "2026-10-11T17:00:00Z",
    title: "Volunteers hold a position",
    body: [
      "Positions can be **Paid**, **Exempt** or **Volunteer**. Every server now has a **Volunteer** position, which is what accepted volunteers were already called, so volunteers can be given permissions and Discord roles like anyone else.",
      "- Accepted volunteers, people moved onto the volunteer track and volunteers added by hand are taken on as the first volunteer position.",
      "- More can be made on the Positions page, such as a Volunteer Driver.",
    ].join("\n"),
  },
  {
    key: "2026-10-11-position-only-access",
    at: "2026-10-11T15:00:00Z",
    title: "Access is by position only",
    body: [
      "Discord roles no longer open any part of the dashboard or the commands. What somebody can use comes from the position on their personnel record (or their second job), set on the Positions page.",
      "- **Settings → Who can do what** is gone. Staff roles moved to Settings → Applications, where they only decide who sees applicants' channels.",
      "- The server owner always has everything; Manage Server does too unless **Manage Server alone opens nothing** is ticked on the Positions page.",
      "- `/permissions` keeps `show` and `strict`.",
    ].join("\n"),
  },
  {
    key: "2026-10-11-positions",
    at: "2026-10-11T12:00:00Z",
    title: "Positions are made on the dashboard",
    body: [
      "**Administration → Positions** is where every position lives: make, rename, reorder and delete them, and set what each one opens, the standing it gives and the Discord roles that come with it.",
      "- Board, management, probation terms and mass editing are now powers ticked per position, rather than tied to a title.",
      "- Applications, the website, the roster, pay and farm jobs all read the list. Renaming a position carries the new name to everyone holding it.",
      "- Discord's `position:` options suggest your positions as you type.",
    ].join("\n"),
  },
  {
    key: "2026-10-11-event-public-description",
    at: "2026-10-11T09:00:00Z",
    title: "Events have a public description",
    body: [
      "Events now have two descriptions: one for staff, and a **public description** for the website's What's on and the public announcement. Set it on the dashboard or with `public-description:` on `/event schedule` and `/event edit`.",
    ].join("\n"),
  },
  {
    key: "2026-10-04-account-menus",
    at: "2026-10-04T12:00:00Z",
    title: "Account menus",
    body: [
      "- On the website, your name in the header opens a menu: My applications, Switch character, Discord account and Sign out. Staff also get **Go to dashboard**.",
      "- On the dashboard, your name opens a menu with **Your account** and **Return to public site**.",
    ].join("\n"),
  },
  {
    key: "2026-10-02-second-jobs",
    at: "2026-10-02T12:00:00Z",
    title: "Second jobs",
    body: [
      "Somebody moved into Human Resources can keep working as a Farmhand. A personnel file can carry a second paid position: roles and access come from both, pay is the higher rate for each kind of work, and rank comes from the main position.",
      "- Tick **They'll still work as … too** when changing a position, or use the file's **Second job** section, or `/personnel second-job`.",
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
    .setColor(0x1abc9c)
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
