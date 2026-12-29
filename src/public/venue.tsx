import type { Context, Hono } from "hono";
import { setFlash, field } from "../web/forms.js";
import { At } from "./times.js";
import { formatMoney } from "../treasury.js";
import * as venue from "../db/venueStore.js";
import { VENUE_STATUS_META, venueName, type VenueSettings } from "../db/venueStore.js";
import { MAX_MINUTES, MAX_OPEN_PER_CHARACTER, MIN_MINUTES, ask, withdraw, type RequestTyped } from "../ops/venue.js";
import { checkPublicCsrf, characterName, readVisitor, type Visitor } from "./session.js";
import { needCharacter } from "./account.js";
import { renderDiscordMarkdown } from "../web/markdown.js";
import type { GtawCharacterRef } from "../types.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * The event venue: asking to hold an event there.
 *
 * Everybody can read what the venue is and how to ask. Asking is as a
 * character, signed in with GTA:World: the event, the day and time (UTC, the
 * server's time, like every other time on the site), how long, how many
 * guests and what they'll need. They follow each request here, with our
 * answer, and can withdraw one until it's settled.
 */

const EMPTY: RequestTyped = { eventName: "", kind: "", organiser: "", date: "", time: "", hours: "3", guests: "", needs: "", notes: "", phone: "" };

type Signed = Visitor & { character: GtawCharacterRef };

/** How long, in hours, from half an hour to twelve. */
const LENGTHS = Array.from({ length: (MAX_MINUTES - MIN_MINUTES) / 30 + 1 }, (_, i) => (MIN_MINUTES + i * 30) / 60);

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function registerVenue(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const { web, client } = deps;
  const guildId = web.guildId;

  const page = (c: Context, visitor: Visitor | null, typed: RequestTyped, error: string | null) => {
    const settings = venue.getVenueSettings(guildId);
    const signed = visitor?.character ? (visitor as Signed) : null;
    const asked = signed ? venue.listVenueRequests(guildId, { characterId: signed.character.id }, 20) : [];
    const name = venueName(settings);
    const signIn = `/auth/login?for=site&next=${encodeURIComponent("/venue")}`;

    return kit.frame(
      c,
      { title: settings.name?.trim() ? `Book ${settings.name.trim()}` : "Book our venue", path: "/venue" },
      <>
        <section class="wrap page-head">
          <div class="eyebrow">Hold your event with us</div>
          <h1>{settings.name?.trim() ? `Book ${settings.name.trim()}` : "Book our venue"}</h1>
          {settings.intro ? (
            <div class="prose lead" dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(settings.intro) }} />
          ) : (
            <p class="prose lead">
              A party, a meeting, a wedding or a market day of your own: ask for a date and tell us about it, and we'll get back
              to you here.
            </p>
          )}
          <ul class="venue-facts">
            {settings.capacity > 0 ? (
              <li>
                <strong>Up to {settings.capacity}</strong> guests
              </li>
            ) : null}
            <li>
              Ask at least <strong>a day</strong> ahead, and up to <strong>{settings.maxDays} days</strong>
            </li>
            <li>
              From <strong>half an hour</strong> to <strong>twelve hours</strong>
            </li>
          </ul>
        </section>

        <section class="band venue-band">
          <div class="wrap">
            {!settings.open ? (
              <div class="callout">
                <p>
                  <strong>{capitalise(name)} isn't taking requests just now.</strong> Do check back.
                </p>
              </div>
            ) : error ? (
              <div class="callout" role="alert">
                <p>{error}</p>
              </div>
            ) : null}
            {settings.open ? (
              signed ? (
                <VenueForm typed={typed} settings={settings} csrf={signed.session.csrfToken} name={characterName(signed.character)} />
              ) : (
                <div class="shop-signin card">
                  {visitor && !visitor.character ? (
                    <>
                      <p>Choose which of your characters is asking, and the form appears here.</p>
                      <a class="btn primary" href="/characters?next=%2Fvenue">
                        Choose a character
                      </a>
                    </>
                  ) : deps.gtawEnabled ? (
                    <>
                      <p>Sign in with GTA:World to ask, as one of your characters.</p>
                      <a class="btn gtaw" href={signIn}>
                        <span class="pip">GW</span> Sign in to ask
                      </a>
                    </>
                  ) : (
                    <p class="muted">Asking online isn't set up yet. Ask us at the market.</p>
                  )}
                </div>
              )
            ) : null}
          </div>
        </section>

        {signed ? (
          <section class="wrap narrow venue-requests">
            <h2 class="portal-h2">Your requests</h2>
            {asked.length === 0 ? (
              <div class="card empty">Nothing asked yet as {characterName(signed.character)}.</div>
            ) : (
              asked.map((request) => {
                const meta = VENUE_STATUS_META[request.status];
                const hours = request.durationMinutes / 60;
                return (
                  <div class="card app-card" id={`request-${request.id}`}>
                    <div class="app-head">
                      <div>
                        <h3>{request.eventName}</h3>
                        <span class="muted small">
                          Request #{request.id} · asked <At ms={request.createdAt} />
                        </span>
                      </div>
                      <span class={`tag ${request.status === "approved" ? "ok" : meta.open ? "warn" : ""}`}>
                        {meta.emoji} {meta.label}
                      </span>
                    </div>
                    <dl class="answers">
                      <dt>When</dt>
                      <dd>
                        <At ms={request.startsAt} />, for {hours === 1 ? "an hour" : `${hours} hours`}
                      </dd>
                      <dt>Guests</dt>
                      <dd>{request.guests}</dd>
                      {request.kind ? (
                        <>
                          <dt>What it is</dt>
                          <dd>{request.kind}</dd>
                        </>
                      ) : null}
                      <dt>From us</dt>
                      <dd>{request.staffReply ?? meta.requesterNote}</dd>
                      {request.fee !== null ? (
                        <>
                          <dt>Hire fee</dt>
                          <dd>{request.fee === 0 ? "Free" : formatMoney(request.fee)}</dd>
                        </>
                      ) : null}
                    </dl>
                    {meta.open ? (
                      <form method="post" action={`/venue/requests/${request.id}/withdraw`} class="actions">
                        <input type="hidden" name="_csrf" value={signed.session.csrfToken} />
                        <button class="btn ghost small" type="submit">
                          Withdraw this request
                        </button>
                      </form>
                    ) : null}
                  </div>
                );
              })
            )}
          </section>
        ) : null}
      </>,
    );
  };

  app.get("/venue", async (c) => page(c, readVisitor(c, web), EMPTY, null));

  app.post("/venue/requests", async (c) => {
    const visitor = needCharacter(c, deps, "/venue");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const refused = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (refused) {
      setFlash(c, web, { tone: "bad", lines: [refused] });
      return c.redirect("/venue");
    }
    const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string) : "");
    const typed: RequestTyped = {
      eventName: field(body, "event_name"),
      kind: field(body, "kind"),
      organiser: field(body, "organiser"),
      date: field(body, "date"),
      time: field(body, "time"),
      hours: field(body, "hours"),
      guests: field(body, "guests"),
      needs: text("needs"),
      notes: text("notes"),
      phone: field(body, "phone"),
    };
    const result = await ask(
      client,
      guildId,
      { gtawId: visitor.session.gtawId, characterId: visitor.character.id, name: characterName(visitor.character) },
      typed,
    );
    if (!result.ok) {
      c.status(400);
      return page(c, visitor, typed, result.reason);
    }
    setFlash(c, web, { tone: "ok", lines: result.notes });
    return c.redirect(`/venue#request-${result.value.id}`);
  });

  app.post("/venue/requests/:id/withdraw", async (c) => {
    const visitor = needCharacter(c, deps, "/venue");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const refused = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    const result = refused
      ? ({ ok: false, reason: refused } as const)
      : await withdraw(client, guildId, visitor.character.id, Number(c.req.param("id")));
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/venue");
  });
}

const VenueForm = ({ typed, settings, csrf, name }: { typed: RequestTyped; settings: VenueSettings; csrf: string; name: string }) => (
  <form method="post" action="/venue/requests" class="form-layout single venue-form" id="venue-form">
    <input type="hidden" name="_csrf" value={csrf} />
    <fieldset>
      <legend>Your event</legend>
      <p class="muted small">Asking as {name}.</p>
      <div class="row2">
        <div class="field">
          <label for="venue-name">What it's called</label>
          <input id="venue-name" type="text" name="event_name" maxlength={80} value={typed.eventName} required placeholder="The Harvest Social" />
        </div>
        <div class="field">
          <label for="venue-kind">What kind of event</label>
          <input id="venue-kind" type="text" name="kind" maxlength={60} value={typed.kind} placeholder="Birthday party, meeting, wedding…" />
        </div>
        <div class="field wide">
          <label for="venue-organiser">For a business or group?</label>
          <input id="venue-organiser" type="text" name="organiser" maxlength={80} value={typed.organiser} placeholder="Optional: who it's for, if not just you" />
        </div>
      </div>
    </fieldset>
    <fieldset>
      <legend>When</legend>
      <p class="muted small">Times are UTC, the server's time, like everywhere on this site.</p>
      <div class="venue-when">
        <div class="field">
          <label for="venue-date">Day</label>
          <input id="venue-date" type="date" name="date" value={typed.date} required />
        </div>
        <div class="field">
          <label for="venue-time">Starts (UTC)</label>
          <input id="venue-time" type="time" name="time" value={typed.time} required />
        </div>
        <div class="field">
          <label for="venue-hours">For</label>
          <select id="venue-hours" name="hours">
            {LENGTHS.map((hours) => (
              <option value={String(hours)} selected={String(hours) === typed.hours}>
                {hours === 0.5 ? "Half an hour" : hours === 1 ? "An hour" : `${hours} hours`}
              </option>
            ))}
          </select>
        </div>
        <div class="field">
          <label for="venue-guests">Guests</label>
          <input
            id="venue-guests"
            type="number"
            name="guests"
            min={1}
            max={settings.capacity > 0 ? settings.capacity : undefined}
            value={typed.guests}
            required
            placeholder="About how many"
          />
        </div>
      </div>
    </fieldset>
    <fieldset>
      <legend>Anything else</legend>
      <div class="row2">
        <div class="field wide">
          <label for="venue-needs">What you'll need</label>
          <textarea id="venue-needs" name="needs" rows={3} maxlength={1000} placeholder="Tables, chairs, power, a stage, catering from the market…">
            {typed.needs}
          </textarea>
        </div>
        <div class="field">
          <label for="venue-phone">Phone, in case we need you</label>
          <input id="venue-phone" type="text" name="phone" maxlength={30} value={typed.phone} placeholder="Optional" />
        </div>
        <div class="field wide">
          <label for="venue-notes">Notes</label>
          <textarea id="venue-notes" name="notes" rows={3} maxlength={1000}>
            {typed.notes}
          </textarea>
        </div>
      </div>
    </fieldset>
    <div class="actions spread">
      <span class="muted small">Nothing's booked until we approve it. Up to {MAX_OPEN_PER_CHARACTER} requests waiting at once.</span>
      <button class="btn primary" type="submit">
        Send request
      </button>
    </div>
  </form>
);
