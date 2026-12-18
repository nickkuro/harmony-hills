import type { Client } from "discord.js";
import * as closures from "./db/closureStore.js";
import type { Closure } from "./db/closureStore.js";
import { logAction } from "./audit.js";
import { formatMoment } from "./dates.js";
import { refreshPanel } from "./panelManager.js";
import { trackLabel } from "./tracks.js";
import { fail, ok, type OpResult } from "./ops/types.js";
import type { Track } from "./types.js";

/**
 * Applications closed on a schedule: the holidays, a quiet week, a move.
 *
 * Scheduled ahead, a closure shuts the tracks it names from its start to its
 * end and opens them again on its own, so nobody has to remember either. It
 * never touches a track's own open switch: one closed by hand stays closed
 * after a closure ends. Whether a track is open is answered in one place,
 * `trackIsOpen`, which reads the closures, so the panel, the website and the
 * start of an application all follow.
 *
 * Somebody already partway through an application can finish it, as when a
 * track is closed by hand: only starting one is refused.
 */

export const ALL_TRACKS: Track[] = ["volunteer", "paid", "exempt"];

const LONGEST_MS = 60 * 24 * 60 * 60 * 1000;
const REASON_MAX = 80;

/** "Volunteer and Paid", or "all applications". */
export function tracksLabel(tracks: Track[]): string {
  if (ALL_TRACKS.every((track) => tracks.includes(track))) return "all applications";
  const names = tracks.map((track) => trackLabel(track));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "no applications");
}

/** Where a closure stands at a moment. */
export function stateAt(closure: Pick<Closure, "startsAt" | "endsAt">, now = Date.now()): closures.ClosureState {
  if (now < closure.startsAt) return "upcoming";
  return now < closure.endsAt ? "active" : "over";
}

export interface ClosureInput {
  tracks: Track[];
  startsAt: number;
  endsAt: number;
  reason: string;
  yearly: boolean;
}

/** Schedules a closure. One that's already begun shuts its tracks now. */
export async function scheduleClosure(
  client: Client | null,
  actorId: string,
  guildId: string,
  input: ClosureInput,
  now = Date.now(),
): Promise<OpResult<Closure>> {
  const tracks = ALL_TRACKS.filter((track) => input.tracks.includes(track));
  if (tracks.length === 0) return fail("Pick which applications to close.");
  if (!Number.isFinite(input.startsAt) || !Number.isFinite(input.endsAt)) return fail("Give when it starts and when it ends.");
  if (input.endsAt <= input.startsAt) return fail("It has to end after it starts.");
  if (input.endsAt <= now) return fail("That's already over: give an end that's still to come.");
  if (input.endsAt - input.startsAt > LONGEST_MS) return fail("A closure can be 60 days at most. Close the track by hand for longer.");
  const reason = input.reason.replace(/\s+/g, " ").trim().replace(/[.]+$/, "");
  if (!reason) return fail("Say what it's for, like \"the holidays\": applicants are told.");
  if (reason.length > REASON_MAX) return fail(`Keep the reason to ${REASON_MAX} characters.`);

  const closure = closures.addClosure({
    guildId,
    tracks,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    reason,
    yearly: input.yearly,
    createdBy: actorId,
  });
  if (client) {
    logAction(client, {
      guildId,
      actorId,
      action: "application.closure.scheduled",
      summary: `Scheduled a closure of ${tracksLabel(tracks)} for ${reason}`,
      level: "important",
      details: [
        { name: "From", value: `${formatMoment(closure.startsAt)} UTC` },
        { name: "Until", value: `${formatMoment(closure.endsAt)} UTC` },
        ...(closure.yearly ? [{ name: "Repeats", value: "Every year" }] : []),
      ],
    });
  }

  // Already begun: closed now, not at the next sweep.
  const started = stateAt(closure, now) === "active";
  if (started) {
    closures.setClosureState(closure.id, "active");
    if (client) await refreshPanel(client, guildId).catch(() => false);
  }
  return ok(closures.getClosure(closure.id)!, [
    started
      ? `🔒 ${capitalise(tracksLabel(tracks))} closed now for ${reason}, until ${formatMoment(closure.endsAt)} UTC.`
      : `🗓️ ${capitalise(tracksLabel(tracks))} will close for ${reason} from ${formatMoment(closure.startsAt)} until ${formatMoment(closure.endsAt)} UTC.`,
    ...(closure.yearly ? ["It comes round again every year."] : []),
  ]);
}

/** Calls a closure off. One that's running opens its tracks again now. */
export async function cancelScheduledClosure(
  client: Client | null,
  actorId: string,
  closure: Closure,
  now = Date.now(),
): Promise<OpResult<null>> {
  if (closure.cancelledAt) return fail("That closure was already cancelled.");
  if (stateAt(closure, now) === "over") return fail("That closure is already over.");
  const running = stateAt(closure, now) === "active";
  closures.cancelClosure(closure.id, actorId);
  if (client) {
    logAction(client, {
      guildId: closure.guildId,
      actorId,
      action: "application.closure.cancelled",
      summary: `Cancelled the closure of ${tracksLabel(closure.tracks)} for ${closure.reason}`,
      level: "important",
    });
    if (running) await refreshPanel(client, closure.guildId).catch(() => false);
  }
  return ok(null, [
    running
      ? `Closure cancelled: ${tracksLabel(closure.tracks)} are back to their own open or closed setting now.`
      : `Closure for ${closure.reason} cancelled. Nothing will close.`,
  ]);
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The same moment next year: 29 February, in a year without one, is the 28th. */
export function nextYear(ms: number): number {
  const at = new Date(ms);
  const year = at.getUTCFullYear() + 1;
  const month = at.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(at.getUTCDate(), lastDay), at.getUTCHours(), at.getUTCMinutes(), at.getUTCSeconds());
}

/**
 * Every minute: closures starting and ending. Each start and end is noticed
 * once, the panel redrawn and the log told. A yearly closure, once it ends,
 * waits for the same dates next year.
 */
export async function sweepClosures(client: Client, now = Date.now()): Promise<void> {
  const redraw = new Set<string>();
  for (const closure of closures.liveClosures()) {
    const state = stateAt(closure, now);
    if (state === closure.state) continue;
    // Created and over before the sweep ever saw it running: nothing changed for anybody.
    const sawIt = !(closure.state === "upcoming" && state === "over");

    if (state === "active") {
      closures.setClosureState(closure.id, "active");
      logAction(client, {
        guildId: closure.guildId,
        actorId: closure.createdBy,
        action: "application.closure.started",
        summary: `${capitalise(tracksLabel(closure.tracks))} closed for ${closure.reason}, until ${formatMoment(closure.endsAt)} UTC (scheduled)`,
        level: "important",
      });
    } else if (state === "over") {
      if (sawIt) {
        logAction(client, {
          guildId: closure.guildId,
          actorId: closure.createdBy,
          action: "application.closure.ended",
          summary: `The closure of ${tracksLabel(closure.tracks)} for ${closure.reason} ended (scheduled)`,
          level: "important",
        });
      }
      if (closure.yearly) {
        let startsAt = closure.startsAt;
        let endsAt = closure.endsAt;
        // A year at a time until it's ahead again, in case the bot was off for long.
        while (endsAt <= now) {
          startsAt = nextYear(startsAt);
          endsAt = nextYear(endsAt);
        }
        closures.moveClosure(closure.id, startsAt, endsAt);
        if (stateAt({ startsAt, endsAt }, now) === "active") closures.setClosureState(closure.id, "active");
      } else {
        closures.setClosureState(closure.id, "over");
      }
    } else {
      closures.setClosureState(closure.id, state);
    }
    if (sawIt) redraw.add(closure.guildId);
  }
  for (const guildId of redraw) await refreshPanel(client, guildId).catch(() => false);
}
