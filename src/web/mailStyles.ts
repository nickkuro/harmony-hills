/**
 * Mail's three panes, for the dashboard and the website alike: both name their
 * colours the same way, so one set of rules draws both in their own colours.
 * Where the website has no --danger, it takes its own --bad-text.
 */
export const MAIL_STYLES = `
/* Mail: a bar across the top with search, then folders, the list and the open
   message side by side. One pane at a time on a phone. */
.mail-shell { background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; box-shadow: var(--shadow); }
.mail-ico { flex: none; width: 16px; height: 16px; vertical-align: middle; }
.mail-top { display: flex; align-items: center; gap: 16px; padding: 12px 16px; background: color-mix(in srgb, var(--accent) 14%, var(--panel)); border-bottom: 1px solid var(--line); }
.mail-brand { display: inline-flex; align-items: center; gap: 9px; min-width: 200px; color: var(--heading); font-weight: 700; font-size: 19px; }
.mail-brand .mail-ico { width: 22px; height: 22px; color: var(--accent); }
.mail-search { position: relative; flex: 1 1 auto; max-width: 640px; display: flex; align-items: center; margin: 0; }
.mail-search > .mail-ico { position: absolute; left: 12px; color: var(--muted); pointer-events: none; }
.mail-top .mail-search input[type="search"] { display: block; width: 100%; margin: 0; padding: 9px 14px 9px 36px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); color: var(--text); font: inherit; font-size: 14px; }
.mail-top .mail-search input[type="search"]:focus { outline: none; border-color: var(--accent); }
.mail-top-end { margin-left: auto; display: inline-flex; align-items: center; gap: 10px; }
.mail-avatar.small { width: 34px; height: 34px; font-size: 12.5px; }
.mail-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; border-bottom: 1px solid var(--line); }
.mail-new { display: inline-flex; align-items: center; gap: 8px; }
.mail-total { color: var(--muted); font-size: 13px; text-align: right; }
.mail-icon-btn { display: inline-grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--panel); color: var(--text); cursor: pointer; }
.mail-icon-btn:hover { border-color: var(--accent); color: var(--accent); text-decoration: none; }
.mail-icon-btn.danger:hover { border-color: var(--danger, var(--bad-text)); color: var(--danger, var(--bad-text)); }

.mail { display: grid; grid-template-columns: 250px minmax(320px, 440px) minmax(0, 1fr); min-height: calc(100vh - 340px); }
.mail-folders, .mail-list, .mail-pane { min-width: 0; max-height: calc(100vh - 300px); overflow-y: auto; }

/* The sidebar: who you are, your mailbox, and the team inboxes you open. */
.mail-folders { display: flex; flex-direction: column; gap: 2px; padding: 14px 10px; background: var(--bg-tint); border-right: 1px solid var(--line); }
.mail-me { display: flex; flex-direction: column; gap: 1px; margin: 0 4px 6px; padding-bottom: 12px; border-bottom: 1px solid var(--line-soft); }
.mail-me b { color: var(--heading); font-size: 15px; }
.mail-me span { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
.mail-settings { display: inline-flex; align-items: center; gap: 7px; margin-top: 10px; padding: 7px 10px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--panel); color: var(--text); font-size: 13px; }
.mail-settings:hover { border-color: var(--accent); text-decoration: none; }
.mail-section { margin: 12px 6px 4px; color: var(--muted); font-size: 11.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
.mail-box { margin-bottom: 6px; }
.mail-box-name { display: flex; align-items: center; gap: 8px; margin: 6px 6px 2px; color: var(--heading); font-size: 13.5px; font-weight: 600; }
.mail-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); }
.mail-box.team:not(.current) .mail-dot { opacity: 0.45; }
.mail-folder-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; }
.mail-folder-list a { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: var(--radius-sm); color: var(--text); font-size: 14px; }
.mail-folder-list a .mail-ico { color: var(--muted); }
.mail-folder-list a:hover { background: var(--panel); text-decoration: none; }
.mail-folder-list a[aria-current="page"] { background: color-mix(in srgb, var(--accent) 14%, var(--panel)); color: var(--heading); font-weight: 600; box-shadow: inset 3px 0 0 var(--accent); }
.mail-folder-list a[aria-current="page"] .mail-ico { color: var(--accent); }
.mail-folder-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mail-folder-list li.nested { margin-left: 17px; padding-left: 6px; border-left: 1px solid var(--line); }
.mail-folder-list li.nested a { padding: 5px 10px; font-size: 13.5px; }
.mail-count { flex: none; min-width: 20px; padding: 1px 7px; border-radius: 999px; background: var(--accent); color: #fffaf2; font-size: 11.5px; font-weight: 700; text-align: center; }
.mail-newfolder summary { display: flex; align-items: center; gap: 8px; padding: 5px 10px; color: var(--muted); font-size: 13px; cursor: pointer; list-style: none; }
.mail-newfolder summary::-webkit-details-marker { display: none; }
.mail-manage-folder summary { cursor: pointer; color: var(--muted); font-size: 13px; padding: 6px 14px; }
.mail-newfolder form, .mail-manage-folder form { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 6px 10px; }
.mail-newfolder input, .mail-manage-folder input { flex: 1; min-width: 0; }
.mail-foot { margin: auto 0 0; display: flex; flex-direction: column; gap: 6px; padding: 10px 10px 0; border-top: 1px solid var(--line-soft); font-size: 13px; }

/* The list: its title and count, the two views, then the rows by date. */
.mail-list { display: flex; flex-direction: column; border-right: 1px solid var(--line); }
.mail-list-head { position: sticky; top: 0; z-index: 2; display: flex; flex-direction: column; gap: 10px; padding: 14px 14px 10px; background: var(--panel); border-bottom: 1px solid var(--line-soft); }
.mail-list-title { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.mail-list-head h2 { margin: 0; font-size: 19px; }
.mail-list-count { margin: 2px 0 0; color: var(--muted); font-size: 12.5px; }
.mail-tabs { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
.mail-views { display: inline-flex; padding: 3px; background: var(--bg-tint); border: 1px solid var(--line); border-radius: var(--radius-sm); }
.mail-views a { padding: 5px 11px; border-radius: calc(var(--radius-sm) - 2px); color: var(--muted); font-size: 13px; }
.mail-views a:hover { color: var(--heading); text-decoration: none; }
.mail-views a[aria-current="page"] { background: var(--panel); color: var(--heading); font-weight: 600; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1); }
.mail-filter { display: inline-flex; gap: 12px; font-size: 13px; }
.mail-filter a { color: var(--muted); padding-bottom: 2px; }
.mail-filter a[aria-current="page"] { color: var(--heading); font-weight: 600; border-bottom: 2px solid var(--accent); text-decoration: none; }
.mail-list-form { display: flex; flex-direction: column; flex: 1 1 auto; }
.mail-bulk { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; align-items: center; padding: 7px 14px; border-bottom: 1px solid var(--line-soft); }
.mail-select-all { display: inline-flex; align-items: center; gap: 8px; color: var(--muted); font-size: 12.5px; cursor: pointer; }
.mail-bulk-actions { display: inline-flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.mail-move { display: inline-flex; gap: 6px; align-items: center; }
.mail-move select { width: auto; padding: 4px 8px; font-size: 12.5px; }
.mail-empty-bin { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; padding: 8px 14px; border-bottom: 1px solid var(--line-soft); }
.mail-scroll { flex: 1 1 auto; }
.mail-bucket > summary { display: flex; align-items: center; gap: 6px; padding: 7px 14px; background: var(--bg-tint); border-bottom: 1px solid var(--line-soft); color: var(--muted); font-size: 12.5px; font-weight: 700; cursor: pointer; list-style: none; }
.mail-bucket > summary::-webkit-details-marker { display: none; }
.mail-bucket > summary .mail-ico { transition: transform 120ms ease; }
.mail-bucket:not([open]) > summary .mail-ico { transform: rotate(-90deg); }
.mail-bucket-n { margin-left: auto; font-weight: 600; }
.mail-rows { list-style: none; margin: 0; padding: 0; }
.mail-row { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 10px; padding: 11px 14px 11px 12px; border-bottom: 1px solid var(--line-soft); border-left: 3px solid transparent; }
.mail-row input { margin-top: 4px; }
.mail-row > a { display: flex; flex-direction: column; gap: 3px; min-width: 0; color: var(--text); }
.mail-row > a:hover { text-decoration: none; }
.mail-row:hover { background: var(--bg-tint); }
.mail-row.unread { border-left-color: var(--accent); }
.mail-row.unread .mail-from, .mail-row.unread .mail-subject-text { color: var(--heading); font-weight: 700; }
.mail-row.selected { background: color-mix(in srgb, var(--accent) 14%, var(--panel)); box-shadow: inset 0 0 0 1px var(--line); }
.mail-row-top { display: flex; justify-content: space-between; gap: 8px; }
.mail-from { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--heading); font-weight: 600; }
.mail-when { flex: none; color: var(--muted); font-size: 12px; }
.mail-row-subject { display: flex; gap: 6px; align-items: center; min-width: 0; font-size: 14px; }
.mail-subject-text { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.mail-thread-n { flex: none; padding: 0 8px; border: 1px solid var(--line); border-radius: 999px; color: var(--muted); font-size: 11.5px; font-weight: 600; line-height: 1.7; }
.mail-row-preview { color: var(--muted); font-size: 12.5px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.mail-high { color: var(--danger, var(--bad-text)); font-weight: 800; }
.mail-flag { color: var(--danger, var(--bad-text)); }
.mail-nothing { display: grid; place-items: center; gap: 10px; margin: 0; padding: 52px 16px; color: var(--muted); text-align: center; }
.mail-nothing p { margin: 0; }
.mail-nothing-ico { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 50%; background: var(--bg-tint); color: var(--muted); }
.mail-pages { position: sticky; bottom: 0; display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: auto; padding: 9px 14px; background: var(--panel); border-top: 1px solid var(--line-soft); }
.mail-page-links { display: inline-flex; border: 1px solid var(--line); border-radius: var(--radius-sm); overflow: hidden; }
.mail-page-links > * { min-width: 32px; padding: 5px 8px; border-left: 1px solid var(--line); color: var(--text); font-size: 13px; text-align: center; }
.mail-page-links > :first-child { border-left: 0; }
.mail-page-links a:hover { background: var(--bg-tint); text-decoration: none; }
.mail-page-links a[aria-current="page"] { background: var(--accent); color: #fffaf2; font-weight: 700; }
.mail-page-links .off, .mail-page-links .gap { color: var(--muted); }

.mail-pane { padding: 18px 26px 26px; }
.mail-back { display: none; margin: 0 0 10px; font-size: 13px; }
.mail-toolbar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding-bottom: 12px; border-bottom: 1px solid var(--line-soft); }
.mail-toolbar form { margin: 0; }
.mail-subject { margin: 16px 0 12px; font-size: 22px; display: flex; gap: 8px; align-items: baseline; }
.mail-head { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 12px; align-items: start; padding-bottom: 14px; border-bottom: 1px solid var(--line-soft); }
.mail-avatar { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--accent); color: var(--bg); font-weight: 700; font-size: 14px; }
.mail-sender, .mail-people { margin: 0; font-size: 13.5px; overflow-wrap: anywhere; }
.mail-sender b { color: var(--heading); font-size: 15px; }
.mail-people { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin-top: 4px; color: var(--text); }
.mail-person { padding: 1px 9px; border: 1px solid var(--line); border-radius: 999px; background: var(--bg-tint); font-size: 12.5px; }
.mail-sender .muted { font-size: 12.5px; }
.mail h2::before, .mail-shell h2::before { content: none; display: none; }
.mail-body { padding-top: 16px; line-height: 1.65; overflow-wrap: anywhere; }
.mail-body p { margin: 0 0 10px; }
.mail-body blockquote { margin: 0 0 10px; padding: 2px 0 2px 12px; border-left: 3px solid var(--line); color: var(--muted); }
.mail-thread { margin-top: 14px; border: 1px solid var(--line-soft); border-radius: var(--radius-sm); background: var(--bg-tint); }
.mail-thread summary { cursor: pointer; padding: 8px 12px; color: var(--muted); font-size: 13px; }
.mail-thread-item { padding: 8px 14px; border-top: 1px solid var(--line-soft); font-size: 13.5px; }
.mail-thread-item p { margin: 0; }
.mail-idle { display: grid; place-items: center; align-content: center; gap: 6px; height: 100%; min-height: 320px; color: var(--muted); text-align: center; }
.mail-idle-ico { display: grid; place-items: center; width: 78px; height: 78px; border-radius: 50%; background: color-mix(in srgb, var(--accent) 14%, var(--panel)); color: var(--accent); }
.mail-idle-ico .mail-ico { width: 32px; height: 32px; }
.mail-idle h3 { margin: 10px 0 0; color: var(--heading); font-size: 19px; }
.mail-idle p { margin: 0; }
.mail-idle a { margin-top: 6px; font-weight: 600; }
.mail-compose h2 { margin: 0 0 4px; }
.mail-compose textarea { min-height: 260px; }
.mail-compose-actions { display: flex; flex-wrap: wrap; gap: 8px; }
/* Who it goes to: a tag per person, and the address book under the box. */
.mail-picker { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 42px; padding: 5px 8px; background: var(--bg); border: 1px solid var(--line); border-radius: var(--radius-sm); cursor: text; font-weight: 400; }
.mail-picker:focus-within { border-color: var(--accent); }
.mail-tags { display: contents; }
.mail-tag { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 3px 4px 3px 10px; border-radius: 999px; background: var(--panel); border: 1px solid var(--line); color: var(--heading); font-size: 13.5px; }
.mail-tag span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mail-tag.typed { border-style: dashed; }
.mail-tag-x { display: inline-grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--muted); font: inherit; font-size: 15px; line-height: 1; cursor: pointer; }
.mail-tag-x:hover { background: var(--bg-tint); color: var(--heading); }
.mail-picker input.mail-entry[type="text"], .mail-picker input.mail-entry[type="text"]:hover, .mail-picker input.mail-entry[type="text"]:focus { flex: 1 1 140px; width: auto; height: auto; min-width: 120px; margin: 0; padding: 4px 2px; border: 0; background: transparent; box-shadow: none; outline: none; font: inherit; color: var(--text); }
.mail-suggest { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 20; margin: 0; padding: 4px; list-style: none; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius-sm); box-shadow: var(--shadow); max-height: 280px; overflow-y: auto; }
.mail-suggest li { display: flex; flex-direction: column; padding: 7px 10px; border-radius: var(--radius-sm); cursor: pointer; }
.mail-suggest li span { color: var(--muted); font-size: 12px; }
.mail-suggest li[aria-selected="true"], .mail-suggest li:hover { background: var(--bg-tint); }
.mail-from-line { margin-top: 0; }
.mail-error { margin: 0 0 12px; padding: 10px 14px; border: 1px solid var(--danger, var(--bad-text)); border-radius: var(--radius-sm); color: var(--danger, var(--bad-text)); }
.mail-none { max-width: 720px; }
.mail-team summary { cursor: pointer; }
.mail-team form { margin-top: 12px; }
.mail h2, .mail-setup h2 { text-transform: none; letter-spacing: normal; color: var(--heading); font-weight: 700; }
.mail-list-head h2 { margin: 0; font-size: 18px; }
.mail .mail-subject { margin: 16px 0 12px; font-size: 22px; }
.mail-compose h2 { margin: 0 0 4px; font-size: 20px; }
.mail .btn.ghost.danger, .mail-setup .btn.ghost.danger { background: var(--panel-2); color: var(--danger, var(--bad-text)); border: 1px solid var(--line); }

@media (max-width: 1200px) {
  .mail { grid-template-columns: 210px minmax(270px, 350px) minmax(0, 1fr); }
  .mail-brand { min-width: 0; }
}
@media (max-width: 900px) {
  .mail-top { flex-wrap: wrap; gap: 10px; }
  .mail-search { order: 3; flex-basis: 100%; max-width: none; }
  .mail { grid-template-columns: minmax(0, 1fr); min-height: 0; }
  .mail-folders, .mail-list, .mail-pane { max-height: none; overflow: visible; }
  .mail-folders { border-right: 0; border-bottom: 1px solid var(--line); }
  .mail-folder-list { flex-direction: row; flex-wrap: wrap; gap: 6px; }
  .mail-folder-list li.nested { margin-left: 0; padding-left: 0; border-left: 0; }
  .mail-folder-list a, .mail-folder-list li.nested a { padding: 5px 10px; border: 1px solid var(--line); border-radius: 999px; font-size: 13px; }
  .mail-folder-list a[aria-current="page"] { box-shadow: none; border-color: var(--accent); }
  .mail-foot { flex-direction: row; flex-wrap: wrap; gap: 14px; }
  .mail-list { border-right: 0; }
  .mail.is-open .mail-folders, .mail.is-open .mail-list { display: none; }
  .mail:not(.is-open) .mail-pane { display: none; }
  .mail-back { display: block; }
  .mail-pane { padding: 14px 16px 20px; }
  .mail-head { grid-template-columns: auto minmax(0, 1fr); }
  .mail-head .mail-when { grid-column: 2; }
  .mail-total { display: none; }
}
`;
