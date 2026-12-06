import { FEATURES, isAccess } from "../permissions.js";
import type { PickFrom } from "./guildChoices.js";
import {
  LOG_LEVELS,
  PROBATION_MEASURES,
  PROBATION_MEASURE_META,
  ROUTING_COLLECTION_MODES,
  SITE_SEASONS,
  TREASURY_PERIODS,
  WORKSPACE_MODES,
  type GuildConfig,
} from "../types.js";

/**
 * What the settings pages are made of.
 *
 * One table describing every editable setting, rather than ninety hand-written
 * inputs and a matching ninety-branch parser. The form and the parse both read
 * this, so a field can only ever be rendered as the thing that reads it back.
 *
 * `/appconfig` is deliberately not touched: it is 1600 lines of working
 * Discord-shaped code, and reimplementing it here would be two sources of truth
 * for the same table.
 */

export type FieldKind =
  | "text"
  | "longtext"
  | "number"
  | "toggle"
  | "choice"
  | "snowflake"
  | "snowflakes"
  | "numbers"
  | "colour"
  /** A name and its roles per line, for the agency map. */
  | "rolemap"
  /** A name and the features it grants per line, checked against the real ones. */
  | "featuremap"
  /** The same map, as a row per name with the server's roles to tick. */
  | "rolegrid"
  /** The same again, ticking sections rather than roles. */
  | "featuregrid"
  /** A row per organisation, with a way to add one and to drop one. */
  | "agencygrid"
  /** A tick per posting that can be applied for. */
  | "positionlist";

type Editable = Exclude<keyof GuildConfig, "guildId">;

export interface Field {
  key: Editable;
  label: string;
  kind: FieldKind;
  /** Shown under the input. Plain sentences, no markup. */
  hint?: string;
  /** For `choice`. */
  options?: readonly string[];
  /** For `choice`: how each option reads, where the stored value isn't English. */
  optionLabels?: Readonly<Record<string, string>>;
  /**
   * What a `snowflake` or `snowflakes` field is choosing between.
   *
   * Set, the page offers the server's own channels or roles. Unset — or where
   * the bot cannot see the guild yet — it asks for the ID, as it always did.
   */
  picks?: PickFrom;
  /**
   * For a grid: what the rows are.
   *
   * A map has to get its keys from somewhere, and typing them was the old way.
   * `features` lists the parts of the dashboard, `positions` the jobs on the
   * roster — both known lists, so nobody has to spell one correctly.
   */
  rows?: "features";
  /** For `number`. */
  min?: number;
  max?: number;
}

/**
 * The headings the sections are filed under.
 *
 * Thirteen sections in one row read as thirteen equally likely answers, and
 * finding the one you wanted meant reading all of them. Grouped, most of the
 * row can be skipped at a glance: somebody looking for the pay period is not
 * reading the application settings on the way there.
 *
 * In the order somebody meets them — what the place is, then how people get
 * in, then the work, then the money and the paper trail.
 */
export const SECTION_GROUPS = [
  "Setting up",
  "Applications",
  "Day to day",
  "Money and records",
] as const;

export type SectionGroup = (typeof SECTION_GROUPS)[number];

export interface Section {
  /** URL segment, so `/settings/channels`. */
  slug: string;
  group: SectionGroup;
  title: string;
  blurb: string;
  fields: Field[];
  /**
   * Where the section lives when it isn't in Settings' own menu: a setting
   * that belongs with the page it drives sits as a tab of that page instead.
   * `/settings/<slug>` still answers, and sends you there.
   */
  home?: string;
}

export const SECTIONS: Section[] = [
  {
    slug: "organisation",
    group: "Setting up",
    title: "Organisation",
    blurb: "Who the bot says it speaks for. This appears in letters and posts.",
    fields: [
      { key: "organisationName", label: "Name", kind: "text" },
      { key: "organisationUrl", label: "Website", kind: "text" },
      {
        key: "signatureTitle",
        label: "Signature title",
        kind: "text",
        hint: "Used when a reply is signed and the sender has no position on file.",
      },
      {
        key: "defaultConsentUrl",
        label: "Default consent record URL",
        kind: "text",
        hint: "Where a consent image is hosted when one hasn't been generated.",
      },
    ],
  },
  {
    slug: "channels",
    group: "Setting up",
    title: "Channels",
    blurb: "Where the bot posts. Each takes a channel ID.",
    fields: [
      {
        key: "panelChannelId",
        label: "Application panel",
        kind: "snowflake",
        picks: "text",
      },
      {
        key: "applicationChannelId",
        label: "Applications",
        kind: "snowflake",
        picks: "text",
      },
      {
        key: "workspaceCategoryId",
        label: "Workspace category",
        kind: "snowflake",
        picks: "category",
        hint: "Where private application threads are created.",
      },
      {
        key: "reviewForumId",
        label: "Review forum",
        kind: "snowflake",
        picks: "forum",
      },
      {
        key: "personnelChannelId",
        label: "Personnel records",
        kind: "snowflake",
        picks: "textOrForum",
      },
      {
        key: "disciplinaryChannelId",
        label: "Discipline",
        kind: "snowflake",
        picks: "text",
      },
      {
        key: "incidentChannelId",
        label: "Incidents",
        kind: "snowflake",
        picks: "textOrForum",
      },
      {
        key: "shiftChannelId",
        label: "Shifts",
        kind: "snowflake",
        picks: "text",
      },
      {
        key: "meetingChannelId",
        label: "Meetings",
        kind: "snowflake",
        picks: "text",
      },
      {
        key: "meetingMinutesChannelId",
        label: "Meeting minutes",
        kind: "snowflake",
        picks: "textOrForum",
      },
      {
        key: "eventChannelId",
        label: "Events — staff",
        kind: "snowflake",
        picks: "text",
        hint: "Where an event is posted for staff to sign up to.",
      },
      {
        key: "eventPublicChannelId",
        label: "Events — public",
        kind: "snowflake",
        picks: "text",
        hint: "A second, plainer post anyone can see, with an Interested button that gets them a reminder. Leave it empty and events stay staff-only.",
      },
      {
        key: "payrollChannelId",
        label: "Payroll",
        kind: "snowflake",
        picks: "textOrForum",
        hint: "Where a settled pay run is announced: the period, the headcount and the total, never who got what. Leave it empty and nothing is posted.",
      },
      {
        key: "donationChannelId",
        label: "Donations — incoming",
        kind: "snowflake",
        picks: "textOrForum",
        hint: "Where payments are announced to staff as they arrive.",
      },
      {
        key: "donationPanelChannelId",
        label: "Donations — the panel",
        kind: "snowflake",
        picks: "text",
        hint: "Where the self-service donation panel is posted, with its Donate button. Post it there with /treasury donation-panel.",
      },
      {
        key: "ordersChannelId",
        label: "Partner orders",
        kind: "snowflake",
        picks: "text",
        hint: "Where orders placed on the website's partner portal are posted, and kept up to date as they move along.",
      },
      {
        key: "pantryChannelId",
        label: "Pantry partners",
        kind: "snowflake",
        picks: "text",
        hint: "Where a business registering interest in hosting a pantry is posted for staff, from the website or Discord. None set, it shows on the dashboard only.",
      },
      {
        key: "changelogChannelId",
        label: "Changelog",
        kind: "snowflake",
        picks: "text",
        hint: "Where each changelog entry is posted: the bot's own updates, and notes written on the dashboard's Changelog page. None set, they show on the dashboard only.",
      },
    ],
  },
  {
    slug: "applications",
    group: "Applications",
    title: "Applications",
    blurb: "How an application is taken, and how long it stays open.",
    fields: [
      {
        key: "workspaceMode",
        label: "Where the interview happens",
        kind: "choice",
        options: WORKSPACE_MODES,
      },
      {
        key: "staffRoleIds",
        label: "Staff who see applicants' channels",
        kind: "snowflakes",
        picks: "role",
        hint: "Let into each applicant's private channel, when the interview happens in a channel. Opens nothing on the dashboard: that comes from positions alone.",
      },
      { key: "threadNameTemplate", label: "Thread name", kind: "text" },
      {
        key: "renameOnSubmit",
        label: "Rename the thread on submission",
        kind: "toggle",
      },
      {
        key: "threadNameSubmittedTemplate",
        label: "Thread name once submitted",
        kind: "text",
      },
      { key: "reviewPostTemplate", label: "Review post title", kind: "text" },
      {
        key: "inactivityTimeoutMinutes",
        label: "Give up after (minutes of silence)",
        kind: "number",
        min: 0,
        max: 43200,
      },
      {
        key: "lockOnDecision",
        label: "Lock the thread once decided",
        kind: "toggle",
      },
      {
        key: "collectRouting",
        label: "Ask for a routing number",
        kind: "choice",
        options: ROUTING_COLLECTION_MODES,
      },
      {
        key: "interviewReminderOffsets",
        label: "Remind both sides this many minutes before an interview",
        kind: "numbers",
        hint: "One per line. 1440 is a day, 60 an hour. Empty means no reminders at all — the applicant and whoever is interviewing them are only told when it is arranged.",
      },
    ],
  },
  {
    slug: "rules",
    group: "Applications",
    title: "Who can apply",
    blurb: "Age limits, reapplying, and whether more than one can be open.",
    fields: [
      {
        key: "filledPositions",
        label: "Positions filled",
        kind: "positionlist",
        hint: "Ticked, a position takes no applications: it shows as Filled on the website, and drops out of the position list in Discord. The track stays open for the rest. Also /application filled in Discord. The positions themselves are on the Positions page.",
      },
      { key: "enforceAge", label: "Enforce a minimum age", kind: "toggle" },
      {
        key: "volunteerMinAge",
        label: "Volunteer minimum age",
        kind: "number",
        min: 0,
        max: 120,
      },
      {
        key: "paidMinAge",
        label: "Employee minimum age",
        kind: "number",
        min: 0,
        max: 120,
      },
      {
        key: "exemptMinAge",
        label: "Exempt minimum age",
        kind: "number",
        min: 0,
        max: 120,
      },
      {
        key: "allowMultipleOpen",
        label: "Allow more than one open application",
        kind: "toggle",
      },
      { key: "allowReapply", label: "Allow reapplying after a decision", kind: "toggle" },
      {
        key: "reapplyCooldownHours",
        label: "Wait before reapplying (hours)",
        kind: "number",
        min: 0,
        max: 8760,
      },
    ],
  },
  {
    slug: "acceptance",
    group: "Applications",
    title: "Acceptance",
    blurb: "What happens to somebody the moment they're accepted.",
    fields: [
      { key: "renameOnAccept", label: "Set their nickname", kind: "toggle" },
      { key: "nicknameTemplate", label: "Nickname", kind: "text" },
      { key: "personnelTitleTemplate", label: "Personnel record title", kind: "text" },
      {
        key: "volunteerAcceptRoleIds",
        label: "Roles granted to volunteers",
        kind: "snowflakes",
        picks: "role",
      },
      {
        key: "paidAcceptRoleIds",
        label: "Roles granted to employees",
        kind: "snowflakes",
        picks: "role",
      },
      {
        key: "exemptAcceptRoleIds",
        label: "Roles granted to exempt members",
        kind: "snowflakes",
        picks: "role",
      },
      {
        key: "removeOnAcceptRoleIds",
        label: "Roles taken away on acceptance",
        kind: "snowflakes",
        picks: "role",
        hint: "An applicant or visitor role, typically.",
      },
      {
        key: "probationMeasure",
        label: "Probation is counted in",
        kind: "choice",
        options: PROBATION_MEASURES,
        optionLabels: Object.fromEntries(
          PROBATION_MEASURES.map((measure) => [measure, PROBATION_MEASURE_META[measure].label]),
        ),
        hint: "Everybody taken on starts on probation and moves to Active by themselves once they've done this much. Days away on leave don't count. Human Resources and management can set somebody's own terms on their record.",
      },
      {
        key: "probationTarget",
        label: "Probation length",
        kind: "number",
        min: 1,
        max: 1000,
        hint: "How many of the above end it. Ignored when somebody passes them by hand.",
      },
    ],
  },
  {
    slug: "notifications",
    group: "Setting up",
    title: "Who gets pinged",
    blurb: "Role IDs, one per line. Nobody is pinged for an empty list.",
    fields: [
      {
        key: "volunteerPingRoleIds",
        label: "New volunteer application",
        kind: "snowflakes",
        picks: "role",
      },
      {
        key: "paidPingRoleIds",
        label: "New employee application",
        kind: "snowflakes",
        picks: "role",
      },
      {
        key: "exemptPingRoleIds",
        label: "New exempt application",
        kind: "snowflakes",
        picks: "role",
      },
      {
        key: "shiftPingRoleIds",
        label: "Shift posted",
        kind: "snowflakes",
        picks: "role",
      },
      {
        key: "meetingPingRoleIds",
        label: "Meeting posted",
        kind: "snowflakes",
        picks: "role",
      },
      {
        key: "eventPingRoleIds",
        label: "Event posted",
        kind: "snowflakes",
        picks: "role",
      },
      {
        key: "incidentPingRoleIds",
        label: "Incident reported",
        kind: "snowflakes",
        picks: "role",
      },
      {
        key: "donationPingRoleIds",
        label: "Donation flagged",
        kind: "snowflakes",
        picks: "role",
      },
    ],
  },
  {
    slug: "agencies",
    group: "Day to day",
    title: "Partner agencies",
    // A tab of Partners → Agencies, beside the people it sets up.
    home: "/agencies/setup",
    blurb:
      "Organisations we work alongside. Their people can be called on for a job, and their work is theirs to pay for rather than ours.",
    fields: [
      {
        key: "agencyRoleIds",
        label: "The organisations, and the roles their people hold",
        kind: "agencygrid",
        picks: "role",
        hint: "Somebody holding both one of these roles and a job here is asked which character is turning up, so their hours land on the right side.",
      },
    ],
  },
  {
    slug: "operations",
    group: "Day to day",
    title: "Shifts, meetings and events",
    blurb: "Defaults for scheduled work.",
    fields: [
      {
        key: "defaultShiftMinutes",
        label: "Default shift length (minutes)",
        kind: "number",
        min: 5,
        max: 1440,
      },
      {
        key: "defaultMeetingMinutes",
        label: "Default meeting length (minutes)",
        kind: "number",
        min: 5,
        max: 1440,
      },
      {
        key: "defaultEventMinutes",
        label: "Default event length (minutes)",
        kind: "number",
        min: 5,
        max: 1440,
      },
      {
        key: "shiftReminderOffsets",
        label: "Remind this many minutes before",
        kind: "numbers",
        hint: "One per line. There is always a reminder at the start as well.",
      },
      {
        key: "activityCheckDays",
        label: "Give an activity check this long to answer (days)",
        kind: "number",
        min: 1,
        max: 90,
      },
    ],
  },
  {
    slug: "treasury",
    group: "Money and records",
    title: "Payroll and donations",
    blurb: "How pay periods work and when a donation gets flagged.",
    fields: [
      {
        key: "treasuryPeriod",
        label: "Pay period",
        kind: "choice",
        options: TREASURY_PERIODS,
      },
      {
        key: "treasuryMinMinutes",
        label: "Minutes worked before a salary is earned",
        kind: "number",
        min: 0,
        max: 10080,
      },
      {
        key: "donationThreshold",
        label: "Flag donations at or above",
        kind: "number",
        min: 0,
      },
      { key: "donationPostAll", label: "Post every donation", kind: "toggle" },
      { key: "donationWatch", label: "Watch for new donations", kind: "toggle" },
      {
        key: "donationFormLimit",
        label: "Donation form required past (a calendar year)",
        kind: "number",
        min: 0,
        hint: "Giving past this in one year needs the donation form verified and signed.",
      },
      {
        key: "donationFormWarnAt",
        label: "Reach out with the form at",
        kind: "number",
        min: 0,
        hint: "When a donor's year reaches this, they're sent their form link and staff are told in the donations channel.",
      },
    ],
  },
  {
    slug: "farm",
    group: "Day to day",
    title: "Farm jobs",
    blurb:
      "The caller that puts jobs to the crew. Write the jobs themselves on the Farm jobs page.",
    fields: [
      {
        key: "farmTaskEnabled",
        label: "Let jobs come up on their own",
        kind: "toggle",
        hint: "Off means only a hand-called job is ever posted.",
      },
      {
        key: "farmTaskChannelId",
        label: "Jobs channel",
        kind: "snowflake",
        picks: "text",
      },
      {
        key: "farmTaskQuietMinutes",
        label: "Quiet after a random job (minutes)",
        kind: "number",
        min: 0,
        max: 1440,
        hint: "Holds back random jobs only. A job set for a time still keeps it.",
      },
      {
        key: "farmTaskDailyCap",
        label: "Most jobs in a day",
        kind: "number",
        min: 0,
        max: 50,
        hint: "0 means no limit.",
      },
      {
        key: "farmTaskPingRoleIds",
        label: "Job pings role",
        kind: "snowflakes",
        picks: "role",
        hint: "The role the Ping me for jobs button hands out. Jobs ping this and nothing else, so one role is usually all you want.",
      },
    ],
  },
  {
    slug: "logs",
    group: "Money and records",
    title: "Audit log",
    blurb: "Where the bot writes down what was done, and how much of it.",
    fields: [
      {
        key: "logChannelId",
        label: "Channel",
        kind: "snowflake",
        picks: "post",
      },
      {
        key: "logThreadId",
        label: "Thread",
        kind: "snowflake",
        picks: "post",
      },
      { key: "logThreadName", label: "Thread name", kind: "text" },
      { key: "logLevel", label: "How much to log", kind: "choice", options: LOG_LEVELS },
    ],
  },
  {
    slug: "website",
    group: "Applications",
    title: "The public website",
    blurb:
      "Switches for the website. Its words and pictures are edited on the site itself, under Administration → Website.",
    fields: [
      {
        key: "webApplicationsOpen",
        label: "Take applications on the website",
        kind: "toggle",
        hint: "Off pauses the website alone: Discord keeps taking them. Each track's own open switch applies either way.",
      },
      {
        key: "pantryOpen",
        label: "Take pantry partner interest",
        kind: "toggle",
        hint: "Businesses registering to host a food pantry, on the website's Pantry partners page and the application panel's button. Off closes both.",
      },
      {
        key: "discordInviteUrl",
        label: "Discord invite link",
        kind: "text",
        hint: "A lasting invite to this server, shown to applicants who need to join before their application can go in, and as a button in the website's footer.",
      },
      {
        key: "facebrowserUrl",
        label: "Facebrowser page",
        kind: "text",
        hint: "Linked from the camera button in the website's footer. Leave it empty for no button.",
      },
      {
        key: "hotline",
        label: "Hotline",
        kind: "text",
        hint: "The in-game phone number shown in the website's footer. Leave it empty to show none.",
      },
      {
        key: "siteImagesCdn",
        label: "Store website photos on the CDN",
        kind: "toggle",
        hint: "New photos go to Zipline, like the background check consent records, and load from there. Needs ZIPLINE_URL and ZIPLINE_TOKEN, and the CDN's address added to img-src in the site's Content-Security-Policy first, or the photos won't show. The Photos page can move the ones already here.",
      },
      {
        key: "siteSeason",
        label: "Seasonal look",
        kind: "choice",
        options: SITE_SEASONS,
        optionLabels: { none: "None", autumn: "Autumn" },
        hint: "A light seasonal touch to the website in both light and dark: warmer accents, and a few leaves drifting across the top of the home page.",
      },
    ],
  },
  {
    slug: "panel",
    group: "Applications",
    title: "The application panel",
    blurb:
      "The public post people apply from. Save, then refresh it with /appconfig or /application panel.",
    fields: [
      { key: "panelTitle", label: "Title", kind: "text" },
      { key: "panelAccentColor", label: "Accent colour", kind: "colour" },
      { key: "panelImageUrl", label: "Image URL", kind: "text" },
      { key: "volunteerOpen", label: "Volunteer applications open", kind: "toggle" },
      { key: "volunteerHeading", label: "Volunteer heading", kind: "text" },
      { key: "volunteerBody", label: "Volunteer blurb", kind: "longtext" },
      { key: "volunteerRequirements", label: "Volunteer requirements", kind: "longtext" },
      { key: "volunteerButtonLabel", label: "Volunteer button", kind: "text" },
      { key: "paidOpen", label: "Employee applications open", kind: "toggle" },
      { key: "paidHeading", label: "Employee heading", kind: "text" },
      { key: "paidBody", label: "Employee blurb", kind: "longtext" },
      { key: "paidRequirements", label: "Employee requirements", kind: "longtext" },
      { key: "paidButtonLabel", label: "Employee button", kind: "text" },
      { key: "exemptOpen", label: "Exempt applications open", kind: "toggle" },
      {
        key: "exemptHidden",
        label: "Hide the exempt track from the panel",
        kind: "toggle",
        hint: "Removes the section entirely. Hiding does not close the track — a hidden, open track still accepts applications with no button to start one.",
      },
      { key: "exemptHeading", label: "Exempt heading", kind: "text" },
      { key: "exemptBody", label: "Exempt blurb", kind: "longtext" },
      { key: "exemptRequirements", label: "Exempt requirements", kind: "longtext" },
      { key: "exemptButtonLabel", label: "Exempt button", kind: "text" },
      { key: "oocHeading", label: "OOC section heading", kind: "text" },
      { key: "oocRequirements", label: "OOC section blurb", kind: "longtext" },
      { key: "closedMessage", label: "Shown when a track is closed", kind: "longtext" },
    ],
  },
];

export function findSection(slug: string): Section | null {
  return SECTIONS.find((section) => section.slug === slug) ?? null;
}

/** How a stored value is put into an input. */
export function formatValue(field: Field, value: unknown): string {
  switch (field.kind) {
    case "rolemap":
    case "featuremap":
    case "rolegrid":
    case "featuregrid":
    case "agencygrid":
      return Object.entries((value ?? {}) as Record<string, string[]>)
        .map(([name, ids]) => `${name}: ${ids.join(", ")}`)
        .join("\n");
    case "snowflakes":
    case "numbers":
    case "positionlist":
      return Array.isArray(value) ? value.join("\n") : "";
    case "colour":
      return `#${Number(value ?? 0).toString(16).padStart(6, "0")}`;
    case "toggle":
      return value ? "1" : "0";
    default:
      return value === null || value === undefined ? "" : String(value);
  }
}

export type ParsedField =
  | { ok: true; value: unknown }
  | { ok: false; reason: string };

/**
 * Reads one submitted field back.
 *
 * Every failure names the field, because a settings page saves a dozen at once
 * and "that's not a number" on its own is useless.
 */
/**
 * Reads a map, whether it was typed into a box or ticked on a grid.
 *
 * Three shapes of line, all of them things somebody could reasonably type:
 *
 *   `NAME: a, b`   those values, added to whatever the name already has
 *   `NAME`         the name exists, with nothing against it yet
 *   `-NAME`        the name goes
 *
 * Added to rather than replacing, because a grid sends one ticked box per line
 * and a text box sends them all on one. The bare name is what lets an
 * organisation be created before anybody has said which roles it holds, and
 * the minus is how a row is removed by ticking something rather than by
 * deleting a line nobody can see.
 *
 * Removals are applied last, so a row cannot be resurrected by the hidden
 * marker that keeps it alive while it is being deleted.
 */
function parseNameMap(
  field: Field,
  text: string,
  readValues: (raw: string[]) => { ok: true; values: string[] } | { ok: false; reason: string },
): ParsedField {
  const map: Record<string, string[]> = {};
  const removed = new Set<string>();

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith("-")) {
      removed.add(trimmed.slice(1).trim());
      continue;
    }

    const at = trimmed.indexOf(":");
    const name = (at < 0 ? trimmed : trimmed.slice(0, at)).trim();
    if (!name) {
      return { ok: false, reason: `${field.label}: a line has no name in front of its colon.` };
    }

    map[name] ??= [];
    if (at < 0) continue;

    const read = readValues(
      trimmed
        .slice(at + 1)
        .split(/[\s,]+/)
        .map((one) => one.trim())
        .filter(Boolean),
    );
    if (!read.ok) return { ok: false, reason: read.reason };

    map[name] = [...new Set([...map[name]!, ...read.values])];
  }

  for (const name of removed) delete map[name];

  return { ok: true, value: map };
}

export function parseValue(field: Field, raw: string): ParsedField {
  const text = raw.trim();

  switch (field.kind) {
    case "positionlist": {
      // The page offers only real postings; a stale name ticked on an old
      // page fills nothing, since nothing applies under it.
      const ticked = new Set(
        text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && line.length <= 80),
      );
      return { ok: true, value: [...ticked] };
    }

    case "toggle":
      return { ok: true, value: text === "1" || text === "on" ? 1 : 0 };

    case "number": {
      const parsed = Number(text);
      if (!Number.isInteger(parsed)) {
        return { ok: false, reason: `${field.label} has to be a whole number.` };
      }
      if (field.min !== undefined && parsed < field.min) {
        return { ok: false, reason: `${field.label} can't be below ${field.min}.` };
      }
      if (field.max !== undefined && parsed > field.max) {
        return { ok: false, reason: `${field.label} can't be above ${field.max}.` };
      }
      return { ok: true, value: parsed };
    }

    case "colour": {
      const parsed = Number.parseInt(text.replace(/^#/, ""), 16);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 0xffffff) {
        return {
          ok: false,
          reason: `${field.label} has to be a hex colour like #1abc9c.`,
        };
      }
      return { ok: true, value: parsed };
    }

    case "choice":
      if (!field.options?.includes(text)) {
        return { ok: false, reason: `${field.label} isn't one of the options.` };
      }
      return { ok: true, value: text };

    case "snowflake":
      if (text === "") return { ok: true, value: null };
      if (!/^\d{17,20}$/.test(text)) {
        return { ok: false, reason: `${field.label} isn't a Discord ID.` };
      }
      return { ok: true, value: text };

    case "snowflakes": {
      const ids = splitLines(text);
      const bad = ids.find((id) => !/^\d{17,20}$/.test(id));
      if (bad) {
        return { ok: false, reason: `${field.label}: \`${bad}\` isn't a Discord ID.` };
      }
      return { ok: true, value: ids };
    }

    case "rolemap":
    case "rolegrid":
    case "agencygrid":
      return parseNameMap(field, text, (ids) => {
        const bad = ids.find((id) => !/^\d{17,20}$/.test(id));
        return bad
          ? { ok: false, reason: `${field.label}: \`${bad}\` isn't a Discord ID.` }
          : { ok: true, values: ids };
      });

    case "featuremap":
    case "featuregrid":
      /*
       * The features are checked against the ones that exist. A misspelt one
       * grants nothing while looking perfectly configured, which is the worst
       * way for a permission to fail.
       */
      return parseNameMap(field, text, (raw) => {
        const names = raw.map((one) => one.toLowerCase());
        const bad = names.find((one) => !isAccess(one));
        return bad
          ? {
              ok: false,
              reason: `${field.label}: \`${bad}\` isn't a feature. They are: ${FEATURES.join(", ")}.`,
            }
          : { ok: true, values: names };
      });

    case "numbers": {
      const parts = splitLines(text);
      const numbers = parts.map(Number);
      if (numbers.some((n) => !Number.isInteger(n) || n < 0)) {
        return {
          ok: false,
          reason: `${field.label} takes whole numbers, one per line.`,
        };
      }
      return { ok: true, value: numbers };
    }

    default:
      // A text field that maps to a nullable column stores null when emptied,
      // so it reads as "unset" everywhere rather than as an empty string.
      return { ok: true, value: NULLABLE_TEXT.has(field.key) && text === "" ? null : text };
  }
}

/** Text fields whose column is nullable. Emptying these means "not set". */
const NULLABLE_TEXT = new Set<Editable>([
  "defaultConsentUrl",
  "panelImageUrl",
]);

/** Splits a textarea into entries, ignoring blank lines and stray commas. */
function splitLines(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean);
}
