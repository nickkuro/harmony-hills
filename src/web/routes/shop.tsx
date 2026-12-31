import { SEASONS, SEASON_LABEL } from "../../seasons.js";
import { CategoryPicker, CategoryTags, firstCategoryGroups } from "./categories.js";
import { CategoryLine } from "./orders.js";
import type { ProductCategory } from "../../db/categoryStore.js";
import type { FC } from "hono/jsx";
import { Empty, Tag, When } from "../layout.js";
import { formatMoney } from "../../treasury.js";
import {
  SHOP_STATUSES,
  SHOP_STATUS_META,
  listTotalOf,
  subtotalOf,
  type ShopItem,
  type ShopOrder,
  type ShopPayment,
  type ShopSettings,
} from "../../db/shopStore.js";

/**
 * The shop on the dashboard: the orders the public place on the website's
 * shop, and the shop's own catalogue and settings, kept apart from the
 * wholesale catalogue.
 */

const Tabs: FC<{ on: "orders" | "catalogue" }> = ({ on }) => (
  <nav class="tabs" aria-label="Shop">
    <a href="/shop-orders" aria-current={on === "orders" ? "page" : undefined}>
      Orders
    </a>
    <a href="/shop-orders/catalogue" aria-current={on === "catalogue" ? "page" : undefined}>
      Shop catalogue and settings
    </a>
  </nav>
);

const tone = (order: ShopOrder, paid: boolean): "ok" | "warn" | "bad" | undefined =>
  order.status === "submitted" ? "warn" : order.status === "completed" || paid ? "ok" : order.status === "declined" ? "bad" : undefined;

const OrderTable: FC<{ orders: ShopOrder[]; paid: Set<number> }> = ({ orders, paid }) => (
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Customer</th>
          <th>Items</th>
          <th>Total</th>
          <th>How</th>
          <th>Status</th>
          <th>Placed</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr>
            <td class="mono">
              <a href={`/shop-orders/${order.id}`}>#{order.id}</a>
            </td>
            <td>{order.characterName}</td>
            <td>
              {order.lines
                .slice(0, 3)
                .map((line) => `${line.quantity} × ${line.name}`)
                .join(", ")}
              {order.lines.length > 3 ? `, and ${order.lines.length - 3} more` : ""}
            </td>
            <td>{order.total !== null ? formatMoney(order.total) : `~${formatMoney(listTotalOf(order))}`}</td>
            <td>{order.fulfilment === "delivery" ? "Delivery" : "Collect"}</td>
            <td>
              <Tag tone={tone(order, paid.has(order.id))}>{SHOP_STATUS_META[order.status].label}</Tag>
              {paid.has(order.id) ? <> <Tag tone="ok">Paid</Tag></> : null}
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

export const ShopOrdersPage: FC<{
  open: ShopOrder[];
  closed: ShopOrder[];
  paid: Set<number>;
  settings: ShopSettings;
  channelSet: boolean;
}> = ({ open, closed, paid, settings, channelSet }) => (
  <>
    <h1>Shop orders</h1>
    <p class="sub">
      Orders the public place on the website's <a href="/shop">shop</a>, to collect or have delivered. Confirm each with its
      total and a pay link goes on their order page; it's marked paid when the bank says so.
      {channelSet ? " Each is also posted to the orders channel in Discord." : " Pick an orders channel in Settings → Channels to have them posted to Discord too."}
    </p>
    <Tabs on="orders" />
    {!settings.open ? (
      <div class="callout warn">
        <p>
          The shop is closed to orders. Open it on <a href="/shop-orders/catalogue">Shop catalogue and settings</a>.
        </p>
      </div>
    ) : null}
    <div class="columns even">
      <div class="col">
        <h2>Open</h2>
        {open.length === 0 ? <Empty>No open orders.</Empty> : <OrderTable orders={open} paid={paid} />}
      </div>
      <div class="col">
        <h2>Done with</h2>
        {closed.length === 0 ? <Empty>Nothing yet.</Empty> : <OrderTable orders={closed} paid={paid} />}
      </div>
    </div>
  </>
);

export const ShopOrderDetail: FC<{
  order: ShopOrder;
  handledBy: string | null;
  payments: ShopPayment[];
  paidAt: number | null;
  charge: number;
  fleeca: boolean;
  canHandle: boolean;
  canPay: boolean;
  csrf: string;
}> = ({ order, handledBy, payments, paidAt, charge, fleeca, canHandle, canPay, csrf }) => {
  const closed = order.status === "cancelled" || order.status === "declined";
  const subtotal = subtotalOf(order);
  return (
    <>
      <p class="crumbs">
        <a href="/shop-orders">Shop orders</a> ›
      </p>
      <h1>
        Shop order #{order.id} <Tag tone={tone(order, paidAt !== null)}>{SHOP_STATUS_META[order.status].label}</Tag>
      </h1>
      <p class="sub">
        {order.characterName} · {order.fulfilment === "delivery" ? "Delivery" : "To collect"} · <When ms={order.createdAt} />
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
                <td>{formatMoney(line.priceEach)}</td>
                <td>{formatMoney(line.priceEach * line.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="muted">
        Items {formatMoney(subtotal)}
        {order.fulfilment === "delivery" ? `, delivery ${formatMoney(order.deliveryFee)}` : ""}: {formatMoney(listTotalOf(order))} at shop
        prices.
      </p>

      <dl class="record">
        <dt>{order.fulfilment === "delivery" ? "Deliver to" : "Collecting"}</dt>
        <dd class="prewrap">{order.fulfilment === "delivery" ? (order.address ?? "—") : "At the market"}</dd>
        <dt>When</dt>
        <dd>{order.whenText ?? "—"}</dd>
        <dt>Phone</dt>
        <dd>{order.phone ?? "—"}</dd>
        <dt>Their notes</dt>
        <dd class="prewrap">{order.notes ?? "—"}</dd>
      </dl>

      <section class="manage">
        <h2>Payment {paidAt !== null ? <Tag tone="ok">Paid</Tag> : null}</h2>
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
          <p class="muted">No pay link yet. Confirming the order sends one.</p>
        )}
        {paidAt === null && !closed && canPay ? (
          !fleeca ? (
            <p class="muted">Fleeca isn't set up, so links can't be made. Take payment in person and note it below.</p>
          ) : (
            <form method="post" action={`/shop-orders/${order.id}/payment-link`} class="inline-form">
              <input type="hidden" name="_csrf" value={csrf} />
              <button class="btn ghost" type="submit">
                Make a pay link for {formatMoney(charge)}
              </button>
            </form>
          )
        ) : null}
      </section>

      {canHandle ? (
        <section class="manage">
          <h2>Move it along</h2>
          <form method="post" action={`/shop-orders/${order.id}`} class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <label>
              Status
              <select name="status">
                {SHOP_STATUSES.map((status) => (
                  <option value={status} selected={status === order.status}>
                    {SHOP_STATUS_META[status].emoji} {SHOP_STATUS_META[status].label}
                  </option>
                ))}
              </select>
              <span class="muted">Confirmed sends them a pay link for the total, where Fleeca is set up.</span>
            </label>
            <label>
              Total, in dollars
              <input
                type="text"
                name="total"
                inputmode="numeric"
                autocomplete="off"
                value={order.total !== null ? String(order.total) : ""}
                placeholder={String(listTotalOf(order))}
              />
              <span class="muted">Blank is the shop prices, delivery included. Shown to them on their order.</span>
            </label>
            <label>
              Note for them
              <textarea name="note" rows={3} maxlength={600}>
                {order.staffNote ?? ""}
              </textarea>
              <span class="muted">Shown on their order, e.g. when it'll be ready.</span>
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

const ItemForm: FC<{ item: ShopItem | null; categories: ProductCategory[]; csrf: string }> = ({ item, categories, csrf }) => (
  <form method="post" action={item ? `/shop-orders/catalogue/${item.id}` : "/shop-orders/catalogue/new"} class="stacked">
    <input type="hidden" name="_csrf" value={csrf} />
    {item ? <input type="hidden" name="active" value="0" /> : null}
    <div class="grid-row">
      <label>
        Name
        <input type="text" name="name" maxlength={80} value={item?.name ?? ""} required autocomplete="off" />
      </label>
      <label>
        Price, in dollars
        <input type="text" name="price" inputmode="numeric" value={item ? String(item.price) : ""} required autocomplete="off" />
      </label>
      <label>
        Sold per
        <input type="text" name="unit" maxlength={40} value={item?.unit ?? "each"} autocomplete="off" />
      </label>
      <label>
        Most in one order
        <input type="text" name="max_qty" inputmode="numeric" value={item ? String(item.maxQty) : "50"} autocomplete="off" />
      </label>
      <label>
        Place on the page
        <input type="text" name="sort_order" inputmode="numeric" value={item ? String(item.sortOrder) : "0"} autocomplete="off" />
      </label>
    </div>
    <CategoryPicker categories={categories} selected={item?.categoryIds ?? []} />
    <fieldset class="category-picker">
      <legend>In season</legend>
      <input type="hidden" name="seasons_sent" value="1" />
      <div class="chips">
        {SEASONS.map((season) => (
          <label class="chip">
            <input type="checkbox" name="seasons" value={season} checked={item?.seasons.includes(season) ? true : undefined} />
            <span class="mark" aria-hidden="true" />
            <span>{SEASON_LABEL[season]}</span>
          </label>
        ))}
      </div>
      <div class="muted small">For the website's In season section. None ticked: all year round.</div>
      <input type="hidden" name="showcase" value="0" />
      <div>
        <label class="inline">
          <input type="checkbox" name="showcase" value="1" checked={item ? (item.showcase ? true : undefined) : true} /> Show it on the Our produce page
        </label>
      </div>
    </fieldset>
    <label>
      A line about it
      <input type="text" name="description" maxlength={300} value={item?.description ?? ""} autocomplete="off" />
    </label>
    {item ? (
      <label class="inline">
        <input type="checkbox" name="active" value="1" checked={item.active ? true : undefined} /> On the shop
      </label>
    ) : null}
    <button class="btn" type="submit">
      {item ? `Save ${item.name}` : "Add to the shop"}
    </button>
  </form>
);

export const ShopCataloguePage: FC<{ items: ShopItem[]; categories: ProductCategory[]; settings: ShopSettings; canSetUp: boolean; csrf: string }> = ({
  items,
  categories,
  settings,
  canSetUp,
  csrf,
}) => (
  <>
    <h1>Shop catalogue and settings</h1>
    <p class="sub">
      What the public can order on the website's <a href="/shop">shop</a>, and how. Separate from the wholesale catalogue
      businesses order from.
    </p>
    <Tabs on="catalogue" />

    <section class="manage">
      <h2>Settings</h2>
      {canSetUp ? (
        <form method="post" action="/shop-orders/settings" class="stacked">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="open" value="0" />
          <input type="hidden" name="collect_open" value="0" />
          <input type="hidden" name="delivery_open" value="0" />
          <label class="inline">
            <input type="checkbox" name="open" value="1" checked={settings.open ? true : undefined} /> Taking orders
          </label>
          <label class="inline">
            <input type="checkbox" name="collect_open" value="1" checked={settings.collectOpen ? true : undefined} /> Collect at the market
          </label>
          <label class="inline">
            <input type="checkbox" name="delivery_open" value="1" checked={settings.deliveryOpen ? true : undefined} /> Delivery
          </label>
          <label>
            Delivery fee, in dollars
            <input type="text" name="delivery_fee" inputmode="numeric" value={settings.deliveryFee ? String(settings.deliveryFee) : ""} placeholder="Free" />
            <span class="muted">Added to a delivery order's total when it's placed.</span>
          </label>
          <label>
            Collecting: when and where
            <input type="text" name="collect_note" maxlength={300} value={settings.collectNote ?? ""} placeholder="Saturdays and Sundays at the stalls in Harmony" />
          </label>
          <label>
            A few words at the top of the shop
            <textarea data-markdown name="intro" rows={3} maxlength={1000}>
              {settings.intro ?? ""}
            </textarea>
            <span class="muted">Discord markdown. Blank for the standard words.</span>
          </label>
          <button class="btn" type="submit">
            Save settings
          </button>
        </form>
      ) : (
        <p class="muted">
          {settings.open ? "Taking orders" : "Closed to orders"} · {settings.collectOpen ? "collect" : ""}
          {settings.collectOpen && settings.deliveryOpen ? " and " : ""}
          {settings.deliveryOpen ? `delivery (${settings.deliveryFee ? formatMoney(settings.deliveryFee) : "free"})` : ""}
        </p>
      )}
    </section>

    <h2>On the shop</h2>
    <CategoryLine categories={categories} />
    {items.length === 0 ? <Empty>Nothing in the shop yet.</Empty> : null}
    {firstCategoryGroups(items, categories).map((group) => (
      <>
        {categories.length > 0 ? <h3 class="category-head">{group.category?.name ?? "Uncategorised"}</h3> : null}
        {group.items.map((item) => (
          <details class="manage shop-admin-item" id={`item-${item.id}`}>
            <summary>
              <strong>{item.name}</strong> · {formatMoney(item.price)} per {item.unit}
              {item.active ? null : <> <Tag>Off the shop</Tag></>}
              {item.categoryIds.length > 1 ? <> <CategoryTags categories={categories} ids={item.categoryIds} /></> : null}
            </summary>
            {canSetUp ? <ItemForm item={item} categories={categories} csrf={csrf} /> : <p class="muted">{item.description ?? ""}</p>}
          </details>
        ))}
      </>
    ))}
    {canSetUp ? (
      <section class="manage">
        <h2>Add to the shop</h2>
        <ItemForm item={null} categories={categories} csrf={csrf} />
      </section>
    ) : null}
  </>
);
