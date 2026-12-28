import { EmbedBuilder, type Client } from "discord.js";
import * as store from "../db/store.js";
import * as registrations from "../db/registrationStore.js";
import * as forms from "../db/registrationFormStore.js";
import type { Registration, RegistrationEntry } from "../db/registrationStore.js";
import { logAction } from "../audit.js";
import { answerText } from "../registrationQuestions.js";
import { fail, ok, type OpResult } from "./types.js";
import { linkToPay, newlyPaid, type LinkOutcome } from "./fleecaLinks.js";
import type { FleecaPayment } from "../fleeca.js";
import { formatMoney } from "../treasury.js";
import { clearOwed, oweRefund } from "./refunds.js";
import { announceResultsInDiscord } from "./registrationAnnounce.js";

/**
 * Choosing winners: staff picking them, or the public voting on the website.
 *
 * Votes are one per GTA:World account, changeable until voting closes, and
 * nobody but staff sees a count until the results are out, so nobody simply
 * backs whoever's ahead. Staff can hide an entry (a name that won't do, say):
 * it drops out of the ballot and the results, and the votes already cast for
 * it are taken back so those voters can choose again.
 */

export const PLACES = [1, 2, 3] as const;
export const PLACE_LABEL: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd" };
export const PLACE_EMOJI: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

/** Where a registration's vote stands. */
export type VoteState = "off" | "not-yet" | "open" | "closed";

export function voteState(registration: Registration, now = Date.now()): VoteState {
  if (registration.judging !== "vote") return "off";
  if (registration.voteOpensAt === null || registration.voteOpensAt > now) return "not-yet";
  if (registration.voteClosesAt !== null && registration.voteClosesAt <= now) return "closed";
  return "open";
}

/** An entry that can be seen, voted for and win: in, and not hidden. */
export const standing = (entry: RegistrationEntry) =>
  entry.status === "paid" && entry.hiddenAt === null && (!entry.needsApproval || entry.approvedAt !== null);

/** Sent while entries are checked first, and not checked yet. */
export const waiting = (entry: RegistrationEntry) =>
  entry.status === "paid" && entry.hiddenAt === null && entry.needsApproval && entry.approvedAt === null;

/** The entries on the ballot, in entry order. */
export function ballot(registration: Registration): RegistrationEntry[] {
  return registrations.listEntries(registration.id).filter(standing).sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
}

function log(
  client: Client,
  actorId: string,
  registration: Registration,
  action: string,
  summary: string,
  level: "minor" | "important" = "minor",
  targetUserId: string | null = null,
): void {
  logAction(client, {
    guildId: registration.guildId,
    actorId,
    action: `registration.${action}`,
    summary,
    level,
    target: `Registration ${registration.slug}`,
    targetUserId,
  });
}

// --- Hiding ----------------------------------------------------------------------------

export function hideEntry(client: Client, actorId: string, entry: RegistrationEntry): OpResult<RegistrationEntry> {
  const registration = registrations.getRegistration(entry.registrationId)!;
  if (entry.hiddenAt !== null) return fail("That entry is already hidden.");
  if (registration.resultsAt !== null) return fail("The results are out. Take them down first, then hide it.");
  const hidden = registrations.setEntryHidden(entry.id, actorId)!;
  if (entry.place !== null) registrations.setEntryPlace(entry.id, null);
  const cleared = forms.clearVotesFor(entry.id);
  const bought = forms.paidVotesForEntry(entry.id);
  for (const buy of forms.paidVoteBuysForEntry(entry.id)) {
    const payment = forms.paidVotePayment(buy.id);
    oweRefund(client, {
      guildId: registration.guildId,
      kind: "votes",
      refId: buy.id,
      cause: "hidden",
      paymentId: payment?.paymentId ?? null,
      amount: buy.paidAmount ?? buy.amount,
      payerName: buy.payerName ?? buy.name,
      payerRouting: null,
      userId: buy.userId,
      reason: `${buy.name}'s ${buy.votes} vote${buy.votes === 1 ? "" : "s"} for #${entry.number} in ${registration.title}, which was hidden`,
    });
  }
  log(
    client,
    actorId,
    registration,
    "entry-hidden",
    `Hid ${entry.name}'s entry #${entry.number ?? entry.id} in ${registration.title}${bought.votes > 0 ? `, which had ${bought.votes} paid votes (${formatMoney(bought.amount)})` : ""}`,
    bought.votes > 0 ? "important" : "minor",
    entry.userId,
  );
  return ok(hidden, [
    `Hid entry #${entry.number ?? entry.id}: it's off the website, the ballot and the results.`,
    ...(cleared > 0 ? [`${cleared} vote${cleared === 1 ? "" : "s"} for it ${cleared === 1 ? "was" : "were"} taken back, so those voters can choose again.`] : []),
    ...(bought.votes > 0
      ? [`${bought.votes} paid vote${bought.votes === 1 ? " was" : "s were"} for it (${formatMoney(bought.amount)}). They no longer count, and they're on Treasury → Refunds, to send back or keep.`]
      : []),
  ]);
}

export function showEntry(client: Client, actorId: string, entry: RegistrationEntry): OpResult<RegistrationEntry> {
  const registration = registrations.getRegistration(entry.registrationId)!;
  if (entry.hiddenAt === null) return fail("That entry isn't hidden.");
  const shown = registrations.setEntryHidden(entry.id, null)!;
  // Its paid votes count again, so nothing's owed for them any more.
  clearOwed(client, "votes", forms.paidVoteBuysForEntry(entry.id).map((buy) => buy.id), "hidden", "the entry was shown again, so its votes count");
  log(client, actorId, registration, "entry-shown", `Showed ${entry.name}'s entry #${entry.number ?? entry.id} in ${registration.title} again`);
  return ok(shown, [`Entry #${entry.number ?? entry.id} is back.`]);
}

// --- Checking entries first -------------------------------------------------------------

export function approveEntry(client: Client, actorId: string, entry: RegistrationEntry): OpResult<RegistrationEntry> {
  const registration = registrations.getRegistration(entry.registrationId)!;
  if (!waiting(entry)) return fail(entry.approvedAt ? "That entry is already approved." : "That entry isn't waiting to be checked.");
  const approved = registrations.setEntryApproval(entry.id, actorId)!;
  log(client, actorId, registration, "entry-approved", `Approved ${entry.name}'s entry #${entry.number} in ${registration.title}`, "minor", entry.userId);
  return ok(approved, [`Approved entry #${entry.number}: it's on the website now.`]);
}

/** Every entry waiting to be checked, approved at once. */
export function approveAllWaiting(client: Client, actorId: string, registration: Registration): OpResult<number> {
  const list = registrations.waitingApproval(registration.id);
  if (list.length === 0) return fail("Nothing's waiting to be checked.");
  for (const entry of list) registrations.setEntryApproval(entry.id, actorId);
  log(client, actorId, registration, "entries-approved", `Approved ${list.length} entr${list.length === 1 ? "y" : "ies"} in ${registration.title}`);
  return ok(list.length, [`Approved ${list.length} entr${list.length === 1 ? "y" : "ies"}: ${list.length === 1 ? "it's" : "they're"} on the website now.`]);
}

// --- The vote --------------------------------------------------------------------------

/** A time typed on the dashboard, already read as UTC ms, or null for "not set". */
export function scheduleVoting(
  client: Client,
  actorId: string,
  registration: Registration,
  opensAt: number | null,
  closesAt: number | null,
): OpResult<Registration> {
  if (registration.judging !== "vote") return fail("Set how winners are chosen to Public vote first.");
  if (registration.resultsAt !== null) return fail("The results are out. Take them down before changing the vote.");
  if (opensAt !== null && closesAt !== null && closesAt <= opensAt) return fail("Voting has to close after it opens.");
  if (closesAt !== null && closesAt <= Date.now() && (opensAt === null || opensAt > Date.now())) {
    return fail("That closing time has already passed.");
  }
  const updated = registrations.setVoting(registration.id, opensAt, closesAt)!;
  log(client, actorId, registration, "voting-set", `Set voting for ${registration.title}`);
  const state = voteState(updated);
  return ok(updated, [
    state === "open"
      ? `Voting for **${registration.title}** is open${closesAt ? "" : " until you close it"}. Entries are closed.`
      : opensAt === null
        ? "Voting isn't scheduled."
        : "Voting is scheduled. Entries close when it opens.",
  ]);
}

export function openVotingNow(client: Client, actorId: string, registration: Registration): OpResult<Registration> {
  if (ballot(registration).length === 0) return fail("There's nothing to vote for yet: nobody has entered.");
  const closes = registration.voteClosesAt !== null && registration.voteClosesAt > Date.now() ? registration.voteClosesAt : null;
  return scheduleVoting(client, actorId, registration, Date.now(), closes);
}

export function closeVotingNow(client: Client, actorId: string, registration: Registration): OpResult<Registration> {
  if (voteState(registration) !== "open") return fail("Voting isn't open.");
  const updated = registrations.setVoting(registration.id, registration.voteOpensAt, Date.now())!;
  log(client, actorId, registration, "voting-closed", `Closed voting for ${registration.title}: ${totalVotesCast(registration)} votes`);
  return ok(updated, [`Closed voting. Check the count, then **Announce results**.`]);
}

export interface Voter {
  gtawId: number;
  characterId: number;
  name: string;
}

export function castVote(guildId: string, slug: string, voter: Voter, entryId: number): OpResult<RegistrationEntry> {
  const registration = registrations.registrationBySlug(guildId, slug);
  if (!registration) return fail("There's nothing by that name to vote in.");
  const state = voteState(registration);
  if (state !== "open") return fail(state === "closed" ? "Voting has closed." : "Voting isn't open.");
  if (registration.voteFee > 0) return fail(`Votes here are ${formatMoney(registration.voteFee)} each: choose how many to buy.`);
  const entry = registrations.getEntry(entryId);
  if (!entry || entry.registrationId !== registration.id || !standing(entry)) return fail("That entry isn't on the ballot.");
  if (entry.gtawId === voter.gtawId) return fail("You can't vote for your own entry.");
  const before = forms.voteOf(registration.id, voter.gtawId);
  forms.castVote(registration.id, voter.gtawId, voter.characterId, entry.id);
  return ok(entry, [before && before.entryId !== entry.id ? "Changed your vote." : "Thanks for voting."]);
}

/** Votes per entry, free and paid together. */
export function voteTotals(registration: Registration): Map<number, number> {
  const totals = new Map(forms.voteCounts(registration.id));
  for (const [entryId, n] of forms.paidVoteCounts(registration.id)) totals.set(entryId, (totals.get(entryId) ?? 0) + n);
  return totals;
}

/** Every vote that counts, free and paid. */
export function totalVotesCast(registration: Registration): number {
  return [...voteTotals(registration).values()].reduce((sum, n) => sum + n, 0);
}

/** Votes per standing entry, most first: for staff while voting runs, and everybody once the results are out. */
export function tally(registration: Registration): { entry: RegistrationEntry; votes: number }[] {
  const counts = voteTotals(registration);
  return ballot(registration)
    .map((entry) => ({ entry, votes: counts.get(entry.id) ?? 0 }))
    .sort((a, b) => b.votes - a.votes || (a.entry.number ?? 0) - (b.entry.number ?? 0));
}

/**
 * Places from the count: most votes 1st, and a tie shares the place, the next
 * after it skipped (two 1sts and then a 3rd). Nobody places on no votes.
 */
export function placesFromVotes(registration: Registration): Map<number, number> {
  const places = new Map<number, number>();
  const rows = tally(registration);
  for (const row of rows) {
    if (row.votes === 0) continue;
    const rank = rows.findIndex((other) => other.votes === row.votes) + 1;
    if (rank <= 3) places.set(row.entry.id, rank);
  }
  return places;
}

// --- Places and results ------------------------------------------------------------------

export function setPlace(client: Client, actorId: string, entry: RegistrationEntry, place: number | null): OpResult<RegistrationEntry> {
  const registration = registrations.getRegistration(entry.registrationId)!;
  if (registration.judging === "none") return fail("This registration doesn't choose winners.");
  if (registration.resultsAt !== null) return fail("The results are out. Take them down first to change them.");
  if (place !== null && !(PLACES as readonly number[]).includes(place)) return fail("Pick 1st, 2nd or 3rd.");
  if (place !== null && !standing(entry)) return fail("Only an entry that's in, and not hidden, can place.");
  const updated = registrations.setEntryPlace(entry.id, place)!;
  log(client, actorId, registration, "entry-placed", place ? `Placed entry #${entry.number} ${PLACE_LABEL[place]} in ${registration.title}` : `Took entry #${entry.number}'s place away in ${registration.title}`);
  return ok(updated, [place ? `Entry #${entry.number} is ${PLACE_LABEL[place]}.` : `Entry #${entry.number} has no place.`]);
}

/** The winners, 1st first: what the results show. */
export function winners(registration: Registration): RegistrationEntry[] {
  return registrations
    .listEntries(registration.id)
    .filter((entry) => standing(entry) && entry.place !== null)
    .sort((a, b) => a.place! - b.place! || (a.number ?? 0) - (b.number ?? 0));
}

/** The first public answer of an entry, as words: what a winner is called out by ("Clover"). */
export function headline(registration: Registration, entry: RegistrationEntry): string | null {
  const questions = forms.questionsFor(registration.id).filter((q) => q.public && q.kind !== "image");
  const answers = forms.answersFor(entry.id);
  for (const question of questions) {
    const words = answerText(question, answers.get(question.id));
    if (words) return words;
  }
  return null;
}

export async function announceResults(client: Client, actorId: string, registration: Registration): Promise<OpResult<Registration>> {
  if (registration.judging === "none") return fail("This registration doesn't choose winners.");
  if (registration.resultsAt !== null) return fail("The results are already out.");
  if (registration.judging === "vote") {
    const state = voteState(registration);
    if (state === "open") return fail("Voting is still open. Close it first.");
    if (state === "not-yet") return fail("Voting hasn't happened yet.");
    // Places come from the count, unless staff have already set them by hand.
    if (winners(registration).length === 0) registrations.replacePlaces(registration.id, placesFromVotes(registration));
  }
  const picked = winners(registration);
  if (picked.length === 0) {
    return fail(registration.judging === "vote" ? "Nobody got a vote, so there's nobody to announce." : "Give at least one entry a place first.");
  }
  const updated = registrations.setResults(registration.id, Date.now())!;
  const posted = await announceResultsInDiscord(client, updated).catch(() => false);
  log(
    client,
    actorId,
    registration,
    "results",
    `Announced the results of ${registration.title}: ${picked
      .map((entry) => `${PLACE_LABEL[entry.place!]} #${entry.number} ${entry.name}`)
      .join(", ")}`,
    "important",
  );

  let told = 0;
  const organisation = store.getConfig(registration.guildId).organisationName;
  for (const entry of picked) {
    if (!entry.userId) continue;
    const what = headline(registration, entry);
    const embed = new EmbedBuilder()
      .setTitle(`${PLACE_EMOJI[entry.place!]} ${PLACE_LABEL[entry.place!]} place: ${registration.title}`)
      .setDescription(
        `Congratulations, ${entry.name}! Your entry #${entry.number}${what ? ` (“${what.slice(0, 200)}”)` : ""} placed ${PLACE_LABEL[entry.place!]}.\nWe'll be in touch about what's next.`,
      )
      .setColor(0xd4a017)
      .setFooter({ text: organisation });
    const user = await client.users.fetch(entry.userId).catch(() => null);
    if (user && (await user.send({ embeds: [embed] }).then(() => true).catch(() => false))) told += 1;
  }
  return ok(updated, [
    `The results of **${registration.title}** are out, on the website wherever its Registration form section is.`,
    told > 0 ? `${told} winner${told === 1 ? " was" : "s were"} told by DM.` : "No winner has a linked Discord account to DM.",
    ...(posted ? ["They're posted in Discord too."] : []),
  ]);
}

export function withdrawResults(client: Client, actorId: string, registration: Registration): OpResult<Registration> {
  if (registration.resultsAt === null) return fail("The results aren't out.");
  const updated = registrations.setResults(registration.id, null)!;
  // Announced again when they go back out, changed or not.
  registrations.markAnnounced(registration.id, "results", null);
  log(client, actorId, registration, "results-withdrawn", `Took down the results of ${registration.title}`, "important");
  return ok(updated, ["Took the results down. The places are kept, to change and announce again."]);
}

// --- Paid votes -----------------------------------------------------------------------------

/** The most votes one lot can buy. */
export const VOTES_PER_BUY = 100;

export interface PaidVoter extends Voter {
  userId: string | null;
}

/**
 * Votes bought for an entry, and a Fleeca link to pay for them. The money is
 * a sale, like an entry fee, and is settled by the payment watcher.
 */
export async function buyVotes(
  guildId: string,
  slug: string,
  voter: PaidVoter,
  entryId: number,
  votesTyped: string,
  // Kept for the callers: the market has no large-donation form to agree to.
  _understood?: boolean,
): Promise<OpResult<LinkOutcome>> {
  const registration = registrations.registrationBySlug(guildId, slug);
  if (!registration) return fail("There's nothing by that name to vote in.");
  if (registration.voteFee === 0) return fail("Votes here are free: one each.");
  const state = voteState(registration);
  if (state !== "open") return fail(state === "closed" ? "Voting has closed." : "Voting isn't open.");
  const entry = registrations.getEntry(entryId);
  if (!entry || entry.registrationId !== registration.id || !standing(entry)) return fail("That entry isn't on the ballot.");
  if (entry.gtawId === voter.gtawId) return fail("You can't vote for your own entry.");
  const votes = Number(votesTyped.trim() || "1");
  if (!Number.isInteger(votes) || votes < 1 || votes > VOTES_PER_BUY) return fail(`Buy from 1 to ${VOTES_PER_BUY} votes at a time.`);
  const amount = votes * registration.voteFee;

  const buy = forms.addVoteBuy({
    registrationId: registration.id,
    guildId,
    entryId: entry.id,
    gtawId: voter.gtawId,
    characterId: voter.characterId,
    name: voter.name,
    userId: voter.userId,
    votes,
    amount,
  });
  return ok(await voteLink(registration, entry, buy), []);
}

/** A lot not yet paid for, sent to the bank again. */
export async function payVotes(guildId: string, slug: string, gtawId: number, buyId: number): Promise<OpResult<LinkOutcome>> {
  const registration = registrations.registrationBySlug(guildId, slug);
  const buy = forms.getVoteBuy(buyId);
  if (!registration || !buy || buy.registrationId !== registration.id || buy.gtawId !== gtawId) return fail("Those votes aren't yours to pay for.");
  if (buy.status !== "unpaid") return fail("Those votes are already paid for.");
  if (voteState(registration) !== "open") return fail("Voting has closed, so those votes can't be bought now.");
  const entry = registrations.getEntry(buy.entryId);
  if (!entry || !standing(entry)) return fail("That entry isn't on the ballot any more.");
  return ok(await voteLink(registration, entry, buy), []);
}

async function voteLink(registration: Registration, entry: RegistrationEntry, buy: forms.VoteBuy): Promise<LinkOutcome> {
  const organisation = store.getConfig(registration.guildId).organisationName;
  return linkToPay({
    amount: buy.amount,
    description: `${buy.votes} vote${buy.votes === 1 ? "" : "s"} for #${entry.number} in ${registration.title} — ${organisation}`,
    latest: forms.latestVotePayment(buy.id),
    keep: (made) => {
      forms.addVotePayment({ ...made, buyId: buy.id, guildId: registration.guildId, amount: buy.amount });
    },
    what: `votes ${buy.id}`,
  });
}

/**
 * Marks bought votes paid from what Fleeca reports. They count if paid while
 * voting was open; paid after it closed, the money's kept but the votes
 * don't count, said in the audit log. These stay on the Sales list.
 */
export function settleVotePayments(client: Client, payments: FleecaPayment[]): void {
  const { paid: newly } = newlyPaid(payments, forms.votePaymentsWithIds, (made, paidAt, payment) =>
    forms.markVotePaymentPaid(made.paymentId, paidAt, payment.amount),
  );
  for (const { made, payment, paidAt } of newly) {
    const buy = forms.getVoteBuy(made.buyId);
    const registration = buy ? registrations.getRegistration(buy.registrationId) : null;
    if (!buy || !registration) continue;
    if (buy.status !== "unpaid") {
      oweRefund(client, {
        guildId: registration.guildId,
        kind: "votes",
        refId: buy.id,
        cause: "paid-twice",
        paymentId: payment.paymentId,
        amount: payment.amount,
        payerName: payment.payerName ?? buy.name,
        payerRouting: payment.payerRouting,
        userId: buy.userId,
        reason: `${buy.name} paid twice for ${buy.votes} votes in ${registration.title}`,
      });
      log(client, client.user?.id ?? "fleeca", registration, "votes-paid-twice", `${buy.name} paid twice for ${buy.votes} votes in ${registration.title}: ${formatMoney(payment.amount)} more, kept unless refunded`, "important", buy.userId);
      continue;
    }
    const counted = registration.resultsAt === null && (registration.voteClosesAt === null || paidAt < registration.voteClosesAt);
    forms.markVoteBuyPaid(buy.id, { at: paidAt, amount: payment.amount, payerName: payment.payerName, counted });
    if (!counted) {
      oweRefund(client, {
        guildId: registration.guildId,
        kind: "votes",
        refId: buy.id,
        cause: "late",
        paymentId: payment.paymentId,
        amount: payment.amount,
        payerName: payment.payerName ?? buy.name,
        payerRouting: payment.payerRouting,
        userId: buy.userId,
        reason: `${buy.name} paid for ${buy.votes} votes in ${registration.title} after voting closed`,
      });
    }
    const entry = registrations.getEntry(buy.entryId);
    log(
      client,
      client.user?.id ?? "fleeca",
      registration,
      counted ? "votes-paid" : "votes-paid-late",
      counted
        ? `${buy.name} bought ${buy.votes} vote${buy.votes === 1 ? "" : "s"} for #${entry?.number ?? "?"} in ${registration.title}: ${formatMoney(payment.amount)}`
        : `${buy.name} paid ${formatMoney(payment.amount)} for ${buy.votes} votes in ${registration.title} after voting closed: they don't count, and the money's kept unless refunded`,
      counted ? "minor" : "important",
      buy.userId,
    );
  }
}
