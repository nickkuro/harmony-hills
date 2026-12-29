import { LOGO_URL } from "../web/logo.js";
import type { FC, PropsWithChildren } from "hono/jsx";
import type { SitePageRow } from "../db/siteStore.js";
import { DEFAULT_TIME_PREFERENCE, type TimePreference } from "../db/timePreferenceStore.js";
import { SITE_JS } from "./assets.js";

/** How many navigation links sit in the header before the rest go under More. */
const NAV_INLINE = 5;

/**
 * The frame every public page sits in: header, navigation, footer.
 *
 * Works with scripting off, like the dashboard. The phone menu is a
 * `details`, not a script; the theme is stamped on the root as the page is
 * rendered, so the right one paints first.
 */

/**
 * The name as it's painted on the sign: the place on the first line and the
 * kind of business under it, where the name ends in one.
 */
function signName(organisation: string): { main: string; sub: string | null } {
  const match = organisation.match(/^(.+?)\s+((?:farmers'?|farm)?\s*market(?:\s+.*)?)$/i);
  return match ? { main: match[1]!, sub: match[2]! } : { main: organisation, sub: null };
}

/** The line in the strip over the header, when the home page has no summary. */
const DEFAULT_TAGLINE = "Local, organic and fresh. Open every weekend in Harmony";

/** An address the footer may link to: https, and nothing else. */
const safeLink = (url: string | null | undefined): boolean => Boolean(url && /^https:\/\/\S+$/i.test(url));

export interface SiteUser {
  /** The character they're acting as, or the account name before one is chosen. */
  name: string;
  initials: string;
  /** Orders for a partner, so the menu offers the portal. */
  partner?: boolean;
  /**
   * How they read times, for the page and the menu's Times choice. Null for
   * somebody with neither a character nor a Discord link to keep it by.
   */
  times?: (TimePreference & { csrf: string }) | null;
  /** Unread mail, once they're acting as a character; null before. */
  mail?: number | null;
}

export interface SiteFlash {
  tone: "ok" | "bad";
  lines: string[];
}

export const SiteLayout: FC<
  PropsWithChildren<{
    title: string;
    organisation: string;
    description: string;
    path: string;
    nav: SitePageRow[];
    cssVersion: string;
    theme: "light" | "dark" | null;
    user: SiteUser | null;
    /** Somebody signed in to the dashboard too, so the header can offer it. */
    staff: boolean;
    /** Whether GTA:World sign-in is set up. Without it there's no button. */
    signInAvailable?: boolean;
    flash: SiteFlash | null;
    /** The editing bar, for somebody allowed to edit this page. */
    editBar?: unknown;
    /** Extra script, only for the editor. The site's own always loads. */
    script?: string | null;
    /** Extra stylesheet, only for the editor. */
    styles?: string | null;
    /** A robots hint for pages nobody should find through a search engine. */
    noindex?: boolean;
    /** The seasonal look, stamped on the root so the stylesheet can follow it. */
    season?: "none" | "autumn";
    /** The server's invite, from Settings, for the footer's Discord button. */
    discordInvite?: string | null;
    /** The Facebrowser page, from Settings, for the footer's camera button. */
    facebrowser?: string | null;
    /** The in-game hotline, from Settings, for the footer. */
    hotline?: string | null;
  }>
> = ({ title, organisation, description, path, nav, cssVersion, theme, user, staff, signInAvailable = true, flash, editBar, script, styles, noindex, season, discordInvite, facebrowser, hotline, children }) => {
  const isHome = path === "/";
  const links = nav.filter((page) => page.inNav && page.slug);
  /*
   * The header holds so many links before it would have to wrap onto a
   * second line. The rest go under More, in the order set in the site
   * editor, so whoever orders the navigation decides what stays in view.
   */
  const inline = links.slice(0, NAV_INLINE);
  const more = links.slice(NAV_INLINE);
  const current = (slug: string) =>
    path === `/${slug}` || path.startsWith(`/${slug}/`) ? "page" : undefined;
  const signIn = `/auth/login?for=site&next=${encodeURIComponent(path)}`;
  const signOut = "/auth/logout?site=1";
  const times = user?.times ?? DEFAULT_TIME_PREFERENCE;
  const sign = signName(organisation);
  const tagline = description.trim() || DEFAULT_TAGLINE;

  return (
    <html
      lang="en"
      data-theme={theme ?? undefined}
      class={season === "autumn" ? "fall" : undefined}
      data-hours={String(times.hours)}
      data-local={times.showLocal ? "on" : "off"}
    >
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{isHome ? organisation : `${title} — ${organisation}`}</title>
        {description ? <meta name="description" content={description} /> : null}
        {noindex ? <meta name="robots" content="noindex" /> : null}
        <meta property="og:title" content={isHome ? organisation : title} />
        <meta property="og:site_name" content={organisation} />
        <link rel="icon" href={LOGO_URL} type="image/png" />
        <link rel="stylesheet" href={`/assets/site.css?v=${cssVersion}`} />
        {styles ? <link rel="stylesheet" href={styles} /> : null}
      </head>
      <body>
        <a class="skip" href="#main">
          Skip to the page
        </a>
        {editBar as never}
        <div class="topbar">
          <div class="wrap">
            <p>
              <span class="dot" aria-hidden="true" />
              {tagline}
            </p>
            <span class="topbar-right">
              {hotline?.trim() ? (
                <span class="call">
                  Call ahead <strong>{hotline.trim()}</strong>
                </span>
              ) : null}
              <a class="order-online" href="/shop" aria-current={path === "/shop" ? "page" : undefined}>
                Order online →
              </a>
            </span>
          </div>
        </div>
        <header class="site-head">
          <div class="wrap">
            <a class="brand" href="/">
              <img src={LOGO_URL} alt="" width="50" height="50" />
              <span class="brand-name">
                {sign.main}
                {sign.sub ? <small>{sign.sub}</small> : null}
              </span>
            </a>
            <nav class="nav" aria-label="Main">
              {inline.map((page) => (
                <a href={`/${page.slug}`} aria-current={current(page.slug)}>
                  {page.title}
                </a>
              ))}
              {more.length > 0 ? (
                <details class="more">
                  <summary aria-current={more.some((page) => current(page.slug)) ? "page" : undefined}>
                    More <span class="caret" aria-hidden="true" />
                  </summary>
                  <div class="more-list">
                    {more.map((page) => (
                      <a href={`/${page.slug}`} aria-current={current(page.slug)}>
                        {page.title}
                      </a>
                    ))}
                  </div>
                </details>
              ) : null}
            </nav>
            <details class="menu">
              <summary aria-label="Menu">☰</summary>
              <nav aria-label="Menu">
                {links.map((page) => (
                  <a href={`/${page.slug}`}>{page.title}</a>
                ))}
                <a href="/shop">Order online</a>
                <a href="/venue">Book the venue</a>
                {user ? <a href="/my-applications">My applications</a> : null}
                {user?.partner ? <a href="/portal">Wholesale orders</a> : null}
                {user?.mail != null ? <a href="/site/mail">{user.mail > 0 ? `Mail (${user.mail})` : "Mail"}</a> : null}
                {user ? <a href="/characters">Switch character</a> : null}
                {staff ? <a href="/dashboard">Go to dashboard</a> : null}
                {user ? <a href={signOut}>Sign out</a> : null}
              </nav>
            </details>
            <div class="who">
              {staff ? (
                <a class="btn ghost small dash" href="/dashboard" title="Go to the staff dashboard">
                  Dashboard
                </a>
              ) : null}
              {user ? (
                /* A details rather than a script, like the dashboard's: it
                   opens with the keyboard and without scripting. */
                <details class="acct">
                  <summary class="chip" title="Your account">
                    <span class="pip">{user.initials}</span>
                    <span class="long">{user.name}</span>
                    <span class="caret" aria-hidden="true" />
                  </summary>
                  <nav aria-label="Your account">
                    <p class="acct-head">Your account</p>
                    <a href="/my-applications">My applications</a>
                    <a href="/shop">My shop orders</a>
                    {user.partner ? <a href="/portal">Wholesale orders</a> : null}
                    {user.mail != null ? <a href="/site/mail">{user.mail > 0 ? `Mail (${user.mail})` : "Mail"}</a> : null}
                    <a href="/characters">Switch character</a>
                    <a href="/link-discord">Discord account</a>
                    {staff ? <a href="/dashboard">Go to dashboard</a> : null}
                    {user.times ? (
                      /* The same choice as the dashboard's, kept for the
                         character they're acting as. */
                      <form class="acct-times" method="post" action="/site/times">
                        <input type="hidden" name="_csrf" value={user.times.csrf} />
                        <input type="hidden" name="next" value={path} />
                        <p class="acct-head">Times</p>
                        <div class="pair">
                          {([12, 24] as const).map((hours) => (
                            <button
                              type="submit"
                              name="hours"
                              value={String(hours)}
                              class={user.times!.hours === hours ? "on" : undefined}
                              aria-pressed={user.times!.hours === hours ? "true" : "false"}
                            >
                              {hours}-hour
                            </button>
                          ))}
                        </div>
                        <button
                          type="submit"
                          name="local"
                          value={user.times.showLocal ? "off" : "on"}
                          class={user.times.showLocal ? "on" : undefined}
                          aria-pressed={user.times.showLocal ? "true" : "false"}
                        >
                          {user.times.showLocal ? "✓ My own time too, " : "Show my own time too, "}
                          <span class="nb">in (( ))</span>
                        </button>
                        <p class="acct-note">Shown in UTC, the server's time.</p>
                      </form>
                    ) : null}
                    <a class="out" href={signOut}>
                      Sign out
                    </a>
                  </nav>
                </details>
              ) : signInAvailable ? (
                <a class="btn gtaw" href={signIn}>
                  <span class="pip">GW</span>
                  <span class="long">Sign in with GTA:World</span>
                </a>
              ) : null}
            </div>
          </div>
          {/* The stall's awning, hanging over the top of the page. */}
          <div class="awning-wrap" aria-hidden="true">
            <div class="awning" />
          </div>
        </header>

        {flash && flash.lines.length > 0 ? (
          <div class={`flash${flash.tone === "bad" ? " bad" : ""}`} role="status">
            {flash.lines.map((line) => (
              <div>{line}</div>
            ))}
          </div>
        ) : null}

        <main id="main">{children}</main>

        <footer class="site">
          {/* The hills the footer rises out of. */}
          <svg class="footer-hills" viewBox="0 0 1440 70" preserveAspectRatio="none" aria-hidden="true">
            <path class="h-back" d="M0 70 V38 C 180 8 330 10 520 30 C 700 48 860 6 1060 14 C 1220 20 1330 40 1440 30 V70 Z" />
            <path class="h-front" d="M0 70 V52 C 220 30 420 34 640 50 C 860 66 1080 26 1260 36 C 1350 41 1400 48 1440 46 V70 Z" />
          </svg>
          <div class="wrap">
            <div class="signoff">
              <p>
                See you at the market<span>.</span>
              </p>
              <a class="btn primary" href="/visit">
                Plan your visit
              </a>
            </div>
            <div class="cols">
              <div>
                <a class="brand" href="/">
                  <img src={LOGO_URL} alt="" width="50" height="50" />
                  {organisation}
                </a>
                {description ? <p class="muted small">{description}</p> : null}
                {/* An in-game number, so text rather than a tel: link, which
                    would try to ring it on a real phone. */}
                {hotline?.trim() ? (
                  <p class="hotline">
                    <span aria-hidden="true">☎</span> Hotline <strong>{hotline.trim()}</strong>
                  </p>
                ) : null}
                {/* Only an https address is ever made a link: these are typed
                    into Settings, and a page shouldn't trust them further. */}
                {safeLink(discordInvite) || safeLink(facebrowser) ? (
                  <div class="socials">
                    {safeLink(discordInvite) ? (
                      <a class="btn discord" href={discordInvite!} rel="noopener">
                        {/* Discord's own mark. */}
                        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
                          <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
                        </svg>
                        (( Join our Discord ))
                      </a>
                    ) : null}
                    {safeLink(facebrowser) ? (
                      <a class="social facebrowser" href={facebrowser!} rel="noopener" title="Our Facebrowser page" aria-label="Our Facebrowser page">
                        {/* The camera from Facebrowser's own logo: the ring, and
                            the camera inside it. */}
                        <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
                          <circle class="fb-ink" cx="20" cy="20" r="17.6" fill="none" stroke-width="2.6" />
                          <rect class="fb-ink-fill" x="11.4" y="11.4" width="3.6" height="2.6" rx="0.8" />
                          <path class="fb-ink-fill" d="M15.8 13.6l1.2-2.3h6l1.2 2.3z" />
                          <rect class="fb-ink-fill" x="9.6" y="13.4" width="20.8" height="14.6" rx="3" />
                          <circle class="fb-cut" cx="20" cy="20.9" r="5.4" />
                          <circle class="fb-ink-fill" cx="20" cy="20.9" r="4.2" />
                          <circle class="fb-cut" cx="20" cy="20.9" r="3" />
                          <circle class="fb-ink-fill" cx="20" cy="20.9" r="2.1" />
                          <circle class="fb-cut" cx="21" cy="19.9" r="0.7" />
                          <circle class="fb-cut" cx="27.3" cy="16.2" r="1.05" />
                        </svg>
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div>
                <h4>The market</h4>
                {links.map((page) => (
                  <a href={`/${page.slug}`}>{page.title}</a>
                ))}
              </div>
              <div>
                <h4>Get involved</h4>
                <a href="/shop">Order online</a>
                <a href="/venue">Book the venue</a>
                <a href="/portal">Wholesale orders</a>
                <a href="/positions">Open positions</a>
                <a href="/whats-on">What's on</a>
                <a href="/visit">Visit us</a>
              </div>
              {user || signInAvailable || staff ? (
              <div>
                <h4>Your account</h4>
                {user ? <a href="/my-applications">My applications</a> : null}
                {user?.partner ? <a href="/portal">Wholesale orders</a> : null}
                {user?.mail != null ? <a href="/site/mail">Mail</a> : null}
                {!user && signInAvailable ? <a href={signIn}>Sign in with GTA:World</a> : null}
                {user ? <a href="/characters">Switch character</a> : null}
                {user ? <a href="/link-discord">Discord account</a> : null}
                {staff ? <a href="/dashboard">Go to dashboard</a> : null}
                {user ? <a href={signOut}>Sign out</a> : null}
              </div>
              ) : null}
            </div>
            {/* Checked by origin rather than a token: it sets one cookie, a
                colour preference, and visitors who aren't signed in have
                no session to hold a token in. */}
            {(
              <form class="theme-switch" method="post" action="/site/theme">
                <input type="hidden" name="next" value={path} />
                {(["auto", "light", "dark"] as const).map((choice) => (
                  <button
                    type="submit"
                    name="theme"
                    value={choice}
                    aria-pressed={(theme ?? "auto") === choice ? "true" : "false"}
                  >
                    {choice === "auto" ? "Auto" : choice === "light" ? "Light" : "Dark"}
                  </button>
                ))}
              </form>
            )}
            <p class="ooc">(( Not an official GTA:World Website. Operated by Awucard. ))</p>
          </div>
        </footer>
        <script src={SITE_JS} defer />
        {script ? <script src={script} defer /> : null}
      </body>
    </html>
  );
};
