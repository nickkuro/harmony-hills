import { getDatabase } from "./schema.js";
import { defaultConfig } from "../defaults.js";
import { parsePositions } from "../positions.js";
import {
  DEFAULT_POSITIONS,
  VOLUNTEER_POSTING,
  type PositionDef,
  ALL_WEEKDAYS,
  EMPTY_OOC_INFO,
  DISCIPLINE_ARCHIVE_DAYS,
  APPLICATION_ARCHIVE_DAYS,
  ARCHIVED_APPLICATION_STATUSES,
  isProbationMeasure,
  isSiteSeason,
  type OocInfo,
} from "../types.js";
import type {
  AnswerRow,
  BudgetTargetRow,
  ExpenseRow,
  InterviewRecordingRow,
  SeasonRange,
  FarmTaskRow,
  FarmTaskRunRow,
  DisciplinaryRow,
  DisciplinaryState,
  DisciplinaryType,
  DonationRow,
  EventInterestRow,
  IncidentRow,
  IncidentStatus,
  PaymentStatus,
  PayrollPaymentRow,
  PayrollRunRow,
  PayrollRunState,
  PositionPay,
  AuditLogRow,
  EventLevel,
  AttendanceStatus,
  RsvpResponse,
  ShiftAttendanceRow,
  ShiftRow,
  ShiftRsvpRow,
  ShiftState,
  WebSessionRow,
  GtawLinkRow,
  GtawCharacterRef,
  PersonnelEventRow,
  PersonnelEventType,
  LeaveKind,
  LeaveRequestRow,
  LeaveState,
  PolicyRow,
  PolicyState,
  ApplicationRow,
  ApplicationState,
  GuildConfig,
  ReplyRow,
  Status,
  StatusHistoryRow,
  Track,
  WorkspaceMode,
} from "../types.js";

/** Raw shape of a `guild_config` row as returned by SQLite. */
interface ConfigDbRow {
  guild_id: string;
  panel_channel_id: string | null;
  panel_message_id: string | null;
  application_channel_id: string | null;
  workspace_category_id: string | null;
  review_forum_id: string | null;
  workspace_mode: string;
  thread_name_template: string;
  rename_on_submit: number;
  thread_name_submitted_template: string;
  review_post_template: string;
  inactivity_timeout_minutes: number;
  lock_on_decision: number;
  staff_role_ids: string;
  volunteer_ping_role_ids: string;
  paid_ping_role_ids: string;
  exempt_ping_role_ids: string;
  feature_role_ids: string;
  position_features: string;
  strict_character_permissions: number;
  strict_permissions: number;
  volunteer_accept_role_ids: string;
  paid_accept_role_ids: string;
  exempt_accept_role_ids: string;
  position_role_ids: string;
  remove_on_accept_role_ids: string;
  rename_on_accept: number;
  nickname_template: string;
  personnel_channel_id: string | null;
  personnel_title_template: string;
  collect_routing: string;
  probation_measure: string;
  probation_target: number;
  web_applications_open: number;
  discord_invite_url: string | null;
  facebrowser_url: string;
  hotline: string;
  mail_domain: string;
  mail_guest_domain: string;
  site_season: string;
  site_images_cdn: number;
  filled_positions: string;
  positions: string;
  donation_form_warn_at: number;
  donation_form_limit: number;
  shift_channel_id: string | null;
  shift_ping_role_ids: string;
  shift_reminder_offsets: string;
  interview_reminder_offsets: string;
  default_shift_minutes: number;
  meeting_channel_id: string | null;
  meeting_ping_role_ids: string;
  default_meeting_minutes: number;
  meeting_minutes_channel_id: string | null;
  event_channel_id: string | null;
  event_public_channel_id: string | null;
  event_ping_role_ids: string;
  default_event_minutes: number;
  disciplinary_channel_id: string | null;
  activity_check_days: number;
  incident_channel_id: string | null;
  incident_ping_role_ids: string;
  log_channel_id: string | null;
  log_thread_id: string | null;
  log_thread_name: string;
  log_level: string;
  treasury_period: string;
  position_salaries: string;
  position_pay: string;
  treasury_min_minutes: number;
  treasury_comment_template: string;
  payroll_channel_id: string | null;
  changelog_channel_id: string | null;
  orders_channel_id: string | null;
  pantry_channel_id: string | null;
  pantry_open: number;
  facebrowser_page_id: number | null;
  facebrowser_page_name: string | null;
  facebrowser_page_username: string | null;
  donation_channel_id: string | null;
  donation_ping_role_ids: string;
  donation_threshold: number;
  donation_post_all: number;
  donation_watch: number;
  donation_panel_channel_id: string | null;
  donation_panel_message_id: string | null;
  donation_synced_at: number | null;
  volunteer_open: number;
  paid_open: number;
  exempt_open: number;
  exempt_hidden: number;
  volunteer_hidden: number;
  closed_message: string;
  panel_title: string;
  panel_accent_color: number;
  volunteer_heading: string;
  volunteer_body: string;
  volunteer_requirements: string;
  volunteer_button_label: string;
  paid_heading: string;
  paid_body: string;
  paid_requirements: string;
  paid_button_label: string;
  exempt_heading: string;
  exempt_body: string;
  exempt_requirements: string;
  exempt_button_label: string;
  ooc_heading: string;
  ooc_requirements: string;
  panel_image_url: string | null;
  enforce_age: number;
  volunteer_min_age: number;
  paid_min_age: number;
  exempt_min_age: number;
  allow_multiple_open: number;
  allow_reapply: number;
  reapply_cooldown_hours: number;
  default_consent_url: string | null;
  organisation_name: string;
  organisation_url: string;
  signature_title: string;
  farm_task_channel_id: string | null;
  farm_task_enabled: number;
  farm_task_quiet_minutes: number;
  farm_task_daily_cap: number;
  farm_helper_bonus: number;
  farm_proof_channel_id: string | null;
  farm_task_ping_role_ids: string;
  agency_role_ids: string;
}

interface ApplicationDbRow {
  id: number;
  guild_id: string;
  user_id: string;
  track: string;
  state: string;
  status: string;
  workspace_id: string | null;
  workspace_mode: string;
  staff_thread_id: string | null;
  staff_message_id: string | null;
  question_index: number;
  last_question_message_id: string | null;
  consent_url: string | null;
  consent_hash: string | null;
  employment_status: string;
  current_position: string | null;
  employment_ended_at: number | null;
  probation_started_at: number | null;
  probation_passed_at: number | null;
  probation_measure: string | null;
  probation_target: number | null;
  routing_number: string | null;
  salary_override: number | null;
  awaiting_routing: number;
  personnel_thread_id: string | null;
  personnel_message_id: string | null;
  claimed_by: string | null;
  last_replied_by: string | null;
  editing_question: string | null;
  ooc_info: string | null;
  gtaw_character_id: number | null;
  interview_at: number | null;
  interview_with: string | null;
  interview_location: string | null;
  interview_note: string | null;
  interview_reminders_sent: string;
  interview_confirmed_at: number | null;
  interview_move_note: string | null;
  source: string | null;
  also_position: string | null;
  created_at: number;
  updated_at: number;
  submitted_at: number | null;
  sequence: number;
}

function parseIdList(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}

/** Parses a stored JSON array of numbers, e.g. reminder offsets. */
function parseNumberList(raw: string): number[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is number => typeof v === "number")
      : [];
  } catch {
    return [];
  }
}

/** Parses a stored JSON array of {from, until} season ranges. */
function parseSeasonList(raw: string): SeasonRange[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (entry): entry is SeasonRange =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as SeasonRange).from === "number" &&
        typeof (entry as SeasonRange).until === "number",
    );
  } catch {
    return [];
  }
}

/** Parses a stored JSON object of string -> string[], e.g. feature -> roles. */
/** The stored positions, or the starting list where none have been set. */
function storedPositions(raw: string | null): PositionDef[] {
  const positions = parsePositions(raw);
  if (positions.length === 0) return DEFAULT_POSITIONS;
  // Lists saved before volunteers had a position of their own gain the
  // starting one, which is what accepted volunteers have always been called.
  if (!positions.some((position) => position.track === "volunteer")) {
    return [...positions, { name: VOLUNTEER_POSTING, track: "volunteer", powers: [] }];
  }
  return positions;
}

function parseRoleListMap(raw: string): Record<string, string[]> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>)
        .filter(([, value]) => Array.isArray(value))
        .map(([key, value]) => [
          key,
          (value as unknown[]).filter((v): v is string => typeof v === "string"),
        ]),
    );
  } catch {
    return {};
  }
}

/** Parses a stored JSON object of string -> number, e.g. position -> salary. */
/**
 * Reads the pay scale back, filling any missing field from `EMPTY_POSITION_PAY`.
 *
 * Field-by-field rather than trusting the stored shape, so a row written by an
 * older build — or one missing a rate added since — reads as zero for that
 * component instead of `undefined` leaking into the arithmetic and turning a
 * payslip into `NaN`.
 */
function parsePositionPay(raw: string): Record<string, PositionPay> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {};
  }

  const out: Record<string, PositionPay> = {};

  for (const [position, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value !== "object" || value === null) continue;
    const source = value as Record<string, unknown>;

    const read = (key: keyof PositionPay): number => {
      const found = source[key];
      return typeof found === "number" && Number.isFinite(found) ? found : 0;
    };

    out[position] = {
      shiftRate: read("shiftRate"),
      meetingRate: read("meetingRate"),
      eventRate: read("eventRate"),
      applicationRate: read("applicationRate"),
      attendanceCap: read("attendanceCap"),
      meetingCap: read("meetingCap"),
      applicationCap: read("applicationCap"),
    };
  }

  return out;
}

/** Parses a stored JSON object of string -> string, e.g. position -> role id. */
/**
 * Reads a position-to-roles map.
 *
 * A bare string is accepted as a one-element list: this held a single role per
 * position before it held several, and guilds configured back then still have
 * `{"Farmhand-Worker": "123"}` on disk. Reading both shapes migrates them on
 * the next write without a schema change.
 */
function parseIdMap(raw: string): Record<string, string[]> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }

    const out: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string") {
        out[key] = [value];
      } else if (Array.isArray(value)) {
        const ids = value.filter((id): id is string => typeof id === "string");
        if (ids.length > 0) out[key] = [...new Set(ids)];
      }
    }
    return out;
  } catch {
    return {};
  }
}

function toConfig(row: ConfigDbRow): GuildConfig {
  return {
    guildId: row.guild_id,
    panelChannelId: row.panel_channel_id,
    panelMessageId: row.panel_message_id,
    applicationChannelId: row.application_channel_id,
    workspaceCategoryId: row.workspace_category_id,
    reviewForumId: row.review_forum_id,
    workspaceMode: row.workspace_mode as WorkspaceMode,
    threadNameTemplate: row.thread_name_template,
    renameOnSubmit: row.rename_on_submit,
    threadNameSubmittedTemplate: row.thread_name_submitted_template,
    reviewPostTemplate: row.review_post_template,
    inactivityTimeoutMinutes: row.inactivity_timeout_minutes,
    lockOnDecision: row.lock_on_decision,
    staffRoleIds: parseIdList(row.staff_role_ids),
    volunteerPingRoleIds: parseIdList(row.volunteer_ping_role_ids),
    paidPingRoleIds: parseIdList(row.paid_ping_role_ids),
    exemptPingRoleIds: parseIdList(row.exempt_ping_role_ids),
    featureRoleIds: parseRoleListMap(row.feature_role_ids),
    positionFeatures: parseRoleListMap(row.position_features),
    strictCharacterPermissions: row.strict_character_permissions,
    strictPermissions: row.strict_permissions,
    volunteerAcceptRoleIds: parseIdList(row.volunteer_accept_role_ids),
    paidAcceptRoleIds: parseIdList(row.paid_accept_role_ids),
    exemptAcceptRoleIds: parseIdList(row.exempt_accept_role_ids),
    positionRoleIds: parseIdMap(row.position_role_ids),
    removeOnAcceptRoleIds: parseIdList(row.remove_on_accept_role_ids),
    renameOnAccept: row.rename_on_accept,
    nicknameTemplate: row.nickname_template,
    personnelChannelId: row.personnel_channel_id,
    personnelTitleTemplate: row.personnel_title_template,
    collectRouting: row.collect_routing as GuildConfig["collectRouting"],
    // An unknown value — hand-edited, or from a later version — reads as the
    // default rather than as a measure nothing knows how to count.
    probationMeasure: isProbationMeasure(row.probation_measure)
      ? row.probation_measure
      : "days",
    probationTarget: row.probation_target,
    webApplicationsOpen: row.web_applications_open,
    discordInviteUrl: row.discord_invite_url,
    facebrowserUrl: row.facebrowser_url,
    hotline: row.hotline,
    mailDomain: row.mail_domain ?? "",
    mailGuestDomain: row.mail_guest_domain ?? "mail.sa",
    siteSeason: isSiteSeason(row.site_season) ? row.site_season : "none",
    siteImagesCdn: row.site_images_cdn,
    filledPositions: parseIdList(row.filled_positions),
    positions: storedPositions(row.positions),
    donationFormWarnAt: row.donation_form_warn_at,
    donationFormLimit: row.donation_form_limit,
    shiftChannelId: row.shift_channel_id,
    shiftPingRoleIds: parseIdList(row.shift_ping_role_ids),
    shiftReminderOffsets: parseNumberList(row.shift_reminder_offsets),
    interviewReminderOffsets: parseNumberList(row.interview_reminder_offsets),
    defaultShiftMinutes: row.default_shift_minutes,
    meetingChannelId: row.meeting_channel_id,
    meetingPingRoleIds: parseIdList(row.meeting_ping_role_ids),
    defaultMeetingMinutes: row.default_meeting_minutes,
    meetingMinutesChannelId: row.meeting_minutes_channel_id,
    eventChannelId: row.event_channel_id,
    eventPublicChannelId: row.event_public_channel_id,
    eventPingRoleIds: parseIdList(row.event_ping_role_ids),
    defaultEventMinutes: row.default_event_minutes,
    disciplinaryChannelId: row.disciplinary_channel_id,
    activityCheckDays: row.activity_check_days,
    incidentChannelId: row.incident_channel_id,
    incidentPingRoleIds: parseIdList(row.incident_ping_role_ids),
    logChannelId: row.log_channel_id,
    logThreadId: row.log_thread_id,
    logThreadName: row.log_thread_name,
    logLevel: row.log_level as GuildConfig["logLevel"],
    treasuryPeriod: row.treasury_period as GuildConfig["treasuryPeriod"],
    positionPay: parsePositionPay(row.position_pay),
    treasuryMinMinutes: row.treasury_min_minutes,
    treasuryCommentTemplate: row.treasury_comment_template,
    payrollChannelId: row.payroll_channel_id,
    changelogChannelId: row.changelog_channel_id,
    ordersChannelId: row.orders_channel_id,
    pantryChannelId: row.pantry_channel_id,
    pantryOpen: row.pantry_open,
    facebrowserPageId: row.facebrowser_page_id,
    facebrowserPageName: row.facebrowser_page_name,
    facebrowserPageUsername: row.facebrowser_page_username,
    donationChannelId: row.donation_channel_id,
    donationPingRoleIds: parseIdList(row.donation_ping_role_ids),
    donationThreshold: row.donation_threshold,
    donationPostAll: row.donation_post_all,
    donationWatch: row.donation_watch,
    donationPanelChannelId: row.donation_panel_channel_id,
    donationPanelMessageId: row.donation_panel_message_id,
    donationSyncedAt: row.donation_synced_at,
    volunteerOpen: row.volunteer_open,
    paidOpen: row.paid_open,
    exemptOpen: row.exempt_open,
    exemptHidden: row.exempt_hidden,
    volunteerHidden: row.volunteer_hidden,
    closedMessage: row.closed_message,
    panelTitle: row.panel_title,
    panelAccentColor: row.panel_accent_color,
    volunteerHeading: row.volunteer_heading,
    volunteerBody: row.volunteer_body,
    volunteerRequirements: row.volunteer_requirements,
    volunteerButtonLabel: row.volunteer_button_label,
    paidHeading: row.paid_heading,
    paidBody: row.paid_body,
    paidRequirements: row.paid_requirements,
    paidButtonLabel: row.paid_button_label,
    exemptHeading: row.exempt_heading,
    exemptBody: row.exempt_body,
    exemptRequirements: row.exempt_requirements,
    exemptButtonLabel: row.exempt_button_label,
    oocHeading: row.ooc_heading,
    oocRequirements: row.ooc_requirements,
    panelImageUrl: row.panel_image_url,
    enforceAge: row.enforce_age,
    volunteerMinAge: row.volunteer_min_age,
    paidMinAge: row.paid_min_age,
    exemptMinAge: row.exempt_min_age,
    allowMultipleOpen: row.allow_multiple_open,
    allowReapply: row.allow_reapply,
    reapplyCooldownHours: row.reapply_cooldown_hours,
    defaultConsentUrl: row.default_consent_url,
    organisationName: row.organisation_name,
    organisationUrl: row.organisation_url,
    signatureTitle: row.signature_title,
    farmTaskChannelId: row.farm_task_channel_id,
    farmTaskEnabled: row.farm_task_enabled,
    farmTaskQuietMinutes: row.farm_task_quiet_minutes,
    farmTaskDailyCap: row.farm_task_daily_cap,
    farmHelperBonus: row.farm_helper_bonus ?? 0,
    farmProofChannelId: row.farm_proof_channel_id ?? null,
    farmTaskPingRoleIds: parseIdList(row.farm_task_ping_role_ids),
    agencyRoleIds: parseRoleListMap(row.agency_role_ids),
  };
}

function toApplication(row: ApplicationDbRow): ApplicationRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    userId: row.user_id,
    track: row.track as Track,
    state: row.state as ApplicationState,
    status: row.status as Status,
    workspaceId: row.workspace_id,
    workspaceMode: row.workspace_mode as WorkspaceMode,
    staffThreadId: row.staff_thread_id,
    staffMessageId: row.staff_message_id,
    questionIndex: row.question_index,
    lastQuestionMessageId: row.last_question_message_id,
    consentUrl: row.consent_url,
    consentHash: row.consent_hash,
    employmentStatus: row.employment_status as ApplicationRow["employmentStatus"],
    currentPosition: row.current_position,
    employmentEndedAt: row.employment_ended_at,
    probationStartedAt: row.probation_started_at,
    probationPassedAt: row.probation_passed_at,
    probationMeasure:
      row.probation_measure && isProbationMeasure(row.probation_measure)
        ? row.probation_measure
        : null,
    probationTarget: row.probation_target,
    routingNumber: row.routing_number,
    salaryOverride: row.salary_override,
    awaitingRouting: row.awaiting_routing,
    personnelThreadId: row.personnel_thread_id,
    personnelMessageId: row.personnel_message_id,
    claimedBy: row.claimed_by,
    lastRepliedBy: row.last_replied_by,
    editingQuestion: row.editing_question,
    oocInfo: parseOocInfo(row.ooc_info),
    gtawCharacterId: row.gtaw_character_id,
    interviewAt: row.interview_at,
    interviewWith: row.interview_with,
    interviewLocation: row.interview_location,
    interviewNote: row.interview_note,
    interviewRemindersSent: parseNumberList(row.interview_reminders_sent),
    interviewConfirmedAt: row.interview_confirmed_at,
    interviewMoveNote: row.interview_move_note,
    source: row.source === "web" ? "web" : "discord",
    alsoPosition: row.also_position ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    submittedAt: row.submitted_at,
    sequence: row.sequence,
  };
}

/** Maps `GuildConfig` keys onto their `guild_config` column names. */
const CONFIG_COLUMNS: Record<keyof Omit<GuildConfig, "guildId">, string> = {
  panelChannelId: "panel_channel_id",
  panelMessageId: "panel_message_id",
  applicationChannelId: "application_channel_id",
  workspaceCategoryId: "workspace_category_id",
  reviewForumId: "review_forum_id",
  workspaceMode: "workspace_mode",
  threadNameTemplate: "thread_name_template",
  renameOnSubmit: "rename_on_submit",
  threadNameSubmittedTemplate: "thread_name_submitted_template",
  reviewPostTemplate: "review_post_template",
  inactivityTimeoutMinutes: "inactivity_timeout_minutes",
  lockOnDecision: "lock_on_decision",
  staffRoleIds: "staff_role_ids",
  volunteerPingRoleIds: "volunteer_ping_role_ids",
  paidPingRoleIds: "paid_ping_role_ids",
  exemptPingRoleIds: "exempt_ping_role_ids",
  featureRoleIds: "feature_role_ids",
  positionFeatures: "position_features",
  strictCharacterPermissions: "strict_character_permissions",
  strictPermissions: "strict_permissions",
  volunteerAcceptRoleIds: "volunteer_accept_role_ids",
  paidAcceptRoleIds: "paid_accept_role_ids",
  exemptAcceptRoleIds: "exempt_accept_role_ids",
  positionRoleIds: "position_role_ids",
  removeOnAcceptRoleIds: "remove_on_accept_role_ids",
  renameOnAccept: "rename_on_accept",
  nicknameTemplate: "nickname_template",
  personnelChannelId: "personnel_channel_id",
  personnelTitleTemplate: "personnel_title_template",
  collectRouting: "collect_routing",
  probationMeasure: "probation_measure",
  probationTarget: "probation_target",
  webApplicationsOpen: "web_applications_open",
  discordInviteUrl: "discord_invite_url",
  facebrowserUrl: "facebrowser_url",
  hotline: "hotline",
  mailDomain: "mail_domain",
  mailGuestDomain: "mail_guest_domain",
  siteSeason: "site_season",
  siteImagesCdn: "site_images_cdn",
  filledPositions: "filled_positions",
  positions: "positions",
  donationFormWarnAt: "donation_form_warn_at",
  donationFormLimit: "donation_form_limit",
  shiftChannelId: "shift_channel_id",
  shiftPingRoleIds: "shift_ping_role_ids",
  shiftReminderOffsets: "shift_reminder_offsets",
  interviewReminderOffsets: "interview_reminder_offsets",
  defaultShiftMinutes: "default_shift_minutes",
  meetingChannelId: "meeting_channel_id",
  meetingPingRoleIds: "meeting_ping_role_ids",
  defaultMeetingMinutes: "default_meeting_minutes",
  meetingMinutesChannelId: "meeting_minutes_channel_id",
  eventChannelId: "event_channel_id",
  eventPublicChannelId: "event_public_channel_id",
  eventPingRoleIds: "event_ping_role_ids",
  defaultEventMinutes: "default_event_minutes",
  disciplinaryChannelId: "disciplinary_channel_id",
  activityCheckDays: "activity_check_days",
  incidentChannelId: "incident_channel_id",
  incidentPingRoleIds: "incident_ping_role_ids",
  logChannelId: "log_channel_id",
  logThreadId: "log_thread_id",
  logThreadName: "log_thread_name",
  logLevel: "log_level",
  treasuryPeriod: "treasury_period",
  positionPay: "position_pay",
  treasuryMinMinutes: "treasury_min_minutes",
  treasuryCommentTemplate: "treasury_comment_template",
  payrollChannelId: "payroll_channel_id",
  changelogChannelId: "changelog_channel_id",
  ordersChannelId: "orders_channel_id",
  pantryChannelId: "pantry_channel_id",
  pantryOpen: "pantry_open",
  facebrowserPageId: "facebrowser_page_id",
  facebrowserPageName: "facebrowser_page_name",
  facebrowserPageUsername: "facebrowser_page_username",
  donationChannelId: "donation_channel_id",
  donationPingRoleIds: "donation_ping_role_ids",
  donationThreshold: "donation_threshold",
  donationPostAll: "donation_post_all",
  donationWatch: "donation_watch",
  donationPanelChannelId: "donation_panel_channel_id",
  donationPanelMessageId: "donation_panel_message_id",
  donationSyncedAt: "donation_synced_at",
  volunteerOpen: "volunteer_open",
  paidOpen: "paid_open",
  exemptOpen: "exempt_open",
  exemptHidden: "exempt_hidden",
  volunteerHidden: "volunteer_hidden",
  closedMessage: "closed_message",
  panelTitle: "panel_title",
  panelAccentColor: "panel_accent_color",
  volunteerHeading: "volunteer_heading",
  volunteerBody: "volunteer_body",
  volunteerRequirements: "volunteer_requirements",
  volunteerButtonLabel: "volunteer_button_label",
  paidHeading: "paid_heading",
  paidBody: "paid_body",
  paidRequirements: "paid_requirements",
  paidButtonLabel: "paid_button_label",
  exemptHeading: "exempt_heading",
  exemptBody: "exempt_body",
  exemptRequirements: "exempt_requirements",
  exemptButtonLabel: "exempt_button_label",
  oocHeading: "ooc_heading",
  oocRequirements: "ooc_requirements",
  panelImageUrl: "panel_image_url",
  enforceAge: "enforce_age",
  volunteerMinAge: "volunteer_min_age",
  paidMinAge: "paid_min_age",
  exemptMinAge: "exempt_min_age",
  allowMultipleOpen: "allow_multiple_open",
  allowReapply: "allow_reapply",
  reapplyCooldownHours: "reapply_cooldown_hours",
  defaultConsentUrl: "default_consent_url",
  organisationName: "organisation_name",
  organisationUrl: "organisation_url",
  signatureTitle: "signature_title",
  farmTaskChannelId: "farm_task_channel_id",
  farmTaskEnabled: "farm_task_enabled",
  farmTaskQuietMinutes: "farm_task_quiet_minutes",
  farmTaskDailyCap: "farm_task_daily_cap",
  farmHelperBonus: "farm_helper_bonus",
  farmProofChannelId: "farm_proof_channel_id",
  farmTaskPingRoleIds: "farm_task_ping_role_ids",
  agencyRoleIds: "agency_role_ids",
};

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

/** Returns the guild's config, seeding it with defaults on first access. */
export function getConfig(guildId: string): GuildConfig {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM guild_config WHERE guild_id = ?")
    .get(guildId) as ConfigDbRow | undefined;

  if (row) return toConfig(row);

  const seeded = defaultConfig(guildId);
  db.prepare(
    `INSERT INTO guild_config (
       guild_id, thread_name_template, thread_name_submitted_template,
       review_post_template, closed_message, panel_title, panel_accent_color,
       volunteer_heading, volunteer_body, volunteer_requirements,
       volunteer_button_label, paid_heading, paid_body, paid_requirements,
       paid_button_label, ooc_heading, ooc_requirements,
       organisation_name, organisation_url, signature_title,
       treasury_period, position_pay, agency_role_ids
     ) VALUES (
       @guildId, @threadNameTemplate, @threadNameSubmittedTemplate,
       @reviewPostTemplate, @closedMessage, @panelTitle, @panelAccentColor,
       @volunteerHeading, @volunteerBody, @volunteerRequirements,
       @volunteerButtonLabel, @paidHeading, @paidBody, @paidRequirements,
       @paidButtonLabel, @oocHeading, @oocRequirements,
       @organisationName, @organisationUrl, @signatureTitle,
       @treasuryPeriod, @positionPay, @agencyRoleIds
     )`,
  ).run({
    guildId: seeded.guildId,
    threadNameTemplate: seeded.threadNameTemplate,
    threadNameSubmittedTemplate: seeded.threadNameSubmittedTemplate,
    reviewPostTemplate: seeded.reviewPostTemplate,
    closedMessage: seeded.closedMessage,
    panelTitle: seeded.panelTitle,
    panelAccentColor: seeded.panelAccentColor,
    volunteerHeading: seeded.volunteerHeading,
    volunteerBody: seeded.volunteerBody,
    volunteerRequirements: seeded.volunteerRequirements,
    volunteerButtonLabel: seeded.volunteerButtonLabel,
    paidHeading: seeded.paidHeading,
    paidBody: seeded.paidBody,
    paidRequirements: seeded.paidRequirements,
    paidButtonLabel: seeded.paidButtonLabel,
    oocHeading: seeded.oocHeading,
    oocRequirements: seeded.oocRequirements,
    organisationName: seeded.organisationName,
    organisationUrl: seeded.organisationUrl,
    signatureTitle: seeded.signatureTitle,
    // Written explicitly rather than left to the column default: the SQL
    // default is the old flat-salary world ('monthly', '{}'), and a new guild
    // needs the agreed weekly scale, not an empty one that pays nobody.
    treasuryPeriod: seeded.treasuryPeriod,
    positionPay: JSON.stringify(seeded.positionPay),
    agencyRoleIds: JSON.stringify(seeded.agencyRoleIds),
  });

  return seeded;
}

/** Applies a partial config update. Array fields are stored as JSON. */
export function updateConfig(
  guildId: string,
  patch: Partial<Omit<GuildConfig, "guildId">>,
): GuildConfig {
  getConfig(guildId); // ensure the row exists

  const entries = Object.entries(patch) as [
    keyof Omit<GuildConfig, "guildId">,
    unknown,
  ][];
  if (entries.length === 0) return getConfig(guildId);

  const assignments: string[] = [];
  const params: Record<string, unknown> = { guildId };

  for (const [key, value] of entries) {
    const column = CONFIG_COLUMNS[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    params[key] =
      Array.isArray(value) || (typeof value === "object" && value !== null)
        ? JSON.stringify(value)
        : value;
  }

  // Every key was one this build no longer knows — a dead setting from an
  // older version, most likely. Writing `SET  WHERE` would be a syntax error,
  // so treat it the same as an empty patch and leave the row alone.
  if (assignments.length === 0) return getConfig(guildId);

  getDatabase()
    .prepare(
      `UPDATE guild_config SET ${assignments.join(", ")} WHERE guild_id = @guildId`,
    )
    .run(params);

  return getConfig(guildId);
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

export function createApplication(input: {
  guildId: string;
  userId: string;
  track: Track;
  workspaceMode: WorkspaceMode;
}): ApplicationRow {
  const db = getDatabase();
  const now = Date.now();

  const insert = db.transaction((): number => {
    const row = db
      .prepare(
        "SELECT COALESCE(MAX(sequence), 0) AS max FROM applications WHERE guild_id = ?",
      )
      .get(input.guildId) as { max: number };
    const sequence = row.max + 1;

    const result = db
      .prepare(
        `INSERT INTO applications
           (guild_id, user_id, track, workspace_mode, created_at, updated_at, sequence)
         VALUES (@guildId, @userId, @track, @workspaceMode, @now, @now, @sequence)`,
      )
      .run({ ...input, now, sequence });

    return Number(result.lastInsertRowid);
  });

  const id = insert();
  return getApplication(id)!;
}

export function getApplication(id: number): ApplicationRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM applications WHERE id = ?")
    .get(id) as ApplicationDbRow | undefined;
  return row ? toApplication(row) : null;
}

/**
 * An application by its number in this server: the "#12" on its review post,
 * its thread and its dashboard page, which is what staff know it by. Not the
 * row id, which counts across every server and goes on past deletions.
 */
export function getApplicationByNumber(guildId: string, sequence: number): ApplicationRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM applications WHERE guild_id = ? AND sequence = ? ORDER BY id DESC LIMIT 1")
    .get(guildId, sequence) as ApplicationDbRow | undefined;
  return row ? toApplication(row) : null;
}

/**
 * Everything filed against an application.
 *
 * Counted so the page that asks "are you sure" can say what "sure" costs,
 * item by item, rather than asking somebody to take it on trust. Nobody
 * remembers that a record carries its own warnings until they are gone.
 */
export interface ApplicationTrail {
  answers: number;
  history: number;
  replies: number;
  events: number;
  leaves: number;
  discipline: number;
  /**
   * Payment lines naming this record.
   *
   * Counted but never deleted, and the reason deletion is refused where there
   * are any. A payment run is a record of money that moved; a line of it
   * pointing at a record that no longer exists is a hole in the books, and no
   * amount of tidying up test data is worth one.
   */
  payments: number;
}

const countOne = (sql: string, id: number): number =>
  (getDatabase().prepare(sql).get(id) as { n: number }).n;

export function countApplicationTrail(id: number): ApplicationTrail {
  return {
    answers: countOne("SELECT COUNT(*) AS n FROM answers WHERE application_id = ?", id),
    history: countOne("SELECT COUNT(*) AS n FROM status_history WHERE application_id = ?", id),
    replies: countOne("SELECT COUNT(*) AS n FROM replies WHERE application_id = ?", id),
    events: countOne("SELECT COUNT(*) AS n FROM personnel_events WHERE application_id = ?", id),
    leaves: countOne("SELECT COUNT(*) AS n FROM leave_requests WHERE application_id = ?", id),
    discipline: countOne(
      "SELECT COUNT(*) AS n FROM disciplinary_actions WHERE application_id = ?",
      id,
    ),
    payments: countOne(
      "SELECT COUNT(*) AS n FROM payroll_payments WHERE application_id = ?",
      id,
    ),
  };
}

/**
 * Erases an application and everything filed on it.
 *
 * There is no undo and nothing is archived, because a half-deleted record is
 * worse than either state: it still shows up in a count, still holds a date of
 * birth, and still cannot be opened. If it goes, it goes.
 *
 * Answers, status history, replies, personnel events and leave requests come
 * away on the foreign keys. Warnings are deleted here rather than cascaded
 * because their column has no constraint on it — they were written to survive
 * a record being rebuilt, which is exactly the case this one is not.
 *
 * Refuses where the record has been paid, so a payment run can never end up
 * with a line pointing at nothing. The caller checks first and says so
 * properly; this is the backstop for anything that doesn't.
 */
export function deleteApplication(id: number): boolean {
  const db = getDatabase();

  return db.transaction(() => {
    const paid = countOne(
      "SELECT COUNT(*) AS n FROM payroll_payments WHERE application_id = ?",
      id,
    );
    if (paid > 0) return false;

    db.prepare("DELETE FROM disciplinary_actions WHERE application_id = ?").run(id);
    db.prepare("DELETE FROM records_desk WHERE application_id = ?").run(id);
    // Their staff mailbox, with its mail, and anything only they held.
    db.prepare("DELETE FROM mail_items WHERE mailbox_id IN (SELECT id FROM mailboxes WHERE application_id = ?)").run(id);
    db.prepare("DELETE FROM mailboxes WHERE application_id = ?").run(id);
    db.prepare(
      "DELETE FROM mail_messages WHERE NOT EXISTS (SELECT 1 FROM mail_items i WHERE i.message_id = mail_messages.id)",
    ).run();
    const result = db.prepare("DELETE FROM applications WHERE id = ?").run(id);
    return result.changes > 0;
  })();
}

/**
 * Reads the OOC block, tolerating anything that isn't the shape expected.
 *
 * Stored as JSON in one column rather than three, so adding another OOC field
 * later doesn't mean another migration.
 */
function parseOocInfo(raw: string | null): OocInfo {
  if (!raw) return { ...EMPTY_OOC_INFO };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { ...EMPTY_OOC_INFO };
    }

    const record = parsed as Record<string, unknown>;
    const read = (key: string): string | null => {
      const value = record[key];
      return typeof value === "string" && value.trim() ? value.trim() : null;
    };

    return {
      forumName: read("forumName"),
      discordName: read("discordName"),
      timezone: read("timezone"),
    };
  } catch {
    return { ...EMPTY_OOC_INFO };
  }
}

/** Finds the application whose applicant workspace is this channel/thread. */
export function getApplicationByWorkspace(
  workspaceId: string,
): ApplicationRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM applications WHERE workspace_id = ?")
    .get(workspaceId) as ApplicationDbRow | undefined;
  return row ? toApplication(row) : null;
}

/**
 * Submitted applications belonging to one user, across every guild, newest
 * first. Used to route a DM reply, where there is no channel to match on.
 */
export function getSubmittedApplicationsByUser(userId: string): ApplicationRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE user_id = ? AND state = 'submitted'
       ORDER BY id DESC`,
    )
    .all(userId) as ApplicationDbRow[];
  return rows.map(toApplication);
}

/** Finds the application backing a staff review forum thread. */
export function getApplicationByStaffThread(
  staffThreadId: string,
): ApplicationRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM applications WHERE staff_thread_id = ?")
    .get(staffThreadId) as ApplicationDbRow | undefined;
  return row ? toApplication(row) : null;
}

/** An in-progress interview the user has not finished yet. */
export function getActiveInterview(
  guildId: string,
  userId: string,
): ApplicationRow | null {
  const row = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE guild_id = ? AND user_id = ? AND state = 'in_progress'
       ORDER BY id DESC LIMIT 1`,
    )
    .get(guildId, userId) as ApplicationDbRow | undefined;
  return row ? toApplication(row) : null;
}

/**
 * Applications that are either mid-interview or submitted but not yet decided.
 * Used to enforce the "one open application" rule.
 */
export function getOpenApplications(
  guildId: string,
  userId: string,
): ApplicationRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE guild_id = ? AND user_id = ?
         AND state IN ('in_progress', 'submitted')
         AND status NOT IN ('accepted', 'denied', 'withdrawn')
       ORDER BY id DESC`,
    )
    .all(guildId, userId) as ApplicationDbRow[];
  return rows.map(toApplication);
}

/** Most recent application that reached a terminal status, for cooldowns. */
export function getLastDecidedApplication(
  guildId: string,
  userId: string,
  track: Track,
): ApplicationRow | null {
  const row = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE guild_id = ? AND user_id = ? AND track = ?
         AND status IN ('accepted', 'denied', 'withdrawn')
       ORDER BY updated_at DESC LIMIT 1`,
    )
    .get(guildId, userId, track) as ApplicationDbRow | undefined;
  return row ? toApplication(row) : null;
}

/** Every application a member has made in this guild, newest first. */
export function getApplicationsForUser(
  guildId: string,
  userId: string,
): ApplicationRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE guild_id = ? AND user_id = ?
       ORDER BY id DESC LIMIT 25`,
    )
    .all(guildId, userId) as ApplicationDbRow[];
  return rows.map(toApplication);
}

// ---------------------------------------------------------------------------
// Disciplinary actions
// ---------------------------------------------------------------------------

interface DisciplinaryDbRow {
  id: number;
  guild_id: string;
  user_id: string;
  application_id: number | null;
  type: string;
  reason: string;
  notes: string | null;
  issued_by: string;
  issued_at: number;
  expires_at: number | null;
  deadline_at: number | null;
  state: string;
  acknowledged_at: number | null;
  voided_by: string | null;
  voided_at: number | null;
  void_reason: string | null;
  channel_id: string | null;
  message_id: string | null;
}

function toDisciplinary(row: DisciplinaryDbRow): DisciplinaryRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    userId: row.user_id,
    applicationId: row.application_id,
    type: row.type as DisciplinaryType,
    reason: row.reason,
    notes: row.notes,
    issuedBy: row.issued_by,
    issuedAt: row.issued_at,
    expiresAt: row.expires_at,
    deadlineAt: row.deadline_at,
    state: row.state as DisciplinaryState,
    acknowledgedAt: row.acknowledged_at,
    voidedBy: row.voided_by,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
    channelId: row.channel_id,
    messageId: row.message_id,
  };
}

export function createDisciplinary(input: {
  guildId: string;
  userId: string;
  applicationId: number | null;
  type: DisciplinaryType;
  reason: string;
  notes: string | null;
  issuedBy: string;
  expiresAt: number | null;
  deadlineAt: number | null;
  state: DisciplinaryState;
}): DisciplinaryRow {
  const result = getDatabase()
    .prepare(
      `INSERT INTO disciplinary_actions
         (guild_id, user_id, application_id, type, reason, notes, issued_by,
          issued_at, expires_at, deadline_at, state)
       VALUES (@guildId, @userId, @applicationId, @type, @reason, @notes,
               @issuedBy, @now, @expiresAt, @deadlineAt, @state)`,
    )
    .run({ ...input, now: Date.now() });

  return getDisciplinary(Number(result.lastInsertRowid))!;
}

export function getDisciplinary(id: number): DisciplinaryRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM disciplinary_actions WHERE id = ?")
    .get(id) as DisciplinaryDbRow | undefined;
  return row ? toDisciplinary(row) : null;
}

export function getDisciplinaryFor(
  guildId: string,
  userId: string,
): DisciplinaryRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM disciplinary_actions
       WHERE guild_id = ? AND user_id = ?
       ORDER BY issued_at DESC LIMIT 50`,
    )
    .all(guildId, userId) as DisciplinaryDbRow[];
  return rows.map(toDisciplinary);
}

/** Activity checks whose deadline has passed without a reply. */
export function getOverdueActivityChecks(): DisciplinaryRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM disciplinary_actions
       WHERE type = 'activity_check' AND state = 'pending'
         AND deadline_at IS NOT NULL AND deadline_at < ?`,
    )
    .all(Date.now()) as DisciplinaryDbRow[];
  return rows.map(toDisciplinary);
}

/** Conduct records past their expiry that are still marked active. */
/**
 * Every activity check in a guild issued since `sinceMs`, newest first.
 *
 * Used to build the sweep report and, before a sweep, to leave alone anyone
 * who already has one open or answered one recently.
 */
export function getActivityChecks(
  guildId: string,
  sinceMs: number,
): DisciplinaryRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM disciplinary_actions
       WHERE guild_id = ? AND type = 'activity_check' AND issued_at >= ?
       ORDER BY issued_at DESC`,
    )
    .all(guildId, sinceMs) as DisciplinaryDbRow[];
  return rows.map(toDisciplinary);
}

export function getLapsedDisciplinary(): DisciplinaryRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM disciplinary_actions
       WHERE state = 'active' AND expires_at IS NOT NULL AND expires_at < ?`,
    )
    .all(Date.now()) as DisciplinaryDbRow[];
  return rows.map(toDisciplinary);
}

export function updateDisciplinary(
  id: number,
  patch: Partial<
    Pick<
      DisciplinaryRow,
      | "state"
      | "acknowledgedAt"
      | "voidedBy"
      | "voidedAt"
      | "voidReason"
      | "notes"
    >
  >,
): DisciplinaryRow | null {
  const columns: Record<string, string> = {
    state: "state",
    notes: "notes",
    acknowledgedAt: "acknowledged_at",
    voidedBy: "voided_by",
    voidedAt: "voided_at",
    voidReason: "void_reason",
  };

  const assignments: string[] = [];
  const params: Record<string, unknown> = { id };

  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    params[key] = value;
  }

  if (assignments.length === 0) return getDisciplinary(id);

  getDatabase()
    .prepare(
      `UPDATE disciplinary_actions SET ${assignments.join(", ")} WHERE id = @id`,
    )
    .run(params);

  return getDisciplinary(id);
}

// ---------------------------------------------------------------------------
// Incident reports
// ---------------------------------------------------------------------------

interface IncidentDbRow {
  id: number;
  guild_id: string;
  sequence: number;
  reporter_id: string;
  title: string;
  occurred_at: string;
  location: string | null;
  involved: string | null;
  description: string;
  proof: string | null;
  action_taken: string | null;
  status: string;
  outcome: string | null;
  thread_id: string | null;
  channel_id: string | null;
  message_id: string | null;
  handled_by: string | null;
  created_at: number;
  updated_at: number;
}

function toIncident(row: IncidentDbRow): IncidentRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    sequence: row.sequence,
    reporterId: row.reporter_id,
    title: row.title,
    occurredAt: row.occurred_at,
    location: row.location,
    involved: row.involved,
    description: row.description,
    proof: row.proof,
    actionTaken: row.action_taken,
    status: row.status as IncidentStatus,
    outcome: row.outcome as IncidentRow["outcome"],
    threadId: row.thread_id,
    channelId: row.channel_id,
    messageId: row.message_id,
    handledBy: row.handled_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createIncident(input: {
  guildId: string;
  reporterId: string;
  title: string;
  occurredAt: string;
  location: string | null;
  involved: string | null;
  description: string;
  proof: string | null;
}): IncidentRow {
  const db = getDatabase();
  const now = Date.now();

  const insert = db.transaction((): number => {
    // Past any number a deleted report had, so none comes round again.
    const row = db
      .prepare(
        `SELECT MAX(
           (SELECT COALESCE(MAX(sequence), 0) FROM incidents WHERE guild_id = @guildId),
           (SELECT COALESCE(MAX(highest), 0) FROM retired_sequences WHERE guild_id = @guildId AND kind = 'incident')
         ) AS max`,
      )
      .get({ guildId: input.guildId }) as { max: number };

    const result = db
      .prepare(
        `INSERT INTO incidents
           (guild_id, sequence, reporter_id, title, occurred_at, location,
            involved, description, proof, created_at, updated_at)
         VALUES (@guildId, @sequence, @reporterId, @title, @occurredAt,
                 @location, @involved, @description, @proof, @now, @now)`,
      )
      .run({ ...input, sequence: row.max + 1, now });

    return Number(result.lastInsertRowid);
  });

  return getIncident(insert())!;
}

export function getIncident(id: number): IncidentRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM incidents WHERE id = ?")
    .get(id) as IncidentDbRow | undefined;
  return row ? toIncident(row) : null;
}

/**
 * Deletes an incident report outright, keeping its number as used so the
 * next report doesn't take it.
 */
export function deleteIncident(id: number): boolean {
  const db = getDatabase();
  return db.transaction(() => {
    const row = db.prepare("SELECT guild_id, sequence FROM incidents WHERE id = ?").get(id) as
      | { guild_id: string; sequence: number }
      | undefined;
    if (!row) return false;
    db.prepare(
      `INSERT INTO retired_sequences (guild_id, kind, highest) VALUES (?, 'incident', ?)
       ON CONFLICT (guild_id, kind) DO UPDATE SET highest = MAX(highest, excluded.highest)`,
    ).run(row.guild_id, row.sequence);
    return db.prepare("DELETE FROM incidents WHERE id = ?").run(id).changes > 0;
  })();
}

export function getIncidents(
  guildId: string,
  status?: string,
  limit = 25,
): IncidentRow[] {
  const db = getDatabase();
  const rows = status
    ? (db
        .prepare(
          `SELECT * FROM incidents WHERE guild_id = ? AND status = ?
           ORDER BY id DESC LIMIT ?`,
        )
        .all(guildId, status, limit) as IncidentDbRow[])
    : (db
        .prepare(
          "SELECT * FROM incidents WHERE guild_id = ? ORDER BY id DESC LIMIT ?",
        )
        .all(guildId, limit) as IncidentDbRow[]);

  return rows.map(toIncident);
}

export function updateIncident(
  id: number,
  patch: Partial<
    Pick<
      IncidentRow,
      | "status"
      | "channelId"
      | "messageId"
      | "threadId"
      | "handledBy"
      | "actionTaken"
      | "outcome"
    >
  >,
): IncidentRow | null {
  const columns: Record<string, string> = {
    status: "status",
    channelId: "channel_id",
    messageId: "message_id",
    threadId: "thread_id",
    handledBy: "handled_by",
    actionTaken: "action_taken",
    outcome: "outcome",
  };

  const assignments = ["updated_at = @updatedAt"];
  const params: Record<string, unknown> = { id, updatedAt: Date.now() };

  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    params[key] = value;
  }

  getDatabase()
    .prepare(`UPDATE incidents SET ${assignments.join(", ")} WHERE id = @id`)
    .run(params);

  return getIncident(id);
}

// ---------------------------------------------------------------------------
// Donations
// ---------------------------------------------------------------------------

interface DonationDbRow {
  id: number;
  guild_id: string;
  payment_id: string;
  amount: number;
  description: string | null;
  payer_routing: string | null;
  payer_name: string | null;
  status: string;
  mode: string;
  paid_at: number | null;
  flagged: number;
  reviewed_by: string | null;
  reviewed_at: number | null;
  channel_id: string | null;
  message_id: string | null;
  seen_at: number;
}

function toDonation(row: DonationDbRow): DonationRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    paymentId: row.payment_id,
    amount: row.amount,
    description: row.description,
    payerRouting: row.payer_routing,
    payerName: row.payer_name,
    status: row.status,
    mode: row.mode,
    paidAt: row.paid_at,
    flagged: row.flagged,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    channelId: row.channel_id,
    messageId: row.message_id,
    seenAt: row.seen_at,
  };
}

/**
 * Records a payment if it hasn't been seen before. Returns null when it was
 * already known — the unique constraint on (guild, payment) is what makes the
 * poller safe to run repeatedly.
 */
export function recordDonation(input: {
  guildId: string;
  paymentId: string;
  amount: number;
  description: string | null;
  payerRouting: string | null;
  payerName: string | null;
  status: string;
  mode: string;
  paidAt: number | null;
  flagged: boolean;
}): DonationRow | null {
  const result = getDatabase()
    .prepare(
      `INSERT INTO donations
         (guild_id, payment_id, amount, description, payer_routing, payer_name,
          status, mode, paid_at, flagged, seen_at)
       VALUES (@guildId, @paymentId, @amount, @description, @payerRouting,
               @payerName, @status, @mode, @paidAt, @flagged, @seenAt)
       ON CONFLICT (guild_id, payment_id) DO NOTHING`,
    )
    .run({
      ...input,
      flagged: input.flagged ? 1 : 0,
      seenAt: Date.now(),
    });

  if (result.changes === 0) return null;
  return getDonation(Number(result.lastInsertRowid));
}

export function getDonation(id: number): DonationRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM donations WHERE id = ?")
    .get(id) as DonationDbRow | undefined;
  return row ? toDonation(row) : null;
}

export function getDonations(
  guildId: string,
  options: { flaggedOnly?: boolean; unreviewedOnly?: boolean; limit?: number } = {},
): DonationRow[] {
  const clauses = ["guild_id = ?"];
  const params: unknown[] = [guildId];

  if (options.flaggedOnly) clauses.push("flagged = 1");
  if (options.unreviewedOnly) clauses.push("reviewed_at IS NULL");
  params.push(options.limit ?? 25);

  const rows = getDatabase()
    .prepare(
      `SELECT * FROM donations WHERE ${clauses.join(" AND ")}
       ORDER BY COALESCE(paid_at, seen_at) DESC LIMIT ?`,
    )
    .all(...params) as DonationDbRow[];

  return rows.map(toDonation);
}

export function updateDonation(
  id: number,
  patch: Partial<
    Pick<DonationRow, "channelId" | "messageId" | "reviewedBy" | "reviewedAt" | "flagged">
  >,
): DonationRow | null {
  const columns: Record<string, string> = {
    channelId: "channel_id",
    messageId: "message_id",
    reviewedBy: "reviewed_by",
    reviewedAt: "reviewed_at",
    flagged: "flagged",
  };

  const assignments: string[] = [];
  const params: Record<string, unknown> = { id };

  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    params[key] = value;
  }

  if (assignments.length === 0) return getDonation(id);

  getDatabase()
    .prepare(`UPDATE donations SET ${assignments.join(", ")} WHERE id = @id`)
    .run(params);

  return getDonation(id);
}

/** Total received, for the summary line on `/treasury donations`. */
export function getDonationTotal(guildId: string, sinceMs: number | null): number {
  const row = getDatabase()
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM donations
       WHERE guild_id = ? AND status = 'payment_successful' AND mode = 'live' AND refunded_at IS NULL
         AND (? IS NULL OR COALESCE(paid_at, seen_at) >= ?)`,
    )
    .get(guildId, sinceMs, sinceMs ?? 0) as { total: number };
  return row.total;
}

// ---------------------------------------------------------------------------
// Payroll runs
// ---------------------------------------------------------------------------

interface PayrollRunDbRow {
  id: number;
  guild_id: string;
  period: string;
  period_key: string;
  period_start: number;
  period_end: number;
  total_amount: number;
  headcount: number;
  state: string;
  created_by: string;
  created_at: number;
  paid_at: number | null;
  paid_by: string | null;
  method: string | null;
}

function toPayrollRun(row: PayrollRunDbRow): PayrollRunRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    period: row.period as PayrollRunRow["period"],
    periodKey: row.period_key,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    totalAmount: row.total_amount,
    headcount: row.headcount,
    state: row.state as PayrollRunState,
    createdBy: row.created_by,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    paidBy: row.paid_by,
    method: row.method,
  };
}

interface PayrollPaymentDbRow {
  id: number;
  run_id: number;
  guild_id: string;
  user_id: string;
  application_id: number;
  name: string;
  routing_number: string | null;
  amount: number;
  reason: string | null;
  status: string;
  transfer_id: string | null;
  failure_reason: string | null;
  created_at: number;
  paid_at: number | null;
}

function toPayrollPayment(row: PayrollPaymentDbRow): PayrollPaymentRow {
  return {
    id: row.id,
    runId: row.run_id,
    guildId: row.guild_id,
    userId: row.user_id,
    applicationId: row.application_id,
    name: row.name,
    routingNumber: row.routing_number,
    amount: row.amount,
    reason: row.reason,
    status: row.status as PaymentStatus,
    transferId: row.transfer_id,
    failureReason: row.failure_reason,
    createdAt: row.created_at,
    paidAt: row.paid_at,
  };
}

/**
 * Stores a run and its lines. Any existing *draft* for the same period is
 * replaced — regenerating should refresh the figures, not stack up duplicates.
 * Runs already marked paid are never touched.
 */
export function savePayrollRun(input: {
  guildId: string;
  period: string;
  periodKey: string;
  periodStart: number;
  periodEnd: number;
  createdBy: string;
  lines: {
    userId: string;
    applicationId: number;
    name: string;
    routingNumber: string | null;
    amount: number;
    /** What the bank statement should say. See `paymentReason`. */
    reason: string;
  }[];
}): PayrollRunRow {
  const db = getDatabase();
  const now = Date.now();

  const save = db.transaction((): number => {
    db.prepare(
      `DELETE FROM payroll_runs
       WHERE guild_id = ? AND period_key = ? AND state = 'draft'`,
    ).run(input.guildId, input.periodKey);

    const total = input.lines.reduce((sum, line) => sum + line.amount, 0);

    const result = db
      .prepare(
        `INSERT INTO payroll_runs
           (guild_id, period, period_key, period_start, period_end,
            total_amount, headcount, created_by, created_at)
         VALUES (@guildId, @period, @periodKey, @periodStart, @periodEnd,
                 @total, @headcount, @createdBy, @now)`,
      )
      .run({
        guildId: input.guildId,
        period: input.period,
        periodKey: input.periodKey,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        total,
        headcount: input.lines.length,
        createdBy: input.createdBy,
        now,
      });

    const runId = Number(result.lastInsertRowid);
    const insertLine = db.prepare(
      `INSERT INTO payroll_payments
         (run_id, guild_id, user_id, application_id, name, routing_number,
          amount, reason, created_at)
       VALUES (@runId, @guildId, @userId, @applicationId, @name, @routingNumber,
               @amount, @reason, @now)`,
    );

    for (const line of input.lines) {
      insertLine.run({ ...line, runId, guildId: input.guildId, now });
    }

    return runId;
  });

  return getPayrollRun(save())!;
}

export function getPayrollRun(id: number): PayrollRunRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM payroll_runs WHERE id = ?")
    .get(id) as PayrollRunDbRow | undefined;
  return row ? toPayrollRun(row) : null;
}

export function getPayrollRuns(guildId: string, limit = 15): PayrollRunRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM payroll_runs WHERE guild_id = ?
       ORDER BY id DESC LIMIT ?`,
    )
    .all(guildId, limit) as PayrollRunDbRow[];
  return rows.map(toPayrollRun);
}

export function getPayrollPayments(runId: number): PayrollPaymentRow[] {
  const rows = getDatabase()
    .prepare("SELECT * FROM payroll_payments WHERE run_id = ? ORDER BY id ASC")
    .all(runId) as PayrollPaymentDbRow[];
  return rows.map(toPayrollPayment);
}

/** One person's payment lines across every run, newest first. */
export function getPaymentsForUser(
  guildId: string,
  userId: string,
  limit = 50,
): (PayrollPaymentRow & { periodKey: string; runState: string })[] {
  const rows = getDatabase()
    .prepare(
      `SELECT p.*, r.period_key AS period_key, r.state AS run_state
       FROM payroll_payments p
       JOIN payroll_runs r ON r.id = p.run_id
       WHERE p.guild_id = ? AND p.user_id = ?
       ORDER BY p.id DESC
       LIMIT ?`,
    )
    .all(guildId, userId, limit) as (PayrollPaymentDbRow & {
    period_key: string;
    run_state: string;
  })[];

  return rows.map((row) => ({
    ...toPayrollPayment(row),
    periodKey: row.period_key,
    runState: row.run_state,
  }));
}

/**
 * Everyone already paid for a period, across every settled run. This is what
 * stops a second run double-paying someone.
 */
export function getPaidUserIdsForPeriod(
  guildId: string,
  periodKey: string,
): Set<string> {
  const rows = getDatabase()
    .prepare(
      `SELECT DISTINCT p.user_id AS user_id
       FROM payroll_payments p
       JOIN payroll_runs r ON r.id = p.run_id
       WHERE r.guild_id = ? AND r.period_key = ? AND p.status = 'paid'`,
    )
    .all(guildId, periodKey) as { user_id: string }[];

  return new Set(rows.map((row) => row.user_id));
}

/** Marks a whole run settled — the manual path, after uploading the CSV. */
export function markRunPaid(
  runId: number,
  paidBy: string,
  method: string,
): PayrollRunRow | null {
  const db = getDatabase();
  const now = Date.now();

  db.transaction(() => {
    db.prepare(
      `UPDATE payroll_payments
       SET status = 'paid', paid_at = ?
       WHERE run_id = ? AND status != 'failed'`,
    ).run(now, runId);

    db.prepare(
      `UPDATE payroll_runs
       SET state = 'paid', paid_at = ?, paid_by = ?, method = ?
       WHERE id = ?`,
    ).run(now, paidBy, method, runId);
  })();

  return getPayrollRun(runId);
}

/** Records the outcome of one recipient, for the API path. */
export function setPaymentResult(
  paymentId: number,
  status: PaymentStatus,
  transferId: string | null,
  failureReason: string | null,
): void {
  getDatabase()
    .prepare(
      `UPDATE payroll_payments
       SET status = ?, transfer_id = ?, failure_reason = ?, paid_at = ?
       WHERE id = ?`,
    )
    .run(
      status,
      transferId,
      failureReason,
      status === "paid" ? Date.now() : null,
      paymentId,
    );
}

/** Closes a run once its per-recipient results are in. */
export function finaliseRun(
  runId: number,
  paidBy: string,
  method: string,
): PayrollRunRow | null {
  const db = getDatabase();
  const anyPaid = (
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM payroll_payments WHERE run_id = ? AND status = 'paid'",
      )
      .get(runId) as { n: number }
  ).n;

  // A run where every single transfer failed stays a draft so it can be retried.
  if (anyPaid === 0) return getPayrollRun(runId);

  db.prepare(
    `UPDATE payroll_runs
     SET state = 'paid', paid_at = ?, paid_by = ?, method = ?
     WHERE id = ?`,
  ).run(Date.now(), paidBy, method, runId);

  return getPayrollRun(runId);
}

/**
 * Discards a drafted run and its lines.
 *
 * Refuses anything that is not a draft, and refuses a draft carrying a payment
 * already marked paid. Both guards matter for the same reason: double-payment
 * is prevented by `getPaidUserIdsForPeriod`, which reads paid payment rows, so
 * deleting a run that has any would let everyone on it be paid a second time.
 *
 * The second guard should be unreachable — `finaliseRun` only leaves a run as a
 * draft when every transfer failed — but it is one query against paying people
 * twice, and cheap next to that.
 *
 * Returns whether anything was deleted, so the caller can tell "gone" from
 * "refused" without a second lookup.
 */
export function deleteDraftRun(runId: number): boolean {
  const db = getDatabase();

  return db.transaction((): boolean => {
    const run = getPayrollRun(runId);
    if (!run || run.state !== "draft") return false;

    const paid = (
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM payroll_payments WHERE run_id = ? AND status = 'paid'",
        )
        .get(runId) as { n: number }
    ).n;
    if (paid > 0) return false;

    // The lines go with it through ON DELETE CASCADE.
    db.prepare("DELETE FROM payroll_runs WHERE id = ? AND state = 'draft'").run(
      runId,
    );
    return true;
  })();
}

// ---------------------------------------------------------------------------
// The budget: money out that isn't payroll, and what it was meant to cost
// ---------------------------------------------------------------------------

interface ExpenseDbRow {
  id: number;
  guild_id: string;
  amount: number;
  category: string;
  description: string | null;
  paid_to: string | null;
  receipt_url: string | null;
  spent_at: number;
  recorded_by: string;
  recorded_at: number;
}

function toExpense(row: ExpenseDbRow): ExpenseRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    amount: row.amount,
    category: row.category,
    description: row.description,
    paidTo: row.paid_to,
    receiptUrl: row.receipt_url,
    spentAt: row.spent_at,
    recordedBy: row.recorded_by,
    recordedAt: row.recorded_at,
  };
}

export function recordExpense(input: {
  guildId: string;
  amount: number;
  category: string;
  description: string | null;
  paidTo: string | null;
  receiptUrl: string | null;
  spentAt: number;
  recordedBy: string;
}): ExpenseRow {
  const result = getDatabase()
    .prepare(
      `INSERT INTO expenses
         (guild_id, amount, category, description, paid_to, receipt_url,
          spent_at, recorded_by, recorded_at)
       VALUES (@guildId, @amount, @category, @description, @paidTo,
               @receiptUrl, @spentAt, @recordedBy, @recordedAt)`,
    )
    .run({ ...input, recordedAt: Date.now() });

  return getExpense(Number(result.lastInsertRowid))!;
}

export function getExpense(id: number): ExpenseRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM expenses WHERE id = ?")
    .get(id) as ExpenseDbRow | undefined;
  return row ? toExpense(row) : null;
}

/**
 * Spending, newest first. A window narrows it to one period; without one it is
 * the whole history, which is what the ledger below the budget shows.
 */
export function getExpenses(
  guildId: string,
  options: { start?: number; end?: number; category?: string; limit?: number } = {},
): ExpenseRow[] {
  const clauses = ["guild_id = ?"];
  const params: unknown[] = [guildId];

  if (options.start !== undefined) {
    clauses.push("spent_at >= ?");
    params.push(options.start);
  }
  if (options.end !== undefined) {
    clauses.push("spent_at < ?");
    params.push(options.end);
  }
  if (options.category !== undefined) {
    clauses.push("category = ?");
    params.push(options.category);
  }
  params.push(options.limit ?? 50);

  const rows = getDatabase()
    .prepare(
      `SELECT * FROM expenses WHERE ${clauses.join(" AND ")}
       ORDER BY spent_at DESC, id DESC LIMIT ?`,
    )
    .all(...params) as ExpenseDbRow[];

  return rows.map(toExpense);
}

export function deleteExpense(id: number): boolean {
  return (
    getDatabase().prepare("DELETE FROM expenses WHERE id = ?").run(id).changes > 0
  );
}

/** One line per category inside a window, biggest first. */
export function getExpenseTotals(
  guildId: string,
  start: number,
  end: number,
): { category: string; total: number; count: number }[] {
  return getDatabase()
    .prepare(
      `SELECT category, SUM(amount) AS total, COUNT(*) AS count
         FROM expenses
        WHERE guild_id = ? AND spent_at >= ? AND spent_at < ?
        GROUP BY category
        ORDER BY total DESC`,
    )
    .all(guildId, start, end) as { category: string; total: number; count: number }[];
}

/** Everything ever spent under, for the datalist and the target list. */
export function getExpenseCategories(guildId: string): string[] {
  const rows = getDatabase()
    .prepare(
      `SELECT DISTINCT category AS c FROM expenses
        WHERE guild_id = ? AND category != '' ORDER BY category ASC`,
    )
    .all(guildId) as { c: string }[];
  return rows.map((row) => row.c);
}

/** What was received inside a window: the other half of the picture. */
export function getDonationTotalBetween(
  guildId: string,
  start: number,
  end: number,
): { total: number; count: number } {
  return getDatabase()
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count
         FROM donations
        WHERE guild_id = ? AND status = 'payment_successful' AND mode = 'live' AND refunded_at IS NULL
          AND COALESCE(paid_at, seen_at) >= ? AND COALESCE(paid_at, seen_at) < ?`,
    )
    .get(guildId, start, end) as { total: number; count: number };
}

/**
 * Salaries actually paid inside a window.
 *
 * Dated by when the run was settled rather than by the period it covers: a
 * budget is about money leaving the account, and August's payroll paid in
 * September left in September.
 */
export function getPayrollPaidBetween(
  guildId: string,
  start: number,
  end: number,
): { total: number; count: number } {
  return getDatabase()
    .prepare(
      `SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS count
         FROM payroll_runs
        WHERE guild_id = ? AND state = 'paid'
          AND paid_at >= ? AND paid_at < ?`,
    )
    .get(guildId, start, end) as { total: number; count: number };
}

export function getBudgetTargets(guildId: string): BudgetTargetRow[] {
  const rows = getDatabase()
    .prepare(
      "SELECT * FROM budget_targets WHERE guild_id = ? ORDER BY amount DESC, category ASC",
    )
    .all(guildId) as {
    guild_id: string;
    category: string;
    amount: number;
    set_by: string;
    set_at: number;
  }[];

  return rows.map((row) => ({
    guildId: row.guild_id,
    category: row.category,
    amount: row.amount,
    setBy: row.set_by,
    setAt: row.set_at,
  }));
}

/** Sets a category's planned figure, or clears it when the amount is zero. */
export function setBudgetTarget(input: {
  guildId: string;
  category: string;
  amount: number;
  setBy: string;
}): void {
  const db = getDatabase();

  if (input.amount <= 0) {
    db.prepare(
      "DELETE FROM budget_targets WHERE guild_id = ? AND category = ?",
    ).run(input.guildId, input.category);
    return;
  }

  db.prepare(
    `INSERT INTO budget_targets (guild_id, category, amount, set_by, set_at)
     VALUES (@guildId, @category, @amount, @setBy, @setAt)
     ON CONFLICT (guild_id, category)
       DO UPDATE SET amount = @amount, set_by = @setBy, set_at = @setAt`,
  ).run({ ...input, setAt: Date.now() });
}

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

export function recordAuditEntry(input: {
  guildId: string;
  actorId: string;
  action: string;
  summary: string;
  level: EventLevel;
  target: string | null;
  targetUserId: string | null;
  details: string | null;
}): void {
  getDatabase()
    .prepare(
      `INSERT INTO audit_log
         (guild_id, actor_id, action, summary, level, target, target_user_id,
          details, created_at)
       VALUES (@guildId, @actorId, @action, @summary, @level, @target,
               @targetUserId, @details, @createdAt)`,
    )
    .run({ ...input, createdAt: Date.now() });
}

/** Most recent entries, newest first, optionally narrowed to one actor. */
export function getAuditEntries(
  guildId: string,
  options: { actorId?: string; action?: string; limit?: number } = {},
): AuditLogRow[] {
  const clauses = ["guild_id = ?"];
  const params: unknown[] = [guildId];

  if (options.actorId) {
    clauses.push("actor_id = ?");
    params.push(options.actorId);
  }
  if (options.action) {
    clauses.push("action LIKE ?");
    params.push(`${options.action}%`);
  }
  params.push(Math.min(options.limit ?? 20, 100));

  const rows = getDatabase()
    .prepare(
      `SELECT * FROM audit_log
       WHERE ${clauses.join(" AND ")}
       ORDER BY id DESC LIMIT ?`,
    )
    .all(...params) as {
    id: number;
    guild_id: string;
    actor_id: string;
    action: string;
    summary: string;
    level: string;
    target: string | null;
    target_user_id: string | null;
    details: string | null;
    created_at: number;
  }[];

  return rows.map((row) => ({
    id: row.id,
    guildId: row.guild_id,
    actorId: row.actor_id,
    action: row.action,
    summary: row.summary,
    level: row.level as EventLevel,
    target: row.target,
    targetUserId: row.target_user_id,
    details: row.details,
    createdAt: row.created_at,
  }));
}

// ---------------------------------------------------------------------------
// Shifts
// ---------------------------------------------------------------------------

interface ShiftDbRow {
  id: number;
  guild_id: string;
  kind: string;
  title: string;
  description: string | null;
  public_description: string | null;
  positions: string;
  ping_role_ids: string;
  location: string | null;
  starts_at: number;
  public_starts_at: number | null;
  duration_minutes: number;
  channel_id: string | null;
  message_id: string | null;
  public_channel_id: string | null;
  public_message_id: string | null;
  created_by: string;
  state: string;
  cap_exempt: number;
  reminders_sent: string;
  public_reminders_sent: string;
  reminder_thread_id: string | null;
  created_at: number;
  updated_at: number;
}

function toShift(row: ShiftDbRow): ShiftRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    kind: row.kind as ShiftRow["kind"],
    title: row.title,
    description: row.description,
    publicDescription: row.public_description,
    positions: parseIdList(row.positions),
    pingRoleIds: parseIdList(row.ping_role_ids),
    location: row.location,
    startsAt: row.starts_at,
    publicStartsAt: row.public_starts_at,
    durationMinutes: row.duration_minutes,
    channelId: row.channel_id,
    messageId: row.message_id,
    publicChannelId: row.public_channel_id,
    publicMessageId: row.public_message_id,
    createdBy: row.created_by,
    state: row.state as ShiftState,
    capExempt: row.cap_exempt,
    remindersSent: parseNumberList(row.reminders_sent),
    publicRemindersSent: parseNumberList(row.public_reminders_sent ?? "[]"),
    reminderThreadId: row.reminder_thread_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createShift(input: {
  guildId: string;
  kind: string;
  title: string;
  description: string | null;
  /** What the public sees. Events only. */
  publicDescription?: string | null;
  /** Positions whose holders may sign up; empty for everybody. */
  positions?: string[];
  /** Roles to ping instead of the kind's usual ones. */
  pingRoleIds?: string[];
  location: string | null;
  startsAt: number;
  /** When the public arrive, for an event whose workers come first. */
  publicStartsAt?: number | null;
  durationMinutes: number;
  createdBy: string;
  /** Paid outside the position's ceiling. The board's decision alone. */
  capExempt?: boolean;
}): ShiftRow {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO shifts
         (guild_id, kind, title, description, public_description, positions, ping_role_ids,
          location, starts_at, public_starts_at, duration_minutes, created_by, cap_exempt, created_at, updated_at)
       VALUES (@guildId, @kind, @title, @description, @publicDescription, @positions, @pingRoleIds,
               @location, @startsAt, @publicStartsAt, @durationMinutes, @createdBy, @capExempt, @now, @now)`,
    )
    .run({
      ...input,
      publicDescription: input.publicDescription ?? null,
      publicStartsAt: input.publicStartsAt ?? null,
      positions: JSON.stringify(input.positions ?? []),
      pingRoleIds: JSON.stringify(input.pingRoleIds ?? []),
      capExempt: input.capExempt ? 1 : 0,
      now,
    });

  return getShift(Number(result.lastInsertRowid))!;
}

export function getShift(id: number): ShiftRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM shifts WHERE id = ?")
    .get(id) as ShiftDbRow | undefined;
  return row ? toShift(row) : null;
}

export function getShiftByMessage(messageId: string): ShiftRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM shifts WHERE message_id = ?")
    .get(messageId) as ShiftDbRow | undefined;
  return row ? toShift(row) : null;
}

/**
 * Every shift, meeting and event not cancelled or concluded, with a post in
 * Discord, that ends after the given moment: the posts people still read.
 */
export function getLiveShiftPosts(endedAfter: number): ShiftRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM shifts
       WHERE state = 'scheduled' AND channel_id IS NOT NULL AND message_id IS NOT NULL
         AND starts_at + duration_minutes * 60000 >= ?
       ORDER BY starts_at ASC`,
    )
    .all(endedAfter) as ShiftDbRow[];
  return rows.map(toShift);
}

/** Upcoming shifts, soonest first. */
export function getUpcomingShifts(
  guildId: string,
  kind = "shift",
  limit = 25,
): ShiftRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM shifts
       WHERE guild_id = ? AND kind = ? AND state = 'scheduled' AND starts_at >= ?
       ORDER BY starts_at ASC LIMIT ?`,
    )
    .all(guildId, kind, Date.now(), limit) as ShiftDbRow[];
  return rows.map(toShift);
}

/** Shifts that have already begun, most recent first. */
export function getPastShifts(
  guildId: string,
  kind = "shift",
  limit = 25,
): ShiftRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM shifts
       WHERE guild_id = ? AND kind = ? AND starts_at < ?
       ORDER BY starts_at DESC LIMIT ?`,
    )
    .all(guildId, kind, Date.now(), limit) as ShiftDbRow[];
  return rows.map(toShift);
}

/** Scheduled shifts starting within the window, for the reminder sweep. */
export function getShiftsNeedingReminders(horizonMs: number): ShiftRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM shifts
       WHERE state = 'scheduled' AND starts_at <= ? AND starts_at > ?
       ORDER BY starts_at ASC`,
    )
    .all(Date.now() + horizonMs, Date.now() - 60 * 60 * 1000) as ShiftDbRow[];
  return rows.map(toShift);
}

/**
 * Events whose public arrive at their own time, with that time inside the
 * horizon: for the public's reminders, which run from it.
 */
export function getEventsNeedingPublicReminders(horizonMs: number): ShiftRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM shifts
       WHERE kind = 'event' AND state = 'scheduled' AND public_starts_at IS NOT NULL
         AND public_starts_at <= ? AND public_starts_at > ?
       ORDER BY public_starts_at ASC`,
    )
    .all(Date.now() + horizonMs, Date.now() - 60 * 60 * 1000) as ShiftDbRow[];
  return rows.map(toShift);
}

/**
 * Events the public can still arrive for, soonest first, by their public
 * time: one whose workers have already arrived to set up is still to come.
 */
export function getUpcomingPublicEvents(guildId: string, limit = 25): ShiftRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM shifts
       WHERE guild_id = ? AND kind = 'event' AND state = 'scheduled'
         AND COALESCE(public_starts_at, starts_at) >= ?
       ORDER BY COALESCE(public_starts_at, starts_at) ASC LIMIT ?`,
    )
    .all(guildId, Date.now(), limit) as ShiftDbRow[];
  return rows.map(toShift);
}

/**
 * Applications with an interview coming up inside the horizon.
 *
 * Bounded at the far end as well as the near one, so an interview somebody
 * booked and then never held doesn't sit in the sweep forever. An hour past
 * the time it stops being a reminder and starts being an accusation.
 *
 * Terminal statuses are excluded: a candidate turned down on Tuesday should
 * not be reminded on Wednesday about the interview nobody cancelled.
 */
export function getInterviewsNeedingReminders(horizonMs: number): ApplicationRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE interview_at IS NOT NULL
         AND interview_at <= ?
         AND interview_at > ?
         AND status NOT IN ('accepted', 'denied', 'withdrawn')
       ORDER BY interview_at ASC`,
    )
    .all(Date.now() + horizonMs, Date.now() - 60 * 60 * 1000) as ApplicationDbRow[];
  return rows.map(toApplication);
}

export function updateShift(
  id: number,
  patch: Partial<
    Pick<
      ShiftRow,
      | "title"
      | "description"
      | "publicDescription"
      | "positions"
      | "pingRoleIds"
      | "location"
      | "startsAt"
      | "publicStartsAt"
      | "durationMinutes"
      | "channelId"
      | "messageId"
      | "publicChannelId"
      | "publicMessageId"
      | "state"
      | "capExempt"
      | "remindersSent"
      | "publicRemindersSent"
      | "reminderThreadId"
    >
  >,
): ShiftRow | null {
  const columns: Record<string, string> = {
    title: "title",
    description: "description",
    publicDescription: "public_description",
    positions: "positions",
    pingRoleIds: "ping_role_ids",
    location: "location",
    startsAt: "starts_at",
    publicStartsAt: "public_starts_at",
    durationMinutes: "duration_minutes",
    channelId: "channel_id",
    messageId: "message_id",
    publicChannelId: "public_channel_id",
    publicMessageId: "public_message_id",
    state: "state",
    capExempt: "cap_exempt",
    remindersSent: "reminders_sent",
    publicRemindersSent: "public_reminders_sent",
    reminderThreadId: "reminder_thread_id",
  };

  const assignments = ["updated_at = @updatedAt"];
  const params: Record<string, unknown> = { id, updatedAt: Date.now() };

  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    params[key] = Array.isArray(value) ? JSON.stringify(value) : value;
  }

  getDatabase()
    .prepare(`UPDATE shifts SET ${assignments.join(", ")} WHERE id = @id`)
    .run(params);

  return getShift(id);
}

// --- RSVPs -----------------------------------------------------------------

export function setRsvp(
  shiftId: number,
  userId: string,
  response: RsvpResponse,
  asAgency: string | null = null,
): void {
  getDatabase()
    .prepare(
      `INSERT INTO shift_rsvps (shift_id, user_id, response, responded_at, as_agency)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (shift_id, user_id)
       DO UPDATE SET response = excluded.response,
                     responded_at = excluded.responded_at,
                     as_agency = excluded.as_agency`,
    )
    .run(shiftId, userId, response, Date.now(), asAgency);
}

export function clearRsvp(shiftId: number, userId: string): void {
  getDatabase()
    .prepare("DELETE FROM shift_rsvps WHERE shift_id = ? AND user_id = ?")
    .run(shiftId, userId);
}

export function getRsvps(shiftId: number): ShiftRsvpRow[] {
  const rows = getDatabase()
    .prepare(
      "SELECT * FROM shift_rsvps WHERE shift_id = ? ORDER BY responded_at ASC",
    )
    .all(shiftId) as {
    shift_id: number;
    user_id: string;
    response: string;
    responded_at: number;
    as_agency: string | null;
  }[];

  return rows.map((row) => ({
    shiftId: row.shift_id,
    userId: row.user_id,
    response: row.response as RsvpResponse,
    respondedAt: row.responded_at,
    asAgency: row.as_agency,
  }));
}

// --- Interest in a public event ---------------------------------------------

/**
 * Marks somebody interested, or takes the mark off.
 *
 * Returns what the state is now, so the button that called it can say which
 * way it went without reading the row back.
 */
export function toggleEventInterest(shiftId: number, userId: string): boolean {
  const database = getDatabase();
  const removed = database
    .prepare("DELETE FROM event_interest WHERE shift_id = ? AND user_id = ?")
    .run(shiftId, userId);

  if (removed.changes > 0) return false;

  database
    .prepare(
      "INSERT INTO event_interest (shift_id, user_id, marked_at) VALUES (?, ?, ?)",
    )
    .run(shiftId, userId, Date.now());
  return true;
}

export function getEventInterest(shiftId: number): EventInterestRow[] {
  const rows = getDatabase()
    .prepare(
      "SELECT * FROM event_interest WHERE shift_id = ? ORDER BY marked_at ASC",
    )
    .all(shiftId) as { shift_id: number; user_id: string; marked_at: number }[];

  return rows.map((row) => ({
    shiftId: row.shift_id,
    userId: row.user_id,
    markedAt: row.marked_at,
  }));
}

export function countEventInterest(shiftId: number): number {
  const row = getDatabase()
    .prepare("SELECT COUNT(*) AS n FROM event_interest WHERE shift_id = ?")
    .get(shiftId) as { n: number };
  return row.n;
}

// --- Attendance ------------------------------------------------------------

export function setAttendance(input: {
  shiftId: number;
  userId: string;
  status: AttendanceStatus;
  minutes: number;
  recordedBy: string;
  note: string | null;
  /** Which hat they turned up in. Null is one of ours, and is what pays. */
  asAgency?: string | null;
  /** Which of their characters worked it, where that is known. */
  characterId?: number | null;
}): void {
  getDatabase()
    .prepare(
      `INSERT INTO shift_attendance
         (shift_id, user_id, status, minutes, recorded_by, recorded_at, note, as_agency,
          character_id)
       VALUES (@shiftId, @userId, @status, @minutes, @recordedBy, @recordedAt, @note, @asAgency,
               @characterId)
       ON CONFLICT (shift_id, user_id)
       DO UPDATE SET status = excluded.status,
                     minutes = excluded.minutes,
                     recorded_by = excluded.recorded_by,
                     recorded_at = excluded.recorded_at,
                     note = excluded.note,
                     as_agency = excluded.as_agency,
                     character_id = excluded.character_id`,
    )
    .run({ asAgency: null, characterId: null, ...input, recordedAt: Date.now() });
}

/** Takes somebody's attendance off a shift, as if it was never recorded. */
export function clearAttendance(shiftId: number, userId: string): void {
  getDatabase()
    .prepare("DELETE FROM shift_attendance WHERE shift_id = ? AND user_id = ?")
    .run(shiftId, userId);
}

export function getAttendance(shiftId: number): ShiftAttendanceRow[] {
  const rows = getDatabase()
    .prepare("SELECT * FROM shift_attendance WHERE shift_id = ?")
    .all(shiftId) as {
    shift_id: number;
    user_id: string;
    status: string;
    minutes: number;
    recorded_by: string;
    recorded_at: number;
    note: string | null;
    as_agency: string | null;
    character_id: number | null;
  }[];

  return rows.map((row) => ({
    shiftId: row.shift_id,
    userId: row.user_id,
    status: row.status as AttendanceStatus,
    minutes: row.minutes,
    recordedBy: row.recorded_by,
    recordedAt: row.recorded_at,
    note: row.note,
    asAgency: row.as_agency,
    characterId: row.character_id,
  }));
}

export interface AttendanceTotals {
  userId: string;
  shifts: number;
  minutes: number;
}

/**
 * Credited time per person over a period. Only statuses marked payable
 * contribute minutes.
 *
 * `untilMs` is exclusive and matters for payroll: without it, a run for last
 * week also counted the shifts worked since, so paying a finished period could
 * hand over money earned in the one still running.
 */
export function getAttendanceTotals(
  guildId: string,
  sinceMs: number | null,
  userId?: string,
  untilMs: number | null = null,
): AttendanceTotals[] {
  // Same rule as the per-kind query: an agency hand's hours are theirs, not
  // ours, so they never reach a credited-hours total either.
  const clauses = [
    "s.guild_id = ?",
    "a.status IN ('present', 'late')",
    "a.as_agency IS NULL",
  ];
  const params: unknown[] = [guildId];

  if (sinceMs !== null) {
    clauses.push("s.starts_at >= ?");
    params.push(sinceMs);
  }
  if (untilMs !== null) {
    clauses.push("s.starts_at < ?");
    params.push(untilMs);
  }
  if (userId) {
    clauses.push("a.user_id = ?");
    params.push(userId);
  }

  const rows = getDatabase()
    .prepare(
      `SELECT a.user_id AS user_id,
              COUNT(*) AS shifts,
              COALESCE(SUM(a.minutes), 0) AS minutes
       FROM shift_attendance a
       JOIN shifts s ON s.id = a.shift_id
       WHERE ${clauses.join(" AND ")}
       GROUP BY a.user_id
       ORDER BY minutes DESC`,
    )
    .all(...params) as { user_id: string; shifts: number; minutes: number }[];

  return rows.map((row) => ({
    userId: row.user_id,
    shifts: row.shifts,
    minutes: row.minutes,
  }));
}

/**
 * Attendances per person, split by kind, over a half-open window.
 *
 * Each kind is split again by whether the board exempted that shift from the
 * ceiling. Payroll needs the two apart: exempt attendance earns its full rate
 * and neither counts towards the cap nor is limited by it, so adding them
 * together first would lose the only fact that distinguishes them.
 */
export interface AttendanceByKind {
  userId: string;
  shift: number;
  meeting: number;
  event: number;
  /** The same three again, for attendances the board put outside the cap. */
  shiftExempt: number;
  meetingExempt: number;
  eventExempt: number;
  minutes: number;
}

/**
 * Counts payable attendances per person per kind.
 *
 * Payroll needs the split rather than one total, because the three kinds are
 * paid on different terms: shifts and events share a position's weekly cap,
 * meetings sit outside it, and Human Resources draws event pay but no shift
 * pay at all.
 */
export function getAttendanceByKind(
  guildId: string,
  sinceMs: number,
  untilMs: number,
): AttendanceByKind[] {
  const rows = getDatabase()
    .prepare(
      `SELECT a.user_id     AS user_id,
              s.kind        AS kind,
              s.cap_exempt  AS cap_exempt,
              COUNT(*)      AS count,
              COALESCE(SUM(a.minutes), 0) AS minutes
       FROM shift_attendance a
       JOIN shifts s ON s.id = a.shift_id
       WHERE s.guild_id = ?
         AND a.status IN ('present', 'late')
         -- Work done wearing another organisation's hat is not ours to pay
         -- for, so it never reaches a run or a credited-hours total.
         AND a.as_agency IS NULL
         AND s.starts_at >= ?
         AND s.starts_at < ?
       GROUP BY a.user_id, s.kind, s.cap_exempt`,
    )
    .all(guildId, sinceMs, untilMs) as {
    user_id: string;
    kind: string;
    cap_exempt: number;
    count: number;
    minutes: number;
  }[];

  const byUser = new Map<string, AttendanceByKind>();

  for (const row of rows) {
    const found = byUser.get(row.user_id) ?? {
      userId: row.user_id,
      shift: 0,
      meeting: 0,
      event: 0,
      shiftExempt: 0,
      meetingExempt: 0,
      eventExempt: 0,
      minutes: 0,
    };

    // An unrecognised kind is counted towards minutes but paid as nothing:
    // better a payslip that is short and explicable than one built on a guess.
    if (row.kind === "shift" || row.kind === "meeting" || row.kind === "event") {
      const bucket = row.cap_exempt
        ? (`${row.kind}Exempt` as const)
        : row.kind;
      found[bucket] += row.count;
    }
    found.minutes += row.minutes;

    byUser.set(row.user_id, found);
  }

  return [...byUser.values()];
}

/**
 * Applications given a final decision inside a window, with who closed them
 * and who had claimed them.
 *
 * Human Resources is paid per application closed, and the money follows the
 * **claimer** rather than whoever happened to press the button. Both are
 * returned so the run can pay the clear cases and flag the rest: where a
 * decision was taken by somebody who hadn't claimed it, the engine will not
 * guess who earned the fee.
 */
export interface ClosedApplication {
  applicationId: number;
  sequence: number;
  closedBy: string;
  claimedBy: string | null;
  closedAt: number;
}

export function getClosedApplications(
  guildId: string,
  sinceMs: number,
  untilMs: number,
): ClosedApplication[] {
  const rows = getDatabase()
    .prepare(
      // The earliest final decision per application, so an application that
      // was decided, reopened and decided again pays its fee once.
      `SELECT h.application_id AS application_id,
              a.sequence       AS sequence,
              h.actor_id       AS closed_by,
              a.claimed_by     AS claimed_by,
              MIN(h.created_at) AS closed_at
       FROM status_history h
       JOIN applications a ON a.id = h.application_id
       WHERE a.guild_id = ?
         AND h.to_status IN ('accepted', 'denied')
         AND h.created_at >= ?
         AND h.created_at < ?
       GROUP BY h.application_id
       ORDER BY closed_at ASC`,
    )
    .all(guildId, sinceMs, untilMs) as {
    application_id: number;
    sequence: number;
    closed_by: string;
    claimed_by: string | null;
    closed_at: number;
  }[];

  return rows.map((row) => ({
    applicationId: row.application_id,
    sequence: row.sequence,
    closedBy: row.closed_by,
    claimedBy: row.claimed_by,
    closedAt: row.closed_at,
  }));
}

// ---------------------------------------------------------------------------
// Purging
// ---------------------------------------------------------------------------

export interface PurgeCounts {
  applications: number;
  answers: number;
  statusHistory: number;
  replies: number;
  personnelEvents: number;
  config: number;
}

/**
 * Counts what a purge would remove, without removing anything. Used to show
 * the owner exactly what they are about to destroy.
 */
export function countGuildData(guildId: string): PurgeCounts {
  const db = getDatabase();
  const scoped = (table: string): number =>
    (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM ${table}
           WHERE application_id IN (SELECT id FROM applications WHERE guild_id = ?)`,
        )
        .get(guildId) as { n: number }
    ).n;

  return {
    applications: (
      db
        .prepare("SELECT COUNT(*) AS n FROM applications WHERE guild_id = ?")
        .get(guildId) as { n: number }
    ).n,
    answers: scoped("answers"),
    statusHistory: scoped("status_history"),
    replies: scoped("replies"),
    personnelEvents: scoped("personnel_events"),
    config: (
      db
        .prepare("SELECT COUNT(*) AS n FROM guild_config WHERE guild_id = ?")
        .get(guildId) as { n: number }
    ).n,
  };
}

/**
 * Deletes this guild's data. Scoped to one guild deliberately — the bot may
 * serve several, and one server's owner must never be able to wipe another's.
 *
 * Child rows go through ON DELETE CASCADE; the whole thing runs in a
 * transaction so a failure part-way leaves nothing half-deleted.
 */
export function purgeGuildData(
  guildId: string,
  includeConfig: boolean,
): PurgeCounts {
  const db = getDatabase();
  const counts = countGuildData(guildId);

  const purge = db.transaction(() => {
    db.prepare("DELETE FROM applications WHERE guild_id = ?").run(guildId);
    db.prepare("DELETE FROM shifts WHERE guild_id = ?").run(guildId);
    db.prepare("DELETE FROM payroll_runs WHERE guild_id = ?").run(guildId);
    db.prepare("DELETE FROM disciplinary_actions WHERE guild_id = ?").run(guildId);
    db.prepare("DELETE FROM incidents WHERE guild_id = ?").run(guildId);
    db.prepare("DELETE FROM donations WHERE guild_id = ?").run(guildId);
    db.prepare("DELETE FROM expenses WHERE guild_id = ?").run(guildId);
    db.prepare("DELETE FROM budget_targets WHERE guild_id = ?").run(guildId);
    // Applications half-written on the website go with the rest. The
    // website's own pages and photos are content, not test data, and stay.
    db.prepare("DELETE FROM web_drafts WHERE guild_id = ?").run(guildId);
    db.prepare("DELETE FROM gtaw_link_codes WHERE guild_id = ?").run(guildId);
    // Without clearing this, the next sweep would treat every payment already
    // on the account as brand new and announce the lot.
    db.prepare(
      "UPDATE guild_config SET donation_synced_at = NULL WHERE guild_id = ?",
    ).run(guildId);
    db.prepare("DELETE FROM audit_log WHERE guild_id = ?").run(guildId);
    if (includeConfig) {
      db.prepare("DELETE FROM guild_config WHERE guild_id = ?").run(guildId);
    }
  });

  purge();

  return { ...counts, config: includeConfig ? counts.config : 0 };
}

// ---------------------------------------------------------------------------
// Personnel
// ---------------------------------------------------------------------------

/**
 * The personnel record for a member: their most recent accepted application.
 * Someone re-hired after leaving gets a fresh record, and this returns that one.
 */
/**
 * The personnel file to act on for this member.
 *
 * One Discord account can hold two files, because one player can work the farm
 * as two characters. Which one is meant comes from the character they are
 * acting as, and only falls back to "the newest" when that cannot answer:
 *
 *   1. the accepted file belonging to their active character, if there is one
 *   2. otherwise the newest accepted file, which is what this always did
 *
 * The fallback is what makes this safe to ship. Nobody has a character on their
 * file until the backfill runs, so until then every lookup lands exactly where
 * it did before.
 */
export function getPersonnelRecord(
  guildId: string,
  userId: string,
): ApplicationRow | null {
  const link = getGtawLinkByUserId(guildId, userId);

  if (link?.activeCharacterId != null) {
    const chosen = getDatabase()
      .prepare(
        `SELECT * FROM applications
         WHERE guild_id = ? AND user_id = ? AND status = 'accepted'
           AND gtaw_character_id = ?
         ORDER BY id DESC LIMIT 1`,
      )
      .get(guildId, userId, link.activeCharacterId) as
      | ApplicationDbRow
      | undefined;

    if (chosen) return toApplication(chosen);
  }

  const row = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE guild_id = ? AND user_id = ? AND status = 'accepted'
       ORDER BY id DESC LIMIT 1`,
    )
    .get(guildId, userId) as ApplicationDbRow | undefined;
  return row ? toApplication(row) : null;
}

/**
 * Every accepted file on one Discord account, oldest first.
 *
 * Where `getPersonnelRecord` answers "who am I acting as", this answers "who
 * am I altogether" — the character picker, and the role sync that has to
 * consider every position they hold at once.
 */
export function getPersonnelRecordsForUser(
  guildId: string,
  userId: string,
): ApplicationRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE guild_id = ? AND user_id = ? AND status = 'accepted'
       ORDER BY id ASC`,
    )
    .all(guildId, userId) as ApplicationDbRow[];
  return rows.map(toApplication);
}

/** The accepted file for one character, whoever holds it. */
export function getPersonnelRecordByCharacter(
  guildId: string,
  characterId: number,
): ApplicationRow | null {
  const row = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE guild_id = ? AND status = 'accepted' AND gtaw_character_id = ?
       ORDER BY id DESC LIMIT 1`,
    )
    .get(guildId, characterId) as ApplicationDbRow | undefined;
  return row ? toApplication(row) : null;
}

/**
 * Points a personnel file at a character.
 *
 * Refuses to hand one character two files in the same guild, which is the one
 * way this could quietly corrupt the roster: two files claiming the same
 * character would make `getPersonnelRecord` a coin toss.
 */
export function setApplicationCharacter(
  applicationId: number,
  guildId: string,
  characterId: number | null,
): boolean {
  if (characterId !== null) {
    const taken = getDatabase()
      .prepare(
        `SELECT id FROM applications
         WHERE guild_id = ? AND status = 'accepted' AND gtaw_character_id = ?
           AND id != ?`,
      )
      .get(guildId, characterId, applicationId) as { id: number } | undefined;
    if (taken) return false;
  }

  getDatabase()
    .prepare("UPDATE applications SET gtaw_character_id = ?, updated_at = ? WHERE id = ?")
    .run(characterId, Date.now(), applicationId);
  return true;
}

/**
 * Switches which character a member is acting as.
 *
 * Only a character their own link lists may be chosen, so this cannot be used
 * to act as somebody else's.
 */
export function setActiveCharacter(
  guildId: string,
  userId: string,
  characterId: number | null,
): boolean {
  const link = getGtawLinkByUserId(guildId, userId);
  if (!link) return false;

  if (
    characterId !== null &&
    !link.characters.some((entry) => entry.id === characterId)
  ) {
    return false;
  }

  getDatabase()
    .prepare("UPDATE gtaw_links SET active_character_id = ? WHERE gtaw_id = ?")
    .run(characterId, link.gtawId);
  return true;
}

/** Everyone taken on, optionally narrowed to one employment status. */
export function getRoster(
  guildId: string,
  employmentStatus?: string,
): ApplicationRow[] {
  const db = getDatabase();
  const rows = employmentStatus
    ? (db
        .prepare(
          `SELECT * FROM applications
           WHERE guild_id = ? AND status = 'accepted' AND employment_status = ?
           ORDER BY current_position ASC, id ASC`,
        )
        .all(guildId, employmentStatus) as ApplicationDbRow[])
    : (db
        .prepare(
          `SELECT * FROM applications
           WHERE guild_id = ? AND status = 'accepted'
           ORDER BY employment_status ASC, current_position ASC, id ASC`,
        )
        .all(guildId) as ApplicationDbRow[]);

  return rows.map(toApplication);
}

export function addPersonnelEvent(
  applicationId: number,
  type: PersonnelEventType,
  fromValue: string | null,
  toValue: string | null,
  actorId: string,
  note: string | null,
): void {
  getDatabase()
    .prepare(
      `INSERT INTO personnel_events
         (application_id, type, from_value, to_value, actor_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(applicationId, type, fromValue, toValue, actorId, note, Date.now());
}

export function getPersonnelEvents(applicationId: number): PersonnelEventRow[] {
  const rows = getDatabase()
    .prepare(
      "SELECT * FROM personnel_events WHERE application_id = ? ORDER BY id ASC",
    )
    .all(applicationId) as {
    id: number;
    application_id: number;
    type: string;
    from_value: string | null;
    to_value: string | null;
    actor_id: string;
    note: string | null;
    created_at: number;
  }[];

  return rows.map((row) => ({
    id: row.id,
    applicationId: row.application_id,
    type: row.type as PersonnelEventType,
    fromValue: row.from_value,
    toValue: row.to_value,
    actorId: row.actor_id,
    note: row.note,
    createdAt: row.created_at,
  }));
}

/** Submitted-application counts grouped by status, for `/application stats`. */
export function countByStatus(guildId: string, tab?: "current" | "archived"): Map<Status, number> {
  const rows = getDatabase()
    .prepare(
      `SELECT status, COUNT(*) AS count FROM applications
       WHERE guild_id = @guildId AND state = 'submitted' ${applicationTab(tab)}
       GROUP BY status`,
    )
    .all({ guildId, ...(tab ? { cutoff: archiveCutoff() } : {}) }) as { status: string; count: number }[];

  return new Map(rows.map((row) => [row.status as Status, row.count]));
}

/** In-progress interviews untouched since `cutoff`, for the timeout sweep. */
export function getStaleInterviews(cutoff: number): ApplicationRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE state = 'in_progress' AND updated_at < ?`,
    )
    .all(cutoff) as ApplicationDbRow[];
  return rows.map(toApplication);
}

export function updateApplication(
  id: number,
  patch: Partial<
    Pick<
      ApplicationRow,
      | "state"
      | "status"
      | "workspaceId"
      | "staffThreadId"
      | "staffMessageId"
      | "questionIndex"
      | "lastQuestionMessageId"
      | "consentUrl"
      | "consentHash"
      | "employmentStatus"
      | "currentPosition"
      | "employmentEndedAt"
      | "probationStartedAt"
      | "probationPassedAt"
      | "probationMeasure"
      | "probationTarget"
      | "routingNumber"
      | "salaryOverride"
      | "awaitingRouting"
      | "personnelThreadId"
      | "personnelMessageId"
      | "claimedBy"
      | "lastRepliedBy"
      | "editingQuestion"
      | "track"
      | "oocInfo"
      | "submittedAt"
      | "interviewAt"
      | "interviewWith"
      | "interviewLocation"
      | "interviewNote"
      | "interviewRemindersSent"
      | "interviewConfirmedAt"
      | "interviewMoveNote"
      | "source"
      | "alsoPosition"
    >
  >,
): ApplicationRow | null {
  const columns: Record<string, string> = {
    state: "state",
    status: "status",
    workspaceId: "workspace_id",
    staffThreadId: "staff_thread_id",
    staffMessageId: "staff_message_id",
    questionIndex: "question_index",
    lastQuestionMessageId: "last_question_message_id",
    consentUrl: "consent_url",
    consentHash: "consent_hash",
    employmentStatus: "employment_status",
    currentPosition: "current_position",
    employmentEndedAt: "employment_ended_at",
    probationStartedAt: "probation_started_at",
    probationPassedAt: "probation_passed_at",
    probationMeasure: "probation_measure",
    probationTarget: "probation_target",
    routingNumber: "routing_number",
    salaryOverride: "salary_override",
    awaitingRouting: "awaiting_routing",
    personnelThreadId: "personnel_thread_id",
    personnelMessageId: "personnel_message_id",
    claimedBy: "claimed_by",
    lastRepliedBy: "last_replied_by",
    editingQuestion: "editing_question",
    oocInfo: "ooc_info",
    track: "track",
    submittedAt: "submitted_at",
    interviewAt: "interview_at",
    interviewWith: "interview_with",
    interviewLocation: "interview_location",
    interviewNote: "interview_note",
    interviewRemindersSent: "interview_reminders_sent",
    interviewConfirmedAt: "interview_confirmed_at",
    interviewMoveNote: "interview_move_note",
    source: "source",
    alsoPosition: "also_position",
  };

  const assignments: string[] = ["updated_at = @updatedAt"];
  const params: Record<string, unknown> = { id, updatedAt: Date.now() };

  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    // The OOC block is the one object here; everything else is a scalar.
    params[key] =
      typeof value === "object" && value !== null ? JSON.stringify(value) : value;
  }

  getDatabase()
    .prepare(`UPDATE applications SET ${assignments.join(", ")} WHERE id = @id`)
    .run(params);

  return getApplication(id);
}

// ---------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------

export function saveAnswer(
  applicationId: number,
  questionId: string,
  rawValue: string,
  value: string,
): void {
  getDatabase()
    .prepare(
      `INSERT INTO answers (application_id, question_id, raw_value, value, answered_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (application_id, question_id)
       DO UPDATE SET raw_value = excluded.raw_value,
                     value = excluded.value,
                     answered_at = excluded.answered_at`,
    )
    .run(applicationId, questionId, rawValue, value, Date.now());
}

export function getAnswers(applicationId: number): AnswerRow[] {
  const rows = getDatabase()
    .prepare("SELECT * FROM answers WHERE application_id = ?")
    .all(applicationId) as {
    application_id: number;
    question_id: string;
    raw_value: string;
    value: string;
    answered_at: number;
  }[];

  return rows.map((row) => ({
    applicationId: row.application_id,
    questionId: row.question_id,
    rawValue: row.raw_value,
    value: row.value,
    answeredAt: row.answered_at,
  }));
}

/** Answers keyed by question id, which is how templates consume them. */
export function getAnswerMap(applicationId: number): Map<string, string> {
  return new Map(getAnswers(applicationId).map((a) => [a.questionId, a.value]));
}

// ---------------------------------------------------------------------------
// Status history & replies
// ---------------------------------------------------------------------------

export function addStatusHistory(
  applicationId: number,
  fromStatus: Status | null,
  toStatus: Status,
  actorId: string,
  note: string | null,
): void {
  getDatabase()
    .prepare(
      `INSERT INTO status_history
         (application_id, from_status, to_status, actor_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(applicationId, fromStatus, toStatus, actorId, note, Date.now());
}

export function getStatusHistory(applicationId: number): StatusHistoryRow[] {
  const rows = getDatabase()
    .prepare(
      "SELECT * FROM status_history WHERE application_id = ? ORDER BY id ASC",
    )
    .all(applicationId) as {
    id: number;
    application_id: number;
    from_status: string | null;
    to_status: string;
    actor_id: string;
    note: string | null;
    created_at: number;
  }[];

  return rows.map((row) => ({
    id: row.id,
    applicationId: row.application_id,
    fromStatus: row.from_status as Status | null,
    toStatus: row.to_status as Status,
    actorId: row.actor_id,
    note: row.note,
    createdAt: row.created_at,
  }));
}

export function addReply(
  applicationId: number,
  actorId: string,
  body: string,
  deliveredToThread: boolean,
  deliveredToDm: boolean,
): void {
  getDatabase()
    .prepare(
      `INSERT INTO replies
         (application_id, actor_id, body, delivered_to_thread, delivered_to_dm, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      applicationId,
      actorId,
      body,
      deliveredToThread ? 1 : 0,
      deliveredToDm ? 1 : 0,
      Date.now(),
    );
}

export function getReplies(applicationId: number): ReplyRow[] {
  const rows = getDatabase()
    .prepare("SELECT * FROM replies WHERE application_id = ? ORDER BY id ASC")
    .all(applicationId) as {
    id: number;
    application_id: number;
    actor_id: string;
    body: string;
    delivered_to_thread: number;
    delivered_to_dm: number;
    created_at: number;
  }[];

  return rows.map((row) => ({
    id: row.id,
    applicationId: row.application_id,
    actorId: row.actor_id,
    body: row.body,
    deliveredToThread: row.delivered_to_thread,
    deliveredToDm: row.delivered_to_dm,
    createdAt: row.created_at,
  }));
}

// ---------------------------------------------------------------------------
// Activity
// ---------------------------------------------------------------------------

/**
 * One kind of thing a person does, counted.
 *
 * `recent` is inside the window being asked about, `total` is everything ever,
 * and `lastAt` is the most recent one whether or not it falls in the window —
 * "nothing this month, and the last was in March" is the answer somebody
 * actually needs, and a windowed query alone cannot give the second half.
 */
export interface ActivityTally {
  userId: string;
  /** Whatever the rows are grouped by: a shift kind, or a single bucket. */
  kind: string;
  recent: number;
  total: number;
  lastAt: number;
}

/**
 * Attendance per person per kind, in one pass over the roster.
 *
 * Deliberately one query rather than one per person: a roster of forty would
 * otherwise be forty round trips to answer a page that is mostly counting.
 */
export function getAttendanceActivity(
  guildId: string,
  sinceMs: number,
): ActivityTally[] {
  const rows = getDatabase()
    .prepare(
      `SELECT a.user_id AS user_id,
              s.kind    AS kind,
              COUNT(*)  AS total,
              SUM(CASE WHEN s.starts_at >= @since THEN 1 ELSE 0 END) AS recent,
              MAX(s.starts_at) AS last_at
         FROM shift_attendance a
         JOIN shifts s ON s.id = a.shift_id
        WHERE s.guild_id = @guildId
          AND a.status IN ('present', 'late')
          -- Work done wearing a partner's hat is theirs, not ours. It is left
          -- out of pay, and it is left out of this for the same reason.
          AND a.as_agency IS NULL
        GROUP BY a.user_id, s.kind`,
    )
    .all({ guildId, since: sinceMs }) as {
    user_id: string;
    kind: string;
    total: number;
    recent: number;
    last_at: number;
  }[];

  return rows.map((row) => ({
    userId: row.user_id,
    kind: row.kind,
    recent: row.recent,
    total: row.total,
    lastAt: row.last_at,
  }));
}

/**
 * What somebody has done since a moment, for measuring a probation.
 *
 * The same rule as pay and the activity page for what counts — turned up or
 * late, and not wearing a partner agency's hat — and scoped to the character
 * where the attendance says which one it was, so an alt's shifts don't carry
 * a new character through probation.
 */
export function getProbationWork(
  userId: string,
  recordId: number,
  sinceMs: number,
): { shifts: number; attendance: number; minutes: number } {
  const row = getDatabase()
    .prepare(
      `SELECT SUM(CASE WHEN s.kind = 'shift' THEN 1 ELSE 0 END) AS shifts,
              COUNT(*)                                        AS attendance,
              SUM(a.minutes)                                  AS minutes
         FROM shift_attendance a
         JOIN shifts s ON s.id = a.shift_id
        WHERE a.user_id = @userId
          AND a.status IN ('present', 'late')
          AND a.as_agency IS NULL
          AND (a.character_id IS NULL OR a.character_id = @recordId)
          AND s.starts_at >= @since`,
    )
    .get({ userId, recordId, since: sinceMs }) as {
    shifts: number | null;
    attendance: number;
    minutes: number | null;
  };

  return {
    shifts: row.shifts ?? 0,
    attendance: row.attendance,
    minutes: row.minutes ?? 0,
  };
}

/** Farm jobs taken on, counted from when they were picked up. */
export function getFarmActivity(
  guildId: string,
  sinceMs: number,
): ActivityTally[] {
  const rows = getDatabase()
    .prepare(
      `SELECT claimed_by AS user_id,
              COUNT(*)   AS total,
              SUM(CASE WHEN claimed_at >= @since THEN 1 ELSE 0 END) AS recent,
              MAX(claimed_at) AS last_at
         FROM farm_task_runs
        WHERE guild_id = @guildId AND claimed_by IS NOT NULL AND claimed_at IS NOT NULL
        GROUP BY claimed_by`,
    )
    .all({ guildId, since: sinceMs }) as {
    user_id: string;
    total: number;
    recent: number;
    last_at: number;
  }[];

  return rows.map((row) => ({
    userId: row.user_id,
    kind: "farm",
    recent: row.recent,
    total: row.total,
    lastAt: row.last_at,
  }));
}

/**
 * Work done *on* applications: statuses moved and letters written.
 *
 * Both count as having handled one, and neither alone is the whole picture —
 * somebody who writes four letters and lets a colleague set the status has
 * still done the work. Unioned rather than queried twice so the "last" is the
 * last of either.
 *
 * An applicant's own name is never the answer. Submitting an application
 * writes a status-history row with the applicant as the actor — "Application
 * submitted" has to be attributed to somebody — so without this every person
 * on the roster showed as having worked exactly one application, which is
 * their own, which is not work.
 */
export function getApplicationHandling(
  guildId: string,
  sinceMs: number,
): ActivityTally[] {
  const rows = getDatabase()
    .prepare(
      `SELECT user_id,
              COUNT(*) AS total,
              SUM(CASE WHEN at >= @since THEN 1 ELSE 0 END) AS recent,
              MAX(at)  AS last_at
         FROM (
           SELECT h.actor_id AS user_id, h.created_at AS at
             FROM status_history h
             JOIN applications p ON p.id = h.application_id
            WHERE p.guild_id = @guildId AND h.actor_id != p.user_id
           UNION ALL
           SELECT r.actor_id, r.created_at
             FROM replies r
             JOIN applications p ON p.id = r.application_id
            WHERE p.guild_id = @guildId AND r.actor_id != p.user_id
         )
        GROUP BY user_id`,
    )
    .all({ guildId, since: sinceMs }) as {
    user_id: string;
    total: number;
    recent: number;
    last_at: number;
  }[];

  return rows.map((row) => ({
    userId: row.user_id,
    kind: "handled",
    recent: row.recent,
    total: row.total,
    lastAt: row.last_at,
  }));
}

/**
 * Interviews held, by whoever was named as holding them.
 *
 * Only ones whose time has passed: an interview in the diary for Friday is not
 * something somebody has done.
 */
export function getInterviewsHeld(
  guildId: string,
  sinceMs: number,
  now = Date.now(),
): ActivityTally[] {
  const rows = getDatabase()
    .prepare(
      `SELECT interview_with AS user_id,
              COUNT(*)       AS total,
              SUM(CASE WHEN interview_at >= @since THEN 1 ELSE 0 END) AS recent,
              MAX(interview_at) AS last_at
         FROM applications
        WHERE guild_id = @guildId
          AND interview_with IS NOT NULL
          AND interview_at IS NOT NULL
          AND interview_at <= @now
        GROUP BY interview_with`,
    )
    .all({ guildId, since: sinceMs, now }) as {
    user_id: string;
    total: number;
    recent: number;
    last_at: number;
  }[];

  return rows.map((row) => ({
    userId: row.user_id,
    kind: "interviews",
    recent: row.recent,
    total: row.total,
    lastAt: row.last_at,
  }));
}

/**
 * When each person was taken on.
 *
 * From the `hired` event rather than from the application's own dates: what is
 * wanted is the day they started, and the gap between applying and being taken
 * on can be weeks. A record filed before the events existed, or added by hand,
 * has none — the caller falls back to the application for those.
 *
 * The latest where there is more than one, because somebody taken back on is
 * starting again and it is the second start that makes them new.
 */
export function getHiredAt(guildId: string): Map<number, number> {
  const rows = getDatabase()
    .prepare(
      `SELECT e.application_id AS id, MAX(e.created_at) AS at
         FROM personnel_events e
         JOIN applications p ON p.id = e.application_id
        WHERE p.guild_id = ? AND e.type = 'hired'
        GROUP BY e.application_id`,
    )
    .all(guildId) as { id: number; at: number }[];

  return new Map(rows.map((row) => [row.id, row.at]));
}

/** When each person was last actually paid. */
export function getLastPaidAt(guildId: string): Map<string, number> {
  const rows = getDatabase()
    .prepare(
      `SELECT user_id, MAX(paid_at) AS last_at
         FROM payroll_payments
        WHERE guild_id = ? AND status = 'paid' AND paid_at IS NOT NULL
        GROUP BY user_id`,
    )
    .all(guildId) as { user_id: string; last_at: number }[];

  return new Map(rows.map((row) => [row.user_id, row.last_at]));
}

// ---------------------------------------------------------------------------
// Interview recordings
// ---------------------------------------------------------------------------

interface RecordingDbRow {
  id: number;
  guild_id: string;
  application_id: number;
  title: string | null;
  body: string;
  held_by: string | null;
  held_at: number | null;
  filed_by: string;
  filed_at: number;
}

function toRecording(row: RecordingDbRow): InterviewRecordingRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    applicationId: row.application_id,
    title: row.title,
    body: row.body,
    heldBy: row.held_by,
    heldAt: row.held_at,
    filedBy: row.filed_by,
    filedAt: row.filed_at,
  };
}

export function addInterviewRecording(input: {
  guildId: string;
  applicationId: number;
  title: string | null;
  body: string;
  heldBy: string | null;
  heldAt: number | null;
  filedBy: string;
}): InterviewRecordingRow {
  const result = getDatabase()
    .prepare(
      `INSERT INTO interview_recordings
         (guild_id, application_id, title, body, held_by, held_at, filed_by, filed_at)
       VALUES (@guildId, @applicationId, @title, @body, @heldBy, @heldAt,
               @filedBy, @filedAt)`,
    )
    .run({ ...input, filedAt: Date.now() });

  return getInterviewRecording(Number(result.lastInsertRowid))!;
}

export function getInterviewRecording(id: number): InterviewRecordingRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM interview_recordings WHERE id = ?")
    .get(id) as RecordingDbRow | undefined;
  return row ? toRecording(row) : null;
}

/**
 * An application's recordings, most recently held first.
 *
 * Ordered by when the interview happened rather than by when somebody got
 * round to typing it up, falling back to the filing time for anything with no
 * date on it — the order that matters is the order the sittings happened in.
 */
export function getInterviewRecordings(
  applicationId: number,
): InterviewRecordingRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM interview_recordings WHERE application_id = ?
       ORDER BY COALESCE(held_at, filed_at) DESC, id DESC`,
    )
    .all(applicationId) as RecordingDbRow[];

  return rows.map(toRecording);
}

/** How many an application has, for a button label. */
export function countInterviewRecordings(applicationId: number): number {
  return (
    getDatabase()
      .prepare(
        "SELECT COUNT(*) AS n FROM interview_recordings WHERE application_id = ?",
      )
      .get(applicationId) as { n: number }
  ).n;
}

export function deleteInterviewRecording(id: number): boolean {
  return (
    getDatabase()
      .prepare("DELETE FROM interview_recordings WHERE id = ?")
      .run(id).changes > 0
  );
}

// ---------------------------------------------------------------------------
// Dashboard sessions
// ---------------------------------------------------------------------------

export function createWebSession(input: {
  id: string;
  userId: string;
  guildId: string;
  csrfToken: string;
  expiresAt: number;
  userAgent: string | null;
}): WebSessionRow {
  const now = Date.now();
  getDatabase()
    .prepare(
      `INSERT INTO web_sessions
         (id, user_id, guild_id, csrf_token, created_at, last_seen_at,
          expires_at, user_agent)
       VALUES (@id, @userId, @guildId, @csrfToken, @now, @now,
               @expiresAt, @userAgent)`,
    )
    .run({ ...input, now });

  return getWebSession(input.id)!;
}

export function getWebSession(id: string): WebSessionRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM web_sessions WHERE id = ?")
    .get(id) as
    | {
        id: string;
        user_id: string;
        guild_id: string;
        csrf_token: string;
        created_at: number;
        last_seen_at: number;
        expires_at: number;
        user_agent: string | null;
      }
    | undefined;

  if (!row) return null;

  return {
    id: row.id,
    userId: row.user_id,
    guildId: row.guild_id,
    csrfToken: row.csrf_token,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at,
    userAgent: row.user_agent,
  };
}

/** Bumps the idle clock. Called once per authenticated request. */
export function touchWebSession(id: string): void {
  getDatabase()
    .prepare("UPDATE web_sessions SET last_seen_at = ? WHERE id = ?")
    .run(Date.now(), id);
}

export function deleteWebSession(id: string): void {
  getDatabase().prepare("DELETE FROM web_sessions WHERE id = ?").run(id);
}

/**
 * Ends every session belonging to one person.
 *
 * Used when their permissions come back empty on a refresh: whatever they were
 * before, they aren't staff now, and the other tabs shouldn't keep working.
 */
export function deleteWebSessionsForUser(guildId: string, userId: string): number {
  return getDatabase()
    .prepare("DELETE FROM web_sessions WHERE guild_id = ? AND user_id = ?")
    .run(guildId, userId).changes;
}

/** Drops sessions past their absolute expiry or their idle window. */
export function pruneWebSessions(idleMs: number): number {
  const now = Date.now();
  return getDatabase()
    .prepare("DELETE FROM web_sessions WHERE expires_at <= ? OR last_seen_at <= ?")
    .run(now, now - idleMs).changes;
}

// ---------------------------------------------------------------------------
// GTA:W account links
// ---------------------------------------------------------------------------

interface GtawLinkDbRow {
  gtaw_id: number;
  guild_id: string;
  user_id: string;
  username: string;
  characters: string;
  active_character_id: number | null;
  linked_at: number;
  refreshed_at: number;
}

function toGtawLink(row: GtawLinkDbRow): GtawLinkRow {
  let characters: GtawCharacterRef[] = [];
  try {
    const parsed: unknown = JSON.parse(row.characters);
    if (Array.isArray(parsed)) characters = parsed as GtawCharacterRef[];
  } catch {
    // A corrupt blob shouldn't cost someone their sign-in. The link itself is
    // what matters here; characters are read again on the next sign-in.
  }

  return {
    gtawId: row.gtaw_id,
    guildId: row.guild_id,
    userId: row.user_id,
    username: row.username,
    characters,
    activeCharacterId: row.active_character_id,
    linkedAt: row.linked_at,
    refreshedAt: row.refreshed_at,
  };
}

export function getGtawLinkByGtawId(gtawId: number): GtawLinkRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM gtaw_links WHERE gtaw_id = ?")
    .get(gtawId) as GtawLinkDbRow | undefined;
  return row ? toGtawLink(row) : null;
}

export function getGtawLinkByUserId(
  guildId: string,
  userId: string,
): GtawLinkRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM gtaw_links WHERE guild_id = ? AND user_id = ?")
    .get(guildId, userId) as GtawLinkDbRow | undefined;
  return row ? toGtawLink(row) : null;
}

/**
 * Writes a link, refreshing the name and characters if it already exists.
 *
 * `linked_at` is kept from the original row on a refresh: when the link was
 * first made is the interesting fact, and overwriting it each sign-in would
 * lose it.
 */
export function saveGtawLink(input: {
  gtawId: number;
  guildId: string;
  userId: string;
  username: string;
  characters: GtawCharacterRef[];
}): GtawLinkRow {
  const now = Date.now();
  getDatabase()
    .prepare(
      `INSERT INTO gtaw_links
         (gtaw_id, guild_id, user_id, username, characters, linked_at, refreshed_at)
       VALUES (@gtawId, @guildId, @userId, @username, @characters, @now, @now)
       ON CONFLICT (gtaw_id) DO UPDATE SET
         guild_id     = excluded.guild_id,
         user_id      = excluded.user_id,
         username     = excluded.username,
         characters   = excluded.characters,
         refreshed_at = excluded.refreshed_at`,
    )
    .run({
      gtawId: input.gtawId,
      guildId: input.guildId,
      userId: input.userId,
      username: input.username,
      characters: JSON.stringify(input.characters),
      now,
    });

  return getGtawLinkByGtawId(input.gtawId)!;
}

/** Breaks a link. Deliberate admin act, so it is logged by the caller. */
export function deleteGtawLink(gtawId: number): boolean {
  return (
    getDatabase().prepare("DELETE FROM gtaw_links WHERE gtaw_id = ?").run(gtawId)
      .changes > 0
  );
}

/**
 * Mints a single-use link token.
 *
 * Any token this member already holds is dropped first, so running /dashboard
 * twice leaves exactly one live link rather than a growing pile of them.
 */
export function createGtawLinkToken(input: {
  token: string;
  guildId: string;
  userId: string;
  expiresAt: number;
}): void {
  const db = getDatabase();
  db.prepare("DELETE FROM gtaw_link_tokens WHERE guild_id = ? AND user_id = ?").run(
    input.guildId,
    input.userId,
  );
  db.prepare(
    `INSERT INTO gtaw_link_tokens (token, guild_id, user_id, created_at, expires_at)
     VALUES (@token, @guildId, @userId, @now, @expiresAt)`,
  ).run({ ...input, now: Date.now() });
}

/**
 * Redeems a link token, or returns null if it is unknown or expired.
 *
 * The row is deleted whether or not it had expired, which is what makes the
 * token single-use: a redeemed link cannot be replayed from history, and an
 * expired one cleans itself up on the attempt.
 */
export function consumeGtawLinkToken(
  token: string,
): { guildId: string; userId: string } | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM gtaw_link_tokens WHERE token = ?")
    .get(token) as
    | { guild_id: string; user_id: string; expires_at: number }
    | undefined;

  if (!row) return null;

  db.prepare("DELETE FROM gtaw_link_tokens WHERE token = ?").run(token);

  if (row.expires_at <= Date.now()) return null;
  return { guildId: row.guild_id, userId: row.user_id };
}

/** Drops link tokens nobody redeemed. Swept alongside expired sessions. */
export function pruneGtawLinkTokens(): number {
  return getDatabase()
    .prepare("DELETE FROM gtaw_link_tokens WHERE expires_at <= ?")
    .run(Date.now()).changes;
}

/**
 * Submitted applications across the guild, newest first.
 *
 * The command surface only ever looks one member up at a time, so this is new
 * for the dashboard's queue view. Capped rather than unbounded: the page shows
 * a window, not the archive.
 */
/**
 * When an application was marked with the status it has now: its latest move
 * there, or when it came in where its history doesn't say.
 */
const MARKED_AT = `COALESCE(
  (SELECT MAX(h.created_at) FROM status_history h
   WHERE h.application_id = applications.id AND h.to_status = applications.status),
  applications.submitted_at, applications.created_at)`;

/**
 * On the Applications page's Archived tab: accepted, denied or withdrawn,
 * and marked so more than APPLICATION_ARCHIVE_DAYS ago. Worked out as it's
 * read, like the Discipline page's, so nothing has to move it across.
 */
const ARCHIVED_APPLICATION = `(applications.status IN (${ARCHIVED_APPLICATION_STATUSES.map((status) => `'${status}'`).join(", ")})
  AND ${MARKED_AT} <= @cutoff)`;

/** Which applications a tab of the Applications page holds; every one, without a tab. */
function applicationTab(tab: "current" | "archived" | undefined): string {
  if (!tab) return "";
  return `AND ${tab === "archived" ? "" : "NOT "}${ARCHIVED_APPLICATION}`;
}

const archiveCutoff = () => Date.now() - APPLICATION_ARCHIVE_DAYS * 86_400_000;

export function getApplicationsForGuild(
  guildId: string,
  limit = 200,
  tab?: "current" | "archived",
): ApplicationRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM applications
       WHERE guild_id = @guildId AND state = 'submitted' ${applicationTab(tab)}
       ORDER BY COALESCE(submitted_at, created_at) DESC
       LIMIT @limit`,
    )
    .all({ guildId, limit, ...(tab ? { cutoff: archiveCutoff() } : {}) }) as ApplicationDbRow[];
  return rows.map(toApplication);
}

/**
 * Still on the Discipline page's Current tab rather than Archived: filed
 * within DISCIPLINE_ARCHIVE_DAYS, or still running, as an activity check
 * waiting on its answer or a mark whose lapse date is still ahead.
 *
 * Worked out as it's read rather than stored, so nothing has to sweep records
 * across and a record can't be left on the wrong tab.
 */
const STILL_CURRENT = `(issued_at > @cutoff OR state = 'pending'
  OR (state = 'active' AND expires_at IS NOT NULL AND expires_at > @now))`;

/** One tab of the Discipline page, newest first, and how many each tab holds. */
export function getDisciplineTab(
  guildId: string,
  tab: "current" | "archived",
  limit = 200,
): { records: DisciplinaryRow[]; current: number; archived: number } {
  const db = getDatabase();
  const now = Date.now();
  const params = { guildId, now, cutoff: now - DISCIPLINE_ARCHIVE_DAYS * 86_400_000, limit };
  const rows = db
    .prepare(
      `SELECT * FROM disciplinary_actions
       WHERE guild_id = @guildId AND ${tab === "current" ? "" : "NOT "}${STILL_CURRENT}
       ORDER BY issued_at DESC, id DESC
       LIMIT @limit`,
    )
    .all(params) as DisciplinaryDbRow[];
  const counts = db
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN ${STILL_CURRENT} THEN 1 ELSE 0 END), 0) AS current
       FROM disciplinary_actions WHERE guild_id = @guildId`,
    )
    .get(params) as { total: number; current: number };
  return { records: rows.map(toDisciplinary), current: counts.current, archived: counts.total - counts.current };
}

/** Where a conduct record was posted, so deleting it can take the post too. */
export function setDisciplinaryPost(id: number, channelId: string, messageId: string): void {
  getDatabase()
    .prepare("UPDATE disciplinary_actions SET channel_id = ?, message_id = ? WHERE id = ?")
    .run(channelId, messageId, id);
}

/** Deletes a conduct record or activity check outright. */
export function deleteDisciplinary(id: number): boolean {
  return getDatabase().prepare("DELETE FROM disciplinary_actions WHERE id = ?").run(id).changes > 0;
}

// ---------------------------------------------------------------------------
// Farm tasks
// ---------------------------------------------------------------------------

interface FarmTaskDbRow {
  id: number;
  guild_id: string;
  title: string;
  body: string;
  location: string | null;
  category: string | null;
  urgency: string;
  positions: string;
  agencies: string;
  role_ids: string;
  assignment: string;
  trigger_kind: string;
  chance_percent: number;
  daily_minute: number | null;
  month_day: number | null;
  interval_minutes: number | null;
  active_from: number;
  active_until: number;
  weekdays: string;
  seasons: string;
  cooldown_minutes: number;
  weight: number;
  claimable: number;
  pay: number;
  enabled: number;
  last_fired_at: number | null;
  fire_count: number;
  created_by: string;
  created_at: number;
  updated_at: number;
}

interface FarmTaskRunDbRow {
  id: number;
  task_id: number;
  guild_id: string;
  channel_id: string | null;
  message_id: string | null;
  reason: string;
  assigned_to: string | null;
  posted_at: number;
  claimed_by: string | null;
  claimed_at: number | null;
  done_at: number | null;
  cleared_at: number | null;
}

function toFarmTask(row: FarmTaskDbRow): FarmTaskRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    title: row.title,
    body: row.body,
    location: row.location,
    category: row.category,
    urgency: row.urgency as FarmTaskRow["urgency"],
    // Position names, not snowflakes, but the parser only cares that they are
    // strings.
    positions: parseIdList(row.positions),
    agencies: parseIdList(row.agencies),
    assignment: row.assignment as FarmTaskRow["assignment"],
    trigger: row.trigger_kind as FarmTaskRow["trigger"],
    chancePercent: row.chance_percent,
    dailyMinute: row.daily_minute,
    monthDay: row.month_day,
    intervalMinutes: row.interval_minutes,
    activeFrom: row.active_from,
    activeUntil: row.active_until,
    weekdays: parseNumberList(row.weekdays),
    seasons: parseSeasonList(row.seasons),
    cooldownMinutes: row.cooldown_minutes,
    weight: row.weight,
    claimable: row.claimable,
    pay: row.pay ?? 0,
    enabled: row.enabled,
    lastFiredAt: row.last_fired_at,
    fireCount: row.fire_count,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toFarmTaskRun(row: FarmTaskRunDbRow): FarmTaskRunRow {
  return {
    id: row.id,
    taskId: row.task_id,
    guildId: row.guild_id,
    channelId: row.channel_id,
    messageId: row.message_id,
    reason: row.reason,
    assignedTo: row.assigned_to,
    postedAt: row.posted_at,
    claimedBy: row.claimed_by,
    claimedAt: row.claimed_at,
    doneAt: row.done_at,
    clearedAt: row.cleared_at,
  };
}

/** Every column a caller may set, and the field it comes from. */
const FARM_TASK_COLUMNS: Record<string, string> = {
  title: "title",
  body: "body",
  location: "location",
  category: "category",
  urgency: "urgency",
  positions: "positions",
  agencies: "agencies",
  assignment: "assignment",
  trigger: "trigger_kind",
  chancePercent: "chance_percent",
  dailyMinute: "daily_minute",
  monthDay: "month_day",
  intervalMinutes: "interval_minutes",
  activeFrom: "active_from",
  activeUntil: "active_until",
  weekdays: "weekdays",
  seasons: "seasons",
  cooldownMinutes: "cooldown_minutes",
  weight: "weight",
  claimable: "claimable",
  pay: "pay",
  enabled: "enabled",
};

export type FarmTaskInput = Pick<
  FarmTaskRow,
  "guildId" | "title" | "body" | "createdBy"
> &
  Partial<
    Pick<
      FarmTaskRow,
      | "location"
      | "category"
      | "urgency"
      | "positions"
      | "agencies"
      | "assignment"
      | "trigger"
      | "chancePercent"
      | "dailyMinute"
      | "monthDay"
      | "intervalMinutes"
      | "activeFrom"
      | "activeUntil"
      | "weekdays"
      | "seasons"
      | "cooldownMinutes"
      | "weight"
      | "claimable"
      | "pay"
      | "enabled"
    >
  >;

export function createFarmTask(input: FarmTaskInput): FarmTaskRow {
  const now = Date.now();

  const result = getDatabase()
    .prepare(
      `INSERT INTO farm_tasks (
         guild_id, title, body, location, category, urgency, positions, agencies,
         assignment, trigger_kind, chance_percent, daily_minute, month_day,
         interval_minutes, active_from, active_until, weekdays,
         seasons,
         cooldown_minutes, weight, claimable, pay, enabled, created_by,
         created_at, updated_at
       ) VALUES (
         @guildId, @title, @body, @location, @category, @urgency, @positions, @agencies,
         @assignment, @trigger, @chancePercent, @dailyMinute, @monthDay,
         @intervalMinutes, @activeFrom, @activeUntil, @weekdays,
         @seasons,
         @cooldownMinutes, @weight, @claimable, @pay, @enabled, @createdBy,
         @createdAt, @updatedAt
       )`,
    )
    .run({
      guildId: input.guildId,
      title: input.title,
      body: input.body,
      location: input.location ?? null,
      category: input.category ?? null,
      urgency: input.urgency ?? "routine",
      positions: JSON.stringify(input.positions ?? []),
      agencies: JSON.stringify(input.agencies ?? []),
      assignment: input.assignment ?? "anyone",
      trigger: input.trigger ?? "chance",
      chancePercent: input.chancePercent ?? 15,
      dailyMinute: input.dailyMinute ?? null,
      monthDay: input.monthDay ?? null,
      intervalMinutes: input.intervalMinutes ?? null,
      activeFrom: input.activeFrom ?? 0,
      activeUntil: input.activeUntil ?? 1440,
      weekdays: JSON.stringify(input.weekdays ?? ALL_WEEKDAYS),
      seasons: JSON.stringify(input.seasons ?? []),
      cooldownMinutes: input.cooldownMinutes ?? 720,
      weight: input.weight ?? 1,
      claimable: input.claimable ?? 1,
      pay: input.pay ?? 0,
      enabled: input.enabled ?? 1,
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
    });

  return getFarmTask(Number(result.lastInsertRowid))!;
}

export function getFarmTask(id: number): FarmTaskRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM farm_tasks WHERE id = ?")
    .get(id) as FarmTaskDbRow | undefined;
  return row ? toFarmTask(row) : null;
}

export function getFarmTasks(guildId: string, limit = 200): FarmTaskRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM farm_tasks WHERE guild_id = ?
       ORDER BY enabled DESC, id ASC LIMIT ?`,
    )
    .all(guildId, limit) as FarmTaskDbRow[];
  return rows.map(toFarmTask);
}

/** The ones the sweep has to consider. Everything else is skipped early. */
export function getEnabledFarmTasks(guildId: string): FarmTaskRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM farm_tasks
       WHERE guild_id = ? AND enabled = 1 AND trigger_kind != 'manual'
       ORDER BY id ASC`,
    )
    .all(guildId) as FarmTaskDbRow[];
  return rows.map(toFarmTask);
}

export function updateFarmTask(
  id: number,
  patch: Partial<
    Omit<
      FarmTaskRow,
      "id" | "guildId" | "createdBy" | "createdAt" | "updatedAt" | "lastFiredAt" | "fireCount"
    >
  >,
): FarmTaskRow | null {
  const assignments = ["updated_at = @updatedAt"];
  const params: Record<string, unknown> = { id, updatedAt: Date.now() };

  for (const [key, value] of Object.entries(patch)) {
    const column = FARM_TASK_COLUMNS[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    params[key] = Array.isArray(value) ? JSON.stringify(value) : value;
  }

  getDatabase()
    .prepare(`UPDATE farm_tasks SET ${assignments.join(", ")} WHERE id = @id`)
    .run(params);

  return getFarmTask(id);
}

/**
 * Applies one patch to every job in a guild.
 *
 * One statement rather than a loop over `updateFarmTask`, so a bulk change is
 * all or nothing: forty jobs half-switched because something threw partway
 * down the list is a catalogue nobody can reason about. Returns how many rows
 * it touched — matched, not necessarily changed, since SQLite counts a row
 * written with the value it already had.
 */
export function updateFarmTasksForGuild(
  guildId: string,
  patch: Partial<
    Omit<
      FarmTaskRow,
      "id" | "guildId" | "createdBy" | "createdAt" | "updatedAt" | "lastFiredAt" | "fireCount"
    >
  >,
): number {
  const assignments = ["updated_at = @updatedAt"];
  const params: Record<string, unknown> = {
    guildId,
    updatedAt: Date.now(),
  };

  for (const [key, value] of Object.entries(patch)) {
    const column = FARM_TASK_COLUMNS[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    params[key] = Array.isArray(value) ? JSON.stringify(value) : value;
  }

  const result = getDatabase()
    .prepare(
      `UPDATE farm_tasks SET ${assignments.join(", ")} WHERE guild_id = @guildId`,
    )
    .run(params);

  return result.changes;
}

export function deleteFarmTask(id: number): void {
  getDatabase().prepare("DELETE FROM farm_tasks WHERE id = ?").run(id);
}

/**
 * Records that a task was raised.
 *
 * The run row and the counters on the task go in together, so a crash between
 * the two can't leave a task that looks unfired but has already been posted.
 */
export function recordFarmTaskRun(input: {
  taskId: number;
  guildId: string;
  channelId: string | null;
  messageId: string | null;
  reason: string;
  assignedTo: string | null;
}): FarmTaskRunRow {
  const db = getDatabase();
  const now = Date.now();

  const insert = db.transaction((): number => {
    const result = db
      .prepare(
        `INSERT INTO farm_task_runs
           (task_id, guild_id, channel_id, message_id, reason, assigned_to, posted_at)
         VALUES (@taskId, @guildId, @channelId, @messageId, @reason, @assignedTo, @postedAt)`,
      )
      .run({ ...input, postedAt: now });

    db.prepare(
      `UPDATE farm_tasks
       SET last_fired_at = ?, fire_count = fire_count + 1, updated_at = ?
       WHERE id = ?`,
    ).run(now, now, input.taskId);

    return Number(result.lastInsertRowid);
  });

  return getFarmTaskRun(insert())!;
}

export function getFarmTaskRun(id: number): FarmTaskRunRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM farm_task_runs WHERE id = ?")
    .get(id) as FarmTaskRunDbRow | undefined;
  return row ? toFarmTaskRun(row) : null;
}

export function getFarmTaskRuns(guildId: string, limit = 50): FarmTaskRunRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM farm_task_runs WHERE guild_id = ?
       ORDER BY posted_at DESC LIMIT ?`,
    )
    .all(guildId, limit) as FarmTaskRunDbRow[];
  return rows.map(toFarmTaskRun);
}

/**
 * Jobs still on the board: posted, not finished, and with a message to edit.
 *
 * Oldest first, so a backfill walks them in the order they were raised and a
 * reader watching the channel sees the oldest tidied first.
 */
export function getLiveFarmTaskRuns(guildId: string): FarmTaskRunRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM farm_task_runs
        WHERE guild_id = ? AND done_at IS NULL AND cleared_at IS NULL
          AND message_id IS NOT NULL AND channel_id IS NOT NULL
        ORDER BY posted_at ASC`,
    )
    .all(guildId) as FarmTaskRunDbRow[];
  return rows.map(toFarmTaskRun);
}

export function updateFarmTaskRun(
  id: number,
  patch: Partial<
    Pick<FarmTaskRunRow, "messageId" | "claimedBy" | "claimedAt" | "doneAt">
  >,
): FarmTaskRunRow | null {
  const columns: Record<string, string> = {
    messageId: "message_id",
    claimedBy: "claimed_by",
    claimedAt: "claimed_at",
    doneAt: "done_at",
  };

  const assignments: string[] = [];
  const params: Record<string, unknown> = { id };

  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    params[key] = value;
  }

  if (assignments.length === 0) return getFarmTaskRun(id);

  getDatabase()
    .prepare(
      `UPDATE farm_task_runs SET ${assignments.join(", ")} WHERE id = @id`,
    )
    .run(params);

  return getFarmTaskRun(id);
}

/**
 * Jobs still on the board that nobody has taken, called out before a moment,
 * oldest first: the ones worth clearing away.
 */
export function getUntakenFarmTaskRuns(guildId: string, postedBefore: number): FarmTaskRunRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM farm_task_runs
        WHERE guild_id = ? AND done_at IS NULL AND cleared_at IS NULL AND claimed_by IS NULL
          AND posted_at < ?
        ORDER BY posted_at ASC`,
    )
    .all(guildId, postedBefore) as FarmTaskRunDbRow[];
  return rows.map(toFarmTaskRun);
}

/**
 * Takes a job off the board, kept on record as cleared. Only if it's still
 * untaken, so somebody picking it up in the same moment keeps it.
 */
export function clearFarmTaskRun(id: number, at: number): boolean {
  return (
    getDatabase()
      .prepare(
        "UPDATE farm_task_runs SET cleared_at = ? WHERE id = ? AND claimed_by IS NULL AND done_at IS NULL AND cleared_at IS NULL",
      )
      .run(at, id).changes > 0
  );
}

/** How many were raised since a moment, for the daily cap. */
export function countFarmTaskRunsSince(
  guildId: string,
  sinceMs: number,
): number {
  const row = getDatabase()
    .prepare(
      // A job somebody picked for themselves isn't a call-out, so it never
      // uses up the day's allowance of posts.
      "SELECT COUNT(*) AS n FROM farm_task_runs WHERE guild_id = ? AND posted_at >= ? AND reason <> 'picked'",
    )
    .get(guildId, sinceMs) as { n: number };
  return row.n;
}

/** When the last one was raised, for the quiet window. */
export function getLastFarmTaskRunAt(guildId: string): number | null {
  const row = getDatabase()
    .prepare("SELECT MAX(posted_at) AS at FROM farm_task_runs WHERE guild_id = ?")
    .get(guildId) as { at: number | null };
  return row.at;
}

/** Categories already in use, for suggesting rather than dictating them. */
export function getFarmTaskCategories(guildId: string): string[] {
  const rows = getDatabase()
    .prepare(
      "SELECT DISTINCT category AS c FROM farm_tasks WHERE guild_id = ? AND category IS NOT NULL AND category != '' ORDER BY category ASC",
    )
    .all(guildId) as { c: string }[];
  return rows.map((row) => row.c);
}

// ---------------------------------------------------------------------------
// The policy library
// ---------------------------------------------------------------------------

interface PolicyDbRow {
  id: number;
  guild_id: string;
  title: string;
  category: string | null;
  summary: string | null;
  body: string;
  state: string;
  created_by: string;
  created_at: number;
  updated_by: string;
  updated_at: number;
  revision: number;
}

function toPolicy(row: PolicyDbRow): PolicyRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    title: row.title,
    category: row.category,
    summary: row.summary,
    body: row.body,
    state: row.state as PolicyState,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
    revision: row.revision,
  };
}

export interface PolicyInput {
  title: string;
  category: string | null;
  summary: string | null;
  body: string;
  state: PolicyState;
}

export function createPolicy(
  input: PolicyInput & { guildId: string; actorId: string },
): PolicyRow {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO policies
         (guild_id, title, category, summary, body, state,
          created_by, created_at, updated_by, updated_at, revision)
       VALUES (@guildId, @title, @category, @summary, @body, @state,
               @actorId, @now, @actorId, @now, 1)`,
    )
    .run({ ...input, now });

  return getPolicy(Number(result.lastInsertRowid))!;
}

/**
 * Saves a change.
 *
 * `revision` only moves when the words did. Filing a finished draft or
 * retiring something spent changes what the policy *is for*, not what it
 * *says*, and bumping the number for those would make "v4" stop meaning a
 * particular wording.
 */
export function updatePolicy(
  id: number,
  input: PolicyInput & { actorId: string },
): PolicyRow | null {
  const current = getPolicy(id);
  if (!current) return null;

  const rewritten =
    current.body !== input.body ||
    current.title !== input.title ||
    current.summary !== input.summary;

  getDatabase()
    .prepare(
      `UPDATE policies
          SET title = @title, category = @category, summary = @summary,
              body = @body, state = @state,
              updated_by = @actorId, updated_at = @now, revision = @revision
        WHERE id = @id`,
    )
    .run({
      ...input,
      id,
      now: Date.now(),
      revision: current.revision + (rewritten ? 1 : 0),
    });

  return getPolicy(id);
}

export function getPolicy(id: number): PolicyRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM policies WHERE id = ?")
    .get(id) as PolicyDbRow | undefined;
  return row ? toPolicy(row) : null;
}

/**
 * Every policy in the library, by section.
 *
 * Section first, then in force before drafts before retired, then by title.
 * That order is here rather than in the caller so the shelf, the index and
 * anything added later cannot disagree about it.
 *
 * Section first matters: sorting by state first splits a section in two — half
 * of "Money" above the drafts and half below — and the reader is left with the
 * same heading twice and no way to tell why.
 */
export function getPolicies(guildId: string): PolicyRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM policies
        WHERE guild_id = ?
        ORDER BY category IS NULL, category COLLATE NOCASE,
                 CASE state
                   WHEN 'published' THEN 0
                   WHEN 'draft'     THEN 1
                   ELSE 2
                 END,
                 title COLLATE NOCASE`,
    )
    .all(guildId) as PolicyDbRow[];
  return rows.map(toPolicy);
}

/** The categories already in use, to suggest rather than to constrain. */
export function getPolicyCategories(guildId: string): string[] {
  const rows = getDatabase()
    .prepare(
      `SELECT DISTINCT category FROM policies
        WHERE guild_id = ? AND category IS NOT NULL AND category <> ''
        ORDER BY category COLLATE NOCASE`,
    )
    .all(guildId) as { category: string }[];
  return rows.map((row) => row.category);
}

export function deletePolicy(id: number): void {
  getDatabase().prepare("DELETE FROM policies WHERE id = ?").run(id);
}

// ---------------------------------------------------------------------------
// Leave requests
// ---------------------------------------------------------------------------

interface LeaveDbRow {
  id: number;
  guild_id: string;
  application_id: number;
  user_id: string;
  kind: string;
  ic_reason: string;
  ooc_reason: string;
  state: string;
  requested_at: number;
  started_at: number | null;
  ended_at: number | null;
  decided_by: string | null;
  decided_at: number | null;
  decision_note: string | null;
}

function toLeave(row: LeaveDbRow): LeaveRequestRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    applicationId: row.application_id,
    userId: row.user_id,
    kind: row.kind as LeaveKind,
    icReason: row.ic_reason,
    oocReason: row.ooc_reason,
    state: row.state as LeaveState,
    requestedAt: row.requested_at,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at,
    decisionNote: row.decision_note,
  };
}

export function createLeaveRequest(input: {
  guildId: string;
  applicationId: number;
  userId: string;
  kind: LeaveKind;
  icReason: string;
  oocReason: string;
  state: LeaveState;
}): LeaveRequestRow {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO leave_requests
         (guild_id, application_id, user_id, kind, ic_reason, ooc_reason,
          state, requested_at, started_at)
       VALUES (@guildId, @applicationId, @userId, @kind, @icReason, @oocReason,
               @state, @now, @startedAt)`,
    )
    // Something auto-approved starts the moment it is filed; something waiting
    // on a person has not started, and must not read as though it had.
    .run({ ...input, now, startedAt: input.state === "active" ? now : null });

  return getLeaveRequest(Number(result.lastInsertRowid))!;
}

export function getLeaveRequest(id: number): LeaveRequestRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM leave_requests WHERE id = ?")
    .get(id) as LeaveDbRow | undefined;
  return row ? toLeave(row) : null;
}

export function updateLeaveRequest(
  id: number,
  patch: Partial<
    Pick<
      LeaveRequestRow,
      "state" | "startedAt" | "endedAt" | "decidedBy" | "decidedAt" | "decisionNote"
    >
  >,
): LeaveRequestRow | null {
  const columns: Record<string, string> = {
    state: "state",
    startedAt: "started_at",
    endedAt: "ended_at",
    decidedBy: "decided_by",
    decidedAt: "decided_at",
    decisionNote: "decision_note",
  };

  const assignments: string[] = [];
  const params: Record<string, unknown> = { id };

  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column) continue;
    assignments.push(`${column} = @${key}`);
    params[key] = value;
  }

  if (assignments.length === 0) return getLeaveRequest(id);

  getDatabase()
    .prepare(`UPDATE leave_requests SET ${assignments.join(", ")} WHERE id = @id`)
    .run(params);

  return getLeaveRequest(id);
}

/** Every request on one personnel record, most recent first. */
export function getLeaveRequests(applicationId: number): LeaveRequestRow[] {
  const rows = getDatabase()
    .prepare(
      "SELECT * FROM leave_requests WHERE application_id = ? ORDER BY requested_at DESC",
    )
    .all(applicationId) as LeaveDbRow[];
  return rows.map(toLeave);
}

/**
 * The one that is running or waiting, if there is one.
 *
 * At most one of either matters at a time — a member cannot be twice away —
 * and the ops refuse a second while one is open, so this returns the newest
 * rather than trying to describe an overlap that should not exist.
 */
export function getOpenLeaveRequest(
  applicationId: number,
): LeaveRequestRow | null {
  const row = getDatabase()
    .prepare(
      `SELECT * FROM leave_requests
        WHERE application_id = ? AND state IN ('pending', 'active')
        ORDER BY requested_at DESC LIMIT 1`,
    )
    .get(applicationId) as LeaveDbRow | undefined;
  return row ? toLeave(row) : null;
}

/** The most recent one that has finished, for the back-to-back check. */
export function getLastEndedLeave(
  applicationId: number,
): LeaveRequestRow | null {
  const row = getDatabase()
    .prepare(
      `SELECT * FROM leave_requests
        WHERE application_id = ? AND state = 'ended'
        ORDER BY COALESCE(ended_at, requested_at) DESC LIMIT 1`,
    )
    .get(applicationId) as LeaveDbRow | undefined;
  return row ? toLeave(row) : null;
}

/** Everything waiting on somebody, across the server. Oldest first. */
export function getPendingLeaveRequests(guildId: string): LeaveRequestRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM leave_requests
        WHERE guild_id = ? AND state = 'pending'
        ORDER BY requested_at ASC`,
    )
    .all(guildId) as LeaveDbRow[];
  return rows.map(toLeave);
}

/** Everything currently running, for the staff overview. */
export function getActiveLeaves(guildId: string): LeaveRequestRow[] {
  const rows = getDatabase()
    .prepare(
      `SELECT * FROM leave_requests
        WHERE guild_id = ? AND state = 'active'
        ORDER BY COALESCE(started_at, requested_at) ASC`,
    )
    .all(guildId) as LeaveDbRow[];
  return rows.map(toLeave);
}
