import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Context } from "hono";
import type { WebSettings } from "../config.js";
import { newToken, safeEqual, type Viewer } from "./auth.js";

/**
 * Everything a mutating request needs.
 *
 * Discord's interaction model has no back button, no replay and no
 * cross-origin form post, so none of this existed before. On the web all three
 * are ordinary browser behaviour, and one of the things being posted moves
 * money.
 */

const FLASH_COOKIE = "sh_flash";

/** Single-use tokens, for actions a refresh must not repeat. */
interface ActionToken {
  sessionId: string;
  purpose: string;
  expiresAt: number;
}

const actionTokens = new Map<string, ActionToken>();
const ACTION_TTL_MS = 10 * 60_000;

/**
 * Issues a token for one specific action by one specific session.
 *
 * Held in memory rather than the database on purpose: a pending action is only
 * meaningful for the minutes between showing a form and submitting it, and a
 * restart losing one is the safe failure — nothing happens twice.
 */
export function issueActionToken(viewer: Viewer, purpose: string): string {
  const now = Date.now();
  for (const [key, value] of actionTokens) {
    if (value.expiresAt <= now) actionTokens.delete(key);
  }

  const token = newToken();
  actionTokens.set(token, {
    sessionId: viewer.session.id,
    purpose,
    expiresAt: now + ACTION_TTL_MS,
  });
  return token;
}

/** Consumes a token. False if it was wrong, expired, or already used. */
export function consumeActionToken(
  viewer: Viewer,
  purpose: string,
  token: string | undefined,
): boolean {
  if (!token) return false;
  const found = actionTokens.get(token);
  if (!found) return false;

  // Deleted whatever the outcome, so a mismatch can't be retried either.
  actionTokens.delete(token);

  if (found.expiresAt <= Date.now()) return false;
  if (found.sessionId !== viewer.session.id) return false;
  return found.purpose === purpose;
}

export function forgetActionTokens(sessionId: string): void {
  for (const [key, value] of actionTokens) {
    if (value.sessionId === sessionId) actionTokens.delete(key);
  }
}

// ---------------------------------------------------------------------------
// CSRF
// ---------------------------------------------------------------------------

export interface CsrfFailure {
  reason: string;
}

/**
 * Two independent checks, because the payload includes payroll transfers.
 *
 * The Origin header catches a cross-site post without needing any state; the
 * per-session token catches anything that forges or omits one. `SameSite=Lax`
 * on the cookie is a third layer that is not relied upon.
 */
export function checkCsrf(
  c: Context,
  web: WebSettings,
  viewer: Viewer,
  submitted: string | undefined,
): CsrfFailure | null {
  const origin = c.req.header("origin");
  if (origin && origin !== web.publicUrl) {
    return { reason: "That request came from somewhere else." };
  }

  // No Origin at all is only acceptable if the Referer agrees, which covers
  // the older browsers that omit it on same-origin form posts.
  if (!origin) {
    const referer = c.req.header("referer");
    if (referer && !referer.startsWith(`${web.publicUrl}/`)) {
      return { reason: "That request came from somewhere else." };
    }
  }

  if (!submitted || !safeEqual(viewer.session.csrfToken, submitted)) {
    return { reason: "That form had gone stale. Open the page again." };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Flash messages
// ---------------------------------------------------------------------------

export interface Flash {
  tone: "ok" | "bad";
  lines: string[];
}

/**
 * Carries the result of a POST across the redirect that follows it.
 *
 * Post/redirect/get is what stops a refresh replaying the action, but it also
 * throws away the response, so the outcome has to travel in a cookie.
 */
export function setFlash(c: Context, web: WebSettings, flash: Flash): void {
  setCookie(c, FLASH_COOKIE, encodeURIComponent(JSON.stringify(flash)), {
    httpOnly: true,
    secure: web.publicUrl.startsWith("https://"),
    sameSite: "Lax",
    path: "/",
    maxAge: 60,
  });
}

export function takeFlash(c: Context): Flash | null {
  const raw = getCookie(c, FLASH_COOKIE);
  if (!raw) return null;

  deleteCookie(c, FLASH_COOKIE, { path: "/" });

  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(raw));
    if (typeof parsed !== "object" || parsed === null) return null;

    const candidate = parsed as { tone?: unknown; lines?: unknown };
    if (!Array.isArray(candidate.lines)) return null;

    return {
      tone: candidate.tone === "bad" ? "bad" : "ok",
      // Capped: the cookie is user-visible and shouldn't be a place to stash
      // an unbounded amount of text.
      lines: candidate.lines
        .filter((line): line is string => typeof line === "string")
        .slice(0, 20)
        .map((line) => line.slice(0, 500)),
    };
  } catch {
    return null;
  }
}

/** What `parseBody` hands back, with or without `{ all: true }`. */
export type FormBody = Record<string, string | File | (string | File)[]>;

/**
 * Reads a single field from a submitted form, trimmed.
 *
 * Takes the last value when a name appears more than once, which is what the
 * hidden-zero-then-checkbox idiom depends on: the box sends its `1` after the
 * hidden `0`, so an unticked box correctly reads as off.
 */
export function field(body: FormBody, name: string): string {
  const value = body[name];
  const last = Array.isArray(value) ? value[value.length - 1] : value;
  return typeof last === "string" ? last.trim() : "";
}

/** Reads every value submitted under one name, for checkbox groups. */
export function fields(body: FormBody, name: string): string[] {
  const value = body[name];
  const all = Array.isArray(value) ? value : value === undefined ? [] : [value];

  return all
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean);
}
