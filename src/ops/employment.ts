import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type Client,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import { updatePersonnelRecord } from "../personnel.js";
import { currentPeriod } from "../periods.js";
import { earningsForMember, formatMoney } from "../treasury.js";
import { decide, daysSince } from "../leaves.js";
import { RESIGNATION_PREFIX, isOnProbation } from "../probation.js";
import {
  EMPLOYMENT_STATUS_META,
  LEAVE_KIND_META,
  LEAVE_STATE_META,
  isLeaveKind,
  type ApplicationRow,
  type LeaveKind,
  type LeaveRequestRow,
  type PayrollComponent,
} from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/** Approve or decline, on the post the request arrives in. */
export const LEAVE_DECIDE_PREFIX = "app:leavedec";
/** The modal that collects a decline's reason. */
export const LEAVE_DECLINE_MODAL_PREFIX = "app:leaveno";

/**
 * What somebody can do about their own employment.
 *
 * Everything here is a member acting on **their own** record, which is why it
 * sits apart from `ops/personnel.ts` — that is staff acting on somebody else's,
 * and it is gated on the `personnel` permission. These are gated on the record
 * being yours, which is a different question and a different answer.
 *
 * Two of the three change standing directly. Filing a leave and coming back
 * from one are statements of fact about yourself that staff would otherwise be
 * transcribing from a DM, and both are reversible. Resigning is not, so it is a
 * request rather than an action — see `requestResignation`.
 */

/** Where a self-service change gets announced, if a channel is configured. */
export async function announce(
  client: Client,
  guildId: string,
  content: string,
  components: ActionRowBuilder<ButtonBuilder>[] = [],
): Promise<void> {
  const config = store.getConfig(guildId);
  const channelId = config.disciplinaryChannelId ?? config.personnelChannelId;
  if (!channelId) return;

  try {
    const channel = await client.channels.fetch(channelId);
    // A forum can't be posted into directly; personnel forums hold a thread per
    // person, and this is not about one record's thread.
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;

    await (channel as GuildTextBasedChannel).send({
      content,
      components,
      allowedMentions: { parse: [] },
    });
  } catch {
    // The audit entry is the durable record; this is the courtesy copy.
  }
}

// ---------------------------------------------------------------------------
// What they've earned
// ---------------------------------------------------------------------------

export interface EmploymentSummary {
  record: ApplicationRow;
  /** Earned so far in the period nobody has drafted yet. */
  accruing: { components: PayrollComponent[]; total: number; periodKey: string };
  /** On a run and settled. */
  paid: number;
  /** On a run that hasn't settled, or that failed. Genuinely owed. */
  owed: number;
  lines: ReturnType<typeof store.getPaymentsForUser>;
}

/**
 * Everything the employment page shows about money.
 *
 * Three separate figures, because they answer three different questions and
 * running them together would be misleading:
 *
 * - **Accruing** is this period's work, not yet drafted into a run. An estimate
 *   by nature: more attendance can still be recorded against it.
 * - **Owed** is on a drafted run and not settled. Real, and someone has to act.
 * - **Paid** is done.
 */
export function summarise(guildId: string, record: ApplicationRow): EmploymentSummary {
  const config = store.getConfig(guildId);
  const period = currentPeriod(config.treasuryPeriod);
  const lines = store.getPaymentsForUser(guildId, record.userId);

  let paid = 0;
  let owed = 0;
  for (const line of lines) {
    if (line.status === "paid") paid += line.amount;
    else owed += line.amount;
  }

  return {
    record,
    accruing: {
      ...earningsForMember(
        guildId,
        record,
        period.start,
        Math.min(period.end, Date.now()),
      ),
      periodKey: period.key,
    },
    paid,
    owed,
    lines,
  };
}

// ---------------------------------------------------------------------------
// Leave
// ---------------------------------------------------------------------------

export interface LeaveInput {
  kind: string;
  icReason: string;
  oocReason: string;
}

/**
 * Files a leave, a long-term leave, or a spell of reduced activity.
 *
 * One op for all three because they are one act — telling the organisation
 * what you can give it for a while — and splitting them would mean three
 * places for the auto-approval rule to drift apart in.
 *
 * Two reasons, both required. They answer different questions and the answers
 * are usually different: "family business out of town" is what the character
 * says, "exams until the 20th" is what the player means. Only the first is
 * ever read out.
 */
export async function fileLeave(
  client: Client,
  record: ApplicationRow,
  input: LeaveInput,
): Promise<OpResult<LeaveRequestRow>> {
  if (EMPLOYMENT_STATUS_META[record.employmentStatus].former) {
    return fail(
      "Your record shows you've already left, so there's nothing to file. Speak to management if that's wrong.",
    );
  }

  if (!isLeaveKind(input.kind)) return fail("Pick which one you're filing.");
  const meta = LEAVE_KIND_META[input.kind];

  const open = store.getOpenLeaveRequest(record.id);
  if (open) {
    return fail(
      open.state === "pending"
        ? `You've already asked for a ${LEAVE_KIND_META[open.kind].lower} and management haven't answered yet. Give them a chance before filing another.`
        : `You're already ${LEAVE_KIND_META[open.kind].onPhrase}. End that one first — \`/employment return\`, or the button on your dashboard.`,
    );
  }

  const icReason = input.icReason.trim();
  const oocReason = input.oocReason.trim();

  if (!icReason) return fail("We'll need an in-character reason.");
  if (!oocReason) {
    return fail(
      "We'll need an out-of-character reason too. Nobody else sees it, and it can be as short as you like.",
    );
  }
  if (icReason.length > 600 || oocReason.length > 600) {
    return fail("Keep each reason under 600 characters.");
  }

  const decision = decide(record, input.kind);

  const leave = store.createLeaveRequest({
    guildId: record.guildId,
    applicationId: record.id,
    userId: record.userId,
    kind: input.kind,
    icReason,
    oocReason,
    state: decision.state,
  });

  /*
   * Standing only moves once the request is actually running. A pending one
   * changes nothing at all — the member is still on the rota, still paid,
   * still expected — because until somebody has said yes, nothing has been
   * agreed and marking them away would be the bot deciding for them.
   */
  if (decision.state === "active") {
    await applyStanding(client, record, meta.standing, leave);
  }

  logAction(client, {
    guildId: record.guildId,
    actorId: record.userId,
    action: `employment.${input.kind}`,
    summary:
      decision.state === "active"
        ? `Filed a ${meta.lower}`
        : `Asked for a ${meta.lower}`,
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: [
      { name: "In character", value: icReason.slice(0, 1000) },
      { name: "Out of character", value: oocReason.slice(0, 1000) },
      ...(decision.hold
        ? [{ name: "Held for", value: decision.because }]
        : []),
    ],
  });

  await announceLeave(client, record, leave, decision.state === "pending");

  if (decision.state === "pending") {
    return ok(leave, [
      `**${meta.label}** filed and sent to management. \`#${leave.id}\`.`,
      decision.because,
      "**Nothing on your record has changed yet.** Carry on as normal until somebody comes back to you — you'll get a DM either way.",
    ]);
  }

  return ok(leave, [
    `**${meta.label}** filed. You're marked **${EMPLOYMENT_STATUS_META[meta.standing].label}**.`,
    ...runningNotes(input.kind),
    "Ended it with `/employment return`, or the button on your dashboard.",
  ]);
}

/** The standings that mean somebody is not currently on the rota as normal. */
const AWAY_STANDINGS: ApplicationRow["employmentStatus"][] = [
  "on_leave",
  "long_leave",
  "reduced",
];

/** Which kind a standing came from, for the fallback above. */
function standingKind(standing: ApplicationRow["employmentStatus"]): LeaveKind {
  if (standing === "long_leave") return "lt_loa";
  if (standing === "reduced") return "reduced";
  return "loa";
}

/** What being on this one actually means, day to day. */
function runningNotes(kind: LeaveKind): string[] {
  if (kind === "reduced") {
    return [
      "You're still on the rota and still paid for what you work — this only tells whoever writes it not to count on you for as much.",
    ];
  }
  return ["Payroll won't include you while you're away."];
}

/**
 * Moves the standing and records the move in the service history.
 *
 * Shared by filing and by approving, because from the record's point of view
 * those are the same event happening at different times.
 */
async function applyStanding(
  client: Client,
  record: ApplicationRow,
  standing: ApplicationRow["employmentStatus"],
  leave: LeaveRequestRow,
): Promise<ApplicationRow> {
  const previous = record.employmentStatus;
  const updated = store.updateApplication(record.id, {
    employmentStatus: standing,
  })!;

  /*
   * The actor is the member themselves, which is the point: the service
   * history should read "went on leave" rather than implying a manager filed
   * it. Where a manager approved it, their decision is on the request.
   */
  store.addPersonnelEvent(
    record.id,
    "status",
    EMPLOYMENT_STATUS_META[previous].label,
    EMPLOYMENT_STATUS_META[standing].label,
    record.userId,
    `${LEAVE_KIND_META[leave.kind].label} — ${leave.icReason}`.slice(0, 500),
  );

  await updatePersonnelRecord(client, updated);
  return updated;
}

/** Tells the staff channel, with the OOC half marked as such. */
async function announceLeave(
  client: Client,
  record: ApplicationRow,
  leave: LeaveRequestRow,
  waiting: boolean,
): Promise<void> {
  const meta = LEAVE_KIND_META[leave.kind];

  await announce(
    client,
    record.guildId,
    [
      waiting
        ? `${meta.emoji} <@${record.userId}> has **asked for** a ${meta.lower} — \`#${leave.id}\`, waiting on a decision.`
        : `${meta.emoji} <@${record.userId}> has filed a ${meta.lower}.`,
      `> ${leave.icReason}`,
      // Bracketed and labelled, because the channel above it is read in
      // character and this line is not.
      `(( **OOC:** ${leave.oocReason} ))`,
      waiting
        ? "Approve or decline it below, or on their record on the dashboard."
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
    /*
     * Buttons only on the ones that are waiting. Declining needs a reason, so
     * that button opens a modal; approving does not, because the common case
     * is a manager reading it and agreeing, and making them type "fine" first
     * is how a request sits for three days.
     */
    waiting
      ? [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(`${LEAVE_DECIDE_PREFIX}:${leave.id}:yes`)
              .setLabel("Approve")
              .setEmoji("✅")
              .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
              .setCustomId(`${LEAVE_DECIDE_PREFIX}:${leave.id}:no`)
              .setLabel("Decline")
              .setEmoji("🚫")
              .setStyle(ButtonStyle.Danger),
          ),
        ]
      : [],
  );
}

/**
 * Approves or declines one that was waiting.
 *
 * Staff acting on somebody else's record, so unlike everything else in this
 * file the caller has to have checked the `personnel` permission first.
 */
export async function decideLeave(
  client: Client,
  actorId: string,
  leave: LeaveRequestRow,
  approve: boolean,
  note: string | null,
): Promise<OpResult<LeaveRequestRow>> {
  if (leave.state !== "pending") {
    return fail(
      `That one is already **${LEAVE_STATE_META[leave.state].label.toLowerCase()}**, so there's nothing to decide.`,
    );
  }

  const record = store.getApplication(leave.applicationId);
  if (!record) return fail("The record that request belongs to has gone.");

  const meta = LEAVE_KIND_META[leave.kind];
  const trimmed = note?.trim() || null;

  if (!approve && !trimmed) {
    return fail("Say why you're declining it — they're told what you write.");
  }

  const now = Date.now();
  const updated = store.updateLeaveRequest(leave.id, {
    state: approve ? "active" : "declined",
    startedAt: approve ? now : null,
    decidedBy: actorId,
    decidedAt: now,
    decisionNote: trimmed,
  })!;

  if (approve) await applyStanding(client, record, meta.standing, updated);

  logAction(client, {
    guildId: leave.guildId,
    actorId,
    action: approve ? "employment.leave.approve" : "employment.leave.decline",
    summary: `${approve ? "Approved" : "Declined"} a ${meta.lower}`,
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: leave.userId,
    danger: !approve,
    details: trimmed ? [{ name: "Note", value: trimmed }] : [],
  });

  // Told directly, not left to notice. They were explicitly asked to carry on
  // as normal until somebody answered, so somebody has to answer.
  const user = await client.users.fetch(leave.userId).catch(() => null);
  await user
    ?.send({
      content: [
        approve
          ? `${meta.emoji} Your **${meta.lower}** has been approved.`
          : `Your **${meta.lower}** wasn't approved.`,
        trimmed ? `> ${trimmed}` : "",
        approve
          ? runningNotes(leave.kind)[0]
          : "Nothing on your record has changed. Speak to management if you need to.",
      ]
        .filter(Boolean)
        .join("\n"),
    })
    .catch(() => undefined);

  await announce(
    client,
    leave.guildId,
    approve
      ? `${meta.emoji} <@${leave.userId}>'s ${meta.lower} was approved by <@${actorId}>.`
      : `🚫 <@${leave.userId}>'s ${meta.lower} was declined by <@${actorId}>.${trimmed ? `\n> ${trimmed}` : ""}`,
  );

  return ok(updated, [
    approve
      ? `Approved. <@${leave.userId}> is marked **${EMPLOYMENT_STATUS_META[meta.standing].label}** and has been told.`
      : `Declined, and <@${leave.userId}> has been told. Their record is unchanged.`,
  ]);
}

export async function returnFromLeave(
  client: Client,
  record: ApplicationRow,
): Promise<OpResult<ApplicationRow>> {
  const open = store.getOpenLeaveRequest(record.id);

  if (open?.state === "pending") {
    return fail(
      "That request is still waiting on a decision, so there's nothing to come back from yet.",
    );
  }

  /*
   * The standing is the fallback, and it exists so nobody can be trapped away.
   *
   * The migration opens a request for everybody who was already on leave, so
   * this should never fire. Should is doing work there: if it ever did fire,
   * the alternative is a member whose record says they are away and who has
   * nothing to press, which is a worse thing to be right about.
   */
  const away = AWAY_STANDINGS.includes(record.employmentStatus);
  if (!open && !away) {
    return fail(
      `You aren't away — your record says **${EMPLOYMENT_STATUS_META[record.employmentStatus].label}**.`,
    );
  }

  const kind = open?.kind ?? standingKind(record.employmentStatus);
  const meta = LEAVE_KIND_META[kind];
  if (open) {
    store.updateLeaveRequest(open.id, { state: "ended", endedAt: Date.now() });
  }

  /*
   * Back to Probation if they never finished it, otherwise Active.
   *
   * Probation is held on the record apart from the standing, so a probie who
   * went on leave is still one when they come back — the leave paused it
   * rather than ending it. Anybody else goes to Active: the only other
   * standing you can step back from.
   */
  const back = isOnProbation(record) ? "probation" : "active";
  const updated = store.updateApplication(record.id, {
    employmentStatus: back,
    employmentEndedAt: null,
  })!;

  store.addPersonnelEvent(
    record.id,
    "status",
    EMPLOYMENT_STATUS_META[record.employmentStatus].label,
    EMPLOYMENT_STATUS_META[back].label,
    record.userId,
    `Ended their ${meta.lower}`,
  );

  logAction(client, {
    guildId: record.guildId,
    actorId: record.userId,
    action: "employment.return",
    summary: `Ended a ${meta.lower}`,
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: open
      ? [
          {
            name: "Ran for",
            value: `${daysSince(open.startedAt ?? open.requestedAt)} days`,
          },
        ]
      : [],
  });

  const filed = await updatePersonnelRecord(client, updated);
  await announce(
    client,
    record.guildId,
    `☀️ <@${record.userId}> is back — their ${meta.lower} has ended.`,
  );

  return ok(updated, [
    back === "probation"
      ? "Welcome back — you're back **on probation**, picking up where you left off, and payroll will include you."
      : "Welcome back — you're marked **active** again and payroll will include you.",
    ...(filed ? [] : ["*Your filed record couldn't be updated — staff have been told.*"]),
  ]);
}

// ---------------------------------------------------------------------------
// Resignation
// ---------------------------------------------------------------------------

/**
 * Asks to resign. Deliberately does **not** change their standing.
 *
 * Resigning strips the roles the job gave them, stamps a leaving date and takes
 * them off payroll, and none of that should happen because somebody pressed a
 * button — a misclick would be unrecoverable without a manager rebuilding the
 * record by hand. So this files the request, tells staff, and leaves the
 * decision with a person, exactly as an activity check does.
 */
export async function requestResignation(
  client: Client,
  record: ApplicationRow,
  reason: string | null,
): Promise<OpResult<ApplicationRow>> {
  if (EMPLOYMENT_STATUS_META[record.employmentStatus].former) {
    return fail("Your record already shows you as having left.");
  }

  const already = store
    .getPersonnelEvents(record.id)
    .some((event) => event.type === "note" && event.note?.startsWith(RESIGNATION_PREFIX));

  if (already) {
    return fail(
      "You've already asked to resign and staff haven't actioned it yet. Speak to them directly if it's urgent.",
    );
  }

  store.addPersonnelEvent(
    record.id,
    "note",
    null,
    null,
    record.userId,
    reason ? `${RESIGNATION_PREFIX} — ${reason}` : RESIGNATION_PREFIX,
  );

  logAction(client, {
    guildId: record.guildId,
    actorId: record.userId,
    action: "employment.resign",
    summary: "Asked to resign",
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    danger: true,
    details: reason ? [{ name: "Reason", value: reason }] : [],
  });

  await announce(
    client,
    record.guildId,
    [
      `📄 <@${record.userId}> has asked to resign.${reason ? `\n> ${reason}` : ""}`,
      `Nothing has changed on their record. Action it with \`/personnel status user:<@${record.userId}> status:Resigned\`.`,
    ].join("\n"),
  );

  return ok(record, [
    "Your request has been passed to management. **Nothing on your record has changed yet** — somebody will action it and speak to you.",
    ...(reason ? [] : ["*You didn't give a reason, which is fine, but they may ask.*"]),
  ]);
}

/** Whether a record carries a resignation request nobody has actioned. */
export function hasOpenResignation(record: ApplicationRow): boolean {
  if (EMPLOYMENT_STATUS_META[record.employmentStatus].former) return false;
  return store
    .getPersonnelEvents(record.id)
    .some((event) => event.type === "note" && event.note?.startsWith(RESIGNATION_PREFIX));
}

/** A one-line reading of what they're owed, shared by both surfaces. */
export function describeMoney(summary: EmploymentSummary): string[] {
  return [
    `**Paid to date:** ${formatMoney(summary.paid)}`,
    `**Owed on drafted runs:** ${formatMoney(summary.owed)}`,
    `**Accruing this ${summary.accruing.periodKey}:** ${formatMoney(summary.accruing.total)} *(estimate — more attendance can still be recorded)*`,
  ];
}
