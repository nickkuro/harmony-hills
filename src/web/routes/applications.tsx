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
import { icon, type IconName } from "../icons.js";
import type { CaseNote } from "../../db/caseNoteStore.js";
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

/** What every one of the recruitment actions needs to draw itself. */
export interface ManageProps {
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
}

/*
 * A refused form comes back holding what was typed, and opens itself so the
 * words are in front of the answer about them. `held` is what was typed into
 * the form that failed, if any: everything else renders as it always does.
 */
function formsOf({ application, draft }: ManageProps) {
  const at = (name: string) => `/applications/${application.id}/${name}`;
  return {
    at,
    held: (name: string, field: string) => text(valuesFor(draft, at(name)), field),
    failed: (name: string) => (draft?.form === at(name) ? true : undefined),
  };
}

/** A fold inside a panel: a heading with a chevron, open or shut. */
const Sub: FC<{ title: string; icon?: string; open?: boolean; id?: string; children?: unknown }> = ({ title, icon, open, id, children }) => (
  <details class="subpanel" open={open ? true : undefined} id={id}>
    <summary>
      {icon ? <span class="sub-ico" aria-hidden="true">{icon}</span> : null}
      <span>{title}</span>
    </summary>
    <div class="subpanel-body">{children as never}</div>
  </details>
);

/** Status: move it along, hold it with reasons, or deny it with one. */
const StatusActions: FC<{ props: ManageProps }> = ({ props }) => {
  const { application, csrf, statusToken, canDecide = true } = props;
  const { at, held, failed } = formsOf(props);
  return (
    <Sub title="Status & employee record" icon="✔" open>
      <p class="side-label">Status now</p>
      <p>
        <Tag tone={tone(application.status)}>
          {STATUS_META[application.status].emoji} {STATUS_META[application.status].label}
        </Tag>
      </p>
      <form method="post" action={`/applications/${application.id}/status`} class="joined">
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={statusToken} />
        <label class="side-label" for={`status-${application.id}`}>
          Update status
        </label>
        <div class="joined-row">
          <select name="status" id={`status-${application.id}`} aria-label="New status">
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
            Save
          </button>
        </div>
      </form>

      <details class="mini" open={failed("hold")}>
        <summary>Put on hold</summary>
        <form method="post" action={at("hold")}>
          <input type="hidden" name="_csrf" value={csrf} />
          <textarea
            name="reason"
            rows={4}
            maxlength={1000}
            required
            autocomplete="off"
            placeholder={"One reason per line, e.g.\nDate of birth doesn't match your forum age\nAddress is missing a street name"}
          >
            {held("hold", "reason") ?? ""}
          </textarea>
          <p class="muted tiny">
            They're sent a letter setting these out as a list, plus a button to correct their own answers.
          </p>
          <button class="btn" type="submit">
            Hold
          </button>
        </form>
      </details>

      {application.status === "denied" || !canDecide ? null : (
        <details class="mini" open={failed("status") && held("status", "status") === "denied" ? true : undefined}>
          <summary>Deny</summary>
          <form method="post" action={at("status")}>
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="_action" value={statusToken} />
            <input type="hidden" name="status" value="denied" />
            <label>
              Why
              <textarea
                name="reason"
                rows={3}
                maxlength={1000}
                required
                autocomplete="off"
                placeholder="Not enough availability for the shifts we need covering"
              >
                {held("status", "reason") ?? ""}
              </textarea>
            </label>
            <p class="muted tiny">
              They're told this with the decision, in their thread and by DM, and it stays on the history. To send your
              own letter instead, reply with <span class="mono">[denied]</span>.
            </p>
            <button class="btn danger" type="submit">
              Deny
            </button>
          </form>
        </details>
      )}

      <p class="side-label">Employee record</p>
      {application.status === "accepted" ? (
        <p>
          <a class="btn ghost small block" href={`/personnel/${application.id}`}>
            Open their personnel file
          </a>
        </p>
      ) : (
        <p class="side-note">Made when they're accepted: setting Accepted puts them on the books.</p>
      )}
    </Sub>
  );
};

/** Who's handling it: claim it yourself, or (management) hand it to somebody. */
const HandlerActions: FC<{ props: ManageProps }> = ({ props }) => {
  const { application, viewerId, csrf, members, canAssign, handlers = [] } = props;
  const { at, held, failed } = formsOf(props);
  const claimedByYou = application.claimedBy === viewerId;
  const claimedBySomeoneElse = application.claimedBy !== null && !claimedByYou;
  return (
    <Sub title="Handler assignment" icon="👤" open>
      <p class="side-label">Current handler</p>
      <p class="side-value">
        {application.claimedBy ? <Member id={application.claimedBy} names={members} /> : <span class="muted">Nobody yet</span>}
      </p>
      <form method="post" action={`/applications/${application.id}/claim`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="claiming" value={claimedByYou ? "0" : "1"} />
        <button class="btn ghost block" type="submit" disabled={claimedBySomeoneElse ? true : undefined}>
          {claimedByYou ? "Release it" : claimedBySomeoneElse ? "Claimed by someone else" : "Claim it"}
        </button>
      </form>
      {/*
        Management only, and separate from Claim. Claiming is how the people
        doing the work divide it up between them; this is somebody above them
        handing it out, which is a different act.
      */}
      {canAssign ? (
        <form method="post" action={at("handler")} class="joined">
          <input type="hidden" name="_csrf" value={csrf} />
          <label class="side-label" for={`handler-${application.id}`}>
            Hand it to
          </label>
          <div class="joined-row" id={`handler-${application.id}`}>
            <HandlerPicker handlers={handlers} current={held("handler", "handler") ?? application.claimedBy ?? ""} members={members} />
            <button class="btn" type="submit">
              Save
            </button>
          </div>
          <p class={failed("handler") ? "side-note tone-warn" : "side-note"}>
            Pick Nobody to take everybody off it. Whoever gains it and whoever loses it are both told.
          </p>
        </form>
      ) : null}
    </Sub>
  );
};

/** The interview: arrange it, move it, or call it off. */
const InterviewActions: FC<{ props: ManageProps }> = ({ props }) => {
  const { application, viewerId, csrf, members } = props;
  const { at, held, failed } = formsOf(props);
  return (
    <Sub
      title="Interview management"
      icon="📅"
      id="interview-management"
      // Open when nothing's arranged, and again when they've asked to move it:
      // that request is the one thing here somebody has to act on.
      open={failed("interview") || !application.interviewAt || Boolean(application.interviewMoveNote)}
    >
      {application.interviewMoveNote ? (
        <div class="notice">
          <strong>They've asked to move it.</strong> {application.interviewMoveNote}
        </div>
      ) : null}
      <p class="side-label">{application.interviewAt ? "Move it" : "Arrange it"}</p>
      <form method="post" action={at("interview")}>
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          When (UTC)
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
            value={held("interview", "with") ?? application.interviewWith ?? application.claimedBy ?? viewerId}
            placeholder="A Discord user ID"
          />
          <span class="muted tiny">
            A Discord ID; yours is filled in. Whoever this is gets the reminders.
            {application.interviewWith ? (
              <>
                {" "}
                Now: <Member id={application.interviewWith} names={members} />.
              </>
            ) : null}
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
          <textarea name="note" rows={3} maxlength={900} autocomplete="off" placeholder="Bring nothing. It's a chat, not a test.">
            {held("interview", "note") ?? application.interviewNote ?? ""}
          </textarea>
        </label>
        <p class="muted tiny">
          Both of you are reminded beforehand, by DM. The applicant is also told in their own thread, in case their DMs
          are shut.{application.interviewAt ? " A new time asks them to confirm afresh." : ""}
        </p>
        <button class="btn block" type="submit">
          {application.interviewAt ? "Move it" : "Set the interview"}
        </button>
      </form>
      {application.interviewAt ? (
        <form method="post" action={`/applications/${application.id}/interview/clear`} class="side-after">
          <input type="hidden" name="_csrf" value={csrf} />
          <button class="btn ghost block" type="submit">
            Call it off
          </button>
          <p class="side-note">Both of them are told. The application stays where it is.</p>
        </form>
      ) : null}
      <p class="side-after">
        <a class="btn ghost small block" href="#interview-log">
          View the interview log
        </a>
      </p>
    </Sub>
  );
};

/** The LSPD background check request, set out ready to copy. */
const BackgroundCheckAction: FC<{ props: ManageProps }> = ({ props }) => {
  const { application, csrf, signingName, defaultConsentUrl } = props;
  const { at, held, failed } = formsOf(props);
  return (
    <Sub title="Background check" icon="🔎" open={failed("background-check")}>
      <form method="post" action={at("background-check")}>
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          Consent link{AUTHORISED_COMPANY ? <span class="muted"> (optional)</span> : null}
          <input
            type="url"
            name="consent_url"
            required={AUTHORISED_COMPANY ? undefined : true}
            autocomplete="off"
            value={held("background-check", "consent_url") ?? application.consentUrl ?? defaultConsentUrl ?? ""}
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
          , signed in as yourself. This sets out every field it asks for, in its order, ready to copy. The name is
          yours, as the employee filing it; the applicant's signature is on the consent record.
        </p>
        <button class="btn block" type="submit">
          Generate
        </button>
      </form>
    </Sub>
  );
};

/** Writing to the applicant: a letter, or one of the templates. */
const ReplyComposer: FC<{ props: ManageProps }> = ({ props }) => {
  const { cannedTags, canDecide = true } = props;
  const { at, held, failed } = formsOf(props);
  return (
    <details class="composer" open={failed("reply")}>
      <summary class="btn">✎ Write reply</summary>
      <form method="post" action={at("reply")}>
        <input type="hidden" name="_csrf" value={props.csrf} />
        <textarea data-markdown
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
            <span class="mono">[accepted]</span> and <span class="mono">[denied]</span> need Accept and deny, which your
            position doesn't open.
          </p>
        )}
        <label>
          Reason, if you use <span class="mono">[denied]</span>
          <textarea name="reason" rows={2} maxlength={1000} autocomplete="off" placeholder="The letter gives them this.">
            {held("reply", "reason") ?? ""}
          </textarea>
        </label>
        <p class="muted tiny">
          A template that carries a decision moves the application too, and no separate status message is sent on top
          of your letter.
        </p>
        <button class="btn" type="submit">
          Send reply
        </button>
      </form>
    </details>
  );
};

/**
 * The recruitment actions, down the side: status, handler, interview and the
 * background check, then, last and on its own, deleting it.
 */
export const RecruitmentActions: FC<{ props: ManageProps }> = ({ props }) => (
  <>
    <StatusActions props={props} />
    <HandlerActions props={props} />
    <InterviewActions props={props} />
    <BackgroundCheckAction props={props} />
    {/*
      A link rather than a button, and apart from the rest: everything above
      changes an application; this ends it. The page it leads to asks.
    */}
    {props.canDelete ? (
      <p class="danger-zone side-after">
        <a class="btn ghost small" href={`/applications/${props.application.id}/delete`}>
          Delete this application
        </a>
        <span class="muted tiny">For test applications. The board only, and there's no undo.</span>
      </p>
    ) : null}
  </>
);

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

/** A card on the application's page: a heading that folds it, with a count where it has one. */
const Panel: FC<{
  title: string;
  mark: IconName;
  id?: string;
  count?: number;
  open?: boolean;
  /** Remembers whether it was left open or shut, in this browser, across applications. */
  fold?: string;
  class?: string;
  children?: unknown;
}> = ({ title, mark, id, count, open, fold, children, class: extra }) => (
  <details class={extra ? `panel ${extra}` : "panel"} id={id} open={open ? true : undefined} data-fold={fold}>
    <summary class="panel-head">
      <span class="panel-ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon(mark) }} />
      <span class="panel-title">{title}</span>
      {count !== undefined ? <span class="panel-count">{count}</span> : null}
    </summary>
    <div class="panel-body">{children as never}</div>
  </details>
);

/** Two letters for somebody, for the round mark beside what they wrote. */
function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase();
}

export interface CaseNotesView {
  notes: CaseNote[];
  csrf: string;
  viewerId: string;
  /** Whether the viewer may write one: Work on applications. */
  canWrite: boolean;
  /** Management takes down anybody's. */
  canDeleteAny: boolean;
  /** What they'd typed, when adding one was refused. */
  draft: string | null;
}

/** Staff's notes to each other on this application. Never sent anywhere. */
const CaseNotes: FC<{ application: ApplicationRow; view: CaseNotesView }> = ({ application, view }) => (
  <Panel title="Case notes" mark="records" id="case-notes" count={view.notes.length} open>
    <div class="panel-bar">
      <span class="muted small">Internal notes for staff. The applicant never sees these.</span>
    </div>
    {view.canWrite ? (
      <details class="mini add-note" open={view.draft !== null ? true : undefined}>
        <summary>＋ Add note</summary>
        <form method="post" action={`/applications/${application.id}/notes`}>
          <input type="hidden" name="_csrf" value={view.csrf} />
          <textarea name="body" rows={5} maxlength={4000} required autocomplete="off" placeholder="How the interview went, something to check, what to do next…">
            {view.draft ?? ""}
          </textarea>
          <button class="btn" type="submit">
            Add note
          </button>
        </form>
      </details>
    ) : null}
    {view.notes.length === 0 ? (
      <p class="muted small">No notes yet.</p>
    ) : (
      view.notes.map((note) => (
        <article class="case-note" id={`note-${note.id}`}>
          <header>
            <span class="avatar small" aria-hidden="true">
              {initials(note.authorName)}
            </span>
            <strong>{note.authorName}</strong>
            <span class="muted tiny">
              <When ms={note.createdAt} />
            </span>
          </header>
          <div class="body" dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(note.body, {}) }} />
          {note.authorId === view.viewerId || view.canDeleteAny ? (
            <form method="post" action={`/applications/${application.id}/notes/${note.id}/delete`} class="note-tools">
              <input type="hidden" name="_csrf" value={view.csrf} />
              <button class="btn ghost small" type="submit">
                Delete
              </button>
            </form>
          ) : null}
        </article>
      ))
    )}
  </Panel>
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
  /** The name each staff member who replied goes by on their file, else Discord's. */
  staffNames?: Map<string, string>;
  /** The recruitment actions, when the viewer may act. */
  manage?: ManageProps | null;
  /** Staff's own notes on it. */
  caseNotes?: CaseNotesView | null;
  /** The background check and the filed interviews. */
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
  staffNames,
  manage,
  caseNotes,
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
    // Newest first, as a reviewer reads it: the latest word is the one that matters.
  ].sort((one, two) => two.at - one.at);
  const answered = questions.filter((question) => answers.get(question.id)?.trim()).length;
  // While it's still being read, the answers are what matter; after, the conversation.
  const reading = application.status === "pending" || application.status === "under_review";
  const staffName = (id: string) => staffNames?.get(id) ?? names.users?.get(id) ?? members.get(id) ?? id;

  return (
    <div class="app-page">
      <header class="app-head">
        <h1>
          Application #{application.sequence} — {[answers.get("first_name"), answers.get("surname")].filter(Boolean).join(" ") || "Unnamed"}
        </h1>
        <p class="sub">
          <Tag tone={tone(application.status)}>
            {STATUS_META[application.status].emoji} {STATUS_META[application.status].label}
          </Tag>{" "}
          · {trackLabel(application.track)} · submitted <When ms={application.submittedAt} />
          {application.staffThreadId ? (
            <>
              {" "}
              · <a href={`https://discord.com/channels/${application.guildId}/${application.staffThreadId}`}>Open in Discord</a>
            </>
          ) : null}
        </p>
      </header>

      {warning as never}

      {/* The interview, across the top: a time somebody has to turn up to outranks the rest. */}
      <Panel title={application.interviewAt ? "Interview" : "Interview: none arranged"} mark="meetings" id="interview" open={Boolean(application.interviewAt)} class="app-interview">
        {application.interviewAt ? (
          <div class="interview-strip">
            <div>
              <span class="side-label">When</span>
              <strong>
                <When ms={application.interviewAt} />
              </strong>
            </div>
            <div>
              <span class="side-label">With</span>
              {application.interviewWith ? <Member id={application.interviewWith} names={members} /> : <span class="muted">Nobody named</span>}
            </div>
            <div>
              <span class="side-label">Where</span>
              {application.interviewLocation ?? <span class="muted">Not said</span>}
            </div>
            <div>
              <span class="side-label">Confirmed</span>
              <span class={application.interviewMoveNote ? "tone-warn" : application.interviewConfirmedAt ? "tone-ok" : "muted"}>
                {interviewState(application)}
              </span>
            </div>
            {application.interviewMoveNote ? (
              <div class="notice wide">
                <strong>They've asked to move it:</strong> "{application.interviewMoveNote}"
                {manage ? (
                  <>
                    {" "}
                    <a href="#interview-management">Move it</a>
                  </>
                ) : null}
              </div>
            ) : null}
            {application.interviewNote ? <p class="muted small wide">{application.interviewNote}</p> : null}
          </div>
        ) : (
          <p class="muted">
            None arranged.{manage ? (
              <>
                {" "}
                <a href="#interview-management">Arrange one</a> under Interview management.
              </>
            ) : null}
          </p>
        )}
      </Panel>

      <div class="app-layout">
        <div class="app-main">
          <Panel title="Application responses" mark="applications" id="responses" count={answered} open={reading} fold="app-responses">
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
                            {value} <span class="muted">(age {calculateAge(parsedDob)})</span>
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
          </Panel>

          {/*
            Both sides, newest first: what staff sent, and what the applicant
            wrote back from the website, their thread or a DM. Reading only one
            half of a conversation is how somebody asks a question that was
            answered yesterday.
          */}
          <Panel title="Conversation" mark="mail" id="conversation" count={conversation.length} open>
            <div class="panel-bar">
              {manage ? <ReplyComposer props={manage} /> : null}
              <a class="btn ghost small" href="#interview-log">
                View interview log
              </a>
              <span class="muted tiny panel-bar-note">Replies go to the applicant's thread and DMs</span>
            </div>
            {conversation.length === 0 ? (
              <Empty>Nothing said either way yet.</Empty>
            ) : (
              conversation.map((entry) =>
                entry.kind === "staff" ? (
                  <article class="message msg-card" id={`reply-${entry.reply.id}`}>
                    <header>
                      <span class="avatar" aria-hidden="true">
                        {initials(staffName(entry.reply.actorId))}
                      </span>
                      <div class="msg-who">
                        <strong>{staffName(entry.reply.actorId)}</strong>
                        <span class="msg-meta">
                          Reply #{entry.reply.id} · <span class="role staff">Staff</span>
                        </span>
                      </div>
                      <span class="msg-when">
                        <When ms={entry.reply.createdAt} />
                      </span>
                    </header>
                    {/* Rendered rather than printed: the letters use headings,
                        bold and bullets. Escaped inside the renderer. */}
                    <div class="body" dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(entry.reply.body, names) }} />
                    <footer class="msg-foot">
                      {entry.reply.deliveredToThread && entry.reply.deliveredToDm
                        ? "Sent to their thread and by DM"
                        : entry.reply.deliveredToThread
                          ? "Sent to their thread only"
                          : entry.reply.deliveredToDm
                            ? "Sent by DM only"
                            : "Not delivered"}
                    </footer>
                  </article>
                ) : (
                  <article class="message msg-card from-applicant">
                    <header>
                      <span class="avatar applicant" aria-hidden="true">
                        {initials(applicantName)}
                      </span>
                      <div class="msg-who">
                        <strong>{applicantName}</strong>
                        <span class="msg-meta">
                          {SOURCE_LABEL[entry.message.source]} · <span class="role applicant">Applicant</span>
                          {entry.message.editedAt ? " · edited" : ""}
                        </span>
                      </div>
                      <span class="msg-when">
                        <When ms={entry.message.createdAt} />
                      </span>
                    </header>
                    {entry.message.body ? (
                      <div class="body" dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(entry.message.body, names) }} />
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
                    {entry.message.jumpUrl && isSafeHref(entry.message.jumpUrl) ? (
                      <footer class="msg-foot">
                        <a href={entry.message.jumpUrl}>See it in Discord</a>
                      </footer>
                    ) : null}
                  </article>
                ),
              )
            )}
          </Panel>

          <Panel title="Background check and interview log" mark="records" id="interview-log" open class="app-files">
            {recordings as never}
          </Panel>

          <Panel title="Status history" mark="activity" id="history" count={history.length} fold="app-history">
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
                          {entry.fromStatus && isStatus(entry.fromStatus) ? STATUS_META[entry.fromStatus].label : "—"} →{" "}
                          <strong>{isStatus(entry.toStatus) ? STATUS_META[entry.toStatus].label : entry.toStatus}</strong>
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
          </Panel>
        </div>

        <aside class="app-side">
          {manage ? (
            <Panel title="Recruitment actions" mark="settings" id="actions" open>
              <RecruitmentActions props={manage} />
            </Panel>
          ) : null}

          <Panel title="Applicant" mark="roster" id="applicant" open>
            <dl class="side-record">
              <dt>Discord</dt>
              <dd>
                <Member id={application.userId} names={members} />
                {/* The number too, here alone: pasting it into Discord's search
                    is a thing somebody actually does from this page. */}
                <div class="id mono tiny">{application.userId}</div>
              </dd>
              <dt>Routing number</dt>
              <dd class="mono">{application.routingNumber ?? <span class="muted">not supplied</span>}</dd>
              <dt>Consent record</dt>
              <dd>
                {/* Checked even though only the bot's own upload writes it: a link
                    that runs script on a page with dates of birth and routing
                    numbers is not a mistake worth leaving room for. */}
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
          </Panel>

          {caseNotes ? <CaseNotes application={application} view={caseNotes} /> : null}
        </aside>
      </div>
    </div>
  );
};
