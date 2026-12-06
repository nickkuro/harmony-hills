import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import { resolvePeriod, type PeriodBounds } from "../periods.js";
import { isFleecaConfigured, sendTransfers } from "../fleeca.js";
import { announceRunSettled } from "../payrollNotice.js";
import {
  buildPayrollRun,
  formatMoney,
  paymentReason,
  periodStamp,
} from "../treasury.js";
import type {
  PayrollPaymentRow,
  PayrollRun,
  PayrollRunRow,
} from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Payroll, up to but not including moving money.
 *
 * Drafting a run and marking one settled are both here. The transfers
 * themselves stay in the command for now: they are the one operation where a
 * second surface would mean a second way to spend the charity's money, and
 * that deserves its own deliberate step.
 */

export interface DraftedRun {
  /** The computed run, for rendering the breakdown. */
  run: PayrollRun;
  /** The calendar window it covers. `run.until` is clamped to now; this isn't. */
  bounds: PeriodBounds;
  /** The stored draft, or null when there was nothing payable to store. */
  stored: PayrollRunRow | null;
}

/**
 * Works out who is owed what for a period and stores it as a draft.
 *
 * Changes nothing about anyone's pay: a draft is a record of intent that
 * `confirmRun` or a Fleeca transfer later settles.
 */
export async function draftRun(
  client: Client,
  actorId: string,
  guildId: string,
  periodInput: string | null,
): Promise<OpResult<DraftedRun>> {
  const config = store.getConfig(guildId);
  const bounds = resolvePeriod(config.treasuryPeriod, periodInput);

  if (!bounds) {
    return fail(
      config.treasuryPeriod === "monthly"
        ? "I couldn't read that period. Use `last`, `current`, or a month like `AUG/2026`."
        : "I couldn't read that period. Use `last`, `current`, or a week like `2026-W33`.",
    );
  }

  const run = buildPayrollRun(guildId, bounds);

  if (
    run.payable.length === 0 &&
    run.excluded.length === 0 &&
    run.alreadyPaid.length === 0
  ) {
    return fail(
      "Nobody is on the payroll. Employees need to be on the **paid** track and **Active** or **Probation**. Set the pay scale with `/treasury salary` or on the dashboard.",
    );
  }

  // Only stored when there is something to pay: an empty draft would sit in
  // the list looking like work nobody did.
  const stored =
    run.payable.length > 0
      ? store.savePayrollRun({
          guildId,
          period: run.period,
          periodKey: run.periodKey,
          periodStart: bounds.start,
          periodEnd: bounds.end,
          createdBy: actorId,
          lines: run.payable.map((line) => ({
            userId: line.userId,
            applicationId: line.applicationId,
            name: line.name,
            routingNumber: line.routingNumber,
            amount: line.amount,
            reason: paymentReason(line, run.periodKey),
          })),
        })
      : null;

  logAction(client, {
    guildId,
    actorId,
    action: "treasury.generate",
    summary: `Drafted payroll for ${run.periodLabel}`,
    level: "important",
    target: stored ? `Run #${stored.id}` : null,
    details: [
      { name: "Period", value: run.periodKey },
      { name: "To pay", value: `${run.payable.length}` },
      { name: "Total", value: formatMoney(run.totalAmount) },
      { name: "Flagged", value: `${run.excluded.length}` },
    ],
  });

  return ok({ run, bounds, stored }, [
    stored
      ? `Run \`#${stored.id}\` drafted for **${run.periodKey}**: ${run.payable.length} people, ${formatMoney(run.totalAmount)}.`
      : `Nothing payable for **${run.periodKey}**, so no run was drafted.`,
    ...(run.excluded.length > 0
      ? [`${run.excluded.length} left out and worth a look.`]
      : []),
    ...(run.alreadyPaid.length > 0
      ? [`${run.alreadyPaid.length} already settled for this period, skipped.`]
      : []),
    // Said on both surfaces rather than only in the Discord embed: a fee is
    // owed, nobody was paid it, and a person has to decide who earned it.
    ...(run.unclaimedClosures.length > 0
      ? [
          `⚠️ ${run.unclaimedClosures.length} application(s) were closed by somebody who hadn't claimed them, so no application fee was paid for those. A manual payment may be needed — see the run for which.`,
        ]
      : []),
  ]);
}

/** A draft that is still open, or the reason it isn't. */
export function openDraft(
  guildId: string,
  id: number,
): OpResult<PayrollRunRow> {
  const run = store.getPayrollRun(id);

  if (!run || run.guildId !== guildId) {
    return fail(`No run with ID \`${id}\` in this server.`);
  }
  if (run.state === "paid") {
    return fail(
      `Run \`#${run.id}\` (${run.periodKey}) was already settled <t:${Math.floor((run.paidAt ?? 0) / 1000)}:R> by <@${run.paidBy}>.`,
    );
  }
  return ok(run);
}

/**
 * Throws a drafted run away.
 *
 * For a run drafted against the wrong period, or before somebody's rate or
 * routing number was fixed. Nothing is lost by it: `/treasury generate` builds
 * the period again from current attendance, which is why a draft is disposable
 * in the first place — regenerating already replaces one.
 *
 * A settled run is refused outright. It is the record that money moved, and
 * the thing that stops the same people being paid twice for the period.
 */
export function cancelDraft(
  client: Client,
  actorId: string,
  guildId: string,
  id: number,
): OpResult<PayrollRunRow> {
  const opened = openDraft(guildId, id);
  if (!opened.ok) return opened;

  const run = opened.value;

  if (!store.deleteDraftRun(run.id)) {
    // openDraft already refused a settled run, so reaching here means a line on
    // it has been paid — which makes it a record of money moved, whatever the
    // run's own state says.
    return fail(
      `Run \`#${run.id}\` has payments already marked paid, so it can't be discarded. Settle it with \`/treasury confirm run:${run.id}\` instead.`,
    );
  }

  logAction(client, {
    guildId,
    actorId,
    action: "treasury.cancel",
    summary: `Discarded the draft payroll for ${run.periodKey}`,
    level: "important",
    target: `Run #${run.id}`,
    danger: true,
    details: [
      { name: "Period", value: run.periodKey },
      { name: "Would have paid", value: `${run.headcount}` },
      { name: "Total", value: formatMoney(run.totalAmount) },
    ],
  });

  return ok(run, [
    `Draft run \`#${run.id}\` for **${run.periodKey}** discarded — ${run.headcount} people, ${formatMoney(run.totalAmount)}.`,
    "Nobody was marked paid, so `/treasury generate` will build the period again from scratch.",
  ]);
}

/**
 * Marks a run settled after the CSV was uploaded by hand.
 *
 * No money moves here, and none is checked: this records that a human says it
 * did. What it buys is that the same people don't come up in the next run for
 * the period.
 */
export async function confirmRun(
  client: Client,
  actorId: string,
  run: PayrollRunRow,
): Promise<OpResult<PayrollRunRow>> {
  if (run.state === "paid") {
    return fail(`Run \`#${run.id}\` was already settled.`);
  }

  const settled = store.markRunPaid(run.id, actorId, "csv")!;

  logAction(client, {
    guildId: run.guildId,
    actorId,
    action: "treasury.confirm",
    summary: `Marked payroll for ${run.periodKey} as paid`,
    level: "important",
    target: `Run #${run.id}`,
    details: [
      { name: "Period", value: run.periodKey },
      { name: "Headcount", value: `${run.headcount}` },
      { name: "Total", value: formatMoney(run.totalAmount) },
      { name: "Method", value: "CSV upload" },
    ],
  });

  // Said out loud, where the server has said where. Awaited so a failure to
  // post is logged before the caller is told it worked, but never allowed to
  // fail the settlement itself — the money is already recorded as gone.
  await announceRunSettled(client, {
    run: settled,
    actorId,
    method: "marked paid after the CSV was uploaded",
  });

  return ok(settled, [
    `Run \`#${settled.id}\` for **${run.periodKey}** marked paid: ${settled.headcount} people, ${formatMoney(settled.totalAmount)}.`,
    "They won't appear in another run for this period.",
  ]);
}

// ---------------------------------------------------------------------------
// Moving money
// ---------------------------------------------------------------------------

/**
 * Everything below here spends the charity's money and cannot be undone.
 *
 * The ops do no permission checking and no confirming — that is the calling
 * surface's job, and both surfaces do it differently. What they guarantee is
 * that a transfer is attempted at most once per call, and that whatever
 * happened is on the audit log before the caller sees the answer.
 */

export interface PaidRun {
  run: PayrollRunRow;
  succeeded: number;
  failed: number;
  /** One line per failed transfer, ready to show. */
  failures: string[];
  newBalance: number | null;
}

/** Lines on a run that Fleeca hasn't already settled. */
export function unpaidLines(runId: number): PayrollPaymentRow[] {
  return store
    .getPayrollPayments(runId)
    .filter((payment) => payment.status !== "paid");
}

/**
 * Sends a whole run through Fleeca.
 *
 * Partial failure is normal and is not an error: a bad routing number fails its
 * own line and leaves the rest paid. Only when nothing at all succeeded does the
 * run stay a draft, so it can be retried without paying anyone twice.
 */
export async function payRun(
  client: Client,
  actorId: string,
  run: PayrollRunRow,
): Promise<OpResult<PaidRun>> {
  if (!isFleecaConfigured()) {
    return fail(
      "No Fleeca API key is configured, so I can't send payments directly. Use the CSV instead.",
    );
  }
  if (run.state === "paid") {
    return fail(`Run \`#${run.id}\` was already settled.`);
  }

  const payments = unpaidLines(run.id);
  if (payments.length === 0) {
    return fail("Every line on that run has already been paid.");
  }

  /*
   * The same words the CSV would carry, because they are the same payment.
   * A run drafted before payments carried a reason falls back to one worked
   * out now, so an old draft settled today still reads like every other.
   */
  const result = await sendTransfers(
    payments.map((payment) => ({
      routing: payment.routingNumber ?? "",
      amount: payment.amount,
      description: (payment.reason ?? `SALARY - ${periodStamp(run.periodKey)}`).slice(0, 255),
    })),
  );

  if (!result.ok) {
    return fail(
      `${result.error} Nothing was marked paid. The run is still a draft, so you can retry or fall back to the CSV.`,
    );
  }

  // Matched back by position: Fleeca returns one row per recipient in the
  // order they were sent.
  let succeeded = 0;
  let failed = 0;
  let sent = 0;
  const failures: string[] = [];

  payments.forEach((payment, index) => {
    const row = result.data.results[index];
    if (row && row.status === "success") {
      store.setPaymentResult(payment.id, "paid", row.transferId, null);
      succeeded += 1;
      sent += payment.amount;
    } else {
      const reason = row?.description ?? "No response for this recipient";
      store.setPaymentResult(payment.id, "failed", null, reason);
      failed += 1;
      failures.push(`**${payment.name}** — ${reason}`);
    }
  });

  const settled = store.finaliseRun(run.id, actorId, "api");

  logAction(client, {
    guildId: run.guildId,
    actorId,
    action: "treasury.pay",
    summary: `Sent payroll for ${run.periodKey} through Fleeca`,
    level: "important",
    target: `Run #${run.id}`,
    danger: failed > 0,
    details: [
      { name: "Paid", value: `${succeeded}` },
      { name: "Failed", value: `${failed}` },
      { name: "Total sent", value: formatMoney(sent) },
    ],
  });

  /*
   * Only where the run actually settled.
   *
   * Every transfer failing leaves it a draft, and announcing that payroll is
   * done when nobody was paid is worse than announcing nothing: it is the one
   * message people would act on without checking.
   */
  if (settled?.state === "paid") {
    await announceRunSettled(client, {
      run: settled,
      actorId,
      method: "sent through Fleeca",
    });
  }

  return ok(
    {
      run: settled ?? run,
      succeeded,
      failed,
      failures,
      newBalance: result.data.newBalance,
    },
    [
      `Paid ${succeeded} of ${payments.length} on run \`#${run.id}\`, ${formatMoney(sent)} sent.`,
      ...(failed > 0 ? [`${failed} failed and are still owed.`, ...failures] : []),
      ...(settled?.state === "paid"
        ? []
        : ["Every transfer failed, so the run is still a draft."]),
      ...(result.data.newBalance !== null
        ? [`Balance now ${formatMoney(result.data.newBalance)}.`]
        : []),
    ],
  );
}

/**
 * Works out where a one-off payment should go.
 *
 * An explicit routing number wins over a member's record: it is the more
 * specific instruction, and the caller had to type it out.
 */
export function resolveRouting(
  guildId: string,
  input: { userId: string | null; routing: string | null },
): OpResult<{ routing: string; from: string }> {
  const explicit = input.routing?.trim() || null;

  if (!explicit && !input.userId) {
    return fail(
      "Give me either somebody with a routing number on file, or a routing number to pay directly.",
    );
  }

  let routing = explicit;
  let from = "given directly";

  if (!routing && input.userId) {
    const record = store.getPersonnelRecord(guildId, input.userId);
    if (!record) {
      return fail(
        "They have no personnel record, so I don't know where to send it. Give a routing number instead.",
      );
    }
    if (!record.routingNumber) {
      return fail(
        "They haven't given a routing number yet. Add one to their record, or give one here.",
      );
    }
    routing = record.routingNumber;
    from = "from their personnel record";
  }

  if (!routing || !/^[\d-]{4,32}$/.test(routing)) {
    return fail(`\`${routing}\` doesn't look like a routing number.`);
  }

  return ok({ routing, from });
}

export interface SentPayment {
  routing: string;
  amount: number;
  recipientName: string | null;
  newBalance: number | null;
}

/**
 * A one-off payment outside payroll: a bonus, an expense, a reimbursement.
 *
 * Deliberately not recorded against a period. This is not salary, so it must
 * not mark anyone as paid for a month and quietly drop them from the next run.
 * The audit log is its only record, which is why it is written either way.
 */
export async function sendPayment(
  client: Client,
  actorId: string,
  guildId: string,
  input: {
    routing: string;
    amount: number;
    reason: string;
    targetUserId: string | null;
  },
): Promise<OpResult<SentPayment>> {
  if (!isFleecaConfigured()) {
    return fail("No Fleeca API key is configured, so I can't send payments.");
  }
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    return fail("The amount has to be a whole number of dollars, above zero.");
  }
  if (!/^[\d-]{4,32}$/.test(input.routing)) {
    return fail(`\`${input.routing}\` doesn't look like a routing number.`);
  }

  const reason = input.reason.trim() || "Manual payment";

  const result = await sendTransfers([
    { routing: input.routing, amount: input.amount, description: reason.slice(0, 255) },
  ]);

  if (!result.ok) {
    return fail(`${result.error} Nothing was sent.`);
  }

  const row = result.data.results[0];
  const succeeded = row?.status === "success";

  logAction(client, {
    guildId,
    actorId,
    action: "treasury.send",
    summary: succeeded
      ? `Sent ${formatMoney(input.amount)} manually`
      : `Manual payment of ${formatMoney(input.amount)} failed`,
    level: "important",
    danger: true,
    targetUserId: input.targetUserId,
    details: [
      { name: "Amount", value: formatMoney(input.amount) },
      { name: "Routing", value: input.routing },
      { name: "Reason", value: reason },
      ...(row?.recipientName
        ? [{ name: "Recipient", value: row.recipientName }]
        : []),
      ...(succeeded
        ? []
        : [{ name: "Error", value: row?.description ?? "unknown" }]),
    ],
  });

  if (!succeeded) {
    return fail(
      `The transfer failed: ${row?.description ?? "no reason given"}. No money left the account.`,
    );
  }

  return ok(
    {
      routing: input.routing,
      amount: input.amount,
      recipientName: row?.recipientName ?? null,
      newBalance: result.data.newBalance,
    },
    [
      `Sent ${formatMoney(input.amount)} to \`${input.routing}\`${row?.recipientName ? ` (${row.recipientName})` : ""}.`,
      `Reason: ${reason}`,
      ...(result.data.newBalance !== null
        ? [`Balance now ${formatMoney(result.data.newBalance)}.`]
        : []),
      "This was a one-off. It doesn't count as salary and won't affect a payroll run.",
    ],
  );
}
