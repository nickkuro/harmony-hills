import {
  ChannelType,
  EmbedBuilder,
  type Client,
  type ForumChannel,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "./db/store.js";
import { env } from "./config.js";
import { boundsForKey } from "./periods.js";
import { formatMoney } from "./treasury.js";
import { sanitiseThreadName } from "./naming.js";
import type { GuildConfig, PayrollRunRow } from "./types.js";

/**
 * Saying, in the open, that payroll has gone out.
 *
 * Settling a run used to be a private act: the person who did it saw an
 * ephemeral reply, the audit log got a line nobody reads daily, and everybody
 * else found out by noticing money in their account — or by asking. For an
 * organisation where being paid is the deal, "has payroll been done?" deserves
 * an answer somebody can point at rather than a question asked in three
 * channels every month.
 *
 * Deliberately not the payslip. It carries the period, the headcount and the
 * total, which are the organisation's figures; what any one person was paid is
 * on their own record and stays there.
 */

/** A run that has just been settled, and how. */
export interface SettlementNotice {
  run: PayrollRunRow;
  /** Who settled it. */
  actorId: string;
  /** How, in words: the CSV upload or a Fleeca send. */
  method: string;
}

/** The period in words where the key can be read, and the key where it can't. */
function periodName(run: PayrollRunRow): string {
  return boundsForKey(run.period, run.periodKey)?.label ?? run.periodKey;
}

export function buildSettlementEmbed(
  notice: SettlementNotice,
  config: GuildConfig,
): EmbedBuilder {
  const { run } = notice;

  /*
   * Counted from the lines rather than from the run.
   *
   * `headcount` is what the run was drafted for, which is not what was paid
   * once a transfer bounces — and a run half-paid on one attempt and finished
   * on a second would otherwise report the second attempt's figures as though
   * they were the whole month's. The lines know the truth in every case.
   */
  const payments = store.getPayrollPayments(run.id);
  const paidLines = payments.filter((payment) => payment.status === "paid");
  const failed = payments.filter((payment) => payment.status === "failed").length;
  const total = paidLines.reduce((sum, payment) => sum + payment.amount, 0);

  const lines = [
    `**${paidLines.length === 1 ? "1 person" : `${paidLines.length} people`}** paid, **${formatMoney(total)}** in total.`,
    `Settled by <@${notice.actorId}> — ${notice.method}.`,
  ];

  if (failed > 0) {
    lines.push(
      "",
      `⚠️ **${failed === 1 ? "One transfer" : `${failed} transfers`} didn't go through** and ${failed === 1 ? "is" : "are"} still owed. Whoever is missing hasn't been forgotten; the next run picks them up.`,
    );
  }

  if (env.web) {
    lines.push("", `[The run, in full](${env.web.publicUrl}/treasury/${run.id})`);
  }

  return new EmbedBuilder()
    .setTitle(`💷 Payroll is done — ${periodName(run)}`)
    .setDescription(lines.join("\n"))
    .setColor(failed > 0 ? 0xd8993a : 0x16a34a)
    .setFooter({ text: `${config.organisationName} • Run #${run.id}` })
    .setTimestamp(run.paidAt ?? Date.now());
}

/**
 * Posts the notice, if there is anywhere to post it.
 *
 * Never throws and never reports back. Payroll has already been settled by the
 * time this runs, and a channel somebody deleted must not turn a completed pay
 * run into an error message on the screen of the person who completed it.
 */
export async function announceRunSettled(
  client: Client,
  notice: SettlementNotice,
): Promise<void> {
  const config = store.getConfig(notice.run.guildId);
  if (!config.payrollChannelId) return;

  try {
    const channel = await client.channels.fetch(config.payrollChannelId);
    if (!channel) return;

    const embed = buildSettlementEmbed(notice, config);

    if (channel.type === ChannelType.GuildForum) {
      // A thread per run: a forum of them is a year of payroll, in order,
      // each with somewhere to ask about its own month.
      await (channel as ForumChannel).threads.create({
        name: sanitiseThreadName(
          `Payroll — ${periodName(notice.run)}`,
          `Payroll run ${notice.run.id}`,
        ),
        message: { embeds: [embed], allowedMentions: { parse: [] } },
        reason: "Payroll settled",
      });
      return;
    }

    if (channel.isTextBased() && !channel.isDMBased()) {
      await (channel as GuildTextBasedChannel).send({
        embeds: [embed],
        // Nobody is pinged. The person settling it is named in the body, and a
        // mention there would ping them for their own work.
        allowedMentions: { parse: [] },
      });
    }
  } catch (error) {
    console.error("[payroll] couldn't post the settlement notice", error);
  }
}
