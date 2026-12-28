// The order portals: a business's own wholesale portal, and the public shop.
import { S, pngFixture } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["portals.db", "portals.db-wal", "portals.db-shm"]) rmSync(`${S}/${f}`, { force: true });
process.env.FLEECA_API_KEY = "test-key";

// A pretend bank: links made, and the payments it reports.
const bank = { links: [], payments: [] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (!u.startsWith("https://banking.gta.world/")) return realFetch(url, init);
  if (u.endsWith("/payment") && init.method === "POST") {
    const body = JSON.parse(init.body);
    const id = `pay-${bank.links.length + 1}`;
    bank.links.push({ id, ...body });
    return new Response(JSON.stringify({ success: true, payment_id: id, payment_link: `https://bank.example/${id}` }), { status: 200 });
  }
  if (u.endsWith("/payments")) return new Response(JSON.stringify({ success: true, data: bank.payments }), { status: 200 });
  return new Response("{}", { status: 404 });
};
const pays = (id, payer = "Somebody") => {
  const link = bank.links.find((l) => l.id === id);
  bank.payments.push({ payment_id: id, amount: link.amount, description: link.description, status: "payment_successful", mode: "live", payer_routing: "123", payer_name: payer, paid_at: new Date().toISOString() });
};

const guildId = "900000000000000001", ownerId = "900000000000000002";
const port = 5411, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, B } = await boot({ port, dbPath: `${S}/portals.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const partners = await import(`${B}/db/partnerStore.js`);
const shop = await import(`${B}/db/shopStore.js`);
const site = await import(`${B}/db/siteStore.js`);
const siteOps = await import(`${B}/ops/site.js`);
const publicStore = await import(`${B}/db/publicStore.js`);
const { sweepDonations } = await import(`${B}/donations.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
store.updateConfig(guildId, { donationWatch: 1, donationChannelId: "700000000000000001", donationSyncedAt: Date.now() });
client.guilds.cache.map = function (fn) { return [...this.values()].map(fn); };

const staffGet = async (path) => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie: "sh_session=sess" } }); return { status: r.status, body: html(await r.text()) }; };
const staffPost = async (path, fields, files = {}) => {
  const body = new FormData();
  body.append("_csrf", "csrf");
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  for (const [k, f] of Object.entries(files)) body.append(k, f.blob, f.name);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
const people = { ann: [11, 101, "Ann", "Lee"], bo: [12, 102, "Bo", "Diaz"], cy: [13, 103, "Cy", "Moss"], dee: [14, 104, "Dee", "Park"] };
for (const [name, [gtawId, id, firstname, lastname]] of Object.entries(people)) {
  publicStore.createPublicSession({ id: `pub-${name}`, guildId, gtawId, username: name, characters: [{ id, firstname, lastname }], characterId: id, csrfToken: "p", expiresAt: Date.now() + 3600_000 });
}
const pubGet = async (path, who) => { const r = await fetch(base + path, { redirect: "manual", headers: who ? { cookie: `sh_public=pub-${who}` } : {} }); return { status: r.status, body: html(await r.text()) }; };
const pubPost = async (path, who, fields) => {
  const body = new URLSearchParams({ _csrf: "p" });
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_public=pub-${who}`, "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r), body: r.status === 400 ? html(await r.text()) : "" };
};

// ---- A business, set up on the dashboard ------------------------------------------------------------
await pubGet("/");
let res = await staffPost("/orders/partners/new", { name: "Ross Farm Shop", kind: "partner", notes: "" });
const ross = partners.listPartners(guildId)[0];
check(ross?.name === "Ross Farm Shop" && ross.accent === "barn", "a business is made, in the standard accent", res.flash);
partners.addMember({ guildId, characterId: 101, partnerId: ross.id, name: "Ann Lee", addedBy: ownerId });
await staffPost("/orders/catalogue/new", { name: "Apples", unit: "crate", price: "100", min_qty: "" });
await staffPost("/orders/catalogue/new", { name: "Eggs", unit: "tray", price: "50", min_qty: "2" });
const [apples, eggs] = partners.listItems(guildId).sort((a, b) => a.id - b.id);

// Their own prices.
res = await staffPost(`/orders/partners/${ross.id}/prices`, { [`price_${apples.id}`]: "80", [`price_${eggs.id}`]: "" });
check(partners.pricesFor(ross.id).get(apples.id) === 80 && !partners.pricesFor(ross.id).has(eggs.id), "their own price for apples, the standard one for eggs", res.flash);
res = await staffPost(`/orders/partners/${ross.id}/prices`, { [`price_${apples.id}`]: "cheap" });
check(/whole number of dollars/.test(res.flash) && partners.pricesFor(ross.id).get(apples.id) === 80, "a price that isn't a number is refused, and the old ones kept", res.flash);

// Their portal: logo, welcome, accent and usual details.
const png = pngFixture(64, 64);
res = await staffPost(
  `/orders/partners/${ross.id}/portal`,
  { welcome: "Fresh stock for the Ross shop floor.", accent: "olive", default_delivery: "12 Grove Street", default_notes: "Back door, please" },
  { logo: { blob: new Blob([png], { type: "image/png" }), name: "ross.png" } },
);
const styled = partners.getPartner(ross.id);
check(styled.accent === "olive" && styled.welcome === "Fresh stock for the Ross shop floor." && styled.logoAssetId !== null && styled.defaultDelivery === "12 Grove Street", "the portal's look and usual details are saved", res.flash + JSON.stringify(styled));
res = await staffPost(`/orders/partners/${ross.id}/portal`, { welcome: "", accent: "olive", default_delivery: "", default_notes: "" }, { logo: { blob: new Blob([Buffer.from("not a picture")], { type: "image/png" }), name: "x.png" } });
check(/PNG, JPEG or WebP/.test(res.flash) && partners.getPartner(ross.id).welcome === "Fresh stock for the Ross shop floor.", "a logo that isn't a picture is refused, changing nothing", res.flash);
const removeLogo = await siteOps.deleteImage(client, ownerId, guildId, styled.logoAssetId);
check(!removeLogo.ok && /Ross Farm Shop's order portal/.test(removeLogo.reason), "the logo can't be deleted from the photo library while the portal shows it", removeLogo.reason);
let page = await staffGet("/orders/partners");
check(page.body.includes("Their portal") && page.body.includes("Their prices") && page.body.includes(`name="price_${apples.id}" value="80"`), "the Partners page has their portal and prices", "");

// ---- The business's portal ----------------------------------------------------------------------------
page = await pubGet("/portal", "ann");
const logo = site.getSiteAsset(styled.logoAssetId);
check(page.body.includes('class="portal-brand accent-olive"') && page.body.includes("Fresh stock for the Ross shop floor.") && page.body.includes(site.assetSrc(logo)), "Ann sees Ross's own banner: accent, welcome and logo");
check(page.body.includes("$80") && page.body.includes("<s class=\"muted small\">$100</s>") && page.body.includes("Prices below are Ross Farm Shop's own"), "with their own price for apples, the standard one struck through");
check(page.body.includes('value="12 Grove Street"') && page.body.includes("Back door, please"), "and their usual delivery details filled in");
res = await pubPost("/portal/orders", "ann", { [`qty_${apples.id}`]: "3", [`qty_${eggs.id}`]: "4", needed_by: "", delivery: "The loading bay", notes: "", remember: "1" });
const order = partners.listOrders(guildId, { partnerId: ross.id })[0];
check(order && order.lines.find((l) => l.itemId === apples.id)?.priceEach === 80 && order.lines.find((l) => l.itemId === eggs.id)?.priceEach === 50, "the order is placed at their prices", JSON.stringify(order?.lines) + res.flash);
check(partners.getPartner(ross.id).defaultDelivery === "The loading bay" && /usual delivery details/.test(res.flash), "and its details remembered for next time", res.flash);
page = await pubGet(`/portal?again=${order.id}`, "ann");
check(page.body.includes(`name="qty_${apples.id}" value="3"`) && page.body.includes(`name="qty_${eggs.id}" value="4"`) && page.body.includes("is filled in below"), "Order this again fills in the old order to check and send");
check(page.body.includes(`href="/portal?again=${order.id}#order-form"`), "and each past order has the button");
await staffPost(`/orders/catalogue/${eggs.id}`, { name: "Eggs", unit: "tray", price: "50", min_qty: "2", active: "0" });
page = await pubGet(`/portal?again=${order.id}`, "ann");
check(page.body.includes("left out: Eggs") && !page.body.includes(`name="qty_${eggs.id}"`), "an item no longer on the catalogue is left out, and said so");
page = await pubGet(`/portal?again=${order.id}`, "bo");
check(page.body.includes("isn't set up for it yet") && page.body.includes('href="/shop"'), "somebody who isn't a business is pointed at the shop instead");

// ---- Asking for something we don't carry ---------------------------------------------------------------
const inquiries = await import(`${B}/db/inquiryStore.js`);
page = await pubGet("/portal", "ann");
check(page.body.includes("Can't find it? Ask us") && page.body.includes('action="/portal/requests"'), "the portal has a place to ask for something we don't carry");
res = await pubPost("/portal/requests", "ann", { item: "", quantity: "", needed_by: "", notes: "" });
check(res.status === 400 && res.body.includes("Say what you're after"), "a request needs to say what it's for", res.status);
res = await pubPost("/portal/requests", "ann", { item: "Heirloom pumpkins", quantity: "30 for the window display", needed_by: "Halloween", notes: "Orange and white" });
const asked = inquiries.listInquiries(guildId, { partnerId: ross.id })[0];
check(asked?.item === "Heirloom pumpkins" && asked.status === "new" && asked.quantity === "30 for the window display" && res.location === `/portal#request-${asked.id}`, "the request is in, as new", JSON.stringify(asked) + res.flash);
page = await pubGet("/portal", "ann");
check(page.body.includes(`Request #${asked.id}`) && page.body.includes("Heirloom pumpkins") && page.body.includes("we'll look into it"), "Ann sees it on the portal, waiting");
res = await pubPost("/portal/requests", "bo", { item: "Hay bales", quantity: "", needed_by: "", notes: "" });
check(res.status === 400 && inquiries.listInquiries(guildId, {}).every((one) => one.item !== "Hay bales"), "somebody who isn't a business can't ask on the portal", res.status);
page = await staffGet("/orders/requests");
check(page.body.includes(`/orders/requests/${asked.id}`) && page.body.includes("Heirloom pumpkins") && page.body.includes("Requests (1)"), "staff see it under Requests, counted");
res = await staffPost(`/orders/requests/${asked.id}`, { status: "quoted", reply: "We can get 30 from a grower in Paleto, about $40 each." });
check(inquiries.getInquiry(asked.id).status === "quoted" && inquiries.getInquiry(asked.id).staffReply.includes("Paleto"), "staff answer it", res.flash);
res = await staffPost(`/orders/requests/${asked.id}`, { status: "ordered", reply: "x" });
check(/Make it an order/.test(res.flash) && inquiries.getInquiry(asked.id).status === "quoted", "it can't be marked ordered without making the order", res.flash);
page = await pubGet("/portal", "ann");
check(page.body.includes("about $40 each") && page.body.includes("Answered"), "Ann reads the answer on the portal");
res = await staffPost(`/orders/requests/${asked.id}/order`, { name: "Heirloom pumpkins", quantity: "30", unit: "pumpkin", price_each: "", note: "" });
check(/price each/.test(res.flash) && inquiries.getInquiry(asked.id).orderId === null, "making an order needs a price", res.flash);
res = await staffPost(`/orders/requests/${asked.id}/order`, { name: "Heirloom pumpkins", quantity: "30", unit: "pumpkin", price_each: "40", note: "Ready the week before Halloween." });
const fromAsk = partners.getOrder(inquiries.getInquiry(asked.id).orderId);
check(fromAsk && fromAsk.partnerId === ross.id && fromAsk.status === "accepted" && fromAsk.quoteTotal === 1200 && fromAsk.lines[0].itemId === null && fromAsk.lines[0].priceEach === 40, "it becomes an accepted order for the business, at that price", JSON.stringify(fromAsk) + res.flash);
check(inquiries.getInquiry(asked.id).status === "ordered", "and the request is marked ordered");
page = await pubGet("/portal", "ann");
check(page.body.includes(`Order #${fromAsk.id}`) && page.body.includes("$1,200") && page.body.includes(`href="#order-${fromAsk.id}"`), "Ann sees the new order, linked from her request");
res = await staffPost(`/orders/${fromAsk.id}/payment-link`, {});
check(bank.links.at(-1)?.amount === 1200, "and it's paid like any order, through its link", res.flash);
res = await pubPost("/portal/requests", "ann", { item: "Cut sunflowers", quantity: "", needed_by: "", notes: "" });
const second_ask = inquiries.listInquiries(guildId, { partnerId: ross.id })[0];
res = await pubPost(`/portal/requests/${second_ask.id}/withdraw`, "bo", {});
check(/isn't one of yours/.test(res.flash) && inquiries.getInquiry(second_ask.id).status === "new", "nobody else can withdraw it", res.flash);
res = await pubPost(`/portal/requests/${second_ask.id}/withdraw`, "ann", {});
check(inquiries.getInquiry(second_ask.id).status === "withdrawn", "Ann can withdraw her own", res.flash);
res = await pubPost(`/portal/requests/${asked.id}/withdraw`, "ann", {});
check(/settled already/.test(res.flash), "but not one that's an order now", res.flash);

// ---- The shop: set up -------------------------------------------------------------------------------------
res = await staffPost("/shop-orders/settings", { open: "1", collect_open: "1", delivery_open: "1", delivery_fee: "250", collect_note: "Weekends at the stalls", intro: "" });
check(shop.getShopSettings(guildId).deliveryFee === 250, "the shop's settings are saved", res.flash);
res = await staffPost("/shop-orders/settings", { open: "1", collect_open: "0", delivery_open: "0", delivery_fee: "", collect_note: "", intro: "" });
check(/needs a way to get the order/.test(res.flash) && shop.getShopSettings(guildId).collectOpen, "an open shop with no way to get the order is refused", res.flash);
await staffPost("/shop-orders/catalogue/new", { name: "Tomatoes", description: "Vine-ripened", unit: "kg", price: "30", max_qty: "20", sort_order: "1" });
await staffPost("/shop-orders/catalogue/new", { name: "Honey", description: "", unit: "jar", price: "120", max_qty: "", sort_order: "2" });
res = await staffPost("/shop-orders/catalogue/new", { name: "Free stuff", description: "", unit: "", price: "", max_qty: "", sort_order: "" });
check(/whole number of dollars/.test(res.flash), "a shop item needs a price", res.flash);
const [tomatoes, honey] = shop.listShopItems(guildId);
check(tomatoes?.name === "Tomatoes" && honey?.name === "Honey" && partners.listItems(guildId).every((item) => item.name !== "Tomatoes"), "the shop catalogue is its own, apart from wholesale");

// ---- The shop: browsing and ordering ----------------------------------------------------------------------
page = await pubGet("/shop");
check(page.status === 200 && page.body.includes("Tomatoes") && page.body.includes("$30") && page.body.includes("Vine-ripened") && !page.body.includes('name="qty_'), "anybody can see what's on the shop, but only a signed-in character gets the form");
page = await pubGet("/shop", "cy");
check(page.body.includes(`name="qty_${tomatoes.id}"`) && page.body.includes("Weekends at the stalls") && page.body.includes("$250 on top"), "signed in, Cy gets the form, with collecting and delivery explained");
res = await pubPost("/shop/orders", "cy", { [`qty_${tomatoes.id}`]: "25", fulfilment: "collect" });
check(res.status === 400 && res.body.includes("up to 20 an order"), "more than an item allows is refused", res.status);
res = await pubPost("/shop/orders", "cy", { [`qty_${tomatoes.id}`]: "3", fulfilment: "delivery", address: "" });
check(res.status === 400 && res.body.includes("where we should deliver"), "delivery needs an address", res.status);
res = await pubPost("/shop/orders", "cy", { [`qty_${tomatoes.id}`]: "3", [`qty_${honey.id}`]: "1", fulfilment: "delivery", address: "4 Vinewood Road", when: "Saturday", phone: "555-0101", notes: "Ring twice" });
const cyOrder = shop.listShopOrders(guildId, { characterId: 103 })[0];
check(cyOrder && shop.listTotalOf(cyOrder) === 3 * 30 + 120 + 250 && cyOrder.fulfilment === "delivery" && cyOrder.address === "4 Vinewood Road", "the order is placed: items plus delivery", JSON.stringify(cyOrder) + res.flash);
check(/\$460/.test(res.flash) && res.location === `/shop#order-${cyOrder.id}`, "and Cy is told the total to expect", res.flash);
page = await pubGet("/shop", "cy");
check(page.body.includes(`Order #${cyOrder.id}`) && page.body.includes("to be confirmed") && !page.body.includes("Pay now"), "Cy sees it waiting to be confirmed, with nothing to pay yet");

// ---- Staff confirm, and the customer pays ----------------------------------------------------------------
page = await staffGet("/shop-orders");
check(page.body.includes(`/shop-orders/${cyOrder.id}`) && page.body.includes("Cy Moss"), "the order is on the dashboard's Shop orders");
page = await staffGet("/dashboard");
check(page.body.includes('href="/shop-orders"'), "and in the menu");
res = await staffPost(`/shop-orders/${cyOrder.id}`, { status: "confirmed", total: "", note: "Out for delivery Saturday" });
const shopLink = bank.links.at(-1);
check(shop.getShopOrder(cyOrder.id).total === 460 && shopLink?.amount === 460 && /Shop order/.test(shopLink.description) && /Pay link for \$460/.test(res.flash), "confirming sets the total and sends a pay link", res.flash + JSON.stringify(bank.links));
page = await pubGet("/shop", "cy");
check(page.body.includes("Pay now · $460") && page.body.includes(`https://bank.example/${shopLink.id}`) && page.body.includes("Out for delivery Saturday"), "Cy sees Pay now, and the note");
res = await pubPost(`/shop/orders/${cyOrder.id}/cancel`, "dee", {});
check(/isn't one of yours/.test(res.flash) && shop.getShopOrder(cyOrder.id).status === "confirmed", "nobody else can cancel Cy's order", res.flash);
pays(shopLink.id, "Cy Moss");
await sweepDonations(client);
check(shop.shopPaidAt(cyOrder.id) !== null, "once the bank says so, it's paid");
check(!db.prepare("SELECT 1 FROM donations WHERE payment_id = ?").get(shopLink.id), "and the payment isn't counted again on the Sales list");
page = await pubGet("/shop", "cy");
check(page.body.includes("✅ Paid") && !page.body.includes("Pay now"), "Cy sees it paid");
res = await pubPost(`/shop/orders/${cyOrder.id}/cancel`, "cy", {});
check(/paid already/.test(res.flash), "a paid order can't be cancelled from the website", res.flash);

// ---- Cancelling, and a closed shop -------------------------------------------------------------------------
await pubPost("/shop/orders", "cy", { [`qty_${honey.id}`]: "2", fulfilment: "collect" });
const second = shop.listShopOrders(guildId, { characterId: 103 })[0];
check(second.id !== cyOrder.id && second.fulfilment === "collect" && second.deliveryFee === 0, "an order to collect carries no delivery fee");
res = await pubPost(`/shop/orders/${second.id}/cancel`, "cy", {});
check(shop.getShopOrder(second.id).status === "cancelled", "Cy can cancel one that isn't paid", res.flash);
await staffPost("/shop-orders/settings", { open: "0", collect_open: "1", delivery_open: "1", delivery_fee: "250", collect_note: "", intro: "" });
res = await pubPost("/shop/orders", "dee", { [`qty_${honey.id}`]: "1", fulfilment: "collect" });
check(res.status === 400 && res.body.includes("isn't taking orders"), "a closed shop takes no orders", res.status);
page = await pubGet("/shop", "dee");
check(page.body.includes("isn't taking orders just now") && page.body.includes("Honey") && !page.body.includes('name="qty_'), "but still shows what's on it");

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
