import { TellStaffButton } from "./openNotices.js";
import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When, accessLabel } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { formatMoney } from "../../treasury.js";
import { type Access } from "../../permissions.js";
import {
  EMPLOYMENT_STATUS_META,
  SHIFT_KIND_META,
  STATUS_META,
  type AuditLogRow,
  type ShiftRow,
} from "../../types.js";

/** The landing page, the audit log, and the two dead-end pages. */

export interface OverviewTile {
  label: string;
  value: string;
  /** The line under the number, saying what it means rather than what it is. */
  sub: string;
  /**
   * Which of the four colours.
   *
   * By subject, not by severity: applications are always blue and money is
   * always green, so somebody who reads this page every morning learns where
   * to look rather than reading four labels each time. A tile that changed
   * colour with its number would defeat that.
   */
  tone: "blue" | "green" | "gold" | "red";
  href?: string;
}

/** One row of the "needs you" queue. */
export interface QueueRow {
  what: string;
  who: string;
  when: number;
  tag: string;
  tone?: "ok" | "warn" | "bad";
  href: string;
}

/** A quick link in the right-hand column. */
export interface QuickAction {
  label: string;
  href: string;
}

/**
 * The landing page.
 *
 * Two columns on a wide screen: what the organisation looks like today down
 * the middle, and who you are plus where you were probably going down the
 * side. The right-hand column is the part that earns its place — every one of
 * these pages was previously reached by opening a group in the rail and
 * reading it, which is three actions to do the thing you do every day.
 */
/** A line of unread mail on the Overview. */
export interface OverviewMailRow {
  href: string;
  from: string;
  subject: string;
  preview: string;
  at: number;
  /** The team mailbox it came to, when it isn't the reader's own. */
  team: string | null;
  high: boolean;
}

export interface OverviewMail {
  unread: number;
  rows: OverviewMailRow[];
}

/** The newest unread mail, with the way to the rest. */
const MailCard: FC<{ mail: OverviewMail }> = ({ mail }) => (
  <section class="ov-mail" aria-label="Your mail">
    <div class="ov-mail-head">
      <h2>Your mail</h2>
      <span class={mail.unread > 0 ? "ov-mail-n" : "ov-mail-n none"}>{mail.unread > 0 ? `${mail.unread} unread` : "All read"}</span>
      <a class="btn small" href="/mail">
        Open mail
      </a>
      <a class="btn small ghost" href="/mail?compose=new">
        New message
      </a>
    </div>
    {mail.rows.length === 0 ? (
      <Empty>Nothing new in your mail.</Empty>
    ) : (
      <ul class="ov-mail-rows">
        {mail.rows.map((row) => (
          <li>
            <a href={row.href}>
              <span class="ov-mail-from">
                {row.high ? <span class="ov-mail-high" title="High importance">!</span> : null}
                {row.from}
                {row.team ? <span class="ov-mail-team">to {row.team}</span> : null}
              </span>
              <span class="ov-mail-subject">{row.subject || "(no subject)"}</span>
              <span class="ov-mail-preview">{row.preview}</span>
              <span class="ov-mail-when">
                <When ms={row.at} />
              </span>
            </a>
          </li>
        ))}
      </ul>
    )}
  </section>
);

export const Overview: FC<{
  organisation: string;
  displayName: string;
  tiles: OverviewTile[];
  queue: QueueRow[];
  upcoming: ShiftRow[];
  actions: QuickAction[];
  /** Where the reader stands, when they have a record of their own. */
  standing: { position: string; track: string; status: string } | null;
  members: MemberNames;
  /** The "we're open" button, for those who may press it and once there's somewhere to ping. */
  openButton?: { csrf: string } | null;
  /** What's unread in the reader's mailboxes, newest first, for those with one. */
  mail?: OverviewMail | null;
}> = ({
  organisation,
  displayName,
  tiles,
  queue,
  upcoming,
  actions,
  standing,
  members,
  openButton,
  mail,
}) => (
  <>
    <h1>Good to see you, {displayName}</h1>
    <p class="sub">{organisation}, as things stand today.</p>
    {openButton ? <TellStaffButton csrf={openButton.csrf} back="/dashboard" /> : null}

    {tiles.length > 0 ? (
      <div class="tiles">
        {tiles.map((tile) => {
          const inner = (
            <>
              <div class="n">{tile.value}</div>
              <div class="l">{tile.label}</div>
              <div class="s">{tile.sub}</div>
              {/* The watermark. Purely decorative, and drawn with a pseudo
                  element rather than an element of its own. */}
            </>
          );

          return tile.href ? (
            <a class={`tile ${tile.tone}`} href={tile.href}>
              {inner}
            </a>
          ) : (
            <div class={`tile ${tile.tone}`}>{inner}</div>
          );
        })}
      </div>
    ) : null}

    <div class="split">
      <div class="col">
        {mail ? <MailCard mail={mail} /> : null}
        <h2>Needs you</h2>
        {queue.length === 0 ? (
          <Empty>Nothing waiting. Genuinely — the queue is empty.</Empty>
        ) : (
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>What</th>
                  <th>Who</th>
                  <th>Status</th>
                  <th>Since</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {queue.map((row) => (
                  <tr>
                    <td>{row.what}</td>
                    <td>
                      <Member id={row.who} names={members} none="—" />
                    </td>
                    <td>
                      <Tag tone={row.tone}>{row.tag}</Tag>
                    </td>
                    <td>
                      <When ms={row.when} dateOnly />
                    </td>
                    <td class="right">
                      <a class="btn small" href={row.href}>
                        Open
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {upcoming.length > 0 ? (
          <>
            <h2>Coming up</h2>
            <div class="scroll">
              <table>
                <thead>
                  <tr>
                    <th>What</th>
                    <th>Starts</th>
                    <th>Where</th>
                  </tr>
                </thead>
                <tbody>
                  {upcoming.map((shift) => (
                    <tr>
                      <td>
                        <span title={SHIFT_KIND_META[shift.kind].label}>{SHIFT_KIND_META[shift.kind].emoji}</span>{" "}
                        <a href={`/${SHIFT_KIND_META[shift.kind].path}/${shift.id}`}>{shift.title}</a>{" "}
                        <span class="muted">{SHIFT_KIND_META[shift.kind].label}</span>
                      </td>
                      <td>
                        <When ms={shift.startsAt} />
                        {shift.publicStartsAt !== null ? (
                          <div class="muted">
                            Public: <When ms={shift.publicStartsAt} />
                          </div>
                        ) : null}
                      </td>
                      <td>{shift.location ?? <span class="muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>

      <aside class="side-col">
        <div class="idcard">
          <div class="pip lg" aria-hidden="true">
            {displayName
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((word) => [...word][0] ?? "")
              .join("")
              .toUpperCase() || "?"}
          </div>
          <div class="nm">{displayName}</div>
          {standing ? (
            <>
              <div class="rl">{standing.position}</div>
              <dl class="mini">
                <dt>Track</dt>
                <dd>{standing.track}</dd>
                <dt>Standing</dt>
                <dd>{standing.status}</dd>
              </dl>
              <a class="btn ghost wide" href="/employment">
                Your employment
              </a>
            </>
          ) : (
            <p class="muted small">
              No personnel record — you're here on your roles alone.
            </p>
          )}
        </div>

        {actions.length > 0 ? (
          <div class="idcard">
            <h2>Go to</h2>
            {actions.map((action) => (
              <a class="btn ghost wide" href={action.href}>
                {action.label}
              </a>
            ))}
          </div>
        ) : null}
      </aside>
    </div>
  </>
);

export const AuditLog: FC<{
  entries: AuditLogRow[];
  level: string | null;
  names: MemberNames;
}> = ({ entries, level, names }) => (
  <>
    <h1>Audit log</h1>
    <p class="sub">Who did what, newest first.</p>

    <div class="filters">
      <a href="/logs" aria-current={level ? undefined : "page"}>
        Everything
      </a>
      <a href="/logs/important" aria-current={level === "important" ? "page" : undefined}>
        Important only
      </a>
    </div>

    {entries.length === 0 ? (
      <Empty>Nothing logged yet.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What</th>
              <th>Target</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr>
                <td>
                  <When ms={entry.createdAt} />
                </td>
                <td>
                  <Member id={entry.actorId} names={names} />
                </td>
                <td>
                  {entry.level === "important" ? <Tag tone="warn">!</Tag> : null}{" "}
                  {entry.summary}
                  <br />
                  <span class="muted mono">{entry.action}</span>
                </td>
                <td>{entry.target ?? <span class="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
);

export const NoAccess: FC<{ organisation: string }> = ({ organisation }) => (
  <>
    <h1>No access</h1>
    <p class="sub">
      Your Discord account is in the server, but it doesn't hold any of the roles
      that {organisation} uses to grant access here.
    </p>
    <p class="muted">
      If that looks wrong, ask whoever runs the server to check{" "}
      <span class="mono">/permissions show</span>.
    </p>
    <p>
      <a class="btn ghost" href="/auth/logout">
        Sign out
      </a>
    </p>
  </>
);

/**
 * The sign-in page.
 *
 * The button has to name the provider it actually sends you to. It said
 * Discord while `/auth/login` had already been redirecting to GTA:W, which was
 * both a lie to the reader and the one visible place the affiliated-website
 * rules care about: the site's authentication affordance is the thing that has
 * to be GTA:W.
 *
 * `fallback` offers the Discord route, and only ever alongside an error. It is
 * a way back in when GTA:W is the thing that is broken, not a second front
 * door standing open beside it.
 */
export const LoginPage: FC<{
  organisation: string;
  error?: string;
  /** Something that went right, said in a tone that isn't a warning. */
  notice?: string;
  gtaw?: boolean;
  fallback?: boolean;
}> = ({ organisation, error, notice, gtaw, fallback }) => (
  <>
    <h1>{organisation}</h1>
    <p class="sub">Staff dashboard</p>
    {error ? (
      <p>
        <Tag tone="bad">{error}</Tag>
      </p>
    ) : null}
    {notice ? (
      <p>
        <Tag tone="ok">{notice}</Tag>
      </p>
    ) : null}
    <p>
      <a class="btn" href="/auth/login">
        {gtaw ? "Sign in with GTA:World" : "Sign in with Discord"}
      </a>
    </p>
    <p class="muted small spaced-lg">
      {gtaw
        ? "Signing in tells us which GTA:World account you are. Your roles in the Discord server decide what you can see, exactly as they do for the slash commands."
        : "Signing in tells us who you are on Discord. Your roles in the server decide what you can see, exactly as they do for the slash commands."}
    </p>
    {notice && gtaw ? (
      <p class="muted small">
        You're signed out here. GTA:World keeps its own sign-in, so it may not
        ask again when you come back. To leave it properly, sign out of
        GTA:World too.
      </p>
    ) : null}
    {gtaw && fallback && error ? (
      <p class="muted small">
        Still stuck? <a href="/auth/discord">Use the Discord sign-in</a>{" "}
        instead. It's there for when GTA:World is the problem, and every use of
        it is written to the log.
      </p>
    ) : null}
  </>
);

export const Forbidden: FC<{ feature: Access }> = ({ feature }) => (
  <>
    <h1>Not for you</h1>
    <p class="sub">
      That needs the <strong>{accessLabel(feature)}</strong> permission, which
      your position doesn't grant. What each position opens is set on the
      Positions page.
    </p>
    <p>
      <a class="btn ghost" href="/dashboard">
        Back
      </a>
    </p>
  </>
);

/**
 * Shown when something broke on our side.
 *
 * A page rather than the line of plain text this used to be. Two things
 * somebody in that position needs and had neither of: a way back that isn't
 * the browser's own, and to be told whether what they typed is gone. It isn't
 * — the form they came from is holding it — and saying so is the difference
 * between retyping a letter and pressing a link.
 */
export const ServerError: FC<{ back: string | null }> = ({ back }) => (
  <>
    <h1>Something went wrong</h1>
    <p class="sub">
      That failed at our end rather than yours, and it has been logged with
      whatever detail there was.
    </p>
    <p>
      {back
        ? "Nothing was saved. Go back and what you had typed will still be in the form — try it again, and tell somebody if it keeps happening."
        : "Nothing was saved. Try again, and tell somebody if it keeps happening."}
    </p>
    <p class="spaced">
      <a class="btn" href={back ?? "/dashboard"}>
        {back ? "Back to the form" : "Back to the overview"}
      </a>
    </p>
  </>
);

/**
 * Shown where the permission is a rank rather than a job.
 *
 * Separate from `Forbidden` because the answer is different in kind: no role
 * grants this and no setting turns it on, so "your roles don't grant it" would
 * send somebody hunting through a permissions page for a switch that isn't
 * there.
 */
export const BoardOnly: FC<{ what: string }> = ({ what }) => (
  <>
    <h1>Not for you</h1>
    <p class="sub">
      {what} is the board's to do — Owner and Co-Owner.
      It isn't granted by a role, so there's nothing to ask for here; ask one of
      them.
    </p>
    <p>
      <a class="btn ghost" href="/dashboard">
        Back
      </a>
    </p>
  </>
);

/**
 * Shown when a form fails its CSRF check.
 *
 * A 403 rather than a redirect with a message: a rejected write should be
 * visibly rejected, to the browser and to whatever is reading the access log,
 * not quietly turned into a 302 that looks like success.
 */
export const StaleForm: FC<{ reason: string; back: string }> = ({ reason, back }) => (
  <>
    <h1>That didn't go through</h1>
    <p class="sub">{reason}</p>
    <p class="muted">
      Nothing was changed. This usually means the page was left open for a long
      time, or was opened in another tab and signed out there.
    </p>
    <p>
      <a class="btn" href={back}>
        Open it again
      </a>
    </p>
  </>
);

/**
 * Where a customer lands after paying.
 *
 * Fleeca sends the payer's browser back to the merchant callback URL when they
 * are done, and that URL is the same one it POSTs its notification to. Until
 * this existed the address answered POST only, so a customer who had just paid was
 * shown the 404 page — which reads, reasonably enough, as the payment having
 * failed. It hadn't: the money moved and the watcher recorded it.
 *
 * Deliberately does not claim the payment succeeded. Whether they confirmed or
 * changed their mind, Fleeca returns them here, and the query string is
 * whatever anybody types into it — so the page says what is true of both
 * outcomes and points at the record that actually settles it.
 */
export const DonationReturn: FC<{ organisation: string }> = ({
  organisation,
}) => (
  <>
    <h1>Thank you</h1>
    <p class="sub">You've come back from the bank.</p>
    <p>
      If you confirmed the payment, it's already with {organisation} — it
      arrives straight away, and we'll see it come in within the minute.
      There's nothing else for you to do.
    </p>
    <p>If you changed your mind, nothing was taken.</p>
    <p class="muted small spaced-lg">
      (( This page can't tell which of those happened, so it won't pretend to —
      your bank statement is the record. If anything looks wrong, speak to a
      member of staff and we can look up any payment. ))
    </p>
    <p>
      <a class="btn" href="/">
        Back to {organisation}
      </a>
    </p>
  </>
);

export const NotFound: FC = () => (
  <>
    <h1>Not found</h1>
    <p class="sub">There's nothing at that address.</p>
    <p>
      <a class="btn ghost" href="/dashboard">
        Back
      </a>
    </p>
  </>
);

/** Re-exported so the overview route can build tiles without importing types. */
export const TILE_META = { STATUS_META, EMPLOYMENT_STATUS_META, formatMoney };
