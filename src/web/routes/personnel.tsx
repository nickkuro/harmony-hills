import type { FC } from "hono/jsx";
import * as store from "../../db/store.js";
import { trackLabel } from "../../tracks.js";
import { EDITABLE_FIELDS } from "../../ops/personnel.js";
import { calculateAge, parseDate } from "../../dates.js";
import type { RecordLink } from "../../characters.js";
import { Empty, Member,Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { daysRunning, isOverrunning } from "../../leaves.js";
import {
  describeProgress,
  describeTerms,
  type ProbationProgress,
  type ProbationTerms,
} from "../../probation.js";
import { breakdown } from "../../timezones.js";
import { isDraft, list, text, valuesFor, type Draft } from "../drafts.js";
import {
  DISCIPLINARY_META,
  DISCIPLINARY_TYPES,
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_STATUS_META,
  LEAVE_KIND_META,
  LEAVE_STATE_META,
  PROBATION_MEASURES,
  PROBATION_MEASURE_META,
  hasOocInfo,
  statusesIn,
  type ApplicationRow,
  type DisciplinaryRow,
  type EmploymentStatus,
  type LeaveRequestRow,
  type PersonnelEventRow,
  TRACKS,
} from "../../types.js";

/** The roster and one personnel record, mirroring the Discord record layout. */

/**
 * The standings somebody still on the books can be in.
 *
 * Used for the cards and the chips, so neither offers a filter that can only
 * ever come back empty now that the list itself holds nobody who has left.
 */
const CURRENT_STATUSES = [...statusesIn("working"), ...statusesIn("away")];

function standingTone(status: EmploymentStatus): "ok" | "warn" | "bad" | undefined {
  if (EMPLOYMENT_STATUS_META[status].former) return "bad";
  if (status === "active") return "ok";
  return "warn";
}

export interface RosterEntry {
  record: ApplicationRow;
  name: string;
}

/**
 * Where the people in the list below are, by the clock.
 *
 * The question this answers is the one a Foreman has when they are trying to
 * cover a Tuesday morning: is there anybody about at that hour. Ordered west
 * to east, so reading down the rows is reading across a map, and whoever is
 * next to you on the list is whoever you overlap with.
 *
 * Answers that could not be read keep their own words rather than being
 * dropped or filed under a guess. Five people who all wrote something
 * unreadable are still five people, and seeing them written out is what
 * prompts somebody to go and tidy them up.
 */
const Timezones: FC<{ entries: RosterEntry[] }> = ({ entries }) => {
  const { groups, answered, total } = breakdown(
    entries.map((entry) => entry.record.oocInfo.timezone),
  );

  if (total === 0) return null;

  // Bars are read against the biggest row rather than against the headcount:
  // with everybody in two zones, two bars at half width say less than one full
  // and one half.
  const largest = groups.reduce((most, group) => Math.max(most, group.count), 0);
  const missing = total - answered;

  return (
    /*
     * Folded away on request, and remembered per reader.
     *
     * A roster of forty is forty bars, which is a screen of chart in front of
     * the table somebody actually came for. It opens by default, because it
     * was there before and hiding it from everybody to please whoever wanted
     * it shut is the wrong trade; `data-fold` makes the choice stick across
     * navigations for the reader who makes it.
     *
     * The count rides on the summary rather than only in the note below it,
     * so shut it still answers "how many have said" — a fold that hides the
     * one useful number is a fold nobody opens again.
     */
    <details class="section-fold" data-fold="zones" open>
      <summary>
        <h2>Where people are</h2>
        <span class="foldnote">
          {answered} of {total} {total === 1 ? "person has" : "people have"} said
        </span>
      </summary>

      <p class="muted tiny">
        (( Out of character. From the timezone on each record. ))
      </p>

      {groups.length === 0 ? (
        <Empty>Nobody has said where they play from.</Empty>
      ) : (
        <div class="zones">
          {groups.map((group) => (
            <div class="zone">
              {/* Titled as well as trimmed: somebody's own words can run
                  past the column, and the whole of what they typed is what
                  makes it obvious what they meant. */}
              <span
                class={group.offsetMinutes === null ? "k raw" : "k"}
                title={group.offsetMinutes === null ? group.label : undefined}
              >
                {group.label}
              </span>
              <span class="bar">
                <span style={`width:${Math.round((group.count / largest) * 100)}%`} />
              </span>
              <span class="n">{group.count}</span>
            </div>
          ))}
          {missing > 0 ? (
            <div class="zone quiet">
              <span class="k">Not said</span>
              <span class="bar">
                <span style={`width:${Math.round((missing / largest) * 100)}%`} />
              </span>
              <span class="n">{missing}</span>
            </div>
          ) : null}
        </div>
      )}
    </details>
  );
};

/**
 * The records list: everybody still on the books.
 *
 * Former staff are not here at all, and are not a filter either. A record of
 * somebody who left last spring answers a different question from every other
 * row on this page, and leaving them in meant the counts across the top, the
 * timezone breakdown beneath them and the list itself were all quietly
 * describing a group nobody works with. They are one button away.
 */
export const Roster: FC<{
  entries: RosterEntry[];
  counts: Map<EmploymentStatus, number>;
  filter: EmploymentStatus | null;
  /** How many have left, for the way through to them. */
  archived: number;
  /**
   * Changing many at once, for the Founder, the Co-Founder and anybody with
   * Config. Null for everybody else, and the page is exactly as it was.
   */
  bulk?: { csrf: string; draft?: Draft | null; positions: string[] } | null;
}> = ({ entries, counts, filter, archived, bulk }) => (
  <>
    <h1>Personnel</h1>
    <p class="sub">Everyone still on the books, grouped by where they stand.</p>

    <div class="cards">
      {CURRENT_STATUSES.map((status) => (
        <div class="card">
          <div class="n">{counts.get(status) ?? 0}</div>
          <div class="l">
            {EMPLOYMENT_STATUS_META[status].emoji}{" "}
            {EMPLOYMENT_STATUS_META[status].label}
          </div>
        </div>
      ))}
    </div>

    <div class="filters">
      <a href="/personnel" aria-current={filter ? undefined : "page"}>
        Everyone
      </a>
      {CURRENT_STATUSES.map((status) => (
        <a
          href={`/personnel/standing/${status}`}
          aria-current={filter === status ? "page" : undefined}
        >
          {EMPLOYMENT_STATUS_META[status].emoji}{" "}
          {EMPLOYMENT_STATUS_META[status].label}
        </a>
      ))}
    </div>

    <p>
      <a class="btn" href="/personnel/new">
        Add somebody to the roster
      </a>{" "}
      <a class="btn ghost" href="/archive">
        Archived staff{archived > 0 ? ` (${archived})` : ""}
      </a>
    </p>

    {/* Counted from the rows below rather than from the whole roster, so it
        always agrees with what is on the screen: filter to Active and this
        answers "where is the team", filter to On leave and it answers a
        different question, which is the point of a filter. */}
    <Timezones entries={entries} />

    {entries.length === 0 ? (
      <Empty>Nobody on the books for that filter.</Empty>
    ) : (
      /*
       * One form around the list and the panel under it, so the ticks and
       * the change travel together. It posts to a preview rather than doing
       * anything: the next page lists who and what, and only its button acts.
       */
      <form
        method={bulk ? "post" : undefined}
        action={bulk ? "/personnel/bulk" : undefined}
        class="roster-form"
      >
      {bulk ? (
        <>
          <input type="hidden" name="_csrf" value={bulk.csrf} />
          <input type="hidden" name="filter" value={filter ?? ""} />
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
              <th>#</th>
              <th>Name</th>
              <th>Position</th>
              <th>Track</th>
              <th>Standing</th>
              <th>Taken on</th>
            </tr>
          </thead>
          <tbody>
            {entries.map(({ record, name }) => (
              <tr>
                {bulk ? (
                  <td class="pick">
                    <input
                      type="checkbox"
                      name="ids"
                      value={String(record.id)}
                      aria-label={`Tick ${name}`}
                      checked={
                        list(valuesFor(bulk.draft, "/personnel/bulk"), "ids").includes(String(record.id))
                          ? true
                          : undefined
                      }
                    />
                  </td>
                ) : null}
                <td class="mono">
                  <a href={`/personnel/${record.id}`}>#{record.sequence}</a>
                </td>
                <td>{name}</td>
                <td>
                  {record.currentPosition ?? (
                    <span class="muted">{trackLabel(record.track)}</span>
                  )}
                  {record.alsoPosition ? <div class="tiny muted">also {record.alsoPosition}</div> : null}
                </td>
                <td>{trackLabel(record.track)}</td>
                <td>
                  <Tag tone={standingTone(record.employmentStatus)}>
                    {EMPLOYMENT_STATUS_META[record.employmentStatus].emoji}{" "}
                    {EMPLOYMENT_STATUS_META[record.employmentStatus].label}
                  </Tag>
                </td>
                <td>
                  <When ms={record.submittedAt} dateOnly />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {bulk ? <BulkPanel count={entries.length} filter={filter} draft={bulk.draft ?? null} positions={bulk.positions} /> : null}
      </form>
    )}
  </>
);

/**
 * What to do to the ticked records.
 *
 * Every choice on show at once, each with its own few fields, and a radio to
 * say which one is meant. A script could hide the ones not picked, but a page
 * that only works with one is a page that one day doesn't: this reads fine
 * without, and the server only looks at the fields that belong to the choice.
 */
export const BulkPanel: FC<{
  count: number;
  filter: EmploymentStatus | null;
  draft: Draft | null;
  /** Every position, most senior first. */
  positions: string[];
  /** The archive offers only what means something for somebody who has left. */
  scope?: "current" | "archive";
}> = ({ count, filter, draft, positions, scope = "current" }) => {
  const archive = scope === "archive";
  const kept = valuesFor(draft, "/personnel/bulk");
  const was = (name: string) => text(kept, name) ?? "";
  const kind = was("kind") || "standing";

  // Folded away until wanted: most visits to this page are to read it. It
  // opens by itself when a refused change comes back to be corrected.
  return (
    <section class="manage bulk-edit">
      <details open={isDraft(kept) ? true : undefined}>
      <summary>Change several at once</summary>
      <input type="hidden" name="scope" value={scope} />
      <p class="muted">
        Tick people above, or everybody at once below, pick one change and
        check it on the next page before anything happens. Each person is
        changed exactly as they would be on their own record — roles, history
        and filed record included.
        {archive
          ? " From here that means bringing people back, correcting how they left, or a note."
          : null}
      </p>

      <label class="chip solo">
        <input type="checkbox" name="everyone" value="1" checked={was("everyone") === "1" ? true : undefined} />
        <span class="mark" aria-hidden="true" />
        <span>
          Everybody listed{filter ? ` as ${EMPLOYMENT_STATUS_META[filter].label}` : ""} ({count})
        </span>
      </label>

      <fieldset>
        <legend>
          <label class="inline">
            <input type="radio" name="kind" value="standing" checked={kind === "standing" ? true : undefined} />{" "}
            {archive ? "Standing — to bring them back, or to correct how they left" : "Standing"}
          </label>
        </legend>
        <label>
          Set to
          <select name="status">
            {EMPLOYMENT_STATUSES.map((status) => (
              <option value={status} selected={was("status") === status ? true : undefined}>
                {EMPLOYMENT_STATUS_META[status].emoji} {EMPLOYMENT_STATUS_META[status].label}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      {archive ? null : (
      <>
      <fieldset>
        <legend>
          <label class="inline">
            <input type="radio" name="kind" value="position" checked={kind === "position" ? true : undefined} /> Position
          </label>
        </legend>
        <label>
          Move to
          <input type="text" name="position" list="bulk-positions" autocomplete="off" maxlength={60} value={was("position")} />
        </label>
        <datalist id="bulk-positions">
          {positions.map((position) => (
            <option value={position} />
          ))}
        </datalist>
        <label class="inline">
          <input type="checkbox" name="lateral" value="1" checked={was("lateral") === "1" ? true : undefined} /> A sideways move, not a promotion
        </label>
      </fieldset>

      <fieldset>
        <legend>
          <label class="inline">
            <input type="radio" name="kind" value="track" checked={kind === "track" ? true : undefined} /> Track
          </label>
        </legend>
        <label>
          Move to
          <select name="track">
            {TRACKS.map((track) => (
              <option value={track} selected={was("track") === track ? true : undefined}>
                {trackLabel(track)}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      <fieldset>
        <legend>
          <label class="inline">
            <input type="radio" name="kind" value="probation" checked={kind === "probation" ? true : undefined} /> Probation terms
          </label>
        </legend>
        <label>
          Counted in
          <select name="measure">
            <option value="">The default</option>
            {PROBATION_MEASURES.map((measure) => (
              <option value={measure} selected={was("measure") === measure ? true : undefined}>
                {PROBATION_MEASURE_META[measure].label}
              </option>
            ))}
          </select>
        </label>
        <label>
          How many
          <input type="text" name="target" inputmode="numeric" autocomplete="off" value={was("target")} />
        </label>
        <p class="muted">Only for people on probation, and only Human Resources and management may set it.</p>
      </fieldset>
      </>
      )}

      <fieldset>
        <legend>
          <label class="inline">
            <input type="radio" name="kind" value="note" checked={kind === "note" ? true : undefined} /> Just a note
          </label>
        </legend>
        <p class="muted">Adds the note below to each history and changes nothing else.</p>
      </fieldset>

      <label>
        Note for their history — goes with any of the above
        <input type="text" name="note" autocomplete="off" maxlength={300} value={was("note")} />
      </label>

      <button class="btn" type="submit">
        Check it first
      </button>
      </details>
    </section>
  );
};

/**
 * The page between choosing a bulk change and making it.
 *
 * Shared by the records, the archive and the farm jobs: each hands over its
 * rows already described, and where the confirmation goes.
 */
export const BulkPreview: FC<{
  description: string;
  warning: string | null;
  /** Red, for a change that can't be taken back by changing it back. */
  danger?: boolean;
  rows: {
    id: number;
    /** What the row is called — a name, a job's title. */
    name: string;
    /** Its number, as `#12`, and where that number links to. */
    ref: string;
    href: string;
    change: string;
    applies: boolean;
  }[];
  /** The fields that describe the change, carried through as they were sent. */
  carry: Record<string, string>;
  csrf: string;
  token: string;
  back: string;
  /** Where the confirmation posts. */
  apply?: string;
  /** What the rows are, one and many. */
  noun?: { one: string; many: string };
}> = ({
  description,
  warning,
  danger = false,
  rows,
  carry,
  csrf,
  token,
  back,
  apply = "/personnel/bulk/apply",
  noun = { one: "person", many: "people" },
}) => {
  const applying = rows.filter((row) => row.applies);
  const count = (n: number) => `${n} ${n === 1 ? noun.one : noun.many}`;

  return (
    <>
      <h1>Check before it's done</h1>
      <p class="sub">
        <strong>{description}</strong> · {applying.length} of {count(rows.length)}
      </p>

      {warning ? <div class={danger ? "callout bad" : "callout warn"}>{warning}</div> : null}

      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Name</th>
              <th>What happens</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr>
                <td class="mono">
                  <a href={row.href}>{row.ref}</a>
                </td>
                <td>{row.name}</td>
                <td>
                  {row.applies ? row.change : <span class="muted">{row.change} — left alone</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {applying.length === 0 ? (
        <>
          <Empty>Nothing to do — every one of them is already that way.</Empty>
          <p>
            <a class="btn ghost" href={back}>
              Back to the list
            </a>
          </p>
        </>
      ) : (
        <form method="post" action={apply} class="row spaced">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={token} />
          <input type="hidden" name="back" value={back} />
          {applying.map((row) => (
            <input type="hidden" name="ids" value={String(row.id)} />
          ))}
          {Object.entries(carry).map(([name, value]) => (
            <input type="hidden" name={name} value={value} />
          ))}
          <button class={danger ? "btn danger" : "btn"} type="submit">
            {description} — {count(applying.length)}
          </button>
          <a class="btn ghost" href={back}>
            Cancel
          </a>
        </form>
      )}
    </>
  );
};

function describeEvent(event: PersonnelEventRow): string {
  switch (event.type) {
    case "hired":
      return `Taken on as ${event.toValue ?? "—"}`;
    case "promoted":
      return `Promoted ${event.fromValue ?? "—"} → ${event.toValue ?? "—"}`;
    case "transferred":
      return `Moved ${event.fromValue ?? "—"} → ${event.toValue ?? "—"}`;
    case "track":
      return `Track changed ${event.fromValue ?? "—"} → ${event.toValue ?? "—"}`;
    case "second_job":
      return event.toValue ? `Also works as ${event.toValue}` : `No longer also works as ${event.fromValue ?? "—"}`;
    case "status":
      return `${event.toValue ?? "—"} (was ${event.fromValue ?? "—"})`;
    default:
      return "Note";
  }
}

/**
 * The management panel on a personnel record.
 *
 * A track change and a standing change both carry a single-use token: each
 * swaps roles and, for a departure, strips them. Doing that twice from a
 * refreshed page would produce a confusing half-state.
 */
/**
 * The leaves on one record: the open one, and the ones before it.
 *
 * Staff-facing, so this is the one place both reasons are shown side by side.
 * The out-of-character one is marked as such everywhere it appears — it is
 * about the player rather than the person they play, and a channel that mixes
 * the two teaches people to stop writing anything honest in the second box.
 */
export const LeaveHistory: FC<{
  leaves: LeaveRequestRow[];
  members: MemberNames;
  csrf: string;
  /** Null where the reader cannot decide, so the buttons stay off the page. */
  decideToken: string | null;
}> = ({ leaves, members, csrf, decideToken }) => {
  if (leaves.length === 0) return null;

  return (
    <>
      <h2>Time away</h2>
      {leaves.map((leave) => {
        const meta = LEAVE_KIND_META[leave.kind];
        const state = LEAVE_STATE_META[leave.state];
        const days = daysRunning(leave);
        const overrunning = isOverrunning(leave);

        return (
          <section class="leave">
            <p class="sub">
              <strong>
                {meta.emoji} {meta.label}
              </strong>{" "}
              <Tag tone={state.tone}>{state.label}</Tag>
              {days === null ? null : (
                <>
                  {" "}
                  · {leave.state === "ended" ? "ran" : "running"} {days} day
                  {days === 1 ? "" : "s"}
                  {/* The one-month limit, enforced by being visible rather
                      than by a sweep ending somebody's leave for them. */}
                  {overrunning ? (
                    <>
                      {" "}
                      <Tag tone="bad">past a month</Tag>
                    </>
                  ) : null}
                </>
              )}{" "}
              · filed <When ms={leave.requestedAt} dateOnly />
              {leave.decidedBy ? (
                <>
                  {" "}
                  · decided by <Member id={leave.decidedBy} names={members} />
                </>
              ) : null}
            </p>

            <dl class="record">
              <dt>In character</dt>
              <dd class="prewrap">{leave.icReason}</dd>
              <dt>Out of character</dt>
              <dd class="prewrap ooc">(( {leave.oocReason} ))</dd>
              {leave.decisionNote ? (
                <>
                  <dt>Note</dt>
                  <dd class="prewrap">{leave.decisionNote}</dd>
                </>
              ) : null}
            </dl>

            {leave.state === "pending" && decideToken ? (
              <form
                method="post"
                action={`/personnel/leave/${leave.id}`}
                class="stacked"
              >
                <input type="hidden" name="_csrf" value={csrf} />
                <input type="hidden" name="_action" value={decideToken} />
                <label>
                  A note back to them — required if you're declining
                  <input type="text" name="note" autocomplete="off" maxlength={400} />
                </label>
                <p class="muted">
                  Nothing on their record has changed yet. They're told either
                  way, by DM.
                </p>
                <div class="row">
                  <button class="btn" type="submit" name="decision" value="approve">
                    Approve
                  </button>
                  <button class="btn ghost" type="submit" name="decision" value="decline">
                    Decline
                  </button>
                </div>
              </form>
            ) : null}
          </section>
        );
      })}
    </>
  );
};

/**
 * Where somebody is with their probation, on their record.
 *
 * Shown to everybody who can read the record, because the answer to "why is
 * this person still on probation" is the first thing anybody asks and it is
 * worked out, not typed: the terms, how far along, and — when it won't end by
 * itself — what is in the way. Only Human Resources and management get the
 * form under it.
 */
export const ProbationPanel: FC<{
  record: ApplicationRow;
  progress: ProbationProgress;
  /** The organisation's terms, for the "back to the default" choice. */
  defaults: ProbationTerms;
  csrf: string;
  /** Whether the reader may set terms: Human Resources, or management. */
  canSet: boolean;
  draft?: Draft | null;
}> = ({ record, progress, defaults, csrf, canSet, draft }) => {
  const { terms } = progress;
  const at = `/personnel/${record.id}/probation`;
  const kept = valuesFor(draft, at);
  const measure = text(kept, "measure") ?? (terms.own ? terms.measure : "");
  const length =
    text(kept, "length") ?? (terms.own && terms.measure !== "manual" ? String(terms.target) : "");

  return (
    <section class="manage probation">
      <p class="sub">
        <strong>🟡 Probation</strong> · since <When ms={progress.startedAt} dateOnly /> ·{" "}
        {describeTerms(terms)}{" "}
        <span class="muted">{terms.own ? "(their own terms)" : "(the default)"}</span>
      </p>

      {terms.measure === "manual" ? null : (
        <p class="gauge">
          <progress max={terms.target} value={Math.min(progress.done, terms.target)}>
            {describeProgress(progress)}
          </progress>
          <span>{describeProgress(progress)}</span>
        </p>
      )}

      {progress.held ? (
        <p class="muted">
          <Tag tone="warn">held</Tag> {progress.held}
        </p>
      ) : progress.met ? (
        <p class="muted">Done — they'll be moved to Active within the minute.</p>
      ) : (
        <p class="muted">
          They move to Active by themselves once they get there. Time on leave
          doesn't count, and anything they file while on probation waits for
          management to agree.
        </p>
      )}

      {canSet ? (
        <details open={draft?.form === at ? true : undefined}>
          <summary>Set their terms</summary>
          <form method="post" action={at} class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <label>
              Counted in
              <select name="measure">
                <option value="" selected={measure === ""}>
                  The default — {describeTerms(defaults)}
                </option>
                {PROBATION_MEASURES.map((option) => (
                  <option value={option} selected={option === measure}>
                    {PROBATION_MEASURE_META[option].label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              How many
              <input
                type="text"
                name="length"
                inputmode="numeric"
                autocomplete="off"
                value={length}
              />
            </label>
            <p class="muted">
              Human Resources and management only. Leave the number empty for
              the default or for somebody passing them by hand. To pass them
              now, set their standing to Active.
            </p>
            <button class="btn" type="submit">
              Save their terms
            </button>
          </form>
        </details>
      ) : null}
    </section>
  );
};

export const ManagePersonnel: FC<{
  record: ApplicationRow;
  csrf: string;
  trackToken: string;
  standingToken: string;
  positions: string[];
  /** The paid positions, which are the ones a second job can be. */
  paidPositions: string[];
  canDiscipline: boolean;
  disciplineToken: string;
  /** Which of the forms they may use: edit, positions and standing. */
  canEdit?: boolean;
  canPositions?: boolean;
  canStanding?: boolean;
  /** What was typed last time, when the last time was a refusal. */
  draft?: Draft | null;
}> = ({
  record,
  csrf,
  trackToken,
  standingToken,
  positions,
  paidPositions,
  canDiscipline,
  canEdit = true,
  canPositions = true,
  canStanding = true,
  disciplineToken,
  draft,
}) => {
  /*
   * A refused form comes back holding what was typed, and opens itself so the
   * words are in front of the answer about them.
   */
  const at = (name: string) => `/personnel/${record.id}/${name}`;
  const held = (name: string, field: string) =>
    text(valuesFor(draft, at(name)), field);
  const failed = (name: string) => (draft?.form === at(name) ? true : undefined);

  return (
  <section class="manage">
    <h2>Manage</h2>

    {canPositions ? (
    <>
    <details>
      <summary>Change position</summary>
      <form method="post" action={`/personnel/${record.id}/position`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          New position
          <input
            type="text"
            name="position"
            required
            autocomplete="off"
            list="positions"
            value=""
          />
        </label>
        <datalist id="positions">
          {positions.map((position) => (
            <option value={position} />
          ))}
        </datalist>
        <label>
          Note for the history, if any
          <input type="text" name="note" autocomplete="off" maxlength={300} />
        </label>
        <label>
          <input type="checkbox" name="lateral" value="1" /> Record as a sideways
          move rather than a promotion
        </label>
        {record.currentPosition ? (
          <label>
            <input type="checkbox" name="keep_previous" value="1" /> They'll still work as{" "}
            {record.currentPosition} too — keep it as a second job
          </label>
        ) : null}
        <button class="btn" type="submit">
          Change position
        </button>
      </form>
    </details>

    <details>
      <summary>Second job{record.alsoPosition ? ` — ${record.alsoPosition}` : ""}</summary>
      <form method="post" action={`/personnel/${record.id}/second-job`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <p class="muted">
          For somebody who still does another job alongside their position — moved into
          Human Resources, still working the farm. They hold both positions' roles and
          dashboard access, are called for both positions' farm jobs, and are paid at
          whichever rate is higher of the two for each kind of work. Rank comes from
          their position alone.
        </p>
        <label>
          Also works as
          <select name="position">
            <option value="" selected={!record.alsoPosition}>
              Nothing else
            </option>
            {paidPositions
              .filter((position) => position !== record.currentPosition)
              .map((position) => (
                <option value={position} selected={position === record.alsoPosition}>
                  {position}
                </option>
              ))}
          </select>
        </label>
        <label>
          Note for the history, if any
          <input type="text" name="note" autocomplete="off" maxlength={300} />
        </label>
        <button class="btn" type="submit">
          Save second job
        </button>
      </form>
    </details>

    <details>
      <summary>Change track</summary>
      <form method="post" action={`/personnel/${record.id}/track`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={trackToken} />
        <label>
          Track
          <select name="track">
            {TRACKS.map((track) => (
              <option value={track} selected={track === record.track}>
                {trackLabel(track)}
                {track === "paid" ? " (salaried)" : " (no payroll)"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Position, if it changes too
          <input
            type="text"
            name="position"
            autocomplete="off"
            list="positions"
          />
        </label>
        <label>
          Note
          <input type="text" name="note" autocomplete="off" maxlength={300} />
        </label>
        <p class="muted">
          The track decides whether they are on the payroll at all. The reply
          will say which way it went.
        </p>
        <button class="btn" type="submit">
          Move track
        </button>
      </form>
    </details>
    </>
    ) : null}

    {canStanding ? (
    <details>
      <summary>Change standing</summary>
      <form method="post" action={`/personnel/${record.id}/standing`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={standingToken} />
        <label>
          Standing
          <select name="status">
            {EMPLOYMENT_STATUSES.filter(
              (status) => status !== record.employmentStatus,
            ).map((status) => (
              <option value={status}>
                {EMPLOYMENT_STATUS_META[status].emoji}{" "}
                {EMPLOYMENT_STATUS_META[status].label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Note
          <input type="text" name="note" autocomplete="off" maxlength={300} />
        </label>
        <p class="muted">
          Resigned, Terminated and Retired stamp a leaving date and take back
          the roles the job gave them.
        </p>
        <button class="btn" type="submit">
          Set standing
        </button>
      </form>
    </details>
    ) : null}

    {canEdit ? (
    <>
    <details open={failed("note")}>
      <summary>Add a note</summary>
      <form method="post" action={at("note")}>
        <input type="hidden" name="_csrf" value={csrf} />
        <textarea name="note" rows={3} maxlength={500} required autocomplete="off">
          {held("note", "note") ?? ""}
        </textarea>
        <button class="btn" type="submit">
          Add to history
        </button>
      </form>
    </details>

    <details open={failed("field")}>
      <summary>Correct a detail</summary>
      <form method="post" action={at("field")}>
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          Field
          <select name="field">
            {Object.entries(EDITABLE_FIELDS).map(([key, label]) => (
              <option
                value={key}
                selected={key === held("field", "field") ? true : undefined}
              >
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Value
          <input
            type="text"
            name="value"
            required
            autocomplete="off"
            value={held("field", "value") ?? ""}
          />
        </label>
        <button class="btn" type="submit">
          Correct
        </button>
      </form>
    </details>

    <details>
      <summary>Ask them for their details</summary>
      <form method="post" action={at("ask-details")}>
        <input type="hidden" name="_csrf" value={csrf} />
        <p class="muted">
          DMs them a form for their character's name, date of birth, phone and address. What they send goes straight
          onto this file, and they can change it later under <strong>Your account</strong> on the dashboard.
        </p>
        <button class="btn ghost" type="submit">
          Send them the form
        </button>
      </form>
    </details>

    <details open={failed("routing")}>
      <summary>Bank routing number</summary>
      <form method="post" action={at("routing")}>
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          Routing number
          <input
            type="text"
            name="routing"
            required
            autocomplete="off"
            maxlength={32}
            value={held("routing", "routing") ?? record.routingNumber ?? ""}
          />
        </label>
        <p class="muted">
          For someone who can't reply in their own thread, or to correct what
          they sent there. Payroll reads this the next time a run is drafted —
          it doesn't move anything on its own.
        </p>
        <button class="btn" type="submit">
          Save
        </button>
      </form>
    </details>

    <details open={failed("ooc")}>
      <summary>(( OOC )) details</summary>
      <form method="post" action={at("ooc")}>
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          GTA:W forum username
          <input
            type="text"
            name="forum"
            autocomplete="off"
            value={held("ooc", "forum") ?? record.oocInfo.forumName ?? ""}
          />
        </label>
        <label>
          Discord username
          <input
            type="text"
            name="discord"
            autocomplete="off"
            value={held("ooc", "discord") ?? record.oocInfo.discordName ?? ""}
          />
        </label>
        <label>
          Timezone
          <input
            type="text"
            name="timezone"
            autocomplete="off"
            placeholder="e.g. GMT, EST, UTC+2"
            value={held("ooc", "timezone") ?? record.oocInfo.timezone ?? ""}
          />
        </label>
        <button class="btn" type="submit">
          Save
        </button>
      </form>
    </details>
    </>
    ) : null}

    {canDiscipline ? (
      <details open={failed("discipline")}>
        <summary>File a conduct record</summary>
        <form method="post" action={at("discipline")}>
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={disciplineToken} />
          <label>
            Type
            <select name="type">
              {DISCIPLINARY_TYPES.filter((type) => type !== "activity_check").map(
                (type) => (
                  <option value={type}>
                    {DISCIPLINARY_META[type].emoji} {DISCIPLINARY_META[type].label}
                  </option>
                ),
              )}
            </select>
          </label>
          <label>
            Reason — they are shown this
            <textarea name="reason" rows={3} maxlength={1000} required autocomplete="off">
              {held("discipline", "reason") ?? ""}
            </textarea>
          </label>
          <label>
            Lapses after, in days (blank for never)
            <input
              type="text"
              name="expires_days"
              autocomplete="off"
              inputmode="numeric"
              value={held("discipline", "expires_days") ?? ""}
            />
          </label>
          <button class="btn" type="submit">
            File it
          </button>
        </form>
      </details>
    ) : null}
  </section>
  );
};

export const PersonnelRecord: FC<{
  record: ApplicationRow;
  answers: Map<string, string>;
  events: PersonnelEventRow[];
  discipline: DisciplinaryRow[];
  canSeeDiscipline: boolean;
  /** Whether each conduct record gets a Delete link. */
  canDeleteDiscipline?: boolean;
  /** The management panel, when the viewer may act. */
  manage?: unknown;
  /** Their leaves, newest first, with the decide form on any that's pending. */
  leaves?: unknown;
  /** Their probation, while it runs. */
  probation?: unknown;
  /** Nicknames for the people this record names. */
  members: MemberNames;
  /**
   * Whether a GTA:W character stands behind this file.
   *
   * `account` is filled in only for a reader who may see that much. Everybody
   * else gets the answer without the evidence, which is the whole of what they
   * need: that the person on this file is who the file says, not which forum
   * account proves it.
   */
  gtawLink?: RecordLink | null;
  /** The interviews they sat, filed against the application behind this file. */
  recordings?: unknown;
  /** What the records show they have been doing lately. */
  activity?: unknown;
  /** The blacklist and OOC ban panel, for the board. */
  hiring?: unknown;
}> = ({
  record,
  answers,
  events,
  discipline,
  canSeeDiscipline,
  canDeleteDiscipline,
  manage,
  leaves,
  probation,
  members,
  gtawLink,
  recordings,
  activity,
  hiring,
}) => {
  const get = (key: string): string => answers.get(key)?.trim() || "—";
  const dob = answers.get("dob");
  const parsedDob = dob ? parseDate(dob) : null;
  const name =
    [answers.get("first_name"), answers.get("surname")].filter(Boolean).join(" ") ||
    "Unnamed";

  return (
    <>
      <h1>
        {get("title") !== "—" ? `${get("title")} ` : ""}
        {name}
      </h1>
      <p class="sub">
        <Tag tone={standingTone(record.employmentStatus)}>
          {EMPLOYMENT_STATUS_META[record.employmentStatus].emoji}{" "}
          {EMPLOYMENT_STATUS_META[record.employmentStatus].label}
        </Tag>{" "}
        · {record.currentPosition ?? trackLabel(record.track)}
        {record.alsoPosition ? ` (also ${record.alsoPosition})` : ""} ·{" "}
        {trackLabel(record.track)}
        {record.personnelThreadId ? (
          <>
            {" "}
            ·{" "}
            <a
              href={`https://discord.com/channels/${record.guildId}/${record.personnelThreadId}`}
            >
              Open in Discord
            </a>
          </>
        ) : null}
      </p>

      {probation as never}
      {manage as never}
      {leaves as never}
      {hiring as never}

      <h2>Identity</h2>
      <dl class="record">
        {gtawLink ? (
          <>
            <dt>GTA:World</dt>
            <dd>
              {gtawLink.linked ? (
                <>
                  <Tag tone="ok">Linked</Tag>
                  {gtawLink.account ? (
                    <span class="muted"> {gtawLink.account}</span>
                  ) : null}
                </>
              ) : (
                <>
                  <Tag tone="warn">Not linked</Tag>
                  <span class="muted">
                    {" "}
                    This file isn't tied to a GTA:World character yet.
                  </span>
                </>
              )}
            </dd>
          </>
        ) : null}
        <dt>Forename</dt>
        <dd>{get("first_name")}</dd>
        <dt>Surname</dt>
        <dd>{get("surname")}</dd>
        <dt>Date of birth</dt>
        <dd>
          {get("dob")}
          {parsedDob ? (
            <span class="muted"> (age {calculateAge(parsedDob)})</span>
          ) : null}
        </dd>
        <dt>Gender</dt>
        <dd>{get("gender")}</dd>
        <dt>Race</dt>
        <dd>{get("race")}</dd>
      </dl>

      <h2>Contact</h2>
      <dl class="record">
        <dt>Address</dt>
        <dd>{get("address")}</dd>
        <dt>City</dt>
        <dd>{get("city")}</dd>
        <dt>State</dt>
        <dd>{get("state")}</dd>
        <dt>Phone</dt>
        <dd>{get("phone")}</dd>
      </dl>

      <h2>Employment</h2>
      <dl class="record">
        <dt>Application</dt>
        <dd>
          <a href={`/applications/${record.id}`}>#{record.sequence}</a>
        </dd>
        <dt>Member</dt>
        <dd>
          <Member id={record.userId} names={members} />
          {/* The number too, on the file itself: this is the page somebody is
              on when they need to find the account in Discord. */}
          <div class="id mono">{record.userId}</div>
        </dd>
        <dt>Routing number</dt>
        <dd class="mono">
          {record.routingNumber ?? <span class="muted">not supplied</span>}
        </dd>
        <dt>Salary override</dt>
        <dd>
          {record.salaryOverride === null ? (
            <span class="muted">none</span>
          ) : (
            `$${record.salaryOverride.toLocaleString("en-US")}`
          )}
        </dd>
        <dt>Left</dt>
        <dd>
          <When ms={record.employmentEndedAt} dateOnly />
        </dd>
      </dl>

      <h2>(( Out of character ))</h2>
      <dl class="record">
        {hasOocInfo(record.oocInfo) ? (
          <>
            <dt>GTA:W forums</dt>
            <dd class="ooc">
              {record.oocInfo.forumName ?? <span class="muted">—</span>}
            </dd>
            <dt>Discord</dt>
            <dd class="ooc">
              {record.oocInfo.discordName ?? <span class="muted">—</span>}
            </dd>
            <dt>Timezone</dt>
            <dd class="ooc">
              {record.oocInfo.timezone ?? <span class="muted">—</span>}
            </dd>
          </>
        ) : (
          <>
            <dt>Recorded</dt>
            <dd class="muted">
              Nothing yet. Add it with <span class="mono">/personnel ooc</span>.
            </dd>
          </>
        )}
      </dl>

      {/* Above the service history, which is a record of decisions taken
          about them. This is a record of what they have actually been doing,
          and it is the half somebody opens this page to check. */}
      {activity as never}

      {/* Before the service history, because the interview is where the
          service started and reads as the first entry in it. */}
      {recordings as never}

      <h2>Service history</h2>
      {events.length === 0 ? (
        <Empty>Nothing recorded yet.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>What</th>
                <th>By</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {events
                .slice()
                .reverse()
                .map((event) => (
                  <tr>
                    <td>
                      <When ms={event.createdAt} dateOnly />
                    </td>
                    <td>{describeEvent(event)}</td>
                    <td>
                      <Member id={event.actorId} names={members} />
                    </td>
                    <td>{event.note ?? <span class="muted">—</span>}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {canSeeDiscipline ? (
        <>
          <h2>Conduct record</h2>
          {discipline.length === 0 ? (
            <Empty>Clean. Nothing on file.</Empty>
          ) : (
            <div class="scroll">
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Type</th>
                    <th>State</th>
                    <th>Reason</th>
                    <th>By</th>
                    {canDeleteDiscipline ? <th /> : null}
                  </tr>
                </thead>
                <tbody>
                  {discipline.map((entry) => (
                    <tr>
                      <td>
                        <When ms={entry.issuedAt} dateOnly />
                      </td>
                      <td>
                        {DISCIPLINARY_META[entry.type].emoji}{" "}
                        {DISCIPLINARY_META[entry.type].label}
                      </td>
                      <td>
                        <Tag tone={entry.state === "active" ? "warn" : undefined}>
                          {entry.state}
                        </Tag>
                      </td>
                      <td>{entry.reason}</td>
                      <td>
                        <Member id={entry.issuedBy} names={members} />
                      </td>
                      {canDeleteDiscipline ? (
                        <td>
                          <a
                            class="btn ghost small"
                            href={`/discipline/${entry.id}/delete?back=${encodeURIComponent(`/personnel/${record.id}`)}`}
                          >
                            Delete
                          </a>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </>
  );
};

/** Helper shared by the roster route: the display name from stored answers. */
export function displayName(record: ApplicationRow): string {
  const answers = store.getAnswerMap(record.id);
  return (
    [answers.get("first_name"), answers.get("surname")]
      .filter(Boolean)
      .join(" ")
      .trim() || `#${record.sequence}`
  );
}
/**
 * Opening a record by hand, for somebody who predates the bot.
 *
 * Roomier than the Discord modal, which caps at five rows and so crams the
 * address onto one line and skips the OOC block entirely. Both go through the
 * same op, so a record opened here is indistinguishable from one opened there.
 */
export const AddToRoster: FC<{
  csrf: string;
  token: string;
  /** What was typed last time, when the last time was a refusal. */
  draft?: Draft | null;
  paid: string[];
  exempt: string[];
  volunteer: string[];
}> = ({ csrf, token, draft, paid, exempt, volunteer }) => {
  // Fifteen boxes, and a refusal used to cost all of them.
  const kept = valuesFor(draft, "/personnel/new");
  const was = (field: string) => text(kept, field) ?? "";

  return (
  <section class="manage">
    <h2>Add somebody to the roster</h2>
    <form method="post" action="/personnel/new" class="stacked">
      <input type="hidden" name="_csrf" value={csrf} />
      <input type="hidden" name="_action" value={token} />

      <fieldset>
        <legend>Who they are</legend>

        <label>
          Discord user ID
          <input
            type="text"
            name="user_id"
            value={was("user_id")}
            required
            autocomplete="off"
            inputmode="numeric"
            placeholder="Right-click them in Discord, Copy User ID"
          />
        </label>

        <label>
          Character name, first and surname
          <input
            type="text"
            name="full_name"
            value={was("full_name")}
            autocomplete="off"
            maxlength={96}
          />
          <span class="muted">Leave it for them to give if you tick the box below.</span>
        </label>

        <label class="inline">
          <input type="checkbox" name="ask_details" value="1" checked={was("ask_details") === "1" || !draft ? true : undefined} />{" "}
          Ask them to fill in their own details
        </label>
        <p class="muted small">
          They're DMed a form for their character's name, date of birth, phone and address, which goes straight onto
          their file. They can change it later by signing in to the dashboard with Discord, under{" "}
          <strong>Your account</strong>.
        </p>

        <label>
          Track
          <select name="track">
            {TRACKS.map((track) => (
              <option value={track} selected={track === (text(kept, "track") ?? "paid")}>
                {trackLabel(track)}
              </option>
            ))}
          </select>
        </label>

        <label>
          Position
          <select name="position">
            <option value="" selected={!text(kept, "position")}>
              Volunteers: the starting volunteer position
            </option>
            {paid.map((position) => (
              <option value={position} selected={position === text(kept, "position")}>
                {position} (paid)
              </option>
            ))}
            {exempt.map((position) => (
              <option value={position} selected={position === text(kept, "position")}>
                {position} (exempt)
              </option>
            ))}
            {volunteer.map((position) => (
              <option value={position} selected={position === text(kept, "position")}>
                {position} (volunteer)
              </option>
            ))}
          </select>
          <span class="muted">
            Has to match the track: each track has its own positions.
          </span>
        </label>

        <label>
          Standing
          <select name="employment_status">
            {EMPLOYMENT_STATUSES.map((status) => (
              <option
                value={status}
                selected={status === (text(kept, "employment_status") ?? "active")}
              >
                {EMPLOYMENT_STATUS_META[status].emoji}{" "}
                {EMPLOYMENT_STATUS_META[status].label}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      <details>
        <summary>Character details</summary>

        <label>
          Date of birth
          <input type="text" name="dob" autocomplete="off" maxlength={32} value={was("dob")} />
        </label>

        <label>
          Phone
          <input type="text" name="phone" autocomplete="off" maxlength={24} value={was("phone")} />
        </label>

        <label>
          Street
          <input type="text" name="address" autocomplete="off" maxlength={120} value={was("address")} />
        </label>

        <label>
          City
          <input type="text" name="city" autocomplete="off" maxlength={60} value={was("city")} />
        </label>

        <label>
          State
          <input type="text" name="state" autocomplete="off" maxlength={60} value={was("state")} />
        </label>

        <label>
          Bank routing number
          <input type="text" name="routing" autocomplete="off" maxlength={32} value={was("routing")} />
          <span class="muted">Needed before payroll can reach them.</span>
        </label>
      </details>

      <details>
        <summary>(( OOC ))</summary>

        <label>
          GTA:W forum username
          <input type="text" name="ooc_forum" autocomplete="off" maxlength={100} value={was("ooc_forum")} />
        </label>

        <label>
          Discord username
          <input type="text" name="ooc_discord" autocomplete="off" maxlength={100} value={was("ooc_discord")} />
        </label>

        <label>
          Timezone
          <input
            type="text"
            name="ooc_timezone"
            value={was("ooc_timezone")}
            autocomplete="off"
            maxlength={60}
            placeholder="GMT, EST, UTC+2"
          />
        </label>
      </details>

      <label>
        Why the record is being opened by hand
        <input
          type="text"
          name="note"
          value={was("note")}
          autocomplete="off"
          maxlength={200}
          placeholder="Predates the application system"
        />
      </label>

      <p class="muted">
        No roles are granted: this records somebody who was already here. Change their position afterwards if the
        roles need putting right. Nobody is DMed unless you ticked the box above.
      </p>

      <button class="btn" type="submit">
        Open the record
      </button>{" "}
      <a class="btn ghost" href="/personnel">
        Cancel
      </a>
    </form>
  </section>
  );
};
