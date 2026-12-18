import { VOLUNTEER_POSTING, type GuildConfig, type Track } from "./types.js";
import { paidPositions } from "./positions.js";
import { activeClosureFor } from "./db/closureStore.js";
import { formatMoment } from "./dates.js";

/**
 * Per-track lookups.
 *
 * Everything used to be a `track === "paid" ? … : …` ternary at each call site,
 * which quietly assumed there would only ever be two tracks. Gathering them
 * here means adding a track is a line in each table rather than a hunt through
 * the codebase for branches that silently fall through to Volunteer.
 */

export function trackLabel(track: Track): string {
  switch (track) {
    case "paid":
      return "Paid";
    case "exempt":
      return "Exempt";
    default:
      return "Volunteer";
  }
}

/** A track's own switch: open or closed by hand, before any scheduled closure. */
export function trackSwitchOn(config: GuildConfig, track: Track): boolean {
  switch (track) {
    case "paid":
      return config.paidOpen === 1;
    case "exempt":
      return config.exemptOpen === 1;
    default:
      return config.volunteerOpen === 1;
  }
}

/**
 * Whether a track is taking applications: its switch is on, and no scheduled
 * closure (the holidays, say) has it shut right now. Every place that asks,
 * the panel, the website and the start of an application, asks here.
 */
export function trackIsOpen(config: GuildConfig, track: Track, now = Date.now()): boolean {
  return trackSwitchOn(config, track) && !activeClosureFor(config.guildId, track, now);
}

/** " for the holidays, until 02/JAN/2027 00:00 UTC", while a closure has the track shut; else empty. */
export function closureNote(config: GuildConfig, track: Track, now = Date.now()): string {
  const closure = activeClosureFor(config.guildId, track, now);
  return closure ? ` for ${closure.reason}, until ${formatMoment(closure.endsAt)} UTC` : "";
}

/** Why a track won't take an application: a scheduled closure's reason and end, or the usual message. */
export function closedMessageFor(config: GuildConfig, track: Track, now = Date.now()): string {
  const closure = activeClosureFor(config.guildId, track, now);
  if (!closure) return config.closedMessage;
  return `Applications are closed for ${closure.reason} until **${formatMoment(closure.endsAt)} UTC**. Please come back then.`;
}

export function trackPingRoleIds(config: GuildConfig, track: Track): string[] {
  switch (track) {
    case "paid":
      return config.paidPingRoleIds;
    case "exempt":
      return config.exemptPingRoleIds;
    default:
      return config.volunteerPingRoleIds;
  }
}

export function trackAcceptRoleIds(config: GuildConfig, track: Track): string[] {
  switch (track) {
    case "paid":
      return config.paidAcceptRoleIds;
    case "exempt":
      return config.exemptAcceptRoleIds;
    default:
      return config.volunteerAcceptRoleIds;
  }
}

export function trackMinAge(config: GuildConfig, track: Track): number {
  switch (track) {
    case "paid":
      return config.paidMinAge;
    case "exempt":
      return config.exemptMinAge;
    default:
      return config.volunteerMinAge;
  }
}

/** How the consent statement describes the arrangement being entered into. */
export function trackEngagement(track: Track): string {
  switch (track) {
    case "paid":
      return "my employment";
    case "exempt":
      return "my appointment";
    default:
      return "my volunteer employment";
  }
}

/** How an age refusal refers to what they applied for. */
export function trackRoleWording(track: Track): string {
  switch (track) {
    case "paid":
      return "our paid positions";
    case "exempt":
      return "our exempt positions";
    default:
      return "our volunteer roles";
  }
}

/** Tracks that choose a position during the interview. */
export function trackPicksPosition(track: Track): boolean {
  return track === "paid" || track === "exempt";
}

/**
 * Whether a track draws a salary.
 *
 * Exempt covers the owners, who hold a position and a record but are not on
 * the payroll, so a run must never sweep them up.
 */
export function trackIsPaid(track: Track): boolean {
  return track === "paid";
}

/** Whether one posting has been marked filled. */
export function isPositionFilled(config: GuildConfig, position: string): boolean {
  return config.filledPositions.includes(position);
}

/** The paid positions still taking applications. */
export function openPaidPositions(config: GuildConfig): string[] {
  return paidPositions(config).filter((position) => !isPositionFilled(config, position));
}

/**
 * Why a track isn't taking applications because of filled postings, or null.
 *
 * Separate from `trackIsOpen`, which is the switch for the whole track: a
 * track can be open with every one of its postings filled, and somebody
 * pressing the button deserves to hear which it is.
 */
export function filledReason(config: GuildConfig, track: Track): string | null {
  if (track === "volunteer" && isPositionFilled(config, VOLUNTEER_POSTING)) {
    return "We have all the volunteers we need for the moment, so we're not taking volunteer applications right now. Do check back with us.";
  }
  if (track === "paid" && openPaidPositions(config).length === 0) {
    return "Every one of our paid positions is filled at the moment, so we're not taking applications for them right now. Do check back with us.";
  }
  return null;
}
