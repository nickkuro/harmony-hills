import type { FC, PropsWithChildren } from "hono/jsx";

import { FEATURE_META, featureOf, isPermission, permissionMeta, type Access, type Feature } from "../permissions.js";
import type { Viewer } from "./auth.js";
import { renderDiscordMarkdownInline, type MentionNames } from "./markdown.js";
import { twelveHour, utcDate, utcTime } from "../clock.js";
import { icon, type IconName } from "./icons.js";
import type { MemberNames } from "./memberNames.js";
import { formatDay, formatMoment } from "../dates.js";

/**
 * The page shell.
 *
 * Server-rendered throughout: no bundler, no client framework, and one small
 * served script in `scripts.ts`. Every page works with scripting off.
 *
 * Nothing is written inline. The recommended vhost sets `default-src 'self'`,
 * which blocks inline scripts outright — an inline one fails silently in
 * production while passing every test that renders HTML without running it.
 */

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Left off for a page anybody signed in may open. */
  feature?: Feature;
  /**
   * For an entry a rank opens as well as a feature — the website, which the
   * owners and Config holders can edit whether or not they hold Website.
   */
  allow?: (viewer: Viewer) => boolean;
  /**
   * Which counter, if any, rides on this entry as a badge.
   *
   * A key rather than a number, because the nav is a constant and the counts
   * are per request. Only things *waiting on somebody* get one: a badge that
   * shows how many records exist is a number, not a nudge, and a menu of
   * numbers is a menu nobody reads.
   */
  count?: keyof NavCounts;
}

/** What the menu can badge. Anything absent or zero draws nothing. */
export interface NavCounts {
  applications: number;
  incidents: number;
  leaves: number;
  /** Wholesale orders nobody has picked up yet. */
  orders: number;
  /** Shop orders nobody has confirmed yet. */
  shop: number;
  /** Reimbursements waiting on a decision or on payment. */
  reimbursements: number;
  /** Unread mail in the Inboxes of every mailbox the reader opens. */
  mail: number;
  /** Registration entries waiting for staff to check them. */
  registrations: number;
  /** Venue requests nobody has answered yet. */
  venue: number;
  /** Money owed back, waiting on somebody to send it or keep it. */
  refunds: number;
}

interface NavGroup {
  label: string;
  icon: IconName;
  items: NavItem[];
}

/**
 * The menu's sections: the reader's own paperwork first, then in the order
 * staff actually work: what's come in, who we have, what's on, then the money
 * and the paper trail.
 *
 * Overview sits outside these, first along the menu, because it is the way
 * home rather than a section of the dashboard.
 */
const NAV: NavGroup[] = [
  {
    // The market's own paperwork, starting with the reader's.
    label: "Market Ops",
    icon: "employment",
    items: [
      // Outside the permission checks: it is the reader's own record, so it is
      // here for anybody with one, which includes members holding no
      // management permission at all, who'd find nothing else here.
      { href: "/employment", label: "Your employment", icon: "employment", allow: (viewer) => Boolean(viewer.record()) },
      // The official record of personnel actions, a notice each. No feature:
      // everybody can read it. Hidden entries and adding are gated on the page.
      { href: "/records-desk", label: "Records Desk", icon: "policies" },
    ],
  },
  {
    label: "Personnel",
    icon: "records",
    items: [
      {
        href: "/applications",
        label: "Applications",
        icon: "applications",
        feature: "applications",
        count: "applications",
      },
      {
        href: "/personnel",
        label: "Records",
        icon: "records",
        feature: "personnel",
        count: "leaves",
      },
      { href: "/roster", label: "Roster", icon: "roster" },
      {
        href: "/activity",
        label: "Activity",
        icon: "activity",
        feature: "personnel",
      },
      {
        href: "/discipline",
        label: "Discipline",
        icon: "discipline",
        feature: "discipline",
      },
      {
        href: "/incidents",
        label: "Incidents",
        icon: "incidents",
        feature: "incidents",
        count: "incidents",
      },
      // The board's alone: who can't be hired, and why.
      { href: "/blacklist", label: "Blacklist", icon: "discipline", allow: (viewer) => viewer.isBoard() },
    ],
  },
  {
    label: "Scheduling",
    icon: "shifts",
    items: [
      { href: "/shifts", label: "Shifts", icon: "shifts", feature: "shifts" },
      { href: "/meetings", label: "Meetings", icon: "meetings", feature: "meetings" },
      { href: "/events", label: "Events", icon: "events", feature: "events" },
      { href: "/registrations", label: "Registrations", icon: "events", feature: "events", count: "registrations" },
      { href: "/venue-requests", label: "Venue requests", icon: "events", feature: "events", count: "venue" },
      { href: "/open", label: "We're open", icon: "shifts", allow: (viewer) => viewer.can("shifts.open") || viewer.can("config") },
    ],
  },
  {
    label: "Treasury",
    icon: "treasury",
    items: [
      { href: "/treasury", label: "Payroll", icon: "treasury", feature: "treasury" },
      { href: "/treasury/budget", label: "Budget", icon: "budget", feature: "treasury" },
      { href: "/treasury/report", label: "Monthly report", icon: "budget", feature: "treasury" },
      { href: "/treasury/bonus", label: "Sales bonus", icon: "treasury", feature: "treasury" },
      { href: "/donations", label: "Sales", icon: "donations", feature: "treasury" },
      { href: "/treasury/reimbursements", label: "Reimbursements", icon: "budget", feature: "treasury", count: "reimbursements" },
      { href: "/treasury/refunds", label: "Refunds", icon: "donations", feature: "treasury", count: "refunds" },
      { href: "/payment-links", label: "Payment links", icon: "donations", feature: "treasury" },
    ],
  },
  {
    // Orders from businesses on the wholesale portal and from the public on
    // the shop, and the partner agencies whose people work alongside ours.
    label: "Orders",
    icon: "budget",
    items: [
      { href: "/orders", label: "Wholesale orders", icon: "budget", feature: "orders", count: "orders" },
      { href: "/shop-orders", label: "Shop orders", icon: "budget", feature: "orders", count: "shop" },
      { href: "/orders/categories", label: "Product categories", icon: "budget", feature: "orders" },
      // People from partner agencies on file, what each agency turns up for,
      // and setting the agencies up. Setup alone is for whoever holds the
      // configuration, so either opens the entry.
      {
        href: "/agencies",
        label: "Agencies",
        icon: "roster",
        allow: (viewer) => viewer.can("personnel") || viewer.can("config"),
      },
    ],
  },
  {
    label: "Administration",
    icon: "settings",
    items: [
      // No feature: everybody is held to the policies, so everybody can read
      // them. Writing is gated on the page itself.
      { href: "/policies", label: "Policies", icon: "policies" },
      { href: "/site/pages", label: "Website", icon: "home", allow: (viewer) => viewer.mayEditSite() },
      { href: "/articles", label: "News", icon: "news", allow: (viewer) => viewer.mayWriteNews() },
      { href: "/social", label: "Facebrowser", icon: "news", allow: (viewer) => viewer.can("website.social") },
      { href: "/logs", label: "Audit log", icon: "logs", feature: "logs" },
      // No feature: everybody can read what's changed. Writing is gated on the page.
      { href: "/changelog", label: "Changelog", icon: "logs" },
      { href: "/settings/positions", label: "Positions", icon: "roster", feature: "config" },
      { href: "/access", label: "Who can do what", icon: "keys", allow: (viewer) => viewer.can("personnel") || viewer.can("config") },
      { href: "/settings", label: "Settings", icon: "settings", feature: "config" },
    ],
  },
];

/**
 * Whether a nav entry points at the page being rendered.
 *
 * A prefix match, so `/treasury/rates` still marks Payroll — a sub-page is
 * somewhere inside the section it hangs off. The exception is a sub-page that
 * has an entry of its own: `/treasury/budget` is under Payroll's href and is
 * not Payroll, so the entry with the longest matching href wins and the other
 * one steps aside.
 */
const NAV_HREFS = NAV.flatMap((group) => group.items.map((item) => item.href));

function matches(href: string, path: string): boolean {
  return path === href || path.startsWith(`${href}/`);
}

function isCurrent(href: string, path: string): boolean {
  if (!matches(href, path)) return false;
  return !NAV_HREFS.some(
    (other) => other.length > href.length && matches(other, path),
  );
}

/** The entries in a section this reader may open. */
function visibleItems(group: NavGroup, viewer: Viewer): NavItem[] {
  return group.items.filter((item) => (item.allow ? item.allow(viewer) : !item.feature || viewer.can(item.feature)));
}

/** The section the page being rendered sits in, if it sits in one. */
function sectionOf(path: string, viewer: Viewer): NavGroup | null {
  return NAV.find((group) => visibleItems(group, viewer).some((item) => isCurrent(item.href, path))) ?? null;
}

/**
 * What waits on an entry, as a badge. Only when there is something: a badge
 * reading 0 is a badge that has taught the reader to stop looking at badges.
 */
const Count: FC<{ waiting: number }> = ({ waiting }) =>
  waiting > 0 ? (
    <span class="count" title={`${waiting} waiting`}>
      {waiting > 99 ? "99+" : waiting}
    </span>
  ) : null;

const Ico: FC<{ name: IconName }> = ({ name }) => (
  <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon(name) }} />
);

/**
 * One section of the menu: its name along the bar, opening a panel of its
 * pages as tiles, two to a row.
 *
 * A `details`, so it opens with a click, a tap or the keyboard with scripting
 * off, like every other menu here. The script adds what a menu bar is
 * expected to do on top: one panel open at a time, shut on a click
 * elsewhere or Escape, and opening as the pointer passes over it.
 *
 * The section holding the page being read is underlined, and carries the
 * badges of everything in it, so work waiting is visible without opening
 * every panel to look.
 */
const NavDrop: FC<{ group: NavGroup; path: string; viewer: Viewer; counts: NavCounts }> = ({
  group,
  path,
  viewer,
  counts,
}) => {
  const visible = visibleItems(group, viewer);
  // A section whose every page is out of reach isn't on the menu at all,
  // rather than a heading that opens onto nothing.
  if (visible.length === 0) return null;

  const active = visible.some((item) => isCurrent(item.href, path));
  const waiting = visible.reduce((total, item) => total + (item.count ? counts[item.count] : 0), 0);

  return (
    <details class="drop" data-active={active ? "1" : undefined}>
      <summary class="top" aria-current={active ? "true" : undefined}>
        <Ico name={group.icon} />
        <span class="lbl">{group.label}</span>
        <Count waiting={waiting} />
        <span class="caret" aria-hidden="true" />
      </summary>
      <div class="panel">
        <p class="panel-head">{group.label}</p>
        <div class="navtiles">
          {visible.map((item) => (
            <a class="navtile" href={item.href} aria-current={isCurrent(item.href, path) ? "page" : undefined}>
              <Ico name={item.icon} />
              <span class="lbl">{item.label}</span>
              <Count waiting={item.count ? counts[item.count] : 0} />
            </a>
          ))}
        </div>
      </div>
    </details>
  );
};

/**
 * In-character mail: their own mailbox and their teams'. Config sets it up, so
 * opens it too, mailbox or not. Its own place along the menu and in the top
 * bar rather than a page inside a section, since it's somewhere people go
 * every day.
 */
const mayMail = (viewer: Viewer): boolean => Boolean(viewer.record()) || viewer.can("config");

/** The menu bar under the top bar: home, mail, then each section, Market Ops first. */
const MainNav: FC<{ viewer: Viewer; path: string; counts: NavCounts }> = ({ viewer, path, counts }) => (
  <nav class="mainnav" aria-label="Dashboard">
    <div class="row">
      <a class="top" href="/dashboard" aria-current={path === "/dashboard" ? "page" : undefined}>
        <Ico name="overview" />
        <span class="lbl">Overview</span>
      </a>
      {mayMail(viewer) ? (
        <a class="top" href="/mail" aria-current={isCurrent("/mail", path) ? "page" : undefined}>
          <Ico name="mail" />
          <span class="lbl">Mail</span>
          <Count waiting={counts.mail} />
        </a>
      ) : null}
      {NAV.map((group) => (
        <NavDrop group={group} path={path} viewer={viewer} counts={counts} />
      ))}
    </div>
  </nav>
);

/**
 * The section you're in, right under the menu: every page in it, the one
 * being read marked, so moving around a section is one click rather than a
 * trip back through the menu.
 */
const SectionBar: FC<{ group: NavGroup; viewer: Viewer; path: string; counts: NavCounts }> = ({
  group,
  viewer,
  path,
  counts,
}) => (
  <nav class="sectionbar" aria-label={group.label}>
    <div class="row">
      <span class="section-name">
        <Ico name={group.icon} />
        <span class="lbl">{group.label}</span>
        {/* Phones only: folds the pages away to the name, and back. A label
            for the checkbox at the top of the page, so it needs no script. */}
        <label class="fold" for="section-fold" title="Hide or show this section's pages" aria-label="Hide or show this section's pages" />
      </span>
      <div class="pages">
        {visibleItems(group, viewer).map((item) => (
          <a href={item.href} aria-current={isCurrent(item.href, path) ? "page" : undefined}>
            <Ico name={item.icon} />
            <span class="lbl">{item.label}</span>
            <Count waiting={item.count ? counts[item.count] : 0} />
          </a>
        ))}
      </div>
    </div>
  </nav>
);

/**
 * Which theme the reader has asked for.
 *
 * `null` means they haven't said, and the stylesheet falls through to their
 * operating system's preference. Stamped on the root server-side rather than
 * applied by script, so no page ever flashes the wrong theme first.
 */
export type Theme = "light" | "dark" | null;

/**
 * The clock in the top bar, in UTC.
 *
 * Every time the dashboard stores is UTC, and a shift posted for 19:00 means
 * 19:00 here — but the reader's own times are localised on the way out, so
 * nothing on the page otherwise says what the hour is in the timezone the
 * records are actually kept in. This is that.
 *
 * Rendered from the server's clock and then ticked by the script, so with
 * scripting off it reads as the time the page was served rather than as
 * nothing at all. `data-clock` marks both halves as the times on the page that
 * must not be localised — they are UTC on purpose — and names which half each
 * one is, so the script can tick them separately.
 *
 * It opens `/time`, which is the same clock at a readable size with the
 * reader's own alongside it. A clock is the obvious thing to click when the
 * question is what the time is somewhere else.
 */
const UtcClock: FC<{ path: string; hours: 12 | 24 }> = ({ path, hours }) => {
  // Server-rendered per request, and there is no client framework to hydrate
  // against, so reading the clock here is the whole of it.
  const now = new Date();
  const iso = now.toISOString();
  const face = hours === 12 ? twelveHour(utcTime(now)) : utcTime(now);

  return (
    <a
      class="clock"
      href="/time"
      aria-current={isCurrent("/time", path) ? "page" : undefined}
    >
      <div class="dial">
        <time datetime={iso} data-clock="time">
          {face}
        </time>
        <span class="zone">UTC</span>
      </div>
      {/* Written out rather than left to the reader to infer: past 23:00 in
          the western timezones the date here is already tomorrow's, which is
          the period a shift or a payment run would be filed under. */}
      <time class="date" datetime={iso.slice(0, 10)} data-clock="date">
        {utcDate(now)}
      </time>
    </a>
  );
};

/** Nothing waiting, for a page that hasn't counted. */
const NO_COUNTS: NavCounts = { applications: 0, incidents: 0, leaves: 0, orders: 0, shop: 0, registrations: 0, venue: 0, reimbursements: 0, mail: 0, refunds: 0 };

/**
 * Somebody's initials, in a circle.
 *
 * Drawn rather than fetched. A Discord avatar is a request to a CDN, and the
 * recommended vhost serves `default-src 'self'` — so on a correctly locked
 * down deployment the picture would simply not appear, leaving a hole where
 * the reader's face was meant to be. Initials always render, cost nothing,
 * and are enough to tell one signed-in person from another.
 */
export const Initials: FC<{ name: string }> = ({ name }) => {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0] ?? "")
    .join("")
    .toUpperCase();

  return <span class="pip" aria-hidden="true">{letters || "?"}</span>;
};

/**
 * The bar across the top of every page.
 *
 * What it holds is what somebody needs *while doing something else*: the way
 * home, what the time is in the timezone everything is filed in, and who they
 * are signed in as. The menu sits under it, and the two stay at the top of
 * the window together.
 *
 * Deliberately not a search box and not a notification bell. There is nothing
 * to search and nothing to notify: an empty search that returns nothing and a
 * bell that never rings are worse than the space they take.
 */
const TopBar: FC<{
  organisation: string;
  cssVersion: string;
  theme: Theme;
  viewer: Viewer;
  path: string;
  characters?: CharacterMenu | null;
  times: TimeMenu;
  /** Unread mail, for the envelope beside the documents. */
  mail: number;
}> = ({ organisation, cssVersion, theme, viewer, path, characters, times, mail }) => {
  const record = viewer.record();

  /*
   * The name on the chip is the character's, where there is one.
   *
   * A file belongs to a character, so the person the dashboard is treating you
   * as is the character you are acting as — not whatever the Discord nickname
   * happens to say. Where nothing is linked the two are the same thing anyway.
   */
  const active = characters?.options.find(
    (option) => option.id === characters.activeId,
  );
  const name = active?.name ?? viewer.member.displayName;
  const rank = active?.detail ?? record?.currentPosition ?? "Signed in";

  const chip = (
    <>
      <Initials name={name} />
      <span class="id">
        <span class="name">{name}</span>
        <span class="role">{rank}</span>
      </span>
    </>
  );

  return (
    <div class="topbar">
      {/* The name is the way home: every page is reachable from the overview,
          so there is always one click back to it. */}
      <a class="brand" href="/dashboard">
        {/* Decorative: the name is right beside it, so alt text would only
            make a screen reader say it twice. */}
        <img class="mark" src={`/assets/logo.png?v=${cssVersion}`} alt="" width="40" height="40" />
        <span class="brand-name">
          {organisation}
          <small>Staff dashboard</small>
        </span>
      </a>

      <UtcClock path={path} hours={times.hours} />

      {/* Search everything. A box on a wide screen; on a narrow one, the mark
          alone, which opens the search page with its own box. */}
      <form class="tb-search" method="get" action="/search" role="search">
        <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon("search") }} />
        <input type="search" name="q" placeholder="Search" aria-label="Search the dashboard" autocomplete="off" />
      </form>
      <a
        class="tb-search-link"
        href="/search"
        title="Search"
        aria-label="Search"
        aria-current={isCurrent("/search", path) ? "page" : undefined}
      >
        <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon("search") }} />
      </a>

      <div class="who">
        {/*
          The writing about how all this works, as a mark rather than a word.
          It was a link in the footer, which is where a reader's eye goes last
          and a hand goes never — and it is the one thing on the page somebody
          wants at the moment they are stuck, which is not a moment for
          scrolling. Beside the avatar it sits where the other "about you and
          this thing" controls already are.
        */}
        {/* Mail, from any page, with what's unread on it. */}
        {mayMail(viewer) ? (
          <a
            class="guides tb-mail"
            href="/mail"
            title={mail > 0 ? `Mail: ${mail} unread` : "Mail"}
            aria-label={mail > 0 ? `Mail, ${mail} unread` : "Mail"}
            aria-current={isCurrent("/mail", path) ? "page" : undefined}
          >
            <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon("mail") }} />
            {mail > 0 ? <span class="tb-badge">{mail > 99 ? "99+" : mail}</span> : null}
          </a>
        ) : null}
        <a
          class="guides"
          href="/docs"
          title="Documents"
          aria-label="Documents"
          aria-current={isCurrent("/docs", path) ? "page" : undefined}
        >
          <span
            class="ico"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: icon("docs") }}
          />
        </a>

        {/*
          The chip opens a menu: your account, the way back to the public
          site, and, with two characters or more, the way between them,
          because that is the question somebody has while doing something else:
          not "where is my account page" but "am I looking at this as Tom".

          A `details` rather than a script. The recommended vhost blocks inline
          script outright, and a menu that needs one is a menu that silently
          does not open. This one is also a real disclosure widget: tab reaches
          it, space opens it, escape closes it, all without us writing any of
          that.

          Sign out stays outside it either way. It sits a few pixels from the
          rest and it is the one that ends your session.
        */}
        <details class="me-menu">
          <summary
            class="me"
            aria-current={isCurrent("/account", path) ? "page" : undefined}
          >
            {chip}
            <span class="caret" aria-hidden="true" />
          </summary>
          <div class="menu">
            {characters && characters.options.length > 1 ? (
              <form method="post" action="/employment/character">
                <input type="hidden" name="_csrf" value={characters.csrf} />
                <input type="hidden" name="_action" value={characters.token} />
                <input type="hidden" name="back" value={path} />
                <p class="menu-head">Acting as</p>
                {characters.options.map((option) => (
                  <button
                    type="submit"
                    name="character"
                    value={String(option.id)}
                    class={option.id === characters.activeId ? "on" : undefined}
                    disabled={option.id === characters.activeId ? true : undefined}
                  >
                    <Initials name={option.name} />
                    <span class="id">
                      <span class="name">{option.name}</span>
                      <span class="role">{option.detail}</span>
                    </span>
                  </button>
                ))}
              </form>
            ) : null}
            {/*
              How times read, for the character being acted as. Buttons in a
              form, like the characters above, so it needs no script; the
              script is only what draws the times this way.
            */}
            <form method="post" action="/account/times" class="menu-times">
              <input type="hidden" name="_csrf" value={times.csrf} />
              <input type="hidden" name="back" value={path} />
              <p class="menu-head">Times</p>
              <div class="pair">
                {([12, 24] as const).map((hours) => (
                  <button
                    type="submit"
                    name="hours"
                    value={String(hours)}
                    class={times.hours === hours ? "on" : undefined}
                    aria-pressed={times.hours === hours ? "true" : "false"}
                  >
                    {hours}-hour
                  </button>
                ))}
              </div>
              <button
                type="submit"
                name="local"
                value={times.showLocal ? "off" : "on"}
                class={times.showLocal ? "on" : undefined}
                aria-pressed={times.showLocal ? "true" : "false"}
              >
                {times.showLocal ? "✓ My own time too, in (( ))" : "Show my own time too, in (( ))"}
              </button>
              <p class="menu-note">Shown in UTC, the server's time. Type times in UTC too.</p>
            </form>
            <ThemeSwitch theme={theme} path={path} csrf={viewer.session.csrfToken} />
            <nav class="menu-links" aria-label="Your account">
              <a href="/account">Your account</a>
              <a href="/">Return to public site</a>
            </nav>
          </div>
        </details>
        <a class="out" href="/auth/logout" title="Sign out">
          Sign out
        </a>
      </div>
    </div>
  );
};

/** How the reader likes times shown, for the menu and the page. */
export interface TimeMenu {
  hours: 12 | 24;
  showLocal: boolean;
  csrf: string;
}

/** The characters somebody may act as, for the chip in the top bar. */
export interface CharacterMenu {
  options: { id: number; name: string; detail: string }[];
  activeId: number | null;
  csrf: string;
  token: string;
}

/** The theme switch. A form, so it works with scripting off. */
const ThemeSwitch: FC<{ theme: Theme; path: string; csrf: string }> = ({
  theme,
  path,
  csrf,
}) => (
  <form class="menu-theme" method="post" action="/theme">
    <input type="hidden" name="_csrf" value={csrf} />
    <input type="hidden" name="next" value={path} />
    <p class="menu-head">Theme</p>
    <div class="pair three">
    {(
      [
        ["auto", "Auto", null],
        ["light", "Light", "light"],
        ["dark", "Dark", "dark"],
      ] as const
    ).map(([value, label, matches]) => (
      <button
        type="submit"
        name="theme"
        value={value}
        aria-pressed={theme === matches ? "true" : "false"}
        class={theme === matches ? "on" : undefined}
      >
        {label}
      </button>
    ))}
    </div>
  </form>
);

export const Layout: FC<
  PropsWithChildren<{
    title: string;
    organisation: string;
    viewer: Viewer;
    path: string;
    cssVersion: string;
    theme: Theme;
    /**
     * The outcome of the POST that redirected here, if there was one.
     *
     * Raw note text, not HTML: the lines are written in Discord markdown
     * because the same notes are read back by the commands, and they are put
     * through the renderer here so nothing reaches the page unescaped.
     */
    flash?: { tone: "ok" | "bad"; lines: string[] } | null;
    /** Display names for anything a flash line mentions. */
    mentions?: MentionNames;
    /** What is waiting, for the badges on the menu. */
    counts?: NavCounts;
    /**
     * Whether this page may use the whole window.
     *
     * Off by default, because the cap is what stops a paragraph of policy
     * running the length of a monitor. On for the pages laid out in columns,
     * where the cap does the opposite of what it is for: it leaves a hand's
     * width of nothing down the right-hand side and squeezes the two columns
     * together in the middle to make it.
     */
    wide?: boolean;
    /**
     * Shown until the reader has connected a GTA:W account.
     *
     * On every page rather than one of them, because it is the thing standing
     * between them and still being able to sign in once the Discord way back in
     * is switched off. A prompt they have to go looking for is one they will
     * meet on the day it stops being optional.
     */
    connectGtaw?: { csrf: string } | null;
    /** Characters for the chip in the top bar. Null where there is a choice of one. */
    characters?: CharacterMenu | null;
    /** How the reader likes times shown. */
    times: TimeMenu;
  }>
> = ({
  title,
  organisation,
  viewer,
  path,
  cssVersion,
  theme,
  flash,
  mentions,
  counts,
  wide,
  connectGtaw,
  characters,
  times,
  children,
}) => (
  // The script reads how to draw times from here: in 12 or 24 hours, and
  // whether the reader's own time follows in (( )).
  <html
    lang="en"
    data-theme={theme ?? undefined}
    data-hours={String(times.hours)}
    data-local={times.showLocal ? "on" : "off"}
  >
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      {/* Nothing here should be indexed, cached or previewed. */}
      <meta name="robots" content="noindex, nofollow, noarchive" />
      <meta name="referrer" content="same-origin" />
      <title>
        {title} — {organisation}
      </title>
      {/* Named, so the browser stops asking for /favicon.ico on its own. */}
      <link rel="icon" type="image/png" href={`/assets/logo.png?v=${cssVersion}`} />
      <link rel="stylesheet" href={`/assets/app.css?v=${cssVersion}`} />
    </head>
    <body>
      {/*
        Whether the menu is shown on a phone, held in a checkbox so the ☰ in
        the top bar works with scripting off: the stylesheet reads :checked.
        On a wider screen the menu is always there and this does nothing.
      */}
      <input type="checkbox" id="nav-toggle" class="nav-toggle" aria-label="Show or hide the menu" />
      {/* Whether the section bar's pages are folded away, on a phone. */}
      <input type="checkbox" id="section-fold" class="section-fold" aria-label="Hide or show this section's pages" />
      <div class="layout">
        {/*
          The top bar and the menu under it, held to the top of the window as
          the page scrolls: what time it is in UTC, who you are, and the way
          anywhere else are worth as much three screens into the audit log as
          at the top of it.
        */}
        <header class="masthead">
          <TopBar
            organisation={organisation}
            cssVersion={cssVersion}
            theme={theme}
            viewer={viewer}
            path={path}
            characters={characters}
            times={times}
            mail={(counts ?? NO_COUNTS).mail}
          />
          {/* On a phone the menu folds away behind this bar. A label for the
              checkbox at the top of the page, so it works with scripting off. */}
          <label class="menu-toggle" for="nav-toggle">
            <span class="bars" aria-hidden="true">
              <span />
            </span>
            Menu
            <span class="caret" aria-hidden="true" />
          </label>
          <MainNav viewer={viewer} path={path} counts={counts ?? NO_COUNTS} />
        </header>
        {(() => {
          const section = sectionOf(path, viewer);
          return section ? <SectionBar group={section} viewer={viewer} path={path} counts={counts ?? NO_COUNTS} /> : null;
        })()}
        <main>
          {/* The page's frame: centred, and as wide as the menu's, so the
              two line up and a wide screen isn't all on one side. */}
          <div class="frame">
          {connectGtaw ? (
            <form method="post" action="/connect" class="connect">
              <input type="hidden" name="_csrf" value={connectGtaw.csrf} />
              <div>
                <strong>Connect your GTA:World account</strong>
                <p class="muted small">
                  Signing in is moving to GTA:World. Connecting takes one click
                  and lets you keep getting in once the Discord sign-in is
                  turned off. Your Discord roles still decide what you can see.
                </p>
              </div>
              <button class="btn" type="submit">
                Connect
              </button>
            </form>
          ) : null}
          {flash && flash.lines.length > 0 ? (
            <div class={`flash ${flash.tone}`}>
              {flash.lines.map((line) => (
                <div
                  dangerouslySetInnerHTML={{
                    __html: renderDiscordMarkdownInline(line, mentions),
                  }}
                />
              ))}
            </div>
          ) : null}
          {/*
            The page's own content, wrapped so the footer below can be pushed
            to the bottom of a short one. Wrapped rather than laid out
            directly: as flex items every section on every page would stop
            collapsing its margins against its neighbour, and the spacing of
            the whole dashboard would shift to move one line.
          */}
          <div class={wide ? "page wide" : "page"}>{children}</div>
          <Foot />
          </div>
        </main>
      </div>
      {/* One served file, because the recommended CSP blocks inline
          scripts. Last in the body, so no defer is needed. */}
      <script src={`/assets/app.js?v=${cssVersion}`} />
    </body>
  </html>
);

/**
 * The bottom of a dashboard page: the disclaimer, and nothing else.
 *
 * It had the documents beside it until they moved up to the top bar, which is
 * where somebody reaches for them — the footer is where a reader's eye goes
 * last and a hand goes never. What is left is the one line addressed to the
 * person rather than to whoever they play, and it keeps the middle of the
 * page because there is no longer anything to push it off.
 */
const Foot: FC = () => (
  <footer class="foot">
    <Disclaimer />
  </footer>
);

/**
 * The disclaimer, on the bottom of every page.
 *
 * Double brackets because that is how GTA:W writes something said out of
 * character, and this is as out of character as it gets: it is the one line on
 * the dashboard addressed to the person rather than to whoever they play.
 *
 * On every page rather than tucked away on an about screen — somebody landing
 * on a roster or a payment run should be able to tell at a glance that this is
 * a private tool and not something the roleplay server runs.
 */
const Disclaimer: FC = () => (
  <p class="disclaimer">
    (( Not an official GTA:World Website. Operated by Awucard. ))
  </p>
);

/** A bare page for login and errors, with no navigation to speak of. */
export const Bare: FC<
  PropsWithChildren<{
    title: string;
    organisation: string;
    cssVersion: string;
    theme: Theme;
  }>
> = ({ title, organisation, cssVersion, theme, children }) => (
  <html lang="en" data-theme={theme ?? undefined}>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="robots" content="noindex, nofollow, noarchive" />
      <meta name="referrer" content="same-origin" />
      <title>
        {title} — {organisation}
      </title>
      {/* Named, so the browser stops asking for /favicon.ico on its own. */}
      <link rel="icon" type="image/png" href={`/assets/logo.png?v=${cssVersion}`} />
      <link rel="stylesheet" href={`/assets/app.css?v=${cssVersion}`} />
    </head>
    <body>
      <div class="login">
        {/* Bigger here than in the sidebar: this is the first page anybody
            sees, and it's the only branding on it. */}
        <img
          class="mark"
          src={`/assets/logo.png?v=${cssVersion}`}
          alt=""
          width="76"
          height="76"
        />
        {children}
        <Disclaimer />
      </div>
    </body>
  </html>
);

// ---------------------------------------------------------------------------
// Small shared pieces
// ---------------------------------------------------------------------------

/**
 * A timestamp the reader's browser localises.
 *
 * `datetime` carries ISO-8601 UTC and the served script rewrites the text; the
 * UTC value stays put when it can't run. Pass `dateOnly` where a time of day
 * would be noise.
 */
export const When: FC<{ ms: number | null; dateOnly?: boolean }> = ({
  ms,
  dateOnly,
}) =>
  ms ? (
    <time datetime={new Date(ms).toISOString()} data-fmt={dateOnly ? "date" : undefined}>
      {dateOnly ? formatDay(ms) : formatMoment(ms)} UTC
    </time>
  ) : (
    <span class="muted">—</span>
  );

/**
 * Somebody, by the name the server knows them by.
 *
 * The id is kept in the title rather than printed: it is what somebody needs
 * about twice a year, to paste into Discord's own search, and what everybody
 * else has to read past every time. Where no name could be found — they have
 * left, or the bot has not seen them and the lookup is still to come — the id
 * shows, because a number is better than a blank.
 */
export const Member: FC<{
  id: string | null;
  names: MemberNames;
  /** What to say when there is no id at all. */
  none?: string;
}> = ({ id, names, none }) => {
  if (!id) return <span class="muted">{none ?? "—"}</span>;

  const name = names.get(id);
  if (!name) {
    return (
      <span class="mono" title="Not in the server, or not seen yet">
        {id}
      </span>
    );
  }

  return <span title={id}>{name}</span>;
};

export const Tag: FC<
  PropsWithChildren<{ tone?: "ok" | "warn" | "bad" }>
> = ({ tone, children }) => (
  <span class={tone ? `tag ${tone}` : "tag"}>{children}</span>
);

/**
 * A page somebody may read but not change. Every control inside is disabled
 * by the browser itself, so it reads the same and nothing can be sent.
 */
export const ReadOnly: FC<PropsWithChildren<{ needs: string }>> = ({ needs, children }) => (
  <>
    <p class="notice">
      You can read this, but changing it needs <strong>{needs}</strong>.
    </p>
    <fieldset class="readonly" disabled>
      {children}
    </fieldset>
  </>
);

/**
 * A page's sections side by side on a wide screen, stacked on a narrow one.
 * For the pages put together in the server rather than in one component.
 * A column left out (null) leaves the other the whole width, rather than a
 * gap where it would have been.
 */
export const Columns: FC<{ cols: unknown[]; variant?: "even" | "side" }> = ({ cols, variant }) => {
  const present = cols.filter((col) => col !== null && col !== undefined && col !== false);
  if (present.length < 2) return <>{present as never}</>;
  return (
    <div class={variant ? `columns ${variant}` : "columns"}>
      {present.map((col) => (
        <div class="col">{col as never}</div>
      ))}
    </div>
  );
};

export const Empty: FC<PropsWithChildren> = ({ children }) => (
  <div class="empty">{children}</div>
);

/** Feature labels, so the "no access" page can name what someone is missing. */
export function featureLabel(feature: Feature): string {
  return FEATURE_META[feature].label;
}

/** A feature's label, or one action's, for saying what somebody is missing. */
export function accessLabel(access: Access): string {
  return isPermission(access) ? permissionMeta(access).label : FEATURE_META[featureOf(access)].label;
}
