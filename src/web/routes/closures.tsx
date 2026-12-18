import type { FC } from "hono/jsx";
import { formatMoment } from "../../dates.js";
import { text, valuesFor, type Draft } from "../drafts.js";
import type { Closure } from "../../db/closureStore.js";
import { ALL_TRACKS, stateAt, tracksLabel } from "../../closures.js";
import { trackLabel } from "../../tracks.js";
import { Empty, Tag } from "../layout.js";

/**
 * Applications closed on a schedule: the Closures tab of the Applications
 * page, and the line that says so on the others while one is running.
 */

const when = (ms: number) => <time datetime={new Date(ms).toISOString()}>{formatMoment(ms)} UTC</time>;

/** "Applications are closed for the holidays until …", on every Applications tab while it lasts. */
export const ClosureBanner: FC<{ active: Closure[] }> = ({ active }) =>
  active.length === 0 ? null : (
    <div class="callout closure-banner" role="status">
      {active.map((closure) => (
        <p>
          🔒 <strong>{capitalise(tracksLabel(closure.tracks))}</strong> {closure.tracks.length === 1 ? "is" : "are"} closed for{" "}
          {closure.reason} until {when(closure.endsAt)}, on a schedule.{" "}
          <a href="/applications/closures">See closures</a>
        </p>
      ))}
    </div>
  );

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** The Applications page's three tabs. */
export const ApplicationTabs: FC<{ on: "current" | "archived" | "closures"; counts: { current: number; archived: number; closures: number }; currentHref?: string; archivedHref?: string }> = ({
  on,
  counts,
  currentHref = "/applications",
  archivedHref = "/applications/archived",
}) => (
  <nav class="tabs" aria-label="Applications">
    <a href={currentHref} aria-current={on === "current" ? "page" : undefined}>
      Current ({counts.current})
    </a>
    <a href={archivedHref} aria-current={on === "archived" ? "page" : undefined}>
      Archived ({counts.archived})
    </a>
    <a href="/applications/closures" aria-current={on === "closures" ? "page" : undefined}>
      Closures{counts.closures > 0 ? ` (${counts.closures})` : ""}
    </a>
  </nav>
);

const Row: FC<{ closure: Closure; now: number; cancel: { csrf: string; token: string } | null }> = ({ closure, now, cancel }) => {
  const state = closure.cancelledAt ? "cancelled" : stateAt(closure, now);
  return (
    <tr>
      <td>
        <strong>{capitalise(tracksLabel(closure.tracks))}</strong>
        <div class="muted small">for {closure.reason}</div>
      </td>
      <td>{when(closure.startsAt)}</td>
      <td>{when(closure.endsAt)}</td>
      <td>
        {state === "active" ? (
          <Tag tone="warn">Closed now</Tag>
        ) : state === "upcoming" ? (
          <Tag>Coming up</Tag>
        ) : state === "cancelled" ? (
          <Tag>Cancelled</Tag>
        ) : (
          <Tag tone="ok">Over</Tag>
        )}
        {closure.yearly && state !== "cancelled" ? <span class="muted small"> · every year</span> : null}
      </td>
      <td class="actions">
        {cancel && (state === "active" || state === "upcoming") ? (
          <form method="post" action={`/applications/closures/${closure.id}/cancel`}>
            <input type="hidden" name="_csrf" value={cancel.csrf} />
            <input type="hidden" name="_action" value={cancel.token} />
            <button class="btn small ghost" type="submit">
              {state === "active" ? "Cancel and reopen" : "Cancel"}
            </button>
          </form>
        ) : null}
      </td>
    </tr>
  );
};

const Table: FC<{ closures: Closure[]; now: number; cancel: { csrf: string; token: string } | null }> = ({ closures, now, cancel }) => (
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>Closes</th>
          <th>From</th>
          <th>Until</th>
          <th>Standing</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {closures.map((closure) => (
          <Row closure={closure} now={now} cancel={cancel} />
        ))}
      </tbody>
    </table>
  </div>
);

export const ClosuresPage: FC<{
  tabs: { current: number; archived: number; closures: number };
  coming: Closure[];
  past: Closure[];
  /** The form and the cancel buttons, for whoever may open and close hiring. */
  manage: { csrf: string; token: string; cancelToken: string; draft?: Draft | null } | null;
  now: number;
}> = ({ tabs, coming, past, manage, now }) => {
  const kept = valuesFor(manage?.draft ?? null, "/applications/closures");
  const keptTracks = kept.tracks === undefined ? null : ([] as string[]).concat(kept.tracks);
  const ticked = (track: string) => (keptTracks ? keptTracks.includes(track) : true);
  const cancel = manage ? { csrf: manage.csrf, token: manage.cancelToken } : null;
  const active = coming.filter((closure) => stateAt(closure, now) === "active");

  return (
    <div class="closure-page">
      <h1>Applications</h1>
      <p class="sub">
        Close applications for a while ahead of time, for the holidays or a quiet week. They close and reopen on their own;
        each track's own open or closed setting is left as it is.
      </p>
      <ApplicationTabs on="closures" counts={tabs} />
      <ClosureBanner active={active} />

      <h2>Now and coming up</h2>
      {coming.length === 0 ? <Empty>No closures scheduled.</Empty> : <Table closures={coming} now={now} cancel={cancel} />}

      {manage ? (
        <section class="manage">
          <h2>Schedule a closure</h2>
          <p class="muted small">
            Times are UTC, the server's time. Anybody partway through an application when it starts can still finish it;
            nobody can start a new one until it ends. Applicants are told it's closed for the reason you give, and until
            when.
          </p>
          <form method="post" action="/applications/closures" class="stacked">
            <input type="hidden" name="_csrf" value={manage.csrf} />
            <input type="hidden" name="_action" value={manage.token} />
            <fieldset class="closure-tracks">
              <legend>Close</legend>
              <input type="hidden" name="tracks" value="" />
              {ALL_TRACKS.map((track) => (
                <label class="inline">
                  <input type="checkbox" name="tracks" value={track} checked={ticked(track) ? true : undefined} /> {trackLabel(track)}
                </label>
              ))}
            </fieldset>
            <div class="closure-when">
              <label>
                <span>
                  From <span class="muted">(UTC)</span>
                </span>
                <span class="closure-pair">
                  <input type="date" name="from_date" value={text(kept, "from_date") ?? ""} required />
                  <input type="time" name="from_time" value={text(kept, "from_time") ?? "00:00"} />
                </span>
              </label>
              <label>
                <span>
                  Until <span class="muted">(UTC)</span>
                </span>
                <span class="closure-pair">
                  <input type="date" name="until_date" value={text(kept, "until_date") ?? ""} required />
                  <input type="time" name="until_time" value={text(kept, "until_time") ?? "00:00"} />
                </span>
              </label>
            </div>
            <label>
              <span>
                What for <span class="muted">(applicants read "closed for …")</span>
              </span>
              <input type="text" name="reason" maxlength={80} required placeholder="the holidays" value={text(kept, "reason") ?? ""} autocomplete="off" />
            </label>
            <label class="inline">
              <input type="checkbox" name="yearly" value="1" checked={text(kept, "yearly") === "1" ? true : undefined} /> Repeat every
              year, on the same dates
            </label>
            <button class="btn" type="submit">
              Schedule it
            </button>
          </form>
        </section>
      ) : null}

      {past.length > 0 ? (
        <>
          <h2>Past</h2>
          <Table closures={past} now={now} cancel={null} />
        </>
      ) : null}
    </div>
  );
};
