/**
 * The four seasons, for what's growing: which ones an item is in, and which it
 * is now. Meteorological and northern, like the state the market is in:
 * March to May is spring, June to August summer, September to November autumn,
 * December to February winter. In UTC, like every date here.
 */

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];

export const SEASON_LABEL: Record<Season, string> = { spring: "Spring", summer: "Summer", autumn: "Autumn", winter: "Winter" };

export function isSeason(value: string): value is Season {
  return (SEASONS as readonly string[]).includes(value);
}

/** The season a moment falls in. */
export function seasonAt(ms: number): Season {
  const month = new Date(ms).getUTCMonth();
  return month >= 2 && month <= 4 ? "spring" : month >= 5 && month <= 7 ? "summer" : month >= 8 && month <= 10 ? "autumn" : "winter";
}

/** Whether an item is in season: one of its seasons, or any time for an item marked with none. */
export function inSeason(seasons: readonly Season[], season: Season): boolean {
  return seasons.length === 0 || seasons.includes(season);
}

/** A list of seasons as stored, keeping only real ones, in order. */
export function readSeasons(raw: unknown): Season[] {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? SEASONS.filter((season) => value.includes(season)) : [];
}
