import { YourFarmJobs } from "./farmProofs.js";
import type { FC } from "hono/jsx";
import { YourNotices } from "./recordsDesk.js";
import type { Notice } from "../../db/recordsDeskStore.js";
import { Empty, Tag, When } from "../layout.js";
import { formatMoney } from "../../treasury.js";
import type { Reimbursement } from "../../db/reimbursementStore.js";
import type { Draft } from "../drafts.js";
import { YourReimbursements } from "./reimbursements.js";
import { trackLabel } from "../../tracks.js";
import type { EmploymentSummary } from "../../ops/employment.js";
import { renderDiscordMarkdownInline } from "../markdown.js";
import {
  IC_REASON_HINT,
  IC_REASON_LABEL,
  LEAVE_CHOICES,
  OOC_REASON_HINT,
  OOC_REASON_LABEL,
  daysRunning,
} from "../../leaves.js";
import { describeForMember, type ProbationProgress } from "../../probation.js";
import {
  EMPLOYMENT_STATUS_META,
  LEAVE_KIND_META,
  type LeaveRequestRow,
  type PersonnelEventRow,
} from "../../types.js";

/**
 * Your own employment.
 *
 * The one page that isn't behind a feature: it is your record, so it is gated
 * on having one rather than on holding a permission. Everything it shows is
 * about the reader, which is why it says "you" throughout — the rest of the
 * dashboard talks about other people.
 */

function standingTone(status: string): "ok" | "warn" | "bad" | undefined {
  if (status === "active") return "ok";
  if (status === "probation" || status === "on_leave") return "warn";
  if (status === "reduced" || status === "long_leave") return "warn";
  if (EMPLOYMENT_STATUS_META[status as "active"]?.former) return "bad";
  return undefined;
}

/** One character on the switcher, and the file it stands for. */
export interface CharacterChoice {
  id: number;
  name: string;
  detail: string;
}

export const YourEmployment: FC<{
  summary: EmploymentSummary;
  events: PersonnelEventRow[];
  resigning: boolean;
  /** Their leave that is running or waiting, if either is. */
  leave: LeaveRequestRow | null;
  /** Where their probation is, while they're on one. */
  probation: ProbationProgress | null;
  csrf: string;
  leaveToken: string;
  returnToken: string;
  resignToken: string;
  /** Their reimbursement requests and the form to ask. */
  reimbursements: {
    requests: Reimbursement[];
    categories: string[];
    token: string;
    draft: Draft | null;
  };
  /** The Records Desk's notices about them, newest first. */
  notices?: Notice[];
  /** Farm jobs to pick and their own on the go, for anybody still on the books. */
  farm?: Parameters<typeof YourFarmJobs>[0] | null;
  /** Null when GTA:W sign-in is off, or they hold only one character. */
  characters: {
    options: CharacterChoice[];
    activeId: number | null;
    token: string;
  } | null;
}> = ({
  summary,
  events,
  resigning,
  leave,
  probation,
  csrf,
  leaveToken,
  returnToken,
  resignToken,
  reimbursements,
  notices = [],
  farm = null,
  characters,
}) => {
  const { record, accruing } = summary;
  const meta = EMPLOYMENT_STATUS_META[record.employmentStatus];
  const former = meta.former;

  // The request drives the controls rather than the standing does: a pending
  // one leaves the standing untouched, so reading the standing alone would
  // offer somebody a second form while their first is still on a desk.
  const running = leave?.state === "active" ? leave : null;
  const waiting = leave?.state === "pending" ? leave : null;
  const days = running ? daysRunning(running) : null;

  return (
    <>
      <h1>Your employment</h1>
      <p class="sub">
        <Tag tone={standingTone(record.employmentStatus)}>
          {meta.emoji} {meta.label}
        </Tag>{" "}
        · {record.currentPosition ?? trackLabel(record.track)} ·{" "}
        {trackLabel(record.track)}
      </p>

      {characters ? (
        <form method="post" action="/employment/character" class="stacked switcher">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={characters.token} />
          <input type="hidden" name="back" value="/employment" />
          <label>
            Acting as
            <select name="character">
              {characters.options.map((option) => (
                <option
                  value={String(option.id)}
                  selected={option.id === characters.activeId}
                >
                  {option.name} ({option.detail})
                </option>
              ))}
            </select>
          </label>
          <button class="btn" type="submit">
            Switch
          </button>
          <p class="muted tiny">
            You work here under more than one name. This decides whose
            employment you're looking at, and whose hours count. It does not
            change what you're allowed to do.
          </p>
        </form>
      ) : null}

      {probation ? (
        <div class="callout warn">
          <strong>You're on probation.</strong>{" "}
          {describeForMember(record, probation)}
        </div>
      ) : null}

      {resigning ? (
        <div class="callout warn">
          You've asked to resign and management haven't actioned it yet. Nothing
          on your record has changed.
        </div>
      ) : null}

      {/* The money down the left; the record and its history beside it. */}
      <div class="columns">
      <div class="col">
      <h2>Money</h2>
      <div class="cards">
        <div class="card">
          <div class="n">{formatMoney(summary.paid)}</div>
          <div class="l">Paid to date</div>
        </div>
        <div class="card">
          <div class="n">{formatMoney(summary.owed)}</div>
          <div class="l">Owed on drafted runs</div>
        </div>
        <div class="card">
          <div class="n">{formatMoney(accruing.total)}</div>
          <div class="l">Accruing — {accruing.periodKey}</div>
        </div>
      </div>

      <p class="sub">
        <strong>Accruing</strong> is what this period has earned so far and
        nobody has drafted into a run yet, so it is an estimate: attendance
        recorded after you read this will change it.{" "}
        <strong>Owed</strong> is on a run that exists but hasn't been settled.
      </p>

      <h2>How that's worked out</h2>
      {accruing.components.length === 0 ? (
        <Empty>
          Nothing earned this period yet. Attendance is credited once somebody
          records it after a shift.
        </Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>What</th>
                <th>Count</th>
                <th>Rate</th>
                <th>Earned</th>
              </tr>
            </thead>
            <tbody>
              {accruing.components.map((component) => (
                <tr>
                  <td>
                    {component.label}
                    {component.cappedAt !== null ? (
                      <>
                        {" "}
                        <Tag tone="warn">
                          capped at {formatMoney(component.cappedAt)}
                        </Tag>
                      </>
                    ) : null}
                  </td>
                  <td>{component.count}</td>
                  <td>{formatMoney(component.rate)}</td>
                  <td>{formatMoney(component.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Payments</h2>
      {summary.lines.length === 0 ? (
        <Empty>You haven't been on a payroll run yet.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Paid</th>
              </tr>
            </thead>
            <tbody>
              {summary.lines.map((line) => (
                <tr>
                  <td class="mono">{line.periodKey}</td>
                  <td>{formatMoney(line.amount)}</td>
                  <td>
                    <Tag
                      tone={
                        line.status === "paid"
                          ? "ok"
                          : line.status === "failed"
                            ? "bad"
                            : "warn"
                      }
                    >
                      {line.status}
                    </Tag>
                  </td>
                  <td>
                    <When ms={line.paidAt} dateOnly />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <YourReimbursements {...reimbursements} csrf={csrf} canAsk={!former} />
      </div>
      <div class="col">

      {/*
        Nothing to act on once somebody has left: the three controls all assume
        a live record, and offering them would invite a change the member can't
        make and staff would have to undo.
      */}
      {former ? null : (
        <section class="manage">
          <h2>Your record</h2>

          {waiting ? (
            <div class="callout warn">
              You've asked for a{" "}
              <strong>{LEAVE_KIND_META[waiting.kind].lower}</strong>{" "}
              and management haven't answered yet.{" "}
              <strong>Nothing on your record has changed</strong> — carry on as
              normal until somebody comes back to you.
            </div>
          ) : null}

          {running ? (
            <details open>
              <summary>
                End your {LEAVE_KIND_META[running.kind].lower}
              </summary>
              <form method="post" action="/employment/return">
                <input type="hidden" name="_csrf" value={csrf} />
                <input type="hidden" name="_action" value={returnToken} />
                <p class="muted">
                  Running since <When ms={running.startedAt} dateOnly />
                  {days === null ? null : <> — {days} day{days === 1 ? "" : "s"}</>}.
                  Ending it marks you active again.
                  {running.kind === "reduced"
                    ? " Your pay doesn't change either way; this only tells whoever writes the rota to count on you again."
                    : " Payroll starts including you from the next run."}
                </p>
                <button class="btn" type="submit">
                  {running.kind === "reduced" ? "I'm back to normal" : "I'm back"}
                </button>
              </form>
            </details>
          ) : waiting ? null : (
            <details>
              <summary>Step back for a while</summary>
              <form method="post" action="/employment/leave" class="stacked">
                <input type="hidden" name="_csrf" value={csrf} />
                <input type="hidden" name="_action" value={leaveToken} />

                {probation ? (
                  <p class="muted">
                    You're on probation, so whichever of these you file goes to
                    management to agree first. Nothing changes until they have.
                  </p>
                ) : null}

                <label>
                  Which one
                  <select name="kind">
                    {LEAVE_CHOICES.map((kind) => (
                      <option value={kind}>
                        {LEAVE_KIND_META[kind].emoji}{" "}
                        {LEAVE_KIND_META[kind].label} —{" "}
                        {LEAVE_KIND_META[kind].summary}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Spelled out rather than left to the dropdown's one-liner:
                    picking the wrong one is how somebody ends up filing a
                    two-month absence when they meant "I'm around less". */}
                <ul class="choices">
                  {LEAVE_CHOICES.map((kind) => (
                    <li>
                      <strong>
                        {LEAVE_KIND_META[kind].emoji}{" "}
                        {LEAVE_KIND_META[kind].label}
                      </strong>{" — "}
                      <span
                        dangerouslySetInnerHTML={{
                          __html: renderDiscordMarkdownInline(
                            LEAVE_KIND_META[kind].blurb,
                          ),
                        }}
                      />
                    </li>
                  ))}
                </ul>

                <label>
                  {IC_REASON_LABEL}
                  <textarea
                    name="ic_reason"
                    rows={3}
                    maxlength={600}
                    required
                    autocomplete="off"
                  />
                  <span class="muted">{IC_REASON_HINT}</span>
                </label>

                <label>
                  {OOC_REASON_LABEL}
                  <textarea
                    name="ooc_reason"
                    rows={3}
                    maxlength={600}
                    required
                    autocomplete="off"
                  />
                  <span class="muted">{OOC_REASON_HINT}</span>
                </label>

                <button class="btn" type="submit">
                  File it
                </button>
              </form>
            </details>
          )}

          {resigning ? null : (
            <details>
              <summary>Ask to resign</summary>
              <form method="post" action="/employment/resign">
                <input type="hidden" name="_csrf" value={csrf} />
                <input type="hidden" name="_action" value={resignToken} />
                <label>
                  Reason, if you'd like to give one
                  <input type="text" name="reason" autocomplete="off" maxlength={300} />
                </label>
                <p class="muted">
                  This sends a request to management. <strong>Nothing on your
                  record changes</strong> until a person actions it — resigning
                  takes back the roles the job gave you, so it isn't something a
                  button should do on its own.
                </p>
                <button class="btn ghost" type="submit">
                  Send the request
                </button>
              </form>
            </details>
          )}
        </section>
      )}

      {farm && !former ? <YourFarmJobs {...farm} /> : null}

      <YourNotices notices={notices} />

      <h2>Your history</h2>
      {events.length === 0 ? (
        <Empty>Nothing recorded yet.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>What</th>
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
                    <td>
                      {event.fromValue && event.toValue
                        ? `${event.fromValue} → ${event.toValue}`
                        : (event.toValue ?? event.type)}
                    </td>
                    <td>{event.note ?? <span class="muted">—</span>}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      </div>
      </div>
    </>
  );
};

/** Shown to a signed-in member who holds no features and has no record. */
export const NoEmployment: FC<{ organisation: string }> = ({ organisation }) => (
  <>
    <h1>Nothing on file</h1>
    <p class="sub">
      You're signed in, but {organisation} has no personnel record for you — so
      there's no employment to show.
    </p>
    <p class="muted">
      If you've been taken on and this looks wrong, ask whoever handled your
      application to check the roster.
    </p>
  </>
);
