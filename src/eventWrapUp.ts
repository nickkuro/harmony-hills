import * as store from "./db/store.js";
import * as registrationStore from "./db/registrationStore.js";
import * as forms from "./db/registrationFormStore.js";
import * as sponsors from "./db/sponsorStore.js";
import * as payLinks from "./db/payLinkStore.js";
import * as refunds from "./db/refundStore.js";
import { recordName } from "./characters.js";
import { formatDay } from "./dates.js";
import { formatMoney } from "./treasury.js";
import { answerText } from "./registrationQuestions.js";
import type { ShiftRow } from "./types.js";

/**
 * Everything about an event once it's over, on one page: who worked it, what
 * its registrations took in (entries, votes, sponsors), its payment links, the
 * winners, and a summary written to paste into a news post.
 *
 * Read live each time, so a late payment or a result announced afterwards
 * shows the next time it's opened.
 */

export interface WrapWorker {
  userId: string;
  /** Their name on our books, where they have a file; else their Discord name. */
  name: string;
  status: "present" | "late";
  /** The agency they came for, if not us. */
  agency: string | null;
}

export interface WrapWinner {
  place: number;
  name: string;
  /** What their entry said, in the questions shown publicly. */
  said: string;
}

export interface WrapRegistration {
  id: number;
  title: string;
  entries: number;
  entryMoney: number;
  votes: number;
  paidVotes: number;
  voteMoney: number;
  sponsors: { business: string; amount: number }[];
  sponsorMoney: number;
  winners: WrapWinner[];
  resultsOut: boolean;
}

export interface WrapLink {
  name: string;
  label: string | null;
  paid: number;
  taken: number;
}

export interface WrapUp {
  event: ShiftRow;
  workers: WrapWorker[];
  /** Signed up, whether or not they came. */
  signedUp: number;
  interested: number;
  registrations: WrapRegistration[];
  links: WrapLink[];
  money: { entries: number; votes: number; sponsors: number; links: number; total: number };
  /** Refunds still to send for money taken at this event. */
  refundsOwed: { count: number; amount: number };
  /** Whether it's over yet: a wrap-up before the end says so. */
  over: boolean;
  summary: string;
}

export function buildWrapUp(event: ShiftRow, discordNames: Map<string, string>, now = Date.now()): WrapUp {
  const nameOf = (userId: string) => {
    const record = store.getPersonnelRecord(event.guildId, userId);
    return (record && recordName(record)) || discordNames.get(userId) || "Someone";
  };

  const workers: WrapWorker[] = store
    .getAttendance(event.id)
    .filter((row) => row.status === "present" || row.status === "late")
    .map((row) => ({ userId: row.userId, name: nameOf(row.userId), status: row.status as "present" | "late", agency: row.asAgency }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const registrations: WrapRegistration[] = registrationStore
    .listRegistrations(event.guildId)
    .filter((registration) => registration.shiftId === event.id)
    .map((registration) => {
      const counts = registrationStore.countsFor(registration.id);
      const votes = forms.voteMoney(registration.id);
      const paidSponsors = sponsors.paidSponsors(registration.id);
      const questions = forms.questionsFor(registration.id).filter((question) => question.public && question.kind !== "image");
      const answers = forms.answersForRegistration(registration.id);
      const winners = registrationStore
        .listEntries(registration.id)
        .filter((entry) => entry.place !== null && entry.status === "paid")
        .sort((a, b) => (a.place ?? 9) - (b.place ?? 9))
        .map((entry) => ({
          place: entry.place!,
          name: entry.name,
          said: questions
            .map((question) => answerText(question, answers.get(entry.id)?.get(question.id)))
            .filter(Boolean)
            .join(" · "),
        }));
      return {
        id: registration.id,
        title: registration.title,
        entries: counts.paid,
        entryMoney: counts.taken,
        votes: forms.totalVotes(registration.id),
        paidVotes: votes.votes,
        voteMoney: votes.raised,
        sponsors: paidSponsors.map((sponsor) => ({ business: sponsor.business, amount: sponsor.paidAmount ?? sponsor.amount })),
        sponsorMoney: paidSponsors.reduce((total, sponsor) => total + (sponsor.paidAmount ?? sponsor.amount), 0),
        winners: registration.resultsAt ? winners : [],
        resultsOut: registration.resultsAt !== null,
      };
    });

  const totals = payLinks.totalsFor(event.guildId);
  const links: WrapLink[] = payLinks.listLinks(event.guildId, event.id).map((link) => ({
    name: link.name,
    label: link.label,
    paid: totals.get(link.id)?.paid ?? 0,
    taken: totals.get(link.id)?.taken ?? 0,
  }));

  const money = {
    entries: registrations.reduce((total, row) => total + row.entryMoney, 0),
    votes: registrations.reduce((total, row) => total + row.voteMoney, 0),
    sponsors: registrations.reduce((total, row) => total + row.sponsorMoney, 0),
    links: links.reduce((total, row) => total + row.taken, 0),
    total: 0,
  };
  money.total = money.entries + money.votes + money.sponsors + money.links;

  // Refunds still owed against this event's entries, votes and sponsors.
  const ids = {
    entry: new Set(registrations.flatMap((row) => registrationStore.listEntries(row.id).map((entry) => entry.id))),
    votes: new Set(registrations.flatMap((row) => forms.voteBuysFor(row.id).map((buy) => buy.id))),
    sponsor: new Set(registrations.flatMap((row) => sponsors.listSponsors(row.id).map((sponsor) => sponsor.id))),
  };
  const owed = refunds
    .listRefunds(event.guildId, 1000)
    .filter((refund) => (refund.status === "owed" || refund.status === "sending") && ids[refund.kind]?.has(refund.refId));

  const over = event.startsAt + event.durationMinutes * 60_000 <= now;
  const wrap: Omit<WrapUp, "summary"> = {
    event,
    workers,
    signedUp: store.getRsvps(event.id).length,
    interested: store.getEventInterest(event.id).length,
    registrations,
    links,
    money,
    refundsOwed: { count: owed.length, amount: owed.reduce((total, refund) => total + refund.amount, 0) },
    over,
  };
  return { ...wrap, summary: summaryOf(wrap) };
}

const ORDINAL = ["", "1st", "2nd", "3rd"];

function list(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Plain sentences, for a news post: who, how much, who won, who sponsored. */
function summaryOf(wrap: Omit<WrapUp, "summary">): string {
  const lines: string[] = [];
  const where = wrap.event.location ? ` at ${wrap.event.location}` : "";
  lines.push(`${wrap.event.title}, ${formatDay(wrap.event.publicStartsAt ?? wrap.event.startsAt)}${where}.`);

  const ours = wrap.workers.filter((worker) => !worker.agency).map((worker) => worker.name);
  if (ours.length > 0) {
    lines.push(`Thank you to the ${ours.length === 1 ? "one person" : `${ours.length} people`} who worked it: ${list(ours)}.`);
  }
  const agencies = [...new Set(wrap.workers.map((worker) => worker.agency).filter((agency): agency is string => Boolean(agency)))];
  if (agencies.length > 0) lines.push(`With help from ${list(agencies)}.`);

  if (wrap.money.total > 0) {
    const parts = [
      wrap.money.entries ? `${formatMoney(wrap.money.entries)} from entries` : null,
      wrap.money.votes ? `${formatMoney(wrap.money.votes)} from votes` : null,
      wrap.money.sponsors ? `${formatMoney(wrap.money.sponsors)} from sponsors` : null,
      wrap.money.links ? `${formatMoney(wrap.money.links)} in payments and donations` : null,
    ].filter((part): part is string => Boolean(part));
    lines.push(`Together we raised ${formatMoney(wrap.money.total)}${parts.length > 1 ? `: ${list(parts)}` : ""}.`);
  }

  for (const registration of wrap.registrations) {
    if (registration.winners.length === 0) continue;
    const placed = registration.winners
      .filter((winner) => winner.place <= 3)
      .map((winner) => `${ORDINAL[winner.place]}, ${winner.name}${winner.said ? ` (${winner.said})` : ""}`);
    lines.push(`${registration.title}: ${placed.join("; ")}.`);
  }

  const businesses = [...new Set(wrap.registrations.flatMap((registration) => registration.sponsors.map((sponsor) => sponsor.business)))];
  if (businesses.length > 0) lines.push(`Thank you to our sponsors: ${list(businesses)}.`);
  return lines.join("\n\n");
}
