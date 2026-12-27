import * as store from "../db/store.js";
import * as profiles from "../db/positionProfileStore.js";
import { formatMoney } from "../treasury.js";
import { isPositionFilled, trackIsOpen, trackMinAge } from "../tracks.js";
import { recordName } from "../characters.js";
import { isSeniorPosition, paidPositions, positionRank } from "../positions.js";
import {
  EMPLOYMENT_STATUS_META,
  VOLUNTEER_POSTING,
  type ShiftRow,
  type Track,
} from "../types.js";

/**
 * What the website reads from the rest of the system.
 *
 * The live blocks — open positions, what's on, the board — never hold their
 * own copy of anything. A pay rise, a closed track or a new event shows on the
 * site the moment it is made, because the site asks the same tables the bot
 * and the dashboard do.
 */

export interface PublicPosition {
  slug: string;
  name: string;
  track: Track;
  /** Taking applications: its track open, and the posting not filled. */
  open: boolean;
  /** Marked filled, which is why it's closed where it is. */
  filled: boolean;
  /** "$11,000 a shift", or "Unpaid". */
  pay: string;
  /** "up to $33,000 a week", where the pay scale has a ceiling. */
  ceiling: string | null;
  minAge: number | null;
  /** The line on its card, written on the dashboard's Positions page. */
  summary: string;
}

/** The key a position's words are kept under: its name, or "Volunteer" for the volunteer listing. */
export function profileKey(position: Pick<PublicPosition, "track" | "name">): string {
  return position.track === "volunteer" ? VOLUNTEER_POSTING : position.name;
}

/** "Farmhand/Worker" → "farmhand-worker". */
export function positionSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * The positions somebody from outside can apply for.
 *
 * Every paid post, and volunteering. The exempt track — the board — is not
 * applied for; people are appointed to it.
 */
export function publicPositions(guildId: string): PublicPosition[] {
  const config = store.getConfig(guildId);
  const period = config.treasuryPeriod === "weekly" ? "week" : "month";

  const paid = paidPositions(config).map((name): PublicPosition => {
    const pay = config.positionPay[name];
    const [rate, per] = pay
      ? pay.shiftRate > 0
        ? [pay.shiftRate, "a shift"]
        : pay.eventRate > 0
          ? [pay.eventRate, "an event"]
          : pay.applicationRate > 0
            ? [pay.applicationRate, "an application"]
            : [0, ""]
      : [0, ""];

    return {
      slug: positionSlug(name),
      name,
      track: "paid",
      open: trackIsOpen(config, "paid") && !isPositionFilled(config, name),
      filled: isPositionFilled(config, name),
      pay: rate > 0 ? `${formatMoney(rate)} ${per}` : "Paid",
      ceiling: pay && pay.attendanceCap > 0 ? `up to ${formatMoney(pay.attendanceCap)} a ${period}` : null,
      minAge: config.enforceAge ? trackMinAge(config, "paid") : null,
      summary: summaryFor(guildId, name),
    };
  });

  const volunteer: PublicPosition = {
    slug: "volunteer",
    name: "Volunteer",
    track: "volunteer",
    open: trackIsOpen(config, "volunteer") && !isPositionFilled(config, VOLUNTEER_POSTING),
    filled: isPositionFilled(config, VOLUNTEER_POSTING),
    pay: "Unpaid",
    ceiling: null,
    minAge: config.enforceAge ? trackMinAge(config, "volunteer") : null,
    summary: summaryFor(guildId, VOLUNTEER_POSTING),
  };

  // Volunteering is left off while its track is hidden from the panel, which
  // it is by default: the market hires paid staff.
  const all = config.volunteerHidden === 1 ? paid : [...paid, volunteer];
  // Open ones first, so the list leads with something that can be acted on.
  return all.sort((a, b) => Number(b.open) - Number(a.open));
}

export function publicPosition(guildId: string, slug: string): PublicPosition | null {
  return publicPositions(guildId).find((position) => position.slug === slug) ?? null;
}

function summaryFor(guildId: string, key: string): string {
  return profiles.getProfile(guildId, key)?.summary ?? "";
}

/**
 * Events coming up, as the public sees them.
 *
 * Where a public events channel is set, only the events that were announced
 * there — the ones somebody decided the public should hear about. Where none
 * is, every upcoming event, since there is no other signal to go on.
 */
export function publicEvents(guildId: string, limit: number): ShiftRow[] {
  const config = store.getConfig(guildId);
  // By the public's time: an event whose workers are already setting up is
  // still to come for everybody else.
  const upcoming = store.getUpcomingPublicEvents(guildId, 100);
  const shown = config.eventPublicChannelId
    ? upcoming.filter((event) => event.publicMessageId !== null)
    : upcoming;
  return limit > 0 ? shown.slice(0, limit) : shown;
}

export interface Leader {
  name: string;
  position: string;
}

/**
 * Everybody in a senior position (the board, management, or a post that opens
 * Configuration) as the roster has it, most senior first.
 */
export function leaders(guildId: string): Leader[] {
  const config = store.getConfig(guildId);
  return store
    .getRoster(guildId)
    .filter(
      (record) =>
        !EMPLOYMENT_STATUS_META[record.employmentStatus].former &&
        isSeniorPosition(config, record.currentPosition),
    )
    .sort((a, b) => positionRank(config, a.currentPosition) - positionRank(config, b.currentPosition))
    .map((record) => ({ name: recordName(record) || "Unnamed", position: record.currentPosition ?? "" }));
}

/**
 * The live figures a stat can ask for, written as `{staff}` and the like.
 *
 * A figure typed as a number stays that number; one of these is filled in on
 * every page view, so "14 on the team" is never last month's fourteen.
 */
export function liveFigure(guildId: string, value: string): string {
  return value.replace(/\{(staff|shifts|events)\}/g, (_match, token: string) => {
    if (token === "staff") {
      return String(
        store.getRoster(guildId).filter((record) => !EMPLOYMENT_STATUS_META[record.employmentStatus].former)
          .length,
      );
    }
    if (token === "events") return String(publicEvents(guildId, 0).length);
    const since = Date.now() - 30 * 86_400_000;
    return String(
      store
        .getPastShifts(guildId, "shift", 500)
        .filter((shift) => shift.startsAt >= since && shift.state !== "cancelled").length,
    );
  });
}
