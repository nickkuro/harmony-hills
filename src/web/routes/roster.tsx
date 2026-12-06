import type { FC } from "hono/jsx";

import { Empty, Initials, When } from "../layout.js";
import { icon } from "../icons.js";
import {
  EMPLOYMENT_STATUS_META,
  LEAVE_KIND_META,
  type ApplicationRow,
  type EmploymentStatus,
  type LeaveKind,
} from "../../types.js";

/**
 * The roster: who is here, and what they are.
 *
 * Not a second copy of the personnel section. That one is a filing cabinet —
 * every record, every standing, filters and a way in to each file. This is the
 * board on the wall: current staff in order of rank, so a question like "who
 * runs the nursery" is answered by looking rather than by searching.
 *
 * Every line is drawn from a real record, so nothing here can drift out of
 * step with the files behind it: a promotion moves somebody up the page and a
 * departure takes them off it, without anybody maintaining a second list.
 *
 * Laid out as a directory rather than a list, because that is how it is used.
 * Somebody opening this page is looking for *one person* or for *who is
 * about*, and both are questions a wall of names answers badly. So: what the
 * numbers are across the top, a way to narrow it under that, and then people
 * as cards, grouped by rank, each carrying the one thing worth knowing beyond
 * their name — whether they are actually around.
 */

export interface RosterMember {
  record: ApplicationRow;
  name: string;
  /**
   * The leave they are on, where they are on one.
   *
   * Resolved by the route rather than looked up here: the card shows how long
   * it has been running, and a component that queried the database once per
   * person would turn a page into a hundred of them.
   */
  leave: { kind: LeaveKind; days: number | null } | null;
}

export interface RosterRank {
  /** The job title, or null for people carrying none. */
  position: string | null;
  members: RosterMember[];
}

/** The counts across the top. Always the whole roster, never the filtered set. */
export interface RosterCounts {
  total: number;
  working: number;
  away: number;
  suspended: number;
  ranks: number;
}

/** Which slice of the roster is on screen. */
export type RosterShow = "all" | "working" | "away" | "suspended";

const SHOW_LABEL: Record<RosterShow, string> = {
  all: "Everyone",
  working: "Working",
  away: "Away",
  suspended: "Suspended",
};

/** People on the volunteer track hold no title, so the rank speaks for them. */
const UNTITLED = "Volunteers";

/**
 * The colour of the dot on somebody's face.
 *
 * Three states rather than nine. The full standing is written underneath in
 * words; the dot is for reading a page of forty people at a glance, and a
 * palette somebody has to learn is no faster than the words it sits next to.
 */
function dot(status: EmploymentStatus): string {
  if (status === "suspended") return "bad";
  if (status === "on_leave" || status === "long_leave") return "off";
  if (status === "reduced" || status === "probation") return "warn";
  return "ok";
}

/**
 * The pill in the corner of a card.
 *
 * Only where there is something to say. Active is the ordinary case and needs
 * no badge; a card that labelled everybody would make the four people worth
 * noticing harder to find rather than easier.
 */
const Standing: FC<{ member: RosterMember }> = ({ member }) => {
  const status = member.record.employmentStatus;
  if (status === "active") return null;

  const meta = EMPLOYMENT_STATUS_META[status];
  const leave = member.leave;

  /*
   * How long it has been running, where we know. "LOA · 12 days" is a fact
   * somebody can act on — it is how you notice the month-long leave that is
   * into its third month — and "On leave" on its own is not.
   */
  const label =
    leave && leave.days !== null
      ? `${LEAVE_KIND_META[leave.kind].label} · ${leave.days} day${leave.days === 1 ? "" : "s"}`
      : leave
        ? LEAVE_KIND_META[leave.kind].label
        : meta.label;

  return <span class={`standing ${dot(status)}`}>{label}</span>;
};

const Person: FC<{ member: RosterMember; canOpenRecords: boolean }> = ({
  member,
  canOpenRecords,
}) => {
  const { record, name } = member;

  return (
    <article class="person">
      <span class={`face ${dot(record.employmentStatus)}`}>
        <Initials name={name} />
      </span>
      <div class="d">
        <div class="n">
          {canOpenRecords ? (
            <a href={`/personnel/${record.id}`}>{name}</a>
          ) : (
            name
          )}
        </div>
        <div class="p">
          {record.currentPosition ?? UNTITLED}
          {record.alsoPosition ? <span class="muted"> · also {record.alsoPosition}</span> : null}
        </div>
        {/* The same date the records page calls "taken on". Left off entirely
            where there isn't one, rather than printed as a dash: "Since —"
            says less than nothing. */}
        {record.submittedAt ? (
          <div class="m">
            Since <When ms={record.submittedAt} dateOnly />
          </div>
        ) : null}
      </div>
      <Standing member={member} />
    </article>
  );
};

/**
 * What a group's header says under its name.
 *
 * A real summary rather than a line of filler. The reference this borrows its
 * shape from says "Personnel assigned to this roster group" against every
 * group on the page, which is a sentence that costs a line and tells nobody
 * anything. What is worth saying here is whether the rank is actually covered.
 */
function coverage(members: RosterMember[]): string {
  const away = members.filter((member) =>
    ["on_leave", "long_leave"].includes(member.record.employmentStatus),
  ).length;
  const suspended = members.filter(
    (member) => member.record.employmentStatus === "suspended",
  ).length;

  const parts: string[] = [];
  const working = members.length - away - suspended;
  parts.push(`${working} available`);
  if (away > 0) parts.push(`${away} away`);
  if (suspended > 0) parts.push(`${suspended} suspended`);
  return parts.join(" · ");
}

/** This page's address with one thing about it changed. */
function href(show: RosterShow, query: string): string {
  const params = new URLSearchParams();
  if (show !== "all") params.set("show", show);
  if (query) params.set("q", query);
  const search = params.toString();
  return search ? `/roster?${search}` : "/roster";
}

export const RosterBoard: FC<{
  organisation: string;
  ranks: RosterRank[];
  counts: RosterCounts;
  /** How many people survived the filter, for the line under the search box. */
  shown: number;
  show: RosterShow;
  query: string;
  /** Whether the reader can open the record behind a name. */
  canOpenRecords: boolean;
}> = ({ organisation, ranks, counts, shown, show, query, canOpenRecords }) => (
  <>
    {/*
      The banner carries the organisation's name rather than the word "Roster",
      which the bar above it already says. What it is for is the sentence
      underneath: this is the live list, not somebody's copy of one.
    */}
    <section class="hero">
      <p class="eyebrow">Personnel directory</p>
      <h1>{organisation}</h1>
      <p>
        Everyone on the books, in order of rank, drawn straight from the
        personnel records — a promotion or a departure shows here the moment it
        is filed.
      </p>
    </section>

    <div class="strip">
      <div>
        <span class="k">On the roster</span>
        <span class="v">
          {counts.total} {counts.total === 1 ? "person" : "people"}
        </span>
      </div>
      <div>
        <span class="k">Working now</span>
        <span class="v">{counts.working} available</span>
      </div>
      <div>
        <span class="k">Away</span>
        <span class="v">
          {counts.away} on leave
        </span>
      </div>
      <div>
        <span class="k">Structure</span>
        <span class="v">
          {counts.ranks} {counts.ranks === 1 ? "rank" : "ranks"}
        </span>
      </div>
    </div>

    {counts.total === 0 ? (
      <Empty>Nobody is on the roster yet.</Empty>
    ) : (
      <>
        <form class="rosterbar" method="get" action="/roster">
          {/* The chip's choice rides along, so searching a name doesn't throw
              you back to everybody. */}
          {show === "all" ? null : (
            <input type="hidden" name="show" value={show} />
          )}
          <input
            type="search"
            name="q"
            value={query}
            maxlength={64}
            autocomplete="off"
            placeholder="Search a name or a job title…"
            aria-label="Search the roster"
          />
          <button class="btn" type="submit">
            Search
          </button>
          <div class="chips">
            {(["all", "working", "away", "suspended"] as RosterShow[]).map(
              (option) => (
                <a
                  href={href(option, query)}
                  aria-current={show === option ? "page" : undefined}
                >
                  {SHOW_LABEL[option]}
                </a>
              ),
            )}
          </div>
          <span class="shown">{shown} shown</span>
        </form>

        {ranks.length === 0 ? (
          <Empty>Nobody matches that.</Empty>
        ) : (
          ranks.map((rank) => (
            <section class="rank">
              <header>
                <span
                  class="ico"
                  dangerouslySetInnerHTML={{ __html: icon("roster") }}
                />
                <span class="t">
                  <span class="n">{rank.position ?? UNTITLED}</span>
                  <span class="s">{coverage(rank.members)}</span>
                </span>
                <span class="badge">
                  {rank.members.length}{" "}
                  {rank.members.length === 1 ? "person" : "people"}
                </span>
              </header>
              <div class="people">
                {rank.members.map((member) => (
                  <Person member={member} canOpenRecords={canOpenRecords} />
                ))}
              </div>
            </section>
          ))
        )}
      </>
    )}
  </>
);
