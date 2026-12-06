import type { Context, Hono } from "hono";
import { setFlash, field } from "../web/forms.js";
import { At } from "./times.js";
import { formatMoney } from "../treasury.js";
import * as partners from "../db/partnerStore.js";
import { ORDER_STATUS_META, estimateOf, type Partner } from "../db/partnerStore.js";
import { cancelOrder, placeOrder } from "../ops/partners.js";
import * as pantry from "../db/pantryStore.js";
import { REFILL_LEVEL_META, REFILL_STATUS_META, type PantryInterest, type PantryRefill } from "../db/pantryStore.js";
import { askerFor, cancelRefill, pantriesFor, requestRefill } from "../ops/pantryRefills.js";
import { checkPublicCsrf, characterName, type Visitor } from "./session.js";
import { needCharacter } from "./account.js";
import type { GtawCharacterRef } from "../types.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * The partner portal: where partners and regular locals place bulk orders,
 * and pantry partners ask for their pantry to be refilled.
 *
 * Signed in with GTA:World, as a character staff have made a partner on the
 * dashboard, or one who runs a pantry partner. Everybody else is told what
 * it's for and how to ask.
 */

interface Typed {
  quantities: Map<number, string>;
  neededBy: string;
  delivery: string;
  notes: string;
}

const EMPTY: Typed = { quantities: new Map(), neededBy: "", delivery: "", notes: "" };

/** A refill asked for and refused, held so they needn't type it again. */
interface RefillTyped {
  pantryId: number;
  level: string;
  needs: string;
  notes: string;
  error: string;
}

export function registerPortal(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const { web, client } = deps;
  const guildId = web.guildId;

  const page = (
    c: Context,
    visitor: Visitor & { character: GtawCharacterRef },
    typed: Typed,
    error: string | null,
    refill: RefillTyped | null = null,
  ) => {
    const name = characterName(visitor.character);
    const member = partners.membershipOf(guildId, visitor.character.id);
    const partner = member ? partners.getPartner(member.partnerId) : null;
    const pantries = pantriesFor(guildId, askerFor(guildId, { id: visitor.character.id, name }, visitor.link?.userId ?? null));
    const refills =
      pantries.length > 0 ? (
        <PantryRefills pantries={pantries} csrf={visitor.session.csrfToken} typed={refill} />
      ) : null;

    if (!partner && pantries.length > 0) {
      return kit.frame(
        c,
        { title: "Pantry refills", path: "/portal", noindex: true },
        <section class="wrap page-head narrow">
          <p class="eyebrow">{name}</p>
          <h1>Pantry refills</h1>
          <p class="lead muted">
            Thank you for hosting a pantry. When it's running low, tell us here and we'll bring more.
          </p>
          {refills}
        </section>,
      );
    }

    if (!partner) {
      return kit.frame(
        c,
        { title: "Partner orders", path: "/portal", noindex: true },
        <section class="wrap page-head narrow">
          <p class="eyebrow">{name}</p>
          <h1>Partner orders</h1>
          <div class="card">
            <p>
              This is where our partners and regular local customers place bulk orders, and where our pantry
              partners ask for their pantry to be refilled. {name} isn't set up for either yet.
            </p>
            <p class="muted">
              If you'd like to order from us in bulk, get in touch and we'll set you up.
              {visitor.session.characters.length > 1 ? (
                <>
                  {" "}
                  Ordering for somebody as another character?{" "}
                  <a href="/characters?next=%2Fportal">Switch character</a>.
                </>
              ) : null}
            </p>
          </div>
        </section>,
      );
    }

    const items = partners.listItems(guildId, true);
    const orders = partners.listOrders(guildId, { partnerId: partner.id }, 50);
    return kit.frame(
      c,
      { title: "Partner orders", path: "/portal", noindex: true },
      <section class="wrap page-head narrow">
        <p class="eyebrow">
          {name} · {partner.name}
        </p>
        <h1>Partner orders</h1>
        <p class="lead muted">
          Order for {partner.name} in bulk. We'll confirm, price and arrange it with you, and you can follow it
          here.
          {pantries.length > 0 ? (
            <>
              {" "}
              Pantry running low? <a href="#refills">Ask for a refill</a>.
            </>
          ) : null}
        </p>
        {error ? (
          <div class="callout" role="alert">
            <p>{error}</p>
          </div>
        ) : null}
        <OrderForm partner={partner} items={items} typed={typed} csrf={visitor.session.csrfToken} />
        <h2 class="portal-h2">Orders</h2>
        {orders.length === 0 ? (
          <div class="card empty">Nothing ordered yet.</div>
        ) : (
          orders.map((order) => {
            const meta = ORDER_STATUS_META[order.status];
            const estimate = estimateOf(order);
            const paid = partners.paidAt(order.id);
            const link = partners.paymentsFor(order.id).find((payment) => payment.paidAt === null) ?? null;
            return (
              <div class="card app-card" id={`order-${order.id}`}>
                <div class="app-head">
                  <div>
                    <h3>Order #{order.id}</h3>
                    <span class="muted small">
                      <At ms={order.createdAt} /> · by {order.characterName}
                    </span>
                  </div>
                  <span class="tag">
                    {meta.emoji} {meta.label}
                  </span>
                </div>
                <ul class="order-lines">
                  {order.lines.map((line) => (
                    <li>
                      <strong>{line.quantity}</strong> × {line.name} <span class="muted">({line.unit})</span>
                    </li>
                  ))}
                </ul>
                <dl class="answers">
                  <dt>Total</dt>
                  <dd>
                    {order.quoteTotal !== null
                      ? formatMoney(order.quoteTotal)
                      : estimate !== null
                        ? `About ${formatMoney(estimate)}, to be confirmed`
                        : "We'll quote you"}
                  </dd>
                  {order.neededBy ? (
                    <>
                      <dt>Needed by</dt>
                      <dd>{order.neededBy}</dd>
                    </>
                  ) : null}
                  {order.delivery ? (
                    <>
                      <dt>Delivery</dt>
                      <dd>{order.delivery}</dd>
                    </>
                  ) : null}
                  <dt>From us</dt>
                  <dd>{order.staffNote ?? meta.partnerNote}</dd>
                  {paid !== null ? (
                    <>
                      <dt>Payment</dt>
                      <dd>Paid <At ms={paid} />. Thank you!</dd>
                    </>
                  ) : null}
                </dl>
                {paid === null && link && link.link.startsWith("https://") && order.status !== "cancelled" && order.status !== "declined" ? (
                  <div class="actions start">
                    <a class="btn primary" href={link.link} rel="noopener noreferrer">
                      Pay now · {formatMoney(link.amount)}
                    </a>
                    <span class="muted small">Through Fleeca. It shows as paid here once it clears.</span>
                  </div>
                ) : null}
                {order.status === "submitted" ? (
                  <form method="post" action={`/portal/orders/${order.id}/cancel`} class="actions">
                    <input type="hidden" name="_csrf" value={visitor.session.csrfToken} />
                    <button class="btn ghost small" type="submit">
                      Cancel this order
                    </button>
                  </form>
                ) : null}
              </div>
            );
          })
        )}
        {refills}
      </section>,
    );
  };

  app.get("/portal", async (c) => {
    const visitor = needCharacter(c, deps, "/portal");
    if (visitor instanceof Response) return visitor;
    return page(c, visitor, EMPTY, null);
  });

  app.post("/portal/orders", async (c) => {
    const visitor = needCharacter(c, deps, "/portal");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const refused = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (refused) {
      setFlash(c, web, { tone: "bad", lines: [refused] });
      return c.redirect("/portal");
    }

    const quantities = new Map<number, string>();
    for (const [key, value] of Object.entries(body)) {
      const match = /^qty_(\d+)$/.exec(key);
      if (match && typeof value === "string") quantities.set(Number(match[1]), value);
    }
    const typed: Typed = {
      quantities,
      neededBy: field(body, "needed_by"),
      delivery: field(body, "delivery"),
      notes: typeof body.notes === "string" ? body.notes : "",
    };

    const result = await placeOrder(
      client,
      guildId,
      { id: visitor.character.id, name: characterName(visitor.character) },
      typed,
    );
    if (!result.ok) {
      c.status(400);
      return page(c, visitor, typed, result.reason);
    }
    setFlash(c, web, { tone: "ok", lines: result.notes });
    return c.redirect(`/portal#order-${result.value.id}`);
  });

  app.post("/portal/refills", async (c) => {
    const visitor = needCharacter(c, deps, "/portal");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const refused = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (refused) {
      setFlash(c, web, { tone: "bad", lines: [refused] });
      return c.redirect("/portal#refills");
    }

    const input = {
      pantryId: Number(field(body, "pantry")),
      level: field(body, "level"),
      needs: field(body, "needs"),
      notes: typeof body.notes === "string" ? body.notes : "",
    };
    const name = characterName(visitor.character);
    const result = await requestRefill(
      client,
      guildId,
      askerFor(guildId, { id: visitor.character.id, name }, visitor.link?.userId ?? null),
      input,
    );
    if (!result.ok) {
      c.status(400);
      return page(c, visitor, EMPTY, null, { ...input, error: result.reason });
    }
    setFlash(c, web, { tone: "ok", lines: result.notes });
    return c.redirect(`/portal#refill-${result.value.id}`);
  });

  app.post("/portal/refills/:id/cancel", async (c) => {
    const visitor = needCharacter(c, deps, "/portal");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const refused = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    const name = characterName(visitor.character);
    const result = refused
      ? ({ ok: false, reason: refused } as const)
      : await cancelRefill(
          client,
          guildId,
          askerFor(guildId, { id: visitor.character.id, name }, visitor.link?.userId ?? null),
          Number(c.req.param("id")),
        );
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/portal#refills");
  });

  app.post("/portal/orders/:id/cancel", async (c) => {
    const visitor = needCharacter(c, deps, "/portal");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const refused = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    const result = refused
      ? ({ ok: false, reason: refused } as const)
      : await cancelOrder(client, guildId, visitor.character.id, Number(c.req.param("id")));
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/portal");
  });
}

const OrderForm = ({
  partner,
  items,
  typed,
  csrf,
}: {
  partner: Partner;
  items: partners.CatalogueItem[];
  typed: Typed;
  csrf: string;
}) => {
  if (!partner.active) {
    return (
      <div class="callout">
        <p>Orders for {partner.name} are paused at the moment. Get in touch with us if you need something.</p>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div class="card empty">
        There's nothing in the catalogue yet. Get in touch with us and we'll sort an order out with you.
      </div>
    );
  }
  return (
    <form method="post" action="/portal/orders" class="form-layout single">
      <input type="hidden" name="_csrf" value={csrf} />
      <fieldset>
        <legend>What you'd like</legend>
        <table class="order-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Price</th>
              <th>How many</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr>
                <td>
                  <label for={`qty-${item.id}`}>
                    <strong>{item.name}</strong>
                  </label>
                  <span class="muted small">
                    per {item.unit}
                    {item.minQty > 1 ? ` · at least ${item.minQty}` : ""}
                  </span>
                </td>
                <td>{item.price !== null ? formatMoney(item.price) : <span class="muted">Quoted</span>}</td>
                <td>
                  <input
                    id={`qty-${item.id}`}
                    type="text"
                    inputmode="numeric"
                    name={`qty_${item.id}`}
                    value={typed.quantities.get(item.id) ?? ""}
                    placeholder="0"
                    maxlength={6}
                    autocomplete="off"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </fieldset>
      <fieldset>
        <legend>Getting it to you</legend>
        <div class="row2">
          <div class="field">
            <label for="needed-by">Needed by</label>
            <input id="needed-by" type="text" name="needed_by" maxlength={60} value={typed.neededBy} placeholder="20/NOV/2026, or 'no rush'" />
          </div>
          <div class="field">
            <label for="delivery">Deliver to, or collect</label>
            <input id="delivery" type="text" name="delivery" maxlength={200} value={typed.delivery} placeholder="An address, or 'we'll collect'" />
          </div>
          <div class="field wide">
            <label for="notes">Anything else</label>
            <textarea id="notes" name="notes" rows={3} maxlength={1000}>
              {typed.notes}
            </textarea>
          </div>
        </div>
      </fieldset>
      <div class="actions">
        <button class="btn primary" type="submit">
          Place order
        </button>
      </div>
    </form>
  );
};

/**
 * Each pantry they run: the refill being dealt with, or the form to ask for
 * one, and the last few before it.
 */
const PantryRefills = ({
  pantries,
  csrf,
  typed,
}: {
  pantries: PantryInterest[];
  csrf: string;
  typed: RefillTyped | null;
}) => (
  <section id="refills">
    <h2 class="portal-h2">Pantry refills</h2>
    <p class="muted">
      Tell us when a pantry is running low and we'll arrange a delivery. You'll see how it's going here.
    </p>
    {/* Up here rather than by the form: the pantry refused may have no form showing. */}
    {typed ? (
      <div class="callout" role="alert">
        <p>{typed.error}</p>
      </div>
    ) : null}
    {pantries.map((interest) => {
      const open = pantry.openRefillFor(interest.id);
      const earlier = pantry.refillsFor(interest.id, 6).filter((one) => one.id !== open?.id).slice(0, 5);
      const mine = typed?.pantryId === interest.id ? typed : null;
      return (
        <div class="card app-card" id={`pantry-${interest.id}`}>
          <div class="app-head">
            <div>
              <h3>{interest.business}</h3>
              {interest.listingAddress ? <span class="muted small">{interest.listingAddress}</span> : null}
            </div>
            {open ? (
              <span class={`tag${open.status === "planned" ? " ok" : " warn"}`}>
                {REFILL_STATUS_META[open.status].emoji} {REFILL_STATUS_META[open.status].label}
              </span>
            ) : null}
          </div>
          {open ? <OpenRefill refill={open} csrf={csrf} /> : <RefillForm interest={interest} csrf={csrf} typed={mine} />}
          {earlier.length > 0 ? (
            <details class="refill-history">
              <summary>Earlier refills</summary>
              <ul>
                {earlier.map((one) => (
                  <li id={`refill-${one.id}`}>
                    {REFILL_STATUS_META[one.status].emoji} {REFILL_STATUS_META[one.status].label} · asked{" "}
                    <At ms={one.createdAt} />
                    {one.staffNote ? <span class="muted"> · {one.staffNote}</span> : null}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      );
    })}
  </section>
);

const OpenRefill = ({ refill, csrf }: { refill: PantryRefill; csrf: string }) => {
  const meta = REFILL_STATUS_META[refill.status];
  const level = REFILL_LEVEL_META[refill.level];
  return (
    <div id={`refill-${refill.id}`}>
      <dl class="answers">
        <dt>Refill</dt>
        <dd>
          #{refill.id} · asked <At ms={refill.createdAt} /> by {refill.characterName}
        </dd>
        <dt>How full</dt>
        <dd>
          {level.emoji} {level.label}
        </dd>
        {refill.needs ? (
          <>
            <dt>Running out</dt>
            <dd>{refill.needs}</dd>
          </>
        ) : null}
        {refill.notes ? (
          <>
            <dt>Anything else</dt>
            <dd>{refill.notes}</dd>
          </>
        ) : null}
        <dt>From us</dt>
        <dd>{refill.staffNote ?? meta.theirNote}</dd>
      </dl>
      {refill.status === "requested" ? (
        <form method="post" action={`/portal/refills/${refill.id}/cancel`} class="actions">
          <input type="hidden" name="_csrf" value={csrf} />
          <button class="btn ghost small" type="submit">
            We don't need it now
          </button>
        </form>
      ) : null}
    </div>
  );
};

const RefillForm = ({
  interest,
  csrf,
  typed,
}: {
  interest: PantryInterest;
  csrf: string;
  typed: RefillTyped | null;
}) => (
  <form method="post" action="/portal/refills">
    <input type="hidden" name="_csrf" value={csrf} />
    <input type="hidden" name="pantry" value={String(interest.id)} />
    <div class="row2">
      <div class="field">
        <label for={`level-${interest.id}`}>How full is it?</label>
        <select id={`level-${interest.id}`} name="level">
          {(Object.keys(REFILL_LEVEL_META) as (keyof typeof REFILL_LEVEL_META)[]).map((level) => (
            <option value={level} selected={typed ? typed.level === level : level === "low"}>
              {REFILL_LEVEL_META[level].label}
            </option>
          ))}
        </select>
      </div>
      <div class="field">
        <label for={`needs-${interest.id}`}>
          What's running out <span class="muted">(optional)</span>
        </label>
        <input
          id={`needs-${interest.id}`}
          type="text"
          name="needs"
          maxlength={300}
          autocomplete="off"
          value={typed?.needs ?? ""}
          placeholder="Tinned food and bread"
        />
      </div>
      <div class="field wide">
        <label for={`notes-${interest.id}`}>
          Anything else <span class="muted">(optional)</span>
        </label>
        <textarea id={`notes-${interest.id}`} name="notes" rows={2} maxlength={500} placeholder="A good time to drop it off, or who to ask for">
          {typed?.notes ?? ""}
        </textarea>
      </div>
    </div>
    <div class="actions start">
      <button class="btn primary" type="submit">
        Ask for a refill
      </button>
    </div>
  </form>
);
