import { createPaymentLink, isFleecaConfigured, type FleecaPayment } from "../fleeca.js";
import { bankBusy, noteBankCall } from "../donationPanel.js";

/**
 * Fleeca links made for one thing each: a runner's entry, a sponsor, a
 * partner's order, a visit to a /pay address.
 *
 * Every kind keeps its own links in its own table, so a payment is always
 * known to be that thing's and never mistaken for a donation. What they share
 * is here, once: what counts as money taken, handing somebody a link to pay
 * (a recent one again, or a fresh one within the bank's budget), and picking
 * out of the bank's list the links that have newly been paid.
 */

/** How long a link is handed out again rather than a new one made. */
export const REUSE_LINK_MS = 30 * 60 * 1000;

/** Whether the bank counts a payment as money taken: paid, and not in the sandbox. */
export function isTaken(payment: FleecaPayment): boolean {
  return payment.status === "payment_successful" && payment.mode === "live";
}

/** A link as its table keeps it. */
export interface KeptLink {
  paymentId: string;
  amount: number;
  createdAt: number;
  paidAt: number | null;
}

export type LinkOutcome =
  /** Off to the bank. */
  | { kind: "pay"; url: string }
  /** No link could be had just now, and why: they can try again from the page. */
  | { kind: "later"; why: string };

/**
 * A link for somebody to pay. One made in the last half hour, unpaid and for
 * the same amount, is handed out again, so going back and forth doesn't spend
 * the bank's ten a minute; after that a fresh one, in case the old one has
 * lapsed, which `keep` records against its owner.
 */
export async function linkToPay(input: {
  amount: number;
  /** What the payer reads on the bank's page, and on their statement. */
  description: string;
  /** The newest link already made for it, if any. */
  latest: (KeptLink & { link: string }) | null;
  keep: (made: { paymentId: string; link: string }) => void;
  /** For the log, if the bank says no: "entry 12". */
  what: string;
}): Promise<LinkOutcome> {
  const { latest } = input;
  if (latest && latest.paidAt === null && Date.now() - latest.createdAt < REUSE_LINK_MS && latest.amount === input.amount) {
    return { kind: "pay", url: latest.link };
  }
  if (!isFleecaConfigured()) {
    return { kind: "later", why: "Paying online isn't set up just yet. Pay a member of staff in person, and they'll mark it paid." };
  }
  if (bankBusy()) return { kind: "later", why: "The bank is busy just now. Give it a minute, then press Pay." };
  noteBankCall();

  const result = await createPaymentLink(input.amount, input.description, true);
  if (!result.ok) {
    console.error(`[payments] couldn't make a link for ${input.what}:`, result.error);
    return { kind: "later", why: "We couldn't get a payment page from the bank just now. Try Pay again in a moment." };
  }
  input.keep({ paymentId: result.data.paymentId, link: result.data.paymentLink });
  return { kind: "pay", url: result.data.paymentLink };
}

/** One of a kind's links, newly paid. */
export interface NewlyPaid<T> {
  made: T;
  payment: FleecaPayment;
  /** When the bank says it was paid, or now if it doesn't say. */
  paidAt: number;
}

/**
 * Out of the bank's list, one kind's links that have newly been paid: each
 * marked paid in its table by `markPaid` before it's returned, so a sweep
 * that runs twice can't act on the same payment twice.
 *
 * `find` looks up only the payment ids the bank listed. `ours` is every one
 * of them that's this kind's, paid or not, for the donation watcher to leave
 * out where the kind is a sale.
 */
export function newlyPaid<T extends KeptLink>(
  payments: FleecaPayment[],
  find: (ids: string[]) => Map<string, T>,
  markPaid: (made: T, paidAt: number, payment: FleecaPayment) => boolean,
): { ours: Map<string, T>; paid: NewlyPaid<T>[] } {
  const ours = find(payments.map((payment) => payment.paymentId));
  const paid: NewlyPaid<T>[] = [];
  for (const payment of payments) {
    const made = ours.get(payment.paymentId);
    if (!made || made.paidAt !== null || !isTaken(payment)) continue;
    const paidAt = payment.paidAt ?? Date.now();
    if (!markPaid(made, paidAt, payment)) continue;
    paid.push({ made, payment, paidAt });
  }
  return { ours, paid };
}
