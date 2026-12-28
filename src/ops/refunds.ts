import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as refunds from "../db/refundStore.js";
import type { Refund, RefundCause, RefundKind } from "../db/refundStore.js";
import { setVoteBuyRefunded } from "../db/registrationFormStore.js";
import { logAction } from "../audit.js";
import { isFleecaConfigured, listPayments, sendTransfers } from "../fleeca.js";
import { formatMoney } from "../treasury.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Money owed back. Noted by the bot where it spots it, and settled by staff
 * under Treasury → Refunds: sent back through Fleeca to the account that paid,
 * marked refunded by hand (cash, or sent some other way), or kept, with a note
 * why. A refund that's sent or marked takes the money out of the donations
 * and the donor's year, where it was ever counted there.
 */

export const CAUSE_LABEL: Record<RefundCause, string> = {
  "paid-twice": "Paid twice",
  late: "Paid too late to count",
  over: "Paid after it filled",
  cancelled: "Cancelled after paying",
  hidden: "For an entry that was hidden",
  unapproved: "Paid before being approved",
};

/** Noted as owed, and said in the audit log, once. */
export function oweRefund(
  client: Client,
  input: {
    guildId: string;
    kind: RefundKind;
    refId: number;
    cause: RefundCause;
    paymentId: string | null;
    amount: number;
    payerName: string | null;
    payerRouting: string | null;
    userId: string | null;
    reason: string;
  },
): Refund | null {
  if (input.amount <= 0) return null;
  const noted = refunds.noteRefund(input);
  if (noted) {
    logAction(client, {
      guildId: input.guildId,
      actorId: client.user?.id ?? "system",
      action: "refund.owed",
      summary: `${formatMoney(input.amount)} owed back to ${input.payerName ?? "somebody"}: ${input.reason}`,
      level: "minor",
      targetUserId: input.userId,
    });
  }
  return noted;
}

/**
 * Owed refunds whose reason has gone away (the entry was shown again, the
 * sponsor was approved and the money taken). Nobody acted on them, so they're
 * taken off the list, said in the audit log; should the reason come back
 * (hidden again), it's noted afresh.
 */
export function clearOwed(client: Client, kind: RefundKind, refIds: readonly number[], cause: RefundCause, why: string): number {
  const owed = refunds.owedFor(kind, refIds, cause);
  refunds.dropOwed(owed.map((refund) => refund.id));
  for (const refund of owed) {
    logAction(client, {
      guildId: refund.guildId,
      actorId: client.user?.id ?? "system",
      action: "refund.no-longer-owed",
      summary: `${formatMoney(refund.amount)} to ${refund.payerName ?? "somebody"} is no longer owed: ${why}`,
      level: "minor",
      targetUserId: refund.userId,
    });
  }
  return owed.length;
}

/** Where a refund would go: the account the bank says paid, as best we know it. */
export async function routingFor(refund: Refund): Promise<string | null> {
  if (refund.payerRouting) return refund.payerRouting;
  if (!refund.paymentId) return null;
  const recorded = refunds.routingOfDonation(refund.paymentId);
  if (recorded) return recorded;
  if (!isFleecaConfigured()) return null;
  const listed = await listPayments();
  return listed.ok ? (listed.data.find((payment) => payment.paymentId === refund.paymentId)?.payerRouting ?? null) : null;
}

/** What follows once the money is back with them. */
function afterRefund(refund: Refund): void {
  if (refund.paymentId) refunds.markDonationRefunded(refund.paymentId);
  if (refund.kind === "votes") setVoteBuyRefunded(refund.refId);
}

function owedOne(guildId: string, id: number): OpResult<Refund> {
  const refund = refunds.getRefund(id);
  if (!refund || refund.guildId !== guildId) return fail("That refund doesn't exist.");
  if (refund.status === "sending") return fail("That refund is being sent right now.");
  if (refund.status !== "owed") return fail(refund.status === "refunded" ? "That's already been refunded." : "That one was kept, so nothing's owed.");
  return ok(refund, []);
}

export async function sendRefund(client: Client, actorId: string, guildId: string, id: number, routingTyped: string): Promise<OpResult<Refund>> {
  const found = owedOne(guildId, id);
  if (!found.ok) return found;
  const refund = found.value;
  if (!isFleecaConfigured()) return fail("Fleeca isn't set up, so refunds can't be sent from here. Mark it refunded by hand once it's paid back.");
  const routing = routingTyped.trim() || (await routingFor(refund));
  if (!routing) return fail("We don't know the account that paid. Type its routing number in, then send it.");
  if (!/^[\d-]{4,32}$/.test(routing)) return fail(`\`${routing}\` doesn't look like a routing number.`);

  // Claimed first, so two clicks can't send it twice.
  if (!refunds.claimForSending(refund.id)) return fail("Somebody else is already sending that refund.");
  const organisation = store.getConfig(guildId).organisationName;
  const result = await sendTransfers([
    { routing, amount: refund.amount, description: `Refund from ${organisation}: ${refund.reason}`.slice(0, 255) },
  ]);
  const row = result.ok ? result.data.results[0] : null;
  if (!result.ok || row?.status !== "success") {
    const why = result.ok ? (row?.description ?? "no reason given") : result.error;
    refunds.releaseClaim(refund.id, `Sending failed: ${why}`);
    return fail(`The transfer failed: ${why}. No money left the account, and it's still owed.`);
  }
  const settled = refunds.settleRefund(refund.id, { status: "refunded", how: "fleeca", transferId: row.transferId, note: null, by: actorId, routing })!;
  afterRefund(settled);
  logAction(client, {
    guildId,
    actorId,
    action: "refund.sent",
    summary: `Refunded ${formatMoney(refund.amount)} to ${row.recipientName ?? refund.payerName ?? routing} through Fleeca: ${refund.reason}`,
    level: "important",
    danger: true,
    targetUserId: refund.userId,
    details: [
      { name: "Routing", value: routing },
      ...(row.transferId ? [{ name: "Transfer", value: row.transferId }] : []),
    ],
  });
  return ok(settled, [`Sent **${formatMoney(refund.amount)}** back to ${row.recipientName ?? refund.payerName ?? routing}.`]);
}

export function markRefundedByHand(client: Client, actorId: string, guildId: string, id: number, note: string): OpResult<Refund> {
  const found = owedOne(guildId, id);
  if (!found.ok) return found;
  const refund = found.value;
  const settled = refunds.settleRefund(refund.id, { status: "refunded", how: "hand", transferId: null, note: note.trim() || null, by: actorId })!;
  afterRefund(settled);
  logAction(client, {
    guildId,
    actorId,
    action: "refund.by-hand",
    summary: `Marked ${formatMoney(refund.amount)} to ${refund.payerName ?? "somebody"} refunded by hand: ${refund.reason}`,
    level: "important",
    targetUserId: refund.userId,
    ...(note.trim() ? { details: [{ name: "Note", value: note.trim() }] } : {}),
  });
  return ok(settled, [`Marked **${formatMoney(refund.amount)}** to ${refund.payerName ?? "them"} refunded.`]);
}

export function keepRefund(client: Client, actorId: string, guildId: string, id: number, note: string): OpResult<Refund> {
  const found = owedOne(guildId, id);
  if (!found.ok) return found;
  const refund = found.value;
  if (!note.trim()) return fail("Say why it's kept, so the next person to look knows.");
  const settled = refunds.settleRefund(refund.id, { status: "kept", how: null, transferId: null, note: note.trim(), by: actorId })!;
  logAction(client, {
    guildId,
    actorId,
    action: "refund.kept",
    summary: `Kept ${formatMoney(refund.amount)} from ${refund.payerName ?? "somebody"} rather than refunding it: ${note.trim()}`,
    level: "important",
    targetUserId: refund.userId,
  });
  return ok(settled, [`Kept **${formatMoney(refund.amount)}**. It stays where it was counted.`]);
}
