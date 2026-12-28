import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { formatMoney } from "../../treasury.js";
import type { Refund } from "../../db/refundStore.js";
import { CAUSE_LABEL } from "../../ops/refunds.js";

/**
 * Treasury → Refunds: money owed back, and what became of it. The bot notes
 * each one where it spots it; whoever can send money sends it back through
 * Fleeca, marks it refunded by hand, or keeps it with a note why.
 */

const Who: FC<{ refund: Refund; members: MemberNames }> = ({ refund, members }) => (
  <>
    {refund.payerName ?? <span class="muted">Unknown payer</span>}
    {refund.userId ? (
      <div class="muted small">
        <Member id={refund.userId} names={members} />
      </div>
    ) : null}
  </>
);

export const RefundsPage: FC<{
  refunds: Refund[];
  owedTotal: number;
  /** Where each one came from, by refund id. */
  links: Map<number, string>;
  members: MemberNames;
  canSend: boolean;
  fleeca: boolean;
  csrf: string;
}> = ({ refunds, owedTotal, links, members, canSend, fleeca, csrf }) => {
  const owed = refunds.filter((refund) => refund.status === "owed" || refund.status === "sending");
  const settled = refunds.filter((refund) => refund.status === "refunded" || refund.status === "kept");
  const Hidden = () => <input type="hidden" name="_csrf" value={csrf} />;
  return (
    <>
      <h1>Refunds</h1>
      <p class="sub">
        Money owed back: paid twice, paid too late to count, or for something taken away. The bot notes each one when it spots
        it. Send it back through Fleeca to the account that paid, mark it refunded by hand, or keep it and say why. A refund takes
        the money back off the Sales list.
      </p>

      <h2>Owed{owed.length ? ` (${owed.length}, ${formatMoney(owedTotal)})` : ""}</h2>
      {owed.length === 0 ? (
        <Empty>Nothing's owed back.</Empty>
      ) : (
        <div class="refund-list">
          {owed.map((refund) => (
            <article class="card refund" id={`refund-${refund.id}`}>
              <div class="refund-head">
                <strong class="refund-amount">{formatMoney(refund.amount)}</strong>
                <span>
                  to <Who refund={refund} members={members} />
                </span>
                <Tag tone="warn">{CAUSE_LABEL[refund.cause]}</Tag>
                {refund.status === "sending" ? <Tag>Sending…</Tag> : null}
              </div>
              <p>
                {refund.reason}
                {links.get(refund.id) ? (
                  <>
                    {" "}
                    · <a href={links.get(refund.id)}>See it</a>
                  </>
                ) : null}
              </p>
              <p class="muted small">
                Noted <When ms={refund.createdAt} />
                {refund.paymentId ? <> · payment <span class="mono">{refund.paymentId}</span></> : " · paid in person"}
                {refund.note ? <> · {refund.note}</> : null}
              </p>
              {canSend && refund.status === "owed" ? (
                <div class="refund-actions">
                  {fleeca ? (
                    <form method="post" action={`/treasury/refunds/${refund.id}/send`} class="refund-send">
                      <Hidden />
                      <label>
                        To routing number
                        <input
                          type="text"
                          name="routing"
                          inputmode="numeric"
                          autocomplete="off"
                          value={refund.payerRouting ?? ""}
                          placeholder={refund.paymentId ? "Found from the payment when sent" : "Type it in"}
                        />
                      </label>
                      <label class="inline">
                        <input type="checkbox" name="confirm" value="1" required /> Send {formatMoney(refund.amount)} now
                      </label>
                      <button class="btn primary small" type="submit">
                        Refund through Fleeca
                      </button>
                    </form>
                  ) : (
                    <p class="muted small">Fleeca isn't set up, so refunds can't be sent from here.</p>
                  )}
                  <details class="row-confirm">
                    <summary>Refunded by hand…</summary>
                    <form method="post" action={`/treasury/refunds/${refund.id}/hand`} class="stacked">
                      <Hidden />
                      <input type="text" name="note" maxlength={300} placeholder="How (optional): cash at the event, say" />
                      <button class="btn small" type="submit">
                        Mark refunded
                      </button>
                    </form>
                  </details>
                  <details class="row-confirm">
                    <summary>Keep it…</summary>
                    <form method="post" action={`/treasury/refunds/${refund.id}/keep`} class="stacked">
                      <Hidden />
                      <input type="text" name="note" maxlength={300} required placeholder="Why: they asked us to keep it, say" />
                      <button class="btn ghost small" type="submit">
                        Keep it
                      </button>
                    </form>
                  </details>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}

      <h2>Settled</h2>
      {settled.length === 0 ? (
        <Empty>None yet.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Amount</th>
                <th>To</th>
                <th>For</th>
                <th>What happened</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {settled.map((refund) => (
                <tr>
                  <td class="mono">{formatMoney(refund.amount)}</td>
                  <td>
                    <Who refund={refund} members={members} />
                  </td>
                  <td class="small">
                    {refund.reason}
                    {links.get(refund.id) ? (
                      <>
                        {" "}
                        · <a href={links.get(refund.id)}>See it</a>
                      </>
                    ) : null}
                  </td>
                  <td>
                    {refund.status === "kept" ? (
                      <Tag>Kept</Tag>
                    ) : (
                      <Tag tone="ok">{refund.how === "fleeca" ? "Refunded through Fleeca" : "Refunded by hand"}</Tag>
                    )}
                    {refund.settledBy ? (
                      <div class="muted small">
                        by <Member id={refund.settledBy} names={members} />
                      </div>
                    ) : null}
                    {refund.note ? <div class="muted small">{refund.note}</div> : null}
                    {refund.transferId ? <div class="muted small mono">Transfer {refund.transferId}</div> : null}
                  </td>
                  <td>{refund.settledAt ? <When ms={refund.settledAt} /> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};
