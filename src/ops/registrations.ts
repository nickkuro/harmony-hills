import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as registrations from "../db/registrationStore.js";
import type { Registration, RegistrationEntry, RegistrationFields } from "../db/registrationStore.js";
import { logAction } from "../audit.js";
import { isFleecaConfigured, type FleecaPayment } from "../fleeca.js";
import { parseAmount } from "../donationPanel.js";
import { linkToPay, newlyPaid, type LinkOutcome } from "./fleecaLinks.js";
import { formatMoney } from "../treasury.js";
import { fail, ok, type OpResult } from "./types.js";
import { publicStart } from "../types.js";

/**
 * Paid sign-ups on the website, like a 5K run.
 *
 * Somebody signed in with GTA:World enters as one of their characters, and is
 * sent straight to a Fleeca link made for their entry and nobody else's. The
 * donation sweep reads the bank every minute; when it reports that link paid,
 * the entry is paid and given its number. Nobody's word is taken for it: an
 * entry is paid because the bank says its own link was, or because a member
 * of staff marked it so after taking the money in person.
 */

const TITLE_MAX = 100;
const PHONE_MAX = 30;
const NOTES_MAX = 500;

/** Lowercase letters, digits and single hyphens between them, like a page's address. */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MAX = 40;

/** The form's fields, checked, or the first problem with them. */
export function readRegistrationFields(
  guildId: string,
  raw: {
    slug: string;
    title: string;
    fee: string;
    capacity: string;
    shiftId: string;
    open: boolean;
    sponsorsOpen: boolean;
    sponsorMin: string;
    booths: string;
  },
  except?: Registration,
): OpResult<RegistrationFields> {
  const title = raw.title.trim().replace(/\s+/g, " ");
  if (!title) return fail("Give it a title, like `5K Run`.");
  if (title.length > TITLE_MAX) return fail(`Keep the title under ${TITLE_MAX} characters.`);

  const slug = raw.slug.trim().toLowerCase();
  if (!slug) return fail("Give it a short name, like `5k`: it's how a page's Registration form section finds it.");
  if (slug.length > SLUG_MAX || !SLUG_PATTERN.test(slug)) {
    return fail(`A short name can only have lowercase letters, numbers and hyphens, like \`5k\` or \`summer-5k\`, up to ${SLUG_MAX} characters.`);
  }
  const taken = registrations.registrationBySlug(guildId, slug);
  if (taken && taken.id !== except?.id) return fail(`There's already a registration called \`${slug}\`. Pick another.`);

  const fee = parseAmount(raw.fee);
  if (typeof fee === "string") return fail("The entry fee should be a whole number of dollars, like 1000.");

  let capacity: number | null = null;
  if (raw.capacity.trim()) {
    capacity = Number(raw.capacity.trim());
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 10_000) {
      return fail("Places should be a whole number, or left empty for no limit.");
    }
  }

  let shiftId: number | null = null;
  if (raw.shiftId.trim()) {
    const shift = store.getShift(Number(raw.shiftId));
    if (!shift || shift.guildId !== guildId || shift.kind !== "event") return fail("That event doesn't exist any more.");
    shiftId = shift.id;
  }

  let sponsorMin: number | null = null;
  if (raw.sponsorMin.trim()) {
    const min = parseAmount(raw.sponsorMin);
    if (typeof min === "string") return fail("The least a sponsor gives should be a whole number of dollars, or left empty.");
    sponsorMin = min;
  }

  let booths: number | null = null;
  if (raw.booths.trim()) {
    booths = Number(raw.booths.trim());
    if (!Number.isInteger(booths) || booths < 1 || booths > 1000) {
      return fail("Booths should be a whole number, or left empty for no limit.");
    }
  }

  return ok({ slug, title, fee, capacity, shiftId, open: raw.open, sponsorsOpen: raw.sponsorsOpen, sponsorMin, booths });
}

const describe = (fields: RegistrationFields): { name: string; value: string }[] => [
  { name: "Name", value: fields.slug },
  { name: "Entry fee", value: formatMoney(fields.fee) },
  { name: "Places", value: fields.capacity === null ? "No limit" : String(fields.capacity) },
  { name: "Open", value: fields.open ? "Yes" : "No" },
  {
    name: "Sponsors",
    value: fields.sponsorsOpen
      ? `Taken${fields.sponsorMin !== null ? `, from ${formatMoney(fields.sponsorMin)}` : ""}${fields.booths !== null ? `, ${fields.booths} booths` : ""}`
      : "Not taken",
  },
  ...(fields.shiftId ? [{ name: "Event", value: store.getShift(fields.shiftId)?.title ?? `#${fields.shiftId}` }] : []),
];

export function createRegistration(
  client: Client,
  actorId: string,
  guildId: string,
  fields: RegistrationFields,
): OpResult<Registration> {
  if (registrations.registrationBySlug(guildId, fields.slug)) {
    return fail(`There's already a registration called \`${fields.slug}\`. Pick another.`);
  }
  const made = registrations.createRegistration({ ...fields, guildId, createdBy: actorId });
  logAction(client, {
    guildId,
    actorId,
    action: "registration.created",
    summary: `Opened registration for ${made.title} at ${formatMoney(made.fee)} an entry`,
    level: "important",
    target: `Registration ${made.slug}`,
    details: describe(fields),
  });
  return ok(made, [
    `Made **${made.title}**, at ${formatMoney(made.fee)} an entry.`,
    `Put it on a page in the site editor with a **Registration form** section named \`${made.slug}\`.`,
    ...(isFleecaConfigured() ? [] : ["Fleeca isn't set up, so entries can't be paid online until it is: mark them paid by hand."]),
  ]);
}

export function updateRegistration(
  client: Client,
  actorId: string,
  registration: Registration,
  fields: RegistrationFields,
): OpResult<Registration> {
  const updated = registrations.updateRegistration(registration.id, fields)!;
  logAction(client, {
    guildId: registration.guildId,
    actorId,
    action: "registration.updated",
    summary: `Changed registration for ${updated.title}`,
    level: "minor",
    target: `Registration ${updated.slug}`,
    details: describe(fields),
  });
  return ok(updated, [
    `Saved **${updated.title}**.`,
    ...(fields.slug !== registration.slug
      ? [`Its name is now \`${fields.slug}\`: change any Registration form section that names \`${registration.slug}\` to match.`]
      : []),
    ...(fields.fee !== registration.fee ? ["The new fee is for entries from now on. Links already made keep the old one."] : []),
  ]);
}

export function removeRegistration(client: Client, actorId: string, registration: Registration): OpResult<Registration> {
  registrations.removeRegistration(registration.id);
  logAction(client, {
    guildId: registration.guildId,
    actorId,
    action: "registration.removed",
    summary: `Took registration for ${registration.title} off the list`,
    level: "important",
    target: `Registration ${registration.slug}`,
    danger: true,
  });
  return ok(registration, [
    `Took **${registration.title}** off the list. Its entries and payments are kept, and a link paid late still counts.`,
  ]);
}

// --- Entering -------------------------------------------------------------------

/** Who's entering, as the website knows them. */
export interface Entrant {
  gtawId: number;
  characterId: number;
  name: string;
  /** The Discord account their GTA:World account is linked to, if any. */
  userId: string | null;
}

/** Whether as many have paid as there are places. */
export function isFull(registration: Registration): boolean {
  return registration.capacity !== null && registrations.countsFor(registration.id).paid >= registration.capacity;
}

/** Why a registration isn't taking entries just now, or null if it is. */
export function closedReason(registration: Registration): string | null {
  if (!registration.open) return `Entries for ${registration.title} are closed.`;
  const event = registration.shiftId ? store.getShift(registration.shiftId) : null;
  // Closed once the public arrive, not when the workers do to set up.
  if (event && (event.state !== "scheduled" || publicStart(event) <= Date.now())) {
    return `Entries for ${registration.title} are closed: it's ${event.state === "cancelled" ? "been cancelled" : "already started"}.`;
  }
  if (isFull(registration)) return `${registration.title} is full: all ${registration.capacity} places are taken.`;
  return null;
}

/** Off to the bank, or saved and why not yet: they can try again from the page. */
export type EnterOutcome = LinkOutcome;

/** A character entering: saved, and sent to pay. */
export async function enter(
  client: Client,
  guildId: string,
  slug: string,
  who: Entrant,
  input: { phone: string; notes: string },
): Promise<OpResult<EnterOutcome>> {
  const registration = registrations.registrationBySlug(guildId, slug);
  if (!registration) return fail("There's nothing by that name to enter.");

  const before = registrations.entryFor(registration.id, who.characterId);
  if (before?.status === "paid") return fail(`${who.name} is already entered: entry #${before.number}.`);
  // Somebody already waiting to pay is let through to pay, closed or not:
  // they entered while it was open.
  if (before?.status !== "unpaid") {
    const closed = closedReason(registration);
    if (closed) return fail(closed);
  }

  const phone = input.phone.trim().replace(/\s+/g, " ");
  const notes = input.notes.trim();
  if (phone.length > PHONE_MAX) return fail(`Keep the phone number under ${PHONE_MAX} characters.`);
  if (notes.length > NOTES_MAX) return fail(`Keep anything else under ${NOTES_MAX} characters.`);

  const entry = registrations.upsertEntry({
    registrationId: registration.id,
    guildId,
    gtawId: who.gtawId,
    characterId: who.characterId,
    name: who.name,
    userId: who.userId,
    phone: phone || null,
    notes: notes || null,
  });
  if (!before || before.status === "cancelled") {
    logAction(client, {
      guildId,
      actorId: who.userId ?? client.user?.id ?? "website",
      action: "registration.entered",
      summary: `${who.name} entered ${registration.title}`,
      level: "minor",
      target: `Registration ${registration.slug}`,
      targetUserId: who.userId,
    });
  }
  return ok(await payLink(registration, entry), []);
}

/** Somebody waiting to pay, sent to the bank again. */
export async function pay(guildId: string, slug: string, characterId: number): Promise<OpResult<EnterOutcome>> {
  const registration = registrations.registrationBySlug(guildId, slug);
  if (!registration) return fail("There's nothing by that name to pay for.");
  const entry = registrations.entryFor(registration.id, characterId);
  if (!entry || entry.status === "cancelled") return fail("You haven't entered, so there's nothing to pay.");
  if (entry.status === "paid") return fail(`You've already paid: entry #${entry.number}.`);
  return ok(await payLink(registration, entry), []);
}

/**
 * A Fleeca link for this entry alone. Every one is kept, so whichever they
 * pay settles the entry.
 */
async function payLink(registration: Registration, entry: RegistrationEntry): Promise<EnterOutcome> {
  // Places go to whoever pays first, so somebody who entered while there was
  // room isn't sent to pay for one that's since gone.
  if (isFull(registration)) {
    return {
      kind: "later",
      why: `${registration.title} filled up before you paid: all ${registration.capacity} places are taken. You haven't been charged.`,
    };
  }
  const organisation = store.getConfig(registration.guildId).organisationName;
  return linkToPay({
    amount: registration.fee,
    description: `${registration.title} entry: ${entry.name} — ${organisation}`,
    latest: registrations.latestPayment(entry.id),
    keep: (made) =>
      registrations.addPayment({ ...made, entryId: entry.id, guildId: registration.guildId, amount: registration.fee }),
    what: `entry ${entry.id}`,
  });
}

/** Them taking it back, before paying. */
export function withdraw(client: Client, guildId: string, slug: string, who: Entrant): OpResult<RegistrationEntry> {
  const registration = registrations.registrationBySlug(guildId, slug);
  const entry = registration ? registrations.entryFor(registration.id, who.characterId) : null;
  if (!registration || !entry || entry.status === "cancelled") return fail("You haven't entered, so there's nothing to cancel.");
  if (entry.status === "paid") {
    return fail("You've already paid, so it can't be cancelled here. Get in touch with us if you can't make it.");
  }
  const cancelled = registrations.cancelEntry(entry.id, null)!;
  logAction(client, {
    guildId,
    actorId: who.userId ?? client.user?.id ?? "website",
    action: "registration.withdrawn",
    summary: `${who.name} cancelled their entry for ${registration.title} before paying`,
    level: "minor",
    target: `Registration ${registration.slug}`,
    targetUserId: who.userId,
  });
  return ok(cancelled, [`Cancelled ${who.name}'s entry for ${registration.title}.`]);
}

// --- Staff ------------------------------------------------------------------------

/** Paid in person: cash, or a transfer that didn't go through the entry's link. */
export function markPaidByHand(client: Client, actorId: string, entry: RegistrationEntry): OpResult<RegistrationEntry> {
  const registration = registrations.getRegistration(entry.registrationId)!;
  if (entry.status === "paid") return fail(`${entry.name} has already paid: entry #${entry.number}.`);
  const paid = registrations.markEntryPaid(entry.id, {
    at: Date.now(),
    amount: registration.fee,
    how: "hand",
    payerName: null,
    markedBy: actorId,
  })!;
  logAction(client, {
    guildId: entry.guildId,
    actorId,
    action: "registration.paid",
    summary: `Marked ${entry.name}'s entry for ${registration.title} paid by hand (${formatMoney(registration.fee)})`,
    level: "minor",
    target: `Registration ${registration.slug}`,
    targetUserId: entry.userId,
  });
  return ok(paid, [`Marked **${entry.name}** paid by hand: entry #${paid.number}.`]);
}

export function cancelByStaff(client: Client, actorId: string, entry: RegistrationEntry): OpResult<RegistrationEntry> {
  const registration = registrations.getRegistration(entry.registrationId)!;
  if (entry.status === "cancelled") return fail(`${entry.name}'s entry is already cancelled.`);
  const cancelled = registrations.cancelEntry(entry.id, actorId)!;
  logAction(client, {
    guildId: entry.guildId,
    actorId,
    action: "registration.cancelled",
    summary: `Cancelled ${entry.name}'s entry for ${registration.title}${entry.status === "paid" ? ", which was paid" : ""}`,
    level: entry.status === "paid" ? "important" : "minor",
    target: `Registration ${registration.slug}`,
    targetUserId: entry.userId,
  });
  return ok(cancelled, [
    `Cancelled **${entry.name}**'s entry.`,
    ...(entry.status === "paid" && entry.paidAmount
      ? [`They paid ${formatMoney(entry.paidAmount)}: refund it by hand if it's owed.`]
      : []),
  ]);
}

// --- Settling -----------------------------------------------------------------------

/**
 * Marks entries paid from what Fleeca reports, and says which payments are
 * entries, so the donation watcher leaves them out: an entry fee is a sale,
 * not a gift. A second payment for an entry already paid is still recorded,
 * and said loudly, since somebody is owed a refund.
 */
export function settleRegistrationPayments(client: Client, payments: FleecaPayment[]): Set<string> {
  const { ours, paid: newly } = newlyPaid(payments, registrations.entryPaymentsWithIds, (made, paidAt, payment) =>
    registrations.markPaymentPaid(made.paymentId, paidAt, payment.amount),
  );
  for (const { made, payment, paidAt } of newly) {
    const entry = registrations.getEntry(made.entryId);
    const registration = entry ? registrations.getRegistration(entry.registrationId) : null;
    if (!entry || !registration) continue;

    if (entry.status === "paid") {
      logAction(client, {
        guildId: made.guildId,
        actorId: client.user?.id ?? "fleeca",
        action: "registration.paid-twice",
        summary: `${entry.name} paid twice for ${registration.title}: ${formatMoney(payment.amount)} more, to refund`,
        level: "important",
        target: `Registration ${registration.slug}`,
        targetUserId: entry.userId,
      });
      continue;
    }

    // A link handed out while there was room can still be paid after the
    // last place went. The money's taken, so it's an entry, said loudly.
    const over = isFull(registration);
    const paid = registrations.markEntryPaid(entry.id, {
      at: paidAt,
      amount: payment.amount,
      how: "fleeca",
      payerName: payment.payerName,
      markedBy: null,
    })!;
    logAction(client, {
      guildId: made.guildId,
      actorId: client.user?.id ?? "fleeca",
      action: over ? "registration.paid-over" : "registration.paid",
      summary: `${entry.name} paid ${formatMoney(payment.amount)} for ${registration.title}: entry #${paid.number}${
        entry.status === "cancelled" ? " (had cancelled, so brought back)" : ""
      }${over ? `, over its ${registration.capacity} places: make room, or refund them` : ""}`,
      level: over ? "important" : "minor",
      target: `Registration ${registration.slug}`,
      targetUserId: entry.userId,
    });
  }
  return new Set(ours.keys());
}
