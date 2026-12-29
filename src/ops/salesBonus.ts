import { ChannelType, EmbedBuilder, type Client, type ForumChannel, type GuildTextBasedChannel } from "discord.js";
import * as store from "../db/store.js";
import * as bonusStore from "../db/salesBonusStore.js";
import {
  AUTO_MODES,
  OPENING_KINDS,
  SALE_SOURCES,
  type AutoMode,
  type OpeningKind,
  type SaleSource,
  type SalesBonusSettings,
} from "../db/salesBonusStore.js";
import { logAction } from "../audit.js";
import { currentPeriod, resolvePeriod, type PeriodBounds } from "../periods.js";
import { isFleecaConfigured } from "../fleeca.js";
import { formatMoney } from "../treasury.js";
import { formatMoment } from "../dates.js";
import { sanitiseThreadName } from "../naming.js";
import { env } from "../config.js";
import { draftRun, payRun } from "./treasury.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * The sales bonus's settings, and payroll on a timer.
 *
 * Once a pay period has ended, and a few hours more so the last openings'
 * attendance is in, the timer drafts that period's run: wages and sales
 * bonus together, by the same rules as drafting it by hand. Set to send, it
 * then pays the run through Fleeca. Either way it says so in the payroll
 * channel. Each period is dealt with once, and a period somebody already has
 * a draft open for is left to them.
 */

export const MAX_DELAY_HOURS = 72;

export interface SettingsTyped {
  kinds: string[];
  sources: string[];
  split: boolean;
  auto: string;
  delayHours: string;
}

export function saveSettings(
  client: Client,
  actorId: string,
  guildId: string,
  input: SettingsTyped,
  now = Date.now(),
): OpResult<SalesBonusSettings> {
  const kinds = OPENING_KINDS.filter((kind) => input.kinds.includes(kind));
  if (kinds.length === 0) return fail("Pick at least one kind of opening: shifts, events or both.");
  const sources = SALE_SOURCES.filter((source) => input.sources.includes(source));
  if (sources.length === 0) return fail("Pick at least one kind of money to count as sales.");
  if (!(AUTO_MODES as readonly string[]).includes(input.auto)) return fail("Pick how payroll should run.");
  const auto = input.auto as AutoMode;
  const delay = input.delayHours.trim() === "" ? 12 : Number(input.delayHours);
  if (!Number.isInteger(delay) || delay < 0 || delay > MAX_DELAY_HOURS) {
    return fail(`How long to wait has to be a whole number of hours, from 0 to ${MAX_DELAY_HOURS}.`);
  }
  if (auto === "pay" && !isFleecaConfigured()) {
    return fail("Sending payroll needs a Fleeca API key, and none is set. Choose drafting it instead, or add the key first.");
  }

  const before = bonusStore.getSalesBonusSettings(guildId);
  bonusStore.saveSalesBonusSettings(
    { guildId, kinds: kinds as OpeningKind[], sources: sources as SaleSource[], split: input.split, auto, autoDelayHours: delay },
    actorId,
  );

  const notes = ["Saved the sales bonus settings."];
  const config = store.getConfig(guildId);
  if (before.auto === "off" && auto !== "off") {
    // Turning it on never reaches back: the period that already ended is the
    // humans' to pay, and the first automatic run is for the one under way.
    const last = resolvePeriod(config.treasuryPeriod, "last", now);
    if (last) bonusStore.setAutoLastPeriod(guildId, last.key);
    const next = currentPeriod(config.treasuryPeriod, now);
    notes.push(
      `The first automatic run is for **${next.label}**, ${formatMoment(next.end + delay * 3_600_000)} UTC. ${
        auto === "pay" ? "It will be sent through Fleeca." : "It will be drafted for somebody to check and pay."
      }`,
    );
    if (!config.payrollChannelId) notes.push("Set a payroll channel (Settings → Channels) to hear when it has run.");
  }

  logAction(client, {
    guildId,
    actorId,
    action: "treasury.bonus.settings",
    summary: `Changed the sales bonus settings: ${kinds.join(" and ")} count, ${input.split ? "shares split" : "each takes the full share"}, payroll ${
      auto === "off" ? "by hand" : auto === "draft" ? "drafted automatically" : "sent automatically"
    }`,
    level: "important",
    danger: before.auto !== "pay" && auto === "pay",
  });
  return ok(bonusStore.getSalesBonusSettings(guildId), notes);
}

// --- The timer -------------------------------------------------------------------------

async function post(client: Client, guildId: string, title: string, lines: string[], colour: number): Promise<void> {
  const channelId = store.getConfig(guildId).payrollChannelId;
  if (!channelId) return;
  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel) return;
    const embed = new EmbedBuilder().setTitle(title).setDescription(lines.join("\n").slice(0, 4000)).setColor(colour);
    if (channel.type === ChannelType.GuildForum) {
      await (channel as ForumChannel).threads.create({
        name: sanitiseThreadName(title, "Payroll"),
        message: { embeds: [embed], allowedMentions: { parse: [] } },
      });
    } else if (channel.isTextBased() && !channel.isDMBased()) {
      await (channel as GuildTextBasedChannel).send({ embeds: [embed], allowedMentions: { parse: [] } });
    }
  } catch (error) {
    console.error("[payroll] couldn't post about the automatic run", error);
  }
}

const runLink = (id: number): string => (env.web ? `\n[The run](${env.web.publicUrl}/treasury/${id})` : "");

/** Drafts, and where set sends, one period's run. What happened, in a line, for tests and logs. */
export async function runAutomatically(client: Client, guildId: string, bounds: PeriodBounds, mode: AutoMode): Promise<string> {
  const actorId = client.user?.id ?? "automatic";

  const openDraft = store.getPayrollRuns(guildId, 100).find((run) => run.periodKey === bounds.key && run.state !== "paid");
  if (openDraft) {
    await post(
      client,
      guildId,
      `Payroll — ${bounds.label}`,
      [`There's already a draft for ${bounds.label} (run #${openDraft.id}), so I've left it for whoever is working on it.${runLink(openDraft.id)}`],
      0xe5ad45,
    );
    return "left the open draft";
  }

  const drafted = await draftRun(client, actorId, guildId, bounds.key);
  if (!drafted.ok) {
    await post(client, guildId, `Payroll — ${bounds.label}`, [`I couldn't draft payroll for ${bounds.label}: ${drafted.reason}`], 0x9c3b25);
    return "couldn't draft";
  }
  const { run, stored } = drafted.value;
  if (!stored) return "nothing to pay";

  const flagged = run.excluded.length > 0 ? `\n${run.excluded.length} left out and worth a look (no routing number, or nothing earned).` : "";
  const bonusTotal = run.payable.reduce(
    (sum, line) => sum + line.components.filter((part) => part.label === "Sales bonus").reduce((s, part) => s + part.amount, 0),
    0,
  );
  const bonusLine = bonusTotal > 0 ? `, of which **${formatMoney(bonusTotal)}** is sales bonus` : "";

  if (mode === "draft" || !isFleecaConfigured()) {
    await post(
      client,
      guildId,
      `Payroll drafted — ${bounds.label}`,
      [
        `**${run.payable.length === 1 ? "1 person" : `${run.payable.length} people`}**, **${formatMoney(run.totalAmount)}**${bonusLine}. Check it and pay it from the dashboard.${flagged}`,
        ...(mode === "pay" ? ["It was set to send through Fleeca, but no API key is set any more, so it's waiting as a draft."] : []),
      ].map((line, index) => (index === 0 ? line + runLink(stored.id) : line)),
      0xe5ad45,
    );
    return "drafted";
  }

  const paid = await payRun(client, actorId, stored);
  if (!paid.ok) {
    await post(
      client,
      guildId,
      `Payroll not sent — ${bounds.label}`,
      [`It's drafted (run #${stored.id}), but sending it failed: ${paid.reason}${runLink(stored.id)}`],
      0x9c3b25,
    );
    return "send failed";
  }
  // payRun announces the settlement itself; this only adds what went wrong, and the bonus.
  if (paid.value.failed > 0 || bonusTotal > 0) {
    await post(
      client,
      guildId,
      `Sent automatically — ${bounds.label}`,
      [
        ...(bonusTotal > 0 ? [`Included **${formatMoney(bonusTotal)}** of sales bonus.`] : []),
        ...(paid.value.failed > 0 ? [`⚠️ ${paid.value.failed} didn't go through and are still owed:`, ...paid.value.failures] : []),
      ].map((line, index, all) => (index === all.length - 1 ? line + runLink(stored.id) : line)),
      paid.value.failed > 0 ? 0x9c3b25 : 0x2f8a4c,
    );
  }
  return paid.value.failed > 0 ? "sent, some failed" : "sent";
}

/** Each minute: any server whose last period ended long enough ago gets its run. */
export async function sweepAutoPayroll(client: Client, now = Date.now()): Promise<void> {
  for (const guildId of client.guilds.cache.keys()) {
    const settings = bonusStore.getSalesBonusSettings(guildId);
    if (settings.auto === "off") continue;
    const bounds = resolvePeriod(store.getConfig(guildId).treasuryPeriod, "last", now);
    if (!bounds || settings.autoLastPeriod === bounds.key) continue;
    if (now < bounds.end + settings.autoDelayHours * 3_600_000) continue;
    // Claimed before anything happens, so it is done once even across a restart.
    if (!bonusStore.claimAutoPeriod(guildId, bounds.key)) continue;
    const outcome = await runAutomatically(client, guildId, bounds, settings.auto);
    console.log(`[payroll] automatic run for ${bounds.key}: ${outcome}`);
  }
}
