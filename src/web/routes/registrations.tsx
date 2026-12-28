import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { isDraft, text, valuesFor, type Draft } from "../drafts.js";
import { formatMoney } from "../../treasury.js";
import {
  ENTRY_STATUS_META,
  JUDGING,
  JUDGING_META,
  type EntryCounts,
  type Registration,
  type RegistrationEntry,
} from "../../db/registrationStore.js";
import type { RegistrationQuestion } from "../../db/registrationFormStore.js";
import { answerText, TEMPLATES, TEMPLATE_KEYS, type TemplateKey } from "../../registrationQuestions.js";
import { PLACE_EMOJI, PLACE_LABEL, PLACES } from "../../ops/registrationJudging.js";
import type { ShiftRow } from "../../types.js";

/**
 * Registrations on the dashboard: sign-ups and contests on the website, from
 * a paid market event to a free naming contest, with everybody who's entered,
 * what they said, whether the bank says they've paid, and the winners.
 */

const feeText = (fee: number) => (fee === 0 ? "Free" : formatMoney(fee));

/** A UTC moment split for a date input and a time input. */
const splitUtc = (ms: number | null) => {
  if (ms === null) return { date: "", time: "" };
  const iso = new Date(ms).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
};

export const NEW_FORM = "/registrations/new";

/** Open, closed or full, as a tag. */
const State: FC<{ registration: Registration; counts: EntryCounts }> = ({ registration, counts }) =>
  registration.removedAt !== null ? (
    <Tag>Taken off the list</Tag>
  ) : !registration.open ? (
    <Tag>Closed</Tag>
  ) : registration.capacity !== null && counts.paid >= registration.capacity ? (
    <Tag tone="warn">Full</Tag>
  ) : (
    <Tag tone="ok">Open</Tag>
  );

/** The fields shared by making one and changing one. */
const Fields: FC<{
  values: {
    title: string;
    slug: string;
    fee: string;
    capacity: string;
    shiftId: string;
    open: boolean;
    maxEntries: string;
    judging: string;
    opensDate: string;
    opensTime: string;
    closesDate: string;
    closesTime: string;
    voteFee: string;
    approveEntries: boolean;
    announce: boolean;
  };
  events: ShiftRow[];
  renaming?: boolean;
}> = ({ values, events, renaming }) => (
  <>
    <label>
      Title
      <input type="text" name="title" autocomplete="off" required maxlength={100} value={values.title} placeholder="Harvest Fair" />
    </label>
    <label>
      Short name
      <input
        type="text"
        name="slug"
        autocomplete="off"
        required
        maxlength={40}
        pattern="[a-z0-9]+(-[a-z0-9]+)*"
        value={values.slug}
        placeholder="harvest-fair"
      />
      <span class="muted">
        How a page's <strong>Registration form</strong> section finds it, in the site editor. Lowercase letters, numbers
        and hyphens.
        {renaming ? " Changing it means changing that section to match." : ""}
      </span>
    </label>
    <label>
      Entry fee
      <input type="text" name="fee" inputmode="numeric" autocomplete="off" value={values.fee} placeholder="0 for free" />
      <span class="muted">Whole dollars, paid online through Fleeca when they enter. 0, or empty, is free: an entry counts as soon as it's sent.</span>
    </label>
    <label>
      Entries per person
      <input type="text" name="maxEntries" inputmode="numeric" autocomplete="off" value={values.maxEntries} placeholder="1" />
      <span class="muted">How many one character can send, from 1 to 10: say 3 name suggestions each.</span>
    </label>
    <fieldset>
      <legend>How winners are chosen</legend>
      {JUDGING.map((judging) => (
        <label class="inline reg-judging-choice">
          <input type="radio" name="judging" value={judging} checked={values.judging === judging} /> {JUDGING_META[judging].label}
          <span class="muted small"> · {JUDGING_META[judging].blurb}</span>
        </label>
      ))}
      <label class="inline reg-judging-choice">
        <input type="checkbox" name="approveEntries" value="1" checked={values.approveEntries} /> Check entries before they're shown
        <span class="muted small"> · each one waits for a member of staff to approve it before it's on the website, the ballot or the results</span>
      </label>
      <label class="inline reg-judging-choice">
        <input type="checkbox" name="announce" value="1" checked={values.announce} /> Announce it in Discord
        <span class="muted small"> · voting opening, its last day and the results, in the public events channel (or the events channel)</span>
      </label>
            <div class="reg-vote-fields">
        <p class="muted small">For a public vote:</p>
        <label>
          Voting opens (UTC) <span class="muted">(optional: leave empty to open it by hand)</span>
          <span class="closure-pair">
            <input type="date" name="opens_date" value={values.opensDate} />
            <input type="time" name="opens_time" value={values.opensTime} />
          </span>
          <span class="muted">Entries close when voting opens.</span>
        </label>
        <label>
          Voting closes (UTC) <span class="muted">(optional: leave empty to close it by hand)</span>
          <span class="closure-pair">
            <input type="date" name="closes_date" value={values.closesDate} />
            <input type="time" name="closes_time" value={values.closesTime} />
          </span>
        </label>
        <label>
          A vote costs
          <input type="text" name="voteFee" inputmode="numeric" autocomplete="off" value={values.voteFee} placeholder="0 for one free vote each" />
          <span class="muted">
            Whole dollars. 0, or empty, is one free vote each. With a price, each vote is a donation and people buy as many as they like;
            it counts toward their giving for the year, and the donation form follows it as usual.
          </span>
        </label>
      </div>
    </fieldset>
    <label>
      Places <span class="muted">(optional)</span>
      <input type="text" name="capacity" inputmode="numeric" autocomplete="off" value={values.capacity} placeholder="No limit" />
      <span class="muted">Once this many are in, it shows as full and takes no more.</span>
    </label>
    <label>
      Event <span class="muted">(optional)</span>
      <select name="shiftId">
        <option value="">None</option>
        {events.map((event) => (
          <option value={String(event.id)} selected={String(event.id) === values.shiftId}>
            {event.title} · #{event.id}
          </option>
        ))}
      </select>
      <span class="muted">Its time and place show beside the form, and entries close when it starts.</span>
    </label>
    <label class="inline">
      <input type="checkbox" name="open" value="1" checked={values.open} /> Taking entries
    </label>
  </>
);

export const RegistrationsPage: FC<{
  rows: { registration: Registration; counts: EntryCounts }[];
  events: ShiftRow[];
  canManage: boolean;
  csrf: string;
  draft: Draft | null;
  /** The template picked to start from, if any: it fills in the form below. */
  template: TemplateKey | null;
}> = ({ rows, events, canManage, csrf, draft, template }) => {
  const kept = valuesFor(draft, NEW_FORM);
  const start = TEMPLATES[(text(kept, "template") as TemplateKey) ?? template ?? "signup"] ?? TEMPLATES.signup;
  const chosen: TemplateKey = (text(kept, "template") as TemplateKey) ?? template ?? "signup";
  return (
    <>
      <h1>Registrations</h1>
      <p class="sub">
        Sign-ups and contests on the website: a paid market event, a free naming contest, a best-in-show. Each asks its own
        questions. Somebody signed in with GTA:World enters as their character; a paid entry goes to a Fleeca link made for
        it alone and is in once the bank says so, and a free one is in as soon as it's sent. Winners can be picked by staff
        or voted for by the public. Put one on a page with a <strong>Registration form</strong> section in the site editor.
      </p>
      {rows.length === 0 ? (
        <Empty>None yet.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Registration</th>
                <th>Fee</th>
                <th>In</th>
                <th>Not paid yet</th>
                <th>Taken</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ registration, counts }) => (
                <tr>
                  <td>
                    <a href={`/registrations/${registration.id}`}>{registration.title}</a>
                    <div class="muted small mono">{registration.slug}</div>
                    {registration.judging !== "none" ? (
                      <div class="small">
                        <Tag>{registration.resultsAt !== null ? "Results out" : JUDGING_META[registration.judging].label}</Tag>
                      </div>
                    ) : null}
                  </td>
                  <td>{feeText(registration.fee)}</td>
                  <td>
                    {counts.paid}
                    {registration.capacity !== null ? <span class="muted"> of {registration.capacity}</span> : null}
                    <div class="small">
                      <a href={`/registrations/${registration.id}/participants`}>Participants</a>
                    </div>
                  </td>
                  <td>{counts.unpaid}</td>
                  <td>{formatMoney(counts.taken)}</td>
                  <td>
                    <State registration={registration} counts={counts} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canManage ? (
        <section class="manage">
          <details open={isDraft(kept) || template !== null} id="new">
            <summary>Make a registration</summary>
            <p class="muted small">Start from:</p>
            <div class="reg-templates">
              {TEMPLATE_KEYS.map((key) => (
                <a class={`reg-template${key === chosen ? " on" : ""}`} href={`/registrations?template=${key}#new`}>
                  <strong>{TEMPLATES[key].label}</strong>
                  <span class="muted small">{TEMPLATES[key].blurb}</span>
                </a>
              ))}
            </div>
            {start.questions.length ? (
              <p class="muted small">
                It'll ask {start.questions.map((question) => `“${question.label}”`).join(" and ")}. Change the questions once it's made.
              </p>
            ) : null}
            <form method="post" action={NEW_FORM} class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <input type="hidden" name="template" value={chosen} />
              <Fields
                values={{
                  title: text(kept, "title") ?? "",
                  slug: text(kept, "slug") ?? "",
                  fee: text(kept, "fee") ?? String(start.fee),
                  capacity: text(kept, "capacity") ?? "",
                  shiftId: text(kept, "shiftId") ?? "",
                  open: isDraft(kept) ? text(kept, "open") === "1" : true,
                  maxEntries: text(kept, "maxEntries") ?? String(start.maxEntries),
                  judging: text(kept, "judging") ?? start.judging,
                  opensDate: text(kept, "opens_date") ?? "",
                  opensTime: text(kept, "opens_time") ?? "",
                  closesDate: text(kept, "closes_date") ?? "",
                  closesTime: text(kept, "closes_time") ?? "",
                  voteFee: text(kept, "voteFee") ?? (start.voteFee ? String(start.voteFee) : ""),
                  approveEntries: isDraft(kept) ? text(kept, "approveEntries") === "1" : start.approveEntries === true,
                  announce: isDraft(kept) ? text(kept, "announce") === "1" : start.announce === true,
                }}
                events={events}
              />
              <button class="btn primary" type="submit">
                Make it
              </button>
            </form>
          </details>
        </section>
      ) : null}
    </>
  );
};

export const RegistrationDetail: FC<{
  registration: Registration;
  counts: EntryCounts;
  entries: RegistrationEntry[];
  event: ShiftRow | null;
  /** The website pages with a Registration form section naming it. */
  pages: { slug: string; title: string }[];
  events: ShiftRow[];
  members: MemberNames;
  publicUrl: string;
  canManage: boolean;
  csrf: string;
  draft: Draft | null;
  /** The form, as it stands. */
  questions: RegistrationQuestion[];
  /** Answers and picture ids, by entry and then question. */
  answers: Map<number, Map<number, string>>;
  images: Map<number, Map<number, number>>;
  /** Votes per entry, while judged by vote. */
  votes: Map<number, number>;
  /** The form editor and the judging panel, drawn by their own module. */
  formSection: unknown;
  judgingSection: unknown;
}> = ({
  registration,
  counts,
  entries,
  event,
  pages,
  events,
  members,
  publicUrl,
  canManage,
  csrf,
  draft,
  questions,
  answers,
  images,
  votes,
  formSection,
  judgingSection,
}) => {
  const editPath = `/registrations/${registration.id}/edit`;
  const waitingCount = entries.filter((entry) => entry.status === "paid" && entry.hiddenAt === null && entry.needsApproval && entry.approvedAt === null).length;
  const kept = valuesFor(draft, editPath);
  const removed = registration.removedAt !== null;
  // Taken off the list, it's a record: nothing more to do to its entries.
  const actions = canManage && !removed;
  return (
    <>
      <p class="crumbs">
        <a href="/registrations">Registrations</a> ›
      </p>
      <h1>{registration.title}</h1>
      <p class="sub">
        <State registration={registration} counts={counts} /> ·{" "}
        {registration.fee === 0 ? "Free to enter" : `${formatMoney(registration.fee)} an entry`}
        {registration.maxEntries > 1 ? ` · up to ${registration.maxEntries} each` : ""}
        {registration.judging !== "none" ? ` · ${JUDGING_META[registration.judging].label}` : ""}
        {registration.judging === "vote" && registration.voteFee > 0 ? ` at ${formatMoney(registration.voteFee)} a vote` : ""} ·{" "}
        <span class="mono">{registration.slug}</span>
        {event ? (
          <>
            {" "}
            · for <a href={`/events/${event.id}`}>{event.title}</a>, <When ms={event.startsAt} />
          </>
        ) : null}
      </p>

      <p>
        <a class="btn" href={`/registrations/${registration.id}/participants`}>
          Participants list
        </a>
      </p>

      <div class="cards">
        <div class="card">
          <div class="n">
            {counts.paid}
            {registration.capacity !== null ? <span class="muted small"> of {registration.capacity}</span> : null}
          </div>
          <div class="l">{registration.fee === 0 ? "Entries" : "Paid"}</div>
        </div>
        {registration.fee > 0 || counts.unpaid > 0 ? (
          <>
            <div class="card">
              <div class="n">{counts.unpaid}</div>
              <div class="l">Entered, not paid yet</div>
            </div>
            <div class="card">
              <div class="n">{formatMoney(counts.taken)}</div>
              <div class="l">Taken</div>
            </div>
          </>
        ) : null}
        {registration.judging === "vote" ? (
          <div class="card">
            <div class="n">{[...votes.values()].reduce((sum, n) => sum + n, 0)}</div>
            <div class="l">Votes</div>
          </div>
        ) : null}
      </div>

      <h2>On the website</h2>
      {pages.length > 0 ? (
        <p>
          {pages.map((page, i) => (
            <>
              {i > 0 ? " · " : ""}
              <a href={`${publicUrl}/${page.slug}`}>{page.title}</a> <span class="muted mono small">/{page.slug}</span>
            </>
          ))}
        </p>
      ) : (
        <p class="muted">
          No page shows it yet. In the site editor, add a <strong>Registration form</strong> section to a page and put{" "}
          <code>{registration.slug}</code> under <em>Which registration</em>.
        </p>
      )}

      {formSection}
      {judgingSection}

      <h2 id="entries">Entries ({entries.length})</h2>
      <p class="reg-entries-tools">
        <a class="btn ghost small" href={`/registrations/${registration.id}/entries.csv`} download>
          Download as a spreadsheet (CSV)
        </a>
        {actions && waitingCount > 0 ? (
          <form method="post" action={`/registrations/${registration.id}/approve-all`} class="inline-form">
            <input type="hidden" name="_csrf" value={csrf} />
            <button class="btn small" type="submit">
              Approve all {waitingCount} waiting
            </button>
          </form>
        ) : null}
        {registration.approveEntries ? <span class="muted small">Entries are checked before they're shown.</span> : null}
      </p>
      {entries.length === 0 ? (
        <Empty>Nobody has entered yet.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Entrant</th>
                {questions.map((question) => (
                  <th>{question.label}</th>
                ))}
                <th>Status</th>
                {registration.fee > 0 ? <th>Paid</th> : null}
                {registration.judging === "vote" ? <th>Votes</th> : null}
                {registration.judging !== "none" ? <th>Place</th> : null}
                <th>Entered</th>
                {actions ? <th></th> : null}
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr id={`entry-${entry.id}`}>
                  <td class="mono">{entry.number ?? <span class="muted">—</span>}</td>
                  <td>
                    {entry.name}
                    {entry.userId ? (
                      <div class="muted small">
                        <Member id={entry.userId} names={members} />
                      </div>
                    ) : null}
                  </td>
                  {questions.map((question) => {
                    const imageId = images.get(entry.id)?.get(question.id);
                    const words = answerText(question, answers.get(entry.id)?.get(question.id));
                    return (
                      <td class={question.kind === "long" ? "prewrap small" : undefined}>
                        {question.kind === "image" ? (
                          imageId ? (
                            <a href={`/registrations/images/${imageId}`} target="_blank" rel="noopener">
                              <img class="reg-thumb" src={`/registrations/images/${imageId}`} alt={question.label} loading="lazy" />
                            </a>
                          ) : (
                            <span class="muted">—</span>
                          )
                        ) : (
                          words || <span class="muted">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td>
                    <Tag tone={entry.status === "paid" ? "ok" : entry.status === "unpaid" ? "warn" : undefined}>
                      {entry.status === "paid" && entry.paidHow === "free" ? "✅ In" : `${ENTRY_STATUS_META[entry.status].emoji} ${ENTRY_STATUS_META[entry.status].label}`}
                    </Tag>
                    {entry.hiddenAt ? (
                      <div>
                        <Tag tone="warn">Hidden</Tag>
                      </div>
                    ) : null}
                    {entry.status === "paid" && entry.hiddenAt === null && entry.needsApproval && entry.approvedAt === null ? (
                      <div>
                        <Tag tone="warn">Waiting to be checked</Tag>
                      </div>
                    ) : null}
                  </td>
                  {registration.fee > 0 ? <td>
                    {entry.paidAt ? (
                      <>
                        {entry.paidAmount !== null ? formatMoney(entry.paidAmount) : ""} · <When ms={entry.paidAt} />
                        <div class="muted small">
                          {entry.paidHow === "free" ? (
                            <>Free</>
                          ) : entry.paidHow === "hand" ? (
                            <>
                              By hand, marked by <Member id={entry.markedBy} names={members} />
                            </>
                          ) : (
                            <>Through Fleeca{entry.payerName ? `, by ${entry.payerName}` : ""}</>
                          )}
                        </div>
                      </>
                    ) : (
                      <span class="muted">—</span>
                    )}
                  </td> : null}
                  {registration.judging === "vote" ? <td class="mono">{votes.get(entry.id) ?? 0}</td> : null}
                  {registration.judging !== "none" ? (
                    <td class="nowrap">
                      {actions && registration.resultsAt === null && entry.status === "paid" && entry.hiddenAt === null ? (
                        <form method="post" action={`/registrations/entries/${entry.id}/place`} class="reg-place-form">
                          <input type="hidden" name="_csrf" value={csrf} />
                          <select name="place" aria-label={`Place for entry #${entry.number}`}>
                            <option value="">—</option>
                            {PLACES.map((place) => (
                              <option value={String(place)} selected={entry.place === place}>
                                {PLACE_EMOJI[place]} {PLACE_LABEL[place]}
                              </option>
                            ))}
                          </select>
                          <button class="btn ghost small" type="submit">
                            Set
                          </button>
                        </form>
                      ) : entry.place ? (
                        <>
                          {PLACE_EMOJI[entry.place]} {PLACE_LABEL[entry.place]}
                        </>
                      ) : (
                        <span class="muted">—</span>
                      )}
                    </td>
                  ) : null}
                  <td>
                    <When ms={entry.createdAt} />
                  </td>
                  {actions ? (
                    <td class="row-actions">
                      {entry.status === "paid" && entry.hiddenAt === null && entry.needsApproval && entry.approvedAt === null ? (
                        <form method="post" action={`/registrations/entries/${entry.id}/approve`}>
                          <input type="hidden" name="_csrf" value={csrf} />
                          <button class="btn primary small" type="submit" title="Show it on the website">
                            Approve
                          </button>
                        </form>
                      ) : null}
                      {entry.status === "paid" && registration.resultsAt === null ? (
                        <form method="post" action={`/registrations/entries/${entry.id}/${entry.hiddenAt ? "show" : "hide"}`}>
                          <input type="hidden" name="_csrf" value={csrf} />
                          <button
                            class="btn ghost small"
                            type="submit"
                            title={entry.hiddenAt ? "Back on the website" : "Off the website, the ballot and the results"}
                          >
                            {entry.hiddenAt ? "Show" : "Hide"}
                          </button>
                        </form>
                      ) : null}
                      {entry.status === "unpaid" ? (
                        <form method="post" action={`/registrations/entries/${entry.id}/paid`}>
                          <input type="hidden" name="_csrf" value={csrf} />
                          <button class="btn ghost small" type="submit" title="For money taken in person">
                            Mark paid by hand
                          </button>
                        </form>
                      ) : null}
                      {entry.status === "unpaid" ? (
                        <form method="post" action={`/registrations/entries/${entry.id}/cancel`}>
                          <input type="hidden" name="_csrf" value={csrf} />
                          <button class="btn ghost small" type="submit">
                            Cancel
                          </button>
                        </form>
                      ) : entry.status === "paid" ? (
                        // Paid: asked twice, since it means a refund.
                        <details class="row-confirm">
                          <summary>Cancel…</summary>
                          <form method="post" action={`/registrations/entries/${entry.id}/cancel`}>
                            <input type="hidden" name="_csrf" value={csrf} />
                            <p class="muted small">
                              {entry.paidHow === "free" ? "It's taken out, and any votes for it are taken back." : "They paid. Refund them by hand if it's owed."}
                            </p>
                            <button class="btn danger small" type="submit">
                              Cancel their entry
                            </button>
                          </form>
                        </details>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canManage && !removed ? (
        <section class="manage">
          <h2>Manage</h2>
          <details open={isDraft(kept)}>
            <summary>Change it</summary>
            <form method="post" action={editPath} class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <Fields
                values={{
                  title: text(kept, "title") ?? registration.title,
                  slug: text(kept, "slug") ?? registration.slug,
                  fee: text(kept, "fee") ?? String(registration.fee),
                  capacity: text(kept, "capacity") ?? (registration.capacity === null ? "" : String(registration.capacity)),
                  shiftId: text(kept, "shiftId") ?? (registration.shiftId === null ? "" : String(registration.shiftId)),
                  open: isDraft(kept) ? text(kept, "open") === "1" : registration.open,
                  maxEntries: text(kept, "maxEntries") ?? String(registration.maxEntries),
                  judging: text(kept, "judging") ?? registration.judging,
                  opensDate: text(kept, "opens_date") ?? splitUtc(registration.voteOpensAt).date,
                  opensTime: text(kept, "opens_time") ?? splitUtc(registration.voteOpensAt).time,
                  closesDate: text(kept, "closes_date") ?? splitUtc(registration.voteClosesAt).date,
                  closesTime: text(kept, "closes_time") ?? splitUtc(registration.voteClosesAt).time,
                  voteFee: text(kept, "voteFee") ?? (registration.voteFee ? String(registration.voteFee) : ""),
                  approveEntries: isDraft(kept) ? text(kept, "approveEntries") === "1" : registration.approveEntries,
                  announce: isDraft(kept) ? text(kept, "announce") === "1" : registration.announce,
                }}
                events={event && !events.some((one) => one.id === event.id) ? [event, ...events] : events}
                renaming
              />
              <button class="btn" type="submit">
                Save
              </button>
            </form>
          </details>
          <details>
            <summary>Take it off the list</summary>
            <form method="post" action={`/registrations/${registration.id}/remove`} class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <p class="muted small">
                Stops it taking entries and takes it off this list. Its entries and payments are kept, and a link paid
                late still counts. Any page section naming it says entries aren't open.
              </p>
              <button class="btn danger" type="submit">
                Take it off
              </button>
            </form>
          </details>
        </section>
      ) : null}
    </>
  );
};

/** One participant as a line of text, for pasting into Discord or a document. */
function participantLine(entry: RegistrationEntry, questions: RegistrationQuestion[], answers: Map<number, string> | undefined): string {
  const said = questions
    .filter((question) => question.kind !== "image")
    .map((question) => answerText(question, answers?.get(question.id)).replace(/\s+/g, " "));
  return [`#${entry.number}`, entry.name, ...said].filter(Boolean).join(" · ");
}

/**
 * Who's taking part: the paid entries, by number, the list a marshal or the
 * start line works from. Copyable as plain text, one to a line.
 */
export const ParticipantsPage: FC<{
  registration: Registration;
  counts: EntryCounts;
  /** Paid entries, by number. */
  participants: RegistrationEntry[];
  event: ShiftRow | null;
  members: MemberNames;
  questions: RegistrationQuestion[];
  answers: Map<number, Map<number, string>>;
}> = ({ registration, counts, participants, event, members, questions, answers }) => (
  <>
    <p class="crumbs">
      <a href="/registrations">Registrations</a> › <a href={`/registrations/${registration.id}`}>{registration.title}</a> ›
    </p>
    <h1>Participants</h1>
    <p class="sub">
      {registration.title} · {counts.paid} paid
      {registration.capacity !== null ? ` of ${registration.capacity} places` : ""}
      {event ? (
        <>
          {" "}
          · <a href={`/events/${event.id}`}>{event.title}</a>, <When ms={event.startsAt} />
          {event.location ? `, ${event.location}` : ""}
        </>
      ) : null}
    </p>
    {counts.unpaid > 0 ? (
      <p class="muted small">
        Only those who've paid are listed. {counts.unpaid} more {counts.unpaid === 1 ? "has" : "have"} entered but not paid
        yet: they're on <a href={`/registrations/${registration.id}`}>the registration's page</a>.
      </p>
    ) : null}

    {participants.length === 0 ? (
      <Empty>{registration.fee === 0 ? "Nobody has entered yet." : "Nobody has paid yet."}</Empty>
    ) : (
      <>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>Discord</th>
                {questions
                  .filter((question) => question.kind !== "image")
                  .map((question) => (
                    <th>{question.label}</th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {participants.map((entry) => (
                <tr>
                  <td class="mono">{entry.number}</td>
                  <td>{entry.name}</td>
                  <td>{entry.userId ? <Member id={entry.userId} names={members} /> : <span class="muted">—</span>}</td>
                  {questions
                    .filter((question) => question.kind !== "image")
                    .map((question) => (
                      <td class={question.kind === "long" ? "prewrap" : undefined}>
                        {answerText(question, answers.get(entry.id)?.get(question.id)) || <span class="muted">—</span>}
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>As text</h2>
        <p class="muted small">One to a line, to paste into Discord or a document.</p>
        <div class="copy-list">
          <pre data-copy-value>{participants.map((entry) => participantLine(entry, questions, answers.get(entry.id))).join("\n")}</pre>
          <button type="button" class="btn ghost small" data-copy hidden aria-label="Copy the participants list">
            Copy
          </button>
        </div>
      </>
    )}
  </>
);

/** On an event's page: the paid sign-ups for it, and the way to their participants. */
export const EventRegistrations: FC<{ rows: { registration: Registration; counts: EntryCounts }[] }> = ({ rows }) =>
  rows.length === 0 ? null : (
    <>
      <h2>Registration</h2>
      {rows.map(({ registration, counts }) => (
        <p>
          <a href={`/registrations/${registration.id}`}>{registration.title}</a> · {counts.paid} {registration.fee === 0 ? "in" : "paid"}
          {registration.capacity !== null ? ` of ${registration.capacity}` : ""}
          {counts.unpaid > 0 ? <span class="muted">, {counts.unpaid} not paid yet</span> : null} ·{" "}
          <a href={`/registrations/${registration.id}/participants`}>Participants list</a>
        </p>
      ))}
    </>
  );
