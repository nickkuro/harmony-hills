import type { FC } from "hono/jsx";
import { IN_SOURCE_LABEL, type MonthBounds, type MonthReport } from "../../moneyReport.js";
import { formatDay } from "../../dates.js";
import { formatMoney } from "../../treasury.js";

/** A month of money: in by where it came from, out by payroll and spending, and the year so far. */

const signed = (amount: number) => (amount < 0 ? `−${formatMoney(-amount)}` : formatMoney(amount));

export const MoneyReportPage: FC<{
  report: MonthReport;
  months: MonthBounds[];
  previous: MonthBounds;
  next: MonthBounds | null;
  current: boolean;
}> = ({ report, months, previous, next, current }) => {
  const { bounds } = report;
  const last = report.trend.at(-2) ?? null;
  const peak = Math.max(1, ...report.trend.map((row) => Math.max(row.in, row.out)));
  return (
    <div class="money-report">
      <h1>Money in {bounds.label}</h1>
      <p class="sub">
        What came into the account and from where, what went out, and how the year's gone. The same arithmetic as the{" "}
        <a href="/treasury/budget">budget</a>: money in is what reached Fleeca, less anything refunded.
      </p>

      <form method="get" action="/treasury/report" class="report-pick">
        <a class="btn ghost small" href={`/treasury/report?month=${previous.key}`} aria-label={`Back to ${previous.label}`}>
          ← {previous.label}
        </a>
        <select name="month" aria-label="Month">
          {months.map((month) => (
            <option value={month.key} selected={month.key === bounds.key ? true : undefined}>
              {month.label}
            </option>
          ))}
        </select>
        <button class="btn ghost small" type="submit">
          Show
        </button>
        {next ? (
          <a class="btn ghost small" href={`/treasury/report?month=${next.key}`} aria-label={`On to ${next.label}`}>
            {next.label} →
          </a>
        ) : null}
        <a class="btn small" href={`/treasury/report.csv?month=${bounds.key}`} download>
          Download as a spreadsheet (CSV)
        </a>
      </form>
      {current ? <p class="muted small">This month isn't over yet, so this is how it stands so far.</p> : null}

      <div class="tiles">
        <div class="tile green">
          <div class="n">{formatMoney(report.in)}</div>
          <div class="l">In</div>
          <div class="s">
            {report.incoming.length} payment{report.incoming.length === 1 ? "" : "s"}
            {report.given > 0 ? `, ${formatMoney(report.given)} of it gifts` : ""}
          </div>
        </div>
        <div class="tile gold">
          <div class="n">{formatMoney(report.out)}</div>
          <div class="l">Out</div>
          <div class="s">Payroll and spending</div>
        </div>
        <div class={report.net >= 0 ? "tile blue" : "tile red"}>
          <div class="n">{signed(report.net)}</div>
          <div class="l">{report.net >= 0 ? "Ahead" : "Behind"}</div>
          <div class="s">
            {last ? `${last.bounds.label}: ${signed(last.net)}` : "In less out"}
          </div>
        </div>
      </div>

      <div class="report-cols">
        <section class="report-section">
          <h2>In</h2>
          {report.bySource.length === 0 ? (
            <p class="muted">Nothing came in.</p>
          ) : (
            <table class="report-table">
              <tbody>
                {report.bySource.map((row) => (
                  <tr>
                    <td>{IN_SOURCE_LABEL[row.source]}</td>
                    <td class="muted small">{row.count}</td>
                    <td class="num">{formatMoney(row.total)}</td>
                  </tr>
                ))}
                <tr class="total">
                  <td>In</td>
                  <td class="muted small">{report.incoming.length}</td>
                  <td class="num">{formatMoney(report.in)}</td>
                </tr>
              </tbody>
            </table>
          )}
          {report.refunds.sent > 0 ? (
            <p class="muted small">
              {report.refunds.sent === 1 ? "One refund" : `${report.refunds.sent} refunds`} sent this month,{" "}
              {formatMoney(report.refunds.sentTotal)}: already taken off what came in.
            </p>
          ) : null}
          {report.refunds.owedNow > 0 ? (
            <p class="callout warn small">
              {report.refunds.owedNow === 1 ? "One refund" : `${report.refunds.owedNow} refunds`} still to send,{" "}
              {formatMoney(report.refunds.owedTotal)}, on <a href="/treasury/refunds">Refunds</a>.
            </p>
          ) : null}
        </section>

        <section class="report-section">
          <h2>Out</h2>
          <table class="report-table">
            <tbody>
              {report.payroll.length === 0 ? (
                <tr>
                  <td>Payroll</td>
                  <td class="muted small">No runs paid</td>
                  <td class="num">{formatMoney(0)}</td>
                </tr>
              ) : (
                report.payroll.map((run) => (
                  <tr>
                    <td>
                      <a href={`/treasury/${run.id}`}>Payroll, {run.periodKey}</a>
                    </td>
                    <td class="muted small">
                      {run.headcount} people · paid {formatDay(run.paidAt)}
                    </td>
                    <td class="num">{formatMoney(run.total)}</td>
                  </tr>
                ))
              )}
              {report.expenses.map((line) => {
                const over = line.target !== null && line.spent > line.target;
                return (
                  <tr class={over ? "over" : undefined}>
                    <td>{line.category}</td>
                    <td class="muted small">
                      {line.count} receipt{line.count === 1 ? "" : "s"}
                      {line.target !== null ? (
                        <>
                          {" "}
                          · budget {formatMoney(line.target)}
                          {over ? <strong class="tone-bad"> · {formatMoney(line.spent - line.target)} over</strong> : null}
                        </>
                      ) : null}
                    </td>
                    <td class="num">{formatMoney(line.spent)}</td>
                  </tr>
                );
              })}
              <tr class="total">
                <td>Out</td>
                <td />
                <td class="num">{formatMoney(report.out)}</td>
              </tr>
            </tbody>
          </table>
          {report.reimbursed.count > 0 ? (
            <p class="muted small">
              Spending includes {report.reimbursed.count} reimbursement{report.reimbursed.count === 1 ? "" : "s"} paid back to
              staff, {formatMoney(report.reimbursed.total)}.
            </p>
          ) : null}
          {!report.budgetMonthly ? (
            <p class="muted small">The budget is set weekly, so its lines aren't set against a month here.</p>
          ) : null}
        </section>
      </div>

      <section class="report-section">
        <h2>The year to {bounds.label}</h2>
        <div class="report-scroll">
          <table class="report-trend">
            <thead>
              <tr>
                <th>Month</th>
                <th class="num">In</th>
                <th class="num">Out</th>
                <th class="num">Ahead or behind</th>
                <th class="bars" aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {report.trend.map((row) => (
                <tr class={row.bounds.key === bounds.key ? "this" : undefined}>
                  <td>
                    <a href={`/treasury/report?month=${row.bounds.key}`}>{row.bounds.label}</a>
                  </td>
                  <td class="num">{formatMoney(row.in)}</td>
                  <td class="num">{formatMoney(row.out)}</td>
                  <td class={row.net < 0 ? "num tone-bad" : "num"}>{signed(row.net)}</td>
                  <td class="bars" aria-hidden="true">
                    {row.in > 0 ? <span class="bar in" style={`width:${Math.max(1, Math.round((row.in / peak) * 100))}%`} /> : <span class="bar none" />}
                    {row.out > 0 ? <span class="bar out" style={`width:${Math.max(1, Math.round((row.out / peak) * 100))}%`} /> : <span class="bar none" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p class="muted small report-key">
          <span class="bar in" /> In <span class="bar out" /> Out
        </p>
      </section>
    </div>
  );
};
