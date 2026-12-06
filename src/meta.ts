import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Build metadata shown by `/about`.
 *
 * The version is read from package.json at start-up rather than duplicated as a
 * constant, so it can't drift from the actual release.
 */

export const BOT_AUTHOR = "awucard";

function readVersion(): string {
  try {
    // dist/meta.js -> the package.json beside dist/
    const here = dirname(fileURLToPath(import.meta.url));
    const raw = readFileSync(join(here, "..", "package.json"), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as { version?: unknown }).version === "string"
    ) {
      return (parsed as { version: string }).version;
    }
  } catch {
    // Not fatal — /about simply shows an unknown version.
  }
  return "unknown";
}

export const BOT_VERSION = readVersion();
