import { formatPercent } from "../../salesBonus.js";
import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { formatMoney } from "../../treasury.js";
import { EMPTY_POSITION_PAY } from "../../types.js";
import type {
  PayrollExclusion,
  PayrollLine,
  DonationRow,
  PayrollPaymentRow,
  PayrollRunRow,
  PositionPay,
  TreasuryPeriod,
} from "../../types.js";

/** Payroll runs and incoming sales. Both behind the `treasury` feature. */

export const RunList: FC<{ runs: PayrollRunRow[] }> = ({ runs }) => (
  <>
    <h1>Payroll</h1>
    <p class="sub">
      Runs are tracked against calendar periods, so "has August been paid?" has an
      answer. <a href="/treasury/rates">The pay scale</a> sets what each position
      earns.
    </p>

    {runs.length === 0 ? (
      <Empty>
        No runs yet. Start one with <span class="mono">/treasury generate</span>.
      </Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Period</th>
              <th>People</th>
              <th>Total</th>
              <th>State</th>
              <th>Created</th>
              <th>Paid</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr>
                <td class="mono">
                  <a href={`/treasury/${run.id}`}>#{run.id}</a>
                </td>
                <td class="mono">{run.periodKey}</td>
                <td>{run.headcount}</td>
                <td>{formatMoney(run.totalAmount)}</td>
                <td>
                  <Tag tone={run.state === "paid" ? "ok" : "warn"}>{run.state}</Tag>
                </td>
                <td>
                  <When ms={run.createdAt} dateOnly />
                </td>
                <td>
                  <When ms={run.paidAt} dateOnly />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
);

/** Why somebody the roster holds is not on the run, said plainly. */
const EXCLUSION_META: Record<
  PayrollExclusion,
  { label: string; note: string }
> = {
  no_routing: {
    label: "No routing number",
    note: "They earned it, but there is nowhere to send it. Nothing for them goes in the CSV or through Fleeca until one is on their record.",
  },
  no_salary: {
    label: "No pay set for their position",
    note: "Their position has no rates on the pay scale, so the run cannot work out what they are owed.",
  },
  no_work: {
    label: "Nothing credited this period",
    note: "No shifts, meetings or events recorded against them inside the period.",
  },
  /* Nothing sets this today — a partner's hours are kept off the run by not
     being credited in the first place — but the reason exists, so it says
     something sensible rather than nothing if it ever arrives. */
  external: {
    label: "Working for a partner organisation",
    note: "Their hours that period were turned in on somebody else's behalf, so they are theirs to pay for rather than ours.",
  },
};

export interface FlaggedItem {
  href: string;
  what: string;
  detail: string;
}

/**
 * Everything worth a look before the money goes.
 *
 * A draft is the last quiet moment before real money moves, and it is the
 * moment somebody is actually thinking about who is owed what. Anything that
 * would make this run wrong belongs here rather than on a page they would have
 * to think to visit — somebody left out for want of a routing number is
 * invisible on the run itself, because being left out is precisely what it
 * means to not be on it.
 *
 * Applications are here for the same reason a step behind: somebody halfway
 * through being taken on has been working, and the run cannot pay a record
 * that does not exist yet.
 *
 * Only while it is a draft. Once it is settled this is history, and a list
 * recomputed from today would be answering a question nobody asked.
 */
const WorthALook: FC<{
  excluded: PayrollLine[];
  applications: FlaggedItem[];
}> = ({ excluded, applications }) => {
  const grouped = (Object.keys(EXCLUSION_META) as PayrollExclusion[])
    .map((reason) => ({
      reason,
      lines: excluded.filter((line) => line.excluded === reason),
    }))
    .filter((group) => group.lines.length > 0);

  if (grouped.length === 0 && applications.length === 0) {
    return (
      <>
        <h2>Worth a look</h2>
        <p class="muted">
          Nothing flagged. Everybody on the roster who earned something this
          period is on the run.
        </p>
      </>
    );
  }

  return (
    <>
      <h2>Worth a look before this is settled</h2>

      {grouped.map(({ reason, lines }) => (
        <div class="callout warn flagged">
          <strong>
            {EXCLUSION_META[reason].label} — {lines.length}{" "}
            {lines.length === 1 ? "person" : "people"} left off
          </strong>
          <p class="muted">{EXCLUSION_META[reason].note}</p>
          <ul class="flagged-list">
            {lines.map((line) => (
              <li>
                <a href={`/personnel/${line.applicationId}`}>{line.name}</a>
                <span class="muted">
                  {line.position}
                  {/* Only where the figure means something. With no rates set
                      the total is zero because nothing could be worked out,
                      not because nothing was earned. */}
                  {reason === "no_routing"
                    ? ` · ${formatMoney(line.amount)} would have been due`
                    : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {applications.length > 0 ? (
        <div class="callout flagged">
          <strong>Applications still open — {applications.length}</strong>
          <p class="muted">
            Somebody taken on part-way through the period has no record to pay
            against until their application is decided.
          </p>
          <ul class="flagged-list">
            {applications.map((item) => (
              <li>
                <a href={item.href}>{item.what}</a>
                <span class="muted">{item.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
};

export const RunDetail: FC<{
  run: PayrollRunRow;
  payments: PayrollPaymentRow[];
  /** Only for a draft: what somebody should see before settling it. */
  flagged: {
    excluded: PayrollLine[];
    applications: FlaggedItem[];
  } | null;
}> = ({ run, payments, flagged }) => (
  <>
    <h1>
      Payment run #{run.id} — {run.periodKey}
    </h1>
    <p class="sub">
      <Tag tone={run.state === "paid" ? "ok" : "warn"}>{run.state}</Tag> ·{" "}
      {run.headcount} people · {formatMoney(run.totalAmount)} ·{" "}
      {run.method ?? <span class="muted">not settled</span>}
    </p>

    {payments.length === 0 ? (
      <Empty>No lines on this run.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Routing</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => (
              <tr>
                <td>{payment.name}</td>
                <td class="mono">{payment.routingNumber}</td>
                <td>{formatMoney(payment.amount)}</td>
                <td>
                  <Tag
                    tone={
                      payment.status === "paid"
                        ? "ok"
                        : payment.status === "failed"
                          ? "bad"
                          : "warn"
                    }
                  >
                    {payment.status}
                  </Tag>
                </td>
                <td>{payment.failureReason ?? <span class="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}

    {/* Under the run rather than over it: the lines are what somebody came to
        read, and this is what they should read before settling them, which is
        the form directly below. */}
    {flagged ? (
      <WorthALook excluded={flagged.excluded} applications={flagged.applications} />
    ) : null}
  </>
);

/** Drafting a run, on the payroll list. */
export const DraftRun: FC<{
  period: TreasuryPeriod;
  csrf: string;
  token: string;
}> = ({ period, csrf, token }) => (
  <section class="manage">
    <h2>Draft a run</h2>
    <form method="post" action="/treasury/new">
      <input type="hidden" name="_csrf" value={csrf} />
      <input type="hidden" name="_action" value={token} />
      <label>
        Period
        <input
          type="text"
          name="period"
          autocomplete="off"
          placeholder={
            period === "monthly"
              ? "last · current · AUG/2026"
              : "last · current · 2026-W33"
          }
        />
      </label>
      <p class="muted">
        Blank means the period just gone. Drafting works out who is owed what and
        writes it down. No money moves until the run is settled.
      </p>
      <button class="btn" type="submit">
        Work it out
      </button>{" "}
      <a class="btn ghost" href="/treasury/send">
        Send a one-off payment
      </a>
    </form>
  </section>
);

/** The CSV, marking a run settled by hand, and throwing a draft away. */
export const SettleRun: FC<{
  run: PayrollRunRow;
  csrf: string;
  token: string;
  cancelToken: string;
  fleeca: boolean;
}> = ({ run, csrf, token, cancelToken, fleeca }) => (
  <section class="manage">
    <h2>Settle</h2>

    <p>
      <a class="btn ghost" href={`/treasury/${run.id}/csv`}>
        Download the bulk transfer CSV
      </a>
      {fleeca && run.state !== "paid" ? (
        <>
          {" "}
          <a class="btn ghost" href={`/treasury/${run.id}/pay`}>
            Pay it through Fleeca
          </a>
        </>
      ) : null}
    </p>

    {run.state === "paid" ? (
      <p class="muted">
        Already settled by {run.method === "api" ? "Fleeca" : "CSV upload"}.
        Nobody on it will come up again for {run.periodKey}.
      </p>
    ) : (
      <form method="post" action={`/treasury/${run.id}/confirm`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />
        <p class="muted">
          Upload the CSV to the banking app first. Confirming here records that
          it was paid; it doesn't move anything itself, and it can't be undone.
        </p>
        <label>
          Type the total to confirm: {formatMoney(run.totalAmount)}
          <input
            type="text"
            name="total"
            required
            autocomplete="off"
            inputmode="numeric"
            placeholder={String(run.totalAmount)}
          />
        </label>
        <button class="btn" type="submit">
          Mark it paid
        </button>
      </form>
    )}

    {/*
      Only a draft can be discarded, so the form isn't rendered for a settled
      run at all — a disabled button inviting somebody to try would be worse
      than not offering it.
    */}
    {run.state === "paid" ? null : (
      <details>
        <summary>Discard this draft</summary>
        <form method="post" action={`/treasury/${run.id}/cancel`}>
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={cancelToken} />
          <p class="muted">
            Throws the draft away. Nobody is marked paid and no money moves, so
            drafting the period again rebuilds it from current attendance — which
            is the point of doing this when a rate or a routing number was wrong.
          </p>
          <button class="btn ghost" type="submit">
            Discard draft #{run.id}
          </button>
        </form>
      </details>
    )}
  </section>
);

/**
 * The last page before money leaves the account.
 *
 * Everything it shows is there to make an obvious mistake visible: the lines
 * that will be paid, what the account holds right now, and the total, which has
 * to be typed back before the button does anything.
 */
export const PayRunPreview: FC<{
  run: PayrollRunRow;
  lines: PayrollPaymentRow[];
  total: number;
  balance: number | null;
  balanceError: string | null;
  csrf: string;
  token: string;
}> = ({ run, lines, total, balance, balanceError, csrf, token }) => (
  <>
    <h1>Pay run #{run.id} through Fleeca</h1>
    <p class="sub">
      {run.periodKey} · {lines.length} to pay · {formatMoney(total)}
    </p>

    <div class="callout bad">
      <strong>This sends real money as soon as you confirm it.</strong> There is
      no undo, and no second screen after this one.
    </div>

    {balance === null ? (
      <p class="muted">
        Couldn't read the account balance{balanceError ? `: ${balanceError}` : ""}.
        Worth checking it by hand before sending.
      </p>
    ) : balance < total ? (
      <div class="callout bad">
        The account holds {formatMoney(balance)}, which is less than{" "}
        {formatMoney(total)}. Some of these transfers will fail.
      </div>
    ) : (
      <p class="muted">
        Account holds {formatMoney(balance)} now, {formatMoney(balance - total)}{" "}
        after.
      </p>
    )}

    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Routing</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr>
              <td>{line.name}</td>
              <td class="mono">{line.routingNumber}</td>
              <td>{formatMoney(line.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    <section class="manage">
      <form method="post" action={`/treasury/${run.id}/pay`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />
        <label>
          Type the total to send: {formatMoney(total)}
          <input
            type="text"
            name="total"
            required
            autocomplete="off"
            inputmode="numeric"
          />
        </label>
        <button class="btn danger" type="submit">
          Send {formatMoney(total)}
        </button>{" "}
        <a class="btn ghost" href={`/treasury/${run.id}`}>
          Back
        </a>
      </form>
    </section>
  </>
);

/** Asking for a one-off payment. Nothing here moves money. */
export const SendForm: FC<{ csrf: string; fleeca: boolean }> = ({
  csrf,
  fleeca,
}) => (
  <>
    <h1>Send a one-off payment</h1>
    <p class="sub">
      A bonus, an expense, a reimbursement. Not salary: it doesn't count towards
      a period and won't drop anyone from the next payroll run.
    </p>

    {fleeca ? (
      <section class="manage">
        <form method="post" action="/treasury/send/preview">
          <input type="hidden" name="_csrf" value={csrf} />
          <label>
            Amount in whole dollars
            <input
              type="text"
              name="amount"
              required
              autocomplete="off"
              inputmode="numeric"
            />
          </label>
          <label>
            Routing number
            <input type="text" name="routing" autocomplete="off" maxlength={32} />
          </label>
          <label>
            Or a Discord user ID, to use the number on their record
            <input
              type="text"
              name="user_id"
              autocomplete="off"
              inputmode="numeric"
            />
          </label>
          <label>
            What it's for
            <input type="text" name="reason" autocomplete="off" maxlength={200} />
          </label>
          <p class="muted">
            A routing number typed here wins over the one on a record. You'll see
            a confirmation before anything is sent.
          </p>
          <button class="btn" type="submit">
            Check it
          </button>
        </form>
      </section>
    ) : (
      <p class="muted">
        Fleeca isn't connected, so payments can't be sent from here. Use{" "}
        <span class="mono">/treasury send</span> in Discord for a one-row CSV
        instead.
      </p>
    )}
  </>
);

/** The confirmation for a one-off payment, after the routing has been resolved. */
export const SendPreview: FC<{
  routing: string;
  from: string;
  amount: number;
  reason: string;
  userId: string | null;
  recipientName: string | null;
  balance: number | null;
  balanceError: string | null;
  csrf: string;
  token: string;
}> = ({
  routing,
  from,
  amount,
  reason,
  userId,
  recipientName,
  balance,
  balanceError,
  csrf,
  token,
}) => (
  <>
    <h1>Confirm payment</h1>

    <div class="callout bad">
      <strong>This sends {formatMoney(amount)} as soon as you confirm it.</strong>{" "}
      There is no undo.
    </div>

    <dl class="record">
      <dt>Amount</dt>
      <dd>{formatMoney(amount)}</dd>
      <dt>To</dt>
      <dd class="mono">
        {routing} <span class="muted">({from})</span>
      </dd>
      {recipientName ? (
        <>
          <dt>Name on the account</dt>
          <dd>{recipientName}</dd>
        </>
      ) : null}
      <dt>For</dt>
      <dd>{reason}</dd>
    </dl>

    {balance === null ? (
      <p class="muted">
        Couldn't read the account balance{balanceError ? `: ${balanceError}` : ""}.
      </p>
    ) : balance < amount ? (
      <div class="callout bad">
        The account holds only {formatMoney(balance)}. This will likely fail.
      </div>
    ) : (
      <p class="muted">
        Account holds {formatMoney(balance)} now, {formatMoney(balance - amount)}{" "}
        after.
      </p>
    )}

    <section class="manage">
      <form method="post" action="/treasury/send">
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />
        <input type="hidden" name="routing" value={routing} />
        <input type="hidden" name="reason" value={reason} />
        <input type="hidden" name="user_id" value={userId ?? ""} />
        {/*
          The authoritative figure, carried through from the preview. The typed
          box below is compared against it, so a slip at the last step sends
          nothing rather than the wrong amount.
        */}
        <input type="hidden" name="previewed" value={amount} />
        <label>
          Type the amount to confirm: {amount}
          <input
            type="text"
            name="amount"
            required
            autocomplete="off"
            inputmode="numeric"
          />
        </label>
        <button class="btn danger" type="submit">
          Send {formatMoney(amount)}
        </button>{" "}
        <a class="btn ghost" href="/treasury/send">
          Start again
        </a>
      </form>
    </section>
  </>
);

export const DonationList: FC<{
  donations: DonationRow[];
  total: number;
  threshold: number;
  flaggedOnly: boolean;
}> = ({ donations, total, threshold, flaggedOnly }) => (
  <>
    <h1>Sales</h1>
    <p class="sub">
      {formatMoney(total)} received in total. Flagging at {formatMoney(threshold)}.
      Only payments made through a payment link are visible here.
    </p>

    <div class="filters">
      <a href="/donations" aria-current={flaggedOnly ? undefined : "page"}>
        All
      </a>
      <a href="/donations/flagged" aria-current={flaggedOnly ? "page" : undefined}>
        🚩 Flagged
      </a>
    </div>

    {donations.length === 0 ? (
      <Empty>Nothing recorded.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Amount</th>
              <th>From</th>
              <th>Routing</th>
              <th>Reference</th>
              <th>State</th>
              <th>Paid</th>
            </tr>
          </thead>
          <tbody>
            {donations.map((donation) => (
              <tr>
                <td>{formatMoney(donation.amount)}</td>
                <td>{donation.payerName ?? <span class="muted">unknown</span>}</td>
                <td class="mono">
                  {donation.payerRouting ?? <span class="muted">—</span>}
                </td>
                <td>{donation.description ?? <span class="muted">—</span>}</td>
                <td>
                  {donation.mode !== "live" ? (
                    <Tag>sandbox</Tag>
                  ) : donation.flagged ? (
                    donation.reviewedAt ? (
                      <Tag tone="ok">reviewed</Tag>
                    ) : (
                      <Tag tone="warn">🚩 needs review</Tag>
                    )
                  ) : (
                    <Tag tone="ok">received</Tag>
                  )}
                </td>
                <td>
                  <When ms={donation.paidAt ?? donation.seenAt} dateOnly />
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
// The pay scale
// ---------------------------------------------------------------------------

/** One position's row on the rates page, with its own save button. */
const RateRow: FC<{
  position: string;
  pay: PositionPay;
  csrf: string;
  per: string;
}> = ({ position, pay, csrf, per }) => (
  <details>
    <summary>
      {position} — {summarisePay(pay, per)}
    </summary>
    <form method="post" action="/treasury/rates">
      <input type="hidden" name="_csrf" value={csrf} />
      <input type="hidden" name="position" value={position} />

      <fieldset>
        <legend>Earned per thing attended</legend>
        <label>
          Per shift
          <input type="text" name="shiftRate" inputmode="numeric" value={String(pay.shiftRate)} />
        </label>
        <label>
          Per event
          <input type="text" name="eventRate" inputmode="numeric" value={String(pay.eventRate)} />
        </label>
        <label>
          Per meeting
          <input
            type="text"
            name="meetingRate"
            inputmode="numeric"
            value={String(pay.meetingRate)}
          />
        </label>
        <label>
          Per application closed
          <input
            type="text"
            name="applicationRate"
            inputmode="numeric"
            value={String(pay.applicationRate)}
          />
          <span class="muted">
            Paid to whoever claimed it, when they are also the one who closed it.
          </span>
        </label>
      </fieldset>

      <fieldset>
        <legend>Ceilings per {per} — 0 means uncapped</legend>
        <label>
          Shift and event pay combined
          <input
            type="text"
            name="attendanceCap"
            inputmode="numeric"
            value={String(pay.attendanceCap)}
          />
          <span class="muted">
            The agreed weekly maximum. Three shifts at the rate above should come to
            this figure.
          </span>
        </label>
        <label>
          Meeting pay
          <input
            type="text"
            name="meetingCap"
            inputmode="numeric"
            value={String(pay.meetingCap)}
          />
        </label>
        <label>
          Application pay
          <input
            type="text"
            name="applicationCap"
            inputmode="numeric"
            value={String(pay.applicationCap)}
          />
        </label>
      </fieldset>

      <fieldset>
        <legend>Sales bonus</legend>
        <label>
          Share of each opening's sales, in percent
          <input type="text" name="salesShare" inputmode="decimal" value={String(pay.salesShare)} />
          <span class="muted">
            Paid to whoever of this position worked the opening, on top of the rest and outside every ceiling. 0 for
            none. See <a href="/treasury/bonus">Sales bonus</a> for what counts.
          </span>
        </label>
      </fieldset>

      <button class="btn" type="submit">
        Save {position}
      </button>
    </form>
  </details>
);

/** A one-line reading of a position's scale, for the collapsed summary. */
function summarisePay(pay: PositionPay, per: string): string {
  const parts: string[] = [];
  if (pay.shiftRate > 0) parts.push(`${formatMoney(pay.shiftRate)}/shift`);
  if (pay.eventRate > 0) parts.push(`${formatMoney(pay.eventRate)}/event`);
  if (pay.meetingRate > 0) parts.push(`${formatMoney(pay.meetingRate)}/meeting`);
  if (pay.applicationRate > 0) {
    parts.push(`${formatMoney(pay.applicationRate)}/application`);
  }
  if (pay.salesShare > 0) parts.push(`${formatPercent(pay.salesShare)} of sales`);
  if (parts.length === 0) return "nothing set — nobody in this position is paid";

  const summary = parts.join(" · ");
  return pay.attendanceCap > 0
    ? `${summary} · max ${formatMoney(pay.attendanceCap)}/${per}`
    : summary;
}

/**
 * The pay scale, position by position.
 *
 * Its own page rather than a row in the settings table: `positionPay` is a map
 * of objects with seven figures each, and the declarative `configFields` table
 * can only describe one scalar per key.
 */
export const RatesPage: FC<{
  period: TreasuryPeriod;
  positions: string[];
  scale: Record<string, PositionPay>;
  overrides: { userId: string; name: string; amount: number; id: number }[];
  minMinutes: number;
  csrf: string;
  /** Nicknames for whoever is on a personal rate. */
  members: MemberNames;
  /** Whether they may change rates, or only read them. */
  canEdit?: boolean;
}> = ({ period, positions, scale, overrides, minMinutes, csrf, members, canEdit = true }) => {
  const per = period === "weekly" ? "week" : "month";

  return (
    <>
      <h1>Pay scale</h1>
      <p class="sub">
        Pay is earned per shift, meeting, event and application closed — not a flat
        wage. Runs are drawn up per calendar {per}.
      </p>

      <div class="callout warn">
        Shifts and events share one ceiling, because the agreed maximum covers them
        together. Meetings are paid <strong>on top</strong> of it, so leaving the
        meeting ceiling at 0 means meeting pay is unlimited.
      </div>

      <h2>By position</h2>
      <section class="manage">
        {positions.map((position) => (
          canEdit ? (
            <RateRow
              position={position}
              pay={scale[position] ?? EMPTY_POSITION_PAY}
              csrf={csrf}
              per={per}
            />
          ) : (
            <p>
              {position} — {summarisePay(scale[position] ?? EMPTY_POSITION_PAY, per)}
            </p>
          )
        ))}
      </section>

      <h2>Personal rates</h2>
      <p class="sub">
        An agreed personal figure <strong>replaces</strong> the calculation above
        rather than adding to it, so somebody on one draws exactly that and no
        per-shift pay. Set with <span class="mono">/treasury override</span>.
      </p>
      {overrides.length === 0 ? (
        <Empty>Nobody is on a personal rate.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Who</th>
                <th>Per {per}</th>
              </tr>
            </thead>
            <tbody>
              {overrides.map((row) => (
                <tr>
                  <td>
                    <a href={`/personnel/${row.id}`}>{row.name}</a>
                    <div class="muted tiny">
                      <Member id={row.userId} names={members} />
                    </div>
                  </td>
                  <td>{formatMoney(row.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Attendance floor</h2>
      <p class="sub">
        Currently <strong>{minMinutes}</strong> credited minute(s) before attendance
        pay is earned. It gates shift, event and meeting pay only — application pay
        is unaffected, since Human Resources earns it without attending anything.
        Change it under <a href="/settings/treasury">Payroll settings</a>.
      </p>
    </>
  );
};
