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
import { getBalance, isFleecaConfigured } from "../fleeca.js";
import { sniffImage, MAX_IMAGE_BYTES } from "../public/images.js";
import { BALANCE_GRACE_MS, readOnTime, salesBonusFor } from "../salesBonus.js";
import { periodKeyFor } from "../periods.js";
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
  // Which payments are shown as a check beside each count. Kept as they were where the form doesn't say.
  const picked = SALE_SOURCES.filter((source) => input.sources.includes(source));
  const sources = picked.length > 0 ? picked : bonusStore.getSalesBonusSettings(guildId).sources;
  if (!(AUTO_MODES as readonly string[]).includes(input.auto)) return fail("Pick how payroll should run.");
  const auto = input.auto as AutoMode;
  const delay = input.delayHours.trim() === "" ? 24 : Number(input.delayHours);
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

  const uncounted = salesBonusFor(guildId, bounds.start, bounds.end).uncounted;
  const flagged =
    (run.excluded.length > 0 ? `\n${run.excluded.length} left out and worth a look (no routing number, or nothing earned).` : "") +
    (uncounted > 0
      ? `\n⚠️ ${uncounted === 1 ? "One opening wasn't" : `${uncounted} openings weren't`} counted, so no sales bonus was worked out for ${uncounted === 1 ? "it" : "them"}.`
      : "");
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
  if (paid.value.failed > 0 || bonusTotal > 0 || uncounted > 0) {
    await post(
      client,
      guildId,
      `Sent automatically — ${bounds.label}`,
      [
        ...(bonusTotal > 0 ? [`Included **${formatMoney(bonusTotal)}** of sales bonus.`] : []),
        ...(uncounted > 0
          ? [`⚠️ ${uncounted === 1 ? "One opening wasn't" : `${uncounted} openings weren't`} counted, so their bonus wasn't paid. Count them and pay it with **Send a payment**.`]
          : []),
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

// --- Takings: the balance at each end, and staff's count -----------------------------------

interface DueOpening {
  guildId: string;
  shiftId: number;
  title: string;
  kind: string;
  startsAt: number;
  endsAt: number;
}

/** Openings starting or ending about now, whose balance hasn't been read for it. */
function dueOpenings(guildId: string, kinds: string[], now: number): { start: DueOpening[]; end: DueOpening[] } {
  if (kinds.length === 0) return { start: [], end: [] };
  const rows = store
    .listShiftsBetween(guildId, now - 25 * 3_600_000 - BALANCE_GRACE_MS, now + 60_000)
    .filter((shift) => shift.state !== "cancelled" && kinds.includes(shift.kind));
  const start: DueOpening[] = [];
  const end: DueOpening[] = [];
  const taken = bonusStore.takingsFor(rows.map((shift) => shift.id));
  for (const shift of rows) {
    const opening = {
      guildId,
      shiftId: shift.id,
      title: shift.title,
      kind: shift.kind,
      startsAt: shift.startsAt,
      endsAt: shift.startsAt + shift.durationMinutes * 60_000,
    };
    const row = taken.get(shift.id);
    if (now >= opening.startsAt && now <= opening.startsAt + BALANCE_GRACE_MS && !readOnTime(row?.startAt ?? null, opening.startsAt)) {
      start.push(opening);
    }
    if (now >= opening.endsAt && now <= opening.endsAt + BALANCE_GRACE_MS && !readOnTime(row?.endAt ?? null, opening.endsAt)) {
      end.push(opening);
    }
  }
  return { start, end };
}

/**
 * Each minute: reads the bank balance for any opening starting or ending now,
 * one Fleeca call however many, and asks for the till to be counted when one
 * ends. A balance the bot was down for stays unread rather than read late.
 */
export async function sweepOpeningBalances(client: Client, now = Date.now()): Promise<void> {
  if (!isFleecaConfigured()) return;
  const due: { start: DueOpening[]; end: DueOpening[] } = { start: [], end: [] };
  for (const guildId of client.guilds.cache.keys()) {
    const found = dueOpenings(guildId, bonusStore.getSalesBonusSettings(guildId).kinds, now);
    due.start.push(...found.start);
    due.end.push(...found.end);
  }
  if (due.start.length === 0 && due.end.length === 0) return;

  const result = await getBalance();
  if (!result.ok) {
    console.error("[takings] couldn't read the balance:", result.error);
    return;
  }
  const balance = result.data.balance;
  for (const opening of due.start) bonusStore.recordBalance(opening.guildId, opening.shiftId, "start", balance, now);
  for (const opening of due.end) {
    bonusStore.recordBalance(opening.guildId, opening.shiftId, "end", balance, now);
    const row = bonusStore.getTakings(opening.shiftId);
    if (row?.endedPosted) continue;
    bonusStore.markEndedPosted(opening.shiftId);
    const start = row && readOnTime(row.startAt, opening.startsAt) ? row.startBalance : null;
    await postToSales(client, opening.guildId, `🧾 Count the till — ${opening.title}`, [
      `The opening has ended. The bank balance went from ${start === null ? "*(not read at the start)*" : `**${formatMoney(start)}**`} to **${formatMoney(balance)}**${
        start === null ? "" : `: **${signedMoney(balance - start)}**`
      }.`,
      "Count what the till took and enter it with a screenshot of the till. The sales bonus is paid on that figure.",
      ...(env.web ? [`[Count it](${env.web.publicUrl}/treasury/bonus/openings/${opening.shiftId})`] : []),
    ]);
  }
}

const signedMoney = (amount: number): string => (amount < 0 ? `−${formatMoney(-amount)}` : `+${formatMoney(amount)}`);

/** The sales channel where there is one, or payroll's. */
async function postToSales(client: Client, guildId: string, title: string, lines: string[]): Promise<void> {
  const config = store.getConfig(guildId);
  const channelId = config.donationChannelId ?? config.payrollChannelId;
  if (!channelId) return;
  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel) return;
    const embed = new EmbedBuilder().setTitle(title.slice(0, 256)).setDescription(lines.join("\n")).setColor(0xe5ad45);
    if (channel.type === ChannelType.GuildForum) {
      await (channel as ForumChannel).threads.create({
        name: sanitiseThreadName(title, "Count the till"),
        message: { embeds: [embed], allowedMentions: { parse: [] } },
      });
    } else if (channel.isTextBased() && !channel.isDMBased()) {
      await (channel as GuildTextBasedChannel).send({ embeds: [embed], allowedMentions: { parse: [] } });
    }
  } catch (error) {
    console.error("[takings] couldn't post the count reminder", error);
  }
}

/**
 * Staff's count of what an opening took, with a screenshot of the till.
 * The screenshot is needed the first time; after that a new one replaces it
 * only if given. Refused once the period it falls in has been paid, since
 * changing it then would change nothing anybody is paid.
 */
export function countTakings(
  client: Client,
  actorId: string,
  guildId: string,
  shiftId: number,
  input: { amount: string; note: string; till: Buffer | null },
  now = Date.now(),
): OpResult<number> {
  const shift = store.getShift(shiftId);
  const settings = bonusStore.getSalesBonusSettings(guildId);
  if (!shift || shift.guildId !== guildId || shift.state === "cancelled" || !(settings.kinds as string[]).includes(shift.kind)) {
    return fail("That isn't an opening.");
  }
  if (shift.startsAt > now) return fail("It hasn't started yet. Count it once it's over.");
  const config = store.getConfig(guildId);
  const periodKey = periodKeyFor(config.treasuryPeriod, shift.startsAt);
  if (store.getPayrollRuns(guildId, 100).some((run) => run.periodKey === periodKey && run.state === "paid")) {
    return fail("Payroll for that period has been paid, so the count can't change now. Pay any difference with **Send a payment**.");
  }

  const text = input.amount.replace(/[$,\s]/g, "");
  const amount = Number(text);
  if (text === "" || !Number.isInteger(amount) || amount < 0 || amount > 100_000_000) {
    return fail("Enter what the till took as a whole number of dollars.");
  }

  let till: { mime: string; bytes: Buffer } | null = null;
  if (input.till && input.till.length > 0) {
    if (input.till.length > MAX_IMAGE_BYTES) return fail("That screenshot is over 10 MB. Send a smaller one.");
    const image = sniffImage(input.till);
    if (!image) return fail("The screenshot has to be a PNG, JPEG or WebP picture.");
    till = { mime: image.mime, bytes: input.till };
  }
  const before = bonusStore.getTakings(shiftId);
  if (!till && !before?.hasTill) return fail("Add a screenshot of the till.");

  const note = input.note.trim().slice(0, 500) || null;
  bonusStore.recordCount(guildId, shiftId, { counted: amount, note, actorId, till });

  const start = before && readOnTime(before.startAt, shift.startsAt) ? before.startBalance : null;
  const endsAt = shift.startsAt + shift.durationMinutes * 60_000;
  const end = before && readOnTime(before.endAt, endsAt) ? before.endBalance : null;
  const change = start !== null && end !== null ? end - start : null;
  logAction(client, {
    guildId,
    actorId,
    action: "treasury.bonus.count",
    summary: `${before?.counted === null || before?.counted === undefined ? "Counted" : "Recounted"} the takings of "${shift.title}" (shift #${shift.id}): ${formatMoney(amount)}${
      change === null ? "" : `, the balance having moved ${signedMoney(change)}`
    }`,
    level: "important",
    details: before?.counted !== null && before?.counted !== undefined ? [{ name: "Was", value: formatMoney(before.counted) }] : undefined,
  });
  return ok(amount, [
    `Counted **${formatMoney(amount)}** for ${shift.title}.`,
    ...(change !== null && Math.abs(change - amount) >= Math.max(1000, amount * 0.1)
      ? [`The balance moved ${signedMoney(change)} over the same time. Worth a second look if nothing else came in or went out.`]
      : []),
  ]);
}
