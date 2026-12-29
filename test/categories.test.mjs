// Product categories: one list for the shop and the wholesale catalogue, items in
// as many of them as suit, and both storefronts showing items under each heading.
import { S } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/categories.db${f}`, { force: true });

// A database from when an item had one category, held on the item itself.
{
  process.env.DISCORD_TOKEN = "x"; process.env.CLIENT_ID = "111111111111111111";
  const { B } = await import("./support/env.mjs");
  const { openDatabase, closeDatabase, getDatabase } = await import(`${B}/db/schema.js`);
  openDatabase(`${S}/categories.db`);
  const db = getDatabase();
  db.prepare("INSERT INTO product_categories (id, guild_id, name, sort_order, created_at) VALUES (500, '920000000000000001', 'Old shelf', 9, 0)").run();
  db.exec("ALTER TABLE shop_items ADD COLUMN category_id INTEGER");
  db.prepare("INSERT INTO shop_items (guild_id, name, unit, price, max_qty, created_at, category_id) VALUES ('920000000000000001', 'Old jam', 'jar', 20, 10, 0, 500)").run();
  closeDatabase();
}

const guildId = "920000000000000001", ownerId = "920000000000000002";
const port = 5419, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { handle, B } = await boot({ port, dbPath: `${S}/categories.db`, guildId, ownerId, viewerId: ownerId });
const categories = await import(`${B}/db/categoryStore.js`);
const partners = await import(`${B}/db/partnerStore.js`);
const shop = await import(`${B}/db/shopStore.js`);
const publicStore = await import(`${B}/db/publicStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const get = async (path, cookie = "sh_session=sess") => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie } }); return { status: r.status, body: html(await r.text()) }; };
const post = async (path, fields) => {
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) for (const one of [].concat(v)) body.append(k, one);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
/** Where on a page each of these first appears, so their order can be checked. */
const order = (body, ...words) => words.map((word) => body.indexOf(word));
const ascending = (positions) => positions.every((at, i) => at >= 0 && (i === 0 || at > positions[i - 1]));

// ---- From one category to many --------------------------------------------------------------------
const oldJam = shop.listShopItems(guildId).find((item) => item.name === "Old jam");
const shopCols = (await import(`${B}/db/schema.js`)).getDatabase().prepare("PRAGMA table_info(shop_items)").all().map((c) => c.name);
check(oldJam?.categoryIds.join() === "500" && !shopCols.includes("category_id"), "an item's one category moves across, and the old column goes", JSON.stringify(oldJam));
await post("/orders/categories/500/remove", {});

// ---- The list --------------------------------------------------------------------------------------
let res = await post("/orders/categories/new", { name: "Vegetables", blurb: "", sort_order: "2" });
res = await post("/orders/categories/new", { name: "Fruit", blurb: "Picked this week", sort_order: "1" });
res = await post("/orders/categories/new", { name: "Dairy", blurb: "", sort_order: "3" });
res = await post("/orders/categories/new", { name: "Seasonal", blurb: "", sort_order: "4" });
const [fruit, veg, dairy, seasonal] = ["Fruit", "Vegetables", "Dairy", "Seasonal"].map((name) => categories.findCategoryByName(guildId, name));
check(categories.listCategories(guildId).map((c) => c.name).join(",") === "Fruit,Vegetables,Dairy,Seasonal", "categories are added, in the order set", res.flash);
res = await post("/orders/categories/new", { name: "fruit", blurb: "", sort_order: "0" });
check(/already/.test(res.flash) && categories.listCategories(guildId).length === 4, "a name already used, in any case, is refused", res.flash);
res = await post("/orders/categories/new", { name: "  ", blurb: "", sort_order: "0" });
check(/needs a name/.test(res.flash), "a category needs a name", res.flash);
res = await post(`/orders/categories/${veg.id}`, { name: "Veg", blurb: "", sort_order: "2" });
check(categories.getCategory(veg.id).name === "Veg", "one can be renamed", res.flash);

// ---- Filing items -----------------------------------------------------------------------------------
const picked = (...list) => ({ categories_sent: "1", categories: list.map((c) => String(c.id)) });
res = await post("/shop-orders/catalogue/new", { name: "Bag of apples", price: "40", unit: "bag", max_qty: "20", sort_order: "0", description: "", ...picked(fruit, seasonal) });
res = await post("/shop-orders/catalogue/new", { name: "Carrots", price: "15", unit: "bunch", max_qty: "20", sort_order: "0", description: "", ...picked(veg) });
res = await post("/shop-orders/catalogue/new", { name: "Gift card", price: "100", unit: "each", max_qty: "5", sort_order: "0", description: "", ...picked() });
res = await post("/shop-orders/catalogue/new", { name: "Bad", price: "1", unit: "each", max_qty: "5", sort_order: "0", description: "", categories_sent: "1", categories: [String(fruit.id), "99999"] });
check(/doesn't exist/.test(res.flash) && !shop.listShopItems(guildId).some((item) => item.name === "Bad"), "a category that isn't there is refused", res.flash);
const apples = shop.listShopItems(guildId).find((item) => item.name === "Bag of apples");
check(apples.categoryIds.join() === `${fruit.id},${seasonal.id}` && shop.listShopItems(guildId).find((item) => item.name === "Gift card").categoryIds.length === 0, "a shop item can be in several categories, or none", JSON.stringify(apples));
res = await post(`/shop-orders/catalogue/${apples.id}`, { name: "Bag of apples", price: "45", unit: "bag", max_qty: "20", sort_order: "0", description: "", active: "1" });
check(shop.getShopItem(apples.id).categoryIds.length === 2 && shop.getShopItem(apples.id).price === 45, "an edit from a form without the picker keeps its categories", res.flash);
const carrots = shop.listShopItems(guildId).find((item) => item.name === "Carrots");
res = await post(`/shop-orders/catalogue/${carrots.id}`, { name: "Carrots", price: "15", unit: "bunch", max_qty: "20", sort_order: "0", description: "", active: "1", ...picked(veg, seasonal) });
check(shop.getShopItem(carrots.id).categoryIds.join() === `${veg.id},${seasonal.id}`, "and one can be added to an item's categories", res.flash);

res = await post("/orders/catalogue/new", { name: "Crate of apples", unit: "crate", price: "300", min_qty: "1", ...picked(fruit, seasonal) });
res = await post("/orders/catalogue/new", { name: "Churn of milk", unit: "churn", price: "200", min_qty: "1", ...picked(dairy) });
check(partners.listItems(guildId).find((item) => item.name === "Crate of apples").categoryIds.length === 2, "wholesale items take the same categories, as many as suit", res.flash);

let page = await get("/orders/categories");
check(page.status === 200 && page.body.includes("Fruit") && page.body.includes("1 in the shop · 1 wholesale") && page.body.includes("2 in the shop · 1 wholesale"), "the categories page counts each one's items in both catalogues");
page = await get("/shop-orders/catalogue");
check(ascending(order(page.body, ">Fruit<", "Bag of apples", ">Veg<", "Carrots", ">Uncategorised<", "Gift card")) && page.body.includes('name="categories"') && (page.body.match(/<strong>Bag of apples<\/strong>/g) ?? []).length === 1, "the shop catalogue lists each item once, under its first category, with tick boxes on each form");
page = await get("/orders/catalogue");
check(ascending(order(page.body, ">Fruit<", "Crate of apples", ">Dairy<", "Churn of milk")), "and so does the wholesale catalogue");

// ---- The storefronts --------------------------------------------------------------------------------
page = await get("/shop", "");
check(ascending(order(page.body, 'class="category-jump"', ">Fruit</h2>", "Picked this week", "Bag of apples", ">Veg</h2>", "Carrots", ">Seasonal</h2>", ">Everything else</h2>", "Gift card")) && page.body.includes('href="#cat-' + fruit.id + '"'), "the shop shows items under their headings, with links to jump to each", page.body.slice(0, 100));
const seasonalPart = page.body.slice(page.body.indexOf(">Seasonal</h2>"), page.body.indexOf(">Everything else</h2>"));
check(seasonalPart.includes("Bag of apples") && seasonalPart.includes("Carrots"), "an item in two categories is under both");
check(!page.body.includes(">Dairy</h2>"), "a category with nothing in the shop isn't shown there");
publicStore.createPublicSession({ id: "pub-ann", guildId, gtawId: 11, username: "ann", characters: [{ id: 101, firstname: "Ann", lastname: "Lee" }], characterId: 101, csrfToken: "p", expiresAt: Date.now() + 3600_000 });
const ross = partners.createPartner({ guildId, name: "Ross Farm Shop", kind: "partner", notes: null, createdBy: ownerId });
partners.addMember({ guildId, characterId: 101, partnerId: ross.id, name: "Ann Lee", addedBy: ownerId });
page = await get("/portal", "sh_public=pub-ann");
check(ascending(order(page.body, 'class="category-row"', "Fruit", "Crate of apples", "Dairy", "Churn of milk", "Seasonal")), "the wholesale portal's order table has a heading row per category", page.body.slice(0, 100));
const crate = partners.listItems(guildId).find((item) => item.name === "Crate of apples");
check((page.body.match(new RegExp(`name="qty_${crate.id}"`, "g")) ?? []).length === 1 && page.body.includes(`href="#qty-${crate.id}"`), "an item under two headings has one quantity box, and a link to it from the other");
publicStore.createPublicSession({ id: "pub-bo", guildId, gtawId: 12, username: "bo", characters: [{ id: 102, firstname: "Bo", lastname: "Diaz" }], characterId: 102, csrfToken: "p", expiresAt: Date.now() + 3600_000 });
page = await get("/shop", "sh_public=pub-bo");
check((page.body.match(new RegExp(`name="qty_${apples.id}"`, "g")) ?? []).length === 1 && page.body.includes("Choose how many under"), "and so does the shop's order form");

// ---- No limit on how many ------------------------------------------------------------------------
for (let i = 0; i < 45; i += 1) await post("/orders/categories/new", { name: `Shelf ${i}`, blurb: "", sort_order: "50" });
check(categories.listCategories(guildId).length === 49, "there can be as many categories as the market likes", categories.listCategories(guildId).length);

// ---- Removing one ---------------------------------------------------------------------------------
res = await post(`/orders/categories/${fruit.id}/remove`, {});
check(!categories.getCategory(fruit.id) && shop.getShopItem(apples.id).categoryIds.join() === String(seasonal.id) && partners.listItems(guildId).find((item) => item.name === "Crate of apples").categoryIds.join() === String(seasonal.id) && /still there/.test(res.flash), "removing a category leaves its items in their other categories", res.flash);

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
