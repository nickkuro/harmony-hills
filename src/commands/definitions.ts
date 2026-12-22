import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type SlashCommandIntegerOption,
} from "discord.js";
import { HELP_TOPICS } from "./help.js";
import { LEAVE_CHOICES } from "../leaves.js";
import {
  ATTENDANCE_META,
  ATTENDANCE_STATUSES,
  DISCIPLINARY_META,
  DISCIPLINARY_TYPES,
  INCIDENT_META,
  INCIDENT_OUTCOMES,
  INCIDENT_OUTCOME_META,
  INCIDENT_STATUSES,
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_STATUS_META,
  LEAVE_KIND_META,
  PROBATION_MEASURES,
  PROBATION_MEASURE_META,
  WORKSPACE_MODES,
} from "../types.js";

const PROBATION_CHOICES = PROBATION_MEASURES.map((measure) => ({
  name: PROBATION_MEASURE_META[measure].label,
  value: measure,
}));

const WORKSPACE_MODE_CHOICES = WORKSPACE_MODES.map((mode) => ({
  name:
    mode === "private_thread"
      ? "Private thread (default)"
      : mode === "public_thread"
        ? "Public thread"
        : "Dedicated channel",
  value: mode,
}));

const TRACK_CHOICES = [
  { name: "Volunteer", value: "volunteer" },
  { name: "Paid", value: "paid" },
  { name: "Exempt", value: "exempt" },
  { name: "All", value: "both" },
];

const ROLE_TARGET_CHOICES = [
  { name: "Staff (can manage applications)", value: "staff" },
  { name: "Ping on volunteer application", value: "volunteer_ping" },
  { name: "Ping on paid application", value: "paid_ping" },
  { name: "Grant on acceptance (volunteer)", value: "volunteer_accept" },
  { name: "Grant on acceptance (paid)", value: "paid_accept" },
  { name: "Ping on exempt application", value: "exempt_ping" },
  { name: "Grant on acceptance (exempt)", value: "exempt_accept" },
  { name: "Remove on acceptance", value: "remove_on_accept" },
  { name: "Ping for shifts", value: "shift_ping" },
  { name: "Ping for farm jobs", value: "farm_ping" },
  { name: "Ping for meetings", value: "meeting_ping" },
  { name: "Ping for events", value: "event_ping" },
  { name: "Ping for incidents", value: "incident_ping" },
  { name: "Ping for flagged payments", value: "donation_ping" },
];

const DISCIPLINARY_CHOICES = DISCIPLINARY_TYPES.filter(
  (type) => type !== "activity_check",
).map((type) => ({
  name: `${DISCIPLINARY_META[type].emoji} ${DISCIPLINARY_META[type].label}`,
  value: type,
}));

const INCIDENT_OUTCOME_CHOICES = INCIDENT_OUTCOMES.map((outcome) => ({
  name: `${INCIDENT_OUTCOME_META[outcome].emoji} ${INCIDENT_OUTCOME_META[outcome].label}`,
  value: outcome,
}));

const INCIDENT_CHOICES = INCIDENT_STATUSES.map((status) => ({
  name: `${INCIDENT_META[status].emoji} ${INCIDENT_META[status].label}`,
  value: status,
}));

// Derived rather than repeated: a topic added to one list and not the other
// is either a choice that renders nothing or a page nobody can reach.
const HELP_TOPIC_CHOICES = HELP_TOPICS.map((topic) => ({
  name: topic.staff ? `${topic.label} (staff)` : topic.label,
  value: topic.key,
}));

/**
 * The three ways of stepping back, worded as the members meet them.
 *
 * Derived rather than typed out, so the dropdown here and the one on the
 * dashboard cannot come to disagree about what a long-term LOA is for.
 */
const LEAVE_CHOICE_OPTIONS = LEAVE_CHOICES.map((kind) => ({
  name: `${LEAVE_KIND_META[kind].label} — ${LEAVE_KIND_META[kind].summary}`.slice(0, 100),
  value: kind,
}));

const TEXT_SECTION_CHOICES = [
  { name: "Panel header (title, colour, image)", value: "header" },
  { name: "Volunteer section", value: "volunteer" },
  { name: "Paid section", value: "paid" },
  { name: "Exempt section", value: "exempt" },
  { name: "OOC requirements", value: "ooc" },
  { name: "Closed message", value: "closed" },
];

export const applicationCommand = new SlashCommandBuilder()
  .setName("application")
  .setDescription("Manage the application system")
  .addSubcommand((sub) =>
    sub
      .setName("open")
      .setDescription("Open applications for a track")
      .addStringOption((option) =>
        option
          .setName("track")
          .setDescription("Which track to open")
          .setRequired(true)
          .addChoices(...TRACK_CHOICES),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("close")
      .setDescription("Close applications for a track")
      .addStringOption((option) =>
        option
          .setName("track")
          .setDescription("Which track to close")
          .setRequired(true)
          .addChoices(...TRACK_CHOICES),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("filled")
      .setDescription("Mark one position filled, or taking applications again")
      .addStringOption((option) =>
        option
          .setName("position")
          .setDescription("Which position")
          .setRequired(true)
          .setAutocomplete(true)
          .setMaxLength(80),
      )
      .addBooleanOption((option) =>
        option
          .setName("filled")
          .setDescription("True to stop applications for it (the default), false to take them again"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("panel")
      .setDescription("Post the application panel")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Channel to post in (defaults to the configured panel channel)")
          .addChannelTypes(ChannelType.GuildText),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("refresh")
      .setDescription("Re-render the existing panel after a config change"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("view")
      .setDescription("Show a single application")
      .addIntegerOption((option) =>
        option
          .setName("id")
          .setDescription("The application's number: the # on its review post")
          .setRequired(true)
          .setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("lookup")
      .setDescription("List a member's applications")
      .addUserOption((option) =>
        option
          .setName("user")
          .setDescription("The member to look up")
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("stats")
      .setDescription("Show application counts by status"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("handler")
      .setDescription("Management: put somebody on an application, or take them off")
      .addIntegerOption((option) =>
        option
          .setName("id")
          .setDescription("The application's number: the # on its review post")
          .setRequired(true)
          .setMinValue(1),
      )
      .addUserOption((option) =>
        option
          .setName("user")
          .setDescription("Who should handle it. Leave empty to take everybody off"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("recording")
      .setDescription("Get the link for filing the interview log on the dashboard")
      .addIntegerOption((option) =>
        option
          .setName("id")
          .setDescription("The application's number: the # on its review post")
          .setRequired(true)
          .setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("interview")
      .setDescription("Arrange or move an interview, and remind both sides")
      .addIntegerOption((option) =>
        option
          .setName("id")
          .setDescription("The application's number: the # on its review post")
          .setRequired(true)
          .setMinValue(1),
      )
      .addStringOption((option) =>
        option
          .setName("when")
          .setDescription("UTC, the server's time: `12/SEP/2026 6pm`, `7pm`, `19:00`, or `in 2d`")
          .setRequired(true),
      )
      .addUserOption((option) =>
        option
          .setName("with")
          .setDescription("Who is holding it (defaults to whoever claimed it)"),
      )
      .addStringOption((option) =>
        option
          .setName("where")
          .setDescription("Where to meet")
          .setMaxLength(120),
      )
      .addStringOption((option) =>
        option
          .setName("note")
          .setDescription("Anything the applicant should know beforehand")
          .setMaxLength(900),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("interview-cancel")
      .setDescription("Call off an arranged interview and tell both sides")
      .addIntegerOption((option) =>
        option
          .setName("id")
          .setDescription("The application's number: the # on its review post")
          .setRequired(true)
          .setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("routing")
      .setDescription("Set a routing number by hand, if the member can't supply it")
      .addIntegerOption((option) =>
        option
          .setName("id")
          .setDescription("The application's number: the # on its review post")
          .setRequired(true)
          .setMinValue(1),
      )
      .addStringOption((option) =>
        option
          .setName("number")
          .setDescription("The routing number")
          .setRequired(true)
          .setMaxLength(32),
      ),
  );

/**
 * Who may use what.
 *
 * Its own command rather than a group under `/appconfig`, because Discord caps
 * a command at 8000 characters counting every name, description and choice it
 * carries — and `/appconfig` had quietly grown past it, so registration was
 * failing outright at start-up and nothing new reached Discord at all.
 * Splitting the largest group out is the fix that costs nothing: every
 * subcommand keeps its exact options, and `/appconfig permissions add` is now
 * `/permissions add`.
 *
 * `deployCommands` now measures this before deploying, so the next command to
 * outgrow the cap says so by name instead of failing as an opaque 400.
 */
export const permissionsCommand = new SlashCommandBuilder()
  .setName("permissions")
  .setDescription("Who can use what. Set per position on the dashboard")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((sub) =>
    sub
      .setName("show")
      .setDescription("Which positions open which features"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("strict")
      .setDescription("Whether Manage Server still grants every feature")
      .addBooleanOption((option) =>
        option
          .setName("enabled")
          .setDescription("On = only positions count")
          .setRequired(true),
      ),
  )
  // Closing applications for a while, ahead of time: the holidays, say.
  .addSubcommandGroup((group) =>
    group
      .setName("closure")
      .setDescription("Close applications for a while, on a schedule")
      .addSubcommand((sub) =>
        sub
          .setName("schedule")
          .setDescription("Close applications from one time to another, then reopen them")
          .addStringOption((option) =>
            option
              .setName("track")
              .setDescription("Which applications to close")
              .setRequired(true)
              .addChoices(...TRACK_CHOICES),
          )
          .addStringOption((option) =>
            option
              .setName("from")
              .setDescription("When it starts, in UTC: 24/DEC/2026 00:00, in 2h, or a <t:…>")
              .setRequired(true)
              .setMaxLength(60),
          )
          .addStringOption((option) =>
            option
              .setName("until")
              .setDescription("When it ends, in UTC: 02/JAN/2027 00:00, or a length like 8d")
              .setRequired(true)
              .setMaxLength(60),
          )
          .addStringOption((option) =>
            option
              .setName("reason")
              .setDescription('What for, as applicants read it: "the holidays"')
              .setRequired(true)
              .setMaxLength(80),
          )
          .addBooleanOption((option) =>
            option.setName("yearly").setDescription("Close for the same dates every year"),
          ),
      )
      .addSubcommand((sub) => sub.setName("list").setDescription("Closures running now and still to come"))
      .addSubcommand((sub) =>
        sub
          .setName("cancel")
          .setDescription("Call a closure off; a running one reopens applications now")
          .addIntegerOption((option) =>
            option.setName("id").setDescription("Its number, from /application closure list").setRequired(true).setMinValue(1),
          ),
      ),
  );

export const appConfigCommand = new SlashCommandBuilder()
  .setName("appconfig")
  .setDescription("Configure the application system")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((sub) =>
    sub
      .setName("channels")
      .setDescription("Set where the panel, applications and reviews live")
      .addChannelOption((option) =>
        option
          .setName("panel")
          .setDescription("Channel the application panel is posted in")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addChannelOption((option) =>
        option
          .setName("applications")
          .setDescription("Channel application threads are created under")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addChannelOption((option) =>
        option
          .setName("category")
          .setDescription("Category for application channels (channel mode only)")
          .addChannelTypes(ChannelType.GuildCategory),
      )
      .addChannelOption((option) =>
        option
          .setName("review")
          .setDescription("Forum channel submitted applications are posted to")
          .addChannelTypes(ChannelType.GuildForum),
      )
      .addChannelOption((option) =>
        option
          .setName("personnel")
          .setDescription("Where personnel records are filed on acceptance")
          .addChannelTypes(ChannelType.GuildForum, ChannelType.GuildText),
      )
      .addChannelOption((option) =>
        option
          .setName("payroll")
          .setDescription("Where a settled pay run is announced to staff")
          .addChannelTypes(ChannelType.GuildForum, ChannelType.GuildText),
      )
      .addChannelOption((option) =>
        option
          .setName("changelog")
          .setDescription("Where changelog entries are posted")
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("workspace")
      .setDescription("How applicant threads/channels behave")
      .addStringOption((option) =>
        option
          .setName("mode")
          .setDescription("Use private threads, public threads, or dedicated channels")
          .addChoices(...WORKSPACE_MODE_CHOICES),
      )
      .addStringOption((option) =>
        option
          .setName("name-template")
          .setDescription("Name used when the thread/channel is created")
          .setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("name-template-submitted")
          .setDescription("Name applied after submission (character name tokens work here)")
          .setMaxLength(100),
      )
      .addBooleanOption((option) =>
        option
          .setName("rename-on-submit")
          .setDescription("Rename the thread once the applicant's name is known"),
      )
      .addStringOption((option) =>
        option
          .setName("review-title-template")
          .setDescription("Title template for the staff forum post")
          .setMaxLength(100),
      )
      .addIntegerOption((option) =>
        option
          .setName("timeout-minutes")
          .setDescription("Close an unfinished application after this much inactivity")
          .setMinValue(5)
          .setMaxValue(10080),
      )
      .addBooleanOption((option) =>
        option
          .setName("lock-on-decision")
          .setDescription("Lock and archive the applicant thread once decided"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("tokens")
      .setDescription("List the tokens usable in naming templates"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("role-add")
      .setDescription("Add a staff or ping role")
      .addStringOption((option) =>
        option
          .setName("target")
          .setDescription("What the role is used for")
          .setRequired(true)
          .addChoices(...ROLE_TARGET_CHOICES),
      )
      .addRoleOption((option) =>
        option.setName("role").setDescription("The role").setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("role-remove")
      .setDescription("Remove a staff or ping role")
      .addStringOption((option) =>
        option
          .setName("target")
          .setDescription("What the role is used for")
          .setRequired(true)
          .addChoices(...ROLE_TARGET_CHOICES),
      )
      .addRoleOption((option) =>
        option.setName("role").setDescription("The role").setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("acceptance")
      .setDescription("What happens to a member when their application is accepted")
      .addBooleanOption((option) =>
        option
          .setName("rename")
          .setDescription("Set their server nickname to their character name"),
      )
      .addStringOption((option) =>
        option
          .setName("nickname-template")
          .setDescription("Nickname to apply, e.g. {fullname}. See /appconfig tokens")
          .setMaxLength(64),
      )
      .addStringOption((option) =>
        option
          .setName("collect-routing")
          .setDescription("Ask new hires for a bank routing number")
          .addChoices(
            { name: "Off", value: "off" },
            { name: "Paid applicants only", value: "paid" },
            { name: "Volunteers and paid", value: "both" },
          ),
      )
      .addStringOption((option) =>
        option
          .setName("personnel-title-template")
          .setDescription("Title for personnel records filed in a forum")
          .setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("probation-measure")
          .setDescription("What a new hire's probation is counted in")
          .addChoices(...PROBATION_CHOICES),
      )
      .addIntegerOption((option) =>
        option
          .setName("probation-length")
          .setDescription("How many of those end it")
          .setMinValue(1)
          .setMaxValue(1000),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("shifts")
      .setDescription("Where shifts are posted and how reminders work")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Default channel for shift posts and reminders")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addStringOption((option) =>
        option
          .setName("reminders")
          .setDescription("Minutes before, comma separated, e.g. `60,15,0`. 0 means at the start")
          .setMaxLength(60),
      )
      .addIntegerOption((option) =>
        option
          .setName("default-duration")
          .setDescription("Default shift length in minutes")
          .setMinValue(5)
          .setMaxValue(1440),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("meetings")
      .setDescription("Where meetings are posted and minuted")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Default channel for meeting posts")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addChannelOption((option) =>
        option
          .setName("minutes-channel")
          .setDescription("Where minutes are filed (defaults to the meeting post)")
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildForum),
      )
      .addIntegerOption((option) =>
        option
          .setName("default-duration")
          .setDescription("Default meeting length in minutes")
          .setMinValue(5)
          .setMaxValue(1440),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("events")
      .setDescription("Where market events are posted")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Default channel for event posts")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addChannelOption((option) =>
        option
          .setName("public-channel")
          .setDescription("Public announcement channel, with an Interested button")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addIntegerOption((option) =>
        option
          .setName("default-duration")
          .setDescription("Default event length in minutes")
          .setMinValue(5)
          .setMaxValue(1440),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("discipline")
      .setDescription("Where disciplinary records are filed")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Channel for records and activity check results")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addIntegerOption((option) =>
        option
          .setName("activity-check-days")
          .setDescription("Default days to answer an activity check")
          .setMinValue(1)
          .setMaxValue(90),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("incidents")
      .setDescription("Where incident reports go")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Forum or text channel for reports")
          .addChannelTypes(ChannelType.GuildForum, ChannelType.GuildText),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("sales")
      .setDescription("Watch for incoming payments and flag large ones")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Forum or text channel for payment alerts")
          .addChannelTypes(ChannelType.GuildForum, ChannelType.GuildText),
      )
      .addIntegerOption((option) =>
        option
          .setName("threshold")
          .setDescription("Flag payments at or above this many dollars")
          .setMinValue(1)
          .setMaxValue(99999999),
      )
      .addBooleanOption((option) =>
        option
          .setName("post-all")
          .setDescription("Post every payment, not only flagged ones"),
      )
      .addBooleanOption((option) =>
        option.setName("watch").setDescription("Turn the watcher on or off"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("farm")
      .setDescription("Where farm jobs are called out, and how often")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Channel jobs are called out in")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addBooleanOption((option) =>
        option
          .setName("enabled")
          .setDescription("Let jobs come up on their own"),
      )
      .addIntegerOption((option) =>
        option
          .setName("quiet")
          .setDescription("Minutes of quiet after a random job")
          .setMinValue(0)
          .setMaxValue(1440),
      )
      .addIntegerOption((option) =>
        option
          .setName("daily-cap")
          .setDescription("Most jobs in one day. 0 for no limit")
          .setMinValue(0)
          .setMaxValue(50),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("agency")
      .setDescription("Partner organisations, and the roles that mark them")
      .addStringOption((option) =>
        option
          .setName("name")
          .setDescription("The organisation, e.g. SANFIRE")
          .setRequired(true)
          .setMaxLength(60),
      )
      .addRoleOption((option) =>
        option
          .setName("role")
          .setDescription("Role marking their people. Omit to remove the agency"),
      )
      .addBooleanOption((option) =>
        option.setName("remove").setDescription("Take this role off the agency"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("rules")
      .setDescription("Eligibility and re-application rules")
      .addBooleanOption((option) =>
        option
          .setName("enforce-age")
          .setDescription("Reject dates of birth below the minimum age"),
      )
      .addIntegerOption((option) =>
        option
          .setName("volunteer-min-age")
          .setDescription("Minimum age for volunteer applicants")
          .setMinValue(0)
          .setMaxValue(100),
      )
      .addIntegerOption((option) =>
        option
          .setName("paid-min-age")
          .setDescription("Minimum age for paid applicants")
          .setMinValue(0)
          .setMaxValue(100),
      )
      .addIntegerOption((option) =>
        option
          .setName("exempt-min-age")
          .setDescription("Minimum age for exempt applicants")
          .setMinValue(0)
          .setMaxValue(100),
      )
      .addBooleanOption((option) =>
        option
          .setName("hide-exempt")
          .setDescription("Leave the exempt track off the panel entirely"),
      )
      .addBooleanOption((option) =>
        option
          .setName("hide-volunteer")
          .setDescription("Leave the volunteer track off the panel entirely"),
      )
      .addBooleanOption((option) =>
        option
          .setName("allow-multiple-open")
          .setDescription("Let a member hold more than one open application"),
      )
      .addBooleanOption((option) =>
        option
          .setName("allow-reapply")
          .setDescription("Let a member apply again after a decision"),
      )
      .addIntegerOption((option) =>
        option
          .setName("reapply-cooldown-hours")
          .setDescription("Hours a member must wait before re-applying (0 = none)")
          .setMinValue(0)
          .setMaxValue(8760),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("organisation")
      .setDescription("Details used in the background check output")
      .addStringOption((option) =>
        option
          .setName("name")
          .setDescription("Organisation name")
          .setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("url")
          .setDescription("The market's own web page")
          .setMaxLength(400),
      )
      .addStringOption((option) =>
        option
          .setName("signature-title")
          .setDescription("Job title printed under the signature")
          .setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("default-consent-url")
          .setDescription("Pre-filled consent link in the background check modal")
          .setMaxLength(400),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("text")
      .setDescription("Edit the panel wording")
      .addStringOption((option) =>
        option
          .setName("section")
          .setDescription("Which part of the panel to edit")
          .setRequired(true)
          .addChoices(...TEXT_SECTION_CHOICES),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("gtaw")
      .setDescription("Who has connected a GTA:W account, and who hasn't"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("logs")
      .setDescription("Where actions are logged, and how much is logged")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Text channel, an existing thread, or a forum")
          .addChannelTypes(
            ChannelType.GuildText,
            ChannelType.GuildForum,
            ChannelType.PublicThread,
            ChannelType.PrivateThread,
            ChannelType.GuildAnnouncement,
            ChannelType.AnnouncementThread,
          ),
      )
      .addStringOption((option) =>
        option
          .setName("level")
          .setDescription("How much to log")
          .addChoices(
            { name: "Off (log nothing)", value: "off" },
            { name: "Important only (default)", value: "important" },
            { name: "Everything, including minor actions", value: "all" },
          ),
      )
      .addStringOption((option) =>
        option
          .setName("thread-name")
          .setDescription("Name of the thread opened in a forum")
          .setMaxLength(100),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("reset-text")
      .setDescription(
        "Reset only the panel wording to the built-in defaults, keeping channels, roles and rules",
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("setup-tags")
      .setDescription("Create forum tags for each status so posts are tagged automatically"),
  )
  .addSubcommand((sub) =>
    sub.setName("show").setDescription("Show the current configuration"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("purge")
      .setDescription("SERVER OWNER ONLY: permanently delete this server's data")
      .addStringOption((option) =>
        option
          .setName("scope")
          .setDescription("What to delete")
          .setRequired(true)
          .addChoices(
            {
              name: "Applications and personnel records (keeps settings)",
              value: "applications",
            },
            { name: "Everything, including all settings", value: "everything" },
          ),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("reset")
      .setDescription("Reset all configuration back to defaults")
      .addBooleanOption((option) =>
        option
          .setName("confirm")
          .setDescription("Set to true to confirm. This cannot be undone")
          .setRequired(true),
      ),
  );

const EMPLOYMENT_STATUS_CHOICES = EMPLOYMENT_STATUSES.map((status) => ({
  name: `${EMPLOYMENT_STATUS_META[status].emoji} ${EMPLOYMENT_STATUS_META[status].label}`,
  value: status,
}));

const EDITABLE_FIELD_CHOICES = [
  { name: "Title", value: "title" },
  { name: "First Name", value: "first_name" },
  { name: "Surname", value: "surname" },
  { name: "Date of Birth", value: "dob" },
  { name: "Address", value: "address" },
  { name: "City", value: "city" },
  { name: "State", value: "state" },
  { name: "Phone Number", value: "phone" },
  { name: "Gender", value: "gender" },
  { name: "Race", value: "race" },
];

export const personnelCommand = new SlashCommandBuilder()
  .setName("personnel")
  .setDescription("Personnel records: promotions, standing and the roster")
  .addSubcommand((sub) =>
    sub
      .setName("view")
      .setDescription("Show someone's personnel record")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("roster")
      .setDescription("List everyone taken on")
      .addStringOption((option) =>
        option
          .setName("status")
          .setDescription("Only show people with this standing")
          .addChoices(...EMPLOYMENT_STATUS_CHOICES),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("promote")
      .setDescription("Change someone's position")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("position")
          .setDescription("Their new position")
          .setRequired(true)
          .setAutocomplete(true)
          .setMaxLength(80),
      )
      .addStringOption((option) =>
        option.setName("note").setDescription("Reason, for the record").setMaxLength(300),
      )
      .addBooleanOption((option) =>
        option
          .setName("lateral")
          .setDescription("Record as a sideways move rather than a promotion"),
      )
      .addBooleanOption((option) =>
        option
          .setName("keep_previous")
          .setDescription("They'll still do their old job too: keep it as a second job"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("second-job")
      .setDescription("A job someone still does alongside their position")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("position")
          .setDescription("The second job; leave empty to take it away")
          .setAutocomplete(true)
          .setMaxLength(80),
      )
      .addStringOption((option) =>
        option.setName("note").setDescription("Reason, for the record").setMaxLength(300),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("status")
      .setDescription("Mark someone active, suspended, resigned, terminated…")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("status")
          .setDescription("Their new standing")
          .setRequired(true)
          .addChoices(...EMPLOYMENT_STATUS_CHOICES),
      )
      .addStringOption((option) =>
        option.setName("note").setDescription("Reason, for the record").setMaxLength(300),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("note")
      .setDescription("Add a note to someone's service history")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("note")
          .setDescription("What to record")
          .setRequired(true)
          .setMaxLength(300),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("edit")
      .setDescription("Correct a detail on someone's record")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("field")
          .setDescription("Which detail")
          .setRequired(true)
          .addChoices(...EDITABLE_FIELD_CHOICES),
      )
      .addStringOption((option) =>
        option
          .setName("value")
          .setDescription("The corrected value")
          .setRequired(true)
          .setMaxLength(200),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("discipline")
      .setDescription("Record a warning, suspension or commendation")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("type")
          .setDescription("What kind of record")
          .setRequired(true)
          .addChoices(...DISCIPLINARY_CHOICES),
      )
      .addStringOption((option) =>
        option
          .setName("reason")
          .setDescription("Why. The member is shown this")
          .setRequired(true)
          .setMaxLength(1000),
      )
      .addStringOption((option) =>
        option
          .setName("notes")
          .setDescription("Internal notes, not shown to the member")
          .setMaxLength(1000),
      )
      .addIntegerOption((option) =>
        option
          .setName("expires-days")
          .setDescription("Days until it lapses. Omit to keep it permanent")
          .setMinValue(1)
          .setMaxValue(3650),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("record")
      .setDescription("Show someone's disciplinary record")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("rescind")
      .setDescription("Withdraw a disciplinary record")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Record ID").setRequired(true).setMinValue(1),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Why").setMaxLength(300),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("activity-check")
      .setDescription("((OOC)) Ask a member whether they are still around")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addIntegerOption((option) =>
        option
          .setName("days")
          .setDescription("Days to reply before they are flagged")
          .setMinValue(1)
          .setMaxValue(90),
      )
      .addStringOption((option) =>
        option
          .setName("note")
          .setDescription("Anything to add to the message")
          .setMaxLength(500),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("track")
      .setDescription("Move someone between the Volunteer, Paid and Exempt tracks")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("track")
          .setDescription("Which track they should be on")
          .setRequired(true)
          .addChoices(
            { name: "Volunteer (no payroll)", value: "volunteer" },
            { name: "Paid (salaried)", value: "paid" },
            { name: "Exempt (no payroll)", value: "exempt" },
          ),
      )
      .addStringOption((option) =>
        option
          .setName("position")
          .setDescription("Set their position at the same time")
          .setAutocomplete(true)
          .setMaxLength(80),
      )
      .addStringOption((option) =>
        option
          .setName("note")
          .setDescription("Why, for the service history")
          .setMaxLength(300),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("ooc")
      .setDescription("((OOC)) Record forum name, Discord handle and timezone")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("probation")
      .setDescription("HR or management — see or set one person's probation terms")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("measure")
          .setDescription("What theirs is counted in. Leave out to just see it")
          .addChoices(...PROBATION_CHOICES),
      )
      .addIntegerOption((option) =>
        option
          .setName("length")
          .setDescription("How many of those end it")
          .setMinValue(1)
          .setMaxValue(1000),
      )
      .addBooleanOption((option) =>
        option
          .setName("default")
          .setDescription("Put them back on the organisation's terms"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("rebuild-records")
      .setDescription("Rewrite filed records to the current layout, after a preview")
      .addStringOption((option) =>
        option
          .setName("status")
          .setDescription("Only this standing")
          .addChoices(...EMPLOYMENT_STATUS_CHOICES),
      )
      .addBooleanOption((option) =>
        option
          .setName("rename")
          .setDescription("Also re-title threads from the current template"),
      )
      .addBooleanOption((option) =>
        option
          .setName("include-former")
          .setDescription("Include resigned, terminated and retired staff"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("activity-sweep")
      .setDescription("((OOC)) Check the whole roster at once, after a preview")
      .addStringOption((option) =>
        option
          .setName("status")
          .setDescription("Only this standing. Defaults to Active and Probation")
          .addChoices(...EMPLOYMENT_STATUS_CHOICES),
      )
      .addIntegerOption((option) =>
        option
          .setName("days")
          .setDescription("Days to reply before they are flagged")
          .setMinValue(1)
          .setMaxValue(90),
      )
      .addIntegerOption((option) =>
        option
          .setName("quiet-days")
          .setDescription("Skip anyone checked this recently (default 30)")
          .setMinValue(0)
          .setMaxValue(365),
      )
      .addStringOption((option) =>
        option
          .setName("note")
          .setDescription("Anything to add to every message")
          .setMaxLength(500),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("activity-report")
      .setDescription("((OOC)) Who answered their check, and who didn't")
      .addIntegerOption((option) =>
        option
          .setName("days")
          .setDescription("How far back to look (default 30)")
          .setMinValue(1)
          .setMaxValue(365),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("add")
      .setDescription("Open a record for someone taken on before the bot existed")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("position")
          .setDescription("Their position")
          .setRequired(true)
          .setAutocomplete(true)
          .setMaxLength(80),
      )
      .addStringOption((option) =>
        option
          .setName("track")
          .setDescription("Paid or volunteer (defaults to paid)")
          .addChoices(
            { name: "Paid", value: "paid" },
            { name: "Volunteer", value: "volunteer" },
            { name: "Exempt", value: "exempt" },
          ),
      ),
  );

const ATTENDANCE_STATUS_CHOICES = ATTENDANCE_STATUSES.map((status) => ({
  name: `${ATTENDANCE_META[status].emoji} ${ATTENDANCE_META[status].label}`,
  value: status,
}));

export const shiftCommand = new SlashCommandBuilder()
  .setName("shift")
  .setDescription("Schedule shifts and record who turned up")
  .addSubcommand((sub) =>
    sub
      .setName("create")
      .setDescription("Post a shift for people to sign up to")
      .addStringOption((option) =>
        option
          .setName("title")
          .setDescription("What's happening")
          .setRequired(true)
          .setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("starts")
          .setDescription("UTC, the server's time: `7pm`, `19:00`, `in 2h` or `20/AUG/2026 7pm`")
          .setRequired(true)
          .setMaxLength(40),
      )
      .addStringOption((option) =>
        option
          .setName("duration")
          .setDescription("How long, e.g. `90`, `1h30m`, `2h` (default 2h)")
          .setMaxLength(20),
      )
      .addStringOption((option) =>
        option
          .setName("description")
          .setDescription("Extra detail for the post")
          .setMaxLength(1000),
      )
      .addStringOption((option) =>
        option
          .setName("location")
          .setDescription("Where it's happening, in character")
          .setMaxLength(100),
      )
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Where to post it (defaults to the configured channel)")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addBooleanOption((option) =>
        option
          .setName("cap-exempt")
          .setDescription("Board only — pay this one outside the position's cap"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("list")
      .setDescription("Upcoming shifts")
      .addBooleanOption((option) =>
        option.setName("past").setDescription("Show shifts that have already run"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("view")
      .setDescription("Show one shift and its sign-ups")
      .addIntegerOption((option) =>
        option
          .setName("id")
          .setDescription("Shift ID")
          .setRequired(true)
          .setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("edit")
      .setDescription("Change a shift already posted. Anything left out stays as it is")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Shift ID").setRequired(true).setMinValue(1),
      )
      .addStringOption((option) =>
        option.setName("title").setDescription("A new title").setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("starts")
          .setDescription("A new start in UTC, the server's time, like `7pm`. Everyone coming is told")
          .setMaxLength(60),
      )
      .addStringOption((option) =>
        option
          .setName("duration")
          .setDescription("A new length, e.g. `3h` or `180`")
          .setMaxLength(20),
      )
      .addStringOption((option) =>
        option
          .setName("location")
          .setDescription("A new place. Everyone coming is told. Send a dash to clear it")
          .setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("description")
          .setDescription("New wording. Send a dash to clear it")
          .setMaxLength(1500),
      )
      .addBooleanOption((option) =>
        option
          .setName("cap-exempt")
          .setDescription("Board only — pay this one outside the position's cap"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("cancel")
      .setDescription("Cancel a shift and tell everyone signed up")
      .addIntegerOption((option) =>
        option
          .setName("id")
          .setDescription("Shift ID")
          .setRequired(true)
          .setMinValue(1),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Why").setMaxLength(300),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("conclude")
      .setDescription("Close sign-ups and ask for attendance, once it's happened")
      .addIntegerOption((option) =>
        option
          .setName("id")
          .setDescription("Shift ID")
          .setRequired(true)
          .setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("attendance")
      .setDescription("Record or correct one person's attendance")
      .addIntegerOption((option) =>
        option
          .setName("id")
          .setDescription("Shift ID")
          .setRequired(true)
          .setMinValue(1),
      )
      .addUserOption((option) =>
        option.setName("user").setDescription("Who").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("status")
          .setDescription("What happened")
          .setRequired(true)
          .addChoices(...ATTENDANCE_STATUS_CHOICES),
      )
      .addStringOption((option) =>
        option
          .setName("minutes")
          .setDescription("Time to credit, e.g. `45` or `1h` (defaults to the shift length)")
          .setMaxLength(20),
      )
      .addStringOption((option) =>
        option.setName("note").setDescription("For the record").setMaxLength(200),
      )
      .addStringOption((option) =>
        option
          .setName("on-behalf-of")
          .setDescription("Partner organisation they attended for, if not ours")
          .setMaxLength(60),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("totals")
      .setDescription("Credited time per person, for payouts")
      .addIntegerOption((option) =>
        option
          .setName("days")
          .setDescription("Only count the last N days")
          .setMinValue(1)
          .setMaxValue(3650),
      )
      .addUserOption((option) =>
        option.setName("user").setDescription("Just one person"),
      ),
  );

export const treasuryCommand = new SlashCommandBuilder()
  .setName("treasury")
  .setDescription("Salaries and payment runs")
  .addSubcommand((sub) =>
    sub
      .setName("generate")
      .setDescription("Build a payment run and the bulk transfer CSV")
      .addStringOption((option) =>
        option
          .setName("period")
          .setDescription("last (default), current, a month like AUG/2026, or a week like 2026-W33")
          .setMaxLength(12),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("confirm")
      .setDescription("Mark a run paid after uploading its CSV")
      .addIntegerOption((option) =>
        option.setName("run").setDescription("Run ID").setRequired(true).setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("cancel")
      .setDescription("Throw away a drafted run. Only works before it is settled")
      .addIntegerOption((option) =>
        option.setName("run").setDescription("Run ID").setRequired(true).setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("pay")
      .setDescription("Send a run through Fleeca directly (needs an API key)")
      .addIntegerOption((option) =>
        option.setName("run").setDescription("Run ID").setRequired(true).setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("send")
      .setDescription("Pay one person outside payroll: a bonus, expense or reimbursement")
      .addIntegerOption((option) =>
        option
          .setName("amount")
          .setDescription("Whole dollars")
          .setRequired(true)
          .setMinValue(1)
          .setMaxValue(99999999),
      )
      .addUserOption((option) =>
        option
          .setName("user")
          .setDescription("Who to pay. Uses the routing number on their record"),
      )
      .addStringOption((option) =>
        option
          .setName("routing")
          .setDescription("Pay a routing number directly, for anyone without a record")
          .setMaxLength(32),
      )
      .addStringOption((option) =>
        option
          .setName("reason")
          .setDescription("What it's for. Appears on the transfer")
          .setMaxLength(200),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("expense")
      .setDescription("Write down money spent, for the Budget")
      .addIntegerOption((option) =>
        option.setName("amount").setDescription("Whole dollars").setRequired(true).setMinValue(1).setMaxValue(99999999),
      )
      .addStringOption((option) =>
        option
          .setName("category")
          .setDescription("What kind of spending: Supplies, Fuel, Equipment…")
          .setRequired(true)
          .setMaxLength(60)
          .setAutocomplete(true),
      )
      .addStringOption((option) =>
        option.setName("for").setDescription("What it was for").setRequired(true).setMaxLength(300),
      )
      .addStringOption((option) => option.setName("paid-to").setDescription("Who was paid").setMaxLength(100))
      .addStringOption((option) =>
        option.setName("receipt").setDescription("A link to the receipt or screenshot").setMaxLength(500),
      )
      .addStringOption((option) =>
        option.setName("date").setDescription("When it was spent: DD/MMM/YYYY. Today if left out").setMaxLength(20),
      ),
  )
  .addSubcommand((sub) =>
    sub.setName("runs").setDescription("Past and pending payment runs"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("sales")
      .setDescription("Money that has come in through payment links")
      .addBooleanOption((option) =>
        option.setName("flagged").setDescription("Only large payments"),
      )
      .addIntegerOption((option) =>
        option
          .setName("days")
          .setDescription("Only the last N days")
          .setMinValue(1)
          .setMaxValue(365),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("payment-link")
      .setDescription("Create a payment link to give a customer (needs an API key)")
      .addIntegerOption((option) =>
        option
          .setName("amount")
          .setDescription("Whole dollars")
          .setRequired(true)
          .setMinValue(1)
          .setMaxValue(99999999),
      )
      .addStringOption((option) =>
        option
          .setName("description")
          .setDescription("What it's for. Shown to the payer and on the alert")
          .setMaxLength(200),
      )
      .addBooleanOption((option) =>
        option
          .setName("sandbox")
          .setDescription("Make a test link instead: completes instantly and moves no money"),
      ),
  )
  .addSubcommand((sub) =>
    sub.setName("balance").setDescription("Merchant account balance (needs an API key)"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("salary")
      .setDescription("Set what a position earns per shift, meeting, event or application")
      .addStringOption((option) =>
        option
          .setName("position")
          .setDescription("The position")
          .setRequired(true)
          .setAutocomplete(true)
          .setMaxLength(80),
      )
      // All optional, and only what's given is changed. The full scale has
      // seven figures per position, which is what the dashboard is for.
      .addIntegerOption((option) =>
        option
          .setName("per-shift")
          .setDescription("Dollars per shift attended")
          .setMinValue(0)
          .setMaxValue(100000000),
      )
      .addIntegerOption((option) =>
        option
          .setName("per-meeting")
          .setDescription("Dollars per meeting attended")
          .setMinValue(0)
          .setMaxValue(100000000),
      )
      .addIntegerOption((option) =>
        option
          .setName("per-event")
          .setDescription("Dollars per event attended")
          .setMinValue(0)
          .setMaxValue(100000000),
      )
      .addIntegerOption((option) =>
        option
          .setName("per-application")
          .setDescription("Dollars per application closed, for Human Resources")
          .setMinValue(0)
          .setMaxValue(100000000),
      )
      .addIntegerOption((option) =>
        option
          .setName("cap")
          .setDescription("Ceiling on shift and event pay per period. 0 is uncapped")
          .setMinValue(0)
          .setMaxValue(100000000),
      )
      .addIntegerOption((option) =>
        option
          .setName("meeting-cap")
          .setDescription("Ceiling on meeting pay per period. 0 is uncapped")
          .setMinValue(0)
          .setMaxValue(100000000),
      )
      .addIntegerOption((option) =>
        option
          .setName("application-cap")
          .setDescription("Ceiling on application pay per period. 0 is uncapped")
          .setMinValue(0)
          .setMaxValue(100000000),
      )
      .addBooleanOption((option) =>
        option
          .setName("clear")
          .setDescription("Remove this position's pay entirely"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("override")
      .setDescription("Give one person a salary that overrides their position")
      .addUserOption((option) =>
        option.setName("user").setDescription("The member").setRequired(true),
      )
      .addIntegerOption((option) =>
        option
          .setName("amount")
          .setDescription("Whole dollars per period. 0 returns them to their position")
          .setRequired(true)
          .setMinValue(0)
          .setMaxValue(100000000),
      ),
  )
  .addSubcommand((sub) =>
    sub.setName("rates").setDescription("Show configured salaries"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("settings")
      .setDescription("Pay period, minimum hours and the CSV comment")
      .addStringOption((option) =>
        option
          .setName("period")
          .setDescription("How often salaries are paid")
          .addChoices(
            { name: "Weekly (7-day window)", value: "weekly" },
            { name: "Monthly (30-day window)", value: "monthly" },
          ),
      )
      .addIntegerOption((option) =>
        option
          .setName("min-minutes")
          .setDescription("Credited minutes needed to be paid (1 = any shift)")
          .setMinValue(0)
          .setMaxValue(10080),
      ),
  );

export const incidentCommand = new SlashCommandBuilder()
  .setName("incident")
  .setDescription("Report and handle incidents")
  .addSubcommand((sub) =>
    sub.setName("report").setDescription("Report an incident. Anyone may do this"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("list")
      .setDescription("List reported incidents")
      .addStringOption((option) =>
        option
          .setName("status")
          .setDescription("Only this status")
          .addChoices(...INCIDENT_CHOICES),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("view")
      .setDescription("Show one incident in full")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Incident number").setRequired(true).setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("status")
      .setDescription("Change an incident's status")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Incident number").setRequired(true).setMinValue(1),
      )
      .addStringOption((option) =>
        option
          .setName("status")
          .setDescription("New status")
          .setRequired(true)
          .addChoices(...INCIDENT_CHOICES),
      )
      .addStringOption((option) =>
        option
          .setName("outcome")
          .setDescription("How it was handled")
          .addChoices(...INCIDENT_OUTCOME_CHOICES),
      )
      .addStringOption((option) =>
        option
          .setName("action-taken")
          .setDescription("What was done about it, in your own words")
          .setMaxLength(1000),
      ),
  );

/**
 * Market events.
 *
 * Rides the shift engine like meetings do, and exists as its own kind because
 * payroll treats it differently: it counts towards a field role's weekly cap,
 * and Human Resources is paid for events but not for shifts.
 */
export const eventCommand = new SlashCommandBuilder()
  .setName("event")
  .setDescription("Market events")
  .addSubcommand((sub) =>
    sub
      .setName("schedule")
      .setDescription("Post an event for people to sign up to")
      .addStringOption((option) =>
        option.setName("title").setDescription("What it is").setRequired(true).setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("starts")
          .setDescription("When workers arrive, UTC (server time): `7pm`, `19:00`, `in 2h`, `20/AUG/2026 7pm`")
          .setRequired(true)
          .setMaxLength(60),
      )
      .addStringOption((option) =>
        option
          .setName("duration")
          .setDescription("How long, from when workers arrive: `3h` or `180` (defaults to the configured length)")
          .setMaxLength(20),
      )
      .addStringOption((option) =>
        option
          .setName("public-arrival")
          .setDescription("If after the workers: when the public arrive, like `8pm` or `1h` after. UTC (server time)")
          .setMaxLength(60),
      )
      .addStringOption((option) =>
        option.setName("description").setDescription("What is happening, for staff").setMaxLength(1500),
      )
      .addStringOption((option) =>
        option
          .setName("public-description")
          .setDescription("What the public reads, on the website and the public post")
          .setMaxLength(1500),
      )
      .addStringOption((option) =>
        option.setName("location").setDescription("Where it is being held").setMaxLength(100),
      )
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Where to post it (defaults to the configured channel)")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addBooleanOption((option) =>
        option
          .setName("cap-exempt")
          .setDescription("Board only — pay this one outside the position's cap"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("list")
      .setDescription("Upcoming events")
      .addBooleanOption((option) =>
        option.setName("past").setDescription("Show events already held"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("view")
      .setDescription("Show one event and who is coming")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Event ID").setRequired(true).setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("edit")
      .setDescription("Change an event already posted. Anything left out stays as it is")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Event ID").setRequired(true).setMinValue(1),
      )
      .addStringOption((option) =>
        option.setName("title").setDescription("A new title").setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("starts")
          .setDescription("When workers now arrive, UTC (server time), like `7pm`. Everyone coming is told")
          .setMaxLength(60),
      )
      .addStringOption((option) =>
        option
          .setName("duration")
          .setDescription("A new length, e.g. `3h` or `180`")
          .setMaxLength(20),
      )
      .addStringOption((option) =>
        option
          .setName("public-arrival")
          .setDescription("When the public now arrive, like `8pm` or `1h` after the workers. A dash: with them")
          .setMaxLength(60),
      )
      .addStringOption((option) =>
        option
          .setName("location")
          .setDescription("A new place. Everyone coming is told. Send a dash to clear it")
          .setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("description")
          .setDescription("New wording. Send a dash to clear it")
          .setMaxLength(1500),
      )
      .addStringOption((option) =>
        option
          .setName("public-description")
          .setDescription("New wording for the public. Send a dash to clear it")
          .setMaxLength(1500),
      )
      .addBooleanOption((option) =>
        option
          .setName("cap-exempt")
          .setDescription("Board only — pay this one outside the position's cap"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("cancel")
      .setDescription("Cancel an event and tell everyone signed up")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Event ID").setRequired(true).setMinValue(1),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Why").setMaxLength(300),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("conclude")
      .setDescription("Close sign-ups and ask for attendance, once it's been held")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Event ID").setRequired(true).setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("attendance")
      .setDescription("Record or correct one person's attendance")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Event ID").setRequired(true).setMinValue(1),
      )
      .addUserOption((option) =>
        option.setName("user").setDescription("Who").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("status")
          .setDescription("What happened")
          .setRequired(true)
          .addChoices(...ATTENDANCE_STATUS_CHOICES),
      )
      .addStringOption((option) =>
        option
          .setName("minutes")
          .setDescription("Time to credit, e.g. `90` or `2h` (defaults to the event length)")
          .setMaxLength(20),
      )
      .addStringOption((option) =>
        option.setName("note").setDescription("For the record").setMaxLength(200),
      )
      .addStringOption((option) =>
        option
          .setName("on-behalf-of")
          .setDescription("Partner organisation they attended for, if not ours")
          .setMaxLength(60),
      ),
  );

export const meetingCommand = new SlashCommandBuilder()
  .setName("meeting")
  .setDescription("Management and board meetings")
  .addSubcommand((sub) =>
    sub
      .setName("schedule")
      .setDescription("Post a meeting for people to sign up to")
      .addStringOption((option) =>
        option.setName("title").setDescription("What the meeting is").setRequired(true).setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("starts")
          .setDescription("UTC, the server's time: `7pm`, `19:00`, `in 2h` or `20/AUG/2026 7pm`")
          .setRequired(true)
          .setMaxLength(40),
      )
      .addStringOption((option) =>
        option.setName("duration").setDescription("How long, e.g. `60`, `1h30m` (default 1h)").setMaxLength(20),
      )
      .addStringOption((option) =>
        option.setName("agenda").setDescription("Agenda or purpose").setMaxLength(1000),
      )
      .addStringOption((option) =>
        option.setName("location").setDescription("Where it is being held").setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("for")
          .setDescription("Only these positions may sign up, comma-separated (default: everybody)")
          .setAutocomplete(true)
          .setMaxLength(400),
      )
      .addRoleOption((option) =>
        option.setName("ping").setDescription("Ping this role instead of the usual"),
      )
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Where to post it (defaults to the configured channel)")
          .addChannelTypes(ChannelType.GuildText),
      )
      .addBooleanOption((option) =>
        option
          .setName("cap-exempt")
          .setDescription("Board only — pay this one outside the position's cap"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("list")
      .setDescription("Upcoming meetings")
      .addBooleanOption((option) =>
        option.setName("past").setDescription("Show meetings already held"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("view")
      .setDescription("Show one meeting and who is attending")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Meeting ID").setRequired(true).setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("edit")
      .setDescription("Change a meeting already posted. Anything left out stays as it is")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Meeting ID").setRequired(true).setMinValue(1),
      )
      .addStringOption((option) =>
        option.setName("title").setDescription("A new title").setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("starts")
          .setDescription("A new start in UTC, the server's time, like `7pm`. Everyone coming is told")
          .setMaxLength(60),
      )
      .addStringOption((option) =>
        option
          .setName("duration")
          .setDescription("A new length, e.g. `3h` or `180`")
          .setMaxLength(20),
      )
      .addStringOption((option) =>
        option
          .setName("location")
          .setDescription("A new place. Everyone coming is told. Send a dash to clear it")
          .setMaxLength(100),
      )
      .addStringOption((option) =>
        option
          .setName("for")
          .setDescription("Only these positions, comma-separated. Send a dash for everybody")
          .setAutocomplete(true)
          .setMaxLength(400),
      )
      .addRoleOption((option) =>
        option.setName("ping").setDescription("Ping this role instead of the usual"),
      )
      .addBooleanOption((option) =>
        option.setName("usual-ping").setDescription("Go back to the usual ping"),
      )
      .addStringOption((option) =>
        option
          .setName("description")
          .setDescription("New wording. Send a dash to clear it")
          .setMaxLength(1500),
      )
      .addBooleanOption((option) =>
        option
          .setName("cap-exempt")
          .setDescription("Board only — pay this one outside the position's cap"),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("cancel")
      .setDescription("Cancel a meeting and tell everyone attending")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Meeting ID").setRequired(true).setMinValue(1),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Why").setMaxLength(300),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("conclude")
      .setDescription("Close sign-ups and ask for attendance, once it's been held")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Meeting ID").setRequired(true).setMinValue(1),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("minutes")
      .setDescription("Write up what was decided")
      .addIntegerOption((option) =>
        option.setName("id").setDescription("Meeting ID").setRequired(true).setMinValue(1),
      )
      .addStringOption((option) =>
        option.setName("notes").setDescription("The minutes").setRequired(true).setMaxLength(3000),
      ),
  );

export const logsCommand = new SlashCommandBuilder()
  .setName("logs")
  .setDescription("Recent actions taken through the bot")
  .addUserOption((option) =>
    option.setName("user").setDescription("Only actions by this person"),
  )
  .addStringOption((option) =>
    option
      .setName("area")
      .setDescription("Only this kind of action")
      .addChoices(
        { name: "Applications", value: "application" },
        { name: "Personnel", value: "personnel" },
        { name: "Shifts", value: "shift" },
        { name: "Meetings", value: "meeting" },
        { name: "Events", value: "event" },
        { name: "Payroll", value: "treasury" },
        { name: "Dashboard (sign-ins and record views)", value: "web" },
        { name: "Configuration", value: "config" },
      ),
  )
  .addIntegerOption((option) =>
    option
      .setName("limit")
      .setDescription("How many to show (default 15, max 50)")
      .setMinValue(1)
      .setMaxValue(50),
  );

export const helpCommand = new SlashCommandBuilder()
  .setName("help")
  .setDescription("How to use the application system")
  .addStringOption((option) =>
    option
      .setName("topic")
      .setDescription("What you'd like help with")
      .addChoices(...HELP_TOPIC_CHOICES),
  )
  .addBooleanOption((option) =>
    option
      .setName("public")
      .setDescription("Post it in the channel for everyone (staff only)"),
  );

export const aboutCommand = new SlashCommandBuilder()
  .setName("about")
  .setDescription("Version and credits");

/**
 * The clock, and a converter.
 *
 * Open to everybody: the people most likely to need it are the ones working
 * out what a shift posted for 19:00 UTC is where they live, and that is
 * nobody's permission to grant. With no options it's the clock as it always
 * was; the options turn a time into UTC or out of it.
 */
export const timeCommand = new SlashCommandBuilder()
  .setName("time")
  .setDescription("The time in UTC and where you are, or convert a time")
  .addBooleanOption((option) =>
    option.setName("now").setDescription("Use my current time and show it in UTC"),
  )
  .addStringOption((option) =>
    option
      .setName("time")
      .setDescription("A time to convert: 7pm, 19:30, tomorrow 8am, 06/DEC 7pm")
      .setMaxLength(40),
  )
  .addStringOption((option) =>
    option
      .setName("from")
      .setDescription("Which way to convert the time (default: my time → UTC)")
      .addChoices(
        { name: "My time → UTC", value: "mine" },
        { name: "UTC → my time", value: "utc" },
      ),
  )
  .addStringOption((option) =>
    option
      .setName("timezone")
      .setDescription("Where you are: EST, GMT+1, +5:30, Europe/London. Remembered for next time.")
      .setMaxLength(60),
  );

export const dashboardCommand = new SlashCommandBuilder()
  .setName("dashboard")
  .setDescription("Get the link to the staff dashboard")
  .addBooleanOption((option) =>
    option
      .setName("public")
      .setDescription("Post it in the channel for everyone (staff only)"),
  );

/**
 * Which character you are acting as.
 *
 * Open to everybody, like `/dashboard`: it acts on your own link and nobody
 * else's, and the members who most need it are the ones with no permissions.
 */
export const characterCommand = new SlashCommandBuilder()
  .setName("character")
  .setDescription("Choose which of your GTA:W characters you're acting as")
  .addSubcommand((sub) =>
    sub.setName("show").setDescription("Who you're currently acting as"),
  )
  .addSubcommand((sub) =>
    sub.setName("switch").setDescription("Act as a different character"),
  );

/**
 * Linking the website's GTA:World sign-in to a Discord account.
 *
 * Open to everybody: an applicant from the website has no roles yet, and the
 * code only ever links the account that runs it.
 */
export const linkCommand = new SlashCommandBuilder()
  .setName("link")
  .setDescription("Link your GTA:World account from our website to this Discord account")
  .addStringOption((option) =>
    option
      .setName("code")
      .setDescription("The code the website showed you, like ABCD-EFGH")
      .setRequired(true)
      .setMinLength(8)
      .setMaxLength(12),
  );

/**
 * Your own employment.
 *
 * Open to everybody with a personnel record, so no default member permission:
 * the bot checks the record instead, and setting one here would hide the
 * command from exactly the members it exists for.
 */
export const employmentCommand = new SlashCommandBuilder()
  .setName("employment")
  .setDescription("Your own employment: earnings, leave, reimbursements and resigning")
  .addSubcommand((sub) =>
    sub
      .setName("view")
      .setDescription("What you've earned, what's owed, and where you stand"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("leave")
      .setDescription("Step back: a leave of absence, a long-term one, or reduced activity")
      .addStringOption((option) =>
        option
          .setName("kind")
          .setDescription("Which one you're filing")
          .setRequired(true)
          .addChoices(...LEAVE_CHOICE_OPTIONS),
      ),
  )
  .addSubcommand((sub) =>
    sub.setName("return").setDescription("End your leave or reduced activity"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("resign")
      .setDescription("Ask management to accept your resignation")
      .addStringOption((option) =>
        option
          .setName("reason")
          .setDescription("Why, if you'd like to say")
          .setMaxLength(300),
      ),
 )
  .addSubcommand((sub) =>
    sub
      .setName("reimburse")
      .setDescription("Ask for money back that you spent for us, like supplies for the market stalls")
      .addIntegerOption((option) =>
        option.setName("amount").setDescription("Whole dollars").setRequired(true).setMinValue(1).setMaxValue(99999999),
      )
      .addStringOption((option) =>
        option.setName("for").setDescription("What you bought, and for what").setRequired(true).setMaxLength(300),
      )
      .addStringOption((option) =>
        option
          .setName("category")
          .setDescription("What kind of spending: Supplies, Fuel, Equipment…")
          .setMaxLength(60)
          .setAutocomplete(true),
      )
      .addStringOption((option) =>
        option.setName("receipt").setDescription("A link to the receipt or screenshot").setMaxLength(500),
      )
      .addStringOption((option) =>
        option.setName("date").setDescription("When you spent it: DD/MMM/YYYY. Today if left out").setMaxLength(20),
      ),
  );

/** Shared by every subcommand that names a job. */
const jobId = (option: SlashCommandIntegerOption) =>
  option.setName("id").setDescription("The job's number").setRequired(true);

export const farmTaskCommand = new SlashCommandBuilder()
  .setName("farmtask")
  .setDescription("Jobs around the farm, called out to whoever is on")
  .addSubcommand((sub) =>
    sub
      .setName("add")
      .setDescription("Write a new job. Set when it comes up afterwards"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("edit")
      .setDescription("Change when a job comes up, or rewrite it")
      .addIntegerOption(jobId)
      .addStringOption((option) =>
        option
          .setName("trigger")
          .setDescription("What brings it up")
          .addChoices(
            { name: "By chance, through the day", value: "chance" },
            { name: "Every day, at a set time", value: "daily" },
            { name: "Weekly, on the days you pick", value: "weekly" },
            { name: "Monthly, on one day of the month", value: "monthly" },
            { name: "Every so often, on a cycle", value: "interval" },
            { name: "Only when someone calls it", value: "manual" },
          ),
      )
      .addIntegerOption((option) =>
        option
          .setName("chance")
          .setDescription("For 'by chance': the chance in any hour, 1 to 100")
          .setMinValue(1)
          .setMaxValue(100),
      )
      .addStringOption((option) =>
        option
          .setName("at")
          .setDescription("Time of day for daily, weekly or monthly: HH:MM UTC")
          .setMaxLength(5),
      )
      .addIntegerOption((option) =>
        option
          .setName("day")
          .setDescription("For monthly: which day, 1 to 28")
          .setMinValue(1)
          .setMaxValue(28),
      )
      .addStringOption((option) =>
        option
          .setName("season")
          .setDescription("Times of year, e.g. spring or spring,summer or custom")
          .setMaxLength(60),
      )
      .addStringOption((option) =>
        option
          .setName("season-from")
          .setDescription("For a custom season: DD/MMM, e.g. 20/AUG (or 08/20)")
          .setMaxLength(12),
      )
      .addStringOption((option) =>
        option
          .setName("season-until")
          .setDescription("For a custom season: DD/MMM, e.g. 31/OCT (or 10/31)")
          .setMaxLength(12),
      )
      .addStringOption((option) =>
        option
          .setName("area")
          .setDescription("Area of the farm, for grouping the list")
          .setMaxLength(60),
      )
      .addStringOption((option) =>
        option
          .setName("agencies")
          .setDescription("Partner organisations to call on, e.g. SANFIRE")
          .setMaxLength(120),
      )
      .addIntegerOption((option) =>
        option
          .setName("every")
          .setDescription("For 'on a cycle': minutes between one and the next")
          .setMinValue(15)
          .setMaxValue(20160),
      )
      .addStringOption((option) =>
        option
          .setName("from")
          .setDescription("Earliest it may come up, HH:MM UTC")
          .setMaxLength(5),
      )
      .addStringOption((option) =>
        option
          .setName("until")
          .setDescription("Latest it may come up, HH:MM UTC")
          .setMaxLength(5),
      )
      .addStringOption((option) =>
        option
          .setName("days")
          .setDescription("Days it may come up, e.g. mon,wed,fri")
          .setMaxLength(60),
      )
      .addIntegerOption((option) =>
        option
          .setName("cooldown")
          .setDescription("Minutes before this one may come up again")
          .setMinValue(0)
          .setMaxValue(20160),
      )
      .addStringOption((option) =>
        option
          .setName("urgency")
          .setDescription("How much it wants attention")
          .addChoices(
            { name: "Routine", value: "routine" },
            { name: "Wants doing today", value: "timely" },
            { name: "Needs someone now", value: "urgent" },
          ),
      )
      .addStringOption((option) =>
        option
          .setName("who")
          .setDescription("An open call, or one person picked at random")
          .addChoices(
            { name: "Open call to everyone named", value: "anyone" },
            { name: "One person, picked at random", value: "random" },
          ),
      )
      .addIntegerOption((option) =>
        option
          .setName("weight")
          .setDescription("How often this one wins against other chance jobs")
          .setMinValue(1)
          .setMaxValue(100),
      )
      .addBooleanOption((option) =>
        option
          .setName("claimable")
          .setDescription("Whether the post carries a button to take it on"),
      )
      .addIntegerOption((option) =>
        option
          .setName("pay")
          .setDescription("Whole dollars paid once proof is approved. 0 is unpaid")
          .setMinValue(0)
          .setMaxValue(1000000),
      ),
  )
  .addSubcommand((sub) =>
    sub.setName("list").setDescription("Every job, and how the caller is set up"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("show")
      .setDescription("One job in full")
      .addIntegerOption(jobId),
  )
  .addSubcommand((sub) =>
    sub
      .setName("fire")
      .setDescription("Call a job out now, whatever its trigger says")
      .addIntegerOption(jobId),
  )
  .addSubcommand((sub) =>
    sub
      .setName("pause")
      .setDescription("Stop a job coming up, without deleting it")
      .addIntegerOption(jobId),
  )
  .addSubcommand((sub) =>
    sub
      .setName("resume")
      .setDescription("Let a paused job come up again")
      .addIntegerOption(jobId),
  )
  .addSubcommand((sub) =>
    sub
      .setName("remove")
      .setDescription("Delete a job for good")
      .addIntegerOption(jobId),
  )
  .addSubcommand((sub) =>
    sub.setName("history").setDescription("What has been called out lately"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("refresh-posts")
      .setDescription("Put the current buttons back on every job still on the board"),
  )
  // Anybody on the books: picking a job to do, and sending proof it's done.
  .addSubcommand((sub) =>
    sub
      .setName("pick")
      .setDescription("Pick a farm job to do yourself, and be paid for it once it's done")
      .addStringOption((option) =>
        option.setName("job").setDescription("Which job").setRequired(true).setAutocomplete(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("proof")
      .setDescription("Send proof a farm job is done, so it can be paid")
      .addIntegerOption((option) =>
        option.setName("job").setDescription("Which of your jobs").setRequired(true).setAutocomplete(true),
      )
      .addAttachmentOption((option) =>
        option.setName("screenshot").setDescription("A screenshot of the job done (needed for a paid job)"),
      )
      .addAttachmentOption((option) => option.setName("screenshot2").setDescription("Another screenshot"))
      .addStringOption((option) => option.setName("note").setDescription("What you did, in a line").setMaxLength(500))
      .addUserOption((option) => option.setName("helper").setDescription("Somebody who helped (a bonus for you both)"))
      .addUserOption((option) => option.setName("helper2").setDescription("Somebody else who helped"))
      .addUserOption((option) => option.setName("helper3").setDescription("Somebody else who helped"))
      .addUserOption((option) => option.setName("helper4").setDescription("Somebody else who helped")),
  )
  .addSubcommand((sub) => sub.setName("mine").setDescription("Your farm jobs on the go, and how your proof is getting on"))
  .addSubcommand((sub) =>
    sub
      .setName("putback")
      .setDescription("Put back a job you picked and can't do after all")
      .addIntegerOption((option) =>
        option.setName("job").setDescription("Which of your jobs").setRequired(true).setAutocomplete(true),
      ),
  );

export const commandDefinitions = [
  applicationCommand,
  appConfigCommand,
  permissionsCommand,
  personnelCommand,
  shiftCommand,
  meetingCommand,
  eventCommand,
  incidentCommand,
  treasuryCommand,
  farmTaskCommand,
  logsCommand,
  helpCommand,
  aboutCommand,
  timeCommand,
  dashboardCommand,
  employmentCommand,
  characterCommand,
  linkCommand,
];
