import { EmbedBuilder, type Client } from "discord.js";
import * as store from "../db/store.js";
import * as reimbursements from "../db/reimbursementStore.js";
import { REIMBURSEMENT_STATUS_META, type Reimbursement } from "../db/reimbursementStore.js";
import { logAction } from "../audit.js";
import { recordName } from "../characters.js";
import { formatDay } from "../dates.js";
import { formatMoney } from "../treasury.js";
import { EMPLOYMENT_STATUS_META } from "../types.js";
import { checkExpense } from "./budget.js";
import { sendPayment } from "./treasury.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Reimbursements: an employee bought something for the charity with their own
 * money (seed and supplies for the stalls, fuel for a delivery) and asks for it
 * back.
 *
 * Three steps, each with its own permission at the surface: anyone on staff
 * asks; somebody who manages the treasury approves or denies; somebody who
 * can send money pays it, through Fleeca to the routing number on their file
 * or by hand. Paying records it on the Budget as an expense, so the money out
 * is counted once, under the category they asked against. They're told at
 * every step.
 */

export interface ReimbursementInput {
  amount: string;
  category: string;
  description: string;
  receiptUrl: string;
  /** A date, or empty for today. */
  spentAt: string;
}

export async function requestReimbursement(
  client: Client,
  guildId: string,
  userId: string,
  input: ReimbursementInput,
): Promise<OpResult<Reimbursement>> {
  const record = store.getPersonnelRecord(guildId, userId);
  if (!record || EMPLOYMENT_STATUS_META[record.employmentStatus].former) {
    return fail("Reimbursements are for staff. There's no current personnel file on your account.");
  }

  const description = input.description.trim();
  if (!description) return fail("Say what the money was spent on, so whoever approves it knows.");

  const checked = checkExpense({ ...input, description, paidTo: "" });
  if (!checked.ok) return checked;

  const name = recordName(record) || "";
  const request = reimbursements.createReimbursement({
    guildId,
    userId,
    recordId: record.id,
    name,
    amount: checked.value.amount,
    category: checked.value.category,
    description: checked.value.description ?? description.slice(0, 300),
    receiptUrl: checked.value.receiptUrl,
    spentAt: checked.value.spentAt,
  });

  logAction(client, {
    guildId,
    actorId: userId,
    action: "reimbursement.request",
    summary: `${name || "A member of staff"} asked to be reimbursed ${formatMoney(request.amount)} for ${request.category}`,
    level: "important",
    target: `Reimbursement #${request.id}`,
    targetUserId: userId,
    details: [
      { name: "Amount", value: formatMoney(request.amount) },
      { name: "Category", value: request.category },
      { name: "What for", value: request.description },
      ...(request.receiptUrl ? [{ name: "Receipt", value: request.receiptUrl }] : []),
    ],
  });

  return ok(request, [
    `Asked for ${formatMoney(request.amount)} back for **${request.category}** (#${request.id}).`,
    "Somebody who looks after the treasury will approve it, and you'll be told when it's paid.",
    ...(request.receiptUrl ? [] : ["No receipt linked. Adding one makes it quicker to approve."]),
  ]);
}

/** Approve or deny. A denial needs a reason; they're shown it. */
export async function decideReimbursement(
  client: Client,
  actorId: string,
  request: Reimbursement,
  input: { approve: boolean; note: string },
): Promise<OpResult<Reimbursement>> {
  if (request.status !== "pending") {
    return fail(`Reimbursement #${request.id} is already ${REIMBURSEMENT_STATUS_META[request.status].label.toLowerCase()}.`);
  }
  const self = await ownRequest(client, actorId, request);
  if (self) return fail(self);

  const note = input.note.trim().slice(0, 500) || null;
  if (!input.approve && !note) return fail("Give a reason for denying it. They're shown it.");

  const decided = reimbursements.decide(request.id, input.approve ? "approved" : "denied", actorId, note)!;
  logAction(client, {
    guildId: request.guildId,
    actorId,
    action: input.approve ? "reimbursement.approve" : "reimbursement.deny",
    summary: `${input.approve ? "Approved" : "Denied"} ${formatMoney(request.amount)} back to ${who(request)} for ${request.category}`,
    level: "important",
    target: `Reimbursement #${request.id}`,
    targetUserId: request.userId,
    ...(note ? { details: [{ name: input.approve ? "Note" : "Reason", value: note }] } : {}),
  });

  const told = await tellThem(client, decided);
  return ok(decided, [
    input.approve
      ? `Approved #${request.id}: ${formatMoney(request.amount)} to ${who(request)}. It's ready to pay.`
      : `Denied #${request.id}.`,
    told ? "They've been told by DM." : "Their DMs are closed, so they'll see it on the dashboard.",
  ]);
}

/**
 * Pays an approved request: through Fleeca to the routing number on their
 * file, or marked paid by hand when the money went another way. Either way it
 * is recorded on the Budget.
 */
export async function payReimbursement(
  client: Client,
  actorId: string,
  request: Reimbursement,
  how: "fleeca" | "hand",
): Promise<OpResult<Reimbursement>> {
  if (request.status !== "approved") {
    return fail(
      request.status === "pending"
        ? `Reimbursement #${request.id} hasn't been approved yet.`
        : `Reimbursement #${request.id} is already ${REIMBURSEMENT_STATUS_META[request.status].label.toLowerCase()}.`,
    );
  }
  const self = await ownRequest(client, actorId, request);
  if (self) return fail(self);

  // Two clicks, or two people, must not send it twice: the status only turns
  // to paid once the transfer has come back.
  if (paying.has(request.id)) return fail(`Reimbursement #${request.id} is being paid right now.`);
  paying.add(request.id);
  try {
    const fresh = reimbursements.getReimbursement(request.id);
    if (fresh?.status !== "approved") return fail(`Reimbursement #${request.id} has already been dealt with.`);
    return await pay(client, actorId, fresh, how);
  } finally {
    paying.delete(request.id);
  }
}

const paying = new Set<number>();

async function pay(
  client: Client,
  actorId: string,
  request: Reimbursement,
  how: "fleeca" | "hand",
): Promise<OpResult<Reimbursement>> {
  const notes: string[] = [];
  if (how === "fleeca") {
    const record = request.recordId !== null ? store.getApplication(request.recordId) : null;
    const routing = record?.routingNumber ?? store.getPersonnelRecord(request.guildId, request.userId)?.routingNumber;
    if (!routing) {
      return fail(`There's no routing number on ${who(request)}'s file. Add one, or pay by hand and mark it paid.`);
    }
    const sent = await sendPayment(client, actorId, request.guildId, {
      routing,
      amount: request.amount,
      reason: `Reimbursement #${request.id}: ${request.description}`,
      targetUserId: request.userId,
    });
    if (!sent.ok) return sent;
    notes.push(`Sent ${formatMoney(request.amount)} to \`${routing}\`${sent.value.recipientName ? ` (${sent.value.recipientName})` : ""}.`);
    if (sent.value.newBalance !== null) notes.push(`Balance now ${formatMoney(sent.value.newBalance)}.`);
  }

  const expense = store.recordExpense({
    guildId: request.guildId,
    amount: request.amount,
    category: request.category,
    description: `Reimbursement #${request.id}: ${request.description}`.slice(0, 300),
    paidTo: (request.name || who(request)).slice(0, 100),
    receiptUrl: request.receiptUrl,
    spentAt: request.spentAt,
    recordedBy: actorId,
  });
  const paid = reimbursements.markPaid(request.id, actorId, how, expense.id)!;

  logAction(client, {
    guildId: request.guildId,
    actorId,
    action: "reimbursement.paid",
    summary: `Paid ${who(request)} back ${formatMoney(request.amount)} for ${request.category}${how === "hand" ? " (by hand)" : ""}`,
    level: "important",
    target: `Reimbursement #${request.id}`,
    targetUserId: request.userId,
    details: [
      { name: "Amount", value: formatMoney(request.amount) },
      { name: "How", value: how === "fleeca" ? "Fleeca transfer" : "By hand" },
      { name: "Budget", value: `Expense #${expense.id}` },
    ],
  });

  const told = await tellThem(client, paid);
  return ok(paid, [
    ...(how === "hand" ? [`Marked #${request.id} paid: ${formatMoney(request.amount)} to ${who(request)}.`] : notes),
    `Recorded on the Budget under **${request.category}**.`,
    told ? "They've been told by DM." : "Their DMs are closed, so they'll see it on the dashboard.",
  ]);
}

/**
 * Nobody signs off their own money. The server owner is the exception, since
 * in a small team they may be the only one who can.
 */
async function ownRequest(client: Client, actorId: string, request: Reimbursement): Promise<string | null> {
  if (actorId !== request.userId) return null;
  const guild = await client.guilds.fetch(request.guildId).catch(() => null);
  if (guild && guild.ownerId === actorId) return null;
  return "That one's yours. Somebody else who looks after the treasury has to handle it.";
}

function who(request: Reimbursement): string {
  return request.name || `<@${request.userId}>`;
}

async function tellThem(client: Client, request: Reimbursement): Promise<boolean> {
  const meta = REIMBURSEMENT_STATUS_META[request.status];
  const config = store.getConfig(request.guildId);
  const lead =
    request.status === "approved"
      ? "has been approved, and will be paid soon."
      : request.status === "denied"
        ? "has been denied."
        : request.paidHow === "fleeca"
          ? "has been paid to your bank account."
          : "has been paid.";
  const lines = [
    `Your reimbursement of **${formatMoney(request.amount)}** for ${request.category} (spent ${formatDay(request.spentAt)}) ${lead}`,
    `> ${request.description}`,
  ];
  if (request.decisionNote && request.status !== "paid") {
    lines.push("", `**${request.status === "denied" ? "Reason" : "Note"}:** ${request.decisionNote}`);
  }
  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Reimbursement #${request.id}: ${meta.label}`)
    .setDescription(lines.join("\n").slice(0, 4000))
    .setColor(request.status === "denied" ? 0x6b7280 : request.status === "paid" ? 0x16a34a : 0x3b82f6)
    .setFooter({ text: config.organisationName });
  const user = await client.users.fetch(request.userId).catch(() => null);
  if (!user) return false;
  return user
    .send({ embeds: [embed] })
    .then(() => true)
    .catch(() => false);
}
