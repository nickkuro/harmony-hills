import { MARKDOWN_SCRIPT } from "../web/markdownScript.js";
import { MAIL_SCRIPT } from "../web/mailScript.js";
import { TIME_SCRIPT } from "../web/timeScript.js";

/**
 * The website's script for everybody, as a string. Served from
 * `/assets/site.js`, like the editor's, because the vhost's `default-src
 * 'self'` blocks anything inline.
 *
 * All it does is redraw the times, the same way the dashboard does: in UTC,
 * with the reader's own after it in (( )), in the 12 or 24 hours they chose.
 * With scripting off every time still reads, in UTC.
 */
export const SITE_SCRIPT = `
(function () {
  "use strict";

  ${TIME_SCRIPT}

  ${MAIL_SCRIPT}

  ${MARKDOWN_SCRIPT}

  localiseTimes();
  mailRecipients();
  markdownToolbars();
})();
`.trim();
