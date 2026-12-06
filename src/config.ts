import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(
      `Missing required environment variable ${name}. Copy .env.example to .env and fill it in.`,
    );
  }
  return value.trim();
}

/**
 * Discord IDs are 17-20 digit snowflakes. Checking here turns a leftover
 * placeholder or a stray space into one clear line at start-up, rather than an
 * "Invalid Form Body" stack trace from the API later on.
 */
function snowflake(name: string, value: string): string {
  if (!/^\d{17,20}$/.test(value)) {
    throw new Error(
      `${name} must be a Discord ID (17 to 20 digits, nothing else) but is set to "${value}". ` +
        "Copy it from the Developer Portal and check no placeholder text is left around it.",
    );
  }
  return value;
}

function flag(name: string): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  return value === "true" || value === "1" || value === "yes";
}

export interface ZiplineSettings {
  /** Base URL with no trailing slash, e.g. https://i.example.com */
  baseUrl: string;
  token: string;
  folder: string | null;
}

/**
 * Zipline is optional. It is only considered configured when both the URL and
 * the token are present — half-configured is treated as off rather than
 * failing every upload at runtime.
 */
function ziplineSettings(): ZiplineSettings | null {
  const rawUrl = process.env.ZIPLINE_URL?.trim();
  const token = process.env.ZIPLINE_TOKEN?.trim();

  if (!rawUrl || !token) {
    if (rawUrl || token) {
      console.warn(
        "[config] ZIPLINE_URL and ZIPLINE_TOKEN must both be set. Consent uploads are disabled.",
      );
    }
    return null;
  }

  let baseUrl: string;
  try {
    baseUrl = new URL(rawUrl).origin + new URL(rawUrl).pathname.replace(/\/+$/, "");
  } catch {
    throw new Error(
      `ZIPLINE_URL is not a valid URL: "${rawUrl}". Use the instance root, e.g. https://i.example.com`,
    );
  }

  return {
    baseUrl,
    token,
    folder: process.env.ZIPLINE_FOLDER?.trim() || null,
  };
}

export interface WebSettings {
  host: string;
  port: number;
  /** Public origin with no trailing slash, e.g. https://harmonyhills.example.com */
  publicUrl: string;
  /** The one guild the dashboard manages. */
  guildId: string;
  clientSecret: string;
  /** Absolute session lifetime in hours, however active the user is. */
  sessionHours: number;
}

/**
 * The dashboard is optional and off unless asked for.
 *
 * Unlike Zipline, a half-configured web server is not treated as "off": the
 * intent to run one is explicit, so a missing secret is a mistake worth
 * failing on rather than a feature to quietly skip.
 */
function webSettings(): WebSettings | null {
  if (!flag("WEB_ENABLED")) return null;

  const rawUrl = process.env.WEB_PUBLIC_URL?.trim();
  if (!rawUrl) {
    throw new Error(
      "WEB_ENABLED is on but WEB_PUBLIC_URL is not set. It must be the address people visit, e.g. https://harmonyhills.example.com",
    );
  }

  let publicUrl: string;
  try {
    const parsed = new URL(rawUrl);
    publicUrl = parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    throw new Error(`WEB_PUBLIC_URL is not a valid URL: "${rawUrl}".`);
  }

  // Cookies are set Secure, so a plain-http origin would log everyone out on
  // arrival with no visible reason. Localhost is exempt for development.
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(publicUrl);
  if (!publicUrl.startsWith("https://") && !isLocal) {
    throw new Error(
      `WEB_PUBLIC_URL must be https, but is "${publicUrl}". Session cookies are set Secure and a browser will discard them over plain http.`,
    );
  }

  const port = Number(process.env.WEB_PORT?.trim() || "8080");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`WEB_PORT must be a port number, but is "${String(process.env.WEB_PORT)}".`);
  }

  const sessionHours = Number(process.env.WEB_SESSION_HOURS?.trim() || "168");
  if (!Number.isFinite(sessionHours) || sessionHours <= 0) {
    throw new Error(
      `WEB_SESSION_HOURS must be a positive number of hours, but is "${String(process.env.WEB_SESSION_HOURS)}".`,
    );
  }

  return {
    host: process.env.WEB_HOST?.trim() || "127.0.0.1",
    port,
    publicUrl,
    guildId: snowflake("WEB_GUILD_ID", required("WEB_GUILD_ID")),
    clientSecret: required("DISCORD_CLIENT_SECRET"),
    sessionHours,
  };
}

export interface GtawSettings {
  clientId: string;
  clientSecret: string;
  /**
   * Whether the Discord sign-in stays reachable as a way back in.
   *
   * Off by default, and deliberately not a second front door. The
   * affiliated-website rules say authentication should be done only via GTA:W
   * OAuth, so leaving Discord on offer beside it would put the site back where
   * it started. What this buys is a way back in when GTA:W is the problem: the
   * service is down, an account is locked, a link is wrong. It is reachable
   * only from a sign-in that has already failed, and every use of it is logged.
   */
  discordFallback: boolean;
}

/**
 * GTA:W OAuth, off unless asked for.
 *
 * Like the dashboard and unlike Zipline, half-configured is a mistake worth
 * failing on: switching this on is the deliberate act, so a missing secret is
 * a typo to catch at start-up rather than a feature to quietly skip.
 *
 * It has no meaning without the dashboard, because the redirect URI is derived
 * from `WEB_PUBLIC_URL` and there is nothing to sign in to otherwise. Saying so
 * here turns a silently dead setting into one clear line.
 */
function gtawSettings(): GtawSettings | null {
  if (!flag("GTAW_ENABLED")) return null;

  if (!flag("WEB_ENABLED")) {
    throw new Error(
      "GTAW_ENABLED is on but WEB_ENABLED is off. GTA:W sign-in is the dashboard's login, so there is nothing for it to sign in to.",
    );
  }

  return {
    clientId: required("GTAW_CLIENT_ID"),
    clientSecret: required("GTAW_CLIENT_SECRET"),
    discordFallback: flag("GTAW_DISCORD_FALLBACK"),
  };
}

export const env = {
  token: required("DISCORD_TOKEN"),
  clientId: snowflake("CLIENT_ID", required("CLIENT_ID")),
  devGuildId: (() => {
    const value = process.env.DEV_GUILD_ID?.trim();
    return value ? snowflake("DEV_GUILD_ID", value) : null;
  })(),
  databasePath: process.env.DATABASE_PATH?.trim() || "./data/applications.sqlite",
  /**
   * Register slash commands on start-up. Containers have no convenient way to
   * run a one-off `npm run deploy`, so this makes it a setting instead.
   */
  deployOnStart: flag("DEPLOY_COMMANDS"),
  /**
   * Optional Fleeca merchant API key, for sending payroll directly instead of
   * uploading a CSV. Secret, so it lives in the environment rather than the DB.
   */
  fleecaApiKey: process.env.FLEECA_API_KEY?.trim() || null,
  /**
   * Whether the dashboard exposes a payments callback for Fleeca to poke.
   *
   * Off by default and separate from the API key, so the URL can be registered
   * with GTA:W before it is live, and switched off again without giving up
   * payroll. Needs the dashboard, since it is a route on it.
   */
  fleecaCallback: flag("FLEECA_CALLBACK_ENABLED"),
  /**
   * Optional Facebrowser Page API key, for posting to the market's page from
   * the dashboard. Made on face.gta.world under API keys, by somebody who owns
   * or admins the page. Secret, so it lives in the environment.
   */
  facebrowserApiKey: process.env.FACEBROWSER_API_KEY?.trim() || null,
  /** Optional Zipline instance for hosting consent records. */
  zipline: ziplineSettings(),
  /** Optional staff web dashboard. Null when WEB_ENABLED is off. */
  web: webSettings(),
  /**
   * GTA:W OAuth. Null when GTAW_ENABLED is off, which leaves the dashboard on
   * the Discord flow. Both work during the migration.
   */
  gtaw: gtawSettings(),
};
