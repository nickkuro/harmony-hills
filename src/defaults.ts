import { DEFAULT_POSITIONS, type GuildConfig, type PositionPay } from "./types.js";

/**
 * The starting pay scale. A starting point only: every figure is changed on
 * the dashboard's Positions page.
 *
 * The clerks and the General Manager are paid per shift or event up to a
 * weekly ceiling, with meetings paid on top and uncapped. Human Resources is
 * on a different basis entirely: per application closed, plus per event with
 * its own ceiling, and no shift pay at all.
 *
 * Caps are dollars rather than counts, so the figure in the table is the
 * figure that was agreed rather than something derived from it.
 */
export const DEFAULT_POSITION_PAY: Record<string, PositionPay> = {
  "General Manager": {
    shiftRate: 15_000,
    meetingRate: 15_000,
    eventRate: 15_000,
    applicationRate: 0,
    attendanceCap: 45_000,
    meetingCap: 0,
    applicationCap: 0,
  },
  "Human Resources": {
    shiftRate: 0,
    meetingRate: 0,
    eventRate: 10_000,
    applicationRate: 5_000,
    // Caps the event pay at three events; application pay is uncapped.
    attendanceCap: 30_000,
    meetingCap: 0,
    applicationCap: 0,
  },
  "Store Clerk": {
    shiftRate: 11_000,
    meetingRate: 11_000,
    eventRate: 11_000,
    applicationRate: 0,
    attendanceCap: 33_000,
    meetingCap: 0,
    applicationCap: 0,
  },
  // Weekends only, so a lower ceiling: two market days a week.
  "Part Time Clerk": {
    shiftRate: 8_000,
    meetingRate: 8_000,
    eventRate: 8_000,
    applicationRate: 0,
    attendanceCap: 16_000,
    meetingCap: 0,
    applicationCap: 0,
  },
};

/**
 * Default panel copy for Harmony Hills Farmers Market; every field is
 * editable at runtime with `/appconfig panel`.
 */
export const DEFAULT_PANEL = {
  title: "Work at Harmony Hills Farmers Market",
  // The barn orange of the logo.
  accentColor: 0xc84e06,

  volunteerHeading: "Volunteer Applications",
  volunteerBody:
    "Lend a hand on market days. The process is easy and takes three minutes or less to fill out.",
  volunteerRequirements: [
    "**Volunteer Requirements**",
    "- You must consent to a background check.",
    "- You must be sixteen (16) or older to apply. Parental consent is required for minors.",
  ].join("\n"),
  volunteerButtonLabel: "Volunteer Position",

  paidHeading: "Join the Team",
  paidBody:
    "Local, organic and fresh, every day guaranteed. We're open every weekend in Harmony, on Bay Tree Canyon Road, and we're looking for friendly faces to help run the market.",
  paidRequirements: [
    "**Requirements**",
    "- You must be eighteen (18) or older to apply.",
    "- You must be available to work weekend market days. ((See below for OOC requirements.))",
    "- Background check consent is a requirement.",
  ].join("\n"),
  paidButtonLabel: "Apply Now",

  // Closed by default. Exempt covers the owners, so it is opened deliberately
  // for a specific appointment rather than left standing open to the public.
  exemptHeading: "Exempt Positions",
  exemptBody:
    "Exempt positions are appointed rather than hired, and carry no salary. They are not open for general application.",
  exemptRequirements: [
    "**Exempt Position Requirements**",
    "- You must be eighteen (18) or older.",
    "- Background check consent is a requirement.",
    "- These positions are unpaid and sit outside our payroll.",
  ].join("\n"),
  exemptButtonLabel: "Exempt Position",

  oocHeading: "OOC Requirements",
  oocRequirements: [
    "- (( We'd like to see you work at least two market shifts and one event per month. ))",
    "- (( If you're in a management position, you're expected to run at least one shift per week and assist/run one event per month. ))",
  ].join("\n"),
} as const;

export const DEFAULT_CLOSED_MESSAGE =
  "We're not taking applications for this position at the moment, but we'd be glad to hear from you when we are.\n\n(( Keep an eye on this channel. The panel updates the moment they reopen. ))";

/**
 * Naming templates. Available tokens are documented in `naming.ts`; the
 * character-name tokens only resolve after the application is submitted, which
 * is why there is a separate post-submission template.
 */
export const DEFAULT_THREAD_NAME_TEMPLATE = "{tracklabel}-{displayname}";
export const DEFAULT_THREAD_NAME_SUBMITTED_TEMPLATE =
  "{tracklabel}-{fullname}";
export const DEFAULT_REVIEW_POST_TEMPLATE =
  "[#{sequence}] {fullname} — {positionortrack}";

/** Server nickname applied on acceptance, when renaming is enabled. */
export const DEFAULT_NICKNAME_TEMPLATE = "{fullname}";

/** Title of a personnel record when filed in a forum channel. */
export const DEFAULT_PERSONNEL_TITLE_TEMPLATE =
  "{fullname} \u2014 {positionortrack}";

/** Minutes before a shift to remind those coming. 0 means at the start. */
export const DEFAULT_SHIFT_REMINDER_OFFSETS = [60, 15, 0];

/**
 * Minutes before an interview to remind both sides.
 *
 * A day and an hour, rather than the shift set. An interview is one
 * appointment made days ahead between two people, and the reminder that
 * actually saves it is the one the evening before — long enough to rearrange
 * if somebody cannot make it. Fifteen minutes before is too late to do
 * anything but apologise.
 */
export const DEFAULT_INTERVIEW_REMINDER_OFFSETS = [1440, 60];

/** Thread the bot opens when the log target is a forum channel. */
export const DEFAULT_LOG_THREAD_NAME = "Audit log";

/** Comment written into each CSV row. Tokens as per naming.ts. */
export const DEFAULT_TREASURY_COMMENT_TEMPLATE = "Salary - {fullname}";

export const DEFAULT_ORGANISATION_NAME = "Harmony Hills Farmers Market";
/** Set it on the dashboard under Settings once the market has a page of its own. */
export const DEFAULT_ORGANISATION_URL = "";
export const DEFAULT_SIGNATURE_TITLE = "Human Resource Specialist";

/**
 * Partner organisations whose people work alongside ours, and the role that
 * marks them. Empty to start with: add them on the dashboard under Partners →
 * Agencies.
 */
export const DEFAULT_AGENCY_ROLE_IDS: Record<string, string[]> = {};

/** Baseline config applied to a guild the first time it is seen. */
export function defaultConfig(guildId: string): GuildConfig {
  return {
    guildId,

    panelChannelId: null,
    panelMessageId: null,
    applicationChannelId: null,
    workspaceCategoryId: null,
    reviewForumId: null,

    workspaceMode: "private_thread",
    threadNameTemplate: DEFAULT_THREAD_NAME_TEMPLATE,
    renameOnSubmit: 1,
    threadNameSubmittedTemplate: DEFAULT_THREAD_NAME_SUBMITTED_TEMPLATE,
    reviewPostTemplate: DEFAULT_REVIEW_POST_TEMPLATE,
    inactivityTimeoutMinutes: 30,
    lockOnDecision: 1,

    staffRoleIds: [],
    featureRoleIds: {},
    positionFeatures: {},
    strictPermissions: 0,
    strictCharacterPermissions: 0,
    volunteerPingRoleIds: [],
    paidPingRoleIds: [],
    exemptPingRoleIds: [],

    volunteerAcceptRoleIds: [],
    paidAcceptRoleIds: [],
    exemptAcceptRoleIds: [],
    positionRoleIds: {},
    removeOnAcceptRoleIds: [],
    renameOnAccept: 0,
    nicknameTemplate: DEFAULT_NICKNAME_TEMPLATE,
    personnelChannelId: null,
    personnelTitleTemplate: DEFAULT_PERSONNEL_TITLE_TEMPLATE,
    collectRouting: "paid",
    // A fortnight on the rota. Days rather than shifts because it is the one
    // measure that means the same thing on a quiet server as a busy one.
    probationMeasure: "days",
    probationTarget: 14,
    webApplicationsOpen: 1,
    discordInviteUrl: null,
    facebrowserUrl: "",
    hotline: "",
    mailDomain: "",
    mailGuestDomain: "mail.sa",
    siteSeason: "autumn",
    siteImagesCdn: 0,
    filledPositions: [],
    positions: DEFAULT_POSITIONS,
    donationFormWarnAt: 40_000,
    donationFormLimit: 50_000,
    shiftChannelId: null,
    shiftPingRoleIds: [],
    shiftReminderOffsets: [...DEFAULT_SHIFT_REMINDER_OFFSETS],
    interviewReminderOffsets: [...DEFAULT_INTERVIEW_REMINDER_OFFSETS],
    defaultShiftMinutes: 120,
    meetingChannelId: null,
    meetingPingRoleIds: [],
    defaultMeetingMinutes: 60,
    meetingMinutesChannelId: null,
    eventChannelId: null,
    eventPublicChannelId: null,
    eventPingRoleIds: [],
    // Market events run longer than a shift: an afternoon rather than an hour.
    defaultEventMinutes: 180,
    disciplinaryChannelId: null,
    activityCheckDays: 7,
    incidentChannelId: null,
    incidentPingRoleIds: [],
    logChannelId: null,
    logThreadId: null,
    logThreadName: DEFAULT_LOG_THREAD_NAME,
    logLevel: "important",
    // Weekly, because the pay scale's caps are weekly figures. A monthly run
    // would have to apportion a weekly ceiling across the month to mean
    // anything, and nobody agreed a monthly number.
    treasuryPeriod: "weekly",
    positionPay: DEFAULT_POSITION_PAY,
    treasuryMinMinutes: 1,
    treasuryCommentTemplate: DEFAULT_TREASURY_COMMENT_TEMPLATE,
    payrollChannelId: null,
    changelogChannelId: null,
    ordersChannelId: null,
    pantryChannelId: null,
    pantryOpen: 1,
    facebrowserPageId: null,
    facebrowserPageName: null,
    facebrowserPageUsername: null,
    donationChannelId: null,
    donationPingRoleIds: [],
    donationThreshold: 10000,
    donationPostAll: 0,
    donationWatch: 1,
    donationPanelChannelId: null,
    donationPanelMessageId: null,
    donationSyncedAt: null,

    volunteerOpen: 0,
    paidOpen: 1,
    exemptOpen: 0,
    exemptHidden: 0,
    volunteerHidden: 1,
    closedMessage: DEFAULT_CLOSED_MESSAGE,

    panelTitle: DEFAULT_PANEL.title,
    panelAccentColor: DEFAULT_PANEL.accentColor,
    volunteerHeading: DEFAULT_PANEL.volunteerHeading,
    volunteerBody: DEFAULT_PANEL.volunteerBody,
    volunteerRequirements: DEFAULT_PANEL.volunteerRequirements,
    volunteerButtonLabel: DEFAULT_PANEL.volunteerButtonLabel,
    paidHeading: DEFAULT_PANEL.paidHeading,
    paidBody: DEFAULT_PANEL.paidBody,
    paidRequirements: DEFAULT_PANEL.paidRequirements,
    paidButtonLabel: DEFAULT_PANEL.paidButtonLabel,
    exemptHeading: DEFAULT_PANEL.exemptHeading,
    exemptBody: DEFAULT_PANEL.exemptBody,
    exemptRequirements: DEFAULT_PANEL.exemptRequirements,
    exemptButtonLabel: DEFAULT_PANEL.exemptButtonLabel,
    oocHeading: DEFAULT_PANEL.oocHeading,
    oocRequirements: DEFAULT_PANEL.oocRequirements,
    panelImageUrl: null,

    enforceAge: 1,
    volunteerMinAge: 16,
    paidMinAge: 18,
    exemptMinAge: 18,
    allowMultipleOpen: 0,
    allowReapply: 1,
    reapplyCooldownHours: 0,

    defaultConsentUrl: null,
    organisationName: DEFAULT_ORGANISATION_NAME,
    organisationUrl: DEFAULT_ORGANISATION_URL,
    signatureTitle: DEFAULT_SIGNATURE_TITLE,

    farmTaskChannelId: null,
    // Off until somebody sets a channel and means it. A bot that starts
    // calling out jobs on its own the moment it updates is a bad surprise.
    farmTaskEnabled: 0,
    farmTaskQuietMinutes: 90,
    farmTaskDailyCap: 6,
    farmHelperBonus: 0,
    farmTaskPingRoleIds: [],
    farmProofChannelId: null,
    agencyRoleIds: { ...DEFAULT_AGENCY_ROLE_IDS },
  };
}
