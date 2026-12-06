import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { text, valuesFor, type Draft } from "../drafts.js";
import { formatMoney } from "../../treasury.js";
import { REIMBURSEMENT_STATUS_META, type Reimbursement, type ReimbursementStatus } from "../../db/reimbursementStore.js";

/**
 * Reimbursements on the dashboard: the request form and their own list on
 * Your employment, and Treasury → Reimbursements, where they're approved and
 * paid.
 */

const tone = (status: ReimbursementStatus): "ok" | "warn" | "bad" | undefined =>
  status === "pending" ? "warn" : status === "paid" ? "ok" : status === "denied" ? "bad" : undefined;

const Status: FC<{ request: Reimbursement }> = ({ request }) => (
  <Tag tone={tone(request.status)}>
    {REIMBURSEMENT_STATUS_META[request.status].emoji} {REIMBURSEMENT_STATUS_META[request.status].label}
  </Tag>
);

const Receipt: FC<{ url: string | null }> = ({ url }) =>
  url ? (
    /^https?:\/\//i.test(url) ? (
      <a href={url} rel="noopener noreferrer" target="_blank">
        Receipt
      </a>
    ) : (
      <span class="small">{url}</span>
    )
  ) : (
    <span class="muted">None</span>
  );

/** On Your employment: what they've asked for, and the form to ask. */
export const YourReimbursements: FC<{
  requests: Reimbursement[];
  categories: string[];
  csrf: string;
  token: string;
  draft?: Draft | null;
  /** No new requests from somebody who has left. */
  canAsk: boolean;
}> = ({ requests, categories, csrf, token, draft, canAsk }) => {
  const kept = valuesFor(draft, "/employment/reimburse");
  const was = (name: string) => text(kept, name) ?? "";
  return (
    <>
      <h2>Reimbursements</h2>
      <p class="muted">
        Spent your own money on something for us, like supplies for the stalls or fuel for a delivery? Ask for it
        back here. Once it's approved it's paid to the routing number on your file, and you're told by DM.
      </p>
      {requests.length === 0 ? (
        <Empty>You haven't asked for any.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Amount</th>
                <th>What for</th>
                <th>Status</th>
                <th>Asked</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr>
                  <td class="mono">#{request.id}</td>
                  <td>{formatMoney(request.amount)}</td>
                  <td>
                    {request.description}
                    <div class="muted small">{request.category}</div>
                    {request.decisionNote && request.status !== "paid" ? (
                      <div class="small">
                        <strong>{request.status === "denied" ? "Reason:" : "Note:"}</strong> {request.decisionNote}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    <Status request={request} />
                  </td>
                  <td>
                    <When ms={request.createdAt} dateOnly />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canAsk ? (
        <section class="manage">
          <details open={Object.keys(kept).length > 0}>
            <summary>Ask to be reimbursed</summary>
            <form method="post" action="/employment/reimburse" class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <input type="hidden" name="_action" value={token} />
              <label>
                How much
                <input type="text" name="amount" inputmode="numeric" autocomplete="off" required value={was("amount")} placeholder="250" />
              </label>
              <label>
                What for
                <input
                  type="text"
                  name="description"
                  autocomplete="off"
                  maxlength={300}
                  required
                  value={was("description")}
                  placeholder="Price labels and paper bags for Saturday's market"
                />
              </label>
              <label>
                Category
                <input
                  type="text"
                  name="category"
                  autocomplete="off"
                  maxlength={60}
                  required
                  list="reimbursement-categories"
                  value={was("category") || "Supplies"}
                />
              </label>
              <datalist id="reimbursement-categories">
                {categories.map((category) => (
                  <option value={category} />
                ))}
              </datalist>
              <label>
                Receipt <span class="muted">(optional)</span>
                <input type="text" name="receiptUrl" autocomplete="off" maxlength={500} value={was("receiptUrl")} placeholder="A link to a screenshot" />
              </label>
              <label>
                When you spent it <span class="muted">(optional)</span>
                <input type="text" name="spentAt" autocomplete="off" maxlength={20} value={was("spentAt")} placeholder="Today" />
                <span class="muted">DD/MMM/YYYY, like 18/OCT/2026.</span>
              </label>
              <button class="btn" type="submit">
                Send the request
              </button>
            </form>
          </details>
        </section>
      ) : null}
    </>
  );
};

const Table: FC<{ requests: Reimbursement[]; members: MemberNames }> = ({ requests, members }) => (
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Who</th>
          <th>Amount</th>
          <th>What for</th>
          <th>Status</th>
          <th>Asked</th>
        </tr>
      </thead>
      <tbody>
        {requests.map((request) => (
          <tr>
            <td class="mono">
              <a href={`/treasury/reimbursements/${request.id}`}>#{request.id}</a>
            </td>
            <td>
              {request.name || <Member id={request.userId} names={members} />}
            </td>
            <td>{formatMoney(request.amount)}</td>
            <td>
              <a href={`/treasury/reimbursements/${request.id}`}>{request.description}</a>
              <div class="muted small">{request.category}</div>
            </td>
            <td>
              <Status request={request} />
            </td>
            <td>
              <When ms={request.createdAt} dateOnly />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const ReimbursementsPage: FC<{ requests: Reimbursement[]; members: MemberNames }> = ({ requests, members }) => {
  const waiting = requests.filter((one) => one.status === "pending");
  const toPay = requests.filter((one) => one.status === "approved");
  const settled = requests.filter((one) => !REIMBURSEMENT_STATUS_META[one.status].open);
  return (
    <>
      <h1>Reimbursements</h1>
      <p class="sub">
        Money staff spent for us out of their own pockets, asked back with <code>/employment reimburse</code> or on
        their Your employment page. Approve it, then pay it: through Fleeca to the routing number on their file, or by
        hand. Paying records it on the <a href="/treasury/budget">Budget</a> under the category they gave.
      </p>
      {/* The two that need doing side by side; what's settled under both. */}
      <div class="columns even">
        <div class="col">
          <h2>Waiting for a decision</h2>
          {waiting.length === 0 ? <Empty>Nothing waiting.</Empty> : <Table requests={waiting} members={members} />}
        </div>
        <div class="col">
          <h2>Approved, to pay</h2>
          {toPay.length === 0 ? <Empty>Nothing to pay.</Empty> : <Table requests={toPay} members={members} />}
        </div>
        <div class="col span">
          <h2>Settled</h2>
          {settled.length === 0 ? <Empty>Nothing yet.</Empty> : <Table requests={settled} members={members} />}
        </div>
      </div>
    </>
  );
};

export const ReimbursementDetail: FC<{
  request: Reimbursement;
  members: MemberNames;
  csrf: string;
  canDecide: boolean;
  canPay: boolean;
  /** Their own, which they can't handle. */
  own: boolean;
  fleeca: boolean;
  routing: string | null;
  payToken: string;
  draft?: Draft | null;
}> = ({ request, members, csrf, canDecide, canPay, own, fleeca, routing, payToken, draft }) => {
  const kept = valuesFor(draft, `/treasury/reimbursements/${request.id}/decide`);
  return (
    <>
      <p class="crumbs">
        <a href="/treasury/reimbursements">Reimbursements</a> ›
      </p>
      <h1>
        {formatMoney(request.amount)} to {request.name || <Member id={request.userId} names={members} />}
      </h1>
      <p class="sub">
        <Status request={request} /> · Reimbursement #{request.id} · asked <When ms={request.createdAt} />
      </p>

      <dl class="record">
        <dt>What for</dt>
        <dd class="prewrap">{request.description}</dd>
        <dt>Category</dt>
        <dd>{request.category}</dd>
        <dt>Spent</dt>
        <dd>
          <When ms={request.spentAt} dateOnly />
        </dd>
        <dt>Receipt</dt>
        <dd>
          <Receipt url={request.receiptUrl} />
        </dd>
        <dt>Discord</dt>
        <dd>
          <Member id={request.userId} names={members} />
        </dd>
        {request.decidedBy ? (
          <>
            <dt>{request.status === "denied" ? "Denied by" : "Approved by"}</dt>
            <dd>
              <Member id={request.decidedBy} names={members} /> · <When ms={request.decidedAt} />
              {request.decisionNote ? <div class="prewrap">{request.decisionNote}</div> : null}
            </dd>
          </>
        ) : null}
        {request.paidBy ? (
          <>
            <dt>Paid by</dt>
            <dd>
              <Member id={request.paidBy} names={members} /> · <When ms={request.paidAt} /> ·{" "}
              {request.paidHow === "fleeca" ? "Fleeca transfer" : "by hand"}
              {request.expenseId ? <span class="muted"> · on the Budget as expense #{request.expenseId}</span> : null}
            </dd>
          </>
        ) : null}
      </dl>

      {own && REIMBURSEMENT_STATUS_META[request.status].open ? (
        <div class="callout" role="note">
          <p>This one's yours, so somebody else who looks after the treasury has to handle it.</p>
        </div>
      ) : null}

      {request.status === "pending" && canDecide && !own ? (
        <section class="manage">
          <h2>Decide</h2>
          <form method="post" action={`/treasury/reimbursements/${request.id}/decide`} class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <label>
              A note to them <span class="muted">(needed to deny)</span>
              <textarea name="note" rows={2} maxlength={500} placeholder="Why it's denied, or anything they should know.">
                {text(kept, "note") ?? ""}
              </textarea>
              <span class="muted">They're sent it by DM with the decision.</span>
            </label>
            <div class="row">
              <button class="btn primary" type="submit" name="decision" value="approve">
                Approve
              </button>
              <button class="btn danger" type="submit" name="decision" value="deny">
                Deny
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {request.status === "approved" && canPay && !own ? (
        <section class="manage">
          <h2>Pay it</h2>
          {fleeca ? (
            routing ? (
              <form method="post" action={`/treasury/reimbursements/${request.id}/pay`}>
                <input type="hidden" name="_csrf" value={csrf} />
                <input type="hidden" name="_action" value={payToken} />
                <input type="hidden" name="how" value="fleeca" />
                <button class="btn primary" type="submit">
                  Send {formatMoney(request.amount)} through Fleeca
                </button>
                <span class="muted small"> To <span class="mono">{routing}</span>, the routing number on their file.</span>
              </form>
            ) : (
              <p class="muted">There's no routing number on their file, so it can't go through Fleeca. Add one, or pay by hand.</p>
            )
          ) : (
            <p class="muted">Fleeca isn't connected, so pay it by hand and mark it here.</p>
          )}
          <details>
            <summary>Paid another way</summary>
            <form method="post" action={`/treasury/reimbursements/${request.id}/pay`} class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <input type="hidden" name="_action" value={payToken} />
              <input type="hidden" name="how" value="hand" />
              <p class="muted small">
                For money handed over in game or sent from the banking app. Nothing is sent from here; it's recorded on
                the Budget and they're told it's paid.
              </p>
              <button class="btn" type="submit">
                Mark it paid
              </button>
            </form>
          </details>
        </section>
      ) : null}
    </>
  );
};
