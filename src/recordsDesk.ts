import type { Client } from "discord.js";
import * as store from "./db/store.js";
import * as desk from "./db/recordsDeskStore.js";
import { logAction } from "./audit.js";
import { recordName } from "./characters.js";
import { findPosition, isSeniorPosition, positionRank } from "./positions.js";
import { trackLabel } from "./tracks.js";
import { parseDate, startOfDate } from "./dates.js";
import { fail, ok, type OpResult } from "./ops/types.js";
import {
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_STATUS_META,
  isTrack,
  type ApplicationRow,
  type EmploymentStatus,
  type GuildConfig,
  type PersonnelEventRow,
} from "./types.js";

/**
 * The Records Desk: the official record of changes across the workforce.
 *
 * Every formal personnel action, an appointment, a promotion, a transfer, a
 * suspension, a separation, gets a numbered notice, the way a
 * personnel department would issue one: who issued it, who it's about, their
 * assignment, the reason, the standing wording for that kind of action, and
 * the issuer's signature. Notices are filed from the personnel history as the
 * actions happen, and can be added by hand.
 *
 * A notice keeps the names and positions as they stood when it was filed, so
 * a later rename or promotion doesn't rewrite what was issued.
 *
 * Two things stay off it. Appointments, unless to a position only the board
 * fills: hiring to an ordinary position is everyday business,
 * and the desk is for what's formally announced. And leave, of every kind,
 * along with coming back from it: it's somebody's own business, and the
 * position is theirs throughout.
 */

export type NoticeCategory = "appointments" | "moves" | "transfers" | "suspensions" | "endings";

export const NOTICE_CATEGORIES: { key: NoticeCategory; label: string }[] = [
  { key: "appointments", label: "Appointments" },
  { key: "moves", label: "Promotions & Demotions" },
  { key: "transfers", label: "Transfers & Reassignments" },
  { key: "suspensions", label: "Suspensions & Reinstatements" },
  { key: "endings", label: "Terminations & Separations" },
];

export type NoticeKind =
  | "appointment"
  | "confirmation"
  | "promotion"
  | "demotion"
  | "transfer"
  | "suspension"
  | "reinstatement"
  | "separation"
  | "termination"
  | "retirement"
  | "notice";

interface NoticeKindMeta {
  /** The tag on the desk: "Separation". */
  label: string;
  /** The notice's own title: "Notice of Separation". */
  title: string;
  category: NoticeCategory | null;
  /** The standing wording for this kind of action, in the organisation's voice. */
  body: (org: string) => string;
}

export const NOTICE_KIND_META: Record<NoticeKind, NoticeKindMeta> = {
  appointment: {
    label: "Appointment",
    title: "Notice of Appointment",
    category: "appointments",
    body: (org) =>
      `This notice confirms the appointment of the employee named above to ${org}, in the assignment shown, from the action date. They take on the duties of the position from that date, and are expected to follow ${org}'s policies and the direction of those senior to them.`,
  },
  confirmation: {
    label: "Confirmation",
    title: "Confirmation of Appointment",
    category: "appointments",
    body: (org) =>
      `The employee named above has completed their probation and is confirmed in their assignment with ${org}, from the action date. ${org} thanks them for their work so far.`,
  },
  promotion: {
    label: "Promotion",
    title: "Notice of Promotion",
    category: "moves",
    body: (org) =>
      `A promotion moves an employee to a more senior assignment with ${org}. It takes effect on the action date shown, from which the duties, authority and pay of the new position apply in place of the old. ${org} congratulates them on the promotion.`,
  },
  demotion: {
    label: "Demotion",
    title: "Notice of Demotion",
    category: "moves",
    body: (org) =>
      `A demotion moves an employee to a less senior assignment with ${org}. It takes effect on the action date shown, from which they give up the authority of their previous position, and the duties and pay of the new one apply.`,
  },
  transfer: {
    label: "Reassignment",
    title: "Notice of Reassignment",
    category: "transfers",
    body: (org) =>
      `A reassignment moves an employee to a different assignment with ${org} at the same standing. It takes effect on the action date shown, from which the duties of the new assignment apply in place of the old.`,
  },
  suspension: {
    label: "Suspension",
    title: "Notice of Suspension",
    category: "suspensions",
    body: (org) =>
      `A suspension removes an employee from duty with ${org} from the action date shown, until it is lifted. While suspended they may not act on ${org}'s behalf or use the authority of their position. The suspension is reviewed by management.`,
  },
  reinstatement: {
    label: "Reinstatement",
    title: "Notice of Reinstatement",
    category: "suspensions",
    body: (org) =>
      `The employee named above returns to duty with ${org} from the action date shown, in the assignment shown. The duties and authority of their position apply again from that date. ${org} welcomes them back.`,
  },
  separation: {
    label: "Separation",
    title: "Notice of Separation",
    category: "endings",
    body: (org) =>
      `Separation is the voluntary end of employment with ${org}. It takes effect on the action date shown. Former staff are expected to return anything belonging to ${org} within 72 hours of this notice, and give up the duties and authority of their former position unless stated otherwise. ${org} thanks the former employee for their service and wishes them success in their future endeavors.`,
  },
  termination: {
    label: "Termination",
    title: "Notice of Termination",
    category: "endings",
    body: (org) =>
      `Termination is the end of employment with ${org} at ${org}'s decision. It takes effect on the action date shown. The former employee is expected to return anything belonging to ${org} within 72 hours of this notice, and immediately gives up the duties and authority of their former position.`,
  },
  retirement: {
    label: "Retirement",
    title: "Notice of Retirement",
    category: "endings",
    body: (org) =>
      `The employee named above retires from ${org} on the action date shown, and gives up the duties and authority of their position from that date. ${org} thanks them for their service and wishes them a long and happy retirement.`,
  },
  notice: {
    label: "Notice",
    title: "Personnel Notice",
    category: null,
    body: (org) => `This notice is issued by ${org} about the employee named above, effective on the action date shown.`,
  },
};

export const NOTICE_KINDS = Object.keys(NOTICE_KIND_META) as NoticeKind[];

export function isNoticeKind(value: string): value is NoticeKind {
  return (NOTICE_KINDS as string[]).includes(value);
}

/** The kinds a category's filter shows. */
export function kindsIn(category: NoticeCategory): NoticeKind[] {
  return NOTICE_KINDS.filter((kind) => NOTICE_KIND_META[kind].category === category);
}

/** The line at the foot of every notice. */
export function noticeFooter(org: string): string {
  return `The issuing authority acts on behalf of ${org}. Staff may end their employment with ${org} at any time and for any reason. ${org} may authorise staff to act on its behalf when it is unable to carry out an action itself, and it and its staff may amend this notice as necessary.`;
}

/** A status from the label the history writes. */
function statusFromLabel(label: string | null): EmploymentStatus | null {
  return EMPLOYMENT_STATUSES.find((status) => EMPLOYMENT_STATUS_META[status].label === label) ?? null;
}

/** Leave of every kind: never on the desk, going or coming back. */
const AWAY: EmploymentStatus[] = ["on_leave", "long_leave", "reduced"];
/** Standings a return from is a reinstatement. Leave isn't one of them. */
const STOOD_DOWN: EmploymentStatus[] = ["suspended", "resigned", "terminated", "retired"];

/**
 * Whether an appointment goes on the desk: to a position only the board fills
 * (the board, management, or Configuration). Read from the position the
 * notice names, or, for one the server no longer has, the track it was filed
 * under: the owners' old Exempt track.
 */
export function appointmentShows(config: GuildConfig, position: string | null, track: string | null): boolean {
  const known = findPosition(config, position);
  // A position the server still has says for itself; one it doesn't, the track.
  // Owner and Co-Owner were on an exempt track once; old notices filed under
  // it are still the board's.
  if (known) return isSeniorPosition(config, position);
  return track === "exempt" || track === "Exempt";
}

/** Which notice a history entry is, if it's one at all. */
function kindForEvent(event: PersonnelEventRow, guildId: string): NoticeKind | null {
  switch (event.type) {
    case "hired": {
      const record = store.getApplication(event.applicationId);
      return appointmentShows(store.getConfig(guildId), event.toValue, record?.track ?? null) ? "appointment" : null;
    }
    case "promoted": {
      const config = store.getConfig(guildId);
      return event.fromValue && positionRank(config, event.toValue) > positionRank(config, event.fromValue)
        ? "demotion"
        : "promotion";
    }
    case "transferred":
    case "track":
      return "transfer";
    case "status": {
      const from = statusFromLabel(event.fromValue);
      const to = statusFromLabel(event.toValue);
      if (!to) return null;
      // Leave, and coming back from it, stay off the desk.
      if (AWAY.includes(to) || (from && AWAY.includes(from) && to === "active")) return null;
      if (to === "suspended") return "suspension";
      if (to === "resigned") return "separation";
      if (to === "terminated") return "termination";
      if (to === "retired") return "retirement";
      if (from === "probation" && to === "active") return "confirmation";
      if (from && STOOD_DOWN.includes(from)) return "reinstatement";
      return null;
    }
    default:
      return null;
  }
}

/** Who issued it, as they stood: their character's name and position, or their Discord name. */
function issuerOf(client: Client | null, guildId: string, actorId: string): { name: string; position: string | null } {
  const record = store.getPersonnelRecord(guildId, actorId);
  const named = record ? recordName(record) : "";
  if (named) return { name: named, position: record!.currentPosition };
  const member = client?.guilds.cache.get(guildId)?.members.cache.get(actorId);
  return { name: member?.displayName ?? "A member of staff", position: record?.currentPosition ?? null };
}

function employeeName(record: ApplicationRow): string {
  return recordName(record) || `Record #${record.sequence}`;
}

/**
 * Files a notice for every formal action in the personnel history not yet on
 * the desk. Run by the minute sweep, so a notice carries the names as they
 * stood within a minute of the action, and when the desk is opened. The first
 * run files the history from before the desk existed.
 */
export function syncRecordsDesk(client: Client | null, guildId: string): number {
  pruneRecordsDesk(guildId);
  const events = desk.unfiledEvents(guildId, ["hired", "promoted", "transferred", "track", "status"]);
  let filed = 0;
  for (const event of events) {
    // A track change made with a position change is one reassignment, and
    // the position's entry tells it better; on its own, it files.
    if (
      event.type === "track" &&
      events.some(
        (other) =>
          other.type === "transferred" &&
          other.applicationId === event.applicationId &&
          Math.abs(other.createdAt - event.createdAt) < 60_000,
      )
    ) {
      continue;
    }
    const kind = kindForEvent(event, guildId);
    const record = store.getApplication(event.applicationId);
    if (!kind || !record) continue;

    const moved = event.type === "promoted" || event.type === "transferred";
    const issuer = issuerOf(client, guildId, event.actorId);
    const added = desk.addNotice({
      guildId,
      kind,
      eventId: event.id,
      applicationId: record.id,
      employeeName: employeeName(record),
      employeePosition:
        event.type === "track"
          ? record.currentPosition
          : moved || event.type === "hired"
            ? event.toValue
            : record.currentPosition,
      previousPosition: moved ? event.fromValue : event.type === "track" ? `${event.fromValue} track` : null,
      employeeTrack: event.type === "track" ? event.toValue : trackLabel(record.track),
      issuerId: event.actorId,
      issuerName: issuer.name,
      issuerPosition: issuer.position,
      reason: event.note,
      details: null,
      actionAt: event.createdAt,
    });
    if (added) filed += 1;
  }
  return filed;
}

/**
 * Takes off the desk anything that no longer belongs on it: leave, coming back
 * from leave, and appointments to ordinary positions. Mostly what was filed
 * before those were left off; cheap enough to check every time.
 */
function pruneRecordsDesk(guildId: string): void {
  const config = store.getConfig(guildId);
  const gone = desk
    .noticesOfKinds(guildId, ["leave", "appointment", "reinstatement"])
    .filter((notice) => {
      if (notice.kind === "leave") return true;
      if (notice.kind === "appointment") return !appointmentShows(config, notice.employeePosition, notice.employeeTrack);
      const from = statusFromLabel(notice.fromValue);
      return from !== null && AWAY.includes(from);
    })
    .map((notice) => notice.id);
  if (gone.length > 0) desk.deleteNotices(gone);
}

/** The minute sweep: every server the bot is in. */
export async function sweepRecordsDesk(client: Client): Promise<void> {
  for (const guildId of client.guilds.cache.keys()) syncRecordsDesk(client, guildId);
}

/** A notice added by hand, issued by whoever adds it. */
export function addNoticeByHand(
  client: Client,
  actorId: string,
  guildId: string,
  input: { applicationId: number; kind: string; reason: string; details: string; date: string },
): OpResult<desk.Notice> {
  if (!isNoticeKind(input.kind)) return fail("Pick what kind of notice it is.");
  const record = store.getApplication(input.applicationId);
  if (!record || record.guildId !== guildId || record.status !== "accepted") return fail("Pick who it's about.");
  if (input.kind === "appointment" && !appointmentShows(store.getConfig(guildId), record.currentPosition, record.track)) {
    return fail("Notices of appointment are only for positions the board fills.");
  }
  const reason = input.reason.trim().slice(0, 300);
  if (!reason) return fail("Give the reason: it's printed on the notice.");

  let actionAt = Date.now();
  if (input.date.trim()) {
    const parsed = parseDate(input.date);
    if (!parsed) return fail("Write the action date as 03/NOV/2026, or leave it for today.");
    actionAt = startOfDate(parsed);
  }

  const issuer = issuerOf(client, guildId, actorId);
  const notice = desk.addNotice({
    guildId,
    kind: input.kind,
    eventId: null,
    applicationId: record.id,
    employeeName: employeeName(record),
    employeePosition: record.currentPosition,
    previousPosition: null,
    employeeTrack: isTrack(record.track) ? trackLabel(record.track) : null,
    issuerId: actorId,
    issuerName: issuer.name,
    issuerPosition: issuer.position,
    reason,
    details: input.details.trim().slice(0, 2000) || null,
    actionAt,
  })!;

  logAction(client, {
    guildId,
    actorId,
    action: "records.add",
    summary: `Issued ${NOTICE_KIND_META[input.kind].title} #${notice.sequence}`,
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: [{ name: "Reason", value: reason }],
  });

  return ok(notice, [`📄 **${NOTICE_KIND_META[input.kind].title}** \`#${notice.sequence}\` issued for ${notice.employeeName}.`]);
}

/** Hiding a notice from the desk, or bringing it back. Nothing is deleted. */
export function setNoticeHidden(client: Client, actorId: string, notice: desk.Notice, hidden: boolean): OpResult<null> {
  if (notice.hidden === hidden) return fail(hidden ? "It's already hidden." : "It's already showing.");
  desk.setHidden(notice.id, hidden);
  logAction(client, {
    guildId: notice.guildId,
    actorId,
    action: hidden ? "records.hide" : "records.show",
    summary: `${hidden ? "Hid" : "Brought back"} notice #${notice.sequence} on the Records Desk`,
    level: "minor",
    target: `Notice #${notice.sequence}`,
  });
  return ok(null, [
    hidden
      ? `Notice \`#${notice.sequence}\` hidden. Tick **Include hidden entries** to see it again.`
      : `Notice \`#${notice.sequence}\` is back on the desk.`,
  ]);
}

/** A notice's title on the desk: "Notice of Separation - Elena Rousseau". */
export function noticeHeading(notice: desk.Notice): string {
  const meta = isNoticeKind(notice.kind) ? NOTICE_KIND_META[notice.kind] : NOTICE_KIND_META.notice;
  return `${meta.title} - ${notice.employeeName}`;
}

/** The one-line summary under it. */
export function noticeSummary(notice: desk.Notice): string {
  const meta = isNoticeKind(notice.kind) ? NOTICE_KIND_META[notice.kind] : NOTICE_KIND_META.notice;
  const day = new Date(notice.actionAt).toISOString().slice(0, 10);
  const move = notice.previousPosition && notice.employeePosition ? ` from ${notice.previousPosition} to ${notice.employeePosition}` : "";
  return `${notice.employeeName} - ${meta.label}${move} actioned on ${day}.${notice.reason ? ` Reason: ${notice.reason}` : ""}`;
}
