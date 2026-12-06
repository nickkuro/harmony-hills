import { createHash } from "node:crypto";
import { SITE_STYLESHEET } from "./styles.js";
import { EDITOR_STYLESHEET } from "./editorStyles.js";
import { EDITOR_SCRIPT } from "./editorScript.js";
import { SITE_SCRIPT } from "./siteScript.js";

/**
 * Where the site's own stylesheet and script, and the editor's files, are
 * served from.
 *
 * Content-hashed into the address, so each can be cached for a year and a
 * change still reaches every browser on its next page view.
 */

const hash = (...parts: string[]) => {
  const digest = createHash("sha256");
  for (const part of parts) digest.update(part);
  return digest.digest("hex").slice(0, 8);
};

export const SITE_CSS_VERSION = hash(SITE_STYLESHEET);
export const SITE_JS = `/assets/site.js?v=${hash(SITE_SCRIPT)}`;

const EDITOR_VERSION = hash(EDITOR_STYLESHEET, EDITOR_SCRIPT);
export const EDITOR_CSS = `/assets/site-editor.css?v=${EDITOR_VERSION}`;
export const EDITOR_JS = `/assets/site-editor.js?v=${EDITOR_VERSION}`;
