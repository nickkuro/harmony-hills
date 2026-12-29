/**
 * The editor's own styles, loaded only for somebody editing.
 *
 * Kept out of the site's stylesheet so a visitor never downloads a byte of
 * it, and prefixed `ed-` throughout so none of it can reach a page's own
 * classes. Same template-literal rules: no backticks, no dollar-brace.
 */
export const EDITOR_STYLESHEET = `
.ed-bar { position: sticky; top: 0; z-index: 50; background: #2f3324; color: #fcf0dc; font-size: 14px; box-shadow: 0 2px 10px rgba(0,0,0,.25); }
/* The editor's bars and the site's own header both want the top of the window.
   The bar is above the header (and above its More menu), so the Publish card
   and Page settings that drop out of it are never drawn underneath it. While
   editing or previewing, the bar is what sticks and the header scrolls away;
   on a live page the slim bar scrolls away and the header sticks as visitors
   see it. Either way, only one thing holds the top at a time. */
.ed-bar.editing ~ .site-head, .ed-bar.preview ~ .site-head { position: relative; top: auto; }
.ed-note { margin: 4px 0 10px; font-size: 12.5px; opacity: .8; }
.ed-bar:not(.editing):not(.preview) { position: relative; }
.ed-bar.preview { background: #5a3d0c; }
.ed-fab { position: fixed; right: 16px; bottom: 16px; z-index: 20; margin: 0; }
.ed-fab button { position: relative; width: 40px; height: 40px; border-radius: 999px; border: 1px solid rgba(255,255,255,.25); background: #2f3324; color: #fcf0dc; font-size: 18px; line-height: 1; cursor: pointer; opacity: .55; box-shadow: 0 4px 14px rgba(0,0,0,.25); transition: opacity 120ms ease; }
.ed-fab button:hover, .ed-fab button:focus-visible { opacity: 1; }
.ed-fab-dot { position: absolute; top: 2px; right: 2px; width: 9px; height: 9px; border-radius: 999px; background: #c84e06; }
.ed-wrap { max-width: 1280px; margin: 0 auto; padding: 8px 16px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ed-dot { width: 9px; height: 9px; border-radius: 999px; background: #c84e06; box-shadow: 0 0 0 3px rgba(226,110,40,.25); }
.ed-spacer { flex: 1; }
.ed-title strong { color: #fff; }
.ed-status { color: #d6cfb4; }
.ed-btn { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; border: 1px solid rgba(255,255,255,.25); background: transparent; color: inherit; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; white-space: nowrap; list-style: none; }
.ed-btn:hover { background: rgba(255,255,255,.08); text-decoration: none; }
.ed-btn.primary { background: #c84e06; border-color: #c84e06; color: #fffaf2; }
.ed-btn.danger { border-color: #d46a6a; color: #d46a6a; }
.ed-btn[disabled] { opacity: .5; cursor: not-allowed; }
.ed-inline { display: inline; margin: 0; }
.ed-pop { position: relative; }
.ed-pop > summary::-webkit-details-marker { display: none; }
.ed-pop > .ed-card { position: absolute; right: 0; top: 40px; width: 320px; z-index: 30; }
.ed-settings { max-width: 1280px; margin: 0 auto; padding: 0 16px 8px; }
.ed-settings > summary { cursor: pointer; color: #d6cfb4; font-size: 13px; }
.ed-settings[open] > .ed-card { margin-top: 8px; }

/* Forms inside the editor, dark or light page alike */
.ed-card { background: var(--panel); color: var(--text); border: 1px solid var(--line); border-radius: 12px; padding: 16px; box-shadow: var(--shadow-lift); font-size: 14px; }
.ed-card label { display: block; margin: 0 0 12px; color: var(--muted); font-size: 13px; }
.ed-card input[type="text"], .ed-card input[type="number"], .ed-card textarea, .ed-card select { display: block; width: 100%; margin-top: 5px; padding: 8px 10px; font: inherit; font-size: 14px; color: var(--text); background: var(--bg-tint); border: 1px solid var(--line); border-radius: 8px; }
.ed-card textarea { resize: vertical; }
.ed-card .ed-btn { color: var(--heading); border-color: var(--line); }
.ed-card .ed-btn.primary { color: #fffaf2; border-color: #c84e06; }
.ed-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.ed-check { display: flex !important; align-items: center; gap: 8px; color: var(--text) !important; flex-wrap: wrap; }
.ed-hint { display: block; font-size: 12px; color: var(--muted); margin-top: 4px; }
.ed-group { border: 1px solid var(--line-soft); border-radius: 10px; padding: 10px 12px 4px; margin: 0 0 12px; }
.ed-group > legend { font-size: 12px; font-weight: 700; color: var(--heading); padding: 0 6px; }
.ed-item { border: 1px dashed var(--line); border-radius: 8px; padding: 8px 10px 0; margin: 8px 0; }
.ed-item.new { opacity: .8; }
.ed-item > legend { font-size: 12px; color: var(--muted); padding: 0 4px; }
.ed-thumbs { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 8px; }
.ed-thumb { position: relative; margin: 0 !important; cursor: pointer; }
.ed-thumb input { position: absolute; top: 4px; left: 4px; }
.ed-thumb img { display: block; width: 96px; height: 72px; object-fit: cover; border-radius: 6px; border: 2px solid transparent; }
.ed-thumb input:checked + img { border-color: #c84e06; }
.ed-thumb.none span { display: grid; place-items: center; width: 96px; height: 72px; border-radius: 6px; border: 1px dashed var(--line); padding-left: 18px; }
.ed-upload { margin-top: 10px; }

/* The page being edited */
.ed-block { position: relative; outline: 2px dashed transparent; outline-offset: -2px; transition: outline-color 120ms ease; }
.ed-block:hover, .ed-block:focus-within { outline-color: rgba(226,110,40,.7); }
.ed-block.is-hidden > :not(.ed-tools):not(.ed-panel) { opacity: .35; }
.ed-tools { position: absolute; top: 8px; right: 8px; z-index: 5; display: flex; gap: 4px; align-items: center; background: #2f3324; color: #fcf0dc; border-radius: 999px; padding: 4px 6px 4px 12px; box-shadow: 0 4px 14px rgba(0,0,0,.25); font-size: 12px; opacity: 0; transition: opacity 120ms ease; }
.ed-block:hover > .ed-tools, .ed-block:focus-within > .ed-tools { opacity: 1; }
.ed-tools .ed-type { font-weight: 700; margin-right: 6px; }
.ed-tools button { font: inherit; font-size: 12px; background: transparent; color: inherit; border: 1px solid rgba(255,255,255,.2); border-radius: 999px; padding: 3px 9px; cursor: pointer; }
.ed-tools button:hover { background: rgba(255,255,255,.1); }
.ed-tools button.danger { border-color: #d46a6a; color: #f0a0a0; }
.ed-tools button[disabled] { opacity: .35; cursor: not-allowed; }
.ed-panel { max-width: 900px; margin: 0 auto 16px; padding: 0 16px; }
.ed-panel > summary { cursor: pointer; display: inline-block; font-size: 13px; font-weight: 700; color: var(--link); padding: 6px 0; }
.ed-add { max-width: 900px; margin: 0 auto; padding: 4px 16px; text-align: center; }
.ed-add > summary { cursor: pointer; list-style: none; display: inline-block; font-size: 12px; font-weight: 700; color: var(--muted); border: 1px dashed var(--line); border-radius: 999px; padding: 4px 14px; margin: 6px 0; }
.ed-add > summary::-webkit-details-marker { display: none; }
.ed-add > summary:hover { color: var(--heading); border-color: #c84e06; }
.ed-add .ed-card { text-align: left; }
.ed-types { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
.ed-type-card { text-align: left; font: inherit; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg-tint); color: var(--text); cursor: pointer; }
.ed-type-card:hover { border-color: #c84e06; }
.ed-type-card strong { display: block; color: var(--heading); font-size: 14px; }
.ed-type-card span { display: block; font-size: 12px; color: var(--muted); margin-top: 2px; }
[data-edit] { outline: 1px dashed transparent; outline-offset: 3px; border-radius: 3px; cursor: text; min-width: 1ch; }
[data-edit]:empty::before { content: "Click to type…"; opacity: .45; }
.ed-block:hover [data-edit] { outline-color: rgba(226,110,40,.45); }
[data-edit]:focus { outline: 2px solid #c84e06; }

/* Adjusting a photo in its frame */
.ed-frameable { position: relative; }
.ed-frame-btn { position: absolute; top: 10px; left: 10px; z-index: 3; font: inherit; font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 999px; border: 1px solid rgba(255,255,255,.3); background: rgba(47,51,36,.88); color: #fcf0dc; cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,.25); }
.ed-frame-btn:hover, .ed-frame-btn:focus-visible { background: #2f3324; }
.hero-art > .ed-frame-btn { top: 16px; left: 16px; }
.ed-framer { position: absolute; inset: 0; z-index: 4; cursor: grab; touch-action: none; outline: 3px solid #c84e06; outline-offset: -3px; }
.ed-framer:focus-visible { outline-width: 4px; }
.ed-framer.dragging { cursor: grabbing; }
.ed-framer-hint { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(0,0,0,.6); color: #fff; padding: 6px 14px; border-radius: 999px; font-size: 13px; font-weight: 600; pointer-events: none; white-space: nowrap; }
/* Floats at the foot of the screen, so the whole photo stays in view while it's moved. */
.ed-framer-bar { position: fixed; left: 50%; bottom: 16px; transform: translateX(-50%); z-index: 30; width: min(560px, calc(100vw - 32px)); display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: center; justify-content: flex-end; padding: 10px 12px; border-radius: 14px; background: #2f3324; color: #fcf0dc; font-size: 13px; cursor: default; box-shadow: 0 8px 28px rgba(0,0,0,.35); }
.ed-framer-bar label { display: flex; align-items: center; gap: 8px; margin: 0 auto 0 0; flex: 1 1 160px; color: #fcf0dc; font-weight: 600; }
.ed-framing-on .ed-fab { display: none; }
.ed-framing-on .ed-toast { bottom: 96px; }
.ed-framer-bar input[type="range"] { flex: 1; min-width: 80px; accent-color: #c84e06; }
.ed-frame-fields { margin: 4px 0 8px; }
.ed-frame-fields > summary { cursor: pointer; font-size: 12px; font-weight: 700; color: var(--link); }
.ed-frame-fields input[type="range"] { display: block; width: 100%; margin-top: 4px; accent-color: #c84e06; }

/* Pages, history and photos */
.ed-admin h2 { margin-top: 36px; }
.ed-table { display: grid; gap: 8px; margin: 18px 0; }
.ed-tr { display: grid; grid-template-columns: 1fr auto auto; gap: 16px; align-items: center; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 12px 16px; }
.ed-actions { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.ed-admin .ed-btn { color: var(--heading); border-color: var(--line); }
.ed-admin .ed-btn.primary { color: #fffaf2; border-color: #c84e06; }
.ed-admin .ed-btn.danger { color: #c05050; border-color: #d46a6a; }
.ed-new { max-width: 640px; }
.ed-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; margin-top: 20px; }
.ed-photo { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 10px; display: grid; gap: 8px; }
.ed-photo img { width: 100%; aspect-ratio: 4/3; object-fit: cover; border-radius: 8px; }
.ed-photo form { display: flex; gap: 6px; }
.ed-photo input[type="text"] { flex: 1; min-width: 0; padding: 6px 8px; font: inherit; font-size: 13px; color: var(--text); background: var(--bg-tint); border: 1px solid var(--line); border-radius: 8px; }
.ed-toast { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); z-index: 40; background: #2f3324; color: #fcf0dc; padding: 8px 16px; border-radius: 999px; font-size: 13px; box-shadow: 0 6px 20px rgba(0,0,0,.3); }
.ed-toast.bad { background: #7a2020; }

@media (max-width: 760px) {
  .ed-tools { opacity: 1; position: static; margin: 8px; flex-wrap: wrap; border-radius: 12px; }
  .ed-tr { grid-template-columns: 1fr; }
  .ed-pop > .ed-card { position: fixed; left: 16px; right: 16px; top: 56px; width: auto; }
}
.ed-position { margin: 0 0 18px; }
.ed-position-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.ed-position-head h2 { margin: 0; font-size: 20px; }
.ed-position-photo { margin-top: 14px; border-top: 1px solid var(--line); padding-top: 10px; }
.ed-position-photo summary { cursor: pointer; color: var(--muted); margin-bottom: 8px; }
.ed-upload { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px 12px; margin-top: 12px; }
.ed-upload label { margin: 0; }
.ed-upload input[type="text"] { width: 18em; max-width: 100%; }
`;
