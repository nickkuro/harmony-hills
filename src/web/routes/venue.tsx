import type { FC } from "hono/jsx";
import { Empty, Tag, When } from "../layout.js";
import { formatMoney } from "../../treasury.js";
import { VENUE_STATUSES, VENUE_STATUS_META, venueName, type VenueRequest, type VenueSettings } from "../../db/venueStore.js";

/**
 * Venue requests on the dashboard: who wants to hold an event at the venue,
 * when, and what they'll need, answered here; and the venue's own settings.
 */

const tone = (request: VenueRequest): "ok" | "warn" | "bad" | undefined =>
  request.status === "new" ? "warn" : request.status === "approved" ? "ok" : request.status === "declined" ? "bad" : undefined;

const length = (minutes: number): string => {
  const hours = minutes / 60;
  return hours === 1 ? "1 hour" : `${hours} hours`;
};

const RequestTable: FC<{ list: VenueRequest[]; clashes: Set<number> }> = ({ list, clashes }) => (
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Event</th>
          <th>When</th>
          <th>Guests</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {list.map((request) => (
          <tr>
            <td class="mono">
              <a href={`/venue-requests/${request.id}`}>#{request.id}</a>
            </td>
            <td>
              {request.eventName}
              <div class="muted small">{request.organiser ? `${request.characterName} for ${request.organiser}` : request.characterName}</div>
            </td>
            <td>
              <When ms={request.startsAt} />
              <div class="muted small">{length(request.durationMinutes)}</div>
            </td>
            <td>{request.guests}</td>
            <td>
              <Tag tone={tone(request)}>{VENUE_STATUS_META[request.status].label}</Tag>
              {clashes.has(request.id) ? <> <Tag tone="bad">Clashes</Tag></> : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const VenueRequestsPage: FC<{
  open: VenueRequest[];
  settled: VenueRequest[];
  clashes: Set<number>;
  settings: VenueSettings;
  canSetUp: boolean;
  channelSet: boolean;
  csrf: string;
}> = ({ open, settled, clashes, settings, canSetUp, channelSet, csrf }) => (
  <>
    <h1>Venue requests</h1>
    <p class="sub">
      People asking to hold their event at {venueName(settings)}, from the website's <a href="/venue">venue page</a>. Answer each
      one here: they read your answer on the website. Approving one can put it on the events calendar.
      {channelSet ? " Each is also posted to the events channel in Discord." : " Pick an events channel in Settings → Channels to have them posted to Discord too."}
    </p>
    {!settings.open ? (
      <div class="callout warn">
        <p>The venue is closed to requests. Open it in the settings below.</p>
      </div>
    ) : null}
    <div class="columns even">
      <div class="col">
        <h2>Open, soonest first</h2>
        {open.length === 0 ? <Empty>No open requests.</Empty> : <RequestTable list={open} clashes={clashes} />}
      </div>
      <div class="col">
        <h2>Settled</h2>
        {settled.length === 0 ? <Empty>Nothing yet.</Empty> : <RequestTable list={settled} clashes={new Set()} />}
      </div>
    </div>

    <section class="manage">
      <h2>The venue</h2>
      {canSetUp ? (
        <form method="post" action="/venue-requests/settings" class="stacked">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="open" value="0" />
          <label class="inline">
            <input type="checkbox" name="open" value="1" checked={settings.open ? true : undefined} /> Taking requests
          </label>
          <label>
            What it's called
            <input type="text" name="name" maxlength={60} value={settings.name ?? ""} placeholder="The Barn" />
            <span class="muted">Blank reads as "our event venue".</span>
          </label>
          <label>
            Most guests it holds
            <input type="text" name="capacity" inputmode="numeric" value={settings.capacity ? String(settings.capacity) : ""} placeholder="No limit" />
          </label>
          <label>
            How far ahead people can ask, in days
            <input type="text" name="max_days" inputmode="numeric" value={String(settings.maxDays)} />
          </label>
          <label>
            A few words about it
            <textarea data-markdown name="intro" rows={4} maxlength={1500}>
              {settings.intro ?? ""}
            </textarea>
            <span class="muted">Discord markdown, shown at the top of the venue page. Blank for the standard words.</span>
          </label>
          <button class="btn" type="submit">
            Save the venue
          </button>
        </form>
      ) : (
        <p class="muted">
          {settings.open ? "Taking requests" : "Closed to requests"}
          {settings.capacity > 0 ? ` · up to ${settings.capacity} guests` : ""} · up to {settings.maxDays} days ahead
        </p>
      )}
    </section>
  </>
);

export const VenueRequestDetail: FC<{
  request: VenueRequest;
  settings: VenueSettings;
  clashes: VenueRequest[];
  handledBy: string | null;
  canHandle: boolean;
  csrf: string;
}> = ({ request, settings, clashes, handledBy, canHandle, csrf }) => (
  <>
    <p class="crumbs">
      <a href="/venue-requests">Venue requests</a> ›
    </p>
    <h1>
      {request.eventName} <Tag tone={tone(request)}>{VENUE_STATUS_META[request.status].label}</Tag>
    </h1>
    <p class="sub">
      Request #{request.id} · {request.organiser ? `${request.characterName} for ${request.organiser}` : request.characterName} · asked{" "}
      <When ms={request.createdAt} />
      {handledBy ? ` · last handled by ${handledBy}` : ""}
    </p>

    {clashes.length > 0 ? (
      <div class="callout bad">
        <p>
          <strong>It clashes with {clashes.length === 1 ? "a booking" : `${clashes.length} bookings`} already approved:</strong>
        </p>
        <ul>
          {clashes.map((other) => (
            <li>
              <a href={`/venue-requests/${other.id}`}>{other.eventName}</a>, <When ms={other.startsAt} /> for {length(other.durationMinutes)}
            </li>
          ))}
        </ul>
      </div>
    ) : null}

    <dl class="record">
      <dt>When</dt>
      <dd>
        <When ms={request.startsAt} /> for {length(request.durationMinutes)}
      </dd>
      <dt>Guests</dt>
      <dd>
        {request.guests}
        {settings.capacity > 0 ? <span class="muted"> of {settings.capacity} it holds</span> : null}
      </dd>
      <dt>What it is</dt>
      <dd>{request.kind ?? "—"}</dd>
      <dt>They'll need</dt>
      <dd class="prewrap">{request.needs ?? "—"}</dd>
      <dt>Their notes</dt>
      <dd class="prewrap">{request.notes ?? "—"}</dd>
      <dt>Phone</dt>
      <dd>{request.phone ?? "—"}</dd>
      <dt>Our answer</dt>
      <dd class="prewrap">{request.staffReply ?? "—"}</dd>
      <dt>Hire fee</dt>
      <dd>{request.fee === null ? "—" : request.fee === 0 ? "Free" : formatMoney(request.fee)}</dd>
      {request.shiftId !== null ? (
        <>
          <dt>On the calendar</dt>
          <dd>
            <a href={`/events/${request.shiftId}`}>Event #{request.shiftId}</a>
          </dd>
        </>
      ) : null}
    </dl>

    {canHandle && request.status !== "withdrawn" ? (
      <section class="manage">
        <h2>Answer</h2>
        <form method="post" action={`/venue-requests/${request.id}`} class="stacked">
          <input type="hidden" name="_csrf" value={csrf} />
          <label>
            Status
            <select name="status">
              {VENUE_STATUSES.filter((status) => status !== "withdrawn").map((status) => (
                <option value={status} selected={status === request.status}>
                  {VENUE_STATUS_META[status].emoji} {VENUE_STATUS_META[status].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Your answer
            <textarea name="reply" rows={4} maxlength={1000}>
              {request.staffReply ?? ""}
            </textarea>
            <span class="muted">They read it on the website: when to arrive, what's included, or why not.</span>
          </label>
          <label>
            Hire fee, in dollars
            <input type="text" name="fee" inputmode="numeric" value={request.fee === null ? "" : String(request.fee)} placeholder="Blank for none said, 0 for free" />
            <span class="muted">Shown to them. Take it with a payment link or in person.</span>
          </label>
          {request.shiftId === null ? (
            <label class="inline">
              <input type="checkbox" name="calendar" value="1" checked /> When approved, add it to the events calendar
            </label>
          ) : null}
          <button class="btn" type="submit">
            Save
          </button>
        </form>
      </section>
    ) : null}
  </>
);
