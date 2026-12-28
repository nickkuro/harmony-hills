/**
 * Shared domain types for the Harmony Hills Farmers Market application system.
 */

/** Which of the two application tracks an applicant is going through. */
export type Track = "volunteer" | "paid" | "exempt";

export const TRACKS: Track[] = ["volunteer", "paid", "exempt"];

export function isTrack(value: string): value is Track {
  return (TRACKS as string[]).includes(value);
}

/** How the applicant's private workspace is created. */
export type WorkspaceMode = "private_thread" | "public_thread" | "channel";

export const WORKSPACE_MODES: WorkspaceMode[] = [
  "private_thread",
  "public_thread",
  "channel",
];

/** Lifecycle of a submitted application, as managed by staff. */
export type Status =
  | "pending"
  | "under_review"
  | "interview"
  | "on_hold"
  | "accepted"
  | "denied"
  | "withdrawn";

export const STATUSES: Status[] = [
  "pending",
  "under_review",
  "interview",
  "on_hold",
  "accepted",
  "denied",
  "withdrawn",
];

export interface StatusMeta {
  label: string;
  /** Emoji shown on buttons, forum tags and in the status embed. */
  emoji: string;
  /** Embed accent colour for the staff post. */
  color: number;
  /** Terminal statuses lock/archive the applicant's thread. */
  terminal: boolean;
  /**
   * In-character sentence sent to the applicant, completing
   * "Your {track} application to {organisation} ...".
   */
  applicantNote: string;
}

export const STATUS_META: Record<Status, StatusMeta> = {
  pending: {
    label: "Pending",
    emoji: "🕓",
    color: 0x9aa0a6,
    terminal: false,
    applicantNote:
      "has been received and is waiting with our Human Resources department. Thank you for your patience.",
  },
  under_review: {
    label: "Under Review",
    emoji: "🔎",
    color: 0x3b82f6,
    terminal: false,
    applicantNote:
      "is being reviewed by a member of our Human Resources department. We'll be in touch here as soon as there's news.",
  },
  interview: {
    label: "Interview",
    emoji: "🗣️",
    color: 0x8b5cf6,
    terminal: false,
    applicantNote:
      "has progressed to the interview stage. A member of our team will arrange a time with you shortly.",
  },
  on_hold: {
    label: "On Hold",
    emoji: "⏸️",
    color: 0xf59e0b,
    terminal: false,
    applicantNote:
      "has been placed on hold for the time being. This isn't a rejection — we'll pick it back up and let you know.",
  },
  accepted: {
    label: "Accepted",
    emoji: "✅",
    color: 0x22c55e,
    terminal: true,
    applicantNote:
      "has been approved. Welcome aboard — we're glad to have you with us, and someone will be in touch about getting you started.",
  },
  denied: {
    label: "Denied",
    emoji: "⛔",
    color: 0xef4444,
    terminal: true,
    applicantNote:
      "has not been successful on this occasion. We're grateful you took the time to apply, and you're welcome to approach us again in future.",
  },
  withdrawn: {
    label: "Withdrawn",
    emoji: "🚪",
    color: 0x6b7280,
    terminal: true,
    applicantNote:
      "has been withdrawn. If that wasn't intended, you're welcome to submit a new application at any time.",
  },
};

export function isStatus(value: string): value is Status {
  return (STATUSES as string[]).includes(value);
}

/**
 * The positions a fresh server starts with, most senior first.
 *
 * Only a starting point. The positions themselves live on the server's config
 * (`GuildConfig.positions`), made, renamed, reordered and given their powers on
 * the dashboard's Positions page, and everything reads them from there. A
 * server that has never touched that page reads exactly this list.
 */
export const DEFAULT_POSITIONS: PositionDef[] = [
  { name: "Owner", track: "exempt", powers: ["board", "management", "probation", "massedit"] },
  { name: "Co-Owner", track: "exempt", powers: ["board", "management", "probation", "massedit"] },
  { name: "General Manager", track: "paid", powers: ["management", "probation"] },
  { name: "Human Resources", track: "paid", powers: ["probation"] },
  { name: "Store Clerk", track: "paid", powers: [] },
  { name: "Part Time Clerk", track: "paid", powers: [] },
];

/**
 * The volunteer posting: what volunteers apply for, and what can be marked
 * filled like any paid position. Also the name of the starting volunteer
 * position, which is the only position allowed to share it.
 */
export const VOLUNTEER_POSTING = "Volunteer";

/**
 * Which track a position sits on: hired and paid, appointed and unpaid, or
 * volunteering.
 */
export type PositionTrack = "paid" | "exempt" | "volunteer";

export const POSITION_TRACK_LABEL: Record<PositionTrack, string> = {
  paid: "Paid",
  exempt: "Exempt",
  volunteer: "Volunteer",
};

/**
 * What only a position can carry. Not features: features are jobs handed out
 * by role or position alike, and these are standing, read off the position on
 * the record of the character somebody is acting as and never off a role.
 */
export type Power = "board" | "management" | "probation" | "massedit";

export const POWERS: Power[] = ["board", "management", "probation", "massedit"];

export const POWER_META: Record<Power, { label: string; description: string }> = {
  board: {
    label: "Board",
    description: "The board's own decisions: deleting a record, paying outside the cap, and the rest",
  },
  management: {
    label: "Management",
    description: "Powers over other people's work, like putting a name on an application",
  },
  probation: {
    label: "Probation terms",
    description: "Setting, extending and ending somebody's probation",
  },
  massedit: {
    label: "Mass editing and the website",
    description: "Changing many records at once, and always editing the website",
  },
};

export function isPower(value: string): value is Power {
  return (POWERS as string[]).includes(value);
}

/** One position, as the server has set it up. */
export interface PositionDef {
  name: string;
  track: PositionTrack;
  powers: Power[];
}

/** Progress state of an application row. */
export type ApplicationState = "in_progress" | "submitted" | "cancelled";

/** Where someone stands with the organisation once they've been taken on. */
export type EmploymentStatus =
  | "active"
  | "probation"
  | "reduced"
  | "on_leave"
  | "long_leave"
  | "suspended"
  | "resigned"
  | "terminated"
  | "retired";

export const EMPLOYMENT_STATUSES: EmploymentStatus[] = [
  "active",
  "probation",
  "reduced",
  "on_leave",
  "long_leave",
  "suspended",
  "resigned",
  "terminated",
  "retired",
];

export interface EmploymentStatusMeta {
  label: string;
  emoji: string;
  color: number;
  /** True once they have left — used to strip roles and close the record. */
  former: boolean;
}

export const EMPLOYMENT_STATUS_META: Record<
  EmploymentStatus,
  EmploymentStatusMeta
> = {
  active: { label: "Active", emoji: "🟢", color: 0x22c55e, former: false },
  probation: { label: "Probation", emoji: "🟡", color: 0xeab308, former: false },
  /*
   * Working, but less of it.
   *
   * Sits above the two leaves because that is where it belongs: somebody on
   * reduced activity is on the rota, takes shifts, and draws pay for the ones
   * they work. It is a note to whoever is scheduling, not an absence.
   */
  reduced: {
    label: "Reduced Activity",
    emoji: "🌗",
    color: 0x14b8a6,
    former: false,
  },
  on_leave: { label: "On Leave", emoji: "🔵", color: 0x3b82f6, former: false },
  long_leave: {
    label: "Long-term LOA",
    emoji: "🌑",
    color: 0x6366f1,
    former: false,
  },
  suspended: { label: "Suspended", emoji: "🟠", color: 0xf97316, former: false },
  resigned: { label: "Resigned", emoji: "🚪", color: 0x9aa0a6, former: true },
  terminated: { label: "Terminated", emoji: "⛔", color: 0xef4444, former: true },
  retired: { label: "Retired", emoji: "🎖️", color: 0x8b5cf6, former: true },
};

export function isEmploymentStatus(value: string): value is EmploymentStatus {
  return (EMPLOYMENT_STATUSES as string[]).includes(value);
}

/**
 * The three things a standing can mean for whether somebody is about.
 *
 * `working` is on the rota and expected to turn up. `away` is still staff but
 * legitimately not here — going quiet is the point of it, not a warning.
 * `former` has left.
 *
 * Derived rather than stored, so it cannot drift from `former`: a fourth
 * standing added tomorrow lands in `working` unless it is listed below, which
 * is the safe way round for a filter that decides who gets chased.
 */
export type StandingGroup = "working" | "away" | "former";

/** Standings where being quiet is expected rather than worth a look. */
const AWAY_STATUSES = new Set<EmploymentStatus>([
  "on_leave",
  "long_leave",
  // Not a leave, but not somebody who should be taking shifts either: an
  // absence the organisation asked for is not an absence to chase.
  "suspended",
]);

export function standingGroup(status: EmploymentStatus): StandingGroup {
  if (EMPLOYMENT_STATUS_META[status].former) return "former";
  return AWAY_STATUSES.has(status) ? "away" : "working";
}

/** The standings in one group, in the order the roster lists them. */
export function statusesIn(group: StandingGroup): EmploymentStatus[] {
  return EMPLOYMENT_STATUSES.filter((status) => standingGroup(status) === group);
}

export function isStandingGroup(value: string): value is StandingGroup {
  return value === "working" || value === "away" || value === "former";
}

/**
 * Out-of-character details held against a personnel record.
 *
 * Kept apart from the answers the character gave, because these describe the
 * player rather than the person they play, and the record marks them as such.
 */
export interface OocInfo {
  /** Their username on the GTA:W forums. */
  forumName: string | null;
  /** Their Discord handle, recorded so a nickname change doesn't lose it. */
  discordName: string | null;
  /** Where they play from, when they've said. */
  timezone: string | null;
}

export const EMPTY_OOC_INFO: OocInfo = {
  forumName: null,
  discordName: null,
  timezone: null,
};

export function hasOocInfo(info: OocInfo): boolean {
  return Boolean(info.forumName || info.discordName || info.timezone);
}

/**
 * A dashboard login.
 *
 * Held server-side rather than in a signed cookie so it can be revoked the
 * moment someone loses a role, and so a redeploy doesn't sign everybody out.
 */
export interface WebSessionRow {
  id: string;
  userId: string;
  guildId: string;
  /** Compared against the hidden field on every mutating form. */
  csrfToken: string;
  createdAt: number;
  lastSeenAt: number;
  /** Absolute expiry, never extended by activity. */
  expiresAt: number;
  userAgent: string | null;
}

/** One character on a GTA:W account, as `/api/user` reports it. */
export interface GtawCharacterRef {
  id: number;
  firstname: string;
  lastname: string;
}

/**
 * A GTA:W forum account tied to a Discord account.
 *
 * The forum id is the identity the dashboard authenticates; the Discord id is
 * the one permissions are still decided against.
 */
export interface GtawLinkRow {
  gtawId: number;
  guildId: string;
  /** Discord snowflake. */
  userId: string;
  /** Verified forum name, unlike the free-text `ooc_forum` answer. */
  username: string;
  characters: GtawCharacterRef[];
  /**
   * The character they are acting as, or null if they haven't chosen.
   *
   * Slash commands have no character picker, so this is where "who am I right
   * now" lives for the dashboard and Discord alike.
   */
  activeCharacterId: number | null;
  linkedAt: number;
  refreshedAt: number;
}

/** Kinds of entry in a personnel record's history. */
export type PersonnelEventType =
  | "hired"
  | "promoted"
  | "transferred"
  | "status"
  | "track"
  | "second_job"
  | "note";

export interface PersonnelEventRow {
  id: number;
  applicationId: number;
  type: PersonnelEventType;
  fromValue: string | null;
  toValue: string | null;
  actorId: string;
  note: string | null;
  createdAt: number;
}

// ---------------------------------------------------------------------------
// Disciplinary actions
// ---------------------------------------------------------------------------

export type DisciplinaryType =
  | "verbal"
  | "written"
  | "final"
  | "suspension"
  | "dismissal"
  | "commendation"
  | "activity_check";

export const DISCIPLINARY_TYPES: DisciplinaryType[] = [
  "verbal",
  "written",
  "final",
  "suspension",
  "dismissal",
  "commendation",
  "activity_check",
];

export interface DisciplinaryTypeMeta {
  label: string;
  emoji: string;
  color: number;
  /** Counts towards someone's disciplinary record. */
  counts: boolean;
  /** Written out of character — an OOC process, not the character's conduct. */
  ooc: boolean;
}

export const DISCIPLINARY_META: Record<DisciplinaryType, DisciplinaryTypeMeta> = {
  verbal: {
    label: "Verbal Warning",
    emoji: "🗣️",
    color: 0xeab308,
    counts: true,
    ooc: false,
  },
  written: {
    label: "Written Warning",
    emoji: "📝",
    color: 0xf97316,
    counts: true,
    ooc: false,
  },
  final: {
    label: "Final Warning",
    emoji: "🚨",
    color: 0xef4444,
    counts: true,
    ooc: false,
  },
  suspension: {
    label: "Suspension",
    emoji: "⏸️",
    color: 0xdc2626,
    counts: true,
    ooc: false,
  },
  dismissal: {
    label: "Dismissal",
    emoji: "⛔",
    color: 0x991b1b,
    counts: true,
    ooc: false,
  },
  commendation: {
    label: "Commendation",
    emoji: "🌟",
    color: 0x22c55e,
    counts: false,
    ooc: false,
  },
  activity_check: {
    label: "Activity Check ((OOC))",
    emoji: "📡",
    color: 0x3b82f6,
    counts: false,
    ooc: true,
  },
};

export function isDisciplinaryType(value: string): value is DisciplinaryType {
  return (DISCIPLINARY_TYPES as string[]).includes(value);
}

/**
 * `pending` and the two resolutions below it only apply to activity checks;
 * conduct records go straight to `active`.
 */
export type DisciplinaryState =
  | "active"
  | "expired"
  | "voided"
  | "pending"
  | "acknowledged"
  | "no_response";

export interface DisciplinaryRow {
  id: number;
  guildId: string;
  userId: string;
  applicationId: number | null;
  type: DisciplinaryType;
  reason: string;
  notes: string | null;
  issuedBy: string;
  issuedAt: number;
  /** Conduct records can lapse; null never expires. */
  expiresAt: number | null;
  /** Activity checks only: when a reply is due. */
  deadlineAt: number | null;
  state: DisciplinaryState;
  acknowledgedAt: number | null;
  voidedBy: string | null;
  voidedAt: number | null;
  voidReason: string | null;
  /** Its post in the disciplinary channel, where it was filed there. */
  channelId: string | null;
  messageId: string | null;
}

/**
 * How long a conduct record stays on the Discipline page before it moves to
 * Archived: this many days after it was filed, or longer while it's still
 * running, as an activity check waiting on its answer or a mark whose lapse
 * date is still ahead.
 */
export const DISCIPLINE_ARCHIVE_DAYS = 30;

/**
 * Applications move to the Applications page's Archived tab once they've sat
 * this many days in one of these statuses, counted from when they were
 * marked so: a decision made yesterday on an application from two months
 * ago stays in view until it's had its own 30 days.
 */
export const APPLICATION_ARCHIVE_DAYS = 30;
export const ARCHIVED_APPLICATION_STATUSES: Status[] = ["accepted", "denied", "withdrawn"];

// ---------------------------------------------------------------------------
// Incident reports
// ---------------------------------------------------------------------------

export type IncidentStatus =
  | "open"
  | "investigating"
  | "resolved"
  | "dismissed"
  | "voided";

export const INCIDENT_STATUSES: IncidentStatus[] = [
  "open",
  "investigating",
  "resolved",
  "dismissed",
  "voided",
];

export interface IncidentStatusMeta {
  label: string;
  emoji: string;
  color: number;
  closed: boolean;
  /** Sentence sent to the reporter when a report reaches this status. */
  notice: string;
}

export const INCIDENT_META: Record<IncidentStatus, IncidentStatusMeta> = {
  open: {
    label: "Open",
    emoji: "🔴",
    color: 0xef4444,
    closed: false,
    notice: "has been received and is waiting to be looked at.",
  },
  investigating: {
    label: "Investigating",
    emoji: "🔍",
    color: 0xf59e0b,
    closed: false,
    notice: "is being looked into.",
  },
  resolved: {
    label: "Resolved",
    emoji: "✅",
    color: 0x22c55e,
    closed: true,
    notice: "has been resolved. Thank you for raising it.",
  },
  dismissed: {
    label: "Dismissed",
    emoji: "⚪",
    color: 0x9aa0a6,
    closed: true,
    notice:
      "has been closed without further action. Thank you for raising it all the same.",
  },
  voided: {
    // Voiding is an out-of-character act — a duplicate, a test, or something
    // filed in error — so the label carries the OOC brackets.
    label: "(( Voided ))",
    emoji: "🚫",
    color: 0x4b5563,
    closed: true,
    notice:
      "has been voided. (( Usually a duplicate, a test, or something filed by mistake — nothing to worry about. ))",
  },
};

export function isIncidentStatus(value: string): value is IncidentStatus {
  return (INCIDENT_STATUSES as string[]).includes(value);
}

/** How an incident was dealt with, recorded when it's closed. */
export type IncidentOutcome =
  | "no_action"
  | "informal"
  | "guidance"
  | "warning"
  | "disciplinary"
  | "referred"
  | "unfounded"
  | "duplicate"
  | "other";

export const INCIDENT_OUTCOMES: IncidentOutcome[] = [
  "no_action",
  "informal",
  "guidance",
  "warning",
  "disciplinary",
  "referred",
  "unfounded",
  "duplicate",
  "other",
];

export const INCIDENT_OUTCOME_META: Record<
  IncidentOutcome,
  { label: string; emoji: string }
> = {
  no_action: { label: "No action needed", emoji: "➖" },
  informal: { label: "Resolved informally", emoji: "🤝" },
  guidance: { label: "Guidance or retraining given", emoji: "📘" },
  warning: { label: "Warning issued", emoji: "⚠️" },
  disciplinary: { label: "Disciplinary action taken", emoji: "📝" },
  referred: { label: "Referred onward", emoji: "↗️" },
  unfounded: { label: "Unfounded", emoji: "🚫" },
  duplicate: { label: "Duplicate report", emoji: "🔁" },
  other: { label: "Other", emoji: "•" },
};

export function isIncidentOutcome(value: string): value is IncidentOutcome {
  return (INCIDENT_OUTCOMES as string[]).includes(value);
}

export interface IncidentRow {
  id: number;
  guildId: string;
  sequence: number;
  reporterId: string;
  title: string;
  occurredAt: string;
  location: string | null;
  involved: string | null;
  description: string;
  /** What the reporter offered as evidence, from the form. */
  proof: string | null;
  actionTaken: string | null;
  status: IncidentStatus;
  /** How it was dealt with, set when closing. */
  outcome: IncidentOutcome | null;
  channelId: string | null;
  messageId: string | null;
  /** Thread where evidence is gathered. */
  threadId: string | null;
  handledBy: string | null;
  createdAt: number;
  updatedAt: number;
}

// ---------------------------------------------------------------------------
// Donations
// ---------------------------------------------------------------------------

/**
 * An incoming payment seen through the Fleeca gateway.
 *
 * Only payments made through a payment link the bot generated appear here —
 * the API has no endpoint listing arbitrary incoming bank transfers.
 */
export interface DonationRow {
  id: number;
  guildId: string;
  /** Fleeca's payment UUID. Unique, and what stops a payment being seen twice. */
  paymentId: string;
  amount: number;
  description: string | null;
  payerRouting: string | null;
  payerName: string | null;
  status: string;
  mode: string;
  paidAt: number | null;
  /** At or above the configured threshold, so worth a human look. */
  flagged: number;
  reviewedBy: string | null;
  reviewedAt: number | null;
  /** Message or thread the alert was posted as. */
  channelId: string | null;
  messageId: string | null;
  seenAt: number;
}

// ---------------------------------------------------------------------------
// Treasury
// ---------------------------------------------------------------------------

/** How often salaries are paid, which also sets the default pay window. */
export type TreasuryPeriod = "weekly" | "monthly";

export const TREASURY_PERIODS: TreasuryPeriod[] = ["weekly", "monthly"];

/** Days covered by one period, used as the default attendance window. */
export const PERIOD_DAYS: Record<TreasuryPeriod, number> = {
  weekly: 7,
  monthly: 30,
};

/** Standings that draw a salary. Everyone else is left out of a run. */
/**
 * Standings a payment run considers.
 *
 * Reduced activity is in, and has to be: they are working, and pay here is per
 * shift attended rather than a flat wage, so somebody doing half the shifts
 * already draws half the pay without anybody adjusting anything. Leaving them
 * out would be docking them for the shifts they *did* work.
 */
export const PAYABLE_STANDINGS: EmploymentStatus[] = [
  "active",
  "probation",
  "reduced",
];

/** Why someone was left out of a payment run. */
export type PayrollExclusion =
  | "no_routing"
  | "no_work"
  | "no_salary"
  /** From a partner organisation, so their work is not ours to pay for. */
  | "external";

/**
 * What one position earns, per period.
 *
 * Pay is **per thing attended**, not a flat wage: someone who worked one shift
 * earns one shift's rate. Each component has its own rate, and the caps are
 * expressed in **whole dollars** rather than in a number of attendances —
 * "45k a week max" is the figure that was actually agreed, and a dollar cap
 * says it directly instead of encoding it as a count that has to be multiplied
 * back out. `0` on any cap means uncapped.
 *
 * Shifts and events share `attendanceCap` because the agreed maximum covers
 * both together. Meetings are capped separately so they can be paid on top.
 */
export interface PositionPay {
  /** Per shift attended. */
  shiftRate: number;
  /** Per meeting attended. */
  meetingRate: number;
  /** Per event attended. */
  eventRate: number;
  /** Per application closed by whoever claimed it. */
  applicationRate: number;
  /** Dollar cap on shift and event pay combined. 0 is uncapped. */
  attendanceCap: number;
  /** Dollar cap on meeting pay. 0 is uncapped. */
  meetingCap: number;
  /** Dollar cap on application pay. 0 is uncapped. */
  applicationCap: number;
}

export const EMPTY_POSITION_PAY: PositionPay = {
  shiftRate: 0,
  meetingRate: 0,
  eventRate: 0,
  applicationRate: 0,
  attendanceCap: 0,
  meetingCap: 0,
  applicationCap: 0,
};

/** One earning component on a payslip, kept so a figure can be explained. */
export interface PayrollComponent {
  label: string;
  /** How many of the thing were counted. */
  count: number;
  rate: number;
  /** What that came to before any cap. */
  gross: number;
  /** What it came to after the cap, and so what is actually paid. */
  amount: number;
  /** Set where the cap bit, so the run can say so. */
  cappedAt: number | null;
}

export interface PayrollLine {
  applicationId: number;
  userId: string;
  name: string;
  position: string;
  /** Whole dollars for the period — the sum of `components`. */
  amount: number;
  /** The breakdown behind `amount`, so a payslip can be justified. */
  components: PayrollComponent[];
  routingNumber: string | null;
  creditedMinutes: number;
  shifts: number;
  /** Set when this line can't be paid. */
  excluded: PayrollExclusion | null;
  /**
   * Applications closed by somebody other than the claimer.
   *
   * Not an exclusion: the rest of the line is still payable. It means the 5k
   * for those applications is owed to whoever actually closed them, which the
   * engine deliberately won't guess at, so staff are told to settle it by
   * hand with `/treasury send`.
   */
  unclaimedClosures?: UnclaimedClosure[];
}

/** A closing action taken by somebody who hadn't claimed the application. */
export interface UnclaimedClosure {
  applicationId: number;
  sequence: number;
  /** Who set the final status. */
  closedBy: string;
  /** Who held the claim, where anyone did. */
  claimedBy: string | null;
  closedAt: number;
}

export interface PayrollRun {
  period: TreasuryPeriod;
  /** Inclusive start of the attendance window, epoch ms. */
  since: number;
  until: number;
  /** Calendar period this covers, e.g. `2026-08`. */
  periodKey: string;
  periodLabel: string;
  /** Lines that will appear in the CSV. */
  payable: PayrollLine[];
  /** Lines needing attention, grouped by reason. */
  excluded: PayrollLine[];
  totalAmount: number;
  /** People left out because a previous run already paid them for this period. */
  alreadyPaid: PayrollLine[];
  /**
   * Applications closed by somebody other than whoever claimed them.
   *
   * Carried on the run as well as on the individual lines, because the closer
   * may hold no personnel record at all and so appear on no line — which is
   * exactly the case that would otherwise go unnoticed. A fee is owed here and
   * the engine won't guess to whom: settle it with `/treasury send`.
   */
  unclaimedClosures: UnclaimedClosure[];
}

/** State of a stored payment run. */
export type PayrollRunState = "draft" | "paid";

export interface PayrollRunRow {
  id: number;
  guildId: string;
  period: TreasuryPeriod;
  periodKey: string;
  periodStart: number;
  periodEnd: number;
  totalAmount: number;
  headcount: number;
  state: PayrollRunState;
  createdBy: string;
  createdAt: number;
  paidAt: number | null;
  paidBy: string | null;
  /** How it was settled: `csv` or `api`. */
  method: string | null;
}

export type PaymentStatus = "pending" | "paid" | "failed";

export interface PayrollPaymentRow {
  id: number;
  runId: number;
  guildId: string;
  userId: string;
  applicationId: number;
  name: string;
  routingNumber: string | null;
  amount: number;
  /**
   * What the bank statement says this was for, e.g. `SALARY - 202633`.
   *
   * Written when the run is drafted rather than worked out at the moment of
   * paying, so the CSV and Fleeca cannot describe the same transfer two ways.
   * Null on a run drafted before this existed.
   */
  reason: string | null;
  status: PaymentStatus;
  transferId: string | null;
  failureReason: string | null;
  createdAt: number;
  paidAt: number | null;
}

// ---------------------------------------------------------------------------
// The budget
// ---------------------------------------------------------------------------

/**
 * Money out that payroll doesn't cover.
 *
 * Written down by hand from a receipt, because there is no feed merchant with
 * an API. The point of it is the category: "we spent $41,000 last month" is
 * not a thing anybody can act on, and "$26,000 of it was feed" is.
 */
export interface ExpenseRow {
  id: number;
  guildId: string;
  amount: number;
  /** Free text, suggested from what has been used before. Never empty. */
  category: string;
  description: string | null;
  /** Who was paid: a supplier, a member reimbursed, a landlord. */
  paidTo: string | null;
  /** Where the receipt lives — a forum post, a screenshot, a message link. */
  receiptUrl: string | null;
  /** The day the money left, which is rarely the day it was written down. */
  spentAt: number;
  recordedBy: string;
  recordedAt: number;
}

/** What a category is meant to cost in one period. */
export interface BudgetTargetRow {
  guildId: string;
  category: string;
  amount: number;
  setBy: string;
  setAt: number;
}

/**
 * Categories offered before the organisation has invented its own.
 *
 * Suggestions in a datalist, never a fixed list: a market that starts hiring
 * out its polytunnel should not have to ask anybody to add a category for it.
 */
export const EXPENSE_CATEGORIES = [
  "Supplies",
  "Feed and seed",
  "Equipment",
  "Travel",
  "Personnel",
  "Fringe benefits",
  "Fuel",
  "Repairs",
  "Veterinary",
  "Events",
  "Rent",
  "Utilities",
  "Reimbursement",
] as const;

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

/** How much of what happens gets written to the log. */
export type LogLevel = "off" | "important" | "all";

export const LOG_LEVELS: LogLevel[] = ["off", "important", "all"];

/**
 * How significant an event is.
 *
 * `important` covers anything that changes a record, a decision or a setting —
 * the things you would want to answer "who did this?" about. `minor` is
 * everyday traffic like sign-ups and panel refreshes, only kept at `all`.
 */
export type EventLevel = "important" | "minor";

export interface AuditLogRow {
  id: number;
  guildId: string;
  actorId: string;
  action: string;
  summary: string;
  level: EventLevel;
  target: string | null;
  targetUserId: string | null;
  details: string | null;
  createdAt: number;
}

// ---------------------------------------------------------------------------
// Shifts
// ---------------------------------------------------------------------------

export type ShiftState = "scheduled" | "cancelled" | "completed";

/**
 * Shifts, meetings and events share one engine — sign-ups, reminders and
 * attendance are identical — and differ only in wording, which channel they
 * post to and which roles they ping.
 *
 * They are three kinds rather than one because payroll pays them differently:
 * shifts and events count towards a position's weekly cap, meetings are paid
 * on top of it, and Human Resources is paid for events but not for shifts.
 */
export type ShiftKind = "shift" | "meeting" | "event";

export const SHIFT_KINDS: ShiftKind[] = ["shift", "meeting", "event"];

export interface ShiftKindMeta {
  label: string;
  plural: string;
  emoji: string;
  color: number;
  /** Dashboard URL segment, without a leading slash. */
  path: string;
  /** Slash command that manages this kind, without the leading slash. */
  command: string;
}

/**
 * Per-kind facts, as a table.
 *
 * A lookup rather than `kind === "meeting" ? … : …` scattered about, for the
 * same reason [`tracks.ts`] is a table: with a ternary, adding a third kind
 * silently makes it behave as a shift everywhere, which is exactly what
 * happened when `event` was added.
 */
export const SHIFT_KIND_META: Record<ShiftKind, ShiftKindMeta> = {
  shift: {
    label: "Shift",
    plural: "Shifts",
    emoji: "📋",
    color: 0xc84e06,
    path: "shifts",
    command: "shift",
  },
  meeting: {
    label: "Meeting",
    plural: "Meetings",
    emoji: "🗓️",
    color: 0x8b5cf6,
    path: "meetings",
    command: "meeting",
  },
  event: {
    label: "Event",
    plural: "Events",
    emoji: "🎪",
    color: 0xf59e0b,
    path: "events",
    command: "event",
  },
};

/** How someone answered the attendance call on a shift post. */
export type RsvpResponse = "attending" | "maybe" | "declined";

export const RSVP_RESPONSES: RsvpResponse[] = ["attending", "maybe", "declined"];

export interface RsvpMeta {
  label: string;
  emoji: string;
  /** Whether this answer earns reminders before the shift. */
  remind: boolean;
}

export const RSVP_META: Record<RsvpResponse, RsvpMeta> = {
  attending: { label: "Coming", emoji: "✅", remind: true },
  maybe: { label: "Maybe", emoji: "❔", remind: true },
  declined: { label: "Can't make it", emoji: "❌", remind: false },
};

/** What actually happened, recorded after the shift. */
export type AttendanceStatus = "present" | "late" | "excused" | "absent";

export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  "present",
  "late",
  "excused",
  "absent",
];

export interface AttendanceMeta {
  label: string;
  emoji: string;
  /** Whether this status earns paid time when payouts are added. */
  paid: boolean;
}

export const ATTENDANCE_META: Record<AttendanceStatus, AttendanceMeta> = {
  present: { label: "Present", emoji: "🟢", paid: true },
  late: { label: "Late", emoji: "🟡", paid: true },
  excused: { label: "Excused", emoji: "🔵", paid: false },
  absent: { label: "No-show", emoji: "🔴", paid: false },
};

export function isAttendanceStatus(value: string): value is AttendanceStatus {
  return (ATTENDANCE_STATUSES as string[]).includes(value);
}

export interface ShiftRow {
  id: number;
  guildId: string;
  kind: ShiftKind;
  title: string;
  /** For staff: the staff post and the dashboard. */
  description: string | null;
  /**
   * For the public: the website's What's on and the public announcement.
   * Events only, and nothing public ever falls back to the staff one.
   */
  publicDescription: string | null;
  /**
   * Who it's for: the positions whose holders may sign up. Empty means
   * everybody. Meetings only, so far.
   */
  positions: string[];
  /**
   * Roles pinged in place of the kind's usual ones. Where it's for certain
   * positions and this is empty, those positions' own roles are pinged.
   */
  pingRoleIds: string[];
  location: string | null;
  /**
   * Start time in epoch milliseconds. Always UTC. For an event with a public
   * arrival, this is when the workers arrive: the shift is theirs, so
   * reminders, attendance and pay all run from it.
   */
  startsAt: number;
  /**
   * When the public arrive, for an event where workers come first to set up:
   * between `startsAt` and the end. Null where they arrive together. What the
   * public sees reads this, through `publicStart`.
   */
  publicStartsAt: number | null;
  durationMinutes: number;
  channelId: string | null;
  messageId: string | null;
  /**
   * The second post, in the public channel, where one has been made.
   *
   * Only events get one, and only where a public channel is configured. It
   * carries no sign-up list and no staff buttons — just what is happening and
   * an Interested button — because the whole point of it is that it is read by
   * people who are not staff.
   */
  publicChannelId: string | null;
  publicMessageId: string | null;
  createdBy: string;
  state: ShiftState;
  /**
   * Paid outside the position's ceiling, by a decision of the board.
   *
   * The caps on the pay scale are the agreed maximum for ordinary weeks — a
   * Foreman is paid for three shifts however many they work. Some weeks are
   * not ordinary: a harvest that runs four days, an emergency callout, a gala
   * that takes the whole crew. Marking one exempt means attendance at it earns
   * its full rate and is neither counted towards the ceiling nor limited by
   * it, so the ordinary weeks keep the ordinary ceiling.
   *
   * Only the board may set or clear it, because it is the one control on the
   * dashboard that lets somebody be paid more than the scale says.
   */
  capExempt: number;
  /** Reminder offsets already fired, so a restart can't repeat them. */
  remindersSent: number[];
  /** The same for the public's reminders, where they arrive at their own time. */
  publicRemindersSent: number[];
  /**
   * Thread on the post where reminders are sent, once one has been opened.
   *
   * Null until a reminder needs it: something nobody is reminded about should
   * not leave an empty thread hanging off its message.
   */
  reminderThreadId: string | null;
  createdAt: number;
  updatedAt: number;
}

/** When the public arrive at an event: their own time, or with everybody else. */
export function publicStart(shift: Pick<ShiftRow, "startsAt" | "publicStartsAt">): number {
  return shift.publicStartsAt ?? shift.startsAt;
}

/** When it's over, for workers and public alike. */
export function shiftEnd(shift: Pick<ShiftRow, "startsAt" | "durationMinutes">): number {
  return shift.startsAt + shift.durationMinutes * 60_000;
}

export interface ShiftRsvpRow {
  shiftId: number;
  userId: string;
  response: RsvpResponse;
  respondedAt: number;
  /** The agency they signed up on behalf of, or null for one of ours. */
  asAgency: string | null;
}

/**
 * Somebody outside the sign-up list who wants reminding about an event.
 *
 * Kept apart from the RSVPs deliberately. An RSVP is a member saying they will
 * work it, and it feeds attendance and from there the payroll; interest is a
 * passer-by in a public channel asking to be told when it starts. Putting the
 * two in one table would mean every head-count and every pay run had to
 * remember which was which.
 */
export interface EventInterestRow {
  shiftId: number;
  userId: string;
  markedAt: number;
}

export interface ShiftAttendanceRow {
  shiftId: number;
  userId: string;
  status: AttendanceStatus;
  /** Minutes credited, for the future payout feature. */
  minutes: number;
  recordedBy: string;
  recordedAt: number;
  note: string | null;
  /**
   * The agency they turned up for, or null for one of ours.
   *
   * Payroll counts only the null ones: work done wearing somebody else's hat
   * is not ours to pay for, however many of our roles they also hold.
   */
  asAgency: string | null;
  /**
   * Which of their characters worked it, where that is known.
   *
   * One player is one body, so this never splits a shift in two. It records
   * who turned up so the hours land on the right personnel file.
   */
  characterId: number | null;
}

/** Which tracks are asked for a bank routing number once accepted. */
export type RoutingCollection = "off" | "paid" | "both";

/**
 * What a probation is counted in.
 *
 * Days served is the obvious one and the weakest: somebody can serve thirty
 * days without once turning up. The others count work actually done, which is
 * what a probation is meant to be finding out about. `manual` never ends on
 * its own — for a place that would rather somebody decided every time.
 */
export type ProbationMeasure =
  | "days"
  | "shifts"
  | "attendance"
  | "hours"
  | "manual";

export const PROBATION_MEASURES: ProbationMeasure[] = [
  "days",
  "shifts",
  "attendance",
  "hours",
  "manual",
];

export function isProbationMeasure(value: string): value is ProbationMeasure {
  return (PROBATION_MEASURES as string[]).includes(value);
}

/** The website's seasonal looks: colours and a little decoration, nothing more. */
export const SITE_SEASONS = ["none", "autumn"] as const;
export type SiteSeason = (typeof SITE_SEASONS)[number];

export function isSiteSeason(value: string): value is SiteSeason {
  return (SITE_SEASONS as readonly string[]).includes(value);
}

export interface ProbationMeasureMeta {
  /** How the choice reads in a picker. */
  label: string;
  /** The unit, singular and plural, for "3 of 5 shifts". */
  one: string;
  many: string;
}

export const PROBATION_MEASURE_META: Record<ProbationMeasure, ProbationMeasureMeta> = {
  days: { label: "Days served", one: "day", many: "days" },
  shifts: { label: "Shifts worked", one: "shift", many: "shifts" },
  attendance: {
    label: "Shifts, events and meetings attended",
    one: "attendance",
    many: "attendances",
  },
  hours: { label: "Hours credited", one: "hour", many: "hours" },
  manual: { label: "Until somebody passes them", one: "", many: "" },
};

export const ROUTING_COLLECTION_MODES: RoutingCollection[] = [
  "off",
  "paid",
  "both",
];

export interface ApplicationRow {
  id: number;
  guildId: string;
  userId: string;
  track: Track;
  state: ApplicationState;
  status: Status;
  /** Thread or channel the applicant answers questions in. */
  workspaceId: string | null;
  workspaceMode: WorkspaceMode;
  /** Forum thread where staff manage the application. */
  staffThreadId: string | null;
  /** Message inside the staff thread carrying the management buttons. */
  staffMessageId: string | null;
  /** Index of the question currently being asked. */
  questionIndex: number;
  /** Message carrying the current question, so its components can be cleared. */
  lastQuestionMessageId: string | null;
  /** Permanent URL of the uploaded consent record, when one was uploaded. */
  consentUrl: string | null;
  /** Hash of the image behind `consentUrl`, so a changed render is re-uploaded. */
  consentHash: string | null;
  /** Where they stand with the organisation, once taken on. */
  employmentStatus: EmploymentStatus;
  /** Current job title. Starts from the position applied for, changes on promotion. */
  currentPosition: string | null;
  /** When they left, for a former member of staff. */
  employmentEndedAt: number | null;
  /**
   * When their probation began. Null for somebody who was never on one —
   * everybody who predates this, and anybody added to the roster as Active.
   *
   * Kept apart from `employmentStatus` because the two come apart: a probie
   * on leave reads **On Leave**, and is still on probation when they return.
   */
  probationStartedAt: number | null;
  /** When they came off it, by the sweep or by hand. Null while it runs. */
  probationPassedAt: number | null;
  /**
   * This person's own terms, set by Human Resources or management. Both null
   * means the organisation's default; they are set and cleared together.
   */
  probationMeasure: ProbationMeasure | null;
  probationTarget: number | null;
  /** Bank routing number, collected after acceptance. */
  routingNumber: string | null;
  /** Per-person salary, overriding the position's figure. Null uses the position. */
  salaryOverride: number | null;
  /** Set while we're waiting for the routing number in their thread. */
  awaitingRouting: number;
  /** Forum thread holding the personnel record, in forum mode. */
  personnelThreadId: string | null;
  /** Message holding the personnel record, so it can be updated. */
  personnelMessageId: string | null;
  /** Staff member who claimed the application. */
  claimedBy: string | null;
  /** Staff member who last replied, used when nobody has claimed it. */
  lastRepliedBy: string | null;
  /**
   * Amendment state while an application is on hold.
   *
   * Null when not amending, "?" while waiting for a question number, and
   * otherwise the id of the question whose new answer is awaited.
   */
  editingQuestion: string | null;
  /** Out-of-character details about the player behind the character. */
  oocInfo: OocInfo;
  /**
   * When the interview is, once one has been arranged.
   *
   * Null covers both "not at that stage" and "was arranged and then called
   * off": there is nothing to remind anybody about in either case, and a
   * cancelled time left lying on the record is a time somebody turns up for.
   */
  interviewAt: number | null;
  /** Whoever is holding it. Falls back to nobody named rather than to a guess. */
  interviewWith: string | null;
  /** Where — a channel, a place in the city, or however staff put it. */
  interviewLocation: string | null;
  /** Anything else the applicant should know before turning up. */
  interviewNote: string | null;
  /**
   * Reminder offsets already sent, in minutes before.
   *
   * The same shape shifts use, and for the same reason: a bot that was down
   * over the day-before window must not send that reminder an hour before the
   * interview, when it would read as a mistake.
   */
  interviewRemindersSent: number[];
  /**
   * When the applicant said they would be there.
   *
   * Worth storing rather than inferring from a reply, because the question
   * whoever is interviewing actually has the night before is "is this person
   * coming", and a thread full of chat is not an answer to it.
   */
  interviewConfirmedAt: number | null;
  /**
   * What they said when they asked to move it, if they did.
   *
   * Holds the request rather than a flag, because "can we do Thursday
   * instead" is the whole of the useful information and a boolean would send
   * staff back to the thread to find it.
   */
  interviewMoveNote: string | null;
  /**
   * The GTA:W character this file belongs to.
   *
   * Null on anything filed before accounts were linked, and on anyone who has
   * not connected one, so every lookup has to work without it. Where it is set
   * it is what makes two files on one Discord account tell each other apart.
   */
  gtawCharacterId: number | null;
  /** Where it was made: the Discord interview, or the public website. */
  source: "discord" | "web";
  /**
   * A second job they still do alongside `currentPosition` — somebody moved
   * into Human Resources who still works as a Farmhand. They hold its roles
   * and its dashboard access, are called for its farm jobs, and are paid at
   * whichever rate is higher of the two for each kind of work. Rank (board,
   * management) still comes from `currentPosition` alone.
   */
  alsoPosition: string | null;
  createdAt: number;
  updatedAt: number;
  submittedAt: number | null;
  /** Per-guild sequential number, used in naming templates. */
  sequence: number;
}

export interface AnswerRow {
  applicationId: number;
  questionId: string;
  /** Raw text the applicant supplied. */
  rawValue: string;
  /** Normalised value used in templates (e.g. DOB as DD/MMM/YYYY). */
  value: string;
  answeredAt: number;
}

export interface StatusHistoryRow {
  id: number;
  applicationId: number;
  fromStatus: Status | null;
  toStatus: Status;
  actorId: string;
  note: string | null;
  createdAt: number;
}

export interface ReplyRow {
  id: number;
  applicationId: number;
  actorId: string;
  body: string;
  deliveredToThread: number;
  deliveredToDm: number;
  createdAt: number;
}

/**
 * An interview, written down.
 *
 * The transcript of a scene rather than a summary of it: whoever reads this
 * back six months from now, at a disciplinary or a promotion, wants what was
 * actually said. It is far too long for Discord to carry, which is why it is
 * filed through the dashboard and only pointed at from the staff post.
 */
export interface InterviewRecordingRow {
  id: number;
  guildId: string;
  applicationId: number;
  /** What sitting this was. Null where nobody said. */
  title: string | null;
  body: string;
  /** Who held it, where that is not whoever typed it up. */
  heldBy: string | null;
  /** When it was held, which is rarely when it was filed. */
  heldAt: number | null;
  filedBy: string;
  filedAt: number;
}

/**
 * The most a single recording will take.
 *
 * Generous by design — the point of the whole thing is that Discord's limits
 * are too small — but not unbounded: a page has to render it, and a runaway
 * paste of a whole channel's history helps nobody.
 */
export const RECORDING_LIMIT = 200_000;

/** Everything configurable per guild. */
export interface GuildConfig {
  guildId: string;

  // --- Locations -----------------------------------------------------------
  /** Channel the public application panel is posted in. */
  panelChannelId: string | null;
  /** Message id of the posted panel, so it can be edited in place. */
  panelMessageId: string | null;
  /**
   * Channel the applicant's private thread is created under. Falls back to the
   * panel channel when unset. In `channel` workspace mode this is ignored in
   * favour of `workspaceCategoryId`.
   */
  applicationChannelId: string | null;
  /** Category new channels are created under when workspaceMode is `channel`. */
  workspaceCategoryId: string | null;
  /** Forum channel where submitted applications land for staff review. */
  reviewForumId: string | null;

  // --- Workspace behaviour -------------------------------------------------
  workspaceMode: WorkspaceMode;
  /** Naming template applied when the workspace is first created. */
  threadNameTemplate: string;
  /** Rename the workspace once the applicant's character name is known. */
  renameOnSubmit: number;
  /** Naming template applied after submission, when name tokens are available. */
  threadNameSubmittedTemplate: string;
  /** Title template for the staff forum post. */
  reviewPostTemplate: string;
  /** Minutes of inactivity before an unfinished application is timed out. */
  inactivityTimeoutMinutes: number;
  /** Lock and archive the applicant's workspace on a terminal status. */
  lockOnDecision: number;

  // --- Access --------------------------------------------------------------
  /**
   * Staff roles: let into applicants' private channels. They open nothing on
   * the dashboard or in the commands; access comes from positions alone.
   */
  staffRoleIds: string[];
  /** No longer read: access is by position. Kept so old data still loads. */
  featureRoleIds: Record<string, string[]>;
  /**
   * Features granted by a position, keyed by position name.
   *
   * This is what makes permissions follow the character rather than the
   * account: the position comes from the personnel file of whoever they are
   * acting as. Empty means roles alone decide, which is how this shipped.
   */
  positionFeatures: Record<string, string[]>;
  /**
   * Every position, most senior first: its name, track and powers. Made and
   * changed on the dashboard's Positions page only. Never empty: a server
   * that has never set it reads `DEFAULT_POSITIONS`.
   */
  positions: PositionDef[];
  /**
   * When on, a position's grants replace role grants instead of adding to
   * them, so a Farmhand alt cannot use powers the account's roles carry.
   *
   * Off by default, because turning it on can take access away and that
   * should be somebody's decision rather than a side effect of upgrading.
   * The owner and Manage Server escape hatch survives either way.
   */
  strictCharacterPermissions: number;
  /**
   * When on, Manage Server no longer grants every feature — only the roles
   * configured for it do. Settings and the server owner are always reachable,
   * so this can't lock everyone out.
   */
  strictPermissions: number;
  /** Roles pinged when a volunteer application is submitted. */
  volunteerPingRoleIds: string[];
  /** Roles pinged when a paid application is submitted. */
  paidPingRoleIds: string[];
  exemptPingRoleIds: string[];

  // --- On acceptance -------------------------------------------------------
  /** Roles granted when a volunteer application is accepted. */
  volunteerAcceptRoleIds: string[];
  /** Roles granted when a paid application is accepted. */
  paidAcceptRoleIds: string[];
  exemptAcceptRoleIds: string[];
  /**
   * Extra role granted per paid position, keyed by the position label.
   * Applied on top of `paidAcceptRoleIds`.
   */
  positionRoleIds: Record<string, string[]>;
  /** Roles removed on acceptance, e.g. an "Applicant" holding role. */
  removeOnAcceptRoleIds: string[];
  /** Set the member's server nickname when they're accepted. */
  renameOnAccept: number;
  /** Token template for that nickname. */
  nicknameTemplate: string;
  /**
   * Channel personnel records are filed in. A forum gets a thread per person;
   * a text channel gets one message each.
   */
  personnelChannelId: string | null;
  /** Title template for the personnel record, when filed in a forum. */
  personnelTitleTemplate: string;
  /** Which tracks are asked for a routing number once accepted. */
  collectRouting: RoutingCollection;
  /**
   * How a new hire's probation is measured, and how much of it they need.
   * Everybody taken on starts on probation; these say when it ends.
   */
  probationMeasure: ProbationMeasure;
  probationTarget: number;

  // --- The public website --------------------------------------------------
  /**
   * Whether the website takes applications. Each track's own open switch
   * still applies; this pauses the website alone, leaving Discord open.
   */
  webApplicationsOpen: number;
  /** A lasting invite to the server, for applicants who need to join. */
  discordInviteUrl: string | null;
  /** The organisation's Facebrowser page, linked from the website's footer. */
  facebrowserUrl: string;
  /** The in-game phone number shown in the website's footer, or empty for none. */
  hotline: string;
  /** The domain after staff mail addresses. Empty: taken from the organisation's website. */
  mailDomain: string;
  /** The domain after everybody else's mail addresses. */
  mailGuestDomain: string;
  /** A seasonal touch on the website's look, or none. */
  siteSeason: SiteSeason;
  /**
   * Postings marked filled: paid positions, and `VOLUNTEER_POSTING`. A filled posting
   * takes no applications, on the website or in Discord, while its track
   * stays open for the rest.
   */
  filledPositions: string[];
  /** Whether website photos are uploaded to the Zipline CDN rather than kept here. */
  siteImagesCdn: number;
  /**
   * A donor's giving in a calendar year at which they are reached out to with
   * the donation form, and the line past which the form is required.
   */
  donationFormWarnAt: number;
  donationFormLimit: number;

  // --- Shifts --------------------------------------------------------------
  /** Channel shift posts and reminders go to. */
  shiftChannelId: string | null;
  /** Roles pinged when a shift is posted and when reminders fire. */
  shiftPingRoleIds: string[];
  /** Minutes before the start to remind. 0 means "at the start". */
  shiftReminderOffsets: number[];
  /** Minutes before an interview to remind both sides. */
  interviewReminderOffsets: number[];
  /** Default length of a shift, when none is given. */
  defaultShiftMinutes: number;

  // --- Meetings ------------------------------------------------------------
  meetingChannelId: string | null;
  meetingPingRoleIds: string[];
  defaultMeetingMinutes: number;
  /** Minutes of a meeting, once written up. */
  meetingMinutesChannelId: string | null;

  // --- Events --------------------------------------------------------------
  /** Channel market event posts and reminders go to. */
  eventChannelId: string | null;
  eventPingRoleIds: string[];
  defaultEventMinutes: number;
  /**
   * Where the public announcement of an event goes, if anywhere.
   *
   * Unset means events are staff-facing only, which is what every server had
   * before this existed. Set it and each new event gets a second, plainer post
   * there with an Interested button on it.
   */
  eventPublicChannelId: string | null;

  // --- Discipline ----------------------------------------------------------
  /** Where disciplinary records and activity checks are filed. */
  disciplinaryChannelId: string | null;
  /** Days someone has to answer an activity check before they're flagged. */
  activityCheckDays: number;

  // --- Incidents -----------------------------------------------------------
  /** Forum or text channel incident reports are posted to. */
  incidentChannelId: string | null;
  /** Roles pinged when an incident is reported. */
  incidentPingRoleIds: string[];

  // --- Audit log -----------------------------------------------------------
  /**
   * Where the log is written. May be a text channel, an existing thread
   * (created by anyone), or a forum — a forum gets a thread made for it.
   */
  logChannelId: string | null;
  /** Thread inside `logChannelId` when that is a forum. Resolved on first use. */
  logThreadId: string | null;
  /** Title of the thread the bot opens in a forum. */
  logThreadName: string;
  logLevel: LogLevel;

  // --- Treasury ------------------------------------------------------------
  treasuryPeriod: TreasuryPeriod;
  /**
   * What each position earns, keyed by position label.
   *
   * Replaces the flat `positionSalaries` figure, which paid the same amount
   * whether somebody worked one shift or ten.
   */
  positionPay: Record<string, PositionPay>;
  /**
   * Credited minutes someone must have worked in the window to be paid.
   * 1 means "any shift at all".
   */
  treasuryMinMinutes: number;
  /** Template for the CSV comment column. */
  treasuryCommentTemplate: string;

  /**
   * Where a settled payment run is announced.
   *
   * Null posts nowhere, which is the default: a server that has not said where
   * this goes should not have it turning up in whatever channel was handy.
   */
  payrollChannelId: string | null;
  /** Where changelog entries are posted. None set, they show on the dashboard only. */
  changelogChannelId: string | null;
  /** Where partner orders from the website's portal are posted for staff. */
  ordersChannelId: string | null;
  /** Where pantry partner interest is posted for staff. None set, the dashboard only. */
  pantryChannelId: string | null;
  /** Whether businesses can register interest in hosting a pantry, on the website and Discord. */
  pantryOpen: number;
  /** The Facebrowser page the dashboard posts as, with its name and handle for show. */
  facebrowserPageId: number | null;
  facebrowserPageName: string | null;
  facebrowserPageUsername: string | null;

  // --- Donations -----------------------------------------------------------
  /** Channel or forum incoming payments are announced in. */
  donationChannelId: string | null;
  /** Roles pinged when a payment is flagged. */
  donationPingRoleIds: string[];
  /** At or above this many dollars, a payment is flagged for review. */
  donationThreshold: number;
  /** Announce every payment, not only flagged ones. */
  donationPostAll: number;
  /** Whether to poll Fleeca for incoming payments at all. */
  donationWatch: number;
  /**
   * Where the self-service donation panel is posted, and which message it is.
   *
   * Separate from `donationChannelId`, which is where *incoming* payments are
   * announced to staff. These are opposite audiences: one is the invitation,
   * the other is the bookkeeping, and posting either in the other's channel
   * would be a mistake.
   */
  donationPanelChannelId: string | null;
  donationPanelMessageId: string | null;
  /**
   * When the first sync completed, or null if it hasn't.
   *
   * Recorded explicitly rather than inferred from "are there any rows yet",
   * because an account with no payments would never stop looking like a first
   * sync and would swallow its first real payment.
   */
  donationSyncedAt: number | null;

  // --- Track availability --------------------------------------------------
  volunteerOpen: number;
  paidOpen: number;
  exemptOpen: number;
  /**
   * Leave the exempt track off the panel entirely.
   *
   * Presentational, and separate from `exemptOpen`: hiding it removes the
   * section rather than closing the track, so exempt staff already on the
   * books and `/personnel track` are unaffected either way.
   */
  exemptHidden: number;
  /**
   * Leave the volunteer track off the panel entirely. On by default: the
   * market hires paid staff, and volunteering is there for a server that
   * wants it. Presentational, like `exemptHidden`.
   */
  volunteerHidden: number;
  /** Shown to applicants when a closed track's button is pressed. */
  closedMessage: string;

  // --- Panel copy ----------------------------------------------------------
  panelTitle: string;
  panelAccentColor: number;
  volunteerHeading: string;
  volunteerBody: string;
  volunteerRequirements: string;
  volunteerButtonLabel: string;
  paidHeading: string;
  paidBody: string;
  paidRequirements: string;
  paidButtonLabel: string;

  exemptHeading: string;
  exemptBody: string;
  exemptRequirements: string;
  exemptButtonLabel: string;
  oocHeading: string;
  oocRequirements: string;
  /** Optional image shown at the bottom of the panel. */
  panelImageUrl: string | null;

  // --- Rules ---------------------------------------------------------------
  /** Enforce a minimum character age from the date of birth answer. */
  enforceAge: number;
  volunteerMinAge: number;
  paidMinAge: number;
  exemptMinAge: number;
  /** Allow a user to hold more than one open application at a time. */
  allowMultipleOpen: number;
  /** Allow re-applying after a terminal decision. */
  allowReapply: number;
  /** Cooldown in hours before a denied applicant may re-apply. 0 disables. */
  reapplyCooldownHours: number;

  // --- Background check ----------------------------------------------------
  /** Default consent URL pre-filled into the background-check modal. */
  defaultConsentUrl: string | null;
  /** Business name: signs its letters, and is the company on the LSPD request. */
  organisationName: string;
  /** The market's own web page. */
  organisationUrl: string;
  /** Job title under a signed letter, for a sender with no position on file. */
  signatureTitle: string;

  // --- Farm tasks ----------------------------------------------------------
  /** Where jobs are called out. Nothing fires while this is unset. */
  farmTaskChannelId: string | null;
  /** Master switch. Off means nothing fires on its own; `/farmtask fire` still works. */
  farmTaskEnabled: number;
  /** Minutes of quiet after a post before another *random* one may follow. */
  farmTaskQuietMinutes: number;
  /** Most posts in one UTC day, counting every trigger. 0 means no limit. */
  farmTaskDailyCap: number;
  /**
   * Whole dollars for bringing others along on a paid farm job: to the one who
   * did it, and to each paid employee they brought. 0 is no bonus.
   */
  farmHelperBonus: number;
  /** Pinged when a job names no positions of its own. */
  farmTaskPingRoleIds: string[];
  /** Where proof of paid jobs is posted for staff to approve or reject. Unset: the dashboard only. */
  farmProofChannelId: string | null;

  // --- Outside agencies ----------------------------------------------------
  /**
   * Partner organisations, by name, and the roles that mark their people.
   *
   * A partner farm's hands might turn up to help on market day. They are not
   * our staff: they can be called on for a job and their attendance is worth
   * recording, but none of it belongs on our payroll.
   *
   * A map rather than a flat list so a job can call on one agency by name the
   * way it calls on a position, and so a second partner needs no new column.
   */
  agencyRoleIds: Record<string, string[]>;

}

// ---------------------------------------------------------------------------
// Farm tasks
// ---------------------------------------------------------------------------

/**
 * Jobs around the farm, called out to whoever is on.
 *
 * A row here is a *template*, not a job: it describes something that could
 * happen and the circumstances under which it should be raised. Each time one
 * is raised it writes a `FarmTaskRunRow`, which is the thing somebody claims.
 *
 * The point is roleplay prompts, so nothing here is binding: a job nobody
 * claims simply passes.
 */
export type FarmTaskTrigger =
  | "chance"
  | "daily"
  | "weekly"
  | "monthly"
  | "interval"
  | "manual";

export const FARM_TASK_TRIGGERS: FarmTaskTrigger[] = [
  "chance",
  "daily",
  "weekly",
  "monthly",
  "interval",
  "manual",
];

export function isFarmTaskTrigger(value: string): value is FarmTaskTrigger {
  return (FARM_TASK_TRIGGERS as string[]).includes(value);
}

export interface FarmTaskTriggerMeta {
  label: string;
  /** One line, for a list. */
  summary: string;
  /**
   * Whether the job happens on a clock rather than by luck.
   *
   * Scheduled jobs ignore the hours window and the quiet gap: somebody chose
   * the time, and second-guessing it would make the setting a lie. Random ones
   * are the only kind those two exist to hold back.
   */
  scheduled: boolean;
  /** Which extra fields the form should show. Nothing else is read. */
  fields: readonly (
    | "chance"
    | "time"
    | "weekdays"
    | "monthDay"
    | "interval"
    | "window"
  )[];
}

export const FARM_TASK_TRIGGER_META: Record<
  FarmTaskTrigger,
  FarmTaskTriggerMeta
> = {
  chance: {
    label: "By chance",
    summary: "Might come up at any point in its window",
    scheduled: false,
    fields: ["chance", "window", "weekdays"],
  },
  daily: {
    label: "Every day",
    summary: "At the same time each day",
    scheduled: true,
    fields: ["time"],
  },
  weekly: {
    label: "Weekly",
    summary: "At a set time on the days you pick",
    scheduled: true,
    fields: ["time", "weekdays"],
  },
  monthly: {
    label: "Monthly",
    summary: "At a set time on one day of the month",
    scheduled: true,
    fields: ["time", "monthDay"],
  },
  interval: {
    label: "Every so often",
    summary: "On a fixed cycle, however long you set",
    scheduled: false,
    fields: ["interval", "window", "weekdays"],
  },
  manual: {
    label: "Only when called",
    summary: "Never on its own",
    scheduled: true,
    fields: [],
  },
};

/** Whether a trigger reads a given field at all. */
export function triggerUses(
  trigger: FarmTaskTrigger,
  field: FarmTaskTriggerMeta["fields"][number],
): boolean {
  return (FARM_TASK_TRIGGER_META[trigger].fields as readonly string[]).includes(
    field,
  );
}

// ---------------------------------------------------------------------------
// Seasons
// ---------------------------------------------------------------------------

/**
 * Time of year a job is eligible at all.
 *
 * A separate axis from the trigger: the trigger says how often, the season says
 * whether the job applies yet. Frost management is a daily job that only means
 * anything in spring; harvest picking runs every day from late August to
 * October and not once otherwise.
 *
 * Stored as `MMDD` integers — 1 March is `301`, 31 October is `1031` — so a
 * comparison is an integer compare and no year ever enters the picture.
 */
export type SeasonBound = number;

/** One stretch of the year. Running backwards wraps the year end. */
export interface SeasonRange {
  from: SeasonBound;
  until: SeasonBound;
}

export interface SeasonPreset extends SeasonRange {
  label: string;
}

/**
 * Named seasons, northern hemisphere, since San Andreas runs on California's
 * calendar. These only fill the two dates in; nothing downstream knows the
 * names, so a custom range behaves identically.
 */
export const SEASON_PRESETS: Record<string, SeasonPreset> = {
  spring: { label: "Spring", from: 301, until: 531 },
  summer: { label: "Summer", from: 601, until: 831 },
  autumn: { label: "Autumn", from: 901, until: 1130 },
  // Wraps the year end, which is the case a naive from/until comparison gets
  // backwards and reads as "never".
  winter: { label: "Winter", from: 1201, until: 228 },
};

/** Days in each month, ignoring leap years: a job on 29 Feb would skip years. */
const MONTH_LENGTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * Reads a day of the year with no year on it.
 *
 * `20/AUG` first, the GTA:World way, and `20 August` alike; an all-numbers
 * `08/20` or `08-20` is month first, as every numeric date here is. Returns
 * null for anything that isn't a date.
 */
export function parseSeasonBound(value: string): SeasonBound | null {
  const text = value.trim();
  let month: number | undefined;
  let day: number;

  const named = /^(\d{1,2})[-/. ]+([A-Za-z]{3,9})$/.exec(text);
  const numeric = /^(\d{1,2})[-/](\d{1,2})$/.exec(text);
  if (named) {
    day = Number(named[1]);
    month = SHORT_MONTHS.findIndex((name) => named[2]!.toUpperCase().startsWith(name)) + 1;
  } else if (numeric) {
    month = Number(numeric[1]);
    day = Number(numeric[2]);
  } else {
    return null;
  }

  if (!month || month < 1 || month > 12) return null;
  if (day < 1 || day > (MONTH_LENGTHS[month - 1] ?? 31)) return null;

  return month * 100 + day;
}

const SHORT_MONTHS = [
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
  "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
];

/** `20/AUG`: how a season's edge is written back into a form. */
export function formatSeasonBound(bound: SeasonBound): string {
  return `${String(bound % 100).padStart(2, "0")}/${SHORT_MONTHS[Math.floor(bound / 100) - 1] ?? "?"}`;
}

/** "1 March" rather than "03-01", for anything a person reads. */
export function seasonBoundLabel(bound: SeasonBound): string {
  const month = MONTH_NAMES[Math.floor(bound / 100) - 1] ?? "?";
  return `${bound % 100} ${month}`;
}

/** The `MMDD` of a moment, for comparing against a season. */
export function seasonBoundAt(at: number): SeasonBound {
  const date = new Date(at);
  return (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}

/** The preset a range matches, or null when it is a custom one. */
export function matchSeasonPreset(range: SeasonRange): string | null {
  for (const [key, preset] of Object.entries(SEASON_PRESETS)) {
    if (preset.from === range.from && preset.until === range.until) return key;
  }
  return null;
}

/** Whether a moment falls inside one range, wrapping the year end. */
export function withinRange(range: SeasonRange, today: SeasonBound): boolean {
  if (range.from <= range.until) {
    return today >= range.from && today <= range.until;
  }
  return today >= range.from || today <= range.until;
}

/** Who a job is put to. */
export type FarmTaskAssignment = "anyone" | "random";

export const FARM_TASK_ASSIGNMENTS: FarmTaskAssignment[] = ["anyone", "random"];

export function isFarmTaskAssignment(
  value: string,
): value is FarmTaskAssignment {
  return (FARM_TASK_ASSIGNMENTS as string[]).includes(value);
}

/** Colour and emoji by how much the job wants attention. */
export type FarmTaskUrgency = "routine" | "timely" | "urgent";

export const FARM_TASK_URGENCIES: FarmTaskUrgency[] = [
  "routine",
  "timely",
  "urgent",
];

export function isFarmTaskUrgency(value: string): value is FarmTaskUrgency {
  return (FARM_TASK_URGENCIES as string[]).includes(value);
}

export interface FarmTaskUrgencyMeta {
  label: string;
  emoji: string;
  color: number;
}

export const FARM_TASK_URGENCY_META: Record<
  FarmTaskUrgency,
  FarmTaskUrgencyMeta
> = {
  routine: { label: "Routine", emoji: "🌱", color: 0x22c55e },
  timely: { label: "Wants doing today", emoji: "🌾", color: 0xf59e0b },
  urgent: { label: "Needs someone now", emoji: "🔥", color: 0xef4444 },
};

/** Every day of the week, as `Date.getUTCDay` numbers them. */
export const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

export interface FarmTaskRow {
  id: number;
  guildId: string;
  title: string;
  body: string;
  location: string | null;
  /** The area of the farm it belongs to. Groups the list; no other effect. */
  category: string | null;
  urgency: FarmTaskUrgency;
  /** Positions called on. Resolved to roles through `positionRoleIds`. */
  positions: string[];
  /**
   * Partner organisations called on, by name.
   *
   * Some of the work is something a partner organisation helps with, so a
   * job can call on them the same way it calls on a position.
   */
  agencies: string[];
  assignment: FarmTaskAssignment;
  trigger: FarmTaskTrigger;
  /** `chance`: the chance of it coming up in any given hour, 1 to 100. */
  chancePercent: number;
  /** The time of day a scheduled job happens, as minutes past midnight UTC. */
  dailyMinute: number | null;
  /** `monthly`: which day of the month, 1 to 28. */
  monthDay: number | null;
  /** `interval`: how long between one and the next, in minutes. */
  intervalMinutes: number | null;
  /**
   * Hours a random job may come up in, as minutes past midnight UTC.
   *
   * Equal values mean any time. Scheduled jobs ignore this entirely: their
   * time of day is the schedule, so a window could only contradict it.
   */
  activeFrom: number;
  activeUntil: number;
  /**
   * Days of the week, as `Date.getUTCDay` numbers them.
   *
   * For `weekly` this *is* the schedule. For the random triggers it narrows
   * when they may come up. Every other trigger ignores it.
   */
  weekdays: number[];
  /** How long before this one may come up again, in minutes. */
  cooldownMinutes: number;
  /**
   * Times of year it applies. An empty list means all year.
   *
   * A list rather than one range, because plenty of jobs run across more than
   * one stretch: pruning is spring *and* summer, and a job can want doing at
   * either end of the year without wanting doing in between.
   *
   * Checked before the trigger, so a harvest job set to run daily simply does
   * nothing for the nine months it makes no sense in.
   */
  seasons: SeasonRange[];
  /** Relative likelihood when several are eligible at the same moment. */
  weight: number;
  /** Whether the post carries a button to take it on. */
  claimable: number;
  /**
   * Whole dollars paid for doing it, once proof is approved. 0 is unpaid, and
   * an unpaid job is marked done with a press, as it always was.
   */
  pay: number;
  enabled: number;
  lastFiredAt: number | null;
  fireCount: number;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface FarmTaskRunRow {
  id: number;
  taskId: number;
  guildId: string;
  channelId: string | null;
  messageId: string | null;
  /** What raised it: a trigger name, or `manual`. */
  reason: string;
  /** Set when the job named one person rather than the whole crew. */
  assignedTo: string | null;
  postedAt: number;
  claimedBy: string | null;
  claimedAt: number | null;
  doneAt: number | null;
  /** When it was cleared off the board because nobody took it. */
  clearedAt: number | null;
}

// ---------------------------------------------------------------------------
// The policy library
// ---------------------------------------------------------------------------

/**
 * Where a policy is in its life.
 *
 * Three states rather than a published flag, because a policy has two ways of
 * not being in force and they mean opposite things: a draft is not in force
 * *yet*, and a retired one was and no longer is. Collapsing them would lose the
 * difference between "don't follow this, it isn't finished" and "don't follow
 * this, it's been replaced".
 */
export type PolicyState = "draft" | "published" | "retired";

export const POLICY_STATES: PolicyState[] = ["draft", "published", "retired"];

export interface PolicyStateMeta {
  label: string;
  emoji: string;
  /** How it reads in the list: a draft is a warning, a retired one is spent. */
  tone?: "ok" | "warn" | "bad";
  blurb: string;
}

export const POLICY_STATE_META: Record<PolicyState, PolicyStateMeta> = {
  draft: {
    label: "Draft",
    emoji: "✏️",
    tone: "warn",
    blurb: "Being written. Nobody is expected to follow it yet.",
  },
  published: {
    label: "In force",
    emoji: "📗",
    tone: "ok",
    blurb: "Current policy. This is what everybody is held to.",
  },
  retired: {
    label: "Retired",
    emoji: "📕",
    tone: "bad",
    blurb: "No longer in force. Kept so decisions made under it still make sense.",
  },
};

export function isPolicyState(value: string): value is PolicyState {
  return (POLICY_STATES as string[]).includes(value);
}

/**
 * One written policy.
 *
 * Deliberately not the same thing as a `/help` topic. Those explain how the
 * bot works and ship with the code; these are the organisation's own rules,
 * written by staff and changed without a deploy.
 */
export interface PolicyRow {
  id: number;
  guildId: string;
  title: string;
  /** Free text, used only to group the list. Blank is fine. */
  category: string | null;
  /** One line under the title, so the list says what each one is for. */
  summary: string | null;
  /** The policy itself, in the same markdown the bot writes elsewhere. */
  body: string;
  state: PolicyState;
  createdBy: string;
  createdAt: number;
  /** Who last saved it, which is not always who wrote it. */
  updatedBy: string;
  updatedAt: number;
  /**
   * Bumped on every save that changed the text.
   *
   * A number rather than a stored history: it is enough for one policy to
   * reference another as "v3", and the audit log already holds who changed
   * what and when.
   */
  revision: number;
}

// ---------------------------------------------------------------------------
// Time away, and time reduced
// ---------------------------------------------------------------------------

/**
 * The three ways somebody steps back.
 *
 * Two of them are absences and one is not, which is the distinction the whole
 * thing turns on: a member on `reduced` is still working. Naming it alongside
 * the leaves anyway is deliberate — it is the same conversation ("I can't give
 * you what I was giving you"), it is asked for in the same place, and burying
 * it somewhere else would mean the person who only needed to say "I'm around,
 * just less" files a full leave instead.
 */
export type LeaveKind = "loa" | "lt_loa" | "reduced";

export const LEAVE_KINDS: LeaveKind[] = ["loa", "lt_loa", "reduced"];

export interface LeaveKindMeta {
  label: string;
  /**
   * The label mid-sentence, written out rather than lower-cased.
   *
   * `"Long-term LOA".toLowerCase()` is "long-term loa", which is not a word
   * anybody has ever typed. An acronym does not stop being one because it is
   * in the middle of a sentence.
   */
  lower: string;
  /**
   * How it reads after "on": *on leave*, *on reduced activity*.
   *
   * Two of them take an article and one does not, which no rule about the
   * strings themselves would tell you — so it is written down.
   */
  onPhrase: string;
  emoji: string;
  /** The standing this puts them in once it is running. */
  standing: EmploymentStatus;
  /** One line, for a dropdown or a list. */
  summary: string;
  /** What it is for, in the member's own terms. */
  blurb: string;
  /**
   * Whether a person has to say yes.
   *
   * Only the long one. A month away is a fact about somebody's life that staff
   * need to know rather than a decision they need to make, and making people
   * wait for a rubber stamp is how you teach them to just go quiet instead.
   * Two months plus is different: it is long enough that the position may need
   * covering, so it is a conversation.
   */
  needsApproval: boolean;
}

export const LEAVE_KIND_META: Record<LeaveKind, LeaveKindMeta> = {
  loa: {
    label: "Leave of absence",
    lower: "leave of absence",
    onPhrase: "on a leave of absence",
    emoji: "🔵",
    standing: "on_leave",
    summary: "Up to one month away",
    blurb:
      "Stepping away for a while. An LOA runs up to **one month** — if you already know it'll be longer than two, file a long-term LOA instead so nobody has to chase you about it.",
    needsApproval: false,
  },
  lt_loa: {
    label: "Long-term LOA",
    lower: "long-term LOA",
    onPhrase: "on a long-term LOA",
    emoji: "🌑",
    standing: "long_leave",
    summary: "More than two months away",
    blurb:
      "For being away **longer than two months**. It needs management to agree, because a position empty that long usually has to be covered — so say what you can and somebody will come back to you.",
    needsApproval: true,
  },
  reduced: {
    label: "Reduced activity",
    lower: "reduced activity",
    onPhrase: "on reduced activity",
    emoji: "🌗",
    standing: "reduced",
    summary: "Still working, but less of it",
    blurb:
      "(( Out of character. )) You can still do the job — you're just not around as much. Nothing about your standing or your pay changes; it tells whoever writes the rota not to count on you for as much, and stops anyone reading a quiet fortnight as you having vanished.",
    needsApproval: false,
  },
};

export function isLeaveKind(value: string): value is LeaveKind {
  return (LEAVE_KINDS as string[]).includes(value);
}

/**
 * Where a request stands.
 *
 * `active` rather than `approved`, because the interesting question about a
 * leave is almost always whether it is running now rather than whether
 * somebody once said yes to it. `ended` covers both coming back and being
 * brought back.
 */
export type LeaveState = "pending" | "active" | "declined" | "ended";

export const LEAVE_STATES: LeaveState[] = [
  "pending",
  "active",
  "declined",
  "ended",
];

export interface LeaveStateMeta {
  label: string;
  tone?: "ok" | "warn" | "bad";
}

export const LEAVE_STATE_META: Record<LeaveState, LeaveStateMeta> = {
  pending: { label: "Waiting on a decision", tone: "warn" },
  active: { label: "Running", tone: "ok" },
  declined: { label: "Declined", tone: "bad" },
  ended: { label: "Finished" },
};

export function isLeaveState(value: string): value is LeaveState {
  return (LEAVE_STATES as string[]).includes(value);
}

/**
 * One request to step back, and what became of it.
 *
 * A table of its own rather than a note on the personnel record, for three
 * reasons the record cannot serve: the two reasons are separate fields and one
 * of them is out of character, a request can be waiting on somebody, and
 * "is this back-to-back with the last one" is a question about dates that
 * string-matching a history note has no business answering.
 */
export interface LeaveRequestRow {
  id: number;
  guildId: string;
  /** The personnel record, which is per character. */
  applicationId: number;
  userId: string;
  kind: LeaveKind;
  /** Why, in character. Goes in the announcement. */
  icReason: string;
  /** Why, out of character. Staff-facing, and marked as OOC wherever shown. */
  oocReason: string;
  state: LeaveState;
  requestedAt: number;
  /** When it started running — the same as `requestedAt` unless it waited. */
  startedAt: number | null;
  endedAt: number | null;
  decidedBy: string | null;
  decidedAt: number | null;
  /** What the decider said, on a decline or an approval with a caveat. */
  decisionNote: string | null;
}

/** Formats minutes past midnight as `HH:MM`. */
export function formatMinuteOfDay(minutes: number): string {
  const clamped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const hours = Math.floor(clamped / 60);
  return `${String(hours).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

/** Reads `HH:MM` back. Returns null for anything else. */
export function parseMinuteOfDay(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;

  return hours * 60 + minutes;
}
