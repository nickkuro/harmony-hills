import type { FC } from "hono/jsx";
import { Empty, Tag, When } from "../layout.js";
import { formatMoney } from "../../treasury.js";
import { formatPercent, type BonusPeriod } from "../../salesBonus.js";
import { SALE_SOURCES, SALE_SOURCE_LABEL, type SalesBonusSettings } from "../../db/salesBonusStore.js";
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
        A share of what each opening takes, paid to the people who ran it. Each {what} is an opening; its sales are the
        payments the bank reported between its start and its end. Paid on the payroll run for the {per} it started in, on
        its own line, outside every ceiling.
      </p>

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
          <div class="l">Taken during them</div>
          <div class="s">{bonus.openings.reduce((sum, opening) => sum + opening.payments.length, 0)} payments</div>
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
                <th>Their openings took</th>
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
                <th>Sales</th>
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
                    {formatMoney(opening.sales)}
                    <div class="muted small">
                      {opening.payments.length === 1 ? "1 payment" : `${opening.payments.length} payments`}
                    </div>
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
        The bank only reports payments made through a payment link, so money wired straight to the account isn't counted.
        Attendance recorded or corrected later changes these figures until the {per} is paid.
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

const SettingsSummary: FC<{ settings: SalesBonusSettings }> = ({ settings }) => (
  <ul>
    <li>Openings: {settings.kinds.join(" and ")}s.</li>
    <li>Sales: {settings.sources.map((source) => SALE_SOURCE_LABEL[source].split(" (")[0]).join(", ")}.</li>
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
      <legend>What counts as a sale</legend>
      {SALE_SOURCES.map((source) => (
        <label class="inline">
          <input type="checkbox" name="sources" value={source} checked={settings.sources.includes(source) ? true : undefined} />{" "}
          {SALE_SOURCE_LABEL[source]}
        </label>
      ))}
      <span class="muted">Gifts, sponsors and paid votes never count.</span>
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
        <span class="muted">So the last openings' attendance is in. It's the whole run: wages and sales bonus together.</span>
      </label>
    </fieldset>
    <button class="btn" type="submit">
      Save
    </button>
  </form>
);
