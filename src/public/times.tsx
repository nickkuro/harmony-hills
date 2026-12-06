import type { Hono } from "hono";
import type { FC } from "hono/jsx";
import { formatMoment } from "../dates.js";
import * as timePreferences from "../db/timePreferenceStore.js";
import { field, setFlash } from "../web/forms.js";
import { checkPublicCsrf, readVisitor, safeNext, type Visitor } from "./session.js";
import type { SiteDeps } from "./site.js";

/**
 * Times on the website, read the way the dashboard reads them: in UTC, the
 * server's time, with the reader's own after it in (( )), in 12 or 24 hours.
 *
 * The choice is the same one the dashboard keeps, by character, so somebody
 * who picked 24 hours there sees 24 hours here as the same character.
 */

/** A moment on a page, in UTC; the site's script redraws it the reader's way. */
export const At: FC<{ ms: number }> = ({ ms }) => (
  <time datetime={new Date(ms).toISOString()}>{formatMoment(ms)} UTC</time>
);

/**
 * Whose choice applies to a visitor: the character they're acting as, or
 * their Discord account before they've picked one. Nobody, before either,
 * and they read times as most would.
 */
export function visitorTimeOwner(visitor: Visitor): string | null {
  const userId = visitor.link?.userId ?? null;
  if (!visitor.character && !userId) return null;
  return timePreferences.timeOwner({ characterId: visitor.character?.id ?? null, userId: userId ?? "" });
}

/** The Times part of the account menu: 12 or 24 hours, and their own time in (( )). */
export function registerTimes(app: Hono<any>, deps: SiteDeps): void {
  const { web } = deps;

  app.post("/site/times", async (c) => {
    const body = await c.req.parseBody();
    const next = safeNext(field(body, "next"));
    const visitor = readVisitor(c, web);
    const owner = visitor ? visitorTimeOwner(visitor) : null;
    if (!visitor || !owner) return c.redirect(next);

    const problem = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (problem) {
      setFlash(c, web, { tone: "bad", lines: [problem] });
      return c.redirect(next);
    }

    const now = timePreferences.getTimePreference(web.guildId, owner);
    const hours = field(body, "hours");
    const local = field(body, "local");
    timePreferences.setTimePreference(web.guildId, owner, {
      hours: hours === "12" ? 12 : hours === "24" ? 24 : now.hours,
      showLocal: local === "on" ? true : local === "off" ? false : now.showLocal,
    });
    return c.redirect(next);
  });
}
