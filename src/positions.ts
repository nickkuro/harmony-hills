import {
  DEFAULT_POSITIONS,
  POWERS,
  VOLUNTEER_POSTING,
  isPower,
  type GuildConfig,
  type PositionDef,
  type PositionTrack,
  type Power,
  type Track,
} from "./types.js";

/**
 * The server's positions, and everything that is read off them.
 *
 * One list, on the config, made and changed on the dashboard's Positions page
 * and nowhere else. Its order is the pecking order: the roster, the website's
 * leadership and anything else that ranks people reads it top to bottom.
 */

/** Every position, most senior first. */
export function positionsOf(config: GuildConfig): PositionDef[] {
  return config.positions.length > 0 ? config.positions : DEFAULT_POSITIONS;
}

/** One position by name, as written on a record. */
export function findPosition(
  config: GuildConfig,
  name: string | null | undefined,
): PositionDef | null {
  if (!name) return null;
  const wanted = name.trim();
  return positionsOf(config).find((position) => position.name === wanted) ?? null;
}

/** Whether a name is one of the server's positions. */
export function isPositionName(config: GuildConfig, name: string | null | undefined): boolean {
  return findPosition(config, name) !== null;
}

/** The names on one track, or on every track, most senior first. */
export function positionNames(config: GuildConfig, track?: PositionTrack): string[] {
  return positionsOf(config)
    .filter((position) => !track || position.track === track)
    .map((position) => position.name);
}

/** Paid positions: the ones applied for, and paid for the work. */
export function paidPositions(config: GuildConfig): string[] {
  return positionNames(config, "paid");
}

/** Exempt positions: appointed, and unpaid. */
export function exemptPositions(config: GuildConfig): string[] {
  return positionNames(config, "exempt");
}

/** Every posting somebody can apply for: the paid positions, and volunteering. */
export function hireablePostings(config: GuildConfig): string[] {
  return [...paidPositions(config), VOLUNTEER_POSTING];
}

/** Volunteer positions: unpaid, and held by people on the volunteer track. */
export function volunteerPositions(config: GuildConfig): string[] {
  return positionNames(config, "volunteer");
}

/**
 * The position a volunteer is taken on as: the first volunteer position, or
 * the posting's own name where the server has none.
 */
export function startingVolunteerPosition(config: GuildConfig): string {
  return volunteerPositions(config)[0] ?? VOLUNTEER_POSTING;
}

/** Positions a track offers. */
export function positionsForTrack(config: GuildConfig, track: Track): string[] {
  if (track === "exempt") return exemptPositions(config);
  if (track === "paid") return paidPositions(config);
  return volunteerPositions(config);
}

/**
 * Where a position sits in the order.
 *
 * Anything unrecognised — an old title, a hand-typed one, or none at all —
 * sorts after everything named, which keeps the roster complete rather than
 * tidy.
 */
export function positionRank(config: GuildConfig, name: string | null): number {
  const names = positionNames(config);
  if (!name) return names.length + 1;
  const at = names.indexOf(name.trim());
  return at < 0 ? names.length : at;
}

/** The powers a position carries. */
export function powersOf(config: GuildConfig, name: string | null | undefined): Power[] {
  return findPosition(config, name)?.powers.filter(isPower) ?? [];
}

/** Whether a position carries a power. Board positions are management too. */
export function positionHas(
  config: GuildConfig,
  name: string | null | undefined,
  power: Power,
): boolean {
  const powers = powersOf(config, name);
  if (powers.includes(power)) return true;
  return power === "management" && powers.includes("board");
}

/**
 * Whether a position is a senior one: it sits on the board, is management, or
 * opens Configuration. Only the board takes people on into these, moves them
 * in or out, or changes their standing.
 */
export function isSeniorPosition(config: GuildConfig, name: string | null | undefined): boolean {
  if (!name || !findPosition(config, name)) return false;
  if (positionHas(config, name, "management")) return true;
  // Read raw rather than through permissions.ts, which imports this file: a
  // bare "config" from before single permissions, or its one action.
  return (config.positionFeatures[name.trim()] ?? []).some((grant) => grant === "config" || grant === "config.manage");
}

/** Whether a position, as written on a record, sits on the board. */
export function isBoardPosition(config: GuildConfig, name: string | null | undefined): boolean {
  return positionHas(config, name, "board");
}

/** Whether a position, as written on a record, is a management one. */
export function isManagementPosition(
  config: GuildConfig,
  name: string | null | undefined,
): boolean {
  return positionHas(config, name, "management");
}

/** Powers in their own order, whatever order they arrived in. */
export function orderPowers(powers: Iterable<string>): Power[] {
  const wanted = new Set(powers);
  return POWERS.filter((power) => wanted.has(power));
}

/** Reads the stored list, keeping only well-formed positions. */
export function parsePositions(raw: string | null | undefined): PositionDef[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: PositionDef[] = [];
    for (const entry of parsed) {
      if (typeof entry !== "object" || entry === null) continue;
      const { name, track, powers } = entry as Record<string, unknown>;
      if (typeof name !== "string" || !name.trim() || seen.has(name.trim())) continue;
      seen.add(name.trim());
      out.push({
        name: name.trim(),
        track: track === "exempt" || track === "volunteer" ? track : "paid",
        powers: Array.isArray(powers)
          ? orderPowers(powers.filter((one): one is string => typeof one === "string"))
          : [],
      });
    }
    return out;
  } catch {
    return [];
  }
}
