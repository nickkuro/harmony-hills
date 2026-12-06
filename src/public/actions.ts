import type { Hono } from "hono";
import * as store from "../db/store.js";
import { setFlash, field } from "../web/forms.js";
import { refreshPublicEvent } from "../publicEvents.js";
import { publicEvents } from "./live.js";
import { checkPublicCsrf, readVisitor, safeNext } from "./session.js";
import type { SiteDeps } from "./site.js";

/**
 * The small things a signed-in visitor can do from a page: say they're
 * coming to an event.
 */
export function registerActions(app: Hono<any>, deps: SiteDeps): void {
  const { web, client } = deps;
  const guildId = web.guildId;

  /*
   * "I'm interested", from the website. The same mark as the Interested
   * button on the Discord post — so the same reminder by DM — which is why it
   * needs a Discord account linked.
   */
  app.post("/whats-on/interest", async (c) => {
    const body = await c.req.parseBody();
    const next = safeNext(field(body, "next"), "/whats-on");
    const visitor = readVisitor(c, web);
    if (!visitor) return c.redirect(`/auth/login?for=site&next=${encodeURIComponent(next)}`);

    const problem = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (problem) {
      setFlash(c, web, { tone: "bad", lines: [problem] });
      return c.redirect(next);
    }
    if (!visitor.link) {
      return c.redirect(`/link-discord?next=${encodeURIComponent(next)}`);
    }

    // Only an event the public can see: the id comes from a form, and a
    // private one shouldn't be reachable by guessing its number.
    const id = Number(field(body, "shift"));
    const shift = publicEvents(guildId, 0).find((event) => event.id === id);
    if (!shift) {
      setFlash(c, web, { tone: "bad", lines: ["That event isn't on the calendar any more."] });
      return c.redirect(next);
    }

    const interested = store.toggleEventInterest(shift.id, visitor.link.userId);
    void refreshPublicEvent(client, shift);
    setFlash(c, web, {
      tone: "ok",
      lines: [
        interested
          ? `You're down as interested in ${shift.title}. We'll send you a reminder on Discord before it starts.`
          : `Taken you off the reminders for ${shift.title}.`,
      ],
    });
    return c.redirect(next);
  });
}
