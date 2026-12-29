import { groupByCategory, listCategories, type ProductCategory } from "../db/categoryStore.js";
import type { Context, Hono } from "hono";
import { setFlash, field } from "../web/forms.js";
import { At } from "./times.js";
import { formatMoney } from "../treasury.js";
import * as partners from "../db/partnerStore.js";
import { ORDER_STATUS_META, estimateOf, type Partner } from "../db/partnerStore.js";
import { againFrom, cancelOrder, placeOrder } from "../ops/partners.js";
import * as inquiries from "../db/inquiryStore.js";
import { INQUIRY_STATUS_META } from "../db/inquiryStore.js";
import { ask, withdraw } from "../ops/inquiries.js";
import { assetSrc, getSiteAsset } from "../db/siteStore.js";
import { checkPublicCsrf, characterName, type Visitor } from "./session.js";
import { needCharacter } from "./account.js";
import type { GtawCharacterRef } from "../types.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * The wholesale portal: where the market's business customers and regular
 * locals place bulk orders.
 *
 * Signed in with GTA:World, as a character staff have made a partner on the
 * dashboard. Everybody else is told what it's for and how to ask.
 *
 * Each business's portal is its own: their logo, welcome line and accent at
 * the top, their own prices where staff have set them, their usual delivery
 * details filled in, and any past order one press from being ordered again.
 * Somebody who only wants to buy for themselves is pointed at the shop.
 */

interface Typed {
  quantities: Map<number, string>;
  neededBy: string;
  delivery: string;
  notes: string;
  remember: boolean;
}

/** What somebody typed asking for something we don't carry. */
interface AskTyped {
  item: string;
  quantity: string;
  neededBy: string;
  notes: string;
}

const NO_ASK: AskTyped = { item: "", quantity: "", neededBy: "", notes: "" };

/** A fresh form for a business: their usual details filled in. */
const freshFor = (partner: Partner | null): Typed => ({
  quantities: new Map(),
  neededBy: "",
  delivery: partner?.defaultDelivery ?? "",
  notes: partner?.defaultNotes ?? "",
  remember: false,
});

export function registerPortal(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const { web, client } = deps;
  const guildId = web.guildId;

  const page = (
    c: Context,
    visitor: Visitor & { character: GtawCharacterRef },
    typed: Typed | null,
    error: string | null,
    notice: string | null = null,
    asking: { typed: AskTyped; error: string | null } | null = null,
  ) => {
    const name = characterName(visitor.character);
    const member = partners.membershipOf(guildId, visitor.character.id);
    const partner = member ? partners.getPartner(member.partnerId) : null;
    if (!partner) {
      return kit.frame(
        c,
        { title: "Wholesale orders", path: "/portal", noindex: true },
        <section class="wrap page-head narrow">
          <p class="eyebrow">{name}</p>
          <h1>Wholesale orders</h1>
          <div class="card">
            <p>
              This is where the market's business customers and regular locals place bulk orders. {name}
              isn't set up for it yet.
            </p>
            <p class="muted">
              If you'd like to order from us in bulk for a business, get in touch and we'll set you up. Buying for
              yourself? <a href="/shop">Order from the shop</a>.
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
    const own = partners.pricesFor(partner.id);
    const orders = partners.listOrders(guildId, { partnerId: partner.id }, 50);
    const logo = partner.logoAssetId !== null ? getSiteAsset(partner.logoAssetId) : null;
    return kit.frame(
      c,
      { title: `${partner.name} — Wholesale orders`, path: "/portal", noindex: true },
      <section class="wrap page-head narrow">
        {/* The business's own banner: their logo, name and welcome, in their accent. */}
        <div class={`portal-brand accent-${partner.accent}`}>
          {logo && logo.guildId === guildId ? (
            <img class="portal-logo" src={assetSrc(logo)} alt={`${partner.name} logo`} width={88} height={88} />
          ) : (
            <span class="portal-logo initials" aria-hidden="true">
              {partner.name
                .split(/\s+/)
                .map((part) => part[0] ?? "")
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </span>
          )}
          <div>
            <p class="portal-kicker">Wholesale orders · ordering as {name}</p>
            <h1>{partner.name}</h1>
            <p class="portal-welcome">
              {partner.welcome ?? `Order for ${partner.name} in bulk. We'll confirm, price and arrange it with you, and you can follow it here.`}
            </p>
          </div>
        </div>
        {own.size > 0 ? (
          <p class="muted small portal-prices-note">Prices below are {partner.name}'s own.</p>
        ) : null}
        {notice ? (
          <div class="callout ok" role="status">
            <p>{notice}</p>
          </div>
        ) : null}
        {error ? (
          <div class="callout" role="alert">
            <p>{error}</p>
          </div>
        ) : null}
        <OrderForm partner={partner} items={items} categories={listCategories(guildId)} own={own} typed={typed ?? freshFor(partner)} csrf={visitor.session.csrfToken} />
        <section class="portal-ask" id="ask">
          <h2 class="portal-h2">Can't find it? Ask us</h2>
          <p class="muted">
            Something we don't carry online, a bigger amount than usual, or a regular standing order: tell us, and we'll see
            what we can do and answer here. Where we can get it, we'll make it an order for you to pay.
          </p>
          {asking?.error ? (
            <div class="callout" role="alert">
              <p>{asking.error}</p>
            </div>
          ) : null}
          {partner.active ? (
            <AskForm typed={asking?.typed ?? NO_ASK} csrf={visitor.session.csrfToken} />
          ) : (
            <div class="callout">
              <p>Requests for {partner.name} are paused with its orders. Get in touch with us if you need something.</p>
            </div>
          )}
          {(() => {
            const asked = inquiries.listInquiries(guildId, { partnerId: partner.id }, 30);
            return asked.length === 0 ? null : (
              <div class="portal-requests">
                <h3>Your requests</h3>
                {asked.map((inquiry) => {
                  const meta = INQUIRY_STATUS_META[inquiry.status];
                  return (
                    <div class="card app-card request-card" id={`request-${inquiry.id}`}>
                      <div class="app-head">
                        <div>
                          <h3>Request #{inquiry.id}</h3>
                          <span class="muted small">
                            <At ms={inquiry.createdAt} /> · by {inquiry.characterName}
                          </span>
                        </div>
                        <span class={`tag ${inquiry.status === "ordered" ? "ok" : meta.open ? "warn" : ""}`}>
                          {meta.emoji} {meta.label}
                        </span>
                      </div>
                      <p class="request-item">{inquiry.item}</p>
                      <dl class="answers">
                        {inquiry.quantity ? (
                          <>
                            <dt>How much</dt>
                            <dd>{inquiry.quantity}</dd>
                          </>
                        ) : null}
                        {inquiry.neededBy ? (
                          <>
                            <dt>Needed by</dt>
                            <dd>{inquiry.neededBy}</dd>
                          </>
                        ) : null}
                        <dt>From us</dt>
                        <dd>{inquiry.staffReply ?? meta.partnerNote}</dd>
                        {inquiry.orderId !== null ? (
                          <>
                            <dt>Order</dt>
                            <dd>
                              <a href={`#order-${inquiry.orderId}`}>Order #{inquiry.orderId}</a>, below
                            </dd>
                          </>
                        ) : null}
                      </dl>
                      {meta.open ? (
                        <form method="post" action={`/portal/requests/${inquiry.id}/withdraw`} class="actions">
                          <input type="hidden" name="_csrf" value={visitor.session.csrfToken} />
                          <button class="btn ghost small" type="submit">
                            Withdraw this request
                          </button>
                        </form>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </section>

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
                <div class="actions start">
                  {order.lines.some((line) => line.itemId !== null) ? (
                    <a class="btn ghost small" href={`/portal?again=${order.id}#order-form`}>
                      Order this again
                    </a>
                  ) : null}
                  {order.status === "submitted" ? (
                    <form method="post" action={`/portal/orders/${order.id}/cancel`} class="inline">
                      <input type="hidden" name="_csrf" value={visitor.session.csrfToken} />
                      <button class="btn ghost small" type="submit">
                        Cancel this order
                      </button>
                    </form>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </section>,
    );
  };

  app.get("/portal", async (c) => {
    const visitor = needCharacter(c, deps, "/portal");
    if (visitor instanceof Response) return visitor;
    // "Order this again": the old order's items, how many and where to, on a
    // fresh form to check and send. Nothing is ordered until they press the button.
    const again = Number(c.req.query("again"));
    if (Number.isInteger(again) && again > 0) {
      const from = againFrom(guildId, visitor.character.id, again);
      if (from) {
        const notice =
          `Order #${again} is filled in below. Check it, change anything, and place it.` +
          (from.dropped.length > 0 ? ` Not available any more, so left out: ${from.dropped.join(", ")}.` : "");
        return page(c, visitor, { ...from, remember: false }, null, notice);
      }
    }
    return page(c, visitor, null, null);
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
      remember: field(body, "remember") === "1",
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

  app.post("/portal/requests", async (c) => {
    const visitor = needCharacter(c, deps, "/portal");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const refused = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (refused) {
      setFlash(c, web, { tone: "bad", lines: [refused] });
      return c.redirect("/portal#ask");
    }
    const typed: AskTyped = {
      item: field(body, "item"),
      quantity: field(body, "quantity"),
      neededBy: field(body, "needed_by"),
      notes: typeof body.notes === "string" ? body.notes : "",
    };
    const result = await ask(client, guildId, { id: visitor.character.id, name: characterName(visitor.character) }, typed);
    if (!result.ok) {
      c.status(400);
      return page(c, visitor, null, null, null, { typed, error: result.reason });
    }
    setFlash(c, web, { tone: "ok", lines: result.notes });
    return c.redirect(`/portal#request-${result.value.id}`);
  });

  app.post("/portal/requests/:id/withdraw", async (c) => {
    const visitor = needCharacter(c, deps, "/portal");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const refused = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    const result = refused
      ? ({ ok: false, reason: refused } as const)
      : await withdraw(client, guildId, visitor.character.id, Number(c.req.param("id")));
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/portal#ask");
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
  categories,
  own,
  typed,
  csrf,
}: {
  partner: Partner;
  items: partners.CatalogueItem[];
  categories: ProductCategory[];
  own: Map<number, number>;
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
    <form method="post" action="/portal/orders" class="form-layout single" id="order-form">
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
          {((shown: Map<number, string>) => groupByCategory(items, categories).map((group) => (
          <tbody>
            {categories.length > 0 ? (
              <tr class="category-row">
                <th colspan={3} scope="rowgroup">
                  {group.category?.name ?? "Everything else"}
                  {group.category?.blurb ? <span class="muted small"> · {group.category.blurb}</span> : null}
                </th>
              </tr>
            ) : null}
            {group.items.map((item) => {
              // An item in several categories is listed under each, with its
              // one quantity box the first time, so it can't be ordered twice.
              const firstUnder = shown.get(item.id);
              if (firstUnder === undefined) shown.set(item.id, group.category?.name ?? "Everything else");
              return (
              <tr>
                <td>
                  {firstUnder === undefined ? (
                    <label for={`qty-${item.id}`}>
                      <strong>{item.name}</strong>
                    </label>
                  ) : (
                    <strong>{item.name}</strong>
                  )}
                  <span class="muted small">
                    per {item.unit}
                    {item.minQty > 1 ? ` · at least ${item.minQty}` : ""}
                  </span>
                </td>
                <td>
                  {(() => {
                    const price = partners.priceFor(item, own);
                    if (price === null) return <span class="muted">Quoted</span>;
                    return own.has(item.id) && item.price !== null && item.price !== price ? (
                      <>
                        <strong>{formatMoney(price)}</strong> <s class="muted small">{formatMoney(item.price)}</s>
                      </>
                    ) : (
                      formatMoney(price)
                    );
                  })()}
                </td>
                <td>
                  {firstUnder === undefined ? (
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
                  ) : (
                    <a class="muted small" href={`#qty-${item.id}`}>
                      Under {firstUnder}
                    </a>
                  )}
                </td>
              </tr>
              );
            })}
          </tbody>
          )))(new Map())}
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
          <div class="field wide">
            <label class="reg-tick">
              <input type="checkbox" name="remember" value="1" checked={typed.remember ? true : undefined} /> Remember
              these delivery details for {partner.name}'s next order
            </label>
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

/** Asking for something the catalogue doesn't carry. */
const AskForm = ({ typed, csrf }: { typed: AskTyped; csrf: string }) => (
  <form method="post" action="/portal/requests" class="form-layout single">
    <input type="hidden" name="_csrf" value={csrf} />
    <fieldset>
      <legend>What you're after</legend>
      <div class="row2">
        <div class="field wide">
          <label for="ask-item">What it is</label>
          <input id="ask-item" type="text" name="item" maxlength={200} value={typed.item} required placeholder="Heirloom pumpkins, cut flowers for a wedding…" />
        </div>
        <div class="field">
          <label for="ask-qty">How much</label>
          <input id="ask-qty" type="text" name="quantity" maxlength={80} value={typed.quantity} placeholder="20 crates, or 5 a week" />
        </div>
        <div class="field">
          <label for="ask-needed">Needed by</label>
          <input id="ask-needed" type="text" name="needed_by" maxlength={60} value={typed.neededBy} placeholder="20/NOV/2026, or 'no rush'" />
        </div>
        <div class="field wide">
          <label for="ask-notes">Anything else we should know</label>
          <textarea id="ask-notes" name="notes" rows={3} maxlength={1000}>
            {typed.notes}
          </textarea>
        </div>
      </div>
    </fieldset>
    <div class="actions">
      <button class="btn ghost" type="submit">
        Send request
      </button>
    </div>
  </form>
);
