import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Client, GuildMember } from "discord.js";
import * as store from "../db/store.js";
import type { WebSettings } from "../config.js";
import {
  featuresFor,
  permissionsFor,
  grants,
  type Access,
  type Permission,
  isBoard,
  isManagement,
  mayEditSite,
  mayWriteNews,
  mayMassEdit,
  mayOverrideProbation,
  type Feature,
} from "../permissions.js";
import type { ApplicationRow, WebSessionRow } from "../types.js";

/**
 * Dashboard authentication.
 *
 * Discord OAuth proves only "you are user X". The member record is then
 * fetched by the bot over REST, which is what lets `hasFeature` be reused
 * exactly as the slash commands use it rather than forked against raw API
 * payloads. Forking it would mean the one security check in the project could
 * silently drift between two surfaces.
 */

const DISCORD_API = "https://discord.com/api/v10";

/** Idle window. Separate from the absolute lifetime, and the shorter of the two. */
export const IDLE_MS = 24 * 60 * 60 * 1000;

/**
 * How long a member's roles are trusted before being re-fetched.
 *
 * Without this every page load costs a REST call. With it, a demotion takes
 * effect within a minute, which is the right trade for an internal tool.
 */
const MEMBER_CACHE_MS = 60_000;

export const SESSION_COOKIE = "sh_session";
export const OAUTH_COOKIE = "sh_oauth";

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Constant-time compare that tolerates length mismatch without throwing. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

// ---------------------------------------------------------------------------
// OAuth
// ---------------------------------------------------------------------------

export function redirectUri(web: WebSettings): string {
  return `${web.publicUrl}/auth/callback`;
}

export function authorizeUrl(
  web: WebSettings,
  clientId: string,
  state: string,
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(web),
    response_type: "code",
    // `identify` only. `guilds.members.read` would return a raw payload rather
    // than a GuildMember, which is not what the permission check needs.
    scope: "identify",
    state,
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

/**
 * Exchanges the code for the user's Discord id.
 *
 * The access and refresh tokens are deliberately discarded rather than stored:
 * nothing downstream needs them, and a token that is never written down cannot
 * leak from the database.
 */
export async function identifyFromCode(
  web: WebSettings,
  clientId: string,
  code: string,
): Promise<{ id: string; username: string; avatar: string | null } | null> {
  try {
    const tokenResponse = await fetch(`${DISCORD_API}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: web.clientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri(web),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!tokenResponse.ok) {
      console.error("[web] token exchange failed", tokenResponse.status);
      return null;
    }

    const token = (await tokenResponse.json()) as { access_token?: string };
    if (!token.access_token) return null;

    const userResponse = await fetch(`${DISCORD_API}/users/@me`, {
      headers: { Authorization: `Bearer ${token.access_token}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (!userResponse.ok) return null;

    const user = (await userResponse.json()) as {
      id?: string;
      username?: string;
      avatar?: string | null;
    };

    if (!user.id) return null;

    return {
      id: user.id,
      username: user.username ?? "unknown",
      avatar: user.avatar ?? null,
    };
  } catch (error) {
    console.error("[web] OAuth exchange failed", error);
    return null;
  }
}

/**
 * Only same-origin paths are safe to bounce back to.
 *
 * `//evil.example` is a protocol-relative URL that browsers treat as absolute,
 * so a bare "starts with /" check is an open redirect.
 */
/**
 * The origin a return path is resolved against to check it stays at home.
 *
 * `.invalid` is reserved by the RFCs and resolves nowhere, so if this ever
 * escaped into a redirect it would fail rather than reach a real host.
 */
const INTERNAL_ORIGIN = "https://return-to.invalid";

/**
 * Where the staff side lands when nothing better is known.
 *
 * `/` is the public website now, so the dashboard's own front page has an
 * address of its own and every "go home" on the staff side means this.
 */
export const DASHBOARD_HOME = "/dashboard";

export function safeReturnTo(value: string | undefined): string {
  if (!value) return DASHBOARD_HOME;

  /*
   * Parsed rather than pattern-matched.
   *
   * Checking the first character or two is not enough: a browser normalises a
   * backslash to a slash before it resolves a URL, so `/\evil.com` starts with
   * a single slash, passes any such test, and lands on evil.com all the same.
   * A tab in the same position does it too. Resolving the value the way the
   * browser will and then insisting the origin did not move catches every
   * spelling of that at once, including the ones nobody has thought of yet.
   */
  try {
    const url = new URL(value, INTERNAL_ORIGIN);
    if (url.origin !== INTERNAL_ORIGIN) return DASHBOARD_HOME;

    const path = `${url.pathname}${url.search}`;

    // The origin surviving is not quite enough on its own. `/..//evil.com`
    // resolves to the path `//evil.com` on this origin, and a Location of
    // `//host` is protocol-relative — so handing that back would walk out of
    // the site by a different door.
    return path.startsWith("//") ? DASHBOARD_HOME : path;
  } catch {
    return DASHBOARD_HOME;
  }
}

// ---------------------------------------------------------------------------
// Who is this, and what may they do
// ---------------------------------------------------------------------------

export interface Viewer {
  session: WebSessionRow;
  member: GuildMember;
  features: Feature[];
  /** Every single permission they hold. */
  permissions: Permission[];
  /** A feature (anything in it, so the page opens) or one action in it. */
  can: (access: Access) => boolean;
  /**
   * Their own personnel record, or null if they have none.
   *
   * A function rather than a value: a viewer is cached for a minute and a
   * record changes underneath it — standing most of all, which is the very
   * thing the employment page exists to show and change.
   */
  record: () => ApplicationRow | null;
  /**
   * Whether they sit on the board.
   *
   * A function for the same reason `record` is: it is read off the position on
   * their record, and somebody appointed to the board this morning should not
   * have to sign out and in again to be one.
   */
  isBoard: () => boolean;
  /** Whether they are management — a wider ring than the board. */
  isManagement: () => boolean;
  /** Whether they may set somebody's probation terms: HR, or management. */
  mayOverrideProbation: () => boolean;
  /** Whether they may change many records at once: founders, or Config. */
  mayMassEdit: () => boolean;
  /** Whether they may edit the public website: Website, founders, or Config. */
  mayEditSite: () => boolean;
  /** Whether they may write news for the website: Write news, or editing the site. */
  mayWriteNews: () => boolean;
}

interface CachedMember {
  member: GuildMember;
  features: Feature[];
  permissions: Permission[];
  checkedAt: number;
}

const memberCache = new Map<string, CachedMember>();

/**
 * Loads the member behind a session and works out what they may see.
 *
 * Returns null when they are no longer in the server or no longer hold any
 * feature, and destroys their sessions in that case so other tabs stop working
 * too.
 */
export async function resolveViewer(
  client: Client,
  web: WebSettings,
  session: WebSessionRow,
): Promise<Viewer | null> {
  const cached = memberCache.get(session.id);
  if (cached && Date.now() - cached.checkedAt < MEMBER_CACHE_MS) {
    return asViewer(session, cached.member, cached.features, cached.permissions, web.guildId);
  }

  const guild = client.guilds.cache.get(web.guildId);
  if (!guild) return null;

  // `force` because the Guilds intent alone leaves the member cache partial,
  // and a stale role list here is a permission decision made on old data.
  const member = await guild.members
    .fetch({ user: session.userId, force: true })
    .catch(() => null);

  if (!member) {
    forget(session.id);
    store.deleteWebSessionsForUser(session.guildId, session.userId);
    return null;
  }

  const config = store.getConfig(web.guildId);
  const features = featuresFor(member, config);
  const permissions = permissionsFor(member, config);

  /*
   * Holding no feature is no longer the end of it.
   *
   * Somebody on the roster can sign in to see their own employment — what they
   * have earned, what is still owed, and to file a leave — without holding any
   * management permission at all. That is their own record rather than a
   * permission over anybody else's, so it is gated on having one.
   *
   * With neither, there is genuinely nothing to show, and the session goes.
   */
  const record = store.getPersonnelRecord(web.guildId, session.userId);

  if (features.length === 0 && !record) {
    forget(session.id);
    store.deleteWebSessionsForUser(session.guildId, session.userId);
    return null;
  }

  memberCache.set(session.id, { member, features, permissions, checkedAt: Date.now() });
  return asViewer(session, member, features, permissions, web.guildId);
}

function asViewer(
  session: WebSessionRow,
  member: GuildMember,
  features: Feature[],
  permissions: Permission[],
  guildId: string,
): Viewer {
  return {
    session,
    member,
    features,
    permissions,
    can: (access) => grants(permissions, access),
    // Read per call rather than captured: a record changes — standing, position,
    // routing number — and the member cache holds a viewer for a minute.
    record: () => store.getPersonnelRecord(guildId, session.userId),
    isBoard: () => isBoard(member, store.getConfig(guildId)),
    isManagement: () => isManagement(member, store.getConfig(guildId)),
    mayOverrideProbation: () => mayOverrideProbation(member, store.getConfig(guildId)),
    mayMassEdit: () => mayMassEdit(member, store.getConfig(guildId)),
    mayEditSite: () => mayEditSite(member, store.getConfig(guildId)),
    mayWriteNews: () => mayWriteNews(member, store.getConfig(guildId)),
  };
}

export function forget(sessionId: string): void {
  memberCache.delete(sessionId);
}

/** Drops cache entries for sessions that no longer exist. */
export function pruneMemberCache(): void {
  for (const id of memberCache.keys()) {
    if (!store.getWebSession(id)) memberCache.delete(id);
  }
}

/**
 * Checks the member as they stand right now, ignoring the cache.
 *
 * Used at login, where a decision is being made rather than a page rendered.
 */
export async function featuresForUser(
  client: Client,
  web: WebSettings,
  userId: string,
): Promise<{ member: GuildMember; features: Feature[] } | null> {
  const guild = client.guilds.cache.get(web.guildId);
  if (!guild) return null;

  const member = await guild.members
    .fetch({ user: userId, force: true })
    .catch(() => null);
  if (!member) return null;

  const config = store.getConfig(web.guildId);
  const features = featuresFor(member, config);

  return { member, features };
}
