import type { GtawSettings, WebSettings } from "../config.js";

/**
 * GTA:W (ucp.gta.world) OAuth.
 *
 * The affiliated-website rules require that authentication be done only via
 * GTA:W OAuth, so this is what eventually replaces the Discord flow in
 * `auth.ts` rather than sitting alongside it. During the migration both exist:
 * this one is off unless `GTAW_ENABLED` is set.
 *
 * What it proves is "this browser holds GTA:W account N, which owns these
 * characters". It says nothing about permissions — those still come from the
 * Discord member, reached through the stored link, so `hasFeature` is used
 * exactly as the slash commands use it.
 */

const AUTHORIZE_URL = "https://ucp.gta.world/oauth/authorize";
const TOKEN_URL = "https://ucp.gta.world/oauth/token";
const USER_URL = "https://ucp.gta.world/api/user";

const TIMEOUT_MS = 10_000;

export interface GtawCharacter {
  id: number;
  firstname: string;
  lastname: string;
}

export interface GtawIdentity {
  /** The forum account id. Stable, and the key the link is stored under. */
  id: number;
  username: string;
  characters: GtawCharacter[];
}

/**
 * Derived from the public URL rather than configured separately, so the two
 * cannot drift. GTA:W string-matches this, so a trailing slash breaks it.
 */
export function gtawRedirectUri(web: WebSettings): string {
  return `${web.publicUrl}/auth/callback`;
}

export function gtawAuthorizeUrl(
  web: WebSettings,
  gtaw: GtawSettings,
  state: string,
  /**
   * Ask GTA:World to have them log in again rather than approving quietly.
   * Used for the first sign-in after somebody signs out, so signing out
   * isn't undone by the next click on "Sign in".
   */
  reconfirm = false,
): string {
  const params = new URLSearchParams({
    client_id: gtaw.clientId,
    redirect_uri: gtawRedirectUri(web),
    response_type: "code",
    // Documented as empty. Sent anyway so the parameter is present rather than
    // absent, which is what the reference implementations do.
    scope: "",
    state,
    ...(reconfirm ? { prompt: "login" } : {}),
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

export const GTAW_COOKIE = "sh_gtaw";

/** Set by signing out: the next GTA:World sign-in asks them to log in again. */
export const SIGNED_OUT_COOKIE = "sh_signedout";

/**
 * What the browser carries across the redirect to GTA:W and back.
 *
 * Nothing here is trusted as a claim about who anybody is. It used to carry
 * the Discord account a redeemed /dashboard link was about to connect, and
 * that was a hole big enough to walk through: a cookie is the reader's, not
 * ours — `httpOnly` stops a script reading one, not a person sending one — so
 * "sign me in as this Discord account" was a sentence anybody could type. The
 * account now stays on this side of the wire and the cookie carries only the
 * state, which is the key to it.
 */
export interface GtawHandshake {
  state: string;
  returnTo: string;
  /**
   * Which door the sign-in started at. `site` is the public website, where
   * an account nobody has linked to Discord is perfectly welcome; `staff` is
   * the dashboard, which still needs one. Absent reads as `staff`, which is
   * what every handshake written before the website was.
   */
  purpose?: HandshakePurpose;
}

export type HandshakePurpose = "site" | "staff";

export function encodeHandshake(handshake: GtawHandshake): string {
  return `${handshake.state}|${handshake.purpose ?? "staff"}|${handshake.returnTo}`;
}

/**
 * Splits on the first separator only, so `returnTo` may contain anything. A
 * base64url token cannot contain a pipe, so the field in front of it is
 * unambiguous.
 */
export function decodeHandshake(raw: string | undefined): GtawHandshake | null {
  if (!raw) return null;

  const separator = raw.indexOf("|");
  if (separator < 0) return null;

  const state = raw.slice(0, separator);
  if (!state) return null;

  /*
   * Anything that isn't a path is treated as no path at all.
   *
   * Every value this writes is one, so a cookie whose second field is not is
   * either mangled or left over from an older shape of this cookie — the one
   * that carried an account id in the middle. Falling back to the front page
   * lands a sign-in caught across a deploy on the dashboard rather than on
   * whatever the leftover field happened to spell.
   */
  let rest = raw.slice(separator + 1);
  let purpose: HandshakePurpose = "staff";
  for (const candidate of ["site", "staff"] as const) {
    if (rest.startsWith(`${candidate}|`)) {
      purpose = candidate;
      rest = rest.slice(candidate.length + 1);
      break;
    }
  }

  const fallback = purpose === "site" ? "/" : "/dashboard";
  return { state, purpose, returnTo: rest.startsWith("/") && !rest.startsWith("//") ? rest : fallback };
}

/** How long a redeemed /dashboard link stays part-way through signing in. */
const PENDING_LINK_TTL_MS = 5 * 60 * 1000;

/**
 * The Discord account a redeemed /dashboard link is about to connect.
 *
 * Kept here rather than handed to the browser, because it is the only proof in
 * the whole flow that the person at the keyboard is that Discord account: the
 * `/dashboard` command runs inside Discord, where identity is already
 * established, and redeeming its single-use link is what carries that proof
 * over to the website. Written into a cookie, the proof became a claim, and
 * the link token it came from became decoration.
 *
 * Keyed by the OAuth state — 32 random bytes this server made, handed only to
 * the browser that redeemed a real link, and checked on the way back.
 *
 * In memory, like the dashboard's other one-shot tokens. A restart part-way
 * through signing in costs a fresh `/dashboard`, and the cookie holding the
 * key only lives five minutes regardless.
 */
const pendingLinks = new Map<string, { userId: string; expiresAt: number }>();

export function rememberPendingLink(state: string, userId: string): void {
  const now = Date.now();
  for (const [key, value] of pendingLinks) {
    if (value.expiresAt <= now) pendingLinks.delete(key);
  }

  pendingLinks.set(state, { userId, expiresAt: now + PENDING_LINK_TTL_MS });
}

/**
 * Reads one back, once.
 *
 * Deleted whatever the outcome, so a state cannot be replayed into a second
 * sign-in, and an expired one is refused rather than honoured late.
 */
export function takePendingLink(state: string): string | null {
  const found = pendingLinks.get(state);
  if (!found) return null;

  pendingLinks.delete(state);
  return found.expiresAt > Date.now() ? found.userId : null;
}

/** Narrows one entry of the character array, discarding anything malformed. */
function toCharacter(raw: unknown): GtawCharacter | null {
  if (typeof raw !== "object" || raw === null) return null;
  const value = raw as Record<string, unknown>;

  const id = Number(value.id);
  if (!Number.isInteger(id)) return null;

  return {
    id,
    firstname: typeof value.firstname === "string" ? value.firstname : "",
    lastname: typeof value.lastname === "string" ? value.lastname : "",
  };
}

/**
 * Exchanges the code for the account behind it.
 *
 * The access token is deliberately discarded once `/api/user` has been read,
 * exactly as the Discord flow discards its own: nothing downstream needs it, no
 * refresh token is documented to pair it with, and a token that is never
 * written down cannot leak from the database.
 */
export async function identifyFromGtawCode(
  web: WebSettings,
  gtaw: GtawSettings,
  code: string,
): Promise<GtawIdentity | null> {
  /*
   * Every way this can fail says which way it failed, and the reader is told
   * none of it.
   *
   * The page can only ever say "GTA:W wouldn't confirm who you are", because
   * anything more would be telling whoever is at the keyboard about an account
   * that might not be theirs. That makes the log the only place the difference
   * between a wrong secret, a mismatched redirect URI and an unconfirmed
   * account exists, so it has to actually hold it.
   */
  const fail = (reason: string, detail?: unknown): null => {
    console.error(`[gtaw] ${reason}`, detail ?? "");
    return null;
  };

  try {
    const redirectUri = gtawRedirectUri(web);

    const tokenResponse = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: gtaw.clientId,
        client_secret: gtaw.clientSecret,
        redirect_uri: redirectUri,
        code,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!tokenResponse.ok) {
      /*
       * The body is where the reason lives: `invalid_client` for a wrong id or
       * secret, `redirect_uri_mismatch` for a registration that doesn't match
       * what we just sent. A bare status number says none of that.
       *
       * Safe to print. Our own secret is in the request, not the reply, and
       * there is no token yet to leak.
       */
      const body = await tokenResponse.text().catch(() => "");
      return fail(
        `token exchange failed (HTTP ${tokenResponse.status})`,
        `redirect_uri sent: ${redirectUri} | response: ${body.slice(0, 500)}`,
      );
    }

    const token = (await tokenResponse.json().catch(() => null)) as {
      access_token?: string;
    } | null;

    if (!token?.access_token) {
      return fail("token exchange returned no access_token", token);
    }

    const userResponse = await fetch(USER_URL, {
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!userResponse.ok) {
      const body = await userResponse.text().catch(() => "");
      return fail(
        `user lookup failed (HTTP ${userResponse.status})`,
        body.slice(0, 500),
      );
    }

    const payload = (await userResponse.json().catch(() => null)) as {
      user?: {
        id?: number | string;
        username?: string;
        confirmed?: unknown;
        character?: unknown;
      };
    } | null;

    const user = payload?.user;
    if (!user) {
      return fail("user lookup had no user object", JSON.stringify(payload)?.slice(0, 500));
    }

    const id = Number(user.id);
    if (!Number.isInteger(id)) {
      return fail("user lookup gave no usable account id", user.id);
    }

    /*
     * An unconfirmed forum account is not a verified identity, so it is not
     * accepted as one. Anyone can register a name; confirming it is the step
     * that makes it worth linking a personnel record to.
     *
     * Read loosely on purpose. This began as a strict `!== true`, which would
     * have turned a perfectly good account into a refusal the moment GTA:W
     * spelled a yes as 1 or "1" rather than as JSON true. Only an explicit no
     * is a no; anything absent is treated as confirmed, because refusing
     * everybody over a field that may not be sent at all is the worse failure.
     */
    if (isExplicitlyFalse(user.confirmed)) {
      return fail("refused an unconfirmed GTA:W account", id);
    }

    const characters = Array.isArray(user.character)
      ? user.character
          .map(toCharacter)
          .filter((entry): entry is GtawCharacter => entry !== null)
      : [];

    return {
      id,
      username: typeof user.username === "string" ? user.username : "unknown",
      characters,
    };
  } catch (error) {
    return fail("OAuth exchange threw", error);
  }
}

/** Only a spelled-out no counts as one: false, 0, "0", "false", "no". */
function isExplicitlyFalse(value: unknown): boolean {
  if (value === false || value === 0) return true;
  if (typeof value !== "string") return false;
  return ["0", "false", "no"].includes(value.trim().toLowerCase());
}
