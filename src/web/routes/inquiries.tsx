import type { FC } from "hono/jsx";
import { Empty, Tag, When } from "../layout.js";
import { Tabs } from "./orders.js";
import { INQUIRY_STATUSES, INQUIRY_STATUS_META, type Inquiry } from "../../db/inquiryStore.js";
import type { Partner } from "../../db/partnerStore.js";

/**
 * Requests on the dashboard: what businesses asked for that the catalogue
 * doesn't carry, answered here and, where it can be had, made into an order.
 */

const tone = (inquiry: Inquiry): "ok" | "warn" | "bad" | undefined =>
  inquiry.status === "new" ? "warn" : inquiry.status === "ordered" ? "ok" : inquiry.status === "unavailable" ? "bad" : undefined;

const RequestTable: FC<{ list: Inquiry[]; partners: Map<number, Partner> }> = ({ list, partners }) => (
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Business</th>
          <th>What</th>
          <th>Status</th>
          <th>Asked</th>
        </tr>
      </thead>
      <tbody>
        {list.map((inquiry) => (
          <tr>
            <td class="mono">
              <a href={`/orders/requests/${inquiry.id}`}>#{inquiry.id}</a>
            </td>
            <td>
              {partners.get(inquiry.partnerId)?.name ?? "—"}
              <div class="muted small">{inquiry.characterName}</div>
            </td>
            <td>
              {inquiry.item.length > 80 ? `${inquiry.item.slice(0, 80)}…` : inquiry.item}
              {inquiry.quantity ? <div class="muted small">{inquiry.quantity}</div> : null}
            </td>
            <td>
              <Tag tone={tone(inquiry)}>{INQUIRY_STATUS_META[inquiry.status].label}</Tag>
            </td>
            <td>
              <When ms={inquiry.createdAt} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const RequestsPage: FC<{ open: Inquiry[]; closed: Inquiry[]; partners: Map<number, Partner>; fresh: number }> = ({
  open,
  closed,
  partners,
  fresh,
}) => (
  <>
    <h1>Requests</h1>
    <p class="sub">
      Things businesses asked for on their <a href="/portal">wholesale portal</a> that the catalogue doesn't carry. Answer them
      here: they read your answer on their portal. Where you can get it, <b>Make it an order</b> puts it on their portal at
      your price, to pay like any other order.
    </p>
    <Tabs on="requests" requests={fresh} />
    <div class="columns even">
      <div class="col">
        <h2>Open</h2>
        {open.length === 0 ? <Empty>No open requests.</Empty> : <RequestTable list={open} partners={partners} />}
      </div>
      <div class="col">
        <h2>Settled</h2>
        {closed.length === 0 ? <Empty>Nothing yet.</Empty> : <RequestTable list={closed} partners={partners} />}
      </div>
    </div>
  </>
);

export const RequestDetail: FC<{
  inquiry: Inquiry;
  partner: Partner | null;
  handledBy: string | null;
  canHandle: boolean;
  csrf: string;
}> = ({ inquiry, partner, handledBy, canHandle, csrf }) => {
  const settled = inquiry.status === "withdrawn" || inquiry.orderId !== null;
  return (
    <>
      <p class="crumbs">
        <a href="/orders/requests">Requests</a> ›
      </p>
      <h1>
        Request #{inquiry.id} <Tag tone={tone(inquiry)}>{INQUIRY_STATUS_META[inquiry.status].label}</Tag>
      </h1>
      <p class="sub">
        {partner ? <a href={`/orders/partners#partner-${partner.id}`}>{partner.name}</a> : "A partner"} · asked by{" "}
        {inquiry.characterName} · <When ms={inquiry.createdAt} />
        {handledBy ? ` · last handled by ${handledBy}` : ""}
      </p>

      <dl class="record">
        <dt>What they're after</dt>
        <dd class="prewrap">{inquiry.item}</dd>
        <dt>How much</dt>
        <dd>{inquiry.quantity ?? "—"}</dd>
        <dt>Needed by</dt>
        <dd>{inquiry.neededBy ?? "—"}</dd>
        <dt>Their notes</dt>
        <dd class="prewrap">{inquiry.notes ?? "—"}</dd>
        <dt>Our answer</dt>
        <dd class="prewrap">{inquiry.staffReply ?? "—"}</dd>
        {inquiry.orderId !== null ? (
          <>
            <dt>Order</dt>
            <dd>
              <a href={`/orders/${inquiry.orderId}`}>Order #{inquiry.orderId}</a>
            </dd>
          </>
        ) : null}
      </dl>

      {canHandle && !settled ? (
        <div class="columns even">
          <section class="manage col">
            <h2>Answer</h2>
            <form method="post" action={`/orders/requests/${inquiry.id}`} class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <label>
                Status
                <select name="status">
                  {INQUIRY_STATUSES.filter((status) => status !== "ordered" && status !== "withdrawn").map((status) => (
                    <option value={status} selected={status === inquiry.status}>
                      {INQUIRY_STATUS_META[status].emoji} {INQUIRY_STATUS_META[status].label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Your answer
                <textarea name="reply" rows={4} maxlength={1000}>
                  {inquiry.staffReply ?? ""}
                </textarea>
                <span class="muted">They read it on their portal: what you found, a rough price, or why not.</span>
              </label>
              <button class="btn" type="submit">
                Save
              </button>
            </form>
          </section>
          <section class="manage col">
            <h2>Make it an order</h2>
            <form method="post" action={`/orders/requests/${inquiry.id}/order`} class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <label>
                What it's called on the order
                <input type="text" name="name" maxlength={80} value={inquiry.item.slice(0, 80)} required />
              </label>
              <div class="grid-row">
                <label>
                  How many
                  <input type="text" name="quantity" inputmode="numeric" required autocomplete="off" />
                </label>
                <label>
                  Sold per
                  <input type="text" name="unit" maxlength={40} value="each" autocomplete="off" />
                </label>
                <label>
                  Price each, in dollars
                  <input type="text" name="price_each" inputmode="numeric" required autocomplete="off" />
                </label>
              </div>
              <label>
                Note for them
                <textarea name="note" rows={2} maxlength={1000} placeholder="We found some from a grower in Paleto…" />
              </label>
              <p class="muted small">
                It goes on {partner ? `${partner.name}'s` : "their"} portal as an accepted order with this total. Make its
                payment link from the order.
              </p>
              <button class="btn" type="submit">
                Make it an order
              </button>
            </form>
          </section>
        </div>
      ) : null}
    </>
  );
};
