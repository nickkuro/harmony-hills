import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/refunds.db${f}`, { force: true });
process.env.FLEECA_API_KEY = "test-key";

// A pretend bank: links, the payments it reports, and transfers sent out.
const bank = { links: [], payments: [], transfers: [], failNext: false };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (!u.startsWith("https://banking.gta.world/")) return realFetch(url, init);
  const json = (body) => new Response(JSON.stringify(body), { status: 200 });
  if (u.endsWith("/payment") && init.method === "POST") {
    const body = JSON.parse(init.body);
    const id = `pay-${bank.links.length + 1}`;
    bank.links.push({ id, ...body });
    return json({ success: true, payment_id: id, payment_link: `https://bank.example/${id}` });
  }
  if (u.endsWith("/payments")) return json({ success: true, data: bank.payments });
  if (u.endsWith("/transfers") && init.method === "POST") {
    const { recipients } = JSON.parse(init.body);
    const failing = bank.failNext;
    bank.failNext = false;
    const data = recipients.map((r, i) => {
      if (!failing) bank.transfers.push(r);
      return { transfer_id: `tr-${bank.transfers.length + i}`, routing: r.routing, recipient_name: "Payer Account", status: failing ? "failed" : "success", description: failing ? "Insufficient funds" : r.description };
    });
    return json({ success: true, new_balance: 1_000_000, data });
  }
  return new Response("{}", { status: 404 });
};
const pays = (id, payer, routing, at = new Date()) => {
  const link = bank.links.find((l) => l.id === id);
  bank.payments.push({ payment_id: id, amount: link.amount, description: link.description, status: "payment_successful", mode: "live", payer_routing: routing, payer_name: payer, paid_at: at.toISOString() });
};

const guildId = "900000000000000001", ownerId = "900000000000000002", finnId = "800000000000000001";
const port = 5399, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, member, B } = await boot({ port, dbPath: `${S}/refunds.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const reg = await import(`${B}/db/registrationStore.js`);
const forms = await import(`${B}/db/registrationFormStore.js`);
const refunds = await import(`${B}/db/refundStore.js`);
const ops = await import(`${B}/ops/registrations.js`);
const judging = await import(`${B}/ops/registrationJudging.js`);
const donationForms = await import(`${B}/db/donationForms.js`);
const { sweepDonations } = await import(`${B}/donations.js`);
const { TEMPLATES } = await import(`${B}/registrationQuestions.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
store.updateConfig(guildId, { donationWatch: 1, donationChannelId: "700000000000000001", donationSyncedAt: Date.now() });
client.guilds.cache.map = function (fn) { return [...this.values()].map(fn); };
store.createWebSession({ id: "finn", guildId, userId: finnId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
const as = (sid) => { const id = sid === "finn" ? finnId : ownerId; member.id = id; member.user.id = id; member.permissions.has = () => sid !== "finn"; };
const get = async (path, sid = "sess") => { as(sid); const r = await fetch(base + path, { redirect: "manual", headers: { cookie: `sh_session=${sid}` } }); return { status: r.status, body: html(await r.text()) }; };
const post = async (path, fields, sid = "sess") => {
  as(sid);
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_session=${sid}`, "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
const who = (n, g, c) => ({ gtawId: g, characterId: c, name: n, userId: null });
const make = (slug, fields, questions = []) =>
  ops.createRegistration(client, ownerId, guildId, { slug, title: slug, fee: 0, capacity: null, shiftId: null, open: true, sponsorsOpen: false, sponsorMin: null, booths: null, maxEntries: 3, judging: "none", voteOpensAt: null, voteClosesAt: null, voteFee: 0, ...fields }, questions).value;
await fetch(base + "/");

// ---- An entry paid for twice ------------------------------------------------------------------------
const race = make("race", { fee: 500 });
let out = await ops.enter(client, guildId, "race", who("Ann Lee", 11, 101), {});
const annEntry = reg.entriesFor(race.id, 101)[0];
db.prepare("UPDATE registration_payments SET created_at = created_at - 3600000").run();
out = await ops.pay(guildId, "race", 101, annEntry.id);
check(bank.links.length === 2, "two links for the same entry", bank.links.length);
pays("pay-1", "Ann Lee", "111111");
pays("pay-2", "Ann Lee", "111111");
await sweepDonations(client);
let owed = refunds.listRefunds(guildId).filter((r) => r.status === "owed");
check(owed.length === 1 && owed[0].cause === "paid-twice" && owed[0].amount === 500 && owed[0].payerRouting === "111111" && owed[0].kind === "entry", "paying twice notes $500 owed back, with the account that paid", JSON.stringify(owed));
await sweepDonations(client);
check(refunds.listRefunds(guildId).length === 1, "and only once, however often the bank is read");

// ---- A paid entry cancelled by staff ------------------------------------------------------------------
out = await ops.enter(client, guildId, "race", who("Bo Diaz", 12, 102), {});
const boEntry = reg.entriesFor(race.id, 102)[0];
pays(bank.links.at(-1).id, "Bo Diaz", "222222");
await sweepDonations(client);
let res = await post(`/registrations/entries/${boEntry.id}/cancel`, {});
const boRefund = refunds.listRefunds(guildId).find((r) => r.cause === "cancelled");
check(boRefund && boRefund.amount === 500 && boRefund.paymentId === bank.links.at(-1).id && boRefund.payerRouting === null && /Treasury → Refunds/.test(res.flash), "cancelling a paid entry notes it owed, and says where", res.flash);

// ---- Paid votes: late, and for a hidden entry ----------------------------------------------------------
const calf = make("calf", { judging: "vote", voteFee: 100 }, TEMPLATES.naming.questions);
const q = forms.questionsFor(calf.id)[0];
await ops.enter(client, guildId, "calf", who("Cy Moss", 13, 103), { [`q${q.id}`]: "Clover" });
await ops.enter(client, guildId, "calf", who("Dee Park", 14, 104), { [`q${q.id}`]: "Daisy" });
const [clover, daisy] = reg.listEntries(calf.id).sort((a, b) => a.number - b.number);
judging.openVotingNow(client, ownerId, reg.getRegistration(calf.id));
await judging.buyVotes(guildId, "calf", { ...who("Eve Ruiz", 15, 105) }, clover.id, "4", false);
const eveLink = bank.links.at(-1).id;
pays(eveLink, "Eve Ruiz", "555555");
await judging.buyVotes(guildId, "calf", { ...who("Fin Odum", 16, 106) }, daisy.id, "2", false);
const finLink = bank.links.at(-1).id;
await sweepDonations(client);
judging.closeVotingNow(client, ownerId, reg.getRegistration(calf.id));
pays(finLink, "Fin Odum", "666666", new Date(Date.now() + 1000));
await sweepDonations(client);
const late = refunds.listRefunds(guildId).find((r) => r.cause === "late");
check(late && late.amount === 200 && late.payerRouting === "666666" && late.kind === "votes", "votes paid after voting closed are noted owed", JSON.stringify(late));
const givenEve = donationForms.donorYear(guildId, donationForms.currentYear(), "char:105")?.total;
check(givenEve === 400, "Eve's $400 counts to her giving", givenEve);
res = await post(`/registrations/entries/${clover.id}/hide`, {});
const hidden = refunds.listRefunds(guildId).find((r) => r.cause === "hidden");
check(hidden && hidden.amount === 400 && hidden.paymentId === eveLink && /Treasury → Refunds/.test(res.flash), "hiding an entry notes its paid votes owed back", res.flash);
res = await post(`/registrations/entries/${clover.id}/show`, {});
check(refunds.getRefund(hidden.id) === null && db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'refund.no-longer-owed'").get().n === 1, "showing it again takes it off the list, since the votes count again");
res = await post(`/registrations/entries/${clover.id}/hide`, {});
check(refunds.listRefunds(guildId).filter((r) => r.cause === "hidden" && r.status === "owed").length === 1, "hiding it again notes it owed afresh", JSON.stringify(refunds.listRefunds(guildId).filter((r) => r.cause === "hidden")));

// ---- The Refunds page -------------------------------------------------------------------------------------
let page = await get("/treasury/refunds");
const owedNow = refunds.listRefunds(guildId).filter((r) => r.status === "owed");
check(page.status === 200 && page.body.includes(`Owed (${owedNow.length}, $1,600)`) && page.body.includes("Paid twice") && page.body.includes("Cancelled after paying") && page.body.includes("Paid too late to count"), "the Refunds page lists what's owed, with the total", `${owedNow.length} ${page.body.match(/Owed[^<]*/)?.[0]}`);
check(page.body.includes(`/registrations/${race.id}#entry-${annEntry.id}`), "each one links to where it came from");
page = await get("/dashboard");
check(new RegExp(`Refunds[\\s\\S]{0,200}>${owedNow.length}<`).test(page.body), "the menu badges how many are owed", page.body.match(/Refunds[\s\S]{0,200}/)?.[0]);
page = await get("/treasury/refunds", "finn");
check(page.status === 403 || !page.body.includes("Refund through Fleeca"), "somebody without payroll access can't send refunds");

// ---- Sending through Fleeca ----------------------------------------------------------------------------------
const annRefund = refunds.listRefunds(guildId).find((r) => r.cause === "paid-twice");
res = await post(`/treasury/refunds/${annRefund.id}/send`, { routing: "" });
check(/Tick the box/.test(res.flash) && bank.transfers.length === 0, "sending needs the box ticked", res.flash);
bank.failNext = true;
res = await post(`/treasury/refunds/${annRefund.id}/send`, { routing: "", confirm: "1" });
check(/transfer failed: Insufficient funds/.test(res.flash) && refunds.getRefund(annRefund.id).status === "owed" && bank.transfers.length === 0, "a failed transfer leaves it owed, saying why", res.flash);
res = await post(`/treasury/refunds/${annRefund.id}/send`, { routing: "", confirm: "1" });
const sent = refunds.getRefund(annRefund.id);
check(/Sent \*\*\$500\*\*/.test(res.flash) && sent.status === "refunded" && sent.how === "fleeca" && sent.transferId && bank.transfers.at(-1).routing === "111111" && bank.transfers.at(-1).amount === 500, "sent back to the account that paid", res.flash + JSON.stringify(bank.transfers));
check(/Refund from .*: Ann Lee paid twice/.test(bank.transfers.at(-1).description), "the transfer says what it's for", bank.transfers.at(-1).description);
res = await post(`/treasury/refunds/${annRefund.id}/send`, { routing: "", confirm: "1" });
check(/already been refunded/.test(res.flash) && bank.transfers.length === 1, "it can't be sent twice", res.flash);
res = await post(`/treasury/refunds/${boRefund.id}/send`, { routing: "", confirm: "1" });
check(refunds.getRefund(boRefund.id).status === "refunded" && bank.transfers.at(-1).routing === "222222", "with no routing on file, it's found from the bank's own record of the payment", res.flash);
res = await post(`/treasury/refunds/${late.id}/send`, { routing: "not a number", confirm: "1" });
check(/doesn't look like a routing number/.test(res.flash), "a typed routing number is checked", res.flash);
res = await post(`/treasury/refunds/${late.id}/send`, { routing: "", confirm: "1" });
check(refunds.getRefund(late.id).status === "refunded" && forms.getVoteBuy(forms.voteBuysOf(calf.id, 16)[0].id).status === "refunded", "refunded votes are marked refunded", res.flash);
check(db.prepare(`SELECT refunded_at FROM donations WHERE payment_id = '${finLink}'`).get()?.refunded_at > 0 && donationForms.donorYear(guildId, donationForms.currentYear(), "char:106") === null, "and they come out of the donations and Fin's giving");

// ---- By hand, and kept -------------------------------------------------------------------------------------------
const toKeep = refunds.listRefunds(guildId).find((r) => r.cause === "hidden" && r.status === "owed");
res = await post(`/treasury/refunds/${toKeep.id}/keep`, { note: "" });
check(/Say why/.test(res.flash), "keeping one needs a reason", res.flash);
res = await post(`/treasury/refunds/${toKeep.id}/keep`, { note: "She asked us to keep it as a donation" });
check(refunds.getRefund(toKeep.id).status === "kept" && db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'refund.kept'").get().n === 1, "kept, with the reason, in the audit log", res.flash);
const cash = refunds.noteRefund({ guildId, kind: "entry", refId: boEntry.id, cause: "over", paymentId: null, amount: 500, payerName: "Bo Diaz", payerRouting: null, userId: null, reason: "Paid in cash twice" });
res = await post(`/treasury/refunds/${cash.id}/hand`, { note: "Cash back at the start line" });
check(refunds.getRefund(cash.id).how === "hand" && refunds.getRefund(cash.id).note === "Cash back at the start line", "marked refunded by hand, with how", res.flash);
page = await get("/treasury/refunds");
check(page.body.includes("Nothing's owed back.") && page.body.includes("Refunded through Fleeca") && page.body.includes("Refunded by hand") && page.body.includes("Kept"), "everything settled shows below, with what happened");

{
  const { chromium } = await needBrowser(fails);
  const browser = await chromium.launch();
  // A fresh one to show, owed.
  refunds.noteRefund({ guildId, kind: "entry", refId: annEntry.id, cause: "paid-twice", paymentId: "pay-x", amount: 500, payerName: "Ann Lee", payerRouting: "111111", userId: null, reason: "Ann Lee paid twice for race" });
  for (const [name, opts] of [["refunds", { viewport: { width: 1400, height: 1600 }, deviceScaleFactor: 2 }], ["refunds-phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
    as("sess");
    const ctx = await browser.newContext(opts);
    await ctx.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
    const tab = await ctx.newPage();
    await tab.goto(origin + "/treasury/refunds");
    if (name === "refunds-phone") check(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "phone: no sideways scroll on the Refunds page");
    await tab.screenshot({ path: `${S}/${name}.png`, fullPage: true });
    await ctx.close();
  }
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
