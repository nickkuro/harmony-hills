import type { FC } from "hono/jsx";
import type { Context, Hono } from "hono";
import { setFlash, field } from "../web/forms.js";
import * as registrations from "../db/registrationStore.js";
import * as sponsors from "../db/sponsorStore.js";
import { apply, boothsTaken, pay, sponsorsClosedReason, withdraw, type PayOutcome } from "../ops/sponsors.js";
import { formatMoney } from "../treasury.js";
import { entrantOf, formSender, type RegistrationViewer } from "./registrations.js";
import type { SiteDeps } from "./site.js";

/**
 * Sponsoring a registration on the website, like the 5K: a business gives
 * money and gets a booth at the event. What a page's Sponsor form section
 * shows, and where its buttons go.
 *
 * Asking is free; staff approve it on the dashboard, and only then is the
 * business sent to the bank, through a link made for it alone. The section
 * also thanks the sponsors who've paid, by name.
 */

export const SPONSOR_ANCHOR = "sponsor";

/** The live part of a Sponsor form section. */
export const SponsorPanel: FC<{
  guildId: string;
  slug: string;
  here: string;
  viewer: RegistrationViewer | null;
  editing: boolean;
}> = ({ guildId, slug, here, viewer, editing }) => {
  const registration = slug ? registrations.registrationBySlug(guildId, slug) : null;
  if (!registration) {
    return editing ? (
      <p class="muted">
        {slug ? <>No registration is called <code>{slug}</code>.</> : "This section doesn't name a registration yet."} Put the
        short name of the one being sponsored here, from Scheduling → Registrations on the dashboard.
      </p>
    ) : (
      <p class="muted">We aren't taking sponsors just now.</p>
    );
  }

  const action = (path: string) => `/sponsor/${registration.slug}${path}`;
  const hidden = viewer ? (
    <>
      <input type="hidden" name="_csrf" value={viewer.csrf} />
      <input type="hidden" name="next" value={here} />
    </>
  ) : null;
  const mine = viewer?.character ? sponsors.sponsorFor(registration.id, viewer.character.id) : null;
  const closed = sponsorsClosedReason(registration);
  const thanked = sponsors.paidSponsors(registration.id);
  const note = mine?.staffNote ? (
    <p class="small">
      <strong>From us:</strong> {mine.staffNote}
    </p>
  ) : null;

  let body: unknown;
  if (editing) {
    body = (
      <p class="muted small">
        Visitors who are signed in see the application here: the business, what they'd give and what they'd do at their
        booth. You approve it on the dashboard, and then they pay here.
      </p>
    );
  } else if (mine && mine.status === "paid") {
    body = (
      <div class="callout ok">
        <p>
          <strong>🤝 {mine.business} is a sponsor. Thank you!</strong>
        </p>
        <p class="small">Your booth is confirmed.</p>
        {note}
      </div>
    );
  } else if (mine && mine.status === "approved" && viewer) {
    body = (
      <div class="callout ok">
        <p>
          <strong>👍 {mine.business} is approved.</strong>
        </p>
        <p class="small">
          Pay {formatMoney(mine.amount)} to confirm your booth. It shows here within a minute or two of paying.
        </p>
        {note}
        <div class="actions start">
          <form method="post" action={action("/pay")}>
            {hidden}
            <button class="btn primary" type="submit">
              Pay {formatMoney(mine.amount)}
            </button>
          </form>
          <form method="post" action={action("/withdraw")}>
            {hidden}
            <button class="btn ghost small" type="submit">
              Withdraw
            </button>
          </form>
        </div>
      </div>
    );
  } else if (mine && mine.status === "pending" && viewer) {
    body = (
      <div class="callout">
        <p>
          <strong>⏳ We've got {mine.business}'s application.</strong>
        </p>
        <p class="small">
          Offering {formatMoney(mine.amount)}. We'll be in touch, and once it's approved you pay here to confirm your booth.
        </p>
        <form method="post" action={action("/withdraw")} class="actions start">
          {hidden}
          <button class="btn ghost small" type="submit">
            Withdraw
          </button>
        </form>
      </div>
    );
  } else if (closed) {
    body = <p class="muted">{closed}</p>;
  } else if (!viewer) {
    body = (
      <a class="btn gtaw" href={`/auth/login?for=site&next=${encodeURIComponent(`${here}#${SPONSOR_ANCHOR}`)}`}>
        <span class="pip">GW</span> Sign in with GTA:World to apply
      </a>
    );
  } else if (!viewer.character) {
    body = (
      <a class="btn" href={`/characters?next=${encodeURIComponent(`${here}#${SPONSOR_ANCHOR}`)}`}>
        Choose which character speaks for the business
      </a>
    );
  } else {
    body = (
      <form method="post" action={action("")} class="reg-form">
        {hidden}
        {mine && mine.status === "declined" ? (
          <div class="callout">
            <p class="small">Your last application wasn't taken on.</p>
            {note}
          </div>
        ) : null}
        <div class="row2">
          <div class="field">
            <label for="sp-business">Business</label>
            <input id="sp-business" type="text" name="business" maxlength={100} required autocomplete="organization" placeholder="Bean Machine" />
          </div>
          <div class="field">
            <label for="sp-amount">What you'd give</label>
            <input
              id="sp-amount"
              type="text"
              name="amount"
              inputmode="numeric"
              required
              autocomplete="off"
              placeholder={registration.sponsorMin !== null ? String(registration.sponsorMin) : "10000"}
            />
          </div>
          <div class="field">
            <label for="sp-contact">Speaking for it</label>
            <input id="sp-contact" type="text" value={viewer.character.name} readonly />
          </div>
          <div class="field">
            <label for="sp-phone">
              Phone number <span class="muted">(optional)</span>
            </label>
            <input id="sp-phone" type="text" name="phone" maxlength={30} autocomplete="off" placeholder="555-0123" />
          </div>
          <div class="field wide">
            <label for="sp-booth">At your booth</label>
            <textarea
              id="sp-booth"
              name="booth"
              rows={3}
              maxlength={500}
              required
              placeholder="What you'd hand out, sell or show: free coffee for the runners, say"
            />
          </div>
          <div class="field wide">
            <label for="sp-notes">
              Anything else <span class="muted">(optional)</span>
            </label>
            <textarea id="sp-notes" name="notes" rows={2} maxlength={500} />
          </div>
        </div>
        <div class="actions start">
          <button class="btn primary" type="submit">
            Apply to sponsor
          </button>
          <span class="muted small">Nothing to pay yet: we'll approve it first, and then you pay here.</span>
        </div>
      </form>
    );
  }

  return (
    <>
      <div class="reg-facts">
        <div>
          <span class="muted small">Sponsorship</span>
          <b>{registration.sponsorMin !== null ? `From ${formatMoney(registration.sponsorMin)}` : "Any amount"}</b>
        </div>
        {registration.booths !== null ? (
          <div>
            <span class="muted small">Booths left</span>
            <b>
              {Math.max(0, registration.booths - boothsTaken(registration))} of {registration.booths}
            </b>
          </div>
        ) : null}
      </div>
      {body}
      {thanked.length > 0 ? (
        <p class="sponsor-thanks small">
          <span class="muted">With thanks to our sponsors:</span> {thanked.map((one) => one.business).join(", ")}
        </p>
      ) : null}
    </>
  );
};

export function registerSponsors(app: Hono<any>, deps: SiteDeps): void {
  const { web, client } = deps;
  const guildId = web.guildId;
  const sender = formSender(deps, SPONSOR_ANCHOR);

  const done = (c: Context, back: string, result: { ok: true; notes: string[] } | { ok: false; reason: string }) => {
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect(back);
  };

  app.post("/sponsor/:slug{[a-z0-9-]+}", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    const text = (name: string) => (typeof sent.body[name] === "string" ? (sent.body[name] as string) : "");
    return done(
      c,
      sent.back,
      apply(client, guildId, c.req.param("slug"), entrantOf(sent.visitor), {
        business: field(sent.body, "business"),
        phone: field(sent.body, "phone"),
        amount: field(sent.body, "amount"),
        booth: text("booth"),
        notes: text("notes"),
      }),
    );
  });

  app.post("/sponsor/:slug{[a-z0-9-]+}/pay", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    const result = await pay(guildId, c.req.param("slug"), sent.visitor.character.id);
    if (!result.ok) return done(c, sent.back, result);
    const value: PayOutcome = result.value;
    if (value.kind === "pay") {
      c.header("Cache-Control", "no-store");
      c.header("Referrer-Policy", "no-referrer");
      return c.redirect(value.url, 302);
    }
    setFlash(c, web, { tone: "bad", lines: [value.why] });
    return c.redirect(sent.back);
  });

  app.post("/sponsor/:slug{[a-z0-9-]+}/withdraw", async (c) => {
    const sent = await sender(c);
    if ("response" in sent) return sent.response;
    return done(c, sent.back, withdraw(client, guildId, c.req.param("slug"), entrantOf(sent.visitor)));
  });
}
