import { formatDay } from "../../dates.js";
import { BulkPanel } from "./personnel.js";
import { list, valuesFor, type Draft } from "../drafts.js";
import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import {
  ACTIVITY_WINDOWS,
  NEW_HIRE_DAYS,
  standingFor,
  summarise,
  type PersonActivity,
  type Tally,
} from "../../activity.js";
import {
  EMPLOYMENT_STATUS_META,
  statusesIn,
  type DisciplinaryRow,
  type EmploymentStatus,
  type StandingGroup,
} from "../../types.js";
import type { CheckCandidate, CheckSkip } from "../../ops/activityChecks.js";

/** What the activity page needs for activity checks. */
export interface ActivityChecks {
  /** Each person's latest check, by Discord ID. */
  latest: Map<string, DisciplinaryRow>;
  /** Whether the viewer may send them: File conduct records. */
  canSend: boolean;
  csrf: string;
  /** How long they get to answer, unless changed: the setting's. */
  defaultDays: number;
}

/** Somebody's latest check, in a word or two, with how it's going. */
const CheckState: FC<{ check: DisciplinaryRow | undefined }> = ({ check }) => {
  if (!check) return <span class="muted">—</span>;
  if (check.state === "pending") {
    const due = check.deadlineAt ? Math.ceil((check.deadlineAt - Date.now()) / 86_400_000) : null;
    return (
      <>
        <Tag tone="warn">Waiting</Tag>
        <div class="tiny muted">
          sent <When ms={check.issuedAt} dateOnly />
          {due !== null ? (due <= 0 ? " · due today" : ` · ${due} day${due === 1 ? "" : "s"} left`) : ""}
        </div>
      </>
    );
  }
  if (check.state === "acknowledged") {
    const resting = /taking a break/i.test(check.notes ?? "");
    return (
      <>
        <Tag tone={resting ? undefined : "ok"}>{resting ? "Taking a break" : "Still active"}</Tag>
        <div class="tiny muted">
          answered <When ms={check.acknowledgedAt ?? check.issuedAt} dateOnly />
        </div>
      </>
    );
  }
  if (check.state === "no_response") {
    return (
      <>
        <Tag tone="bad">No reply</Tag>
        <div class="tiny muted">
          sent <When ms={check.issuedAt} dateOnly />
        </div>
      </>
    );
  }
  return <span class="muted">{check.state}</span>;
};

/** Whether somebody is worth an activity check: gone quiet, and not just new. */
export function goneQuiet(person: PersonActivity): boolean {
  const standing = standingFor(person);
  return standing === "quiet" || (standing === "unknown" && !person.isNew);
}

/**
 * Who is still about.
 *
 * Every figure here was already written down somewhere — attendance for
 * payroll, farm jobs for the rota, letters for the applicant. What was missing
 * was anywhere to read across them, so "has anybody seen Marguerite lately?"
 * was a question asked in a channel rather than one the records could answer.
 */

/** The tone a length of silence earns. Wording only; nothing acts on it. */
const TONES: Record<string, "ok" | "warn" | "bad" | undefined> = {
  active: "ok",
  slipping: "warn",
  quiet: "bad",
  unknown: undefined,
};

/**
 * The mark beside a new starter's name.
 *
 * A row of dashes means one of two opposite things — somebody who has stopped
 * turning up, or somebody who started on Tuesday and has not been rostered
 * yet — and the table cannot tell them apart on its own. An asterisk next to
 * the name is the smallest thing that can: it does not take a column, it does
 * not change a count, and it says why the row is empty to anybody who wonders.
 */
const NewMark: FC<{ person: PersonActivity }> = ({ person }) =>
  person.isNew ? (
    <>
      {" "}
      <span
        class="newmark"
        title={`New — taken on ${person.hiredAt ? formatDay(person.hiredAt) : "recently"}, so there may be nothing here yet`}
      >
        *
      </span>
    </>
  ) : null;

/** A count in the window, with everything ever behind it on hover. */
const Count: FC<{ tally: Tally }> = ({ tally }) =>
  tally.recent === 0 && tally.total === 0 ? (
    <span class="muted">—</span>
  ) : (
    <span
      class={tally.recent === 0 ? "muted" : undefined}
      title={`${tally.total} all told`}
    >
      {tally.recent}
    </span>
  );

/**
 * The three ways of asking "which of them", in the order they are useful.
 *
 * "Everyone here" carries a real value rather than an empty one: the link
 * builder drops empty parameters, so an empty group would make that chip's
 * address identical to the default — which is Working, and is not what it says.
 */
const GROUPS: { key: string; label: string; hint: string }[] = [
  { key: "working", label: "Working", hint: "On the rota and expected to turn up" },
  { key: "away", label: "Away", hint: "On leave or suspended — quiet is expected" },
  { key: "all", label: "Everyone here", hint: "Both, but nobody who has left" },
];

export const ActivityPage: FC<{
  people: PersonActivity[];
  members: MemberNames;
  days: number;
  group: StandingGroup | null;
  status: EmploymentStatus | null;
  position: string | null;
  /** Every job somebody currently holds, for the picker. */
  positions: string[];
  /** Quietest first unless somebody asked for the roster's own order. */
  byName: boolean;
  /** How many have left, for the line pointing at the archive. */
  archived: number;
  checks?: ActivityChecks;
}> = ({
  people,
  members,
  days,
  group,
  status,
  position,
  positions,
  byName,
  archived,
  checks,
}) => {
  const waiting = checks ? people.filter((person) => checks.latest.get(person.record.userId)?.state === "pending").length : 0;
  // Like the sweep: nobody already waiting, and nobody who answered in the last month.
  const answeredSince = Date.now() - 30 * 86_400_000;
  const quietToCheck = checks
    ? people.filter((person) => {
        const last = checks.latest.get(person.record.userId);
        if (!goneQuiet(person) || last?.state === "pending") return false;
        return !(last?.state === "acknowledged" && (last.acknowledgedAt ?? last.issuedAt) >= answeredSince);
      })
    : [];
  const canSend = Boolean(checks?.canSend);
  const counts = summarise(people);
  const where = (extra: Record<string, string>) => {
    const query = new URLSearchParams({
      days: String(days),
      ...(group ? { group } : {}),
      ...(status ? { standing: status } : {}),
      ...(position ? { position } : {}),
      ...(byName ? { sort: "name" } : {}),
      ...extra,
    });
    for (const [key, value] of [...query]) if (!value) query.delete(key);
    return `/activity?${query.toString()}`;
  };

  return (
    <>
      <h1>Activity</h1>
      <p class="sub">
        Who has been about, read from what the records already hold — shifts and
        events attended, farm jobs taken on, applications worked. Counting is
        over the last <strong>{days} days</strong>; the dates are the most
        recent of each whether or not they fall inside it.
      </p>

      <p class="sub">
        Nobody who has left is here.{" "}
        {archived > 0 ? (
          <>
            <a href="/archive">
              {archived === 1 ? "One person" : `${archived} people`} in the
              archive
            </a>
            .
          </>
        ) : (
          <>The archive is empty.</>
        )}
      </p>

      <div class="tiles">
        <div class="tile green">
          <div class="n">{counts.active}</div>
          <div class="l">About</div>
          <div class="s">Something in the last fortnight</div>
        </div>
        <div class="tile gold">
          <div class="n">{counts.slipping}</div>
          <div class="l">Slipping</div>
          <div class="s">Nothing for two to four weeks</div>
        </div>
        <div class="tile red">
          <div class="n">{counts.quiet}</div>
          <div class="l">Gone quiet</div>
          <div class="s">Nothing for over a month</div>
        </div>
        {checks ? (
          <div class="tile blue">
            <div class="n">{waiting}</div>
            <div class="l">Waiting on a check</div>
            <div class="s">Sent an activity check, not answered yet</div>
          </div>
        ) : null}
      </div>

      {canSend ? (
        <section class="check-intro">
          <h2>Activity checks</h2>
          <p class="muted small">
            An out-of-character DM asking whether they're still around, with "I'm still active" and "Taking a break" to
            press. Anybody who doesn't answer in time is flagged to the disciplinary channel; nothing happens to their
            record on its own. Tick people below, or:
          </p>
          {quietToCheck.length > 0 ? (
            <form method="post" action="/activity/checks" class="check-quiet">
              <input type="hidden" name="_csrf" value={checks!.csrf} />
              {quietToCheck.map((person) => (
                <input type="hidden" name="who" value={person.record.userId} />
              ))}
              <button class="btn" type="submit">
                Check everybody gone quiet ({quietToCheck.length})
              </button>
              <span class="muted tiny">On this list, quiet over a month, not already waiting, and not answered one in the last month. You'll see who first.</span>
            </form>
          ) : (
            <p class="muted small">Nobody on this list has gone quiet without a check already out.</p>
          )}
        </section>
      ) : null}

      <form class="filters pickbar" method="get" action="/activity">
        {group ? <input type="hidden" name="group" value={group} /> : null}
        {status ? <input type="hidden" name="standing" value={status} /> : null}
        {byName ? <input type="hidden" name="sort" value="name" /> : null}
        <label>
          <span class="muted">Counting the last</span>
          <select name="days" aria-label="How far back to count">
            {ACTIVITY_WINDOWS.map((window) => (
              <option value={String(window)} selected={window === days}>
                {window === 365 ? "year" : `${window} days`}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span class="muted">Doing</span>
          <select name="position" aria-label="Which job">
            <option value="">any job</option>
            {positions.map((job) => (
              <option value={job} selected={job === position}>
                {job}
              </option>
            ))}
          </select>
        </label>
        <button class="btn ghost" type="submit">
          Show it
        </button>
      </form>

      {/*
        Two grains of the same question. The groups answer "anybody who should
        be turning up", which is what the page is for; the standings below
        answer "the ones on probation", which is what you ask once you have
        spotted something. An exact standing wins over its group.
      */}
      <div class="filters">
        {GROUPS.map((choice) => (
          <a
            href={where({ group: choice.key, standing: "" })}
            title={choice.hint}
            aria-current={
              !status && (group ?? "all") === choice.key ? "page" : undefined
            }
          >
            {choice.label}
          </a>
        ))}
      </div>

      <div class="filters">
        {[...statusesIn("working"), ...statusesIn("away")].map((each) => (
          <a
            href={where({ standing: each, group: "all" })}
            aria-current={status === each ? "page" : undefined}
          >
            {EMPLOYMENT_STATUS_META[each].emoji}{" "}
            {EMPLOYMENT_STATUS_META[each].label}
          </a>
        ))}
      </div>

      <div class="filters">
        <a href={where({ sort: "" })} aria-current={byName ? undefined : "page"}>
          Quietest first
        </a>
        <a href={where({ sort: "name" })} aria-current={byName ? "page" : undefined}>
          Roster order
        </a>
      </div>

      {people.length === 0 ? (
        <Empty>Nobody on the roster for that filter.</Empty>
      ) : (
        <form method="post" action="/activity/checks" class="check-form" id="check-form">
          {canSend ? (
            <div class="check-bar">
              <input type="hidden" name="_csrf" value={checks!.csrf} />
              <strong>Send an activity check to the ticked people</strong>
              <label>
                <span class="muted">Days to answer</span>
                <input type="text" name="days" inputmode="numeric" value={String(checks!.defaultDays)} aria-label="Days to answer" />
              </label>
              <label class="check-note">
                <span class="muted">Note to them (optional)</span>
                <input type="text" name="note" maxlength={500} autocomplete="off" placeholder="We haven't seen you in a while!" aria-label="Note to them" />
              </label>
              <button class="btn ghost" type="submit">
                See who'd be asked
              </button>
            </div>
          ) : null}
        <div class="scroll">
          <table>
            <thead>
              <tr>
                {canSend ? (
                  <th class="tick-col">
                    <span class="sr-only">Tick to check</span>
                  </th>
                ) : null}
                <th>Person</th>
                <th>Position</th>
                <th>Shifts</th>
                <th>Meetings</th>
                <th>Events</th>
                <th>Farm</th>
                <th>Applications</th>
                <th>Last seen</th>
                <th>Quiet for</th>
                {checks ? <th>Activity check</th> : null}
              </tr>
            </thead>
            <tbody>
              {people.map((person) => {
                const standing = standingFor(person);
                return (
                  <tr>
                    {canSend ? (
                      <td class="tick-col">
                        <input type="checkbox" name="who" value={person.record.userId} aria-label={`Check ${person.name}`} />
                      </td>
                    ) : null}
                    <td>
                      <a href={`/personnel/${person.record.id}`}>{person.name}</a>
                      <NewMark person={person} />
                      <div class="tiny muted">
                        <Member id={person.record.userId} names={members} />
                      </div>
                    </td>
                    <td>
                      {person.record.currentPosition ?? (
                        <span class="muted">—</span>
                      )}
                      {person.record.alsoPosition ? <div class="tiny muted">also {person.record.alsoPosition}</div> : null}
                      <div class="tiny">
                        <Tag>
                          {
                            EMPLOYMENT_STATUS_META[
                              person.record.employmentStatus
                            ].label
                          }
                        </Tag>
                      </div>
                    </td>
                    <td>
                      <Count tally={person.shifts} />
                    </td>
                    <td>
                      <Count tally={person.meetings} />
                    </td>
                    <td>
                      <Count tally={person.events} />
                    </td>
                    <td>
                      <Count tally={person.farm} />
                    </td>
                    <td>
                      <Count tally={person.handled} />
                    </td>
                    <td>
                      <When ms={person.lastSeenAt} dateOnly />
                    </td>
                    <td>
                      {person.quietDays === null ? (
                        <span class="muted">never seen</span>
                      ) : (
                        <Tag tone={TONES[standing]}>
                          {person.quietDays === 0
                            ? "today"
                            : `${person.quietDays} ${person.quietDays === 1 ? "day" : "days"}`}
                        </Tag>
                      )}
                    </td>
                    {checks ? (
                      <td>
                        <CheckState check={checks.latest.get(person.record.userId)} />
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </form>
      )}

      <p class="muted small">
        <span class="newmark">*</span> marks somebody taken on in the last{" "}
        {NEW_HIRE_DAYS} days. A row of dashes beside one of those means there
        has not been anything to attend yet, not that they have stopped coming.
      </p>

      <p class="muted small">
        Being paid is left out of "last seen" on purpose: payroll runs whether
        or not somebody turned up, so counting it would reset everybody's clock
        on payday. Somebody's own joining date does count, so a new hire reads
        as quiet for a week rather than as quiet forever.
      </p>
    </>
  );
};

/** One line of a person's activity, for the block on their own record. */
const Line: FC<{ label: string; tally: Tally; days: number }> = ({
  label,
  tally,
  days,
}) => (
  <>
    <dt>{label}</dt>
    <dd>
      {tally.total === 0 ? (
        <span class="muted">none recorded</span>
      ) : (
        <>
          <strong>{tally.recent}</strong> in the last {days} days ·{" "}
          {tally.total} all told
          {tally.lastAt ? (
            <>
              {" · last "}
              <When ms={tally.lastAt} dateOnly />
            </>
          ) : null}
        </>
      )}
    </dd>
  </>
);

export const ActivitySummary: FC<{
  activity: PersonActivity;
  days: number;
}> = ({ activity, days }) => (
  <>
    <h2>Activity</h2>

    <dl class="record">
      <dt>Taken on</dt>
      <dd>
        {activity.hiredAt ? (
          <When ms={activity.hiredAt} dateOnly />
        ) : (
          <span class="muted">not recorded</span>
        )}
        {activity.isNew ? (
          <>
            {" "}
            <Tag tone="ok">new</Tag>
            <div class="tiny muted">
              Started inside the last {NEW_HIRE_DAYS} days, so there may be
              nothing below yet.
            </div>
          </>
        ) : null}
      </dd>

      <dt>Last seen</dt>
      <dd>
        {activity.lastSeenAt === null ? (
          <span class="muted">nothing recorded at all</span>
        ) : (
          <>
            <When ms={activity.lastSeenAt} dateOnly />{" "}
            <Tag tone={TONES[standingFor(activity)]}>
              {activity.quietDays === 0
                ? "today"
                : `${activity.quietDays} ${activity.quietDays === 1 ? "day" : "days"} ago`}
            </Tag>
          </>
        )}
      </dd>

      <Line label="Shifts attended" tally={activity.shifts} days={days} />
      <Line label="Meetings attended" tally={activity.meetings} days={days} />
      <Line label="Events worked" tally={activity.events} days={days} />
      <Line label="Farm jobs taken on" tally={activity.farm} days={days} />

      {/* Only where there is any. Two rows of "none recorded" on every
          Farmhand's file is two rows nobody reads. */}
      {activity.handled.total > 0 ? (
        <Line label="Applications worked" tally={activity.handled} days={days} />
      ) : null}
      {activity.interviews.total > 0 ? (
        <Line label="Interviews held" tally={activity.interviews} days={days} />
      ) : null}

      <dt>Their own application</dt>
      <dd>
        {activity.record.submittedAt ? (
          <>
            submitted <When ms={activity.record.submittedAt} dateOnly />
          </>
        ) : (
          <span class="muted">never submitted</span>
        )}
        {activity.record.interviewAt ? (
          <div class="tiny muted">
            interviewed <When ms={activity.record.interviewAt} dateOnly />
          </div>
        ) : (
          <div class="tiny muted">no interview on the record</div>
        )}
      </dd>

      <dt>Last paid</dt>
      <dd>
        {activity.lastPaidAt ? (
          <When ms={activity.lastPaidAt} dateOnly />
        ) : (
          <span class="muted">never</span>
        )}
      </dd>
    </dl>
  </>
);

/**
 * People who have left.
 *
 * A separate page rather than a filter, because they are a different kind of
 * thing to look at. Nobody scanning the activity list wants somebody who
 * resigned in March sitting in it reading as three hundred days quiet — that
 * is not a person who has gone missing, it is a person who left, and the two
 * questions have nothing to do with each other.
 *
 * So the figures here are lifetime rather than windowed. A window is a way of
 * asking "lately", and there is no lately for somebody who has gone: what is
 * worth keeping is what they did while they were here.
 */
export const ArchivePage: FC<{
  people: PersonActivity[];
  members: MemberNames;
  status: EmploymentStatus | null;
  /** How many are still on the books, for the way back. */
  current: number;
  /** Changing several at once — the same readers as on the records list. */
  bulk?: { csrf: string; draft?: Draft | null; positions: string[] } | null;
}> = ({ people, members, status, current, bulk }) => (
  <>
    <h1>Archive</h1>
    <p class="sub">
      Everybody who has left, and what they did while they were here. Figures
      are for the whole of their time rather than for a recent window — there is
      no "lately" for somebody who has gone.
    </p>
    <p class="sub">
      <a href="/activity">
        The {current === 1 ? "one person" : `${current} people`} still on the
        books
      </a>{" "}
      are on the activity page.
    </p>

    <div class="filters">
      <a href="/archive" aria-current={status ? undefined : "page"}>
        Everyone
      </a>
      {statusesIn("former").map((each) => (
        <a
          href={`/archive?standing=${each}`}
          aria-current={status === each ? "page" : undefined}
        >
          {EMPLOYMENT_STATUS_META[each].emoji} {EMPLOYMENT_STATUS_META[each].label}
        </a>
      ))}
    </div>

    {people.length === 0 ? (
      <Empty>
        {status
          ? "Nobody left that way."
          : "Nobody has left. Long may it last."}
      </Empty>
    ) : (
      <form
        method={bulk ? "post" : undefined}
        action={bulk ? "/personnel/bulk" : undefined}
        class="roster-form"
      >
      {bulk ? (
        <>
          <input type="hidden" name="_csrf" value={bulk.csrf} />
          <input type="hidden" name="filter" value={status ?? ""} />
        </>
      ) : null}
      <div class="scroll">
        <table>
          <thead>
            <tr>
              {bulk ? (
                <th class="pick">
                  <input
                    type="checkbox"
                    data-check-all="ids"
                    title="Tick everybody listed"
                    aria-label="Tick everybody listed"
                  />
                </th>
              ) : null}
              <th>Person</th>
              <th>Last position</th>
              <th>How they left</th>
              <th>Left</th>
              <th>Shifts</th>
              <th>Meetings</th>
              <th>Events</th>
              <th>Farm</th>
              <th>Applications</th>
              <th>Last seen</th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => (
              <tr>
                {bulk ? (
                  <td class="pick">
                    <input
                      type="checkbox"
                      name="ids"
                      value={String(person.record.id)}
                      aria-label={`Tick ${person.name}`}
                      checked={
                        list(valuesFor(bulk.draft, "/personnel/bulk"), "ids").includes(
                          String(person.record.id),
                        )
                          ? true
                          : undefined
                      }
                    />
                  </td>
                ) : null}
                <td>
                  <a href={`/personnel/${person.record.id}`}>{person.name}</a>
                  <div class="tiny muted">
                    <Member id={person.record.userId} names={members} />
                  </div>
                </td>
                <td>
                  {person.record.currentPosition ?? <span class="muted">—</span>}
                </td>
                <td>
                  <Tag>
                    {
                      EMPLOYMENT_STATUS_META[person.record.employmentStatus]
                        .label
                    }
                  </Tag>
                </td>
                <td>
                  <When ms={person.record.employmentEndedAt} dateOnly />
                </td>
                <td>
                  <Lifetime tally={person.shifts} />
                </td>
                <td>
                  <Lifetime tally={person.meetings} />
                </td>
                <td>
                  <Lifetime tally={person.events} />
                </td>
                <td>
                  <Lifetime tally={person.farm} />
                </td>
                <td>
                  <Lifetime tally={person.handled} />
                </td>
                <td>
                  <When ms={person.lastSeenAt} dateOnly />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {bulk ? (
        <BulkPanel
          count={people.length}
          filter={status}
          draft={bulk.draft ?? null}
          positions={bulk.positions}
          scope="archive"
        />
      ) : null}
      </form>
    )}

    <p class="muted small">
      Nothing here is deleted and nothing is hidden: these are the same records
      as ever, reachable from the roster and from their own page. This is only
      the list that keeps them out of the way of the one asking who has gone
      quiet.
    </p>
  </>
);

/** Everything somebody ever did, for the archive. No window applies. */
const Lifetime: FC<{ tally: Tally }> = ({ tally }) =>
  tally.total === 0 ? <span class="muted">—</span> : <>{tally.total}</>;

/** Who an activity check would go to, before anything's sent. */
export const ActivityCheckPreview: FC<{
  candidates: CheckCandidate[];
  skipped: CheckSkip[];
  days: number;
  note: string | null;
  csrf: string;
  token: string;
}> = ({ candidates, skipped, days, note, csrf, token }) => (
  <div class="check-preview">
    <p class="desk-back">
      <a href="/activity">← Activity</a>
    </p>
    <h1>Send {candidates.length === 1 ? "an activity check" : `${candidates.length} activity checks`}?</h1>
    <p class="sub">
      Each is DMed an out-of-character check and has <strong>{days} day{days === 1 ? "" : "s"}</strong> to answer. Nothing is
      sent until you press Send.
    </p>
    {note ? (
      <p class="callout small">
        <strong>Your note to them:</strong> {note}
      </p>
    ) : null}
    {candidates.length === 0 ? (
      <Empty>Nobody to check: everybody ticked is already waiting on one, has left, or isn't on our books.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Will be asked</th>
              <th>Position</th>
              <th>Their last check</th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((candidate) => (
              <tr>
                <td>
                  <a href={`/personnel/${candidate.recordId}`}>{candidate.name}</a>
                </td>
                <td>{candidate.position ?? <span class="muted">—</span>}</td>
                <td>
                  <CheckState check={candidate.lastAnswered ?? undefined} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
    {skipped.length > 0 ? (
      <>
        <h2>Left out</h2>
        <ul class="check-skipped">
          {skipped.map((skip) => (
            <li>
              {skip.name} <span class="muted">· {skip.why}</span>
            </li>
          ))}
        </ul>
      </>
    ) : null}
    {candidates.length > 0 ? (
      <form method="post" action="/activity/checks/send" class="check-send">
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />
        <input type="hidden" name="days" value={String(days)} />
        <input type="hidden" name="note" value={note ?? ""} />
        {candidates.map((candidate) => (
          <input type="hidden" name="who" value={candidate.userId} />
        ))}
        <button class="btn" type="submit">
          Send {candidates.length === 1 ? "the check" : `${candidates.length} checks`}
        </button>
        <a class="btn ghost" href="/activity">
          Cancel
        </a>
      </form>
    ) : null}
  </div>
);
