import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as registrations from "../db/registrationStore.js";
import { JUDGING, JUDGING_META, type Judging, type Registration, type RegistrationEntry, type RegistrationFields } from "../db/registrationStore.js";
import { logAction } from "../audit.js";
import { isFleecaConfigured, type FleecaPayment } from "../fleeca.js";
import { parseAmount } from "../bankBudget.js";
import { linkToPay, newlyPaid, type LinkOutcome } from "./fleecaLinks.js";
import { formatMoney } from "../treasury.js";
import { fail, ok, type OpResult } from "./types.js";
import { publicStart } from "../types.js";
import * as registrationForms from "../db/registrationFormStore.js";
import { readAnswers } from "../registrationQuestions.js";
import { oweRefund } from "./refunds.js";
import type { QuestionFields } from "../db/registrationFormStore.js";

/**
 * Paid sign-ups on the website, like a market event or a workshop.
 *
 * Somebody signed in with GTA:World enters as one of their characters, and is
 * sent straight to a Fleeca link made for their entry and nobody else's. The
 * donation sweep reads the bank every minute; when it reports that link paid,
 * the entry is paid and given its number. Nobody's word is taken for it: an
 * entry is paid because the bank says its own link was, or because a member
 * of staff marked it so after taking the money in person.
 */

const TITLE_MAX = 100;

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
    maxEntries: string;
    judging: string;
    /** Already read as UTC ms by the form: null for empty, NaN for unreadable. */
    voteOpensAt: number | null;
    voteClosesAt: number | null;
    voteFee: string;
    approveEntries?: boolean;
    announce?: boolean;
  },
  except?: Registration,
): OpResult<RegistrationFields> {
  const title = raw.title.trim().replace(/\s+/g, " ");
  if (!title) return fail("Give it a title, like `Harvest Fair`.");
  if (title.length > TITLE_MAX) return fail(`Keep the title under ${TITLE_MAX} characters.`);

  const slug = raw.slug.trim().toLowerCase();
  if (!slug) return fail("Give it a short name, like `harvest-fair`: it's how a page's Registration form section finds it.");
  if (slug.length > SLUG_MAX || !SLUG_PATTERN.test(slug)) {
    return fail(`A short name can only have lowercase letters, numbers and hyphens, like \`harvest-fair\` or \`summer-workshop\`, up to ${SLUG_MAX} characters.`);
  }
  const taken = registrations.registrationBySlug(guildId, slug);
  if (taken && taken.id !== except?.id) return fail(`There's already a registration called \`${slug}\`. Pick another.`);

  // Nothing, or 0, is free: no bank, and an entry counts as soon as it's sent.
  const feeTyped = raw.fee.trim().replace(/^\$/, "").replace(/[, ]/g, "");
  const fee = feeTyped === "" || /^0+$/.test(feeTyped) ? 0 : parseAmount(raw.fee);
  if (typeof fee === "string") return fail("The entry fee should be a whole number of dollars, like 1000, or 0 for free.");
  // A registration already taking money can't quietly turn free, or free turn paid, with entries in.
  if (except && (except.fee === 0) !== (fee === 0) && registrations.countsFor(except.id).paid + registrations.countsFor(except.id).unpaid > 0) {
    return fail(except.fee === 0 ? "People have already entered for free, so it can't start charging now." : "People have already entered and paid, so it can't become free now.");
  }

  const maxEntries = raw.maxEntries.trim() ? Number(raw.maxEntries.trim()) : 1;
  if (!Number.isInteger(maxEntries) || maxEntries < 1 || maxEntries > 10) {
    return fail("Entries per person should be a whole number from 1 to 10.");
  }

  const judging = (JUDGING as readonly string[]).includes(raw.judging) ? (raw.judging as Judging) : "none";

  // The vote: when it opens and closes, and what a vote costs. Only for a public vote.
  let voteOpensAt: number | null = null;
  let voteClosesAt: number | null = null;
  let voteFee = 0;
  if (judging === "vote") {
    // The form shows times to the minute, so one in the same minute as before is the same time.
    const same = (typed: number | null, was: number | null) =>
      typed !== null && was !== null && !Number.isNaN(typed) && Math.floor(typed / 60_000) === Math.floor(was / 60_000) ? was : typed;
    voteOpensAt = same(raw.voteOpensAt, except?.voteOpensAt ?? null);
    voteClosesAt = same(raw.voteClosesAt, except?.voteClosesAt ?? null);
    if (Number.isNaN(voteOpensAt) || Number.isNaN(voteClosesAt)) return fail("The voting dates and times couldn't be read.");
    if (voteOpensAt !== null && voteClosesAt !== null && voteClosesAt <= voteOpensAt) return fail("Voting has to close after it opens.");
    const closesChanged = voteClosesAt !== (except?.voteClosesAt ?? null);
    if (closesChanged && voteClosesAt !== null && voteClosesAt <= Date.now()) return fail("The time voting closes has already passed.");
    const feeTyped = raw.voteFee.trim().replace(/^\$/, "").replace(/[, ]/g, "");
    const fee = feeTyped === "" || /^0+$/.test(feeTyped) ? 0 : parseAmount(raw.voteFee);
    if (typeof fee === "string") return fail("The vote fee should be a whole number of dollars, like 100, or 0 for one free vote each.");
    voteFee = fee;
  }
  if (except) {
    const voteChanged =
      judging !== except.judging || voteOpensAt !== except.voteOpensAt || voteClosesAt !== except.voteClosesAt || voteFee !== except.voteFee;
    if (voteChanged && except.resultsAt !== null) return fail("The results are out, so the vote can't change. Take the results down first.");
    // Free votes are one each; paid ones are as many as you like. Votes cast one way can't become the other.
    const cast = registrationForms.totalVotes(except.id) + registrationForms.voteBuysFor(except.id).length;
    if ((voteFee === 0) !== (except.voteFee === 0) && cast > 0) {
      return fail(except.voteFee === 0 ? "People have already voted for free, so votes can't start costing money now." : "People have already bought votes, so voting can't become free now.");
    }
  }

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

  return ok({
    slug,
    title,
    fee,
    capacity,
    shiftId,
    open: raw.open,
    sponsorsOpen: raw.sponsorsOpen,
    sponsorMin,
    booths,
    maxEntries,
    judging,
    voteOpensAt,
    voteClosesAt,
    voteFee,
    approveEntries: raw.approveEntries === true,
    announce: raw.announce === true && judging !== "none",
  });
}

const describe = (fields: RegistrationFields): { name: string; value: string }[] => [
  { name: "Name", value: fields.slug },
  { name: "Entry fee", value: fields.fee === 0 ? "Free" : formatMoney(fields.fee) },
  { name: "Entries each", value: String(fields.maxEntries) },
  { name: "Winners", value: JUDGING_META[fields.judging].label },
  { name: "Entries checked first", value: fields.approveEntries ? "Yes" : "No" },
  ...(fields.announce ? [{ name: "Announced in Discord", value: "Yes" }] : []),
  ...(fields.judging === "vote"
    ? [
        { name: "A vote", value: fields.voteFee === 0 ? "Free, one each" : `${formatMoney(fields.voteFee)} each, as many as you like` },
        {
          name: "Voting",
          value:
            fields.voteOpensAt === null
              ? "Opened by hand"
              : `<t:${Math.floor(fields.voteOpensAt / 1000)}:f>${fields.voteClosesAt ? ` to <t:${Math.floor(fields.voteClosesAt / 1000)}:f>` : ""}`,
        },
      ]
    : []),
  { name: "Places", value: fields.capacity === null ? "No limit" : String(fields.capacity) },
  { name: "Open", value: fields.open ? "Yes" : "No" },
  ...(fields.shiftId ? [{ name: "Event", value: store.getShift(fields.shiftId)?.title ?? `#${fields.shiftId}` }] : []),
];

export function createRegistration(
  client: Client,
  actorId: string,
  guildId: string,
  fields: RegistrationFields,
  questions: readonly QuestionFields[] = [],
): OpResult<Registration> {
  if (registrations.registrationBySlug(guildId, fields.slug)) {
    return fail(`There's already a registration called \`${fields.slug}\`. Pick another.`);
  }
  const made = registrations.createRegistration({ ...fields, guildId, createdBy: actorId });
  for (const question of questions) registrationForms.addQuestion(made.id, question);
  const price = made.fee === 0 ? "free to enter" : `at ${formatMoney(made.fee)} an entry`;
  logAction(client, {
    guildId,
    actorId,
    action: "registration.created",
    summary: `Opened registration for ${made.title}, ${price}`,
    level: "important",
    target: `Registration ${made.slug}`,
    details: describe(fields),
  });
  return ok(made, [
    `Made **${made.title}**, ${price}.`,
    questions.length ? `It asks ${questions.length} question${questions.length === 1 ? "" : "s"}: change them below.` : "Add the questions its form should ask below.",
    `Put it on a page in the site editor with a **Registration form** section named \`${made.slug}\`.`,
    ...(isFleecaConfigured() || made.fee === 0 ? [] : ["Fleeca isn't set up, so entries can't be paid online until it is: mark them paid by hand."]),
  ]);
}

export function updateRegistration(
  client: Client,
  actorId: string,
  registration: Registration,
  fields: RegistrationFields,
): OpResult<Registration> {
  const updated = registrations.updateRegistration(registration.id, fields)!;
  // No longer checked first: whatever was waiting is shown.
  const released = !fields.approveEntries ? registrations.waitingApproval(registration.id) : [];
  for (const entry of released) registrations.setEntryApproval(entry.id, actorId);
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
    ...(released.length ? [`Entries aren't checked first any more, so the ${released.length} waiting ${released.length === 1 ? "is" : "are"} shown now.`] : []),
    ...(fields.fee !== registration.fee && fields.fee > 0 && registration.fee > 0
      ? ["The new fee is for entries from now on. Links already made keep the old one."]
      : []),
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
  // Once voting has started, the field is set.
  if (registration.judging === "vote" && registration.voteOpensAt !== null && registration.voteOpensAt <= Date.now()) {
    return `Entries for ${registration.title} are closed: voting has started.`;
  }
  if (registration.resultsAt !== null) return `Entries for ${registration.title} are closed: the results are out.`;
  if (isFull(registration)) return `${registration.title} is full: all ${registration.capacity} places are taken.`;
  return null;
}

/** Off to the bank, saved and why not yet, or in at once because it's free. */
export type EnterOutcome = LinkOutcome | { kind: "in"; number: number };

type FormBody = Parameters<typeof readAnswers>[1];

/** An entry's picture questions that already have a picture, so editing needn't send it again. */
function imagesHeld(entryId: number): Set<number> {
  const held = registrationForms.imageIdsForRegistration(registrations.getEntry(entryId)!.registrationId).get(entryId);
  return new Set(held ? held.keys() : []);
}

/** Answers and pictures saved against an entry. */
function keepAnswers(entryId: number, read: { answers: Map<number, string | null>; images: Map<number, { contentType: string; data: Buffer }> }) {
  registrationForms.saveAnswers(entryId, read.answers);
  for (const [questionId, image] of read.images) registrationForms.putImage(entryId, questionId, image.contentType, image.data);
}

/** A character entering: saved, and sent to pay, or in at once when it's free. */
export async function enter(
  client: Client,
  guildId: string,
  slug: string,
  who: Entrant,
  body: FormBody,
): Promise<OpResult<EnterOutcome>> {
  const registration = registrations.registrationBySlug(guildId, slug);
  if (!registration) return fail("There's nothing by that name to enter.");
  const closed = closedReason(registration);
  if (closed) return fail(closed);

  const held = registrations.liveEntryCount(registration.id, who.characterId);
  if (held >= registration.maxEntries) {
    return fail(
      registration.maxEntries === 1
        ? `${who.name} has already entered ${registration.title}.`
        : `${who.name} has sent ${held} entries, the most ${registration.title} takes from one person.`,
    );
  }

  const read = await readAnswers(registrationForms.questionsFor(registration.id), body);
  if (!read.ok) return read;

  const entry = registrations.addEntry({
    registrationId: registration.id,
    guildId,
    gtawId: who.gtawId,
    characterId: who.characterId,
    name: who.name,
    userId: who.userId,
    needsApproval: registration.approveEntries,
  });
  keepAnswers(entry.id, read.value);

  const free = registration.fee === 0;
  const paid = free
    ? registrations.markEntryPaid(entry.id, { at: Date.now(), amount: 0, how: "free", payerName: null, markedBy: null })!
    : null;
  logAction(client, {
    guildId,
    actorId: who.userId ?? client.user?.id ?? "website",
    action: "registration.entered",
    summary: `${who.name} entered ${registration.title}${paid ? `: entry #${paid.number}` : ""}`,
    level: "minor",
    target: `Registration ${registration.slug}`,
    targetUserId: who.userId,
  });
  if (paid) {
    return ok({ kind: "in", number: paid.number! }, [
      `${who.name} is in: entry #${paid.number}.`,
      ...(registration.approveEntries ? ["It shows on the website once staff have checked it."] : []),
    ]);
  }
  return ok(await payLink(registration, entry), []);
}

/** One of this character's entries in a registration, or why not. */
function ownEntry(guildId: string, slug: string, characterId: number, entryId: number | null): OpResult<{ registration: Registration; entry: RegistrationEntry }> {
  const registration = registrations.registrationBySlug(guildId, slug);
  if (!registration) return fail("There's nothing by that name.");
  const mine = registrations.entriesFor(registration.id, characterId);
  // With no id (a page opened before entries had their own buttons), the one waiting to pay.
  const entry = entryId === null ? mine.find((e) => e.status === "unpaid") : mine.find((e) => e.id === entryId);
  if (!entry || entry.status === "cancelled") return fail("You haven't got that entry, so there's nothing to do.");
  return ok({ registration, entry });
}

/** Somebody waiting to pay, sent to the bank again. */
export async function pay(guildId: string, slug: string, characterId: number, entryId: number | null = null): Promise<OpResult<EnterOutcome>> {
  const found = ownEntry(guildId, slug, characterId, entryId);
  if (!found.ok) return found;
  const { registration, entry } = found.value;
  if (entry.status === "paid") return fail(`That entry is already in: #${entry.number}.`);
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

/** Them changing what they said, while entries are still open. */
export async function editEntry(
  client: Client,
  guildId: string,
  slug: string,
  who: Entrant,
  entryId: number,
  body: FormBody,
): Promise<OpResult<RegistrationEntry>> {
  const found = ownEntry(guildId, slug, who.characterId, entryId);
  if (!found.ok) return found;
  const { registration, entry } = found.value;
  // Full only stops new entries; somebody already in can still fix a typo.
  const closed = isFull(registration) ? null : closedReason(registration);
  if (closed) return fail(`${closed} Entries can't be changed now.`);
  const read = await readAnswers(registrationForms.questionsFor(registration.id), body, imagesHeld(entry.id));
  if (!read.ok) return read;
  keepAnswers(entry.id, read.value);
  registrations.touchEntry(entry.id);
  // Checked before it was shown: changed, it's checked again.
  const recheck = entry.needsApproval && entry.approvedAt !== null;
  if (recheck) registrations.setEntryApproval(entry.id, null);
  logAction(client, {
    guildId,
    actorId: who.userId ?? client.user?.id ?? "website",
    action: "registration.edited",
    summary: `${who.name} changed their entry${entry.number ? ` #${entry.number}` : ""} for ${registration.title}`,
    level: "minor",
    target: `Registration ${registration.slug}`,
    targetUserId: who.userId,
  });
  return ok(registrations.getEntry(entry.id)!, [
    `Saved your changes${entry.number ? ` to entry #${entry.number}` : ""}.`,
    ...(recheck ? ["Staff will check it again before it's shown."] : []),
  ]);
}

/** Them taking one back: before paying, or any time while a free one is still open. */
export function withdraw(client: Client, guildId: string, slug: string, who: Entrant, entryId: number | null = null): OpResult<RegistrationEntry> {
  const found = ownEntry(guildId, slug, who.characterId, entryId);
  if (!found.ok) return found;
  const { registration, entry } = found.value;
  if (entry.status === "paid" && entry.paidHow !== "free") {
    return fail("You've already paid, so it can't be cancelled here. Get in touch with us if you can't make it.");
  }
  if (entry.status === "paid" && (registration.resultsAt !== null || (registration.voteOpensAt ?? Infinity) <= Date.now())) {
    return fail("Judging has started, so entries can't be taken back now.");
  }
  const cancelled = registrations.cancelEntry(entry.id, null)!;
  registrationForms.clearVotesFor(entry.id);
  logAction(client, {
    guildId,
    actorId: who.userId ?? client.user?.id ?? "website",
    action: "registration.withdrawn",
    summary: `${who.name} took back their entry${entry.number ? ` #${entry.number}` : ""} for ${registration.title}`,
    level: "minor",
    target: `Registration ${registration.slug}`,
    targetUserId: who.userId,
  });
  return ok(cancelled, [`Cancelled ${who.name}'s entry${entry.number ? ` #${entry.number}` : ""} for ${registration.title}.`]);
}

// --- Staff ------------------------------------------------------------------------

/** Paid in person: cash, or a transfer that didn't go through the entry's link. */
export function markPaidByHand(client: Client, actorId: string, entry: RegistrationEntry): OpResult<RegistrationEntry> {
  const registration = registrations.getRegistration(entry.registrationId)!;
  if (entry.status === "paid") return fail(`${entry.name} has already paid: entry #${entry.number}.`);
  if (registration.fee === 0) return fail("It's free to enter, so there's nothing to pay.");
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
  registrationForms.clearVotesFor(entry.id);
  // Paid, and not free: the money's owed back unless staff decide otherwise.
  if (entry.status === "paid" && entry.paidHow !== "free" && entry.paidAmount) {
    const payment = entry.paidHow === "fleeca" ? registrations.paidPaymentFor(entry.id) : null;
    oweRefund(client, {
      guildId: entry.guildId,
      kind: "entry",
      refId: entry.id,
      cause: "cancelled",
      paymentId: payment?.paymentId ?? null,
      amount: entry.paidAmount,
      payerName: entry.payerName ?? entry.name,
      payerRouting: null,
      userId: entry.userId,
      reason: `${entry.name}'s entry to ${registration.title} was cancelled after they paid${entry.paidHow === "hand" ? " in person" : ""}`,
    });
  }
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
      ? [`They paid ${formatMoney(entry.paidAmount)}. It's on Treasury → Refunds, to send back or keep.`]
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
      oweRefund(client, {
        guildId: made.guildId,
        kind: "entry",
        refId: entry.id,
        cause: "paid-twice",
        paymentId: payment.paymentId,
        amount: payment.amount,
        payerName: payment.payerName ?? entry.name,
        payerRouting: payment.payerRouting,
        userId: entry.userId,
        reason: `${entry.name} paid twice for ${registration.title}`,
      });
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
    if (over) {
      oweRefund(client, {
        guildId: made.guildId,
        kind: "entry",
        refId: entry.id,
        cause: "over",
        paymentId: payment.paymentId,
        amount: payment.amount,
        payerName: payment.payerName ?? entry.name,
        payerRouting: payment.payerRouting,
        userId: entry.userId,
        reason: `${entry.name} paid for ${registration.title} after its ${registration.capacity} places were taken: refund, or keep them in and make room`,
      });
    }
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
