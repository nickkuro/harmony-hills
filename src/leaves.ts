import * as store from "./db/store.js";
import { isOnProbation } from "./probation.js";
import {
  LEAVE_KIND_META,
  type ApplicationRow,
  type LeaveKind,
  type LeaveRequestRow,
} from "./types.js";

/**
 * The rules about stepping back, in one place.
 *
 * Both surfaces ask the same questions — which kind, does this need a person's
 * say-so, has this one run past what it was meant to be — and neither should
 * be answering them for itself. The dashboard and the slash command are two
 * ways of filing the same request; if they disagreed about what "back to back"
 * meant, one of them would be quietly wrong.
 */

/** A month, in days. What an LOA is meant to cover. */
export const LOA_MAX_DAYS = 31;

/**
 * The line a long-term LOA is on the far side of.
 *
 * Two months rather than "more than an LOA", because the two numbers are not
 * the same thing and the gap between them is deliberate: somebody who will be
 * five weeks is filing an LOA that overruns a little, not a long-term one.
 */
export const LT_LOA_MIN_DAYS = 61;

/**
 * How close two absences have to be to count as back to back.
 *
 * A month, matching the length an LOA is meant to be: coming back and going
 * again inside the time the first one was supposed to last is the pattern this
 * exists to notice. It is not an accusation — plenty of them will be approved
 * — it is that a second one so soon is a fact about somebody's circumstances
 * that a person should see rather than a bot should wave through.
 */
export const BACK_TO_BACK_DAYS = 31;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days between then and now, rounded down. */
export function daysSince(at: number, now = Date.now()): number {
  return Math.max(0, Math.floor((now - at) / DAY_MS));
}

/**
 * How long it ran, or null if it never started.
 *
 * Stops at the end where there is one, so a leave that finished in March does
 * not go on counting. A pending request has no answer rather than a zero: it
 * has not started, and "0 days" would read as though it had.
 */
export function daysRunning(
  leave: LeaveRequestRow,
  now = Date.now(),
): number | null {
  if (leave.startedAt === null) return null;
  return daysSince(leave.startedAt, leave.endedAt ?? now);
}

/**
 * Whether an LOA has outstayed the month it was meant to be.
 *
 * Reported rather than enforced. Nothing here ends somebody's leave for them:
 * the point is that a General Manager looking at the roster can see "on leave, 47
 * days" and go and ask, which is the conversation that was going to have to
 * happen anyway. Long-term LOAs are exempt, being long by definition, and so
 * is reduced activity, which is not an absence and has no clock on it.
 */
export function isOverrunning(
  leave: LeaveRequestRow,
  now = Date.now(),
): boolean {
  if (leave.state !== "active" || leave.kind !== "loa") return false;
  const days = daysRunning(leave, now);
  return days !== null && days > LOA_MAX_DAYS;
}

/** Why a request could not be waved through, or null if it can be. */
export type HoldReason = "probation" | "kind" | "back_to_back";

export interface Decision {
  /** What the request's state should be once filed. */
  state: "active" | "pending";
  hold: HoldReason | null;
  /** The sentence to show whoever filed it. */
  because: string;
}

/**
 * Whether this one can be waved through.
 *
 * Three things stop it, and only three:
 *
 * - **Probation.** Somebody still on probation always asks, whatever they are
 *   asking for. Stepping back part-way through is a conversation about how
 *   the probation is going, and it pauses the clock on it too, so it is not a
 *   thing to find out about afterwards.
 * - **A long-term LOA.** Two months or more usually means the position needs
 *   covering, which is a decision about the rota rather than about the person,
 *   and a bot has no business making it.
 * - **Back to back.** Going again within a month of the last one ending is the
 *   pattern worth a human look — not to refuse it, but because somebody should
 *   be asking whether the member is all right rather than a database quietly
 *   recording their third disappearance.
 *
 * Everything else goes straight through. That is the point: an ordinary month
 * away, or a spell of being around less, is a fact about somebody's life. Make
 * people wait on a rubber stamp for it and they stop filing at all, which
 * costs the rota the very notice this is here to collect.
 */
export function decide(
  record: ApplicationRow,
  kind: LeaveKind,
  now = Date.now(),
): Decision {
  if (isOnProbation(record)) {
    return {
      state: "pending",
      hold: "probation",
      because:
        kind === "reduced"
          ? "You're still on probation, so reduced activity goes to management to agree first — it pauses your probation as well as your hours."
          : "You're still on probation, so any leave goes to management to agree first — it pauses your probation as well as the job.",
    };
  }

  if (LEAVE_KIND_META[kind].needsApproval) {
    return {
      state: "pending",
      hold: "kind",
      because:
        "A long-term LOA needs management to agree, since the position may need covering while you're away.",
    };
  }

  const previous = store.getLastEndedLeave(record.id);
  const endedAt = previous?.endedAt ?? null;

  if (previous && endedAt !== null) {
    const gap = daysSince(endedAt, now);
    if (gap <= BACK_TO_BACK_DAYS) {
      return {
        state: "pending",
        hold: "back_to_back",
        because:
          gap === 0
            ? "Your last one only ended today, so this one goes to management rather than through on its own."
            : `Your last one ended ${gap} day${gap === 1 ? "" : "s"} ago. Two so close together go to management rather than through on their own.`,
      };
    }
  }

  return {
    state: "active",
    hold: null,
    because: "",
  };
}

/**
 * The three kinds as a member meets them, in the order they should be read.
 *
 * Shortest commitment first. Somebody skimming a dropdown picks the first
 * thing that fits, and the first thing that fits should be the smallest one
 * that does — a person who needs a fortnight should not be filing a long-term
 * LOA because it was at the top.
 */
export const LEAVE_CHOICES: LeaveKind[] = ["loa", "lt_loa", "reduced"];

/** How the three read as a list, wherever they are being explained. */
export function explainKinds(): string[] {
  return LEAVE_CHOICES.map((kind) => {
    const meta = LEAVE_KIND_META[kind];
    return `${meta.emoji} **${meta.label}** — ${meta.blurb}`;
  });
}

/**
 * The two questions, worded the same everywhere they are asked.
 *
 * They are genuinely different questions and the labels have to say so, or
 * both boxes get the same answer: one is what the character tells the
 * organisation, and the other is what the player tells the staff team. The
 * first is read out in the announcement; the second is not.
 */
export const IC_REASON_LABEL = "Reason — in character";
export const IC_REASON_HINT =
  "The reason as it goes on your file. This is what the announcement will say.";
export const OOC_REASON_LABEL = "Reason — out of character";
export const OOC_REASON_HINT =
  "(( The real one. Staff only — it is never posted in character. As much or as little as you want to say. ))";
