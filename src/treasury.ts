import * as store from "./db/store.js";
import { trackIsPaid, trackLabel } from "./tracks.js";
import type { PeriodBounds } from "./periods.js";
import { bonusComponent, salesBonusFor } from "./salesBonus.js";
import {
  EMPTY_POSITION_PAY,
  PAYABLE_STANDINGS,
  type ApplicationRow,
  type GuildConfig,
  type PayrollComponent,
  type PayrollLine,
  type PayrollPaymentRow,
  type PayrollRun,
  type PositionPay,
  type TreasuryPeriod,
  type UnclaimedClosure,
} from "./types.js";

/**
 * Payroll.
 *
 * Pay is **earned per thing attended**, not a flat wage. Each position has a
 * rate per shift, per meeting and per event, plus a rate per application closed
 * for Human Resources, and each of those components has its own dollar ceiling
 * for the period. Somebody who worked one shift earns one shift's rate.
 *
 * Shifts and events share one ceiling because the agreed weekly maximum covers
 * them together; meetings are paid on top of it. Output is the CSV the GTA:W
 * banking app takes for a bulk transfer.
 */

/**
 * Applies a dollar ceiling to one component.
 *
 * `0` means uncapped, which is why this can't just be `Math.min`: a zero cap
 * would otherwise silently zero the component.
 */
function capped(gross: number, cap: number): { amount: number; cappedAt: number | null } {
  if (cap > 0 && gross > cap) return { amount: cap, cappedAt: cap };
  return { amount: gross, cappedAt: null };
}

/**
 * Works out what one person earned, and shows its working.
 *
 * The breakdown is returned rather than just the total so a payslip can be
 * justified line by line. Paying somebody a bare figure they can't check is
 * how payroll disputes start.
 */
/**
 * What somebody is paid at: their position's scale, or, for somebody who also
 * keeps a second job, the better of the two for each kind of work.
 *
 * Human Resources pays nothing a shift and Store Clerk nothing an application,
 * so an HR hire still working the tills is paid the Store Clerk rate for shifts
 * and the HR rate for applications, rather than losing one of them. The
 * ceilings take the higher of the two, not the sum: a second job is more of
 * the work, not a second wage.
 */
export function payFor(config: GuildConfig, record: ApplicationRow): PositionPay {
  const main = config.positionPay[record.currentPosition ?? trackLabel(record.track)] ?? EMPTY_POSITION_PAY;
  if (!record.alsoPosition || record.alsoPosition === record.currentPosition) return main;
  const second = config.positionPay[record.alsoPosition] ?? EMPTY_POSITION_PAY;
  return {
    shiftRate: Math.max(main.shiftRate, second.shiftRate),
    meetingRate: Math.max(main.meetingRate, second.meetingRate),
    eventRate: Math.max(main.eventRate, second.eventRate),
    applicationRate: Math.max(main.applicationRate, second.applicationRate),
    // A zero ceiling is no ceiling, so it wins over any number.
    attendanceCap: main.attendanceCap === 0 || second.attendanceCap === 0 ? 0 : Math.max(main.attendanceCap, second.attendanceCap),
    meetingCap: main.meetingCap === 0 || second.meetingCap === 0 ? 0 : Math.max(main.meetingCap, second.meetingCap),
    applicationCap: main.applicationCap === 0 || second.applicationCap === 0 ? 0 : Math.max(main.applicationCap, second.applicationCap),
    salesShare: Math.max(main.salesShare, second.salesShare),
  };
}

export function buildComponents(input: {
  pay: PositionPay;
  shifts: number;
  meetings: number;
  events: number;
  applications: number;
  /**
   * Attendance the board put outside the ceiling.
   *
   * Kept apart from the counts above rather than added to them, because these
   * are the whole of what the exemption means: they earn their full rate, they
   * are not limited by the cap, and — just as importantly — they do not fill
   * it up, so an ordinary week's shifts are still paid in full beside them.
   */
  exempt?: { shifts: number; meetings: number; events: number };
}): PayrollComponent[] {
  const { pay } = input;
  const exempt = input.exempt ?? { shifts: 0, meetings: 0, events: 0 };
  const components: PayrollComponent[] = [];

  // Shifts and events are one capped bucket, so they are computed together and
  // the ceiling is applied to the pair rather than to each in turn.
  const shiftGross = input.shifts * pay.shiftRate;
  const eventGross = input.events * pay.eventRate;
  const attendanceGross = shiftGross + eventGross;

  if (attendanceGross > 0) {
    const limited = capped(attendanceGross, pay.attendanceCap);
    // Where the cap bites, it is shown against the pair rather than being
    // apportioned back across two lines by a rule nobody agreed.
    const share = (gross: number): number =>
      attendanceGross === 0 ? 0 : (gross / attendanceGross) * limited.amount;

    if (shiftGross > 0) {
      components.push({
        label: "Shifts",
        count: input.shifts,
        rate: pay.shiftRate,
        gross: shiftGross,
        amount: Math.round(share(shiftGross)),
        cappedAt: limited.cappedAt,
      });
    }
    if (eventGross > 0) {
      components.push({
        label: "Events",
        count: input.events,
        rate: pay.eventRate,
        gross: eventGross,
        amount: Math.round(share(eventGross)),
        cappedAt: limited.cappedAt,
      });
    }

    // Rounding each share independently can drift a dollar off the ceiling, so
    // the last line absorbs the difference and the total stays exact.
    const paid = components.reduce((sum, line) => sum + line.amount, 0);
    const last = components[components.length - 1];
    if (last && paid !== limited.amount) {
      last.amount += limited.amount - paid;
    }
  }

  /*
   * Then whatever was exempted, on its own lines.
   *
   * On their own lines rather than folded into the ones above, because a
   * payslip that quietly exceeds the agreed ceiling is exactly the payslip
   * somebody will query. These say which part did it and why, and the run's
   * own flag on the shift says who decided.
   */
  addExempt("Shifts", exempt.shifts, pay.shiftRate);
  addExempt("Events", exempt.events, pay.eventRate);
  addExempt("Meetings", exempt.meetings, pay.meetingRate);

  function addExempt(label: string, count: number, rate: number): void {
    const gross = count * rate;
    if (gross <= 0) return;

    components.push({
      label: `${label} (outside the cap)`,
      count,
      rate,
      gross,
      amount: gross,
      cappedAt: null,
    });
  }

  const meetingGross = input.meetings * pay.meetingRate;
  if (meetingGross > 0) {
    const limited = capped(meetingGross, pay.meetingCap);
    components.push({
      label: "Meetings",
      count: input.meetings,
      rate: pay.meetingRate,
      gross: meetingGross,
      amount: limited.amount,
      cappedAt: limited.cappedAt,
    });
  }

  const applicationGross = input.applications * pay.applicationRate;
  if (applicationGross > 0) {
    const limited = capped(applicationGross, pay.applicationCap);
    components.push({
      label: "Applications",
      count: input.applications,
      rate: pay.applicationRate,
      gross: applicationGross,
      amount: limited.amount,
      cappedAt: limited.cappedAt,
    });
  }

  return components;
}

/** Column order the banking app expects. Do not reorder. */
const CSV_HEADER = "destination_routing,amount,comment";

/**
 * Builds a payment run for a calendar period without changing anything.
 *
 * Anyone already settled for this period in an earlier run is set aside rather
 * than listed again, so re-running after a partial payment doesn't pay twice.
 */
export function buildPayrollRun(
  guildId: string,
  bounds: PeriodBounds,
): PayrollRun {
  const config = store.getConfig(guildId);
  const period: TreasuryPeriod = config.treasuryPeriod;

  const since = bounds.start;
  // A period still in progress is measured up to now, not to its end date.
  const until = Math.min(bounds.end, Date.now());

  // Attendances per person per kind, bounded at both ends: a run for a
  // finished period must not pay for work done in the one still running.
  const totals = new Map(
    store.getAttendanceByKind(guildId, since, until).map((row) => [row.userId, row]),
  );

  // Applications closed in the window, grouped to whoever had claimed them.
  // A decision taken by somebody who hadn't claimed it earns nobody a fee
  // automatically — it is reported instead, for a manual payment.
  const closures = store.getClosedApplications(guildId, since, until);
  const closedByClaimer = new Map<string, number>();
  const mismatched: UnclaimedClosure[] = [];

  for (const closure of closures) {
    if (closure.claimedBy && closure.claimedBy === closure.closedBy) {
      closedByClaimer.set(
        closure.claimedBy,
        (closedByClaimer.get(closure.claimedBy) ?? 0) + 1,
      );
    } else {
      mismatched.push(closure);
    }
  }

  const alreadySettled = store.getPaidUserIdsForPeriod(guildId, bounds.key);

  // The sales bonus for the openings in the window, once for everybody.
  const bonus = salesBonusFor(guildId, since, until);
  const bonusCredited = new Set<string>();

  const payable: PayrollLine[] = [];
  const excluded: PayrollLine[] = [];
  const alreadyPaid: PayrollLine[] = [];

  for (const record of store.getRoster(guildId)) {
    // Salaries are for employees: the exempt owners draw none, so a run never sees them.
    if (!trackIsPaid(record.track)) continue;
    if (!PAYABLE_STANDINGS.includes(record.employmentStatus)) continue;

    const answers = store.getAnswerMap(record.id);
    const position = record.currentPosition ?? trackLabel(record.track);
    const name =
      [answers.get("first_name"), answers.get("surname")]
        .filter(Boolean)
        .join(" ") || `Member ${record.userId}`;

    const worked = totals.get(record.userId);
    const creditedMinutes = worked?.minutes ?? 0;
    const shiftCount = worked?.shift ?? 0;
    const meetingCount = worked?.meeting ?? 0;
    const eventCount = worked?.event ?? 0;
    // Everything attended, which is what "did they turn up at all" means now —
    // including whatever the board put outside the cap, since turning up is
    // turning up whichever bucket it was paid from.
    const shifts =
      shiftCount +
      meetingCount +
      eventCount +
      (worked?.shiftExempt ?? 0) +
      (worked?.meetingExempt ?? 0) +
      (worked?.eventExempt ?? 0);

    const pay = payFor(config, record);
    const earned = buildComponents({
      pay,
      shifts: shiftCount,
      meetings: meetingCount,
      events: eventCount,
      applications: closedByClaimer.get(record.userId) ?? 0,
      exempt: {
        shifts: worked?.shiftExempt ?? 0,
        meetings: worked?.meetingExempt ?? 0,
        events: worked?.eventExempt ?? 0,
      },
    });

    /*
     * The minutes floor gates **attendance** pay only.
     *
     * It was written for flat salaries, to stop a full wage going to somebody
     * who barely appeared. Pay is now proportional, so it mostly enforces
     * itself — but Human Resources earns per application with no attendance at
     * all, and applying the floor to their whole payslip would zero it.
     */
    const belowFloor = creditedMinutes < config.treasuryMinMinutes;

    /*
     * The sales bonus, on its own line. Not held back by the floor, because
     * it is only earned by working an opening; and paid to a person once,
     * however many files they hold.
     */
    const bonusTotal = bonusCredited.has(record.userId) ? undefined : bonus.totals.get(record.userId);
    if (bonusTotal) bonusCredited.add(record.userId);
    const bonusLine = bonusTotal ? [bonusComponent(bonusTotal)] : [];

    const components = [
      ...(belowFloor ? earned.filter((component) => component.label === "Applications") : earned),
      ...bonusLine,
    ];

    /*
     * A personal override replaces the attendance calculation rather than
     * adjusting it. Someone on an agreed personal figure is on that figure,
     * and quietly adding per-shift pay on top would pay them twice. The sales
     * bonus is commission rather than pay for turning up, so it still comes
     * on top.
     */
    const override = record.salaryOverride;
    const amount =
      override === null
        ? components.reduce((sum, component) => sum + component.amount, 0)
        : override + (bonusTotal?.amount ?? 0);

    const line: PayrollLine = {
      applicationId: record.id,
      userId: record.userId,
      name,
      position,
      amount,
      components: [
        ...(override === null
          ? components
          : [
              {
                label: "Agreed personal rate",
                count: 1,
                rate: override,
                gross: override,
                amount: override,
                cappedAt: null,
              },
              ...bonusLine,
            ]),
      ],
      routingNumber: record.routingNumber,
      creditedMinutes,
      shifts,
      excluded: null,
      unclaimedClosures: mismatched.filter(
        (closure) => closure.claimedBy === record.userId,
      ),
    };

    // Settled in an earlier run for this same period — never list them twice.
    if (alreadySettled.has(record.userId)) {
      alreadyPaid.push(line);
      continue;
    }

    /*
     * Order matters, and the two zero-pay cases are different problems.
     *
     * A position with no rates at all is a setup gap and nobody's fault; a
     * position with rates whose holder earned nothing simply didn't turn up.
     * Reporting both as "no salary configured" would send staff to fix a rates
     * table that was already right.
     */
    const hasRates =
      override !== null ||
      pay.shiftRate > 0 ||
      pay.meetingRate > 0 ||
      pay.eventRate > 0 ||
      pay.applicationRate > 0 ||
      pay.salesShare > 0;

    if (!hasRates) {
      excluded.push({ ...line, excluded: "no_salary" });
    } else if (amount <= 0) {
      excluded.push({ ...line, excluded: "no_work" });
    } else if (!record.routingNumber) {
      excluded.push({ ...line, excluded: "no_routing" });
    } else {
      payable.push(line);
    }
  }

  payable.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  excluded.sort((a, b) => a.name.localeCompare(b.name));

  return {
    period,
    since,
    until,
    periodKey: bounds.key,
    periodLabel: bounds.label,
    payable,
    excluded,
    alreadyPaid,
    totalAmount: payable.reduce((sum, line) => sum + line.amount, 0),
    unclaimedClosures: mismatched,
  };
}

/**
 * What one person has earned so far in a window, before any run is drafted.
 *
 * The same `buildComponents` the payroll run uses, so the figure somebody reads
 * on their own page is produced by the rules that will actually pay them. Only
 * the gathering differs — one person here, a map across the roster there —
 * because doing it per person inside the run would be a query each.
 *
 * An estimate, and labelled as one wherever it is shown: attendance recorded
 * after this is read will change it, and a personal rate replaces it entirely.
 */
export function earningsForMember(
  guildId: string,
  record: ApplicationRow,
  since: number,
  until: number,
): { components: PayrollComponent[]; total: number } {
  const config = store.getConfig(guildId);
  const bonusTotal = salesBonusFor(guildId, since, until).totals.get(record.userId);
  const bonusLine = bonusTotal ? [bonusComponent(bonusTotal)] : [];
  if (record.salaryOverride !== null) {
    const component: PayrollComponent = {
      label: "Agreed personal rate",
      count: 1,
      rate: record.salaryOverride,
      gross: record.salaryOverride,
      amount: record.salaryOverride,
      cappedAt: null,
    };
    return { components: [component, ...bonusLine], total: record.salaryOverride + (bonusTotal?.amount ?? 0) };
  }

  const worked = store
    .getAttendanceByKind(guildId, since, until)
    .find((row) => row.userId === record.userId);

  const applications = store
    .getClosedApplications(guildId, since, until)
    .filter(
      (closure) =>
        closure.claimedBy === record.userId && closure.closedBy === record.userId,
    ).length;

  const components = [
    ...buildComponents({
      pay: payFor(config, record),
      shifts: worked?.shift ?? 0,
      meetings: worked?.meeting ?? 0,
      events: worked?.event ?? 0,
      applications,
    }),
    ...bonusLine,
  ];

  return {
    components,
    total: components.reduce((sum, component) => sum + component.amount, 0),
  };
}

/** Escapes one CSV field, quoting only when it would otherwise break parsing. */
export function csvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Renders the bulk transfer CSV. Only payable lines are included — anything
 * flagged is deliberately left out so a run can't send money to a blank
 * routing number.
 */
export function buildPayrollCsv(run: PayrollRun): string {
  const rows = run.payable.map((line) =>
    [
      csvField(line.routingNumber ?? ""),
      csvField(String(line.amount)),
      csvField(paymentReason(line, run.periodKey)),
    ].join(","),
  );

  // A trailing newline keeps the file well-formed for strict parsers.
  return [CSV_HEADER, ...rows].join("\n") + "\n";
}

/**
 * The period, as the bank statement should carry it: year then number.
 *
 * `2026-W33` becomes `202633` and `2026-07` becomes `202607`. Both are already
 * zero-padded where they are made, so stripping what isn't a digit is the
 * whole of it — and a weekly and a monthly run can never collide, because a
 * month is never a week number.
 */
export function periodStamp(periodKey: string): string {
  return periodKey.replace(/\D/g, "");
}

/**
 * What one payment is for, in the words the bank will show.
 *
 * Two kinds and no others: work on the roster is SALARY, and handling
 * applications is APPLICATION. Somebody whose pay is entirely for the
 * applications they processed is paid for that; anybody else is paid a salary
 * that may happen to include some.
 *
 * Worked out once, when the run is drafted, and written down with the payment.
 * Both ways of paying then read the same string, rather than the CSV and
 * Fleeca each describing the same transfer differently — which is what they
 * did before, one saying "Salary - John Doe" and the other the organisation's
 * name and the period.
 */
export function paymentReason(
  line: Pick<PayrollLine, "components">,
  periodKey: string,
): string {
  const earning = line.components.filter((part) => part.amount > 0);
  const applicationsOnly =
    earning.length > 0 && earning.every((part) => part.label === "Applications");

  return `${applicationsOnly ? "APPLICATION" : "SALARY"} - ${periodStamp(periodKey)}`;
}


/**
 * The same CSV, rebuilt from a run that was already stored.
 *
 * Deliberately not a fresh `buildPayrollRun`: attendance keeps being recorded
 * after a run is drafted, so recomputing would hand back a file that no longer
 * matches the run it claims to be. The stored payments are the run.
 */
export function buildStoredRunCsv(
  payments: PayrollPaymentRow[],
  periodKey: string,
): string {
  const rows = payments.map((payment) =>
    [
      csvField(payment.routingNumber ?? ""),
      csvField(String(payment.amount)),
      // Written when the run was drafted. A run from before payments carried
      // one falls back to the plain salary line for its period.
      csvField(payment.reason ?? `SALARY - ${periodStamp(periodKey)}`),
    ].join(","),
  );

  return [CSV_HEADER, ...rows].join("\n") + "\n";
}

export function csvFileName(run: PayrollRun): string {
  return `bulk_transfer_${run.periodKey}.csv`;
}

/** Formats whole dollars as `$1,234`. */
export function formatMoney(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}
