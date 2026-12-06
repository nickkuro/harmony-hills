import type { FC } from "hono/jsx";
import { formatDay } from "../../dates.js";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { standingFor, type BudgetPicture, type BudgetLine } from "../../budget.js";
import { formatMoney } from "../../treasury.js";
import { isDraft, text, valuesFor, type Draft } from "../drafts.js";
import type { PeriodBounds } from "../../periods.js";
import { EXPENSE_CATEGORIES, type ExpenseRow } from "../../types.js";

/**
 * The budget: what came in, what went out, and what it was meant to cost.
 *
 * Payroll has its own page because paying people is its own act. This is the
 * page somebody opens to answer "can we afford it", which is a different
 * question and was, until now, answered by adding up a channel of receipts by
 * hand.
 */

/** The bar for one category, against its plan where it has one. */
const Line: FC<{
  line: BudgetLine;
  max: number;
  elapsed: number;
  /** Overrides the colour. Wages are not a category anybody plans here. */
  tone?: string;
  note?: string;
}> = ({ line, max, elapsed, tone, note }) => {
  const standing = tone ?? standingFor(line, elapsed);
  const width = max > 0 ? Math.round((line.spent / max) * 100) : 0;
  const mark =
    line.target !== null && max > 0
      ? Math.min(100, Math.round((line.target / max) * 100))
      : null;

  return (
    <div class="bline">
      <span class="bk" title={note ?? `${line.count} recorded`}>
        {line.category}
      </span>
      <span class="bbar">
        <span class={`bfill ${standing}`} style={`width:${width}%`} />
        {/* The plan, as a notch across the track. Drawn over the fill rather
            than under it: the bar somebody most needs the figure on is the one
            that has run past it, and that is exactly the bar that would hide
            it. */}
        {mark === null ? null : (
          <span class="bmark" style={`left:${mark}%`} aria-hidden="true" />
        )}
      </span>
      <span class="bn">
        {formatMoney(line.spent)}
        {line.target === null ? null : (
          <span class="bof"> / {formatMoney(line.target)}</span>
        )}
      </span>
    </div>
  );
};

export const BudgetPage: FC<{
  picture: BudgetPicture;
  periods: PeriodBounds[];
  /** The account, where Fleeca is wired up. Null when it isn't, or it failed. */
  balance: number | null;
  fleeca: boolean;
  expenses: ExpenseRow[];
  categories: string[];
  members: MemberNames;
  /** Whether this reader may strike an expense off. Management only. */
  canRemove: boolean;
  /** Whether this reader may record expenses and plan, or only read. */
  canEdit?: boolean;
  csrf: string;
  token: string;
  draft?: Draft | null;
}> = ({
  picture,
  periods,
  balance,
  fleeca,
  expenses,
  categories,
  members,
  canRemove,
  canEdit = true,
  csrf,
  token,
  draft,
}) => {
  const kept = valuesFor(draft, "/treasury/budget/expense");
  const refused = isDraft(kept);
  const was = (field: string, fallback: string) => text(kept, field) ?? fallback;

  /*
   * Wages get a bar of their own, at the top.
   *
   * They are not a category anybody records or plans here — they come out of
   * a settled payroll run — but they are usually the largest thing the
   * organisation spends, and a breakdown of "where it went" that leaves out
   * the biggest part of it is a breakdown nobody should be making decisions
   * from.
   */
  const wages: BudgetLine | null =
    picture.payroll > 0
      ? {
          category: "Wages",
          spent: picture.payroll,
          count: picture.payrollRuns,
          target: null,
        }
      : null;

  // Every bar is drawn against the same figure, so two lines side by side can
  // be compared by looking rather than by reading.
  const max = [...(wages ? [wages] : []), ...picture.lines].reduce(
    (top, line) => Math.max(top, line.spent, line.target ?? 0),
    0,
  );

  const overs = picture.lines.filter(
    (line) => standingFor(line, picture.elapsed) === "over",
  );

  // The suggestions: what has been spent under before, then the stock list for
  // whatever has not come up yet.
  const suggestions = [
    ...new Set([...categories, ...EXPENSE_CATEGORIES]),
  ];

  return (
    <>
      <h1>Budget</h1>
      <p class="sub">
        {picture.bounds.label} — everything in and out, against what it was meant
        to cost. <a href="/treasury">Payroll</a> is where salaries are worked out;
        this is where they land.
      </p>

      <form class="filters pickbar" method="get" action="/treasury/budget">
        <label>
          <span class="muted">Period</span>
          <select name="period" aria-label="Which period">
            {periods.map((bounds) => (
              <option value={bounds.key} selected={bounds.key === picture.bounds.key}>
                {bounds.label}
              </option>
            ))}
          </select>
        </label>
        <button class="btn ghost" type="submit">
          Show it
        </button>
      </form>

      <div class="tiles">
        <div class="tile green">
          <div class="n">{formatMoney(picture.received)}</div>
          <div class="l">Came in</div>
          <div class="s">
            {picture.receivedCount === 1
              ? "1 payment"
              : `${picture.receivedCount} payments`}
          </div>
        </div>
        <div class="tile gold">
          <div class="n">{formatMoney(picture.out)}</div>
          <div class="l">Went out</div>
          <div class="s">
            {formatMoney(picture.payroll)} wages, {formatMoney(picture.spent)}{" "}
            everything else
          </div>
        </div>
        <div class={picture.net < 0 ? "tile red" : "tile blue"}>
          <div class="n">{formatMoney(picture.net)}</div>
          <div class="l">{picture.net < 0 ? "Down on the period" : "Up on the period"}</div>
          <div class="s">
            {picture.net < 0
              ? "More went out than came in. It comes out of what is banked."
              : "More received than spent."}
          </div>
        </div>
        {fleeca ? (
          <div class="tile blue">
            <div class="n">
              {balance === null ? "—" : formatMoney(balance)}
            </div>
            <div class="l">In the account</div>
            <div class="s">
              {balance === null ? "Fleeca didn't answer" : "Right now, at the bank"}
            </div>
          </div>
        ) : null}
      </div>

      {overs.length > 0 ? (
        <div class="callout warn">
          <strong>Over the plan:</strong>{" "}
          {overs.map((line, index) => (
            <>
              {index > 0 ? ", " : ""}
              {line.category} by {formatMoney(line.spent - (line.target ?? 0))}
            </>
          ))}
          . Either the plan was wrong or the month was — both are worth someone
          saying out loud.
        </div>
      ) : null}

      <h2>Where it went</h2>
      {picture.lines.length === 0 && wages === null ? (
        <Empty>
          Nothing recorded for {picture.bounds.label}. Wages are counted here the
          moment a payroll run is settled; everything else has to be written down
          below.
        </Empty>
      ) : (
        <>
          <div class="blines">
            {wages ? (
              <Line
                line={wages}
                max={max}
                elapsed={picture.elapsed}
                tone="wages"
                note={`${wages.count} payroll ${wages.count === 1 ? "run" : "runs"} settled`}
              />
            ) : null}
            {picture.lines.map((line) => (
              <Line line={line} max={max} elapsed={picture.elapsed} />
            ))}
          </div>
          <p class="muted small">
            {Math.round(picture.elapsed * 100)}% of the way through the period.
            The notch on a bar is what that category is planned to cost;{" "}
            <span class="bkey ahead" /> means ahead of that pace,{" "}
            <span class="bkey over" /> means past the figure altogether.{" "}
            {wages ? "Wages come from settled payroll runs and are not planned here." : ""}
          </p>
        </>
      )}

      <h2>What was spent</h2>
      {expenses.length === 0 ? (
        <Empty>No receipts written down for this period.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Amount</th>
                <th>Category</th>
                <th>What for</th>
                <th>Paid to</th>
                <th>Written down by</th>
                {canRemove ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {expenses.map((expense) => (
                <tr>
                  <td>
                    <When ms={expense.spentAt} dateOnly />
                  </td>
                  <td>{formatMoney(expense.amount)}</td>
                  <td>
                    <Tag>{expense.category}</Tag>
                  </td>
                  <td>
                    {expense.receiptUrl ? (
                      <a href={expense.receiptUrl} rel="noreferrer noopener">
                        {expense.description ?? "Receipt"}
                      </a>
                    ) : (
                      (expense.description ?? <span class="muted">—</span>)
                    )}
                  </td>
                  <td>{expense.paidTo ?? <span class="muted">—</span>}</td>
                  <td>
                    <Member id={expense.recordedBy} names={members} />
                  </td>
                  {canRemove ? (
                    <td>
                      <form
                        method="post"
                        action={`/treasury/budget/expense/${expense.id}/remove`}
                      >
                        <input type="hidden" name="_csrf" value={csrf} />
                        <button class="btn ghost small" type="submit">
                          Remove
                        </button>
                      </form>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canEdit ? (
      <section class="manage">
        <h2>Write something down</h2>

        <details open={refused || expenses.length === 0}>
          <summary>Record an expense</summary>
          <form method="post" action="/treasury/budget/expense" class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="_action" value={token} />

            <label>
              How much
              <input
                type="text"
                name="amount"
                inputmode="numeric"
                autocomplete="off"
                required
                value={was("amount", "")}
                placeholder="1200"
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
                list="expense-categories"
                value={was("category", "")}
                placeholder="Feed and seed"
              />
              <span class="muted">
                Whatever suits. The list above groups by exactly what you type
                here, so keep the spelling steady.
              </span>
            </label>
            <datalist id="expense-categories">
              {suggestions.map((category) => (
                <option value={category} />
              ))}
            </datalist>

            <label>
              What for
              <input
                type="text"
                name="description"
                autocomplete="off"
                maxlength={300}
                value={was("description", "")}
                placeholder="Four pallets of layer pellets"
              />
            </label>

            <label>
              Paid to
              <input
                type="text"
                name="paidTo"
                autocomplete="off"
                maxlength={100}
                value={was("paidTo", "")}
                placeholder="Blaine County Feed"
              />
            </label>

            <label>
              When it went
              <input
                type="text"
                name="spentAt"
                autocomplete="off"
                placeholder="DD/MMM/YYYY"
                value={was("spentAt", formatDay(Date.now()))}
              />
              <span class="muted">
                The day the money left, which decides the period it counts in.
              </span>
            </label>

            <label>
              Receipt
              <input
                type="url"
                name="receiptUrl"
                autocomplete="off"
                maxlength={500}
                value={was("receiptUrl", "")}
                placeholder="A link to the receipt in Discord"
              />
              <span class="muted">
                Right-click the message in the receipts channel and copy its
                link. Optional, and the thing everybody wishes they had later.
              </span>
            </label>

            <button class="btn" type="submit">
              Record it
            </button>
          </form>
        </details>

        <details>
          <summary>Plan what a category should cost</summary>
          <form method="post" action="/treasury/budget/plan" class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />

            <label>
              Category
              <input
                type="text"
                name="category"
                autocomplete="off"
                maxlength={60}
                required
                list="expense-categories"
                placeholder="Feed and seed"
              />
            </label>

            <label>
              Per period
              <input
                type="text"
                name="amount"
                inputmode="numeric"
                autocomplete="off"
                required
                placeholder="25000"
              />
              <span class="muted">
                One standing figure, used for every period. Set it to 0 to drop
                the plan again.
              </span>
            </label>

            <button class="btn" type="submit">
              Set the plan
            </button>
          </form>

          {picture.lines.filter((line) => line.target !== null).length === 0 ? (
            <p class="muted small">Nothing is planned yet, so no bar has a notch on it.</p>
          ) : (
            <p class="muted small">
              Planned in total: {formatMoney(picture.planned)} a period.
            </p>
          )}
        </details>
      </section>
      ) : null}
    </>
  );
};
