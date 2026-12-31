import { MAIL_STYLES } from "../web/mailStyles.js";
import { MARKDOWN_STYLES } from "../web/markdownStyles.js";
import { FRAME_RULES } from "../photoFrame.js";

/**
 * The public website's stylesheet, as a string.
 *
 * Its own file and its own route (`/assets/site.css`), apart from the
 * dashboard's. The two share a palette, so both read as one market, but not a
 * single selector: nothing a visitor's page does can reach into the dashboard,
 * or the other way round.
 *
 * The same rules as `src/web/styles.ts`: a template literal, so no backticks
 * and no dollar-brace anywhere inside it. And no inline style attributes on
 * the pages, which the recommended style-src would drop.
 *
 * The look is "market day": sunlit cream paper with a little grain to it, a
 * striped stall awning under the header, serif signwriting for headings, and
 * cards cut like crate labels, outlined in ink with a solid printed shadow.
 * Rolling hills edge the shaded sections and the footer. Dates are tear-off
 * calendar pages, pay is a price tag, the call to action is the chalkboard at
 * the end of the stall, and photos are pinned up like snapshots.
 *
 * Light by default. Dark ("evening market") is a choice, and "Auto" follows
 * the visitor's own device.
 */

/* The dark tokens, written once and used twice: for a visitor who chose Dark,
   and for one on Auto whose device is dark. */
const DARK_TOKENS = `
  color-scheme: dark;
  --bg: #1b1e15; --bg-tint: #23271b; --panel: #2a2e21; --panel-2: #323728; --panel-3: #3c4230;
  --line: #4b5140; --line-soft: #363b2c;
  --text: #ebe2d0; --heading: #fcf0dc; --muted: #b3b39d;
  --accent: #e0702c; --accent-ink: #fffaf2; --accent-tint: rgba(224,112,44,.16); --accent-edge: rgba(224,112,44,.55);
  --link: #f1a267; --ok-text: #8fdcaa; --ok-bg: rgba(60,170,100,.14); --ok-border: rgba(60,170,100,.4);
  --warn-text: #f5c66a; --warn-bg: rgba(230,160,40,.14); --warn-border: rgba(230,160,40,.4);
  --bad-text: #f7a8a0; --bad-bg: rgba(220,80,70,.14); --bad-border: rgba(220,80,70,.4);
  --ink: #fcf0dc; --ink-line: #59604a; --ink-shadow: #0c0e08;
  --shadow: 0 1px 2px rgba(0,0,0,.4); --shadow-lift: 0 16px 36px rgba(0,0,0,.45);
  --grain: .35;
  --sky-top: #2f3527; --sky-bottom: #4a4f3a;
`;

export const SITE_STYLESHEET = `
:root {
  --brand-hill-deep: #3f4433;
  --brand-hill: #55574a;
  --brand-olive: #6b7447;
  --brand-barn: #c84e06;
  --brand-barn-bright: #ef9a5c;
  --brand-cream: #fcf0dc;
  --brand-bark: #2f2a20;
  --chalk: #2a3024;
  --radius: 10px;
  --radius-sm: 6px;
  --wrap: 1160px;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", "URW Palladio L", Georgia, serif;
  --sans: "Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", system-ui, -apple-system, Roboto, sans-serif;

  /* Light: cream paper in daylight. */
  color-scheme: light;
  --bg: #fcf0dc; --bg-tint: #f3dfbb; --panel: #fffaf1; --panel-2: #f8e9cf; --panel-3: #eedab6;
  --line: #d8c19b; --line-soft: #ead8b8;
  --text: #3a3d2e; --heading: #2b2f20; --muted: #6c6e5c;
  --accent: #c84e06; --accent-ink: #fffaf2; --accent-tint: rgba(200,78,6,.12); --accent-edge: rgba(200,78,6,.5);
  --link: #a3410a; --ok-text: #1c6a37; --ok-bg: rgba(40,140,70,.12); --ok-border: rgba(40,140,70,.4);
  --warn-text: #87570b; --warn-bg: rgba(200,140,20,.14); --warn-border: rgba(200,140,20,.45);
  --bad-text: #a02a22; --bad-bg: rgba(190,50,40,.1); --bad-border: rgba(190,50,40,.35);
  --ink: #3f4433; --ink-line: #3f4433; --ink-shadow: #3f4433;
  --shadow: 0 1px 2px rgba(63,68,51,.1); --shadow-lift: 0 14px 30px rgba(63,68,51,.18);
  --grain: .55;
  --sky-top: #fbe3bf; --sky-bottom: #f6c99a;
  --awning-a: var(--brand-barn); --awning-b: #fffaf1;
}

:root[data-theme="dark"] {` + DARK_TOKENS + `}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {` + DARK_TOKENS + `}
}

/*
 * Autumn, switched on in Settings: the awning turns pumpkin and rust, the
 * accent warms, the trees in the drawn scenes turn, and a few leaves drift
 * down the home page's hero.
 */
:root.fall {
  --awning-a: #b5532a; --awning-b: #e8b45c;
  --accent: #b9551b; --accent-tint: rgba(185,85,27,.13); --accent-edge: rgba(185,85,27,.5);
  --bg-tint: #f1d9b3;
  --leaf-1: #b5532a; --leaf-2: #d98a2f; --leaf-3: #c9a13b; --leaf-4: #9c3b25;
}
:root.fall[data-theme="dark"] { --accent: #e98c45; --accent-tint: rgba(233,140,69,.16); --accent-edge: rgba(233,140,69,.5); --bg-tint: #262318; }
@media (prefers-color-scheme: dark) {
  :root.fall:not([data-theme]) { --accent: #e98c45; --accent-tint: rgba(233,140,69,.16); --accent-edge: rgba(233,140,69,.5); --bg-tint: #262318; }
}
.fall .scene-art .crown.t0, .fall .scene-art .crown-side.t0 { fill: #b5532a; }
.fall .scene-art .crown.t1, .fall .scene-art .crown-side.t1 { fill: #d98a2f; }
.fall .scene-art .crown.t2, .fall .scene-art .crown-side.t2 { fill: #b89235; }
.fall .scene-art .crown.t3, .fall .scene-art .crown-side.t3 { fill: #8f3a22; }

.leaves { display: none; }
.fall .leaves { display: block; position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 0; }
.fall .leaves i {
  position: absolute; top: -30px; left: 10%; width: 14px; height: 14px; opacity: 0;
  background: var(--leaf-1); border-radius: 0 72% 0 72%;
  animation: leaf-drift 24s linear infinite;
}
.fall .leaves i:nth-child(1) { left: 6%;  animation-delay: -2s; }
.fall .leaves i:nth-child(2) { left: 18%; background: var(--leaf-2); width: 11px; height: 11px; animation-duration: 28s; animation-delay: -15s; animation-name: leaf-drift-back; }
.fall .leaves i:nth-child(3) { left: 31%; background: var(--leaf-3); animation-duration: 21s; animation-delay: -8s; }
.fall .leaves i:nth-child(4) { left: 44%; background: var(--leaf-4); width: 12px; height: 12px; animation-duration: 30s; animation-delay: -22s; animation-name: leaf-drift-back; }
.fall .leaves i:nth-child(5) { left: 57%; background: var(--leaf-2); animation-duration: 25s; animation-delay: -5s; }
.fall .leaves i:nth-child(6) { left: 68%; width: 10px; height: 10px; animation-duration: 27s; animation-delay: -18s; animation-name: leaf-drift-back; }
.fall .leaves i:nth-child(7) { left: 79%; background: var(--leaf-3); width: 15px; height: 15px; animation-duration: 23s; animation-delay: -11s; }
.fall .leaves i:nth-child(8) { left: 88%; background: var(--leaf-4); animation-duration: 29s; animation-delay: -26s; animation-name: leaf-drift-back; }
.fall .leaves i:nth-child(9) { left: 95%; background: var(--leaf-2); width: 11px; height: 11px; animation-duration: 26s; animation-delay: -13s; }
@keyframes leaf-drift {
  0%   { transform: translate(0, 0) rotate(0deg); opacity: 0; }
  10%  { opacity: .6; }
  50%  { transform: translate(38px, 320px) rotate(170deg); }
  85%  { opacity: .45; }
  100% { transform: translate(-18px, 680px) rotate(330deg); opacity: 0; }
}
@keyframes leaf-drift-back {
  0%   { transform: translate(0, 0) rotate(20deg); opacity: 0; }
  10%  { opacity: .55; }
  50%  { transform: translate(-34px, 330px) rotate(-150deg); }
  85%  { opacity: .4; }
  100% { transform: translate(22px, 680px) rotate(-310deg); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .fall .leaves { display: none; }
}

/* ---------------------------------------------------------------------------
 * The page
 * ------------------------------------------------------------------------ */
* { box-sizing: border-box; }
html { background: var(--bg); }
body {
  margin: 0; color: var(--text); background: var(--bg);
  font: 16.5px/1.65 var(--sans);
  -webkit-font-smoothing: antialiased;
}
/* Paper grain: a tile of noise, drawn rather than fetched, laid over the page. */
body::after {
  content: ""; position: fixed; inset: 0; z-index: 60; pointer-events: none; opacity: var(--grain);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .24 0 0 0 0 .2 0 0 0 0 .12 0 0 0 .09 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}
a { color: var(--link); text-decoration: none; }
a:hover { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }
h1, h2, h3 { color: var(--heading); line-height: 1.12; margin: 0 0 .5em; }
h1, h2 { font-family: var(--serif); font-weight: 700; letter-spacing: -.01em; }
h1 { font-size: clamp(34px, 5.4vw, 60px); }
h2 { font-size: clamp(26px, 3.4vw, 38px); }
h3 { font-size: 19px; font-weight: 700; letter-spacing: -.005em; }
p { margin: 0 0 1em; }
img { max-width: 100%; height: auto; }
.wrap { max-width: var(--wrap); margin: 0 auto; padding: 0 28px; }
.measure { max-width: 760px; }
.muted { color: var(--muted); }
.small { font-size: 14.5px; }
/* The little label over a heading, set like the stencil on a crate. */
.eyebrow {
  display: flex; align-items: center; gap: 10px;
  font-size: 12.5px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase;
  color: var(--accent); margin-bottom: 12px;
}
.eyebrow::before { content: ""; width: 26px; height: 2px; background: currentColor; flex-shrink: 0; }
.eyebrow:empty::before { display: none; }
.prose > :first-child { margin-top: 0; }
.prose p, .prose ul, .prose ol { margin: 0 0 1em; }
.prose.lead { font-size: 19px; color: var(--muted); max-width: 62ch; }
.subtext { font-size: .85em; color: var(--muted); }
.prose p.subtext { margin-top: -.6em; }
.skip { position: absolute; left: -9999px; }
.skip:focus { left: 16px; top: 12px; z-index: 70; background: var(--panel); padding: 8px 12px; border-radius: 6px; border: 2px solid var(--ink-line); }
:focus-visible { outline: 3px solid var(--accent-edge); outline-offset: 2px; }

/* ---------------------------------------------------------------------------
 * The top of the page: a chalk strip, the sign, and the awning under it
 * ------------------------------------------------------------------------ */
.topbar { background: var(--brand-hill-deep); color: #f3e7d0; font-size: 13.5px; letter-spacing: .02em; }
.topbar .wrap { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 36px; }
.topbar p { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.topbar .dot { display: inline-block; width: 6px; height: 6px; margin: 0 10px 2px; border-radius: 999px; background: var(--brand-barn-bright); vertical-align: middle; }
.topbar strong { color: #fff; font-weight: 700; }
.topbar .call { flex-shrink: 0; color: #e6d9bd; }

.site-head { position: sticky; top: 0; z-index: 30; background: var(--bg); }
.site-head .wrap { display: flex; align-items: center; gap: 28px; min-height: 78px; }
.brand { display: flex; align-items: center; gap: 12px; color: var(--heading); white-space: nowrap; font-family: var(--serif); font-weight: 700; font-size: 22px; letter-spacing: -.01em; }
.brand:hover { text-decoration: none; }
.brand img { width: 50px; height: 50px; border-radius: 999px; box-shadow: 0 0 0 2px var(--ink-line); }
.brand .brand-name { display: flex; flex-direction: column; line-height: 1.05; }
.brand .brand-name small { font-family: var(--sans); font-size: 11px; font-weight: 700; letter-spacing: .22em; text-transform: uppercase; color: var(--accent); margin-top: 4px; }
/* The awning: barn and cream stripes, scalloped along the bottom. */
/* The outline is on a wrapper: a filter runs before a mask, so on the awning
   itself the mask would cut its own outline away. */
.awning-wrap { height: 22px; margin-bottom: -22px; position: relative; z-index: 1; filter: drop-shadow(0 2px 0 var(--ink-line)); pointer-events: none; }
.awning {
  height: 22px;
  background: repeating-linear-gradient(90deg, var(--awning-a) 0 30px, var(--awning-b) 30px 60px);
  -webkit-mask: linear-gradient(#000, #000) 0 0 / 100% 8px no-repeat, radial-gradient(circle at 15px 8px, #000 14.5px, transparent 15px) 0 0 / 30px 22px repeat-x;
  mask: linear-gradient(#000, #000) 0 0 / 100% 8px no-repeat, radial-gradient(circle at 15px 8px, #000 14.5px, transparent 15px) 0 0 / 30px 22px repeat-x;
}

/* One line, always: what doesn't fit goes under More, and narrow screens get the menu. */
.nav { display: flex; align-items: center; gap: 4px; margin-left: auto; flex-wrap: nowrap; }
.nav > a, .nav .more > summary { color: var(--heading); padding: 8px 12px; font-size: 15px; font-weight: 600; white-space: nowrap; }
.nav > a:hover, .nav .more > summary:hover, .nav .more[open] > summary { color: var(--accent); text-decoration: none; }
.nav > a[aria-current="page"], .nav .more > summary[aria-current="page"] {
  color: var(--accent); text-decoration: underline wavy var(--accent); text-decoration-thickness: 1.5px; text-underline-offset: 8px;
}
.nav .more { position: relative; }
.nav .more > summary { list-style: none; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
.nav .more > summary::-webkit-details-marker { display: none; }
.nav .more > summary::marker { content: ""; }
.caret { width: 0; height: 0; border-left: 4px solid transparent; border-right: 4px solid transparent; border-top: 5px solid currentColor; opacity: .7; transition: transform .15s ease; }
.nav .more[open] .caret, .acct[open] .caret { transform: rotate(180deg); }
.nav .more-list, .acct nav, .menu nav {
  position: absolute; right: 0; top: calc(100% + 10px); z-index: 40; min-width: 210px; display: grid; padding: 6px;
  background: var(--panel); border: 2px solid var(--ink-line); border-radius: var(--radius); box-shadow: 5px 5px 0 var(--ink-shadow);
}
.nav .more-list a, .acct nav a, .menu nav a { padding: 9px 12px; border-radius: 5px; color: var(--text); font-size: 15px; white-space: nowrap; }
.nav .more-list a:hover, .nav .more-list a[aria-current="page"], .acct nav a:hover, .menu nav a:hover { background: var(--accent-tint); color: var(--heading); text-decoration: none; }
.who { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
.who .chip .long { white-space: nowrap; max-width: 160px; overflow: hidden; text-overflow: ellipsis; }
.menu { display: none; }
.acct { position: relative; }
.acct > summary { list-style: none; cursor: pointer; }
.acct > summary::-webkit-details-marker { display: none; }
.acct > summary::marker { content: ""; }
.acct > summary:hover, .acct[open] > summary { border-color: var(--accent); }
.acct nav a.out { margin-top: 4px; border-top: 1px dashed var(--line); border-radius: 0 0 5px 5px; padding-top: 11px; }
.acct-head { margin: 4px 12px 6px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .12em; color: var(--muted); }
.acct-times { display: grid; gap: 4px; margin-top: 4px; padding: 8px 6px 4px; border-top: 1px dashed var(--line); }
.acct-times .acct-head { margin: 0 6px 2px; }
.acct nav:has(.acct-times) { min-width: 250px; }
.acct-times .nb { white-space: nowrap; }
.acct-times .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
.acct-times button { font: inherit; font-size: 14px; padding: 7px 10px; border-radius: 5px; border: 1px solid var(--line); background: transparent; color: var(--text); text-align: left; cursor: pointer; }
.acct-times .pair button { text-align: center; }
.acct-times button:hover { background: var(--accent-tint); color: var(--heading); }
.acct-times button.on { background: var(--accent-tint); color: var(--heading); border-color: var(--accent-edge); font-weight: 600; }
.acct-note { margin: 2px 6px 0; font-size: 12px; color: var(--muted); }
time .own-time { color: var(--muted); font-size: .92em; white-space: nowrap; }

/* ---------------------------------------------------------------------------
 * Buttons: printed, with a solid shadow that they press down into
 * ------------------------------------------------------------------------ */
.btn {
  display: inline-flex; align-items: center; gap: 8px; padding: 11px 20px;
  font: inherit; font-weight: 700; font-size: 15px; letter-spacing: .01em; white-space: nowrap; text-decoration: none; cursor: pointer;
  border-radius: var(--radius-sm); border: 2px solid var(--ink-line); box-shadow: 3px 3px 0 var(--ink-shadow);
  background: var(--panel); color: var(--heading);
  transition: transform .12s ease, box-shadow .12s ease, background-color .12s ease;
}
.btn:hover { text-decoration: none; transform: translate(-1px, -1px); box-shadow: 4px 4px 0 var(--ink-shadow); }
.btn:active { transform: translate(2px, 2px); box-shadow: 1px 1px 0 var(--ink-shadow); }
.btn.primary { background: var(--brand-barn); color: #fffaf2; }
.btn.primary:hover { background: #b34505; }
.btn.ghost, .btn.on-hero { background: var(--panel); color: var(--heading); }
.btn.gtaw { background: var(--brand-hill-deep); color: #fcf0dc; }
.btn.small { padding: 6px 13px; font-size: 14px; box-shadow: 2px 2px 0 var(--ink-shadow); }
.btn.danger { background: #a8322a; color: #fff; }
.chip { display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px 4px 4px; border-radius: 999px; background: var(--panel); border: 2px solid var(--ink-line); color: var(--heading); font-weight: 600; font-size: 14px; }
.pip { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 999px; background: var(--brand-barn); color: #fffaf2; font-size: 12px; font-weight: 800; letter-spacing: .02em; }
.btn .pip { width: 24px; height: 24px; font-size: 10.5px; background: var(--brand-cream); color: var(--brand-hill-deep); }
.btn-count { display: inline-flex; align-items: center; padding: 1px 8px; border-radius: 999px; background: rgba(0,0,0,.15); font-size: 13px; font-weight: 700; }

/* ---------------------------------------------------------------------------
 * The hero: words on the left, the view through a barn-window arch on the
 * right, and a stamp pressed over its corner
 * ------------------------------------------------------------------------ */
.hero { position: relative; overflow: hidden; background: var(--bg-tint); padding: 72px 0 96px; }
.hero::before {
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(600px 420px at 78% 40%, rgba(239,154,92,.3), transparent 70%);
}
.hero .hero-grid { position: relative; z-index: 1; display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr); gap: 56px; align-items: center; }
.hero h1 { max-width: 15ch; }
.hero .hero-copy > p { max-width: 50ch; font-size: 19px; color: var(--text); }
.ctas { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 26px; }
.hero-art { position: relative; justify-self: center; width: min(100%, 460px); }
.hero .arch {
  position: relative; overflow: hidden; aspect-ratio: 4 / 5;
  border-radius: 999px 999px var(--radius) var(--radius);
  border: 3px solid var(--ink-line); box-shadow: 10px 10px 0 var(--ink-shadow);
  background: var(--panel-2);
}
.hero .scene-art, .hero .scene-photo { width: 100%; height: 100%; display: block; object-fit: cover; }
.stamp {
  position: absolute; left: -46px; bottom: 34px; width: 136px; height: 136px; z-index: 2;
  transform: rotate(-12deg); color: var(--brand-cream);
}
.stamp svg { width: 100%; height: 100%; display: block; overflow: visible; }
.stamp .stamp-disc { fill: var(--brand-barn); stroke: var(--ink-line); stroke-width: 3; }
.stamp .stamp-ring { fill: none; stroke: var(--brand-cream); stroke-width: 1.5; stroke-dasharray: 3 4; opacity: .8; }
.stamp text { fill: var(--brand-cream); font: 700 11.5px var(--sans); letter-spacing: .24em; text-transform: uppercase; }
.stamp .stamp-barn { fill: var(--brand-cream); }
/* The hills the hero sits on, rolling into the page below. */
.hero::after, .band.tint::before, .band.tint::after {
  content: ""; position: absolute; left: 0; right: 0; height: 26px; pointer-events: none; z-index: 1;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 26' preserveAspectRatio='none'%3E%3Cpath d='M0 14 C 50 2 110 2 160 12 S 270 24 320 14 V26 H0Z'/%3E%3C/svg%3E") 0 0 / 640px 26px repeat-x;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 26' preserveAspectRatio='none'%3E%3Cpath d='M0 14 C 50 2 110 2 160 12 S 270 24 320 14 V26 H0Z'/%3E%3C/svg%3E") 0 0 / 640px 26px repeat-x;
}
.hero::after { bottom: -1px; background: var(--bg); }

/* ---------------------------------------------------------------------------
 * Sections
 * ------------------------------------------------------------------------ */
.band { padding: 80px 0; position: relative; }
.band.tint { background: var(--bg-tint); }
.band.tint::before { top: -25px; background: var(--bg-tint); }
.band.tint::after { bottom: -25px; background: var(--bg-tint); transform: scaleY(-1); }
/* A page's own title: a sprig of a wavy line under it, in the accent. */
.page-head { padding: 64px 28px 8px; }
.page-head h1::after {
  content: ""; display: block; width: 130px; height: 12px; margin-top: 18px; background: var(--accent);
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 130 12'%3E%3Cpath d='M2 6 Q 12 0 22 6 T 42 6 T 62 6 T 82 6 T 102 6 T 122 6' fill='none' stroke='%23000' stroke-width='3' stroke-linecap='round'/%3E%3C/svg%3E") no-repeat;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 130 12'%3E%3Cpath d='M2 6 Q 12 0 22 6 T 42 6 T 62 6 T 82 6 T 102 6 T 122 6' fill='none' stroke='%23000' stroke-width='3' stroke-linecap='round'/%3E%3C/svg%3E") no-repeat;
}
.split { display: grid; grid-template-columns: 1.1fr 1fr; gap: 56px; align-items: center; }
.split.flip > :first-child { order: 2; }
.grid { display: grid; gap: 26px; margin-top: 30px; }
.cards-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.cards-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.head-row { display: flex; align-items: end; justify-content: space-between; gap: 20px; }
/* In season: boxes of what's growing now, filled from the shop. */
.season-badge { align-self: center; padding: 5px 14px; border-radius: 999px; background: var(--accent); color: #fffaf2; font-weight: 700; font-size: 13px; letter-spacing: .06em; text-transform: uppercase; white-space: nowrap; }
.season-badge.spring { background: #6f8f3c; }
.season-badge.summer { background: #d39a2a; }
.season-badge.winter { background: #4f6a7c; }
.season-items { list-style: none; margin: 4px 0 0; padding: 0; }
.season-items li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 10px; padding: 8px 0; border-top: 1px dashed var(--line); }
.season-items li:first-child { border-top: 0; }
.season-name { font-weight: 700; color: var(--heading); }
.season-price { font-variant-numeric: tabular-nums; white-space: nowrap; }
.season-desc { grid-column: 1 / -1; }
.in-season .actions { margin-top: 22px; }

/* Cards: crate labels, outlined in ink with a printed shadow. */
.card { background: var(--panel); border: 2px solid var(--ink-line); border-radius: var(--radius); padding: 26px; box-shadow: 6px 6px 0 var(--ink-shadow); }
a.card { color: inherit; transition: transform .14s ease, box-shadow .14s ease; }
a.card:hover, .news-card:hover { text-decoration: none; transform: translate(-2px, -2px); box-shadow: 8px 8px 0 var(--ink-shadow); }
.card .ico {
  width: 54px; height: 54px; border-radius: 999px; display: grid; place-items: center; margin-bottom: 16px;
  background: var(--brand-barn); color: #fffaf2; border: 2px solid var(--ink-line);
}
.grid > .card:nth-child(3n+2) .ico { background: var(--brand-olive); }
.grid > .card:nth-child(3n+3) .ico { background: var(--brand-hill-deep); }
.card h3 { font-family: var(--serif); font-size: 22px; }
.card.empty { color: var(--muted); text-align: center; border-style: dashed; box-shadow: none; background: transparent; }
.card .btn { white-space: normal; max-width: 100%; }
.card.has-photo { display: flex; flex-direction: column; }
.card.has-photo > p { flex: 1 0 auto; margin-bottom: 16px; }
.card-photo { position: relative; overflow: hidden; aspect-ratio: 4 / 3; border-radius: var(--radius-sm); border: 2px solid var(--ink-line); background: var(--panel-2); }
.card-photo img { display: block; width: 100%; height: 100%; object-fit: cover; }
/* A split's picture: framed, pinned up, at a slight tilt. */
.photo {
  position: relative; overflow: hidden; aspect-ratio: 4/3; border-radius: var(--radius);
  border: 3px solid var(--ink-line); background: var(--panel-2); box-shadow: 10px 10px 0 var(--ink-shadow);
  transform: rotate(1.2deg);
}
.split.flip .photo { transform: rotate(-1.2deg); }
.photo img, .photo svg { width: 100%; height: 100%; display: block; object-fit: cover; }

/* The numbers: hand-chalked figures on a dashed tally card. */
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-top: 26px; }
.stat { padding: 16px 16px 14px; border: 2px dashed var(--line); border-radius: var(--radius); background: var(--panel); }
.stat b { display: block; font-family: var(--serif); font-size: 40px; line-height: 1; color: var(--accent); margin-bottom: 6px; }

/* ---------------------------------------------------------------------------
 * Positions: the pay on a price tag
 * ------------------------------------------------------------------------ */
.pos { display: flex; flex-direction: column; gap: 12px; }
.pos .meta { display: flex; gap: 8px; flex-wrap: wrap; }
.pos h3 { margin: 0; }
.pos p { margin: 0; }
.tag { display: inline-flex; align-items: center; padding: 3px 10px; border-radius: 4px; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; border: 1.5px solid var(--line); background: var(--panel-2); color: var(--text); }
.tag.ok { color: var(--ok-text); background: var(--ok-bg); border-color: var(--ok-border); }
.tag.warn { color: var(--warn-text); background: var(--warn-bg); border-color: var(--warn-border); }
.pos .pay, .shop-item .pay, .facts-list > div:first-child b {
  position: relative; display: inline-block; align-self: flex-start;
  padding: 5px 14px 5px 24px; white-space: nowrap; font-family: var(--serif); font-size: 20px; font-weight: 700; color: var(--brand-hill-deep);
  background: #f6d9a8; clip-path: polygon(12px 0, 100% 0, 100% 100%, 12px 100%, 0 50%);
}
.pos .pay::before, .shop-item .pay::before, .facts-list > div:first-child b::before { content: ""; position: absolute; left: 10px; top: 50%; width: 6px; height: 6px; margin-top: -3px; border-radius: 999px; background: var(--panel); }
.pos .foot { margin-top: auto; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; padding-top: 14px; border-top: 2px dotted var(--line); }
.filters { display: flex; gap: 8px; margin-top: 22px; flex-wrap: wrap; }
.filters a { padding: 6px 14px; border-radius: var(--radius-sm); border: 2px solid var(--line); color: var(--text); font-size: 14px; font-weight: 600; background: var(--panel); }
.filters a:hover { border-color: var(--ink-line); text-decoration: none; }
.filters a[aria-current] { background: var(--brand-hill-deep); border-color: var(--brand-hill-deep); color: #fcf0dc; }
.facts { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; align-items: center; }
.facts-list { display: grid; gap: 16px; }
.facts-list > div { display: flex; flex-direction: column; align-items: flex-start; }
.facts-list b { font-family: var(--serif); font-size: 24px; color: var(--heading); }
.reg-facts { display: flex; flex-wrap: wrap; gap: 14px 32px; margin: 0 0 18px; }
.reg-facts > div { display: flex; flex-direction: column; }
.reg-facts b { font-family: var(--serif); font-size: 22px; color: var(--heading); }

/* ---------------------------------------------------------------------------
 * What's on: each date a page torn off the calendar on the barn wall
 * ------------------------------------------------------------------------ */
.list { display: grid; gap: 18px; margin-top: 30px; }
.event { display: grid; grid-template-columns: 86px 1fr; gap: 22px; align-items: center; }
.event h3 { margin-bottom: 2px; font-family: var(--serif); font-size: 22px; }
.event .blurb { margin-top: 6px; white-space: pre-line; }
.date { display: flex; flex-direction: column-reverse; text-align: center; overflow: hidden; border-radius: var(--radius-sm); background: var(--panel); border: 2px solid var(--ink-line); }
.date b { display: block; font-family: var(--serif); font-size: 34px; color: var(--heading); line-height: 1; padding: 10px 0 12px; }
.date span { display: block; padding: 4px 0; background: var(--brand-barn); color: #fffaf2; font-size: 12px; letter-spacing: .18em; font-weight: 800; text-transform: uppercase; }

/* News: a card per article, its photo across the top. */
.news-card { display: flex; flex-direction: column; padding: 0; overflow: hidden; color: inherit; text-decoration: none; transition: transform .14s ease, box-shadow .14s ease; }
.news-card .news-photo { aspect-ratio: 16 / 9; overflow: hidden; border-bottom: 2px solid var(--ink-line); }
.news-card .news-photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
.news-card .news-text { padding: 18px 22px 22px; display: flex; flex-direction: column; gap: 6px; flex: 1; }
.news-card h3 { margin: 0; font-family: var(--serif); font-size: 22px; }
.news-card p { margin: 0; color: var(--muted); }
.news-card .news-more { margin-top: auto; padding-top: 8px; font-weight: 700; color: var(--accent); }
.news-article .news-hero { overflow: hidden; border-radius: var(--radius); border: 3px solid var(--ink-line); box-shadow: 8px 8px 0 var(--ink-shadow); margin: 8px 0 30px; }
.news-article .news-hero img { width: 100%; height: auto; max-height: 520px; object-fit: cover; display: block; }
.news-article .prose { font-size: 18px; line-height: 1.75; }

/* Questions: a ledger, one ruled line each, with a plus that turns to a minus. */
.faq { margin-top: 22px; display: grid; border-top: 2px solid var(--ink-line); }
.faq details { padding: 18px 4px; border-bottom: 1px dashed var(--line); }
.faq summary { cursor: pointer; font-family: var(--serif); font-size: 20px; font-weight: 700; color: var(--heading); list-style: none; display: flex; justify-content: space-between; gap: 16px; }
.faq summary::-webkit-details-marker { display: none; }
.faq summary::after { content: "+"; flex-shrink: 0; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 999px; border: 2px solid var(--ink-line); font-family: var(--sans); font-size: 18px; line-height: 1; color: var(--accent); }
.faq details[open] summary::after { content: "\\2212"; background: var(--accent); color: #fffaf2; border-color: var(--accent); }
.faq details[open] summary { margin-bottom: 10px; }

/* Gallery: snapshots pinned to the board, each at its own small angle. */
.gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 28px 22px; margin-top: 30px; }
.gallery figure { margin: 0; padding: 10px 10px 34px; background: #fffdf7; border: 1px solid var(--line); box-shadow: 0 10px 22px rgba(40,36,24,.18); transform: rotate(-1.5deg); }
.gallery figure:nth-child(2n) { transform: rotate(1.2deg); }
.gallery figure:nth-child(3n) { transform: rotate(-.4deg); }
.gallery figure > img { width: 100%; aspect-ratio: 4 / 3; height: auto; object-fit: cover; display: block; }

/* People */
.person { text-align: center; }
.person .avatar, .person .portrait { width: 104px; height: 104px; border-radius: 999px; margin: 0 auto 16px; display: grid; place-items: center; object-fit: cover; border: 3px solid var(--ink-line); box-shadow: 0 0 0 5px var(--panel), 0 0 0 7px var(--accent); }
.person .avatar { background: var(--brand-olive); font-family: var(--serif); font-size: 32px; font-weight: 700; color: #fcf0dc; }
.person h3 { margin-bottom: 2px; }

/* The chalkboard at the end of the stall. */
.cta {
  position: relative; display: flex; justify-content: space-between; align-items: center; gap: 28px;
  padding: 44px 48px; border-radius: 8px; color: #f3ead6;
  background: radial-gradient(500px 200px at 20% 10%, rgba(255,255,255,.06), transparent 70%), var(--chalk);
  border: 12px solid #8a5a2e; box-shadow: inset 0 0 0 2px rgba(0,0,0,.25), 8px 8px 0 var(--ink-shadow);
}
.cta::before { content: ""; position: absolute; inset: 10px; border: 2px dashed rgba(243,234,214,.22); border-radius: 4px; pointer-events: none; }
.cta h2 { color: #fcf3df; margin: 0 0 6px; font-style: italic; }
.cta p { color: rgba(243,234,214,.82); margin: 0; }
.cta .btn { position: relative; }

/* Messages */
.flash { max-width: var(--wrap); margin: 18px auto 0; padding: 12px 18px; border-radius: var(--radius-sm); border: 2px solid var(--ok-border); background: var(--ok-bg); color: var(--text); }
.flash.bad { border-color: var(--bad-border); background: var(--bad-bg); }

/* ---------------------------------------------------------------------------
 * The footer: the hills at dusk, in the market's deep olive
 * ------------------------------------------------------------------------ */
footer.site {
  position: relative; margin-top: 64px;
  --bg: #3f4433; --panel: rgba(252,240,220,.07); --line: rgba(252,240,220,.22); --ink-line: #fcf0dc; --ink-shadow: #22261a;
  --heading: #fcf0dc; --text: #ebe1cb; --muted: #c9c6aa; --link: #f3a56a; --accent: #ef9a5c; --accent-tint: rgba(239,154,92,.18); --accent-edge: rgba(239,154,92,.5);
  background: var(--bg); color: var(--text);
}
.footer-hills { position: absolute; left: 0; right: 0; bottom: 100%; width: 100%; height: 70px; display: block; }
.footer-hills .h-back { fill: var(--brand-olive); }
.footer-hills .h-front { fill: #3f4433; }
footer.site > .wrap { position: relative; padding: 36px 28px 30px; }
.signoff { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding-bottom: 30px; margin-bottom: 34px; border-bottom: 1px dashed var(--line); }
.signoff p { margin: 0; font-family: var(--serif); font-style: italic; font-size: clamp(24px, 3vw, 34px); color: var(--heading); line-height: 1.15; }
.signoff p span { color: var(--brand-barn-bright); }
footer .cols { display: grid; grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(0, 1fr)); gap: 30px; }
footer .cols a.brand { white-space: normal; align-items: center; line-height: 1.2; color: var(--heading); font-size: 20px; }
footer .cols a.brand img { box-shadow: 0 0 0 2px var(--brand-cream); }
footer h4 { margin: 0 0 12px; color: var(--brand-barn-bright); font-size: 12px; letter-spacing: .2em; text-transform: uppercase; }
footer .cols a:not(.brand):not(.btn):not(.social) { display: block; color: var(--text); font-size: 14.5px; padding: 3px 0; }
footer .cols a:not(.brand):not(.btn):not(.social):hover { color: var(--heading); }
footer .cols p { margin-top: 12px; }
footer .ooc { text-align: center; color: var(--muted); font-size: 13px; margin: 26px 0 0; }
footer .hotline { margin: 12px 0 0; color: var(--muted); font-size: 14px; }
footer .hotline strong { color: var(--heading); font-size: 16px; letter-spacing: .02em; font-variant-numeric: tabular-nums; }
footer .socials { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 16px; }
footer .cols a.social { display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 999px; color: var(--heading); }
footer .cols a.social.facebrowser { width: 42px; height: 42px; background: transparent; }
.facebrowser .fb-ink { stroke: #f5a91b; }
.facebrowser .fb-ink-fill { fill: #f5a91b; }
.facebrowser .fb-cut { fill: var(--bg); }
footer .cols a.social.facebrowser svg { transition: transform 120ms ease; }
footer .cols a.social.facebrowser:hover svg { filter: brightness(1.12); transform: scale(1.06); }
footer .cols a.btn.discord { padding: 8px 15px; font-size: 14px; color: #fff; background: #5865f2; border-color: #22261a; box-shadow: 3px 3px 0 #22261a; }
footer .cols a.btn.discord:hover { background: #4752c4; }
.theme-switch { display: flex; gap: 6px; justify-content: center; margin-top: 30px; }
.theme-switch button { font: inherit; font-size: 12.5px; font-weight: 600; padding: 4px 12px; border-radius: var(--radius-sm); border: 1.5px solid var(--line); background: transparent; color: var(--muted); cursor: pointer; }
.theme-switch button:hover { color: var(--heading); border-color: var(--heading); }
.theme-switch button[aria-pressed="true"] { background: var(--brand-cream); color: var(--brand-hill-deep); border-color: var(--brand-cream); }

/* ---------------------------------------------------------------------------
 * Signed in: characters, applying, following an application, orders
 * ------------------------------------------------------------------------ */
.narrow { max-width: 900px; }
.page-head.narrow { margin: 0 auto; }
.lead { font-size: 19px; max-width: 62ch; }
.push { margin-left: auto; }
form.inline { display: inline; margin: 0; }
.who-banner { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 14px 18px; border-radius: var(--radius); border: 2px dashed var(--line); background: var(--panel); margin: 24px 0 28px; }
.chars { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 24px; }
.char { position: relative; text-align: left; font: inherit; color: var(--text); cursor: pointer; display: grid; justify-items: start; gap: 8px; transition: transform .14s ease, box-shadow .14s ease; }
.char:hover { transform: translate(-2px, -2px); box-shadow: 8px 8px 0 var(--ink-shadow); }
.char .avatar { width: 64px; height: 64px; border-radius: 999px; display: grid; place-items: center; font-family: var(--serif); font-weight: 700; font-size: 24px; color: #fcf0dc; background: var(--brand-olive); border: 2px solid var(--ink-line); margin-bottom: 6px; }
.char .char-name { font-family: var(--serif); font-size: 21px; color: var(--heading); }
.char.selected { border-color: var(--accent); box-shadow: 6px 6px 0 var(--accent); }
.char .check { position: absolute; top: 18px; right: 18px; width: 28px; height: 28px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); display: grid; place-items: center; font-weight: 900; font-size: 14px; }
.char .line { font-size: 14px; color: var(--muted); }
.steps { display: flex; gap: 8px; margin: 18px 0 28px; flex-wrap: wrap; }
.steps span { font-size: 13px; font-weight: 600; padding: 5px 12px; border-radius: var(--radius-sm); border: 2px solid var(--line); color: var(--muted); background: var(--panel); }
.steps span.on { color: var(--accent-ink); background: var(--accent); border-color: var(--ink-line); }
.steps span.done { color: var(--ok-text); background: var(--ok-bg); border-color: var(--ok-border); }
.form-layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 30px; align-items: start; }
.form-layout fieldset { border: 2px solid var(--ink-line); border-radius: var(--radius); padding: 14px 24px 24px; margin: 0 0 24px; background: var(--panel); min-width: 0; box-shadow: 5px 5px 0 var(--ink-shadow); }
.form-layout legend { padding: 3px 12px; font-family: var(--serif); font-size: 18px; font-weight: 700; color: #fffaf2; background: var(--brand-hill-deep); border-radius: 4px; }
.form-layout.single { grid-template-columns: minmax(0, 1fr); }
.row2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 18px; }
.field { min-width: 0; }
.field.wide { grid-column: 1 / -1; }
main label { display: block; font-size: 14px; font-weight: 600; color: var(--heading); margin: 16px 0 0; }
main input[type="text"], main input[type="number"], main textarea, main select {
  display: block; width: 100%; margin-top: 6px; padding: 11px 13px; font: inherit; font-weight: 400; color: var(--text);
  background: var(--bg); border: 2px solid var(--line); border-radius: var(--radius-sm);
}
main input[type="text"]:focus, main input[type="number"]:focus, main textarea:focus, main select:focus { outline: none; border-color: var(--accent); box-shadow: 3px 3px 0 var(--accent-tint); }
main textarea { resize: vertical; }
main input[readonly] { background: var(--panel-2); color: var(--heading); font-weight: 600; }
main input.err, main textarea.err, main select.err { border-color: var(--bad-text); }
main input.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.hint { font-size: 13px; font-weight: 400; color: var(--muted); margin-top: 5px; }
.hint.prose p { margin: 0 0 .4em; }
.hint.prose blockquote { margin: 6px 0; padding-left: 10px; border-left: 3px solid var(--line); }
.bad { color: var(--bad-text); }
.aside { position: sticky; top: 120px; }
.aside h3 { margin-top: 0; font-family: var(--serif); font-size: 22px; }
.aside hr { border: 0; border-top: 1px dashed var(--line); margin: 16px 0; }
.actions { display: flex; gap: 12px; justify-content: flex-end; align-items: center; flex-wrap: wrap; margin-top: 18px; }
.actions.spread { justify-content: space-between; }
.actions.start { justify-content: flex-start; }
.inline-flash { margin: 0 0 20px; }
.callout { border: 2px solid var(--warn-border); background: var(--warn-bg); color: var(--text); border-radius: var(--radius-sm); padding: 14px 16px; margin: 18px 0; }
.callout p { margin: 0 0 8px; }
.callout.ok { border-color: var(--ok-border); background: var(--ok-bg); }
.answers { display: grid; grid-template-columns: minmax(0, 220px) minmax(0, 1fr); gap: 10px 18px; margin: 0; }
.answers dt { color: var(--muted); font-size: 14px; }
.answers dd { margin: 0; color: var(--heading); overflow-wrap: anywhere; white-space: pre-wrap; }
.steps-list { padding-left: 22px; margin: 22px 0; }
.steps-list li { margin-bottom: 16px; }
.code-box { margin: 10px 0 6px; padding: 14px 18px; border-radius: var(--radius-sm); border: 2px dashed var(--accent-edge); background: var(--accent-tint); font-size: 20px; overflow-x: auto; }
.code-box code { font-weight: 700; color: var(--heading); letter-spacing: .04em; }
.app-card { margin-top: 24px; }
.portal-h2 { margin-top: 40px; }
.order-table { width: 100%; border-collapse: collapse; }
.order-table th { text-align: left; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); font-weight: 700; padding: 10px 8px 8px 0; border-bottom: 2px solid var(--ink-line); }
.order-table td { padding: 11px 8px 11px 0; border-bottom: 1px dashed var(--line); vertical-align: middle; }
.order-table td label { margin: 0; color: var(--heading); }
.order-table td .small { display: block; }
.order-table td:last-child { width: 110px; }
.order-table input { margin-top: 0 !important; }
.order-lines { margin: 0 0 14px; padding-left: 20px; }
.refill-history { margin-top: 16px; font-size: 14px; }
.refill-history ul { margin: 8px 0 0; padding-left: 20px; }
.refill-history li { margin-bottom: 4px; }
.app-head { display: flex; justify-content: space-between; align-items: start; gap: 12px; margin-bottom: 20px; }
.app-head h3 { margin: 0 0 2px; font-family: var(--serif); font-size: 22px; }
.timeline { list-style: none; margin: 8px 0 22px; padding: 0; display: flex; }
.timeline li { flex: 1; position: relative; padding-top: 30px; font-size: 13px; color: var(--muted); min-width: 0; }
.timeline li::before { content: ""; position: absolute; top: 9px; left: 0; right: 0; border-top: 3px dotted var(--line); }
.timeline li::after { content: ""; position: absolute; top: 1px; left: 0; width: 19px; height: 19px; border-radius: 999px; background: var(--panel); border: 2px solid var(--line); box-sizing: border-box; }
.timeline li.done::before { border-top-style: solid; border-color: var(--accent); }
.timeline li.done::after { background: var(--accent); border-color: var(--ink-line); }
.timeline li.now::after { background: var(--panel); border: 3px solid var(--accent); box-shadow: 0 0 0 4px var(--accent-tint); }
.timeline li.done, .timeline li.now { color: var(--heading); font-weight: 600; }
.msg { border-left: 4px solid var(--accent); padding: 4px 0 4px 16px; margin: 16px 0; }
.msg.mine { border-left-color: var(--line); }
.msg .by { font-size: 13px; color: var(--muted); }
.msg .prose p { margin: 4px 0; }
.event-interest { margin-top: 12px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

/* ---------------------------------------------------------------------------
 * Ordering: a business's own portal, and the shop
 * ------------------------------------------------------------------------ */
.topbar-right { display: flex; align-items: center; gap: 18px; flex-shrink: 0; }
.topbar .order-online { color: #fcf0dc; font-weight: 700; letter-spacing: .02em; padding: 3px 12px; border-radius: 999px; background: var(--brand-barn); }
.topbar .order-online:hover, .topbar .order-online[aria-current] { background: #b34505; text-decoration: none; }

/* A business's banner: their logo, name and welcome, on their own accent. */
.portal-brand {
  --portal-accent: var(--brand-barn); --portal-ink: #fffaf2;
  display: flex; align-items: center; gap: 22px; margin: 0 0 22px; padding: 24px 26px;
  border-radius: var(--radius); border: 2px solid var(--ink-line); box-shadow: 6px 6px 0 var(--ink-shadow);
  background: radial-gradient(420px 160px at 90% 0%, rgba(255,255,255,.14), transparent 70%), var(--portal-accent);
  color: var(--portal-ink);
}
.portal-brand.accent-olive { --portal-accent: #6b7447; }
.portal-brand.accent-hill { --portal-accent: #3f4433; }
.portal-brand.accent-gold { --portal-accent: #e5ad45; --portal-ink: #2b2f20; }
.portal-brand.accent-rust { --portal-accent: #9c3b25; }
.portal-brand.accent-berry { --portal-accent: #8e2f5a; }
.portal-brand.accent-sky { --portal-accent: #2f6f9f; }
.portal-brand h1 { color: var(--portal-ink); margin: 0 0 6px; font-size: clamp(30px, 4.6vw, 46px); }
.portal-brand h1::after { display: none; }
.portal-kicker { margin: 0 0 6px; font-size: 12px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; opacity: .85; }
.portal-welcome { margin: 0; max-width: 60ch; font-size: 17px; opacity: .95; white-space: pre-line; }
.portal-logo { flex: none; width: 88px; height: 88px; border-radius: 999px; object-fit: cover; background: #fffaf1; border: 3px solid var(--portal-ink); }
.portal-logo.initials { display: grid; place-items: center; font-family: var(--serif); font-size: 32px; font-weight: 700; color: var(--portal-accent); }
.portal-prices-note { margin: -8px 0 16px; }

/* Products under their categories: a row of links to jump to each, then a
   heading per category. In the wholesale order table, a heading row. */
.category-jump { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 22px; }
.category-jump a {
  padding: 6px 14px; border: 2px solid var(--line); border-radius: 999px; background: var(--panel);
  font-weight: 600; font-size: 14.5px; color: var(--heading); text-decoration: none;
}
.category-jump a:hover { border-color: var(--accent); color: var(--accent); }
.category-group { margin: 0 0 30px; scroll-margin-top: 90px; }
.category-title { margin: 0 0 4px; font-size: 26px; }
.category-blurb { margin: 0 0 14px; }
.category-group .shop-grid { margin-top: 12px; }
.order-table tr.category-row th {
  padding-top: 18px; text-align: left; font-size: 17px; color: var(--heading);
  border-bottom: 2px solid var(--line);
}
.order-table tbody:first-of-type tr.category-row th { padding-top: 6px; }

/* The event venue: its facts, and asking for a date. */
.venue-facts { display: flex; flex-wrap: wrap; gap: 10px 14px; list-style: none; margin: 18px 0 0; padding: 0; }
.venue-facts li { padding: 6px 14px; border: 2px dashed var(--line); border-radius: 999px; background: var(--panel); font-size: 14.5px; }
.venue-facts strong { color: var(--heading); }
.venue-band { padding-top: 24px; }
.venue-when { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 0 18px; }
.venue-requests { padding-bottom: 20px; }
main input[type="date"], main input[type="time"] {
  display: block; width: 100%; margin-top: 6px; padding: 11px 13px; font: inherit; color: var(--text);
  background: var(--bg); border: 2px solid var(--line); border-radius: var(--radius-sm);
}
main input[type="date"]:focus, main input[type="time"]:focus { outline: none; border-color: var(--accent); box-shadow: 3px 3px 0 var(--accent-tint); }

/* Asking for something we don't carry, and the answers. */
.portal-ask { margin-top: 12px; }
.portal-ask > p.muted { max-width: 70ch; }
.portal-requests { margin-top: 26px; }
.portal-requests > h3 { font-family: var(--serif); font-size: 22px; margin: 0 0 4px; }
.request-item { margin: 0 0 12px; font-family: var(--serif); font-size: 19px; color: var(--heading); white-space: pre-line; overflow-wrap: anywhere; }

/* The shop: a card per item, then how it reaches them. */
.shop-band { padding-top: 24px; }
.shop-bulk { margin-top: 10px; }
.shop-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 22px; }
.shop-item { display: flex; flex-direction: column; gap: 8px; padding: 22px; }
.shop-item h3 { margin: 0; font-family: var(--serif); font-size: 22px; }
.shop-item h3 label { color: inherit; font: inherit; margin: 0; }
.shop-item p { margin: 0; }
.shop-item-foot { display: flex; align-items: center; gap: 10px; margin-top: auto; padding-top: 6px; }
main label.shop-qty { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 8px 0 0; padding-top: 12px; border-top: 2px dotted var(--line); }
main label.shop-qty input { width: 96px; margin: 0; padding: 8px 10px; text-align: center; font-weight: 700; }
.shop-item .pay { align-self: auto; }
.shop-details { margin-top: 30px; }
.shop-ways { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; margin: 8px 0 6px; }
main label.shop-way { display: flex; align-items: flex-start; gap: 12px; margin: 0; padding: 14px 16px; border: 2px solid var(--line); border-radius: var(--radius-sm); background: var(--bg); cursor: pointer; color: var(--text); }
main label.shop-way:has(input:checked) { border-color: var(--accent); box-shadow: 3px 3px 0 var(--accent); }
.shop-way input { margin-top: 4px; accent-color: var(--accent); }
.shop-way span { display: flex; flex-direction: column; gap: 2px; }
.shop-way strong { color: var(--heading); font-size: 16px; }
.shop-signin { display: flex; align-items: center; justify-content: space-between; gap: 18px; flex-wrap: wrap; margin-top: 26px; }
.shop-signin p { margin: 0; }
.shop-orders { padding-bottom: 20px; }

/* ---------------------------------------------------------------------------
 * Narrower screens
 * ------------------------------------------------------------------------ */
@media (max-width: 1080px) {
  .nav { display: none; }
  .menu { display: block; margin-left: auto; position: relative; }
  .menu summary { list-style: none; width: 44px; height: 44px; border-radius: var(--radius-sm); border: 2px solid var(--ink-line); box-shadow: 3px 3px 0 var(--ink-shadow); display: grid; place-items: center; color: var(--heading); background: var(--panel); cursor: pointer; font-size: 18px; }
  .menu summary::-webkit-details-marker { display: none; }
  .menu nav { top: 54px; min-width: 220px; }
}

@media (max-width: 860px) {
  .hero { padding: 48px 0 84px; }
  .hero .hero-grid { grid-template-columns: minmax(0, 1fr); gap: 40px; }
  .hero-art { width: min(80%, 360px); }
  .stamp { left: -30px; width: 112px; height: 112px; }
}

@media (max-width: 760px) {
  .wrap { padding: 0 18px; }
  .page-head { padding: 44px 18px 4px; }
  .topbar .call { display: none; }
  .portal-brand { flex-direction: column; align-items: flex-start; padding: 20px; }
  .portal-logo { width: 68px; height: 68px; }
  .site-head .wrap { gap: 12px; min-height: 66px; }
  .brand { font-size: 18px; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .brand img { width: 40px; height: 40px; }
  .brand .brand-name small { display: none; }
  .who .btn.gtaw span.long, .who .chip span.long { display: none; }
  .who .dash { display: none; }
  .acct nav { width: min(260px, calc(100vw - 36px)); min-width: 0; }
  .hero .hero-copy > p { font-size: 17px; }
  .band { padding: 56px 0; }
  .split, .cards-2, .cards-3, .facts { grid-template-columns: minmax(0, 1fr); }
  .split.flip > :first-child { order: 0; }
  .photo, .split.flip .photo { transform: none; }
  .head-row { flex-direction: column; align-items: start; }
  .head-row .season-badge { align-self: start; }
  .event { grid-template-columns: 70px 1fr; gap: 16px; }
  .date b { font-size: 28px; }
  .cta { flex-direction: column; align-items: start; padding: 30px 26px; border-width: 9px; }
  .signoff { flex-direction: column; align-items: start; }
  footer .cols { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  footer .cols > :first-child { grid-column: 1 / -1; }
  .form-layout, .row2 { grid-template-columns: minmax(0, 1fr); }
  .aside { position: static; }
  .answers { grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .answers dd { margin-bottom: 10px; }
  .timeline li { font-size: 11.5px; }
  .code-box { font-size: 16px; }
  .stat b { font-size: 32px; }
}
` + MAIL_STYLES + MARKDOWN_STYLES + `
/* Mail on the website: the dashboard's panes, in the site's own buttons and fields. */
.mail-wrap { max-width: 1440px; margin: 0 auto; padding: 32px 18px 48px; }
.mail-wrap .mail-shell { border: 2px solid var(--ink-line); box-shadow: 6px 6px 0 var(--ink-shadow); }
.mail-wrap .mail { min-height: 64vh; }
.mail .btn.small { padding: 5px 12px; font-size: 13px; }
.mail .btn:not(.ghost):not(.danger) { background: var(--brand-barn); color: #fffaf2; }
.mail .btn.ghost.danger { color: var(--bad-text); }
.mail form.stacked { display: flex; flex-direction: column; gap: 12px; }
.mail form.stacked label { display: flex; flex-direction: column; gap: 4px; font-weight: 600; color: var(--heading); }
.mail form.stacked label .muted { font-weight: 400; }
.mail form.stacked label.inline { flex-direction: row; align-items: center; gap: 8px; font-weight: 400; color: var(--text); }
.mail input[type="search"] { display: block; width: 100%; padding: 9px 12px; font: inherit; color: var(--text); background: var(--bg); border: 2px solid var(--line); border-radius: var(--radius-sm); }
.mail-newfolder input, .mail-manage-folder input { margin-top: 0; padding: 7px 10px; }
.mail h2 { font-family: var(--serif); }

/* Sign-ups and contests: your entries, the ballot and the results, as
   entry tickets and ballot cards on the stall. */
.reg-mine { margin: 0 0 18px; }
.reg-mine h4 { margin: 0 0 10px; color: var(--heading); }
.reg-entry { border: 2px dashed var(--warn-border); background: var(--warn-bg); border-radius: var(--radius-sm); padding: 12px 16px; margin: 0 0 10px; }
.reg-entry.in { border-color: var(--ok-border); background: var(--ok-bg); }
.reg-entry-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.reg-entry .actions { margin-top: 8px; }
.reg-answers { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 14px; margin: 8px 0 0; font-size: 14px; }
.reg-answers dt { color: var(--muted); }
.reg-answers dd { margin: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.reg-answers .reg-photo { max-height: 120px; }
.reg-place { font-weight: 700; color: var(--heading); }
.reg-place.big { font-family: var(--serif); font-size: 22px; color: var(--accent); }
.reg-more { flex-basis: 100%; }
.reg-edit[open] { flex-basis: 100%; }
.reg-edit > summary, .reg-more > summary { list-style: none; display: inline-flex; cursor: pointer; }
.reg-edit > summary::-webkit-details-marker, .reg-more > summary::-webkit-details-marker { display: none; }
.reg-edit[open] > summary, .reg-more[open] > summary { margin-bottom: 4px; }
.reg-more { margin-top: 6px; }
.reg-choices { border: 0; padding: 0; margin: 14px 0 0; min-width: 0; }
.reg-choices legend { padding: 0; font-size: 14px; color: var(--muted); }
main label.reg-tick { display: flex; align-items: center; gap: 8px; margin: 8px 0 0; color: var(--text); font-size: 15px; }
main input[type="file"] { display: block; width: 100%; margin-top: 6px; padding: 9px; font: inherit; color: var(--text); background: var(--bg); border: 2px dashed var(--line); border-radius: var(--radius-sm); }
.reg-ballot { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; margin: 16px 0 0; }
.reg-card { position: relative; display: flex; flex-direction: column; gap: 6px; padding: 16px 18px; border: 2px solid var(--ink-line); border-radius: var(--radius-sm); background: var(--panel); box-shadow: 4px 4px 0 var(--ink-shadow); min-width: 0; }
.reg-card p { margin: 0; overflow-wrap: anywhere; }
.reg-card form { margin-top: auto; padding-top: 6px; }
.reg-card.chosen { border-color: var(--accent); box-shadow: 4px 4px 0 var(--accent); }
.reg-card.place-1 { border-color: var(--accent); }
.reg-headline { font-family: var(--serif); font-size: 22px; font-weight: 700; color: var(--heading); letter-spacing: -.01em; }
.reg-voted { color: var(--accent); font-weight: 700; margin-top: auto !important; }
.reg-photo { display: block; width: 100%; max-height: 220px; object-fit: cover; border-radius: 4px; border: 2px solid var(--ink-line); }
.reg-count { margin-top: 16px; }
.reg-warning { border: 1px solid var(--warn-border); background: var(--warn-bg); border-radius: var(--radius-sm); padding: 10px 14px; }
.reg-bought { margin: 0; padding-left: 20px; font-size: 14px; }
.reg-bought li { margin: 4px 0; }
.reg-bought .inline-form { display: inline; }
.reg-ok { color: var(--ok-text); }
.reg-buy { display: grid; gap: 8px; }
main label.reg-buy-n { display: flex; align-items: center; gap: 10px; margin: 0; }
main .reg-buy-n input { width: 6em; margin: 0; padding: 7px 10px; font: inherit; color: var(--text); background: var(--bg-tint); border: 1px solid var(--line); border-radius: var(--radius-sm); }
.reg-buy .btn { justify-self: start; }
.reg-raised { font-size: 18px; color: var(--heading); }
.reg-count summary { cursor: pointer; color: var(--muted); }
.reg-count ol { margin: 8px 0 0; padding-left: 22px; }
` + FRAME_RULES;
