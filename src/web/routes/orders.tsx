import { CategoryPicker, CategoryTags, firstCategoryGroups } from "./categories.js";
import type { ProductCategory } from "../../db/categoryStore.js";
import type { FC } from "hono/jsx";
import { Empty, Tag, When } from "../layout.js";
import { formatMoney } from "../../treasury.js";
import {
  PORTAL_ACCENTS,
  PORTAL_ACCENT_LABEL,
  ORDER_STATUSES,
  ORDER_STATUS_META,
  estimateOf,
  type CatalogueItem,
  type OrderPayment,
  type Partner,
  type PartnerMember,
  type PartnerOrder,
  type SeenCharacter,
} from "../../db/partnerStore.js";

/**
 * Partner orders on the dashboard: the orders themselves, the partners who
 * place them, and the catalogue they order from.
 */

export const Tabs: FC<{ on: "orders" | "requests" | "partners" | "catalogue"; requests?: number }> = ({ on, requests = 0 }) => (
  <nav class="tabs" aria-label="Wholesale orders">
    <a href="/orders" aria-current={on === "orders" ? "page" : undefined}>
      Orders
    </a>
    <a href="/orders/requests" aria-current={on === "requests" ? "page" : undefined}>
      Requests{requests > 0 ? ` (${requests})` : ""}
    </a>
    <a href="/orders/partners" aria-current={on === "partners" ? "page" : undefined}>
      Partners
    </a>
    <a href="/orders/catalogue" aria-current={on === "catalogue" ? "page" : undefined}>
      Catalogue
    </a>
  </nav>
);

const totalOf = (order: PartnerOrder): string => {
  if (order.quoteTotal !== null) return formatMoney(order.quoteTotal);
  const estimate = estimateOf(order);
  return estimate !== null ? `~${formatMoney(estimate)}` : "To quote";
};

const statusTone = (order: PartnerOrder): "ok" | "warn" | "bad" | undefined =>
  order.status === "submitted" ? "warn" : order.status === "delivered" ? "ok" : order.status === "declined" ? "bad" : undefined;

const OrderTable: FC<{ orders: PartnerOrder[]; partners: Map<number, Partner> }> = ({ orders, partners }) => (
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Partner</th>
          <th>Items</th>
          <th>Total</th>
          <th>Status</th>
          <th>Placed</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr>
            <td class="mono">
              <a href={`/orders/${order.id}`}>#{order.id}</a>
            </td>
            <td>
              {partners.get(order.partnerId)?.name ?? "—"}
              {partners.get(order.partnerId)?.removedAt ? <span class="muted small"> (removed)</span> : null}
              <div class="muted small">{order.characterName}</div>
            </td>
            <td>
              {order.lines
                .slice(0, 3)
                .map((line) => `${line.quantity} × ${line.name}`)
                .join(", ")}
              {order.lines.length > 3 ? `, and ${order.lines.length - 3} more` : ""}
            </td>
            <td>{totalOf(order)}</td>
            <td>
              <Tag tone={statusTone(order)}>{ORDER_STATUS_META[order.status].label}</Tag>
            </td>
            <td>
              <When ms={order.createdAt} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const OrdersPage: FC<{
  open: PartnerOrder[];
  closed: PartnerOrder[];
  partners: Map<number, Partner>;
  channelSet: boolean;
}> = ({ open, closed, partners, channelSet }) => (
  <>
    <h1>Wholesale orders</h1>
    <p class="sub">
      Bulk orders placed on the website's <a href="/portal">wholesale portal</a>, by characters set up as wholesale customers.
      {channelSet ? " Each is also posted to the orders channel in Discord." : " Pick an orders channel in Settings → Channels to have them posted to Discord too."}
    </p>
    <Tabs on="orders" />
    <div class="columns even">
      <div class="col">
        <h2>Open</h2>
        {open.length === 0 ? <Empty>No open orders.</Empty> : <OrderTable orders={open} partners={partners} />}
      </div>
      <div class="col">
        <h2>Done with</h2>
        {closed.length === 0 ? <Empty>Nothing yet.</Empty> : <OrderTable orders={closed} partners={partners} />}
      </div>
    </div>
  </>
);

export const OrderDetail: FC<{
  order: PartnerOrder;
  partner: Partner | null;
  handledBy: string | null;
  csrf: string;
  payments: OrderPayment[];
  paidAt: number | null;
  /** What a new link would charge, or null where the total isn't known yet. */
  charge: number | null;
  fleeca: boolean;
  /** Whether they may move the order along, and make payment links. */
  canHandle?: boolean;
  canPay?: boolean;
}> = ({ order, partner, handledBy, csrf, payments, paidAt, charge, fleeca, canHandle = true, canPay = true }) => {
  const estimate = estimateOf(order);
  const closed = order.status === "cancelled" || order.status === "declined";
  return (
    <>
      <p class="crumbs">
        <a href="/orders">Wholesale orders</a> ›
      </p>
      <h1>
        Order #{order.id} <Tag tone={statusTone(order)}>{ORDER_STATUS_META[order.status].label}</Tag>
      </h1>
      <p class="sub">
        {partner ? <a href={`/orders/partners#partner-${partner.id}`}>{partner.name}</a> : "A partner"} · placed by{" "}
        {order.characterName} · <When ms={order.createdAt} />
        {handledBy ? ` · last handled by ${handledBy}` : ""}
      </p>

      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>How many</th>
              <th>Each</th>
              <th>Line</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => (
              <tr>
                <td>
                  {line.name} <span class="muted">({line.unit})</span>
                </td>
                <td>{line.quantity}</td>
                <td>{line.priceEach !== null ? formatMoney(line.priceEach) : <span class="muted">Quoted</span>}</td>
                <td>{line.priceEach !== null ? formatMoney(line.priceEach * line.quantity) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="muted">
        {estimate !== null ? `At list prices: ${formatMoney(estimate)}.` : "Some of this is quoted per order."}
      </p>

      <dl class="record">
        <dt>Needed by</dt>
        <dd>{order.neededBy ?? "—"}</dd>
        <dt>Delivery</dt>
        <dd class="prewrap">{order.delivery ?? "—"}</dd>
        <dt>Their notes</dt>
        <dd class="prewrap">{order.notes ?? "—"}</dd>
      </dl>

      <section class="manage">
        <h2>
          Payment {paidAt !== null ? <Tag tone="ok">Paid</Tag> : null}
        </h2>
        {paidAt !== null ? (
          <p>
            Paid <When ms={paidAt} />.
          </p>
        ) : null}
        {payments.length > 0 ? (
          <ul class="holders">
            {payments.map((payment) => (
              <li>
                {formatMoney(payment.amount)} · made <When ms={payment.createdAt} /> ·{" "}
                {payment.paidAt !== null ? <Tag tone="ok">Paid</Tag> : <Tag tone="warn">Not paid</Tag>}
                <input class="mono" type="text" readonly value={payment.link} aria-label="Payment link" />
              </li>
            ))}
          </ul>
        ) : (
          <p class="muted">No payment link yet.</p>
        )}
        {paidAt === null && !closed && canPay ? (
          !fleeca ? (
            <p class="muted">Fleeca isn't set up, so links can't be made.</p>
          ) : charge === null || charge <= 0 ? (
            <p class="muted">Set the total below first: some of this is quoted.</p>
          ) : (
            <form method="post" action={`/orders/${order.id}/payment-link`} class="inline-form">
              <input type="hidden" name="_csrf" value={csrf} />
              <button class="btn" type="submit">
                Generate a payment link for {formatMoney(charge)}
              </button>
              <span class="muted small">
                {" "}It shows on their portal as <b>Pay now</b>, and the order is marked paid when it clears.
              </span>
            </form>
          )
        ) : null}
      </section>

      {canHandle ? (
      <section class="manage">
        <h2>Move it along</h2>
        <form method="post" action={`/orders/${order.id}`} class="stacked">
          <input type="hidden" name="_csrf" value={csrf} />
          <label>
            Status
            <select name="status">
              {ORDER_STATUSES.map((status) => (
                <option value={status} selected={status === order.status}>
                  {ORDER_STATUS_META[status].emoji} {ORDER_STATUS_META[status].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Total, in dollars
            <input
              type="text"
              name="quote"
              inputmode="numeric"
              autocomplete="off"
              value={order.quoteTotal !== null ? String(order.quoteTotal) : ""}
              placeholder={estimate !== null ? String(estimate) : "Blank until quoted"}
            />
            <span class="muted">What they'll pay. Shown to them on the portal.</span>
          </label>
          <label>
            Note for them
            <textarea name="note" rows={3} maxlength={1000}>
              {order.staffNote ?? ""}
            </textarea>
            <span class="muted">Shown on the portal, e.g. when and where to collect.</span>
          </label>
          <button class="btn" type="submit">
            Save
          </button>
        </form>
      </section>
      ) : null}
    </>
  );
};

export const PartnersPage: FC<{
  partners: Partner[];
  members: Map<number, PartnerMember[]>;
  seen: SeenCharacter[];
  /** The catalogue, for each business's own prices. */
  items: CatalogueItem[];
  /** Each business's own prices, by item id. */
  prices: Map<number, Map<number, number>>;
  /** Each business's logo, where it has one: its address on the site. */
  logos: Map<number, string>;
  csrf: string;
}> = ({ partners, members, seen, items, prices, logos, csrf }) => {
  const taken = new Set([...members.values()].flat().map((member) => member.characterId));
  const known = new Set(seen.map((character) => character.characterId));
  const free = seen.filter((character) => !taken.has(character.characterId));
  return (
    <>
      <h1>Partners</h1>
      <p class="sub">
        Partners and regular locals who order in bulk. Add the characters who order for each one: once they sign in
        to the website with GTA:World, they'll find <b>Wholesale orders</b> in their account menu.
      </p>
      <Tabs on="partners" />

      {partners.length === 0 ? <Empty>No partners yet. Add one below.</Empty> : null}
      <section class="manage positions">
        {partners.map((partner) => {
          const who = members.get(partner.id) ?? [];
          return (
            <details class="position-card" id={`partner-${partner.id}`}>
              <summary>
                <span class="position-name">{partner.name}</span>
                <Tag>{partner.kind === "local" ? "Local" : "Partner"}</Tag>
                {partner.active ? null : <Tag tone="warn">Paused</Tag>}
                <span class="muted small">
                  {who.length === 0 ? "Nobody orders for them yet" : who.map((member) => member.name).join(", ")}
                </span>
              </summary>
              <div class="position-body">
                <form method="post" action={`/orders/partners/${partner.id}`} class="stacked">
                  <input type="hidden" name="_csrf" value={csrf} />
                  <input type="hidden" name="active" value="0" />
                  <label>
                    Name
                    <input type="text" name="name" maxlength={80} value={partner.name} required />
                  </label>
                  <label>
                    Kind
                    <select name="kind">
                      <option value="partner" selected={partner.kind === "partner"}>
                        Partner — a long-term organisation
                      </option>
                      <option value="local" selected={partner.kind === "local"}>
                        Local — a regular local customer
                      </option>
                    </select>
                  </label>
                  <label>
                    Notes, for staff
                    <textarea name="notes" rows={2} maxlength={1000}>
                      {partner.notes ?? ""}
                    </textarea>
                  </label>
                  <label class="inline">
                    <input type="checkbox" name="active" value="1" checked={partner.active ? true : undefined} /> Can
                    place orders
                  </label>
                  <button class="btn" type="submit">
                    Save {partner.name}
                  </button>
                </form>

                <div>
                  <h3>Who orders for them</h3>
                  {who.length === 0 ? (
                    <p class="muted">Nobody yet.</p>
                  ) : (
                    <ul class="holders">
                      {who.map((member) => (
                        <li>
                          {member.name}{" "}
                          <span class="muted small">
                            (character {member.characterId}, added <When ms={member.addedAt} dateOnly />)
                          </span>{" "}
                          {known.has(member.characterId) ? null : (
                            <Tag tone="warn">Not seen on the website yet: check the ID</Tag>
                          )}{" "}
                          <form method="post" action="/orders/partners/remove-member" class="inline-form">
                            <input type="hidden" name="_csrf" value={csrf} />
                            <input type="hidden" name="character" value={String(member.characterId)} />
                            <button class="btn ghost small" type="submit">
                              Remove
                            </button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  )}
                  <form method="post" action={`/orders/partners/${partner.id}/members`} class="stacked">
                    <input type="hidden" name="_csrf" value={csrf} />
                    <label>
                      Add a character who has signed in to the website
                      <select name="character">
                        <option value="">Pick one…</option>
                        {free.map((character) => (
                          <option value={String(character.characterId)}>
                            {character.name} ({character.username})
                          </option>
                        ))}
                      </select>
                    </label>
                    <details>
                      <summary>Or by GTA:World character ID</summary>
                      <label>
                        Character ID
                        <input type="text" name="character_id" inputmode="numeric" autocomplete="off" />
                      </label>
                      <label>
                        Their name
                        <input type="text" name="character_name" maxlength={60} autocomplete="off" />
                      </label>
                    </details>
                    <button class="btn ghost" type="submit">
                      Add
                    </button>
                  </form>
                  <PortalForm partner={partner} logo={logos.get(partner.id) ?? null} csrf={csrf} />
                  <PricesForm partner={partner} items={items} own={prices.get(partner.id) ?? new Map()} csrf={csrf} />
                  <details class="remove-partner">
                    <summary>Remove {partner.name}</summary>
                    <form method="post" action={`/orders/partners/${partner.id}/remove`} class="stacked">
                      <input type="hidden" name="_csrf" value={csrf} />
                      <p class="muted small">
                        Takes them off this list, and the characters who order for them lose the portal. Their past
                        orders are kept, under their name. Not while they have an open order: finish those first, or
                        pause them instead.
                      </p>
                      <button class="btn danger" type="submit">
                        Remove partner
                      </button>
                    </form>
                  </details>
                </div>
              </div>
            </details>
          );
        })}
      </section>

      <section class="manage">
        <h2>Add a partner</h2>
        <form method="post" action="/orders/partners/new" class="stacked">
          <input type="hidden" name="_csrf" value={csrf} />
          <label>
            Name
            <input type="text" name="name" maxlength={80} required autocomplete="off" />
          </label>
          <label>
            Kind
            <select name="kind">
              <option value="partner">Partner — a long-term organisation</option>
              <option value="local">Local — a regular local customer</option>
            </select>
          </label>
          <label>
            Notes, for staff
            <textarea name="notes" rows={2} maxlength={1000} />
          </label>
          <button class="btn" type="submit">
            Add partner
          </button>
        </form>
      </section>
    </>
  );
};

/** How a business's portal looks to them, and where their orders usually go. */
const PortalForm: FC<{ partner: Partner; logo: string | null; csrf: string }> = ({ partner, logo, csrf }) => (
  <details class="partner-portal">
    <summary>Their portal</summary>
    <form method="post" action={`/orders/partners/${partner.id}/portal`} class="stacked" enctype="multipart/form-data">
      <input type="hidden" name="_csrf" value={csrf} />
      <p class="muted small">
        What the people who order for {partner.name} see at the top of their portal, and what each new order starts from.
      </p>
      <label>
        Welcome line
        <textarea name="welcome" rows={2} maxlength={500} placeholder={`Order for ${partner.name} in bulk…`}>
          {partner.welcome ?? ""}
        </textarea>
      </label>
      <label>
        Accent
        <select name="accent">
          {PORTAL_ACCENTS.map((accent) => (
            <option value={accent} selected={partner.accent === accent}>
              {PORTAL_ACCENT_LABEL[accent]}
            </option>
          ))}
        </select>
      </label>
      <div class="partner-logo-row">
        {logo ? <img class="partner-logo" src={logo} alt={`${partner.name} logo`} width={56} height={56} /> : null}
        <label>
          {logo ? "A new logo" : "Logo"}
          <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" />
          <span class="muted small">PNG, JPEG or WebP, up to 10 MB. Square works best.</span>
        </label>
      </div>
      {logo ? (
        <label class="inline">
          <input type="checkbox" name="remove_logo" value="1" /> Take the logo off
        </label>
      ) : null}
      <label>
        Usual delivery details
        <input type="text" name="default_delivery" maxlength={200} value={partner.defaultDelivery ?? ""} placeholder="An address, or 'we'll collect'" />
      </label>
      <label>
        Usually say with an order
        <textarea name="default_notes" rows={2} maxlength={1000}>
          {partner.defaultNotes ?? ""}
        </textarea>
      </label>
      <button class="btn" type="submit">
        Save {partner.name}'s portal
      </button>
    </form>
  </details>
);

/** A business's own price for each catalogue item, blank for the standard price. */
const PricesForm: FC<{ partner: Partner; items: CatalogueItem[]; own: Map<number, number>; csrf: string }> = ({
  partner,
  items,
  own,
  csrf,
}) => (
  <details class="partner-prices">
    <summary>
      Their prices {own.size > 0 ? <Tag tone="ok">{own.size} of their own</Tag> : <span class="muted small">standard</span>}
    </summary>
    {items.length === 0 ? (
      <p class="muted">The catalogue is empty. Add items under Catalogue first.</p>
    ) : (
      <form method="post" action={`/orders/partners/${partner.id}/prices`} class="stacked">
        <input type="hidden" name="_csrf" value={csrf} />
        <p class="muted small">Leave a box blank for the standard price. Orders keep the price they were placed at.</p>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Standard</th>
                <th>{partner.name}'s price</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr>
                  <td>
                    {item.name} <span class="muted small">per {item.unit}</span>
                    {item.active ? null : <Tag>Off the portal</Tag>}
                  </td>
                  <td>{item.price !== null ? formatMoney(item.price) : <span class="muted">Quoted</span>}</td>
                  <td>
                    <input
                      type="text"
                      inputmode="numeric"
                      name={`price_${item.id}`}
                      value={own.has(item.id) ? String(own.get(item.id)) : ""}
                      placeholder={item.price !== null ? String(item.price) : "Quoted"}
                      maxlength={10}
                      autocomplete="off"
                      aria-label={`${partner.name}'s price for ${item.name}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button class="btn" type="submit">
          Save {partner.name}'s prices
        </button>
      </form>
    )}
  </details>
);

export const CataloguePage: FC<{ items: CatalogueItem[]; categories: ProductCategory[]; csrf: string }> = ({ items, categories, csrf }) => (
  <>
    <h1>Catalogue</h1>
    <p class="sub">
      What partners can order on the portal. A price is per unit; leave it blank to quote each order yourself.
      Hiding an item takes it off the portal without touching orders that already have it.
    </p>
    <Tabs on="catalogue" />
    <CategoryLine categories={categories} />
    {items.length === 0 ? <Empty>Nothing in the catalogue yet. Add something below.</Empty> : null}
    {firstCategoryGroups(items, categories).map((group) => (
      <section class="manage positions">
        {categories.length > 0 ? <h2 class="category-head">{group.category?.name ?? "Uncategorised"}</h2> : null}
        {group.items.map((item) => (
          <details class="position-card">
            <summary>
              <span class="position-name">{item.name}</span>
              <span class="muted small">
                per {item.unit} · {item.price !== null ? formatMoney(item.price) : "quoted"}
                {item.minQty > 1 ? ` · at least ${item.minQty}` : ""}
              </span>
              {item.active ? null : <Tag tone="warn">Hidden</Tag>}
              {item.categoryIds.length > 1 ? <CategoryTags categories={categories} ids={item.categoryIds} /> : null}
            </summary>
            <div class="position-body">
              <ItemForm item={item} categories={categories} csrf={csrf} />
            </div>
          </details>
        ))}
      </section>
    ))}
    <section class="manage">
      <h2>Add an item</h2>
      <ItemForm item={null} categories={categories} csrf={csrf} />
    </section>
  </>
);

/** The categories in a line, with where to change them. */
export const CategoryLine: FC<{ categories: ProductCategory[] }> = ({ categories }) => (
  <p class="muted small">
    {categories.length === 0 ? "No product categories yet. " : `Filed under ${categories.map((category) => category.name).join(", ")}. `}
    <a href="/orders/categories">{categories.length === 0 ? "Add categories" : "Change the categories"}</a>, shared with the{" "}
    {"other catalogue."}
  </p>
);

const ItemForm: FC<{ item: CatalogueItem | null; categories: ProductCategory[]; csrf: string }> = ({ item, categories, csrf }) => (
  <form method="post" action={item ? `/orders/catalogue/${item.id}` : "/orders/catalogue/new"} class="stacked">
    <input type="hidden" name="_csrf" value={csrf} />
    <label>
      Name
      <input type="text" name="name" maxlength={80} required value={item?.name ?? ""} placeholder="Crate of tomatoes" />
    </label>
    <label>
      Sold per
      <input type="text" name="unit" maxlength={40} value={item?.unit ?? ""} placeholder="tray of 24" />
    </label>
    <CategoryPicker categories={categories} selected={item?.categoryIds ?? []} />
    <label>
      Price per unit, in dollars
      <input type="text" name="price" inputmode="numeric" value={item?.price !== null && item ? String(item.price) : ""} placeholder="Blank to quote" />
    </label>
    <label>
      Smallest order
      <input type="text" name="min_qty" inputmode="numeric" value={item ? String(item.minQty) : "1"} />
    </label>
    {item ? (
      <label class="inline">
        <input type="hidden" name="active" value="0" />
        <input type="checkbox" name="active" value="1" checked={item.active ? true : undefined} /> On the portal
      </label>
    ) : null}
    <button class="btn" type="submit">
      {item ? `Save ${item.name}` : "Add item"}
    </button>
  </form>
);
