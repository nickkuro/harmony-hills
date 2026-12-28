// Position words: moved from the site editor once, then edited on the dashboard.
import { S, needBrowser, oldBuild } from "./support/env.mjs";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const dbPath = `${S}/posprofile.db`;
const guildId = "900000000000000001", ownerId = "900000000000000002";

if (process.argv[2] === "old") {
  process.env.DISCORD_TOKEN = "x"; process.env.CLIENT_ID = "111111111111111111";
  const B = await oldBuild();
  const { openDatabase, getDatabase } = await import(`${B}/db/schema.js`);
  openDatabase(dbPath);
  const store = await import(`${B}/db/store.js`);
  store.getConfig(guildId);
  const { ensureSite } = await import(`${B}/public/seed.js`);
  ensureSite(guildId);
  const site = await import(`${B}/db/siteStore.js`);
  const page = site.getSitePage(guildId, "positions/farmhand-worker");
  const blocks = JSON.parse(page.published);
  for (const block of blocks) {
    if (block.type === "intro") block.body = "Get your hands dirty on our farm and nursery.";
    if (block.type === "text") block.body = "Planting, watering and harvesting, most evenings.\n\n**Requirements**\nA driving licence.";
  }
  getDatabase().prepare("UPDATE site_pages SET published = ?, summary = ? WHERE id = ?").run(JSON.stringify(blocks), "Hands-on work on the farm, paid by the shift.", page.id);
  getDatabase().close();
  process.exit(0);
}

for (const f of ["", "-wal", "-shm"]) rmSync(`${dbPath}${f}`, { force: true });
// It opens a database made by an older version, so it needs that version built.
if (!(await oldBuild())) {
  console.log("skip: this checkout's history doesn't reach the older version these tests start from");
  process.exit(0);
}
execFileSync("node", [new URL(import.meta.url).pathname, "old"], { stdio: "inherit" });

const { boot } = await import("./support/boot.mjs");
const port = 5398, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { handle, B } = await boot({ port, dbPath, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const profiles = await import(`${B}/db/positionProfileStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const get = async (path, cookie = "") => { const r = await fetch(base + path, { redirect: "manual", headers: cookie ? { cookie } : {} }); return { status: r.status, location: r.headers.get("location"), body: html(await r.text()) }; };
const staffPost = async (path, fields) => {
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};

// ---- Moved over once ----------------------------------------------------------------------------
await get("/");
const farm = profiles.getProfile(guildId, "Farmhand/Worker");
check(farm?.summary === "Hands-on work on the farm, paid by the shift." && farm.about === "Get your hands dirty on our farm and nursery.", "what somebody wrote on the page came across: the line and the intro", JSON.stringify(farm));
check(farm?.duties === "Planting, watering and harvesting, most evenings." && farm.requirements === "A driving licence.", "and what you'll do and the requirements, split apart");
const vol = profiles.getProfile(guildId, "Volunteer");
check(vol && vol.summary === "" && vol.about === "" && vol.duties === "", "placeholders were left behind", JSON.stringify(vol));

// ---- On the website -------------------------------------------------------------------------------
let page = await get("/positions");
check(page.body.includes("Hands-on work on the farm, paid by the shift.") && !page.body.includes("a line on this role"), "the card shows the dashboard's line");
page = await get("/positions/farmhand-worker");
check(page.body.includes("Get your hands dirty") && page.body.includes("What you'll do") && page.body.includes("Planting, watering") && page.body.includes("Requirements") && page.body.includes("A driving licence"), "the position's page is built from it");
check(page.body.includes("Interested?") && page.body.includes("$11,000"), "with the pay and the way to apply, live");
check(!page.body.includes("Edit on the dashboard"), "visitors see no editing bar");
page = await get("/positions/volunteer");
check(page.status === 200 && !page.body.includes("What you'll do") && !page.body.includes("Placeholder"), "empty sections are left off, and no placeholders show");
page = await get("/positions/farmhand-worker", "sh_session=sess");
check(page.body.includes("Edit on the dashboard") && page.body.includes("/settings/positions#website-farmhand-worker") && !page.body.includes("Edit this page"), "staff get a link to edit it on the dashboard, not in the site editor");

// ---- The site editor points elsewhere ------------------------------------------------------------------
page = await get("/site/edit?page=positions/farmhand-worker", "sh_session=sess");
check(page.status === 302 && page.location === "/settings/positions#website-farmhand-worker", "the site editor sends a position's page to the dashboard", `${page.status} ${page.location}`);
page = await get("/site/pages", "sh_session=sess");
check(!page.body.includes("/positions/farmhand-worker") && page.body.includes("Settings → Positions"), "the editor's page list leaves them out and says where they went");

// ---- Editing on the dashboard ----------------------------------------------------------------------------
page = await get("/settings/positions", "sh_session=sess");
check(page.body.includes('id="website-farmhand-worker"') && page.body.includes('id="website-volunteer"') && page.body.includes("Hands-on work on the farm") && page.body.includes("Volunteering, on the website"), "the Positions page has the words for each paid position and for volunteering");
let res = await staffPost("/settings/positions/website", { position: "Farmhand/Worker", anchor: "website-farmhand-worker", summary: "Real farm work,   paid by the shift.", about: "You'll be part of the crew.", duties: "- Planting\n- Harvesting", requirements: "" });
check(res.location === "/settings/positions#website-farmhand-worker" && /Saved what the website says about \*\*Farmhand\/Worker\*\*/.test(res.flash), "saved, and back to the same form", res.location + res.flash);
const after = profiles.getProfile(guildId, "Farmhand/Worker");
check(after.summary === "Real farm work, paid by the shift." && after.requirements === "" && after.updatedBy === ownerId, "spaces tidied, the requirements cleared");
check(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'position.website'").get().n === 1, "it's in the audit log");
page = await get("/positions/farmhand-worker");
check(page.body.includes("You'll be part of the crew.") && page.body.includes("<li>Planting</li>") && !page.body.includes("Requirements"), "the page changes at once, Markdown and all, with Requirements gone");
res = await staffPost("/settings/positions/website", { position: "Farmhand/Worker", summary: "Real farm work, paid by the shift.", about: "You'll be part of the crew.", duties: "- Planting\n- Harvesting", requirements: "" });
check(/Nothing had changed/.test(res.flash) && db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'position.website'").get().n === 1, "saving it unchanged logs nothing", res.flash);
res = await staffPost("/settings/positions/website", { position: "Farmhand/Worker", summary: "x".repeat(301), about: "", duties: "", requirements: "" });
check(/under 300 characters/.test(res.flash), "a card line that's too long is refused", res.flash);
res = await staffPost("/settings/positions/website", { position: "Founder", summary: "Nope", about: "", duties: "", requirements: "" });
check(/isn't on the website/.test(res.flash), "a position that isn't on the website is refused", res.flash);
res = await staffPost("/settings/positions/website", { position: "Volunteer", anchor: "website-volunteer", summary: "Give a few hours when you can.", about: "", duties: "", requirements: "Be 16 or over." });
page = await get("/positions");
check(page.body.includes("Give a few hours when you can."), "the volunteer card's line is set the same way", res.flash);

// ---- Renaming carries the words ---------------------------------------------------------------------------
res = await staffPost("/settings/positions/edit", { position: "Farmhand/Worker", name: "Farmhand", track: "paid", powers: "", features: "", roles: "" });
check(profiles.getProfile(guildId, "Farmhand")?.summary === "Real farm work, paid by the shift." && !profiles.getProfile(guildId, "Farmhand/Worker"), "renaming a position carries its words", res.flash);
page = await get("/positions/farmhand");
check(page.status === 200 && page.body.includes("You'll be part of the crew."), "and its new page shows them");

// ---- In a browser -----------------------------------------------------------------------------------------
{
  const { chromium } = await needBrowser(fails);
  const browser = await chromium.launch();
  const errors = [];
  const snap = async (path, cookies, name, selector, opts = {}) => {
    const ctx = await browser.newContext(opts.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1400, height: 2400 }, deviceScaleFactor: 2 });
    await ctx.addCookies([...cookies.map(([n, v]) => ({ name: n, value: v, url: origin })), { name: "sh_theme", value: opts.theme ?? "dark", url: origin }]);
    const tab = await ctx.newPage();
    tab.on("pageerror", (e) => errors.push(e.message));
    await tab.goto(origin + path);
    if (opts.check) await opts.check(tab);
    if (opts.mobile) check(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${name}: no sideways scroll on a phone`);
    if (selector && !opts.mobile) await tab.locator(selector).first().screenshot({ path: `${S}/${name}.png` });
    else await tab.screenshot({ path: `${S}/${name}.png`, fullPage: !opts.viewportOnly });
    await ctx.close();
  };
  await snap("/settings/positions#website-farmhand", [["sh_session", "sess"]], "pos-dashboard", "#position-farmhand", {
    check: async (tab) => check(await tab.locator("#position-farmhand").evaluate((el) => el.open), "a link to a position's words opens its card"),
  });
  await snap("/positions/farmhand", [["sh_session", "sess"]], "pos-page-staff", null, { viewportOnly: true });
  await snap("/positions/farmhand", [], "pos-page-phone", null, { mobile: true });
  await snap("/positions", [], "pos-list-phone", null, { mobile: true });
  check(errors.length === 0, "no script errors", errors.join(" | "));
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
