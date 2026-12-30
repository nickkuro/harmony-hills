/**
 * Mail's three panes, for the dashboard and the website alike: both name their
 * colours the same way, so one set of rules draws both in their own colours.
 * Where the website has no --danger, it takes its own --bad-text.
 */
export const MAIL_STYLES = `
/* Mail, Outlook's way: folders, the list, the open message. One pane at a time on a phone. */
.mail { display: grid; grid-template-columns: 230px minmax(300px, 420px) minmax(0, 1fr); min-height: calc(100vh - 250px); background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; box-shadow: var(--shadow); }
.mail-folders, .mail-list, .mail-pane { min-width: 0; max-height: calc(100vh - 230px); overflow-y: auto; }
.mail-folders { display: flex; flex-direction: column; gap: 10px; padding: 14px 12px; background: var(--bg-tint); border-right: 1px solid var(--line); }
.mail-me { display: flex; flex-direction: column; margin: 0 4px; }
.mail-me b { color: var(--heading); }
.mail-me span, .mail-box-address { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
.mail-boxes { display: flex; flex-direction: column; gap: 4px; }
.mail-boxes a { display: flex; flex-direction: column; padding: 7px 10px; border: 1px solid transparent; border-radius: var(--radius-sm); color: var(--text); }
.mail-boxes a:hover { background: var(--panel); text-decoration: none; }
.mail-boxes a[aria-current="page"] { background: var(--panel); border-color: var(--line); }
.mail-box-name { font-weight: 600; color: var(--heading); }
.mail-new { justify-content: center; }
.mail-folder-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.mail-folder-list a { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 10px; border-radius: var(--radius-sm); color: var(--text); font-size: 14px; }
.mail-folder-list a:hover { background: var(--panel); text-decoration: none; }
.mail-folder-list a[aria-current="page"] { background: var(--panel); color: var(--heading); font-weight: 600; box-shadow: inset 3px 0 0 var(--accent); }
.mail-count { color: var(--accent); font-size: 12.5px; }
.mail-newfolder summary, .mail-manage-folder summary { cursor: pointer; color: var(--muted); font-size: 13px; padding: 4px 10px; }
.mail-newfolder form, .mail-manage-folder form { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 6px 10px; }
.mail-newfolder input, .mail-manage-folder input { flex: 1; min-width: 0; }
.mail-foot { margin: auto 0 0; display: flex; flex-direction: column; gap: 6px; padding: 8px 10px 0; border-top: 1px solid var(--line-soft); font-size: 13px; }

.mail-list { display: flex; flex-direction: column; border-right: 1px solid var(--line); }
.mail-list-head { position: sticky; top: 0; z-index: 1; display: flex; flex-direction: column; gap: 8px; padding: 14px 14px 10px; background: var(--panel); border-bottom: 1px solid var(--line-soft); }
.mail-list-head h2 { margin: 0; font-size: 18px; }
.mail-search input { width: 100%; }
.mail-filter { display: flex; gap: 14px; font-size: 13px; }
.mail-filter a { color: var(--muted); padding-bottom: 2px; }
.mail-filter a[aria-current="page"] { color: var(--heading); font-weight: 600; border-bottom: 2px solid var(--accent); text-decoration: none; }
.mail-bulk { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 8px 14px; border-bottom: 1px solid var(--line-soft); }
.mail-move { display: inline-flex; gap: 6px; align-items: center; }
.mail-move select { padding: 3px 8px; font-size: 12.5px; }
.mail-empty-bin { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; padding: 8px 14px; border-bottom: 1px solid var(--line-soft); }
.mail-bucket { margin: 0; padding: 8px 14px 4px; color: var(--muted); font-size: 11.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
.mail-rows { list-style: none; margin: 0; padding: 0; }
.mail-row { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 10px; padding: 10px 14px 10px 12px; border-bottom: 1px solid var(--line-soft); border-left: 3px solid transparent; }
.mail-row input { margin-top: 4px; }
.mail-row > a { display: flex; flex-direction: column; gap: 2px; min-width: 0; color: var(--text); }
.mail-row > a:hover { text-decoration: none; }
.mail-row:hover { background: var(--bg-tint); }
.mail-row.unread { border-left-color: var(--accent); }
.mail-row.unread .mail-from, .mail-row.unread .mail-row-subject { color: var(--heading); font-weight: 700; }
.mail-row.unread .mail-row-subject { color: var(--link); }
.mail-row.selected { background: var(--bg-tint); box-shadow: inset 0 0 0 1px var(--line); }
.mail-row-top { display: flex; justify-content: space-between; gap: 8px; }
.mail-from { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mail-when { flex: none; color: var(--muted); font-size: 12px; }
.mail-row-subject { display: flex; gap: 6px; align-items: baseline; font-size: 14px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.mail-row-subject > span:last-child { overflow: hidden; text-overflow: ellipsis; }
.mail-row-preview { color: var(--muted); font-size: 12.5px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.mail-high { color: var(--danger, var(--bad-text)); font-weight: 800; }
.mail-flag { color: var(--danger, var(--bad-text)); }
.mail-nothing { margin: 0; padding: 40px 16px; color: var(--muted); text-align: center; }

.mail-pane { padding: 18px 26px 26px; }
.mail-back { display: none; margin: 0 0 10px; font-size: 13px; }
.mail-toolbar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding-bottom: 12px; border-bottom: 1px solid var(--line-soft); }
.mail-toolbar form { margin: 0; }
.mail-subject { margin: 16px 0 12px; font-size: 22px; display: flex; gap: 8px; align-items: baseline; }
.mail-head { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 12px; align-items: start; padding-bottom: 14px; border-bottom: 1px solid var(--line-soft); }
.mail-avatar { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--accent); color: var(--bg); font-weight: 700; font-size: 14px; }
.mail-sender, .mail-people { margin: 0; font-size: 13.5px; overflow-wrap: anywhere; }
.mail-sender b { color: var(--heading); font-size: 15px; }
.mail-people { color: var(--text); }
.mail-body { padding-top: 16px; line-height: 1.65; overflow-wrap: anywhere; }
.mail-body p { margin: 0 0 10px; }
.mail-body blockquote { margin: 0 0 10px; padding: 2px 0 2px 12px; border-left: 3px solid var(--line); color: var(--muted); }
.mail-thread { margin-top: 14px; border: 1px solid var(--line-soft); border-radius: var(--radius-sm); background: var(--bg-tint); }
.mail-thread summary { cursor: pointer; padding: 8px 12px; color: var(--muted); font-size: 13px; }
.mail-thread-item { padding: 8px 14px; border-top: 1px solid var(--line-soft); font-size: 13.5px; }
.mail-thread-item p { margin: 0; }
.mail-idle { display: grid; place-items: center; align-content: center; gap: 8px; height: 100%; min-height: 300px; color: var(--muted); }
.mail-idle span { font-size: 46px; opacity: 0.5; }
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
  .mail { grid-template-columns: 200px minmax(260px, 340px) minmax(0, 1fr); }
}
@media (max-width: 900px) {
  .mail { grid-template-columns: minmax(0, 1fr); min-height: 0; }
  .mail-folders, .mail-list, .mail-pane { max-height: none; overflow: visible; }
  .mail-folders { border-right: 0; border-bottom: 1px solid var(--line); }
  .mail-folder-list { flex-direction: row; flex-wrap: wrap; }
  .mail-folder-list a { padding: 5px 10px; border: 1px solid var(--line); border-radius: 999px; font-size: 13px; }
  .mail-folder-list a[aria-current="page"] { box-shadow: none; border-color: var(--accent); }
  .mail-foot { flex-direction: row; flex-wrap: wrap; gap: 14px; }
  .mail-list { border-right: 0; }
  .mail.is-open .mail-folders, .mail.is-open .mail-list { display: none; }
  .mail:not(.is-open) .mail-pane { display: none; }
  .mail-back { display: block; }
  .mail-pane { padding: 14px 16px 20px; }
  .mail-head { grid-template-columns: auto minmax(0, 1fr); }
  .mail-head .mail-when { grid-column: 2; }
}
`;
