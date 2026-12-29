import type { FC } from "hono/jsx";
import { Empty, Tag, When } from "../layout.js";
import { formatMoney } from "../../treasury.js";
import { formatPercent, type BonusOpening, type BonusPeriod } from "../../salesBonus.js";
import type { SalesBonusSettings } from "../../db/salesBonusStore.js";
import type { PeriodBounds } from "../../periods.js";

/**
 * Treasury → Sales bonus: each opening in a pay period, what it took, and who
 * earns what from it; a total per person, as payroll will pay it; and how
 * it's all worked out, with payroll's timer.
 */

export const SalesBonusPage: FC<{
  bonus: BonusPeriod;
  bounds: PeriodBounds;
  previous: PeriodBounds;
  next: PeriodBounds | null;
  shares: { position: string; percent: number }[];
  per: string;
  canManage: boolean;
  canPay: boolean;
  fleeca: boolean;
  payrollChannel: boolean;
  csrf: string;
}> = ({ bonus, bounds, previous, next, shares, per, canManage, canPay, fleeca, payrollChannel, csrf }) => {
  const settings = bonus.settings;
  const totals = [...bonus.totals.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  const what = settings.kinds.length === 2 ? "shift or event" : settings.kinds[0] === "event" ? "event" : "shift";
  return (
    <>
      <h1>Sales bonus</h1>
      <p class="sub">
        A share of what each opening takes, paid to the people who ran it. Each {what} is an opening. The bot reads the bank
        balance as it starts and ends; afterwards somebody counts the till and enters the figure with a screenshot, and the
        bonus is paid on that count. It goes on the payroll run for the {per} the opening started in, on its own line,
        outside every ceiling.
      </p>
      {bonus.uncounted > 0 ? (
        <div class="callout warn">
          <p>
            <strong>
              {bonus.uncounted === 1 ? "One opening hasn't" : `${bonus.uncounted} openings haven't`} been counted
            </strong>
            , so {bonus.uncounted === 1 ? "it pays" : "they pay"} no bonus yet. Count {bonus.uncounted === 1 ? "it" : "them"} before
            payroll runs.
          </p>
        </div>
      ) : null}

      {shares.length === 0 ? (
        <div class="callout warn">
          <p>
            No position has a share yet. Give one on the <a href="/treasury/rates">pay scale</a>: General Manager, 30%, say.
          </p>
        </div>
      ) : (
        <p class="muted">
          Shares: {shares.map((share) => `${share.position} ${formatPercent(share.percent)}`).join(" · ")}.{" "}
          {settings.split
            ? "Where more than one of a position works an opening, they split its share."
            : "Each of a position who works an opening takes the full share."}
        </p>
      )}

      <nav class="report-pick">
        <a class="btn ghost small" href={`/treasury/bonus?period=${previous.key}`}>
          ← {previous.label}
        </a>
        <strong>{bounds.label}</strong>
        {next ? (
          <a class="btn ghost small" href={`/treasury/bonus?period=${next.key}`}>
            {next.label} →
          </a>
        ) : null}
      </nav>

      <div class="tiles">
        <div class="tile blue">
          <div class="n">{bonus.openings.length}</div>
          <div class="l">Openings</div>
          <div class="s">{settings.kinds.join(" and ")}s that weren't cancelled</div>
        </div>
        <div class="tile green">
          <div class="n">{formatMoney(bonus.sales)}</div>
          <div class="l">Counted takings</div>
          <div class="s">
            {bonus.openings.filter((opening) => opening.counted !== null).length} of {bonus.openings.length} counted
          </div>
        </div>
        <div class="tile gold">
          <div class="n">{formatMoney(bonus.paid)}</div>
          <div class="l">Bonus earned</div>
          <div class="s">{totals.length === 1 ? "1 person" : `${totals.length} people`}</div>
        </div>
      </div>

      <h2>Who earns what</h2>
      {totals.length === 0 ? (
        <Empty>Nobody has earned a sales bonus in {bounds.label} yet.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Who</th>
                <th>Position</th>
                <th>Openings</th>
                <th>Their openings' takings</th>
                <th>Bonus</th>
              </tr>
            </thead>
            <tbody>
              {totals.map((total) => (
                <tr>
                  <td>{total.name}</td>
                  <td>
                    {total.position} <span class="muted">· {formatPercent(total.percent)}</span>
                  </td>
                  <td>{total.openings}</td>
                  <td>{formatMoney(total.sales)}</td>
                  <td>
                    <strong>{formatMoney(total.amount)}</strong>
                    {total.shared ? <span class="muted small"> shared</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Openings</h2>
      {bonus.openings.length === 0 ? (
        <Empty>No openings in {bounds.label}.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Opening</th>
                <th>When</th>
                <th>Counted</th>
                <th>Bank balance</th>
                <th>Worked it</th>
              </tr>
            </thead>
            <tbody>
              {bonus.openings.map((opening) => (
                <tr>
                  <td>
                    <a href={`/${opening.kind === "event" ? "events" : "shifts"}/${opening.shiftId}`}>{opening.title}</a>
                  </td>
                  <td>
                    <When ms={opening.startsAt} />
                    <div class="muted small">until <When ms={opening.endsAt} /></div>
                  </td>
                  <td>
                    {opening.counted !== null ? (
                      <a href={`/treasury/bonus/openings/${opening.shiftId}`}>{formatMoney(opening.counted)}</a>
                    ) : opening.endsAt <= Date.now() ? (
                      <a class="btn small" href={`/treasury/bonus/openings/${opening.shiftId}`}>
                        Count it
                      </a>
                    ) : (
                      <span class="muted">Not over yet</span>
                    )}
                  </td>
                  <td>
                    <BalanceChange opening={opening} />
                  </td>
                  <td>
                    {opening.workers.length === 0 ? (
                      <span class="muted">No attendance recorded yet</span>
                    ) : (
                      opening.workers.map((worker) => (
                        <div>
                          {worker.name}
                          {worker.amount > 0 ? (
                            <>
                              {" "}
                              <Tag tone="ok">
                                {formatMoney(worker.amount)}
                                {worker.sharedWith > 1 ? ` · ${formatPercent(worker.percent)} ÷ ${worker.sharedWith}` : ` · ${formatPercent(worker.percent)}`}
                              </Tag>
                            </>
                          ) : worker.percent > 0 ? (
                            <span class="muted small"> · nothing taken</span>
                          ) : null}
                        </div>
                      ))
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p class="muted small">
        The balance change is a check, not the takings: payroll, refunds or anything else sent or received during an opening
        moves it too. Counts and attendance recorded later change these figures until the {per} is paid.
      </p>

      <section class="manage">
        <h2>How it's worked out</h2>
        {canManage ? <SettingsForm settings={settings} canPay={canPay} fleeca={fleeca} per={per} csrf={csrf} /> : <SettingsSummary settings={settings} />}
        {settings.auto !== "off" && !payrollChannel ? (
          <p class="muted">No payroll channel is set, so the automatic runs happen without a word in Discord.</p>
        ) : null}
      </section>
    </>
  );
};

const autoWords = (settings: SalesBonusSettings): string =>
  settings.auto === "off"
    ? "Payroll is run by hand."
    : `${settings.autoDelayHours} hours after each pay period ends, payroll is ${settings.auto === "pay" ? "drafted and sent through Fleeca" : "drafted for somebody to pay"}.`;

const signed = (amount: number): string => (amount < 0 ? `−${formatMoney(-amount)}` : `+${formatMoney(amount)}`);

const BalanceChange: FC<{ opening: BonusOpening }> = ({ opening }) =>
  opening.balanceChange !== null ? (
    <>
      {signed(opening.balanceChange)}
      <div class="muted small">
        {formatMoney(opening.startBalance!)} → {formatMoney(opening.endBalance!)}
      </div>
    </>
  ) : opening.startBalance !== null ? (
    <span class="muted small">
      {formatMoney(opening.startBalance)} at the start{opening.endsAt <= Date.now() ? "; not read at the end" : ""}
    </span>
  ) : (
    <span class="muted small">{opening.startsAt <= Date.now() ? "Not read" : "—"}</span>
  );

const SettingsSummary: FC<{ settings: SalesBonusSettings }> = ({ settings }) => (
  <ul>
    <li>Openings: {settings.kinds.join(" and ")}s.</li>
    <li>{autoWords(settings)}</li>
  </ul>
);

const SettingsForm: FC<{ settings: SalesBonusSettings; canPay: boolean; fleeca: boolean; per: string; csrf: string }> = ({
  settings,
  canPay,
  fleeca,
  per,
  csrf,
}) => (
  <form method="post" action="/treasury/bonus/settings" class="stacked">
    <input type="hidden" name="_csrf" value={csrf} />
    <fieldset>
      <legend>What counts as an opening</legend>
      <label class="inline">
        <input type="checkbox" name="kinds" value="shift" checked={settings.kinds.includes("shift") ? true : undefined} /> Shifts
      </label>
      <label class="inline">
        <input type="checkbox" name="kinds" value="event" checked={settings.kinds.includes("event") ? true : undefined} /> Events
      </label>
    </fieldset>
    <fieldset>
      <legend>More than one of a position on an opening</legend>
      <label class="inline">
        <input type="radio" name="split" value="1" checked={settings.split ? true : undefined} /> They split the share
        (two managers on a 30% share take 15% each)
      </label>
      <label class="inline">
        <input type="radio" name="split" value="0" checked={settings.split ? undefined : true} /> Each takes the full share
      </label>
    </fieldset>
    <fieldset>
      <legend>Payroll on a timer</legend>
      <label class="inline">
        <input type="radio" name="auto" value="off" checked={settings.auto === "off" ? true : undefined} /> Off: run it by hand
      </label>
      <label class="inline">
        <input type="radio" name="auto" value="draft" checked={settings.auto === "draft" ? true : undefined} /> Draft it each{" "}
        {per} for somebody to check and pay
      </label>
      <label class="inline">
        <input
          type="radio"
          name="auto"
          value="pay"
          checked={settings.auto === "pay" ? true : undefined}
          disabled={!canPay || !fleeca ? true : undefined}
        />{" "}
        Draft it and send it through Fleeca
        {!fleeca ? <span class="muted"> (needs a Fleeca API key)</span> : !canPay ? <span class="muted"> (needs Run payroll and send money)</span> : null}
      </label>
      <label>
        Hours to wait after the {per} ends
        <input type="text" name="delay_hours" inputmode="numeric" value={String(settings.autoDelayHours)} />
        <span class="muted">
          Time to count the last openings and record their attendance. It's the whole run: wages and sales bonus together. An
          opening counted after its {per} is paid gets no bonus from the run.
        </span>
      </label>
    </fieldset>
    <button class="btn" type="submit">
      Save
    </button>
  </form>
);

/** One opening: its balance either end, the payments the bank saw, and the count. */
export const OpeningPage: FC<{
  opening: BonusOpening;
  countedBy: string | null;
  canCount: boolean;
  locked: boolean;
  csrf: string;
}> = ({ opening, countedBy, canCount, locked, csrf }) => (
  <>
    <p class="crumbs">
      <a href="/treasury/bonus">Sales bonus</a> ›
    </p>
    <h1>
      {opening.title} {opening.counted !== null ? <Tag tone="ok">Counted</Tag> : <Tag tone="warn">Not counted</Tag>}
    </h1>
    <p class="sub">
      <When ms={opening.startsAt} /> until <When ms={opening.endsAt} /> ·{" "}
      <a href={`/${opening.kind === "event" ? "events" : "shifts"}/${opening.shiftId}`}>the {opening.kind}</a>
    </p>

    <dl class="record">
      <dt>Balance at the start</dt>
      <dd>{opening.startBalance === null ? <span class="muted">Not read</span> : formatMoney(opening.startBalance)}</dd>
      <dt>Balance at the end</dt>
      <dd>{opening.endBalance === null ? <span class="muted">Not read</span> : formatMoney(opening.endBalance)}</dd>
      <dt>Change</dt>
      <dd>
        {opening.balanceChange === null ? "—" : signed(opening.balanceChange)}
        <span class="muted small"> · anything sent or received in that time moves it, not only sales</span>
      </dd>
      <dt>Payment links paid</dt>
      <dd>
        {formatMoney(opening.linkTotal)}{" "}
        <span class="muted small">
          · {opening.payments.length === 1 ? "1 payment" : `${opening.payments.length} payments`} the bank reported
        </span>
      </dd>
      <dt>Counted</dt>
      <dd>
        {opening.counted === null ? (
          <span class="muted">Not yet</span>
        ) : (
          <>
            <strong>{formatMoney(opening.counted)}</strong>
            {countedBy ? <span class="muted"> · by {countedBy}</span> : null}
            {opening.countedAt ? (
              <span class="muted">
                {" "}
                · <When ms={opening.countedAt} />
              </span>
            ) : null}
          </>
        )}
      </dd>
      {opening.note ? (
        <>
          <dt>Note</dt>
          <dd class="prewrap">{opening.note}</dd>
        </>
      ) : null}
    </dl>

    {opening.hasTill ? (
      <figure class="till-shot">
        <a href={`/treasury/bonus/openings/${opening.shiftId}/till`}>
          <img src={`/treasury/bonus/openings/${opening.shiftId}/till`} alt={`The till at the end of ${opening.title}`} />
        </a>
        <figcaption class="muted small">The till at the end</figcaption>
      </figure>
    ) : null}

    <h2>Who earns what</h2>
    {opening.workers.length === 0 ? (
      <Empty>No attendance recorded for it yet.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Who</th>
              <th>Share</th>
              <th>Bonus</th>
            </tr>
          </thead>
          <tbody>
            {opening.workers.map((worker) => (
              <tr>
                <td>
                  {worker.name}
                  {worker.position ? <span class="muted"> · {worker.position}</span> : null}
                </td>
                <td>
                  {worker.percent > 0
                    ? worker.sharedWith > 1
                      ? `${formatPercent(worker.percent)} ÷ ${worker.sharedWith}`
                      : formatPercent(worker.percent)
                    : "—"}
                </td>
                <td>{worker.amount > 0 ? formatMoney(worker.amount) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}

    {canCount ? (
      locked ? (
        <p class="muted">Payroll for this period has been paid, so the count can't change now.</p>
      ) : opening.startsAt > Date.now() ? null : (
        <section class="manage">
          <h2>{opening.counted === null ? "Count it" : "Change the count"}</h2>
          <form method="post" action={`/treasury/bonus/openings/${opening.shiftId}/count`} enctype="multipart/form-data" class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <label>
              What the till took, in dollars
              <input type="text" name="amount" inputmode="numeric" required value={opening.counted === null ? "" : String(opening.counted)} />
            </label>
            <label>
              Screenshot of the till
              <input type="file" name="till" accept="image/png,image/jpeg,image/webp" required={opening.hasTill ? undefined : true} />
              <span class="muted">{opening.hasTill ? "Leave empty to keep the one already here." : "PNG, JPEG or WebP, up to 10 MB."}</span>
            </label>
            <label>
              Note
              <textarea name="note" rows={2} maxlength={500}>
                {opening.note ?? ""}
              </textarea>
              <span class="muted">Anything that explains a gap between the count and the balance.</span>
            </label>
            <button class="btn" type="submit">
              Save the count
            </button>
          </form>
        </section>
      )
    ) : null}
  </>
);
