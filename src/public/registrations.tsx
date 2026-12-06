import type { FC } from "hono/jsx";
import type { Context, Hono } from "hono";
import { setFlash, field } from "../web/forms.js";
import * as store from "../db/store.js";
import * as registrations from "../db/registrationStore.js";
import { closedReason, enter, isFull, pay, withdraw, type EnterOutcome, type Entrant } from "../ops/registrations.js";
import { At } from "./times.js";
import { formatMoney } from "../treasury.js";
import { checkPublicCsrf, characterName, safeNext, type Visitor } from "./session.js";
import { needCharacter } from "./account.js";
import { publicStart, type GtawCharacterRef } from "../types.js";
import type { SiteDeps } from "./site.js";

/**
 * Paid sign-ups on the website, like a market event: what a page's Registration
 * form section shows, and where its buttons go.
 *
 * Entering saves the entry and sends them straight to a Fleeca link made for
 * it. Back on the page afterwards they see where it stands: waiting for the
 * bank, or paid with their number. The bank is read every minute, so paid
 * shows soon after they pay.
 */

/** Where the section sits on its page, for the buttons to come back to. */
export const REGISTER_ANCHOR = "register";

/** What a visitor who's signed in looks like to the section. */
export interface RegistrationViewer {
  csrf: string;
  character: { id: number; name: string } | null;
}

/** The fee, when and where, and the places left. */
const Facts: FC<{ registration: registrations.Registration }> = ({ registration }) => {
  const event = registration.shiftId ? store.getShift(registration.shiftId) : null;
  const paid = registrations.countsFor(registration.id).paid;
  return (
    <div class="reg-facts">
      <div>
        <span class="muted small">Entry</span>
        <b>{formatMoney(registration.fee)}</b>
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
      {registration.capacity !== null ? (
        <div>
          <span class="muted small">Places left</span>
          <b>
            {Math.max(0, registration.capacity - paid)} of {registration.capacity}
          </b>
        </div>
      ) : (
        <div>
          <span class="muted small">Entered so far</span>
          <b>{paid}</b>
        </div>
      )}
    </div>
  );
};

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

  const fee = formatMoney(registration.fee);
  const action = (path: string) => `/register/${registration.slug}${path}`;
  const hidden = viewer ? (
    <>
      <input type="hidden" name="_csrf" value={viewer.csrf} />
      <input type="hidden" name="next" value={here} />
    </>
  ) : null;
  const entry = viewer?.character ? registrations.entryFor(registration.id, viewer.character.id) : null;
  const closed = closedReason(registration);

  let body: unknown;
  if (editing) {
    body = (
      <p class="muted small">
        Visitors who are signed in see the sign-up here: their name, a phone number and anything else, then they're sent
        to the bank to pay {fee}. Once paid, they see their entry number here.
      </p>
    );
  } else if (entry?.status === "paid") {
    body = (
      <div class="callout ok">
        <p>
          <strong>
            ✅ {entry.name} is in: entry #{entry.number}.
          </strong>
        </p>
        <p class="small">
          Paid{entry.paidAt ? <> <At ms={entry.paidAt} /></> : null}. Can't make it after all? Get in touch with us.
        </p>
      </div>
    );
  } else if (entry?.status === "unpaid" && viewer) {
    body = (
      <div class="callout">
        <p>
          <strong>⏳ {entry.name}'s entry is saved, but not paid yet.</strong>
        </p>
        {isFull(registration) ? (
          <p class="small">
            It filled up before you paid: all {registration.capacity} places are taken. You haven't been charged.
          </p>
        ) : (
          <p class="small">
            It counts once the bank confirms it. That shows here within a minute or two of paying, so come back to check.
          </p>
        )}
        <div class="actions start">
          {isFull(registration) ? null : (
            <form method="post" action={action("/pay")}>
              {hidden}
              <button class="btn primary" type="submit">
                Pay {fee}
              </button>
            </form>
          )}
          <form method="post" action={action("/cancel")}>
            {hidden}
            <button class="btn ghost small" type="submit">
              Cancel my entry
            </button>
          </form>
        </div>
      </div>
    );
  } else if (closed) {
    body = <p class="muted">{closed}</p>;
  } else if (!viewer) {
    body = (
      <a class="btn gtaw" href={`/auth/login?for=site&next=${encodeURIComponent(`${here}#${REGISTER_ANCHOR}`)}`}>
        <span class="pip">GW</span> Sign in with GTA:World to enter
      </a>
    );
  } else if (!viewer.character) {
    body = (
      <a class="btn" href={`/characters?next=${encodeURIComponent(`${here}#${REGISTER_ANCHOR}`)}`}>
        Choose which character is entering
      </a>
    );
  } else {
    body = (
      <form method="post" action={action("")} class="reg-form">
        {hidden}
        {entry?.status === "cancelled" ? <p class="muted small">You cancelled before. You're welcome back.</p> : null}
        <div class="row2">
          <div class="field">
            <label for="reg-name">Entering as</label>
            <input id="reg-name" type="text" value={viewer.character.name} readonly />
          </div>
          <div class="field">
            <label for="reg-phone">
              Phone number <span class="muted">(optional)</span>
            </label>
            <input id="reg-phone" type="text" name="phone" maxlength={30} autocomplete="off" placeholder="555-0123" />
          </div>
          <div class="field wide">
            <label for="reg-notes">
              Anything else <span class="muted">(optional)</span>
            </label>
            <textarea id="reg-notes" name="notes" rows={2} maxlength={500} placeholder="Who you're running with, or anything we should know" />
          </div>
        </div>
        <div class="actions start">
          <button class="btn primary" type="submit">
            Enter and pay {fee}
          </button>
          <span class="muted small">You'll go to Fleeca to pay. Your entry counts once the bank confirms it.</span>
        </div>
      </form>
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
    const body = await c.req.parseBody();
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

export function registerRegistrations(app: Hono<any>, deps: SiteDeps): void {
  const { web, client } = deps;
  const guildId = web.guildId;
  const sender = formSender(deps, REGISTER_ANCHOR);
  const entrant = entrantOf;

  /** To the bank, or back to the page saying why not. */
  const outcome = (c: Context, back: string, result: { ok: true; value: EnterOutcome } | { ok: false; reason: string }) => {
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
    setFlash(c, web, { tone: "bad", lines: ["Your entry is saved, but not paid yet.", value.why] });
    return c.redirect(back);
  };

  app.post("/register/:slug{[a-z0-9-]+}", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    const result = await enter(client, guildId, c.req.param("slug"), entrant(sent.visitor), {
      phone: field(sent.body, "phone"),
      notes: typeof sent.body.notes === "string" ? sent.body.notes : "",
    });
    return outcome(c, sent.back, result);
  });

  app.post("/register/:slug{[a-z0-9-]+}/pay", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    return outcome(c, sent.back, await pay(guildId, c.req.param("slug"), sent.visitor.character.id));
  });

  app.post("/register/:slug{[a-z0-9-]+}/cancel", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    const result = withdraw(client, guildId, c.req.param("slug"), entrant(sent.visitor));
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect(sent.back);
  });
}
