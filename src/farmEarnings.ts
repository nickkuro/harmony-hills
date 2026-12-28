import { approvedBetween } from "./db/farmProofStore.js";
import type { PayrollComponent } from "./types.js";

/**
 * What approved farm jobs earned in a window, per person, for payroll and the
 * earnings on somebody's own page.
 *
 * A job pays whoever did it its own pay. Bringing others along earns a flat
 * bonus each: to the one who did it, and to everybody they brought. Payroll
 * only ever pays paid employees, so somebody off the payroll (an exempt owner)
 * brought along still earns the one who did it their bonus but draws nothing
 * themselves, and the same goes for one who does the job.
 *
 * Counted in the period the proof was approved in, so a job done late on the
 * last day and approved the next is paid in the next run, never twice.
 */
export interface FarmEarnings {
  jobs: number;
  jobPay: number;
  bonuses: number;
  bonusPay: number;
}

export function farmEarnings(guildId: string, since: number, until: number): Map<string, FarmEarnings> {
  const byUser = new Map<string, FarmEarnings>();
  const of = (userId: string) => {
    let entry = byUser.get(userId);
    if (!entry) {
      entry = { jobs: 0, jobPay: 0, bonuses: 0, bonusPay: 0 };
      byUser.set(userId, entry);
    }
    return entry;
  };
  for (const proof of approvedBetween(guildId, since, until)) {
    const doer = of(proof.doerId);
    doer.jobs += 1;
    doer.jobPay += proof.pay;
    if (proof.helpers.length > 0 && proof.bonus > 0) {
      doer.bonuses += 1;
      doer.bonusPay += proof.bonus;
      for (const helper of proof.helpers) {
        const entry = of(helper);
        entry.bonuses += 1;
        entry.bonusPay += proof.bonus;
      }
    }
  }
  return byUser;
}

/** Farm job pay as payslip lines: the jobs, and the bonuses, each on its own line. */
export function farmComponents(entry: FarmEarnings | undefined): PayrollComponent[] {
  if (!entry) return [];
  const lines: PayrollComponent[] = [];
  if (entry.jobPay > 0) {
    lines.push({
      label: "Farm jobs",
      count: entry.jobs,
      rate: Math.round(entry.jobPay / entry.jobs),
      gross: entry.jobPay,
      amount: entry.jobPay,
      cappedAt: null,
    });
  }
  if (entry.bonusPay > 0) {
    lines.push({
      label: "Farm job bonuses",
      count: entry.bonuses,
      rate: Math.round(entry.bonusPay / entry.bonuses),
      gross: entry.bonusPay,
      amount: entry.bonusPay,
      cappedAt: null,
    });
  }
  return lines;
}

/** Whether a payslip line is farm job pay, which the attendance floor never touches. */
export const isFarmLine = (label: string) => label === "Farm jobs" || label === "Farm job bonuses";
