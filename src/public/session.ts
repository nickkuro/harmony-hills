import { rememberCharacters } from "../db/partnerStore.js";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { WebSettings } from "../config.js";
import * as publicStore from "../db/publicStore.js";
import * as store from "../db/store.js";
import { newToken, safeEqual } from "../web/auth.js";
import type { GtawIdentity } from "../web/gtaw.js";
import type { GtawCharacterRef, GtawLinkRow } from "../types.js";

/**
 * Being signed in to the public website.
 *
 * A GTA:World sign-in, and nothing more: it says which forum account this is
 * and which of its characters is doing the talking. It is a different cookie
 * and a different table from the dashboard's session, and no staff page reads
 * it, so holding one opens nothing behind the staff wall.
 */

export const PUBLIC_COOKIE = "sh_public";

/** Signed out after this long without a visit. */
const IDLE_MS = 3 * 24 * 60 * 60 * 1000;
/** And after this long whatever happens. */
const LIFE_MS = 30 * 24 * 60 * 60 * 1000;

export interface Visitor {
  session: publicStore.PublicSessionRow;
  /** The character they chose, or null until they have. */
  character: GtawCharacterRef | null;
  /** Their Discord link, where the account has one in this server. */
  link: GtawLinkRow | null;
}

function writeCookie(c: Context, web: WebSettings, session: publicStore.PublicSessionRow): void {
  const remaining = Math.min(IDLE_MS, session.expiresAt - Date.now());
  if (remaining <= 0) return;
  setCookie(c, PUBLIC_COOKIE, session.id, {
    httpOnly: true,
    secure: web.publicUrl.startsWith("https://"),
    sameSite: "Lax",
    path: "/",
    maxAge: Math.floor(remaining / 1000),
  });
}

/**
 * Signs somebody in to the website, after GTA:World has said who they are.
 *
 * A character is chosen for them when they only have one. Anything left over
 * from an earlier sign-in in this browser is ended first, so two accounts
 * never share one browser's session.
 */
export function openPublicSession(
  c: Context,
  web: WebSettings,
  identity: GtawIdentity,
): publicStore.PublicSessionRow {
  const previous = getCookie(c, PUBLIC_COOKIE);
  const before = previous ? publicStore.getPublicSession(previous) : null;
  if (previous) publicStore.deletePublicSession(previous);

  /*
   * The character carries over. Signing in again (the dashboard does it
   * quietly whenever its own session has lapsed) used to start every account
   * with several characters back at "no character", which undid whatever the
   * visitor had chosen. Now it's the one they had in this browser, or else the
   * one they last chose anywhere, as long as GTA:World still lists it.
   */
  const listed = (id: number | null | undefined): number | null =>
    id != null && identity.characters.some((character) => character.id === id) ? id : null;
  const only = identity.characters.length === 1 ? identity.characters[0]!.id : null;
  const kept =
    (before && before.gtawId === identity.id ? listed(before.characterId) : null) ??
    listed(publicStore.rememberedCharacterChoice(web.guildId, identity.id)) ??
    only;
  const session = publicStore.createPublicSession({
    id: newToken(),
    guildId: web.guildId,
    gtawId: identity.id,
    username: identity.username,
    characters: identity.characters,
    characterId: kept,
    csrfToken: newToken(),
    expiresAt: Date.now() + LIFE_MS,
  });
  writeCookie(c, web, session);
  // Remembered so staff can pick a character by name, to make them a partner.
  try {
    rememberCharacters(
      web.guildId,
      identity.id,
      identity.username,
      identity.characters.map((character) => ({ id: character.id, name: characterName(character) })),
    );
  } catch (error) {
    console.error("[site] couldn't remember characters", error);
  }
  return session;
}

/** The visitor behind a request, or null for somebody not signed in. */
export function readVisitor(c: Context, web: WebSettings): Visitor | null {
  const id = getCookie(c, PUBLIC_COOKIE);
  if (!id) return null;

  const session = publicStore.getPublicSession(id);
  const now = Date.now();
  if (
    !session ||
    session.guildId !== web.guildId ||
    session.expiresAt <= now ||
    session.lastSeenAt <= now - IDLE_MS
  ) {
    if (session) publicStore.deletePublicSession(id);
    deleteCookie(c, PUBLIC_COOKIE, { path: "/" });
    return null;
  }

  // Touched at most once a minute: every page view writing a row is wasted work.
  if (session.lastSeenAt <= now - 60_000) {
    publicStore.touchPublicSession(id);
    writeCookie(c, web, session);
  }

  const character = session.characters.find((entry) => entry.id === session.characterId) ?? null;
  const found = store.getGtawLinkByGtawId(session.gtawId);
  const link = found && found.guildId === web.guildId ? found : null;
  return { session, character, link };
}

export function endPublicSession(c: Context): void {
  const id = getCookie(c, PUBLIC_COOKIE);
  if (id) publicStore.deletePublicSession(id);
  deleteCookie(c, PUBLIC_COOKIE, { path: "/" });
}

/**
 * The same two checks the dashboard makes: the form came from this site, and
 * it carries this session's own token.
 */
export function checkPublicCsrf(
  c: Context,
  web: WebSettings,
  visitor: Visitor,
  submitted: string | undefined,
): string | null {
  const origin = c.req.header("origin");
  if (origin && origin !== web.publicUrl) return "That request came from somewhere else.";
  if (!origin) {
    const referer = c.req.header("referer");
    if (referer && !referer.startsWith(`${web.publicUrl}/`)) {
      return "That request came from somewhere else.";
    }
  }
  if (!submitted || !safeEqual(visitor.session.csrfToken, submitted)) {
    return "That form had gone stale. Open the page again.";
  }
  return null;
}

export function characterName(character: GtawCharacterRef): string {
  const name = `${character.firstname} ${character.lastname}`.trim();
  return name || `Character ${character.id}`;
}

export function initials(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase());
  return (letters.length > 1 ? letters[0]! + letters[letters.length - 1]! : letters[0] ?? "?").slice(0, 2);
}

/**
 * A return address that stays on this site.
 *
 * Resolved the way a browser will, then held to this origin, rather than
 * pattern-matched: a browser reads `/\evil.example` and `/<tab>/evil.example`
 * as another site, and both start with a single slash.
 */
export function safeNext(raw: string | undefined, fallback = "/"): string {
  if (!raw || !raw.startsWith("/")) return fallback;
  try {
    const base = "https://site.invalid";
    const url = new URL(raw, base);
    if (url.origin !== base) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
