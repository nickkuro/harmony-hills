// The produce page's In season section: boxes filled at random from shop categories
// with what's in season now, the seasons set on each shop item, and the old placeholder
// cards swapped for it once.
import { S } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/in-season.db${f}`, { force: true });

const guildId = "930000000000000001", ownerId = "930000000000000002";
const port = 5434, base = `http://localhost:${port}`, origin = base;
const { handle, B } = await boot({ port, dbPath: `${S}/in-season.db`, guildId, ownerId, viewerId: ownerId });
const site = await import(`${B}/db/siteStore.js`);
const shop = await import(`${B}/db/shopStore.js`);
const categories = await import(`${B}/db/categoryStore.js`);
const seasons = await import(`${B}/seasons.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const get = async (path, signedIn = true) => { const r = await fetch(base + path, { redirect: "manual", headers: signedIn ? { cookie: "sh_session=sess" } : {} }); return { status: r.status, body: html(await r.text()) }; };
const post = async (path, fields) => {
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) for (const one of [].concat(v)) body.append(k, one);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location") };
};

// ---- Seasons ---------------------------------------------------------------------------------------
check(seasons.seasonAt(Date.UTC(2026, 11, 31)) === "winter" && seasons.seasonAt(Date.UTC(2026, 3, 1)) === "spring" && seasons.seasonAt(Date.UTC(2026, 6, 1)) === "summer" && seasons.seasonAt(Date.UTC(2026, 9, 1)) === "autumn", "the seasons fall in the months they should");
const now = seasons.seasonAt(Date.now());
const other = seasons.SEASONS.find((one) => one !== now);

// ---- The old produce page, as first seeded, gets the section in place of its placeholder cards ------
await get("/", false);
const produce = site.getSitePage(guildId, "produce");
const blocks = JSON.parse(produce.published);
check(blocks.some((block) => block.type === "season") && !blocks.some((block) => block.type === "cards"), "the produce page starts with the In season section", blocks.map((b) => b.type));
// Put the old cards back, as an older site would have them, and see them swapped once.
const old = blocks.map((block) => block.type === "season" ? { id: block.id, type: "cards", heading: "On the stalls", cards: [{ icon: "sprout", title: "Vegetables", body: "Placeholder — what's in season." }] } : block);
site.updateSitePage(produce.id, site.getSitePage(guildId, "produce").version, { published: JSON.stringify(old) });
await get("/", false);
const swapped = JSON.parse(site.getSitePage(guildId, "produce").published);
check(swapped.find((block) => block.type === "season")?.id === old.find((b) => b.type === "cards").id && !swapped.some((b) => b.type === "cards"), "an older site's untouched placeholder cards become the section, in the same place");
const written = swapped.map((block) => block.type === "season" ? { id: block.id, type: "cards", heading: "On the stalls", cards: [{ icon: "sprout", title: "Veg", body: "Our own words." }] } : block);
site.updateSitePage(produce.id, site.getSitePage(guildId, "produce").version, { published: JSON.stringify(written) });
await get("/", false);
check(JSON.parse(site.getSitePage(guildId, "produce").published).some((b) => b.type === "cards" && b.cards[0].body === "Our own words."), "cards somebody wrote in are left alone");
site.updateSitePage(produce.id, site.getSitePage(guildId, "produce").version, { published: JSON.stringify(swapped) });

// ---- Seasons on shop items, from the dashboard -------------------------------------------------------
for (const name of ["Vegetables", "Fruit", "Farm goods"]) await post("/orders/categories/new", { name, blurb: "", sort_order: "1" });
const cat = (name) => String(categories.findCategoryByName(guildId, name).id);
const item = (name, category, list, extra = {}) => post("/shop-orders/catalogue/new", { name, description: `${name} today`, unit: "crate", price: "100", max_qty: "5", sort_order: "1", categories_sent: "1", categories: [cat(category)], seasons_sent: "1", seasons: list, showcase: ["0", "1"], ...extra });
await item("Pumpkins", "Vegetables", [now]);
await item("Asparagus", "Vegetables", [other]);
await item("Potatoes", "Vegetables", []);
await item("Hidden kale", "Vegetables", [now], { showcase: "0" });
await item("Apples", "Fruit", [now, other]);
for (let i = 0; i < 9; i += 1) await item(`Honey ${i}`, "Farm goods", []);
const byName = (name) => shop.listShopItems(guildId).find((one) => one.name === name);
check(JSON.stringify(byName("Pumpkins").seasons) === JSON.stringify([now]) && byName("Potatoes").seasons.length === 0 && byName("Hidden kale").showcase === false && byName("Pumpkins").showcase === true, "the item form saves the seasons ticked and whether it's shown");
const form = (await get("/shop-orders/catalogue")).body;
check(form.includes('name="seasons"') && form.includes("Show it on the Our produce page"), "the shop's item form has the seasons and the showcase box");
await post(`/shop-orders/catalogue/${byName("Pumpkins").id}`, { name: "Pumpkins", description: "Pumpkins today", unit: "crate", price: "100", max_qty: "5", sort_order: "1", active: "1" });
check(JSON.stringify(byName("Pumpkins").seasons) === JSON.stringify([now]) && byName("Pumpkins").showcase, "an edit without the boxes keeps them");

// ---- What the produce page shows --------------------------------------------------------------------
const page = (await get("/produce", false)).body;
const section = page.slice(page.indexOf("in-season"));
check(section.includes(seasons.SEASON_LABEL[now]) && section.includes("Pumpkins") && section.includes("Potatoes") && section.includes("Apples"), "it shows this season's items and those all year, with the season named", section.slice(0, 400));
check(!section.includes("Asparagus") && !section.includes("Hidden kale"), "and not those out of season, or kept off the page");
check(section.includes("$100") || section.includes("100"), "with prices");
check(section.includes('href="/shop"'), "and a link to the shop");
const honey = (body) => (body.match(/season-name">Honey \d/g) ?? []).length;
check(honey(section) === 4, "a box shows as many as it's set to", honey(section));
const seen = new Set();
for (let i = 0; i < 12; i += 1) for (const one of (await get("/produce", false)).body.match(/season-name">Honey \d/g) ?? []) seen.add(one);
check(seen.size > 4, "picked at random, so a different handful from one visit to the next", seen.size);

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
