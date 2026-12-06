import { env } from "../config.js";
import {
  EmbedBuilder,
  MessageFlags,
  version as discordJsVersion,
  type ChatInputCommandInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { isStaff } from "../permissions.js";
import { BOT_AUTHOR, BOT_VERSION } from "../meta.js";
import { questionsForTrack } from "../questions.js";
import { cannedReplyList } from "../cannedReplies.js";
import { explainKinds } from "../leaves.js";
import {
  IF_SOMETHING_LOOKS_WRONG,
  RATHER_THAN_A_TRANSFER,
  WHAT_YOU_NEED,
  WORTH_KNOWING,
  howItWorks,
  largeGifts,
  opening,
} from "../donationInfo.js";
import { STATUSES, STATUS_META } from "../types.js";

/**
 * `/help` and `/about`.
 *
 * Deliberately written out of character: this explains how to drive a Discord
 * bot, not how the charity works, so roleplay voice would only get in the way.
 */

export interface HelpTopic {
  key: string;
  label: string;
  /** Gated behind holding at least one feature, matching `buildHelpEmbed`. */
  staff: boolean;
}

/**
 * Every help topic, in reading order.
 *
 * One list, three readers: the slash command's choices, the dashboard's
 * documents section, and the tests. The `staff` flag has to agree with the
 * `notForYou` guards below, and keeping the list here rather than beside the
 * command definition is what makes that checkable.
 */
export const HELP_TOPICS: HelpTopic[] = [
  { key: "applying", label: "Applying", staff: false },
  { key: "employment", label: "Your employment", staff: false },
  { key: "shifts", label: "Shifts", staff: false },
  { key: "farmjobs", label: "Farm jobs", staff: false },
  { key: "incidents", label: "Incident reports", staff: false },
  { key: "donating", label: "Donating", staff: false },
  { key: "policies", label: "Policies", staff: false },
  { key: "discipline", label: "Discipline", staff: true },
  { key: "meetings", label: "Meetings", staff: true },
  { key: "events", label: "Events", staff: true },
  { key: "staff", label: "Reviewing applications", staff: true },
  { key: "personnel", label: "Personnel records", staff: true },
  { key: "treasury", label: "Payroll", staff: true },
  { key: "donations", label: "Donations", staff: true },
  { key: "setup", label: "Setting it up", staff: true },
];

export async function handleHelpCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  const staff = isStaff(interaction.member, config);
  const topic = interaction.options.getString("topic") ?? "overview";
  const publicly = interaction.options.getBoolean("public") ?? false;

  // Only staff can put help in the channel for everyone.
  const ephemeral = !publicly || !staff;

  const embed = buildHelpEmbed(topic, staff, config.organisationName, config.donationFormLimit);

  await interaction.reply({
    embeds: [embed],
    ...(ephemeral ? { flags: MessageFlags.Ephemeral } : {}),
  });
}

/** Exported so the tests can check every topic fits Discord's embed limits. */
/** Discord refuses an embed whose description runs past this. */
const DESCRIPTION_LIMIT = 4096;

/**
 * One topic, with a guarantee that Discord will accept it.
 *
 * These topics are written by hand and grow every time a feature does, and the
 * limit is a hard one: an embed a character over is refused outright, so the
 * whole of `/help` for that topic becomes an error message. Clipping the tail
 * with a line saying where the rest is beats that by a mile — and this is the
 * only place every topic passes through, so it is the only place that needs to
 * know.
 */
export function buildHelpEmbed(
  topic: string,
  staff: boolean,
  organisation: string,
  /** Where the donation form becomes required, from the server's settings. */
  formLimit = 50_000,
): EmbedBuilder {
  return buildTopicEmbed(topic, staff, organisation, formLimit);
}

/**
 * An embed that clips a long description instead of refusing it.
 *
 * The clipping used to live in `buildHelpEmbed`, one call later, and so never
 * ran: `EmbedBuilder.setDescription` validates on the way in, so a topic a
 * character over the limit threw where it was *written* rather than where it
 * was checked, and the whole of `/help` for that topic became a stack trace.
 * Doing it here means the guard sits where the limit is actually enforced.
 */
class TopicEmbed extends EmbedBuilder {
  override setDescription(description: string | null): this {
    if (
      typeof description === "string" &&
      description.length > DESCRIPTION_LIMIT
    ) {
      const tail = "\n\n*…the rest of this one is on the dashboard, under Documents.*";
      return super.setDescription(
        `${description.slice(0, DESCRIPTION_LIMIT - tail.length)}${tail}`,
      );
    }
    return super.setDescription(description);
  }
}

function buildTopicEmbed(
  topic: string,
  staff: boolean,
  organisation: string,
  formLimit: number,
): EmbedBuilder {
  const embed = new TopicEmbed().setColor(0x1abc9c);

  switch (topic) {
    case "applying":
      return embed
        .setTitle("Applying")
        .setDescription(
          [
            "**1. Find the application panel** and press the button for the role you want.",
            "**2. A private thread opens** just for you. Only you and staff can see it.",
            `**3. Answer the questions** one at a time: ${questionsForTrack("volunteer").length} for volunteers, ${questionsForTrack("paid").length} where you pick a position. Reply as a normal message, or use the dropdown when one appears.`,
            "**4. Submit.** The last answer sends it to staff automatically. They'll reply in that same thread and by DM.",
            "**5. Keep talking.** If they write to you, just answer in your thread and it reaches whoever is handling your application. Replying to the DM works too.",
            "",
            "**If you're asked to an interview** you'll be told the time in your thread and by DM, with two buttons under it. **I'll be there** lets whoever is interviewing you know to expect you. **Ask to move it** opens a box for when you *could* make it — no explanation wanted, and far better than not turning up. You're both reminded a day and an hour beforehand.",
            "",
            "**Messaging the bot directly** works while your application is open: anything you send reaches whoever is handling it, the same as writing in your thread. Once it's decided, that inbox goes quiet again.",
            "",
            "**Changed your mind about what you wrote?** Edit the message. Whoever is handling your application is told again, with the whole of it as it now reads — so you don't have to send a second message explaining the first.",
            "",
            "**If your application is put on hold** you'll be told why, and given an **Amend my application** button. Press it, send the number of the answer you want to change, then send the new one. It's checked the same way as the first time, and staff see the correction straight away. `cancel` stops at any point.",
            "",
            "**Things worth knowing**",
            "• Your answers save as you go, so a disconnect won't lose them.",
            "• **Get help** calls somebody from Human Resources into your thread. Use it whenever a question isn't making sense — it's there for exactly that.",
            "• **Cancel Application** stops at any point, and you can start again later.",
            "• Go quiet for too long and the thread closes itself. Just start a new one.",
            "• A criminal record does **not** disqualify you. It's asked so the background check holds no surprises.",
            "• If you're accepted you'll be asked for a bank routing number for payroll. (( `/banking` in game, or <https://banking.gta.world> ))",
            "",
            ...(env.web
              ? [
                  `**Or apply on our website** (${env.web.publicUrl}/positions): sign in with GTA:World, choose which character is applying, and fill in one form — you can save it and come back. The first time, the site gives you a code to run as \`/link code:\` here, so it knows which Discord account is yours. After that it arrives here like any other application, with its own thread, and you can follow it and reply under **My applications** on the site.`,
                ]
              : []),
          ].join("\n"),
        );

    case "employment":
      return embed
        .setTitle("Your employment")
        .setDescription(
          [
            "Everything about your own record. Open to anybody we've taken on — no staff permissions needed, and none of it touches anyone else's record.",
            "",
            "`/employment view` — where you stand, what you've earned, and what's still owed",
            "`/employment leave kind:` — step back for a while, three ways",
            "`/employment return` — end it",
            "`/employment resign [reason:]` — ask management to accept your resignation",
            "`/employment reimburse amount: for:` — ask for money back you spent for us",
            "",
            "**Stepping back**",
            ...explainKinds(),
            "",
            "Whichever you pick you're asked **two reasons**: one in character, which is what goes in the announcement, and one out of character, which staff see and nobody else does. They are usually different answers, and the second is the one that actually helps somebody cover for you.",
            "",
            "**Most go through the moment you file them.** An ordinary LOA and reduced activity need nobody's permission — a month away is a fact about your life, not a favour to ask. Three things wait on a person instead: a **long-term LOA**, because a post empty that long usually has to be covered; **filing again within a month of your last one ending**, because somebody should be asking how you are rather than a database quietly recording your third disappearance; and **anything at all while you're on probation**. Either way nothing on your record changes until you get an answer, and you get one by DM.",
            "",
            "**Everybody starts on probation.** It ends by itself once you've done enough — `/employment view` says how far along you are — and you're told by DM. Time away doesn't count towards it.",
            "",
            "**Three money figures, and they mean different things.**",
            "• **Paid to date** — settled and gone out.",
            "• **Owed** — on a drafted run that hasn't been settled yet. Real, and somebody has to act on it.",
            "• **Accruing** — what this period has earned so far, before anyone drafts a run. An estimate: attendance recorded after you look will change it.",
            "",
            "**Being away stops your pay; being around less does not.** Payroll skips anyone on either leave. Reduced activity keeps you on it — pay here is per shift attended, so working half as much already earns half as much without anybody adjusting a figure.",
            "",
            "**Resigning is the one thing that waits on a person** even though nothing is wrong with it — it takes back the roles the job gave you, and that shouldn't happen on a misclick.",
            "",
            "The same things, with every payment listed, are on the dashboard — `/dashboard` for the link.",
            "",
            "**Your own details are yours to change**, on the dashboard under your name in the top corner. One half is your file with us — the name on your paperwork, the address a letter would go to, the number somebody rings when a shift changes — and changes are recorded on your record with your name against them, the same as if a manager had made them. The other half is out of character: your forum name, Discord handle and timezone, which staff use to reach you and which never appear in character.",
            "",
            "**Working here as more than one character?** `/character switch` decides which of them you're acting as, and `/character show` says who that currently is. It changes whose employment you're looking at and whose hours count, not what you're allowed to do.",
          ].join("\n"),
        );

    case "shifts": {
      // Unlike the other staff topics this one is useful to everybody —
      // members need the sign-up half — so the management half is appended
      // rather than the whole topic being withheld.
      const lines = [
        "Shifts are posted with **Coming / Maybe / Can't make it** buttons. Press one to sign up; press the same button again to withdraw.",
        "",
        "**What to expect**",
        "• Times show in *your* local timezone automatically, with no converting.",
        "• Say **Coming** or **Maybe** and you'll be reminded before it starts, by DM and in the shift channel.",
        "• If a shift is cancelled you'll get a DM telling you why.",
        "• Turning up is recorded afterwards, and the time you're credited counts towards your hours.",
        "",
        "`/shift list` — what's coming up",
        "`/shift view id:` — one shift and who's signed up",
      ];

      if (staff) {
        lines.push(
          "",
          "**Running them**",
          "`/shift create title: starts: [duration:] [description:] [location:] [channel:] [cap-exempt:]`",
          "Times are **UTC**, the server's time, not your own: `7pm` or `19:00` (today, or tomorrow if it's passed), `in 2h`, `+90m`, or `20/AUG/2026 7pm` (month first, `08/20/2026 19:00`, works too). Duration takes `90`, `1h30m` or `2h`.",
          "",
          "`/shift edit id: [title:] [starts:] [duration:] [location:] [description:] [cap-exempt:]` — changes one already posted. Anything left out stays as it is; moving the time or the place DMs everyone coming",
          "`/shift cancel id: [reason:]` — cancels and DMs everyone signed up",
          "`/shift conclude id:` — closes sign-ups and asks whoever posted it to record who turned up",
          "`/shift totals [days:] [user:]` — credited time per person",
          "",
          "**Recording attendance**",
          "**Record attendance** on the post opens a picker pre-ticked with everyone who signed up. Untick no-shows, add anyone who turned up without signing up, and submit. Selected people are marked present with the shift length credited, and anyone who signed up but isn't ticked is a no-show.",
          "",
          "`/shift attendance id: user: status:` handles what the picker can't: 🟡 Late, 🔵 Excused, or a different amount of credited time. Only **Present** and **Late** earn credited time.",
          "",
          "",
          "**Outside the pay ceiling**",
          "`cap-exempt:True` pays a shift on top of the position's ceiling instead of counting it against one — for a cover week or a harvest push. **The board alone** can set it, on creation or later with `/shift edit`, and the post says so when it is set.",
          "",
          "Set it up with `/appconfig shifts channel: reminders:` and `/appconfig role-add target:Ping for shifts`.",
        );
      }

      return embed.setTitle("Shifts").setDescription(lines.join("\n"));
    }

    case "farmjobs": {
      // Useful to everybody: the crew need the taking-it-on half. The
      // setting-up half is appended for staff rather than the whole topic
      // being withheld.
      const lines = [
        "Jobs around the farm get called out in the jobs channel as things come up. They're prompts for roleplay, not orders: take one on if you fancy it, leave it if you don't.",
        "",
        "**How they work**",
        "• Some come up at a set time, some on a cycle, and some just happen.",
        "• Most carry an **I'll take it** button. Press it and your name goes on the job.",
        "• Changed your mind? **Can't do it after all** puts it back for somebody else.",
        "• **Done** marks it seen to when you've played it out.",
        "• A job put to one person names them; the rest are open to whoever is on.",
        "• Nothing is binding. A job nobody takes just passes.",
        "",
        "**Being pinged is opt in.** Holding a job role no longer signs you up for the notifications that come with it. Press **Ping me for jobs** on any job post and you'll be pinged when one comes up; press it again to stop. The button is on every post, finished ones included, so opting out is always one click from whatever prompted it.",
      ];

      if (staff) {
        lines.push(
          "",
          "**Writing them**",
          "`/farmtask add` opens a box for the title, what needs doing, the area of the farm, where, and which positions it's put to. Write it as something somebody can act out, not as a ticket.",
          "",
          "`/farmtask edit id:` sets when it comes up:",
          "• **By chance** — `chance:20` for roughly one-in-five each hour",
          "• **Every day** — `trigger:daily at:09:00`, in UTC",
          "• **Weekly** — `trigger:weekly at:10:00 days:sat`, any days you like",
          "• **Monthly** — `trigger:monthly at:08:00 day:1`",
          "• **Every so often** — `every:360` for every six hours",
          "• **Only when called** — never on its own, just `/farmtask fire`",
          "",
          "**Time of year is a separate thing from how often.** `season:Spring` means the job only applies then, and harvest picking set to run daily stays quiet the other nine months with nobody pausing it. Several fit at once — `season:spring,summer` for pruning — and `season:custom season-from:08-20 season-until:10-31` adds an odd stretch. A range running backwards, like December to February, wraps the year end.",
          "",
          "`area:` files it under a part of the farm, which groups the list once you have a few dozen. `cooldown:` stops the same job repeating too soon, and `weight:` decides which of several chance jobs wins. `from:`, `until:` and `days:` narrow the random triggers only — a scheduled job ignores them, since its time already says when it happens.",
          "",
          "`who:` chooses between an open call and picking one person at random off the roster.",
          "",
          "`/farmtask list` · `show id:` · `fire id:` · `pause id:` · `resume id:` · `remove id:` · `history` · `refresh-posts`",
          "",
          "`refresh-posts` redraws every job still on the board, which is how a job posted before a button existed gets one.",
          "",
          "**Keeping it sane**",
          "Set the channel and the master switch with `/appconfig` or on the dashboard. There's a quiet window after each random job and a daily cap, so a full catalogue doesn't turn into a wall of pings. Jobs set for a time ignore the quiet window, because that time was somebody's decision.",
          "",
          "**Make a shift of it.** The one button on a job that isn't open to everybody — it needs the shifts permission. Some jobs want a crew and an hour set aside rather than one person with ten spare minutes, so this opens a shift form already filled in from the job, with only the time left to type. What comes out is an ordinary shift: sign-ups, reminders, attendance and pay like any other.",
          "",
          "**Setting the lot at once.** The catalogue page on the dashboard has a panel that puts every job on by chance, on only-when-called, or off. It is for turning the farm quiet for a month without switching the caller off, which would stop the jobs you call out by hand as well. Picking by chance asks for the chance and replaces whatever each job had, so it is the one to be careful with.",
          "",
          "**Positions say who a job is for, not who gets pinged.** They still narrow who a random assignment can land on, and they still show on the card, but the ping goes to the opt-in role and nothing else. Set that role under Farm jobs in the settings, or with `/appconfig role-add target:Ping for farm jobs`. Without one, jobs post with no ping at all.",
        );
      }

      return embed.setTitle("Farm jobs").setDescription(lines.join("\n"));
    }

    case "staff":
      if (!staff) return notForYou(embed);
      return embed
        .setTitle("Reviewing applications")
        .setDescription(
          [
            "Every submission opens a post in the review forum with the applicant's answers and their signed consent record.",
            "",
            "**Buttons on that post**",
            "• **Status dropdown** — Pending, Under Review, Interview, On Hold, Accepted, Denied, Withdrawn. The applicant is told in their thread and by DM. Hold and Deny ask why.",
            "• **Reply to Applicant** — sends a message to their thread and their DMs, and tells you if the DM bounced.",
            "• **Generate Background Check** — fills the LSPD criminal history request from their answers, field by field, ready to copy.",
            "• **Consent Record** — regenerates their signed consent image.",
            "• **Interview Log** — a dashboard link for filing the interview itself, which Discord is far too small to hold. Also `/application recording id:`.",
            "• **Claim** — marks the application as yours so two people don't work it at once.",
            "",
            "**Replying, and what comes back**",
            "Your message reaches their thread with a ping and their DMs, both clearly marked as a reply from us.",
            "",
            "**When they answer you get pinged** on the review post: whoever claimed it, or whoever replied last, or the track's ping roles if nobody has touched it yet. That holds whether they answer in their thread or reply to the DM — and if they edit it afterwards, you get the corrected version too.",
            "",
            "Talking in the review post itself does nothing and reaches nobody. That thread is yours to work in; use the button to write to the applicant.",
            "",
            "**Canned replies.** Type a tag anywhere in the reply box and it expands when you send. Write around it freely, since anything either side is kept.",
            ...cannedReplyList(
              Object.fromEntries(
                STATUSES.map((status) => [
                  status,
                  `${STATUS_META[status].emoji} ${STATUS_META[status].label}`,
                ]),
              ),
            ).map((line) => `• ${line}`),
            "They sign off with your own name and the job title on your personnel record.",
            "",
            "A template that sets a status moves the application itself, so there's no need to touch the dropdown as well. The letter you send *is* the notification, so the usual status message isn't sent on top of it.",
            "",
            "**Putting one on hold** asks what needs fixing, **one reason per line**. Those become a bulleted list in a proper hold letter, sent to their thread and DMs and signed off like any other. They get an **Amend my application** button to correct it themselves, their changes come back to you here, and the post above updates itself.",
            "",
            "**Arranging an interview.** `/application interview id: when: [with:] [where:] [note:]`, or the panel on its dashboard page. Times are UTC (server time): `12/SEP/2026 6pm`, `19:00`, `in 2d`. It moves the application to Interview, tells the applicant in their thread and by DM, and puts it in the diary of whoever is holding it. Both of you are reminded a day and an hour before.",
            "",
            "They answer with a button — **I'll be there**, or **Ask to move it** with the times that suit them — and either way you're told by DM and here on the post, which carries the time and whether it's confirmed. `/application interview-cancel id:` calls it off and tells them both.",
            "",
            "**Handing one out.** `/application handler id: [user:]` puts somebody's name on an application, or takes it off when the user is left empty. Management only — Claim is still how the rest of you divide the work between you. Whoever gains it and whoever loses it are both told.",
            "",
            "**Deleting one** is on the dashboard and is the board's alone. It is meant for the test applications a new server leaves behind: it erases the answers, the letters and the history for good, and refuses outright on anybody who has been paid.",
            "",
            "**Commands**",
            "`/application open` · `close` — a whole track · `filled position:` — one position",
            "`/application panel` — post the application panel",
            "`/application view` · `lookup` · `stats` — look things up",
            "`/application routing` — record a routing number by hand",
            "",
            "See `/help topic:Personnel records` for what happens after someone is taken on.",
          ].join("\n"),
        );

    case "personnel":
      if (!staff) return notForYou(embed);
      return embed
        .setTitle("Personnel records")
        .setDescription(
          [
            "Accepting an application opens a personnel record: identity, contact details, payroll, and a service history that grows as things change.",
            "",
            "`/personnel view user:` — their record and full history",
            "`/personnel roster [status:]` — everyone, grouped by standing",
            "`/personnel promote user: position:` — change position; its roles swap over",
            "`/personnel second-job user: [position:]` — a job they still do too (HR still on the farm)",
            "`/personnel track user: track: [position:]` — move between Volunteer, Paid and Exempt. Says whether they have come on or off the payroll",
            "`/personnel status user: status:` — Active, Probation, On Leave, Suspended, Resigned, Terminated, Retired",
            "`/personnel note user: note:` — add a line to their history",
            "`/personnel edit user: field: value:` — correct a detail",
            "`/personnel add user: position:` — open a record for staff who predate the bot",
            "`/personnel ooc user:` — ((OOC)) their forum name, Discord handle and timezone",
            "",
            "The OOC block sits at the foot of the record, fenced in `(( ))` so nothing above it reads as something the character would know. It's always shown, so a blank one is visibly blank.",
            "",
            "`/personnel rebuild-records` rewrites every filed record to the current layout. Records filed before the redesign went out as plain embeds; this converts them in place where it can, and re-posts them where it can't. It previews first.",
            "",
            "**The activity page** *(dashboard → Personnel → Activity)* reads across everything already written down — shifts, meetings and events attended, farm jobs taken on, applications worked — and says how long each person has been quiet. It counts nothing new and changes nothing; the same figures sit on each record under **Activity**. Quietest first, because that is the question it answers.",
            "",
            "It opens on whoever is **working** — somebody on leave being quiet is the arrangement rather than the news — and narrows by standing or by job. Anybody taken on in the last month carries an asterisk, since an empty row for them means there has been nothing to attend yet. Being paid is left out of \"last seen\" on purpose: payroll runs whether or not somebody turned up.",
            "",
            "**Anybody who has left is in the archive instead** *(the **Archived staff** button on the records page)*, with what they did while they were here. They are off the records list and the roster too — an **Archived staff** button on the records page carries the count and the way through. Nothing is deleted: the records are the same as ever.",
            "",
            "The records page on the dashboard breaks the list below it down by **timezone**, read from the OOC block: west to east, so who overlaps with whom is a matter of looking rather than working out. Anything it can't read keeps the words it was given rather than being filed under a guess, and the people who haven't said get a row of their own.",
            "",
            "**Probation.** Everybody accepted starts on it and moves to Active by themselves once they've met the terms — days served, shifts worked, attendances or hours, set with `/appconfig acceptance` or in Settings. Time away doesn't count towards days. It waits for a person instead when they're away, had a warning during it, haven't answered an activity check, or have asked to resign. Any leave or reduced activity a probie files goes to management.",
            "**Many at once** *(dashboard → Records, the Archive, and Farm jobs)*: mass-editing positions and anybody with Config can tick several and change them in one go — standing, position, track, probation or a note on the records; standing or a note in the archive; urgency, trigger, area and the rest for live farm jobs. It shows what will happen first; nothing does until that page's button.",
            "`/personnel probation user:` shows where somebody is; add `measure:` and `length:` to give them their own terms, or `default:True` to put them back. **Human Resources and management only.** Setting somebody Active by hand passes them.",
            "",
            "Marking someone Resigned, Terminated or Retired stamps a leaving date and takes back the roles the job gave them. Roles they hold for other reasons aren't touched.",
          ].join("\n"),
        );

    case "incidents": {
      // Reporting is open to everyone, so this topic is too — a barrier to
      // reading how to report would defeat the point.
      const lines = [
        "Seen something that ought to be on record: an accident, damage, a dispute? Use `/incident report`.",
        "",
        "The form asks what happened, when and where, who was involved, the details, and **proof**. It goes straight to management, and you're told when it's dealt with.",
        "",
        "**📎 Proof is required.** Give links, or describe what you have. Every report also opens an **evidence thread** where you can actually attach screenshots. Forms can't take attachments, which is why the thread exists. Nothing to attach? Say so; a report without proof is still worth filing.",
        "",
        "**Anyone can report.** You don't need to be staff, and there's no wrong report. If in doubt, file it.",
      ];

      if (staff) {
        lines.push(
          "",
          "**Handling them**",
          "`/incident list [status:]` — everything reported",
          "`/incident view id:` — one report in full",
          "`/incident status id: status: [outcome:] [action-taken:]`",
          "",
          "Statuses: 🔴 Open, 🔍 Investigating, ✅ Resolved, ⚪ Dismissed, and 🚫 **(( Voided ))** for duplicates, tests or anything filed in error.",
          "",
          "`outcome:` records *how* it was handled: no action needed, resolved informally, guidance given, warning issued, disciplinary action, referred onward, unfounded, duplicate, or other. Closing without one nudges you to add it.",
          "",
          "The dropdown on the report does the same thing. Any closing status DMs whoever filed it, with the outcome and what was done.",
          "A report can be **deleted** for good from its page on the dashboard, with its post and evidence thread if you like.",
          "",
          "Set it up with `/appconfig incidents channel:`. A forum gets a thread per report; a text channel gets an evidence thread on each one.",
        );
      }

      return embed.setTitle("Incident reports").setDescription(lines.join("\n"));
    }

    case "discipline":
      if (!staff) return notForYou(embed);
      return embed
        .setTitle("Discipline and activity checks")
        .setDescription(
          [
            "`/personnel discipline user: type: reason:` records a mark. Types run 🗣️ Verbal, 📝 Written, 🚨 Final, ⏸️ Suspension, ⛔ Dismissal, plus 🌟 Commendation, filed the same way but not counted against anyone.",
            "",
            "`expires-days:` makes a mark lapse on its own; leave it off to keep it permanent. The member is DMed the reason, so write it as something they should read.",
            "",
            "`/personnel record user:` — their history, with active marks counted",
            "`/personnel rescind id: [reason:]` — withdraw a mark. It stays on file marked as withdrawn rather than vanishing, so the record stays honest.",
            "A mark filed in error can be **deleted** for good from the dashboard's **Discipline** page, where records move to **Archived** after 30 days.",
            "",
            "**📡 Activity checks ((OOC))**",
            "`/personnel activity-check user: [days:] [note:]` DMs the *player*, not the character, asking whether they're still around. They answer with a button: **I'm still active** or **Taking a break**.",
            "",
            "**Nothing happens automatically.** If nobody answers by the deadline, the record is flagged and staff are told. That's all. Deciding what to do is a person's job, through `/personnel status`. If their DMs are closed you're told immediately, rather than waiting a week for a reply that could never arrive.",
            "",
            "",
            "**Checking everyone at once**",
            "`/personnel activity-sweep [status:] [days:] [quiet-days:] [note:]` takes the whole roster in one go. It shows you exactly who would be DMed and waits for you to press send.",
            "Active and Probation by default, so people on leave and former staff are left out. Anyone mid-check, or who answered within `quiet-days` (30 by default), is skipped and listed with the reason.",
            "`/personnel activity-report [days:]` reads the answers back: still active, taking a break, yet to answer, no reply.",
            "",
            "**Who can't be hired** is the board's: the dashboard's **Blacklist** page keeps the employment blacklist (characters, marked from their file) and the OOC ban list (Discord accounts). Accepting or adding somebody on either is refused, and only the board can say why.",
            "",
            "Set it up with `/appconfig discipline channel: activity-check-days:`.",
          ].join("\n"),
        );

    case "policies":
      return embed
        .setTitle("Policies")
        .setDescription(
          [
            "How this place is run, written down: what a Foreman may authorise, how much notice to give before calling off a shift, what happens to a no-show. They are our rules rather than the bot's, so they live on the dashboard where staff can change them without a deploy.",
            "",
            "**Reading them** — the **Policies** page on the dashboard. Anyone signed in can read what is in force, whether or not they hold any staff permission. `/dashboard` gets you the link.",
            "",
            "Each one is filed under a section, carries a version number, and says when it last changed and who changed it.",
            "",
            "**Three states**",
            "📗 **In force** — current policy. This is what everybody is held to.",
            "✏️ **Draft** — being written. Only people who can edit policies see it at all, so nobody follows a rule that isn't finished.",
            "📕 **Retired** — no longer in force, kept so decisions made under it still make sense.",
            ...(staff
              ? [
                  "",
                  "**Writing them** needs the **Policies** permission. Write a new one from the library page, edit one from the policy itself, and move it between states with the buttons underneath. Every change goes in the audit log.",
                  "",
                  "They are written in the same markdown as everything else the bot posts: `**bold**`, `## a heading`, `- a list`.",
                ]
              : []),
          ].join("\n"),
        );

    case "meetings":
      if (!staff) return notForYou(embed);
      return embed
        .setTitle("Meetings")
        .setDescription(
          [
            "Meetings work exactly like shifts (same sign-up buttons, same reminders, same attendance recording) but post to their own channel and summon their own roles.",
            "",
            "`/meeting schedule title: starts: [duration:] [agenda:] [location:]`",
            "Times are **UTC**, the server's time: `7pm`, `19:00`, `in 2h`, or `20/AUG/2026 7pm` (month first, `08/20/2026 19:00`, works too). Default length is an hour.",
            "",
            "**Just for some positions:** `for:Human Resources, Volunteer Coordinator` makes it theirs. Only people holding one of them (or a second job in one), and whoever posted it, can press the sign-up buttons. It pings those positions' own roles instead of the usual meeting ping; `ping:@role` pings that role instead, with or without `for:`.",
            "",
            "`/meeting list [past:]` — what's coming up, or what's been held",
            "`/meeting view id:` — who's attending and what was recorded",
            "`/meeting edit id: [title:] [starts:] [duration:] [location:] [description:] [for:] [ping:] [usual-ping:]` — changes one already posted, and DMs everyone attending if the time or the place moved. `for:-` opens it to everybody again",
            "`/meeting cancel id: [reason:]` — cancels and DMs everyone attending",
            "`/meeting conclude id:` — closes sign-ups and asks whoever posted it to record who attended",
            "`/meeting minutes id: notes:` — write up what was decided",
            "",
            "Attendance uses the same **Record attendance** button on the post, and the time counts towards credited hours exactly as a shift does, so board time is paid time. Meeting pay sits **outside** a position's weekly ceiling, so it adds to the total rather than eating into shift pay.",
            "",
            "**Who can do what** is set per position on the dashboard's Positions page: **Schedule meetings** to post, edit and cancel them, **Record meetings** to close them, take attendance and write the minutes.",
            "",
            "Set it up with `/appconfig meetings channel: minutes-channel:` and `/appconfig role-add target:Ping for meetings`.",
          ].join("\n"),
        );

    case "events":
      if (!staff) return notForYou(embed);
      return embed
        .setTitle("Events")
        .setDescription(
          [
            "Charity events — a fundraiser, an open day, a stall. Same sign-ups, reminders and attendance as a shift, with their own channel and ping roles.",
            "",
            "`/event schedule title: starts: [duration:] [public-arrival:] [description:] [public-description:] [location:]`",
            "Times are **UTC**, the server's time: `7pm`, `19:00`, `in 2h`, or `22/AUG/2026 1pm`. Default length is three hours.",
            "`starts:` is when the workers arrive. Where the public come later, give `public-arrival:` too (`8pm`, or `1h` after): the public post, the website and the public's reminders use it.",
            "",
            "`/event list [past:]` — what's coming up, or what's been held",
            "`/event view id:` — who's coming and what was recorded",
            "`/event edit id: [title:] [starts:] [duration:] [public-arrival:] [location:] [description:] [public-description:]` — changes one already posted, and DMs everyone coming if a time or the place moved",
            "`/event cancel id: [reason:]` — cancels and DMs everyone signed up",
            "`/event conclude id:` — closes sign-ups and asks whoever posted it to record who worked it",
            "`/event attendance id: user: status:` — record or correct one person",
            "",
            "**Events are paid.** For the field roles an event counts towards the same weekly ceiling as a shift. Human Resources is paid per event and not per shift, which is why events are their own kind rather than a shift by another name.",
            "",
            "**The public post.** Set a public channel and every event gets a second, plainer post there — its **public description**, when and where, and an **Interested** button. `description:` stays with staff; the public post and the website's What's on show only `public-description:`. No sign-up list and no names: it is an invitation, and it pings nobody. Anyone who presses the button gets a DM before it starts, and is told if the event moves or is called off. Pressing it again takes them off.",
            "Sign-ups on the staff post are unaffected: interest is not attendance and never reaches payroll.",
            "",
            "Set it up with `/appconfig events channel: public-channel: default-duration:` and `/appconfig role-add target:Ping for events`.",
          ].join("\n"),
        );

    case "treasury":
      if (!staff) return notForYou(embed);
      return embed
        .setTitle("Payroll")
        .setDescription(
          [
            "**Setting the rates**",
            "`/treasury settings period:` — weekly or monthly",
            "`/treasury salary position: amount:` — what a position earns per period",
            "`/treasury override user: amount:` — one person, beating their position's figure",
            "`/treasury rates` — everything currently set",
            "",
            "**Outside the ceiling.** The board alone may mark one shift, event or meeting `cap-exempt:True` — on creation or by editing it afterwards. It is then paid at the full rate on top of the position's ceiling and doesn't count towards it, on its own *(outside the cap)* line of the payslip. Anybody else asking for it is refused.",
            "",
            "**Running it**",
            "`/treasury generate [period:]` drafts a run and attaches the bulk-transfer CSV. `period:` takes `last` (the period that just ended, and the default), `current`, a month as `AUG/2026`, or a key like `2026-08` or `2026-W33`.",
            "",
            "Then settle it one of two ways:",
            "• Upload the CSV to the banking app, then `/treasury confirm run:N`",
            "• `/treasury pay run:N` — sends it through Fleeca directly, if a key is set",
            "",
            "`/treasury runs` lists drafts and settled runs.",
            "",
            "**Saying it is done.** Set a channel with `/appconfig channels payroll:` and settling a run posts there: the period, how many were paid and the total, with a link to the run. Never who got what — that stays on their own record. Nothing is posted where no channel is set, and a run where every Fleeca transfer failed is still a draft, so it says nothing.",
            "",
            "**The budget** *(dashboard)*",
            "Treasury → Budget puts the period on one page: donations in, wages and receipts out, and a bar per category against what it was planned to cost. Anything that isn't wages is written down there, or with `/treasury expense amount: category: for:`. Taking one back off is management only. Staff's reimbursement requests are approved and paid under Treasury → Reimbursements, and land on the budget when paid.",
            "",
            "**One-off payments**",
            "`/treasury send amount: [user:] [routing:] [reason:]` pays a single person outside payroll: a bonus, an expense, a supplier. It shows the amount, recipient and your balance before and after, then waits for you to confirm; the confirmation is single-use and expires after five minutes.",
            "",
            "These are **not** salary, so they never mark anyone as paid for a period and can't cause someone to be skipped in the next run.",
            "",
            "**Who's included**",
            "Paid track · Active or Probation · has a salary · worked at least one shift in the period. Volunteers, on-leave, suspended and former staff never appear.",
            "",
            "**What's flagged.** Listed in the reply and deliberately left out of the CSV, so a run can't pay a blank routing number:",
            "⚠️ **No routing number** — owed, chase them and re-run",
            "⏭️ **No recorded shifts** — didn't work this period",
            "❓ **No salary configured** — a setup gap on their position",
            "",
            "**Not paying twice**",
            "Settling a run marks everyone on it paid for that period. Generating again leaves them out and lists them as *Already paid*. So the loop is generate → pay → fix the flags → generate again, and the second run holds only who's still owed.",
            "",
            "**Fleeca** *(optional)*",
            "With an API key set, `/treasury pay` marks each person paid or failed from the bank's own response rather than anyone's recollection. Failed transfers keep their reason and stay owed. `/treasury balance` shows the merchant account.",
            "⚠️ There is **no sandbox for transfers.** `/treasury pay` moves real money. Try a one-person run first.",
          ].join("\n"),
        );

    // Written for the donor, so it's the one money topic anybody can read.
    case "donating": {
      /*
       * Composed from `donationInfo` rather than written out here, because the
       * donation panel says the same things to the same people — and two
       * copies of "we will never ask for your password" is one copy that can
       * rot. This surface takes the lot, including the tax form; the panel
       * takes the short half.
       */
      const lines = [
        opening(organisation),
        "",
        ...howItWorks(false),
        "",
        ...WHAT_YOU_NEED,
        "",
        ...WORTH_KNOWING,
        "",
        RATHER_THAN_A_TRANSFER,
        "",
        ...largeGifts(organisation, formLimit),
        "",
        IF_SOMETHING_LOOKS_WRONG,
      ];

      if (staff) {
        lines.push(
          "",
          "**For staff:** `/treasury donation-panel` posts the self-service panel, and `/treasury donation-link amount:` makes a one-off link by hand. `/help topic:Donations` covers the rest.",
        );
      }

      return embed
        .setTitle(`Donating to ${organisation}`)
        .setDescription(lines.join("\n"));
    }

    case "donations":
      if (!staff) return notForYou(embed);
      return embed
        .setTitle("Donations")
        .setDescription(
          [
            "Money coming in is watched once a minute. Anything at or above the threshold is posted with a ping and a **Mark reviewed** button, so a large or unexpected donation gets looked at rather than sitting in the account unnoticed.",
            "",
            "**Setting it up**",
            "```",
            "/appconfig donations channel:#donations threshold:10000 watch:true",
            "/appconfig role-add target:Ping for flagged donations role:@Board",
            "```",
            "A forum channel opens a thread per payment, which gives you somewhere to discuss it. A text channel just posts the alert.",
            "",
            "`post-all:true` posts every payment, not only the flagged ones. `watch:false` stops the checking without losing any history.",
            "",
            "**Looking at them**",
            "`/treasury donations [flagged:] [days:]` — what has come in, with the total.",
            "",
            "**⚠️ What can and can't be seen**",
            "The bank only reports payments made through a **payment link**. Money wired straight to the charity's routing number is invisible. There's no endpoint that lists incoming transfers, so nothing can be flagged for it.",
            "",
            "So for a donation to be tracked, take it with a link:",
            "`/treasury donation-link amount: [description:] [sandbox:]`",
            "",
            "Links are **live** unless you ask otherwise, because nearly every one is made for a real donor. `sandbox:true` gives a test link instead: it completes instantly, moves no money, and is never announced, flagged or counted.",
            "",
            "**The self-service panel**",
            "`/treasury donation-panel [channel:]` posts a panel anyone can see, with a **Donate** button that asks how much and hands back a live link for that amount — only to the person who pressed it. It saves a donor waiting for one of us to be awake, and it means fewer unlabelled transfers to chase.",
            "Set the channel once under **Channels → Donations — the panel** and the command needs no argument. Posting again moves the panel rather than leaving two. Links from it are always live, like the command's own default — a sandbox link handed to a real donor would take nothing.",
            "One person may make a link every 20 seconds, and the server 8 a minute, so the button cannot exhaust the bank's rate limit and stop the watcher above from seeing payments land.",
            "",
            "The first check after switching this on records everything already in the account **without announcing each one**. You get a single summary instead of a wall. Individual alerts start from the next payment in.",
            "",
            "**Donors over the donation form limit**",
            "Past a set amount in a calendar year we have to verify the funds and get the donor's donation form completed and signed. Each payment link remembers who it was for, so the bot adds every donor's year up as payments land. When a donor reaches the \"reach out\" amount it makes their form — a private link to a page on the website — DMs it to them where their Discord account is known, and posts in the donations channel either way.",
            "They fill it in on the website; you're told in the donations channel. Reach out, have it signed, then mark it signed on the dashboard under **Donations → Donation forms**, where you can also make a form link for anybody by hand. Both amounts are in **Settings → Payroll and donations**.",
          ].join("\n"),
        );

    case "setup":
      if (!staff) return notForYou(embed);
      return embed
        .setTitle("Setting it up")
        .setDescription(
          [
            "**Start here**",
            "```",
            "/appconfig channels panel:#applications review:#review personnel:#files",
            "/appconfig role-add target:Staff role:@HR",
            "/appconfig setup-tags",
            "/application panel",
            "```",
            "",
            "**Everything else**",
            "`/appconfig workspace` — threads vs channels, naming templates, timeouts",
            "`/appconfig acceptance` — nickname renaming, routing collection",
            "`/appconfig role-add` — ping and on-acceptance roles, and staff (who see applicants' channels)",
            "**Positions** — who can use what, by position only, with their standing and Discord roles — are on the dashboard: Administration → Positions.",
            "`/appconfig rules` — age limits, repeat applications, cooldowns",
            "`/appconfig channels changelog:` — where changelog entries post (dashboard → Changelog)",
            "`/appconfig text` — edit the panel wording",
            "`/appconfig organisation` — details used on the background check",
            "`/appconfig tokens` — tokens usable in naming templates",
            "`/appconfig show` — everything currently set",
            "",
            "`/appconfig reset-text` restores the default panel wording without touching your channels or roles.",
          ].join("\n"),
        );

    default: {
      const lines = [
        `This bot runs applications and personnel records for **${organisation}**.`,
        "",
        "**Applying**",
        "Find the application panel, press the button for the role you want, and answer the questions in the private thread that opens. `/help topic:Applying` has the details.",
        "",
        "**Shifts**",
        "Sign up to a shift with the buttons on its post, and you'll be reminded before it starts. `/help topic:Shifts` covers it.",
        "",
        "**Farm jobs**",
        "Jobs get called out in the jobs channel as they come up. Take one on with the button on the post. `/help topic:Farm jobs` covers it.",
        "",
        "**Reporting something**",
        "Anyone can file an incident report with `/incident report`. `/help topic:Incident reports` explains what happens next.",
        "",
        "**Donating**",
        "Ask any member of staff for a donation link. `/help topic:Donating` walks through it.",
        "",
        "**Policies**",
        "How the place is run, written down and readable by everyone on the dashboard. `/help topic:Policies` explains them.",
      ];

      if (staff) {
        lines.push(
          "",
          "**For staff**",
          "`/help topic:Reviewing applications` — handling submissions",
          "`/help topic:Personnel records` — promotions, standing, the roster",
          "`/help topic:Discipline` — warnings and OOC activity checks",
          "`/help topic:Meetings` — scheduling and minuting",
          "`/help topic:Events` — charity events, and how they are paid",
          "`/help topic:Payroll` — salaries, payment runs, the banking CSV",
          "`/help topic:Donations` — watching for money coming in",
          "`/help topic:Setting it up` — configuration",
        );
      }

      lines.push(
        "",
        "`/time` — the clock everything here is filed in, and what that is where you are. Add `time:` to convert one, `timezone:` to say where you are.",
        "`/about` — version and credits.",
      );

      return embed.setTitle("Help").setDescription(lines.join("\n"));
    }
  }
}

function notForYou(embed: EmbedBuilder): EmbedBuilder {
  return embed
    .setTitle("Staff only")
    .setDescription(
      "That topic covers staff tools. Try `/help topic:Applying`, or just `/help`.",
    );
}

export async function handleAboutCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  const { client } = interaction;

  const uptime =
    client.uptime === null ? "unknown" : formatDuration(client.uptime);

  const embed = new EmbedBuilder()
    .setColor(0x1abc9c)
    .setTitle(client.user?.username ?? "Application System")
    .setDescription(
      "Applications and personnel records for GTA:W: ticket-style interviews in private threads, staff review, background-check generation and an employment roster.",
    )
    .addFields(
      { name: "Made by", value: BOT_AUTHOR, inline: true },
      { name: "Version", value: BOT_VERSION, inline: true },
      { name: "Uptime", value: uptime, inline: true },
      {
        name: "Built with",
        value: `discord.js v${discordJsVersion} · Node ${process.version} · SQLite`,
        inline: false,
      },
    )
    .setFooter({ text: "/help to get started" });

  if (client.user) embed.setThumbnail(client.user.displayAvatarURL());

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes || parts.length === 0) parts.push(`${minutes}m`);
  return parts.join(" ");
}
