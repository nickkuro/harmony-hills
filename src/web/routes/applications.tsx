import { ApplicationTabs, ClosureBanner } from "./closures.js";
import type { Closure } from "../../db/closureStore.js";
import {
  AUTHORISED_COMPANY,
  LSPD_RECORD_REQUEST_URL,
  recordRequestSections,
  type PortalField,
} from "../../backgroundCheck.js";
import type { FC } from "hono/jsx";
import type { HandlerChoice } from "../../handlers.js";
import * as store from "../../db/store.js";
import { questionsForTrack } from "../../questions.js";
import { trackLabel } from "../../tracks.js";
import { interviewState } from "../../interviewTimes.js";
import { text, valuesFor, type Draft } from "../drafts.js";
import { calculateAge, parseDate } from "../../dates.js";
import { Empty, Member, Tag, When } from "../layout.js";
import { isSafeHref, renderDiscordMarkdown, type MentionNames } from "../markdown.js";
import {
  APPLICATION_ARCHIVE_DAYS,
  ARCHIVED_APPLICATION_STATUSES,
  STATUS_META,
  STATUSES,
  TRACKS,
  isStatus,
  type ApplicationRow,
  type Status,
  type Track,
} from "../../types.js";
import type { MemberNames } from "../memberNames.js";
import type { ApplicantMessageRow, ApplicantMessageSource } from "../../db/publicStore.js";

/** Where an applicant's reply came from, as the conversation says it. */
const SOURCE_LABEL: Record<ApplicantMessageSource, string> = {
  web: "on the website",
  thread: "in their thread",
  dm: "by DM",
};

/** A Discord attachment's file name, from the end of its address. */
function attachmentName(url: string, index: number): string {
  try {
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
    if (name) return name;
  } catch {
    // Numbered instead.
  }
  return `file ${index + 1}`;
}

/**
 * Applications: the queue, and one application in full.
 *
 * Every answer is shown, matching what the review embed already puts in the
 * staff forum. That includes date of birth, address and phone, so these pages
 * are `no-store` and the route is behind the `applications` feature.
 */

function tone(status: string): "ok" | "warn" | "bad" | undefined {
  if (status === "accepted") return "ok";
  if (status === "denied" || status === "withdrawn") return "bad";
  if (status === "on_hold") return "warn";
  return undefined;
}

/**
 * One row of the queue, with the two answers the list shows resolved.
 *
 * Names and positions live in the answers table rather than on the
 * application, and both the filter and the table want them. Resolved once in
 * the route and handed down, rather than each looked up twice — once to decide
 * whether the row survives the filter and again to draw it.
 */
export interface ApplicationListRow {
  application: ApplicationRow;
  /** Their character's name, or an em dash where they never got that far. */
  name: string;
  position: string | null;
}

/** What the reader has narrowed the list to. Every field is optional. */
export interface ApplicationFilters {
  /** The Archived tab rather than Current. */
  archived: boolean;
  status: Status | null;
  track: Track | null;
  name: string;
  from: string;
  to: string;
}

/** Every application there is, for the chip that clears the status. */
function total(counts: Map<string, number>): number {
  let sum = 0;
  for (const status of STATUSES) sum += counts.get(status) ?? 0;
  return sum;
}

/** Whether anything is narrowing the list beyond the status chips. */
function refined(filters: ApplicationFilters): boolean {
  return Boolean(filters.track || filters.name || filters.from || filters.to);
}

/**
 * The address of this list with one thing about it changed.
 *
 * The chips are links rather than another dropdown, and a link that dropped
 * the name somebody had typed would undo their work every time they looked at
 * a different status. So each one carries the rest of the filter with it.
 */
function href(filters: ApplicationFilters, status: Status | null, archived = filters.archived): string {
  const query = new URLSearchParams();
  if (status) query.set("status", status);
  if (filters.track) query.set("track", filters.track);
  if (filters.name) query.set("name", filters.name);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  const search = query.toString();
  return search ? `${listPath(archived)}?${search}` : listPath(archived);
}

const listPath = (archived: boolean) => (archived ? "/applications/archived" : "/applications");

/**
 * The other tab, keeping what was typed into the filters. The status rides
 * along only where the other tab can have it: there's nothing Pending in the
 * archive.
 */
function tabHref(filters: ApplicationFilters, archived: boolean): string {
  const fits = filters.status && (!archived || ARCHIVED_APPLICATION_STATUSES.includes(filters.status));
  return href(filters, fits ? filters.status : null, archived);
}

/** The line under the heading: what is on the screen, in words. */
function showing(filters: ApplicationFilters, shown: number): string {
  const parts: string[] = [
    filters.status
      ? `${filters.archived ? "Archived · " : ""}${STATUS_META[filters.status].label}`
      : filters.archived
        ? "Archived applications"
        : "All current applications",
  ];
  if (filters.track) parts.push(trackLabel(filters.track));
  if (filters.name) parts.push(`named "${filters.name}"`);
  if (filters.from && filters.to) parts.push(`${filters.from} to ${filters.to}`);
  else if (filters.from) parts.push(`from ${filters.from}`);
  else if (filters.to) parts.push(`up to ${filters.to}`);

  return `${parts.join(" · ")} — ${shown} ${shown === 1 ? "application" : "applications"}`;
}

export const ApplicationList: FC<{
  rows: ApplicationListRow[];
  /** By status, on the tab being shown. */
  counts: Map<string, number>;
  /** How many each tab holds, whatever the filters. */
  tabs: { current: number; archived: number; closures: number };
  filters: ApplicationFilters;
  /** Nicknames for whoever has claimed one, looked up as the page is drawn. */
  members: MemberNames;
  /** Scheduled closures running now, said at the top while they last. */
  closedNow: Closure[];
}> = ({ rows, counts, tabs, filters, members, closedNow }) => (
  <>
    <h1>Applications</h1>
    <p class="sub">
      Showing: <strong>{showing(filters, rows.length)}</strong>
    </p>

    <ApplicationTabs
      on={filters.archived ? "archived" : "current"}
      counts={tabs}
      currentHref={tabHref(filters, false)}
      archivedHref={tabHref(filters, true)}
    />
    <ClosureBanner active={closedNow} />
    {filters.archived ? (
      <p class="muted small">
        Accepted, denied and withdrawn applications move here {APPLICATION_ARCHIVE_DAYS} days after they were marked
        so. Nothing about them changes: anybody accepted is still on the roster.
      </p>
    ) : null}

    {/*
      Chips first, because a status is what somebody is nearly always after and
      one click ought to be the whole of it. The box below is for the rarer
      question — a name, a fortnight in August — and it is a plain GET form, so
      the result is a URL somebody can send to a colleague.
    */}
    <div class="filters">
      <a href={href(filters, null)} aria-current={filters.status ? undefined : "page"}>
        All <span class="n">{total(counts)}</span>
      </a>
      {(filters.archived ? ARCHIVED_APPLICATION_STATUSES : STATUSES).map((status) => (
        <a
          href={href(filters, status)}
          aria-current={filters.status === status ? "page" : undefined}
        >
          {STATUS_META[status].emoji} {STATUS_META[status].label}{" "}
          <span class="n">{counts.get(status) ?? 0}</span>
        </a>
      ))}
    </div>

    <form class="filterbar" method="get" action={listPath(filters.archived)}>
      {/* The chip's choice rides along, so applying a name doesn't throw you
          back to every application ever filed. */}
      {filters.status ? (
        <input type="hidden" name="status" value={filters.status} />
      ) : null}
      <label>
        Applicant name
        <input
          type="search"
          name="name"
          value={filters.name}
          maxlength={64}
          autocomplete="off"
          placeholder="Any name"
        />
      </label>
      <label>
        Track
        <select name="track">
          <option value="">Any track</option>
          {TRACKS.map((track) => (
            <option value={track} selected={filters.track === track ? true : undefined}>
              {trackLabel(track)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Applied from
        <input type="text" name="from" value={filters.from} placeholder="DD/MMM/YYYY" autocomplete="off" />
      </label>
      <label>
        Applied to
        <input type="text" name="to" value={filters.to} placeholder="DD/MMM/YYYY" autocomplete="off" />
      </label>
      <div class="acts">
        <button class="btn" type="submit">
          Apply filters
        </button>
        {filters.status || refined(filters) ? (
          <a class="btn ghost" href={listPath(filters.archived)}>
            Clear
          </a>
        ) : null}
      </div>
    </form>

    {rows.length === 0 ? (
      <Empty>
        {refined(filters) || filters.status
          ? "Nothing matches that."
          : filters.archived
            ? "Nothing archived yet."
            : "Nothing here."}
      </Empty>
    ) : (
      <div class="scroll">
        <table class="queue">
          <thead>
            <tr>
              <th>#</th>
              <th>Applicant</th>
              <th>Received</th>
              <th>Position</th>
              <th>Status</th>
              <th>Handler</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ application, name, position }) => (
              <tr>
                <td class="mono">
                  <a href={`/applications/${application.id}`}>
                    #{application.sequence}
                  </a>
                </td>
                <td>
                  <strong>{name}</strong>
                </td>
                <td>
                  <When ms={application.submittedAt} dateOnly />
                </td>
                {/* Two lines, as the reference has it: the job under the job's
                    own heading, and the track it sits on underneath, which is
                    the thing that decides who reviews it. */}
                <td>
                  {position ?? <span class="muted">—</span>}
                  <div class="tiny muted">
                    {trackLabel(application.track)}
                    {application.source === "web" ? " · 🌐 via website" : ""}
                  </div>
                </td>
                <td>
                  <Tag tone={tone(application.status)}>
                    {STATUS_META[application.status].emoji}{" "}
                    {STATUS_META[application.status].label}
                  </Tag>
                </td>
                <td>
                  <Member id={application.claimedBy} names={members} none="unclaimed" />
                </td>
                <td class="act">
                  <a class="btn small" href={`/applications/${application.id}`}>
                    Open
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
);

/**
 * The management panel.
 *
 * Every form posts and redirects, so a refresh can't replay an action. The
 * CSRF token is per session, and a status change carries a single-use action
 * token on top — accepting somebody twice would grant roles twice and DM them
 * twice, which Discord's interaction model simply cannot do.
 */
/** How somebody reads in the handler list: their name, their job, their GTA:W account. */
export function handlerLabel(choice: HandlerChoice, members: MemberNames): string {
  const name = choice.name ?? members.get(choice.userId) ?? "Server owner";
  const job = choice.position ? ` — ${choice.position}` : "";
  const gtaw = choice.gtaw ? ` · GTA:W ${choice.gtaw.username} (#${choice.gtaw.gtawId})` : "";
  return `${name}${job}${gtaw}`;
}

const HandlerPicker: FC<{ handlers: HandlerChoice[]; current: string; members: MemberNames }> = ({
  handlers,
  current,
  members,
}) => {
  // Somebody who has since lost access keeps their line, so the form shows
  // who has it now rather than quietly reading as somebody else.
  const stray = current && !handlers.some((choice) => choice.userId === current) ? current : null;
  return (
    <select name="handler">
      <option value="" selected={!current}>
        Nobody
      </option>
      {handlers.map((choice) => (
        <option value={choice.userId} selected={choice.userId === current}>
          {handlerLabel(choice, members)}
        </option>
      ))}
      {stray ? (
        <option value={stray} selected>
          {members.get(stray) ?? stray} (can no longer work on applications)
        </option>
      ) : null}
    </select>
  );
};

export const ManageApplication: FC<{
  application: ApplicationRow;
  viewerId: string;
  csrf: string;
  statusToken: string;
  cannedTags: string[];
  /** The viewer's own character name, for the background check signature. */
  signingName: string;
  /** Guild-wide consent link, used when this application has none of its own. */
  defaultConsentUrl: string | null;
  /** Whether the viewer sits on the board, who alone may delete a record. */
  canDelete: boolean;
  /** Nicknames, so the interviewer reads as a name rather than a number. */
  members: MemberNames;
  /** Whether the viewer may put somebody else's name on this one. */
  canAssign: boolean;
  /** Whether the viewer may accept and deny. */
  canDecide?: boolean;
  /** Who it can be handed to: everybody whose position opens Applications. */
  handlers?: HandlerChoice[];
  /** What was typed last time, when the last time was a refusal. */
  draft?: Draft | null;
}> = ({
  application,
  viewerId,
  csrf,
  statusToken,
  cannedTags,
  signingName,
  defaultConsentUrl,
  canDelete,
  members,
  canAssign,
  handlers = [],
  canDecide = true,
  draft,
}) => {
  /*
   * A refused form comes back holding what was typed, and opens itself so the
   * words are in front of the answer about them. `held` is the form that
   * failed, if any: everything else on the page renders as it always does.
   */
  const at = (name: string) => `/applications/${application.id}/${name}`;
  const held = (name: string, field: string) =>
    text(valuesFor(draft, at(name)), field);
  const failed = (name: string) => (draft?.form === at(name) ? true : undefined);
  const claimedByYou = application.claimedBy === viewerId;
  const claimedBySomeoneElse =
    application.claimedBy !== null && !claimedByYou;

  return (
    <section class="manage">
      <h2>Manage</h2>

      <div class="actions">
        <form method="post" action={`/applications/${application.id}/claim`}>
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="claiming" value={claimedByYou ? "0" : "1"} />
          <button
            class="btn ghost"
            type="submit"
            disabled={claimedBySomeoneElse ? true : undefined}
          >
            {claimedByYou
              ? "Release"
              : claimedBySomeoneElse
                ? "Claimed by someone else"
                : "Claim"}
          </button>
        </form>

        <form method="post" action={`/applications/${application.id}/status`}>
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={statusToken} />
          <select name="status" aria-label="New status">
            {/* Hold and Deny each need a reason, so each has its own form below. */}
            {STATUSES.filter(
              (status) =>
                status !== application.status &&
                status !== "on_hold" &&
                status !== "denied" &&
                (canDecide || status !== "accepted"),
            ).map((status) => (
              <option value={status}>
                {STATUS_META[status].emoji} {STATUS_META[status].label}
              </option>
            ))}
          </select>
          <button class="btn" type="submit">
            Set status
          </button>
        </form>
      </div>

      {/*
        Management only, and separate from Claim beside it. Claiming is how the
        people doing the work divide it up between them; this is somebody above
        them handing it out, which is a different act and should not look like
        the same button.
      */}
      {canAssign ? (
        <details open={failed("handler")}>
          <summary>Who's handling it</summary>
          <form method="post" action={at("handler")}>
            <input type="hidden" name="_csrf" value={csrf} />
            <label>
              Handler
              <HandlerPicker
                handlers={handlers}
                current={held("handler", "handler") ?? application.claimedBy ?? ""}
                members={members}
              />
              <span class="muted">
                Everybody whose position lets them work on applications, by name. Pick
                Nobody to take everybody off it. Whoever gains it and whoever
                loses it are both told.
              </span>
            </label>
            <button class="btn" type="submit">
              Set the handler
            </button>
          </form>
        </details>
      ) : null}

      {/*
        First of the collapsed forms, and the only one that puts something in
        two people's diaries. An application sitting at Interview with no time
        against it is the commonest way one dies quietly, so the control for
        fixing that comes before the letters.
      */}
      {/*
        Open when there is nothing arranged, and open again when the applicant
        has asked to move it — that request is the one thing on this page
        somebody has to act on, and behind a collapsed summary it would sit
        there for a week.
      */}
      <details
        open={
          failed("interview") ||
          !application.interviewAt ||
          application.interviewMoveNote
            ? true
            : undefined
        }
      >
        <summary>
          {application.interviewMoveNote
            ? "⚠️ They've asked to move the interview"
            : application.interviewAt
              ? "Move or cancel the interview"
              : "Arrange an interview"}
        </summary>

        {application.interviewAt ? (
          <>
            <p class="muted">
              Currently <strong><When ms={application.interviewAt} /></strong>
              {application.interviewWith ? (
                <>
                  {" "}
                  with <Member id={application.interviewWith} names={members} />
                </>
              ) : null}
              {application.interviewLocation ? <> · {application.interviewLocation}</> : null}
              {" · "}
              {interviewState(application)}. Setting a new time tells both of
              them again, and asks the applicant to confirm afresh.
            </p>
            {application.interviewMoveNote ? (
              <div class="notice">
                <strong>They've asked to move it.</strong>{" "}
                {application.interviewMoveNote}
              </div>
            ) : null}
          </>
        ) : null}

        <form method="post" action={at("interview")}>
          <input type="hidden" name="_csrf" value={csrf} />
          <label>
            When — UTC
            <input
              type="text"
              name="when"
              required
              autocomplete="off"
              value={held("interview", "when") ?? ""}
              placeholder="12/SEP/2026 18:00, 19:00, or in 2d"
            />
          </label>
          <label>
            Who's holding it
            <input
              type="text"
              name="with"
              autocomplete="off"
              value={
                held("interview", "with") ??
                application.interviewWith ??
                application.claimedBy ??
                viewerId
              }
              placeholder="A Discord user ID"
            />
            {/* A box rather than a picker: the gateway cache this page can
                reach holds channels and roles, not every member of the server,
                and a dropdown missing half the staff is worse than a field. */}
            <span class="muted">
              A Discord ID — yours is filled in. Whoever this is gets the
              reminders.
            </span>
          </label>
          <label>
            Where
            <input
              type="text"
              name="location"
              autocomplete="off"
              maxlength={120}
              value={held("interview", "location") ?? application.interviewLocation ?? ""}
              placeholder="The office on Little Bighorn, or a voice channel"
            />
          </label>
          <label>
            Anything they should know
            <textarea
              name="note"
              rows={3}
              maxlength={900}
              autocomplete="off"
              placeholder="Bring nothing. It's a chat, not a test."
            >
              {held("interview", "note") ?? application.interviewNote ?? ""}
            </textarea>
          </label>
          <p class="muted">
            Both of you are reminded beforehand, by DM. The applicant is also
            told in their own thread, in case their DMs are shut.
          </p>
          <button class="btn" type="submit">
            {application.interviewAt ? "Move it" : "Set the interview"}
          </button>
        </form>

        {application.interviewAt ? (
          <form
            method="post"
            action={`/applications/${application.id}/interview/clear`}
          >
            <input type="hidden" name="_csrf" value={csrf} />
            <button class="btn ghost" type="submit">
              Call it off
            </button>
            <span class="muted tiny">
              Both of them are told. The application stays where it is.
            </span>
          </form>
        ) : null}
      </details>

      <details open={failed("reply")}>
        <summary>Reply to the applicant</summary>
        <form method="post" action={at("reply")}>
          <input type="hidden" name="_csrf" value={csrf} />
          <textarea
            name="body"
            rows={8}
            maxlength={1800}
            required
            autocomplete="off"
            placeholder={`Sent to their thread and by DM. Templates: ${cannedTags.join(" ")}`}
          >
            {held("reply", "body") ?? ""}
          </textarea>
          {canDecide ? null : (
            <p class="muted small">
              <span class="mono">[accepted]</span> and <span class="mono">[denied]</span> need
              Accept and deny, which your position doesn't open.
            </p>
          )}
          <label>
            Reason, if you use <span class="mono">[denied]</span>
            <textarea name="reason" rows={2} maxlength={1000} autocomplete="off" placeholder="The letter gives them this.">
              {held("reply", "reason") ?? ""}
            </textarea>
          </label>
          <p class="muted">
            A template that carries a decision moves the application too, and no
            separate status message is sent on top of your letter.
          </p>
          <button class="btn" type="submit">
            Send reply
          </button>
        </form>
      </details>

      <details open={failed("hold")}>
        <summary>Put on hold</summary>
        <form method="post" action={at("hold")}>
          <input type="hidden" name="_csrf" value={csrf} />
          <textarea
            name="reason"
            rows={5}
            maxlength={1000}
            required
            autocomplete="off"
            placeholder={"One reason per line, e.g.\nDate of birth doesn't match your forum age\nAddress is missing a street name"}
          >
            {held("hold", "reason") ?? ""}
          </textarea>
          <p class="muted">
            They're sent a letter setting these out as a list, plus a button to
            correct their own answers.
          </p>
          <button class="btn" type="submit">
            Hold
          </button>
        </form>
      </details>

      {application.status === "denied" || !canDecide ? null : (
        <details open={failed("status") && held("status", "status") === "denied" ? true : undefined}>
          <summary>Deny</summary>
          <form method="post" action={at("status")}>
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="_action" value={statusToken} />
            <input type="hidden" name="status" value="denied" />
            <label>
              Why
              <textarea
                name="reason"
                rows={4}
                maxlength={1000}
                required
                autocomplete="off"
                placeholder="Not enough availability for the shifts we need covering"
              >
                {held("status", "reason") ?? ""}
              </textarea>
            </label>
            <p class="muted">
              They're told this with the decision, in their thread and by DM, and it stays on the history. To send
              your own letter instead, reply with <span class="mono">[denied]</span>.
            </p>
            <button class="btn danger" type="submit">
              Deny
            </button>
          </form>
        </details>
      )}

      <details open={failed("background-check")}>
        <summary>Generate background check</summary>
        <form method="post" action={at("background-check")}>
          <input type="hidden" name="_csrf" value={csrf} />
          <label>
            Consent link{AUTHORISED_COMPANY ? <span class="muted"> (optional)</span> : null}
            <input
              type="url"
              name="consent_url"
              required={AUTHORISED_COMPANY ? undefined : true}
              autocomplete="off"
              value={
                held("background-check", "consent_url") ??
                application.consentUrl ??
                defaultConsentUrl ??
                ""
              }
              placeholder="https://…"
            />
          </label>
          <label>
            Your name
            <input
              type="text"
              name="signed_by"
              required
              autocomplete="off"
              value={held("background-check", "signed_by") ?? signingName}
              maxlength={96}
            />
          </label>
          <p class="muted tiny">
            The request is for the <strong>LSPD</strong>: you'll fill it in on their{" "}
            <a href={LSPD_RECORD_REQUEST_URL} target="_blank" rel="noopener noreferrer">
              Community Portal
            </a>
            , signed in as yourself. This sets out every field it asks for, in its order, ready to copy.
          </p>
          <p class="muted tiny">
            This is <strong>your</strong> name, as the employee filing the
            request: the portal asks who is filing it and has them sign. The
            applicant's own signature is on the consent record the link points at.
          </p>
          <button class="btn" type="submit">
            Generate
          </button>
        </form>
      </details>

      {/*
        Last, on its own, and a link rather than a button.
        Everything above this line changes an application; this one ends it,
        and it should not sit in the same row as Claim where a slipped click
        can find it. The page it leads to is where the asking happens.
      */}
      {canDelete ? (
        <p class="danger-zone">
          <a class="btn ghost" href={`/applications/${application.id}/delete`}>
            Delete this application
          </a>
          <span class="muted tiny">
            For test applications. The board only, and there's no undo.
          </span>
        </p>
      ) : null}
    </section>
  );
};

/**
 * The page that asks before deleting one.
 *
 * A page rather than a dialogue, because there is no scripting here and a
 * button that deletes on the second click is a button that deletes on a double
 * click. It exists to answer one question properly — what exactly goes — and
 * everything on it is there to make the answer hard to misread.
 */
export const DeleteApplication: FC<{
  application: ApplicationRow;
  name: string;
  trail: store.ApplicationTrail;
  /** Whether this record is currently on the roster. */
  onRoster: boolean;
  csrf: string;
  token: string;
}> = ({ application, name, trail, onRoster, csrf, token }) => {
  const goes: string[] = [];
  const count = (n: number, one: string, many: string) => {
    if (n > 0) goes.push(`${n} ${n === 1 ? one : many}`);
  };
  count(trail.answers, "answer", "answers");
  count(trail.replies, "reply sent to them", "replies sent to them");
  count(trail.history, "status change", "status changes");
  count(trail.events, "entry in their record", "entries in their record");
  count(trail.leaves, "leave request", "leave requests");
  count(trail.discipline, "warning", "warnings");

  return (
    <>
      <h1>
        Delete application #{application.sequence} — {name}
      </h1>
      <p class="sub">
        <Tag tone={tone(application.status)}>
          {STATUS_META[application.status].emoji}{" "}
          {STATUS_META[application.status].label}
        </Tag>{" "}
        · {trackLabel(application.track)}
        {application.submittedAt ? (
          <>
            {" "}
            · submitted <When ms={application.submittedAt} />
            {application.source === "web" ? " on the website" : ""}
          </>
        ) : (
          // Never finished. Worth saying on this page of all of them: an
          // application nobody ever submitted is the likeliest thing here to
          // be safe to delete.
          <> · never submitted</>
        )}
      </p>

      {trail.payments > 0 ? (
        <>
          <div class="notice bad">
            <strong>This one can't be deleted.</strong> There{" "}
            {trail.payments === 1 ? "is" : "are"} {trail.payments} payment{" "}
            {trail.payments === 1 ? "line" : "lines"} against this record.
            Deleting it would leave a payroll run pointing at somebody who
            isn't there, and the books have to add up. Retire the record on the
            personnel page instead — it comes off the roster and keeps its
            history.
          </div>
          <p class="spaced">
            <a class="btn ghost" href={`/applications/${application.id}`}>
              Back to the application
            </a>
          </p>
        </>
      ) : (
        <>
          {onRoster ? (
            <div class="notice bad">
              <strong>This person is on the roster.</strong> Deleting the
              application deletes their personnel file with it — they come off
              the roster, out of the payroll list, and their history goes.
              Unless this is test data, you almost certainly want to retire
              them on the personnel page instead.
            </div>
          ) : null}

          <h2>What goes</h2>
          <ul class="choices">
            <li>The application itself, and every answer on it.</li>
            {goes.length > 0 ? <li>{goes.join(", ")}.</li> : null}
            <li>
              Their place on the roster and in the payroll list, if they had
              one.
            </li>
          </ul>

          <h2>What stays</h2>
          <ul class="choices">
            <li>
              The log entry recording that you deleted it, with your name on
              it.
            </li>
            <li>
              Anything filed against their Discord account rather than this
              record — shift attendance, incidents they reported.
            </li>
          </ul>

          {/*
            Plain checkboxes rather than the pill chips the rest of the
            dashboard uses. Those hide the real input to draw themselves, and a
            hidden input carrying `required` is one a browser refuses to submit
            and cannot show a message against — which on this page would look
            like a delete button that does nothing.
          */}
          <form
            class="confirm"
            method="post"
            action={`/applications/${application.id}/delete`}
          >
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="_action" value={token} />

            <label>
              <input type="checkbox" name="threads" value="1" checked />
              <span>
                Delete the Discord threads too — the staff thread, their own
                thread, and the personnel thread.
              </span>
            </label>
            <label>
              <input type="checkbox" name="understood" value="1" required />
              <span>I understand this is permanent and there is no undo.</span>
            </label>

            <p class="spaced">
              <button class="btn danger" type="submit">
                Delete it
              </button>{" "}
              <a class="btn ghost" href={`/applications/${application.id}`}>
                Cancel
              </a>
            </p>
          </form>
        </>
      )}
    </>
  );
};

/**
 * One field of the LSPD request, as the portal asks for it.
 *
 * A value to type sits in a box of its own with a Copy button beside it. The
 * button is rendered hidden and only shown by the script, so nobody without
 * it sees a button that does nothing; the box selects whole on a click, which
 * is the same thing done by hand. A choice is named instead, since there is
 * nothing to paste into a list.
 */
const PortalFieldRow: FC<{ field: PortalField }> = ({ field }) => (
  <>
    <dt class={field.input === "tick" ? "wide" : undefined}>{field.label}</dt>
    <dd class={field.input === "tick" ? "wide" : undefined}>
      <div class="entry">
        {field.input === "tick" ? (
          <strong>{field.value}</strong>
        ) : field.input === "blank" ? (
          <span class="muted">Leave blank</span>
        ) : !field.value ? (
          <span class="muted">—</span>
        ) : field.input === "choice" ? (
          <>
            <strong>{field.value}</strong>
            <span class="muted tiny">pick this one</span>
          </>
        ) : (
          <>
            <span class="value" data-copy-value>
              {field.value}
            </span>
            <button
              type="button"
              class="btn ghost small"
              data-copy
              hidden
              aria-label={`Copy ${field.label}`}
            >
              Copy
            </button>
          </>
        )}
      </div>
      {field.note && field.input !== "blank" ? (
        <div class={field.flagged ? "note tiny tone-warn" : "note tiny muted"}>{field.note}</div>
      ) : null}
    </dd>
  </>
);

/**
 * The LSPD criminal history request, field by field.
 *
 * Laid out the way the portal is: its sections, its labels, its order, so it
 * can be filled in from the top down without hunting for anything.
 */
export const BackgroundCheckOutput: FC<{
  application: ApplicationRow;
  fields: PortalField[];
}> = ({ application, fields }) => (
  <>
    <h1>Criminal history request — Application #{application.sequence}</h1>
    <div class="callout warn">
      <strong>This goes to the LSPD.</strong> Open their{" "}
      <a href={LSPD_RECORD_REQUEST_URL} target="_blank" rel="noopener noreferrer">
        Criminal History Record Request
      </a>{" "}
      on the Community Portal, signed in as yourself, and fill it in from the list below: it's in the
      portal's own order, under its own labels. Nothing has been sent anywhere on your behalf.
    </div>

    <p>
      <a class="btn" href={LSPD_RECORD_REQUEST_URL} target="_blank" rel="noopener noreferrer">
        Open the portal form
      </a>
    </p>

    <div class="portal-request">
      {recordRequestSections(fields).map((section) => (
        <>
          <h2>{section.title}</h2>
          <dl class="record">
            {section.fields.map((field) => (
              <PortalFieldRow field={field} />
            ))}
          </dl>
        </>
      ))}
    </div>

    <p class="spaced">
      <a class="btn ghost" href={`/applications/${application.id}`}>
        Back to the application
      </a>
    </p>
  </>
);

export const ApplicationDetail: FC<{
  application: ApplicationRow;
  answers: Map<string, string>;
  history: ReturnType<typeof store.getStatusHistory>;
  replies: ReturnType<typeof store.getReplies>;
  /** What the applicant wrote back, from the website, their thread or a DM. */
  applicantMessages: ApplicantMessageRow[];
  /** Cached display names, so a mention reads as a name rather than an id. */
  names: MentionNames;
  /** Nicknames for the people this page names, looked up as it is drawn. */
  members: MemberNames;
  /** The management panel, when the viewer may act. */
  manage?: unknown;
  /** The filed interviews, which are their own section. */
  recordings?: unknown;
  /** Said first, where they're on the blacklist or the OOC ban list. */
  warning?: unknown;
}> = ({
  application,
  answers,
  history,
  replies,
  applicantMessages,
  names,
  members,
  manage,
  recordings,
  warning,
}) => {
  const questions = questionsForTrack(application.track);
  const dob = answers.get("dob");
  const parsedDob = dob ? parseDate(dob) : null;
  const applicantName =
    [answers.get("first_name"), answers.get("surname")].filter(Boolean).join(" ") ||
    names.users?.get(application.userId) ||
    "The applicant";
  const conversation: (
    | { kind: "staff"; at: number; reply: (typeof replies)[number] }
    | { kind: "applicant"; at: number; message: ApplicantMessageRow }
  )[] = [
    ...replies.map((reply) => ({ kind: "staff" as const, at: reply.createdAt, reply })),
    ...applicantMessages.map((message) => ({ kind: "applicant" as const, at: message.createdAt, message })),
  ].sort((one, two) => one.at - two.at);

  return (
    <>
      <h1>
        Application #{application.sequence} —{" "}
        {[answers.get("first_name"), answers.get("surname")]
          .filter(Boolean)
          .join(" ") || "Unnamed"}
      </h1>
      <p class="sub">
        <Tag tone={tone(application.status)}>
          {STATUS_META[application.status].emoji}{" "}
          {STATUS_META[application.status].label}
        </Tag>{" "}
        · {trackLabel(application.track)} · submitted{" "}
        <When ms={application.submittedAt} />
        {application.staffThreadId ? (
          <>
            {" "}
            ·{" "}
            <a
              href={`https://discord.com/channels/${application.guildId}/${application.staffThreadId}`}
            >
              Open in Discord
            </a>
          </>
        ) : null}
      </p>

      {warning as never}
      {manage as never}

      <h2>Answers</h2>
      <dl class="record">
        {questions.map((question) => {
          const value = answers.get(question.id)?.trim();
          const isOoc = question.id.startsWith("ooc_") || question.id === "felony";
          return (
            <>
              <dt>{question.label}</dt>
              <dd class={isOoc ? "ooc" : undefined}>
                {value ? (
                  question.id === "dob" && parsedDob ? (
                    <>
                      {value}{" "}
                      <span class="muted">(age {calculateAge(parsedDob)})</span>
                    </>
                  ) : (
                    value
                  )
                ) : (
                  <span class="muted">—</span>
                )}
              </dd>
            </>
          );
        })}
      </dl>

      <h2>Record</h2>
      <dl class="record">
        <dt>Applicant</dt>
        <dd>
          <Member id={application.userId} names={members} />
          {/* The number as well as the name, here alone: this is the record of
              who applied, and pasting it into Discord's search is a thing
              somebody actually does from this page. */}
          <div class="id mono">{application.userId}</div>
        </dd>
        {/* Above "claimed by", because a time somebody has to turn up to
            outranks a note about who is handling the paperwork. */}
        <dt>Interview</dt>
        <dd>
          {application.interviewAt ? (
            <>
              <When ms={application.interviewAt} />
              {application.interviewWith ? (
                <>
                  {" "}
                  with <Member id={application.interviewWith} names={members} />
                </>
              ) : null}
              {" · "}
              <span
                class={
                  application.interviewMoveNote
                    ? "tone-warn"
                    : application.interviewConfirmedAt
                      ? "tone-ok"
                      : "muted"
                }
              >
                {interviewState(application)}
              </span>
              {application.interviewMoveNote ? (
                <div class="tiny">"{application.interviewMoveNote}"</div>
              ) : null}
              {application.interviewLocation ? (
                <div class="tiny muted">{application.interviewLocation}</div>
              ) : null}
              {application.interviewNote ? (
                <div class="tiny muted">{application.interviewNote}</div>
              ) : null}
            </>
          ) : (
            <span class="muted">none arranged</span>
          )}
        </dd>
        <dt>Claimed by</dt>
        <dd>
          {application.claimedBy ? (
            <Member id={application.claimedBy} names={members} />
          ) : (
            <span class="muted">nobody</span>
          )}
        </dd>
        <dt>Routing number</dt>
        <dd class="mono">
          {application.routingNumber ?? <span class="muted">not supplied</span>}
        </dd>
        <dt>Consent record</dt>
        <dd>
          {/*
            Checked even though the only thing that writes this column is the
            bot's own upload. It is one refactor away from being somewhere a
            person can type, and a link that runs script on a page carrying
            dates of birth, addresses and routing numbers is not a mistake
            worth leaving room for.
          */}
          {application.consentUrl && isSafeHref(application.consentUrl) ? (
            <a href={application.consentUrl} rel="noreferrer">
              signed image
            </a>
          ) : application.consentUrl ? (
            <span class="muted">hosted somewhere that isn't a web link</span>
          ) : (
            <span class="muted">not hosted</span>
          )}
        </dd>
      </dl>

      {recordings as never}

      <h2>Status history</h2>
      {history.length === 0 ? (
        <Empty>No changes recorded.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Change</th>
                <th>By</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {history.map((entry) => (
                <tr>
                  <td>
                    <When ms={entry.createdAt} />
                  </td>
                  <td>
                    {entry.fromStatus && isStatus(entry.fromStatus)
                      ? STATUS_META[entry.fromStatus].label
                      : "—"}{" "}
                    →{" "}
                    <strong>
                      {isStatus(entry.toStatus)
                        ? STATUS_META[entry.toStatus].label
                        : entry.toStatus}
                    </strong>
                  </td>
                  <td>
                    <Member id={entry.actorId} names={members} />
                  </td>
                  <td>{entry.note ?? <span class="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/*
        Both sides, in the order they were said: what Human Resources sent,
        and what the applicant wrote back from the website, their thread or a
        DM. Reading only one half of a conversation is how somebody ends up
        asking a question that was answered yesterday.
      */}
      <h2>Conversation</h2>
      {conversation.length === 0 ? (
        <Empty>Nothing said either way yet.</Empty>
      ) : (
        conversation.map((entry) =>
          entry.kind === "staff" ? (
            <article class="message">
              <header>
                <strong class="mono">{names.users?.get(entry.reply.actorId) ?? entry.reply.actorId}</strong>
                <span class="muted">
                  {" "}
                  · to them · <When ms={entry.reply.createdAt} /> ·{" "}
                  {entry.reply.deliveredToThread && entry.reply.deliveredToDm
                    ? "thread and DM"
                    : entry.reply.deliveredToThread
                      ? "thread only"
                      : entry.reply.deliveredToDm
                        ? "DM only"
                        : "not delivered"}
                </span>
              </header>
              {/* Rendered rather than printed: the canned letters use headings,
                  bold and bullets, and raw asterisks make a carefully written
                  letter look like a config file. Escaped inside the renderer. */}
              <div
                class="body"
                dangerouslySetInnerHTML={{
                  __html: renderDiscordMarkdown(entry.reply.body, names),
                }}
              />
            </article>
          ) : (
            <article class="message from-applicant">
              <header>
                <strong>{applicantName}</strong>
                <span class="muted">
                  {" "}
                  · <When ms={entry.message.createdAt} /> · {SOURCE_LABEL[entry.message.source]}
                  {entry.message.editedAt ? " · edited" : ""}
                  {entry.message.jumpUrl && isSafeHref(entry.message.jumpUrl) ? (
                    <>
                      {" · "}
                      <a href={entry.message.jumpUrl}>see it in Discord</a>
                    </>
                  ) : null}
                </span>
              </header>
              {entry.message.body ? (
                <div
                  class="body"
                  dangerouslySetInnerHTML={{
                    __html: renderDiscordMarkdown(entry.message.body, names),
                  }}
                />
              ) : (
                <p class="muted">(no words)</p>
              )}
              {entry.message.attachments.length > 0 ? (
                <p class="tiny muted attachments">
                  Attached:{" "}
                  {entry.message.attachments.map((url, i) =>
                    isSafeHref(url) ? (
                      <>
                        {i > 0 ? " · " : ""}
                        <a href={url} rel="noreferrer" target="_blank">
                          {attachmentName(url, i)}
                        </a>
                      </>
                    ) : null,
                  )}{" "}
                  (Discord's links to these stop working after a while)
                </p>
              ) : null}
            </article>
          ),
        )
      )}
    </>
  );
};
