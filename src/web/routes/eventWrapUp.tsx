import type { FC } from "hono/jsx";
import type { WrapUp } from "../../eventWrapUp.js";
import { formatDay } from "../../dates.js";
import { formatMoney } from "../../treasury.js";

/**
 * An event's wrap-up: who worked it, what it took in and from where, who won,
 * and a summary to paste into a news post. Read only.
 */

const ORDINAL = ["", "1st", "2nd", "3rd"];

/** On an event's own page, once it's started: the way to its wrap-up. */
export const WrapUpLink: FC<{ href: string }> = ({ href }) => (
  <div class="callout wrap-link">
    <strong>Wrap-up</strong>: who worked it, what it took in, who won, and a summary for a news post.{" "}
    <a href={href}>Open the wrap-up</a>
  </div>
);

export const EventWrapUp: FC<{ wrap: WrapUp; canTreasury: boolean; canNews: boolean }> = ({ wrap, canTreasury, canNews }) => {
  const { event, money } = wrap;
  const ours = wrap.workers.filter((worker) => !worker.agency);
  const agency = wrap.workers.filter((worker) => worker.agency);
  return (
    <div class="wrap-up">
      <p class="desk-back">
        <a href={`/events/${event.id}`}>← {event.title}</a>
      </p>
      <h1>Wrap-up: {event.title}</h1>
      <p class="sub">
        {formatDay(event.publicStartsAt ?? event.startsAt)}
        {event.location ? ` · ${event.location}` : ""}
        {event.state === "cancelled" ? " · cancelled" : ""}
      </p>
      {!wrap.over ? (
        <div class="callout warn">This event hasn't finished yet, so this is how it stands so far.</div>
      ) : null}

      <div class="tiles">
        <div class="tile green">
          <div class="n">{formatMoney(money.total)}</div>
          <div class="l">Took in</div>
          <div class="s">Entries, votes and payment links</div>
        </div>
        <div class="tile blue">
          <div class="n">{ours.length}</div>
          <div class="l">Worked it</div>
          <div class="s">{wrap.signedUp} signed up{agency.length ? `, ${agency.length} from agencies` : ""}</div>
        </div>
        <div class="tile gold">
          <div class="n">{wrap.registrations.reduce((total, row) => total + row.entries, 0)}</div>
          <div class="l">Entries</div>
          <div class="s">
            {wrap.registrations.length === 0
              ? "No registrations"
              : `Across ${wrap.registrations.length} registration${wrap.registrations.length === 1 ? "" : "s"}`}
          </div>
        </div>
        <div class="tile red">
          <div class="n">{wrap.interested}</div>
          <div class="l">Interested</div>
          <div class="s">Pressed Interested on the public post</div>
        </div>
      </div>

      <section class="wrap-section">
        <h2>Who worked it</h2>
        {wrap.workers.length === 0 ? (
          <p class="muted">
            Nobody's been recorded yet. Attendance is recorded on the <a href={`/events/${event.id}`}>event's page</a>.
          </p>
        ) : (
          <ul class="wrap-people">
            {wrap.workers.map((worker) => (
              <li>
                {worker.name}
                {worker.status === "late" ? <span class="muted small"> · late</span> : null}
                {worker.agency ? <span class="muted small"> · for {worker.agency}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="wrap-section">
        <h2>Money</h2>
        <div class="wrap-scroll">
          <table class="wrap-money">
            <tbody>
              <tr>
                <td>Entries</td>
                <td class="num">{formatMoney(money.entries)}</td>
              </tr>
              <tr>
                <td>Votes</td>
                <td class="num">{formatMoney(money.votes)}</td>
              </tr>
              {money.sponsors > 0 ? (
                <tr>
                  <td>Sponsors</td>
                  <td class="num">{formatMoney(money.sponsors)}</td>
                </tr>
              ) : null}
              <tr>
                <td>Payment links</td>
                <td class="num">{formatMoney(money.links)}</td>
              </tr>
              <tr class="total">
                <td>Took in</td>
                <td class="num">{formatMoney(money.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {wrap.refundsOwed.count > 0 ? (
          <p class="callout warn small">
            {wrap.refundsOwed.count === 1 ? "One refund" : `${wrap.refundsOwed.count} refunds`} still to send from this event,{" "}
            {formatMoney(wrap.refundsOwed.amount)} in all
            {canTreasury ? (
              <>
                , on <a href="/treasury/refunds">Treasury → Refunds</a>
              </>
            ) : null}
            . They aren't counted in what it took in.
          </p>
        ) : null}
        {wrap.links.length > 0 ? (
          <>
            <h3>Payment links</h3>
            <ul class="wrap-links">
              {wrap.links.map((link) => (
                <li>
                  <code>/pay/{link.name}</code>
                  {link.label ? ` · ${link.label}` : ""}: {link.paid} paid, {formatMoney(link.taken)}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      {wrap.registrations.map((registration) => (
        <section class="wrap-section">
          <h2>
            <a href={`/registrations/${registration.id}`}>{registration.title}</a>
          </h2>
          <p class="muted">
            {registration.entries} {registration.entries === 1 ? "entry" : "entries"} in
            {registration.entryMoney ? `, ${formatMoney(registration.entryMoney)}` : ""}
            {registration.votes ? ` · ${registration.votes} free vote${registration.votes === 1 ? "" : "s"}` : ""}
            {registration.paidVotes ? ` · ${registration.paidVotes} paid vote${registration.paidVotes === 1 ? "" : "s"}, ${formatMoney(registration.voteMoney)}` : ""}
          </p>
          {registration.winners.length > 0 ? (
            <ul class="wrap-winners">
              {registration.winners.map((winner) => (
                <li>
                  <strong>{ORDINAL[winner.place] ?? `${winner.place}th`}</strong> {winner.name}
                  {winner.said ? <span class="muted"> · {winner.said}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p class="muted small">{registration.resultsOut ? "No places were set." : "No results announced yet."}</p>
          )}
          {registration.sponsors.length > 0 ? (
            <p>
              <strong>Sponsors:</strong>{" "}
              {registration.sponsors.map((sponsor, index) => (
                <>
                  {index > 0 ? ", " : ""}
                  {sponsor.business} ({formatMoney(sponsor.amount)})
                </>
              ))}
            </p>
          ) : null}
        </section>
      ))}

      <section class="wrap-section">
        <h2>For a news post</h2>
        <p class="muted small">
          Plain sentences to start from: who worked it, what came in and who won.
          {canNews ? (
            <>
              {" "}
              Paste it into <a href="/articles">News</a> and make it your own.
            </>
          ) : null}
        </p>
        <div class="copy-list">
          <pre data-copy-value>{wrap.summary}</pre>
          <button type="button" class="btn ghost small" data-copy hidden aria-label="Copy the summary">
            Copy
          </button>
        </div>
      </section>
    </div>
  );
};
