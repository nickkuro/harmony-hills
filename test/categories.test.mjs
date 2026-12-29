// Product categories: one list for the shop and the wholesale catalogue, and both
// storefronts showing items under their category's heading.
import { S } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/categories.db${f}`, { force: true });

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
  const body = new URLSearchParams({ _csrf: "csrf", ...fields });
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
/** Where on a page each of these first appears, so their order can be checked. */
const order = (body, ...words) => words.map((word) => body.indexOf(word));
const ascending = (positions) => positions.every((at, i) => at >= 0 && (i === 0 || at > positions[i - 1]));

// ---- The list --------------------------------------------------------------------------------------
let res = await post("/orders/categories/new", { name: "Vegetables", blurb: "", sort_order: "2" });
res = await post("/orders/categories/new", { name: "Fruit", blurb: "Picked this week", sort_order: "1" });
res = await post("/orders/categories/new", { name: "Dairy", blurb: "", sort_order: "3" });
const [fruit, veg, dairy] = ["Fruit", "Vegetables", "Dairy"].map((name) => categories.findCategoryByName(guildId, name));
check(categories.listCategories(guildId).map((c) => c.name).join(",") === "Fruit,Vegetables,Dairy", "categories are added, in the order set", res.flash);
res = await post("/orders/categories/new", { name: "fruit", blurb: "", sort_order: "0" });
check(/already/.test(res.flash) && categories.listCategories(guildId).length === 3, "a name already used, in any case, is refused", res.flash);
res = await post("/orders/categories/new", { name: "  ", blurb: "", sort_order: "0" });
check(/needs a name/.test(res.flash), "a category needs a name", res.flash);
res = await post(`/orders/categories/${veg.id}`, { name: "Veg", blurb: "", sort_order: "2" });
check(categories.getCategory(veg.id).name === "Veg", "one can be renamed", res.flash);

// ---- Filing items -----------------------------------------------------------------------------------
res = await post("/shop-orders/catalogue/new", { name: "Bag of apples", price: "40", unit: "bag", max_qty: "20", sort_order: "0", description: "", category: String(fruit.id) });
res = await post("/shop-orders/catalogue/new", { name: "Carrots", price: "15", unit: "bunch", max_qty: "20", sort_order: "0", description: "", category: String(veg.id) });
res = await post("/shop-orders/catalogue/new", { name: "Gift card", price: "100", unit: "each", max_qty: "5", sort_order: "0", description: "", category: "" });
res = await post("/shop-orders/catalogue/new", { name: "Bad", price: "1", unit: "each", max_qty: "5", sort_order: "0", description: "", category: "99999" });
check(/doesn't exist/.test(res.flash) && !shop.listShopItems(guildId).some((item) => item.name === "Bad"), "a category that isn't there is refused", res.flash);
const apples = shop.listShopItems(guildId).find((item) => item.name === "Bag of apples");
check(apples.categoryId === fruit.id && shop.listShopItems(guildId).find((item) => item.name === "Gift card").categoryId === null, "shop items are filed under a category, or none");
res = await post(`/shop-orders/catalogue/${apples.id}`, { name: "Bag of apples", price: "45", unit: "bag", max_qty: "20", sort_order: "0", description: "", active: "1" });
check(shop.getShopItem(apples.id).categoryId === fruit.id && shop.getShopItem(apples.id).price === 45, "an edit from a form without the picker keeps its category", res.flash);

res = await post("/orders/catalogue/new", { name: "Crate of apples", unit: "crate", price: "300", min_qty: "1", category: String(fruit.id) });
res = await post("/orders/catalogue/new", { name: "Churn of milk", unit: "churn", price: "200", min_qty: "1", category: String(dairy.id) });
check(partners.listItems(guildId).find((item) => item.name === "Crate of apples").categoryId === fruit.id, "wholesale items take the same categories", res.flash);

let page = await get("/orders/categories");
check(page.status === 200 && page.body.includes("Fruit") && page.body.includes("1 in the shop · 1 wholesale"), "the categories page counts each one's items in both catalogues");
page = await get("/shop-orders/catalogue");
check(ascending(order(page.body, ">Fruit<", "Bag of apples", ">Veg<", "Carrots", ">Uncategorised<", "Gift card")) && page.body.includes('name="category"'), "the shop catalogue lists items under their categories, with a picker on each form");
page = await get("/orders/catalogue");
check(ascending(order(page.body, ">Fruit<", "Crate of apples", ">Dairy<", "Churn of milk")), "and so does the wholesale catalogue");

// ---- The storefronts --------------------------------------------------------------------------------
page = await get("/shop", "");
check(ascending(order(page.body, 'class="category-jump"', ">Fruit</h2>", "Picked this week", "Bag of apples", ">Veg</h2>", "Carrots", ">Everything else</h2>", "Gift card")) && page.body.includes('href="#cat-' + fruit.id + '"'), "the shop shows items under their headings, with links to jump to each", page.body.slice(0, 100));
check(!page.body.includes(">Dairy</h2>"), "a category with nothing in the shop isn't shown there");
publicStore.createPublicSession({ id: "pub-ann", guildId, gtawId: 11, username: "ann", characters: [{ id: 101, firstname: "Ann", lastname: "Lee" }], characterId: 101, csrfToken: "p", expiresAt: Date.now() + 3600_000 });
const ross = partners.createPartner({ guildId, name: "Ross Farm Shop", kind: "partner", notes: null, createdBy: ownerId });
partners.addMember({ guildId, characterId: 101, partnerId: ross.id, name: "Ann Lee", addedBy: ownerId });
page = await get("/portal", "sh_public=pub-ann");
check(ascending(order(page.body, 'class="category-row"', "Fruit", "Crate of apples", "Dairy", "Churn of milk")), "the wholesale portal's order table has a heading row per category", page.body.slice(0, 100));

// ---- Removing one ---------------------------------------------------------------------------------
res = await post(`/orders/categories/${fruit.id}/remove`, {});
check(!categories.getCategory(fruit.id) && shop.getShopItem(apples.id).categoryId === null && partners.listItems(guildId).find((item) => item.name === "Crate of apples").categoryId === null && /still there, uncategorised/.test(res.flash), "removing a category leaves its items, uncategorised", res.flash);

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
