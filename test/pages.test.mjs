import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
rmSync(`${S}/smoke.db`, { force: true });
const port = 5371, origin = `http://localhost:${port}`;
const { handle, B } = await boot({ port, dbPath: `${S}/smoke.db`, guildId: "900000000000000001", ownerId: "900000000000000002", viewerId: "900000000000000002" });
// A paid event for /registrations/1 and its page: Harmony Hills seeds none.
await (await import("./support/market.mjs")).seedPaidEvent(B, "900000000000000001");
const { chromium } = await needBrowser([]);
const browser = await chromium.launch();
const ctx = await browser.newContext();
await ctx.addCookies([{ name: "sh_session", value: "sess", url: origin }]);
const tab = await ctx.newPage();
const errors = [];
tab.on("pageerror", (e) => errors.push(`${tab.url()}: ${e.message}`));
let bad = 0;
for (const path of ["/dashboard", "/time", "/shifts", "/meetings", "/events", "/personnel", "/records-desk", "/mail", "/applications", "/applications/archived", "/applications/closures", "/positions", "/farm", "/farm/sheet", "/farm/proof", "/registrations", "/registrations/1", "/registrations/1/participants", "/5k", "/employment", "/settings/farm", "/settings/organisation", "/treasury", "/", "/whats-on"]) {
  const r = await tab.goto(origin + path);
  const ok = r.status() < 400;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${path} ${r.status()}`);
}
console.log(errors.length ? `script errors: ${errors.join(" | ")}` : "no script errors");
await browser.close(); await handle.stop?.();
process.exit(bad || errors.length ? 1 : 0);
