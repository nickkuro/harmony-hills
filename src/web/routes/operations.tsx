import type { Choice } from "../guildChoices.js";
import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { formatDuration } from "../../shiftTime.js";
import { text, valuesFor, type Draft } from "../drafts.js";
import {
  ATTENDANCE_META,
  DISCIPLINARY_META,
  DISCIPLINE_ARCHIVE_DAYS,
  INCIDENT_META,
  INCIDENT_OUTCOMES,
  INCIDENT_OUTCOME_META,
  INCIDENT_STATUSES,
  RSVP_META,
  SHIFT_KIND_META,
  isIncidentOutcome,
  type AttendanceStatus,
  type DisciplinaryRow,
  type EventInterestRow,
  type IncidentRow,
  type RsvpResponse,
  type ShiftAttendanceRow,
  type ShiftKind,
  type ShiftRow,
  type ShiftRsvpRow,
} from "../../types.js";

/**
 * Shifts, meetings, incidents and discipline.
 *
 * Shifts and meetings share one table discriminated by `kind`, so they share a
 * renderer too — but the routes stay separate because they sit behind
 * different features, and a single query would leak across that boundary.
 */

/** Said by every time field staff type into. */
const UTC_HINT = "Type it in UTC, the server's time, not your own: 7pm, 19:00 and in 2h all work.";

/** Said by an event's public arrival. */
const PUBLIC_ARRIVAL_HINT =
  "For an event the workers set up first: when the public arrive. A time, or how long after the workers, like 1h. Leave it empty if everybody arrives together.";

/** Tag colour for a shift or meeting's state — cancelled reads as bad, concluded as done. */
function scheduleTone(state: ShiftRow["state"]): "ok" | "bad" | undefined {
  if (state === "cancelled") return "bad";
  if (state === "completed") return "ok";
  return undefined;
}

export const ScheduleList: FC<{
  kind: ShiftKind;
  upcoming: ShiftRow[];
  past: ShiftRow[];
}> = ({ kind, upcoming, past }) => {
  const meta = SHIFT_KIND_META[kind];
  return (
    <>
      <h1>{meta.plural}</h1>
      <p class="sub">
        Times are in UTC, the server's time, with your own after them in (( )): change how they read from the
        menu under your name.
      </p>

      <h2>Coming up</h2>
      {upcoming.length === 0 ? (
        <Empty>Nothing scheduled.</Empty>
      ) : (
        <ScheduleTable rows={upcoming} kind={kind} />
      )}

      <h2>Already held</h2>
      {past.length === 0 ? (
        <Empty>Nothing yet.</Empty>
      ) : (
        <ScheduleTable rows={past} kind={kind} />
      )}
    </>
  );
};

const ScheduleTable: FC<{ rows: ShiftRow[]; kind: ShiftKind }> = ({ rows, kind }) => (
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Title</th>
          <th>Starts</th>
          <th>Length</th>
          <th>Where</th>
          <th>State</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr>
            <td class="mono">
              <a href={`/${SHIFT_KIND_META[kind].path}/${row.id}`}>
                #{row.id}
              </a>
            </td>
            <td>{row.title}</td>
            <td>
              <When ms={row.startsAt} />
              {row.publicStartsAt !== null ? (
                <div class="muted small">
                  Public <When ms={row.publicStartsAt} />
                </div>
              ) : null}
            </td>
            <td>{formatDuration(row.durationMinutes)}</td>
            <td>{row.location ?? <span class="muted">—</span>}</td>
            <td>
              <Tag tone={scheduleTone(row.state)}>{row.state}</Tag>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const ScheduleDetail: FC<{
  shift: ShiftRow;
  rsvps: ShiftRsvpRow[];
  attendance: ShiftAttendanceRow[];
  /** Anyone who pressed Interested on the public post. Events only. */
  interested: EventInterestRow[];
  members: MemberNames;
  /** Role names, for the custom ping. */
  roleNames?: Map<string, string>;
}> = ({ shift, rsvps, attendance, interested, members, roleNames }) => (
  <>
    <h1>
      {SHIFT_KIND_META[shift.kind].emoji} {shift.title}
    </h1>
    <p class="sub">
      {shift.publicStartsAt !== null ? (
        <>
          Workers arrive <When ms={shift.startsAt} />, the public <When ms={shift.publicStartsAt} />
        </>
      ) : (
        <When ms={shift.startsAt} />
      )}{" "}
      · {formatDuration(shift.durationMinutes)} ·{" "}
      <Tag tone={scheduleTone(shift.state)}>{shift.state}</Tag>
      {shift.capExempt ? (
        <>
          {" "}
          <Tag tone="warn" >outside the cap</Tag>
        </>
      ) : null}
      {shift.channelId && shift.messageId ? (
        <>
          {" "}
          ·{" "}
          <a
            href={`https://discord.com/channels/${shift.guildId}/${shift.channelId}/${shift.messageId}`}
          >
            Open in Discord
          </a>
        </>
      ) : null}
      {shift.publicChannelId && shift.publicMessageId ? (
        <>
          {" "}
          ·{" "}
          <a
            href={`https://discord.com/channels/${shift.guildId}/${shift.publicChannelId}/${shift.publicMessageId}`}
          >
            Public post
          </a>
        </>
      ) : null}
    </p>

    {shift.positions.length > 0 || shift.pingRoleIds.length > 0 ? (
      <p class="muted">
        {shift.positions.length > 0 ? <>For <b>{shift.positions.join(", ")}</b> only. </> : null}
        {shift.pingRoleIds.length > 0 ? <>Pings {shift.pingRoleIds.map((id) => `@${roleNames?.get(id) ?? id}`).join(" ")} instead of the usual.</> : null}
      </p>
    ) : null}

    {shift.description ? (
      <p class="prewrap">{shift.description}</p>
    ) : null}

    {shift.kind === "event" ? (
      <>
        <h2>Public description</h2>
        {shift.publicDescription ? (
          <p class="prewrap">{shift.publicDescription}</p>
        ) : (
          <p class="muted">
            None yet. The website and the public post show only when and where.
          </p>
        )}
      </>
    ) : null}

    <h2>Signed up ({rsvps.length})</h2>
    {rsvps.length === 0 ? (
      <Empty>Nobody has answered yet.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Member</th>
              <th>Answer</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            {rsvps.map((rsvp) => (
              <tr>
                <td>
                  <Member id={rsvp.userId} names={members} />
                  {rsvp.asAgency ? (
                    <>
                      {" "}
                      <Tag>{rsvp.asAgency}</Tag>
                    </>
                  ) : null}
                  {/* Under the name, as on the Discord post, to copy. */}
                  {members.get(rsvp.userId) ? <div class="mono muted small">{rsvp.userId}</div> : null}
                </td>
                <td>
                  {RSVP_META[rsvp.response].emoji} {RSVP_META[rsvp.response].label}
                </td>
                <td>
                  <When ms={rsvp.respondedAt} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}

    {/*
      Only events have these, and only where a public post was made. A count
      and a list of names rather than a table: nobody here signed up to work
      it, so there is no answer and no agency to show — they asked to be told
      when it starts, and that is the whole of what is known about them.
    */}
    {interested.length > 0 ? (
      <>
        <h2>Interested ({interested.length})</h2>
        <p class="sub">
          From the public post. They'll be reminded before it starts, and told
          if it moves or is called off. This isn't a sign-up and none of it
          reaches payroll.
        </p>
        <p>
          {interested.map((entry, index) => (
            <>
              {index > 0 ? ", " : ""}
              <Member id={entry.userId} names={members} />
            </>
          ))}
        </p>
      </>
    ) : null}

    <h2>Attendance ({attendance.length})</h2>
    {attendance.length === 0 ? (
      <Empty>Not recorded.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Member</th>
              <th>Status</th>
              <th>Credited</th>
              <th>Recorded by</th>
            </tr>
          </thead>
          <tbody>
            {attendance.map((entry) => (
              <tr>
                <td>
                  <Member id={entry.userId} names={members} />
                  {/* Unmarked, a partner's hand reads as one of ours and the
                      absence from payroll looks like a bug. */}
                  {entry.asAgency ? (
                    <>
                      {" "}
                      <Tag>{entry.asAgency}</Tag>
                    </>
                  ) : null}
                </td>
                <td>
                  {ATTENDANCE_META[entry.status].emoji}{" "}
                  {ATTENDANCE_META[entry.status].label}
                </td>
                <td>{entry.minutes > 0 ? formatDuration(entry.minutes) : "—"}</td>
                <td>
                  <Member id={entry.recordedBy} names={members} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
);

// ---------------------------------------------------------------------------
// Incidents
// ---------------------------------------------------------------------------

export const IncidentList: FC<{ incidents: IncidentRow[] }> = ({ incidents }) => (
  <>
    <h1>Incident reports</h1>
    <p class="sub">Anyone in the server may file one, so these are unfiltered.</p>

    {incidents.length === 0 ? (
      <Empty>Nothing reported.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Title</th>
              <th>Status</th>
              <th>Outcome</th>
              <th>Filed</th>
            </tr>
          </thead>
          <tbody>
            {incidents.map((incident) => (
              <tr>
                <td class="mono">
                  <a href={`/incidents/${incident.id}`}>#{incident.sequence}</a>
                </td>
                <td>{incident.title}</td>
                <td>
                  <Tag tone={INCIDENT_META[incident.status].closed ? undefined : "warn"}>
                    {INCIDENT_META[incident.status].emoji}{" "}
                    {INCIDENT_META[incident.status].label}
                  </Tag>
                </td>
                <td>
                  {incident.outcome && isIncidentOutcome(incident.outcome) ? (
                    <>
                      {INCIDENT_OUTCOME_META[incident.outcome].emoji}{" "}
                      {INCIDENT_OUTCOME_META[incident.outcome].label}
                    </>
                  ) : (
                    <span class="muted">—</span>
                  )}
                </td>
                <td>
                  <When ms={incident.createdAt} dateOnly />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
);

/** Scheduling and cancelling, on the list and detail pages. */
/**
 * The box that pays a shift outside the position's ceiling.
 *
 * Rendered only for the board, because only the board may decide it — and
 * where it is already set, said plainly to everybody else too, since a shift
 * whose pay works differently from every other shift should not look identical
 * to them on the page that schedules it.
 *
 * The hidden zero is what makes an unticked box mean *off* rather than *leave
 * it alone*: a checkbox nobody ticked sends nothing at all, and the edit form
 * has to be able to tell those two apart.
 */
const CapExemption: FC<{
  kind: ShiftKind;
  canExempt: boolean;
  checked: boolean;
  /** Whether it is exempt as things stand, for the line shown to everyone else. */
  exempt: boolean;
}> = ({ kind, canExempt, checked, exempt }) => {
  const thing = SHIFT_KIND_META[kind].label.toLowerCase();

  if (!canExempt) {
    return exempt ? (
      <div class="exempt">
        <p class="muted">
          Pay for this {thing} sits <strong>outside the cap</strong>, by a
          decision of the board. Only they can change that.
        </p>
      </div>
    ) : null;
  }

  return (
    <div class="exempt">
      <input type="hidden" name="capExempt" value="0" />
      <label class="chip solo">
        <input type="checkbox" name="capExempt" value="1" checked={checked} />
        <span class="mark" aria-hidden="true" />
        <span>Pay this one outside the cap</span>
      </label>
      <p class="muted">
        The board's decision alone. Attendance here earns its full rate, is not
        limited by the position's ceiling, and does not fill it up — so an
        ordinary week's work is still paid in full beside it. For the weeks
        that are not ordinary: a harvest that runs four days, a callout, a gala
        that takes the whole crew.
      </p>
    </div>
  );
};

/** What the meeting forms need to offer who a meeting is for. */
export interface AudienceChoices {
  /** Every position, most senior first. */
  positions: string[];
  roles: Choice[];
}

/**
 * Who a meeting is for, and who it pings.
 *
 * Each position's box has its own field name (`for_0`, `for_1`…), so the
 * whole set survives a form reader that keeps one value per name.
 */
const Audience: FC<{ choices: AudienceChoices; positions: string[]; pingRoleIds: string[] }> = ({
  choices,
  positions,
  pingRoleIds,
}) => (
  <fieldset class="audience">
    <legend>Who it's for</legend>
    <input type="hidden" name="audience" value="1" />
    <p class="muted small">
      Tick positions to make it theirs: only their holders (as a position or a second job) can use the
      sign-up buttons. Nothing ticked is everybody.
    </p>
    <div class="picks">
      {choices.positions.map((name, index) => (
        <label class="chip">
          <input type="checkbox" name={`for_${index}`} value={name} checked={positions.includes(name) ? true : undefined} />
          <span class="mark" aria-hidden="true" />
          <span>{name}</span>
        </label>
      ))}
    </div>
    <label>
      Ping
      <select name="ping_role">
        <option value="" selected={pingRoleIds.length === 0}>
          The usual: the meeting ping, or the ticked positions' own roles
        </option>
        {choices.roles.map((role) => (
          <option value={role.id} selected={pingRoleIds[0] === role.id}>
            @{role.label}
          </option>
        ))}
        {pingRoleIds[0] && !choices.roles.some((role) => role.id === pingRoleIds[0]) ? (
          <option value={pingRoleIds[0]} selected>
            Role {pingRoleIds[0]}
          </option>
        ) : null}
      </select>
    </label>
  </fieldset>
);

export const ManageSchedule: FC<{
  kind: ShiftKind;
  csrf: string;
  createToken: string;
  /** Whether this reader may pay outside the cap. The board, and nobody else. */
  canExempt: boolean;
  /** What was typed last time, when the last time was a refusal. */
  draft?: Draft | null;
  /** Meetings: who it can be for, and the roles that can be pinged. */
  audience?: AudienceChoices | null;
}> = ({ kind, csrf, createToken, canExempt, draft, audience }) => {
  const path = SHIFT_KIND_META[kind].path;
  const meta = SHIFT_KIND_META[kind];
  const kept = valuesFor(draft, `/${path}/new`);
  const was = (field: string) => text(kept, field) ?? "";

  return (
    <section class="manage">
      <h2>
        Schedule {kind === "event" ? "an" : "a"} {meta.label.toLowerCase()}
      </h2>
      <form method="post" action={`/${path}/new`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={createToken} />
        <label>
          Title
          <input
            type="text"
            name="title"
            required
            autocomplete="off"
            maxlength={100}
            value={was("title")}
          />
        </label>
        <label>
          {kind === "event" ? "Workers arrive" : "Starts"} — UTC, the server's time
          <input
            type="text"
            name="starts"
            required
            autocomplete="off"
            value={was("starts")}
            placeholder="7pm · 19:00 · in 2h · 20/AUG/2026 7pm"
          />
          <span class="muted">{UTC_HINT}</span>
        </label>
        {kind === "event" ? (
          <label>
            Public arrive — UTC <span class="muted">(optional)</span>
            <input
              type="text"
              name="publicArrival"
              autocomplete="off"
              value={was("publicArrival")}
              placeholder="8pm · 1h after the workers"
            />
            <span class="muted">{PUBLIC_ARRIVAL_HINT}</span>
          </label>
        ) : null}
        <label>
          Duration
          <input
            type="text"
            name="duration"
            autocomplete="off"
            value={was("duration")}
            placeholder="90, 1h30m or 2h"
          />
          {kind === "event" ? <span class="muted">From when the workers arrive to the end.</span> : null}
        </label>
        <label>
          Where
          <input
            type="text"
            name="location"
            autocomplete="off"
            maxlength={100}
            value={was("location")}
          />
        </label>
        <label>
          {kind === "event" ? "Description for staff" : "Description"}
          <textarea data-markdown name="description" rows={3} maxlength={1000} autocomplete="off">
            {was("description")}
          </textarea>
        </label>
        {kind === "event" ? (
          <label>
            Public description
            <textarea data-markdown
              name="publicDescription"
              rows={3}
              maxlength={1000}
              autocomplete="off"
            >
              {was("publicDescription")}
            </textarea>
            <span class="muted">
              What the public reads, on the website's What's on and the public
              announcement. The description above stays with staff.
            </span>
          </label>
        ) : null}
        {kind === "meeting" && audience ? (
          <Audience
            choices={audience}
            positions={audience.positions.filter((_name, index) => was(`for_${index}`) !== "")}
            pingRoleIds={was("ping_role") ? [was("ping_role")] : []}
          />
        ) : null}
        <CapExemption
          kind={kind}
          canExempt={canExempt}
          checked={was("capExempt") === "1"}
          exempt={false}
        />
        <p class="muted">
          Times are read as UTC, the server's time, not your own. 12-hour (7pm)
          and 24-hour (19:00) both work. Everyone sees them in their own
          timezone once posted.
        </p>
        <button class="btn" type="submit">
          Post it
        </button>
      </form>
    </section>
  );
};

export const ManageOccasion: FC<{
  shift: ShiftRow;
  csrf: string;
  cancelToken: string;
  attendanceToken: string;
  editToken: string;
  announceToken: string;
  /** Whether a public events channel is set, so the offer only appears when it can be met. */
  publicChannelSet: boolean;
  rsvps: ShiftRsvpRow[];
  /** What's on file, for the attendance table to start from. */
  attendance: ShiftAttendanceRow[];
  members: MemberNames;
  /** Whether this reader may pay outside the cap. The board, and nobody else. */
  canExempt: boolean;
  /** What was typed last time, when the last time was a refusal. */
  draft?: Draft | null;
  /** Meetings: who it can be for, and the roles that can be pinged. */
  audience?: AudienceChoices | null;
  /** Edit, announce and cancel; and close, record and write up. */
  canSchedule?: boolean;
  canRecord?: boolean;
}> = ({
  shift,
  csrf,
  cancelToken,
  attendanceToken,
  editToken,
  announceToken,
  publicChannelSet,
  rsvps,
  attendance,
  members,
  canExempt,
  draft,
  audience,
  canSchedule = true,
  canRecord = true,
}) => {
  // A refused change comes back holding what was typed, and opens the panel it
  // was typed into.
  const at = (name: string) => `/${SHIFT_KIND_META[shift.kind].path}/${shift.id}/${name}`;
  const held = (name: string, field: string) =>
    text(valuesFor(draft, at(name)), field);
  const failed = (name: string) => (draft?.form === at(name) ? true : undefined);

  const path = SHIFT_KIND_META[shift.kind].path;

  return (
    <section class="manage">
      <h2>Manage</h2>

      {/*
        Editing only while it is still going to happen. Changing the details of
        something cancelled, or already held, is a state the op refuses — post
        a new one instead — so the form is not offered either.
      */}
      {canSchedule && shift.state === "scheduled" ? (
        <details open={failed("edit")}>
          <summary>Change the details</summary>
          <form method="post" action={at("edit")} class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="_action" value={editToken} />
            <label>
              Title
              <input
                type="text"
                name="title"
                required
                autocomplete="off"
                maxlength={100}
                value={held("edit", "title") ?? shift.title}
              />
            </label>
            <label>
              {shift.kind === "event" ? "Workers arrive" : "Starts"} — UTC, the server's time
              <input
                type="text"
                name="starts"
                autocomplete="off"
                value={held("edit", "starts") ?? ""}
                placeholder="Leave empty to keep it where it is"
              />
              <span class="muted">
                Currently <When ms={shift.startsAt} />. Moving it resets the
                reminders and DMs everyone coming. {UTC_HINT}
              </span>
            </label>
            {shift.kind === "event" ? (
              <label>
                Public arrive — UTC
                <input
                  type="text"
                  name="publicArrival"
                  autocomplete="off"
                  value={held("edit", "publicArrival") ?? ""}
                  placeholder="Leave empty to keep it where it is"
                />
                <span class="muted">
                  {shift.publicStartsAt !== null ? (
                    <>
                      Currently <When ms={shift.publicStartsAt} />. It moves with the workers if they move. A dash puts the
                      public back with the workers.
                    </>
                  ) : (
                    <>Currently with the workers. {PUBLIC_ARRIVAL_HINT}</>
                  )}
                </span>
              </label>
            ) : null}
            <label>
              Duration
              <input
                type="text"
                name="duration"
                autocomplete="off"
                value={held("edit", "duration") ?? ""}
                placeholder={`Currently ${formatDuration(shift.durationMinutes)}`}
              />
            </label>
            <label>
              Where
              <input
                type="text"
                name="location"
                autocomplete="off"
                maxlength={100}
                value={held("edit", "location") ?? shift.location ?? ""}
              />
              <span class="muted">
                Clearing this box clears it on the post. Everyone coming is
                DMed about a change of venue.
              </span>
            </label>
            <label>
              {shift.kind === "event" ? "Description for staff" : "Description"}
              <textarea data-markdown name="description" rows={4} maxlength={1000} autocomplete="off">
                {held("edit", "description") ?? shift.description ?? ""}
              </textarea>
            </label>
            {shift.kind === "event" ? (
              <label>
                Public description
                <textarea data-markdown
                  name="publicDescription"
                  rows={4}
                  maxlength={1000}
                  autocomplete="off"
                >
                  {held("edit", "publicDescription") ?? shift.publicDescription ?? ""}
                </textarea>
                <span class="muted">
                  On the website's What's on and the public announcement.
                </span>
              </label>
            ) : null}
            {shift.kind === "meeting" && audience ? (
              <Audience choices={audience} positions={shift.positions} pingRoleIds={shift.pingRoleIds} />
            ) : null}
            <CapExemption
              kind={shift.kind}
              canExempt={canExempt}
              checked={
                (held("edit", "capExempt") ?? (shift.capExempt ? "1" : "0")) === "1"
              }
              exempt={shift.capExempt === 1}
            />
            <button class="btn" type="submit">
              Save changes
            </button>
          </form>
        </details>
      ) : null}

      {/*
        Only where there is a public channel to post to and nothing posted
        there yet — which happens when the channel was set after the event was
        scheduled, or the first attempt couldn't reach it.
      */}
      {canSchedule &&
      shift.kind === "event" &&
      shift.state === "scheduled" &&
      publicChannelSet &&
      !shift.publicMessageId ? (
        <details>
          <summary>Announce it publicly</summary>
          <form method="post" action={`/${path}/${shift.id}/announce`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="_action" value={announceToken} />
            <p class="muted">
              Posts a plainer version in the public events channel, with an
              Interested button that gets the reader a reminder before it
              starts. No sign-up list and no names.
            </p>
            <button class="btn" type="submit">
              Post the announcement
            </button>
          </form>
        </details>
      ) : null}

      {canRecord ? (
        <AttendanceTable
          shift={shift}
          rsvps={rsvps}
          attendance={attendance}
          members={members}
          csrf={csrf}
          token={attendanceToken}
          action={at("attendance")}
          held={(field) => held("attendance", field)}
          open={failed("attendance")}
        />
      ) : null}

      {canRecord && shift.kind === "meeting" ? (
        <details>
          <summary>Write up the minutes</summary>
          <form method="post" action={`/meetings/${shift.id}/minutes`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <textarea name="notes" rows={8} maxlength={3000} required autocomplete="off" />
            <button class="btn" type="submit">
              Post minutes
            </button>
          </form>
        </details>
      ) : null}

      {canRecord && shift.state === "scheduled" ? (
        <details>
          <summary>Conclude</summary>
          <form method="post" action={`/${path}/${shift.id}/conclude`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <p class="muted">
              Closes sign-ups and asks whoever posted it, in the channel, to
              record who turned up. Skipped if attendance is already on file.
            </p>
            <button class="btn" type="submit">
              Mark concluded
            </button>
          </form>
        </details>
      ) : null}

      {canSchedule && shift.state !== "cancelled" ? (
        <details>
          <summary>Cancel</summary>
          <form method="post" action={`/${path}/${shift.id}/cancel`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="_action" value={cancelToken} />
            <label>
              Reason — everyone signed up is DMed this
              <input type="text" name="reason" autocomplete="off" maxlength={300} />
            </label>
            <button class="btn ghost" type="submit">
              Cancel it
            </button>
          </form>
        </details>
      ) : null}
    </section>
  );
};

/**
 * Attendance for everybody at once: a row for each sign-up and anybody
 * already recorded, each with its status and credited time, saved together.
 *
 * Each row starts as what's on file, or as Present for somebody who said
 * they're coming, since that's how most of them went; the job is changing
 * the ones that didn't. A row set to "Not recorded" takes a record off.
 * Anybody who turned up without signing up is pasted in below the table.
 * Without scripting the "set everyone" buttons stay hidden and every row is
 * still a plain select.
 */
const AttendanceTable: FC<{
  shift: ShiftRow;
  rsvps: ShiftRsvpRow[];
  attendance: ShiftAttendanceRow[];
  members: MemberNames;
  csrf: string;
  token: string;
  action: string;
  /** What was typed last time, when it was refused. */
  held: (field: string) => string | undefined;
  open: true | undefined;
}> = ({ shift, rsvps, attendance, members, csrf, token, action, held, open }) => {
  const onFile = new Map(attendance.map((entry) => [entry.userId, entry]));
  const order: RsvpResponse[] = ["attending", "maybe", "declined"];
  const signedUp = [...rsvps].sort((a, b) => order.indexOf(a.response) - order.indexOf(b.response));
  const rows = [
    ...signedUp.map((rsvp) => ({ userId: rsvp.userId, rsvp, asAgency: rsvp.asAgency })),
    ...attendance
      .filter((entry) => !rsvps.some((rsvp) => rsvp.userId === entry.userId))
      .map((entry) => ({ userId: entry.userId, rsvp: null, asAgency: entry.asAgency })),
  ];
  const full = formatDuration(shift.durationMinutes);
  const ended = Date.now() >= shift.startsAt + shift.durationMinutes * 60_000;
  const statuses = ["present", "late", "excused", "absent"] as AttendanceStatus[];

  return (
    <details open={open}>
      <summary>Record attendance</summary>
      <form method="post" action={action} class="stacked">
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />
        <p class="muted">
          Everybody who signed up, and anybody already recorded. Each row starts as what's on file, or as Present for
          anybody who said they're coming: change the ones that went differently and save once. Only Present and Late
          earn credited time; leave the minutes blank for the full {full}.
        </p>
        {rows.length === 0 ? (
          <p class="muted">Nobody signed up. Add whoever turned up below.</p>
        ) : (
          <>
            <div class="set-all" hidden data-set-all-bar>
              <span class="muted small">Set everyone to</span>
              {statuses.map((status) => (
                <button type="button" class="btn ghost small" data-set-all={status}>
                  {ATTENDANCE_META[status].emoji} {ATTENDANCE_META[status].label}
                </button>
              ))}
              <button type="button" class="btn ghost small" data-set-all="">
                Not recorded
              </button>
            </div>
            <div class="scroll">
              <table class="attendance-grid">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th class="said">Said</th>
                    <th>Status</th>
                    <th>Credited minutes</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const entry = onFile.get(row.userId);
                    const typed = held(`status_${row.userId}`);
                    const chosen =
                      typed !== undefined
                        ? typed
                        : entry
                          ? entry.status
                          : row.rsvp?.response === "attending"
                            ? "present"
                            : "";
                    const minutes =
                      held(`minutes_${row.userId}`) ??
                      (entry && ATTENDANCE_META[entry.status].paid && entry.minutes !== shift.durationMinutes
                        ? String(entry.minutes)
                        : "");
                    const name = members.get(row.userId) ?? row.userId;
                    const said = row.rsvp ? (
                      <>
                        {RSVP_META[row.rsvp.response].emoji} {RSVP_META[row.rsvp.response].label}
                      </>
                    ) : (
                      <span class="muted">Didn't sign up</span>
                    );
                    return (
                      <tr>
                        <td>
                          <Member id={row.userId} names={members} />
                          {row.asAgency ? (
                            <>
                              {" "}
                              <Tag>{row.asAgency}</Tag>
                            </>
                          ) : null}
                          {members.get(row.userId) ? <div class="mono muted small">{row.userId}</div> : null}
                          {/* On a phone the column goes, and this shows instead. */}
                          <div class="said-under small">{said}</div>
                        </td>
                        <td class="said">{said}</td>
                        <td>
                          <select name={`status_${row.userId}`} data-attendance aria-label={`Status for ${name}`}>
                            <option value="" selected={chosen === ""}>
                              — Not recorded
                            </option>
                            {statuses.map((status) => (
                              <option value={status} selected={chosen === status}>
                                {ATTENDANCE_META[status].emoji} {ATTENDANCE_META[status].label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            type="text"
                            class="minutes"
                            name={`minutes_${row.userId}`}
                            inputmode="numeric"
                            autocomplete="off"
                            maxlength={4}
                            value={minutes}
                            placeholder={`${shift.durationMinutes} min`}
                            aria-label={`Credited minutes for ${name}`}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        <label>
          Anybody else who turned up <span class="muted">(optional)</span>
          <textarea name="others" rows={2} autocomplete="off" placeholder="Discord user IDs, one per line">
            {held("others") ?? ""}
          </textarea>
          <span class="muted">For people who didn't sign up. Paste their IDs or mentions, as many as you like.</span>
        </label>
        <label>
          They're recorded as
          <select name="others_status">
            {statuses.map((status) => (
              <option value={status} selected={(held("others_status") ?? "present") === status}>
                {ATTENDANCE_META[status].emoji} {ATTENDANCE_META[status].label}
              </option>
            ))}
          </select>
        </label>
        {shift.state === "scheduled" ? (
          <label class="inline">
            <input
              type="checkbox"
              name="conclude"
              value="1"
              checked={(held("conclude") ?? (ended ? "1" : "")) === "1"}
            />
            Mark it concluded as well, closing sign-ups
          </label>
        ) : null}
        <button class="btn primary" type="submit">
          Save attendance
        </button>
      </form>
    </details>
  );
};

/** Status, outcome and what was done, on an incident. */
export const ManageIncident: FC<{
  incident: IncidentRow;
  csrf: string;
  token: string;
}> = ({ incident, csrf, token }) => (
  <section class="manage">
    <h2>Handle</h2>
    <form method="post" action={`/incidents/${incident.id}/status`}>
      <input type="hidden" name="_csrf" value={csrf} />
      <input type="hidden" name="_action" value={token} />
      <label>
        Status
        <select name="status">
          {INCIDENT_STATUSES.map((status) => (
            <option value={status} selected={status === incident.status}>
              {INCIDENT_META[status].emoji} {INCIDENT_META[status].label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Outcome — how it was handled
        <select name="outcome">
          <option value="">Not recorded</option>
          {INCIDENT_OUTCOMES.map((outcome) => (
            <option value={outcome} selected={outcome === incident.outcome}>
              {INCIDENT_OUTCOME_META[outcome].emoji}{" "}
              {INCIDENT_OUTCOME_META[outcome].label}
            </option>
          ))}
        </select>
      </label>
      <label>
        What was done
        <textarea
          name="action_taken"
          rows={3}
          maxlength={1000}
          autocomplete="off"
        >
          {incident.actionTaken ?? ""}
        </textarea>
      </label>
      <p class="muted">
        Closing a report DMs whoever filed it, with the outcome attached.
      </p>
      <button class="btn" type="submit">
        Update
      </button>
    </form>
  </section>
);

export const IncidentDetail: FC<{ incident: IncidentRow; canDelete?: boolean }> = ({ incident, canDelete }) => (
  <>
    <h1>
      {INCIDENT_META[incident.status].emoji} Incident #{incident.sequence} —{" "}
      {incident.title}
    </h1>
    <p class="sub">
      <Tag tone={INCIDENT_META[incident.status].closed ? undefined : "warn"}>
        {INCIDENT_META[incident.status].label}
      </Tag>{" "}
      · filed <When ms={incident.createdAt} />
      {incident.threadId ? (
        <>
          {" "}
          ·{" "}
          <a
            href={`https://discord.com/channels/${incident.guildId}/${incident.threadId}`}
          >
            Evidence thread
          </a>
        </>
      ) : null}
    </p>

    <dl class="record">
      <dt>Reported by</dt>
      <dd class="mono">{incident.reporterId}</dd>
      <dt>When it happened</dt>
      <dd>{incident.occurredAt}</dd>
      <dt>Where</dt>
      <dd>{incident.location ?? <span class="muted">—</span>}</dd>
      <dt>Who was involved</dt>
      <dd class="prewrap">{incident.involved ?? "—"}</dd>
      <dt>What happened</dt>
      <dd class="prewrap">{incident.description}</dd>
      <dt>Proof</dt>
      <dd class="prewrap">
        {incident.proof ?? <span class="muted">None given, see the thread.</span>}
      </dd>
      <dt>Action taken</dt>
      <dd class="prewrap">
        {incident.actionTaken ?? <span class="muted">—</span>}
      </dd>
      <dt>Outcome</dt>
      <dd>
        {incident.outcome && isIncidentOutcome(incident.outcome) ? (
          <>
            {INCIDENT_OUTCOME_META[incident.outcome].emoji}{" "}
            {INCIDENT_OUTCOME_META[incident.outcome].label}
          </>
        ) : (
          <span class="muted">not recorded</span>
        )}
      </dd>
      <dt>Handled by</dt>
      <dd class="mono">
        {incident.handledBy ?? <span class="muted">nobody yet</span>}
      </dd>
    </dl>

    {/* A link to a page that asks, like deleting an application, rather than
        a button beside Update where a slipped click could find it. */}
    {canDelete ? (
      <p class="danger-zone">
        <a class="btn ghost" href={`/incidents/${incident.id}/delete`}>
          Delete this report
        </a>
        <span class="muted tiny">For good, with its Discord post if you like. There's no undo.</span>
      </p>
    ) : null}
  </>
);

/** The page that asks before an incident report is deleted. */
export const DeleteIncident: FC<{ incident: IncidentRow; csrf: string; token: string }> = ({ incident, csrf, token }) => {
  const onDiscord = incident.messageId !== null || incident.threadId !== null;
  return (
    <>
      <h1>
        Delete incident #{incident.sequence} — {incident.title}
      </h1>
      <p class="sub">
        <Tag tone={INCIDENT_META[incident.status].closed ? undefined : "warn"}>
          {INCIDENT_META[incident.status].emoji} {INCIDENT_META[incident.status].label}
        </Tag>{" "}
        · filed <When ms={incident.createdAt} />
      </p>

      <h2>What goes</h2>
      <ul class="choices">
        <li>The report, and everything written on it: what happened, who was involved, the proof, the outcome.</li>
      </ul>
      <h2>What stays</h2>
      <ul class="choices">
        <li>The log entry recording that you deleted it, with your name on it.</li>
        <li>Its number: the next report won't take #{incident.sequence}.</li>
      </ul>

      {/* Plain checkboxes, as on the page for deleting an application: see
          the note there. */}
      <form class="confirm" method="post" action={`/incidents/${incident.id}/delete`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />
        {onDiscord ? (
          <label>
            <input type="checkbox" name="post" value="1" checked />
            <span>
              {incident.threadId !== null && incident.threadId === incident.channelId
                ? "Delete its post in the incident forum too, evidence and all."
                : "Delete its post in the incident channel too, and its evidence thread."}
            </span>
          </label>
        ) : null}
        <label>
          <input type="checkbox" name="understood" value="1" required />
          <span>I understand this is permanent and there is no undo.</span>
        </label>
        <p class="spaced">
          <button class="btn danger" type="submit">
            Delete it
          </button>{" "}
          <a class="btn ghost" href={`/incidents/${incident.id}`}>
            Cancel
          </a>
        </p>
      </form>
    </>
  );
};

// ---------------------------------------------------------------------------
// Discipline
// ---------------------------------------------------------------------------

/** How a record's state reads, and how loudly. */
const DisciplineState: FC<{ record: DisciplinaryRow }> = ({ record }) => (
  <Tag tone={record.state === "active" ? "warn" : record.state === "no_response" ? "bad" : undefined}>
    {record.state}
  </Tag>
);

export const DisciplineList: FC<{
  records: DisciplinaryRow[];
  tab: "current" | "archived";
  /** How many records each tab holds. */
  counts: { current: number; archived: number };
  canDelete: boolean;
  /** Nicknames for the people listed, looked up as the page is drawn. */
  members: MemberNames;
}> = ({ records, tab, counts, canDelete, members }) => {
  const here = tab === "current" ? "/discipline" : "/discipline/archived";
  return (
    <>
      <h1>Discipline</h1>
      <p class="sub">
        {tab === "current"
          ? `Conduct records and OOC activity checks from the last ${DISCIPLINE_ARCHIVE_DAYS} days, and any older that are still running. Nothing here changes anyone's standing on its own.`
          : `Records move here ${DISCIPLINE_ARCHIVE_DAYS} days after they're filed, or once they lapse or are answered if that's later. They still count, and still show on each personnel file.`}
      </p>

      <nav class="tabs" aria-label="Discipline">
        <a href="/discipline" aria-current={tab === "current" ? "page" : undefined}>
          Current ({counts.current})
        </a>
        <a href="/discipline/archived" aria-current={tab === "archived" ? "page" : undefined}>
          Archived ({counts.archived})
        </a>
      </nav>

      {records.length === 0 ? (
        <Empty>{tab === "current" ? "Nothing current." : "Nothing archived yet."}</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Member</th>
                <th>Type</th>
                <th>State</th>
                <th>Reason</th>
                <th>Issued</th>
                {canDelete ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {records.map((record) => {
                const name = members.get(record.userId);
                return (
                  <tr>
                    <td class="mono">#{record.id}</td>
                    <td>
                      {name ? (
                        <div class="identity">
                          <div>{name}</div>
                          <div class="id mono">{record.userId}</div>
                        </div>
                      ) : (
                        <span class="mono">{record.userId}</span>
                      )}
                    </td>
                    <td>
                      {DISCIPLINARY_META[record.type].emoji}{" "}
                      {DISCIPLINARY_META[record.type].label}
                    </td>
                    <td>
                      <DisciplineState record={record} />
                    </td>
                    <td>{record.reason}</td>
                    <td>
                      <When ms={record.issuedAt} dateOnly />
                    </td>
                    {canDelete ? (
                      <td>
                        <a class="btn ghost small" href={`/discipline/${record.id}/delete?back=${encodeURIComponent(here)}`}>
                          Delete
                        </a>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};

/** The page that asks before a conduct record or activity check is deleted. */
export const DeleteDiscipline: FC<{
  record: DisciplinaryRow;
  /** Who it's against, by name where known. */
  name: string | null;
  /** Where to go back to: the list it was on, or the personnel file. */
  back: string;
  csrf: string;
  token: string;
}> = ({ record, name, back, csrf, token }) => {
  const meta = DISCIPLINARY_META[record.type];
  return (
    <>
      <h1>
        Delete {meta.label.toLowerCase()} #{record.id}
      </h1>
      <p class="sub">
        {meta.emoji} {meta.label} against {name ?? record.userId} · <DisciplineState record={record} /> · issued{" "}
        <When ms={record.issuedAt} />
      </p>

      <dl class="record">
        <dt>Reason</dt>
        <dd class="prewrap">{record.reason}</dd>
        {record.notes ? (
          <>
            <dt>Notes</dt>
            <dd class="prewrap">{record.notes}</dd>
          </>
        ) : null}
      </dl>

      {record.state !== "voided" && meta.counts ? (
        <div class="notice">
          Filed in error, or against the wrong person? Delete it. If it was right when it was issued and is being
          withdrawn, rescinding it with <code>/personnel rescind</code> keeps it on file marked as withdrawn, which is
          the more honest record.
        </div>
      ) : null}

      <h2>What goes</h2>
      <ul class="choices">
        <li>The record, from the Discipline page, either tab, and from their personnel file.</li>
        {record.type === "activity_check" && record.state === "pending" ? (
          <li>The check they haven't answered: its buttons in their DMs will say it no longer exists.</li>
        ) : null}
      </ul>
      <h2>What stays</h2>
      <ul class="choices">
        <li>The log entry recording that you deleted it, with your name on it.</li>
        <li>Any DM they were sent about it.</li>
        {record.messageId ? null : record.type === "activity_check" ? null : (
          <li>Its post in the disciplinary channel, if it has one: this record doesn't know where that is, so delete it there by hand.</li>
        )}
      </ul>

      <form class="confirm" method="post" action={`/discipline/${record.id}/delete`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />
        <input type="hidden" name="back" value={back} />
        {record.messageId ? (
          <label>
            <input type="checkbox" name="post" value="1" checked />
            <span>Delete its post in the disciplinary channel too.</span>
          </label>
        ) : null}
        <label>
          <input type="checkbox" name="understood" value="1" required />
          <span>I understand this is permanent and there is no undo.</span>
        </label>
        <p class="spaced">
          <button class="btn danger" type="submit">
            Delete it
          </button>{" "}
          <a class="btn ghost" href={back}>
            Cancel
          </a>
        </p>
      </form>
    </>
  );
};
