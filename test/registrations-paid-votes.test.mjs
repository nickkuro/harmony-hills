import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["regpaid.db", "regpaid.db-wal", "regpaid.db-shm"]) rmSync(`${S}/${f}`, { force: true });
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
const pays = (id, payer = "Somebody", at = new Date()) => {
  const link = bank.links.find((l) => l.id === id);
  bank.payments.push({ payment_id: id, amount: link.amount, description: link.description, status: "payment_successful", mode: "live", payer_routing: "123", payer_name: payer, paid_at: at.toISOString() });
};

const guildId = "900000000000000001", ownerId = "900000000000000002";
const port = 5397, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, B } = await boot({ port, dbPath: `${S}/regpaid.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const reg = await import(`${B}/db/registrationStore.js`);
const forms = await import(`${B}/db/registrationFormStore.js`);
const judging = await import(`${B}/ops/registrationJudging.js`);
const ops = await import(`${B}/ops/registrations.js`);
const publicStore = await import(`${B}/db/publicStore.js`);
const site = await import(`${B}/db/siteStore.js`);
const donationForms = await import(`${B}/db/donationForms.js`);
const { sweepDonations } = await import(`${B}/donations.js`);
const { TEMPLATES } = await import(`${B}/registrationQuestions.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
store.updateConfig(guildId, { donationWatch: 1, donationChannelId: "700000000000000001", donationSyncedAt: Date.now() });
client.guilds.cache.map = function (fn) { return [...this.values()].map(fn); };

const staffGet = async (path) => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie: "sh_session=sess" } }); return { status: r.status, body: html(await r.text()) }; };
const staffPost = async (path, fields) => {
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
const people = { ann: [11, 101, "Ann", "Lee"], bo: [12, 102, "Bo", "Diaz"], cy: [13, 103, "Cy", "Moss"], dee: [14, 104, "Dee", "Park"], eve: [15, 105, "Eve", "Ruiz"] };
for (const [name, [gtawId, id, firstname, lastname]] of Object.entries(people)) {
  publicStore.createPublicSession({ id: `pub-${name}`, guildId, gtawId, username: name, characters: [{ id, firstname, lastname }], characterId: id, csrfToken: "p", expiresAt: Date.now() + 3600_000 });
}
const pubGet = async (path, who) => { const r = await fetch(base + path, { redirect: "manual", headers: who ? { cookie: `sh_public=pub-${who}` } : {} }); return { status: r.status, body: html(await r.text()) }; };
const pubPost = async (path, who, fields) => {
  const body = new URLSearchParams({ _csrf: "p", next: "/vote" });
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_public=pub-${who}`, "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
const day = (ms) => new Date(ms).toISOString().slice(0, 10), clock = (ms) => new Date(ms).toISOString().slice(11, 16);

// ---- Setting the vote up when making it --------------------------------------------------------------
await fetch(base + "/");
const opens = Date.now() + 3600_000, closes = Date.now() + 2 * 86400_000;
let res = await staffPost("/registrations/new", {
  template: "naming", title: "Name the Calf", slug: "calf", fee: "0", maxEntries: "3", judging: "vote", open: "1",
  capacity: "", shiftId: "", sponsorMin: "", booths: "",
  opens_date: day(opens), opens_time: clock(opens), closes_date: day(closes), closes_time: clock(closes), voteFee: "$100",
});
let calf = reg.registrationBySlug(guildId, "calf");
check(res.status === 302 && calf.voteFee === 100 && Math.abs(calf.voteOpensAt - opens) < 60_000 && Math.abs(calf.voteClosesAt - closes) < 60_000, "voting times and a $100 vote set when making it", res.flash);
let page = await staffGet(`/registrations/${calf.id}`);
check(page.body.includes(`value="${day(opens)}"`) && page.body.includes('name="voteFee"') && page.body.includes('value="100"') && page.body.includes("at $100 a vote"), "the Change form shows them back");
res = await staffPost("/registrations/new", { template: "blank", title: "Bad", slug: "bad", fee: "0", maxEntries: "1", judging: "vote", open: "1", capacity: "", shiftId: "", sponsorMin: "", booths: "", opens_date: day(closes), opens_time: "10:00", closes_date: day(opens), closes_time: "09:00", voteFee: "" });
check(/close after it opens/.test(res.flash) && !reg.registrationBySlug(guildId, "bad"), "closing before opening is refused", res.flash);
const qs = forms.questionsFor(calf.id);
site.createSitePage({ guildId, slug: "vote", title: "Name the Calf", published: site.getSitePage(guildId, "5k").published.replace(/"registration":"5k"/g, '"registration":"calf"').replace(/"sponsor"/g, '"text"') });

// ---- Entries stay open until voting's time comes ---------------------------------------------------------------
for (const [who, name] of [["ann", "Buttercup"], ["bo", "Moo-ana"], ["ann", "Clover"]]) {
  res = await pubPost("/register/calf", who, { [`q${qs[0].id}`]: name });
}
check(reg.listEntries(calf.id).length === 3, "entries are taken before voting opens", res.flash);
res = await pubPost("/register/calf/vote", "cy", { entry: String(reg.listEntries(calf.id)[0].id), votes: "1" });
check(/isn't open/.test(res.flash), "no votes before it opens", res.flash);
page = await pubGet("/vote", "cy");
check(page.body.includes("Voting opens") && page.body.includes("A vote") && page.body.includes("$100"), "the page says when voting opens, and what a vote costs");

// The time comes.
reg.setVoting(calf.id, Date.now() - 1000, closes);
calf = reg.getRegistration(calf.id);
res = await pubPost("/register/calf", "eve", { [`q${qs[0].id}`]: "Late" });
check(/voting has started/.test(res.flash), "entries close once voting opens on its own", res.flash);
const entries = Object.fromEntries(reg.listEntries(calf.id).map((e) => [forms.answersFor(e.id).get(qs[0].id), e]));

// ---- Buying votes ----------------------------------------------------------------------------------------------
page = await pubGet("/vote", "cy");
check(page.body.includes("Each vote is a") && page.body.includes("$100") && page.body.includes("donation") && page.body.includes("$50,000") && page.body.includes('name="votes"'), "the ballot prices votes and warns about the $50,000 form");
res = await pubPost("/register/calf/vote", "cy", { entry: String(entries.Clover.id), votes: "5" });
const cyBuy = forms.voteBuysOf(calf.id, 13)[0];
check(res.status === 302 && res.location === "https://bank.example/pay-1" && cyBuy.votes === 5 && cyBuy.amount === 500 && cyBuy.status === "unpaid", "five votes bought, off to the bank for $500", res.location + res.flash);
check(bank.links[0].amount === 500 && /5 votes for #3 in Name the Calf — a donation to/.test(bank.links[0].description), "the bank's page says what it's for", bank.links[0].description);
const link = db.prepare("SELECT donor_key, amount FROM donation_links WHERE payment_id = 'pay-1'").get();
check(link?.donor_key === "char:103" && link.amount === 500, "the link is written down as Cy's gift", JSON.stringify(link));
page = await pubGet("/vote", "cy");
check(page.body.includes("Your votes") && page.body.includes("waiting for the bank") && page.body.includes(`/votes/${cyBuy.id}/pay`), "Cy sees the votes waiting, with Pay");
res = await pubPost("/register/calf/vote", "ann", { entry: String(entries.Clover.id), votes: "1" });
check(/own entry/.test(res.flash), "no buying votes for your own entry", res.flash);
res = await pubPost("/register/calf/vote", "cy", { entry: String(entries.Clover.id), votes: "101" });
check(/from 1 to 100/.test(res.flash), "at most 100 at a time", res.flash);
check(!judging.castVote(guildId, "calf", { gtawId: 15, characterId: 105, name: "Eve" }, entries.Clover.id).ok, "no free votes where votes cost money");
res = await pubPost(`/register/calf/votes/${cyBuy.id}/pay`, "bo", {});
check(/aren't yours/.test(res.flash), "nobody else can pay for Cy's votes", res.flash);
res = await pubPost(`/register/calf/votes/${cyBuy.id}/pay`, "cy", {});
check(res.location === "https://bank.example/pay-1" && bank.links.length === 1, "paying again hands out the same link", res.location);

// The bank says it's paid.
pays("pay-1", "Cy Moss");
await sweepDonations(client);
check(forms.getVoteBuy(cyBuy.id).status === "paid" && judging.voteTotals(calf).get(entries.Clover.id) === 5, "once paid, the five votes count", forms.getVoteBuy(cyBuy.id).status);
const donation = db.prepare("SELECT amount FROM donations WHERE payment_id = 'pay-1'").get();
check(donation?.amount === 500, "and it's recorded as a donation", JSON.stringify(donation));
check(judging.givenThisYear(guildId, 103) === 500, "counted to Cy's giving for the year");
page = await pubGet("/vote", "cy");
check(page.body.includes("✅ counted") && page.body.includes("Your 5 votes") && page.body.includes("You've given $500 this year"), "Cy sees them counted, and what they've given");
check(!page.body.includes("understand going over"), "no form box for somebody nowhere near the line");

// ---- Near the $50,000 line -------------------------------------------------------------------------------------
donationForms.recordDonationLink({ paymentId: "old-dee", guildId, donorKey: "char:104", donorName: "Dee Park", userId: null, amount: 45_000 });
store.recordDonation({ guildId, paymentId: "old-dee", amount: 45_000, description: "gift", payerRouting: "1", payerName: "Dee Park", status: "payment_successful", mode: "live", paidAt: Date.now() - 86400_000, flagged: true });
page = await pubGet("/vote", "dee");
check(page.body.includes("You've given $45,000 this year") && page.body.includes("understand going over $50,000"), "near the line, Dee is told and offered the box");
{
  const { chromium } = await needBrowser(fails);
  const browser = await chromium.launch();
  const snap = async (path, cookie, name, selector, opts = {}) => {
    const ctx = await browser.newContext(opts.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1400, height: 2600 }, deviceScaleFactor: 2 });
    await ctx.addCookies([cookie, { name: "sh_theme", value: opts.theme ?? "dark", url: origin }]);
    const tab = await ctx.newPage();
    await tab.goto(origin + path);
    if (opts.prep) await opts.prep(tab);
    if (opts.mobile) check(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${name}: no sideways scroll on a phone`);
    if (selector && !opts.mobile) await tab.locator(selector).first().screenshot({ path: `${S}/${name}.png` });
    else await tab.screenshot({ path: `${S}/${name}.png`, fullPage: true });
    await ctx.close();
  };
  await snap("/vote", { name: "sh_public", value: "pub-dee", url: origin }, "reg-paid-ballot", "#register");
  await snap("/vote", { name: "sh_public", value: "pub-dee", url: origin }, "reg-paid-ballot-light", "#register", { theme: "light" });
  await snap("/vote", { name: "sh_public", value: "pub-cy", url: origin }, "reg-paid-ballot-phone", null, { mobile: true });
  await snap(`/registrations/${calf.id}`, { name: "sh_session", value: "sess", url: origin }, "reg-paid-form", "section.manage form.stacked", {
    prep: async (t) => t.locator("section.manage details summary", { hasText: "Change it" }).click(),
  });
  await browser.close();
}
res = await pubPost("/register/calf/vote", "dee", { entry: String(entries.Buttercup.id), votes: "60" });
check(/take your giving this year to \$51,000, over \$50,000/.test(res.flash) && /donation form/.test(res.flash) && forms.voteBuysOf(calf.id, 14).length === 0, "buying past the line needs the box ticked", res.flash);
res = await pubPost("/register/calf/vote", "dee", { entry: String(entries.Buttercup.id), votes: "60", understood: "1" });
check(res.location?.startsWith("https://bank.example/") && forms.voteBuysOf(calf.id, 14)[0]?.amount === 6000, "ticked, Dee can buy", res.flash);
res = await pubPost("/register/calf/vote", "dee", { entry: String(entries.Buttercup.id), votes: "10" });
check(res.location?.startsWith("https://bank.example/"), "a lot that stays under the line needs no box", res.flash);

// ---- Paid after voting closed -----------------------------------------------------------------------------------
res = await pubPost("/register/calf/vote", "eve", { entry: String(entries["Moo-ana"].id), votes: "3" });
const eveBuy = forms.voteBuysOf(calf.id, 15)[0];
const eveLink = bank.links.at(-1).id;
res = await staffPost(`/registrations/${calf.id}/voting/close`, {});
calf = reg.getRegistration(calf.id);
pays(eveLink, "Eve Ruiz", new Date(Date.now() + 1000));
await sweepDonations(client);
check(forms.getVoteBuy(eveBuy.id).status === "late" && !judging.voteTotals(calf).get(entries["Moo-ana"].id), "votes paid after voting closed don't count", forms.getVoteBuy(eveBuy.id).status);
check(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'registration.votes-paid-late'").get().n === 1 && db.prepare(`SELECT amount FROM donations WHERE payment_id = '${eveLink}'`).get()?.amount === 300, "said in the audit log, and the money kept as a donation");
res = await pubPost(`/register/calf/votes/${forms.voteBuysOf(calf.id, 14)[0].id}/pay`, "dee", {});
check(/Voting has closed/.test(res.flash), "an unpaid lot can't be paid once voting closes", res.flash);

// ---- The dashboard ------------------------------------------------------------------------------------------------
page = await staffGet(`/registrations/${calf.id}`);
check(page.body.includes("$500</strong> raised from") && page.body.includes("5 paid votes") && page.body.includes("$300 for 3 more was paid after voting closed"), "the Winners panel shows what's been raised, and what came too late");
res = await staffPost(`/registrations/${calf.id}/edit`, { title: "Name the Calf!", slug: "calf", fee: "0", maxEntries: "3", judging: "vote", open: "1", capacity: "", shiftId: "", sponsorMin: "", booths: "", opens_date: day(calf.voteOpensAt), opens_time: clock(calf.voteOpensAt), closes_date: day(calf.voteClosesAt), closes_time: clock(calf.voteClosesAt), voteFee: "100" });
check(res.status === 302 && reg.getRegistration(calf.id).title === "Name the Calf!" && reg.getRegistration(calf.id).voteClosesAt === calf.voteClosesAt, "changing the title after voting closed keeps the times as they were", res.flash);
res = await staffPost(`/registrations/${calf.id}/edit`, { title: "Name the Calf!", slug: "calf", fee: "0", maxEntries: "3", judging: "vote", open: "1", capacity: "", shiftId: "", sponsorMin: "", booths: "", opens_date: day(calf.voteOpensAt), opens_time: clock(calf.voteOpensAt), closes_date: day(calf.voteClosesAt), closes_time: clock(calf.voteClosesAt), voteFee: "0" });
check(/already bought votes/.test(res.flash) && reg.getRegistration(calf.id).voteFee === 100, "votes bought: voting can't become free", res.flash);

// ---- Results -------------------------------------------------------------------------------------------------------
res = await staffPost(`/registrations/${calf.id}/results/announce`, {});
check(reg.getEntry(entries.Clover.id).place === 1, "Clover places 1st on its paid votes", res.flash);
page = await pubGet("/vote");
check(page.body.includes("Votes raised") && page.body.includes("$500") && page.body.includes("<b>5</b> votes"), "the results say what votes raised");
res = await staffPost(`/registrations/${calf.id}/results/withdraw`, {});
res = await staffPost(`/registrations/entries/${entries.Clover.id}/hide`, {});
check(/5 paid votes were for it \(\$500\)/.test(res.flash) && /on Treasury → Refunds, to send back or keep as donations/.test(res.flash), "hiding an entry with paid votes says what to do about the money", res.flash);

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
