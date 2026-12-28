/**
 * The dashboard's look, "market day", laid over the structural stylesheet in
 * `styles.ts`: the same look as the public website (`src/public/styles.ts`),
 * pared back for a page people work in all day.
 *
 * Cream paper with a little grain in Light; an evening market in Dark. The
 * masthead keeps the hill olive and hangs the stall's striped awning under
 * it. Headings are signwritten in serif, panels and tables are outlined in ink
 * with a solid printed shadow, buttons press down into theirs, and the
 * overview's four tiles are the market's own colours with a hill rising
 * across the foot of each.
 *
 * Laid over rather than woven through on purpose: `styles.ts` decides where
 * everything goes, this decides how it looks, and either can be read without
 * the other. Later rules win at equal specificity, so the token blocks below
 * repeat the selectors of the ones they replace, in the same order.
 *
 * The same rules as `styles.ts`: a template literal, so no backticks and no
 * dollar-brace anywhere inside it.
 */

const LIGHT = `
    color-scheme: light;
    --bg: #fcf0dc; --bg-tint: #f3dfbb; --panel: #fffaf1; --panel-2: #f8e9cf; --panel-3: #eedab6;
    --line: #d8c19b; --line-soft: #ead8b8;
    --text: #3a3d2e; --heading: #2b2f20; --muted: #6c6e5c;
    --accent: #c84e06; --accent-ink: #fffaf2; --accent-tint: rgba(200, 78, 6, 0.12); --accent-edge: rgba(200, 78, 6, 0.5);
    --link: #a3410a;
    --ok-text: #1c6a37; --ok-bg: rgba(40, 140, 70, 0.12); --ok-border: rgba(40, 140, 70, 0.4);
    --warn-text: #87570b; --warn-bg: rgba(200, 140, 20, 0.14); --warn-border: rgba(200, 140, 20, 0.45);
    --bad-text: #a02a22; --bad-bg: rgba(190, 50, 40, 0.1); --bad-border: rgba(190, 50, 40, 0.35);
    --ink-line: #3f4433; --ink-shadow: #3f4433;
    --shadow: 0 1px 2px rgba(63, 68, 51, 0.1); --shadow-lift: 0 14px 30px rgba(63, 68, 51, 0.18);
    --scroll-thumb: #d8c19b; --scroll-thumb-hover: #c4a97f;
    --grain: 0.5;
`;

export const MARKET_THEME = `
/* ---------------------------------------------------------------------------
 * Market day: the tokens
 * ------------------------------------------------------------------------ */
:root {
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", "URW Palladio L", Georgia, serif;
  --sans: "Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", system-ui, -apple-system, Roboto, sans-serif;
  --chalk: #2a3024;
  --awning-a: var(--brand-barn);
  --awning-b: #fffaf1;
  --radius: 9px;
  --radius-sm: 6px;
}
:root,
:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #1b1e15; --bg-tint: #23271b; --panel: #2a2e21; --panel-2: #323728; --panel-3: #3c4230;
  --line: #4b5140; --line-soft: #363b2c;
  --text: #ebe2d0; --heading: #fcf0dc; --muted: #b3b39d;
  --accent: #e0702c; --accent-ink: #fffaf2; --accent-tint: rgba(224, 112, 44, 0.16); --accent-edge: rgba(224, 112, 44, 0.55);
  --link: #f1a267;
  --ok-text: #8fdcaa; --ok-bg: rgba(60, 170, 100, 0.14); --ok-border: rgba(60, 170, 100, 0.4);
  --warn-text: #f5c66a; --warn-bg: rgba(230, 160, 40, 0.14); --warn-border: rgba(230, 160, 40, 0.4);
  --bad-text: #f7a8a0; --bad-bg: rgba(220, 80, 70, 0.14); --bad-border: rgba(220, 80, 70, 0.4);
  --ink-line: #59604a; --ink-shadow: #0c0e08;
  --shadow: 0 1px 2px rgba(0, 0, 0, 0.4); --shadow-lift: 0 16px 36px rgba(0, 0, 0, 0.45);
  --scroll-thumb: #3c4230; --scroll-thumb-hover: #4b5140;
  --grain: 0.3;
}
:root[data-theme="light"] {` + LIGHT + `}
@media (prefers-color-scheme: light) {
  :root:not([data-theme="dark"]) {` + LIGHT + `}
}

/* ---------------------------------------------------------------------------
 * The page: paper, with grain, and signwritten headings
 * ------------------------------------------------------------------------ */
body { font-family: var(--sans); font-size: 15px; }
body::before { background: var(--bg); }
body::after {
  content: ""; position: fixed; inset: 0; z-index: 60; pointer-events: none; opacity: var(--grain);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .24 0 0 0 0 .2 0 0 0 0 .12 0 0 0 .09 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}
:focus-visible { outline: 3px solid var(--accent-edge); outline-offset: 2px; }
h1 { font-family: var(--serif); font-size: 30px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.15; margin-bottom: 6px; }
/* The section labels, set like the stencil on a crate. */
h2 { display: flex; align-items: center; gap: 9px; color: var(--accent); font-size: 12px; font-weight: 700; letter-spacing: 0.16em; }
h2::before { content: ""; flex: none; width: 18px; height: 2px; background: currentColor; }
.manage h2 { font-size: 11.5px; }
.sub { font-size: 15px; }

/* ---------------------------------------------------------------------------
 * The masthead: the hill olive, with the stall's awning hanging under it
 * ------------------------------------------------------------------------ */
.masthead {
  --ink-line: #fcf0dc; --ink-shadow: #22261a;
  background: var(--brand-hill-deep);
  border-bottom: 0;
  box-shadow: none;
}
.topbar .brand { font-family: var(--serif); font-size: 21px; }
.topbar .brand small { font-family: var(--sans); color: var(--brand-barn-bright); font-size: 10.5px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; margin-top: 3px; }
.topbar .brand .mark { box-shadow: 0 0 0 2px var(--brand-cream); }
.mainnav .top[aria-current] { border-bottom-color: var(--brand-barn-bright); border-bottom-width: 3px; }
.mainnav .panel { background: var(--brand-hill-deep); border: 2px solid var(--brand-cream); border-top: 0; box-shadow: 6px 6px 0 #22261a; }
.mainnav .navtile .ico { border-radius: 999px; }
.mainnav .navtile[aria-current="page"] .ico { background: var(--brand-barn); border-color: var(--brand-cream); color: #fffaf2; }

/* The awning, drawn twice: once in ink a little lower, for its outline, and
   once in stripes over it. It hangs under whichever bar is last, the section
   bar where a page has one and the masthead where it doesn't. */
.masthead::before, .masthead::after, .sectionbar::before, .sectionbar::after {
  content: ""; position: absolute; left: 0; right: 0; top: 100%; height: 22px; z-index: 5; pointer-events: none;
  -webkit-mask: linear-gradient(#000, #000) 0 0 / 100% 8px no-repeat, radial-gradient(circle at 15px 8px, #000 14.5px, transparent 15px) 0 0 / 30px 22px repeat-x;
  mask: linear-gradient(#000, #000) 0 0 / 100% 8px no-repeat, radial-gradient(circle at 15px 8px, #000 14.5px, transparent 15px) 0 0 / 30px 22px repeat-x;
}
.masthead::before, .sectionbar::before { top: calc(100% + 2px); background: var(--brand-hill-deep); }
.masthead::after, .sectionbar::after { background: repeating-linear-gradient(90deg, var(--awning-a) 0 30px, var(--awning-b) 30px 60px); }
.layout:has(.sectionbar) .masthead::before, .layout:has(.sectionbar) .masthead::after { display: none; }
.sectionbar { position: relative; z-index: 4; background: var(--panel); border-bottom: 0; }
.sectionbar a[aria-current="page"] { border-bottom-width: 3px; }
/* Room for the awning above the page's first line. */
main { padding-top: 46px; }

/* ---------------------------------------------------------------------------
 * Buttons: printed, with a solid shadow they press down into
 * ------------------------------------------------------------------------ */
.btn {
  background: var(--brand-barn); color: #fffaf2; font-weight: 700;
  border: 2px solid var(--ink-line); border-radius: var(--radius-sm);
  box-shadow: 3px 3px 0 var(--ink-shadow);
}
.btn:hover { filter: none; background: #b34505; transform: translate(-1px, -1px); box-shadow: 4px 4px 0 var(--ink-shadow); }
.btn:active { transform: translate(2px, 2px); box-shadow: 1px 1px 0 var(--ink-shadow); }
.btn.ghost { background: var(--panel); color: var(--heading); border: 2px solid var(--ink-line); box-shadow: 3px 3px 0 var(--ink-shadow); }
.btn.ghost:hover { background: var(--panel-2); border-color: var(--ink-line); box-shadow: 4px 4px 0 var(--ink-shadow); }
.btn.danger { background: #a8322a; color: #fff; }
.btn.danger:hover { background: #932a23; box-shadow: 4px 4px 0 var(--ink-shadow); }
.btn.small { box-shadow: 2px 2px 0 var(--ink-shadow); }
.danger-zone .btn { background: var(--panel); }
button:disabled:hover { box-shadow: 3px 3px 0 var(--ink-shadow); }

/* ---------------------------------------------------------------------------
 * Panels, tables and records: outlined in ink with a printed shadow
 * ------------------------------------------------------------------------ */
.manage, table, dl.record, .idcard, .message, .leave, .login, .changelog-entry, .strip, .settings-side {
  border: 1.5px solid var(--ink-line);
  box-shadow: 4px 4px 0 var(--ink-shadow);
}
/* A table scrolled sideways would clip its own shadow without the room. */
.scroll { padding: 0 5px 5px 0; }
.scroll > table { margin-bottom: 0; }
th { color: var(--heading); font-size: 10.5px; letter-spacing: 0.12em; background: var(--panel-2); border-bottom: 1.5px solid var(--ink-line); }
tbody tr:hover { background: var(--accent-tint); }
dl.record dt { background: var(--panel-2); }

.card { background: var(--panel); border: 1.5px solid var(--ink-line); box-shadow: 4px 4px 0 var(--ink-shadow); }
.card::after { display: none; }
.card:hover { border-color: var(--ink-line); transform: translate(-1px, -1px); box-shadow: 5px 5px 0 var(--ink-shadow); }
.card .n { font-family: var(--serif); font-size: 30px; color: var(--accent); }
.strip .v { font-family: var(--serif); font-size: 24px; }

/* Who you are: a portrait ring in the market's colours. */
.idcard .pip.lg { background: var(--brand-clay); color: #fcf0dc; border: 2px solid var(--ink-line); box-shadow: 0 0 0 4px var(--panel), 0 0 0 6px var(--accent); font-family: var(--serif); }
.idcard .nm { font-family: var(--serif); font-size: 20px; }

.tag { border-radius: 4px; border-width: 1.5px; font-weight: 600; }

/* The overview's four tiles: barn, olive, harvest gold and rust, each with a
   hill rising across its foot. */
.tile { border: 2px solid var(--ink-line); box-shadow: 5px 5px 0 var(--ink-shadow); }
a.tile:hover { transform: translate(-2px, -2px); box-shadow: 7px 7px 0 var(--ink-shadow); }
.tile::after { right: -50px; bottom: -46px; width: 280px; height: 92px; border-radius: 50% 50% 0 0 / 100% 100% 0 0; background: rgba(255, 250, 240, 0.12); }
.tile .n { font-family: var(--serif); font-size: 40px; }
.tile.blue { background: #c84e06; }
.tile.green { background: #6b7447; }
.tile.gold { background: #e5ad45; color: #2b2f20; }
.tile.gold::after { background: rgba(63, 68, 51, 0.1); }
.tile.red { background: #9c3b25; }

/* A page's banner: the chalkboard at the end of the stall, in its wooden frame. */
.hero {
  background: radial-gradient(500px 200px at 20% 10%, rgba(255, 255, 255, 0.06), transparent 70%), var(--chalk);
  border: 10px solid #8a5a2e; border-radius: 8px;
  box-shadow: inset 0 0 0 2px rgba(0, 0, 0, 0.25), 5px 5px 0 var(--ink-shadow);
}
.hero::after { inset: 8px; right: 8px; top: 8px; width: auto; height: auto; border-radius: 3px; background: none; border: 2px dashed rgba(243, 234, 214, 0.2); }
.hero h1 { font-style: italic; color: #fcf3df; }
.hero .eyebrow { color: var(--brand-barn-bright); letter-spacing: 0.18em; font-weight: 700; }

/* Messages and notices: a ruled edge in their tone, and an outline. */
.flash, .callout, .notice { border-radius: var(--radius-sm); }
.flash { border: 1.5px solid var(--ok-border); border-left-width: 5px; }
.flash.ok { border-color: var(--ok-border); border-left-color: var(--ok-text); }
.flash.bad { border-color: var(--bad-border); border-left-color: var(--bad-text); }

/* Fields: sunk into the paper. */
textarea, select, input[type="text"], input[type="url"], input[type="search"], input[type="date"], input[type="time"] {
  border-width: 1.5px; border-radius: var(--radius-sm);
}
textarea:focus, select:focus, input[type="text"]:focus, input[type="url"]:focus,
input[type="search"]:focus, input[type="date"]:focus, input[type="time"]:focus {
  border-color: var(--accent); box-shadow: 3px 3px 0 var(--accent-tint);
}

/* Signing in: the card hangs its own awning across the top. */
.login { position: relative; overflow: hidden; padding-top: 52px; border-width: 2px; box-shadow: 8px 8px 0 var(--ink-shadow); }
.login::before {
  content: ""; position: absolute; left: 0; right: 0; top: 0; height: 22px;
  background: repeating-linear-gradient(90deg, var(--awning-a) 0 30px, var(--awning-b) 30px 60px);
  -webkit-mask: linear-gradient(#000, #000) 0 0 / 100% 8px no-repeat, radial-gradient(circle at 15px 8px, #000 14.5px, transparent 15px) 0 0 / 30px 22px repeat-x;
  mask: linear-gradient(#000, #000) 0 0 / 100% 8px no-repeat, radial-gradient(circle at 15px 8px, #000 14.5px, transparent 15px) 0 0 / 30px 22px repeat-x;
}
.login h1 { font-size: 32px; }

/* The foot of the page: a dashed rule, like the bottom of a ledger. */
.foot { border-top-style: dashed; }

/* A business's portal on the Partners page: their logo beside the upload. */
.partner-logo-row { display: flex; align-items: center; gap: 14px; }
.partner-logo-row label { flex: 1; }
.partner-logo { flex: none; border-radius: 999px; object-fit: cover; border: 2px solid var(--ink-line); }
.partner-portal > summary, .partner-prices > summary, .shop-admin-item > summary { cursor: pointer; font-weight: 600; padding: 4px 0; }
.partner-portal[open] > summary, .partner-prices[open] > summary { margin-bottom: 10px; }
.partner-prices input[type="text"] { max-width: 140px; }

@media (max-width: 760px) {
  main { padding-top: 40px; }
  h1 { font-size: 25px; }
  .tile .n { font-size: 34px; }
}
`;
