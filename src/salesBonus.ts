import { getDatabase } from "./db/schema.js";
import * as store from "./db/store.js";
import { getSalesBonusSettings, takingsFor, type SalesBonusSettings } from "./db/salesBonusStore.js";
import { moneyIn, type InLine } from "./moneyReport.js";
import { trackIsPaid, trackLabel } from "./tracks.js";
import { EMPTY_POSITION_PAY, PAYABLE_STANDINGS, type ApplicationRow, type GuildConfig, type PayrollComponent } from "./types.js";

/**
 * The sales bonus: a share of what the market takes during each opening,
 * paid to the people who ran it.
 *
 * An opening is a shift (and, if set, an event) that wasn't cancelled. The
 * bot reads the bank balance as it starts and as it ends; afterwards staff
 * count what the till took and enter it, with a screenshot of the till. That
 * counted figure is what the bonus is paid on. The balance change, and the
 * payment-link payments the bank reported during it, sit beside it as a
 * check: the bank's payment list misses money wired straight to the account,
 * and the balance moves for payroll, refunds and anything else, so neither
 * is the takings on its own.
 *
 * Each position has a share on the pay scale (General Manager 30%, say).
 * Whoever holds it and is recorded as having worked the opening earns that
 * share of the count, split equally where more than one of them worked it,
 * unless the settings say each takes the full share. An opening not counted
 * yet pays nothing until it is.
 *
 * Paid on the payroll run for the period the opening started in, on its own
 * line, outside every ceiling: it's commission, not attendance pay.
 */

/** How long after an opening starts or ends a balance still counts as read then. */
export const BALANCE_GRACE_MS = 10 * 60_000;

/** Whether a balance was read when it should have been, rather than for an earlier time. */
export const readOnTime = (at: number | null, due: number): boolean =>
  at !== null && at >= due - 60_000 && at <= due + BALANCE_GRACE_MS;

export interface BonusWorker {
  userId: string;
  name: string;
  /** The position the share comes from, or null for somebody without one. */
  position: string | null;
  /** The share, in percent. 0 for somebody whose position has none. */
  percent: number;
  /** What they earn from this opening, in whole dollars. */
  amount: number;
  /** How many of their position worked it, the share being divided between them. */
  sharedWith: number;
}

export interface BonusOpening {
  shiftId: number;
  title: string;
  kind: string;
  startsAt: number;
  endsAt: number;
  /** The payment-link payments the bank reported during it, as a check. */
  payments: InLine[];
  linkTotal: number;
  /** The bank balance at its start and its end, where the bot read them on time. */
  startBalance: number | null;
  endBalance: number | null;
  /** End less start, where both were read. */
  balanceChange: number | null;
  /** What staff counted it took, or null for not counted yet. */
  counted: number | null;
  countedBy: string | null;
  countedAt: number | null;
  note: string | null;
  hasTill: boolean;
  /** What the bonus is paid on: the count, or 0 until there is one. */
  sales: number;
  workers: BonusWorker[];
  /** What it pays out in bonus in all. */
  paid: number;
}

export interface BonusTotal {
  userId: string;
  name: string;
  position: string | null;
  percent: number;
  /** Openings they earned from. */
  openings: number;
  /** The sales of those openings. */
  sales: number;
  amount: number;
  /** Whether any of it was a share divided with somebody else. */
  shared: boolean;
}

export interface BonusPeriod {
  settings: SalesBonusSettings;
  openings: BonusOpening[];
  /** Per person, for payroll. */
  totals: Map<string, BonusTotal>;
  /** Every opening's count, added up. */
  sales: number;
  paid: number;
  /** Openings over and not counted yet, so paying no bonus. */
  uncounted: number;
}

/** "30%", "12.5%". */
export function formatPercent(percent: number): string {
  return `${Number(percent.toFixed(2))}%`;
}

/** The record somebody is paid on, and the share and position it gives them. */
function shareOf(config: GuildConfig, record: ApplicationRow): { percent: number; position: string } {
  const main = record.currentPosition ?? trackLabel(record.track);
  const mainShare = (config.positionPay[main] ?? EMPTY_POSITION_PAY).salesShare;
  const second = record.alsoPosition && record.alsoPosition !== main ? record.alsoPosition : null;
  const secondShare = second ? (config.positionPay[second] ?? EMPTY_POSITION_PAY).salesShare : 0;
  return second && secondShare > mainShare ? { percent: secondShare, position: second } : { percent: mainShare, position: main };
}

function nameOf(record: ApplicationRow): string {
  const answers = store.getAnswerMap(record.id);
  return [answers.get("first_name"), answers.get("surname")].filter(Boolean).join(" ") || `Member ${record.userId}`;
}

/**
 * Every opening that started in a window, with its sales and who earns what.
 * Changes nothing.
 */
export function salesBonusFor(guildId: string, since: number, until: number): BonusPeriod {
  const settings = getSalesBonusSettings(guildId);
  const config = store.getConfig(guildId);
  const empty: BonusPeriod = { settings, openings: [], totals: new Map(), sales: 0, paid: 0, uncounted: 0 };
  if (settings.kinds.length === 0) return empty;

  const database = getDatabase();
  const shifts = database
    .prepare(
      `SELECT id, title, kind, starts_at, duration_minutes FROM shifts
        WHERE guild_id = ? AND state != 'cancelled' AND kind IN (${settings.kinds.map(() => "?").join(", ")})
          AND starts_at >= ? AND starts_at < ?
        ORDER BY starts_at, id`,
    )
    .all(guildId, ...settings.kinds, since, until) as { id: number; title: string; kind: string; starts_at: number; duration_minutes: number }[];
  if (shifts.length === 0) return empty;

  const takings = takingsFor(shifts.map((shift) => shift.id));
  const openings: BonusOpening[] = shifts.map((shift) => {
    const startsAt = shift.starts_at;
    const endsAt = startsAt + shift.duration_minutes * 60_000;
    const taken = takings.get(shift.id);
    const startBalance = taken && readOnTime(taken.startAt, startsAt) ? taken.startBalance : null;
    const endBalance = taken && readOnTime(taken.endAt, endsAt) ? taken.endBalance : null;
    return {
      shiftId: shift.id,
      title: shift.title,
      kind: shift.kind,
      startsAt,
      endsAt,
      payments: [],
      linkTotal: 0,
      startBalance,
      endBalance,
      balanceChange: startBalance !== null && endBalance !== null ? endBalance - startBalance : null,
      counted: taken?.counted ?? null,
      countedBy: taken?.countedBy ?? null,
      countedAt: taken?.countedAt ?? null,
      note: taken?.note ?? null,
      hasTill: taken?.hasTill ?? false,
      sales: taken?.counted ?? 0,
      workers: [],
      paid: 0,
    };
  });

  // Each payment to the first opening it falls in, as a check beside the count.
  const counted = new Set<string>(settings.sources);
  const from = openings[0]!.startsAt;
  const to = Math.max(...openings.map((opening) => opening.endsAt));
  for (const payment of moneyIn(guildId, from, to)) {
    if (!counted.has(payment.source)) continue;
    const opening = openings.find((candidate) => payment.at >= candidate.startsAt && payment.at < candidate.endsAt);
    if (!opening) continue;
    opening.payments.push(payment);
    opening.linkTotal += payment.amount;
  }

  // Who worked each one: present or late, and not on another organisation's behalf.
  const attendance = database
    .prepare(
      `SELECT shift_id, user_id FROM shift_attendance
        WHERE shift_id IN (${openings.map(() => "?").join(", ")})
          AND status IN ('present', 'late') AND as_agency IS NULL`,
    )
    .all(...openings.map((opening) => opening.shiftId)) as { shift_id: number; user_id: string }[];

  // One payable record a person: the one payroll pays them on.
  const records = new Map<string, ApplicationRow>();
  for (const record of store.getRoster(guildId)) {
    if (!trackIsPaid(record.track) || !PAYABLE_STANDINGS.includes(record.employmentStatus)) continue;
    if (!records.has(record.userId)) records.set(record.userId, record);
  }

  const totals = new Map<string, BonusTotal>();
  for (const opening of openings) {
    const here = attendance.filter((row) => row.shift_id === opening.shiftId).map((row) => row.user_id);
    const workers = here.map((userId): BonusWorker => {
      const record = records.get(userId);
      if (!record) return { userId, name: `Member ${userId}`, position: null, percent: 0, amount: 0, sharedWith: 0 };
      const share = shareOf(config, record);
      return { userId, name: nameOf(record), position: share.position, percent: share.percent, amount: 0, sharedWith: 0 };
    });

    for (const worker of workers) {
      if (worker.percent <= 0 || opening.sales <= 0) continue;
      const alongside = workers.filter((other) => other.percent > 0 && other.position === worker.position).length;
      worker.sharedWith = settings.split ? alongside : 1;
      // Rounded down: a dollar short beats paying out more than the share.
      worker.amount = Math.floor((opening.sales * worker.percent) / 100 / worker.sharedWith);
    }

    opening.workers = workers.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
    opening.paid = workers.reduce((sum, worker) => sum + worker.amount, 0);

    for (const worker of workers) {
      if (worker.amount <= 0) continue;
      const total = totals.get(worker.userId) ?? {
        userId: worker.userId,
        name: worker.name,
        position: worker.position,
        percent: worker.percent,
        openings: 0,
        sales: 0,
        amount: 0,
        shared: false,
      };
      total.openings += 1;
      total.sales += opening.sales;
      total.amount += worker.amount;
      total.shared ||= worker.sharedWith > 1;
      totals.set(worker.userId, total);
    }
  }

  return {
    settings,
    openings,
    totals,
    sales: openings.reduce((sum, opening) => sum + opening.sales, 0),
    paid: openings.reduce((sum, opening) => sum + opening.paid, 0),
    uncounted: openings.filter((opening) => opening.counted === null && opening.endsAt <= Date.now()).length,
  };
}

/** Somebody's bonus as a payslip line. */
export function bonusComponent(total: BonusTotal): PayrollComponent {
  const openings = total.openings === 1 ? "1 opening" : `${total.openings} openings`;
  return {
    label: "Sales bonus",
    count: total.openings,
    rate: total.amount,
    gross: total.amount,
    amount: total.amount,
    cappedAt: null,
    detail: `${formatPercent(total.percent)} of the counted takings of ${openings}${total.shared ? ", shared with others who worked them" : ""}`,
  };
}
