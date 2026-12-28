import { MAIL_STYLES } from "./mailStyles.js";
import { FRAME_RULES } from "../photoFrame.js";
import { MARKET_THEME } from "./marketTheme.js";

/**
 * The stylesheet, as a string.
 *
 * `tsc` only emits JavaScript, so a `.css` file in `src` would never reach
 * `dist` and the Dockerfile would need a copy step. Keeping it in a module
 * means the build stays exactly `tsc` and the asset ships with the code.
 *
 * The asset URL is content-hashed over this string, so editing it busts its own
 * cache. Nothing here may contain a backtick or a dollar-brace: this is a
 * template literal, and either would end it early or interpolate into it.
 *
 * ## Theming
 *
 * Colours come from the brand mark in `logo.ts`: the barn orange, the olive of
 * its leaves and ridge, the dark green-grey of its hill, and the cream it is
 * drawn on.
 *
 * Two themes, and the switch happens **server-side** — `layout.tsx` stamps
 * `data-theme` on the root from a cookie. That is deliberate: setting it from
 * script would flash the wrong theme on every page load, and the dashboard is
 * built to work with scripting off, which a script-driven toggle would not.
 *
 *   no attribute        the reader's OS preference decides, dark if it has none
 *   data-theme="dark"   forced dark
 *   data-theme="light"  forced light
 *
 * Every token must be defined in **both** palettes. A token defined only in the
 * dark block renders as nothing at all in light mode.
 */
export const STYLESHEET = `
:root {
  /* --- The brand, straight off the mark. Not theme-dependent. ------------ */
  --brand-hill-deep: #3f4433;
  --brand-hill: #55574a;
  --brand-barn: #c84e06;
  --brand-barn-bright: #ef9a5c;
  --brand-clay: #6b7447;
  --brand-bark: #2f2a20;
  --brand-cream: #fcf0dc;

  /*
   * The sidebar keeps the logo's hill green in both themes, so the mark always sits
   * on the colour it was drawn against and the brand doesn't change character
   * when somebody switches to light.
   */
  --rail-top: #4a4d3e;
  --rail: var(--brand-hill-deep);
  --rail-line: #5c5f4f;
  --rail-text: #ebe1d4;
  --rail-muted: #bcbca8;
  --rail-hover: rgba(255, 255, 255, 0.07);

  --radius: 10px;
  --radius-sm: 7px;
  /* How wide the menu and the page go, side by side in one frame. */
  --content-max: 1600px;
  --ease: 140ms ease;
}

/* --- Dark: the default, and the fallback where no preference is known. --- */
:root,
:root[data-theme="dark"] {
  color-scheme: dark;

  --bg: #1c1d16;
  --bg-tint: #232519;
  --panel: #282a1f;
  --panel-2: #303427;
  --panel-3: #3b4030;
  --line: #454a37;
  --line-soft: #34382a;

  --text: #ece4d4;
  --heading: #f8f0e5;
  --muted: #b5b6a1;

  --accent: var(--brand-barn);
  --accent-ink: #fffaf2;
  --accent-tint: rgba(226, 110, 40, 0.14);
  --accent-edge: rgba(226, 110, 40, 0.42);
  --link: #f09a5e;

  --danger: #ef4444;
  --warn: #f59e0b;
  --ok: #22c55e;

  --ok-text: #7fe0a8;
  --ok-bg: rgba(34, 197, 94, 0.13);
  --ok-border: rgba(34, 197, 94, 0.34);
  --warn-text: #fbc356;
  --warn-bg: rgba(245, 158, 11, 0.13);
  --warn-border: rgba(245, 158, 11, 0.34);
  --bad-text: #fca5a5;
  --bad-bg: rgba(239, 68, 68, 0.13);
  --bad-border: rgba(239, 68, 68, 0.34);

  --glow: rgba(226, 110, 40, 0.07);
  --shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
  --shadow-lift: 0 6px 20px rgba(0, 0, 0, 0.45);
  --scroll-thumb: var(--panel-3);
  --scroll-thumb-hover: #4e543f;
}

/* --- Light: the cream of the logo, with olive ink. ------------------- */
:root[data-theme="light"] {
  color-scheme: light;

  --bg: #f6e9d2;
  --bg-tint: #fcf0dc;
  --panel: #fffdf8;
  --panel-2: #f6ecdd;
  --panel-3: #ebdcc7;
  --line: #dccbb2;
  --line-soft: #e8dac6;

  --text: #3a3d30;
  --heading: #2f3324;
  --muted: #74776a;

  --accent: #c84e06;
  --accent-ink: #fffaf2;
  --accent-tint: rgba(200, 78, 6, 0.15);
  --accent-edge: rgba(200, 78, 6, 0.5);
  --link: #a3410a;

  --danger: #c53030;
  --warn: #b4780a;
  --ok: #16803d;

  --ok-text: #14602f;
  --ok-bg: rgba(22, 128, 61, 0.1);
  --ok-border: rgba(22, 128, 61, 0.3);
  --warn-text: #85570a;
  --warn-bg: rgba(180, 120, 10, 0.12);
  --warn-border: rgba(180, 120, 10, 0.32);
  --bad-text: #9c2626;
  --bad-bg: rgba(190, 40, 40, 0.1);
  --bad-border: rgba(190, 40, 40, 0.3);

  --glow: rgba(85, 87, 74, 0.06);
  --shadow: 0 1px 2px rgba(46, 36, 25, 0.08);
  --shadow-lift: 0 6px 20px rgba(46, 36, 25, 0.14);
  --scroll-thumb: #d8c6ac;
  --scroll-thumb-hover: #c7b294;
}

/*
 * Only the light palette is repeated under the media query, and only for a root
 * that hasn't been told otherwise. Dark is already on bare :root, so this is the
 * one direction that needs stating.
 */
@media (prefers-color-scheme: light) {
  :root:not([data-theme="dark"]) {
    color-scheme: light;

    --bg: #f6e9d2;
    --bg-tint: #fcf0dc;
    --panel: #fffdf8;
    --panel-2: #f6ecdd;
    --panel-3: #ebdcc7;
    --line: #dccbb2;
    --line-soft: #e8dac6;

    --text: #3a3d30;
    --heading: #2f3324;
    --muted: #74776a;

    --accent: #c84e06;
    --accent-ink: #fffaf2;
    --accent-tint: rgba(200, 78, 6, 0.15);
    --accent-edge: rgba(200, 78, 6, 0.5);
    --link: #a3410a;

    --danger: #c53030;
    --warn: #b4780a;
    --ok: #16803d;

    --ok-text: #14602f;
    --ok-bg: rgba(22, 128, 61, 0.1);
    --ok-border: rgba(22, 128, 61, 0.3);
    --warn-text: #85570a;
    --warn-bg: rgba(180, 120, 10, 0.12);
    --warn-border: rgba(180, 120, 10, 0.32);
    --bad-text: #9c2626;
    --bad-bg: rgba(190, 40, 40, 0.1);
    --bad-border: rgba(190, 40, 40, 0.3);

    --glow: rgba(85, 87, 74, 0.06);
    --shadow: 0 1px 2px rgba(46, 36, 25, 0.08);
    --shadow-lift: 0 6px 20px rgba(46, 36, 25, 0.14);
    --scroll-thumb: #d8c6ac;
    --scroll-thumb-hover: #c7b294;
  }
}

* { box-sizing: border-box; }

body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font: 15px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* One soft wash behind everything, so the page reads as lit from the top left
   rather than as a flat fill. Fixed, so it doesn't slide under long tables. */
body::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background:
    radial-gradient(70ch 40ch at 12% -6%, var(--glow), transparent 70%),
    linear-gradient(var(--bg-tint), var(--bg) 40%);
}

::selection { background: var(--accent-edge); color: var(--accent-ink); }

a { color: var(--link); text-decoration: none; }
a:hover { text-decoration: underline; }

/* One visible focus treatment for everything, rather than the browser default
   on some controls and nothing at all on the rest. */
:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 3px;
}

/* Thin, and in the page's own colours rather than the browser's grey. */
* { scrollbar-width: thin; scrollbar-color: var(--scroll-thumb) transparent; }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--scroll-thumb); border-radius: 999px; border: 2px solid transparent; background-clip: content-box; }
::-webkit-scrollbar-thumb:hover { background: var(--scroll-thumb-hover); background-clip: content-box; }

/* ---------------------------------------------------------------------------
 * The frame: the masthead across the top (the top bar, and the menu under
 * it), the bar for the section you're in, then the page.
 * ------------------------------------------------------------------------ */
.layout { display: flex; flex-direction: column; min-height: 100vh; }

/*
 * The phone menu's switch. Never seen but still reachable: shrunk to a point
 * rather than hidden, because display:none would take it out of the tab order
 * and the ☰ is a label, which can't hold focus of its own.
 */
.nav-toggle,
.section-fold {
  position: fixed;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
  margin: 0;
  opacity: 0;
  pointer-events: none;
}

/*
 * The masthead keeps the logo's deep hill green in both themes, as the sidebar did,
 * so the mark always sits on the colour it was drawn against. Everything in
 * it, the account menu and the section panels included, reads off these
 * tokens, so it's set once here rather than for every control in it.
 */
.masthead {
  -webkit-tap-highlight-color: transparent;
  position: sticky;
  top: 0;
  z-index: 6;
  color-scheme: dark;
  --text: var(--rail-text);
  --heading: #fff;
  --muted: var(--rail-muted);
  --line: var(--rail-line);
  --line-soft: rgba(255, 255, 255, 0.08);
  --panel: var(--rail-top);
  --panel-2: rgba(255, 255, 255, 0.07);
  --panel-3: rgba(255, 255, 255, 0.12);
  --accent-tint: rgba(226, 110, 40, 0.18);
  --accent-edge: rgba(226, 110, 40, 0.45);
  --link: var(--brand-barn-bright);
  color: var(--text);
  background: linear-gradient(180deg, var(--rail-top), var(--rail));
  border-bottom: 1px solid var(--rail-line);
  box-shadow: var(--shadow);
}

/* How many are waiting. Only ever drawn above zero, so it never has to read
   as "nothing to do". */
.mainnav .count,
.sectionbar .count {
  flex: none;
  min-width: 18px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--brand-barn);
  color: #2a1c05;
  font-size: 11px;
  font-weight: 700;
  line-height: 16px;
  text-align: center;
}

/* --- The menu: Overview, your employment, then a section each. ---------- */
/* Never wrapped, unlike a plain .row: the menu is one line or, on a phone, a list. */
.mainnav .row { display: flex; flex-wrap: nowrap; align-items: stretch; gap: 4px; max-width: calc(var(--content-max) + 68px); margin: 0 auto; padding: 0 22px; }
.mainnav .top {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 100%;
  padding: 11px 12px 12px;
  border-bottom: 2px solid transparent;
  color: var(--rail-text);
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  list-style: none;
  transition: color var(--ease), border-color var(--ease);
}
.mainnav .top::-webkit-details-marker { display: none; }
.mainnav .top:focus-visible,
.mainnav .navtile:focus-visible,
.sectionbar a:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--radius-sm); }
.mainnav .top::marker { content: ""; }
.mainnav .top:hover,
.mainnav .drop[open] > .top { color: #fff; text-decoration: none; }
.mainnav .top .ico { display: flex; opacity: 0.7; }
.mainnav .top:hover .ico,
.mainnav .top[aria-current] .ico { opacity: 1; }
/* Underlined where you are: the page itself, or the section it sits in. */
.mainnav .top[aria-current] { color: #fff; border-bottom-color: var(--brand-barn); }
.mainnav .caret {
  width: 0;
  height: 0;
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid currentColor;
  opacity: 0.6;
  transition: transform var(--ease);
}
.mainnav .drop { position: relative; }
.mainnav .drop[open] .caret { transform: rotate(180deg); }

/* A section's panel: its name, then its pages as tiles, two to a row. */
.mainnav .panel {
  position: absolute;
  top: calc(100% + 1px);
  left: 0;
  z-index: 7;
  width: 470px;
  padding: 14px 14px 12px;
  background: var(--rail-top);
  border: 1px solid var(--rail-line);
  border-top: 0;
  border-radius: 0 0 var(--radius) var(--radius);
  box-shadow: var(--shadow-lift);
}
/* The sections at the right-hand end open leftwards, so their panels don't
   run off the side of the window. */
.mainnav .drop:nth-last-child(-n+2) .panel { left: auto; right: 0; }
.mainnav .panel-head {
  margin: 0 6px 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--rail-line);
  font-size: 13px;
  font-weight: 700;
  color: var(--rail-muted);
}
.mainnav .navtiles { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 8px; }
.mainnav .navtile {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 7px 8px;
  border-radius: var(--radius-sm);
  color: var(--rail-text);
  font-size: 14px;
  transition: background var(--ease), color var(--ease);
}
.mainnav .navtile .lbl { flex: 1; min-width: 0; }
.mainnav .navtile .ico {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid var(--rail-line);
  transition: border-color var(--ease), background var(--ease);
}
.mainnav .navtile .ico svg { width: 17px; height: 17px; }
.mainnav .navtile:hover { background: var(--rail-hover); color: #fff; text-decoration: none; }
.mainnav .navtile:hover .ico { border-color: var(--accent-edge); }
.mainnav .navtile[aria-current="page"] { color: #fff; font-weight: 600; }
.mainnav .navtile[aria-current="page"] .ico {
  background: rgba(226, 110, 40, 0.18);
  border-color: var(--accent-edge);
  color: var(--brand-barn-bright);
}

/* --- The section you're in, right under the menu. ----------------------- */
.sectionbar { background: var(--panel); border-bottom: 1px solid var(--line); }
.sectionbar .row { display: flex; flex-wrap: nowrap; align-items: stretch; max-width: calc(var(--content-max) + 68px); margin: 0 auto; padding: 0 22px; }
.sectionbar .section-name {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  margin-right: 8px;
  padding: 0 16px 0 12px;
  border-right: 1px solid var(--line);
  color: var(--heading);
  font-size: 13.5px;
  font-weight: 700;
  white-space: nowrap;
}
.sectionbar .section-name .ico { display: flex; color: var(--accent); }
/* Scrolls sideways rather than wrapping when a section has more pages than
   the width: one row is what makes it read as tabs. */
.sectionbar .pages {
  display: flex;
  flex-wrap: nowrap;
  gap: 2px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.sectionbar .pages::-webkit-scrollbar { display: none; }
.sectionbar a {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 11px 10px 10px;
  border-bottom: 2px solid transparent;
  color: var(--muted);
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
  transition: color var(--ease), border-color var(--ease);
}
.sectionbar a .ico { display: flex; opacity: 0.75; }
.sectionbar a:hover { color: var(--text); text-decoration: none; }
.sectionbar a[aria-current="page"] { color: var(--heading); border-bottom-color: var(--accent); }
.sectionbar a[aria-current="page"] .ico { opacity: 1; color: var(--accent); }
/* The fold is for phones; a desktop has the room to keep the pages out. */
.sectionbar .fold { display: none; }

/* The phones' Menu bar, under the top bar. Only shown where the menu folds. */
.menu-toggle { display: none; }

/*
 * Narrower than the menu: it folds away behind a Menu bar across the width.
 * Opened, the sections are a grid of buttons, and a section's pages open in a
 * panel laid over the page below them, one to a line, scrolling on its own
 * if it's long. The section bar puts its name on a line of its own, with a
 * cross to fold its pages away, and the pages scroll sideways under it.
 */
@media (max-width: 960px) {
  .menu-toggle {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 20px;
    border-top: 1px solid var(--rail-line);
    color: var(--rail-text);
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
  }
  .menu-toggle:hover { color: #fff; }
  .nav-toggle:focus-visible ~ .layout .menu-toggle { outline: 2px solid var(--accent); outline-offset: -4px; }
  /* Three bars, drawn rather than typed so they sit the same in every font. */
  .menu-toggle .bars { display: flex; align-items: center; height: 14px; }
  .menu-toggle .bars span,
  .menu-toggle .bars span::before,
  .menu-toggle .bars span::after {
    display: block;
    position: relative;
    width: 18px;
    height: 2px;
    border-radius: 2px;
    background: currentColor;
    content: "";
  }
  .menu-toggle .bars span::before { position: absolute; top: -6px; }
  .menu-toggle .bars span::after { position: absolute; top: 6px; }
  .menu-toggle .caret {
    width: 0;
    height: 0;
    border-left: 4px solid transparent;
    border-right: 4px solid transparent;
    border-top: 5px solid currentColor;
    opacity: 0.7;
    transition: transform var(--ease);
  }
  .nav-toggle:checked ~ .layout .menu-toggle .caret { transform: rotate(180deg); }

  .mainnav { display: none; position: relative; }
  .nav-toggle:checked ~ .layout .mainnav { display: block; }
  .mainnav .row {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 8px;
    padding: 2px 14px 16px;
  }
  .mainnav .drop { position: static; }
  .mainnav .top {
    height: auto;
    padding: 12px 14px;
    border: 0;
    border-radius: var(--radius);
    font-size: 14.5px;
  }
  /* Filled where you are, and while a section's panel is open. */
  .mainnav .top[aria-current],
  .mainnav .drop[open] > .top { background: rgba(255, 255, 255, 0.09); }
  .mainnav .top[aria-current] { box-shadow: inset 0 -2px 0 var(--brand-barn); }
  .mainnav .panel,
  .mainnav .drop:nth-last-child(-n+2) .panel {
    top: calc(100% - 8px);
    left: 12px;
    right: 12px;
    width: auto;
    max-height: 62vh;
    max-height: 62dvh;
    overflow-y: auto;
    padding: 16px 14px 12px;
    border: 1px solid var(--rail-line);
    border-radius: var(--radius);
  }
  .mainnav .panel-head { font-size: 14px; color: var(--rail-text); }
  .mainnav .navtiles { grid-template-columns: 1fr; gap: 2px; }
  .mainnav .navtile { padding: 9px 10px; font-size: 15px; }
  .mainnav .navtile[aria-current="page"] { background: rgba(255, 255, 255, 0.08); }

  .sectionbar .row { flex-direction: column; padding: 0; }
  .sectionbar .section-name { margin: 0; padding: 12px 16px 6px 18px; border-right: 0; font-size: 15px; }
  .sectionbar .section-name .lbl { flex: 1; }
  .sectionbar .fold {
    display: flex;
    position: relative;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    margin: -4px -6px -4px 0;
    border-radius: 999px;
    color: var(--muted);
    cursor: pointer;
  }
  .sectionbar .fold:hover { background: var(--panel-2); color: var(--text); }
  /* A cross while the pages show; a chevron to bring them back once folded. */
  .sectionbar .fold::before,
  .sectionbar .fold::after {
    content: "";
    position: absolute;
    width: 14px;
    height: 2px;
    border-radius: 2px;
    background: currentColor;
    transform: rotate(45deg);
  }
  .sectionbar .fold::after { transform: rotate(-45deg); }
  .section-fold:checked ~ .layout .sectionbar .fold::before { width: 9px; transform: translateX(-3px) rotate(45deg); }
  .section-fold:checked ~ .layout .sectionbar .fold::after { width: 9px; transform: translateX(3px) rotate(-45deg); }
  .section-fold:checked ~ .layout .sectionbar .pages { display: none; }
  .section-fold:checked ~ .layout .sectionbar .section-name { padding-bottom: 12px; }
  .section-fold:focus-visible ~ .layout .sectionbar .fold { outline: 2px solid var(--accent); }
  /* Sideways, with a thin bar to say there's more to the right. */
  .sectionbar .pages { padding: 0 8px 4px; scrollbar-width: thin; }
  .sectionbar .pages::-webkit-scrollbar { display: block; height: 4px; }
}

/* ---------------------------------------------------------------------------
 * The top bar.
 *
 * Sticky, because what it holds — where you are, the hour everything is filed
 * in, who you are signed in as — is worth as much three screens into the audit
 * log as it is at the top of it.
 * ------------------------------------------------------------------------ */
.topbar { display: flex; align-items: center; gap: 14px; max-width: calc(var(--content-max) + 68px); margin: 0 auto; padding: 10px 34px; }
/* The way home, and the name of the place. */
.topbar .brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  margin-right: auto;
  color: var(--heading);
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.15;
}
.topbar .brand:hover { text-decoration: none; }
.topbar .brand .mark { display: block; flex: none; border-radius: 999px; }
.topbar .brand-name { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.topbar .brand small { display: block; color: var(--muted); font-size: 11.5px; font-weight: 500; letter-spacing: 0.02em; }

.topbar .who { display: flex; align-items: center; gap: 10px; }
/* Search everything: a box on a wide screen, the mark alone on a narrow one. */
.tb-search { position: relative; display: flex; align-items: center; margin: 0; }
.tb-search .ico { position: absolute; left: 10px; display: flex; color: var(--muted); pointer-events: none; }
.tb-search .ico svg { width: 15px; height: 15px; }
.topbar .tb-search input[type="search"] { width: 190px; height: 34px; margin: 0; padding: 6px 12px 6px 32px; border-radius: 999px; font-size: 13px; background-color: var(--panel-2); transition: width var(--ease); }
.topbar .tb-search input[type="search"]:focus { width: 260px; }
.tb-search-link { display: none; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 999px; color: var(--muted); }
.tb-search-link:hover, .tb-search-link[aria-current="page"] { background: var(--panel-2); color: var(--text); }
.tb-search-link .ico { display: flex; }
.tb-search-link svg { width: 17px; height: 17px; }
@media (max-width: 1100px) {
  .tb-search { display: none; }
  .tb-search-link { display: flex; }
}
/*
 * An application, laid out as cards: what was said and answered down the
 * middle, and what can be done about it down the side. The layout follows
 * GovNet's recruitment page, which ThePlod's work made the model for.
 */
.app-head h1 { margin-bottom: 4px; }
.app-layout { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 18px; align-items: start; margin-top: 18px; }
.app-main, .app-side { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
.app-page .panel { background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow); overflow: hidden; }
.app-page .panel.app-interview { margin-top: 16px; }
.app-page .panel-head {
  display: flex; align-items: center; gap: 10px; padding: 14px 18px; cursor: pointer; list-style: none;
  font-size: 15px; font-weight: 700; color: var(--heading); user-select: none;
}
.app-page .panel-head::-webkit-details-marker { display: none; }
.app-page .panel-head::marker { content: ""; }
.app-page .panel-head::after {
  content: ""; margin-left: auto; width: 8px; height: 8px; border-right: 2px solid var(--muted); border-bottom: 2px solid var(--muted);
  transform: rotate(45deg); transition: transform var(--ease); flex: none;
}
.app-page .panel[open] > .panel-head::after { transform: rotate(-135deg); }
.app-page .panel[open] > .panel-head { border-bottom: 1px solid var(--line); }
.app-page .panel-head:hover { background: var(--panel-2); }
.app-page .panel-ico { display: flex; color: var(--accent); }
.app-page .panel-ico svg { width: 18px; height: 18px; }
.app-page .panel-count {
  min-width: 22px; padding: 1px 7px; border-radius: 6px; background: var(--panel-2); border: 1px solid var(--line);
  font-size: 11.5px; font-weight: 700; color: var(--muted); text-align: center; font-variant-numeric: tabular-nums;
}
.app-page .panel-body { padding: 16px 18px; }
.app-page .panel-body > :last-child { margin-bottom: 0; }
.app-page .panel-body > dl.record { margin: 0; }
.app-page .panel-body h2 { font-size: 13px; margin: 6px 0 10px; }
.app-page .panel-body h2:first-child { margin-top: 0; }
.app-page .panel-bar {
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: -16px -18px 16px; padding: 12px 18px;
  border-bottom: 1px solid var(--line-soft); background: var(--panel-2);
}
.app-page .panel-bar-note { margin-left: auto; }
/* The interview, across the top. */
.interview-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px 18px; }
.interview-strip > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.interview-strip .wide { grid-column: 1 / -1; margin: 0; }
/* Messages as cards: who, what they are, when, then what they said. */
.app-page .msg-card { padding: 16px 18px; background: var(--panel-2); box-shadow: none; }
.app-page .msg-card header { display: flex; align-items: center; gap: 12px; color: var(--text); font-size: 14px; padding-bottom: 12px; margin-bottom: 12px; }
.app-page .msg-who { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.app-page .msg-who strong { color: var(--heading); }
.app-page .msg-meta { font-size: 12px; color: var(--muted); }
.app-page .msg-when { margin-left: auto; font-size: 12px; color: var(--muted); white-space: nowrap; align-self: flex-start; }
.app-page .role { font-weight: 600; }
.app-page .role.staff { color: var(--accent); }
.app-page .role.applicant { color: var(--warn-text); }
.app-page .msg-card.from-applicant { border-left: 3px solid var(--warn); margin-left: 0; }
.app-page .msg-foot { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line-soft); font-size: 12px; color: var(--muted); text-align: right; }
.avatar {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 36px; height: 36px; border-radius: 999px;
  background: var(--accent-tint); color: var(--heading); border: 1px solid var(--accent-edge); font-size: 13px; font-weight: 700; letter-spacing: 0.02em;
}
.avatar.applicant { background: var(--warn-bg); border-color: var(--warn); }
.avatar.small { width: 26px; height: 26px; font-size: 10.5px; }
/* Write reply: a button that opens the letter underneath the bar. */
.app-page .composer { flex: 0 0 auto; }
.app-page .composer > summary { list-style: none; display: inline-flex; }
.app-page .composer > summary::-webkit-details-marker { display: none; }
.app-page .composer[open] { flex: 1 0 100%; order: 10; }
.app-page .composer[open] > summary { margin-bottom: 12px; }
.app-page .composer form { display: flex; flex-direction: column; gap: 10px; }
/* The side column's folds. */
.app-side .panel-body { padding: 12px; display: flex; flex-direction: column; gap: 12px; }
.subpanel { border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--bg, var(--panel)); overflow: hidden; }
.subpanel > summary {
  display: flex; align-items: center; gap: 8px; padding: 11px 14px; cursor: pointer; list-style: none;
  font-size: 13px; font-weight: 700; color: var(--heading); background: var(--panel-2);
}
.subpanel > summary::-webkit-details-marker { display: none; }
.subpanel > summary::after {
  content: ""; margin-left: auto; width: 6px; height: 6px; border-right: 2px solid var(--muted); border-bottom: 2px solid var(--muted);
  transform: rotate(45deg); transition: transform var(--ease);
}
.subpanel[open] > summary::after { transform: rotate(-135deg); }
.subpanel[open] > summary { border-bottom: 1px solid var(--line); }
.sub-ico { font-size: 13px; }
.subpanel-body { padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.subpanel-body p { margin: 0; }
.subpanel-body form { display: flex; flex-direction: column; gap: 10px; margin: 0; }
.subpanel-body label { margin: 0; font-size: 12.5px; font-weight: 600; color: var(--heading); }
.subpanel-body label input, .subpanel-body label textarea, .subpanel-body label select { margin-top: 4px; font-weight: 400; }
.subpanel-body label .tiny { display: block; margin-top: 4px; font-weight: 400; color: var(--muted); }
.app-side .panel-bar { margin: -12px -12px 0; padding: 10px 12px; }
.side-label { display: block; margin: 4px 0 0; font-size: 12px; font-weight: 700; color: var(--heading); }
.side-value { font-weight: 600; }
.side-note { font-size: 12px; color: var(--muted); }
.side-after { margin-top: 4px; }
.joined-row { display: flex; align-items: stretch; }
.joined-row select { flex: 1; min-width: 0; margin: 0; border-top-right-radius: 0; border-bottom-right-radius: 0; }
.joined-row .btn { border-top-left-radius: 0; border-bottom-left-radius: 0; }
.btn.block { display: flex; width: 100%; justify-content: center; }
details.mini { border-top: 1px dashed var(--line-soft); padding-top: 8px; }
details.mini > summary { cursor: pointer; font-size: 13px; font-weight: 600; color: var(--link); }
details.mini[open] > summary { margin-bottom: 8px; }
details.mini form { display: flex; flex-direction: column; gap: 8px; }
.side-record { display: grid; grid-template-columns: max-content 1fr; gap: 8px 14px; margin: 0; font-size: 13px; }
.side-record dt { color: var(--muted); }
.side-record dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
/* Case notes. */
.app-page #case-notes .panel-body { gap: 10px; }
.add-note { border-top: 0; padding-top: 0; }
.case-note { border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 12px 14px; background: var(--panel-2); font-size: 13.5px; }
.case-note header { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.case-note header .tiny { margin-left: auto; }
.case-note .body p { margin: 0 0 8px; }
.case-note .body > :last-child { margin-bottom: 0; }
.note-tools { display: flex; justify-content: flex-end; margin: 8px 0 0; }
@media (max-width: 1080px) {
  .app-layout { grid-template-columns: 1fr; }
  .interview-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 640px) {
  .interview-strip { grid-template-columns: 1fr; }
  .app-page .panel-bar-note { margin-left: 0; }
  .app-page .msg-card header { flex-wrap: wrap; }
}
/* Activity checks on the activity page. */
.check-intro { margin: 18px 0 6px; }
.check-intro h2 { margin: 0 0 4px; }
.check-intro p { margin: 0 0 10px; }
.check-quiet { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 0 0 10px; }
.check-bar {
  display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px 14px; margin: 14px 0 10px; padding: 12px 14px;
  border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel);
}
.check-bar > strong { flex: 1 0 100%; font-size: 13px; color: var(--heading); }
.check-bar label { display: flex; flex-direction: column; gap: 4px; margin: 0; font-size: 12px; }
.check-bar input[name="days"] { width: 5em; margin: 0; }
.check-bar .check-note { flex: 1 1 240px; }
.check-bar .check-note input { width: 100%; margin: 0; }
.check-form .tick-col { width: 1%; text-align: center; }
.check-form .tick-col input { width: 16px; height: 16px; margin: 0; }
.check-skipped { padding-left: 18px; }
.check-send { display: flex; gap: 10px; margin-top: 16px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
/* The monthly money report. */
.report-pick { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 12px 0 4px; }
.report-pick select { width: auto; margin: 0; }
.report-pick .btn:last-child { margin-left: auto; }
.report-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 0 28px; }
.report-section { margin-top: 22px; min-width: 0; }
.report-section h2 { margin: 0 0 8px; font-size: 17px; }
table.report-table { width: 100%; }
table.report-table td.num, table.report-trend .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
table.report-table tr.total td { font-weight: 700; border-top: 2px solid var(--line); }
table.report-table tr.over td:first-child { box-shadow: inset 3px 0 0 var(--danger); }
.tone-bad { color: var(--bad-text); }
.report-scroll { overflow-x: auto; }
table.report-trend { width: 100%; }
table.report-trend tr.this td { background: var(--accent-tint); font-weight: 600; }
table.report-trend td.bars, table.report-trend th.bars { width: 34%; min-width: 120px; }
table.report-trend .bar, .report-key .bar { display: block; height: 6px; border-radius: 3px; margin: 2px 0; }
.bar.in { background: var(--ok, #1f9d6b); }
.bar.none { visibility: hidden; }
.money-report .tiles { margin-top: 16px; }
.bar.out { background: var(--warn); }
.report-key .bar { display: inline-block; width: 18px; vertical-align: middle; margin: 0 4px 0 10px; }
@media (max-width: 640px) {
  table.report-trend .bars, .report-key { display: none; }
}
@media (max-width: 800px) {
  .report-cols { grid-template-columns: 1fr; }
  .report-pick .btn:last-child { margin-left: 0; }
}
/* An event's wrap-up. */
.wrap-section { margin-top: 26px; }
.wrap-section h2 { margin: 0 0 8px; font-size: 17px; }
.wrap-section h3 { margin: 16px 0 6px; font-size: 14px; }
.wrap-people { display: flex; flex-wrap: wrap; gap: 6px; list-style: none; margin: 0; padding: 0; }
.wrap-people li { padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); font-size: 13px; }
.wrap-scroll { overflow-x: auto; }
table.wrap-money { width: auto; min-width: 280px; }
table.wrap-money td.num { text-align: right; font-variant-numeric: tabular-nums; padding-left: 40px; }
table.wrap-money tr.total td { font-weight: 700; border-top: 2px solid var(--line); }
.wrap-links { margin: 0; padding-left: 18px; }
.wrap-winners { margin: 6px 0 10px; padding: 0; list-style: none; }
.wrap-winners li { margin: 2px 0; }
.wrap-link { margin: 14px 0; }
.wrap-section .callout { margin-top: 12px; }
/* Who can do what. */
.access-filter { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; margin: 16px 0 6px; }
.access-filter label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
.access-filter select { margin: 0; min-width: 14em; max-width: 100%; }
.access-section { margin-top: 26px; }
.access-scroll { overflow-x: auto; }
.access-section h2 { margin: 0 0 2px; font-size: 16px; }
.access-section > p { margin: 0 0 8px; }
table.access-table td { vertical-align: top; }
table.access-table td:first-child { width: 34%; }
table.access-table td:nth-child(2) { width: 30%; }
.access-desc { display: block; margin-top: 2px; }
.access-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.access-chips .chip { display: inline-block; padding: 2px 8px; border-radius: 999px; background: var(--panel-2); border: 1px solid var(--line-soft); font-size: 12px; white-space: nowrap; }
.access-people summary { cursor: pointer; }
.access-people p { margin: 6px 0 0; }
.access-person { margin-top: 18px; }
.access-person h2 { margin: 0; }
.access-list { display: grid; grid-template-columns: max-content 1fr; gap: 8px 16px; margin: 14px 0 0; }
.access-list dt { font-weight: 600; color: var(--heading); }
.access-list dd { margin: 0; }
@media (max-width: 640px) {
  .access-list { grid-template-columns: 1fr; gap: 2px; }
  .access-list dd { margin-bottom: 8px; }
  table.access-table td:first-child, table.access-table td:nth-child(2) { width: auto; }
}
/* The search page. */
.search-big { display: flex; gap: 8px; max-width: 640px; margin: 8px 0 6px; }
.search-big input { flex: 1; margin: 0; font-size: 16px; }
.search-jump { display: flex; flex-wrap: wrap; gap: 6px; margin: 18px 0 8px; }
.search-jump a { padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; font-size: 13px; color: var(--text); }
.search-jump a:hover { background: var(--panel-2); text-decoration: none; }
.search-jump .count { color: var(--muted); font-variant-numeric: tabular-nums; }
.search-group { margin-top: 22px; }
.search-group h2 { display: flex; align-items: center; gap: 8px; font-size: 15px; margin: 0 0 8px; }
.search-group h2 .ico { display: flex; color: var(--muted); }
.search-group ul { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); overflow: hidden; }
.search-group li + li { border-top: 1px solid var(--line-soft); }
.search-group li a { display: flex; flex-direction: column; gap: 2px; padding: 10px 14px; color: var(--text); }
.search-group li a:hover { background: var(--panel-2); text-decoration: none; }
.search-title { font-weight: 600; color: var(--heading); }
.search-meta { font-size: 12.5px; color: var(--muted); }
.search-snippet { font-size: 13px; color: var(--text); overflow-wrap: anywhere; }
.search-group mark { background: var(--accent-tint); color: inherit; border-radius: 2px; padding: 0; }
.search-more { margin: 6px 2px 0; }
/* Initials in a circle. A CDN avatar would not survive the
   recommended content-security policy, and a hole is worse than a monogram. */
.topbar .pip {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  background: var(--accent-tint);
  border: 1px solid var(--accent-edge);
  color: var(--heading);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
}
/* The name is a link to your own account. Given the padding and the rounding
   of a control rather than the underline of a link: it sits in a bar of
   chrome, and chrome that underlines on hover reads as a stray sentence. */
.topbar .who .me {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 8px 4px 5px;
  margin: -4px 0;
  border-radius: 999px;
  color: inherit;
  transition: background var(--ease);
}
.topbar .who .me:hover { background: var(--panel-2); text-decoration: none; }
.topbar .who .me[aria-current="page"] { background: var(--accent-tint); }
.topbar .who .id { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }
.topbar .who .name { font-size: 13px; font-weight: 600; color: var(--text); }
.topbar .who .role { font-size: 11px; color: var(--muted); }
/* The documents, as a mark beside the avatar. Sized and rounded like the chip
   next to it so the pair reads as one set of controls rather than as a stray
   icon; quiet until it is wanted, which is most of the time.

   Home, at the other end of the bar, is the same kind of mark and shares the
   look. It sits hard against the page's name, which it leads back from. */
.topbar .who .guides {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 999px;
  color: var(--muted);
  transition: background var(--ease), color var(--ease);
}
.topbar .who .guides:hover,
.topbar .who .guides:focus-visible {
  background: var(--panel-2);
  color: var(--text);
  text-decoration: none;
}
.topbar .who .guides[aria-current="page"] { background: var(--accent-tint); color: var(--heading); }
.topbar .who .guides .ico { display: flex; }
.topbar .who .guides svg { width: 17px; height: 17px; }

/* Changing several records at once. The tick column is as narrow as a tick,
   and the panel under the list sits a little way off it so the two read as
   "choose, then act" rather than as one block. */
th.pick, td.pick { width: 1%; padding-right: 0; }
th.pick input, td.pick input { margin: 2px 0 0; }
.manage.bulk-edit { margin-top: 18px; }
/* The blacklist page: one form per box, and the reasons wide enough to read
   on a phone, where the table scrolls rather than squeezing them. */
.manage.solo > details { border-top: 0; margin-top: 0; padding-top: 0; }
.blocklist td.prewrap { min-width: 220px; }
.blocklist + details, .scroll + details { margin: 10px 0 16px; }
/* The fold is the whole panel, so it drops the rule a fold inside a panel
   draws above itself. */
.manage.bulk-edit > details { border-top: 0; margin-top: 0; padding-top: 0; }
.manage.bulk-edit > details[open] > summary { margin-bottom: 8px; }
.manage.bulk-edit fieldset { margin: 12px 0; }
.manage.bulk-edit legend label.inline { margin: 0; font-size: 12px; text-transform: none; letter-spacing: 0; }
.manage.bulk-edit fieldset label:not(.inline) { margin: 6px 0; }
.manage.bulk-edit fieldset select,
.manage.bulk-edit fieldset input[type="text"] { display: block; margin-top: 6px; max-width: 360px; }
.manage.bulk-edit fieldset input[name="target"] { max-width: 140px; }

.topbar .who .out {
  padding-left: 12px;
  margin-left: 2px;
  border-left: 1px solid var(--line);
  font-size: 12px;
  color: var(--muted);
}
.topbar .who .out:hover { color: var(--link); }

/*
 * The chip as a character menu.
 *
 * A details element, so it opens with no script at all: the recommended vhost
 * blocks inline script, and the marker has to go because a disclosure triangle
 * beside a face reads as a bug rather than a control.
 */
.topbar .me-menu { position: relative; }
.topbar .me-menu > summary { cursor: pointer; list-style: none; }
.topbar .me-menu > summary::-webkit-details-marker { display: none; }
.topbar .me-menu > summary::marker { content: ""; }
.topbar .me-menu[open] > summary { background: var(--panel-2); }

.topbar .me-menu .caret {
  width: 0;
  height: 0;
  margin-left: 2px;
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid var(--muted);
  transition: transform var(--ease);
}
.topbar .me-menu[open] .caret { transform: rotate(180deg); }

.topbar .me-menu .menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 40;
  min-width: 240px;
  padding: 6px;
  display: block;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
  box-shadow: var(--shadow-lift);
}

.topbar .me-menu .menu-head {
  margin: 4px 8px 6px;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
}

/* Each character is a submit button, so switching needs no script either. */
.topbar .me-menu .menu button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.topbar .me-menu .menu button:hover { background: var(--panel-2); }

/*
 * The one you are already is shown and disabled rather than left out. A menu
 * that hides the current answer makes you work out which of the others you are.
 */
.topbar .me-menu .menu button.on {
  background: var(--accent-tint);
  cursor: default;
}
.topbar .me-menu .menu button[disabled] { opacity: 1; }

/* Times: 12 or 24 hours side by side, and the reader's own time under them. */
.topbar .me-menu .menu-times .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
.topbar .me-menu .menu-times .pair button { justify-content: center; }
.topbar .me-menu .menu-times button.on { cursor: pointer; }
.topbar .me-menu .menu-times .menu-note { margin: 4px 8px 2px; font-size: 12px; color: var(--muted); }
.topbar .me-menu form + form { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--line-soft); }

.topbar .me-menu .menu-links { display: grid; }
.topbar .me-menu form + .menu-links {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--line-soft);
}
.topbar .me-menu .menu-links a {
  display: block;
  padding: 8px;
  border-radius: var(--radius-sm);
  color: var(--text);
  font-size: 13px;
}
.topbar .me-menu .menu-links a:hover { background: var(--panel-2); text-decoration: none; }

/* Full width on a phone, where a 240px panel pinned right runs off the edge. */
@media (max-width: 560px) {
  .topbar .me-menu .menu { position: fixed; top: 60px; left: 8px; right: 8px; min-width: 0; }
}

/*
 * The clock in the top bar.
 *
 * Monospaced digits so a ticking second doesn't shuffle the ones beside it,
 * and the zone spelled out because a bare time on a dashboard of localised
 * ones would be read as local. It is a link to /time, which is the same clock
 * at a readable size with the reader's own beside it.
 */
.topbar .clock {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 5px 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel-2);
  color: var(--text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
  text-decoration: none;
  transition: border-color var(--ease), background var(--ease);
}
.topbar .clock:hover { border-color: var(--accent-edge); background: var(--panel-3); text-decoration: none; }
.topbar .clock .dial { display: flex; align-items: baseline; gap: 6px; }
.topbar .clock .dial time { font-size: 14px; font-weight: 600; }
.topbar .clock .zone {
  font-family: inherit;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--muted);
}
/* The date beside the hour rather than under it: the bar is a row, and a
   two-line chip in a row of one-line ones sets the height of the whole bar. */
.topbar .clock .date {
  padding-left: 9px;
  border-left: 1px solid var(--line);
  font-size: 11px;
  font-weight: 700;
  color: var(--muted);
}

/* Narrow: the clock and the sign-out wording go before the name does. The
   hour is on /time and one tap away; knowing who you are signed in as is not
   recoverable from anywhere else on the page.

   Placed after everything it overrides, not beside the rest of the bar — the
   selectors are the same weight, so this only wins by coming later. */
@media (max-width: 640px) {
  /* The logo and name get a line of their own, and the controls sit under
     them at the right, rather than everything fighting for one line. */
  .topbar { flex-wrap: wrap; gap: 10px; padding: 12px 16px 10px; }
  .topbar .brand { flex: 1 1 100%; margin-right: 0; }
  .topbar .who .out { white-space: nowrap; }
  .topbar .clock { margin-left: auto; padding: 5px 10px; }
  .topbar .clock .date { display: none; }
  .topbar .who .out { padding-left: 8px; }
  .topbar .who .role { display: none; }
}
/* A phone: the initials say who you are, and the organisation keeps its name. */
@media (max-width: 480px) {
  .topbar .who .id { display: none; }
  .topbar .who { gap: 6px; }
}

/* The clocks page: two faces, UTC over the reader's own, big enough to read
   from across a desk. One column, because they are meant to be read down. */
.clocks { display: grid; gap: 12px; max-width: 360px; margin-bottom: 26px; }
/* Side by side, and larger, where there's the room: they're the whole page. */
@media (min-width: 900px) {
  .clocks { grid-template-columns: 1.3fr 1fr; max-width: 860px; gap: 18px; }
  .clocks .clock-face { padding: 26px 28px; }
  .clocks .clock-face .face { font-size: 54px; }
  .clocks .clock-face.quiet .face { font-size: 34px; }
}
.clock-face {
  background: linear-gradient(180deg, var(--panel-2), var(--panel) 70%);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 15px 18px 16px;
  box-shadow: var(--shadow);
}
.clock-face h2 { margin: 0 0 6px; }
.clock-face .face,
.clock-face .on {
  display: block;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
}
.clock-face .face { font-size: 33px; line-height: 1.1; letter-spacing: -0.02em; color: var(--heading); }
.clock-face .on { font-size: 14px; font-weight: 700; color: var(--muted); margin-top: 3px; }
.clock-face p { margin: 9px 0 0; }

/* The reader's own clock: the same card, said under its breath. Every device
   this page opens on is already showing this hour somewhere, so it is here to
   be compared against UTC rather than to be read. */
.clock-face.quiet {
  background: none;
  box-shadow: none;
  border-color: var(--line-soft);
  padding: 12px 18px 13px;
}
.clock-face.quiet .face { font-size: 21px; color: var(--muted); letter-spacing: -0.01em; }
.clock-face.quiet .on { font-size: 12.5px; }

/* Paid farm jobs: proof cards for staff, and somebody's own jobs on their employment page. */
.proof-list { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); margin-bottom: 18px; }
.proof-card { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow); min-width: 0; }
.proof-card header h3 { margin: 0; font-size: 16px; color: var(--heading); }
.proof-card header p { margin: 2px 0 0; }
.proof-card p { margin: 0; }
.proof-shots { display: flex; flex-wrap: wrap; gap: 8px; }
.proof-shots img { display: block; width: 140px; height: 100px; object-fit: cover; border-radius: var(--radius-sm); border: 1px solid var(--line); }
.proof-note { font-style: italic; color: var(--text); }
.proof-review { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.proof-review input[type="text"] { flex: 1 1 180px; margin-top: 0; }
.proof-actions { display: flex; gap: 8px; }
.farm-pick { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; margin: 6px 0 18px; }
.farm-pick label { display: flex; flex-direction: column; gap: 4px; flex: 1 1 280px; }
.your-farm select[multiple] { width: 100%; }
.your-farm form.stacked { display: flex; flex-direction: column; gap: 10px; }
.your-farm form.stacked label { display: flex; flex-direction: column; gap: 4px; }
.your-farm input[type="file"] { max-width: 100%; }

/* Scheduled closures: the line on every Applications tab while one runs, and the form. */
.closure-banner p { margin: 0; }
.closure-page .manage { margin-top: 24px; }
.closure-banner p + p { margin-top: 6px; }
.closure-tracks { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 0; padding: 0; border: 0; }
.closure-tracks legend { padding: 0; margin-bottom: 6px; font-weight: 600; color: var(--heading); }
.closure-when { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
.closure-pair { display: flex; gap: 8px; }
.closure-pair input[type="date"] { flex: 1 1 60%; }
.closure-pair input[type="time"] { flex: 1 1 40%; }

/* The converter, under the clocks: a row each way, the answer under its inputs. */
.converter { max-width: 860px; padding: 16px 20px 18px; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow); }
.converter h2 { margin: 0 0 4px; }
.convert-row { padding: 12px 0; border-top: 1px solid var(--line-soft); }
.converter h2 + .convert-row, .converter .muted + .convert-row { border-top: 0; }
.convert-head { margin: 0 0 8px; font-weight: 600; color: var(--heading); }
.convert-inputs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.convert-inputs input { flex: 0 1 190px; width: auto; min-width: 0; margin-top: 0; }
.convert-out { min-height: 1.4em; margin: 8px 0 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; font-size: 18px; font-weight: 700; color: var(--heading); }

/* The theme, three across in the account menu. A form, not a script: see the
   note at the top. */
.topbar .me-menu .menu-theme .pair.three { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
.topbar .me-menu .menu-theme .pair button { justify-content: center; }
.topbar .me-menu .menu-theme button.on { cursor: pointer; }

/* A column so the footer can be pushed to the foot of a short page rather
   than left floating under two paragraphs of content. */
/* Fills the width so the bar across the top and the rule above the footer
   reach both edges, as a chrome ought to. The reading width is capped on
   .page instead — a policy set 1600px wide is a policy nobody finishes. */
main { flex: 1; min-width: 0; padding: 30px 34px 40px; display: flex; flex-direction: column; }
/*
 * The frame: everything on the page, centred and capped at the same width as
 * the menu's rows, so the two line up. It used to be a reading width of
 * 1180px held to the left, which on a wide screen left half the window empty.
 * The width is the structure's now: tables, cards and columns use it, while
 * paragraphs keep their own measure below.
 */
.frame { flex: 1; display: flex; flex-direction: column; width: 100%; max-width: var(--content-max); margin: 0 auto; }
/* The gap above the footer lives here, so that the footer's own top margin is
   free to be the auto that pushes it down a short page. */
.page { min-width: 0; padding-bottom: 44px; }
/* A paragraph keeps a line you can read, however wide the page. */
.page p, .page .notice, .page .callout { max-width: 92ch; }
.page .empty p, .page td p, .page .card p { max-width: none; }

/*
 * A page's sections side by side on a wide screen: what stood in a column
 * down the left of the window now uses its width. Stacked again below 1280px.
 * ".even" gives the two the same width, ".side" a narrow first one beside a
 * wide second; otherwise the first is the main one.
 * A section given ".span" takes the whole row.
 */
.columns { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0 40px; align-items: start; }
.columns > * { min-width: 0; }
.columns > .span { grid-column: 1 / -1; }
@media (min-width: 1280px) {
  .columns { grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); }
  .columns.even { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .columns.side { grid-template-columns: minmax(380px, 0.8fr) minmax(0, 1.5fr); }
  /* The tops of the two columns line up: a column's first heading or panel
     doesn't carry the gap it would need below something else. */
  .columns > .col > :first-child,
  .columns > .col > .manage:first-child { margin-top: 0; }
}
h1 { font-size: 23px; line-height: 1.25; letter-spacing: -0.02em; color: var(--heading); margin: 0 0 5px; text-wrap: balance; }
h2 {
  font-size: 13px;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--muted);
  font-weight: 600;
  margin: 30px 0 11px;
}
.sub { color: var(--muted); margin: 0 0 24px; max-width: 70ch; }

/* ---------------------------------------------------------------------------
 * The four tiles across the top of the overview.
 *
 * Coloured by subject rather than by severity — applications are always blue,
 * money always green — so somebody who opens this page every morning learns
 * where to look instead of reading four labels. A tile that changed colour
 * with its number would undo exactly that.
 *
 * The colours are fixed rather than themed. These four are the only saturated
 * blocks on the dashboard and they have to read the same in both themes; a
 * pale-on-pale tile in light mode would lose the one thing tiles are for.
 * ------------------------------------------------------------------------ */
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 14px;
  margin-bottom: 26px;
}
.tile {
  position: relative;
  overflow: hidden;
  padding: 17px 19px 19px;
  border-radius: var(--radius);
  color: #fff;
  text-decoration: none;
  box-shadow: var(--shadow);
  transition: transform var(--ease), box-shadow var(--ease);
}
a.tile:hover { text-decoration: none; transform: translateY(-1px); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16); }
/* The watermark: a disc bleeding off the bottom-right corner, the way the
   reference does it. Decorative only, so it is a pseudo element and carries
   no meaning for anything reading the page aloud. */
.tile::after {
  content: "";
  position: absolute;
  right: -34px;
  bottom: -54px;
  width: 148px;
  height: 148px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.11);
  pointer-events: none;
}
.tile .n { position: relative; font-size: 34px; font-weight: 700; line-height: 1.05; letter-spacing: -0.02em; }
.tile .l { position: relative; margin-top: 6px; font-size: 14px; font-weight: 600; }
.tile .s { position: relative; margin-top: 2px; font-size: 12px; opacity: 0.78; }

.tile.blue { background: #4f5d95; }
.tile.green { background: #10a08a; }
.tile.gold { background: #d8993a; }
.tile.red { background: #d9614f; }

/* ---------------------------------------------------------------------------
 * The overview's two columns: the work down the middle, who you are and where
 * you were going down the side. One column below 1000px, where a 300px aside
 * beside a table would leave neither enough room.
 * ------------------------------------------------------------------------ */
.split { display: grid; grid-template-columns: minmax(0, 1fr) 292px; gap: 24px; align-items: start; }
.split .col { min-width: 0; }
.split .col > h2:first-child { margin-top: 0; }
@media (max-width: 1000px) { .split { grid-template-columns: 1fr; } }

.side-col { display: flex; flex-direction: column; gap: 14px; }
.idcard {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 18px 18px 16px;
  box-shadow: var(--shadow);
  text-align: center;
}
.idcard > h2 { margin: 0 0 10px; }
.idcard .pip.lg {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72px;
  height: 72px;
  margin: 2px auto 12px;
  border-radius: 999px;
  background: var(--accent-tint);
  border: 1px solid var(--accent-edge);
  color: var(--heading);
  font-size: 24px;
  font-weight: 700;
}
.idcard .nm { font-size: 17px; font-weight: 700; color: var(--heading); }
.idcard .rl { margin-top: 2px; font-size: 13px; color: var(--muted); }
/* Two columns of label and value, centred as a block under the name. */
.idcard dl.mini {
  display: grid;
  grid-template-columns: auto auto;
  justify-content: center;
  gap: 3px 10px;
  margin: 14px 0 4px;
  font-size: 12.5px;
  text-align: left;
}
.idcard dl.mini dt { color: var(--muted); }
.idcard dl.mini dd { margin: 0; color: var(--text); }
/* A stack of full-width links, which is what the column is for. */
.btn.wide { display: block; width: 100%; margin-top: 8px; text-align: center; }

/* A table cell holding nothing but a button, pushed to the right edge. */
td.right { text-align: right; white-space: nowrap; }
.btn.small { padding: 4px 12px; font-size: 12.5px; }

.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; margin-bottom: 28px; }
.card {
  position: relative;
  background: linear-gradient(180deg, var(--panel-2), var(--panel) 70%);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 15px 16px;
  box-shadow: var(--shadow);
  overflow: hidden;
  transition: border-color var(--ease), transform var(--ease), box-shadow var(--ease);
}
/* A hairline that only lights up under the pointer, so a wall of tiles isn't a
   wall of accent colour. */
.card::after {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 2px;
  background: var(--accent);
  opacity: 0;
  transition: opacity var(--ease);
}
.card:hover { border-color: var(--accent-edge); transform: translateY(-1px); box-shadow: var(--shadow-lift); }
.card:hover::after { opacity: 0.85; }
.card .n { font-size: 25px; font-weight: 700; letter-spacing: -0.02em; color: var(--heading); font-variant-numeric: tabular-nums; }
.card .n a { color: inherit; }
.card .n a:hover { color: var(--link); text-decoration: none; }
.card .l { color: var(--muted); font-size: 13px; margin-top: 2px; }

table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: hidden;
  box-shadow: var(--shadow);
  font-variant-numeric: tabular-nums;
}
th, td { text-align: left; padding: 10px 13px; border-bottom: 1px solid var(--line-soft); vertical-align: top; }
th {
  color: var(--muted);
  font-weight: 600;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  white-space: nowrap;
  background: var(--panel-2);
  border-bottom-color: var(--line);
}
tr:last-child td { border-bottom: 0; }
tbody tr { transition: background var(--ease); }
tbody tr:hover { background: var(--panel-2); }
.scroll { overflow-x: auto; border-radius: var(--radius); }

dl.record {
  display: grid;
  grid-template-columns: 190px 1fr;
  gap: 0;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: hidden;
  box-shadow: var(--shadow);
  margin: 0 0 22px;
}
dl.record dt { padding: 9px 14px; font-size: 13px; color: var(--muted); background: var(--panel-2); border-bottom: 1px solid var(--line-soft); }
dl.record dd { padding: 9px 14px; margin: 0; border-bottom: 1px solid var(--line-soft); }
dl.record > :nth-last-child(-n+2) { border-bottom: 0; }

.tag {
  display: inline-block;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.45;
  white-space: nowrap;
  color: var(--text);
  border: 1px solid var(--line);
  background: var(--panel-3);
}
.tag.ok { color: var(--ok-text); border-color: var(--ok-border); background: var(--ok-bg); }
.tag.warn { color: var(--warn-text); border-color: var(--warn-border); background: var(--warn-bg); }
.tag.bad { color: var(--bad-text); border-color: var(--bad-border); background: var(--bad-bg); }

.ooc { border-left: 3px solid var(--warn); padding-left: 12px; color: var(--muted); }

/* One leave on a personnel record. Boxed, because a record can hold several
   and a run of them with no edges reads as one long paragraph. */
.leave {
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
  padding: 12px 16px 14px;
  margin: 12px 0;
}
.leave > .sub:first-child { margin-top: 0; }
.leave dl.record { margin-bottom: 0; }

/* Two buttons that mean opposite things, side by side rather than stacked:
   approving and declining are one decision with two answers. */
.row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }

/* The three kinds, spelled out under the picker that chooses between them. */
ul.choices { margin: 4px 0 10px; padding-left: 20px; color: var(--muted); font-size: 13px; }
ul.choices li { margin: 5px 0; }
.empty {
  color: var(--muted);
  padding: 34px 26px;
  text-align: center;
  background: var(--panel);
  border: 1px dashed var(--line);
  border-radius: var(--radius);
}
.muted { color: var(--muted); }
/* The reader's own time, after the UTC one: out of character, so in (( )). */
time .own-time { color: var(--muted); font-size: 0.92em; white-space: nowrap; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
/* Discord's small print, a line written "-# like this", wherever markdown is drawn. */
.subtext { font-size: 0.85em; color: var(--muted); }
/* Utilities. A restrictive style-src blocks inline style attributes as well
   as inline scripts, so a style="..." is silently dropped in production and
   the rule never lands. Everything visual has to come from here. */
.prewrap { white-space: pre-wrap; }
.small { font-size: 13px; }
.tiny { font-size: 12px; }
/* Two words in the flow of a sentence rather than a badge: "confirmed" beside
   a time reads as part of the line, and a pill there would compete with the
   status tag at the top of the same page.

   Named with a tone- prefix rather than ok and warn outright: those two are
   already worn by callouts and tags as part of a pair, and a bare utility on
   the same name reaches into every one of them. */
.tone-ok { color: var(--ok-text); }
.tone-warn { color: var(--warn); }
.spaced { margin-top: 20px; }
.spaced-lg { margin-top: 26px; }

/* A resolved name over the raw ID it came from, so a row reads as someone
   rather than a snowflake while the ID stays there to paste into Discord's
   own search. Falls back to the ID alone where the member isn't cached. */
.identity .id { display: block; margin-top: 2px; font-size: 12px; color: var(--muted); }

/* The outcome of the last action, carried across the redirect. */
.flash {
  border: 1px solid var(--line);
  border-left-width: 3px;
  border-radius: var(--radius);
  padding: 12px 15px;
  margin-bottom: 20px;
  background: var(--panel);
  box-shadow: var(--shadow);
}
.flash.ok { border-left-color: var(--ok); background: var(--ok-bg); }
.flash.bad { border-left-color: var(--danger); background: var(--bad-bg); }
.flash div + div { margin-top: 3px; }

/*
 * The connect-your-account prompt.
 *
 * Sits where a flash would, and reads like one, because it is the same kind of
 * thing: something the page wants you to deal with. It is not styled as a
 * warning — nothing is wrong yet, and colouring it red would make an ordinary
 * bit of housekeeping look like a fault.
 */
form.connect {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin: 0 0 18px;
  padding: 13px 16px;
  border: 1px solid var(--accent-edge);
  border-left: 3px solid var(--accent);
  border-radius: var(--radius-sm);
  background: var(--accent-tint);
}
form.connect > div { flex: 1 1 320px; min-width: 0; }
form.connect strong { color: var(--heading); }
form.connect p { margin: 3px 0 0; }
form.connect button { flex: none; }
/* The lines come through the markdown renderer, because the notes behind them
   are the ones the Discord commands read back. Only the inline marks can turn
   up here, so it takes the chips and leaves the block rules to .message. */
.flash code {
  background: var(--panel-2);
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 1px 5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
}
.flash a { text-decoration: underline; }

/* The list of things worth a look before a run is settled. A callout per
   reason, with the people or the records it is about underneath. */
.callout.flagged { margin-bottom: 12px; }
.callout.flagged p { margin: 4px 0 0; font-size: 13px; }
.flagged-list { list-style: none; margin: 9px 0 0; padding: 0; }
.flagged-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  padding: 4px 0;
  border-top: 1px solid var(--line-soft);
  font-size: 13.5px;
}
.flagged-list li:first-child { border-top: 0; }

/* Said before the thing happens, not after: the money pages lean on these. */
.callout {
  border: 1px solid var(--line);
  border-left-width: 3px;
  border-radius: var(--radius);
  padding: 12px 15px;
  margin: 0 0 20px;
  background: var(--panel);
  box-shadow: var(--shadow);
}
.callout.bad { border-left-color: var(--danger); background: var(--bad-bg); }
.callout.warn { border-left-color: var(--warn); background: var(--warn-bg); }

/* Management panel on a record. */
.manage {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 16px;
  margin-bottom: 24px;
  box-shadow: var(--shadow);
}
.manage h2 { margin: 0 0 12px; font-size: 12px; }
.manage .actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-bottom: 4px; }
.manage form { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
/* A form long enough to have sections wants rows, not a wrapping flex line:
   as a flex child a narrow <details> or button sits beside a full-width
   fieldset instead of under it. */
.manage form.stacked { display: block; }
/* A news photo's framing: a preview cropped as the News page crops it. */
.frame-edit { display: grid; gap: 8px; margin: 0 0 14px; }
.frame-edit[hidden] { display: none; }
.frame-preview { position: relative; width: 100%; max-width: 480px; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 10px; border: 1px solid var(--line); background: var(--panel-2); }
.frame-preview img { display: block; width: 100%; height: 100%; object-fit: cover; pointer-events: none; user-select: none; }
.frame-preview.draggable { cursor: grab; touch-action: none; }
.frame-preview.dragging { cursor: grabbing; }
.frame-preview:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.frame-sliders { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 4px 16px; max-width: 480px; }
.frame-sliders input[type="range"] { display: block; width: 100%; accent-color: var(--accent); }
.manage form.stacked > details { margin-top: 14px; }
.manage form.stacked > button, .manage form.stacked > .btn { margin-top: 16px; }

/*
 * The character switcher on the employment page.
 *
 * Only shown to somebody working here as two characters, which is a handful of
 * people, so it sits as a quiet bar above the record rather than as a heading
 * of its own competing with the page.
 */
form.switcher {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
  margin: 0 0 20px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
}
form.switcher label { margin: 0; font-size: 13px; }
form.switcher select { min-width: 220px; }
/* The note wraps under the control rather than squeezing in beside it. */
form.switcher > p { flex-basis: 100%; margin: 0; }
.manage details { border-top: 1px solid var(--line); margin-top: 12px; padding-top: 12px; }
.manage details form { display: block; }

/*
 * Somebody's probation, at the top of their record.
 *
 * A native <progress> rather than a drawn bar: it needs no inline width, which
 * the style-src would drop, and a screen reader already knows how to say it.
 * Styled through both engines' pseudo-elements, since neither honours the
 * other's.
 */
.manage.probation > .sub:first-child { margin-top: 0; }
.manage.probation .gauge { display: flex; align-items: center; gap: 12px; margin: 10px 0 4px; font-size: 13px; }
.manage.probation .gauge progress {
  flex: 1 1 auto;
  max-width: 320px;
  height: 9px;
  border: 0;
  border-radius: 999px;
  background: var(--panel-2);
  overflow: hidden;
  appearance: none;
  -webkit-appearance: none;
}
.manage.probation .gauge progress::-webkit-progress-bar { background: var(--panel-2); border-radius: 999px; }
.manage.probation .gauge progress::-webkit-progress-value { background: var(--warn); border-radius: 999px; }
.manage.probation .gauge progress::-moz-progress-bar { background: var(--warn); border-radius: 999px; }
/* The picker and the number read as a pair: both under their labels, and the
   number no wider than a number needs to be. */
.manage.probation form select { display: block; margin-top: 6px; }
.manage.probation form input[name="length"] { display: block; margin-top: 6px; max-width: 140px; }
.manage summary { cursor: pointer; color: var(--link); font-size: 14px; }
.manage summary:hover { text-decoration: underline; }
.manage label { display: block; margin: 10px 0; color: var(--muted); font-size: 13px; }
.manage p.muted { font-size: 13px; margin: 8px 0 12px; }
/* A tickbox sits beside its wording rather than under it. */
.manage label.inline { display: inline-flex; align-items: center; gap: 6px; margin: 6px 14px 6px 0; color: var(--text); }
.manage label.inline input { margin: 0; width: auto; }
.manage label span.muted { display: block; margin-top: 4px; }
/* Attendance for everybody at once: a row each, a status and a short number. */
.attendance-grid td { vertical-align: middle; }
.attendance-grid select, .attendance-grid input.minutes { margin-top: 0; }
.attendance-grid input.minutes { width: 90px; }
.manage .set-all { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 4px 0 10px; }
.manage .set-all[hidden] { display: none; }
.attendance-grid .said-under { display: none; }
/* On a phone what they said goes under their name, so the status and minutes
   they're there to change fit without scrolling sideways. */
@media (max-width: 760px) {
  .attendance-grid thead, .attendance-grid .said { display: none; }
  .attendance-grid .said-under { display: block; margin-top: 2px; }
  .attendance-grid tr { display: grid; grid-template-columns: minmax(0, 1fr) 96px; gap: 8px 10px; padding: 10px 12px; border-bottom: 1px solid var(--line-soft); }
  .attendance-grid tr:last-child { border-bottom: 0; }
  .attendance-grid td { display: block; padding: 0; border: 0; }
  .attendance-grid td:first-child { grid-column: 1 / -1; }
  .attendance-grid select, .attendance-grid input.minutes { width: 100%; }
}
.manage fieldset { border: 1px solid var(--line); border-radius: var(--radius); padding: 8px 14px 14px; margin: 16px 0; background: var(--panel-2); }
.manage legend { padding: 0 6px; color: var(--muted); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; }
.manage .ticks { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 8px; }

/*
 * Pick-lists as chips rather than a row of bare tickboxes.
 *
 * A job names positions, partner agencies, days and seasons — four lists on one
 * form, all read at a glance. A native tickbox is a 13px square whose label is
 * a separate hit target, so a dozen of them read as a wall. A chip is one
 * target, states the answer by its own fill, and wraps into a tidy grid.
 *
 * The real input stays in the DOM and keeps working: tab reaches it, space
 * toggles it, and the form posts it. It is only moved out of sight.
 */
/* A row per section or job, with what can be ticked against it. The name sits
   in a column of its own so the eye can run down the list of them, and drops
   above its chips where there is no room for two columns. */
.grid-rows { margin-top: 8px; border-top: 1px solid var(--line-soft); }
.grid-row {
  display: grid;
  grid-template-columns: minmax(140px, 200px) 1fr;
  gap: 14px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line-soft);
}
.grid-name { color: var(--text); font-size: 13.5px; }
.grid-name .tiny { display: block; margin-top: 2px; }
/* The name of a row somebody can delete, with the tick that does it under it. */
.grid-name label.chip.remove {
  display: flex;
  width: fit-content;
  margin-top: 7px;
  font-size: 11.5px;
  padding: 3px 9px;
}
.grid-name label.chip.remove:has(input:checked) {
  border-color: var(--danger);
  background: var(--bad-bg);
  color: var(--bad-text);
}
.grid-row.add { border-bottom: 0; align-items: start; }
.grid-row.add input[type="text"] { margin: 0; }
.grid-row .picks { margin-top: 0; max-height: none; overflow: visible; }

/* A wrapped grid of them, for a field whose answer is several roles. Scrolls
   at a sensible height rather than pushing the Save button off the screen on a
   server with fifty of them. */
/* Sub-pages of one section, as tabs under its heading. */
.tabs { display: flex; gap: 4px; flex-wrap: wrap; margin: 4px 0 18px; border-bottom: 1px solid var(--line); }
.tabs a { padding: 8px 14px; border-radius: var(--radius-sm) var(--radius-sm) 0 0; color: var(--muted); font-size: 14px; margin-bottom: -1px; border: 1px solid transparent; }
.tabs a:hover { color: var(--text); text-decoration: none; }
.tabs a[aria-current="page"] { color: var(--heading); background: var(--panel); border-color: var(--line); border-bottom-color: var(--panel); font-weight: 600; }
.crumbs { margin: 0 0 4px; font-size: 13px; }
/* A list to copy as text: the text, and its Copy button beside it. */
.copy-list { display: flex; gap: 10px; align-items: flex-start; }
.copy-list pre { flex: 1; margin: 0; padding: 12px 14px; background: var(--panel-2); border: 1px solid var(--line); border-radius: var(--radius-sm); white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
/* Kept on one line, like a phone number broken at its hyphen. */
.nowrap { white-space: nowrap; }
/* Buttons for one row of a table, side by side. */
.row-actions { white-space: nowrap; }
.row-actions form { display: inline-block; margin: 0 4px 4px 0; }
.row-actions details.row-confirm { display: inline-block; white-space: normal; max-width: 220px; }
.row-actions details.row-confirm summary { cursor: pointer; color: var(--link); font-size: 13px; }
.row-actions details.row-confirm form { display: block; margin-top: 6px; }
.row-actions details.row-confirm textarea { width: 100%; min-width: 200px; margin-bottom: 6px; }

/* The changelog: one card per entry, newest first. */
.changelog { display: grid; gap: 14px; margin-top: 16px; }
.changelog-entry { border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); padding: 16px 18px; }
.changelog-entry h2 { margin: 0 0 2px; font-size: 18px; text-transform: none; letter-spacing: 0; color: var(--heading); }
.changelog-write details { border-top: 0; margin-top: 0; padding-top: 0; }
.changelog-entry header p { margin: 0 0 10px; }
.changelog-entry .body > :last-child { margin-bottom: 0; }
.changelog-entry .inline-form { margin-top: 10px; }

/* The positions page: one folded card per post, in order. */
.positions .position-card { border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); margin-bottom: 10px; }
.positions .position-card > summary { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 14px; cursor: pointer; list-style: none; }
.positions .position-card > summary::-webkit-details-marker { display: none; }
.positions .position-card[open] > summary { border-bottom: 1px solid var(--line-soft); }
.positions .position-card { margin-top: 0; padding-top: 0; }
.positions .position-card > summary { color: inherit; font-size: inherit; }
.positions .position-card > summary:hover { text-decoration: none; background: var(--panel-2); }
.positions .rank { width: 26px; height: 26px; border-radius: 999px; display: inline-grid; place-items: center; background: var(--panel-2); font-size: 12px; }
.positions .position-name { font-weight: 600; color: var(--heading); }
.positions .position-body { padding: 14px; display: grid; gap: 16px; }
.positions .power-notes { margin: 8px 0 0; padding-left: 18px; }
/* One row per part of the dashboard, its actions beside it. */
.positions .perm-grid { display: grid; gap: 4px; margin-top: 8px; }
.positions .perm-row { display: grid; grid-template-columns: 150px 1fr; gap: 10px; align-items: center; padding: 6px 0; border-top: 1px solid var(--line-soft); }
.positions .perm-row:first-child { border-top: 0; }
.positions .perm-row .perm-area { font-weight: 600; font-size: 13px; }
.positions .perm-row .picks { margin-top: 0; max-height: none; overflow: visible; }
@media (max-width: 640px) {
  .positions .perm-row { grid-template-columns: 1fr; gap: 4px; }
}
.positions .holders { margin: 0; padding-left: 18px; }
.positions .position-delete { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }

.picks {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 6px;
  max-height: 210px;
  overflow-y: auto;
  padding: 2px;
}

.manage label.chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 7px 14px 7px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
  color: var(--text);
  font-size: 13px;
  line-height: 1.2;
  cursor: pointer;
  -webkit-user-select: none;
  user-select: none;
  transition: background var(--ease), border-color var(--ease), color var(--ease);
}
.manage label.chip:hover { border-color: var(--accent-edge); background: var(--panel-3); }

.manage label.chip input {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: 0;
  padding: 0;
  opacity: 0;
  pointer-events: none;
}

.manage label.chip .mark {
  flex: none;
  width: 16px;
  height: 16px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--bg-tint);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  line-height: 1;
  color: transparent;
  transition: background var(--ease), border-color var(--ease), color var(--ease);
}
.manage label.chip .mark::after { content: "✓"; }

.manage label.chip input:checked ~ .mark {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-ink);
}

/*
 * The pill fill is the nicer half of the selected state but needs :has().
 * Where that is missing the tick above still carries it, so the chip is never
 * ambiguous — only less pretty.
 */
.manage label.chip:has(input:checked) {
  background: var(--accent-tint);
  border-color: var(--accent-edge);
  color: var(--heading);
}

/* Focus lands on a hidden input, so the ring has to be drawn on the chip. */
.manage label.chip:has(input:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.manage label.chip input:focus-visible ~ .mark {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* A lone toggle — "Live", "Carry a button" — is the same chip on its own row. */
.manage label.chip.solo { margin: 10px 0; }

/*
 * Paying outside the cap gets a row to itself.
 *
 * It is a decision rather than a field, and as an ordinary flex child it wraps
 * in beside whichever input happens to be short — the tick box ends up level
 * with the middle of the description box, reading as part of it.
 */
.manage form > .exempt { flex-basis: 100%; margin: 4px 0 0; }
.manage form > .exempt label.chip.solo { margin: 0; }
.manage form > .exempt p.muted { margin: 8px 0 0; max-width: 72ch; }
/* Hidden by the trigger script; without scripting everything simply shows. */
.manage [hidden] { display: none; }

/* Search and date boxes are styled with the rest rather than left to the
   browser: a filter bar where one field is 26px tall and its neighbour 34px
   reads as a mistake, and the one out of step is always the search box. */
textarea, select, input[type="text"], input[type="url"], input[type="search"], input[type="date"], input[type="time"] {
  width: 100%; background: var(--panel-2); color: var(--text);
  border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 9px 11px;
  font: inherit; margin-top: 4px;
  transition: border-color var(--ease), box-shadow var(--ease), background var(--ease);
}
textarea:hover, select:hover, input[type="text"]:hover, input[type="url"]:hover,
input[type="search"]:hover, input[type="date"]:hover, input[type="time"]:hover { border-color: var(--panel-3); }
textarea:focus, select:focus, input[type="text"]:focus, input[type="url"]:focus,
input[type="search"]:focus, input[type="date"]:focus, input[type="time"]:focus {
  outline: none;
  border-color: var(--accent);
  background: var(--panel);
  box-shadow: 0 0 0 3px var(--accent-tint);
}
::placeholder { color: var(--muted); opacity: 0.75; }
/* The chevron is a data URI, which the recommended vhost allows under
   img-src 'self' data:. No request is made, so there is nothing to fail.
   It is drawn with currentColor so it follows the theme. */
select {
  width: auto; margin-top: 0;
  appearance: none;
  padding-right: 32px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5 6 6.5l5-5' fill='none' stroke='%23888' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 11px center;
  background-size: 11px;
  cursor: pointer;
}
/* Colour only. Sizing here would lose to the more specific rule on an inline
   tickbox above and apply to some boxes but not others. */
input[type="checkbox"] { accent-color: var(--accent); cursor: pointer; }
textarea { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; line-height: 1.5; resize: vertical; }
textarea.copyable { width: 100%; }
button:disabled { opacity: 0.45; cursor: not-allowed; }
button:disabled:hover { transform: none; filter: none; box-shadow: var(--shadow); }

/* A message rendered the way Discord would show it. */
.message { background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); padding: 13px 16px; margin-bottom: 12px; box-shadow: var(--shadow); }
.message header { font-size: 13px; color: var(--muted); margin-bottom: 9px; padding-bottom: 9px; border-bottom: 1px solid var(--line-soft); }
/* The applicant's side of the conversation, set in from HR's and marked in the accent. */
.message.from-applicant { margin-left: 28px; border-left: 3px solid var(--accent); background: var(--panel-2); }
.message .attachments { margin: 8px 0 0; }
.message .refill-handle { margin-top: 12px; }
@media (max-width: 760px) { .message.from-applicant { margin-left: 12px; } }
.message .body > :first-child { margin-top: 0; }
.message .body > :last-child { margin-bottom: 0; }
.message .body p { margin: 0 0 8px; }
/* The headings inside a rendered message are the applicant's or the letter's,
   so they keep normal sentence styling rather than the page's section look. */
.message .body h4, .message .body h5, .message .body h6 {
  margin: 14px 0 6px;
  line-height: 1.3;
  color: var(--heading);
  text-transform: none;
  letter-spacing: normal;
}
.message .body h4 { font-size: 18px; }
.message .body h5 { font-size: 16px; }
.message .body h6 { font-size: 14px; }
.message .body ul { margin: 0 0 8px; padding-left: 22px; }
.message .body li { margin: 2px 0; }
.message .body blockquote { margin: 0 0 8px; padding: 2px 0 2px 12px; border-left: 3px solid var(--line); color: var(--muted); }
.message .body code { background: var(--panel-2); border: 1px solid var(--line); border-radius: 4px; padding: 1px 5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
.message .body pre.code { background: var(--panel-2); border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 11px 13px; overflow-x: auto; margin: 0 0 8px; }
.message .body pre.code code { background: none; border: 0; padding: 0; }
/* ---------------------------------------------------------------------------
 * The page that takes an interview log.
 *
 * A form standing on its own rather than inside a .manage panel, so it has to
 * say for itself what .manage says for the panelled ones: a label is a row, and
 * the note under a field sits under it rather than running into the next
 * label's words.
 * ------------------------------------------------------------------------ */
form.filing label { display: block; margin: 16px 0; color: var(--muted); font-size: 13px; }
form.filing label span.muted { display: block; margin-top: 5px; }
form.filing > button { margin-top: 20px; }
/* Room to work in. The whole point of the page is that what goes in it is
   long, and a six-line box makes a two-hour scene look like a mistake. */
form.filing textarea { min-height: 380px; }

/* ---------------------------------------------------------------------------
 * A filed interview.
 *
 * Folded shut, because a page carrying three of these is carrying a novel. The
 * log itself is printed rather than rendered: it is a transcript, and the
 * asterisks the game puts around an action are part of what was typed, not
 * instructions to make it italic.
 * ------------------------------------------------------------------------ */
.recording {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 12px 16px;
  margin-bottom: 10px;
  box-shadow: var(--shadow);
}
.recording > summary { cursor: pointer; color: var(--link); font-size: 14px; }
.recording[open] > summary { margin-bottom: 8px; }
.recording .rtitle { color: var(--heading); font-weight: 600; }
.recording > p:first-of-type { margin-top: 0; }
.recording pre.log {
  max-height: 60vh;
  overflow: auto;
  margin: 0;
  padding: 12px 14px;
  background: var(--panel-2);
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-sm);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12.5px;
  line-height: 1.55;
  /* Wrapped, not scrolled sideways: a chat log is a column of speech, and a
     horizontal scrollbar under it would make it unreadable on a phone. */
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.recording form { margin-top: 10px; }

/*
 * The documents section.
 *
 * A contents column beside the text, collapsing to a list above it on a narrow
 * screen. The prose reuses the message-body rules rather than restating them:
 * it comes out of the same markdown renderer, so it should read the same way.
 */
.docs { display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 28px; align-items: start; }

.docs-list { display: flex; flex-direction: column; gap: 1px; position: sticky; top: 24px; }
.docs-list a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 11px;
  border-radius: var(--radius-sm);
  color: var(--muted);
  text-decoration: none;
  font-size: 14px;
  line-height: 1.3;
}
.docs-list a:hover { background: var(--panel-2); color: var(--text); }
.docs-list a.current { background: var(--accent-tint); color: var(--heading); font-weight: 600; }

.tag-staff {
  flex: none;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 1px 6px;
}

.docs-body { min-width: 0; }
.docs-body h2 { margin-top: 0; }
/* Section headings on the library index. Tighter above than a bare h3, because
   each one sits directly on the list it names. */
.docs-body h3 { margin: 20px 0 6px; }
.docs-body h3:first-of-type { margin-top: 14px; }
.docs-body p { margin: 0 0 10px; }
.docs-body ul { margin: 0 0 10px; padding-left: 22px; }
.docs-body li { margin: 3px 0; }
.docs-body blockquote { margin: 0 0 10px; padding: 2px 0 2px 12px; border-left: 3px solid var(--line); color: var(--muted); }
.docs-body code { background: var(--panel-2); border: 1px solid var(--line); border-radius: 4px; padding: 1px 5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }

/* The heading over a run of policies in the shelf. Not a link, so it is styled
   as a label rather than inheriting the link rules above it. */
.shelf {
  padding: 12px 11px 4px;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--muted);
}
.docs-list .shelf:first-child { padding-top: 0; }

/* A policy that is not in force says so above itself, where it cannot be read
   past on the way into the text. */
/* A page shown to somebody who may read it but not change it. */
fieldset.readonly { border: 0; margin: 0; padding: 0; min-width: 0; }
fieldset.readonly button, fieldset.readonly input[type="submit"] { display: none; }

.notice {
  margin: 0 0 14px;
  padding: 9px 12px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--warn);
  border-radius: var(--radius-sm);
  background: var(--panel-2);
  color: var(--muted);
  font-size: 13.5px;
}

/* The same block when what it is warning about cannot be undone. Red down the
   edge rather than a red panel: the words are the warning, and a page shouting
   in colour is a page people learn to scroll past. */
.notice.bad {
  border-left-color: var(--danger);
  color: var(--text);
}

/* ---------------------------------------------------------------------------
 * Deleting a record.
 *
 * The one destructive thing on the dashboard, so it is kept at arm's length:
 * a rule above it, muted until hovered, and the sentence beside it saying what
 * it is for. It should look like something you have to mean.
 * ------------------------------------------------------------------------ */
.danger-zone {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin: 22px 0 0;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.danger-zone .btn { color: var(--danger); border-color: var(--line); }
.danger-zone .btn:hover {
  color: #fff;
  background: var(--danger);
  border-color: var(--danger);
  box-shadow: none;
}

/* The tickboxes on the confirmation page. Plain ones, deliberately — see the
   comment where they are written. */
.confirm { display: flex; flex-direction: column; gap: 10px; margin-top: 20px; }
.confirm label {
  display: flex;
  align-items: start;
  gap: 10px;
  max-width: 66ch;
  margin: 0;
  color: var(--text);
  font-size: 14px;
  cursor: pointer;
}
.confirm input[type="checkbox"] { flex: none; width: 16px; height: 16px; margin-top: 2px; }

/* The two halves of the account page, told apart at a glance. The in-character
   side takes the accent, the out-of-character side keeps the warm edge every
   OOC block on the dashboard has — so the boundary between them is visible
   from across the page rather than only in the words. */
/* Green for the organisation's own record, amber for the OOC block — the same
   amber every other out-of-character aside on the dashboard carries. The
   accent was the obvious choice for the first of the two and the wrong one:
   it is a shade of the same gold, so the halves looked identical. */
.notice.ic { border-left-color: var(--ok); }
.notice.ooc { border-left-color: var(--warn); }

/* ---------------------------------------------------------------------------
 * The account page.
 *
 * Two columns of fields where there is room, because these are short answers —
 * a title, a city, a phone number — and one per line down a wide screen makes
 * a form of ten look like a form of thirty.
 * ------------------------------------------------------------------------ */
.pairs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 2px 18px;
  margin-bottom: 6px;
}
.pairs label { margin: 8px 0; }

/* The contents move above the text rather than squeezing beside it. */
@media (max-width: 760px) {
  .docs { grid-template-columns: 1fr; gap: 18px; }
  .docs-list { position: static; }
}

/* The out-of-character line at the foot of every page. Quiet, but on all of
   them: it is there to be found rather than to be read every time. */
.disclaimer {
  /* auto takes the slack on a page too short to fill the screen, and comes to
     nothing on one that fills it. */
  margin: auto 0 0;
  padding-top: 15px;
  border-top: 1px solid var(--line-soft);
  color: var(--muted);
  font-size: 12.5px;
  text-align: center;
  text-wrap: balance;
}
.login .disclaimer { margin-top: 26px; }

/* The foot of a dashboard page: the notice, centred, and nothing beside it
   since the documents moved up to the top bar. */
.foot {
  /* auto takes the slack, exactly as it did on the notice alone. */
  margin: auto 0 0;
  padding-top: 15px;
  border-top: 1px solid var(--line-soft);
}
/* The border and the slack belong to the footer now. */
.foot .disclaimer { margin: 0; padding-top: 0; border-top: 0; }

/* ---------------------------------------------------------------------------
 * The roster, laid out as a directory.
 *
 * A banner, four numbers, a way to narrow it, then people as cards grouped by
 * rank. The order down the page is the point — most senior first — so the
 * groups stack rather than sitting in columns, and the cards inside a group
 * flow into however many columns the window has room for.
 * ------------------------------------------------------------------------ */

/* The banner. Its own colour rather than the page's, because it is the one
   block on the page that is not a list of something — and fixed rather than
   themed, like the tiles on the overview, so it reads the same in both. */
.hero {
  position: relative;
  overflow: hidden;
  margin-bottom: 18px;
  padding: 26px 28px 28px;
  border-radius: var(--radius);
  background: linear-gradient(122deg, #3f4433 0%, #55574a 52%, #6b7447 100%);
  color: #fff;
  box-shadow: var(--shadow);
}
/* The watermark disc, the same device the tiles use. Decorative, so it is a
   pseudo element and says nothing to a screen reader. */
.hero::after {
  content: "";
  position: absolute;
  right: -70px;
  top: -110px;
  width: 300px;
  height: 300px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  pointer-events: none;
}
.hero > * { position: relative; }
.hero .eyebrow {
  margin: 0 0 8px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.72);
}
.hero h1 { color: #fff; font-size: 30px; margin: 0 0 8px; }
.hero p { margin: 0; max-width: 74ch; color: rgba(255, 255, 255, 0.82); font-size: 14px; }

/* The four numbers. One panel divided rather than four cards, so they read as
   one statement about the organisation instead of four unrelated figures. */
.strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  margin-bottom: 18px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  overflow: hidden;
}
.strip > div { padding: 15px 19px; border-left: 1px solid var(--line); }
.strip > div:first-child { border-left: 0; }
.strip .k {
  display: block;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--muted);
}
.strip .v { display: block; margin-top: 5px; font-size: 20px; font-weight: 700; color: var(--heading); letter-spacing: -0.01em; }

/* Search on the left, the four views beside it, the count on the right. */
.rosterbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 18px;
  padding: 12px 14px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.rosterbar input[type="search"] { flex: 1 1 240px; min-width: 0; margin: 0; }
.rosterbar .chips { display: flex; gap: 6px; flex-wrap: wrap; }
.rosterbar .chips a {
  padding: 6px 13px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel-2);
  color: var(--muted);
  font-size: 13px;
  white-space: nowrap;
  transition: color var(--ease), border-color var(--ease), background var(--ease);
}
.rosterbar .chips a:hover { color: var(--text); border-color: var(--panel-3); text-decoration: none; }
.rosterbar .chips a[aria-current="page"] {
  color: var(--accent-ink);
  background: var(--accent);
  border-color: var(--accent);
}
.rosterbar .shown { margin-left: auto; color: var(--muted); font-size: 12.5px; white-space: nowrap; }

/* One rank. The header says what it is and how many hold it; the cards below
   are the people. */
.rank {
  margin-bottom: 16px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  overflow: hidden;
}
.rank > header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 13px 17px;
  background: var(--panel-2);
  border-bottom: 1px solid var(--line);
}
.rank > header .ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: var(--accent-tint);
  border: 1px solid var(--accent-edge);
  color: var(--heading);
}
.rank > header .t { display: flex; flex-direction: column; min-width: 0; }
.rank > header .t .n {
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--heading);
}
.rank > header .t .s { font-size: 12px; color: var(--muted); }
.rank > header .badge {
  margin-left: auto;
  flex: none;
  padding: 3px 11px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
}

.rank .people {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(268px, 1fr));
  gap: 12px;
  padding: 14px 17px 17px;
}

/* One person.
 *
 * A grid rather than a row of three, so the pill cannot squeeze the name.
 * Laid out as a row it did exactly that: a card with "Leave of absence · 12
 * days" on it broke "Kofi Mensah" across three lines to make room, which is
 * the one thing on the card nobody can afford to lose. Here the disc takes the
 * first column down both rows, the name and job take the second, and the pill
 * sits underneath with whatever width it needs.
 */
.person {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 6px 12px;
  align-items: start;
  padding: 12px 13px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--panel-2);
  transition: border-color var(--ease), background var(--ease);
}
.person:hover { border-color: var(--accent-edge); background: var(--panel-3); }

/* The disc, with the availability dot riding its corner the way a presence
   indicator does. The dot repeats what the pill says in words — it is there to
   be counted at a glance, not to be the only telling. */
.person .face { position: relative; grid-row: 1 / span 2; display: inline-flex; }
.person .pip {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 999px;
  background: var(--accent-tint);
  border: 1px solid var(--accent-edge);
  color: var(--heading);
  font-size: 13px;
  font-weight: 700;
}
.person .face::after {
  content: "";
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 11px;
  height: 11px;
  border-radius: 999px;
  border: 2px solid var(--panel-2);
  background: var(--ok);
}
.person .face.warn::after { background: var(--warn); }
.person .face.off::after { background: var(--muted); }
.person .face.bad::after { background: var(--danger); }
.person:hover .face::after { border-color: var(--panel-3); }

.person .d { grid-column: 2; min-width: 0; }
.person .d .n { font-weight: 600; font-size: 14px; overflow-wrap: anywhere; }
/* The name is a link for anybody who can open the file behind it, but it is
   read far more often than it is followed — so it takes the heading's colour
   and says it is a link on hover. */
.person .d .n, .person .d .n a { color: var(--heading); }
.person .d .p { font-size: 12.5px; color: var(--text); margin-top: 1px; }
.person .d .m { font-size: 11.5px; color: var(--muted); margin-top: 3px; }

/* The pill, on its own line under the name. */
.standing {
  grid-column: 2;
  justify-self: start;
  padding: 2px 9px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
  color: var(--muted);
  font-size: 11px;
  line-height: 1.6;
}
.standing.warn { color: var(--warn); border-color: var(--warn); }
.standing.off { color: var(--muted); }
.standing.bad { color: var(--danger); border-color: var(--danger); }

@media (max-width: 560px) {
  .hero { padding: 20px 18px 22px; }
  .hero h1 { font-size: 23px; }
  /* The strip's dividers become rules between rows once it is one column. */
  .strip > div { border-left: 0; border-top: 1px solid var(--line); }
  .strip > div:first-child { border-top: 0; }
  .rosterbar .shown { margin-left: 0; }
}

.mention { background: var(--accent-tint); color: var(--link); border-radius: 4px; padding: 0 4px; white-space: nowrap; }
.spoiler { background: var(--panel-3); color: transparent; border-radius: 4px; padding: 0 3px; }
.spoiler:hover { color: var(--text); }

/* The asterisk beside a newly taken-on name. Small, not loud: it explains an
   empty row rather than drawing the eye to it, and it carries its own words in
   a title so hovering says what it means. */
.newmark { color: var(--accent); font-weight: 700; cursor: help; }

/* ---------------------------------------------------------------------------
 * A page section that folds away.
 *
 * The heading keeps its own look inside the summary, so a foldable section
 * reads as the same kind of thing as the fixed ones either side of it rather
 * than as a widget that wandered onto the page.
 * ------------------------------------------------------------------------ */
.section-fold { margin: 30px 0 11px; }
.section-fold > summary {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  /* The browser's own marker sits on the first line of a flex summary and
     jumps about as it opens, so it is hidden and drawn below instead. */
  list-style: none;
}
.section-fold > summary::-webkit-details-marker { display: none; }
.section-fold > summary::before {
  content: "";
  flex: none;
  width: 0;
  height: 0;
  border-left: 5px solid var(--muted);
  border-top: 4px solid transparent;
  border-bottom: 4px solid transparent;
  transition: transform var(--ease);
}
.section-fold[open] > summary::before { transform: rotate(90deg); }
.section-fold > summary h2 { margin: 0; }
.section-fold > summary:hover h2 { color: var(--text); }
.section-fold > summary:hover::before { border-left-color: var(--text); }
.section-fold .foldnote { font-size: 12px; color: var(--muted); }
/* The first thing inside starts under the summary rather than carrying its
   own heading margin, which would leave a hole where the heading used to be. */
.section-fold[open] > summary { margin-bottom: 11px; }
.section-fold > :nth-child(2) { margin-top: 0; }

/* ---------------------------------------------------------------------------
 * The timezone breakdown on the records page.
 *
 * A row per zone rather than a chart: there are rarely more than a dozen, the
 * numbers matter as much as the shape, and a bar chart of eight bars is a
 * picture of a table somebody then has to read anyway.
 * ------------------------------------------------------------------------ */
.zones {
  display: grid;
  gap: 4px;
  max-width: 520px;
  margin-bottom: 26px;
}
/* The label column is sized for the words people write, not for "UTC+5:30":
   an unread answer keeps its own text, and a column cut to fit the offsets
   would show every one of them as an ellipsis. */
.zones .zone { display: grid; grid-template-columns: 22ch 1fr 28px; align-items: center; gap: 10px; }
.zones .k {
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Somebody's own words, where they could not be read as a zone. Quieter and
   in quotes, so a row of them reads as a list of things to tidy rather than
   as more zones. */
.zones .k.raw { color: var(--muted); font-style: italic; }
.zones .k.raw::before { content: "“"; }
.zones .k.raw::after { content: "”"; }
.zones .bar { height: 9px; border-radius: 999px; background: var(--panel-2); overflow: hidden; }
.zones .bar > span { display: block; height: 100%; border-radius: 999px; background: var(--accent); }
.zones .n { font-size: 12.5px; color: var(--muted); text-align: right; font-variant-numeric: tabular-nums; }
/* The people who have not said. Present, because the answer to "where is
   everybody" is not honest without them, but never the loudest row. */
.zones .zone.quiet .k, .zones .zone.quiet .n { color: var(--muted); }
/* Visible, but plainly not one of the zones: the same bar at a third of the
   ink, so the eye counts it last. */
.zones .zone.quiet .bar > span { background: var(--muted); opacity: 0.35; }

@media (max-width: 560px) {
  .zones .zone { grid-template-columns: 15ch 1fr 24px; gap: 8px; }
}

/* ---------------------------------------------------------------------------
 * The budget's category bars.
 *
 * The same shape as the timezone rows and a different job: these carry a notch
 * showing what the category was planned to cost, and the fill is coloured by
 * where it stands against that. Everything is scoped under .blines, because a
 * bare .over or .ahead in a stylesheet with no scoping is a collision waiting
 * for whoever writes the next page.
 * ------------------------------------------------------------------------ */
.blines { display: grid; gap: 6px; max-width: 640px; margin-bottom: 12px; }
.blines .bline { display: grid; grid-template-columns: 18ch 1fr minmax(120px, auto); align-items: center; gap: 12px; }
.blines .bk {
  font-size: 12.5px;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.blines .bbar { position: relative; height: 11px; border-radius: 999px; background: var(--panel-2); overflow: hidden; }
.blines .bfill { display: block; height: 100%; border-radius: 999px; background: var(--accent); }
/* Within the plan and at the pace expected of it. */
.blines .bfill.within { background: var(--ok); }
/* Spending faster than the period is passing. Not wrong yet. */
.blines .bfill.ahead { background: var(--warn); }
/* Past the figure altogether, whatever the date says. */
.blines .bfill.over { background: var(--danger); }
/* Wages: the one bar that is not a category and cannot be planned here. */
.blines .bfill.wages { background: var(--accent); }
/* The plan itself: a hairline the fill runs under, so a category spent right
   up to its figure still shows where the figure was. */
.blines .bmark {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  margin-left: -1px;
  border-radius: 1px;
  /* Reads on the track and on every fill colour, which a themed ink would not:
     the notch has to be visible on the red bar most of all. */
  background: #fff;
  mix-blend-mode: difference;
}
.blines .bn { font-size: 12.5px; color: var(--text); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.blines .bof { color: var(--muted); }

/* The two swatches in the line explaining the colours. */
.bkey { display: inline-block; width: 22px; height: 8px; border-radius: 999px; vertical-align: middle; }
.bkey.ahead { background: var(--warn); }
.bkey.over { background: var(--danger); }

/* A picker bar: a row shaped like the filter chips, but holding a real form —
   a select and the button that submits it, on one line. Used by any page whose
   filter is a choice rather than a link. */
.pickbar { align-items: center; }
.pickbar label { display: flex; align-items: center; gap: 8px; margin: 0; }
.pickbar select { margin: 0; }

@media (max-width: 620px) {
  .blines .bline { grid-template-columns: 11ch 1fr auto; gap: 8px; }
  .blines .bn { font-size: 11.5px; }
}

/*
 * Settings: the sections as a menu down the side, the one you're on beside it.
 * The menu stays in view as a long section scrolls, held under the masthead.
 */
.settings-layout { display: grid; grid-template-columns: 236px minmax(0, 1fr); gap: 36px; align-items: start; }
.settings-side {
  position: sticky;
  top: 132px;
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: calc(100vh - 150px);
  overflow-y: auto;
  padding: 14px 10px 12px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}
.settings-side-head { margin: 0 8px 8px; color: var(--heading); font-size: 15px; font-weight: 700; }
.settings-group { display: flex; flex-direction: column; gap: 1px; margin-top: 12px; }
.settings-group-head {
  margin: 0 8px 4px;
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}
.settings-side a {
  display: block;
  padding: 6px 10px;
  border-left: 2px solid transparent;
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  color: var(--text);
  font-size: 13.5px;
  transition: background var(--ease), color var(--ease);
}
.settings-side a:hover { background: var(--panel-2); text-decoration: none; }
.settings-side a[aria-current="page"] { border-left-color: var(--accent); background: var(--accent-tint); color: var(--heading); font-weight: 600; }
.settings-side-note { margin: 14px 8px 0; padding-top: 12px; border-top: 1px solid var(--line-soft); font-size: 12px; line-height: 1.5; }
.settings-main { min-width: 0; }
/* Narrower: the menu becomes one row of sections above the page, scrolling
   sideways, so the settings themselves are on the first screen. */
@media (max-width: 960px) {
  .settings-layout { grid-template-columns: minmax(0, 1fr); gap: 18px; }
  .settings-side {
    position: static;
    flex-direction: row;
    gap: 6px;
    max-height: none;
    overflow-x: auto;
    padding: 6px;
    scrollbar-width: thin;
  }
  .settings-group { display: contents; }
  .settings-side-head, .settings-group-head, .settings-side-note { display: none; }
  .settings-side a { flex: none; white-space: nowrap; padding: 7px 12px; border-left: 0; border-radius: 999px; }
}

/*
 * The Records Desk. The list is a card per notice, its date in a tile; a
 * notice is set as a document, held to a reading width in the middle of the
 * page, with the issuer's name signed in a hand at the foot.
 */
.desk-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 18px; padding-bottom: 18px; border-bottom: 1px solid var(--line-soft); }
.desk-head .eyebrow, .desk-doc .eyebrow { margin: 0 0 6px; color: var(--accent); font-size: 11px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; }
.desk-filters { margin-bottom: 14px; }
.desk-search { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px 14px; margin-bottom: 14px; }
.desk-search label:first-of-type { flex: 1 1 320px; margin: 0; }
.desk-search label.inline { margin: 0 0 10px; }
.desk-count { margin: 0 0 10px; }
.desk-list { border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); overflow: hidden; }
.desk-entry { display: flex; align-items: center; gap: 18px; padding: 16px 20px; color: var(--text); border-top: 1px solid var(--line-soft); transition: background var(--ease); }
.desk-entry:first-child { border-top: 0; }
.desk-entry:hover { background: var(--panel-2); text-decoration: none; }
.desk-entry.hidden-entry { opacity: 0.6; }
.desk-date { display: flex; flex: none; flex-direction: column; align-items: center; justify-content: center; width: 66px; height: 68px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--bg-tint); }
.desk-date b { color: var(--heading); font-size: 22px; line-height: 1.1; }
.desk-date span { color: var(--muted); font-size: 11px; }
.desk-body { display: flex; flex: 1; flex-direction: column; gap: 3px; min-width: 0; }
.desk-kind { display: flex; align-items: center; gap: 8px; color: var(--accent); font-size: 12px; font-weight: 600; }
.desk-kind .mono { color: var(--muted); font-size: 11.5px; }
.desk-title { color: var(--link); font-size: 16.5px; font-weight: 600; }
.desk-summary { color: var(--muted); font-size: 13.5px; }
.desk-by { font-size: 12.5px; color: var(--link); }
.desk-by .muted { margin-left: 10px; }
.desk-arrow { flex: none; color: var(--accent); font-size: 20px; }
.desk-list.compact .desk-entry { padding: 12px 16px; }
.desk-back { margin: 0 0 12px; font-size: 13px; }

.desk-doc { max-width: 960px; margin: 0 auto; padding: 34px 44px 30px; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow-lift); }
.desk-doc h1 { margin: 0 0 4px; font-size: 24px; }
.desk-doc .desk-doc-date { margin: 2px 0 24px; color: var(--muted); font-size: 13px; }
.desk-doc hr { margin: 24px 0; border: 0; border-top: 1px solid var(--line-soft); }
.desk-parties { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid var(--line); border-radius: var(--radius); background: var(--bg-tint); }
.desk-parties > div { padding: 18px 22px; }
.desk-parties > div + div { border-left: 1px solid var(--line); }
.desk-doc p { margin: 0; max-width: none; }
.desk-label { margin-bottom: 8px !important; color: var(--muted); font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
.desk-name { color: var(--link); font-size: 19px; font-weight: 700; }
.desk-role { margin-top: 6px !important; color: var(--heading); font-size: 13.5px; font-weight: 600; }
.desk-org { margin-top: 2px !important; color: var(--accent); font-size: 12.5px; }
.desk-ref { margin-top: 10px !important; font-size: 12.5px; }
.desk-fields { display: grid; grid-template-columns: 1.4fr 1fr; gap: 20px; margin-top: 24px; }
.desk-assignment { color: var(--heading); font-size: 17px; font-weight: 700; }
.desk-sub { margin-top: 4px !important; color: var(--text); font-size: 13.5px; }
.desk-reason { color: var(--heading); font-size: 15px; }
.desk-wording { color: var(--text); font-size: 15px; line-height: 1.75; }
.desk-wording + .desk-wording { margin-top: 12px !important; }
.desk-sign { display: flex; flex-direction: column; align-items: flex-end; margin-top: 30px; text-align: right; }
.desk-sign-date { color: var(--heading); font-size: 14px; font-weight: 600; }
/* The signature, in whatever hand the reader's system has: nothing is fetched,
   so the vhost's font policy is never in the way. */
.desk-signature {
  margin: 10px 0 6px !important;
  color: var(--muted);
  font-family: "Segoe Script", "Brush Script MT", "Lucida Handwriting", "Snell Roundhand", "Apple Chancery", "URW Chancery L", cursive;
  font-size: 34px;
  font-style: italic;
  line-height: 1.2;
  opacity: 0.85;
  transform: rotate(-3deg);
}
.desk-sign-name { color: var(--link); font-size: 13.5px; }
.desk-foot { color: var(--muted); font-size: 12px; line-height: 1.6; text-align: center; }
.desk-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; max-width: 960px; margin: 16px auto 0; }
@media (max-width: 760px) {
  .desk-head { flex-direction: column; }
  .desk-doc { padding: 22px 18px; }
  .desk-parties, .desk-fields { grid-template-columns: 1fr; }
  .desk-parties > div + div { border-left: 0; border-top: 1px solid var(--line); }
  .desk-entry { gap: 12px; padding: 14px; }
  .desk-date { width: 54px; height: 58px; }
}

${MAIL_STYLES}
/* Partner agencies: a card each, its numbers set large. */
.agency-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; margin: 4px 0 26px; }
.agency-card { padding: 16px 18px; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow); }
.agency-card h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; color: var(--heading); font-size: 17px; }
.agency-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.agency-stats b { display: block; color: var(--heading); font-size: 24px; font-weight: 700; letter-spacing: -0.02em; }
.agency-stats span { color: var(--muted); font-size: 12px; }
.agency-card p { margin: 10px 0 0; }

.filters { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }
.filters a {
  padding: 5px 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
  color: var(--muted);
  font-size: 13px;
  transition: color var(--ease), border-color var(--ease), background var(--ease);
}
.filters a:hover { color: var(--text); border-color: var(--panel-3); background: var(--panel-2); text-decoration: none; }
.filters a[aria-current="page"] { color: var(--heading); border-color: var(--accent-edge); background: var(--accent-tint); }
/* The count rides inside the chip rather than in a card of its own above it.
   Same number, one row instead of two, and it is attached to the thing that
   acts on it — a chip reading nought is a chip not worth pressing. */
.filters a .n {
  display: inline-block;
  min-width: 17px;
  margin-left: 3px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--panel-3);
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.filters a[aria-current="page"] .n { background: var(--accent-edge); color: var(--heading); }

/* ---------------------------------------------------------------------------
 * The filter bar: the questions the chips can't answer.
 *
 * A plain GET form, so what comes back is a URL — somebody can send a
 * colleague "every volunteer application from August" rather than a sentence
 * telling them which four boxes to fill in. It works with scripting off for
 * the same reason everything else here does.
 *
 * Auto-fitting columns rather than a fixed count: the fields are different
 * widths on different pages, and a bar that wraps a lone date box onto its own
 * line looks like something broke.
 * ------------------------------------------------------------------------ */
.filterbar {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(168px, 1fr));
  gap: 12px 14px;
  align-items: end;
  margin-bottom: 18px;
  padding: 15px 17px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.filterbar label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  margin: 0;
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.filterbar input, .filterbar select { width: 100%; min-width: 0; margin: 0; }
/* Chrome draws its own clear cross inside a search box and it lands on the
   border here. The Clear button beside the bar empties every field at once,
   which is the control somebody actually wants. */
.filterbar input[type="search"]::-webkit-search-cancel-button { display: none; }
/* The two buttons sit on the baseline of the last row of fields, so the bar
   reads as one row of controls rather than a form with a footer. */
.filterbar .acts { display: flex; align-items: end; gap: 8px; flex-wrap: wrap; }
.filterbar .acts .btn { white-space: nowrap; }
@media (max-width: 560px) {
  /* One field per line on a phone. Two 168px columns inside a 320px screen
     leaves a date box too narrow to read the date it is holding. */
  .filterbar { grid-template-columns: 1fr; }
}

/* The action column: the button that opens the row, held to the right so the
   whole column lines up however long the names beside it run. */
td.act { text-align: right; white-space: nowrap; vertical-align: middle; }
td.act .act-form { display: inline; margin-left: 6px; }
/* Facebrowser: the page's posts and their comments, as read from there. */
.fb-posts, .fb-comments { display: grid; gap: 12px; margin: 12px 0 18px; }
.fb-post, .fb-comment { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; }
.fb-post > p { margin: 0 0 8px; }
.fb-comment p { margin: 0 0 4px; }
.fb-photos { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; margin: 8px 0; max-width: 640px; }
.fb-photos img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; border: 1px solid var(--line); background: var(--panel-2); }
.fb-actions { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 6px; }
.fb-post details { margin-top: 8px; }
.fb-post details form { margin-top: 10px; }
.fb-delete { margin-top: 8px; }
.fb-change { margin-top: 24px; }
.fb-share { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line-soft); }
.steps { margin: 0; padding-left: 20px; display: grid; gap: 8px; }
.fb-preview { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--panel-2); border: 1px solid var(--line); padding: 10px 12px; border-radius: 8px; font: inherit; font-size: 13px; max-width: 640px; margin: 6px 0 10px; }
.manage form.stacked input[type="file"] { display: block; margin-top: 6px; max-width: 100%; }
@media (max-width: 760px) {
  table.check-files td.act { white-space: normal; }
  table.check-files td.act .btn, table.check-files td.act .act-form { display: block; margin: 0 0 6px; }
}

/* Login, and the dead ends. Given a panel of its own so a page carrying one
   sentence doesn't read as a failure to render. */
.login {
  max-width: 460px;
  margin: 12vh auto;
  padding: 34px 30px;
  text-align: center;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  box-shadow: var(--shadow-lift);
}
.login .mark { display: block; margin: 0 auto 18px; border-radius: 999px; }
.login h1 { margin-bottom: 6px; }
.login .sub { margin-bottom: 22px; }
.login p:last-child { margin-bottom: 0; }

.btn {
  display: inline-block; padding: 10px 18px; border-radius: var(--radius-sm);
  background: linear-gradient(180deg, var(--brand-barn-bright), var(--accent));
  color: var(--accent-ink); font-weight: 600; font-size: 14px; border: 0; cursor: pointer;
  box-shadow: var(--shadow);
  transition: transform var(--ease), box-shadow var(--ease), filter var(--ease);
}
.btn:hover { text-decoration: none; filter: brightness(1.05); transform: translateY(-1px); box-shadow: 0 4px 14px var(--accent-edge); }
.btn:active { transform: translateY(0); filter: brightness(0.97); }
.btn.ghost { background: var(--panel-2); color: var(--text); border: 1px solid var(--line); box-shadow: none; }
.btn.ghost:hover { background: var(--panel-3); border-color: var(--panel-3); filter: none; box-shadow: var(--shadow); }
/* Reserved for buttons that spend money or can't be taken back. */
.btn.danger { background: var(--danger); color: #fff; }
.btn.danger:hover { box-shadow: 0 4px 14px rgba(197, 48, 48, 0.32); }

/* The movement is decoration: every hover state above also changes colour, so
   nothing is only signalled by a transform. */
@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; }
  .btn:hover, .card:hover { transform: none; }
}

@media (max-width: 760px) {
  /* Stacked: a column of names beside their chips is two narrow columns of
     wrapped words on a phone. */
  .grid-row { grid-template-columns: 1fr; gap: 6px; }

  main { padding: 20px 14px 50px; }
  dl.record { grid-template-columns: 1fr; }
  dl.record dt { padding-bottom: 0; background: var(--panel); border-bottom: 0; }
  .login { margin: 6vh auto; padding: 26px 20px; }
}

/* The LSPD criminal history request: each value in a box of its own, the way
   the portal's field will hold it, with its Copy button lined up at the end.
   A click on the box selects the whole value, for copying it by hand. */
.portal-request .entry { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.portal-request .value {
  flex: 1 1 14em;
  min-width: 0;
  padding: 3px 9px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  background: var(--panel-2);
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-sm);
  overflow-wrap: anywhere;
  -webkit-user-select: all;
  user-select: all;
}
.portal-request .note { margin-top: 5px; }
/* The declaration is a sentence rather than a label, so it gets the row. */
.portal-request dl.record .wide { grid-column: 1 / -1; }
/* .btn sets a display of its own, which would otherwise beat [hidden]. */
.portal-request button[hidden] { display: none; }
/* As wide as "Copied", so the boxes don't shift as the buttons change. */
.portal-request button[data-copy] { min-width: 5.6em; }
.portal-request .btn.copied { color: var(--ok-text); border-color: var(--ok-border); }

/* The farm jobs sheet: every job a row, every cell a box, saved together.
   The cells are smaller than a form's boxes, since a row is read across, and
   only the box being typed in looks like a box. */
.farm-sheet-link { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin: 0 0 16px; }
.sheet-filter { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px 12px; margin: 0 0 14px; }
.sheet-filter label {
  display: flex; flex-direction: column; gap: 4px; margin: 0;
  color: var(--muted); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em;
}
.sheet-filter select, .sheet-filter input[type="search"] { margin: 0; min-width: 0; width: auto; }
.sheet-filter input[type="search"] { width: 14em; max-width: 100%; }
.sheet-filter > .muted { align-self: flex-end; padding-bottom: 10px; }
.sheet-cols { position: relative; margin-left: auto; }
.sheet-cols[hidden] { display: none; }
.sheet-cols summary { cursor: pointer; padding: 6px 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); font-size: 13px; list-style: none; }
.sheet-cols summary::-webkit-details-marker { display: none; }
.sheet-cols summary::after { content: " ▾"; color: var(--muted); }
.sheet-cols > div {
  position: absolute; right: 0; z-index: 5; margin-top: 4px; padding: 8px 12px;
  display: grid; gap: 2px; min-width: 12em;
  background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius-sm); box-shadow: var(--shadow);
}
.sheet-cols label.inline { display: flex; align-items: center; gap: 8px; margin: 0; padding: 3px 0; font-size: 13px; text-transform: none; letter-spacing: 0; font-weight: 400; color: var(--text); }
.sheet-scroll {
  overflow: auto; max-height: calc(100vh - 230px); min-height: 240px;
  border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel);
}
/* Tables are clipped for their rounded corners, which would stop the sheet's
   header row and Job column sticking; the box around the sheet rounds it instead. */
table.sheet {
  border-collapse: separate; border-spacing: 0; width: max-content; min-width: 100%; margin: 0; font-size: 13px;
  overflow: visible; border: 0; border-radius: 0; box-shadow: none; background: transparent;
}
table.sheet th, table.sheet td { padding: 0; border-bottom: 1px solid var(--line-soft); border-right: 1px solid var(--line-soft); vertical-align: middle; background: var(--panel); }
table.sheet thead th {
  position: sticky; top: 0; z-index: 2; padding: 8px 8px; text-align: left; white-space: nowrap;
  background: var(--panel-2); color: var(--muted); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;
}
table.sheet th[title] { cursor: help; text-decoration: underline dotted; text-underline-offset: 3px; }
table.sheet .sheet-title { position: sticky; left: 0; z-index: 1; min-width: 17em; box-shadow: 1px 0 0 var(--line); }
table.sheet thead .sheet-title { z-index: 3; }
table.sheet td.sheet-title { padding-left: 8px; }
table.sheet .sheet-title-in { display: flex; align-items: center; gap: 4px; }
table.sheet thead th.num { text-align: right; }
table.sheet .sheet-id { flex: none; font-size: 11px; font-variant-numeric: tabular-nums; }
table.sheet .sheet-id a { color: var(--muted); }
table.sheet input[type="text"], table.sheet input[type="time"], table.sheet select {
  display: block; width: 100%; min-width: 5.5em; margin: 0; padding: 7px 8px;
  background-color: transparent; border: 1px solid transparent; border-radius: 0; font-size: 13px;
}
table.sheet select { padding-right: 26px; background-position: right 8px center; }
table.sheet [data-col="where"] input, table.sheet [data-col="area"] input { min-width: 9em; }
table.sheet [data-col="pay"] input, table.sheet [data-col="chance"] input, table.sheet [data-col="every"] input,
table.sheet [data-col="cooldown"] input, table.sheet [data-col="weight"] input { min-width: 4.5em; text-align: right; font-variant-numeric: tabular-nums; }
table.sheet input:hover, table.sheet select:hover { border-color: var(--line); }
table.sheet input:focus, table.sheet select:focus { position: relative; z-index: 1; background-color: var(--panel); box-shadow: 0 0 0 2px var(--accent); border-color: transparent; }
/* An empty time on a job that doesn't come up at a set time: faint until used. */
table.sheet input[type="time"][value=""]:not(:focus):not(.changed) { opacity: 0.35; }
table.sheet td.sheet-tick { text-align: center; padding: 0 10px; }
table.sheet td.sheet-tick input { margin: 0; width: 16px; height: 16px; }
table.sheet tbody tr:hover td { background: var(--panel-2); }
/* A changed cell is marked until it's saved, the way a sheet shows an edit. */
table.sheet .changed { background-color: var(--warn-bg); box-shadow: inset 3px 0 0 var(--warn); }
table.sheet input[type="checkbox"].changed { outline: 2px solid var(--warn); outline-offset: 2px; box-shadow: none; }
table.sheet tr.has-error td { background: var(--bad-bg); }
table.sheet tr.sheet-error td { padding: 6px 10px; color: var(--bad-text); background: var(--bad-bg); border-bottom-color: var(--line); position: sticky; left: 0; }
.sheet-bar {
  position: sticky; bottom: 0; z-index: 4; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px 12px;
  margin-top: 12px; padding: 10px 14px;
  background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow);
}
.sheet-bar [data-sheet-count] { margin-right: auto; }
.sheet-bar.dirty { border-color: var(--warn); }
/* Fill comes after Save in the page, so Enter in a cell saves; shown first. */
.sheet-fill { order: -1; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 13px; }
.sheet-fill [hidden] { display: none; }
.sheet-fill label { font-weight: 600; }
.sheet-fill select, .sheet-fill input { width: auto; margin: 0; padding: 5px 8px; font-size: 13px; }
.sheet-fill input[type="text"] { width: 9em; }
.sheet-fill-note { color: var(--muted); }
.sheet-fill-note:empty { display: none; }
.sheet-fill-note.bad { color: var(--bad-text); font-weight: 600; }
table.sheet .sheet-pick, table.sheet .sheet-all input { flex: none; margin: 0 4px 0 0; width: 15px; height: 15px; }
table.sheet .sheet-all { display: inline-flex; vertical-align: middle; }
table.sheet .sheet-all[hidden] { display: none; }
table.sheet tr.picked td { background: var(--accent-tint); }
.sheet-bar.dirty [data-sheet-count] { color: var(--warn-text); font-weight: 600; }
.farm-sheet.hide-area [data-col="area"],
.farm-sheet.hide-where [data-col="where"],
.farm-sheet.hide-urgency [data-col="urgency"],
.farm-sheet.hide-pay [data-col="pay"],
.farm-sheet.hide-trigger [data-col="trigger"],
.farm-sheet.hide-chance [data-col="chance"],
.farm-sheet.hide-at [data-col="at"],
.farm-sheet.hide-every [data-col="every"],
.farm-sheet.hide-cooldown [data-col="cooldown"],
.farm-sheet.hide-weight [data-col="weight"],
.farm-sheet.hide-takeable [data-col="takeable"],
.farm-sheet.hide-live [data-col="live"] { display: none; }
@media (max-width: 640px) {
  /* On a phone the bar would cover the sheet: Fill shows once a row is ticked. */
  .sheet-bar.js-fill:not(.has-picks) .sheet-fill { display: none; }
  .sheet-cols { margin-left: 0; }
  .sheet-cols > div { left: 0; right: auto; }
  .sheet-scroll { max-height: calc(100vh - 180px); }
  table.sheet .sheet-title { min-width: 10em; }
}
/* Registrations: the templates to start from, the form's questions, answers
   in the entries list, and the judging panel. */
.manage label.inline.reg-judging-choice { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 6px; margin: 6px 0; }
.refund-list { display: grid; gap: 12px; margin-bottom: 18px; }
.refund-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px; }
.refund-amount { font-size: 22px; font-variant-numeric: tabular-nums; }
.refund p { margin: 6px 0; }
.refund-actions { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 10px 16px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--line-soft); }
.refund-send { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px 12px; }
.refund-send label { margin: 0; }
.refund-send input[type="text"] { width: 14em; margin-top: 4px; }
.position-website { margin: 6px 0 18px; padding-bottom: 16px; border-bottom: 1px solid var(--line-soft); }
.position-website h3 { margin-top: 0; }
.reg-entries-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.reg-entries-tools .inline-form { display: inline; }
.reg-vote-fields { margin-top: 10px; padding-top: 6px; border-top: 1px solid var(--line-soft); }
.reg-templates { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; margin: 0 0 14px; }
.reg-template { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--panel); color: var(--text); text-decoration: none; }
.reg-template:hover { border-color: var(--accent); }
.reg-template.on { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-tint); }
.reg-questions { list-style: decimal; margin: 0 0 12px; padding-left: 22px; }
.reg-questions > li { padding: 8px 0; border-bottom: 1px solid var(--line-soft); }
.reg-question-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.reg-questions .row-actions { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 6px; align-items: flex-start; }
.reg-thumb { display: block; width: 64px; height: 64px; object-fit: cover; border-radius: 6px; border: 1px solid var(--line); }
.reg-place-form { display: flex; gap: 6px; align-items: center; }
.reg-place-form select { min-width: 6.5em; padding: 5px 28px 5px 8px; }
.reg-winners { list-style: none; padding: 0; margin: 0 0 12px; }
.reg-winners li { padding: 4px 0; }
.reg-judging-actions { display: grid; gap: 12px; margin-top: 10px; }
.reg-judging-actions form { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.reg-judging-actions form.stacked { display: block; }
`.trim() + "\n" + MARKET_THEME + "\n" + FRAME_RULES;
