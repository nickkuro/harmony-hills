import * as store from "./db/store.js";
import type { ActivityTally } from "./db/store.js";
import { standingGroup } from "./types.js";
import type {
  ApplicationRow,
  EmploymentStatus,
  StandingGroup,
} from "./types.js";

/**
 * Who is still about, and who has gone quiet.
 *
 * Every piece of this was already being written down — attendance for payroll,
 * farm jobs for the rota, letters for the applicant — and none of it was
 * anywhere you could read across. "Has Marguerite been around lately?" meant
 * opening four pages and holding the dates in your head, so it got asked out
 * loud in a channel instead, or not at all until somebody had been gone two
 * months.
 *
 * This is that read, done once for the whole roster. It counts nothing new and
 * changes nothing: every figure here is a different way of looking at rows
 * some other part of the bot already put in the database.
 */

/** One kind of thing somebody does, over a window and over all time. */
export interface Tally {
  /** Inside the window being asked about. */
  recent: number;
  /** Ever. */
  total: number;
  /** The most recent one, whether or not it falls in the window. */
  lastAt: number | null;
}

const NOTHING: Tally = { recent: 0, total: 0, lastAt: null };

export interface PersonActivity {
  record: ApplicationRow;
  name: string;
  shifts: Tally;
  meetings: Tally;
  events: Tally;
  /** Farm jobs taken on. */
  farm: Tally;
  /** Applications moved along or written to. Staff work, so often empty. */
  handled: Tally;
  /** Interviews they held, not the one they sat. */
  interviews: Tally;
  /** When they were last actually paid, where they have been. */
  lastPaidAt: number | null;
  /**
   * The day they started, from the `hired` event where there is one.
   *
   * Falls back to their application, which is all a record filed before the
   * events existed — or added to the roster by hand — has to offer.
   */
  hiredAt: number | null;
  /**
   * Started recently enough that an empty row is not yet a question.
   *
   * Somebody taken on last week has no shifts because there have been no
   * shifts to take, and a page that reads them the same as somebody who has
   * quietly stopped turning up is a page that sends people to chase the wrong
   * person on their first fortnight.
   */
  isNew: boolean;
  /**
   * The most recent sign of life of any kind.
   *
   * Their own joining date counts, so somebody taken on last week reads as
   * quiet for a week rather than as quiet forever — which is true, unhelpful,
   * and would put every new hire at the top of a list of people to chase.
   */
  lastSeenAt: number | null;
  /** Days since that, or null where there is genuinely nothing. */
  quietDays: number | null;
}

/** How quiet is quiet. Only the wording; nothing acts on these. */
export type Standing = "active" | "slipping" | "quiet" | "unknown";

export function standingFor(activity: PersonActivity): Standing {
  if (activity.quietDays === null) return "unknown";
  if (activity.quietDays <= 14) return "active";
  if (activity.quietDays <= 30) return "slipping";
  return "quiet";
}

/**
 * How long somebody counts as newly taken on.
 *
 * A month, matching where the page stops calling silence ordinary: a new
 * starter is marked for exactly as long as an empty row is explicable, and the
 * day it stops being explicable the mark comes off.
 */
export const NEW_HIRE_DAYS = 30;

/** The windows the page offers. Anything else is somebody editing the address. */
export const ACTIVITY_WINDOWS = [30, 60, 90, 365] as const;

export function readWindow(input: string | null | undefined): number {
  const days = Number(input);
  return (ACTIVITY_WINDOWS as readonly number[]).includes(days) ? days : 30;
}

/** Pulls one user's tally out of a keyed set, or an empty one. */
function tallyFrom(
  index: Map<string, ActivityTally>,
  userId: string,
): Tally {
  const found = index.get(userId);
  return found
    ? { recent: found.recent, total: found.total, lastAt: found.lastAt }
    : NOTHING;
}

function indexBy(rows: ActivityTally[], kind?: string): Map<string, ActivityTally> {
  const out = new Map<string, ActivityTally>();
  for (const row of rows) {
    if (kind !== undefined && row.kind !== kind) continue;
    out.set(row.userId, row);
  }
  return out;
}

/**
 * The whole roster's activity, in a handful of queries.
 *
 * Everybody, in every standing, including people who have left. Narrowing is
 * `filterActivity`'s job and happens after: the page needs the unfiltered set
 * to know which positions to offer in its picker, and building twice to get
 * both would be the same work done twice.
 */
export function buildActivity(
  guildId: string,
  days: number,
  now = Date.now(),
): PersonActivity[] {
  const since = now - days * 86_400_000;

  const attendance = store.getAttendanceActivity(guildId, since);
  const shifts = indexBy(attendance, "shift");
  const meetings = indexBy(attendance, "meeting");
  const events = indexBy(attendance, "event");
  const farm = indexBy(store.getFarmActivity(guildId, since));
  const handled = indexBy(store.getApplicationHandling(guildId, since));
  const interviews = indexBy(store.getInterviewsHeld(guildId, since, now));
  const paid = store.getLastPaidAt(guildId);
  const hired = store.getHiredAt(guildId);
  const newSince = now - NEW_HIRE_DAYS * 86_400_000;

  return store.getRoster(guildId).map((record) => {
    const answers = store.getAnswerMap(record.id);
    const name =
      [answers.get("first_name"), answers.get("surname")]
        .filter(Boolean)
        .join(" ")
        .trim() || "Unnamed";

    const activity: PersonActivity = {
      record,
      name,
      shifts: tallyFrom(shifts, record.userId),
      meetings: tallyFrom(meetings, record.userId),
      events: tallyFrom(events, record.userId),
      farm: tallyFrom(farm, record.userId),
      handled: tallyFrom(handled, record.userId),
      interviews: tallyFrom(interviews, record.userId),
      lastPaidAt: paid.get(record.userId) ?? null,
      hiredAt: hired.get(record.id) ?? record.submittedAt,
      isNew: false,
      lastSeenAt: null,
      quietDays: null,
    };

    activity.isNew =
      activity.hiredAt !== null && activity.hiredAt >= newSince;

    /*
     * Being paid is left out of "last seen" on purpose.
     *
     * A payment is something the organisation did to them, not something they
     * did — and payroll runs monthly whether or not somebody turned up, so
     * counting it would quietly reset everybody's clock on payday and make
     * this page say nobody has ever gone quiet.
     */
    const moments = [
      activity.shifts.lastAt,
      activity.meetings.lastAt,
      activity.events.lastAt,
      activity.farm.lastAt,
      activity.handled.lastAt,
      activity.interviews.lastAt,
      record.submittedAt,
    ].filter((at): at is number => at !== null && at > 0);

    if (moments.length > 0) {
      activity.lastSeenAt = Math.max(...moments);
      activity.quietDays = Math.max(
        0,
        Math.floor((now - activity.lastSeenAt) / 86_400_000),
      );
    }

    return activity;
  });
}

/**
 * One person's activity, for their own record page.
 *
 * Built from the same pass rather than from a second set of per-person
 * queries: the roster is small, the queries are grouped anyway, and two ways
 * of working out the same figure is how the two end up disagreeing.
 */
export function activityFor(
  guildId: string,
  record: ApplicationRow,
  days: number,
  now = Date.now(),
): PersonActivity | null {
  return (
    buildActivity(guildId, days, now).find(
      (entry) => entry.record.id === record.id,
    ) ?? null
  );
}

/**
 * Narrowing the list without rebuilding it.
 *
 * `group` and `status` are two grains of the same question — "anybody who
 * should be turning up" and "the ones on probation" — so a page can offer both
 * rows of chips and an exact standing simply wins.
 */
export interface ActivityFilter {
  group?: StandingGroup;
  status?: EmploymentStatus;
  /** The job they hold, exactly as it reads on the record. */
  position?: string;
}

export function filterActivity(
  people: PersonActivity[],
  filter: ActivityFilter,
): PersonActivity[] {
  return people.filter((person) => {
    const status = person.record.employmentStatus;

    if (filter.status) {
      if (status !== filter.status) return false;
    } else if (filter.group && standingGroup(status) !== filter.group) {
      return false;
    }

    // Either job: filtering for Farmhands finds the HR hire still on the farm.
    if (
      filter.position &&
      person.record.currentPosition !== filter.position &&
      person.record.alsoPosition !== filter.position
    ) {
      return false;
    }

    return true;
  });
}

/**
 * Every job held by somebody who has not left, for the picker.
 *
 * Read from the people rather than from a fixed list, because a server can
 * call its positions whatever it likes and a picker offering jobs nobody holds
 * is a picker with empty answers in it.
 */
export function positionsHeld(people: PersonActivity[]): string[] {
  const held = new Set<string>();

  for (const person of people) {
    if (standingGroup(person.record.employmentStatus) === "former") continue;
    const position = person.record.currentPosition?.trim();
    if (position) held.add(position);
  }

  return [...held].sort((one, two) => one.localeCompare(two));
}

/** The roster split three ways, for the line above the table. */
export function summarise(people: PersonActivity[]): {
  active: number;
  slipping: number;
  quiet: number;
} {
  const out = { active: 0, slipping: 0, quiet: 0 };

  for (const person of people) {
    const standing = standingFor(person);
    if (standing === "active") out.active += 1;
    else if (standing === "slipping") out.slipping += 1;
    else if (standing === "quiet") out.quiet += 1;
  }

  return out;
}
