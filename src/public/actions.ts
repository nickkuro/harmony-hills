import type { Hono } from "hono";
import * as store from "../db/store.js";
import { setFlash, field } from "../web/forms.js";
import { logAction } from "../audit.js";
import { createPaymentLink, isFleecaConfigured } from "../fleeca.js";
import { forgiveAsk, noteAsked, parseAmount, rateLimit } from "../donationPanel.js";
import { refreshPublicEvent } from "../publicEvents.js";
import { formatMoney } from "../treasury.js";
import { recordDonationLink } from "../db/donationForms.js";
import { donorKeyFor } from "../ops/donationForms.js";
import { publicEvents } from "./live.js";
import { characterName, checkPublicCsrf, readVisitor, safeNext } from "./session.js";
import type { SiteDeps } from "./site.js";

/**
 * The small things a signed-in visitor can do from a page: say they're
 * coming to an event, and give.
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

  /*
   * A payment link, made the moment somebody says how much, and handed
   * straight to the bank's page. Signed in because the link carries a name —
   * the character's — and that's what lets it be matched to a person.
   */
  app.post("/donate/link", async (c) => {
    const body = await c.req.parseBody();
    const next = safeNext(field(body, "next"), "/donate");
    const visitor = readVisitor(c, web);
    if (!visitor) return c.redirect(`/auth/login?for=site&next=${encodeURIComponent(next)}`);

    const problem = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (problem) {
      setFlash(c, web, { tone: "bad", lines: [problem] });
      return c.redirect(next);
    }
    if (!isFleecaConfigured()) {
      setFlash(c, web, { tone: "bad", lines: ["Giving online isn't set up just yet. Any member of staff can make you a link."] });
      return c.redirect(next);
    }

    const amount = parseAmount(field(body, "amount"));
    if (typeof amount === "string") {
      setFlash(c, web, { tone: "bad", lines: [amount.replace(/`/g, "")] });
      return c.redirect(next);
    }

    // The same budget as the Discord panel: the bank allows so many requests a
    // minute across everything, and the donation watcher needs its share.
    const key = `gtaw:${visitor.session.gtawId}`;
    const refused = rateLimit(key);
    if (refused) {
      setFlash(c, web, { tone: "bad", lines: [refused.replace("press it again", "try again")] });
      return c.redirect(next);
    }
    noteAsked(key);

    const config = store.getConfig(guildId);
    const donor = visitor.character ? characterName(visitor.character) : visitor.session.username;
    const result = await createPaymentLink(amount, `Donation to ${config.organisationName} — ${donor}`, true);
    if (!result.ok) {
      forgiveAsk(key);
      console.error("[donations] website link failed", result.error);
      setFlash(c, web, { tone: "bad", lines: ["The bank couldn't be reached just now, so there's no link yet. Try again in a moment."] });
      return c.redirect(next);
    }

    // Who it's for, so the payment counts towards their year once it lands.
    recordDonationLink({
      paymentId: result.data.paymentId,
      guildId,
      donorKey: donorKeyFor({
        characterId: visitor.character?.id,
        userId: visitor.link?.userId,
        gtawId: visitor.session.gtawId,
      })!,
      donorName: donor,
      userId: visitor.link?.userId ?? null,
      amount,
    });

    logAction(client, {
      guildId,
      // Nobody in Discord to name when the account isn't linked, so the bot is.
      actorId: visitor.link?.userId ?? client.user?.id ?? guildId,
      action: "donation.web-link",
      level: "minor",
      summary: `${donor} made a ${formatMoney(amount)} donation link on the website`,
      details: [
        { name: "Amount", value: formatMoney(amount) },
        { name: "GTA:World account", value: `${visitor.session.username} (${visitor.session.gtawId})` },
      ],
    });

    // Only ever the bank's own page: the address came back from Fleeca, not
    // from the form, but it is checked before anybody is sent to it.
    if (!/^https:\/\//i.test(result.data.paymentLink)) {
      setFlash(c, web, { tone: "bad", lines: ["The bank sent back something that isn't a link. Ask a member of staff."] });
      return c.redirect(next);
    }
    return c.redirect(result.data.paymentLink);
  });
}
