import { groupByCategory, listCategories, type ProductCategory } from "../db/categoryStore.js";
import type { Context, Hono } from "hono";
import { setFlash, field } from "../web/forms.js";
import { At } from "./times.js";
import { formatMoney } from "../treasury.js";
import * as shop from "../db/shopStore.js";
import { SHOP_STATUS_META, listTotalOf, type ShopItem, type ShopSettings } from "../db/shopStore.js";
import { cancelOrder, placeOrder, chargeFor, MAX_OPEN_PER_CHARACTER, type OrderTyped } from "../ops/shop.js";
import { checkPublicCsrf, characterName, readVisitor, type Visitor } from "./session.js";
import { needCharacter } from "./account.js";
import { renderDiscordMarkdown } from "../web/markdown.js";
import type { GtawCharacterRef } from "../types.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * The shop: the regular order portal, for anybody.
 *
 * Everybody can see what's on it and what it costs. Ordering is as a
 * character, signed in with GTA:World: collect it at the market or have it
 * delivered. Staff confirm the order and its total, and a pay link appears
 * on it here; it shows as paid once the bank says so. A business buying in
 * bulk is pointed at the wholesale portal instead.
 */

const EMPTY: OrderTyped = { quantities: new Map(), fulfilment: "", whenText: "", address: "", phone: "", notes: "" };

type Signed = Visitor & { character: GtawCharacterRef };

export function registerShop(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const { web, client } = deps;
  const guildId = web.guildId;

  const page = (c: Context, visitor: Visitor | null, typed: OrderTyped, error: string | null) => {
    const settings = shop.getShopSettings(guildId);
    const items = shop.listShopItems(guildId, true);
    const categories = listCategories(guildId);
    const signed = visitor?.character ? (visitor as Signed) : null;
    const orders = signed ? shop.listShopOrders(guildId, { characterId: signed.character.id }, 30) : [];
    const signIn = `/auth/login?for=site&next=${encodeURIComponent("/shop")}`;

    return kit.frame(
      c,
      { title: "Order online", path: "/shop" },
      <>
        <section class="wrap page-head">
          <div class="eyebrow">The shop</div>
          <h1>Order online</h1>
          {settings.intro ? (
            <div class="prose lead" dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(settings.intro) }} />
          ) : (
            <p class="prose lead">
              Fresh from the market, put together for you. Order here to collect from the stalls or to have it delivered;
              we'll confirm it and send you the total to pay.
            </p>
          )}
          <p class="muted small shop-bulk">
            Buying in bulk for a business? <a href="/portal">Wholesale orders</a> are on their own portal.
          </p>
        </section>

        <section class="band shop-band">
          <div class="wrap">
            {!settings.open ? (
              <div class="callout">
                <p>
                  <strong>The shop isn't taking orders just now.</strong> Here's what's usually on it; do check back.
                </p>
              </div>
            ) : null}
            {error ? (
              <div class="callout" role="alert">
                <p>{error}</p>
              </div>
            ) : null}
            {items.length === 0 ? (
              <div class="card empty">There's nothing in the shop yet. Do check back soon.</div>
            ) : signed && settings.open ? (
              <ShopForm items={items} categories={categories} settings={settings} typed={typed} csrf={signed.session.csrfToken} name={characterName(signed.character)} />
            ) : (
              <>
                <ItemGrid items={items} categories={categories} />
                {settings.open ? (
                  <div class="shop-signin card">
                    {visitor && !visitor.character ? (
                      <>
                        <p>Choose which of your characters is ordering, and the form appears here.</p>
                        <a class="btn primary" href="/characters?next=%2Fshop">
                          Choose a character
                        </a>
                      </>
                    ) : deps.gtawEnabled ? (
                      <>
                        <p>Sign in with GTA:World to order, as one of your characters.</p>
                        <a class="btn gtaw" href={signIn}>
                          <span class="pip">GW</span> Sign in to order
                        </a>
                      </>
                    ) : (
                      <p class="muted">Ordering online isn't set up yet. Visit us at the market.</p>
                    )}
                  </div>
                ) : null}
              </>
            )}
          </div>
        </section>

        {signed ? (
          <section class="wrap narrow shop-orders">
            <h2 class="portal-h2">Your orders</h2>
            {orders.length === 0 ? (
              <div class="card empty">Nothing ordered yet as {characterName(signed.character)}.</div>
            ) : (
              orders.map((order) => {
                const meta = SHOP_STATUS_META[order.status];
                const paid = shop.shopPaidAt(order.id);
                const link = shop.shopPaymentsFor(order.id).find((payment) => payment.paidAt === null) ?? null;
                const live = order.status !== "cancelled" && order.status !== "declined";
                return (
                  <div class="card app-card" id={`order-${order.id}`}>
                    <div class="app-head">
                      <div>
                        <h3>Order #{order.id}</h3>
                        <span class="muted small">
                          <At ms={order.createdAt} /> · {order.fulfilment === "delivery" ? "Delivery" : "To collect"}
                        </span>
                      </div>
                      <span class={`tag ${paid !== null ? "ok" : order.status === "submitted" ? "warn" : ""}`}>
                        {paid !== null && live ? "✅ Paid" : `${meta.emoji} ${meta.label}`}
                      </span>
                    </div>
                    <ul class="order-lines">
                      {order.lines.map((line) => (
                        <li>
                          <strong>{line.quantity}</strong> × {line.name} <span class="muted">({line.unit})</span> ·{" "}
                          {formatMoney(line.quantity * line.priceEach)}
                        </li>
                      ))}
                    </ul>
                    <dl class="answers">
                      <dt>Total</dt>
                      <dd>
                        {order.total !== null ? (
                          <strong>{formatMoney(order.total)}</strong>
                        ) : (
                          <>{formatMoney(listTotalOf(order))}, to be confirmed</>
                        )}
                        {order.fulfilment === "delivery" && order.deliveryFee > 0 ? (
                          <span class="muted small"> · {formatMoney(order.deliveryFee)} delivery included</span>
                        ) : null}
                      </dd>
                      {order.fulfilment === "delivery" && order.address ? (
                        <>
                          <dt>Deliver to</dt>
                          <dd>{order.address}</dd>
                        </>
                      ) : null}
                      {order.whenText ? (
                        <>
                          <dt>When</dt>
                          <dd>{order.whenText}</dd>
                        </>
                      ) : null}
                      <dt>From us</dt>
                      <dd>{order.staffNote ?? meta.customerNote}</dd>
                      {paid !== null ? (
                        <>
                          <dt>Payment</dt>
                          <dd>
                            Paid <At ms={paid} />. Thank you!
                          </dd>
                        </>
                      ) : null}
                    </dl>
                    {paid === null && live && link && link.link.startsWith("https://") ? (
                      <div class="actions start">
                        <a class="btn primary" href={link.link} rel="noopener noreferrer">
                          Pay now · {formatMoney(link.amount)}
                        </a>
                        <span class="muted small">Through Fleeca. It shows as paid here once it clears.</span>
                      </div>
                    ) : paid === null && order.status === "submitted" ? (
                      <p class="muted small">
                        We'll confirm it and put the total, {formatMoney(chargeFor(order))} or thereabouts, here to pay.
                      </p>
                    ) : null}
                    {paid === null && (order.status === "submitted" || order.status === "confirmed") ? (
                      <form method="post" action={`/shop/orders/${order.id}/cancel`} class="actions">
                        <input type="hidden" name="_csrf" value={signed.session.csrfToken} />
                        <button class="btn ghost small" type="submit">
                          Cancel this order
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

  app.get("/shop", async (c) => page(c, readVisitor(c, web), EMPTY, null));

  app.post("/shop/orders", async (c) => {
    const visitor = needCharacter(c, deps, "/shop");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const refused = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (refused) {
      setFlash(c, web, { tone: "bad", lines: [refused] });
      return c.redirect("/shop");
    }
    const quantities = new Map<number, string>();
    for (const [key, value] of Object.entries(body)) {
      const match = /^qty_(\d+)$/.exec(key);
      if (match && typeof value === "string") quantities.set(Number(match[1]), value);
    }
    const typed: OrderTyped = {
      quantities,
      fulfilment: field(body, "fulfilment"),
      whenText: field(body, "when"),
      address: field(body, "address"),
      phone: field(body, "phone"),
      notes: typeof body.notes === "string" ? body.notes : "",
    };
    const result = await placeOrder(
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
    return c.redirect(`/shop#order-${result.value.id}`);
  });

  app.post("/shop/orders/:id/cancel", async (c) => {
    const visitor = needCharacter(c, deps, "/shop");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const refused = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    const result = refused
      ? ({ ok: false, reason: refused } as const)
      : await cancelOrder(client, guildId, visitor.character.id, Number(c.req.param("id")));
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect("/shop");
  });
}

/**
 * Items under their categories' headings, with a row of links to jump to each
 * where there's more than one. Without categories, one plain grid.
 *
 * An item in several categories is under each. `render` is told, for the
 * items already shown under an earlier heading, which heading that was, so an
 * order form can keep a single quantity box per item and point back to it.
 */
export function Grouped<T extends { id: number; categoryIds: number[] }>({
  items,
  categories,
  render,
}: {
  items: T[];
  categories: ProductCategory[];
  render: (items: T[], shownUnder: Map<number, string>) => unknown;
}) {
  const groups = groupByCategory(items, categories);
  if (categories.length === 0 || groups.length === 0) return <>{render(items, new Map())}</>;
  // For each group, the items already shown above it and where.
  const seen = new Map<number, string>();
  const earlier = groups.map((group) => {
    const before = new Map(seen);
    for (const item of group.items) if (!seen.has(item.id)) seen.set(item.id, group.category?.name ?? "Everything else");
    return before;
  });
  const anchor = (category: ProductCategory | null) => (category ? `cat-${category.id}` : "cat-other");
  return (
    <>
      {groups.length > 1 ? (
        <nav class="category-jump" aria-label="Categories">
          {groups.map((group) => (
            <a href={`#${anchor(group.category)}`}>{group.category?.name ?? "Everything else"}</a>
          ))}
        </nav>
      ) : null}
      {groups.map((group, index) => (
        <section class="category-group" id={anchor(group.category)}>
          <h2 class="category-title">{group.category?.name ?? "Everything else"}</h2>
          {group.category?.blurb ? <p class="muted category-blurb">{group.category.blurb}</p> : null}
          {render(group.items, earlier[index]!)}
        </section>
      ))}
    </>
  );
}

/** What's on the shop, for somebody not ordering. */
const ItemGrid = ({ items, categories }: { items: ShopItem[]; categories: ProductCategory[] }) => (
  <Grouped
    items={items}
    categories={categories}
    render={(list) => (
      <div class="shop-grid">
        {list.map((item) => (
          <article class="card shop-item">
            <h3>{item.name}</h3>
            {item.description ? <p class="muted small">{item.description}</p> : null}
            <div class="shop-item-foot">
              <span class="pay">{formatMoney(item.price)}</span>
              <span class="muted small">per {item.unit}</span>
            </div>
          </article>
        ))}
      </div>
    )}
  />
);

/** The order form: a card per item with how many, then how it reaches them. */
const ShopForm = ({
  items,
  categories,
  settings,
  typed,
  csrf,
  name,
}: {
  items: ShopItem[];
  categories: ProductCategory[];
  settings: ShopSettings;
  typed: OrderTyped;
  csrf: string;
  name: string;
}) => {
  const both = settings.collectOpen && settings.deliveryOpen;
  const chosen = typed.fulfilment || (settings.collectOpen ? "collect" : "delivery");
  return (
    <form method="post" action="/shop/orders" class="shop-form" id="order-form">
      <input type="hidden" name="_csrf" value={csrf} />
      <Grouped
        items={items}
        categories={categories}
        render={(list, shownUnder) => (
      <div class="shop-grid">
        {list.map((item) => (
          <article class="card shop-item">
            <h3>
              {shownUnder.has(item.id) ? item.name : <label for={`qty-${item.id}`}>{item.name}</label>}
            </h3>
            {item.description ? <p class="muted small">{item.description}</p> : null}
            <div class="shop-item-foot">
              <span class="pay">{formatMoney(item.price)}</span>
              <span class="muted small">per {item.unit}</span>
            </div>
            {shownUnder.has(item.id) ? (
              // One box per item, or two filled in would order it twice.
              <p class="shop-qty muted small">
                Choose how many under <a href={`#qty-${item.id}`}>{shownUnder.get(item.id)}</a>.
              </p>
            ) : (
              <label class="shop-qty">
                How many
                <input
                  id={`qty-${item.id}`}
                  type="number"
                  min={0}
                  max={item.maxQty}
                  inputmode="numeric"
                  name={`qty_${item.id}`}
                  value={typed.quantities.get(item.id) ?? ""}
                  placeholder="0"
                />
              </label>
            )}
          </article>
        ))}
      </div>
        )}
      />

      <div class="form-layout single shop-details">
        <fieldset>
          <legend>Getting it to you</legend>
          <p class="muted small">Ordering as {name}.</p>
          <div class="shop-ways" role="radiogroup" aria-label="Collect or delivery">
            {settings.collectOpen ? (
              <label class="shop-way">
                <input type="radio" name="fulfilment" value="collect" checked={chosen === "collect" ? true : undefined} required={both ? true : undefined} />
                <span>
                  <strong>Collect at the market</strong>
                  <span class="muted small">{settings.collectNote ?? "Pick it up from the stalls in Harmony."}</span>
                </span>
              </label>
            ) : null}
            {settings.deliveryOpen ? (
              <label class="shop-way">
                <input type="radio" name="fulfilment" value="delivery" checked={chosen === "delivery" ? true : undefined} />
                <span>
                  <strong>Delivery</strong>
                  <span class="muted small">
                    {settings.deliveryFee > 0 ? `${formatMoney(settings.deliveryFee)} on top of the order.` : "Free."} We'll bring it
                    to you.
                  </span>
                </span>
              </label>
            ) : null}
          </div>
          <div class="row2">
            <div class="field">
              <label for="shop-when">When would suit you</label>
              <input id="shop-when" type="text" name="when" maxlength={80} value={typed.whenText} placeholder="Saturday morning" />
            </div>
            <div class="field">
              <label for="shop-phone">Phone, in case we need you</label>
              <input id="shop-phone" type="text" name="phone" maxlength={30} value={typed.phone} placeholder="Optional" />
            </div>
            {settings.deliveryOpen ? (
              <div class="field wide">
                <label for="shop-address">Deliver to</label>
                <input id="shop-address" type="text" name="address" maxlength={200} value={typed.address} placeholder="Only for delivery: an address" />
              </div>
            ) : null}
            <div class="field wide">
              <label for="shop-notes">Anything else</label>
              <textarea id="shop-notes" name="notes" rows={3} maxlength={600}>
                {typed.notes}
              </textarea>
            </div>
          </div>
        </fieldset>
        <div class="actions spread">
          <span class="muted small">
            Nothing's charged yet: we confirm it first. Up to {MAX_OPEN_PER_CHARACTER} orders on the go at once.
          </span>
          <button class="btn primary" type="submit">
            Place order
          </button>
        </div>
      </div>
    </form>
  );
};
