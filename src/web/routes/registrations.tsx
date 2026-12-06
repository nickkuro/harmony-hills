import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { isDraft, text, valuesFor, type Draft } from "../drafts.js";
import { formatMoney } from "../../treasury.js";
import {
  ENTRY_STATUS_META,
  type EntryCounts,
  type Registration,
  type RegistrationEntry,
} from "../../db/registrationStore.js";
import type { ShiftRow } from "../../types.js";
import { SPONSOR_STATUS_META, type Sponsor, type SponsorCounts } from "../../db/sponsorStore.js";

/**
 * Registrations on the dashboard: paid sign-ups on the website, like a 5K
 * run, with everybody who's entered and whether the bank says they've paid.
 */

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
    sponsorsOpen: boolean;
    sponsorMin: string;
    booths: string;
  };
  events: ShiftRow[];
  renaming?: boolean;
}> = ({ values, events, renaming }) => (
  <>
    <label>
      Title
      <input type="text" name="title" autocomplete="off" required maxlength={100} value={values.title} placeholder="5K Run" />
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
        placeholder="5k"
      />
      <span class="muted">
        How a page's <strong>Registration form</strong> section finds it, in the site editor. Lowercase letters, numbers
        and hyphens.
        {renaming ? " Changing it means changing that section to match." : ""}
      </span>
    </label>
    <label>
      Entry fee
      <input type="text" name="fee" inputmode="numeric" autocomplete="off" required value={values.fee} placeholder="1000" />
      <span class="muted">Whole dollars, paid online through Fleeca when they enter.</span>
    </label>
    <label>
      Places <span class="muted">(optional)</span>
      <input type="text" name="capacity" inputmode="numeric" autocomplete="off" value={values.capacity} placeholder="No limit" />
      <span class="muted">Once this many have paid, it shows as full and takes no more.</span>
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
    <fieldset>
      <legend>Sponsors</legend>
      <label class="inline">
        <input type="checkbox" name="sponsorsOpen" value="1" checked={values.sponsorsOpen} /> Taking sponsors
      </label>
      <p class="muted small">
        Businesses apply on a page with a <strong>Sponsor form</strong> section naming it, give money, and get a booth.
        You approve them here before they pay.
      </p>
      <label>
        The least a sponsor gives <span class="muted">(optional)</span>
        <input type="text" name="sponsorMin" inputmode="numeric" autocomplete="off" value={values.sponsorMin} placeholder="Any amount" />
      </label>
      <label>
        Booths <span class="muted">(optional)</span>
        <input type="text" name="booths" inputmode="numeric" autocomplete="off" value={values.booths} placeholder="No limit" />
        <span class="muted">Held for a sponsor once approved. When they're all held, it takes no more applications.</span>
      </label>
    </fieldset>
  </>
);

export const RegistrationsPage: FC<{
  rows: { registration: Registration; counts: EntryCounts; sponsors: SponsorCounts }[];
  events: ShiftRow[];
  canManage: boolean;
  csrf: string;
  draft: Draft | null;
}> = ({ rows, events, canManage, csrf, draft }) => {
  const kept = valuesFor(draft, NEW_FORM);
  return (
    <>
      <h1>Registrations</h1>
      <p class="sub">
        Paid sign-ups on the website, like a 5K run. Somebody signed in with GTA:World enters as their character and is
        sent to a Fleeca link made for their entry alone. The bank is read every minute, and the entry is marked paid,
        with its number, once their link has been. Put one on a page with a <strong>Registration form</strong> section in
        the site editor.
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
                <th>Paid</th>
                <th>Not paid yet</th>
                <th>Taken</th>
                <th>Sponsors</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ registration, counts, sponsors }) => (
                <tr>
                  <td>
                    <a href={`/registrations/${registration.id}`}>{registration.title}</a>
                    <div class="muted small mono">{registration.slug}</div>
                  </td>
                  <td>{formatMoney(registration.fee)}</td>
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
                    <a href={`/registrations/${registration.id}#sponsors`}>{sponsors.paid}</a>
                    {sponsors.pending > 0 ? (
                      <div>
                        <Tag tone="warn">{sponsors.pending} waiting</Tag>
                      </div>
                    ) : null}
                    {sponsors.paid > 0 ? <div class="muted small">{formatMoney(sponsors.given)} given</div> : null}
                  </td>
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
          <details open={isDraft(kept)}>
            <summary>Make a registration</summary>
            <form method="post" action={NEW_FORM} class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <Fields
                values={{
                  title: text(kept, "title") ?? "",
                  slug: text(kept, "slug") ?? "",
                  fee: text(kept, "fee") ?? "",
                  capacity: text(kept, "capacity") ?? "",
                  shiftId: text(kept, "shiftId") ?? "",
                  open: isDraft(kept) ? text(kept, "open") === "1" : true,
                  sponsorsOpen: isDraft(kept) ? text(kept, "sponsorsOpen") === "1" : true,
                  sponsorMin: text(kept, "sponsorMin") ?? "",
                  booths: text(kept, "booths") ?? "",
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
  sponsors: Sponsor[];
  sponsorCounts: SponsorCounts;
  events: ShiftRow[];
  members: MemberNames;
  publicUrl: string;
  canManage: boolean;
  csrf: string;
  draft: Draft | null;
}> = ({
  registration,
  counts,
  entries,
  event,
  pages,
  sponsors,
  sponsorCounts,
  events,
  members,
  publicUrl,
  canManage,
  csrf,
  draft,
}) => {
  const editPath = `/registrations/${registration.id}/edit`;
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
        <State registration={registration} counts={counts} /> · {formatMoney(registration.fee)} an entry ·{" "}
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
          <div class="l">Paid</div>
        </div>
        <div class="card">
          <div class="n">{counts.unpaid}</div>
          <div class="l">Entered, not paid yet</div>
        </div>
        <div class="card">
          <div class="n">{formatMoney(counts.taken)}</div>
          <div class="l">Taken</div>
        </div>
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

      <h2>Entries ({entries.length})</h2>
      {entries.length === 0 ? (
        <Empty>Nobody has entered yet.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Entrant</th>
                <th>Phone</th>
                <th>Status</th>
                <th>Paid</th>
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
                    {entry.notes ? <div class="small prewrap">{entry.notes}</div> : null}
                  </td>
                  <td class="nowrap">{entry.phone ?? <span class="muted">—</span>}</td>
                  <td>
                    <Tag tone={entry.status === "paid" ? "ok" : entry.status === "unpaid" ? "warn" : undefined}>
                      {ENTRY_STATUS_META[entry.status].emoji} {ENTRY_STATUS_META[entry.status].label}
                    </Tag>
                  </td>
                  <td>
                    {entry.paidAt ? (
                      <>
                        {entry.paidAmount !== null ? formatMoney(entry.paidAmount) : ""} · <When ms={entry.paidAt} />
                        <div class="muted small">
                          {entry.paidHow === "hand" ? (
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
                  </td>
                  <td>
                    <When ms={entry.createdAt} />
                  </td>
                  {actions ? (
                    <td class="row-actions">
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
                            <p class="muted small">They paid. Refund them by hand if it's owed.</p>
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

      <h2 id="sponsors">Sponsors ({sponsors.length})</h2>
      <p class="muted small">
        {registration.sponsorsOpen ? "Taking sponsors" : "Not taking sponsors"}
        {registration.sponsorMin !== null ? `, from ${formatMoney(registration.sponsorMin)}` : ""}
        {registration.booths !== null
          ? ` · ${sponsorCounts.paid + sponsorCounts.approved} of ${registration.booths} booths held`
          : ""}
        {sponsorCounts.paid > 0 ? ` · ${formatMoney(sponsorCounts.given)} given` : ""}. What a sponsor pays through the bank
        is recorded with the donations too.
      </p>
      {sponsors.length === 0 ? (
        <Empty>No business has asked yet.</Empty>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Business</th>
                <th>Giving</th>
                <th>At their booth</th>
                <th>Status</th>
                {actions ? <th></th> : null}
              </tr>
            </thead>
            <tbody>
              {sponsors.map((sponsor) => (
                <tr id={`sponsor-${sponsor.id}`}>
                  <td>
                    <strong>{sponsor.business}</strong>
                    <div class="muted small">
                      {sponsor.contactName}
                      {sponsor.userId ? (
                        <>
                          {" "}
                          (<Member id={sponsor.userId} names={members} />)
                        </>
                      ) : null}
                      {sponsor.phone ? <span class="nowrap"> · {sponsor.phone}</span> : null}
                    </div>
                    {sponsor.notes ? <div class="small prewrap">{sponsor.notes}</div> : null}
                  </td>
                  <td>
                    {formatMoney(sponsor.amount)}
                    {sponsor.paidAt ? (
                      <div class="muted small">
                        Paid <When ms={sponsor.paidAt} />
                        {sponsor.paidHow === "hand" ? ", by hand" : sponsor.payerName ? `, by ${sponsor.payerName}` : ""}
                      </div>
                    ) : null}
                  </td>
                  <td class="prewrap small">{sponsor.booth ?? <span class="muted">—</span>}</td>
                  <td>
                    <Tag tone={sponsor.status === "paid" ? "ok" : sponsor.status === "pending" || sponsor.status === "approved" ? "warn" : undefined}>
                      {SPONSOR_STATUS_META[sponsor.status].emoji} {SPONSOR_STATUS_META[sponsor.status].label}
                    </Tag>
                    {sponsor.staffNote ? <div class="muted small">Note: {sponsor.staffNote}</div> : null}
                  </td>
                  {actions ? (
                    <td class="row-actions">
                      {sponsor.status === "pending" || sponsor.status === "approved" || sponsor.status === "declined" ? (
                        <details class="row-confirm">
                          <summary>{sponsor.status === "pending" ? "Answer…" : "Change…"}</summary>
                          <form method="post" action={`/registrations/sponsors/${sponsor.id}/decide`}>
                            <input type="hidden" name="_csrf" value={csrf} />
                            <textarea name="note" rows={2} maxlength={1000} placeholder="A note to them (optional)">
                              {sponsor.staffNote ?? ""}
                            </textarea>
                            <button class="btn primary small" type="submit" name="decision" value="approve">
                              Approve
                            </button>{" "}
                            <button class="btn ghost small" type="submit" name="decision" value="decline">
                              Decline
                            </button>
                          </form>
                        </details>
                      ) : null}
                      {sponsor.status === "approved" ? (
                        <form method="post" action={`/registrations/sponsors/${sponsor.id}/paid`}>
                          <input type="hidden" name="_csrf" value={csrf} />
                          <button class="btn ghost small" type="submit" title="For money taken in person">
                            Mark paid by hand
                          </button>
                        </form>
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
                  sponsorsOpen: isDraft(kept) ? text(kept, "sponsorsOpen") === "1" : registration.sponsorsOpen,
                  sponsorMin: text(kept, "sponsorMin") ?? (registration.sponsorMin === null ? "" : String(registration.sponsorMin)),
                  booths: text(kept, "booths") ?? (registration.booths === null ? "" : String(registration.booths)),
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
function participantLine(entry: RegistrationEntry): string {
  return [`#${entry.number}`, entry.name, entry.phone, entry.notes?.replace(/\s+/g, " ")].filter(Boolean).join(" · ");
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
}> = ({ registration, counts, participants, event, members }) => (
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
      <Empty>Nobody has paid yet.</Empty>
    ) : (
      <>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>Discord</th>
                <th>Phone</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {participants.map((entry) => (
                <tr>
                  <td class="mono">{entry.number}</td>
                  <td>{entry.name}</td>
                  <td>{entry.userId ? <Member id={entry.userId} names={members} /> : <span class="muted">—</span>}</td>
                  <td class="nowrap">{entry.phone ?? <span class="muted">—</span>}</td>
                  <td class="prewrap">{entry.notes ?? <span class="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>As text</h2>
        <p class="muted small">One to a line, to paste into Discord or a document.</p>
        <div class="copy-list">
          <pre data-copy-value>{participants.map(participantLine).join("\n")}</pre>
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
          <a href={`/registrations/${registration.id}`}>{registration.title}</a> · {counts.paid} paid
          {registration.capacity !== null ? ` of ${registration.capacity}` : ""}
          {counts.unpaid > 0 ? <span class="muted">, {counts.unpaid} not paid yet</span> : null} ·{" "}
          <a href={`/registrations/${registration.id}/participants`}>Participants list</a>
        </p>
      ))}
    </>
  );
