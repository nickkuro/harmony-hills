import { exemptPositions, hireablePostings, paidPositions, volunteerPositions, positionNames, positionRank, positionsOf } from "../positions.js";
import * as positionOps from "../ops/positions.js";
import * as positionProfiles from "../db/positionProfileStore.js";
import { savePositionWords } from "../ops/positionProfiles.js";
import * as changelogOps from "../ops/changelog.js";
import * as partnerOps from "../ops/partners.js";
import * as partnerStore from "../db/partnerStore.js";
import { CataloguePage, OrderDetail, OrdersPage, PartnersPage } from "./routes/orders.js";
import { ShopCataloguePage, ShopOrderDetail, ShopOrdersPage } from "./routes/shop.js";
import { RequestDetail, RequestsPage } from "./routes/inquiries.js";
import * as inquiryStore from "../db/inquiryStore.js";
import * as inquiryOps from "../ops/inquiries.js";
import * as shopStore from "../db/shopStore.js";
import * as shopOps from "../ops/shop.js";
import * as changelogStore from "../db/changelogStore.js";
import { seedReleases } from "../changelog.js";
import { ChangelogPage } from "./routes/changelog.js";
import { PositionsPage, type PositionHolder } from "./routes/positions.js";
import { createHash } from "node:crypto";
import type { Server } from "node:http";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { bodyLimit } from "hono/body-limit";
import type { Context, Next } from "hono";
import type { Child } from "hono/jsx";
import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { env, type WebSettings } from "../config.js";
import { logAction } from "../audit.js";
import { accessName, type Access, type Feature } from "../permissions.js";
import { STYLESHEET } from "./styles.js";
import { SCRIPT } from "./scripts.js";
import { LOGO_SVG } from "./logo.js";
import type { MentionNames } from "./markdown.js";
import {
  checkCsrf,
  consumeActionToken,
  field,
  fields,
  forgetActionTokens,
  type FormBody,
  issueActionToken,
  setFlash,
  takeFlash,
} from "./forms.js";
import { CANNED_REPLIES } from "../cannedReplies.js";
import { HELP_TOPICS, buildHelpEmbed } from "../commands/help.js";
import { DocsPage } from "./routes/docs.js";
import { choicesFor, type Choice } from "./guildChoices.js";
import { namesFor, type MemberNames } from "./memberNames.js";
import { TimePage } from "./routes/time.js";
import { AccountPage, type AccountField } from "./routes/account.js";
import { getQuestion, optionsForQuestion } from "../questions.js";
import {
  RosterBoard,
  type RosterMember,
  type RosterRank,
  type RosterShow,
} from "./routes/roster.js";
import { renderDiscordMarkdown } from "./markdown.js";
import * as drafts from "./drafts.js";
import { backfillCharacters, linkForRecord, recordName, signingName } from "../characters.js";
import * as recordsDesk from "../recordsDesk.js";
import * as deskStore from "../db/recordsDeskStore.js";
import { NoticeForm, NoticeView, RecordsDeskList } from "./routes/recordsDesk.js";
import { sweepDonations } from "../donations.js";
import { renameForCharacter } from "../acceptance.js";
import { trackLabel } from "../tracks.js";
import { featureFor } from "../shifts.js";
import { characterName } from "../commands/character.js";
import {
  assignHandler,
  clearInterview,
  deleteApplication,
  generateBackgroundCheck,
  holdApplication,
  sendReply,
  setClaim,
  setInterview,
  setStatus,
} from "../ops/applications.js";
import { fail, type OpResult } from "../ops/types.js";
import * as personnelOps from "../ops/personnel.js";
import * as bulkOps from "../ops/bulk.js";
import * as farmBulkOps from "../ops/farmBulk.js";
import { registerPublicSite } from "../public/site.js";
import { PUBLIC_COOKIE, endPublicSession, openPublicSession, safeNext } from "../public/session.js";
import * as publicStore from "../db/publicStore.js";
import { parseDate, startOfDate } from "../dates.js";
import * as disciplineOps from "../ops/discipline.js";
import * as employmentOps from "../ops/employment.js";
import { daysRunning } from "../leaves.js";
import {
  Bare,
  Columns,
  Layout,
  ReadOnly,
  type CharacterMenu,
  type TimeMenu,
  type NavCounts,
  type Theme,
} from "./layout.js";
import {
  IDLE_MS,
  OAUTH_COOKIE,
  SESSION_COOKIE,
  authorizeUrl,
  featuresForUser,
  forget,
  identifyFromCode,
  newToken,
  redirectUri,
  resolveViewer,
  safeEqual,
  safeReturnTo,
  DASHBOARD_HOME,
  type Viewer,
} from "./auth.js";
import {
  GTAW_COOKIE,
  SIGNED_OUT_COOKIE,
  decodeHandshake,
  encodeHandshake,
  rememberPendingLink,
  takePendingLink,
  gtawAuthorizeUrl,
  identifyFromGtawCode,
  type GtawIdentity,
} from "./gtaw.js";
import {
  ApplicationDetail,
  ApplicationList,
  BackgroundCheckOutput,
  DeleteApplication,
  type ManageProps,
  type ApplicationFilters,
  type ApplicationListRow,
} from "./routes/applications.js";
import {
  AddToRoster,
  BulkPreview,
  LeaveHistory,
  ManagePersonnel,
  ProbationPanel,
  PersonnelRecord,
  Roster,
  displayName,
} from "./routes/personnel.js";
import {
  DeleteDiscipline,
  DeleteIncident,
  DisciplineList,
  IncidentDetail,
  IncidentList,
  ManageIncident,
  ManageOccasion,
  ManageSchedule,
  type AudienceChoices,
  ScheduleDetail,
  ScheduleList,
} from "./routes/operations.js";
import { NoEmployment, YourEmployment } from "./routes/employment.js";
import { handlerChoices } from "../handlers.js";
import * as newsStore from "../db/newsStore.js";
import * as siteStore from "../db/siteStore.js";
import * as newsOps from "../ops/news.js";
import { ArticleForm, NewsList } from "./routes/news.js";
import * as fb from "../facebrowser.js";
import * as fbOps from "../ops/facebrowser.js";
import { sniffDocument } from "../documents.js";
import { ChoosePage, NotSetUp, PagePicker, PostPage, SocialPage, type ChosenPage } from "./routes/facebrowser.js";
import * as reimbursementStore from "../db/reimbursementStore.js";
import { decideReimbursement, payReimbursement, requestReimbursement } from "../ops/reimbursements.js";
import { ReimbursementDetail, ReimbursementsPage } from "./routes/reimbursements.js";
import * as checkStore from "../db/backgroundCheckStore.js";
import { removeBackgroundCheck, uploadBackgroundCheck } from "../ops/backgroundChecks.js";
import { BackgroundChecks } from "./routes/backgroundChecks.js";
import * as payLinkStore from "../db/payLinkStore.js";
import * as payLinkOps from "../ops/payLinks.js";
import { EventPayLinks, PayLinkDetail, PayLinksPage } from "./routes/payLinks.js";
import * as timePreferences from "../db/timePreferenceStore.js";
import * as registrationStore from "../db/registrationStore.js";
import * as registrationOps from "../ops/registrations.js";
import * as registrationForms from "../db/registrationFormStore.js";
import * as refundStore from "../db/refundStore.js";
import * as refundOps from "../ops/refunds.js";
import { RefundsPage } from "./routes/refunds.js";
import * as caseNoteStore from "../db/caseNoteStore.js";
import { addCaseNote, deleteCaseNote } from "../ops/caseNotes.js";
import { EventWrapUp, WrapUpLink } from "./routes/eventWrapUp.js";
import { MoneyReportPage } from "./routes/moneyReport.js";
import { buildMonthReport, monthCsv, monthOf, nextMonth, parseMonth, previousMonth, type MonthBounds } from "../moneyReport.js";
import { buildWrapUp } from "../eventWrapUp.js";
import { SearchPage, matches, searchWords, snippetOf, type SearchGroup, type SearchHit } from "./routes/search.js";
import type { IconName } from "./icons.js";
import { AccessPage, type AccessPerson, type AccessSection, type PersonAccess } from "./routes/access.js";
import {
  FEATURES as ACCESS_FEATURES,
  FEATURE_META as ACCESS_FEATURE_META,
  PERMISSION_META as ACCESS_PERMISSIONS,
  permissionsForPosition,
} from "../permissions.js";
import { positionHas } from "../positions.js";
import { POWERS, POWER_META } from "../types.js";
import * as registrationFormOps from "../ops/registrationForms.js";
import * as judging from "../ops/registrationJudging.js";
import * as registrationExport from "../registrationExport.js";
import { parseQuestion, TEMPLATES, TEMPLATE_KEYS, type TemplateKey } from "../registrationQuestions.js";
import { JudgingPanel, QuestionsEditor } from "./routes/registrationForm.js";
import {
  EventRegistrations,
  NEW_FORM as NEW_REGISTRATION,
  ParticipantsPage,
  RegistrationDetail,
  RegistrationsPage,
} from "./routes/registrations.js";
import { readBlocks as readSiteBlocks } from "../public/blocks.js";
import { HiringBlocksPage, HiringPanel, HiringWarning } from "./routes/hiringBlocks.js";
import * as hiringBlocks from "../ops/hiringBlocks.js";
import { listBlocks } from "../db/hiringBlockStore.js";
import * as scheduleOps from "../ops/schedule.js";
import { applyIncidentStatus, deleteIncident } from "../ops/incidents.js";
import {
  DonationList,
  DraftRun,
  PayRunPreview,
  RatesPage,
  RunDetail,
  RunList,
  SendForm,
  SendPreview,
  SettleRun,
} from "./routes/money.js";
import { getBalance, isFleecaConfigured } from "../fleeca.js";
import { SettingsLayout, SettingsSection } from "./routes/settings.js";
import { SECTIONS } from "./configFields.js";
import { AGENCY_PERIODS, AgenciesPage, AgencySetupPage } from "./routes/agencies.js";
import * as closureOps from "../closures.js";
import * as closureStore from "../db/closureStore.js";
import type { Closure } from "../db/closureStore.js";
import { ClosuresPage } from "./routes/closures.js";
import * as farmPay from "../ops/farmPay.js";
import * as farmProofs from "../db/farmProofStore.js";
import { ProofQueue, type ProofCard } from "./routes/farmProofs.js";
import { FarmSheet, type SheetFill } from "./routes/farmSheet.js";
import { trackIsPaid } from "../tracks.js";
import * as mailOps from "../mail.js";
import * as mailStore from "../db/mailStore.js";
import { MailPage, MailSetup, MailboxOptions, NoMailbox, type MailPlace, type MailSide } from "./routes/mail.js";
import * as agencyMembers from "../db/agencyMemberStore.js";
import * as agencyOps from "../ops/agencyMembers.js";
import { findSection, parseValue, type Section } from "./configFields.js";
import {
  JobActions,
  JobDetail,
  JobForm,
  JobList,
  JobRunList,
} from "./routes/farm.js";
import * as farmOps from "../ops/farmTasks.js";
import {
  PolicyActions,
  PolicyEditor,
  PolicyLibrary,
} from "./routes/policies.js";
import * as policyOps from "../ops/policies.js";
import { agencyNames } from "../agencies.js";
import {
  refreshPanelIfAffected,
} from "../panelManager.js";
import * as treasuryOps from "../ops/treasury.js";
import * as budgetOps from "../ops/budget.js";
import * as recordingOps from "../ops/recordings.js";
import {
  ActivityCheckPreview,
  ActivityPage,
  ActivitySummary,
  ArchivePage,
} from "./routes/activity.js";
import * as activityChecks from "../ops/activityChecks.js";
import {
  activityFor,
  buildActivity,
  filterActivity,
  positionsHeld,
  readWindow,
  type PersonActivity,
} from "../activity.js";
import { InterviewRecordings, RecordingForm } from "./routes/recordings.js";
import { buildPayrollRun, buildStoredRunCsv, formatMoney } from "../treasury.js";
import { buildBudget, recentPeriods } from "../budget.js";
import { BudgetPage } from "./routes/budget.js";
import { currentPeriod, periodKeyFor, resolvePeriod } from "../periods.js";
import {
  AuditLog,
  BoardOnly,
  DonationReturn,
  Forbidden,
  LoginPage,
  NoAccess,
  NotFound,
  Overview,
  ServerError,
  StaleForm,
  type OverviewTile,
  type QueueRow,
  type QuickAction,
} from "./routes/overview.js";
import {
  EMPLOYMENT_STATUSES,
  STATUS_META,
  type PayrollRunRow,
  type Status,
  EMPLOYMENT_STATUS_META,
  EMPTY_POSITION_PAY,
  EMPTY_OOC_INFO,
  PROBATION_MEASURE_META,
  SHIFT_KIND_META,
  SHIFT_KINDS,
  isDisciplinaryType,
  isEmploymentStatus,
  isStandingGroup,
  standingGroup,
  type StandingGroup,
  isStatus,
  isAttendanceStatus,
  isIncidentOutcome,
  isIncidentStatus,
  isPolicyState,
  INCIDENT_META,
  LEAVE_KIND_META,
  isTrack,
  type ApplicationRow,
  type GtawCharacterRef,
  type EmploymentStatus,
  type FarmTaskRow,
  type PolicyRow,
  type PositionPay,
  type ProbationMeasure,
  type ShiftKind,
  type ShiftRow,
} from "../types.js";
import { PROBATION_TARGET_MAX, probationProgress } from "../probation.js";

/**
 * The staff dashboard.
 *
 * Runs inside the bot process rather than beside it, because every permission
 * decision needs a live `GuildMember` and (from phase two) every write needs the
 * Discord client. Only started once the gateway is ready, so a listening socket
 * genuinely means a working bot.
 */

type Vars = { viewer: Viewer };

/**
 * What a page body may be.
 *
 * Components are called directly rather than through JSX so this file can stay
 * `.ts`, and a component returns a wider type than `Child` admits. The single
 * cast at the point of use is the price of that.
 */
type Renderable = ReturnType<typeof NotFound> | Child;

/**
 * One hash over every served asset, so any of them changing busts all the URLs.
 *
 * Simpler than a hash each, and the cost of re-fetching an unchanged file on
 * deploy is nothing next to serving a stale one.
 */
const CSS_VERSION = createHash("sha256")
  .update(STYLESHEET)
  .update(SCRIPT)
  .update(LOGO_SVG)
  .digest("hex")
  .slice(0, 8);

/** Remembers a chosen theme. Not sensitive, and readable by the layout. */
const THEME_COOKIE = "sh_theme";

/** At most one callback-triggered donation sweep this often. */
const CALLBACK_DEBOUNCE_MS = 10_000;

let lastCallbackSweep = 0;

/**
 * The theme this reader has asked for, or `null` for "follow the OS".
 *
 * Read from a cookie and stamped on the root element as the page is rendered.
 * Doing it server-side is what stops the wrong theme flashing up first, and it
 * keeps the switch working with scripting off.
 */
function themeFrom(c: Context): Theme {
  const raw = getCookie(c, THEME_COOKIE);
  return raw === "light" || raw === "dark" ? raw : null;
}

/**
 * Writes the session cookie, at sign-in and on every request after it.
 *
 * Re-written each time on purpose. The idle window is meant to be a window of
 * *inactivity* — the middleware refreshes `last_seen_at` on every request to
 * keep it open — but a cookie written once at sign-in expires a fixed day
 * later however hard it is being used, which quietly signed people out
 * mid-shift and made `WEB_SESSION_HOURS` mean nothing beyond the first day.
 *
 * Never outlives the row behind it: at the far end of the absolute expiry the
 * remaining life is what is left of it, not another full idle window.
 */
function setSessionCookie(
  c: Context,
  session: { id: string; expiresAt: number },
  web: WebSettings,
): void {
  const remaining = Math.min(IDLE_MS, session.expiresAt - Date.now());
  if (remaining <= 0) return;

  setCookie(c, SESSION_COOKIE, session.id, {
    httpOnly: true,
    secure: web.publicUrl.startsWith("https://"),
    // Lax, not Strict: staff arrive by clicking a link posted in Discord, and
    // Strict would drop the cookie on that navigation and look like a bug.
    sameSite: "Lax",
    path: "/",
    maxAge: Math.floor(remaining / 1000),
  });
}

/**
 * Reads a request's body to the end and throws it away, up to a point.
 *
 * For answering an upload that won't be used without dropping the connection
 * while a reverse proxy is still sending it.
 */
async function drainBody(request: Request, limit: number): Promise<void> {
  const reader = request.body?.getReader();
  if (!reader) return;
  let read = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      read += value.byteLength;
      if (read > limit) {
        await reader.cancel();
        return;
      }
    }
  } catch {
    // The client went away; there is nobody to answer.
  }
}

/** Back to the editor page an upload came from, or the photo library. */
function uploadReturn(c: Context): string {
  const referer = c.req.header("referer") ?? "";
  try {
    const url = new URL(referer);
    if (url.pathname.startsWith("/site/")) return url.pathname + url.search;
  } catch {
    // No usable referer.
  }
  return "/site/images";
}

/** Rendered pages carry personal data and must not be stored anywhere. */
function secureHeaders(c: Context): void {
  c.header("Cache-Control", "no-store, max-age=0");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
}

export interface WebServerHandle {
  /** Resolves once the socket is listening. */
  start: () => Promise<void>;
  /** Stops accepting, drains in-flight requests, then resolves. */
  stop: () => Promise<void>;
}

export function createWebServer(
  client: Client,
  web: WebSettings,
): WebServerHandle {
  const app = new Hono<{ Variables: Vars }>();
  const organisation = () => store.getConfig(web.guildId).organisationName;

  async function page(c: Context, node: unknown): Promise<Response> {
    secureHeaders(c);
    const html = await Promise.resolve(String(node));
    return c.html(`<!doctype html>${html}`);
  }

  /**
   * Whether to nag this reader about connecting a GTA:W account.
   *
   * Only where GTA:W sign-in is actually on, and only for somebody who has not
   * connected one. They got in either through a link they already have, or
   * through the Discord fallback, and it is the second group this is for.
   */
  function needsGtawLink(viewer: Viewer): { csrf: string } | null {
    if (!env.gtaw) return null;
    if (store.getGtawLinkByUserId(web.guildId, viewer.session.userId)) return null;
    return { csrf: viewer.session.csrfToken };
  }

  /**
   * Whose time preference applies: the character being acted as, or the one
   * the personnel file belongs to, or the Discord account where there's
   * neither.
   */
  function timeOwnerOf(viewer: Viewer): string {
    const characterId =
      store.getGtawLinkByUserId(web.guildId, viewer.session.userId)?.activeCharacterId ??
      viewer.record()?.gtawCharacterId ??
      null;
    return timePreferences.timeOwner({ characterId, userId: viewer.session.userId });
  }

  /** How times read for this viewer, for the top bar's menu and the page. */
  function timeMenu(viewer: Viewer): TimeMenu {
    return {
      ...timePreferences.getTimePreference(web.guildId, timeOwnerOf(viewer)),
      csrf: viewer.session.csrfToken,
    };
  }

  /**
   * The character chip in the top bar.
   *
   * Same list the account page uses, so the two cannot offer different sets,
   * and null below two because a menu with one entry is a menu that only ever
   * tells you what you already knew.
   */
  function characterMenu(viewer: Viewer): CharacterMenu | null {
    const choices = characterChoices(viewer, 2);
    if (!choices) return null;

    return {
      options: choices.options,
      activeId: choices.activeId,
      csrf: viewer.session.csrfToken,
      token: choices.token,
    };
  }

  const shell = (
    c: Context,
    title: string,
    body: Renderable,
    options?: { wide?: boolean },
  ): Promise<Response> =>
    page(
      c,
      Layout({
        title,
        organisation: organisation(),
        viewer: c.get("viewer") as Viewer,
        path: new URL(c.req.url).pathname,
        cssVersion: CSS_VERSION,
        theme: themeFrom(c),
        flash: takeFlash(c),
        // A note can name somebody — a status change, a shift handed over — and
        // the raw ID would be the one unreadable thing in the banner.
        mentions: mentionNames(),
        counts: navCounts(c.get("viewer") as Viewer),
        wide: options?.wide,
        connectGtaw: needsGtawLink(c.get("viewer") as Viewer),
        characters: characterMenu(c.get("viewer") as Viewer),
        times: timeMenu(c.get("viewer") as Viewer),
        children: body as Child,
      }),
    );

  /**
   * What is waiting on somebody, for the badges on the rail.
   *
   * Counted per request rather than cached: they are three indexed counts on a
   * local SQLite file, and a badge that is a minute stale is a badge that says
   * "nothing to do" to somebody who has something to do.
   *
   * Only what the reader may act on. Badging applications at a Farmhand who
   * cannot open them would be pointing at a locked door.
   */
  function navCounts(viewer: Viewer): NavCounts {
    return {
      applications: viewer.can("applications") ? awaitingDecision() : 0,
      incidents: viewer.can("incidents") ? openIncidents().length : 0,
      leaves: viewer.can("personnel")
        ? store.getPendingLeaveRequests(web.guildId).length
        : 0,
      // Open orders, and requests nobody has answered yet.
      orders: viewer.can("orders") ? partnerStore.countOpenOrders(web.guildId) + inquiryStore.countNewInquiries(web.guildId) : 0,
      shop: viewer.can("orders") ? shopStore.countNewShopOrders(web.guildId) : 0,
      registrations: viewer.can("events") ? registrationStore.countWaitingApproval(web.guildId) : 0,
      reimbursements:
        viewer.can("treasury.manage") || viewer.can("treasury.pay") ? reimbursementStore.countOpen(web.guildId) : 0,
      proofs: viewer.can("farmtasks.manage") ? farmProofs.countPendingProofs(web.guildId) : 0,
      refunds: viewer.can("treasury.pay") ? refundStore.countOwed(web.guildId) : 0,
      mail: mailStore.unreadInboxes(mailOps.mailboxesFor(web.guildId, mailReader(viewer)).map((box) => box.id)),
    };
  }

  /** Applications nobody has decided yet. */
  function awaitingDecision(): number {
    const counts = store.countByStatus(web.guildId);
    return UNDECIDED.reduce(
      (total, status) => total + (counts.get(status) ?? 0),
      0,
    );
  }

  /** Incident reports still open. */
  function openIncidents() {
    return store
      .getIncidents(web.guildId, undefined, 200)
      .filter((incident) => !INCIDENT_META[incident.status].closed);
  }

  /** Statuses that mean nobody has decided yet. Read by the badge and the tile. */
  const UNDECIDED: Status[] = ["pending", "under_review", "interview", "on_hold"];

  const bare = (c: Context, title: string, body: Renderable): Promise<Response> =>
    page(
      c,
      Bare({
        title,
        organisation: organisation(),
        cssVersion: CSS_VERSION,
        theme: themeFrom(c),
        children: body as Child,
      }),
    );

  // -------------------------------------------------------------------------
  // Unauthenticated
  // -------------------------------------------------------------------------

  /*
   * A ceiling on what a request may carry.
   *
   * Nothing on the dashboard takes an upload — every form is text, and the
   * longest field is a letter to an applicant — so a request measured in
   * megabytes is either a mistake or somebody seeing what happens. The body is
   * read into memory to be parsed, so the answer should not be "as much as you
   * like": refuse it at the door instead, before it is buffered.
   */
  const limitBody = bodyLimit({
    maxSize: 256 * 1024,
    onError: (c) => c.text("That was too big to accept.", 413),
  });

  /*
   * A photo's 10 MB, with room for the form around it.
   *
   * Too big is answered only once the upload has been read to the end. The
   * site sits behind a reverse proxy, which streams the body on to us; answer
   * part-way and the connection closes under it while it is still sending,
   * and the proxy shows its own 502 instead of the reason. Reading what's
   * left and throwing it away costs a little time and lets the editor say
   * what actually went wrong. Past a point it isn't worth reading, and the
   * connection is let go.
   */
  const UPLOAD_DRAIN_LIMIT = 200 * 1024 * 1024;
  const limitUpload = bodyLimit({
    maxSize: 10 * 1024 * 1024 + 64 * 1024,
    onError: async (c) => {
      const declared = Number(c.req.header("content-length") ?? 0);
      if (!declared || declared <= UPLOAD_DRAIN_LIMIT) await drainBody(c.req.raw, UPLOAD_DRAIN_LIMIT);
      setFlash(c, web, {
        tone: "bad",
        lines: ["That photo is over 10 MB, so it wasn't uploaded. Save it smaller, as a JPEG or WebP, and try again."],
      });
      return c.redirect(uploadReturn(c));
    },
  });

  /*
   * A finished background check: up to ten files of 10 MB, but 25 MB in one
   * go, refused as the photos are, once the body has been read to the end.
   */
  const limitCheckUpload = bodyLimit({
    maxSize: 25 * 1024 * 1024 + 64 * 1024,
    onError: async (c) => {
      const declared = Number(c.req.header("content-length") ?? 0);
      if (!declared || declared <= UPLOAD_DRAIN_LIMIT) await drainBody(c.req.raw, UPLOAD_DRAIN_LIMIT);
      setFlash(c, web, {
        tone: "bad",
        lines: ["That was over 25 MB altogether, so nothing was uploaded. Upload the files a few at a time, or save them smaller."],
      });
      const id = /^\/applications\/(\d+)\//.exec(new URL(c.req.url).pathname)?.[1];
      return c.redirect(id ? `/applications/${id}#background-check` : "/applications");
    },
  });

  /* Proof of a farm job: up to four screenshots of 4 MB, refused as the photos are. */
  const limitProofUpload = bodyLimit({
    maxSize: 16 * 1024 * 1024 + 64 * 1024,
    onError: async (c) => {
      const declared = Number(c.req.header("content-length") ?? 0);
      if (!declared || declared <= UPLOAD_DRAIN_LIMIT) await drainBody(c.req.raw, UPLOAD_DRAIN_LIMIT);
      setFlash(c, web, {
        tone: "bad",
        lines: ["Those screenshots were over 16 MB altogether, so nothing was sent. Save them smaller, as JPEG or WebP, and try again."],
      });
      return c.redirect("/employment#farm-jobs");
    },
  });

  /* A post to Facebrowser with its photos: up to 25 MB in one go, as above. */
  const limitSocialUpload = bodyLimit({
    maxSize: 25 * 1024 * 1024 + 64 * 1024,
    onError: async (c) => {
      const declared = Number(c.req.header("content-length") ?? 0);
      if (!declared || declared <= UPLOAD_DRAIN_LIMIT) await drainBody(c.req.raw, UPLOAD_DRAIN_LIMIT);
      setFlash(c, web, {
        tone: "bad",
        lines: ["Those photos were over 25 MB altogether, so nothing was posted. Save them smaller, or post fewer."],
      });
      return c.redirect("/social");
    },
  });

  app.use("*", async (c, next) => {
    /*
     * Fleeca's callback is exempt, because the cap is there to protect what
     * reads a body and this endpoint deliberately reads none: it is treated as
     * a nudge to go and ask Fleeca directly. Refusing one for its size would
     * mean refusing a legitimate callback over a body nobody looks at.
     */
    const path = new URL(c.req.url).pathname;
    if (path === "/fleeca/payments" || path === "/fleeca/redirect") return next();

    // The one upload on the site: photos for the public website, up to 10 MB
    // each. The route checks who is uploading before it reads a byte.
    if (path === "/site/images/upload") return limitUpload(c, next);

    // The other: a finished background check, against its application.
    if (/^\/applications\/\d+\/check-files$/.test(path)) return limitCheckUpload(c, next);

    // Screenshots as proof that a farm job was done.
    if (/^\/employment\/farm\/\d+\/proof$/.test(path)) return limitProofUpload(c, next);

    // An entry to a registration, which may carry pictures for its image questions.
    if (/^\/register\/[a-z0-9-]+(?:\/entries\/\d+\/edit)?$/.test(path)) return limitProofUpload(c, next);

    // And a post to Facebrowser, with its photos.
    if (path === "/social/posts") return limitSocialUpload(c, next);

    return limitBody(c, next);
  });

  app.get("/healthz", (c) => c.text("ok"));

  /*
   * Fleeca's payments callback.
   *
   * **The request body is never read.** This endpoint is public and
   * unauthenticated, and what it ultimately does is mark donations received, so
   * believing anything it is handed would make forging a donation a single
   * POST. Instead the callback is treated as a nudge: it triggers the same
   * `sweepDonations` the timer already runs, which asks Fleeca directly. A
   * forged call therefore costs one wasted API call and achieves nothing else.
   *
   * That also means no signature scheme to implement or get wrong, and no
   * dependency on one: polling continues regardless, so if callbacks silently
   * stop, donations still land within the minute. This only makes them faster.
   *
   * No CSRF check, deliberately. `checkCsrf` is called per route rather than as
   * middleware, so there is nothing to bypass here: a server-to-server POST has
   * neither an Origin we trust nor a session to carry a token.
   */
  /**
   * Nudges the sweep, at most once every ten seconds.
   *
   * Fleeca allows ten requests a minute and a sweep spends one, so a burst of
   * callbacks must not spend the budget the sweeps themselves need. Collapsing
   * them loses nothing: the next sweep reads everything anyway.
   */
  function nudgeSweep(): void {
    const now = Date.now();
    if (now - lastCallbackSweep < CALLBACK_DEBOUNCE_MS) return;
    lastCallbackSweep = now;

    /*
     * Kicked off without being awaited. A reconcile makes a network call to
     * Fleeca and posts to Discord; holding the response open across all that
     * invites a retry storm on top of the work already in flight.
     */
    void sweepDonations(client).catch((error: unknown) => {
      console.error("[fleeca] callback sweep failed", error);
    });
  }

  /**
   * Whether this request is a person's browser rather than Fleeca's server.
   *
   * The callback URL does double duty: Fleeca POSTs its notification to it and
   * *also* sends the payer's browser back to it when they are done. The two
   * want completely different answers — one wants `ok`, the other wants a page
   * that doesn't look like the payment failed — and the only thing separating
   * them is that a browser navigation asks for HTML.
   */
  function looksLikeABrowser(c: Context): boolean {
    return (c.req.header("accept") ?? "").includes("text/html");
  }

  /**
   * What Fleeca appended, by name only.
   *
   * The names are worth knowing — they are how this page could one day say
   * something more precise than "you're back" — and the values are not: they
   * come off a public URL anybody can type, and logging them would put
   * stranger-supplied text in the log for no gain.
   */
  function noteCallbackShape(c: Context): void {
    const keys = [...new URL(c.req.url).searchParams.keys()];
    if (keys.length > 0) {
      console.log(`[fleeca] return carried: ${keys.join(", ")}`);
    }
  }

  const donationReturn = (c: Context): Promise<Response> =>
    bare(c, "Thank you", DonationReturn({ organisation: organisation() }));

  /*
   * Two addresses, one page. `/fleeca/payments` is the one these docs have
   * always given; `/fleeca/redirect` is what a merchant account set up with a
   * separate "redirect URL" naturally points at. A payer sent to either after
   * paying gets the thank-you page rather than a 404.
   */
  for (const path of ["/fleeca/payments", "/fleeca/redirect"]) {
    app.post(path, (c) => {
      /*
       * A person is answered before the flag is consulted.
       *
       * `FLEECA_CALLBACK_ENABLED` governs whether an unauthenticated request may
       * trigger a sweep. It has nothing to say about whether somebody who has
       * just paid should be shown a 404, and the bank redirects them here
       * whatever this bot has switched on — that is a setting on the merchant
       * account, not on us. Some gateways return the payer by POSTing a form
       * rather than redirecting, so that lands here.
       */
      if (looksLikeABrowser(c)) {
        noteCallbackShape(c);
        if (env.fleecaCallback) nudgeSweep();
        return donationReturn(c);
      }

      if (!env.fleecaCallback) return c.notFound();

      nudgeSweep();
      return c.text("ok");
    });

    /**
     * The same address, for the customer coming back from the payment page.
     *
     * This is what was missing, and it was a bad thing to be missing: a customer who
     * had just paid was handed the 404 page, which reads as the payment having
     * failed. It had not — the money moved and the watcher recorded it — so the
     * only casualty was their confidence.
     *
     * Their arrival is also the earliest signal a payment just happened, so it
     * nudges the sweep as well and the staff channel hears about it sooner than
     * the minute the poller would take — where callbacks are switched on. Where
     * they are not, the page is still served: the bank redirects the payer here
     * regardless of what this bot has enabled.
     */
    app.get(path, (c) => {
      noteCallbackShape(c);
      // Nudging is the part the flag governs; the page is a courtesy that holds
      // no data and changes nothing, so it is served either way.
      if (env.fleecaCallback) nudgeSweep();
      return donationReturn(c);
    });
  }

  app.get("/assets/app.css", (c) => {
    // Content-hashed in the URL, so it can be cached hard and for a long time.
    c.header("Content-Type", "text/css; charset=utf-8");
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    return c.body(STYLESHEET);
  });

  // Served rather than inlined: the recommended vhost sets `default-src
  // 'self'`, which blocks an inline script but allows this.
  app.get("/assets/app.js", (c) => {
    c.header("Content-Type", "text/javascript; charset=utf-8");
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    return c.body(SCRIPT);
  });

  // Unauthenticated on purpose: it's on the login page, and a logo is not a
  // secret. `img-src 'self'` in the recommended vhost covers it.
  app.get("/assets/logo.svg", (c) => {
    c.header("Content-Type", "image/svg+xml; charset=utf-8");
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    return c.body(LOGO_SVG);
  });

  /** The short-lived cookie that carries an OAuth handshake across a redirect. */
  function setHandshake(c: Context, name: string, value: string): void {
    setCookie(c, name, value, {
      httpOnly: true,
      secure: web.publicUrl.startsWith("https://"),
      sameSite: "Lax",
      path: "/auth",
      maxAge: 300,
    });
  }

  /**
   * Turns a proven GTA:W identity into the Discord account it belongs to.
   *
   * `pendingUserId` is set only when the browser arrived through a /dashboard
   * link, which is the one way a link is ever created: that command runs inside
   * Discord, where identity is already established, so the website never has to
   * run a Discord OAuth flow of its own. The rules forbid it one; this is how
   * the gap is bridged without it.
   *
   * Both directions are checked before writing. The database would enforce it
   * anyway through the primary key and the unique index, but a caught
   * constraint error cannot explain itself to the person staring at the page.
   */
  /**
   * Settles which personnel files belong to which character, after a link.
   *
   * Runs on every sign-in rather than only the first: characters get added to
   * an account over time, and a file that matched nothing last month may match
   * now. Only unassigned files are touched, so this cannot move a decision
   * somebody has already made.
   *
   * A member with exactly one character is switched to it, because there is
   * nothing to choose and making them choose would be ceremony.
   */
  function settleCharacters(userId: string, identity: GtawIdentity): void {
    const report = backfillCharacters(web.guildId, userId, identity.characters);

    if (report.matched.length > 0) {
      logAction(client, {
        guildId: web.guildId,
        actorId: userId,
        action: "web.gtaw.characters",
        summary: `Matched ${report.matched.length} personnel file(s) to a character`,
        level: "minor",
        details: report.matched.map((match) => ({
          name: characterName(match.character),
          value: `File #${match.record.sequence}`,
        })),
      });
    }

    /*
     * Unmatched files are worth a look rather than a shrug: a typo in a name,
     * a character since renamed, or two people who really are called the same
     * thing. None of those are safe to guess at, so they are reported and left
     * for somebody to settle by hand.
     */
    if (report.unmatched.length > 0) {
      logAction(client, {
        guildId: web.guildId,
        actorId: userId,
        action: "web.gtaw.characters",
        summary: `${report.unmatched.length} personnel file(s) couldn't be matched to a character`,
        level: "important",
        details: report.unmatched.map((miss) => ({
          name: miss.name,
          value: miss.reason,
        })),
      });
    }

    const link = store.getGtawLinkByUserId(web.guildId, userId);
    if (link && link.activeCharacterId === null && link.characters.length === 1) {
      store.setActiveCharacter(web.guildId, userId, link.characters[0].id);
    }
  }

  /**
   * The character switcher, or null when there is nothing to switch between.
   *
   * Hidden for anyone with one character or none: a picker with a single entry
   * is a question that answers itself, and most people will never see this.
   */
  function characterChoices(
    viewer: Viewer,
    minimum: number,
  ): {
    options: { id: number; name: string; detail: string }[];
    activeId: number | null;
    token: string;
  } | null {
    if (!env.gtaw) return null;

    const link = store.getGtawLinkByUserId(web.guildId, viewer.session.userId);
    if (!link) return null;

    const records = store.getPersonnelRecordsForUser(
      web.guildId,
      viewer.session.userId,
    );

    /*
     * Only a character with a file of its own may be acted as.
     *
     * The records are what say somebody works here, so they are what say which
     * of their characters may stand in front of this dashboard. A character
     * with no file has no position, no hours and no standing, and picking it
     * used to fall through to whichever file was newest — which meant choosing
     * a stranger and quietly getting somebody else's employment.
     *
     * Characters GTA:W knows about but we have never taken on are therefore
     * not listed at all, rather than listed and refused. They are not a choice
     * that was declined; they are not a choice.
     */
    const options = link.characters
      .map((character) => ({
        character,
        file: records.find((record) => record.gtawCharacterId === character.id),
      }))
      .filter(
        (entry): entry is { character: GtawCharacterRef; file: ApplicationRow } =>
          entry.file !== undefined,
      )
      .map(({ character, file }) => ({
        id: character.id,
        name: characterName(character),
        detail: file.currentPosition ?? file.track,
      }));

    if (options.length < minimum) return null;

    return {
      activeId: link.activeCharacterId,
      token: issueActionToken(viewer, "character"),
      options,
    };
  }


  function resolveGtawLink(
    identity: GtawIdentity,
    pendingUserId: string | null,
  ): { userId: string } | { error: string } {
    const existing = store.getGtawLinkByGtawId(identity.id);

    if (!pendingUserId) {
      if (!existing || existing.guildId !== web.guildId) {
        return {
          error:
            "That GTA:W account isn't connected to anyone here yet. Run /dashboard in Discord and open the link it gives you.",
        };
      }

      // Refresh the name and characters on every sign-in, so a rename or a new
      // character lands without anybody having to reconnect.
      store.saveGtawLink({
        gtawId: identity.id,
        guildId: existing.guildId,
        userId: existing.userId,
        username: identity.username,
        characters: identity.characters,
      });

      settleCharacters(existing.userId, identity);
      return { userId: existing.userId };
    }

    if (existing && existing.userId !== pendingUserId) {
      return {
        error:
          "That GTA:W account is already connected to a different Discord account. Ask a manager to disconnect it first.",
      };
    }

    const held = store.getGtawLinkByUserId(web.guildId, pendingUserId);
    if (held && held.gtawId !== identity.id) {
      return {
        error:
          "Your Discord account is already connected to a different GTA:W account. Ask a manager to disconnect it first.",
      };
    }

    store.saveGtawLink({
      gtawId: identity.id,
      guildId: web.guildId,
      userId: pendingUserId,
      username: identity.username,
      characters: identity.characters,
    });

    if (!existing) {
      logAction(client, {
        guildId: web.guildId,
        actorId: pendingUserId,
        action: "web.gtaw.link",
        summary: "Connected a GTA:W account to the dashboard",
        level: "important",
        details: [
          { name: "GTA:W account", value: `${identity.username} (${identity.id})` },
          {
            name: "Characters",
            value:
              identity.characters
                .map((entry) => `${entry.firstname} ${entry.lastname}`.trim())
                .join(", ") || "none listed",
          },
        ],
      });
    }

    settleCharacters(pendingUserId, identity);
    return { userId: pendingUserId };
  }

  /**
   * Signs a member in to the dashboard: the session, its cookie, and the line
   * in the audit log. Who may is decided before this is called.
   */
  function openStaffSession(
    c: Context,
    userId: string,
    features: readonly string[],
    hasRecord: boolean,
    viaFallback: boolean,
  ): void {
    const session = store.createWebSession({
      id: newToken(),
      userId,
      guildId: web.guildId,
      csrfToken: newToken(),
      expiresAt: Date.now() + web.sessionHours * 3600_000,
      userAgent: c.req.header("user-agent")?.slice(0, 300) ?? null,
    });

    setSessionCookie(c, session, web);

    /*
     * Important, not minor.
     *
     * It was minor, which meant it was stored but never posted: the default log
     * level only posts `important`, so the audit channel showed no sign that
     * anybody had signed in. A session that can read dates of birth, addresses
     * and bank routing numbers is worth a line in the channel, not just a row
     * somebody has to go looking for with `/logs`.
     *
     * The user agent goes in. Nothing else identifying does: the address the
     * request came from is not recorded here or anywhere else, so there is no
     * question of where it might end up being shown.
     */
    logAction(client, {
      guildId: web.guildId,
      actorId: userId,
      action: "web.login",
      summary: viaFallback
        ? "Signed in to the dashboard through the Discord fallback"
        : "Signed in to the dashboard",
      level: "important",
      // Worth seeing on its own line: the fallback exists for when GTA:W is
      // broken, so a run of these is either an outage or somebody avoiding the
      // migration, and both are things to notice rather than infer.
      danger: viaFallback,
      details: [
        ...(viaFallback
          ? [
              {
                name: "How",
                value:
                  "Discord fallback, because GTA:W sign-in was unavailable or refused",
              },
            ]
          : []),
        {
          name: "Permissions",
          value:
            features.join(", ") ||
            (hasRecord ? "none — own employment only" : "none"),
        },
        {
          name: "Browser",
          value: c.req.header("user-agent")?.slice(0, 200) ?? "not given",
        },
      ],
    });
  }

  /** The sign-in page, told which provider is actually live. */
  function signIn(
    c: Context,
    error?: string,
    notice?: string,
  ): Promise<Response> {
    return bare(
      c,
      "Sign in",
      LoginPage({
        organisation: organisation(),
        error,
        notice,
        gtaw: Boolean(env.gtaw),
        fallback: env.gtaw?.discordFallback ?? false,
      }),
    );
  }

  /** Whether this browser signed out since its last sign-in; clears it. */
  const takeSignedOut = (c: Context): boolean => {
    if (getCookie(c, SIGNED_OUT_COOKIE) !== "1") return false;
    deleteCookie(c, SIGNED_OUT_COOKIE, { path: "/" });
    return true;
  };

  app.get("/auth/login", (c) => {
    const state = newToken();

    /*
     * The public website's sign-in button says `for=site`. Same GTA:World
     * sign-in, but it lands back on the website, and an account that isn't
     * linked to anybody in Discord is welcome there.
     */
    if (c.req.query("for") === "site") {
      const back = safeNext(c.req.query("next"));
      if (!env.gtaw) {
        setFlash(c, web, { tone: "bad", lines: ["Signing in with GTA:World isn't switched on yet."] });
        return c.redirect(back);
      }
      setHandshake(c, GTAW_COOKIE, encodeHandshake({ state, returnTo: back, purpose: "site" }));
      return c.redirect(gtawAuthorizeUrl(web, env.gtaw, state, takeSignedOut(c)));
    }

    const returnTo = safeReturnTo(c.req.query("next"));

    // With GTA:W on it is the only way in, which is what the affiliated-website
    // rules require. The Discord flow below stays reachable only while the
    // setting is off, so the migration can be done and undone in one step.
    if (env.gtaw) {
      setHandshake(
        c,
        GTAW_COOKIE,
        encodeHandshake({ state, returnTo }),
      );
      return c.redirect(gtawAuthorizeUrl(web, env.gtaw, state, takeSignedOut(c)));
    }

    setHandshake(c, OAUTH_COOKIE, `${state}.${returnTo}`);
    return c.redirect(authorizeUrl(web, env.clientId, state));
  });

  /**
   * The way back in when GTA:W is the thing that is broken.
   *
   * Off unless `GTAW_DISCORD_FALLBACK` says otherwise, and never linked from a
   * sign-in that has not already failed. The affiliated-website rules say
   * authentication should be done only via GTA:W OAuth, so this is not a second
   * front door: it is the fire escape, and leaving it standing open would put
   * the site back where it started.
   *
   * Its use is logged at the callback, where the account is actually known.
   * A 404 rather than a redirect when it is off, so a disabled fire escape
   * looks like no door rather than a broken one.
   */
  app.get("/auth/discord", (c) => {
    if (!env.gtaw?.discordFallback) return c.notFound();

    const state = newToken();
    const returnTo = safeReturnTo(c.req.query("next"));

    setHandshake(c, OAUTH_COOKIE, `${state}.${returnTo}`);
    return c.redirect(authorizeUrl(web, env.clientId, state));
  });

  /**
   * Redeems a /dashboard link and starts the GTA:W flow.
   *
   * The token is spent here rather than at the callback, so an abandoned
   * sign-in costs a fresh /dashboard rather than leaving a live token lying in
   * somebody's browser history.
   */
  app.get("/link/:token", (c) => {
    const gtaw = env.gtaw;
    if (!gtaw) return c.notFound();

    const claim = store.consumeGtawLinkToken(c.req.param("token"));

    if (!claim || claim.guildId !== web.guildId) {
      return signIn(
        c,
        "That link has already been used, or it ran out. Run /dashboard in Discord for a fresh one.",
      );
    }

    const state = newToken();
    rememberPendingLink(state, claim.userId);
    setHandshake(c, GTAW_COOKIE, encodeHandshake({ state, returnTo: DASHBOARD_HOME }));

    return c.redirect(gtawAuthorizeUrl(web, gtaw, state));
  });

  app.get("/auth/callback", async (c) => {
    /*
     * One callback, two providers.
     *
     * Both are told the same redirect URI, so which flow this is comes from
     * which handshake cookie the browser still holds. Both are cleared on the
     * way in: a callback is spent whatever the outcome.
     */
    const gtawCookie = getCookie(c, GTAW_COOKIE);
    const cookie = getCookie(c, OAUTH_COOKIE);
    deleteCookie(c, GTAW_COOKIE, { path: "/auth" });
    deleteCookie(c, OAUTH_COOKIE, { path: "/auth" });

    const code = c.req.query("code");
    const state = c.req.query("state");

    const incomplete = () =>
      signIn(c, "That sign-in didn't complete. Try again.");

    if (!code || !state) return incomplete();

    // The Discord account this sign-in proves, however it came to be proved.
    let userId: string;
    let returnTo: string;
    let viaFallback = false;

    if (gtawCookie) {
      const gtaw = env.gtaw;
      const handshake = decodeHandshake(gtawCookie);
      if (!gtaw || !handshake) return incomplete();

      // Constant-time, so a wrong state can't be probed a character at a time.
      if (!safeEqual(handshake.state, state)) return incomplete();

      /*
       * Whose sign-in this is, read from this side rather than from the cookie.
       *
       * Null for a returning member, whose Discord account is found from the
       * link their GTA:W account already has. Set only where a real, single-use
       * /dashboard link was redeemed minutes ago — which is the only thing in
       * this flow that proves the person at the keyboard is that Discord
       * account, and so the only thing that may say so.
       */
      const pendingUserId = takePendingLink(handshake.state);

      const identity = await identifyFromGtawCode(web, gtaw, code);
      if (!identity) {
        if (handshake.purpose === "site") {
          setFlash(c, web, { tone: "bad", lines: ["GTA:World wouldn't confirm who you are. Try again."] });
          return c.redirect(handshake.returnTo);
        }
        return signIn(c, "GTA:W wouldn't confirm who you are. Try again.");
      }

      /*
       * Every GTA:World sign-in is a sign-in to the website too, whichever
       * door it came through, so signing in to the dashboard also shows the
       * website who you are.
       */
      const visitor = openPublicSession(c, web, identity);

      if (handshake.purpose === "site") {
        /*
         * From the website, a linked account that may use the dashboard is
         * signed in to it as well, so the header can offer it. Anything short
         * of that is simply a visitor: no refusal, and nothing logged.
         */
        const known = store.getGtawLinkByGtawId(identity.id);
        if (known && known.guildId === web.guildId) {
          const quiet = resolveGtawLink(identity, null);
          if ("userId" in quiet) {
            const resolved = await featuresForUser(client, web, quiet.userId);
            const ownRecord = store.getPersonnelRecord(web.guildId, quiet.userId);
            if (resolved && (resolved.features.length > 0 || ownRecord)) {
              openStaffSession(c, quiet.userId, resolved.features, Boolean(ownRecord), false);
            }
          }
        }

        const needsCharacter = visitor.characterId === null && visitor.characters.length > 0;
        return c.redirect(
          needsCharacter
            ? `/characters?next=${encodeURIComponent(handshake.returnTo)}`
            : handshake.returnTo,
        );
      }

      const link = resolveGtawLink(identity, pendingUserId);
      if ("error" in link) {
        return signIn(c, link.error);
      }

      userId = link.userId;
      returnTo = handshake.returnTo;
    } else {
      /*
       * The Discord half only runs where Discord is a way in at all.
       *
       * Which cookie the browser holds decides which branch this is, and a
       * cookie is the reader's. Without this, a stale one left over from before
       * the migration — or simply typed — would walk straight past the rule
       * that GTA:W is the only sign-in. The route that sets it is gated; so is
       * the route that reads it.
       */
      if (env.gtaw && !env.gtaw.discordFallback) return incomplete();
      viaFallback = Boolean(env.gtaw);

      const separator = cookie?.indexOf(".") ?? -1;
      if (!cookie || separator < 0) return incomplete();

      // Constant-time, so a wrong state can't be probed a character at a time.
      if (!safeEqual(cookie.slice(0, separator), state)) return incomplete();

      const identity = await identifyFromCode(web, env.clientId, code);
      if (!identity) {
        return signIn(c, "Discord wouldn't confirm who you are. Try again.");
      }

      userId = identity.id;
      returnTo = cookie.slice(separator + 1);
    }

    const resolved = await featuresForUser(client, web, userId);

    /*
     * A refused sign-in is logged too, and at `important`.
     *
     * Somebody proving who they are and being turned away is worth seeing: it
     * is either a member who thinks they should have access and needs telling
     * otherwise, or somebody finding out they haven't. Neither is visible
     * anywhere else, since no session is created to leave a trace.
     */
    /*
     * Somebody on the roster gets in whether or not they hold a feature: the
     * employment page is their own record, not a permission over anyone
     * else's. Only a member who is neither staff nor on the books is refused,
     * because for them there would genuinely be nothing to show.
     */
    const ownRecord = store.getPersonnelRecord(web.guildId, userId);

    if (!resolved || (resolved.features.length === 0 && !ownRecord)) {
      logAction(client, {
        guildId: web.guildId,
        actorId: userId,
        action: "web.refused",
        summary: "Dashboard sign-in refused — no permissions",
        level: "important",
        details: [
          {
            name: "Reason",
            value: resolved
              ? "Holds no feature and has no personnel record"
              : "Not a member of this server",
          },
        ],
      });

      return bare(c, "No access", NoAccess({ organisation: organisation() }));
    }

    openStaffSession(c, userId, resolved.features, Boolean(ownRecord), viaFallback);

    return c.redirect(safeReturnTo(returnTo));
  });

  app.get("/auth/logout", (c) => {
    const id = getCookie(c, SESSION_COOKIE);

    /*
     * Signing out is complete: the website and the dashboard, in every
     * browser the person is signed in on, and the character the website was
     * remembering for them. Who they are is read from whichever session this
     * browser holds, and from the GTA:World link between the two.
     */
    const publicId = getCookie(c, PUBLIC_COOKIE);
    const visitorSession = publicId ? publicStore.getPublicSession(publicId) : null;
    const staffSession = id ? store.getWebSession(id) : null;
    const discordId =
      staffSession?.userId ??
      (visitorSession ? store.getGtawLinkByGtawId(visitorSession.gtawId)?.userId : undefined) ??
      null;
    const gtawId =
      visitorSession?.gtawId ??
      (discordId ? store.getGtawLinkByUserId(web.guildId, discordId)?.gtawId : undefined) ??
      null;

    endPublicSession(c);
    if (gtawId !== null) {
      publicStore.deletePublicSessionsForAccount(web.guildId, gtawId);
      publicStore.forgetCharacterChoice(web.guildId, gtawId);
    }
    if (discordId) store.deleteWebSessionsForUser(web.guildId, discordId);

    // The next sign-in asks GTA:World to log them in again, rather than
    // being approved without a word because GTA:World still remembers them.
    setCookie(c, SIGNED_OUT_COOKIE, "1", {
      httpOnly: true,
      secure: web.publicUrl.startsWith("https://"),
      sameSite: "Lax",
      path: "/",
      maxAge: 30 * 24 * 3600,
    });

    if (id) {
      // Read before deleting: the row is the only thing that knows whose
      // session this was, and the entry is worthless without a name on it.
      const session = staffSession;

      forget(id);
      forgetActionTokens(id);
      store.deleteWebSession(id);

      if (session) {
        logAction(client, {
          guildId: web.guildId,
          actorId: session.userId,
          action: "web.logout",
          summary: "Signed out of the dashboard",
          level: "minor",
        });
      }
    }

    deleteCookie(c, SESSION_COOKIE, { path: "/" });

    // From the website, back to the website.
    if (c.req.query("site") === "1") {
      setFlash(c, web, { tone: "ok", lines: ["You've been signed out."] });
      return c.redirect("/");
    }

    /*
     * Land on the sign-in page rather than bouncing through it.
     *
     * This used to redirect to `/auth/login`, which starts a sign-in
     * immediately. The session really was destroyed, and then the provider,
     * still holding its own, approved without asking and handed back a new one
     * before the page had finished loading. Signing out looked like it did
     * nothing, because from the outside it did.
     */
    return signIn(c, undefined, "You've been signed out.");
  });

  // -------------------------------------------------------------------------
  // The public website
  // -------------------------------------------------------------------------

  /**
   * The staff session behind a request, for pages that don't require one.
   *
   * The public site is open to everybody, but a member of staff browsing it
   * is still signed in, and that is what decides whether they see the editor.
   * Read-only: it doesn't refresh the session, redirect anywhere, or clear a
   * stale cookie. That is the wall's job, below.
   */
  const staffViewer = async (c: Context): Promise<Viewer | null> => {
    const id = getCookie(c, SESSION_COOKIE);
    const session = id ? store.getWebSession(id) : null;
    const now = Date.now();
    if (!session || session.expiresAt <= now || session.lastSeenAt <= now - IDLE_MS) return null;
    if (session.guildId !== web.guildId) return null;
    return resolveViewer(client, web, session);
  };

  registerPublicSite(app, {
    client,
    web,
    staffViewer,
    page,
    themeFrom,
    takeFlash,
    gtawEnabled: Boolean(env.gtaw),
  });

  // -------------------------------------------------------------------------
  // Everything below needs a session
  // -------------------------------------------------------------------------

  app.use("*", async (c, next: Next) => {
    const path = new URL(c.req.url).pathname;
    // `/link/` is how a session is first obtained, so it cannot require one.
    if (
      path.startsWith("/auth/") ||
      path.startsWith("/link/") ||
      path.startsWith("/fleeca/") ||
      path.startsWith("/assets/") ||
      path === "/healthz"
    ) {
      return next();
    }

    const id = getCookie(c, SESSION_COOKIE);
    const session = id ? store.getWebSession(id) : null;
    const now = Date.now();

    if (!session || session.expiresAt <= now || session.lastSeenAt <= now - IDLE_MS) {
      if (id) {
        forget(id);
        store.deleteWebSession(id);
        deleteCookie(c, SESSION_COOKIE, { path: "/" });
      }
      /*
       * Only a page navigation is sent to sign in. Anything else is refused.
       *
       * A browser asks for `/favicon.ico` on its own, and that request used to
       * be answered with a redirect to `/auth/login`, which redirects to the
       * provider. The browser was loading an image, so the CSP judged the
       * address it finally arrived at against `img-src` and blocked it with a
       * console error about an authorize URL nobody had linked to.
       *
       * The noise was the smaller half. `/auth/login` mints a fresh `state` and
       * writes it over the handshake cookie, so a favicon fetched while a real
       * sign-in was in flight replaced the state that sign-in was about to be
       * checked against, and the callback then failed a check it should have
       * passed.
       *
       * `Sec-Fetch-Mode` says which this is, and where it is missing an
       * `Accept` of HTML is the older way of asking the same question.
       */
      const mode = c.req.header("sec-fetch-mode");
      const wantsHtml = (c.req.header("accept") ?? "").includes("text/html");
      const navigating = mode ? mode === "navigate" : wantsHtml;

      if (!navigating) {
        c.status(404);
        return c.text("Not found");
      }

      // Only bounce GETs back where they came from; a POST would replay.
      const next = c.req.method === "GET" ? `?next=${encodeURIComponent(path)}` : "";
      return c.redirect(`/auth/login${next}`);
    }

    // The session's guild is fixed at creation, but check anyway: it decides
    // which guild's data is read, and `getConfig` creates a row for anything
    // it is handed.
    if (session.guildId !== web.guildId) {
      store.deleteWebSession(session.id);
      return c.redirect("/auth/login");
    }

    const viewer = await resolveViewer(client, web, session);
    if (!viewer) {
      deleteCookie(c, SESSION_COOKIE, { path: "/" });
      return bare(c, "No access", NoAccess({ organisation: organisation() }));
    }

    store.touchWebSession(session.id);
    // Pushes the cookie's own expiry along with the session's, so an hour of
    // work does not end at a deadline set when it started.
    setSessionCookie(c, session, web);
    c.set("viewer", viewer);
    return next();
  });

  /*
   * The theme switch.
   *
   * A form POST rather than a script: applying a theme from JavaScript means
   * the first paint is the wrong one, and the dashboard is built to work with
   * scripting off. Behind no feature gate — a preference about colours isn't a
   * permission — but still CSRF-checked, because it writes a cookie.
   *
   * `next` goes through `safeReturnTo`, so a crafted form can't turn the switch
   * into an open redirect.
   */
  app.post("/theme", async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    const back = safeReturnTo(field(body, "next"));

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }

    const chosen = field(body, "theme");

    if (chosen === "light" || chosen === "dark") {
      setCookie(c, THEME_COOKIE, chosen, {
        httpOnly: false,
        secure: web.publicUrl.startsWith("https://"),
        sameSite: "Lax",
        path: "/",
        // A year: a display preference should outlive a session, unlike
        // everything else this dashboard stores in a cookie.
        maxAge: 31_536_000,
      });
    } else {
      // "Auto" is the absence of a choice, so it clears rather than storing a
      // third value the stylesheet would have to know about.
      deleteCookie(c, THEME_COOKIE, { path: "/" });
    }

    return c.redirect(back);
  });

  // -------------------------------------------------------------------------
  // Your own employment
  // -------------------------------------------------------------------------

  /*
   * Behind no feature at all — it is the reader's own record, and gating it on
   * a permission would mean the people it is for are exactly the ones who
   * cannot reach it. Everything below reads `viewer.record()` fresh and refuses
   * when there isn't one, so having a session is never enough on its own.
   */
  /**
   * The help topics, on the dashboard.
   *
   * Open to anyone with a session, like the employment page and unlike the
   * feature-gated sections: somebody with no management permission at all still
   * needs to read how shifts and their own employment work. Staff-only topics
   * are withheld by the same `staff` flag `/help` uses, so the two agree.
   */
  function docsPage(c: Context, key: string): Promise<Response> {
    const viewer = c.get("viewer");
    const staff = viewer.features.length > 0;
    const topics = HELP_TOPICS.filter((topic) => staff || !topic.staff);

    // An unknown or withheld topic falls back to the overview rather than
    // 404ing, so a stale bookmark or a demotion lands somewhere readable.
    const chosen = topics.some((topic) => topic.key === key) ? key : "overview";

    const embed = buildHelpEmbed(chosen, staff, organisation()).data;

    return shell(
      c,
      "Documents",
      DocsPage({
        topics,
        current: chosen,
        title: embed.title ?? "Help",
        body: renderDiscordMarkdown(embed.description ?? ""),
      }),
    );
  }

  app.get("/docs", (c) => docsPage(c, "overview"));
  app.get("/docs/:topic", (c) => docsPage(c, c.req.param("topic")));

  /*
   * The clocks, reached from the one in the rail.
   *
   * No feature gate and nothing to note in the audit log: it holds no record,
   * only the hour, and every page already carries the same clock in the rail.
   */
  app.get("/time", (c) => shell(c, "Time", TimePage({ now: new Date() })));

  /**
   * The roster: current staff, in order of rank.
   *
   * Behind no feature, like the employment page and the documents: it is the
   * list of who works here, which is the sort of thing everybody here has a
   * reason to look up. It carries names, titles and how long somebody has been
   * on — nothing from the file behind them — and the names only link through to
   * those files for a reader who could already open them.
   *
   * Former staff are left off. They are on their record and in the personnel
   * section; a roster is who is here now.
   */
  /**
   * The standings that mean somebody is genuinely not about.
   *
   * Reduced activity is deliberately not one of them. Somebody on reduced
   * hours is on the rota, takes shifts and draws pay for them — counting them
   * as away would tell a Foreman looking for cover that they have fewer people
   * than they do.
   */
  const AWAY_FROM_ROTA: EmploymentStatus[] = ["on_leave", "long_leave"];

  app.get("/roster", (c) => {
    const viewer = c.get("viewer");

    const members = store
      .getRoster(web.guildId)
      .filter(
        (record) => !EMPLOYMENT_STATUS_META[record.employmentStatus].former,
      );

    /*
     * The counts across the top are the whole roster, always.
     *
     * They are the answer to "how are we doing", and an answer that changed
     * every time somebody typed in the search box would be answering a
     * different question — the one the line under the box already answers.
     */
    const away = members.filter((record) =>
      AWAY_FROM_ROTA.includes(record.employmentStatus),
    ).length;
    const suspended = members.filter(
      (record) => record.employmentStatus === "suspended",
    ).length;

    const show = ((): RosterShow => {
      const asked = c.req.query("show") ?? "";
      return asked === "working" || asked === "away" || asked === "suspended"
        ? asked
        : "all";
    })();
    const query = (c.req.query("q") ?? "").slice(0, 64).trim();
    const needle = query.toLowerCase();
    const rosterConfig = store.getConfig(web.guildId);

    const displayName = (record: ApplicationRow): string => {
      const answers = store.getAnswerMap(record.id);
      return (
        [answers.get("first_name"), answers.get("surname")]
          .filter(Boolean)
          .join(" ") || "Unnamed"
      );
    };

    /*
     * Names are resolved once, up front, because the search matches on them.
     * Filtering first and naming after would mean searching a name the page
     * had not looked up yet.
     */
    const named = members.map((record) => ({ record, name: displayName(record) }));

    const shownMembers = named
      .filter(({ record }) => {
        const standing = record.employmentStatus;
        if (show === "away") return AWAY_FROM_ROTA.includes(standing);
        if (show === "suspended") return standing === "suspended";
        if (show === "working") {
          return !AWAY_FROM_ROTA.includes(standing) && standing !== "suspended";
        }
        return true;
      })
      .filter(({ record, name }) => {
        if (!needle) return true;
        // Job title as well as name: "who are the foremen" is the other
        // question this page gets asked, and it is the same box either way.
        return (
          name.toLowerCase().includes(needle) ||
          (record.currentPosition ?? "").toLowerCase().includes(needle)
        );
      })
      .map(({ record, name }) => {
        const leave = store.getOpenLeaveRequest(record.id);
        return {
          record,
          name,
          leave: leave
            ? { kind: leave.kind, days: daysRunning(leave) }
            : null,
        };
      });

    /*
     * Grouped by title, then the groups put in rank order.
     *
     * Sorted inside a group by how long they have been on, longest first: with
     * everybody holding the same title, seniority is the only order left that
     * means anything, and alphabetical would just be alphabetical.
     */
    const byPosition = new Map<string | null, RosterMember[]>();
    for (const member of shownMembers) {
      const held = byPosition.get(member.record.currentPosition) ?? [];
      held.push(member);
      byPosition.set(member.record.currentPosition, held);
    }

    const ranks: RosterRank[] = [...byPosition.entries()]
      .sort(([a], [b]) => {
        const order = positionRank(rosterConfig, a) - positionRank(rosterConfig, b);
        // Two unrecognised titles fall back to alphabetical, so the tail of the
        // list has an order rather than whatever the database handed over.
        return order !== 0 ? order : (a ?? "").localeCompare(b ?? "");
      })
      .map(([position, held]) => ({
        position,
        members: held
          .slice()
          .sort(
            (one, two) =>
              (one.record.submittedAt ?? 0) - (two.record.submittedAt ?? 0),
          ),
      }));

    return shell(
      c,
      "Roster",
      RosterBoard({
        organisation: organisation(),
        ranks,
        counts: {
          total: members.length,
          working: members.length - away - suspended,
          away,
          suspended,
          // Counted over everybody rather than over what is on screen: it is a
          // fact about the organisation, like the three numbers beside it.
          ranks: new Set(members.map((record) => record.currentPosition)).size,
        },
        shown: shownMembers.length,
        show,
        query,
        canOpenRecords: viewer.can("personnel"),
      }),
      // Cards across the full width, like the overview.
      { wide: true },
    );
  });

  /**
   * Your account.
   *
   * Behind no feature, like the roster and the employment page: it is your own
   * record and your own preferences, and somebody holding no management
   * permission at all still has both.
   *
   * Everything here acts on `viewer.record()` and never on an id from the
   * request. That is the whole of the permission model on this page — there is
   * no way to name somebody else's record, so there is nothing to check.
   */
  app.get("/account", (c) => {
    const viewer = c.get("viewer");
    const record = viewer.record();
    const answers = record ? store.getAnswerMap(record.id) : new Map();
    const ctx = record
      ? { track: record.track, config: store.getConfig(web.guildId) }
      : null;

    const fields: AccountField[] = Object.entries(
      personnelOps.EDITABLE_FIELDS,
    ).map(([id, label]) => {
      const question = getQuestion(id);
      return {
        id,
        label,
        value: answers.get(id) ?? "",
        maxLength: question?.maxLength,
        // The same options the question offered when it was asked, so a
        // dropdown that gained a choice offers it here too.
        options:
          question && ctx ? optionsForQuestion(question, ctx) : [],
      };
    });

    return shell(
      c,
      "Your account",
      AccountPage({
        displayName: viewer.member.displayName,
        organisation: organisation(),
        record,
        // One is worth listing here: this is the page that says who you are,
        // and "you are acting as Tom" is the answer even without a choice.
        characters: characterChoices(viewer, 1),
        fields,
        ooc: record?.oocInfo ?? EMPTY_OOC_INFO,
        csrf: viewer.session.csrfToken,
        detailsToken: issueActionToken(viewer, "account:details"),
        oocToken: issueActionToken(viewer, "account:ooc"),
        draft: drafts.take(viewer.session.id, "/account"),
      }),
    );
  });

  /**
   * One of the two forms on the account page.
   *
   * Written out rather than going through `action`, which looks a record up by
   * id from the path — the point of this pair is that they cannot be pointed
   * at anybody else's.
   */
  const accountAction = (
    path: string,
    purpose: string,
    run: (input: {
      viewer: Viewer;
      record: ApplicationRow;
      body: FormBody;
    }) => Promise<OpResult<unknown>>,
  ) => {
    app.post(path, async (c) => {
      const viewer = c.get("viewer");
      const body = await c.req.parseBody();

      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(
          c,
          "Not sent",
          StaleForm({ reason: failure.reason, back: "/account" }),
        );
      }

      if (!once(viewer, purpose, body)) {
        setFlash(c, web, spent);
        return c.redirect("/account");
      }

      const record = viewer.record();
      if (!record) {
        setFlash(c, web, {
          tone: "bad",
          lines: ["You don't have a personnel file here to change."],
        });
        return c.redirect("/account");
      }

      const outcome = await run({ viewer, record, body });
      if (!outcome.ok) keepDraft(c, viewer, "/account", body);

      setFlash(c, web, {
        tone: outcome.ok ? "ok" : "bad",
        lines: outcome.ok ? outcome.notes : [outcome.reason],
      });
      return c.redirect("/account");
    });
  };

  accountAction("/account/details", "account:details", async ({ viewer, record, body }) => {
    /*
     * Only the fields the form is allowed to reach are read, rather than
     * whatever was posted. A body naming a column that isn't on that list gets
     * nowhere near the record.
     */
    const updates: Record<string, string> = {};
    for (const id of Object.keys(personnelOps.EDITABLE_FIELDS)) {
      updates[id] = field(body, id);
    }

    return personnelOps.editFields(client, viewer.member.id, record, updates);
  });

  accountAction("/account/ooc", "account:ooc", async ({ viewer, record, body }) =>
    personnelOps.setOocInfo(client, viewer.member.id, record, {
      forumName: field(body, "ooc_forum") || null,
      discordName: field(body, "ooc_discord") || null,
      timezone: field(body, "ooc_timezone") || null,
    }),
  );

  /**
   * Starts the GTA:W flow for somebody already signed in.
   *
   * The /dashboard link exists because the website had no way to know which
   * Discord account was at the keyboard. A live session is exactly that
   * knowledge, and a stronger form of it than a token posted into a channel, so
   * a reader who is already in needs no round trip through Discord to connect.
   *
   * The account is remembered on this side, keyed by the OAuth state, the same
   * way a redeemed link is. Nothing about who they are travels in the cookie.
   *
   * Deliberately not under `/link/`: that prefix skips the session check,
   * because redeeming a token is how somebody without a session gets one.
   * This one is the opposite — the session is the whole point of it.
   */
  app.post("/connect", async (c) => {
    const gtaw = env.gtaw;
    if (!gtaw) return c.notFound();

    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not connected", StaleForm({ reason: failure.reason, back: DASHBOARD_HOME }));
    }

    const state = newToken();
    rememberPendingLink(state, viewer.session.userId);
    setHandshake(c, GTAW_COOKIE, encodeHandshake({ state, returnTo: DASHBOARD_HOME }));

    return c.redirect(gtawAuthorizeUrl(web, gtaw, state));
  });

  app.get("/employment", (c) => {
    const viewer = c.get("viewer");
    const record = viewer.record();

    if (!record) {
      return shell(c, "Your employment", NoEmployment({ organisation: organisation() }));
    }

    noteView(viewer, "their own employment", `Record #${record.sequence}`);
    // Their notices, with anything from the last minute filed first.
    recordsDesk.syncRecordsDesk(client, web.guildId);

    return shell(
      c,
      "Your employment",
      YourEmployment({
        summary: employmentOps.summarise(web.guildId, record),
        events: store.getPersonnelEvents(record.id),
        resigning: employmentOps.hasOpenResignation(record),
        leave: store.getOpenLeaveRequest(record.id),
        probation: probationProgress(record, store.getConfig(web.guildId)),
        csrf: viewer.session.csrfToken,
        leaveToken: issueActionToken(viewer, `leave:${record.id}`),
        returnToken: issueActionToken(viewer, `return:${record.id}`),
        resignToken: issueActionToken(viewer, `resign:${record.id}`),
        reimbursements: {
          requests: reimbursementStore.reimbursementsFor(web.guildId, viewer.session.userId),
          categories: budgetOps.categorySuggestions(web.guildId),
          token: issueActionToken(viewer, "reimburse"),
          draft: drafts.take(viewer.session.id, "/employment"),
        },
        characters: characterChoices(viewer, 2),
        notices: deskStore.listNotices(web.guildId, { applicationId: record.id, limit: 20 }),
        farm: yourFarm(viewer),
      }),
    );
  });

  // --- Paid farm jobs: picking and proof on Your employment, review on Farm jobs.

  /** A proof, with names, for the page. */
  function proofCard(proof: farmProofs.FarmProof): ProofCard {
    const run = store.getFarmTaskRun(proof.runId);
    const task = run ? store.getFarmTask(run.taskId) : null;
    const name = (userId: string | null) => (userId ? farmPay.workerName(web.guildId, userId).replace(/^<@\d+>$/, "Somebody") : null);
    return {
      proof,
      title: task?.title ?? "A job no longer in the catalogue",
      doer: name(proof.doerId) ?? "Somebody",
      helpers: proof.helpers.map((id) => {
        const record = store.getPersonnelRecord(web.guildId, id);
        return { name: name(id) ?? "Somebody", paid: record ? trackIsPaid(record.track) : false };
      }),
      imageIds: farmProofs.imageIdsFor(proof.runId),
      reviewer: name(proof.reviewedBy),
    };
  }

  /** The farm jobs section of somebody's employment page. */
  function yourFarm(viewer: Viewer) {
    const userId = viewer.session.userId;
    const open = farmProofs.openJobsFor(web.guildId, userId);
    const people = store
      .getRoster(web.guildId)
      .filter((record) => record.userId !== userId && !EMPLOYMENT_STATUS_META[record.employmentStatus].former)
      .map((record) => ({ userId: record.userId, name: recordName(record) || `Record #${record.sequence}` }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      jobs: farmPay.pickableFor(web.guildId, userId),
      open: open.map((run) => ({ run, task: store.getFarmTask(run.taskId) })),
      sent: farmProofs.proofsBy(web.guildId, userId, 10).map(proofCard),
      people,
      csrf: viewer.session.csrfToken,
      bonus: store.getConfig(web.guildId).farmHelperBonus,
      maxOpen: farmPay.MAX_OPEN_JOBS,
    };
  }

  /** A farm form on somebody's own employment page: checked, done, back to it. */
  function employmentFarmAction(path: string, run: (c: Context, viewer: Viewer, body: FormBody) => Promise<OpResult<unknown>>) {
    app.post(path, async (c) => {
      const viewer = c.get("viewer");
      const body = await c.req.parseBody({ all: true });
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/employment#farm-jobs" }));
      }
      const result = await run(c, viewer, body);
      setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
      return c.redirect("/employment#farm-jobs");
    });
  }

  employmentFarmAction("/employment/farm/pick", (_c, viewer, body) =>
    farmPay.pickJob(client, viewer.session.userId, web.guildId, Number(field(body, "task"))),
  );

  /** A run of theirs, by the number in the path. */
  const farmRunOf = (c: Context) => {
    const run = store.getFarmTaskRun(Number(c.req.param("run")));
    return run && run.guildId === web.guildId ? run : null;
  };

  employmentFarmAction("/employment/farm/:run/putback", async (c, viewer) => {
    const run = farmRunOf(c);
    return run ? farmPay.putBack(viewer.session.userId, run) : { ok: false as const, reason: "That job isn't here." };
  });

  employmentFarmAction("/employment/farm/:run/proof", async (c, viewer, body) => {
    const run = farmRunOf(c);
    if (!run) return { ok: false as const, reason: "That job isn't here." };
    const files = ([] as unknown[]).concat(body.screenshots ?? []).filter((value): value is File => value instanceof File && value.size > 0);
    const images = await Promise.all(
      files.map(async (file) => ({ contentType: file.type, data: Buffer.from(await file.arrayBuffer()) })),
    );
    return farmPay.submitProof(client, viewer.session.userId, run, {
      note: field(body, "note"),
      helpers: fields(body, "helpers").filter(Boolean),
      images,
    });
  });

  /**
   * Switching character from the dashboard.
   *
   * The same one choice the `/character` command sets, so the two surfaces
   * cannot disagree about who somebody is acting as.
   */
  /** The Times part of the top bar's menu: 12 or 24 hours, and the reader's own time in (( )). */
  app.post("/account/times", async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    const back = safeReturnTo(field(body, "back"));
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not saved", StaleForm({ reason: failure.reason, back }));
    }
    const owner = timeOwnerOf(viewer);
    const now = timePreferences.getTimePreference(web.guildId, owner);
    const hours = field(body, "hours");
    const local = field(body, "local");
    timePreferences.setTimePreference(web.guildId, owner, {
      hours: hours === "12" ? 12 : hours === "24" ? 24 : now.hours,
      showLocal: local === "on" ? true : local === "off" ? false : now.showLocal,
    });
    return c.redirect(back);
  });

  app.post("/employment/character", async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    // Where the form was, so switching from the account page lands back on it.
    const back = safeReturnTo(field(body, "back"));

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not saved", StaleForm({ reason: failure.reason, back }));
    }

    if (!consumeActionToken(viewer, "character", field(body, "_action"))) {
      return shell(c, "Not saved", StaleForm({ reason: "That form was already used. Open the page again.", back }));
    }

    const chosen = Number(field(body, "character"));

    if (Number.isInteger(chosen)) {
      /*
       * Checked here as well as filtered from the list.
       *
       * The page only offers characters with a personnel file, but a form is
       * whatever gets posted, and the store would happily set any character on
       * the link. Acting as one we have never taken on has no position and no
       * hours behind it, and would fall through to whichever file is newest,
       * so it is refused rather than allowed to mean something accidental.
       */
      const file = store.getPersonnelRecordByCharacter(web.guildId, chosen);

      if (file && file.userId === viewer.session.userId) {
        store.setActiveCharacter(web.guildId, viewer.session.userId, chosen);

        // Same rename the slash command does, so the two agree. Best-effort:
        // a nickname problem must not fail the switch.
        const record = store.getPersonnelRecord(web.guildId, viewer.session.userId);
        if (record?.gtawCharacterId === chosen) {
          await renameForCharacter(client, record).catch(() => undefined);
        }
      }
    }

    return c.redirect(back);
  });

  /**
   * The three self-service actions.
   *
   * Not routed through `action()`: that looks a record up by id from the URL,
   * and letting an id into these would be the whole vulnerability — the record
   * has to be the viewer's own, taken from the session and never from the
   * request.
   */
  function ownAction(
    path: string,
    purpose: string,
    run: (record: ApplicationRow, body: FormBody) => Promise<OpResult<unknown>>,
  ): void {
    app.post(`/employment/${path}`, async (c) => {
      const viewer = c.get("viewer");
      const record = viewer.record();
      const body = await c.req.parseBody();

      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/employment" }));
      }

      if (!record) {
        setFlash(c, web, { tone: "bad", lines: ["You have no personnel record."] });
        return c.redirect("/employment");
      }

      // Single-use throughout: all three change standing or file a request, and
      // a refreshed page repeating one would be a second leave or a duplicate
      // resignation sitting in front of management.
      if (!once(viewer, `${purpose}:${record.id}`, body)) {
        setFlash(c, web, spent);
        return c.redirect("/employment");
      }

      const result = await run(record, body);
      setFlash(c, web, {
        tone: result.ok ? "ok" : "bad",
        lines: result.ok ? result.notes : [result.reason],
      });
      return c.redirect("/employment");
    });
  }

  ownAction("leave", "leave", (record, body) =>
    employmentOps.fileLeave(client, record, {
      kind: field(body, "kind"),
      icReason: field(body, "ic_reason"),
      oocReason: field(body, "ooc_reason"),
    }),
  );

  ownAction("return", "return", (record) =>
    employmentOps.returnFromLeave(client, record),
  );

  ownAction("resign", "resign", (record, body) =>
    employmentOps.requestResignation(client, record, field(body, "reason") || null),
  );

  // Not through ownAction: a refused request keeps what was typed.
  app.post("/employment/reimburse", async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/employment" }));
    }
    // Single-use, so a refresh doesn't ask for the same money twice.
    if (!once(viewer, "reimburse", body)) {
      setFlash(c, web, spent);
      return c.redirect("/employment");
    }
    const result = await requestReimbursement(client, web.guildId, viewer.session.userId, {
      amount: field(body, "amount"),
      category: field(body, "category"),
      description: field(body, "description"),
      receiptUrl: field(body, "receiptUrl"),
      spentAt: field(body, "spentAt"),
    });
    if (!result.ok) keepDraft(c, viewer, "/employment", body);
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/employment");
  });

  /** Refuses a page the viewer's roles don't reach, and says which one. */
  function gate(feature: Access) {
    return async (c: Context, next: Next) => {
      const viewer = c.get("viewer") as Viewer | undefined;
      if (!viewer?.can(feature)) {
        c.status(403);
        return shell(c, "Not for you", Forbidden({ feature }));
      }
      return next();
    };
  }

  /**
   * Nicknames for the ids a page is about to print.
   *
   * Looked up as the page is drawn rather than stored, so a rename shows the
   * next time somebody opens it and nothing here ever holds a stale copy of
   * who somebody is.
   */
  function memberNames(
    ids: (string | null | undefined)[],
  ): Promise<MemberNames> {
    return namesFor(client.guilds.cache.get(web.guildId) ?? null, ids);
  }

  /**
   * The channels and roles a settings section can offer, per field.
   *
   * Read from the gateway cache with no awaits, like the mention names below:
   * a settings page is not worth stalling on Discord for. An empty list is the
   * answer where the guild isn't cached yet, and the field falls back to the
   * text box it always had rather than to nothing at all.
   */
  function sectionChoices(section: Section): Map<string, Choice[]> {
    const guild = client.guilds.cache.get(web.guildId) ?? null;
    const choices = new Map<string, Choice[]>();

    for (const field of section.fields) {
      if (!field.picks) continue;
      choices.set(field.key, choicesFor(guild, field.picks));
    }

    return choices;
  }

  /**
   * Display names for anything a message might mention.
   *
   * Read straight from the gateway cache with no awaits, so rendering a reply
   * never costs a REST call. Anything not cached falls back to a neutral chip
   * rather than blocking the page on a fetch.
   */
  function mentionNames(): MentionNames {
    const guild = client.guilds.cache.get(web.guildId);
    if (!guild) return {};

    // Purely cosmetic: an unresolved mention renders as a neutral chip. Never
    // worth failing a page that carries the actual record over.
    try {
      return {
        users: new Map(
          guild.members.cache.map((member) => [member.id, member.displayName]),
        ),
        roles: new Map(guild.roles.cache.map((role) => [role.id, role.name])),
        channels: new Map(
          guild.channels.cache.map((channel) => [channel.id, channel.name ?? ""]),
        ),
      };
    } catch (error) {
      console.error("[web] couldn't read mention names", error);
      return {};
    }
  }

  /**
   * Notes that somebody opened a record carrying personal data.
   *
   * Reads are as worth tracing as writes here: the pages hold dates of birth,
   * addresses, phone numbers and bank routing numbers.
   */
  function noteView(viewer: Viewer, what: string, target: string): void {
    logAction(client, {
      guildId: web.guildId,
      actorId: viewer.member.id,
      action: "web.view",
      summary: `Viewed ${what} on the dashboard`,
      level: "minor",
      target,
    });
  }

  // -------------------------------------------------------------------------
  // Overview
  // -------------------------------------------------------------------------

  app.get(DASHBOARD_HOME, async (c) => {
    const viewer = c.get("viewer");

    /*
     * A member with no management permissions is here for their own record and
     * nothing else — the overview would be an empty page listing the nothing
     * they can see. Send them where they were going.
     */
    if (viewer.features.length === 0) return c.redirect("/employment");

    const tiles: OverviewTile[] = [];

    if (viewer.can("applications")) {
      tiles.push({
        label: "Awaiting a decision",
        value: String(awaitingDecision()),
        sub: "Nobody has answered these yet",
        tone: "blue",
        href: "/applications",
      });
    }

    if (viewer.can("personnel")) {
      // Probation counted in: every new hire spends their first weeks on it,
      // and a tile that left them out would read as the roster shrinking.
      const active = store.getRoster(web.guildId, "active").length;
      const probation = store.getRoster(web.guildId, "probation").length;
      tiles.push({
        label: "On the roster",
        value: String(active + probation),
        sub:
          probation > 0
            ? `Active staff on the books, ${probation} of them on probation`
            : "Active staff on the books",
        tone: "green",
        href: "/roster",
      });
    }

    if (viewer.can("treasury")) {
      const flagged = store.getDonations(web.guildId, {
        flaggedOnly: true,
        unreviewedOnly: true,
        limit: 100,
      });
      tiles.push({
        label: "Payments to review",
        value: String(flagged.length),
        sub: "At or above the threshold",
        tone: "gold",
        href: "/donations/flagged",
      });
    }

    if (viewer.can("incidents")) {
      tiles.push({
        label: "Open incidents",
        value: String(openIncidents().length),
        sub: "Reported and not yet closed",
        tone: "red",
        href: "/incidents",
      });
    }

    /*
     * One queue, three sources, ordered oldest first.
     *
     * The point of it is that a manager should not have to visit three pages
     * to find out whether anybody is waiting on them. Oldest first because the
     * thing that has been sitting longest is the thing most likely to have
     * been forgotten — a newest-first queue quietly buries exactly the row
     * that needed chasing.
     */
    const queue: QueueRow[] = [];

    if (viewer.can("applications")) {
      for (const row of store.getApplicationsForGuild(web.guildId, 200)) {
        if (!UNDECIDED.includes(row.status)) continue;
        queue.push({
          what: `Application #${row.sequence}`,
          who: row.userId,
          when: row.submittedAt ?? row.createdAt,
          tag: STATUS_META[row.status].label,
          tone: row.status === "on_hold" ? "warn" : undefined,
          href: `/applications/${row.id}`,
        });
      }
    }

    if (viewer.can("personnel")) {
      for (const leave of store.getPendingLeaveRequests(web.guildId)) {
        queue.push({
          what: `${LEAVE_KIND_META[leave.kind].label} request`,
          who: leave.userId,
          when: leave.requestedAt,
          tag: "Needs a decision",
          tone: "warn",
          href: `/personnel/${leave.applicationId}`,
        });
      }
    }

    if (viewer.can("incidents")) {
      for (const incident of openIncidents()) {
        queue.push({
          what: `Incident #${incident.sequence}`,
          who: incident.reporterId,
          when: incident.createdAt,
          tag: INCIDENT_META[incident.status].label,
          tone: "bad",
          href: `/incidents/${incident.id}`,
        });
      }
    }

    queue.sort((one, two) => one.when - two.when);

    // Shifts, meetings and events together, each only where the reader may see that kind.
    const upcoming = SHIFT_KINDS.filter((kind) => viewer.can(featureFor(kind)))
      .flatMap((kind) => store.getUpcomingShifts(web.guildId, kind, 8))
      .sort((one, two) => one.startsAt - two.startsAt)
      .slice(0, 8);

    /*
     * The right-hand column: where this reader actually goes.
     *
     * Built from what they hold rather than listed for everybody, so a
     * Foreman is not looking at a Settings button they cannot use. It is the
     * rail's contents minus the groups — two clicks saved on the handful of
     * pages somebody opens daily.
     */
    const actions: QuickAction[] = [];
    const add = (feature: Feature | null, label: string, href: string) => {
      if (feature === null || viewer.can(feature)) actions.push({ label, href });
    };
    add("applications", "Applications", "/applications");
    add("personnel", "Personnel records", "/personnel");
    add("personnel", "Activity", "/activity");
    add("shifts", "Shifts", "/shifts");
    add("treasury", "Payroll", "/treasury");
    add("treasury", "Budget", "/treasury/budget");
    add(null, "Roster", "/roster");
    add(null, "Policies", "/policies");
    add("config", "Settings", "/settings");

    const record = viewer.record();

    return shell(
      c,
      "Overview",
      Overview({
        organisation: organisation(),
        displayName: viewer.member.displayName,
        tiles,
        queue: queue.slice(0, 8),
        upcoming,
        actions,
        standing: record
          ? {
              position: record.currentPosition ?? trackLabel(record.track),
              track: trackLabel(record.track),
              status: EMPLOYMENT_STATUS_META[record.employmentStatus].label,
            }
          : null,
        members: await memberNames(queue.map((row) => row.who)),
      }),
      // Two columns, so it takes the window rather than leaving the side
      // column stranded in the middle with a gutter beside it.
      { wide: true },
    );
  });

  /**
   * A day typed into a date box, as a moment.
   *
   * Parsed as UTC because the dashboard prints and reasons in UTC throughout —
   * the clock in the bar says so — and a browser in Los Angeles otherwise
   * hands back a range shifted by seven hours from the one it is showing.
   * The end of the range is the start of the next day, so "to 20 August"
   * includes everything filed on the twentieth.
   */
  // Any date the rest of the dashboard reads: 25/SEP/2026 first, 09/25/2026
  // or an old bookmark's 2026-09-25 as well.
  const dayStart = (value: string, endOfDay = false): number | null => {
    const date = parseDate(value);
    if (!date) return null;
    const at = startOfDate(date);
    return endOfDay ? at + 24 * 60 * 60 * 1000 : at;
  };

  /**
   * The queue, narrowed to what was asked for.
   *
   * Filtered here rather than in SQL: the name and the position live in the
   * answers table a row at a time, the cap is 200 rows, and a query that
   * joined across answers to match a substring would be a great deal of
   * machinery for a list one person reads at a time.
   */
  const applicationRows = (filters: ApplicationFilters): ApplicationListRow[] => {
    const needle = filters.name.trim().toLowerCase();
    const from = filters.from ? dayStart(filters.from) : null;
    const to = filters.to ? dayStart(filters.to, true) : null;

    return store
      .getApplicationsForGuild(web.guildId, 200, filters.archived ? "archived" : "current")
      .filter((row) => !filters.status || row.status === filters.status)
      .filter((row) => !filters.track || row.track === filters.track)
      .filter((row) => {
        if (from === null && to === null) return true;
        const at = row.submittedAt;
        // An application still being filled in has no submission date, so it
        // cannot be inside a range of them. Excluded rather than kept, or
        // "August" would quietly include work from every other month.
        if (at === null) return false;
        return (from === null || at >= from) && (to === null || at < to);
      })
      .map((application) => {
        const answers = store.getAnswerMap(application.id);
        return {
          application,
          name:
            [answers.get("first_name"), answers.get("surname")]
              .filter(Boolean)
              .join(" ") || "—",
          position: answers.get("position") ?? null,
        };
      })
      .filter((row) => !needle || row.name.toLowerCase().includes(needle));
  };

  /** Every application a count by status covers. */
  const tally = (counts: Map<Status, number>) => [...counts.values()].reduce((total, n) => total + n, 0);

  const applicationList = async (c: Context, filters: ApplicationFilters) => {
    const rows = applicationRows(filters);
    return shell(
      c,
      "Applications",
      ApplicationList({
        rows,
        counts: store.countByStatus(web.guildId, filters.archived ? "archived" : "current"),
        tabs: applicationTabCounts(),
        filters,
        members: await memberNames(
          rows.map((row) => row.application.claimedBy),
        ),
        closedNow: closuresRunning(),
      }),
      // Seven columns and a filter bar laid out across the top: this one wants
      // the window as much as the overview does.
      { wide: true },
    );
  };

  const listFilters = (c: Context, archived: boolean): ApplicationFilters => {
    const status = c.req.query("status") ?? "";
    const track = c.req.query("track") ?? "";
    return {
      archived,
      status: isStatus(status) ? status : null,
      track: isTrack(track) ? track : null,
      name: (c.req.query("name") ?? "").slice(0, 64),
      from: c.req.query("from") ?? "",
      to: c.req.query("to") ?? "",
    };
  };

  app.get("/applications", gate("applications"), (c) => applicationList(c, listFilters(c, false)));
  // Ahead of /applications/:id, which would otherwise take "archived" for an id.
  app.get("/applications/archived", gate("applications"), (c) => applicationList(c, listFilters(c, true)));

  // --- Scheduled closures: the Applications page's third tab. Ahead of
  // /applications/:id, which would otherwise take "closures" for an id.

  /** How many each Applications tab holds. */
  function applicationTabCounts() {
    return {
      current: tally(store.countByStatus(web.guildId, "current")),
      archived: tally(store.countByStatus(web.guildId, "archived")),
      closures: closureStore.listClosures(web.guildId).length,
    };
  }

  /** Closures shutting a track right now. */
  function closuresRunning(): Closure[] {
    const now = Date.now();
    return closureStore.listClosures(web.guildId, { now }).filter((closure) => closureOps.stateAt(closure, now) === "active");
  }

  app.get("/applications/closures", gate("applications"), (c) => {
    const viewer = c.get("viewer");
    const now = Date.now();
    return shell(
      c,
      "Application closures",
      ClosuresPage({
        tabs: applicationTabCounts(),
        coming: closureStore.listClosures(web.guildId, { now }),
        past: closureStore.pastClosures(web.guildId, 10, now),
        manage: viewer.can("applications.manage")
          ? {
              csrf: viewer.session.csrfToken,
              token: issueActionToken(viewer, "closures:new"),
              cancelToken: issueActionToken(viewer, "closures:cancel"),
              draft: drafts.take(viewer.session.id, "/applications/closures"),
            }
          : null,
        now,
      }),
    );
  });

  /** A date and time from the form, in UTC; NaN when either can't be read. */
  const utcFrom = (date: string, time: string): number => {
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
    const clock = /^(\d{1,2}):(\d{2})$/.exec(time.trim() || "00:00");
    if (!day || !clock) return Number.NaN;
    return Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]), Number(clock[1]), Number(clock[2]));
  };

  app.post("/applications/closures", gate("applications.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody({ all: true });
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/applications/closures" }));
    }
    if (!once(viewer, "closures:new", body)) {
      setFlash(c, web, spent);
      return c.redirect("/applications/closures");
    }
    const startsAt = utcFrom(field(body, "from_date"), field(body, "from_time"));
    const endsAt = utcFrom(field(body, "until_date"), field(body, "until_time"));
    const result = await closureOps.scheduleClosure(client, viewer.member.id, web.guildId, {
      tracks: fields(body, "tracks").filter(isTrack),
      startsAt,
      endsAt,
      reason: field(body, "reason"),
      yearly: field(body, "yearly") === "1",
    });
    if (!result.ok) keepDraft(c, viewer, "/applications/closures", body);
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/applications/closures");
  });

  app.post("/applications/closures/:id/cancel", gate("applications.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/applications/closures" }));
    }
    if (!once(viewer, "closures:cancel", body)) {
      setFlash(c, web, spent);
      return c.redirect("/applications/closures");
    }
    const closure = closureStore.getClosure(Number(c.req.param("id")));
    const result =
      closure && closure.guildId === web.guildId
        ? await closureOps.cancelScheduledClosure(client, viewer.member.id, closure)
        : ({ ok: false, reason: "That closure isn't here." } as const);
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/applications/closures");
  });

  /*
   * The old per-status address, kept working.
   *
   * It is in the browser history of everybody who used the dashboard before
   * the filter bar arrived, and a bookmark that 404s is a worse answer than a
   * redirect nobody notices.
   */
  app.get("/applications/status/:status", gate("applications"), (c) => {
    const status = c.req.param("status") ?? "";
    if (!isStatus(status)) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    return c.redirect(`/applications?status=${status}`, 302);
  });

  app.get("/applications/:id", gate("applications"), async (c) => {
    const viewer = c.get("viewer");
    const application = store.getApplication(Number(c.req.param("id")));
    if (!application || application.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    noteView(viewer, "an application", `Application #${application.sequence}`);
    // One draft for the page, whichever of its forms it belongs to.
    const draft = drafts.take(viewer.session.id, `/applications/${application.id}`);

    const handlers = viewer.isManagement()
      ? handlerChoices(web.guildId, client.guilds.cache.get(web.guildId)?.ownerId ?? null)
      : [];
    const members = await memberNames([
      application.userId,
      application.claimedBy,
      application.interviewWith,
      ...store.getStatusHistory(application.id).map((entry) => entry.actorId),
      // Only those with no name on a file: everybody else is listed by it.
      ...handlers.filter((choice) => !choice.name).map((choice) => choice.userId),
    ]);

    return shell(
      c,
      `Application #${application.sequence}`,
      ApplicationDetail({
        application,
        members,
        answers: store.getAnswerMap(application.id),
        history: store.getStatusHistory(application.id),
        replies: store.getReplies(application.id),
        applicantMessages: publicStore.getApplicantMessages(application.id),
        names: mentionNames(),
        // Somebody who may only look gets the application without the controls.
        manage: !viewer.can("applications.work")
          ? null
          : ({
              application,
              viewerId: viewer.member.id,
              canDecide: viewer.can("applications.decide"),
              csrf: viewer.session.csrfToken,
              statusToken: issueActionToken(viewer, `status:${application.id}`),
              cannedTags: CANNED_REPLIES.map((reply) => `[${reply.key}]`),
              signingName: signingName(web.guildId, viewer.session.userId, viewer.member.displayName),
              defaultConsentUrl: store.getConfig(web.guildId).defaultConsentUrl,
              canDelete: viewer.isBoard(),
              members,
              canAssign: viewer.isManagement(),
              handlers,
              draft,
            } satisfies ManageProps),
        staffNames: new Map(
          [...new Set(store.getReplies(application.id).map((reply) => reply.actorId))].map((id) => {
            const record = store.getPersonnelRecord(web.guildId, id);
            return [id, (record && recordName(record)) || members.get(id) || id];
          }),
        ),
        caseNotes: {
          notes: caseNoteStore.notesFor(application.id),
          csrf: viewer.session.csrfToken,
          viewerId: viewer.member.id,
          canWrite: viewer.can("applications.work"),
          canDeleteAny: viewer.isManagement(),
          draft: draft?.form === `/applications/${application.id}/notes` ? (drafts.text(drafts.valuesFor(draft, `/applications/${application.id}/notes`), "body") ?? "") : null,
        },
        warning: (() => {
          if (application.status === "accepted") return null;
          const block = hiringBlocks.blockFor(web.guildId, hiringBlocks.candidateOf(application));
          return block ? HiringWarning({ block, board: viewer.isBoard() }) : null;
        })(),
        recordings: [
          await backgroundChecksFor(viewer, application, `/applications/${application.id}`),
          InterviewRecordings({
            application,
            recordings: store.getInterviewRecordings(application.id),
            members: await memberNames(
              store
                .getInterviewRecordings(application.id)
                .flatMap((recording) => [recording.heldBy, recording.filedBy]),
            ),
            canFile: viewer.can("applications.work"),
            viewerId: viewer.member.id,
            canRemoveAny: viewer.isManagement(),
            csrf: viewer.session.csrfToken,
          }),
        ],
      }),
    );
  });

  // -------------------------------------------------------------------------
  // The finished background check
  // -------------------------------------------------------------------------

  /** The application a background check route is about, or null where it isn't this server's. */
  const checkApplication = (c: Context) => {
    const application = store.getApplication(Number(c.req.param("id")));
    return application && application.guildId === web.guildId ? application : null;
  };

  /** Back to the page the form was on: the application, or the personnel file it became. */
  const checkBack = (body: FormBody, application: ApplicationRow) => {
    const back = field(body, "back");
    return /^\/(applications|personnel)\/\d+$/.test(back) ? back : `/applications/${application.id}`;
  };

  /** The section, for the application's page and the personnel file alike. */
  const backgroundChecksFor = async (viewer: Viewer, application: ApplicationRow, back: string) => {
    const files = checkStore.filesFor(application.id);
    return BackgroundChecks({
      application,
      files,
      members: await memberNames(files.map((file) => file.uploadedBy)),
      canUpload: viewer.can("applications.work"),
      viewerId: viewer.member.id,
      canRemoveAny: viewer.isManagement(),
      csrf: viewer.session.csrfToken,
      back,
    });
  };

  app.post("/applications/:id{[0-9]+}/check-files", gate("applications.work"), async (c) => {
    const viewer = c.get("viewer");
    // Read to the end before anything is answered, as for the website's
    // photos: the proxy in front turns an answer part-way through into a 502.
    const body = await c.req.parseBody({ all: true });
    const application = checkApplication(c);
    if (!application) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const back = checkBack(body, application);
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }

    const given = body.file;
    const files = (Array.isArray(given) ? given : given === undefined ? [] : [given]).filter(
      (one): one is File => one instanceof File,
    );
    const result = await uploadBackgroundCheck(
      client,
      viewer.member.id,
      application,
      await Promise.all(files.map(async (file) => ({ name: file.name, bytes: Buffer.from(await file.arrayBuffer()) }))),
      `${web.publicUrl}/applications/${application.id}#background-check`,
    );
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect(`${back}#background-check`);
  });

  /**
   * One file, to read in the browser or, with ?download=1, to save. For
   * whoever can open the application or the personnel file it belongs to, and
   * each opening is noted in the audit log, as reading a record is.
   */
  app.get("/applications/:id{[0-9]+}/check-files/:file{[0-9]+}", async (c) => {
    const viewer = c.get("viewer");
    if (!viewer.can("applications") && !viewer.can("personnel")) {
      c.status(403);
      return shell(c, "Not for you", Forbidden({ feature: "applications" }));
    }
    const application = checkApplication(c);
    const file = checkStore.getFile(Number(c.req.param("file")));
    const bytes = file ? checkStore.getFileBytes(file.id) : null;
    if (!application || !file || file.applicationId !== application.id || !bytes) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    // Personnel alone reaches it only through a personnel file: somebody
    // hired. Anyone else's record is for those who handle applications.
    if (!viewer.can("applications") && application.status !== "accepted") {
      c.status(403);
      return shell(c, "Not for you", Forbidden({ feature: "applications" }));
    }

    noteView(viewer, "a background check", `Application #${application.sequence}`);
    const plain = file.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    c.header("Content-Type", file.mime);
    c.header(
      "Content-Disposition",
      `${c.req.query("download") === "1" ? "attachment" : "inline"}; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    );
    c.header("Cache-Control", "private, no-store, max-age=0");
    c.header("X-Content-Type-Options", "nosniff");
    return c.body(new Uint8Array(bytes));
  });

  app.post("/applications/:id{[0-9]+}/check-files/:file{[0-9]+}/delete", gate("applications.work"), async (c) => {
    const viewer = c.get("viewer");
    const application = checkApplication(c);
    const file = checkStore.getFile(Number(c.req.param("file")));
    if (!application || !file || file.applicationId !== application.id) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const body = await c.req.parseBody();
    const back = checkBack(body, application);
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }
    // Your own, or management's, as with the interview logs.
    if (file.uploadedBy !== viewer.member.id && !viewer.isManagement()) {
      setFlash(c, web, { tone: "bad", lines: ["Only whoever uploaded it, or management, can take it off."] });
      return c.redirect(`${back}#background-check`);
    }
    const result = await removeBackgroundCheck(client, viewer.member.id, application, file);
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect(`${back}#background-check`);
  });

  // -------------------------------------------------------------------------
  // Interview recordings
  // -------------------------------------------------------------------------

  /**
   * The paste page, and the reason the whole feature exists.
   *
   * Reached from a link the bot hands out, because the alternative was asking
   * somebody to find the application on the dashboard by hand at the exact
   * moment they have a wall of text on their clipboard. Anybody arriving
   * without a session is sent to sign in and put back here afterwards, which
   * the middleware above already does for every page.
   */
  app.get("/applications/:id/recording", gate("applications.work"), (c) => {
    const viewer = c.get("viewer");
    const application = store.getApplication(Number(c.req.param("id")));
    if (!application || application.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const answers = store.getAnswerMap(application.id);

    return shell(
      c,
      `File the interview — #${application.sequence}`,
      RecordingForm({
        application,
        name:
          [answers.get("first_name"), answers.get("surname")]
            .filter(Boolean)
            .join(" ") || "No name given",
        heldBy: application.interviewWith ?? viewer.member.id,
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, `recording:${application.id}`),
        draft: drafts.take(
          viewer.session.id,
          `/applications/${application.id}/recording`,
        ),
      }),
    );
  });

  app.post("/applications/:id/recording", gate("applications.work"), async (c) => {
    const viewer = c.get("viewer");
    const application = store.getApplication(Number(c.req.param("id")));
    if (!application || application.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const back = `/applications/${application.id}/recording`;
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }

    // Single-use: a refresh would file the same log twice, and two copies of a
    // fifty-thousand-character scene is not a thing anybody spots quickly.
    if (!once(viewer, `recording:${application.id}`, body)) {
      setFlash(c, web, spent);
      return c.redirect(`/applications/${application.id}`);
    }

    const result = await recordingOps.fileRecording(
      client,
      viewer.member.id,
      application,
      {
        title: field(body, "title"),
        body: field(body, "body"),
        heldBy: field(body, "heldBy"),
        heldAt: field(body, "heldAt"),
      },
      `${web.publicUrl}/applications/${application.id}`,
    );

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });

    // The draft matters more here than anywhere else on the dashboard: what
    // was in that box may be the only copy of the interview left.
    if (!result.ok) keepDraft(c, viewer, back, body);

    return c.redirect(result.ok ? `/applications/${application.id}` : back);
  });

  app.post(
    "/applications/:id/recording/:recordingId/delete",
    gate("applications.work"),
    async (c) => {
      const viewer = c.get("viewer");
      const application = store.getApplication(Number(c.req.param("id")));
      const recording = store.getInterviewRecording(
        Number(c.req.param("recordingId")),
      );

      if (
        !application ||
        application.guildId !== web.guildId ||
        !recording ||
        recording.applicationId !== application.id
      ) {
        c.status(404);
        return shell(c, "Not found", NotFound({}));
      }

      const back = `/applications/${application.id}`;
      const body = await c.req.parseBody();

      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
      }

      /*
       * Your own, or management's.
       *
       * A mis-paste is the ordinary reason one of these comes off, and the
       * person who made it should not have to find a manager to undo it. Doing
       * it to somebody else's is a different act, and belongs with the people
       * who answer for the record.
       */
      if (recording.filedBy !== viewer.member.id && !viewer.isManagement()) {
        c.status(403);
        return shell(
          c,
          "Not for you",
          BoardOnly({ what: "Removing somebody else's interview recording" }),
        );
      }

      const result = recordingOps.removeRecording(
        client,
        viewer.member.id,
        application,
        recording,
      );

      setFlash(c, web, {
        tone: result.ok ? "ok" : "bad",
        lines: result.ok ? result.notes : [result.reason],
      });
      return c.redirect(back);
    },
  );

  /**
   * The board, and only the board.
   *
   * Checked on the confirmation page and again on the form it posts to.
   * Twice, because the first check only decides whether somebody is shown the
   * page — anybody who guesses the address of the second one has to be turned
   * away by the route itself.
   */
  const boardOnly = async (c: Context, next: Next) => {
    const viewer = c.get("viewer") as Viewer | undefined;
    if (!viewer?.isBoard()) {
      c.status(403);
      return shell(c, "Not for you", BoardOnly({ what: "Deleting a record" }));
    }
    return next();
  };

  app.get(
    "/applications/:id/delete",
    gate("applications"),
    boardOnly,
    async (c) => {
      const viewer = c.get("viewer");
      const application = store.getApplication(Number(c.req.param("id")));
      if (!application || application.guildId !== web.guildId) {
        c.status(404);
        return shell(c, "Not found", NotFound({}));
      }

      const answers = store.getAnswerMap(application.id);

      return shell(
        c,
        `Delete application #${application.sequence}`,
        DeleteApplication({
          application,
          name:
            [answers.get("first_name"), answers.get("surname")]
              .filter(Boolean)
              .join(" ") || "no name given",
          trail: store.countApplicationTrail(application.id),
          onRoster:
            application.status === "accepted" &&
            !EMPLOYMENT_STATUS_META[application.employmentStatus].former,
          csrf: viewer.session.csrfToken,
          token: issueActionToken(viewer, `delete:${application.id}`),
        }),
      );
    },
  );

  /*
   * Written out rather than going through `action` above, for two reasons: it
   * needs the board check on top of the feature, and when it succeeds there is
   * no record left to redirect back to.
   */
  app.post(
    "/applications/:id/delete",
    gate("applications"),
    boardOnly,
    async (c) => {
      const viewer = c.get("viewer");
      const application = store.getApplication(Number(c.req.param("id")));
      if (!application || application.guildId !== web.guildId) {
        c.status(404);
        return shell(c, "Not found", NotFound({}));
      }

      const back = `/applications/${application.id}`;
      const body = await c.req.parseBody();
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
      }

      // Single-use, like accepting is: the difference is that repeating this
      // one would delete whatever record has since taken the same address.
      if (!once(viewer, `delete:${application.id}`, body)) {
        setFlash(c, web, spent);
        return c.redirect(back);
      }

      // Checked here as well as in the browser. The tickbox is the last thing
      // between somebody and a deleted record, and a form posted from anywhere
      // else does not have one.
      if (field(body, "understood") !== "1") {
        setFlash(c, web, {
          tone: "bad",
          lines: ["Nothing was deleted — the confirmation box wasn't ticked."],
        });
        return c.redirect(`${back}/delete`);
      }

      const outcome = await deleteApplication(client, viewer.member.id, application, {
        removeThreads: field(body, "threads") === "1",
      });

      setFlash(c, web, {
        tone: outcome.ok ? "ok" : "bad",
        lines: outcome.ok ? outcome.notes : [outcome.reason],
      });

      return c.redirect(outcome.ok ? "/applications" : back);
    },
  );

  // -------------------------------------------------------------------------
  // Application actions
  // -------------------------------------------------------------------------

  /**
   * Wraps a mutating route.
   *
   * Checks the feature, the CSRF token and the record in one place, then does
   * post/redirect/get with the outcome in a flash cookie — so a refresh
   * re-renders the page rather than repeating the action.
   */
  /**
   * Parks a refused submission against the page it lands on.
   *
   * The page is where the reader is going; the form is where they were. Both
   * are needed, because a page carries several forms and only one of them has
   * anything to say.
   */
  const keepDraft = (c: Context, viewer: Viewer, page: string, body: FormBody) => {
    drafts.keep(viewer.session.id, page, new URL(c.req.url).pathname, body);
  };

  function action<T extends { id: number; guildId: string }>(
    section: string,
    path: string,
    feature: Access,
    find: (id: number) => T | null,
    run: (input: {
      c: Context;
      viewer: Viewer;
      record: T;
      body: Record<string, string | File>;
    }) => Promise<OpResult<unknown> | Response>,
  ): void {
    app.post(path, gate(feature), async (c) => {
      const viewer = c.get("viewer");
      // Each section looks its own record up: applications, incidents and
      // shifts have separate id spaces, and using one lookup for all three
      // would 404 on the wrong table.
      const record = find(Number(c.req.param("id")));

      if (!record || record.guildId !== web.guildId) {
        c.status(404);
        return shell(c, "Not found", NotFound({}));
      }

      const back = `/${section}/${record.id}`;
      const body = await c.req.parseBody();
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        // Deliberately not a redirect: c.redirect would overwrite the status,
        // and a refused write must not read as a 302 in the access log.
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
      }

      const outcome = await run({ c, viewer, record, body });
      if (outcome instanceof Response) return outcome;

      // What they typed goes with them. The page they are about to land on
      // picks it up as it renders, so a refused write costs a correction
      // rather than the whole thing over again.
      if (!outcome.ok) {
        keepDraft(c, viewer, back, body);
      }

      setFlash(c, web, {
        tone: outcome.ok ? "ok" : "bad",
        lines: outcome.ok ? outcome.notes : [outcome.reason],
      });
      return c.redirect(back);
    });
  }

  // -------------------------------------------------------------------------
  // The blacklist and the OOC ban list: the board's alone
  // -------------------------------------------------------------------------

  /** Shows a non-board viewer the door, on the page and on every form it posts to. */
  const boardsBlacklist = async (c: Context, next: Next) => {
    const viewer = c.get("viewer") as Viewer | undefined;
    if (!viewer?.isBoard()) {
      c.status(403);
      return shell(c, "Not for you", BoardOnly({ what: "The blacklist" }));
    }
    return next();
  };

  app.get("/blacklist", boardsBlacklist, async (c) => {
    const viewer = c.get("viewer");
    noteView(viewer, "the blacklist", "Blacklist");
    const blacklist = listBlocks(web.guildId, "blacklist");
    const ooc = listBlocks(web.guildId, "ooc");
    return shell(
      c,
      "Blacklist",
      HiringBlocksPage({
        blacklist,
        ooc,
        members: await memberNames(
          [...blacklist, ...ooc].flatMap((block) => [block.userId, block.addedBy, block.liftedBy]),
        ),
        csrf: viewer.session.csrfToken,
        draft: drafts.take(viewer.session.id, "/blacklist"),
      }),
    );
  });

  /** A board form: CSRF, the op, the draft kept on a refusal, and back. */
  const blacklistPost = (
    path: string,
    run: (input: { c: Context; viewer: Viewer; body: FormBody }) => Promise<{ back: string; outcome: OpResult<unknown> } | Response>,
  ) =>
    app.post(path, boardsBlacklist, async (c) => {
      const viewer = c.get("viewer");
      const body = await c.req.parseBody();
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/blacklist" }));
      }
      const result = await run({ c, viewer, body });
      if (result instanceof Response) return result;
      const { back, outcome } = result;
      if (!outcome.ok) keepDraft(c, viewer, back, body);
      setFlash(c, web, {
        tone: outcome.ok ? "ok" : "bad",
        lines: outcome.ok ? outcome.notes : [outcome.reason],
      });
      return c.redirect(back);
    });

  /** The personnel file a board form was sent from, or a 404. */
  const boardRecord = async (c: Context): Promise<ApplicationRow | Response> => {
    const record = store.getApplication(Number(c.req.param("id")));
    if (!record || record.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    return record;
  };

  blacklistPost("/blacklist/character", async ({ viewer, body }) => ({
    back: "/blacklist",
    outcome: await hiringBlocks.blacklistCharacter(client, viewer.member.id, web.guildId, {
      name: field(body, "name"),
      characterId: field(body, "character_id"),
      reason: typeof body.reason === "string" ? body.reason : "",
    }),
  }));

  blacklistPost("/blacklist/ooc", async ({ viewer, body }) => ({
    back: "/blacklist",
    outcome: await hiringBlocks.banOoc(client, viewer.member.id, web.guildId, {
      userId: field(body, "user_id"),
      name: field(body, "name"),
      reason: typeof body.reason === "string" ? body.reason : "",
    }),
  }));

  blacklistPost("/blacklist/:id/lift", async ({ c, viewer, body }) => {
    // Back to wherever the form was, so long as it's one of ours.
    const asked = field(body, "back");
    const back = asked === "/blacklist" || /^\/personnel\/\d+$/.test(asked) ? asked : "/blacklist";
    return {
      back,
      outcome: await hiringBlocks.liftHiringBlock(
        client,
        viewer.member.id,
        web.guildId,
        Number(c.req.param("id")),
        field(body, "note"),
      ),
    };
  });

  blacklistPost("/personnel/:id/blacklist", async ({ c, viewer, body }) => {
    const record = await boardRecord(c);
    if (record instanceof Response) return record;
    return {
      back: `/personnel/${record.id}`,
      outcome: await hiringBlocks.blacklistRecord(
        client,
        viewer.member.id,
        record,
        typeof body.reason === "string" ? body.reason : "",
      ),
    };
  });

  blacklistPost("/personnel/:id/oocban", async ({ c, viewer, body }) => {
    const record = await boardRecord(c);
    if (record instanceof Response) return record;
    return {
      back: `/personnel/${record.id}`,
      outcome: await hiringBlocks.banOoc(client, viewer.member.id, web.guildId, {
        userId: record.userId,
        name: record.oocInfo.forumName ?? record.oocInfo.discordName ?? "",
        reason: typeof body.reason === "string" ? body.reason : "",
      }),
    };
  });

  /**
   * Consumes a single-use token, or fails the action.
   *
   * Used where repeating the request would do real damage: granting roles a
   * second time, stripping them again, or DMing somebody twice.
   */
  function once(
    viewer: Viewer,
    purpose: string,
    body: FormBody,
  ): boolean {
    return consumeActionToken(viewer, purpose, field(body, "_action"));
  }

  /** The flash shown when a single-use token has already been spent. */
  const spent = { tone: "bad" as const, lines: ["That form had already been used. Open the page again."] };

  action("applications", "/applications/:id/claim", "applications.work", store.getApplication, async ({ viewer, record: application, body }) =>
    setClaim(client, viewer.member.id, application, field(body, "claiming") === "1"),
  );

  action("applications", "/applications/:id/status", "applications.work", store.getApplication, async ({ c, viewer, record: application, body }) => {
    // Single-use: accepting twice would grant roles twice and DM them twice.
    if (!once(viewer, `status:${application.id}`, body)) {
      setFlash(c, web, spent);
      return c.redirect(`/applications/${application.id}`);
    }

    const next = field(body, "status");
    if (!isStatus(next)) return fail("Unknown status.");

    return setStatus(client, viewer.member.id, application, next, field(body, "reason") || null);
  });

  /*
   * Checked inside the action rather than by a middleware like the board's:
   * a refusal here should land as a flash on the page they were already on,
   * not as a page telling somebody who can review applications that they are
   * in the wrong place.
   */
  action("applications", "/applications/:id/handler", "applications.work", store.getApplication, async ({ viewer, record: application, body }) => {
    if (!viewer.isManagement()) {
      return fail(
        "Handing applications out is management's. You can still claim or release this one yourself.",
      );
    }

    return assignHandler(
      client,
      viewer.member.id,
      application,
      field(body, "handler").trim() || null,
    );
  });

  action("applications", "/applications/:id/interview", "applications.work", store.getApplication, async ({ viewer, record: application, body }) =>
    setInterview(client, viewer.member.id, application, {
      when: field(body, "when"),
      withId: field(body, "with"),
      location: field(body, "location"),
      note: field(body, "note"),
    }),
  );

  action("applications", "/applications/:id/interview/clear", "applications.work", store.getApplication, async ({ viewer, record: application }) =>
    clearInterview(client, viewer.member.id, application),
  );

  action("applications", "/applications/:id/reply", "applications.work", store.getApplication, async ({ viewer, record: application, body }) =>
    sendReply(client, viewer.member.id, application, field(body, "body"), field(body, "reason") || null),
  );

  action("applications", "/applications/:id/hold", "applications.work", store.getApplication, async ({ viewer, record: application, body }) =>
    holdApplication(client, viewer.member.id, application, field(body, "reason")),
  );

  // Case notes: staff's own, never sent to the applicant.
  action("applications", "/applications/:id/notes", "applications.work", store.getApplication, async ({ viewer, record: application, body }) =>
    addCaseNote(client, {
      guildId: web.guildId,
      applicationId: application.id,
      authorId: viewer.member.id,
      authorName: signingName(web.guildId, viewer.session.userId, viewer.member.displayName),
      body: field(body, "body"),
    }),
  );

  action("applications", "/applications/:id/notes/:note{[0-9]+}/delete", "applications.work", store.getApplication, async ({ c, viewer, record: application }) =>
    deleteCaseNote(client, {
      guildId: web.guildId,
      applicationId: application.id,
      noteId: Number(c.req.param("note")),
      actorId: viewer.member.id,
      isManagement: viewer.isManagement(),
    }),
  );

  // Produces text to copy rather than changing anything, so it renders its
  // output directly instead of redirecting.
  action(
    "applications",
    "/applications/:id/background-check",
    "applications.work",
    store.getApplication,
    async ({ c, viewer, record: application, body }) => {
      const result = generateBackgroundCheck(client, viewer.member.id, application, {
        consentUrl: field(body, "consent_url"),
        signedBy: field(body, "signed_by"),
      });

      if (!result.ok) return result;

      return shell(
        c,
        "Criminal history request",
        BackgroundCheckOutput({ application, fields: result.value.fields }),
      );
    },
  );

  // -------------------------------------------------------------------------
  // Personnel
  // -------------------------------------------------------------------------

  const rosterCounts = (): Map<EmploymentStatus, number> => {
    const counts = new Map<EmploymentStatus, number>();
    for (const status of EMPLOYMENT_STATUSES) {
      counts.set(status, store.getRoster(web.guildId, status).length);
    }
    return counts;
  };

  /** Everybody still on the books, in the roster's own order. */
  const stillHere = (status?: EmploymentStatus) =>
    store
      .getRoster(web.guildId, status)
      .filter((record) => standingGroup(record.employmentStatus) !== "former");

  /** How many have left, for the button that leads to them. */
  const archivedCount = () =>
    store
      .getRoster(web.guildId)
      .filter((record) => standingGroup(record.employmentStatus) === "former")
      .length;

  /** The bulk controls, for a reader allowed them, with anything they'd typed. */
  const bulkFor = (viewer: Viewer, page: string) =>
    viewer.mayMassEdit()
      ? {
          csrf: viewer.session.csrfToken,
          draft: drafts.take(viewer.session.id, page),
          positions: positionNames(store.getConfig(web.guildId)),
        }
      : null;

  app.get("/personnel", gate("personnel"), (c) =>
    shell(
      c,
      "Personnel",
      Roster({
        entries: stillHere()
          .slice(0, 200)
          .map((record) => ({ record, name: displayName(record) })),
        counts: rosterCounts(),
        filter: null,
        archived: archivedCount(),
        bulk: bulkFor(c.get("viewer"), "/personnel"),
      }),
    ),
  );

  /*
   * Changing many records at once: a preview, then the change.
   *
   * The first post only reads — who, and what would happen to each — and
   * renders it with a single-use token. The second spends the token and does
   * it. The rank check is in the op for the second; the first checks it too so
   * nobody is shown a confirmation page for something they can't confirm.
   */
  const bulkFields = ["kind", "status", "position", "lateral", "track", "note", "measure", "target", "scope"] as const;

  /** Everybody who has left, optionally only one way of leaving. */
  const archived = (status?: EmploymentStatus) =>
    store
      .getRoster(web.guildId, status)
      .filter((record) => standingGroup(record.employmentStatus) === "former");

  app.post("/personnel/bulk", gate("personnel"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody({ all: true });

    const scope = field(body, "scope") === "archive" ? "archive" : "current";
    const filter = field(body, "filter");
    const status = isEmploymentStatus(filter) ? filter : undefined;
    const back =
      scope === "archive"
        ? status ? `/archive?standing=${status}` : "/archive"
        : status ? `/personnel/standing/${status}` : "/personnel";

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }

    if (!viewer.mayMassEdit()) {
      setFlash(c, web, {
        tone: "bad",
        lines: ["Changing records in bulk is for the Owner, the Co-Owner, and anybody with the Config permission."],
      });
      return c.redirect(back);
    }

    const action = bulkOps.readBulkAction({
      kind: field(body, "kind"),
      status: field(body, "status"),
      position: field(body, "position"),
      lateral: field(body, "lateral") === "1",
      track: field(body, "track"),
      note: field(body, "note"),
      measure: field(body, "measure"),
      target: field(body, "target"),
    });

    // "Everybody listed" means the list as it stands now, read again here
    // rather than trusted from the page.
    const ids =
      field(body, "everyone") === "1"
        ? (scope === "archive" ? archived(status) : stillHere(status))
            .slice(0, bulkOps.BULK_LIMIT)
            .map((record) => record.id)
        : fields(body, "ids").map(Number);

    const permitted =
      action.ok && !viewer.can(bulkOps.bulkAccess(action.value))
        ? fail<never>(`That needs **${accessName(bulkOps.bulkAccess(action.value))}**, which your position doesn't open.`)
        : action;
    const planned = permitted.ok ? bulkOps.previewBulk(web.guildId, ids, permitted.value, scope) : permitted;
    if (!planned.ok) {
      keepDraft(c, viewer, back, body);
      setFlash(c, web, { tone: "bad", lines: [planned.reason] });
      return c.redirect(back);
    }

    const carry: Record<string, string> = {};
    for (const name of bulkFields) {
      const value = field(body, name);
      if (value) carry[name] = value;
    }

    return shell(
      c,
      "Check before it's done",
      BulkPreview({
        description: bulkOps.describeBulk(planned.value.action),
        warning: planned.value.warning,
        danger: planned.value.danger,
        rows: planned.value.rows.map((row) => ({
          id: row.record.id,
          ref: `#${row.record.sequence}`,
          href: `/personnel/${row.record.id}`,
          name: displayName(row.record),
          change: row.change,
          applies: row.applies,
        })),
        carry,
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, "personnel:bulk"),
        back,
      }),
    );
  });

  app.post("/personnel/bulk/apply", gate("personnel"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody({ all: true });
    const back = safeReturnTo(field(body, "back"));

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }

    // Single-use: a refresh would run the whole list again — a second round
    // of notes on everybody's history, and a second DM wherever one goes.
    if (!once(viewer, "personnel:bulk", body)) {
      setFlash(c, web, spent);
      return c.redirect(back);
    }

    const action = bulkOps.readBulkAction({
      kind: field(body, "kind"),
      status: field(body, "status"),
      position: field(body, "position"),
      lateral: field(body, "lateral") === "1",
      track: field(body, "track"),
      note: field(body, "note"),
      measure: field(body, "measure"),
      target: field(body, "target"),
    });

    const result = !action.ok
      ? action
      : !viewer.can(bulkOps.bulkAccess(action.value))
        ? fail<never>(`That needs **${accessName(bulkOps.bulkAccess(action.value))}**, which your position doesn't open.`)
        : await bulkOps.applyBulk(
            client,
            viewer.member.id,
            web.guildId,
            fields(body, "ids").map(Number),
            action.value,
            field(body, "scope") === "archive" ? "archive" : "current",
          );

    setFlash(c, web, {
      tone: result.ok && result.value.failed === 0 ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    return c.redirect(back);
  });

  // --- Who can do what -----------------------------------------------------

  /*
   * Every permission, the positions that hold it and the people in them; or
   * one person and everything they can do. For whoever can see personnel
   * files or change positions: it's built from both.
   */
  app.get("/access", (c) => {
    const viewer = c.get("viewer");
    if (!viewer.can("personnel") && !viewer.can("config")) {
      c.status(403);
      return shell(c, "Not for you", Forbidden({ feature: "personnel" }));
    }
    const config = store.getConfig(web.guildId);
    const positions = positionNames(config);
    const people = stillHere()
      .map((record) => ({
        record,
        person: {
          recordId: record.id,
          name: recordName(record) || `Record #${record.sequence}`,
          positions: [record.currentPosition, record.alsoPosition].filter((name): name is string => Boolean(name)),
        } satisfies AccessPerson,
      }))
      .sort((a, b) => a.person.name.localeCompare(b.person.name));
    const held = new Map(people.map(({ record }) => {
      const set = new Set([...permissionsForPosition(config, record.currentPosition), ...permissionsForPosition(config, record.alsoPosition)]);
      return [record.id, set];
    }));
    const only = ACCESS_FEATURES.find((feature) => feature === c.req.query("only")) ?? "";

    const sections: AccessSection[] = [];
    if (!only) {
      sections.push({
        key: "rank",
        label: "Rank",
        description: "From the position alone, never a second job.",
        rows: POWERS.map((power) => ({
          key: `power-${power}`,
          label: POWER_META[power].label,
          description: POWER_META[power].description,
          positions: positions.filter((name) => positionHas(config, name, power)),
          people: people.filter(({ record }) => positionHas(config, record.currentPosition, power)).map(({ person }) => person),
        })),
      });
    }
    for (const feature of ACCESS_FEATURES) {
      if (only && feature !== only) continue;
      sections.push({
        key: feature,
        label: ACCESS_FEATURE_META[feature].label,
        description: ACCESS_FEATURE_META[feature].description,
        rows: ACCESS_PERMISSIONS.filter((meta) => meta.feature === feature).map((meta) => ({
          key: meta.key.replace(".", "-"),
          label: meta.label,
          description: meta.description,
          positions: positions.filter((name) => permissionsForPosition(config, name).has(meta.key)),
          people: people.filter(({ record }) => held.get(record.id)!.has(meta.key)).map(({ person }) => person),
        })),
      });
    }

    let chosen: PersonAccess | null = null;
    const picked = people.find(({ record }) => String(record.id) === c.req.query("person"));
    if (picked) {
      const mine = held.get(picked.record.id)!;
      const fromPosition = permissionsForPosition(config, picked.record.currentPosition);
      chosen = {
        person: picked.person,
        features: ACCESS_FEATURES.map((feature) => ({
          feature,
          actions: ACCESS_PERMISSIONS.filter((meta) => meta.feature === feature && mine.has(meta.key)).map((meta) => meta.label),
        })).filter((entry) => entry.actions.length > 0),
        powers: POWERS.filter((power) => positionHas(config, picked.record.currentPosition, power)).map((power) => POWER_META[power].label),
        viaSecond: ACCESS_PERMISSIONS.filter((meta) => mine.has(meta.key) && !fromPosition.has(meta.key)).map((meta) => meta.label),
      };
    }

    return shell(
      c,
      "Who can do what",
      AccessPage({
        sections,
        people: people.map(({ person }) => person),
        chosen,
        only,
        strict: config.strictPermissions === 1,
        canEdit: viewer.can("config"),
        features: ACCESS_FEATURES.map((key) => ({ key, label: ACCESS_FEATURE_META[key].label })),
      }),
    );
  });

  // --- Search everything ---------------------------------------------------

  /*
   * One box in the top bar. Each group is searched only for somebody who can
   * open what's in it, and everything is read live, so it's never behind.
   */
  app.get("/search", (c) => {
    const viewer = c.get("viewer");
    const query = (c.req.query("q") ?? "").trim().slice(0, 100);
    const words = searchWords(query);
    const tooShort = query !== "" && query.replace(/\s/g, "").length < 2;
    const groups: SearchGroup[] = [];
    const PER_GROUP = 8;
    const group = (key: string, label: string, iconName: IconName, hits: SearchHit[], seeAll?: string) =>
      groups.push({ key, label, icon: iconName, hits: hits.slice(0, PER_GROUP), more: hits.length > PER_GROUP, seeAll });

    if (words.length > 0 && !tooShort) {
      if (viewer.can("personnel")) {
        const hits: SearchHit[] = [];
        for (const record of store.getRoster(web.guildId)) {
          const name = recordName(record) || `Record #${record.sequence}`;
          if (!matches(words, name, record.currentPosition, record.alsoPosition, record.userId, `#${record.sequence}`)) continue;
          const standing = EMPLOYMENT_STATUS_META[record.employmentStatus];
          hits.push({
            title: name,
            href: `/personnel/${record.id}`,
            meta: [record.currentPosition, record.alsoPosition ? `also ${record.alsoPosition}` : null, standing.label].filter(Boolean).join(" · "),
          });
        }
        group("people", "People", "roster", hits);
      }

      if (viewer.can("applications")) {
        const hits: SearchHit[] = [];
        for (const application of store.getApplicationsForGuild(web.guildId, 1000)) {
          if (application.status === "accepted") continue; // they're under People
          const name = recordName(application) || "Unnamed";
          if (!matches(words, name, application.userId, `#${application.id}`, application.track)) continue;
          hits.push({
            title: `${name} · application #${application.id}`,
            href: `/applications/${application.id}`,
            meta: `${STATUS_META[application.status].label} · ${application.track}`,
          });
        }
        group("applications", "Applications", "applications", hits);
      }

      {
        const hits = deskStore
          .listNotices(web.guildId, { query, limit: PER_GROUP + 1 })
          .map((notice): SearchHit => {
            const meta = recordsDesk.isNoticeKind(notice.kind) ? recordsDesk.NOTICE_KIND_META[notice.kind] : recordsDesk.NOTICE_KIND_META.notice;
            return {
              title: `${meta.title} #${notice.sequence}: ${notice.employeeName}`,
              href: `/records-desk/${notice.id}`,
              meta: notice.employeePosition ?? undefined,
            };
          });
        group("desk", "Records Desk", "records", hits, `/records-desk?q=${encodeURIComponent(query)}`);
      }

      if (viewer.can("events")) {
        const hits: SearchHit[] = [];
        for (const registration of registrationStore.listRegistrations(web.guildId)) {
          if (matches(words, registration.title, registration.slug)) {
            hits.push({ title: registration.title, href: `/registrations/${registration.id}`, meta: "Registration" });
          }
          const answers = registrationForms.answersForRegistration(registration.id);
          for (const entry of registrationStore.listEntries(registration.id)) {
            const said = [...(answers.get(entry.id)?.values() ?? [])].join(" · ");
            if (!matches(words, entry.name, entry.number === null ? null : `#${entry.number}`, said)) continue;
            hits.push({
              title: `${entry.name}${entry.number === null ? "" : ` · #${entry.number}`}`,
              href: `/registrations/${registration.id}#entry-${entry.id}`,
              meta: `Entry in ${registration.title}${entry.status === "cancelled" ? " · cancelled" : ""}`,
              snippet: matches(words, entry.name) ? undefined : snippetOf(said, words),
            });
          }
        }
        group("registrations", "Registrations and entries", "events", hits);
      }

      if (viewer.can("farmtasks")) {
        const hits = store
          .getFarmTasks(web.guildId, 1000)
          .filter((task) => matches(words, task.title, task.category, task.location, `#${task.id}`))
          .map((task): SearchHit => ({
            title: task.title,
            href: `/farm/${task.id}`,
            meta: [task.category ?? "Everything else", task.location, task.pay > 0 ? `pays ${formatMoney(task.pay)}` : null, task.enabled ? null : "paused"]
              .filter(Boolean)
              .join(" · "),
          }));
        group("farm", "Farm jobs", "farm", hits);
      }

      if (viewer.can("incidents")) {
        const hits = store
          .getIncidents(web.guildId, undefined, 1000)
          .filter((incident) => matches(words, incident.title, incident.location, incident.involved, incident.description, `#${incident.sequence}`))
          .map((incident): SearchHit => ({
            title: `#${incident.sequence} ${incident.title}`,
            href: `/incidents/${incident.id}`,
            meta: incident.status,
            snippet: matches(words, incident.title) ? undefined : snippetOf(incident.description, words),
          }));
        group("incidents", "Incidents", "incidents", hits);
      }

      {
        const hits = readablePolicies(viewer)
          .visible.filter((policy) => policy.state !== "retired" || viewer.can("policies"))
          .filter((policy) => matches(words, policy.title, policy.summary, policy.category, policy.body))
          .map((policy): SearchHit => ({
            title: policy.title,
            href: `/policies/${policy.id}`,
            meta: [policy.category, policy.state === "published" ? null : policy.state].filter(Boolean).join(" · ") || undefined,
            snippet: matches(words, policy.title) ? undefined : snippetOf(policy.summary && matches(words, policy.summary) ? policy.summary : policy.body, words),
          }));
        group("policies", "Policies", "policies", hits);
      }

      {
        const boxes = mailOps.mailboxesFor(web.guildId, mailReader(viewer));
        const byId = new Map(boxes.map((box) => [box.id, box]));
        const hits = mailStore.searchMail(boxes.map((box) => box.id), query, PER_GROUP + 1).map((item): SearchHit => {
          const box = byId.get(item.mailboxId)!;
          return {
            title: item.message.subject || "(no subject)",
            href: `/mail/${box.id}/${mailOps.folderSlug(item.folder)}?m=${item.id}`,
            meta: `${item.folder === "sent" || item.folder === "drafts" ? "To " + (item.message.recipients[0]?.address ?? "nobody yet") : "From " + item.message.fromName} · ${box.address} · ${mailOps.folderLabel(item.folder)}`,
            snippet: snippetOf(item.message.body, words),
          };
        });
        group("mail", "Mail", "mail", hits);
      }
    }

    return shell(c, query ? `Search: ${query}` : "Search", SearchPage({ query, groups, tooShort }));
  });

  // --- The Records Desk ---------------------------------------------------

  /*
   * The desk is open to everybody signed in: it's the market's public record
   * of who holds what. Hidden entries are the exception, seen only by whoever
   * can bring them back.
   */
  app.get("/records-desk", (c) => {
    const viewer = c.get("viewer");
    // Anything filed since the last minute's sweep, so the desk is never behind.
    recordsDesk.syncRecordsDesk(client, web.guildId);
    const asked = c.req.query("category") ?? "";
    const category = recordsDesk.NOTICE_CATEGORIES.find((entry) => entry.key === asked)?.key ?? null;
    const query = (c.req.query("q") ?? "").slice(0, 80);
    const includeHidden = c.req.query("hidden") === "1" && viewer.can("personnel.edit");
    return shell(
      c,
      "Records Desk",
      RecordsDeskList({
        notices: deskStore.listNotices(web.guildId, {
          kinds: category ? recordsDesk.kindsIn(category) : undefined,
          query,
          includeHidden,
        }),
        category,
        query,
        includeHidden,
        canManage: viewer.can("personnel.edit"),
      }),
    );
  });

  app.get("/records-desk/new", gate("personnel.edit"), (c) => {
    const viewer = c.get("viewer");
    const people = store
      .getRoster(web.guildId)
      .filter((record) => !EMPLOYMENT_STATUS_META[record.employmentStatus].former)
      .map((record) => ({
        id: record.id,
        label: `${recordName(record) || `Record #${record.sequence}`}${record.currentPosition ? ` — ${record.currentPosition}` : ""}`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return shell(
      c,
      "Add an entry",
      NoticeForm({
        people,
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, "records:new"),
        draft: drafts.take(viewer.session.id, "/records-desk/new"),
      }),
    );
  });

  app.post("/records-desk/new", gate("personnel.edit"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/records-desk/new" }));
    }
    if (!once(viewer, "records:new", body)) {
      setFlash(c, web, spent);
      return c.redirect("/records-desk");
    }
    const result = recordsDesk.addNoticeByHand(client, viewer.member.id, web.guildId, {
      applicationId: Number(field(body, "application_id")),
      kind: field(body, "kind"),
      reason: field(body, "reason"),
      details: field(body, "details"),
      date: field(body, "date"),
    });
    if (!result.ok) keepDraft(c, viewer, "/records-desk/new", body);
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect(result.ok ? `/records-desk/${result.value.id}` : "/records-desk/new");
  });

  /*
   * One notice, open to everybody signed in, like the desk. A hidden one is
   * gone for everybody but whoever can bring it back, so it reads as not
   * found rather than as something being kept from them.
   */
  app.get("/records-desk/:id", (c) => {
    const viewer = c.get("viewer");
    const notice = deskStore.getNotice(Number(c.req.param("id")));
    if (!notice || notice.guildId !== web.guildId || (notice.hidden && !viewer.can("personnel.edit"))) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const staff = viewer.can("personnel");
    return shell(
      c,
      recordsDesk.noticeHeading(notice),
      NoticeView({
        notice,
        organisation: store.getConfig(web.guildId).organisationName,
        manage: viewer.can("personnel.edit") ? { csrf: viewer.session.csrfToken } : null,
        canSeeFile: staff,
      }),
    );
  });

  for (const [verb, hidden] of [["hide", true], ["show", false]] as const) {
    app.post(`/records-desk/:id/${verb}`, gate("personnel.edit"), async (c) => {
      const viewer = c.get("viewer");
      const notice = deskStore.getNotice(Number(c.req.param("id")));
      if (!notice || notice.guildId !== web.guildId) {
        c.status(404);
        return shell(c, "Not found", NotFound({}));
      }
      const body = await c.req.parseBody();
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: `/records-desk/${notice.id}` }));
      }
      const result = recordsDesk.setNoticeHidden(client, viewer.member.id, notice, hidden);
      setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
      return c.redirect(`/records-desk/${notice.id}`);
    });
  }

  // --- Mail ----------------------------------------------------------------

  /** Who's reading, for the mail rules: their file, and whether they open every team mailbox. */
  function mailReader(viewer: Viewer): mailOps.MailReader {
    return { record: viewer.record(), admin: viewer.isBoard() || viewer.can("config") };
  }

  /**
   * A mailbox this reader may open, or null. Somebody else's mailbox reads as
   * not found, not as forbidden: there's nothing to say about whose it is.
   */
  function openMailbox(c: Context, raw: string | undefined): mailStore.Mailbox | null {
    const box = mailStore.getMailbox(Number(raw));
    if (!box || box.guildId !== web.guildId || !mailOps.canOpen(mailReader(c.get("viewer")), box)) return null;
    return box;
  }

  const noMailbox = (c: Context) => {
    c.status(404);
    return shell(c, "Not found", NotFound({}));
  };

  /** Where to go back to after a mail action: somewhere in the same mailbox. */
  const mailBack = (box: mailStore.Mailbox, back: string) =>
    back.startsWith(`/mail/${box.id}/`) && !back.startsWith("//") ? back : `/mail/${box.id}/inbox`;

  const mailFilter = (raw: string | undefined): mailStore.ListFilter =>
    raw === "unread" || raw === "flagged" ? raw : "all";

  const COMPOSE_MODES: mailOps.ComposeMode[] = ["new", "reply", "replyall", "forward", "draft"];

  /** A page of mail: the panes for one folder, and whatever's open on the right. */
  async function mailPage(
    c: Context,
    box: mailStore.Mailbox,
    folder: string,
    side?: (place: MailPlace) => MailSide,
  ): Promise<Response> {
    const viewer = c.get("viewer");
    const place: MailPlace = {
      base: "/mail",
      box,
      folder,
      filter: mailFilter(c.req.query("f")),
      query: (c.req.query("q") ?? "").slice(0, 80),
    };

    let compose: Parameters<typeof MailPage>[0]["compose"] = null;
    let selected: mailStore.ItemWithMessage | null = null;
    let earlier: mailStore.MailMessage[] = [];
    const asked = c.req.query("compose") as mailOps.ComposeMode | undefined;
    if (!side && asked && COMPOSE_MODES.includes(asked)) {
      const of = c.req.query("of") ? mailStore.getItem(Number(c.req.query("of"))) : null;
      const item = of && of.mailboxId === box.id ? of : null;
      let start = mailOps.composeStart(box, item ? asked : "new", item);
      // A send that was refused comes back as it was left.
      // Kept under the page it comes back to; the form is the one that sent it.
      const kept = drafts.valuesFor(drafts.take(viewer.session.id, `/mail/${box.id}/compose`), `/mail/${box.id}/send`);
      const text = (name: string) => drafts.text(kept, name);
      if (Object.keys(kept).length > 0) {
        start = {
          to: text("to") ?? "",
          cc: text("cc") ?? "",
          subject: text("subject") ?? "",
          body: text("body") ?? "",
          importance: text("importance") === "high" ? "high" : "normal",
          inReplyTo: Number(text("in_reply_to")) || null,
          draftItemId: Number(text("draft")) || null,
        };
      }
      compose = {
        mode: item ? asked : start.draftItemId ? "draft" : "new",
        start,
        token: issueActionToken(viewer, `mail:${box.id}`),
        book: mailOps.addressBook(web.guildId, { outsider: false }),
      };
    } else if (!side && c.req.query("m")) {
      selected = mailOps.openItem(box, Number(c.req.query("m")));
      if (selected) {
        const at = selected.message.sentAt ?? selected.message.createdAt;
        earlier = mailStore
          .threadFor(box.id, web.guildId, selected.message.threadKey)
          .filter((message) => message.id !== selected!.messageId && (message.sentAt ?? 0) <= at);
      }
    }

    return shell(
      c,
      selected ? selected.message.subject || "Mail" : `${mailOps.folderLabel(folder)} · ${box.address}`,
      MailPage({
        place,
        boxes: mailOps.mailboxesFor(web.guildId, mailReader(viewer)),
        folders: mailStore.listFolders(box.id),
        unread: mailStore.unreadByFolder(box.id),
        counts: mailStore.countByFolder(box.id),
        items: mailStore.listItems(box.id, folder, { filter: place.filter, query: place.query }),
        selected,
        earlier,
        compose,
        csrf: viewer.session.csrfToken,
        setupHref: viewer.can("config") ? "/mail/setup" : null,
        side: side ? side(place) : undefined,
        now: Date.now(),
      }),
      { wide: true },
    );
  }

  app.get("/mail", (c) => {
    const viewer = c.get("viewer");
    const boxes = mailOps.mailboxesFor(web.guildId, mailReader(viewer));
    if (boxes.length === 0) {
      return shell(c, "Mail", NoMailbox({ setupHref: viewer.can("config") ? "/mail/setup" : null }));
    }
    return c.redirect(`/mail/${boxes[0]!.id}/inbox`);
  });

  app.get("/mail/setup", gate("config"), (c) => {
    const viewer = c.get("viewer");
    const config = store.getConfig(web.guildId);
    const guild = client.guilds.cache.get(web.guildId) ?? null;
    return shell(
      c,
      "Mail setup",
      MailSetup({
        staffDomain: mailOps.staffDomain(config),
        domainSetting: config.mailDomain,
        guestDomain: mailOps.guestDomain(config),
        teams: mailStore
          .listMailboxes(web.guildId, { kind: "shared" })
          .map((box) => ({ box, positions: mailStore.positionsFor(box.id) })),
        positions: positionNames(config),
        channels: choicesFor(guild, "text"),
        csrf: viewer.session.csrfToken,
      }),
    );
  });

  /** A Setup form: checked, done, and back to Setup with what happened. */
  function mailSetupAction(path: string, run: (c: Context, body: FormBody) => OpResult<unknown> | Response) {
    app.post(path, gate("config"), async (c) => {
      const viewer = c.get("viewer");
      const body = await c.req.parseBody({ all: true });
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/mail/setup" }));
      }
      const result = run(c, body);
      if (result instanceof Response) return result;
      setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
      return c.redirect("/mail/setup");
    });
  }

  const teamInput = (body: FormBody): mailOps.TeamInput => ({
    local: field(body, "local"),
    displayName: field(body, "display_name"),
    positions: fields(body, "positions").filter(Boolean),
    alertChannelId: field(body, "alert_channel_id"),
  });

  mailSetupAction("/mail/setup/domains", (c, body) =>
    mailOps.setDomains(client, c.get("viewer").member.id, web.guildId, { staff: field(body, "staff"), guest: field(body, "guest") }),
  );
  mailSetupAction("/mail/setup/teams", (c, body) =>
    mailOps.createTeamMailbox(client, c.get("viewer").member.id, web.guildId, teamInput(body)),
  );
  mailSetupAction("/mail/setup/teams/:id", (c, body) => {
    const box = mailStore.getMailbox(Number(c.req.param("id")));
    if (!box || box.guildId !== web.guildId) return { ok: false as const, reason: "That mailbox isn't here." };
    return mailOps.updateTeamMailbox(client, c.get("viewer").member.id, box, teamInput(body));
  });
  mailSetupAction("/mail/setup/teams/:id/delete", (c, body) => {
    const box = mailStore.getMailbox(Number(c.req.param("id")));
    if (!box || box.guildId !== web.guildId) return { ok: false as const, reason: "That mailbox isn't here." };
    if (field(body, "confirm") !== "1") return { ok: false as const, reason: "Tick the box to confirm it." };
    return mailOps.deleteTeamMailbox(client, c.get("viewer").member.id, box);
  });

  app.get("/mail/:box", (c) => c.redirect(`/mail/${c.req.param("box")}/inbox`));

  app.get("/mail/:box/options", async (c) => {
    const box = openMailbox(c, c.req.param("box"));
    if (!box) return noMailbox(c);
    return mailPage(c, box, "inbox", (place) =>
      MailboxOptions({ place, csrf: c.get("viewer").session.csrfToken, alertsPossible: box.kind === "person" }),
    );
  });

  app.get("/mail/:box/:folder", async (c) => {
    const box = openMailbox(c, c.req.param("box"));
    if (!box) return noMailbox(c);
    const folder = mailOps.folderKey(c.req.param("folder"), box.id);
    if (!folder) return c.redirect(`/mail/${box.id}/inbox`);
    return mailPage(c, box, folder);
  });

  /** A mailbox's form: the mailbox opened, the form checked, then the work. */
  function mailAction(
    path: string,
    run: (c: Context, box: mailStore.Mailbox, body: FormBody) => { result: OpResult<unknown>; to: string },
  ) {
    app.post(path, async (c) => {
      const viewer = c.get("viewer");
      const box = openMailbox(c, c.req.param("box"));
      if (!box) return noMailbox(c);
      const body = await c.req.parseBody({ all: true });
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: `/mail/${box.id}/inbox` }));
      }
      const { result, to } = run(c, box, body);
      setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
      return c.redirect(to);
    });
  }

  app.post("/mail/:box/send", async (c) => {
    const viewer = c.get("viewer");
    const box = openMailbox(c, c.req.param("box"));
    if (!box) return noMailbox(c);
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: `/mail/${box.id}/inbox` }));
    }
    const back = mailBack(box, field(body, "back"));
    if (!once(viewer, `mail:${box.id}`, body)) {
      setFlash(c, web, spent);
      return c.redirect(back);
    }
    const input: mailOps.Composed = {
      to: field(body, "to"),
      cc: field(body, "cc"),
      subject: field(body, "subject"),
      body: field(body, "body"),
      importance: field(body, "importance") === "high" ? "high" : "normal",
      inReplyTo: Number(field(body, "in_reply_to")) || null,
      draftItemId: Number(field(body, "draft")) || null,
    };
    const writer: mailOps.Writer = { userId: viewer.member.id, rules: { outsider: false } };
    if (field(body, "do") === "draft") {
      const saved = mailOps.saveDraft(box, input, writer);
      setFlash(c, web, { tone: saved.ok ? "ok" : "bad", lines: saved.ok ? saved.notes : [saved.reason] });
      return c.redirect(saved.ok ? `/mail/${box.id}/drafts?compose=draft&of=${saved.value.id}` : back);
    }
    const sent = mailOps.send(client, box, input, writer);
    if (!sent.ok) {
      keepDraft(c, viewer, `/mail/${box.id}/compose`, body);
      setFlash(c, web, { tone: "bad", lines: [sent.reason] });
      return c.redirect(`${back}${back.includes("?") ? "&" : "?"}compose=new`);
    }
    setFlash(c, web, { tone: "ok", lines: sent.notes });
    return c.redirect(back);
  });

  mailAction("/mail/:box/act", (_c, box, body) => {
    const ids = fields(body, "ids").map(Number).filter((id) => id > 0);
    const verb = field(body, "do") as mailOps.ItemAction;
    const known: mailOps.ItemAction[] = ["read", "unread", "flag", "unflag", "archive", "delete", "restore", "move"];
    const result = known.includes(verb) ? mailOps.actOn(box, ids, verb, field(body, "to")) : ({ ok: false, reason: "Pick what to do." } as const);
    return { result, to: mailBack(box, field(body, "back")) };
  });

  mailAction("/mail/:box/folders", (_c, box, body) => {
    const made = mailOps.createFolder(box, field(body, "name"));
    return { result: made, to: made.ok ? `/mail/${box.id}/f${made.value.id}` : `/mail/${box.id}/inbox` };
  });
  mailAction("/mail/:box/folders/:id/rename", (c, box, body) => ({
    result: mailOps.renameFolder(box, Number(c.req.param("id")), field(body, "name")),
    to: `/mail/${box.id}/f${c.req.param("id")}`,
  }));
  mailAction("/mail/:box/folders/:id/delete", (c, box) => ({
    result: mailOps.deleteFolder(box, Number(c.req.param("id"))),
    to: `/mail/${box.id}/inbox`,
  }));
  mailAction("/mail/:box/empty", (_c, box) => ({ result: mailOps.emptyDeleted(box), to: `/mail/${box.id}/deleted` }));
  mailAction("/mail/:box/options", (_c, box, body) => ({
    result: mailOps.saveMailboxSettings(box, {
      signature: field(body, "signature"),
      notify: fields(body, "notify").includes("1"),
    }),
    to: `/mail/${box.id}/options`,
  }));

  // --- Partner agencies ----------------------------------------------------

  /** Which of the Agencies tabs a reader may open. */
  const agencyTabs = (viewer: Viewer) => ({ people: viewer.can("personnel"), setup: viewer.can("config") });

  app.get("/agencies", async (c, next) => {
    // Somebody holding only the configuration gets the tab that's theirs.
    const viewer = c.get("viewer");
    if (!viewer.can("personnel") && viewer.can("config")) return c.redirect("/agencies/setup");
    return next();
  });

  app.get("/agencies", gate("personnel"), async (c) => {
    const viewer = c.get("viewer");
    const asked = Number(c.req.query("days") ?? "30");
    const days = AGENCY_PERIODS.some((p) => p.days === asked) ? asked : 30;
    const onFile = agencyMembers.listMembers(web.guildId);
    const contributions = agencyMembers.contributions(web.guildId, days ? Date.now() - days * 86_400_000 : 0);
    return shell(
      c,
      "Partner agencies",
      AgenciesPage({
        agencies: agencyNames(store.getConfig(web.guildId)),
        onFile,
        contributions,
        days,
        names: await memberNames([...onFile.map((m) => m.userId), ...contributions.map((row) => row.userId)]),
        manage: viewer.can("personnel.positions")
          ? {
              csrf: viewer.session.csrfToken,
              token: issueActionToken(viewer, "agency:new"),
              draft: drafts.take(viewer.session.id, "/agencies"),
            }
          : null,
        open: agencyTabs(viewer),
      }),
      { wide: true },
    );
  });

  // Setting the agencies up: the Settings section, as a tab here. It saves
  // through /settings/agencies, which brings you back.
  app.get("/agencies/setup", gate("config"), (c) => {
    const viewer = c.get("viewer");
    const section = findSection("agencies")!;
    return shell(
      c,
      "Partner agencies",
      AgencySetupPage({
        section,
        config: store.getConfig(web.guildId),
        csrf: viewer.session.csrfToken,
        choices: sectionChoices(section),
        draft: drafts.take(viewer.session.id, section.home!),
        open: agencyTabs(viewer),
      }),
    );
  });

  app.post("/agencies/new", gate("personnel.positions"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/agencies" }));
    }
    if (!once(viewer, "agency:new", body)) {
      setFlash(c, web, spent);
      return c.redirect("/agencies");
    }
    const result = await agencyOps.addAgencyMember(client, viewer.member.id, web.guildId, {
      agency: field(body, "agency"),
      userId: field(body, "user_id"),
      name: field(body, "name"),
      note: field(body, "note"),
      giveRoles: field(body, "roles") === "1",
    });
    if (!result.ok) keepDraft(c, viewer, "/agencies", body);
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/agencies");
  });

  app.post("/agencies/:id/remove", gate("personnel.positions"), async (c) => {
    const viewer = c.get("viewer");
    const member = agencyMembers.getMember(Number(c.req.param("id")));
    if (!member || member.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/agencies" }));
    }
    const result = await agencyOps.removeAgencyMember(client, viewer.member.id, member, field(body, "roles") === "1");
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/agencies");
  });

  app.get("/personnel/new", gate("personnel.positions"), (c) => {
    const viewer = c.get("viewer");
    return shell(
      c,
      "Add to the roster",
      AddToRoster({
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, "personnel:new"),
        draft: drafts.take(viewer.session.id, "/personnel/new"),
        paid: paidPositions(store.getConfig(web.guildId)),
        exempt: exemptPositions(store.getConfig(web.guildId)),
        volunteer: volunteerPositions(store.getConfig(web.guildId)),
      }),
    );
  });

  app.post("/personnel/new", gate("personnel.positions"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/personnel/new" }));
    }

    // A refresh would open a second record for the same person, which splits
    // their history in two. The op refuses a duplicate as well, so this is the
    // belt to that pair of braces.
    if (!once(viewer, "personnel:new", body)) {
      setFlash(c, web, spent);
      return c.redirect("/personnel");
    }

    const result = await personnelOps.addToRoster(
      client,
      viewer.member.id,
      web.guildId,
      {
        userId: field(body, "user_id"),
        track: field(body, "track"),
        position: field(body, "position"),
        fullName: field(body, "full_name"),
        dob: field(body, "dob"),
        phone: field(body, "phone"),
        address: field(body, "address"),
        city: field(body, "city"),
        state: field(body, "state"),
        routingNumber: field(body, "routing"),
        employmentStatus: field(body, "employment_status"),
        ooc: {
          forumName: field(body, "ooc_forum"),
          discordName: field(body, "ooc_discord"),
          timezone: field(body, "ooc_timezone"),
        },
        note: field(body, "note"),
        askDetails: field(body, "ask_details") === "1",
      },
    );

    if (!result.ok) keepDraft(c, viewer, "/personnel/new", body);

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    return c.redirect(
      result.ok ? `/personnel/${result.value.id}` : "/personnel/new",
    );
  });

  /**
   * Approving or declining a leave that was waiting.
   *
   * Keyed on the request rather than the record, because that is what is being
   * decided — and the token is issued against the record, so a form from one
   * person's page cannot decide somebody else's request.
   */
  app.post("/personnel/leave/:id", gate("personnel.standing"), async (c) => {
    const viewer = c.get("viewer");
    const leave = store.getLeaveRequest(Number(c.req.param("id")));

    if (!leave || leave.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const back = `/personnel/${leave.applicationId}`;
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }

    // Single-use: deciding twice would DM them twice and log two decisions on
    // one request.
    if (!once(viewer, `leave:${leave.applicationId}`, body)) {
      setFlash(c, web, spent);
      return c.redirect(back);
    }

    const result = await employmentOps.decideLeave(
      client,
      viewer.member.id,
      leave,
      field(body, "decision") === "approve",
      field(body, "note") || null,
    );

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    return c.redirect(back);
  });

  app.get("/personnel/standing/:status", gate("personnel"), (c) => {
    const status = c.req.param("status") ?? "";
    if (!isEmploymentStatus(status)) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    // A standing nobody on this page can be in any more. Sent to the archive
    // rather than shown an empty table: it is where those records went, and a
    // bookmark from before they moved should still land on them.
    if (standingGroup(status) === "former") {
      return c.redirect(`/archive?standing=${status}`, 302);
    }

    return shell(
      c,
      "Personnel",
      Roster({
        entries: stillHere(status)
          .slice(0, 200)
          .map((record) => ({ record, name: displayName(record) })),
        counts: rosterCounts(),
        filter: status,
        archived: archivedCount(),
        bulk: bulkFor(c.get("viewer"), `/personnel/standing/${status}`),
      }),
    );
  });

  /*
   * The activity page.
   *
   * Registered before `/personnel/:id` is irrelevant — it has its own
   * address — but it sits here because it is the personnel section's other
   * half: the roster says who works here, this says who has been about.
   */
  /**
   * Quietest first, with never-seen above the rest.
   *
   * The question the page answers is who has gone missing, and the answer
   * should not need scrolling to. Somebody never seen at all sorts to the top:
   * there is nothing to compare, and it is the row most likely to be a mistake
   * on a record.
   */
  function quietestFirst(people: PersonActivity[]): PersonActivity[] {
    return [...people].sort((one, two) => {
      if (one.lastSeenAt === null) return two.lastSeenAt === null ? 0 : -1;
      if (two.lastSeenAt === null) return 1;
      return one.lastSeenAt - two.lastSeenAt;
    });
  }

  app.get("/activity", gate("personnel"), async (c) => {
    const viewer = c.get("viewer");

    const days = readWindow(c.req.query("days"));
    const byName = c.req.query("sort") === "name";

    const askedStatus = c.req.query("standing") ?? "";
    const status =
      isEmploymentStatus(askedStatus) &&
      standingGroup(askedStatus) !== "former"
        ? askedStatus
        : null;

    /*
     * Working, unless asked otherwise.
     *
     * The page is for spotting somebody who has stopped turning up, and
     * somebody on leave being quiet is the arrangement rather than the news.
     * An exact standing overrides the group, since asking for "on leave"
     * plainly means you want to see them, and `all` is the chip that asks for
     * everybody who has not left.
     */
    const askedGroup = c.req.query("group") ?? "";
    let group: StandingGroup | null = "working";
    if (status || askedGroup === "all") {
      group = null;
    } else if (isStandingGroup(askedGroup) && askedGroup !== "former") {
      group = askedGroup;
    }

    const everyone = buildActivity(web.guildId, days);
    const position = c.req.query("position")?.trim() || null;

    // Anybody who has left is this page's business only as a number and a way
    // through to the archive.
    const archived = everyone.filter(
      (person) => standingGroup(person.record.employmentStatus) === "former",
    ).length;

    let people = filterActivity(everyone, {
      group: group ?? undefined,
      status: status ?? undefined,
      position: position ?? undefined,
    });

    // With no group and no standing asked for, "everyone here" still means
    // everyone who has not left.
    if (!group && !status) {
      people = people.filter(
        (person) => standingGroup(person.record.employmentStatus) !== "former",
      );
    }

    if (!byName) people = quietestFirst(people);

    noteView(
      viewer,
      "the activity list",
      [status ?? group ?? "everyone here", position].filter(Boolean).join(" · "),
    );

    return shell(
      c,
      "Activity",
      ActivityPage({
        people,
        members: await memberNames(people.map((person) => person.record.userId)),
        days,
        group,
        status,
        position,
        positions: positionsHeld(everyone),
        byName,
        archived,
        // Checks are conduct records: their answers are for whoever can see those.
        checks: viewer.can("discipline")
          ? {
              latest: activityChecks.latestChecks(web.guildId),
              canSend: viewer.can("discipline.issue"),
              csrf: viewer.session.csrfToken,
              defaultDays: store.getConfig(web.guildId).activityCheckDays,
            }
          : undefined,
      }),
      { wide: true },
    );
  });

  // Activity checks from the activity page: see who'd be asked, then send.
  app.post("/activity/checks", gate("discipline.issue"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody({ all: true });
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/activity" }));
    }
    const days = activityChecks.readCheckDays(field(body, "days"), store.getConfig(web.guildId).activityCheckDays);
    const plan = days.ok ? activityChecks.planChecks(web.guildId, fields(body, "who")) : days;
    if (!plan.ok || !days.ok) {
      setFlash(c, web, { tone: "bad", lines: [plan.ok ? (days as { reason: string }).reason : plan.reason] });
      return c.redirect("/activity");
    }
    return shell(
      c,
      "Send activity checks",
      ActivityCheckPreview({
        ...plan.value,
        days: days.value,
        note: field(body, "note").trim().slice(0, 500) || null,
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, "activity:checks"),
      }),
    );
  });

  app.post("/activity/checks/send", gate("discipline.issue"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody({ all: true });
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/activity" }));
    }
    // A refresh, or a second press, must not DM everybody twice.
    if (!once(viewer, "activity:checks", body)) {
      setFlash(c, web, spent);
      return c.redirect("/activity");
    }
    const days = activityChecks.readCheckDays(field(body, "days"), store.getConfig(web.guildId).activityCheckDays);
    const result = days.ok
      ? activityChecks.startChecks(client, viewer.member.id, web.guildId, { userIds: fields(body, "who"), days: days.value, note: field(body, "note") })
      : days;
    if (result.ok) result.value.done.catch((error) => console.warn("[activity] checks didn't all send", error));
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/activity");
  });

  /**
   * The archive: everybody who has left.
   *
   * Its own page rather than a chip on the activity list, because somebody who
   * resigned in March reading as three hundred days quiet is not a person who
   * has gone missing. Nothing is deleted and nothing is hidden — these are the
   * same records, reachable from the roster and from their own page — this is
   * only the list that keeps them out of the way of the other question.
   */
  /*
   * It lived at `/activity/archive` for exactly one release. Reached from the
   * records section as well now, it is nobody's sub-page, and an address that
   * says so is worth the redirect below.
   */
  app.get("/activity/archive", (c) =>
    c.redirect(
      `/archive${c.req.query("standing") ? `?standing=${c.req.query("standing")}` : ""}`,
      302,
    ),
  );

  app.get("/archive", gate("personnel"), async (c) => {
    const viewer = c.get("viewer");

    const asked = c.req.query("standing") ?? "";
    const status =
      isEmploymentStatus(asked) && standingGroup(asked) === "former"
        ? asked
        : null;

    const everyone = buildActivity(web.guildId, readWindow(null));
    const former = filterActivity(everyone, {
      group: "former",
      status: status ?? undefined,
    });

    // Most recently gone first: the leaver somebody is looking for is almost
    // always the last one.
    former.sort(
      (one, two) =>
        (two.record.employmentEndedAt ?? 0) - (one.record.employmentEndedAt ?? 0),
    );

    noteView(viewer, "the archive", status ?? "Everyone");

    return shell(
      c,
      "Archive",
      ArchivePage({
        people: former,
        members: await memberNames(former.map((person) => person.record.userId)),
        status,
        current: everyone.length - former.length,
        bulk: bulkFor(viewer, status ? `/archive?standing=${status}` : "/archive"),
      }),
      { wide: true },
    );
  });

  app.get("/personnel/:id", gate("personnel"), async (c) => {
    const viewer = c.get("viewer");
    const record = store.getApplication(Number(c.req.param("id")));
    if (!record || record.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    noteView(viewer, "a personnel record", `Record #${record.sequence}`);

    const events = store.getPersonnelEvents(record.id);
    const discipline = viewer.can("discipline")
      ? store.getDisciplinaryFor(web.guildId, record.userId)
      : [];
    // Taken once: a draft is handed out a single time, and two forms on this
    // page read it — each knows from the form path whether it is theirs.
    const draft = drafts.take(viewer.session.id, `/personnel/${record.id}`);

    return shell(
      c,
      displayName(record),
      PersonnelRecord({
        record,
        members: await memberNames([
          record.userId,
          ...events.map((event) => event.actorId),
          ...discipline.map((entry) => entry.issuedBy),
        ]),
        answers: store.getAnswerMap(record.id),
        events,
        discipline,
        canSeeDiscipline: viewer.can("discipline"),
        canDeleteDiscipline: viewer.can("discipline.delete"),
        /*
         * Everybody with the records may see whether a file is linked; only
         * somebody with the settings may see which account. The answer is a
         * fact about this file, and useful to whoever is reading it. The
         * account behind it names a person outside the fiction, so it stays
         * with the people already trusted with the server's configuration.
         */
        gtawLink: env.gtaw
          ? (() => {
              const link = linkForRecord(web.guildId, record);
              return viewer.can("config")
                ? link
                : { linked: link.linked, account: null };
            })()
          : null,
        // Somebody who may only read gets the file without an empty Manage box.
        manage: !["personnel.edit", "personnel.positions", "personnel.standing", "discipline.issue"].some((key) =>
          viewer.can(key as Access),
        )
          ? null
          : ManagePersonnel({
          record,
          csrf: viewer.session.csrfToken,
          trackToken: issueActionToken(viewer, `track:${record.id}`),
          standingToken: issueActionToken(viewer, `standing:${record.id}`),
          positions: positionNames(store.getConfig(web.guildId)),
          paidPositions: paidPositions(store.getConfig(web.guildId)),
          canDiscipline: viewer.can("discipline.issue"),
          disciplineToken: issueActionToken(viewer, `discipline:${record.id}`),
          canEdit: viewer.can("personnel.edit"),
          canPositions: viewer.can("personnel.positions"),
          canStanding: viewer.can("personnel.standing"),
          draft,
        }),
        hiring: viewer.isBoard()
          ? await (async () => {
              const candidate = hiringBlocks.candidateOf(record);
              const blacklisted =
                hiringBlocks.blockFor(web.guildId, { ...candidate, userId: null }) ?? null;
              const banned = hiringBlocks.blockFor(web.guildId, { userId: record.userId });
              return HiringPanel({
                recordId: record.id,
                name: candidate.name ?? "",
                userId: record.userId,
                blacklisted,
                banned: banned?.kind === "ooc" ? banned : null,
                members: await memberNames([
                  record.userId,
                  blacklisted?.addedBy,
                  banned?.addedBy,
                ]),
                csrf: viewer.session.csrfToken,
                draft,
              });
            })()
          : null,
        activity: (() => {
          // The same window the activity page opens on, so a figure read on
          // one and then checked on the other is the same figure.
          const days = readWindow(c.req.query("days"));
          const activity = activityFor(web.guildId, record, days);
          return activity ? ActivitySummary({ activity, days }) : null;
        })(),
        recordings: [
          await backgroundChecksFor(viewer, record, `/personnel/${record.id}`),
          InterviewRecordings({
            application: record,
            recordings: store.getInterviewRecordings(record.id),
            members: await memberNames(
              store
                .getInterviewRecordings(record.id)
                .flatMap((recording) => [recording.heldBy, recording.filedBy]),
            ),
            // Filing belongs to whoever handles applications; everybody with the
            // records may read what was filed.
            canFile: viewer.can("applications"),
            viewerId: viewer.member.id,
            canRemoveAny: viewer.isManagement(),
            csrf: viewer.session.csrfToken,
          }),
        ],
        probation: (() => {
          const config = store.getConfig(web.guildId);
          const progress = probationProgress(record, config);
          return progress
            ? ProbationPanel({
                record,
                progress,
                defaults: {
                  measure: config.probationMeasure,
                  target: config.probationTarget,
                  own: false,
                },
                csrf: viewer.session.csrfToken,
                canSet: viewer.mayOverrideProbation(),
                draft,
              })
            : null;
        })(),
        leaves: LeaveHistory({
          leaves: store.getLeaveRequests(record.id),
          members: await memberNames([
            record.userId,
            ...store
              .getLeaveRequests(record.id)
              .map((leave) => leave.decidedBy),
          ]),
          csrf: viewer.session.csrfToken,
          decideToken: issueActionToken(viewer, `leave:${record.id}`),
        }),
      }),
    );
  });

  // -------------------------------------------------------------------------
  // Personnel actions
  // -------------------------------------------------------------------------

  action("personnel", "/personnel/:id/position", "personnel.positions", store.getApplication, async ({ viewer, record, body }) =>
    personnelOps.changePosition(client, viewer.member.id, record, {
      position: field(body, "position"),
      note: field(body, "note") || null,
      lateral: field(body, "lateral") === "1",
      keepPrevious: field(body, "keep_previous") === "1",
    }),
  );

  action("personnel", "/personnel/:id/second-job", "personnel.positions", store.getApplication, async ({ viewer, record, body }) =>
    personnelOps.setSecondJob(client, viewer.member.id, record, {
      position: field(body, "position") || null,
      note: field(body, "note") || null,
    }),
  );

  action("personnel", "/personnel/:id/track", "personnel.positions", store.getApplication, async ({ c, viewer, record, body }) => {
    // Single-use: a track move swaps roles, and running it twice from a
    // refreshed page leaves a confusing half-state.
    if (!once(viewer, `track:${record.id}`, body)) {
      setFlash(c, web, spent);
      return c.redirect(`/personnel/${record.id}`);
    }

    const track = field(body, "track");
    if (!isTrack(track)) return fail("Unknown track.");

    return personnelOps.changeTrack(client, viewer.member.id, record, {
      track,
      position: field(body, "position") || null,
      note: field(body, "note") || null,
    });
  });

  action("personnel", "/personnel/:id/standing", "personnel.standing", store.getApplication, async ({ c, viewer, record, body }) => {
    // Single-use: a departure strips roles, and doing that twice would report
    // failures for roles the first pass already removed.
    if (!once(viewer, `standing:${record.id}`, body)) {
      setFlash(c, web, spent);
      return c.redirect(`/personnel/${record.id}`);
    }

    const status = field(body, "status");
    if (!isEmploymentStatus(status)) return fail("Unknown standing.");

    return personnelOps.changeStanding(client, viewer.member.id, record, {
      status,
      note: field(body, "note") || null,
    });
  });

  /*
   * No single-use token: saving the same terms twice is refused as a no-op by
   * the op, and the rank check — Human Resources or management — is the op's
   * too, so a hand-built POST gets the same answer the form would.
   */
  action("personnel", "/personnel/:id/probation", "personnel.edit", store.getApplication, async ({ viewer, record, body }) => {
    const length = field(body, "length").trim();
    return personnelOps.setProbationTerms(client, viewer.member.id, record, {
      measure: field(body, "measure") || null,
      target: length === "" ? null : Number(length),
    });
  });

  action("personnel", "/personnel/:id/note", "personnel.edit", store.getApplication, async ({ viewer, record, body }) =>
    personnelOps.addNote(client, viewer.member.id, record, field(body, "note")),
  );

  action("personnel", "/personnel/:id/field", "personnel.edit", store.getApplication, async ({ viewer, record, body }) =>
    personnelOps.editField(client, viewer.member.id, record, {
      field: field(body, "field"),
      value: field(body, "value"),
    }),
  );

  action("personnel", "/personnel/:id/ooc", "personnel.edit", store.getApplication, async ({ viewer, record, body }) =>
    personnelOps.setOocInfo(client, viewer.member.id, record, {
      forumName: field(body, "forum") || null,
      discordName: field(body, "discord") || null,
      timezone: field(body, "timezone") || null,
    }),
  );

  action("personnel", "/personnel/:id/ask-details", "personnel.edit", store.getApplication, async ({ viewer, record }) =>
    personnelOps.askForDetails(client, viewer.member.id, record),
  );

  // Its own route rather than `/field`: a routing number isn't one of the
  // EDITABLE_FIELDS a correction form can reach.
  action("personnel", "/personnel/:id/routing", "personnel.edit", store.getApplication, async ({ viewer, record, body }) =>
    personnelOps.setRoutingNumber(client, viewer.member.id, record, field(body, "routing")),
  );

  // Filed from the personnel record, but gated on `discipline` rather than
  // `personnel` — the two are separate permissions on purpose.
  action("personnel", "/personnel/:id/discipline", "discipline.issue", store.getApplication, async ({ c, viewer, record, body }) => {
    if (!once(viewer, `discipline:${record.id}`, body)) {
      setFlash(c, web, spent);
      return c.redirect(`/personnel/${record.id}`);
    }

    const type = field(body, "type");
    if (!isDisciplinaryType(type)) return fail("Unknown type.");

    const rawDays = field(body, "expires_days");
    const expiresDays = rawDays ? Number(rawDays) : null;
    if (expiresDays !== null && (!Number.isInteger(expiresDays) || expiresDays < 1)) {
      return fail("Lapses-after must be a whole number of days, or left blank.");
    }

    return disciplineOps.fileConductRecord(client, viewer.member.id, web.guildId, {
      userId: record.userId,
      type,
      reason: field(body, "reason"),
      notes: null,
      expiresDays,
    });
  });

  // -------------------------------------------------------------------------
  // Discipline and incidents
  // -------------------------------------------------------------------------

  /** The Discipline page: what's current, or what's been archived. */
  const disciplineTab = (tab: "current" | "archived") => async (c: Context) => {
    const viewer = c.get("viewer") as Viewer;
    const { records, current, archived } = store.getDisciplineTab(web.guildId, tab);
    return shell(
      c,
      tab === "current" ? "Discipline" : "Archived discipline",
      DisciplineList({
        records,
        tab,
        counts: { current, archived },
        canDelete: viewer.can("discipline.delete"),
        members: await memberNames(records.map((entry) => entry.userId)),
      }),
    );
  };
  app.get("/discipline", gate("discipline"), disciplineTab("current"));
  app.get("/discipline/archived", gate("discipline"), disciplineTab("archived"));

  /*
   * Deleting a conduct record, always open to whoever holds the permission,
   * whichever tab it's on. A page that asks first, and a form written out
   * like deleting an application: there's no record left to go back to.
   */
  app.get("/discipline/:id/delete", gate("discipline.delete"), async (c) => {
    const viewer = c.get("viewer");
    const record = store.getDisciplinary(Number(c.req.param("id")));
    if (!record || record.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const names = await memberNames([record.userId]);
    return shell(
      c,
      `Delete record #${record.id}`,
      DeleteDiscipline({
        record,
        name: names.get(record.userId) ?? null,
        back: safeReturnTo(c.req.query("back") ?? "/discipline"),
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, `delete-discipline:${record.id}`),
      }),
    );
  });

  app.post("/discipline/:id/delete", gate("discipline.delete"), async (c) => {
    const viewer = c.get("viewer");
    const record = store.getDisciplinary(Number(c.req.param("id")));
    if (!record || record.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const body = await c.req.parseBody();
    const back = safeReturnTo(field(body, "back") || "/discipline");
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }
    if (!once(viewer, `delete-discipline:${record.id}`, body)) {
      setFlash(c, web, spent);
      return c.redirect(back);
    }
    // Checked here as well as in the browser, as on every page that deletes.
    if (field(body, "understood") !== "1") {
      setFlash(c, web, { tone: "bad", lines: ["Nothing was deleted — the confirmation box wasn't ticked."] });
      return c.redirect(`/discipline/${record.id}/delete?back=${encodeURIComponent(back)}`);
    }

    const outcome = await disciplineOps.deleteRecord(client, viewer.member.id, record, {
      removePost: field(body, "post") === "1",
    });
    setFlash(c, web, { tone: outcome.ok ? "ok" : "bad", lines: outcome.ok ? outcome.notes : [outcome.reason] });
    return c.redirect(back);
  });

  app.get("/incidents", gate("incidents"), (c) =>
    shell(
      c,
      "Incidents",
      IncidentList({ incidents: store.getIncidents(web.guildId, undefined, 100) }),
    ),
  );

  app.get("/incidents/:id", gate("incidents"), (c) => {
    const incident = store.getIncident(Number(c.req.param("id")));
    if (!incident || incident.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const viewer = c.get("viewer");
    return shell(c, `Incident #${incident.sequence}`, [
      IncidentDetail({ incident, canDelete: viewer.can("incidents.delete") }),
      viewer.can("incidents.handle")
        ? ManageIncident({
            incident,
            csrf: viewer.session.csrfToken,
            token: issueActionToken(viewer, `incident:${incident.id}`),
          })
        : null,
    ] as never);
  });

  action(
    "incidents",
    "/incidents/:id/status",
    "incidents.handle",
    store.getIncident,
    async ({ c, viewer, record, body }) => {
      // Closing DMs the reporter, so a refresh must not send it twice.
      if (!once(viewer, `incident:${record.id}`, body)) {
        setFlash(c, web, spent);
        return c.redirect(`/incidents/${record.id}`);
      }

      const status = field(body, "status");
      if (!isIncidentStatus(status)) return fail("Unknown status.");

      const outcome = field(body, "outcome");

      return applyIncidentStatus(client, viewer.member.id, record, {
        status,
        actionTaken: field(body, "action_taken") || null,
        outcome: outcome && isIncidentOutcome(outcome) ? outcome : null,
      });
    },
  );

  app.get("/incidents/:id/delete", gate("incidents.delete"), (c) => {
    const viewer = c.get("viewer");
    const incident = store.getIncident(Number(c.req.param("id")));
    if (!incident || incident.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    return shell(
      c,
      `Delete incident #${incident.sequence}`,
      DeleteIncident({
        incident,
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, `delete-incident:${incident.id}`),
      }),
    );
  });

  // Written out like deleting a conduct record: nothing to go back to after.
  app.post("/incidents/:id/delete", gate("incidents.delete"), async (c) => {
    const viewer = c.get("viewer");
    const incident = store.getIncident(Number(c.req.param("id")));
    if (!incident || incident.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const back = `/incidents/${incident.id}`;
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }
    if (!once(viewer, `delete-incident:${incident.id}`, body)) {
      setFlash(c, web, spent);
      return c.redirect(back);
    }
    if (field(body, "understood") !== "1") {
      setFlash(c, web, { tone: "bad", lines: ["Nothing was deleted — the confirmation box wasn't ticked."] });
      return c.redirect(`${back}/delete`);
    }

    const outcome = await deleteIncident(client, viewer.member.id, incident, {
      removePost: field(body, "post") === "1",
    });
    setFlash(c, web, { tone: outcome.ok ? "ok" : "bad", lines: outcome.ok ? outcome.notes : [outcome.reason] });
    return c.redirect(outcome.ok ? "/incidents" : back);
  });

  // -------------------------------------------------------------------------
  // Shifts and meetings — one table, two features, kept apart deliberately
  // -------------------------------------------------------------------------

  /** What a meeting form offers for who it's for. */
  const audienceChoices = (): AudienceChoices => ({
    positions: positionNames(store.getConfig(web.guildId)),
    roles: choicesFor(client.guilds.cache.get(web.guildId) ?? null, "role"),
  });

  /** The positions ticked on a meeting form: one field per box, `for_0`… */
  const audienceFrom = (body: Record<string, unknown>): string[] =>
    Object.entries(body)
      .filter(([key, value]) => /^for_\d+$/.test(key) && typeof value === "string" && value)
      .map(([, value]) => String(value));

  function schedule(path: string, kind: ShiftKind, feature: Feature): void {
    const section = path.slice(1);

    app.get(path, gate(feature), (c) => {
      const viewer = c.get("viewer");
      // What's on down the left, and the form to schedule another beside it.
      return shell(
        c,
        SHIFT_KIND_META[kind].plural,
        Columns({
          cols: [
            ScheduleList({
              kind,
              upcoming: store.getUpcomingShifts(web.guildId, kind, 50),
              past: store.getPastShifts(web.guildId, kind, 50),
            }),
            !viewer.can(`${feature}.schedule` as Access) ? null : ManageSchedule({
              kind,
              csrf: viewer.session.csrfToken,
              createToken: issueActionToken(viewer, `create:${kind}`),
              canExempt: viewer.isBoard(),
              draft: drafts.take(viewer.session.id, path),
              audience: kind === "meeting" ? audienceChoices() : null,
            }),
          ],
        }),
      );
    });

    // Creating has no record to look up, so it doesn't use the action helper.
    app.post(`${path}/new`, gate(`${feature}.schedule` as Access), async (c) => {
      const viewer = c.get("viewer");
      const body = await c.req.parseBody();

      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: path }));
      }

      // Posting twice would put two copies in the channel, each with its own
      // reminders.
      if (!once(viewer, `create:${kind}`, body)) {
        setFlash(c, web, spent);
        return c.redirect(path);
      }

      const result = await scheduleOps.schedule(
        client,
        viewer.member.id,
        web.guildId,
        kind,
        {
          title: field(body, "title"),
          starts: field(body, "starts"),
          duration: field(body, "duration") || null,
          description: field(body, "description") || null,
          publicDescription:
            kind === "event" ? field(body, "publicDescription") || null : null,
          publicArrival: kind === "event" ? field(body, "publicArrival") || null : null,
          positions: kind === "meeting" ? audienceFrom(body) : [],
          pingRoleIds: kind === "meeting" && field(body, "ping_role") ? [field(body, "ping_role")] : [],
          location: field(body, "location") || null,
          channelId: null,
          // The op checks the rank itself; this only decides whether the box
          // was offered.
          capExempt: field(body, "capExempt") === "1",
        },
      );

      setFlash(c, web, {
        tone: result.ok ? "ok" : "bad",
        lines: result.ok ? result.notes : [result.reason],
      });
      if (!result.ok) keepDraft(c, viewer, path, body);
      return c.redirect(result.ok ? `${path}/${result.value.id}` : path);
    });

    action(
      section,
      `${path}/:id/cancel`,
      `${feature}.schedule` as Access,
      (id) => {
        const found = store.getShift(id);
        return found && found.kind === kind ? found : null;
      },
      async ({ c, viewer, record, body }) => {
        // Cancelling DMs everyone signed up.
        if (!once(viewer, `cancel:${record.id}`, body)) {
          setFlash(c, web, spent);
          return c.redirect(`${path}/${record.id}`);
        }
        return scheduleOps.cancel(client, viewer.member.id, record, field(body, "reason") || null);
      },
    );

    action(
      section,
      `${path}/:id/edit`,
      `${feature}.schedule` as Access,
      (id) => {
        const found = store.getShift(id);
        return found && found.kind === kind ? found : null;
      },
      async ({ c, viewer, record, body }) => {
        // A change of time or place DMs everyone coming, so a resubmitted form
        // must not send the same message twice.
        if (!once(viewer, `edit:${record.id}`, body)) {
          setFlash(c, web, spent);
          return c.redirect(`${path}/${record.id}`);
        }

        /*
         * The form always sends every box, so every field is a decision — an
         * empty location box means clear it. `starts` and `duration` are the
         * exceptions: they are left blank to mean "keep what's there", because
         * a box pre-filled with a start time somebody had no intention of
         * touching is a start time waiting to be re-parsed into a slightly
         * different one.
         */
        /*
         * The exemption is the one field a form may legitimately not carry:
         * it is only rendered for the board, so an absent one means "leave it
         * alone" while a present one is a decision either way.
         */
        const exemption = field(body, "capExempt");

        return scheduleOps.edit(client, viewer.member.id, record, {
          title: field(body, "title"),
          starts: field(body, "starts") || null,
          duration: field(body, "duration") || null,
          description: field(body, "description"),
          // Only an event's form carries it, so anything else leaves it be.
          publicDescription:
            kind === "event" ? field(body, "publicDescription") : null,
          // Empty keeps it where it is; a dash puts the public back with the workers.
          publicArrival: kind === "event" ? field(body, "publicArrival") || null : null,
          location: field(body, "location"),
          capExempt: exemption === "" ? null : exemption === "1",
          // Only a meeting's form carries who it's for.
          positions: kind === "meeting" && field(body, "audience") === "1" ? audienceFrom(body) : null,
          pingRoleIds:
            kind === "meeting" && field(body, "audience") === "1"
              ? field(body, "ping_role") ? [field(body, "ping_role")] : []
              : null,
        });
      },
    );

    if (kind === "event") {
      action(
        section,
        `${path}/:id/announce`,
        `${feature}.schedule` as Access,
        (id) => {
          const found = store.getShift(id);
          return found && found.kind === "event" ? found : null;
        },
        async ({ c, viewer, record, body }) => {
          // Posting twice would leave two announcements, each with its own
          // Interested button and its own half of the count.
          if (!once(viewer, `announce:${record.id}`, body)) {
            setFlash(c, web, spent);
            return c.redirect(`${path}/${record.id}`);
          }
          return scheduleOps.announce(client, viewer.member.id, record);
        },
      );
    }

    // No single-use token: this sends nothing and grants nothing, and the op
    // refuses a second pass on its own since the state has already moved.
    action(
      section,
      `${path}/:id/conclude`,
      `${feature}.attendance` as Access,
      (id) => {
        const found = store.getShift(id);
        return found && found.kind === kind ? found : null;
      },
      async ({ viewer, record }) =>
        scheduleOps.conclude(client, viewer.member.id, record),
    );

    action(
      section,
      `${path}/:id/attendance`,
      `${feature}.attendance` as Access,
      (id) => {
        const found = store.getShift(id);
        return found && found.kind === kind ? found : null;
      },
      async ({ c, viewer, record, body }) => {
        if (!once(viewer, `attendance:${record.id}`, body)) {
          setFlash(c, web, spent);
          return c.redirect(`${path}/${record.id}`);
        }

        // One row per person in the table, named by their ID, as it should stand.
        const rows: scheduleOps.AttendanceChange[] = [];
        for (const key of Object.keys(body)) {
          const match = /^status_(\d+)$/.exec(key);
          if (!match) continue;
          const userId = match[1]!;
          const chosen = field(body, key);
          if (chosen && !isAttendanceStatus(chosen)) return fail("Unknown status.");
          const status = chosen && isAttendanceStatus(chosen) ? chosen : null;
          const rawMinutes = field(body, `minutes_${userId}`).trim();
          const minutes = rawMinutes ? Number(rawMinutes) : null;
          if (minutes !== null && !Number.isInteger(minutes)) {
            return fail("Credited minutes must be a whole number, or left blank for the full length.");
          }
          rows.push({ userId, status, minutes });
        }

        // Anybody else, pasted in: IDs or mentions, however they're separated.
        const others = field(body, "others").match(/\d{17,20}/g) ?? [];
        const othersStatus = field(body, "others_status");
        if (others.length > 0) {
          if (!isAttendanceStatus(othersStatus)) return fail("Unknown status.");
          for (const userId of others) rows.push({ userId, status: othersStatus, minutes: null });
        }
        if (others.length === 0 && field(body, "others").trim()) {
          return fail("There's no Discord user ID in what was pasted. They're the long numbers.");
        }

        return scheduleOps.recordAttendanceBulk(client, viewer.member.id, record, {
          rows,
          conclude: field(body, "conclude") === "1",
        });
      },
    );

    if (kind === "meeting") {
      action(
        section,
        `${path}/:id/minutes`,
        `${feature}.attendance` as Access,
        (id) => {
          const found = store.getShift(id);
          return found && found.kind === "meeting" ? found : null;
        },
        async ({ viewer, record, body }) =>
          scheduleOps.recordMinutes(client, viewer.member.id, record, field(body, "notes")),
      );
    }

    app.get(`${path}/:id`, gate(feature), async (c) => {
      const shift = store.getShift(Number(c.req.param("id")));
      // The kind check is the permission boundary: without it, /shifts/12 would
      // happily render a meeting to someone who only holds `shifts`.
      if (!shift || shift.guildId !== web.guildId || shift.kind !== kind) {
        c.status(404);
        return shell(c, "Not found", NotFound({}));
      }
      const viewer = c.get("viewer");
      const rsvps = store.getRsvps(shift.id);
      const attendance = store.getAttendance(shift.id);
      const interested = store.getEventInterest(shift.id);

      const members = await memberNames([
        shift.createdBy,
        ...rsvps.map((rsvp) => rsvp.userId),
        ...interested.map((entry) => entry.userId),
        ...attendance.flatMap((entry) => [entry.userId, entry.recordedBy]),
      ]);

      // One draft for the page, whichever of its forms it belongs to.
      const draft = drafts.take(viewer.session.id, `${path}/${shift.id}`);
      const payLinks = kind === "event" && viewer.can("treasury") ? payLinkStore.listLinks(web.guildId, shift.id) : null;

      return shell(c, shift.title, [
        ScheduleDetail({
          shift,
          rsvps,
          attendance,
          interested,
          members,
          roleNames: new Map(
            choicesFor(client.guilds.cache.get(web.guildId) ?? null, "role").map((role) => [role.id, role.label]),
          ),
        }),
        kind === "event" && shift.startsAt <= Date.now()
          ? WrapUpLink({ href: `/events/${shift.id}/wrap-up` })
          : null,
        kind === "event"
          ? EventRegistrations({
              rows: registrationStore
                .listRegistrations(web.guildId)
                .filter((registration) => registration.shiftId === shift.id)
                .map((registration) => ({ registration, counts: registrationStore.countsFor(registration.id) })),
            })
          : null,
        !viewer.can(`${feature}.schedule` as Access) && !viewer.can(`${feature}.attendance` as Access) ? null : ManageOccasion({
          shift,
          canSchedule: viewer.can(`${feature}.schedule` as Access),
          canRecord: viewer.can(`${feature}.attendance` as Access),
          csrf: viewer.session.csrfToken,
          cancelToken: issueActionToken(viewer, `cancel:${shift.id}`),
          attendanceToken: issueActionToken(viewer, `attendance:${shift.id}`),
          editToken: issueActionToken(viewer, `edit:${shift.id}`),
          announceToken: issueActionToken(viewer, `announce:${shift.id}`),
          canExempt: viewer.isBoard(),
          publicChannelSet:
            store.getConfig(web.guildId).eventPublicChannelId !== null,
          rsvps,
          attendance,
          members,
          draft,
          audience: kind === "meeting" ? audienceChoices() : null,
        }),
        payLinks
          ? EventPayLinks({
              event: shift,
              links: payLinks,
              totals: payLinkStore.totalsFor(web.guildId),
              publicUrl: web.publicUrl,
              canManage: viewer.can("treasury.manage"),
              csrf: viewer.session.csrfToken,
              token: issueActionToken(viewer, "paylink:new"),
              draft,
            })
          : null,
      ] as never);
    });
  }

  schedule("/shifts", "shift", "shifts");
  schedule("/meetings", "meeting", "meetings");
  // Market events. Same engine, own channel, own permission — and payroll
  // treats them as shift-equivalent for the field roles while Human Resources
  // is paid for these but not for shifts.
  schedule("/events", "event", "events");

  // An event once it's over: who worked it, what it raised, who won, and a
  // summary for a news post. Built live each time it's opened.
  app.get("/events/:id/wrap-up", gate("events"), async (c) => {
    const event = store.getShift(Number(c.req.param("id")));
    if (!event || event.guildId !== web.guildId || event.kind !== "event") {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const viewer = c.get("viewer");
    const attendance = store.getAttendance(event.id);
    const names = await memberNames(attendance.map((row) => row.userId));
    const wrap = buildWrapUp(event, new Map(attendance.map((row) => [row.userId, names.get(row.userId) ?? ""])));
    return shell(c, `Wrap-up: ${event.title}`, EventWrapUp({ wrap, canTreasury: viewer.can("treasury"), canNews: viewer.mayWriteNews() }));
  });

  // -------------------------------------------------------------------------
  // Treasury and sales
  // -------------------------------------------------------------------------

  app.get("/treasury", gate("treasury"), (c) => {
    const viewer = c.get("viewer");
    return shell(
      c,
      "Payroll",
      Columns({
        cols: [
          RunList({ runs: store.getPayrollRuns(web.guildId, 50) }),
          !viewer.can("treasury.pay") ? null : DraftRun({
            period: store.getConfig(web.guildId).treasuryPeriod,
            csrf: viewer.session.csrfToken,
            token: issueActionToken(viewer, "draft-run"),
          }),
        ],
      }),
    );
  });

  /*
   * Registered before `/treasury/:id` so "rates" is never read as a run id.
   * `Number("rates")` is NaN and would 404 anyway, but relying on that is the
   * kind of thing that breaks the day somebody reorders the file.
   */
  app.get("/treasury/rates", gate("treasury"), async (c) => {
    const viewer = c.get("viewer");
    const config = store.getConfig(web.guildId);

    // Every position that could be paid, plus anything already in the scale, so
    // a position renamed on a record still shows the figures attached to it.
    const positions = [
      ...new Set([
        ...positionNames(config),
        ...Object.keys(config.positionPay),
      ]),
    ];

    const overrides = store
      .getRoster(web.guildId)
      .filter((record) => record.salaryOverride !== null)
      .map((record) => ({
        id: record.id,
        userId: record.userId,
        name: displayName(record),
        amount: record.salaryOverride!,
      }));

    return shell(
      c,
      "Pay scale",
      RatesPage({
        period: config.treasuryPeriod,
        positions,
        scale: config.positionPay,
        overrides,
        members: await memberNames(overrides.map((row) => row.userId)),
        minMinutes: config.treasuryMinMinutes,
        csrf: viewer.session.csrfToken,
        canEdit: viewer.can("treasury.manage"),
      }),
    );
  });

  app.post("/treasury/rates", gate("treasury.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(
        c,
        "Not sent",
        StaleForm({ reason: failure.reason, back: "/treasury/rates" }),
      );
    }

    const position = field(body, "position").trim();
    if (!position) {
      setFlash(c, web, { tone: "bad", lines: ["No position was named."] });
      return c.redirect("/treasury/rates");
    }

    // All seven or nothing: a page that saved four of seven figures would leave
    // a pay scale nobody agreed to, which is worse than a rejected form.
    const numeric: (keyof PositionPay)[] = [
      "shiftRate",
      "meetingRate",
      "eventRate",
      "applicationRate",
      "attendanceCap",
      "meetingCap",
      "applicationCap",
    ];

    const next = { ...EMPTY_POSITION_PAY };
    for (const key of numeric) {
      const raw = field(body, key).trim();
      const value = raw === "" ? 0 : Number(raw);

      if (!Number.isInteger(value) || value < 0) {
        setFlash(c, web, {
          tone: "bad",
          lines: [`**${key}** must be a whole number of dollars, or blank for none.`],
        });
        return c.redirect("/treasury/rates");
      }
      next[key] = value;
    }

    const scale = { ...store.getConfig(web.guildId).positionPay, [position]: next };
    store.updateConfig(web.guildId, { positionPay: scale });

    logAction(client, {
      guildId: web.guildId,
      actorId: viewer.member.id,
      action: "treasury.salary",
      summary: `Updated the ${position} pay scale on the dashboard`,
      level: "important",
      details: [
        { name: "Position", value: position },
        {
          name: "Per",
          value: `shift ${next.shiftRate} · event ${next.eventRate} · meeting ${next.meetingRate} · application ${next.applicationRate}`,
        },
        {
          name: "Caps",
          value: `attendance ${next.attendanceCap} · meeting ${next.meetingCap} · application ${next.applicationCap}`,
        },
      ],
    });

    setFlash(c, web, {
      tone: "ok",
      lines: [`Saved the pay scale for **${position}**.`],
    });
    return c.redirect("/treasury/rates");
  });

  /*
   * The budget, and everything that feeds it.
   *
   * Registered above `/treasury/:id` for the same reason the pay scale is: a
   * run id and a word are the same shape to a router that reads them in the
   * wrong order.
   */
  app.get("/treasury/budget", gate("treasury"), async (c) => {
    const viewer = c.get("viewer");
    const config = store.getConfig(web.guildId);
    const period = config.treasuryPeriod;

    /*
     * The period in progress, unless the picker asked for another.
     *
     * Not `resolvePeriod`'s own default, which is the *last* period: payroll
     * opens there because you pay for a period once it has finished, and a
     * budget is the opposite — the question is what this month is doing while
     * there is still something to be done about it.
     *
     * An unreadable key falls back rather than 404ing. The picker is the only
     * thing that writes this, so a bad value means a hand-typed address and
     * the useful answer is the page.
     */
    const asked = c.req.query("period");
    const bounds =
      (asked ? resolvePeriod(period, asked) : null) ?? currentPeriod(period);

    const picture = buildBudget(web.guildId, period, bounds);
    const expenses = store.getExpenses(web.guildId, {
      start: bounds.start,
      end: bounds.end,
      limit: 200,
    });

    // Worth showing and never worth blocking on: the budget is arithmetic over
    // our own records, and the bank is a nicety on top of it.
    const balance = isFleecaConfigured() ? await getBalance() : null;

    return shell(
      c,
      "Budget",
      BudgetPage({
        picture,
        periods: recentPeriods(period),
        balance: balance?.ok ? balance.data.balance : null,
        fleeca: isFleecaConfigured(),
        expenses,
        categories: budgetOps.categorySuggestions(web.guildId),
        members: await memberNames(expenses.map((expense) => expense.recordedBy)),
        canEdit: viewer.can("treasury.manage"),
        canRemove: viewer.isManagement() && viewer.can("treasury.manage"),
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, "budget:expense"),
        draft: drafts.take(viewer.session.id, "/treasury/budget"),
      }),
    );
  });

  app.post("/treasury/budget/expense", gate("treasury.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(
        c,
        "Not sent",
        StaleForm({ reason: failure.reason, back: "/treasury/budget" }),
      );
    }

    // Single-use: a refresh on the way back would put the same receipt in
    // twice, and two identical figures an hour apart are indistinguishable
    // from a genuine repeat order.
    if (!once(viewer, "budget:expense", body)) {
      setFlash(c, web, spent);
      return c.redirect("/treasury/budget");
    }

    const result = budgetOps.recordExpense(client, viewer.member.id, web.guildId, {
      amount: field(body, "amount"),
      category: field(body, "category"),
      description: field(body, "description"),
      paidTo: field(body, "paidTo"),
      receiptUrl: field(body, "receiptUrl"),
      spentAt: field(body, "spentAt"),
    });

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    if (!result.ok) keepDraft(c, viewer, "/treasury/budget", body);

    // Back to the period the money landed in rather than to whichever one was
    // on screen: a receipt for last month, filed today, is otherwise recorded
    // and then invisible.
    const config = store.getConfig(web.guildId);
    const landed = result.ok
      ? `?period=${periodKeyFor(config.treasuryPeriod, result.value.spentAt)}`
      : "";
    return c.redirect(`/treasury/budget${landed}`);
  });

  app.post("/treasury/budget/expense/:id/remove", gate("treasury.manage"), async (c) => {
    const viewer = c.get("viewer");

    // Management only. Writing a figure down is everyday treasury work;
    // taking one back out is the sort of thing somebody has to answer for.
    if (!viewer.isManagement()) {
      c.status(403);
      return shell(
        c,
        "Not for you",
        BoardOnly({ what: "Taking an expense back off the books" }),
      );
    }

    const expense = store.getExpense(Number(c.req.param("id")));
    if (!expense || expense.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(
        c,
        "Not sent",
        StaleForm({ reason: failure.reason, back: "/treasury/budget" }),
      );
    }

    const result = budgetOps.removeExpense(client, viewer.member.id, expense);

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });

    const config = store.getConfig(web.guildId);
    return c.redirect(
      `/treasury/budget?period=${periodKeyFor(config.treasuryPeriod, expense.spentAt)}`,
    );
  });

  app.post("/treasury/budget/plan", gate("treasury.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(
        c,
        "Not sent",
        StaleForm({ reason: failure.reason, back: "/treasury/budget" }),
      );
    }

    // No single-use token: setting the same figure twice sets the same figure.
    const result = budgetOps.setTarget(client, viewer.member.id, web.guildId, {
      category: field(body, "category"),
      amount: field(body, "amount"),
    });

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    return c.redirect("/treasury/budget");
  });

  // -------------------------------------------------------------------------
  // Reimbursements: staff asking for money back they spent for us
  // -------------------------------------------------------------------------

  app.get("/treasury/reimbursements", gate("treasury"), async (c) => {
    const requests = reimbursementStore.listReimbursements(web.guildId);
    return shell(
      c,
      "Reimbursements",
      ReimbursementsPage({ requests, members: await memberNames(requests.map((one) => one.userId)) }),
    );
  });

  app.get("/treasury/reimbursements/:id{[0-9]+}", gate("treasury"), async (c) => {
    const viewer = c.get("viewer");
    const request = reimbursementStore.getReimbursement(Number(c.req.param("id")));
    if (!request || request.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const ownerId = client.guilds.cache.get(web.guildId)?.ownerId ?? null;
    const record = request.recordId !== null ? store.getApplication(request.recordId) : null;
    return shell(
      c,
      `Reimbursement #${request.id}`,
      ReimbursementDetail({
        request,
        members: await memberNames([request.userId, request.decidedBy, request.paidBy]),
        csrf: viewer.session.csrfToken,
        canDecide: viewer.can("treasury.manage"),
        canPay: viewer.can("treasury.pay"),
        own: request.userId === viewer.member.id && viewer.member.id !== ownerId,
        fleeca: isFleecaConfigured(),
        routing: record?.routingNumber ?? store.getPersonnelRecord(web.guildId, request.userId)?.routingNumber ?? null,
        payToken: issueActionToken(viewer, `reimburse:pay:${request.id}`),
        draft: drafts.take(viewer.session.id, `/treasury/reimbursements/${request.id}`),
      }),
    );
  });

  action(
    "treasury/reimbursements",
    "/treasury/reimbursements/:id{[0-9]+}/decide",
    "treasury.manage",
    reimbursementStore.getReimbursement,
    async ({ viewer, record, body }) => {
      const decision = field(body, "decision");
      if (decision !== "approve" && decision !== "deny") return fail("Pick approve or deny.");
      return decideReimbursement(client, viewer.member.id, record, {
        approve: decision === "approve",
        note: field(body, "note"),
      });
    },
  );

  action(
    "treasury/reimbursements",
    "/treasury/reimbursements/:id{[0-9]+}/pay",
    "treasury.pay",
    reimbursementStore.getReimbursement,
    async ({ c, viewer, record, body }) => {
      // Single-use: a second click must not send the money twice.
      if (!once(viewer, `reimburse:pay:${record.id}`, body)) {
        setFlash(c, web, spent);
        return c.redirect(`/treasury/reimbursements/${record.id}`);
      }
      const how = field(body, "how");
      if (how !== "fleeca" && how !== "hand") return fail("Pick how it was paid.");
      return payReimbursement(client, viewer.member.id, record, how);
    },
  );

  app.post("/treasury/new", gate("treasury.pay"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/treasury" }));
    }

    // Drafting twice for one period would leave two runs claiming the same
    // money, and settling either one would hide the other's people.
    if (!once(viewer, "draft-run", body)) {
      setFlash(c, web, spent);
      return c.redirect("/treasury");
    }

    const result = await treasuryOps.draftRun(
      client,
      viewer.member.id,
      web.guildId,
      field(body, "period") || null,
    );

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    return c.redirect(
      result.ok && result.value.stored
        ? `/treasury/${result.value.stored.id}`
        : "/treasury",
    );
  });

  // -------------------------------------------------------------------------
  // Money leaving the account
  //
  // Both paths below are two-step on purpose: a page that shows what will
  // happen, then a POST carrying a single-use token and the figure typed back.
  // Neither is reachable in one request, and neither can be replayed.
  // -------------------------------------------------------------------------

  // -------------------------------------------------------------------------
  // Refunds: money owed back
  // -------------------------------------------------------------------------

  /** Where a refund came from on the dashboard. */
  const refundLink = (refund: refundStore.Refund): string | null => {
    if (refund.kind === "entry") {
      const entry = registrationStore.getEntry(refund.refId);
      return entry ? `/registrations/${entry.registrationId}#entry-${entry.id}` : null;
    }
    if (refund.kind === "votes") {
      const buy = registrationForms.getVoteBuy(refund.refId);
      return buy ? `/registrations/${buy.registrationId}#judging` : null;
    }
    // Sponsor refunds came from a feature the market doesn't have.
    return null;
  };

  app.get("/treasury/refunds", gate("treasury"), async (c) => {
    const viewer = c.get("viewer");
    const all = refundStore.listRefunds(web.guildId);
    const links = new Map<number, string>();
    for (const refund of all) {
      const link = refundLink(refund);
      if (link) links.set(refund.id, link);
    }
    return shell(
      c,
      "Refunds",
      RefundsPage({
        refunds: all,
        owedTotal: refundStore.owedTotal(web.guildId),
        links,
        members: await memberNames(all.flatMap((refund) => [refund.userId, refund.settledBy])),
        canSend: viewer.can("treasury.pay"),
        fleeca: isFleecaConfigured(),
        csrf: viewer.session.csrfToken,
      }),
    );
  });

  for (const verb of ["send", "hand", "keep"] as const) {
    app.post(`/treasury/refunds/:id{[0-9]+}/${verb}`, gate("treasury.pay"), async (c) => {
      const viewer = c.get("viewer");
      const id = Number(c.req.param("id"));
      const body = await c.req.parseBody();
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/treasury/refunds" }));
      }
      const result =
        verb === "send"
          ? field(body, "confirm") === "1"
            ? await refundOps.sendRefund(client, viewer.member.id, web.guildId, id, field(body, "routing"))
            : fail("Tick the box to say you mean to send it.")
          : verb === "hand"
            ? refundOps.markRefundedByHand(client, viewer.member.id, web.guildId, id, field(body, "note"))
            : refundOps.keepRefund(client, viewer.member.id, web.guildId, id, field(body, "note"));
      setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
      return c.redirect(result.ok ? "/treasury/refunds" : `/treasury/refunds#refund-${id}`);
    });
  }

  app.get("/treasury/send", gate("treasury.pay"), (c) => {
    const viewer = c.get("viewer");
    return shell(
      c,
      "Send a payment",
      SendForm({ csrf: viewer.session.csrfToken, fleeca: isFleecaConfigured() }),
    );
  });

  app.post("/treasury/send/preview", gate("treasury.pay"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/treasury/send" }));
    }

    const amount = Number(field(body, "amount").trim().replace(/[$,]/g, ""));
    if (!Number.isInteger(amount) || amount <= 0) {
      setFlash(c, web, {
        tone: "bad",
        lines: ["The amount has to be a whole number of dollars, above zero."],
      });
      return c.redirect("/treasury/send");
    }

    const userId = field(body, "user_id").trim() || null;
    if (userId && !/^\d{17,20}$/.test(userId)) {
      setFlash(c, web, {
        tone: "bad",
        lines: ["That doesn't look like a Discord user ID."],
      });
      return c.redirect("/treasury/send");
    }

    const destination = treasuryOps.resolveRouting(web.guildId, {
      userId,
      routing: field(body, "routing"),
    });

    if (!destination.ok) {
      setFlash(c, web, { tone: "bad", lines: [destination.reason] });
      return c.redirect("/treasury/send");
    }

    // Reading the balance makes a stray zero visible before the money goes,
    // rather than after. A failure here is worth showing, not worth blocking on.
    const balance = await getBalance();

    return shell(
      c,
      "Confirm payment",
      SendPreview({
        routing: destination.value.routing,
        from: destination.value.from,
        amount,
        reason: field(body, "reason").trim() || "Manual payment",
        userId,
        recipientName: null,
        balance: balance.ok ? balance.data.balance : null,
        balanceError: balance.ok ? null : balance.error,
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, `send:${destination.value.routing}:${amount}`),
      }),
    );
  });

  app.post("/treasury/send", gate("treasury.pay"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/treasury/send" }));
    }

    const routing = field(body, "routing").trim();
    const previewed = Number(field(body, "previewed"));
    const typed = Number(field(body, "amount").trim().replace(/[$,]/g, ""));

    if (!Number.isInteger(previewed) || typed !== previewed) {
      setFlash(c, web, {
        tone: "bad",
        lines: [
          "That amount doesn't match what you were shown, so nothing was sent.",
        ],
      });
      return c.redirect("/treasury/send");
    }

    // Spent only once the figures agree: a typo shouldn't force a fresh start.
    if (!once(viewer, `send:${routing}:${previewed}`, body)) {
      setFlash(c, web, spent);
      return c.redirect("/treasury/send");
    }

    const result = await treasuryOps.sendPayment(
      client,
      viewer.member.id,
      web.guildId,
      {
        routing,
        amount: previewed,
        reason: field(body, "reason"),
        targetUserId: field(body, "user_id").trim() || null,
      },
    );

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    return c.redirect("/treasury/send");
  });

  app.get("/treasury/:id/pay", gate("treasury.pay"), async (c) => {
    const run = store.getPayrollRun(Number(c.req.param("id")));
    if (!run || run.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const guard = treasuryOps.openDraft(web.guildId, run.id);
    if (!guard.ok || !isFleecaConfigured()) {
      setFlash(c, web, {
        tone: "bad",
        lines: [
          guard.ok
            ? "Fleeca isn't connected, so this run can't be paid from here."
            : guard.reason,
        ],
      });
      return c.redirect(`/treasury/${run.id}`);
    }

    const lines = treasuryOps.unpaidLines(run.id);
    if (lines.length === 0) {
      setFlash(c, web, {
        tone: "bad",
        lines: ["Every line on that run has already been paid."],
      });
      return c.redirect(`/treasury/${run.id}`);
    }

    const total = lines.reduce((sum, line) => sum + line.amount, 0);
    const balance = await getBalance();
    const viewer = c.get("viewer");

    return shell(
      c,
      `Pay run #${run.id}`,
      PayRunPreview({
        run,
        lines,
        total,
        balance: balance.ok ? balance.data.balance : null,
        balanceError: balance.ok ? null : balance.error,
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, `pay:${run.id}:${total}`),
      }),
    );
  });

  action(
    "treasury",
    "/treasury/:id/pay",
    "treasury.pay",
    store.getPayrollRun,
    async ({ c, viewer, record, body }) => {
      const lines = treasuryOps.unpaidLines(record.id);
      const total = lines.reduce((sum, line) => sum + line.amount, 0);

      if (field(body, "total").trim().replace(/[$,]/g, "") !== String(total)) {
        return fail(
          `That total doesn't match. ${lines.length} line(s) are outstanding, ${formatMoney(total)} in all.`,
        );
      }

      if (!once(viewer, `pay:${record.id}:${total}`, body)) {
        setFlash(c, web, spent);
        return c.redirect(`/treasury/${record.id}`);
      }

      return treasuryOps.payRun(client, viewer.member.id, record);
    },
  );

  /**
   * The statuses that mean nobody has decided yet.
   *
   * The same four the overview counts as awaiting a decision — on hold
   * included, since a held application is one somebody is still waiting on.
   */
  /**
   * Everything worth a look before a draft is settled.
   *
   * Worked out fresh rather than stored with the run, so it answers "as things
   * stand now" — add a routing number and reload, and the person it was
   * warning about has moved onto the run. Storing it would leave a list that
   * was true once.
   *
   * Only ever built for a draft. On a settled run the same list would be
   * history recomputed from today, which is a different question nobody asked.
   */
  function flaggedForDraft(run: PayrollRunRow, canSeeApplications: boolean) {
    if (run.state !== "draft") return null;

    const fresh = buildPayrollRun(web.guildId, {
      key: run.periodKey,
      start: run.periodStart,
      end: run.periodEnd,
      label: run.periodKey,
    });

    /*
     * Anything an applicant is still waiting on. Somebody halfway through
     * being taken on may well have been working the period this run covers,
     * and there is no record to pay against until it is decided — so the money
     * they are owed is invisible on the run rather than wrong on it.
     */
    const applications = (canSeeApplications
      ? store.getApplicationsForGuild(web.guildId, 200)
      : []
    )
      .filter((row) => UNDECIDED.includes(row.status))
      .map((row) => ({
        href: `/applications/${row.id}`,
        what: `Application #${row.sequence}`,
        detail: `${STATUS_META[row.status].emoji} ${STATUS_META[row.status].label} · ${trackLabel(row.track)}`,
      }));

    return { excluded: fresh.excluded, applications };
  }

  // A month of money: in by source, out by payroll and spending, the year so
  // far. Ahead of /treasury/:id, which would take "report" for a run.
  function reportMonth(c: Context) {
    const now = monthOf(Date.now());
    const asked = parseMonth(c.req.query("month"));
    // Not into the future: there's nothing there to report.
    return asked && asked.start <= now.start ? asked : now;
  }

  app.get("/treasury/report", gate("treasury"), (c) => {
    const bounds = reportMonth(c);
    const now = monthOf(Date.now());
    const months: MonthBounds[] = [];
    for (let month = now, i = 0; i < 24; i += 1, month = previousMonth(month)) months.push(month);
    if (!months.some((month) => month.key === bounds.key)) months.push(bounds);
    return shell(
      c,
      `Money in ${bounds.label}`,
      MoneyReportPage({
        report: buildMonthReport(web.guildId, bounds),
        months,
        previous: previousMonth(bounds),
        next: bounds.key === now.key ? null : nextMonth(bounds),
        current: bounds.key === now.key,
      }),
    );
  });

  app.get("/treasury/report.csv", gate("treasury"), (c) => {
    const bounds = reportMonth(c);
    const csv = monthCsv(web.guildId, buildMonthReport(web.guildId, bounds));
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="money-${bounds.key}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  });

  app.get("/treasury/:id", gate("treasury"), (c) => {
    const run = store.getPayrollRun(Number(c.req.param("id")));
    if (!run || run.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const viewer = c.get("viewer");
    return shell(c, `Run #${run.id}`, [
      RunDetail({
        run,
        payments: store.getPayrollPayments(run.id),
        flagged: flaggedForDraft(run, viewer.can("applications")),
      }),
      !viewer.can("treasury.pay") ? null : SettleRun({
        run,
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, `settle:${run.id}`),
        cancelToken: issueActionToken(viewer, `cancel-run:${run.id}`),
        fleeca: isFleecaConfigured(),
      }),
    ] as never);
  });

  app.get("/treasury/:id/csv", gate("treasury"), (c) => {
    const run = store.getPayrollRun(Number(c.req.param("id")));
    if (!run || run.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    // Routing numbers leaving the building, so it is worth a log line.
    noteView(c.get("viewer"), "a payroll CSV", `Run #${run.id}`);

    secureHeaders(c);
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header(
      "Content-Disposition",
      `attachment; filename="bulk_transfer_${run.periodKey}.csv"`,
    );
    return c.body(
      buildStoredRunCsv(store.getPayrollPayments(run.id), run.periodKey),
    );
  });

  action(
    "treasury",
    "/treasury/:id/confirm",
    "treasury.pay",
    store.getPayrollRun,
    async ({ c, viewer, record, body }) => {
      // Typing the total is the last gate before a period is closed off. It
      // makes settling the wrong run a thing you have to work at.
      //
      // Checked before the token is spent, deliberately: a typo shouldn't cost
      // somebody their one attempt and send them back to reload the page.
      if (field(body, "total").trim().replace(/[$,]/g, "") !== String(record.totalAmount)) {
        return fail(
          `That total doesn't match. Run \`#${record.id}\` is ${formatMoney(record.totalAmount)}.`,
        );
      }

      if (!once(viewer, `settle:${record.id}`, body)) {
        setFlash(c, web, spent);
        return c.redirect(`/treasury/${record.id}`);
      }

      return treasuryOps.confirmRun(client, viewer.member.id, record);
    },
  );

  action(
    "treasury",
    "/treasury/:id/cancel",
    "treasury.pay",
    store.getPayrollRun,
    async ({ c, viewer, record, body }) => {
      if (!once(viewer, `cancel-run:${record.id}`, body)) {
        setFlash(c, web, spent);
        return c.redirect(`/treasury/${record.id}`);
      }

      const result = treasuryOps.cancelDraft(
        client,
        viewer.member.id,
        web.guildId,
        record.id,
      );

      /*
       * Redirects itself rather than letting the helper do it: on success the
       * run no longer exists, so the helper's usual bounce back to
       * `/treasury/:id` would land on a 404 straight after a successful action.
       */
      setFlash(c, web, {
        tone: result.ok ? "ok" : "bad",
        lines: result.ok ? result.notes : [result.reason],
      });
      return c.redirect(result.ok ? "/treasury" : `/treasury/${record.id}`);
    },
  );

  function donations(path: string, flaggedOnly: boolean): void {
    app.get(path, gate("treasury"), (c) =>
      shell(
        c,
        "Sales",
        DonationList({
          donations: store.getDonations(web.guildId, { flaggedOnly, limit: 100 }),
          total: store.getDonationTotal(web.guildId, null),
          threshold: store.getConfig(web.guildId).donationThreshold,
          flaggedOnly,
        }),
      ),
    );
  }

  donations("/donations", false);
  donations("/donations/flagged", true);

  // -------------------------------------------------------------------------
  // Audit log
  // -------------------------------------------------------------------------

  app.get("/logs", gate("logs"), async (c) => {
    const entries = store.getAuditEntries(web.guildId, { limit: 100 });
    return shell(
      c,
      "Audit log",
      AuditLog({
        entries,
        level: null,
        names: await memberNames(entries.map((entry) => entry.actorId)),
      }),
    );
  });

  app.get("/logs/important", gate("logs"), async (c) => {
    const entries = store
      .getAuditEntries(web.guildId, { limit: 300 })
      .filter((entry) => entry.level === "important")
      .slice(0, 100);

    return shell(
      c,
      "Audit log",
      AuditLog({
        entries,
        level: "important",
        names: await memberNames(entries.map((entry) => entry.actorId)),
      }),
    );
  });

  // -------------------------------------------------------------------------
  // Settings
  //
  // Driven entirely by the table in configFields.ts, so the form and the parse
  // can't disagree about what a field is. `purge` is deliberately absent: an
  // irreversible data-destruction button on a web form is a bad trade.
  // -------------------------------------------------------------------------

  // --- Positions ------------------------------------------------------------
  // Made and changed here only. Behind Configuration, like the rest of the
  // server's set-up.

  app.get("/settings/positions", gate("config"), (c) => {
    const viewer = c.get("viewer");
    const config = store.getConfig(web.guildId);
    const holders = new Map<string, PositionHolder[]>();
    for (const record of store.getRoster(web.guildId)) {
      if (EMPLOYMENT_STATUS_META[record.employmentStatus].former) continue;
      const answers = store.getAnswerMap(record.id);
      const name =
        [answers.get("first_name"), answers.get("surname")].filter(Boolean).join(" ") || "Unnamed";
      for (const [held, second] of [
        [record.currentPosition, false],
        [record.alsoPosition, true],
      ] as const) {
        if (!held) continue;
        const list = holders.get(held) ?? [];
        list.push({ id: record.id, name, second });
        holders.set(held, list);
      }
    }
    return shell(
      c,
      "Positions",
      SettingsLayout({
        current: "positions",
        children: PositionsPage({
          config,
          positions: positionsOf(config),
          holders,
          roles: choicesFor(client.guilds.cache.get(web.guildId) ?? null, "role"),
          csrf: viewer.session.csrfToken,
          draftName: drafts.text(drafts.valuesFor(drafts.take(viewer.session.id, "/settings/positions"), "/settings/positions/new"), "name"),
          profiles: positionProfiles.profilesFor(web.guildId),
          publicUrl: web.publicUrl,
        }) as never,
      }),
    );
  });

  /** Every positions form: CSRF, then the op, then a flash and back. */
  const positionsPost = (
    path: string,
    run: (
      viewer: Viewer,
      body: Record<string, string | File | (string | File)[]>,
    ) => Promise<{ ok: true; notes: string[] } | { ok: false; reason: string }>,
  ) =>
    app.post(path, gate("config"), async (c) => {
      const viewer = c.get("viewer");
      const body = await c.req.parseBody({ all: true });
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/settings/positions" }));
      }
      const result = await run(viewer, body);
      setFlash(c, web, {
        tone: result.ok ? "ok" : "bad",
        lines: result.ok ? result.notes : [result.reason],
      });
      if (!result.ok && path === "/settings/positions/new") {
        keepDraft(c, viewer, "/settings/positions", body);
      }
      // Back to the form that was sent, where it says which.
      const anchor = field(body, "anchor");
      return c.redirect(`/settings/positions${/^[a-z0-9-]{1,80}$/.test(anchor) ? `#${anchor}` : ""}`);
    });

  const trackFrom = (body: Record<string, unknown>): "paid" | "exempt" | "volunteer" => {
    const track = field(body as never, "track");
    return track === "exempt" || track === "volunteer" ? track : "paid";
  };

  // Who can do what used to be its own settings page. It is all positions now.
  app.get("/settings/permissions", gate("config"), (c) => c.redirect("/settings/positions"));

  positionsPost("/settings/positions/strict", async (viewer, body) => {
    const enabled = field(body, "strict") === "1";
    if ((store.getConfig(web.guildId).strictPermissions === 1) === enabled) {
      return { ok: false, reason: "Nothing there was any different, so nothing was changed." };
    }
    store.updateConfig(web.guildId, { strictPermissions: enabled ? 1 : 0 });
    logAction(client, {
      guildId: web.guildId,
      actorId: viewer.member.id,
      action: "config.permissions",
      summary: `Strict permissions turned ${enabled ? "on" : "off"}`,
      level: "important",
      danger: enabled,
    });
    return {
      ok: true,
      notes: [
        enabled
          ? "Manage Server no longer opens anything by itself, except Settings. Only positions do."
          : "Anyone with Manage Server can use every section again.",
      ],
    };
  });

  positionsPost("/settings/positions/new", (viewer, body) =>
    positionOps.createPosition(client, viewer.member.id, web.guildId, {
      name: field(body, "name"),
      track: trackFrom(body),
    }),
  );

  positionsPost("/settings/positions/edit", (viewer, body) =>
    positionOps.updatePosition(client, viewer.member.id, web.guildId, field(body, "position"), {
      name: field(body, "name"),
      track: trackFrom(body),
      powers: fields(body, "powers").filter(Boolean),
      features: fields(body, "features").filter(Boolean),
      // Ticked boxes send one each; the textarea fallback sends lines.
      roleIds: fields(body, "roles")
        .flatMap((one) => one.split(/\s+/))
        .map((one) => one.trim())
        .filter(Boolean),
    }),
  );

  positionsPost("/settings/positions/website", async (viewer, body) =>
    savePositionWords(client, viewer.member.id, web.guildId, field(body, "position"), {
      summary: field(body, "summary"),
      about: typeof body.about === "string" ? body.about : "",
      duties: typeof body.duties === "string" ? body.duties : "",
      requirements: typeof body.requirements === "string" ? body.requirements : "",
    }),
  );

  positionsPost("/settings/positions/move", (viewer, body) =>
    positionOps.movePosition(
      client,
      viewer.member.id,
      web.guildId,
      field(body, "position"),
      field(body, "direction") === "up" ? "up" : "down",
    ),
  );

  positionsPost("/settings/positions/delete", async (viewer, body) =>
    field(body, "confirm") === "1"
      ? positionOps.deletePosition(client, viewer.member.id, web.guildId, field(body, "position"))
      : { ok: false, reason: "Tick the box to confirm it." },
  );

  // Settings opens on its first section, with the rest in the menu beside it.
  app.get("/settings", gate("config"), (c) => c.redirect(`/settings/${SECTIONS[0]!.slug}`));

  app.get("/settings/:slug", gate("config"), (c) => {
    const section = findSection(c.req.param("slug") ?? "");
    if (!section) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    // Moved to sit beside the page it drives: an old link still lands.
    if (section.home) return c.redirect(section.home);
    return shell(
      c,
      section.title,
      SettingsSection({
        section,
        config: store.getConfig(web.guildId),
        csrf: c.get("viewer").session.csrfToken,
        choices: sectionChoices(section),
        draft: drafts.take(
          c.get("viewer").session.id,
          `/settings/${section.slug}`,
        ),
      }),
    );
  });

  app.post("/settings/:slug", gate("config"), async (c) => {
    const section = findSection(c.req.param("slug") ?? "");
    if (!section) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const viewer = c.get("viewer");
    /*
     * `all`, because the pickers post one value per ticked box and the plain
     * parse keeps only the last of a repeated name — which would read a list
     * of five roles as the fifth one alone.
     */
    const body = await c.req.parseBody({ all: true });
    const back = section.home ?? `/settings/${section.slug}`;

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }

    // No single-use token here on purpose: saving the same settings twice
    // leaves them exactly as they were, so a refresh costs nothing.
    const before = store.getConfig(web.guildId);
    const patch: Record<string, unknown> = {};
    const problems: string[] = [];
    const changed: string[] = [];

    for (const spec of section.fields) {
      // A field missing from the body wasn't on the form, so leave it alone.
      if (!(spec.key in body)) continue;

      /*
       * Tick boxes send one value each and a textarea sends the lot in one, so
       * a list field is read as every value under its name, joined back into
       * the lines the parser already knows how to read. The hidden empty value
       * the pickers carry is what makes an emptied list arrive at all.
       */
      const ticked =
        spec.kind === "rolegrid" ||
        spec.kind === "featuregrid" ||
        spec.kind === "agencygrid" ||
        spec.kind === "positionlist" ||
        (spec.kind === "snowflakes" && Boolean(spec.picks));

      const raw = ticked ? fields(body, spec.key).join("\n") : field(body, spec.key);

      const parsed = parseValue(spec, raw);
      if (!parsed.ok) {
        problems.push(parsed.reason);
        continue;
      }
      // Only real postings can be filled, in their own order.
      if (spec.kind === "positionlist" && Array.isArray(parsed.value)) {
        const ticked = new Set(parsed.value as string[]);
        parsed.value = hireablePostings(before).filter((name) => ticked.has(name));
      }

      const current = before[spec.key];
      const same = Array.isArray(current)
        ? JSON.stringify(current) === JSON.stringify(parsed.value)
        : current === parsed.value;

      if (!same) {
        patch[spec.key] = parsed.value;
        changed.push(spec.label);
      }
    }

    /*
     * The one pair read together: a length means nothing without its unit, so
     * each is checked against the other as they'll stand once saved — the
     * same ceiling `/appconfig` and a person's own terms are held to.
     */
    if ("probationMeasure" in patch || "probationTarget" in patch) {
      const measure = (patch.probationMeasure ?? before.probationMeasure) as ProbationMeasure;
      const target = (patch.probationTarget ?? before.probationTarget) as number;
      if (measure !== "manual" && target > PROBATION_TARGET_MAX[measure]) {
        problems.push(
          `A probation of more than ${PROBATION_TARGET_MAX[measure]} ${PROBATION_MEASURE_META[measure].many} is longer than anybody should be on one.`,
        );
      }
    }

    // All or nothing: a page saves a dozen settings at once, and half-applying
    // it would leave the operator guessing which half.
    if (problems.length > 0) {
      // A dozen settings on a page and one bad value used to cost the lot.
      keepDraft(c, viewer, back, body);
      setFlash(c, web, { tone: "bad", lines: ["Nothing was saved.", ...problems] });
      return c.redirect(back);
    }

    if (changed.length === 0) {
      setFlash(c, web, { tone: "ok", lines: ["Nothing to change."] });
      return c.redirect(back);
    }

    store.updateConfig(web.guildId, patch);

    logAction(client, {
      guildId: web.guildId,
      actorId: viewer.member.id,
      action: "config.update",
      summary: `Changed ${section.title.toLowerCase()} settings`,
      level: "important",
      target: section.title,
      details: [{ name: "Changed", value: changed.join(", ").slice(0, 1000) }],
    });

    // A live panel is a rendering of these settings, so it follows them rather
    // than waiting for somebody to remember to post it again.
    const refreshed = await refreshPanelIfAffected(
      client,
      web.guildId,
      Object.keys(patch),
    );

    setFlash(c, web, {
      tone: "ok",
      lines: [
        `Saved. Changed: ${changed.join(", ")}.`,
        ...(refreshed ? ["The live panel has been updated."] : []),
      ],
    });
    return c.redirect(back);
  });

  // -------------------------------------------------------------------------
  // Farm jobs
  //
  // The form carries checkbox groups, so these parse the body with
  // `{ all: true }` and don't go through the `action` helper, which reads
  // single values only.
  //
  // Writing and editing each get their own page rather than sitting under the
  // list. The catalogue runs to dozens of jobs across a handful of areas, and a
  // long form beneath a long table made both harder to read.
  // -------------------------------------------------------------------------

  /** Reads a whole job off the form. Shared by create and edit. */
  function readJob(body: FormBody): farmOps.TaskInput {
    return {
      title: field(body, "title"),
      body: field(body, "body"),
      location: field(body, "location"),
      category: field(body, "category"),
      urgency: field(body, "urgency"),
      positions: fields(body, "positions"),
      agencies: fields(body, "agencies"),
      assignment: field(body, "assignment"),
      trigger: field(body, "trigger"),
      chancePercent: field(body, "chance_percent"),
      dailyAt: field(body, "daily_at"),
      monthDay: field(body, "month_day"),
      intervalMinutes: field(body, "interval_minutes"),
      activeFrom: field(body, "active_from"),
      activeUntil: field(body, "active_until"),
      weekdays: fields(body, "weekdays").map(Number),
      seasons: fields(body, "seasons"),
      seasonFrom: field(body, "season_from"),
      seasonUntil: field(body, "season_until"),
      cooldownMinutes: field(body, "cooldown_minutes"),
      weight: field(body, "weight"),
      claimable: field(body, "claimable") === "1",
      pay: field(body, "pay").replace(/[$,\s]/g, "") || "0",
      enabled: field(body, "enabled") === "1",
    };
  }

  /** The form, on its own page. `task` null means a new one. */
  function jobForm(c: Context, task: FarmTaskRow | null) {
    const viewer = c.get("viewer");
    return JobForm({
      task,
      positions: positionNames(store.getConfig(web.guildId)),
      agencies: agencyNames(store.getConfig(web.guildId)),
      categories: store.getFarmTaskCategories(web.guildId),
      csrf: viewer.session.csrfToken,
      token: issueActionToken(
        viewer,
        task ? `farm:edit:${task.id}` : "farm:new",
      ),
      draft: drafts.take(
        viewer.session.id,
        task ? `/farm/${task.id}/edit` : "/farm/new",
      ),
    });
  }

  app.get("/farm", gate("farmtasks"), (c) => {
    const viewer = c.get("viewer");
    const tasks = store.getFarmTasks(web.guildId);

    return shell(
      c,
      "Farm jobs",
      Columns({
        cols: [
          JobList({
            tasks,
            config: store.getConfig(web.guildId),
            csrf: viewer.session.csrfToken,
            bulkToken: issueActionToken(viewer, "farm:all"),
            pick: viewer.can("farmtasks.manage") ? bulkFor(viewer, "/farm") : null,
            canManage: viewer.can("farmtasks.manage"),
            proofsWaiting: farmProofs.countPendingProofs(web.guildId),
          }),
          JobRunList({
            runs: store.getFarmTaskRuns(web.guildId, 30),
            titles: new Map(tasks.map((task) => [task.id, task.title])),
            clear: viewer.can("farmtasks.manage")
              ? {
                  waiting: store.getUntakenFarmTaskRuns(web.guildId, Date.now()).length,
                  csrf: viewer.session.csrfToken,
                  token: issueActionToken(viewer, "farm:clear"),
                }
              : null,
          }),
        ],
      }),
    );
  });

  /*
   * The whole catalogue at once.
   *
   * Its own route rather than a mode on the job form: it takes no id, and the
   * single-use token matters more here than anywhere else on this page — a
   * refresh that reapplied "by chance, 8%" over a catalogue somebody had since
   * put right would undo their work silently.
   */
  /*
   * Several live jobs at once: a preview, then the change — the same two
   * steps, and the same readers, as the records.
   */
  const farmBulkFields = ["kind", "urgency", "category", "cooldownHours", "weight", "claimable", "mode", "chance"] as const;
  const readFarmBulk = (body: FormBody) =>
    farmBulkOps.readFarmBulkAction({
      kind: field(body, "kind"),
      urgency: field(body, "urgency"),
      category: field(body, "category"),
      cooldownHours: field(body, "cooldownHours"),
      weight: field(body, "weight"),
      claimable: field(body, "claimable"),
      mode: field(body, "mode"),
      chance: field(body, "chance"),
    });

  app.post("/farm/bulk", gate("farmtasks.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody({ all: true });

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/farm" }));
    }

    if (!viewer.mayMassEdit()) {
      setFlash(c, web, {
        tone: "bad",
        lines: ["Changing jobs in bulk is for the Owner, the Co-Owner, and anybody with the Config permission."],
      });
      return c.redirect("/farm");
    }

    const action = readFarmBulk(body);
    const planned = action.ok
      ? farmBulkOps.previewFarmBulk(web.guildId, fields(body, "ids").map(Number), action.value)
      : action;
    if (!planned.ok) {
      keepDraft(c, viewer, "/farm", body);
      setFlash(c, web, { tone: "bad", lines: [planned.reason] });
      return c.redirect("/farm");
    }

    const carry: Record<string, string> = {};
    for (const name of farmBulkFields) {
      const value = field(body, name);
      if (value) carry[name] = value;
    }

    return shell(
      c,
      "Check before it's done",
      BulkPreview({
        description: farmBulkOps.describeFarmBulk(planned.value.action),
        warning: planned.value.warning,
        rows: planned.value.rows.map((row) => ({
          id: row.task.id,
          ref: `#${row.task.id}`,
          href: `/farm/${row.task.id}`,
          name: row.task.title,
          change: row.change,
          applies: row.applies,
        })),
        carry,
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, "farm:bulk"),
        back: "/farm",
        apply: "/farm/bulk/apply",
        noun: { one: "job", many: "jobs" },
      }),
    );
  });

  app.post("/farm/bulk/apply", gate("farmtasks.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody({ all: true });

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/farm" }));
    }

    if (!once(viewer, "farm:bulk", body)) {
      setFlash(c, web, spent);
      return c.redirect("/farm");
    }

    const action = readFarmBulk(body);
    const result = action.ok
      ? await farmBulkOps.applyFarmBulk(client, viewer.member.id, web.guildId, fields(body, "ids").map(Number), action.value)
      : action;

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    return c.redirect("/farm");
  });

  app.post("/farm/all", gate("farmtasks.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/farm" }));
    }

    if (!once(viewer, "farm:all", body)) {
      setFlash(c, web, spent);
      return c.redirect("/farm");
    }

    const result = await farmOps.setAllTriggers(
      client,
      viewer.member.id,
      web.guildId,
      {
        mode: field(body, "mode"),
        chancePercent: field(body, "chance_percent"),
      },
    );

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    return c.redirect("/farm");
  });

  // Clearing away old jobs nobody took. Single-use, so a refresh doesn't run it twice.
  app.post("/farm/clear-untaken", gate("farmtasks.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/farm" }));
    }
    if (!once(viewer, "farm:clear", body)) {
      setFlash(c, web, spent);
      return c.redirect("/farm");
    }

    const result = await farmOps.clearUntakenRuns(client, viewer.member.id, web.guildId, Number(field(body, "hours")));
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/farm");
  });

  // The sheet: every job a row, edited together. Ahead of /farm/:id too.

  /** The jobs the sheet shows: one area, or a search, or all of them. */
  function sheetTasks(area: string, query: string) {
    const all = store.getFarmTasks(web.guildId);
    const wanted = query.trim().toLowerCase();
    return {
      all,
      shown: all
        .filter((task) => !area || (task.category ?? "") === area)
        .filter((task) => !wanted || task.title.toLowerCase().includes(wanted))
        .sort((a, b) => (a.category ?? "").localeCompare(b.category ?? "") || a.title.localeCompare(b.title)),
    };
  }

  function sheetPage(
    c: Context,
    area: string,
    query: string,
    refused?: { typed: Map<number, farmOps.SheetRow>; rowErrors: Record<number, string>; picked?: Set<number>; fill?: SheetFill },
  ) {
    const viewer = c.get("viewer");
    const { all, shown } = sheetTasks(area, query);
    return shell(
      c,
      "Farm jobs sheet",
      FarmSheet({
        tasks: shown,
        areas: [...new Set(all.map((task) => task.category).filter((name): name is string => Boolean(name)))].sort(),
        filter: { area, query },
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, "farm:sheet"),
        typed: refused?.typed,
        rowErrors: refused?.rowErrors,
        picked: refused?.picked,
        fill: refused?.fill,
        total: all.length,
      }),
      { wide: true },
    );
  }

  /** The sheet changes many jobs at once, so it's held to the same rule as the bulk tools. */
  const SHEET_REFUSED = "Editing jobs in a sheet is for the Owner, the Co-Owner, and anybody with the Config permission.";

  app.get("/farm/sheet", gate("farmtasks.manage"), (c) => {
    if (!c.get("viewer").mayMassEdit()) {
      setFlash(c, web, { tone: "bad", lines: [SHEET_REFUSED] });
      return c.redirect("/farm");
    }
    return sheetPage(c, (c.req.query("area") ?? "").slice(0, 60), (c.req.query("q") ?? "").slice(0, 60));
  });

  app.post("/farm/sheet", gate("farmtasks.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody({ all: true });
    const back = field(body, "back").startsWith("/farm/sheet") ? field(body, "back") : "/farm/sheet";
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }
    if (!viewer.mayMassEdit()) {
      setFlash(c, web, { tone: "bad", lines: [SHEET_REFUSED] });
      return c.redirect("/farm");
    }
    const backUrl = new URL(back, "http://x");
    const backArea = (backUrl.searchParams.get("area") ?? "").slice(0, 60);
    const backQuery = (backUrl.searchParams.get("q") ?? "").slice(0, 60);
    if (field(body, "fill") === "1") {
      // Fill saves nothing, so it spends no token: the sheet comes straight
      // back with the ticked rows filled, to look over and save.
      const typedRows = readSheetRows(body);
      const picked = fields(body, "pick").map(Number).filter((id) => id > 0);
      const asked = { column: field(body, "fill_column"), value: field(body, "fill_value").slice(0, 200) };
      const filled = farmOps.fillSheetColumn(typedRows, picked, asked.column, asked.value);
      if (!filled.ok) c.status(400);
      return sheetPage(c, backArea, backQuery, {
        typed: new Map((filled.ok ? filled.value.rows : typedRows).map((row) => [row.id, row])),
        rowErrors: {},
        picked: new Set(picked),
        fill: filled.ok ? { ...asked, note: filled.notes[0] } : { ...asked, error: filled.reason },
      });
    }
    if (!once(viewer, "farm:sheet", body)) {
      setFlash(c, web, spent);
      return c.redirect(back);
    }
    const rows = readSheetRows(body);
    const result = await farmOps.saveSheet(client, viewer.member.id, web.guildId, rows);
    if (!result.ok && Object.keys(result.rowErrors).length === 0) {
      setFlash(c, web, { tone: "bad", lines: [result.reason] });
      return c.redirect("/farm");
    }
    if (!result.ok) {
      // Straight back, every cell as typed and every wrong row marked.
      c.status(400);
      return sheetPage(c, backArea, backQuery, {
        typed: new Map(rows.map((row) => [row.id, row])),
        rowErrors: result.rowErrors,
        picked: new Set(fields(body, "pick").map(Number).filter((id) => id > 0)),
      });
    }
    setFlash(c, web, { tone: "ok", lines: result.notes });
    return c.redirect(back);
  });

  /** The sheet's rows as typed. */
  function readSheetRows(body: Record<string, string | File | (string | File)[]>): farmOps.SheetRow[] {
    // A tick box sends a hidden 0 and then, ticked, a 1: the last one says.
    const ticked = (name: string) => fields(body, name).at(-1) === "1";
    return [...new Set(fields(body, "rows").map(Number))]
      .filter((id) => id > 0)
      .map((id) => {
        const cell = (name: string) => field(body, `r${id}_${name}`);
        return {
          id,
          rev: Number(cell("rev")),
          title: cell("title"),
          category: cell("category"),
          location: cell("location"),
          urgency: cell("urgency"),
          pay: cell("pay"),
          trigger: cell("trigger"),
          chance: cell("chance"),
          at: cell("at"),
          every: cell("every"),
          cooldown: cell("cooldown"),
          weight: cell("weight"),
          claimable: ticked(`r${id}_claimable`),
          enabled: ticked(`r${id}_enabled`),
        };
      });
  }

  // Proof of paid jobs. Ahead of /farm/:id, which would take "proof" for an id.
  app.get("/farm/proof", gate("farmtasks"), (c) => {
    const viewer = c.get("viewer");
    return shell(
      c,
      "Proof of paid jobs",
      ProofQueue({
        pending: farmProofs.listProofs(web.guildId, "pending").map(proofCard),
        decided: [...farmProofs.listProofs(web.guildId, "approved", 10), ...farmProofs.listProofs(web.guildId, "rejected", 10)]
          .sort((a, b) => (b.reviewedAt ?? 0) - (a.reviewedAt ?? 0))
          .slice(0, 12)
          .map(proofCard),
        review: viewer.can("farmtasks.manage")
          ? { csrf: viewer.session.csrfToken, token: issueActionToken(viewer, "farm:proof") }
          : null,
      }),
    );
  });

  app.post("/farm/proof/:run", gate("farmtasks.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/farm/proof" }));
    }
    if (!once(viewer, "farm:proof", body)) {
      setFlash(c, web, spent);
      return c.redirect("/farm/proof");
    }
    const result = await farmPay.reviewProof(
      client,
      viewer.member.id,
      web.guildId,
      Number(c.req.param("run")),
      field(body, "decision") === "approve",
      field(body, "note"),
    );
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/farm/proof");
  });

  /*
   * A proof screenshot: for whoever looks after farm jobs, and for the one who
   * sent it. Nobody else, so it isn't a picture anybody can find by number.
   */
  app.get("/farm/proof/image/:id", (c) => {
    const viewer = c.get("viewer");
    const image = farmProofs.getImage(Number(c.req.param("id")));
    const proof = image ? farmProofs.getProof(image.runId) : null;
    if (!image || !proof || proof.guildId !== web.guildId || !(viewer.can("farmtasks") || proof.doerId === viewer.session.userId)) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    return new Response(new Uint8Array(image.data), {
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });

  app.get("/farm/new", gate("farmtasks.manage"), (c) =>
    shell(c, "New farm job", jobForm(c, null) as never),
  );

  app.post("/farm/new", gate("farmtasks.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody({ all: true });

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/farm/new" }));
    }

    // A refresh would otherwise leave two copies of the same job in the
    // catalogue, both firing.
    if (!once(viewer, "farm:new", body)) {
      setFlash(c, web, spent);
      return c.redirect("/farm");
    }

    const result = await farmOps.createTask(
      client,
      viewer.member.id,
      web.guildId,
      readJob(body),
    );

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    if (!result.ok) keepDraft(c, viewer, "/farm/new", body);
    return c.redirect(result.ok ? `/farm/${result.value.id}` : "/farm/new");
  });

  /** Looks a job up, or null when it isn't this guild's. */
  function findJob(c: Context) {
    const task = store.getFarmTask(Number(c.req.param("id")));
    return task && task.guildId === web.guildId ? task : null;
  }

  app.get("/farm/:id/edit", gate("farmtasks.manage"), (c) => {
    const task = findJob(c);
    if (!task) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    return shell(c, `Edit ${task.title}`, jobForm(c, task) as never);
  });

  app.get("/farm/:id", gate("farmtasks"), (c) => {
    const task = findJob(c);
    if (!task) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const viewer = c.get("viewer");
    const runs = store
      .getFarmTaskRuns(web.guildId, 200)
      .filter((run) => run.taskId === task.id)
      .slice(0, 20);

    return shell(c, task.title, [
      JobDetail({ task, runs }),
      !viewer.can("farmtasks.manage") ? null : JobActions({
        task,
        csrf: viewer.session.csrfToken,
        fireToken: issueActionToken(viewer, `farm:fire:${task.id}`),
        removeToken: issueActionToken(viewer, `farm:remove:${task.id}`),
        channelSet: store.getConfig(web.guildId).farmTaskChannelId !== null,
      }),
      JobRunList({ runs, titles: new Map([[task.id, task.title]]) }),
    ] as never);
  });

  /** The three job POSTs, which share their lookup and their CSRF check. */
  function jobAction(
    suffix: string,
    purpose: (id: number) => string,
    run: (input: {
      c: Context;
      viewer: Viewer;
      task: FarmTaskRow;
      body: FormBody;
    }) => Promise<OpResult<unknown> | Response>,
  ): void {
    app.post(`/farm/:id${suffix}`, gate("farmtasks.manage"), async (c) => {
      const task = findJob(c);
      if (!task) {
        c.status(404);
        return shell(c, "Not found", NotFound({}));
      }

      const viewer = c.get("viewer");
      const body = await c.req.parseBody({ all: true });
      const back = `/farm/${task.id}`;

      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
      }

      if (!once(viewer, purpose(task.id), body)) {
        setFlash(c, web, spent);
        return c.redirect(back);
      }

      const outcome = await run({ c, viewer, task, body });
      if (outcome instanceof Response) return outcome;

      if (!outcome.ok) keepDraft(c, viewer, back, body);

      setFlash(c, web, {
        tone: outcome.ok ? "ok" : "bad",
        lines: outcome.ok ? outcome.notes : [outcome.reason],
      });
      return c.redirect(back);
    });
  }

  jobAction("", (id) => `farm:edit:${id}`, async ({ c, viewer, task, body }) => {
    const result = await farmOps.updateTask(
      client,
      viewer.member.id,
      task,
      readJob(body),
    );

    // A rejected edit goes back to the form, not to the job, so the answer is
    // in front of the fields it is about — and the fields still hold what was
    // typed rather than what is on file.
    if (!result.ok) {
      keepDraft(c, viewer, `/farm/${task.id}/edit`, body);
      setFlash(c, web, { tone: "bad", lines: [result.reason] });
      return c.redirect(`/farm/${task.id}/edit`);
    }
    return result;
  });

  jobAction("/fire", (id) => `farm:fire:${id}`, async ({ viewer, task }) =>
    farmOps.fireTask(client, viewer.member.id, task),
  );

  jobAction("/remove", (id) => `farm:remove:${id}`, async ({ c, task, viewer, body }) => {
    // Typing the title is the guard here: delete sits on the same page as the
    // rest of the controls, and a misclick shouldn't cost the whole job.
    if (field(body, "confirm") !== task.title) {
      return fail("That title doesn't match, so nothing was deleted.");
    }

    const result = await farmOps.removeTask(client, viewer.member.id, task);
    if (!result.ok) return result;

    setFlash(c, web, { tone: "ok", lines: result.notes });
    return c.redirect("/farm");
  });


  // -------------------------------------------------------------------------
  // The policy library
  // -------------------------------------------------------------------------

  /*
   * Reading is open to anyone with a session, like the documents and the
   * roster: a policy exists to be followed, and one only the people who wrote
   * it can read is not doing its job. Writing sits behind its own feature.
   *
   * Drafts are the exception, and are withheld from everybody but the writers.
   * A draft is not the rule yet, and somebody finding one and following it is
   * the failure this state exists to prevent.
   */
  function readablePolicies(viewer: Viewer) {
    const all = store.getPolicies(web.guildId);
    return viewer.can("policies")
      ? { visible: all, anyExist: all.length > 0 }
      : {
          visible: all.filter((policy) => policy.state !== "draft"),
          anyExist: all.length > 0,
        };
  }

  /** Looks one up, refusing another guild's and a draft this reader may not see. */
  function findPolicy(c: Context) {
    const viewer = c.get("viewer");
    const policy = store.getPolicy(Number(c.req.param("id")));
    if (!policy || policy.guildId !== web.guildId) return null;
    if (policy.state === "draft" && !viewer.can("policies")) return null;
    return policy;
  }

  // --- Partner orders -------------------------------------------------------
  // Orders from the website's partner portal, the partners who place them and
  // the catalogue they order from. Behind the Partner orders feature.

  const ordersPost = (
    path: string,
    back: (c: Context) => string,
    run: (
      c: Context,
      viewer: Viewer,
      body: Record<string, string | File>,
    ) => Promise<{ ok: true; notes: string[] } | { ok: false; reason: string }> | { ok: true; notes: string[] } | { ok: false; reason: string },
  ) =>
    // Partners and the catalogue are Setup, a payment link is Payments, and
    // working an order is Handle.
    app.post(
      path,
      gate(
        path.endsWith("/payment-link")
          ? "orders.payments"
          : path.startsWith("/orders/partners") || path.startsWith("/orders/catalogue")
            ? "orders.setup"
            : "orders.handle",
      ),
      async (c) => {
      const viewer = c.get("viewer");
      const body = await c.req.parseBody();
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: back(c) }));
      }
      const result = await run(c, viewer, body);
      setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
      return c.redirect(back(c));
    },
    );

  /** Partners and the catalogue, read-only to anybody who may only look. */
  const setupOnly = (c: Context, page: Renderable): Renderable =>
    (c.get("viewer") as Viewer).can("orders.setup")
      ? page
      : (ReadOnly({ needs: "Partners and the catalogue", children: page as never }) as Renderable);

  // Removed ones too: their past orders still need a name.
  const partnerMap = () => new Map(partnerStore.listPartners(web.guildId, true).map((partner) => [partner.id, partner]));

  // -------------------------------------------------------------------------
  // News for the website
  // -------------------------------------------------------------------------

  const newsWriters = async (c: Context, next: Next) => {
    const viewer = c.get("viewer") as Viewer | undefined;
    if (!viewer?.mayWriteNews()) {
      c.status(403);
      return shell(c, "Not for you", Forbidden({ feature: "website.news" }));
    }
    return next();
  };

  const articleForm = (c: Context, article: newsStore.NewsArticle | null) => {
    const viewer = c.get("viewer");
    const page = article ? `/articles/${article.id}` : "/articles/new";
    return shell(
      c,
      article ? article.title : "Write an article",
      ArticleForm({
        article,
        images: siteStore.getSiteAssets(web.guildId),
        defaultByline: signingName(web.guildId, viewer.session.userId, viewer.member.displayName),
        csrf: viewer.session.csrfToken,
        draft: drafts.take(viewer.session.id, page),
        canAddPhotos: viewer.mayEditSite(),
        facebrowser: article
          ? {
              page: fb.isFacebrowserConfigured() ? chosenPage() : null,
              preview: fbOps.articlePostText(article, web.publicUrl),
              canSetUp: viewer.can("website.social"),
            }
          : null,
      }),
    );
  };

  /** The article a route is about, or null where it isn't this server's. */
  const findArticle = (c: Context) => {
    const article = newsStore.getArticle(Number(c.req.param("id")));
    return article && article.guildId === web.guildId ? article : null;
  };

  /** A news form sent in: CSRF, then the op, then back with a flash. */
  const newsPost = (
    path: string,
    run: (c: Context, viewer: Viewer, body: FormBody) => Promise<{ outcome: OpResult<unknown>; back: string; page: string } | Response>,
  ) =>
    app.post(path, newsWriters, async (c) => {
      const viewer = c.get("viewer");
      const body = await c.req.parseBody();
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/articles" }));
      }
      const result = await run(c, viewer, body);
      if (result instanceof Response) return result;
      if (!result.outcome.ok) keepDraft(c, viewer, result.page, body);
      setFlash(c, web, {
        tone: result.outcome.ok ? "ok" : "bad",
        lines: result.outcome.ok ? result.outcome.notes : [result.outcome.reason],
      });
      return c.redirect(result.outcome.ok ? result.back : result.page);
    });

  const articleInput = (body: FormBody) => ({
    title: field(body, "title"),
    slug: field(body, "slug"),
    summary: typeof body.summary === "string" ? body.summary : "",
    body: typeof body.body === "string" ? body.body : "",
    imageId: field(body, "image"),
    frame: { x: field(body, "frameX"), y: field(body, "frameY"), zoom: field(body, "frameZoom"), for: field(body, "frameFor") },
    byline: field(body, "byline"),
  });

  app.get("/articles", newsWriters, async (c) => {
    const articles = newsStore.listArticles(web.guildId);
    return shell(c, "News", NewsList({ articles, members: await memberNames(articles.map((one) => one.authorId)) }));
  });

  app.get("/articles/new", newsWriters, (c) => articleForm(c, null));

  app.get("/articles/:id{[0-9]+}", newsWriters, (c) => {
    const article = findArticle(c);
    if (!article) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    return articleForm(c, article);
  });

  newsPost("/articles/new", async (_c, viewer, body) => {
    const outcome = await newsOps.saveArticle(client, viewer.member.id, web.guildId, null, articleInput(body));
    return { outcome, page: "/articles/new", back: outcome.ok ? `/articles/${outcome.value.id}` : "/articles" };
  });

  newsPost("/articles/:id{[0-9]+}", async (c, viewer, body) => {
    const id = Number(c.req.param("id"));
    const outcome = await newsOps.saveArticle(client, viewer.member.id, web.guildId, id, articleInput(body));
    return { outcome, page: `/articles/${id}`, back: `/articles/${id}` };
  });

  newsPost("/articles/:id{[0-9]+}/publish", async (c, viewer, body) => {
    const id = Number(c.req.param("id"));
    const outcome = await newsOps.publishArticle(client, viewer.member.id, web.guildId, id, field(body, "publish") === "1");
    // Published with "share it on Facebrowser too" ticked: one press for both.
    if (outcome.ok && outcome.value.publishedAt !== null && field(body, "facebrowser") === "1") {
      const shared = await fbOps.shareArticle(client, viewer.member.id, web.guildId, id, web.publicUrl);
      const notes = [...outcome.notes, ...(shared.ok ? shared.notes : [`It wasn't shared on Facebrowser: ${shared.reason}`])];
      return { outcome: { ...outcome, notes }, page: `/articles/${id}`, back: `/articles/${id}` };
    }
    return { outcome, page: `/articles/${id}`, back: `/articles/${id}` };
  });

  newsPost("/articles/:id{[0-9]+}/facebrowser", async (c, viewer) => {
    const id = Number(c.req.param("id"));
    const outcome = await fbOps.shareArticle(client, viewer.member.id, web.guildId, id, web.publicUrl);
    return { outcome, page: `/articles/${id}`, back: `/articles/${id}` };
  });

  newsPost("/articles/:id{[0-9]+}/facebrowser/update", async (c, viewer) => {
    const id = Number(c.req.param("id"));
    const outcome = await fbOps.updateSharedArticle(client, viewer.member.id, web.guildId, id, web.publicUrl);
    return { outcome, page: `/articles/${id}`, back: `/articles/${id}` };
  });

  newsPost("/articles/:id{[0-9]+}/facebrowser/delete", async (c, viewer) => {
    const id = Number(c.req.param("id"));
    const outcome = await fbOps.unshareArticle(client, viewer.member.id, web.guildId, id);
    return { outcome, page: `/articles/${id}`, back: `/articles/${id}` };
  });

  // -------------------------------------------------------------------------
  // Facebrowser: the market's page, worked from here
  // -------------------------------------------------------------------------

  const social = gate("website.social");

  /** The page chosen to post as, from the settings. */
  const chosenPage = (): ChosenPage | null => {
    const config = store.getConfig(web.guildId);
    return config.facebrowserPageId === null
      ? null
      : { id: config.facebrowserPageId, name: config.facebrowserPageName ?? "the page", username: config.facebrowserPageUsername };
  };

  const pagePicker = async (viewer: Viewer, current: ChosenPage | null) => {
    const pages = await fb.listMyPages();
    return PagePicker({
      pages: pages.ok ? pages.data : null,
      error: pages.ok ? null : pages.error,
      current,
      csrf: viewer.session.csrfToken,
    });
  };

  /** A Facebrowser form sent in: CSRF, then the op, then back with a flash. */
  const socialPost = (
    path: string,
    run: (c: Context, viewer: Viewer, body: FormBody) => Promise<{ outcome: OpResult<unknown>; back: string; draft?: boolean }>,
    parse?: (c: Context) => Promise<FormBody>,
  ) =>
    app.post(path, social, async (c) => {
      const viewer = c.get("viewer");
      const body = parse ? await parse(c) : await c.req.parseBody();
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/social" }));
      }
      const { outcome, back, draft } = await run(c, viewer, body);
      if (!outcome.ok && draft) keepDraft(c, viewer, "/social", body);
      setFlash(c, web, { tone: outcome.ok ? "ok" : "bad", lines: outcome.ok ? outcome.notes : [outcome.reason] });
      return c.redirect(back);
    });

  app.get("/social", social, async (c) => {
    const viewer = c.get("viewer");
    if (!fb.isFacebrowserConfigured()) return shell(c, "Facebrowser", NotSetUp({}));
    const page = chosenPage();
    if (!page) return shell(c, "Facebrowser", ChoosePage({ picker: await pagePicker(viewer, null) }));

    const listed = await fb.listPosts(page.id, c.req.query("cursor") || null);
    const articles = new Map(
      newsStore
        .listArticles(web.guildId)
        .filter((article) => article.facebrowserPostId)
        .map((article) => [article.facebrowserPostId!, article] as const),
    );
    const kept = drafts.take(viewer.session.id, "/social");
    const draft = kept?.form === "/social/posts" && typeof kept.values.content === "string" ? kept.values.content : "";
    return shell(
      c,
      "Facebrowser",
      SocialPage({
        page,
        posts: listed.ok ? listed.data.posts : [],
        next: listed.ok ? listed.data.next : null,
        error: listed.ok ? null : listed.error,
        articles,
        picker: await pagePicker(viewer, page),
        csrf: viewer.session.csrfToken,
        draft,
      }),
    );
  });

  socialPost("/social/page", async (_c, viewer, body) => ({
    outcome: await fbOps.choosePage(client, viewer.member.id, web.guildId, Number(field(body, "page"))),
    back: "/social",
  }));

  socialPost(
    "/social/posts",
    async (_c, viewer, body) => {
      const given = body.photos;
      const files = (Array.isArray(given) ? given : given === undefined ? [] : [given]).filter(
        (one): one is File => one instanceof File && one.size > 0,
      );
      const outcome = await fbOps.createPagePost(client, viewer.member.id, web.guildId, {
        content: typeof body.content === "string" ? body.content : "",
        photos: await Promise.all(files.map(async (file) => ({ name: file.name, bytes: Buffer.from(await file.arrayBuffer()) }))),
      });
      return { outcome, back: "/social", draft: true };
    },
    // Read whole before anything is answered, as for the other uploads.
    (c) => c.req.parseBody({ all: true }),
  );

  /** The post a route names, as Facebrowser knows it. */
  const postIdOf = (c: Context): string => c.req.param("id") ?? "";

  socialPost("/social/posts/:id/edit", async (c, viewer, body) => ({
    outcome: await fbOps.editPagePost(client, viewer.member.id, web.guildId, postIdOf(c), typeof body.content === "string" ? body.content : ""),
    back: `/social#post-${encodeURIComponent(postIdOf(c))}`,
  }));

  socialPost("/social/posts/:id/delete", async (c, viewer) => ({
    outcome: await fbOps.deletePagePost(client, viewer.member.id, web.guildId, postIdOf(c)),
    back: "/social",
  }));

  socialPost("/social/posts/:id/comment", async (c, viewer, body) => ({
    outcome: await fbOps.commentOnPost(client, viewer.member.id, web.guildId, postIdOf(c), typeof body.content === "string" ? body.content : ""),
    back: `/social/posts/${encodeURIComponent(postIdOf(c))}`,
  }));

  app.get("/social/posts/:id", social, async (c) => {
    const viewer = c.get("viewer");
    const page = chosenPage();
    if (!fb.isFacebrowserConfigured() || !page) return c.redirect("/social");
    const id = postIdOf(c);
    const [post, comments] = await Promise.all([fb.getPost(page.id, id), fb.listComments(page.id, id)]);
    if (!post.ok) {
      setFlash(c, web, { tone: "bad", lines: [post.error] });
      return c.redirect("/social");
    }
    return shell(
      c,
      "A Facebrowser post",
      PostPage({
        page,
        post: post.data,
        comments: comments.ok ? comments.data : null,
        commentsError: comments.ok ? null : comments.error,
        csrf: viewer.session.csrfToken,
      }),
    );
  });

  /**
   * A post's photo, fetched from Facebrowser and handed on: the dashboard's
   * security policy loads images from itself alone. Only ever from GTA:World's
   * own addresses, so this can't be turned into a way to fetch anything else.
   */
  /** The biggest photo passed on from Facebrowser. */
  const SOCIAL_PHOTO_MAX = 15 * 1024 * 1024;

  /**
   * A response's body, or null if it's bigger than `max`: refused on its
   * stated length, and otherwise read only until it passes the limit, so a
   * huge file is never held whole.
   */
  const readCapped = async (response: Response, max: number): Promise<Buffer | null> => {
    const stated = Number(response.headers.get("content-length"));
    if (Number.isFinite(stated) && stated > max) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    if (!response.body) return Buffer.alloc(0);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  };

  app.get("/social/photo", social, async (c) => {
    let address: URL;
    try {
      address = new URL(c.req.query("u") ?? "");
    } catch {
      return c.text("Not a photo address.", 400);
    }
    if (address.protocol !== "https:" || !/(^|\.)gta\.world$/i.test(address.hostname)) return c.text("Not a Facebrowser photo.", 400);
    const response = await fetch(address, { signal: AbortSignal.timeout(20_000), redirect: "error" }).catch(() => null);
    if (!response?.ok) return c.text("Couldn't fetch that photo.", 502);
    const bytes = await readCapped(response, SOCIAL_PHOTO_MAX);
    const mime = bytes ? sniffDocument(bytes) : null;
    if (!bytes || !mime || mime === "application/pdf") return c.text("That isn't a photo.", 502);
    c.header("Content-Type", mime);
    c.header("Cache-Control", "private, max-age=3600");
    c.header("X-Content-Type-Options", "nosniff");
    return c.body(new Uint8Array(bytes));
  });

  newsPost("/articles/:id{[0-9]+}/delete", async (c, viewer) => {
    const id = Number(c.req.param("id"));
    const outcome = await newsOps.deleteArticle(client, viewer.member.id, web.guildId, id);
    return { outcome, page: `/articles/${id}`, back: "/articles" };
  });

  // -------------------------------------------------------------------------
  // Registrations: paid sign-ups on the website, like a market event
  // -------------------------------------------------------------------------

  /** Events a registration can be for: what's coming up. */
  const registrationEvents = () => store.getUpcomingShifts(web.guildId, "event", 50);

  const readRegistrationForm = (body: FormBody, except?: registrationStore.Registration) =>
    registrationOps.readRegistrationFields(
      web.guildId,
      {
        title: field(body, "title"),
        slug: field(body, "slug"),
        fee: field(body, "fee"),
        capacity: field(body, "capacity"),
        shiftId: field(body, "shiftId"),
        open: field(body, "open") === "1",
        sponsorsOpen: false,
        sponsorMin: "",
        booths: "",
        maxEntries: field(body, "maxEntries"),
        judging: field(body, "judging"),
        voteOpensAt: field(body, "opens_date") ? utcFrom(field(body, "opens_date"), field(body, "opens_time")) : null,
        voteClosesAt: field(body, "closes_date") ? utcFrom(field(body, "closes_date"), field(body, "closes_time")) : null,
        voteFee: field(body, "voteFee"),
        approveEntries: field(body, "approveEntries") === "1",
        announce: field(body, "announce") === "1",
      },
      except,
    );

  /** The website pages with a Registration form section naming it. */
  const pagesShowing = (registration: registrationStore.Registration) =>
    siteStore
      .getSitePages(web.guildId)
      .filter((page) =>
        readSiteBlocks(page.published).some(
          (block) => block.type === "registration" && String(block.registration ?? "").trim().toLowerCase() === registration.slug,
        ),
      )
      .map((page) => ({ slug: page.slug, title: page.title }));

  app.get("/registrations", gate("events"), (c) => {
    const viewer = c.get("viewer");
    return shell(
      c,
      "Registrations",
      RegistrationsPage({
        rows: registrationStore
          .listRegistrations(web.guildId)
          .map((registration) => ({
            registration,
            counts: registrationStore.countsFor(registration.id),
          })),
        events: registrationEvents(),
        canManage: viewer.can("events.schedule"),
        csrf: viewer.session.csrfToken,
        draft: drafts.take(viewer.session.id, "/registrations"),
        template: (TEMPLATE_KEYS as readonly string[]).includes(c.req.query("template") ?? "")
          ? (c.req.query("template") as TemplateKey)
          : null,
      }),
    );
  });

  app.post(NEW_REGISTRATION, gate("events.schedule"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/registrations" }));
    }
    const fields = readRegistrationForm(body);
    const template = TEMPLATES[field(body, "template") as TemplateKey] ?? TEMPLATES.blank;
    const result = fields.ok
      ? registrationOps.createRegistration(client, viewer.member.id, web.guildId, fields.value, template.questions)
      : fields;
    if (!result.ok) keepDraft(c, viewer, "/registrations", body);
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect(result.ok ? `/registrations/${result.value.id}` : "/registrations");
  });

  app.get("/registrations/:id{[0-9]+}", gate("events"), async (c) => {
    const registration = registrationStore.getRegistration(Number(c.req.param("id")));
    if (!registration || registration.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const viewer = c.get("viewer");
    const entries = registrationStore.listEntries(registration.id);
    const questions = registrationForms.questionsFor(registration.id);
    const draft = drafts.take(viewer.session.id, `/registrations/${registration.id}`);
    const canManage = viewer.can("events.schedule");
    const headline = (entry: registrationStore.RegistrationEntry) => judging.headline(registration, entry);
    return shell(
      c,
      registration.title,
      RegistrationDetail({
        questions,
        answers: registrationForms.answersForRegistration(registration.id),
        images: registrationForms.imageIdsForRegistration(registration.id),
        votes: judging.voteTotals(registration),
        formSection: QuestionsEditor({
          registration,
          questions,
          answered: new Set(questions.filter((question) => registrationForms.hasAnswers(question.id)).map((question) => question.id)),
          canManage,
          csrf: viewer.session.csrfToken,
          draft,
        }),
        judgingSection: JudgingPanel({
          registration,
          count: judging.tally(registration).map((row) => ({ ...row, headline: headline(row.entry) })),
          money: registration.voteFee > 0 ? registrationForms.voteMoney(registration.id) : null,
          winners: judging.winners(registration).map((entry) => ({ entry, headline: headline(entry) })),
          canManage,
          csrf: viewer.session.csrfToken,
          draft,
        }),
        registration,
        counts: registrationStore.countsFor(registration.id),
        entries,
        event: registration.shiftId ? store.getShift(registration.shiftId) : null,
        pages: pagesShowing(registration),
        events: registrationEvents(),
        members: await memberNames([
          ...entries.flatMap((entry) => [entry.userId, entry.markedBy]),
        ]),
        publicUrl: web.publicUrl,
        canManage,
        csrf: viewer.session.csrfToken,
        draft,
      }),
    );
  });

  app.get("/registrations/:id{[0-9]+}/participants", gate("events"), async (c) => {
    const registration = registrationStore.getRegistration(Number(c.req.param("id")));
    if (!registration || registration.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const participants = registrationStore.listEntries(registration.id).filter((entry) => entry.status === "paid");
    return shell(
      c,
      `Participants: ${registration.title}`,
      ParticipantsPage({
        registration,
        counts: registrationStore.countsFor(registration.id),
        participants,
        event: registration.shiftId ? store.getShift(registration.shiftId) : null,
        members: await memberNames(participants.map((entry) => entry.userId)),
        questions: registrationForms.questionsFor(registration.id),
        answers: registrationForms.answersForRegistration(registration.id),
      }),
    );
  });

  const findRegistration = (id: number) => {
    const found = registrationStore.getRegistration(id);
    return found && found.removedAt === null ? found : null;
  };

  action("registrations", "/registrations/:id{[0-9]+}/edit", "events.schedule", findRegistration, async ({ viewer, record, body }) => {
    const fields = readRegistrationForm(body, record);
    return fields.ok ? registrationOps.updateRegistration(client, viewer.member.id, record, fields.value) : fields;
  });

  action("registrations", "/registrations/:id{[0-9]+}/remove", "events.schedule", findRegistration, async ({ viewer, record }) =>
    registrationOps.removeRegistration(client, viewer.member.id, record),
  );

  // The form: its questions, added, changed, removed and moved.
  const readQuestion = (body: FormBody) =>
    parseQuestion({
      kind: field(body, "kind"),
      label: field(body, "label"),
      help: field(body, "help"),
      required: field(body, "required") === "1",
      options: typeof body.options === "string" ? body.options : "",
      public: field(body, "public") === "1",
      max: field(body, "max"),
    });

  action("registrations", "/registrations/:id{[0-9]+}/questions", "events.schedule", findRegistration, async ({ viewer, record, body }) => {
    const fields = readQuestion(body);
    return fields.ok ? registrationFormOps.addQuestion(client, viewer.member.id, record, fields.value) : fields;
  });

  for (const verb of ["edit", "remove", "up", "down"] as const) {
    action(
      "registrations",
      `/registrations/:id{[0-9]+}/questions/:qid{[0-9]+}/${verb}`,
      "events.schedule",
      findRegistration,
      async ({ c, viewer, record, body }) => {
        const questionId = Number(c.req.param("qid"));
        if (verb === "remove") return registrationFormOps.removeQuestion(client, viewer.member.id, record, questionId);
        if (verb === "up" || verb === "down") {
          return registrationFormOps.moveQuestion(client, viewer.member.id, record, questionId, verb === "up" ? -1 : 1);
        }
        const fields = readQuestion(body);
        return fields.ok ? registrationFormOps.updateQuestion(client, viewer.member.id, record, questionId, fields.value) : fields;
      },
    );
  }

  // Judging: the vote's window, and the results.
  action("registrations", "/registrations/:id{[0-9]+}/voting", "events.schedule", findRegistration, async ({ viewer, record, body }) => {
    const read = (date: string, time: string) => (field(body, date) ? utcFrom(field(body, date), field(body, time)) : null);
    const opens = read("opens_date", "opens_time");
    const closes = read("closes_date", "closes_time");
    if (Number.isNaN(opens) || Number.isNaN(closes)) return fail("Those dates and times couldn't be read.");
    return judging.scheduleVoting(client, viewer.member.id, record, opens, closes);
  });
  action("registrations", "/registrations/:id{[0-9]+}/voting/open", "events.schedule", findRegistration, async ({ viewer, record }) =>
    judging.openVotingNow(client, viewer.member.id, record),
  );
  action("registrations", "/registrations/:id{[0-9]+}/voting/close", "events.schedule", findRegistration, async ({ viewer, record }) =>
    judging.closeVotingNow(client, viewer.member.id, record),
  );
  action("registrations", "/registrations/:id{[0-9]+}/approve-all", "events.schedule", findRegistration, async ({ viewer, record }) =>
    judging.approveAllWaiting(client, viewer.member.id, record),
  );
  app.get("/registrations/:id{[0-9]+}/entries.csv", gate("events"), (c) => {
    const registration = registrationStore.getRegistration(Number(c.req.param("id")));
    if (!registration || registration.guildId !== web.guildId) return c.text("Not found", 404);
    const csv = registrationExport.entriesCsv(registration, web.publicUrl);
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", `attachment; filename="${registration.slug}-entries.csv"`);
    c.header("Cache-Control", "no-store");
    return c.body(csv);
  });
  action("registrations", "/registrations/:id{[0-9]+}/results/announce", "events.schedule", findRegistration, async ({ viewer, record }) =>
    judging.announceResults(client, viewer.member.id, record),
  );
  action("registrations", "/registrations/:id{[0-9]+}/results/withdraw", "events.schedule", findRegistration, async ({ viewer, record }) =>
    judging.withdrawResults(client, viewer.member.id, record),
  );

  // Every picture sent in, for staff, whatever the public may see.
  app.get("/registrations/images/:id{[0-9]+}", gate("events"), (c) => {
    const image = registrationForms.getImage(Number(c.req.param("id")));
    const entry = image ? registrationStore.getEntry(image.entryId) : null;
    if (!image || !entry || entry.guildId !== web.guildId) return c.text("Not found", 404);
    c.header("Content-Type", image.contentType);
    c.header("Cache-Control", "private, max-age=300");
    c.header("X-Content-Type-Options", "nosniff");
    return c.body(new Uint8Array(image.data));
  });

  // Written out rather than through `action`: an entry lives on its registration's page.
  for (const [path, run] of [
    ["paid", registrationOps.markPaidByHand],
    ["cancel", registrationOps.cancelByStaff],
    ["hide", judging.hideEntry],
    ["show", judging.showEntry],
    ["approve", judging.approveEntry],
    ["place", null],
  ] as const) {
    app.post(`/registrations/entries/:id{[0-9]+}/${path}`, gate("events.schedule"), async (c) => {
      const viewer = c.get("viewer");
      const entry = registrationStore.getEntry(Number(c.req.param("id")));
      if (!entry || entry.guildId !== web.guildId) {
        c.status(404);
        return shell(c, "Not found", NotFound({}));
      }
      const back = `/registrations/${entry.registrationId}#entry-${entry.id}`;
      const body = await c.req.parseBody();
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
      }
      const place = field(body, "place");
      const result = run
        ? run(client, viewer.member.id, entry)
        : judging.setPlace(client, viewer.member.id, entry, place ? Number(place) : null);
      setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
      return c.redirect(back);
    });
  }

  // -------------------------------------------------------------------------
  // Payment links: /pay/<name> on the website
  // -------------------------------------------------------------------------

  /** Events a link can be for: what's coming up, then what's recently been. */
  const payLinkEvents = () => [
    ...store.getUpcomingShifts(web.guildId, "event", 50),
    ...store.getPastShifts(web.guildId, "event", 25),
  ];

  const eventsOf = (links: payLinkStore.PayLink[]) => {
    const events = new Map<number, ShiftRow>();
    for (const link of links) {
      const event = link.shiftId ? store.getShift(link.shiftId) : null;
      if (event) events.set(event.id, event);
    }
    return events;
  };

  const readPayLinkForm = (body: FormBody, except?: payLinkStore.PayLink) =>
    payLinkOps.readFields(
      web.guildId,
      {
        name: field(body, "name"),
        label: field(body, "label"),
        amount: field(body, "amount"),
        shiftId: field(body, "shiftId"),
        donation: field(body, "donation") === "1",
      },
      except,
    );

  app.get("/payment-links", gate("treasury"), (c) => {
    const viewer = c.get("viewer");
    const links = payLinkStore.listLinks(web.guildId);
    return shell(
      c,
      "Payment links",
      PayLinksPage({
        links,
        totals: payLinkStore.totalsFor(web.guildId),
        events: eventsOf(links),
        eventChoices: payLinkEvents(),
        publicUrl: web.publicUrl,
        fleeca: isFleecaConfigured(),
        canManage: viewer.can("treasury.manage"),
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, "paylink:new"),
        draft: drafts.take(viewer.session.id, "/payment-links"),
      }),
    );
  });

  app.post("/payment-links/new", gate("treasury.manage"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    // Made from an event's page, it goes back there.
    const next = /^\/events\/\d+$/.test(field(body, "next")) ? field(body, "next") : null;
    const back = next ?? "/payment-links";

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
    }
    if (!once(viewer, "paylink:new", body)) {
      setFlash(c, web, spent);
      return c.redirect(back);
    }

    const fields = readPayLinkForm(body);
    const result = fields.ok ? payLinkOps.createPayLink(client, viewer.member.id, web.guildId, fields.value) : fields;
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    if (!result.ok) {
      keepDraft(c, viewer, back, body);
      return c.redirect(back);
    }
    return c.redirect(next ?? `/payment-links/${result.value.id}`);
  });

  app.get("/payment-links/:id{[0-9]+}", gate("treasury"), async (c) => {
    const link = payLinkStore.getLink(Number(c.req.param("id")));
    if (!link || link.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const viewer = c.get("viewer");
    return shell(
      c,
      `/pay/${link.name}`,
      PayLinkDetail({
        link,
        totals: payLinkStore.totalsFor(web.guildId).get(link.id) ?? { paid: 0, taken: 0 },
        event: link.shiftId ? store.getShift(link.shiftId) : null,
        eventChoices: payLinkEvents(),
        publicUrl: web.publicUrl,
        members: await memberNames([link.createdBy]),
        canManage: viewer.can("treasury.manage"),
        csrf: viewer.session.csrfToken,
        deleteToken: issueActionToken(viewer, `paylink:delete:${link.id}`),
        draft: drafts.take(viewer.session.id, `/payment-links/${link.id}`),
      }),
    );
  });

  action("payment-links", "/payment-links/:id{[0-9]+}", "treasury.manage", payLinkStore.getLink, async ({ viewer, record, body }) => {
    const fields = readPayLinkForm(body, record);
    return fields.ok ? payLinkOps.updatePayLink(client, viewer.member.id, record, fields.value) : fields;
  });

  action("payment-links", "/payment-links/:id{[0-9]+}/switch", "treasury.manage", payLinkStore.getLink, async ({ viewer, record, body }) =>
    payLinkOps.setPayLinkEnabled(client, viewer.member.id, record, field(body, "enabled") === "1"),
  );

  action("payment-links", "/payment-links/:id{[0-9]+}/delete", "treasury.manage", payLinkStore.getLink, async ({ c, viewer, record, body }) => {
    if (!once(viewer, `paylink:delete:${record.id}`, body)) {
      setFlash(c, web, spent);
      return c.redirect(`/payment-links/${record.id}`);
    }
    const result = payLinkOps.deletePayLink(client, viewer.member.id, record);
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/payment-links");
  });

  app.get("/orders", gate("orders"), (c) =>
    shell(
      c,
      "Wholesale orders",
      OrdersPage({
        open: partnerStore.listOrders(web.guildId, { open: true }),
        closed: partnerStore.listOrders(web.guildId, { open: false }, 50),
        partners: partnerMap(),
        channelSet: Boolean(store.getConfig(web.guildId).ordersChannelId),
      }),
    ),
  );

  app.get("/orders/partners", gate("orders"), (c) => {
    const list = partnerStore.listPartners(web.guildId);
    return shell(
      c,
      "Partners",
      setupOnly(
        c,
        PartnersPage({
          partners: list,
          members: new Map(list.map((partner) => [partner.id, partnerStore.membersOf(partner.id)])),
          seen: partnerStore.seenCharacters(web.guildId),
          items: partnerStore.listItems(web.guildId),
          prices: new Map(list.map((partner) => [partner.id, partnerStore.pricesFor(partner.id)])),
          logos: new Map(
            list.flatMap((partner) => {
              const asset = partner.logoAssetId !== null ? siteStore.getSiteAsset(partner.logoAssetId) : null;
              return asset && asset.guildId === web.guildId ? [[partner.id, siteStore.assetSrc(asset)] as [number, string]] : [];
            }),
          ),
          csrf: c.get("viewer").session.csrfToken,
        }),
      ),
    );
  });

  app.get("/orders/requests", gate("orders"), (c) =>
    shell(
      c,
      "Requests",
      RequestsPage({
        open: inquiryStore.listInquiries(web.guildId, { open: true }),
        closed: inquiryStore.listInquiries(web.guildId, { open: false }, 50),
        partners: partnerMap(),
        fresh: inquiryStore.countNewInquiries(web.guildId),
      }),
    ),
  );

  app.get("/orders/requests/:id{[0-9]+}", gate("orders"), async (c) => {
    const inquiry = inquiryStore.getInquiry(Number(c.req.param("id")));
    if (!inquiry || inquiry.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const viewer = c.get("viewer");
    const names = inquiry.handledBy ? await memberNames([inquiry.handledBy]) : new Map<string, string>();
    return shell(
      c,
      `Request #${inquiry.id}`,
      RequestDetail({
        inquiry,
        partner: partnerStore.getPartner(inquiry.partnerId),
        handledBy: inquiry.handledBy ? (names.get(inquiry.handledBy) ?? null) : null,
        canHandle: viewer.can("orders.handle"),
        csrf: viewer.session.csrfToken,
      }),
    );
  });

  ordersPost(
    "/orders/requests/:id{[0-9]+}",
    (c) => `/orders/requests/${c.req.param("id")}`,
    (c, viewer, body) => {
      const status = field(body, "status");
      if (!inquiryStore.isInquiryStatus(status)) return { ok: false, reason: "Unknown status." };
      return inquiryOps.answer(client, viewer.member.id, web.guildId, Number(c.req.param("id")), {
        status,
        reply: typeof body.reply === "string" ? body.reply : "",
      });
    },
  );

  ordersPost(
    "/orders/requests/:id{[0-9]+}/order",
    (c) => `/orders/requests/${c.req.param("id")}`,
    (c, viewer, body) =>
      inquiryOps.makeOrder(client, viewer.member.id, web.guildId, Number(c.req.param("id")), {
        name: field(body, "name"),
        unit: field(body, "unit"),
        quantity: field(body, "quantity"),
        priceEach: field(body, "price_each"),
        note: typeof body.note === "string" ? body.note : "",
      }),
  );

  app.get("/orders/catalogue", gate("orders"), (c) =>
    shell(
      c,
      "Catalogue",
      setupOnly(c, CataloguePage({ items: partnerStore.listItems(web.guildId), csrf: c.get("viewer").session.csrfToken })),
    ),
  );

  app.get("/orders/:id{[0-9]+}", gate("orders"), async (c) => {
    const order = partnerStore.getOrder(Number(c.req.param("id")));
    if (!order || order.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const names = order.handledBy ? await memberNames([order.handledBy]) : new Map<string, string>();
    return shell(
      c,
      `Order #${order.id}`,
      OrderDetail({
        order,
        partner: partnerStore.getPartner(order.partnerId),
        handledBy: order.handledBy ? (names.get(order.handledBy) ?? null) : null,
        csrf: c.get("viewer").session.csrfToken,
        payments: partnerStore.paymentsFor(order.id),
        paidAt: partnerStore.paidAt(order.id),
        charge: partnerOps.chargeFor(order),
        fleeca: isFleecaConfigured(),
        canHandle: c.get("viewer").can("orders.handle"),
        canPay: c.get("viewer").can("orders.payments"),
      }),
    );
  });

  ordersPost(
    "/orders/:id{[0-9]+}",
    (c) => `/orders/${c.req.param("id")}`,
    (c, viewer, body) => {
      const status = field(body, "status");
      if (!partnerStore.isOrderStatus(status)) return { ok: false, reason: "Unknown status." };
      return partnerOps.updateOrderStatus(client, viewer.member.id, web.guildId, Number(c.req.param("id")), {
        status,
        staffNote: typeof body.note === "string" ? body.note : "",
        quote: field(body, "quote"),
      });
    },
  );

  ordersPost(
    "/orders/:id{[0-9]+}/payment-link",
    (c) => `/orders/${c.req.param("id")}`,
    (c, viewer) => partnerOps.makePaymentLink(client, viewer.member.id, web.guildId, Number(c.req.param("id"))),
  );

  ordersPost("/orders/partners/new", () => "/orders/partners", (_c, viewer, body) =>
    partnerOps.savePartner(client, viewer.member.id, web.guildId, {
      name: field(body, "name"),
      kind: field(body, "kind"),
      notes: typeof body.notes === "string" ? body.notes : "",
    }),
  );

  ordersPost(
    "/orders/partners/:id{[0-9]+}",
    (c) => `/orders/partners#partner-${c.req.param("id")}`,
    (c, viewer, body) =>
      partnerOps.savePartner(client, viewer.member.id, web.guildId, {
        id: Number(c.req.param("id")),
        name: field(body, "name"),
        kind: field(body, "kind"),
        notes: typeof body.notes === "string" ? body.notes : "",
        active: field(body, "active") === "1",
      }),
  );

  ordersPost(
    "/orders/partners/:id{[0-9]+}/members",
    (c) => `/orders/partners#partner-${c.req.param("id")}`,
    (c, viewer, body) => {
      const picked = field(body, "character") || field(body, "character_id");
      return partnerOps.addPartnerMember(client, viewer.member.id, web.guildId, {
        partnerId: Number(c.req.param("id")),
        characterId: Number(picked),
        name: field(body, "character_name"),
      });
    },
  );

  ordersPost(
    "/orders/partners/:id{[0-9]+}/portal",
    (c) => `/orders/partners#partner-${c.req.param("id")}`,
    async (c, viewer, body) => {
      const file = body.logo;
      const logo =
        file instanceof File && file.size > 0 ? { bytes: Buffer.from(await file.arrayBuffer()), name: file.name } : null;
      return partnerOps.savePartnerPortal(client, viewer.member.id, web.guildId, {
        id: Number(c.req.param("id")),
        welcome: typeof body.welcome === "string" ? body.welcome : "",
        accent: field(body, "accent"),
        logo,
        removeLogo: field(body, "remove_logo") === "1",
        defaultDelivery: field(body, "default_delivery"),
        defaultNotes: typeof body.default_notes === "string" ? body.default_notes : "",
      });
    },
  );

  ordersPost(
    "/orders/partners/:id{[0-9]+}/prices",
    (c) => `/orders/partners#partner-${c.req.param("id")}`,
    (c, viewer, body) => {
      const typed = new Map<number, string>();
      for (const [key, value] of Object.entries(body)) {
        const match = /^price_(\d+)$/.exec(key);
        if (match && typeof value === "string") typed.set(Number(match[1]), value);
      }
      return partnerOps.savePartnerPrices(client, viewer.member.id, web.guildId, Number(c.req.param("id")), typed);
    },
  );

  ordersPost("/orders/partners/remove-member", () => "/orders/partners", (_c, viewer, body) =>
    partnerOps.removePartnerMember(client, viewer.member.id, web.guildId, Number(field(body, "character"))),
  );

  ordersPost("/orders/partners/:id{[0-9]+}/remove", () => "/orders/partners", (c, viewer) =>
    partnerOps.removePartner(client, viewer.member.id, web.guildId, Number(c.req.param("id"))),
  );

  ordersPost("/orders/catalogue/new", () => "/orders/catalogue", (_c, viewer, body) =>
    partnerOps.saveItem(client, viewer.member.id, web.guildId, {
      name: field(body, "name"),
      unit: field(body, "unit"),
      price: field(body, "price"),
      minQty: field(body, "min_qty"),
    }),
  );

  ordersPost("/orders/catalogue/:id{[0-9]+}", () => "/orders/catalogue", (c, viewer, body) =>
    partnerOps.saveItem(client, viewer.member.id, web.guildId, {
      id: Number(c.req.param("id")),
      name: field(body, "name"),
      unit: field(body, "unit"),
      price: field(body, "price"),
      minQty: field(body, "min_qty"),
      active: field(body, "active") === "1",
    }),
  );

  // --- The shop: the public's orders --------------------------------------
  // Under the same permissions as wholesale orders: Handle works an order,
  // Payments makes a pay link, Setup keeps the catalogue and settings.

  const shopPost = (
    path: string,
    access: "orders.handle" | "orders.payments" | "orders.setup",
    back: (c: Context) => string,
    run: (
      c: Context,
      viewer: Viewer,
      body: Record<string, string | File>,
    ) => Promise<{ ok: true; notes: string[] } | { ok: false; reason: string }> | { ok: true; notes: string[] } | { ok: false; reason: string },
  ) =>
    app.post(path, gate(access), async (c) => {
      const viewer = c.get("viewer");
      const body = await c.req.parseBody();
      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: back(c) }));
      }
      const result = await run(c, viewer, body);
      setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
      return c.redirect(back(c));
    });

  app.get("/shop-orders", gate("orders"), (c) => {
    const open = shopStore.listShopOrders(web.guildId, { open: true });
    const closed = shopStore.listShopOrders(web.guildId, { open: false }, 50);
    const paid = new Set([...open, ...closed].filter((order) => shopStore.shopPaidAt(order.id) !== null).map((order) => order.id));
    return shell(
      c,
      "Shop orders",
      ShopOrdersPage({
        open,
        closed,
        paid,
        settings: shopStore.getShopSettings(web.guildId),
        channelSet: Boolean(store.getConfig(web.guildId).ordersChannelId),
      }),
    );
  });

  app.get("/shop-orders/catalogue", gate("orders"), (c) => {
    const viewer = c.get("viewer");
    return shell(
      c,
      "Shop catalogue",
      ShopCataloguePage({
        items: shopStore.listShopItems(web.guildId),
        settings: shopStore.getShopSettings(web.guildId),
        canSetUp: viewer.can("orders.setup"),
        csrf: viewer.session.csrfToken,
      }),
    );
  });

  app.get("/shop-orders/:id{[0-9]+}", gate("orders"), async (c) => {
    const order = shopStore.getShopOrder(Number(c.req.param("id")));
    if (!order || order.guildId !== web.guildId) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }
    const viewer = c.get("viewer");
    const names = order.handledBy ? await memberNames([order.handledBy]) : new Map<string, string>();
    return shell(
      c,
      `Shop order #${order.id}`,
      ShopOrderDetail({
        order,
        handledBy: order.handledBy ? (names.get(order.handledBy) ?? null) : null,
        payments: shopStore.shopPaymentsFor(order.id),
        paidAt: shopStore.shopPaidAt(order.id),
        charge: shopOps.chargeFor(order),
        fleeca: isFleecaConfigured(),
        canHandle: viewer.can("orders.handle"),
        canPay: viewer.can("orders.payments"),
        csrf: viewer.session.csrfToken,
      }),
    );
  });

  shopPost("/shop-orders/:id{[0-9]+}", "orders.handle", (c) => `/shop-orders/${c.req.param("id")}`, (c, viewer, body) => {
    const status = field(body, "status");
    if (!shopStore.isShopStatus(status)) return { ok: false, reason: "Unknown status." };
    return shopOps.updateOrder(client, viewer.member.id, web.guildId, Number(c.req.param("id")), {
      status,
      total: field(body, "total"),
      staffNote: typeof body.note === "string" ? body.note : "",
    });
  });

  shopPost("/shop-orders/:id{[0-9]+}/payment-link", "orders.payments", (c) => `/shop-orders/${c.req.param("id")}`, (c, viewer) =>
    shopOps.makePaymentLink(client, viewer.member.id, web.guildId, Number(c.req.param("id"))),
  );

  shopPost("/shop-orders/settings", "orders.setup", () => "/shop-orders/catalogue", (_c, viewer, body) =>
    shopOps.saveSettings(client, viewer.member.id, web.guildId, {
      open: field(body, "open") === "1",
      collectOpen: field(body, "collect_open") === "1",
      deliveryOpen: field(body, "delivery_open") === "1",
      deliveryFee: field(body, "delivery_fee"),
      intro: typeof body.intro === "string" ? body.intro : "",
      collectNote: field(body, "collect_note"),
    }),
  );

  const shopItemFields = (body: Record<string, string | File>) => ({
    name: field(body, "name"),
    description: field(body, "description"),
    unit: field(body, "unit"),
    price: field(body, "price"),
    maxQty: field(body, "max_qty"),
    sortOrder: field(body, "sort_order"),
  });

  shopPost("/shop-orders/catalogue/new", "orders.setup", () => "/shop-orders/catalogue", (_c, viewer, body) =>
    shopOps.saveItem(client, viewer.member.id, web.guildId, shopItemFields(body)),
  );

  shopPost(
    "/shop-orders/catalogue/:id{[0-9]+}",
    "orders.setup",
    (c) => `/shop-orders/catalogue#item-${c.req.param("id")}`,
    (c, viewer, body) =>
      shopOps.saveItem(client, viewer.member.id, web.guildId, {
        ...shopItemFields(body),
        id: Number(c.req.param("id")),
        active: field(body, "active") === "1",
      }),
  );

  // --- Changelog ------------------------------------------------------------
  // Everybody signed in reads it; Configuration writes and removes notes.

  app.get("/changelog", async (c) => {
    const viewer = c.get("viewer");
    const config = store.getConfig(web.guildId);
    seedReleases(web.guildId);
    const entries = changelogStore.listEntries(web.guildId, 100);
    const draft = viewer.can("config")
      ? drafts.valuesFor(drafts.take(viewer.session.id, "/changelog"), "/changelog/new")
      : null;
    return shell(
      c,
      "Changelog",
      ChangelogPage({
        entries,
        authors: await memberNames(entries.map((entry) => entry.authorId)),
        channelId: config.changelogChannelId,
        write: viewer.can("config")
          ? {
              csrf: viewer.session.csrfToken,
              title: (draft && drafts.text(draft, "title")) || "",
              body: (draft && drafts.text(draft, "body")) || "",
            }
          : null,
      }),
    );
  });

  app.post("/changelog/new", gate("config"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/changelog" }));
    }
    const result = await changelogOps.writeNote(client, viewer.member.id, web.guildId, {
      title: field(body, "title"),
      body: typeof body.body === "string" ? body.body : "",
    });
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    if (!result.ok) keepDraft(c, viewer, "/changelog", body);
    return c.redirect("/changelog");
  });

  app.post("/changelog/delete", gate("config"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();
    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/changelog" }));
    }
    const result = await changelogOps.deleteNote(
      client,
      viewer.member.id,
      web.guildId,
      Number(field(body, "id")),
    );
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/changelog");
  });

  app.get("/policies", (c) => {
    const viewer = c.get("viewer");
    const { visible, anyExist } = readablePolicies(viewer);

    return shell(
      c,
      "Policies",
      PolicyLibrary({
        policies: visible,
        current: null,
        body: "",
        canEdit: viewer.can("policies"),
        names: new Map(),
        anyExist,
      }),
    );
  });

  // Before `/policies/:id`, which would otherwise match it and look for a
  // policy numbered "new".
  app.get("/policies/new", gate("policies"), (c) => {
    const viewer = c.get("viewer");
    return shell(
      c,
      "A new policy",
      PolicyEditor({
        policy: null,
        categories: store.getPolicyCategories(web.guildId),
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, "policy:new"),
        draft: drafts.take(viewer.session.id, "/policies/new"),
      }),
    );
  });

  app.post("/policies/new", gate("policies"), async (c) => {
    const viewer = c.get("viewer");
    const body = await c.req.parseBody();

    const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
    if (failure) {
      c.status(403);
      return shell(c, "Not sent", StaleForm({ reason: failure.reason, back: "/policies/new" }));
    }

    // A refresh would otherwise file the same policy twice, and a library with
    // two copies of a rule is a library nobody trusts.
    if (!once(viewer, "policy:new", body)) {
      setFlash(c, web, spent);
      return c.redirect("/policies");
    }

    const result = await policyOps.createPolicy(
      client,
      viewer.member.id,
      web.guildId,
      readPolicy(body),
    );

    setFlash(c, web, {
      tone: result.ok ? "ok" : "bad",
      lines: result.ok ? result.notes : [result.reason],
    });
    if (!result.ok) keepDraft(c, viewer, "/policies/new", body);
    return c.redirect(result.ok ? `/policies/${result.value.id}` : "/policies/new");
  });

  app.get("/policies/:id/edit", gate("policies"), (c) => {
    const policy = findPolicy(c);
    if (!policy) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const viewer = c.get("viewer");
    return shell(
      c,
      `Edit ${policy.title}`,
      PolicyEditor({
        policy,
        categories: store.getPolicyCategories(web.guildId),
        csrf: viewer.session.csrfToken,
        token: issueActionToken(viewer, `policy:edit:${policy.id}`),
        draft: drafts.take(viewer.session.id, `/policies/${policy.id}/edit`),
      }),
    );
  });

  app.get("/policies/:id", async (c) => {
    const policy = findPolicy(c);
    if (!policy) {
      c.status(404);
      return shell(c, "Not found", NotFound({}));
    }

    const viewer = c.get("viewer");
    const { visible, anyExist } = readablePolicies(viewer);
    const names = await memberNames([policy.createdBy, policy.updatedBy]);

    return shell(c, policy.title, [
      PolicyLibrary({
        policies: visible,
        current: policy,
        body: renderDiscordMarkdown(policy.body),
        canEdit: viewer.can("policies"),
        names,
        anyExist,
      }),
      ...(viewer.can("policies")
        ? [
            PolicyActions({
              policy,
              csrf: viewer.session.csrfToken,
              stateToken: issueActionToken(viewer, `policy:state:${policy.id}`),
              deleteToken: issueActionToken(viewer, `policy:delete:${policy.id}`),
            }),
          ]
        : []),
    ] as never);
  });

  /** The three policy POSTs, which share their lookup and their CSRF check. */
  function policyAction(
    suffix: string,
    purpose: (id: number) => string,
    run: (input: {
      c: Context;
      viewer: Viewer;
      policy: PolicyRow;
      body: FormBody;
    }) => Promise<OpResult<unknown> | Response>,
  ): void {
    app.post(`/policies/:id${suffix}`, gate("policies"), async (c) => {
      const policy = findPolicy(c);
      if (!policy) {
        c.status(404);
        return shell(c, "Not found", NotFound({}));
      }

      const viewer = c.get("viewer");
      const body = await c.req.parseBody();
      const back = `/policies/${policy.id}`;

      const failure = checkCsrf(c, web, viewer, field(body, "_csrf"));
      if (failure) {
        c.status(403);
        return shell(c, "Not sent", StaleForm({ reason: failure.reason, back }));
      }

      if (!once(viewer, purpose(policy.id), body)) {
        setFlash(c, web, spent);
        return c.redirect(back);
      }

      const outcome = await run({ c, viewer, policy, body });
      if (outcome instanceof Response) return outcome;

      if (!outcome.ok) keepDraft(c, viewer, back, body);

      setFlash(c, web, {
        tone: outcome.ok ? "ok" : "bad",
        lines: outcome.ok ? outcome.notes : [outcome.reason],
      });
      return c.redirect(back);
    });
  }

  policyAction("", (id) => `policy:edit:${id}`, async ({ c, viewer, policy, body }) => {
    const result = await policyOps.updatePolicy(
      client,
      viewer.member.id,
      policy,
      readPolicy(body),
    );

    // A rejected save goes back to the editor, not to the policy: the words
    // somebody just typed are in that form, and the answer belongs beside
    // them rather than on a page that still shows the old text.
    if (!result.ok) {
      keepDraft(c, viewer, `/policies/${policy.id}/edit`, body);
      setFlash(c, web, { tone: "bad", lines: [result.reason] });
      return c.redirect(`/policies/${policy.id}/edit`);
    }
    return result;
  });

  policyAction("/state", (id) => `policy:state:${id}`, async ({ viewer, policy, body }) => {
    const state = field(body, "state");
    if (!isPolicyState(state)) return fail("Unknown state for a policy.");
    return policyOps.setPolicyState(client, viewer.member.id, policy, state);
  });

  policyAction("/delete", (id) => `policy:delete:${id}`, async ({ c, viewer, policy, body }) => {
    // Typing the title is the guard: delete sits on the same page as the rest
    // of the controls, and a misclick shouldn't cost the whole policy.
    if (field(body, "confirm").trim() !== policy.title) {
      return fail("That title doesn't match, so nothing was deleted.");
    }

    const result = await policyOps.deletePolicy(client, viewer.member.id, policy);
    if (!result.ok) return result;

    setFlash(c, web, { tone: "ok", lines: result.notes });
    return c.redirect("/policies");
  });

  /** What the editor collected, whichever of the two forms it was. */
  function readPolicy(body: FormBody): policyOps.PolicyInput {
    return {
      title: field(body, "title"),
      category: field(body, "category"),
      summary: field(body, "summary"),
      body: field(body, "body"),
      state: field(body, "state"),
    };
  }

  app.notFound((c) => {
    secureHeaders(c);
    const viewer = c.get("viewer") as Viewer | undefined;
    c.status(404);
    return viewer
      ? shell(c, "Not found", NotFound({}))
      : bare(c, "Not found", NotFound({}));
  });

  // A thrown handler must never take the gateway down with it.
  /**
   * The page a crash lands on.
   *
   * A crash mid-action used to cost the same as it does anywhere thoughtless:
   * a line of plain text, no way back, and a form's worth of typing gone. It
   * now parks what was being submitted against the page it came from — the
   * same mechanism a refusal uses — so going back finds the words still there.
   *
   * The status stays **500**. A redirect would read as success in the access
   * log, and something that broke should look broken to whatever is watching.
   */
  app.onError(async (error, c) => {
    console.error("[web] unhandled error", error);
    secureHeaders(c);

    let back: string | null = null;

    try {
      // The form's own page, from the header the browser sends with a POST.
      // Checked against our own origin: a referer is somebody else's input,
      // and an unchecked one is a link to anywhere on our error page.
      const referer = c.req.header("referer");
      if (referer && referer.startsWith(`${web.publicUrl}/`)) {
        const url = new URL(referer);
        back = `${url.pathname}${url.search}`;
      }

      const viewer = c.get("viewer") as Viewer | undefined;
      if (viewer && back && c.req.method === "POST") {
        // Hono caches the parsed body on the request, so this is the same
        // object the route already read rather than a second pass at a
        // consumed stream.
        const body = await c.req.parseBody();
        keepDraft(c, viewer, back, body);
      }
    } catch (secondary) {
      console.error("[web] couldn't keep the draft after an error", secondary);
    }

    c.status(500);

    try {
      return await shell(c, "Something went wrong", ServerError({ back }));
    } catch {
      // Rendering needs a viewer, and one of the ways to get here is not
      // having one. Plain text beats a second crash inside the handler.
      return c.text("Something went wrong. It has been logged.");
    }
  });

  let server: Server | null = null;

  return {
    start: () =>
      new Promise<void>((resolve) => {
        server = serve(
          { fetch: app.fetch, hostname: web.host, port: web.port },
          () => {
            console.log(
              `[web] dashboard listening on ${web.host}:${web.port} for ${web.publicUrl}`,
            );
            resolve();
          },
        ) as unknown as Server;
      }),

    stop: () =>
      new Promise<void>((resolve) => {
        if (!server) return resolve();
        // Cap the drain: a request stuck on a Discord rate limit must not hold
        // the shutdown open past Docker's grace period.
        const timer = setTimeout(resolve, 8_000);
        server.close(() => {
          clearTimeout(timer);
          resolve();
        });
      }),
  };
}

/** Exported for the redirect URI shown in the start-up log. */
export { redirectUri };
