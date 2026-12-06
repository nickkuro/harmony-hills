import type { Context, Hono } from "hono";
import { getConnInfo } from "@hono/node-server/conninfo";
import { visitPayLink, publicTitle } from "../ops/payLinks.js";
import { formatMoney } from "../treasury.js";
import type { PayLink } from "../db/payLinkStore.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * `/pay/<name>`: the address put on a poster or posted in-game. Opened, it
 * makes a fresh Fleeca link for the pay link's amount and sends the visitor
 * straight to the bank. No sign-in: the bank's page is where they pay.
 *
 * Anything short of that is a page in the site's own look rather than an
 * error, since whoever followed it was only trying to pay.
 */

/**
 * Link previews, which fetch whatever is pasted into a chat. Each would
 * otherwise make a payment link nobody will ever use, from the bank's ten a
 * minute.
 */
const PREVIEW_AGENTS = /bot\b|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp\/|vkshare/i;

/**
 * Who is asking, for the rate limit. Behind the reverse proxy every request
 * comes from it, so the proxy's own record of the visitor is used then: the
 * last address in X-Forwarded-For, which the proxy adds itself and a visitor
 * can't put there.
 */
function visitorAddress(c: Context): string {
  let socket = "";
  try {
    socket = getConnInfo(c).remote.address ?? "";
  } catch {
    // Not served by Node (a test calling app.fetch): nothing to go on.
  }
  const local =
    socket === "" ||
    /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::ffff:(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.|f[cd])/i.test(
      socket,
    );
  if (local) {
    const forwarded = c.req.header("x-forwarded-for")?.split(",").map((part) => part.trim()).filter(Boolean);
    if (forwarded && forwarded.length > 0) return forwarded[forwarded.length - 1]!;
  }
  return socket || "unknown";
}

export function registerPayLinks(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const guildId = deps.web.guildId;

  const say = (c: Context, status: number, title: string, link: PayLink | null, lines: unknown) => {
    c.status(status as never);
    c.header("Cache-Control", "no-store");
    return kit.frame(
      c,
      { title, path: "/", noindex: true },
      <section class="wrap page-head">
        <h1>{title}</h1>
        {link ? (
          <p class="muted">
            {publicTitle(link)} · {formatMoney(link.amount)}
          </p>
        ) : null}
        {lines}
        <p>
          <a href="/">Back to the front page</a>
        </p>
      </section>,
    );
  };

  app.get("/pay/:name", async (c) => {
    const name = c.req.param("name");

    // A preview, or a HEAD: nothing to pay, so no link is made for it.
    if (c.req.method === "HEAD" || PREVIEW_AGENTS.test(c.req.header("user-agent") ?? "")) {
      return say(c, 200, "Pay online", null, <p>Open this link in your browser to pay.</p>);
    }

    const outcome = await visitPayLink(guildId, name, visitorAddress(c));
    switch (outcome.kind) {
      case "redirect":
        c.header("Cache-Control", "no-store");
        c.header("Referrer-Policy", "no-referrer");
        return c.redirect(outcome.url, 302);
      case "missing":
        return say(
          c,
          404,
          "No payment here",
          null,
          <p>We don't have a payment link by that name. Check the address, or ask a member of staff for the right one.</p>,
        );
      case "off":
        return say(
          c,
          200,
          "Not taking payments",
          outcome.link,
          <p>This payment link isn't taking payments at the moment. Ask a member of staff if you were expecting to pay.</p>,
        );
      case "unavailable":
        return say(
          c,
          503,
          "Not taking payments",
          outcome.link,
          <p>Paying online isn't set up just yet. Any member of staff can take your payment in person.</p>,
        );
      case "slow-down":
        c.header("Retry-After", "60");
        return say(
          c,
          429,
          "One moment",
          outcome.link,
          <p>You've opened this a few times in a row. Give it a minute, then open the link again.</p>,
        );
      case "busy":
        c.header("Retry-After", "60");
        return say(
          c,
          503,
          "One moment",
          outcome.link,
          <p>The bank is busy just now. Give it a minute, then open the link again.</p>,
        );
      case "failed":
        return say(
          c,
          503,
          "The bank couldn't be reached",
          outcome.link,
          <p>We couldn't get a payment page from the bank just now. Try again in a moment.</p>,
        );
    }
  });
}
