/**
 * The markdown toolbar over a text box, and its preview, for the dashboard and
 * the website alike: both name their colours the same way, so one set of rules
 * draws both in their own colours.
 */
export const MARKDOWN_STYLES = `
/* The formatting buttons over a markdown box, and the preview in its place. */
.md-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 6px 0 4px; padding: 4px; background: var(--bg-tint, var(--panel)); border: 1px solid var(--line); border-radius: var(--radius-sm); font-weight: 400; }
.md-btn { min-width: 32px; height: 30px; padding: 0 9px; border: 1px solid transparent; border-radius: calc(var(--radius-sm) - 2px); background: transparent; color: var(--text); font: inherit; font-size: 13.5px; line-height: 1; cursor: pointer; }
.md-btn:hover:not(:disabled) { background: var(--panel); border-color: var(--line); }
.md-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.md-btn:disabled { opacity: .4; cursor: default; }
.md-bold { font-weight: 800; }
.md-italic { font-style: italic; font-family: Georgia, serif; }
.md-underline { text-decoration: underline; }
.md-strike { text-decoration: line-through; }
.md-heading { font-weight: 800; }
.md-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
.md-small { font-size: 11.5px; }
.md-gap { width: 1px; height: 18px; margin: 0 3px; background: var(--line); }
.md-spacer { flex: 1 1 auto; }
.md-preview-toggle { font-weight: 600; }
.md-preview-toggle[aria-pressed="true"] { background: var(--panel); border-color: var(--line); }
.md-preview { padding: 10px 14px; border: 1px dashed var(--line); border-radius: var(--radius-sm); background: var(--panel); color: var(--text); font-weight: 400; overflow-wrap: anywhere; }
.md-preview > :first-child { margin-top: 0; }
.md-preview > :last-child { margin-bottom: 0; }
`;
