import { EmbedBuilder, type Client } from "discord.js";
import * as store from "../db/store.js";
import * as registrations from "../db/registrationStore.js";
import * as sponsors from "../db/sponsorStore.js";
import type { Registration } from "../db/registrationStore.js";
import { SPONSOR_STATUS_META, type Sponsor } from "../db/sponsorStore.js";
import { logAction } from "../audit.js";
import { env } from "../config.js";
import { labelled } from "../cannedReplies.js";
import type { FleecaPayment } from "../fleeca.js";
import { parseAmount } from "../donationPanel.js";
import { linkToPay, newlyPaid, type LinkOutcome } from "./fleecaLinks.js";
import { formatMoney } from "../treasury.js";
import type { Entrant } from "./registrations.js";
import { fail, ok, type OpResult } from "./types.js";
import { publicStart } from "../types.js";

/**
 * Sponsors for a registration, like the 5K: a business gives money and gets a
 * booth at the event.
 *
 * They ask on the website, signed in as the character who speaks for the
 * business: what it's called, what it'll give, and what it'd do at its booth.
 * Staff approve or decline on the dashboard, with a note they're shown. An
 * approved one pays through a Fleeca link made for it alone, and is a sponsor
 * once the bank says that link was paid. What a sponsor gives is a gift, so
 * it's recorded with the donations like any other.
 */

const BUSINESS_MAX = 100;
const PHONE_MAX = 30;
const BOOTH_MAX = 500;
const NOTES_MAX = 500;

/** Booths taken: by sponsors who've paid, and held for those approved to pay. */
export function boothsTaken(registration: Registration): number {
  const counts = sponsors.sponsorCounts(registration.id);
  return counts.paid + counts.approved;
}

/** Why a registration isn't taking sponsors just now, or null if it is. */
export function sponsorsClosedReason(registration: Registration): string | null {
  if (registration.removedAt !== null || !registration.sponsorsOpen) {
    return `We aren't taking sponsors for ${registration.title} at the moment.`;
  }
  const event = registration.shiftId ? store.getShift(registration.shiftId) : null;
  if (event && (event.state !== "scheduled" || publicStart(event) <= Date.now())) {
    return `We aren't taking sponsors for ${registration.title} any more.`;
  }
  if (registration.booths !== null && boothsTaken(registration) >= registration.booths) {
    return `Every booth at ${registration.title} is taken.`;
  }
  return null;
}

/** A business asking to sponsor. */
export function apply(
  client: Client,
  guildId: string,
  slug: string,
  who: Entrant,
  input: { business: string; phone: string; amount: string; booth: string; notes: string },
): OpResult<Sponsor> {
  const registration = registrations.registrationBySlug(guildId, slug);
  if (!registration) return fail("There's nothing by that name to sponsor.");

  const before = sponsors.sponsorFor(registration.id, who.characterId);
  if (before && (before.status === "pending" || before.status === "approved" || before.status === "paid")) {
    return fail(`You've already asked, for ${before.business}: it's ${SPONSOR_STATUS_META[before.status].label.toLowerCase()}.`);
  }
  const closed = sponsorsClosedReason(registration);
  if (closed) return fail(closed);

  const business = input.business.trim().replace(/\s+/g, " ");
  if (!business) return fail("Say which business is sponsoring.");
  if (business.length > BUSINESS_MAX) return fail(`Keep the business's name under ${BUSINESS_MAX} characters.`);
  const amount = parseAmount(input.amount);
  if (typeof amount === "string") return fail("Say how much you'd give, as a whole number of dollars, like 10000.");
  if (registration.sponsorMin !== null && amount < registration.sponsorMin) {
    return fail(`Sponsors give at least ${formatMoney(registration.sponsorMin)}.`);
  }
  const phone = input.phone.trim().replace(/\s+/g, " ");
  const booth = input.booth.trim();
  const notes = input.notes.trim();
  if (phone.length > PHONE_MAX) return fail(`Keep the phone number under ${PHONE_MAX} characters.`);
  if (booth.length > BOOTH_MAX) return fail(`Keep what you'd do at the booth under ${BOOTH_MAX} characters.`);
  if (notes.length > NOTES_MAX) return fail(`Keep anything else under ${NOTES_MAX} characters.`);

  const sponsor = sponsors.upsertSponsor({
    registrationId: registration.id,
    guildId,
    gtawId: who.gtawId,
    characterId: who.characterId,
    contactName: who.name,
    userId: who.userId,
    business,
    phone: phone || null,
    amount,
    booth: booth || null,
    notes: notes || null,
  });
  logAction(client, {
    guildId,
    actorId: who.userId ?? client.user?.id ?? "website",
    action: "sponsor.applied",
    summary: `${business} asked to sponsor ${registration.title} with ${formatMoney(amount)}, through ${who.name}`,
    level: "important",
    target: `Registration ${registration.slug}`,
    targetUserId: who.userId,
    details: [
      { name: "Business", value: business },
      { name: "Offering", value: formatMoney(amount) },
      ...(booth ? [{ name: "At the booth", value: booth.slice(0, 1024) }] : []),
      ...(env.web ? [{ name: "Answer it", value: `${env.web.publicUrl}/registrations/${registration.id}#sponsors` }] : []),
    ],
  });
  return ok(sponsor, [`Thank you! We've got ${business}'s application to sponsor ${registration.title}, and we'll be in touch.`]);
}

/** Off to the bank, or why not just now. */
export type PayOutcome = LinkOutcome;

/** An approved sponsor, sent to the bank. */
export async function pay(guildId: string, slug: string, characterId: number): Promise<OpResult<PayOutcome>> {
  const registration = registrations.registrationBySlug(guildId, slug);
  const sponsor = registration ? sponsors.sponsorFor(registration.id, characterId) : null;
  if (!registration || !sponsor) return fail("You haven't asked to sponsor this, so there's nothing to pay.");
  if (sponsor.status === "paid") return fail(`${sponsor.business} has already paid. Thank you!`);
  if (sponsor.status !== "approved") return fail("It hasn't been approved yet, so there's nothing to pay.");

  const organisation = store.getConfig(guildId).organisationName;
  const outcome = await linkToPay({
    amount: sponsor.amount,
    description: `${registration.title} sponsorship: ${sponsor.business} — ${organisation}`,
    latest: sponsors.latestSponsorPayment(sponsor.id),
    keep: (made) => sponsors.addSponsorPayment({ ...made, sponsorId: sponsor.id, guildId, amount: sponsor.amount }),
    what: `sponsor ${sponsor.id}`,
  });
  return ok(outcome, []);
}

/** Them taking it back, before paying. */
export function withdraw(client: Client, guildId: string, slug: string, who: Entrant): OpResult<Sponsor> {
  const registration = registrations.registrationBySlug(guildId, slug);
  const sponsor = registration ? sponsors.sponsorFor(registration.id, who.characterId) : null;
  if (!registration || !sponsor || (sponsor.status !== "pending" && sponsor.status !== "approved")) {
    return fail(sponsor?.status === "paid" ? "You've already paid, so get in touch with us instead." : "There's nothing to withdraw.");
  }
  const withdrawn = sponsors.setSponsorStatus(sponsor.id, { status: "withdrawn" })!;
  logAction(client, {
    guildId,
    actorId: who.userId ?? client.user?.id ?? "website",
    action: "sponsor.withdrawn",
    summary: `${sponsor.business} withdrew from sponsoring ${registration.title}`,
    level: "minor",
    target: `Registration ${registration.slug}`,
    targetUserId: who.userId,
  });
  return ok(withdrawn, [`Withdrawn. ${sponsor.business} won't be asked to pay.`]);
}

// --- Staff ----------------------------------------------------------------------------

/** Approve or decline, with a note they're shown. A booth is held for an approved one until it pays. */
export async function decide(
  client: Client,
  actorId: string,
  sponsor: Sponsor,
  input: { approve: boolean; note: string },
): Promise<OpResult<Sponsor>> {
  const registration = registrations.getRegistration(sponsor.registrationId)!;
  if (sponsor.status === "paid") return fail(`${sponsor.business} has already paid, so it's settled.`);
  if (sponsor.status === "withdrawn") return fail(`${sponsor.business} withdrew it.`);
  const note = input.note.trim().slice(0, 1000) || null;
  if (input.approve && sponsor.status !== "approved" && registration.booths !== null && boothsTaken(registration) >= registration.booths) {
    return fail(`Every booth is taken (${registration.booths}). Raise the number of booths first, or decline one.`);
  }
  const status = input.approve ? "approved" : "declined";
  if (status === sponsor.status && note === sponsor.staffNote) return fail("Nothing there was any different.");

  let updated = sponsors.setSponsorStatus(sponsor.id, { status, staffNote: note, handledBy: actorId })!;
  // They'd already paid a link from before: approving them takes that money,
  // rather than asking for it twice.
  const already = input.approve ? sponsors.paidLinkWhileUnapproved(sponsor.id) : null;
  if (already) {
    updated = sponsors.markSponsorPaid(sponsor.id, {
      at: already.paidAt ?? Date.now(),
      amount: already.amount,
      how: "fleeca",
      payerName: null,
    })!;
  }
  logAction(client, {
    guildId: sponsor.guildId,
    actorId,
    action: input.approve ? "sponsor.approved" : "sponsor.declined",
    summary: `${input.approve ? "Approved" : "Declined"} ${sponsor.business} as a sponsor of ${registration.title}`,
    level: "important",
    target: `Registration ${registration.slug}`,
    targetUserId: sponsor.userId,
    ...(note ? { details: [{ name: "Note to them", value: note }] } : {}),
  });

  const told = await tellThem(client, updated, registration);
  return ok(updated, [
    already
      ? `Approved **${sponsor.business}**, who'd already paid ${formatMoney(already.amount)}: they're a sponsor, and their booth is confirmed.`
      : input.approve
        ? `Approved **${sponsor.business}**. They pay ${formatMoney(sponsor.amount)} on the website to confirm their booth.`
        : `Declined **${sponsor.business}**.`,
    ...(!input.approve && sponsors.paidLinkWhileUnapproved(sponsor.id)
      ? ["They've paid an old link: refund it by hand, or approve them to take it."]
      : []),
    told ? "They've been told by DM, and on the website." : "They'll see it on the website.",
  ]);
}

/** Paid in person, or by a transfer that didn't go through their link. */
export async function markPaidByHand(client: Client, actorId: string, sponsor: Sponsor): Promise<OpResult<Sponsor>> {
  const registration = registrations.getRegistration(sponsor.registrationId)!;
  if (sponsor.status === "paid") return fail(`${sponsor.business} has already paid.`);
  if (sponsor.status !== "approved") return fail("Approve it first.");
  const paid = sponsors.markSponsorPaid(sponsor.id, {
    at: Date.now(),
    amount: sponsor.amount,
    how: "hand",
    payerName: null,
    handledBy: actorId,
  })!;
  logAction(client, {
    guildId: sponsor.guildId,
    actorId,
    action: "sponsor.paid",
    summary: `Marked ${sponsor.business}'s sponsorship of ${registration.title} paid by hand (${formatMoney(sponsor.amount)})`,
    level: "important",
    target: `Registration ${registration.slug}`,
    targetUserId: sponsor.userId,
  });
  await tellThem(client, paid, registration);
  return ok(paid, [
    `Marked **${sponsor.business}** paid by hand. Their booth is confirmed.`,
    "Money taken by hand isn't seen by the donation watcher: put it on the Budget or donations by hand if it should be counted.",
  ]);
}

async function tellThem(client: Client, sponsor: Sponsor, registration: Registration): Promise<boolean> {
  if (!sponsor.userId) return false;
  const meta = SPONSOR_STATUS_META[sponsor.status];
  const config = store.getConfig(sponsor.guildId);
  const lines = [`${sponsor.business}, for ${registration.title}: ${meta.theirNote}`];
  if (sponsor.status === "approved") lines.push(`It's ${formatMoney(sponsor.amount)}, paid on the website.`);
  if (sponsor.staffNote) lines.push("", labelled("**From us:**", sponsor.staffNote));
  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Sponsorship: ${meta.label}`)
    .setDescription(lines.join("\n").slice(0, 4000))
    .setColor(meta.colour)
    .setFooter({ text: config.organisationName });
  const user = await client.users.fetch(sponsor.userId).catch(() => null);
  if (!user) return false;
  return user
    .send({ embeds: [embed] })
    .then(() => true)
    .catch(() => false);
}

// --- Settling -----------------------------------------------------------------------------

/**
 * Marks sponsors paid from what Fleeca reports. Unlike an entry fee, what a
 * sponsor gives is a gift, so these aren't kept from the donation watcher: it
 * records them as donations too, against whoever paid.
 */
export async function settleSponsorPayments(client: Client, payments: FleecaPayment[]): Promise<void> {
  const { paid: newly } = newlyPaid(payments, sponsors.sponsorPaymentsWithIds, (made, paidAt, payment) =>
    sponsors.markSponsorPaymentPaid(made.paymentId, paidAt, payment.amount),
  );
  for (const { made, payment, paidAt } of newly) {
    const sponsor = sponsors.getSponsor(made.sponsorId);
    const registration = sponsor ? registrations.getRegistration(sponsor.registrationId) : null;
    if (!sponsor || !registration) continue;

    if (sponsor.status === "paid") {
      logAction(client, {
        guildId: made.guildId,
        actorId: client.user?.id ?? "fleeca",
        action: "sponsor.paid-twice",
        summary: `${sponsor.business} paid twice to sponsor ${registration.title}: ${formatMoney(payment.amount)} more, to refund`,
        level: "important",
        target: `Registration ${registration.slug}`,
        targetUserId: sponsor.userId,
      });
      continue;
    }

    // A link from when they were approved, paid after they were declined,
    // withdrew, or applied afresh: the money's in, but a booth is staff's to
    // give. Approving them takes it; otherwise it's refunded.
    if (sponsor.status !== "approved") {
      logAction(client, {
        guildId: made.guildId,
        actorId: client.user?.id ?? "fleeca",
        action: "sponsor.paid-unapproved",
        summary: `${sponsor.business} paid ${formatMoney(payment.amount)} to sponsor ${registration.title} while ${SPONSOR_STATUS_META[sponsor.status].label.toLowerCase()}: approve them to take it, or refund it`,
        level: "important",
        target: `Registration ${registration.slug}`,
        targetUserId: sponsor.userId,
      });
      continue;
    }

    const paid = sponsors.markSponsorPaid(sponsor.id, {
      at: paidAt,
      amount: payment.amount,
      how: "fleeca",
      payerName: payment.payerName,
    })!;
    logAction(client, {
      guildId: made.guildId,
      actorId: client.user?.id ?? "fleeca",
      action: "sponsor.paid",
      summary: `${sponsor.business} paid ${formatMoney(payment.amount)} to sponsor ${registration.title}`,
      level: "important",
      target: `Registration ${registration.slug}`,
      targetUserId: sponsor.userId,
    });
    await tellThem(client, paid, registration).catch(() => false);
  }
}
