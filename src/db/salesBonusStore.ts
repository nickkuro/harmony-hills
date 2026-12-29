import { getDatabase } from "./schema.js";

/**
 * How the sales bonus is worked out, and whether payroll runs itself.
 *
 * The share each position gets lives on the pay scale beside its rates; this
 * is everything else: what counts as an opening, what money counts as a sale,
 * whether a share is split between the people who worked an opening, and the
 * weekly run.
 */

/** Which kinds of shift count as an opening. */
export const OPENING_KINDS = ["shift", "event"] as const;
export type OpeningKind = (typeof OPENING_KINDS)[number];

/**
 * Which money counts as a sale, by what it came through. The names are the
 * monthly report's (moneyReport.ts), so both read the account the same way.
 */
export const SALE_SOURCES = ["donation", "paylink-sale", "shop", "order", "entry"] as const;
export type SaleSource = (typeof SALE_SOURCES)[number];

export const SALE_SOURCE_LABEL: Record<SaleSource, string> = {
  donation: "Till payments (links made with /treasury payment-link, and any other payment)",
  "paylink-sale": "The website's pay links set up as sales",
  shop: "Shop orders paid online",
  order: "Wholesale orders",
  entry: "Event registration entries",
};

/** Payroll on a timer: not at all, drafted for somebody to pay, or sent through Fleeca. */
export const AUTO_MODES = ["off", "draft", "pay"] as const;
export type AutoMode = (typeof AUTO_MODES)[number];

export interface SalesBonusSettings {
  guildId: string;
  kinds: OpeningKind[];
  sources: SaleSource[];
  /** True: a position's share of an opening is divided between its holders who worked it. */
  split: boolean;
  auto: AutoMode;
  /** How long after a pay period ends the run happens, so late attendance is in. */
  autoDelayHours: number;
  /** The last period the timer has dealt with, so it does each once. */
  autoLastPeriod: string | null;
}

const DEFAULT_KINDS: OpeningKind[] = ["shift"];
const DEFAULT_SOURCES: SaleSource[] = ["donation", "paylink-sale", "shop", "order"];

function parseList<T extends string>(raw: string, allowed: readonly T[], fallback: T[]): T[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    return allowed.filter((value) => parsed.includes(value));
  } catch {
    return fallback;
  }
}

interface Row {
  kinds: string;
  sources: string;
  split: number;
  auto: string;
  auto_delay_hours: number;
  auto_last_period: string | null;
}

export function getSalesBonusSettings(guildId: string): SalesBonusSettings {
  const row = getDatabase().prepare("SELECT * FROM sales_bonus_settings WHERE guild_id = ?").get(guildId) as Row | undefined;
  if (!row) {
    return { guildId, kinds: DEFAULT_KINDS, sources: DEFAULT_SOURCES, split: true, auto: "off", autoDelayHours: 24, autoLastPeriod: null };
  }
  return {
    guildId,
    kinds: parseList(row.kinds, OPENING_KINDS, DEFAULT_KINDS),
    sources: parseList(row.sources, SALE_SOURCES, DEFAULT_SOURCES),
    split: row.split === 1,
    auto: (AUTO_MODES as readonly string[]).includes(row.auto) ? (row.auto as AutoMode) : "off",
    autoDelayHours: row.auto_delay_hours,
    autoLastPeriod: row.auto_last_period,
  };
}

export function saveSalesBonusSettings(
  settings: Omit<SalesBonusSettings, "autoLastPeriod">,
  actorId: string,
): void {
  getDatabase()
    .prepare(
      `INSERT INTO sales_bonus_settings (guild_id, kinds, sources, split, auto, auto_delay_hours, updated_by, updated_at)
       VALUES (@guildId, @kinds, @sources, @split, @auto, @autoDelayHours, @actorId, @now)
       ON CONFLICT (guild_id) DO UPDATE SET
         kinds = excluded.kinds, sources = excluded.sources, split = excluded.split, auto = excluded.auto,
         auto_delay_hours = excluded.auto_delay_hours, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .run({
      guildId: settings.guildId,
      kinds: JSON.stringify(settings.kinds),
      sources: JSON.stringify(settings.sources),
      split: settings.split ? 1 : 0,
      auto: settings.auto,
      autoDelayHours: settings.autoDelayHours,
      actorId,
      now: Date.now(),
    });
}

/**
 * Claims a period for the timer: true the first time for that period, false
 * after. Claimed before anything is drafted or sent, so a slow run or a
 * restart can never deal with the same week twice.
 */
export function claimAutoPeriod(guildId: string, periodKey: string): boolean {
  const database = getDatabase();
  database
    .prepare("INSERT INTO sales_bonus_settings (guild_id) VALUES (?) ON CONFLICT (guild_id) DO NOTHING")
    .run(guildId);
  const result = database
    .prepare(
      `UPDATE sales_bonus_settings SET auto_last_period = ?
        WHERE guild_id = ? AND (auto_last_period IS NULL OR auto_last_period != ?)`,
    )
    .run(periodKey, guildId, periodKey);
  return result.changes === 1;
}

/** Marks a period as dealt with without the timer doing anything for it. */
export function setAutoLastPeriod(guildId: string, periodKey: string): void {
  getDatabase()
    .prepare(
      `INSERT INTO sales_bonus_settings (guild_id, auto_last_period) VALUES (?, ?)
       ON CONFLICT (guild_id) DO UPDATE SET auto_last_period = excluded.auto_last_period`,
    )
    .run(guildId, periodKey);
}

// --- Takings, per opening ---------------------------------------------------------------

export interface OpeningTakings {
  shiftId: number;
  guildId: string;
  /** The bank balance when it started, and when that was read. */
  startBalance: number | null;
  startAt: number | null;
  endBalance: number | null;
  endAt: number | null;
  /** What staff counted it took. The bonus is paid on this. */
  counted: number | null;
  countedBy: string | null;
  countedAt: number | null;
  note: string | null;
  hasTill: boolean;
  /** Whether "it's ended, count it" has been posted. */
  endedPosted: boolean;
}

interface TakingsRow {
  shift_id: number;
  guild_id: string;
  start_balance: number | null;
  start_at: number | null;
  end_balance: number | null;
  end_at: number | null;
  counted: number | null;
  counted_by: string | null;
  counted_at: number | null;
  note: string | null;
  has_till: number;
  ended_posted: number;
}

const TAKINGS_COLUMNS =
  "shift_id, guild_id, start_balance, start_at, end_balance, end_at, counted, counted_by, counted_at, note, till_bytes IS NOT NULL AS has_till, ended_posted";

const toTakings = (row: TakingsRow): OpeningTakings => ({
  shiftId: row.shift_id,
  guildId: row.guild_id,
  startBalance: row.start_balance,
  startAt: row.start_at,
  endBalance: row.end_balance,
  endAt: row.end_at,
  counted: row.counted,
  countedBy: row.counted_by,
  countedAt: row.counted_at,
  note: row.note,
  hasTill: row.has_till === 1,
  endedPosted: row.ended_posted === 1,
});

export function getTakings(shiftId: number): OpeningTakings | null {
  const row = getDatabase().prepare(`SELECT ${TAKINGS_COLUMNS} FROM opening_takings WHERE shift_id = ?`).get(shiftId) as
    | TakingsRow
    | undefined;
  return row ? toTakings(row) : null;
}

export function takingsFor(shiftIds: number[]): Map<number, OpeningTakings> {
  if (shiftIds.length === 0) return new Map();
  const rows = getDatabase()
    .prepare(`SELECT ${TAKINGS_COLUMNS} FROM opening_takings WHERE shift_id IN (${shiftIds.map(() => "?").join(", ")})`)
    .all(...shiftIds) as TakingsRow[];
  return new Map(rows.map((row) => [row.shift_id, toTakings(row)]));
}

function ensureTakings(guildId: string, shiftId: number): void {
  getDatabase()
    .prepare("INSERT INTO opening_takings (shift_id, guild_id) VALUES (?, ?) ON CONFLICT (shift_id) DO NOTHING")
    .run(shiftId, guildId);
}

/** The balance read at the start or the end of an opening. */
export function recordBalance(guildId: string, shiftId: number, which: "start" | "end", balance: number, at: number): void {
  ensureTakings(guildId, shiftId);
  getDatabase()
    .prepare(`UPDATE opening_takings SET ${which}_balance = ?, ${which}_at = ? WHERE shift_id = ?`)
    .run(balance, at, shiftId);
}

export function markEndedPosted(shiftId: number): void {
  getDatabase().prepare("UPDATE opening_takings SET ended_posted = 1 WHERE shift_id = ?").run(shiftId);
}

/** Staff's count. The screenshot is kept unless a new one is given. */
export function recordCount(
  guildId: string,
  shiftId: number,
  input: { counted: number; note: string | null; actorId: string; till: { mime: string; bytes: Buffer } | null },
): void {
  ensureTakings(guildId, shiftId);
  getDatabase()
    .prepare(
      `UPDATE opening_takings SET counted = @counted, note = @note, counted_by = @actorId, counted_at = @now,
              till_mime = COALESCE(@mime, till_mime), till_bytes = COALESCE(@bytes, till_bytes)
        WHERE shift_id = @shiftId`,
    )
    .run({ ...input, shiftId, now: Date.now(), mime: input.till?.mime ?? null, bytes: input.till?.bytes ?? null });
}

export function getTill(shiftId: number): { mime: string; bytes: Buffer } | null {
  const row = getDatabase()
    .prepare("SELECT till_mime AS mime, till_bytes AS bytes FROM opening_takings WHERE shift_id = ? AND till_bytes IS NOT NULL")
    .get(shiftId) as { mime: string; bytes: Buffer } | undefined;
  return row ?? null;
}
