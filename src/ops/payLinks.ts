import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as payLinks from "../db/payLinkStore.js";
import type { PayLink, PayLinkFields } from "../db/payLinkStore.js";
import { logAction } from "../audit.js";
import { createPaymentLink, isFleecaConfigured, type FleecaPayment } from "../fleeca.js";
import { bankBusy, noteBankCall, parseAmount } from "../donationPanel.js";
import { formatMoney } from "../treasury.js";
import { newlyPaid } from "./fleecaLinks.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Named public payment links: `/pay/<name>` makes a fresh Fleeca link for the
 * amount on every visit and sends the visitor straight to it.
 *
 * A fresh one each time because a Fleeca link is paid once: one shared link
 * printed on an event poster would be spent by the first person through the
 * door.
 */

export const NAME_MAX = 40;
const LABEL_MAX = 100;

/** Lowercase letters, digits and single hyphens between them. */
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The name as typed, tidied, or why it can't be one. */
export function checkName(raw: string): OpResult<string> {
  const name = raw.trim().toLowerCase();
  if (!name) return fail("Give it a name: that's the end of its address, like `summer-gala`.");
  if (name.length > NAME_MAX) return fail(`Keep the name to ${NAME_MAX} characters or fewer.`);
  if (!NAME_PATTERN.test(name)) {
    return fail("A name can only have lowercase letters, numbers and hyphens, like `summer-gala`, with no spaces.");
  }
  return ok(name);
}

export function payAddress(publicUrl: string, name: string): string {
  return `${publicUrl}/pay/${name}`;
}

/** The form's fields, checked, or the first problem with them. */
export function readFields(
  guildId: string,
  raw: { name: string; label: string; amount: string; shiftId: string; donation: boolean },
  except?: PayLink,
): OpResult<PayLinkFields> {
  const name = checkName(raw.name);
  if (!name.ok) return name;
  const taken = payLinks.linkByName(guildId, name.value);
  if (taken && taken.id !== except?.id) {
    return fail(`There's already a payment link called \`${name.value}\`. Pick another name.`);
  }

  const amount = parseAmount(raw.amount);
  if (typeof amount === "string") return fail(amount.replace(/`/g, ""));

  const label = raw.label.trim().replace(/\s+/g, " ") || null;
  if (label && label.length > LABEL_MAX) return fail(`Keep the description under ${LABEL_MAX} characters.`);

  let shiftId: number | null = null;
  if (raw.shiftId.trim()) {
    const shift = store.getShift(Number(raw.shiftId));
    if (!shift || shift.guildId !== guildId || shift.kind !== "event") return fail("That event doesn't exist any more.");
    shiftId = shift.id;
  }

  return ok({ name: name.value, label, amount, shiftId, donation: raw.donation });
}

const describe = (fields: PayLinkFields): { name: string; value: string }[] => [
  { name: "Address", value: `/pay/${fields.name}` },
  { name: "Amount", value: formatMoney(fields.amount) },
  { name: "Counts as a donation", value: fields.donation ? "Yes" : "No" },
  ...(fields.label ? [{ name: "Description", value: fields.label }] : []),
  ...(fields.shiftId ? [{ name: "Event", value: store.getShift(fields.shiftId)?.title ?? `#${fields.shiftId}` }] : []),
];

export function createPayLink(
  client: Client,
  actorId: string,
  guildId: string,
  fields: PayLinkFields,
): OpResult<PayLink> {
  // Checked again here: the form's check and the insert are a moment apart,
  // and the unique index would otherwise be what says so, as a crash.
  if (payLinks.linkByName(guildId, fields.name)) {
    return fail(`There's already a payment link called \`${fields.name}\`. Pick another name.`);
  }
  const link = payLinks.createLink({ ...fields, guildId, createdBy: actorId });
  logAction(client, {
    guildId,
    actorId,
    action: "paylink.created",
    summary: `Made the payment link /pay/${link.name} for ${formatMoney(link.amount)}`,
    level: "important",
    target: `/pay/${link.name}`,
    details: describe(fields),
  });
  return ok(link, [
    `Made **/pay/${link.name}** for ${formatMoney(link.amount)}. Anyone who opens it is sent to the bank to pay.`,
    ...(isFleecaConfigured() ? [] : ["Fleeca isn't set up yet, so it shows a \"not taking payments\" page until it is."]),
  ]);
}

export function updatePayLink(
  client: Client,
  actorId: string,
  link: PayLink,
  fields: PayLinkFields,
): OpResult<PayLink> {
  const changed = (Object.keys(fields) as (keyof PayLinkFields)[]).filter((key) => fields[key] !== link[key]);
  if (changed.length === 0) return fail("Nothing there was any different.");
  if (fields.name !== link.name && payLinks.linkByName(link.guildId, fields.name)) {
    return fail(`There's already a payment link called \`${fields.name}\`. Pick another name.`);
  }

  const updated = payLinks.updateLink(link.id, fields)!;
  logAction(client, {
    guildId: link.guildId,
    actorId,
    action: "paylink.updated",
    summary:
      fields.name !== link.name
        ? `Renamed the payment link /pay/${link.name} to /pay/${updated.name}`
        : `Changed the payment link /pay/${updated.name}`,
    level: "important",
    target: `/pay/${updated.name}`,
    details: describe(fields),
  });
  return ok(updated, [
    `Saved **/pay/${updated.name}**.`,
    ...(fields.name !== link.name ? [`The old address, /pay/${link.name}, doesn't work any more.`] : []),
  ]);
}

export function setPayLinkEnabled(
  client: Client,
  actorId: string,
  link: PayLink,
  enabled: boolean,
): OpResult<PayLink> {
  if (link.enabled === enabled) return fail(enabled ? "It's already on." : "It's already off.");
  const updated = payLinks.updateLink(link.id, { enabled })!;
  logAction(client, {
    guildId: link.guildId,
    actorId,
    action: enabled ? "paylink.enabled" : "paylink.disabled",
    summary: `Switched the payment link /pay/${link.name} ${enabled ? "on" : "off"}`,
    level: "important",
    target: `/pay/${link.name}`,
  });
  return ok(updated, [
    enabled
      ? `**/pay/${link.name}** is on: it sends people to pay ${formatMoney(link.amount)}.`
      : `**/pay/${link.name}** is off: it shows a "not taking payments" page instead.`,
  ]);
}

export function deletePayLink(client: Client, actorId: string, link: PayLink): OpResult<PayLink> {
  payLinks.deleteLink(link.id);
  logAction(client, {
    guildId: link.guildId,
    actorId,
    action: "paylink.deleted",
    summary: `Deleted the payment link /pay/${link.name}`,
    level: "important",
    target: `/pay/${link.name}`,
    danger: true,
    details: [
      { name: "Amount", value: formatMoney(link.amount) },
      { name: "Opened", value: String(link.visits) },
    ],
  });
  return ok(link, [`Deleted **/pay/${link.name}**. Its name is free to use again.`]);
}

// --- Visits --------------------------------------------------------------------------

/** A handful a minute from one address: plenty for a person, nothing for a loop. */
const VISITOR_LIMIT = 5;
const VISITOR_WINDOW_MS = 60_000;

/** In memory, like the donation panel's cooldowns: a restart forgetting them is fine. */
const visitsFrom = new Map<string, number[]>();

function visitorAllowed(ip: string): boolean {
  const now = Date.now();
  const recent = (visitsFrom.get(ip) ?? []).filter((at) => now - at < VISITOR_WINDOW_MS);
  if (recent.length >= VISITOR_LIMIT) {
    visitsFrom.set(ip, recent);
    return false;
  }
  recent.push(now);
  visitsFrom.set(ip, recent);

  // The only thing here that grows: drop anybody not seen within the window.
  if (visitsFrom.size > 1000) {
    for (const [key, times] of visitsFrom) {
      if (times.every((at) => now - at >= VISITOR_WINDOW_MS)) visitsFrom.delete(key);
    }
  }
  return true;
}

export type VisitOutcome =
  | { kind: "redirect"; url: string }
  | { kind: "missing" }
  | { kind: "off"; link: PayLink }
  | { kind: "unavailable"; link: PayLink }
  | { kind: "slow-down"; link: PayLink }
  | { kind: "busy"; link: PayLink }
  | { kind: "failed"; link: PayLink };

/** Somebody opening `/pay/<name>`: a fresh link to send them to, or why not. */
export async function visitPayLink(guildId: string, rawName: string, ip: string): Promise<VisitOutcome> {
  const link = payLinks.linkByName(guildId, rawName.toLowerCase());
  if (!link) return { kind: "missing" };
  if (!link.enabled) return { kind: "off", link };
  if (!isFleecaConfigured()) return { kind: "unavailable", link };

  if (!visitorAllowed(ip)) return { kind: "slow-down", link };
  // Last, so a visitor turned away above spends none of the bank's budget.
  if (bankBusy()) return { kind: "busy", link };
  noteBankCall();

  const result = await createPaymentLink(link.amount, bankDescription(link), true);
  if (!result.ok) {
    console.error(`[paylinks] /pay/${link.name} couldn't make a link:`, result.error);
    return { kind: "failed", link };
  }
  payLinks.recordVisit(link, result.data.paymentId);
  return { kind: "redirect", url: result.data.paymentLink };
}

/** What the payer reads on the bank's page, and what shows on the statement. */
export function bankDescription(link: PayLink): string {
  const organisation = store.getConfig(link.guildId).organisationName;
  const event = link.shiftId ? store.getShift(link.shiftId) : null;
  const what = link.label ?? (event ? `${event.title}` : link.name);
  return `${what} — ${organisation}`;
}

/** What a visitor is told it's for, on the site's own pages. */
export function publicTitle(link: PayLink): string {
  if (link.label) return link.label;
  const event = link.shiftId ? store.getShift(link.shiftId) : null;
  return event ? event.title : link.name;
}

/**
 * Marks pay-link payments paid from what Fleeca reports, and says which
 * payments are sales, so the donation watcher can leave them out. A link that
 * counts as a donation is left in, and recorded as giving like any other.
 */
export function settlePayLinkPayments(client: Client, payments: FleecaPayment[]): Set<string> {
  const { ours, paid } = newlyPaid(payments, payLinks.paymentsWithIds, (made, paidAt, payment) =>
    payLinks.markPaid(made.paymentId, paidAt, payment.amount),
  );
  for (const { made, payment } of paid) {
    const link = payLinks.getLink(made.linkId);
    logAction(client, {
      guildId: made.guildId,
      actorId: client.user?.id ?? "fleeca",
      action: "paylink.paid",
      summary: `${formatMoney(payment.amount)} paid through /pay/${link?.name ?? "a deleted link"}${
        payment.payerName ? ` by ${payment.payerName}` : ""
      }`,
      level: "minor",
    });
  }
  return new Set([...ours.values()].filter((made) => !made.donation).map((made) => made.paymentId));
}
