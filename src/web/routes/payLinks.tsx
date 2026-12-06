import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { isDraft, text, valuesFor, type Draft } from "../drafts.js";
import { formatMoney } from "../../treasury.js";
import { NAME_MAX } from "../../ops/payLinks.js";
import type { PayLink, PayLinkTotals } from "../../db/payLinkStore.js";
import type { ShiftRow } from "../../types.js";

/**
 * Payment links on the dashboard: `/pay/<name>` addresses on the website that
 * send whoever opens them to the bank to pay a set amount, for an event's
 * tickets or entry, or for giving a set amount.
 */

export const NEW_FORM = "/payment-links/new";

const NO_TOTALS: PayLinkTotals = { paid: 0, taken: 0 };

const Address: FC<{ publicUrl: string; link: PayLink }> = ({ publicUrl, link }) => (
  <span class="mono">
    {publicUrl}/pay/{link.name}
  </span>
);

export const PayLinkTable: FC<{
  links: PayLink[];
  totals: Map<number, PayLinkTotals>;
  events: Map<number, ShiftRow>;
  publicUrl: string;
}> = ({ links, totals, events, publicUrl }) => (
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>Address</th>
          <th>Amount</th>
          <th>Event</th>
          <th>Opened</th>
          <th>Paid</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {links.map((link) => {
          const total = totals.get(link.id) ?? NO_TOTALS;
          const event = link.shiftId ? events.get(link.shiftId) : undefined;
          return (
            <tr>
              <td>
                <a href={`/payment-links/${link.id}`}>/pay/{link.name}</a>
                {link.label ? <div class="muted small">{link.label}</div> : null}
                <div class="muted small">
                  <Address publicUrl={publicUrl} link={link} />
                </div>
              </td>
              <td>{formatMoney(link.amount)}</td>
              <td>{event ? <a href={`/events/${event.id}`}>{event.title}</a> : <span class="muted">—</span>}</td>
              <td>{link.visits}</td>
              <td>
                {total.paid}
                {total.paid > 0 ? <div class="muted small">{formatMoney(total.taken)}</div> : null}
              </td>
              <td>
                <Tag tone={link.enabled ? "ok" : undefined}>{link.enabled ? "On" : "Off"}</Tag>{" "}
                {link.donation ? <Tag>Donation</Tag> : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

/** The fields shared by making one and changing one. */
const Fields: FC<{
  values: { name: string; label: string; amount: string; shiftId: string; donation: boolean };
  events: ShiftRow[];
  /** Fixed to one event, from its page. */
  fixedEvent?: ShiftRow | null;
  publicUrl: string;
  renaming?: boolean;
}> = ({ values, events, fixedEvent, publicUrl, renaming }) => (
  <>
    <label>
      Name
      <input
        type="text"
        name="name"
        autocomplete="off"
        required
        maxlength={NAME_MAX}
        pattern="[a-z0-9]+(-[a-z0-9]+)*"
        value={values.name}
        placeholder="summer-gala"
      />
      <span class="muted">
        The end of its address: {publicUrl}/pay/<strong>name</strong>. Lowercase letters, numbers and hyphens, and
        no two links can share one.
        {renaming ? " Changing it stops the old address working, so anything already handed out goes nowhere." : ""}
      </span>
    </label>

    <label>
      Amount
      <input
        type="text"
        name="amount"
        inputmode="numeric"
        autocomplete="off"
        required
        value={values.amount}
        placeholder="1000"
      />
      <span class="muted">Whole dollars. Everybody who opens it pays exactly this.</span>
    </label>

    <label>
      Description <span class="muted">(optional)</span>
      <input
        type="text"
        name="label"
        autocomplete="off"
        maxlength={100}
        value={values.label}
        placeholder="Summer Gala ticket"
      />
      <span class="muted">
        What they're paying for, on the bank's page. Left blank, it's the event's name, or the link's.
      </span>
    </label>

    {fixedEvent ? (
      <input type="hidden" name="shiftId" value={String(fixedEvent.id)} />
    ) : (
      <label>
        Event <span class="muted">(optional)</span>
        <select name="shiftId">
          <option value="">None</option>
          {events.map((event) => (
            <option value={String(event.id)} selected={values.shiftId === String(event.id)}>
              {event.title}
            </option>
          ))}
        </select>
        <span class="muted">For a ticket or entry link: it's listed on the event's page too.</span>
      </label>
    )}

    <label class="chip solo">
      <input type="checkbox" name="donation" value="1" checked={values.donation} />
      <span class="mark" aria-hidden="true" />
      <span>Counts as a donation</span>
    </label>
    <p class="muted">
      Off, what's paid is a sale, like a ticket, and stays out of the donations and anybody's giving for the year. On,
      it's recorded as a donation like any other payment.
    </p>
  </>
);

export const NewPayLinkForm: FC<{
  csrf: string;
  token: string;
  events: ShiftRow[];
  publicUrl: string;
  draft?: Draft | null;
  fixedEvent?: ShiftRow | null;
  /** Where to come back to. */
  next?: string;
}> = ({ csrf, token, events, publicUrl, draft, fixedEvent, next }) => {
  const kept = valuesFor(draft, NEW_FORM);
  const refused = isDraft(kept);
  return (
    <details open={refused}>
      <summary>{fixedEvent ? "Make a payment link for this event" : "Make a payment link"}</summary>
      <form method="post" action={NEW_FORM} class="stacked">
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <Fields
          values={{
            name: text(kept, "name") ?? "",
            label: text(kept, "label") ?? "",
            amount: text(kept, "amount") ?? "",
            shiftId: text(kept, "shiftId") ?? "",
            donation: refused ? text(kept, "donation") === "1" : false,
          }}
          events={events}
          fixedEvent={fixedEvent}
          publicUrl={publicUrl}
        />
        <button class="btn" type="submit">
          Make it
        </button>
      </form>
    </details>
  );
};

export const PayLinksPage: FC<{
  links: PayLink[];
  totals: Map<number, PayLinkTotals>;
  events: Map<number, ShiftRow>;
  eventChoices: ShiftRow[];
  publicUrl: string;
  fleeca: boolean;
  canManage: boolean;
  csrf: string;
  token: string;
  draft?: Draft | null;
}> = ({ links, totals, events, eventChoices, publicUrl, fleeca, canManage, csrf, token, draft }) => (
  <>
    <h1>Payment links</h1>
    <p class="sub">
      Addresses on the website that send whoever opens them to the bank to pay a set amount: put one on a poster or
      post it in-game for an event's tickets or entry. Every visit gets a fresh payment page, so one address does for
      everybody. Nobody has to sign in.
      {fleeca ? "" : " Fleeca isn't set up yet, so until it is they show a \"not taking payments\" page."}
    </p>
    {/* The links, and the form for another beside them. */}
    <div class={canManage ? "columns" : undefined}>
      <div class="col">
        {links.length === 0 ? <Empty>No payment links yet.</Empty> : <PayLinkTable links={links} totals={totals} events={events} publicUrl={publicUrl} />}
      </div>
      {canManage ? (
        <div class="col">
          <section class="manage">
            <h2>Make one</h2>
            <NewPayLinkForm csrf={csrf} token={token} events={eventChoices} publicUrl={publicUrl} draft={draft} />
          </section>
        </div>
      ) : null}
    </div>
  </>
);

export const PayLinkDetail: FC<{
  link: PayLink;
  totals: PayLinkTotals;
  event: ShiftRow | null;
  eventChoices: ShiftRow[];
  publicUrl: string;
  members: MemberNames;
  canManage: boolean;
  csrf: string;
  deleteToken: string;
  draft?: Draft | null;
}> = ({ link, totals, event, eventChoices, publicUrl, members, canManage, csrf, deleteToken, draft }) => {
  const kept = valuesFor(draft, `/payment-links/${link.id}`);
  const refused = isDraft(kept);
  const was = (name: string, fallback: string) => text(kept, name) ?? fallback;
  return (
    <>
      <h1>/pay/{link.name}</h1>
      <p class="sub">
        <Tag tone={link.enabled ? "ok" : undefined}>{link.enabled ? "On" : "Off"}</Tag> · {formatMoney(link.amount)}
        {link.donation ? " · counts as a donation" : " · a sale, not a donation"}
      </p>

      <div class="tiles">
        <div class="tile blue">
          <div class="n">{link.visits}</div>
          <div class="l">Opened</div>
          <div class="s">Each one sent to the bank</div>
        </div>
        <div class="tile green">
          <div class="n">{totals.paid}</div>
          <div class="l">Paid</div>
          <div class="s">{formatMoney(totals.taken)} taken</div>
        </div>
      </div>

      <dl class="record">
        <dt>Address</dt>
        <dd>
          <a href={`${publicUrl}/pay/${link.name}`}>
            <Address publicUrl={publicUrl} link={link} />
          </a>
        </dd>
        <dt>On the bank's page</dt>
        <dd>{link.label ?? <span class="muted">The {event ? "event's" : "link's"} name</span>}</dd>
        <dt>Event</dt>
        <dd>{event ? <a href={`/events/${event.id}`}>{event.title}</a> : <span class="muted">None</span>}</dd>
        <dt>Made by</dt>
        <dd>
          <Member id={link.createdBy} names={members} /> · <When ms={link.createdAt} />
        </dd>
      </dl>
      <p class="muted">
        Payments are counted once the bank reports them, within a minute or so. Only payments made through the link
        are seen.
      </p>

      {canManage ? (
        <section class="manage">
          <h2>Change it</h2>
          <form method="post" action={`/payment-links/${link.id}/switch`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="enabled" value={link.enabled ? "0" : "1"} />
            <button class={link.enabled ? "btn ghost" : "btn"} type="submit">
              {link.enabled ? "Switch it off" : "Switch it on"}
            </button>
          </form>

          <details open={refused}>
            <summary>Edit</summary>
            <form method="post" action={`/payment-links/${link.id}`} class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <Fields
                values={{
                  name: was("name", link.name),
                  label: was("label", link.label ?? ""),
                  amount: was("amount", String(link.amount)),
                  shiftId: was("shiftId", link.shiftId ? String(link.shiftId) : ""),
                  donation: refused ? text(kept, "donation") === "1" : link.donation,
                }}
                events={eventChoices}
                publicUrl={publicUrl}
                renaming
              />
              <button class="btn" type="submit">
                Save
              </button>
            </form>
          </details>

          <details>
            <summary>Delete</summary>
            <form method="post" action={`/payment-links/${link.id}/delete`} class="confirm">
              <input type="hidden" name="_csrf" value={csrf} />
              <input type="hidden" name="_action" value={deleteToken} />
              <p>
                The address stops working and its name is free for another link. What's been paid through it stays
                out of the donations{link.donation ? "" : ", as before"}.
              </p>
              <button class="btn danger" type="submit">
                Delete /pay/{link.name}
              </button>
            </form>
          </details>
        </section>
      ) : null}
    </>
  );
};

/** On an event's page: its ticket or entry links. */
export const EventPayLinks: FC<{
  event: ShiftRow;
  links: PayLink[];
  totals: Map<number, PayLinkTotals>;
  publicUrl: string;
  canManage: boolean;
  csrf: string;
  token: string;
  draft?: Draft | null;
}> = ({ event, links, totals, publicUrl, canManage, csrf, token, draft }) => (
  <section>
    <h2>Payment links ({links.length})</h2>
    <p class="sub">
      Website addresses for this event's tickets or entry: whoever opens one is sent to the bank to pay. All of them
      are on <a href="/payment-links">Treasury → Payment links</a>.
    </p>
    {links.length === 0 ? (
      <Empty>None for this event.</Empty>
    ) : (
      <PayLinkTable links={links} totals={totals} events={new Map([[event.id, event]])} publicUrl={publicUrl} />
    )}
    {canManage ? (
      <NewPayLinkForm
        csrf={csrf}
        token={token}
        events={[]}
        publicUrl={publicUrl}
        draft={draft}
        fixedEvent={event}
        next={`/events/${event.id}`}
      />
    ) : null}
  </section>
);
