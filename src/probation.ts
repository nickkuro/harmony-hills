import * as store from "./db/store.js";
import {
  DISCIPLINARY_META,
  EMPLOYMENT_STATUS_META,
  PROBATION_MEASURE_META,
  isEmploymentStatus,
  type ApplicationRow,
  type EmploymentStatus,
  type GuildConfig,
  type ProbationMeasure,
} from "./types.js";

/**
 * The rules about probation, in one place.
 *
 * Everybody taken on starts on it. It ends by itself once they have done
 * enough of whatever the organisation measures it in — days, shifts, hours —
 * unless something about them wants a person to decide instead. The sweep,
 * the record page, the member's own page and the leave rules all ask the
 * questions below rather than answering them for themselves.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Standings that stop the clock.
 *
 * Somebody away is not being found out about, so the days they spend away
 * don't count towards the days they have served. Reduced activity is on the
 * list too: a probation is a look at somebody doing the job, and doing less
 * of it is exactly the thing it can't see through.
 */
const PAUSED = new Set<EmploymentStatus>([
  "on_leave",
  "long_leave",
  "reduced",
  "suspended",
]);

/** Whether this record is part-way through a probation. */
export function isOnProbation(record: ApplicationRow): boolean {
  if (EMPLOYMENT_STATUS_META[record.employmentStatus].former) return false;
  return record.probationStartedAt !== null && record.probationPassedAt === null;
}

export interface ProbationTerms {
  measure: ProbationMeasure;
  /** How much of it they need. Meaningless for `manual`. */
  target: number;
  /** True where these are the person's own rather than the organisation's. */
  own: boolean;
}

/** The terms that apply to this person: their own if set, otherwise the default. */
export function probationTerms(
  record: ApplicationRow,
  config: GuildConfig,
): ProbationTerms {
  if (record.probationMeasure) {
    return {
      measure: record.probationMeasure,
      target: record.probationTarget ?? config.probationTarget,
      own: true,
    };
  }
  return {
    measure: config.probationMeasure,
    target: config.probationTarget,
    own: false,
  };
}

/** "14 days served", "5 shifts worked". */
export function describeTerms(terms: ProbationTerms): string {
  if (terms.measure === "manual") return "until somebody passes them";
  const verb = VERB[terms.measure];
  return `${terms.target} ${unit(terms.measure, terms.target)}${verb ? ` ${verb}` : ""}`;
}

/** The sentence that says when it ends, for a note to staff. */
export function describeEnding(terms: ProbationTerms): string {
  return terms.measure === "manual"
    ? "It ends when somebody passes them — set them **Active** once they have."
    : `It ends by itself at **${describeTerms(terms)}**.`;
}

const VERB: Record<ProbationMeasure, string> = {
  days: "served",
  shifts: "worked",
  attendance: "",
  hours: "credited",
  manual: "",
};

function unit(measure: ProbationMeasure, count: number): string {
  const meta = PROBATION_MEASURE_META[measure];
  return count === 1 ? meta.one : meta.many;
}

/**
 * Days on the rota since probation began, with the time away taken out.
 *
 * Read off the service history rather than the leave requests, because the
 * history is the one place every change of standing lands — a leave filed by
 * the member, one approved by a manager, a suspension handed out by hand. A
 * standing that stops the clock starts a gap; the next one that doesn't
 * closes it.
 */
export function daysServed(record: ApplicationRow, now = Date.now()): number {
  const start = record.probationStartedAt;
  if (start === null) return 0;

  let away = 0;
  let awaySince: number | null = null;

  const changes = store
    .getPersonnelEvents(record.id)
    .filter((event) => event.type === "status" && event.createdAt >= start);

  for (const change of changes) {
    const to = statusFromLabel(change.toValue);
    const paused = to !== null && PAUSED.has(to);

    if (paused && awaySince === null) awaySince = change.createdAt;
    if (!paused && awaySince !== null) {
      away += change.createdAt - awaySince;
      awaySince = null;
    }
  }

  // The history can lag the standing — a record edited in the database, or
  // one that predates the history — so the standing has the last word.
  if (awaySince === null && PAUSED.has(record.employmentStatus)) {
    awaySince = now;
  }
  if (awaySince !== null) away += now - awaySince;

  return Math.max(0, Math.floor((now - start - away) / DAY_MS));
}

/** The history stores labels, not keys. */
function statusFromLabel(label: string | null): EmploymentStatus | null {
  if (!label) return null;
  for (const [status, meta] of Object.entries(EMPLOYMENT_STATUS_META)) {
    if (meta.label === label && isEmploymentStatus(status)) return status;
  }
  return null;
}

export interface ProbationProgress {
  terms: ProbationTerms;
  startedAt: number;
  /** How much they've done, in the terms' own unit. */
  done: number;
  /** Whether that is enough. Always false for `manual`. */
  met: boolean;
  /**
   * Why it won't end on its own right now, or null if nothing is in the way.
   *
   * Progress still counts while held — a warning doesn't wipe the shifts
   * somebody worked — it just won't be turned into a pass without a person.
   */
  held: string | null;
}

/** Where somebody is with their probation, or null if they aren't on one. */
export function probationProgress(
  record: ApplicationRow,
  config: GuildConfig,
  now = Date.now(),
): ProbationProgress | null {
  if (!isOnProbation(record) || record.probationStartedAt === null) return null;

  const terms = probationTerms(record, config);
  const startedAt = record.probationStartedAt;
  const done = measure(record, terms.measure, startedAt, now);
  const met = terms.measure !== "manual" && done >= terms.target;

  return {
    terms,
    startedAt,
    done,
    met,
    held: holdFor(record, terms, startedAt, now),
  };
}

function measure(
  record: ApplicationRow,
  kind: ProbationMeasure,
  since: number,
  now: number,
): number {
  if (kind === "manual") return 0;
  if (kind === "days") return daysServed(record, now);

  const work = store.getProbationWork(record.userId, record.id, since);
  if (kind === "shifts") return work.shifts;
  if (kind === "attendance") return work.attendance;
  // Whole hours only: "4 of 10 hours" when they've done four and a half is
  // the honest reading of a threshold that hasn't been crossed.
  return Math.floor(work.minutes / 60);
}

/**
 * The exceptions — what makes the sweep leave somebody for a person.
 *
 * Not being on the rota is the obvious one: nobody passes probation while on
 * leave or suspended. The rest are the things a manager would want to have
 * seen before somebody came off it — a warning issued during it, a check on
 * their activity they haven't answered, a resignation nobody has actioned.
 */
function holdFor(
  record: ApplicationRow,
  terms: ProbationTerms,
  since: number,
  now: number,
): string | null {
  if (terms.measure === "manual") {
    return "Their terms say somebody passes them by hand.";
  }

  if (record.employmentStatus !== "probation") {
    return `They're ${EMPLOYMENT_STATUS_META[record.employmentStatus].label.toLowerCase()}, so it waits until they're back.`;
  }

  const conduct = store
    .getDisciplinaryFor(record.guildId, record.userId)
    .filter((entry) => entry.issuedAt >= since);

  const warned = conduct.find(
    (entry) =>
      DISCIPLINARY_META[entry.type].counts &&
      entry.state === "active" &&
      (entry.expiresAt === null || entry.expiresAt > now),
  );
  if (warned) {
    return `A ${DISCIPLINARY_META[warned.type].label.toLowerCase()} was issued during it, so somebody should decide.`;
  }

  if (conduct.some((entry) => entry.type === "activity_check" && entry.state === "pending")) {
    return "They haven't answered an activity check yet.";
  }

  if (hasUnactionedResignation(record)) {
    return "They've asked to resign.";
  }

  return null;
}

/**
 * How a resignation request is marked in the service history.
 *
 * A prefixed note rather than its own event type or table: the history already
 * displays notes, the request is a sentence rather than a state, and staff
 * action it by setting the standing — at which point the note stands as the
 * record of why.
 *
 * Lives here rather than beside `requestResignation` so this module can read
 * it without depending on the ops layer — which depends on this, through the
 * leave rules.
 */
export const RESIGNATION_PREFIX = "Asked to resign";

function hasUnactionedResignation(record: ApplicationRow): boolean {
  return store
    .getPersonnelEvents(record.id)
    .some((event) => event.type === "note" && event.note?.startsWith(RESIGNATION_PREFIX));
}

/** "9 of 14 days served", "2 of 5 shifts worked". */
export function describeProgress(progress: ProbationProgress): string {
  const { terms, done } = progress;
  if (terms.measure === "manual") return "Ends when somebody passes them";
  const verb = VERB[terms.measure];
  return `${Math.min(done, terms.target)} of ${terms.target} ${unit(terms.measure, terms.target)}${verb ? ` ${verb}` : ""}`;
}

/**
 * The same thing, said to the person on it.
 *
 * Why it is held is written for staff, and some of it — a warning — is a
 * conversation rather than a line on a page. What the member needs is how
 * far along they are and whether to expect it to happen by itself.
 */
export function describeForMember(
  record: ApplicationRow,
  progress: ProbationProgress,
): string {
  if (progress.terms.measure === "manual") {
    return "It ends when management pass you.";
  }

  const parts = [
    `${describeProgress(progress)}. You move to Active by yourself once you get there.`,
  ];
  if (record.employmentStatus !== "probation") {
    parts.push("It's paused while you're away.");
  } else if (progress.held) {
    parts.push("Management will confirm it with you when you get there.");
  }
  return parts.join(" ");
}

/** The limits on a person's own terms, per measure. */
export const PROBATION_TARGET_MAX: Record<ProbationMeasure, number> = {
  days: 365,
  shifts: 200,
  attendance: 300,
  hours: 1000,
  manual: 0,
};
