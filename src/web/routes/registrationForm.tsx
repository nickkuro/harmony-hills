import type { FC } from "hono/jsx";
import { Empty, Tag, When } from "../layout.js";
import { isDraft, text, valuesFor, type Draft } from "../drafts.js";
import type { Registration, RegistrationEntry } from "../../db/registrationStore.js";
import { QUESTION_KINDS, type RegistrationQuestion } from "../../db/registrationFormStore.js";
import { KIND_META } from "../../registrationQuestions.js";
import { PLACE_EMOJI, PLACE_LABEL, voteState } from "../../ops/registrationJudging.js";
import { formatMoney } from "../../treasury.js";

/**
 * A registration's own form, built on its dashboard page, and the panel that
 * runs its judging: the public vote's window and count, and announcing the
 * winners.
 */

const Hidden: FC<{ csrf: string }> = ({ csrf }) => <input type="hidden" name="_csrf" value={csrf} />;

/** The fields of one question, for adding or changing it. */
const QuestionFieldset: FC<{ values: { kind: string; label: string; help: string; options: string; max: string; required: boolean; public: boolean } }> = ({
  values,
}) => (
  <>
    <label>
      Kind
      <select name="kind">
        {QUESTION_KINDS.map((kind) => (
          <option value={kind} selected={values.kind === kind}>
            {KIND_META[kind].label}: {KIND_META[kind].hint}
          </option>
        ))}
      </select>
    </label>
    <label>
      Question
      <input type="text" name="label" required maxlength={120} autocomplete="off" value={values.label} placeholder="Your suggestion" />
    </label>
    <label>
      Help <span class="muted">(optional)</span>
      <input type="text" name="help" maxlength={300} autocomplete="off" value={values.help} placeholder="Shown under the question" />
    </label>
    <label>
      Choices <span class="muted">(for Pick one and Pick several, one per line)</span>
      <textarea name="options" rows={3} maxlength={3000}>
        {values.options}
      </textarea>
    </label>
    <label>
      Most characters, or the highest number <span class="muted">(optional)</span>
      <input type="text" name="max" inputmode="numeric" autocomplete="off" value={values.max} placeholder="200 for short text, 1000 for long" />
    </label>
    <label class="inline">
      <input type="checkbox" name="required" value="1" checked={values.required} /> Has to be answered
    </label>
    <label class="inline">
      <input type="checkbox" name="public" value="1" checked={values.public} /> Shown publicly, on the ballot and in the results
    </label>
  </>
);

export const QuestionsEditor: FC<{
  registration: Registration;
  questions: RegistrationQuestion[];
  /** Questions somebody has answered: their kind is fixed. */
  answered: Set<number>;
  canManage: boolean;
  csrf: string;
  draft: Draft | null;
}> = ({ registration, questions, answered, canManage, csrf, draft }) => {
  const base = `/registrations/${registration.id}/questions`;
  const adding = valuesFor(draft, base);
  return (
    <section id="form">
      <h2>The form ({questions.length})</h2>
      <p class="muted small">
        What it asks on the website, under the entrant's name.{" "}
        {registration.judging !== "none"
          ? "Questions shown publicly appear with each entry on the ballot and in the results: the first one is its headline, like the suggested name."
          : ""}
      </p>
      {questions.length === 0 ? (
        <Empty>It asks nothing but their name.</Empty>
      ) : (
        <ol class="reg-questions">
          {questions.map((question, i) => {
            const path = `${base}/${question.id}`;
            const kept = valuesFor(draft, `${path}/edit`);
            return (
              <li id={`question-${question.id}`}>
                <div class="reg-question-head">
                  <strong>{question.label}</strong> <Tag>{KIND_META[question.kind].label}</Tag>
                  {question.required ? <Tag tone="warn">Required</Tag> : null}
                  {question.public ? <Tag tone="ok">Public</Tag> : null}
                </div>
                {question.help ? <div class="muted small">{question.help}</div> : null}
                {question.options.length ? <div class="small">{question.options.join(" · ")}</div> : null}
                {canManage ? (
                  <div class="row-actions">
                    {i > 0 ? (
                      <form method="post" action={`${path}/up`}>
                        <Hidden csrf={csrf} />
                        <button class="btn ghost small" type="submit" title="Move up" aria-label={`Move ${question.label} up`}>
                          ↑
                        </button>
                      </form>
                    ) : null}
                    {i < questions.length - 1 ? (
                      <form method="post" action={`${path}/down`}>
                        <Hidden csrf={csrf} />
                        <button class="btn ghost small" type="submit" title="Move down" aria-label={`Move ${question.label} down`}>
                          ↓
                        </button>
                      </form>
                    ) : null}
                    <details class="row-confirm" open={isDraft(kept)}>
                      <summary>Change…</summary>
                      <form method="post" action={`${path}/edit`} class="stacked">
                        <Hidden csrf={csrf} />
                        <QuestionFieldset
                          values={{
                            kind: text(kept, "kind") ?? question.kind,
                            label: text(kept, "label") ?? question.label,
                            help: text(kept, "help") ?? question.help ?? "",
                            options: text(kept, "options") ?? question.options.join("\n"),
                            max: text(kept, "max") ?? (question.max === null ? "" : String(question.max)),
                            required: isDraft(kept) ? text(kept, "required") === "1" : question.required,
                            public: isDraft(kept) ? text(kept, "public") === "1" : question.public,
                          }}
                        />
                        {answered.has(question.id) ? (
                          <p class="muted small">People have answered it, so its kind stays {KIND_META[question.kind].label.toLowerCase()}.</p>
                        ) : null}
                        <button class="btn small" type="submit">
                          Save
                        </button>
                      </form>
                    </details>
                    <details class="row-confirm">
                      <summary>Remove…</summary>
                      <form method="post" action={`${path}/remove`}>
                        <Hidden csrf={csrf} />
                        <p class="muted small">{answered.has(question.id) ? "The answers already given stay on record." : "Nobody has answered it."}</p>
                        <button class="btn danger small" type="submit">
                          Remove it
                        </button>
                      </form>
                    </details>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {canManage && registration.removedAt === null ? (
        <details class="manage" open={isDraft(adding)}>
          <summary>Add a question</summary>
          <form method="post" action={base} class="stacked">
            <Hidden csrf={csrf} />
            <QuestionFieldset
              values={{
                kind: text(adding, "kind") ?? "text",
                label: text(adding, "label") ?? "",
                help: text(adding, "help") ?? "",
                options: text(adding, "options") ?? "",
                max: text(adding, "max") ?? "",
                required: isDraft(adding) ? text(adding, "required") === "1" : false,
                public: isDraft(adding) ? text(adding, "public") === "1" : registration.judging !== "none",
              }}
            />
            <button class="btn primary" type="submit">
              Add it
            </button>
          </form>
        </details>
      ) : null}
    </section>
  );
};

/** A UTC date and time, split for the two inputs. */
const split = (ms: number | null) => {
  if (ms === null) return { date: "", time: "" };
  const iso = new Date(ms).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
};

export const JudgingPanel: FC<{
  registration: Registration;
  /** Votes per standing entry, most first, while it's judged by vote. */
  count: { entry: RegistrationEntry; votes: number; headline: string | null }[];
  winners: { entry: RegistrationEntry; headline: string | null }[];
  /** What bought votes have raised, where votes cost money. */
  money: { raised: number; votes: number; late: number; lateVotes: number } | null;
  canManage: boolean;
  csrf: string;
  draft: Draft | null;
}> = ({ registration, count, winners, money, canManage, csrf, draft }) => {
  if (registration.judging === "none") return null;
  const base = `/registrations/${registration.id}`;
  const state = voteState(registration);
  const kept = valuesFor(draft, `${base}/voting`);
  const opens = split(registration.voteOpensAt);
  const closes = split(registration.voteClosesAt);
  const out = registration.resultsAt !== null;
  const manage = canManage && registration.removedAt === null;
  const total = count.reduce((sum, row) => sum + row.votes, 0);
  return (
    <section id="judging">
      <h2>Winners</h2>
      <p class="sub">
        {out ? (
          <>
            <Tag tone="ok">Results out</Tag> since <When ms={registration.resultsAt!} />
          </>
        ) : registration.judging === "vote" ? (
          <>
            {state === "open" ? <Tag tone="ok">Voting open</Tag> : state === "closed" ? <Tag tone="warn">Voting closed</Tag> : <Tag>Voting not open yet</Tag>}
            {state === "open" && registration.voteClosesAt ? (
              <>
                {" "}
                until <When ms={registration.voteClosesAt} />
              </>
            ) : null}
            {state === "not-yet" && registration.voteOpensAt ? (
              <>
                {" "}
                opens <When ms={registration.voteOpensAt} />
              </>
            ) : null}{" "}
            · {total} {total === 1 ? "vote" : "votes"} so far
          </>
        ) : (
          <>Staff pick: give entries 1st, 2nd and 3rd in the entries list, then announce them.</>
        )}
      </p>

      {money ? (
        <p>
          {formatMoney(registration.voteFee)} a vote, as a donation. <strong>{formatMoney(money.raised)}</strong> raised from{" "}
          {money.votes} paid {money.votes === 1 ? "vote" : "votes"}.
          {money.late > 0 ? (
            <span class="muted small">
              {" "}
              {formatMoney(money.late)} for {money.lateVotes} more was paid after voting closed: those didn't count, and the money is kept as
              donations unless refunded.
            </span>
          ) : null}
        </p>
      ) : null}
            {winners.length > 0 ? (
        <ul class="reg-winners">
          {winners.map(({ entry, headline }) => (
            <li>
              {PLACE_EMOJI[entry.place!]} <strong>{PLACE_LABEL[entry.place!]}</strong>: #{entry.number}
              {headline ? <> “{headline}”</> : null} by {entry.name}
            </li>
          ))}
        </ul>
      ) : null}

      {registration.judging === "vote" && count.length > 0 ? (
        <details open={state !== "not-yet"}>
          <summary>The count, for staff only until the results are out</summary>
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Entry</th>
                  <th>Votes</th>
                </tr>
              </thead>
              <tbody>
                {count.map(({ entry, votes, headline }) => (
                  <tr>
                    <td class="mono">{entry.number}</td>
                    <td>
                      {headline ?? <span class="muted">—</span>}
                      <div class="muted small">{entry.name}</div>
                    </td>
                    <td class="mono">{votes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}

      {manage ? (
        <div class="reg-judging-actions">
          {registration.judging === "vote" && !out ? (
            <>
              {state !== "open" ? (
                <form method="post" action={`${base}/voting/open`}>
                  <Hidden csrf={csrf} />
                  <button class="btn primary" type="submit">
                    Open voting now
                  </button>
                  <span class="muted small"> Entries close when voting opens.</span>
                </form>
              ) : (
                <form method="post" action={`${base}/voting/close`}>
                  <Hidden csrf={csrf} />
                  <button class="btn" type="submit">
                    Close voting now
                  </button>
                </form>
              )}
              <details open={isDraft(kept)}>
                <summary>Set when voting opens and closes</summary>
                <form method="post" action={`${base}/voting`} class="stacked">
                  <Hidden csrf={csrf} />
                  <label>
                    Opens (UTC) <span class="muted">(leave empty for not yet)</span>
                    <span class="closure-pair">
                      <input type="date" name="opens_date" value={text(kept, "opens_date") ?? opens.date} />
                      <input type="time" name="opens_time" value={text(kept, "opens_time") ?? opens.time} />
                    </span>
                  </label>
                  <label>
                    Closes (UTC) <span class="muted">(leave empty to close it by hand)</span>
                    <span class="closure-pair">
                      <input type="date" name="closes_date" value={text(kept, "closes_date") ?? closes.date} />
                      <input type="time" name="closes_time" value={text(kept, "closes_time") ?? closes.time} />
                    </span>
                  </label>
                  <button class="btn" type="submit">
                    Save the times
                  </button>
                </form>
              </details>
            </>
          ) : null}
          {out ? (
            <form method="post" action={`${base}/results/withdraw`}>
              <Hidden csrf={csrf} />
              <button class="btn ghost" type="submit">
                Take the results down
              </button>
              <span class="muted small"> The places are kept, to change and announce again.</span>
            </form>
          ) : registration.judging === "staff" || state === "closed" ? (
            <form method="post" action={`${base}/results/announce`}>
              <Hidden csrf={csrf} />
              <button class="btn primary" type="submit">
                Announce results
              </button>
              <span class="muted small">
                {" "}
                {registration.judging === "vote" && winners.length === 0
                  ? "Places come from the count, a tie sharing its place. "
                  : ""}
                They show on the website, and winners with a linked Discord account are told by DM.
              </span>
            </form>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};
