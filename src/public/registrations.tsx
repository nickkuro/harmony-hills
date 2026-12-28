import type { FC } from "hono/jsx";
import type { Context, Hono } from "hono";
import { setFlash, field } from "../web/forms.js";
import * as store from "../db/store.js";
import * as registrations from "../db/registrationStore.js";
import * as forms from "../db/registrationFormStore.js";
import type { RegistrationQuestion } from "../db/registrationFormStore.js";
import type { Registration, RegistrationEntry } from "../db/registrationStore.js";
import { closedReason, editEntry, enter, isFull, pay, withdraw, type EnterOutcome, type Entrant } from "../ops/registrations.js";
import {
  ballot,
  buyVotes,
  castVote,
  payVotes,
  PLACE_EMOJI,
  PLACE_LABEL,
  standing,
  tally,
  VOTES_PER_BUY,
  voteState,
  winners,
} from "../ops/registrationJudging.js";
import { answerText, ENTRY_IMAGE_BYTES, fieldName, pickedOf } from "../registrationQuestions.js";
import { At } from "./times.js";
import { formatMoney } from "../treasury.js";
import { checkPublicCsrf, characterName, readVisitor, safeNext, type Visitor } from "./session.js";
import { needCharacter } from "./account.js";
import { publicStart, type GtawCharacterRef } from "../types.js";
import type { SiteDeps } from "./site.js";

/**
 * Sign-ups and contests on the website: what a page's Registration form
 * section shows, and where its buttons go.
 *
 * The section follows the registration through its life. While entries are
 * open it shows the form, built from the questions staff set, and above it
 * the visitor's own entries. A paid one is sent to a Fleeca link made for it
 * alone; a free one is in as soon as it's sent. Judged by public vote, it
 * becomes a ballot once voting opens; once results are announced, it shows
 * the winners.
 */

/** Where the section sits on its page, for the buttons to come back to. */
export const REGISTER_ANCHOR = "register";

/** What a visitor who's signed in looks like to the section. */
export interface RegistrationViewer {
  csrf: string;
  character: { id: number; name: string } | null;
  /** Their GTA:World account: one vote each, and never for their own entry. */
  gtawId?: number;
}

/** A label to put an answer after: "Why this name?" stays as it is, "Title" becomes "Title:". */
const withColon = (label: string) => (/[?:!.]$/.test(label) ? label : `${label}:`);

const feeText = (registration: Registration) => (registration.fee === 0 ? "Free" : formatMoney(registration.fee));

/** The fee, when and where, and the places left, or how the vote stands. */
const Facts: FC<{ registration: Registration }> = ({ registration }) => {
  const event = registration.shiftId ? store.getShift(registration.shiftId) : null;
  const paid = registrations.countsFor(registration.id).paid;
  const vote = voteState(registration);
  return (
    <div class="reg-facts">
      <div>
        <span class="muted small">Entry</span>
        <b>{feeText(registration)}</b>
      </div>
      {event && event.state !== "cancelled" ? (
        <div>
          <span class="muted small">When</span>
          <b><At ms={publicStart(event)} /></b>
        </div>
      ) : null}
      {event?.location ? (
        <div>
          <span class="muted small">Where</span>
          <b>{event.location}</b>
        </div>
      ) : null}
      {registration.capacity !== null && registration.resultsAt === null && vote !== "open" ? (
        <div>
          <span class="muted small">Places left</span>
          <b>
            {Math.max(0, registration.capacity - paid)} of {registration.capacity}
          </b>
        </div>
      ) : (
        <div>
          <span class="muted small">Entries</span>
          <b>{paid}</b>
        </div>
      )}
      {registration.judging === "vote" && registration.voteFee > 0 && registration.resultsAt === null ? (
        <div>
          <span class="muted small">A vote</span>
          <b>{formatMoney(registration.voteFee)}</b>
        </div>
      ) : null}
            {vote === "open" && registration.voteClosesAt !== null ? (
        <div>
          <span class="muted small">Voting closes</span>
          <b><At ms={registration.voteClosesAt} /></b>
        </div>
      ) : null}
      {vote === "not-yet" && registration.voteOpensAt !== null ? (
        <div>
          <span class="muted small">Voting opens</span>
          <b><At ms={registration.voteOpensAt} /></b>
        </div>
      ) : null}
    </div>
  );
};

/** An answer shown back: words, or the picture. */
const Answer: FC<{ question: RegistrationQuestion; value?: string; imageId?: number }> = ({ question, value, imageId }) => {
  if (question.kind === "image") {
    return imageId ? (
      <a href={`/register/images/${imageId}`} target="_blank" rel="noopener">
        <img class="reg-photo" src={`/register/images/${imageId}`} alt={question.label} loading="lazy" />
      </a>
    ) : null;
  }
  const words = answerText(question, value);
  return words ? <span class="reg-answer">{words}</span> : null;
};

/** One question's input, filled with what was answered before when editing. */
const Input: FC<{ question: RegistrationQuestion; prefix: string; value?: string; hasImage?: boolean }> = ({
  question,
  prefix,
  value,
  hasImage,
}) => {
  const id = `${prefix}-${question.id}`;
  const name = fieldName(question);
  const required = question.required ? true : undefined;
  const label = (
    <label for={id}>
      {question.label} {question.required ? null : <span class="muted">(optional)</span>}
    </label>
  );
  const help = question.help ? <p class="hint">{question.help}</p> : null;
  switch (question.kind) {
    case "text":
      return (
        <div class="field wide">
          {label}
          <input id={id} type="text" name={name} value={value ?? ""} maxlength={question.max ?? 200} required={required} autocomplete="off" />
          {help}
        </div>
      );
    case "long":
      return (
        <div class="field wide">
          {label}
          <textarea id={id} name={name} rows={3} maxlength={question.max ?? 1000} required={required}>
            {value ?? ""}
          </textarea>
          {help}
        </div>
      );
    case "number":
      return (
        <div class="field">
          {label}
          <input id={id} type="text" inputmode="numeric" name={name} value={value ?? ""} required={required} autocomplete="off" />
          {help ?? (question.max !== null ? <p class="hint">Up to {question.max}.</p> : null)}
        </div>
      );
    case "choice":
      return (
        <div class="field">
          {label}
          <select id={id} name={name} required={required}>
            <option value="">Choose…</option>
            {question.options.map((option) => (
              <option value={option} selected={option === value ? true : undefined}>
                {option}
              </option>
            ))}
          </select>
          {help}
        </div>
      );
    case "multi": {
      const picked = pickedOf(value);
      return (
        <fieldset class="field wide reg-choices">
          <legend>
            {question.label} {question.required ? null : <span class="muted">(optional)</span>}
          </legend>
          {question.options.map((option, i) => (
            <label class="reg-tick" for={`${id}-${i}`}>
              <input id={`${id}-${i}`} type="checkbox" name={name} value={option} checked={picked.includes(option) ? true : undefined} />{" "}
              {option}
            </label>
          ))}
          {help}
        </fieldset>
      );
    }
    case "yesno":
      return (
        <fieldset class="field reg-choices">
          <legend>
            {question.label} {question.required ? null : <span class="muted">(optional)</span>}
          </legend>
          <label class="reg-tick" for={`${id}-yes`}>
            <input id={`${id}-yes`} type="radio" name={name} value="yes" required={required} checked={value === "yes" ? true : undefined} /> Yes
          </label>
          <label class="reg-tick" for={`${id}-no`}>
            <input id={`${id}-no`} type="radio" name={name} value="no" checked={value === "no" ? true : undefined} /> No
          </label>
          {help}
        </fieldset>
      );
    case "image":
      return (
        <div class="field wide">
          {label}
          <input
            id={id}
            type="file"
            name={name}
            accept="image/png,image/jpeg,image/webp"
            required={question.required && !hasImage ? true : undefined}
          />
          <p class="hint">
            {question.help ? `${question.help} ` : ""}A PNG, JPEG or WebP, up to {ENTRY_IMAGE_BYTES / 1024 / 1024} MB.
            {hasImage ? " Leave it empty to keep the one you sent." : ""}
          </p>
        </div>
      );
  }
};

/** The form's questions, as inputs. */
const Inputs: FC<{ questions: RegistrationQuestion[]; prefix: string; answers?: Map<number, string>; images?: Map<number, number> }> = ({
  questions,
  prefix,
  answers,
  images,
}) => (
  <>
    {questions.map((question) => (
      <Input question={question} prefix={prefix} value={answers?.get(question.id)} hasImage={images?.has(question.id)} />
    ))}
  </>
);

const multipart = (questions: RegistrationQuestion[]) =>
  questions.some((question) => question.kind === "image") ? "multipart/form-data" : undefined;

/** The visitor's own entries: where each stands, and what they can do with it. */
const YourEntries: FC<{
  registration: Registration;
  entries: RegistrationEntry[];
  questions: RegistrationQuestion[];
  hidden: unknown;
  action: (path: string) => string;
  editable: boolean;
}> = ({ registration, entries, questions, hidden, action, editable }) => {
  const answers = forms.answersForRegistration(registration.id);
  const images = forms.imageIdsForRegistration(registration.id);
  const judging = registration.resultsAt !== null || voteState(registration) === "open" || voteState(registration) === "closed";
  return (
    <div class="reg-mine">
      <h4>{entries.length === 1 ? "Your entry" : `Your entries (${entries.length})`}</h4>
      {entries.map((entry) => {
        const mine = answers.get(entry.id);
        const pics = images.get(entry.id);
        const canCancel = entry.status === "unpaid" || (entry.paidHow === "free" && !judging);
        return (
          <div class={`reg-entry${entry.status === "paid" ? " in" : ""}`}>
            <div class="reg-entry-head">
              {entry.status === "paid" ? (
                <strong>✅ Entry #{entry.number}</strong>
              ) : (
                <strong>⏳ Saved, not paid yet</strong>
              )}
              {entry.place ? (
                <span class="reg-place">
                  {PLACE_EMOJI[entry.place]} {PLACE_LABEL[entry.place]}
                </span>
              ) : null}
              {entry.hiddenAt ? (
                <span class="muted small">Not shown on the website</span>
              ) : entry.status === "paid" && entry.needsApproval && !entry.approvedAt ? (
                <span class="muted small">⏳ Waiting for staff to check it before it's shown</span>
              ) : null}
            </div>
            <dl class="reg-answers">
              {questions.map((question) => {
                const shown = <Answer question={question} value={mine?.get(question.id)} imageId={pics?.get(question.id)} />;
                return mine?.has(question.id) || pics?.has(question.id) ? (
                  <>
                    <dt>{question.label}</dt>
                    <dd>{shown}</dd>
                  </>
                ) : null;
              })}
            </dl>
            {entry.status === "unpaid" ? (
              <p class="small muted">
                {isFull(registration)
                  ? `It filled up before you paid: all ${registration.capacity} places are taken. You haven't been charged.`
                  : "It counts once the bank confirms it. That shows here within a minute or two of paying."}
              </p>
            ) : null}
            <div class="actions start">
              {entry.status === "unpaid" && !isFull(registration) ? (
                <form method="post" action={action(`/entries/${entry.id}/pay`)}>
                  {hidden}
                  <button class="btn primary small" type="submit">
                    Pay {formatMoney(registration.fee)}
                  </button>
                </form>
              ) : null}
              {canCancel ? (
                <form method="post" action={action(`/entries/${entry.id}/cancel`)}>
                  {hidden}
                  <button class="btn ghost small" type="submit">
                    {entry.status === "unpaid" ? "Cancel it" : "Take it back"}
                  </button>
                </form>
              ) : null}
              {editable && questions.length > 0 ? (
                <details class="reg-edit">
                  <summary class="btn ghost small">Change it</summary>
                  <form method="post" action={action(`/entries/${entry.id}/edit`)} enctype={multipart(questions)} class="reg-form">
                    {hidden}
                    <div class="row2">
                      <Inputs questions={questions} prefix={`e${entry.id}`} answers={mine} images={pics} />
                    </div>
                    <div class="actions start">
                      <button class="btn primary small" type="submit">
                        Save changes
                      </button>
                    </div>
                  </form>
                </details>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** What an entry shows the public: its public answers, by question. */
const PublicAnswers: FC<{ registration: Registration; entry: RegistrationEntry }> = ({ registration, entry }) => {
  const questions = forms.questionsFor(registration.id).filter((question) => question.public);
  const answers = forms.answersFor(entry.id);
  const images = forms.imageIdsForRegistration(registration.id).get(entry.id);
  const first = questions.find((question) => question.kind !== "image" && answers.get(question.id));
  return (
    <>
      {questions
        .filter((question) => question.kind === "image")
        .map((question) => (
          <Answer question={question} imageId={images?.get(question.id)} />
        ))}
      {first ? <p class="reg-headline">{answerText(first, answers.get(first.id))}</p> : null}
      {questions
        .filter((question) => question.kind !== "image" && question !== first && answers.get(question.id))
        .map((question) => (
          <p class="small">
            <span class="muted">{withColon(question.label)}</span> {answerText(question, answers.get(question.id))}
          </p>
        ))}
    </>
  );
};

/** The public vote: every entry on the ballot, and a vote for one. Names stay hidden, so votes go to the entry. */
const Ballot: FC<{
  registration: Registration;
  viewer: RegistrationViewer | null;
  here: string;
  hidden: unknown;
}> = ({ registration, viewer, here, hidden }) => {
  const entries = ballot(registration);
  const paid = registration.voteFee > 0;
  const mine = viewer?.gtawId && !paid ? forms.voteOf(registration.id, viewer.gtawId) : null;
  const bought = viewer?.gtawId && paid ? forms.voteBuysOf(registration.id, viewer.gtawId) : [];
  const fee = formatMoney(registration.voteFee);
  const until = registration.voteClosesAt ? <>, until <At ms={registration.voteClosesAt} /></> : null;
  const signIn = !viewer ? (
    <a class="btn gtaw" href={`/auth/login?for=site&next=${encodeURIComponent(`${here}#${REGISTER_ANCHOR}`)}`}>
      <span class="pip">GW</span> Sign in with GTA:World to vote
    </a>
  ) : !viewer.character ? (
    <a class="btn" href={`/characters?next=${encodeURIComponent(`${here}#${REGISTER_ANCHOR}`)}`}>
      Choose which character is voting
    </a>
  ) : null;
  const titles = new Map(entries.map((entry) => [entry.id, headlineOf(registration, entry) ?? `#${entry.number}`]));
  return (
    <div class="reg-vote">
      {paid ? (
        <>
          <p>
            <strong>🗳️ Voting is open{until}.</strong> Each vote costs <strong>{fee}</strong>. Buy as many as you like, for any
            entry. The count stays hidden until the results are out.
          </p>
        </>
      ) : (
        <p>
          <strong>🗳️ Voting is open.</strong> One vote each{until}. You can change it until voting closes. The count stays hidden until
          the results are out.
        </p>
      )}
      {signIn}
      {mine ? <p class="muted small">You've voted. Pick another to change your vote.</p> : null}
      {bought.length > 0 ? (
        <div class="reg-mine">
          <h4>Your votes</h4>
          <ul class="reg-bought">
            {bought.map((buy) => (
              <li>
                {buy.votes} vote{buy.votes === 1 ? "" : "s"} for {titles.get(buy.entryId) ?? "an entry no longer on the ballot"} ·{" "}
                {formatMoney(buy.amount)} ·{" "}
                {buy.status === "paid" ? (
                  <span class="reg-ok">✅ counted</span>
                ) : buy.status === "late" ? (
                  <span class="muted">paid after voting closed, so not counted</span>
                ) : (
                  <>
                    <span class="muted">⏳ waiting for the bank</span>{" "}
                    <form method="post" action={`/register/${registration.slug}/votes/${buy.id}/pay`} class="inline-form">
                      {hidden}
                      <button class="btn ghost small" type="submit">
                        Pay
                      </button>
                    </form>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {entries.length === 0 ? (
        <p class="muted">There's nothing on the ballot yet.</p>
      ) : (
        <div class="reg-ballot">
          {entries.map((entry) => {
            const own = viewer?.gtawId !== undefined && entry.gtawId === viewer.gtawId;
            const chosen = mine?.entryId === entry.id;
            const backed = bought.filter((buy) => buy.entryId === entry.id && buy.status === "paid").reduce((sum, buy) => sum + buy.votes, 0);
            return (
              <div class={`reg-card${chosen || backed > 0 ? " chosen" : ""}`}>
                <span class="muted small">#{entry.number}</span>
                <PublicAnswers registration={registration} entry={entry} />
                {chosen ? <p class="reg-voted">✓ Your vote</p> : null}
                {backed > 0 ? <p class="reg-voted">✓ Your {backed} vote{backed === 1 ? "" : "s"}</p> : null}
                {own ? (
                  <p class="muted small">Your entry</p>
                ) : !viewer?.character || chosen ? null : paid ? (
                  <form method="post" action={`/register/${registration.slug}/vote`} class="reg-buy">
                    {hidden}
                    <input type="hidden" name="entry" value={String(entry.id)} />
                    <label class="reg-buy-n">
                      Votes
                      <input type="number" name="votes" min={1} max={VOTES_PER_BUY} value="1" inputmode="numeric" />
                    </label>
                    <button class="btn primary small" type="submit">
                      Vote, {fee} each
                    </button>
                  </form>
                ) : (
                  <form method="post" action={`/register/${registration.slug}/vote`}>
                    {hidden}
                    <input type="hidden" name="entry" value={String(entry.id)} />
                    <button class="btn primary small" type="submit">
                      Vote for this
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/** The winners, and for a vote, the whole count. */
const Results: FC<{ registration: Registration }> = ({ registration }) => {
  const picked = winners(registration);
  const counts = registration.judging === "vote" ? tally(registration) : [];
  return (
    <div class="reg-results">
      <p>
        <strong>🏆 The results are in.</strong>
      </p>
      <div class="reg-ballot">
        {picked.map((entry) => (
          <div class={`reg-card place-${entry.place}`}>
            <span class="reg-place big">
              {PLACE_EMOJI[entry.place!]} {PLACE_LABEL[entry.place!]}
            </span>
            <PublicAnswers registration={registration} entry={entry} />
            <p class="small muted">
              Entry #{entry.number}, by {entry.name}
            </p>
          </div>
        ))}
      </div>
      {registration.voteFee > 0 && forms.voteMoney(registration.id).raised > 0 ? (
        <p class="reg-raised">
          Votes raised <strong>{formatMoney(forms.voteMoney(registration.id).raised)}</strong>. Thank you.
        </p>
      ) : null}
      {counts.length > 0 ? (
        <details class="reg-count">
          <summary>Every entry's votes</summary>
          <ol>
            {counts.map(({ entry, votes }) => (
              <li>
                #{entry.number} {headlineOf(registration, entry) ?? entry.name}: <b>{votes}</b> {votes === 1 ? "vote" : "votes"}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
};

function headlineOf(registration: Registration, entry: RegistrationEntry): string | null {
  const answers = forms.answersFor(entry.id);
  const first = forms.questionsFor(registration.id).find((q) => q.public && q.kind !== "image" && answers.get(q.id));
  return first ? answerText(first, answers.get(first.id)) : null;
}

/** The live part of a Registration form section. */
export const RegistrationPanel: FC<{
  guildId: string;
  slug: string;
  /** The page it's on, to come back to. */
  here: string;
  viewer: RegistrationViewer | null;
  editing: boolean;
}> = ({ guildId, slug, here, viewer, editing }) => {
  const registration = slug ? registrations.registrationBySlug(guildId, slug) : null;
  if (!registration) {
    return editing ? (
      <p class="muted">
        {slug ? <>No registration is called <code>{slug}</code>.</> : "This section doesn't name a registration yet."} Make
        one on the dashboard under Scheduling → Registrations, and put its short name here.
      </p>
    ) : (
      <p class="muted">Entries aren't open just now.</p>
    );
  }

  const action = (path: string) => `/register/${registration.slug}${path}`;
  const hidden = viewer ? (
    <>
      <input type="hidden" name="_csrf" value={viewer.csrf} />
      <input type="hidden" name="next" value={here} />
    </>
  ) : null;
  const questions = forms.questionsFor(registration.id);
  const mine = viewer?.character
    ? registrations.entriesFor(registration.id, viewer.character.id).filter((entry) => entry.status !== "cancelled")
    : [];
  const closed = closedReason(registration);
  const vote = voteState(registration);
  const free = registration.fee === 0;

  let body: unknown;
  if (editing) {
    body = (
      <p class="muted small">
        Visitors who are signed in see the sign-up here: {questions.length ? `${questions.length} question${questions.length === 1 ? "" : "s"}` : "just their name"}
        {free ? ", and they're in as soon as they send it." : `, then they're sent to the bank to pay ${formatMoney(registration.fee)}.`}
        {registration.judging === "vote" ? " Once voting opens, it shows the ballot, and then the results." : ""}
        {registration.judging === "staff" ? " Once the results are announced, it shows the winners." : ""}
      </p>
    );
  } else if (registration.resultsAt !== null) {
    body = <Results registration={registration} />;
  } else if (vote === "open") {
    body = <Ballot registration={registration} viewer={viewer} here={here} hidden={hidden} />;
  } else {
    const full = mine.length >= registration.maxEntries;
    const more = mine.length > 0;
    let form: unknown = null;
    if (vote === "closed") {
      form = <p class="muted">Voting has closed. The results are coming soon.</p>;
    } else if (closed && !(isFull(registration) && mine.some((entry) => entry.status === "unpaid"))) {
      form = <p class="muted">{closed}</p>;
    } else if (!viewer) {
      form = (
        <a class="btn gtaw" href={`/auth/login?for=site&next=${encodeURIComponent(`${here}#${REGISTER_ANCHOR}`)}`}>
          <span class="pip">GW</span> Sign in with GTA:World to enter
        </a>
      );
    } else if (!viewer.character) {
      form = (
        <a class="btn" href={`/characters?next=${encodeURIComponent(`${here}#${REGISTER_ANCHOR}`)}`}>
          Choose which character is entering
        </a>
      );
    } else if (full) {
      form =
        registration.maxEntries > 1 ? (
          <p class="muted small">You've sent {mine.length} entries, the most each person can.</p>
        ) : null;
    } else if (closed) {
      form = null;
    } else {
      const button = free ? (more ? "Send another entry" : "Send my entry") : `Enter and pay ${formatMoney(registration.fee)}`;
      const inner = (
        <form method="post" action={action("")} enctype={multipart(questions)} class="reg-form">
          {hidden}
          <div class="row2">
            <div class="field wide">
              <label for="reg-name">Entering as</label>
              <input id="reg-name" type="text" value={viewer.character.name} readonly />
            </div>
            <Inputs questions={questions} prefix="reg" />
          </div>
          <div class="actions start">
            <button class="btn primary" type="submit">
              {button}
            </button>
            <span class="muted small">
              {free
                ? registration.maxEntries > 1
                  ? `Up to ${registration.maxEntries} entries each.`
                  : "It counts as soon as you send it."
                : "You'll go to Fleeca to pay. Your entry counts once the bank confirms it."}
            </span>
          </div>
        </form>
      );
      form = more ? (
        <details class="reg-more">
          <summary class="btn ghost">＋ Send another ({mine.length} of {registration.maxEntries})</summary>
          {inner}
        </details>
      ) : (
        inner
      );
    }
    body = (
      <>
        {mine.length > 0 ? (
          <YourEntries
            registration={registration}
            entries={mine}
            questions={questions}
            hidden={hidden}
            action={action}
            editable={!closed || isFull(registration)}
          />
        ) : null}
        {form}
      </>
    );
  }
  return (
    <>
      <Facts registration={registration} />
      {body}
    </>
  );
};

/**
 * The signed-in character a section's form was sent as, and where on its page
 * to go back to, or a response to send instead: off to sign in, or back with
 * why the form was refused.
 */
export function formSender(deps: SiteDeps, anchor: string) {
  return async (c: Context) => {
    const body = await c.req.parseBody({ all: true });
    const next = safeNext(field(body, "next") || undefined, "/");
    const back = `${next}#${anchor}`;
    const visitor = needCharacter(c, deps, back);
    if (visitor instanceof Response) return { response: visitor } as const;
    const refused = checkPublicCsrf(c, deps.web, visitor, field(body, "_csrf"));
    if (refused) {
      setFlash(c, deps.web, { tone: "bad", lines: [refused] });
      return { response: c.redirect(back) } as const;
    }
    return { visitor, body, back } as const;
  };
}

/** A signed-in visitor, as somebody entering or applying. */
export function entrantOf(visitor: Visitor & { character: GtawCharacterRef }): Entrant {
  return {
    gtawId: visitor.session.gtawId,
    characterId: visitor.character.id,
    name: characterName(visitor.character),
    userId: visitor.link?.userId ?? null,
  };
}

/**
 * Whether a visitor may see an entry's picture: anybody once it's on show (a
 * public question, an entry that's in and not hidden, while voting or the
 * results are up), and otherwise only the one who sent it. Staff see every
 * picture on the dashboard's own route.
 */
export function mayViewEntryImage(image: forms.RegistrationImage, gtawId: number | null): boolean {
  const entry = registrations.getEntry(image.entryId);
  const question = forms.getQuestion(image.questionId);
  if (!entry || !question) return false;
  if (gtawId !== null && entry.gtawId === gtawId) return true;
  const registration = registrations.getRegistration(entry.registrationId);
  if (!registration || registration.removedAt !== null) return false;
  const showing = registration.resultsAt !== null || voteState(registration) === "open";
  return showing && question.public && question.removedAt === null && standing(entry);
}

export function registerRegistrations(app: Hono<any>, deps: SiteDeps): void {
  const { web, client } = deps;
  const guildId = web.guildId;
  const sender = formSender(deps, REGISTER_ANCHOR);
  const entrant = entrantOf;
  const flash = (c: Context, result: { ok: true; notes: string[] } | { ok: false; reason: string }) =>
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });

  /** To the bank, in, or back to the page saying why not. */
  const outcome = (
    c: Context,
    back: string,
    result: { ok: true; value: EnterOutcome; notes: string[] } | { ok: false; reason: string },
    saved = "Your entry is saved, but not paid yet.",
  ) => {
    if (!result.ok) {
      setFlash(c, web, { tone: "bad", lines: [result.reason] });
      return c.redirect(back);
    }
    const value = result.value;
    if (value.kind === "pay") {
      c.header("Cache-Control", "no-store");
      c.header("Referrer-Policy", "no-referrer");
      return c.redirect(value.url, 302);
    }
    if (value.kind === "in") {
      setFlash(c, web, { tone: "ok", lines: result.notes });
      return c.redirect(back);
    }
    setFlash(c, web, { tone: "bad", lines: [saved, value.why] });
    return c.redirect(back);
  };

  const entryId = (c: Context) => Number(c.req.param("id"));

  app.post("/register/:slug{[a-z0-9-]+}", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    return outcome(c, sent.back, await enter(client, guildId, c.req.param("slug"), entrant(sent.visitor), sent.body));
  });

  app.post("/register/:slug{[a-z0-9-]+}/entries/:id{[0-9]+}/pay", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    return outcome(c, sent.back, await pay(guildId, c.req.param("slug"), sent.visitor.character.id, entryId(c)));
  });

  app.post("/register/:slug{[a-z0-9-]+}/entries/:id{[0-9]+}/edit", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    flash(c, await editEntry(client, guildId, c.req.param("slug"), entrant(sent.visitor), entryId(c), sent.body));
    return c.redirect(sent.back);
  });

  app.post("/register/:slug{[a-z0-9-]+}/entries/:id{[0-9]+}/cancel", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    flash(c, withdraw(client, guildId, c.req.param("slug"), entrant(sent.visitor), entryId(c)));
    return c.redirect(sent.back);
  });

  app.post("/register/:slug{[a-z0-9-]+}/vote", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    const who = entrant(sent.visitor);
    const slug = c.req.param("slug");
    const entry = Number(field(sent.body, "entry"));
    if ((registrations.registrationBySlug(guildId, slug)?.voteFee ?? 0) > 0) {
      const bought = await buyVotes(guildId, slug, who, entry, field(sent.body, "votes"), field(sent.body, "understood") === "1");
      return outcome(c, sent.back, bought, "Your votes are saved, but not paid for yet.");
    }
    flash(c, castVote(guildId, slug, { gtawId: who.gtawId, characterId: who.characterId, name: who.name }, entry));
    return c.redirect(sent.back);
  });

  app.post("/register/:slug{[a-z0-9-]+}/votes/:id{[0-9]+}/pay", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    const paying = await payVotes(guildId, c.req.param("slug"), sent.visitor.session.gtawId, Number(c.req.param("id")));
    return outcome(c, sent.back, paying, "Your votes are saved, but not paid for yet.");
  });

  // Pages opened before entries had their own buttons: these act on the one waiting to pay.
  app.post("/register/:slug{[a-z0-9-]+}/pay", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    return outcome(c, sent.back, await pay(guildId, c.req.param("slug"), sent.visitor.character.id));
  });

  app.post("/register/:slug{[a-z0-9-]+}/cancel", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    flash(c, withdraw(client, guildId, c.req.param("slug"), entrant(sent.visitor)));
    return c.redirect(sent.back);
  });

  app.get("/register/images/:id{[0-9]+}", (c) => {
    const image = forms.getImage(Number(c.req.param("id")));
    const visitor = readVisitor(c, web);
    if (!image || !mayViewEntryImage(image, visitor?.session.gtawId ?? null)) return c.text("Not found", 404);
    c.header("Content-Type", image.contentType);
    c.header("Cache-Control", "private, max-age=300");
    c.header("X-Content-Type-Options", "nosniff");
    return c.body(new Uint8Array(image.data));
  });
}
