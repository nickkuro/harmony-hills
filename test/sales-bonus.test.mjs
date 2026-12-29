// The sales bonus: the balance either end of an opening, staff's count with a till
// screenshot, a share of the count for whoever worked it, and payroll on a timer.
import { S } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/sales-bonus.db${f}`, { force: true });
process.env.FLEECA_API_KEY = "test-key";

// A pretend bank: a balance, and transfers sent out.
const bank = { balance: 100_000, transfers: [] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (!u.startsWith("https://banking.gta.world/")) return realFetch(url, init);
  const json = (body) => new Response(JSON.stringify(body), { status: 200 });
  if (u.endsWith("/balance")) return json({ success: true, data: { account_name: "Harmony Hills", routing_number: "500000", balance: bank.balance } });
  if (u.endsWith("/payments")) return json({ success: true, data: [] });
  if (u.endsWith("/transfers") && init.method === "POST") {
    const { recipients } = JSON.parse(init.body);
    const data = recipients.map((r, i) => {
      bank.transfers.push(r);
      return { transfer_id: `tr-${bank.transfers.length + i}`, routing: r.routing, recipient_name: "Staff", status: "success", description: r.description };
    });
    return json({ success: true, new_balance: bank.balance, data });
  }
  return new Response("{}", { status: 404 });
};

const guildId = "910000000000000001", ownerId = "910000000000000002";
const port = 5417, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, B } = await boot({ port, dbPath: `${S}/sales-bonus.db`, guildId, ownerId, viewerId: ownerId });
const { getDatabase } = await import(`${B}/db/schema.js`);
const bonusStore = await import(`${B}/db/salesBonusStore.js`);
const ops = await import(`${B}/ops/salesBonus.js`);
const { salesBonusFor } = await import(`${B}/salesBonus.js`);
const { buildPayrollRun } = await import(`${B}/treasury.js`);
const { resolvePeriod } = await import(`${B}/periods.js`);
const db = getDatabase();
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 600)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const get = async (path) => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie: "sh_session=sess" } }); return { status: r.status, type: r.headers.get("content-type"), body: r.headers.get("content-type")?.startsWith("text") ? html(await r.text()) : "" }; };
const post = async (path, fields, file) => {
  const form = new FormData();
  form.append("_csrf", "csrf");
  for (const [k, v] of Object.entries(fields)) for (const one of [].concat(v)) form.append(k, one);
  if (file) form.append("till", new Blob([file.bytes], { type: file.type }), file.name);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess" }, body: form });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 4, 0, 0, 0, 4]), Buffer.alloc(32)]);

store.updateConfig(guildId, { treasuryPeriod: "weekly" });
const person = (userId, first, position) => {
  const a = store.createApplication({ guildId, userId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, employment_status='active', routing_number=? WHERE id=?").run(position, `6${userId.slice(-5)}`, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", "Test", "Test");
};
const ava = "910000000000000011", bo = "910000000000000012", cy = "910000000000000013";
person(ava, "Ava", "General Manager");
person(bo, "Bo", "General Manager");
person(cy, "Cy", "Store Clerk");

// Two openings last week, and a meeting that isn't one.
const last = resolvePeriod("weekly", "last");
const H = 3_600_000;
const open1 = store.createShift({ guildId, kind: "shift", title: "Saturday market", description: null, location: null, startsAt: last.start + 24 * H + 18 * H, durationMinutes: 240, createdBy: ownerId });
const open2 = store.createShift({ guildId, kind: "shift", title: "Sunday market", description: null, location: null, startsAt: last.start + 72 * H + 18 * H, durationMinutes: 240, createdBy: ownerId });
const meeting = store.createShift({ guildId, kind: "meeting", title: "Staff meeting", description: null, location: null, startsAt: last.start + 30 * H, durationMinutes: 60, createdBy: ownerId });
for (const [shift, who] of [[open1, [ava, cy]], [open2, [ava, bo, cy]], [meeting, [ava]]]) {
  for (const userId of who) store.setAttendance({ shiftId: shift.id, userId, status: "present", minutes: 240, recordedBy: ownerId, note: null });
}
store.recordDonation({ guildId, paymentId: "p1", amount: 3000, description: "Apples", payerRouting: null, payerName: "Shopper", status: "payment_successful", mode: "live", paidAt: open1.startsAt + H, flagged: false });
store.recordDonation({ guildId, paymentId: "p2", amount: 999, description: "Out of hours", payerRouting: null, payerName: "Night owl", status: "payment_successful", mode: "live", paidAt: open1.startsAt - 5 * H, flagged: false });

// ---- The share, on the pay scale --------------------------------------------------------------------
let res = await post("/treasury/rates", { position: "General Manager", shiftRate: "1000", salesShare: "30" });
check(store.getConfig(guildId).positionPay["General Manager"].salesShare === 30, "a 30% sales share is set on the pay scale", res.flash);
res = await post("/treasury/rates", { position: "Store Clerk", shiftRate: "500", salesShare: "150" });
check(/percentage from 0 to 100/.test(res.flash) && !store.getConfig(guildId).positionPay["Store Clerk"]?.salesShare, "a share over 100% is refused", res.flash);

// ---- The balance, read as each opening starts and ends ---------------------------------------------
await ops.sweepOpeningBalances(client, open1.startsAt + 60_000);
bank.balance = 112_000;
await ops.sweepOpeningBalances(client, open1.startsAt + 240 * 60_000 + 60_000);
let taken = bonusStore.getTakings(open1.id);
check(taken.startBalance === 100_000 && taken.endBalance === 112_000 && taken.endedPosted, "the balance is read at the start and the end, and the till asked for", JSON.stringify(taken));
await ops.sweepOpeningBalances(client, open2.startsAt + 20 * 60_000);
check(bonusStore.getTakings(open2.id) === null, "a start the bot missed stays unread rather than read late");
await ops.sweepOpeningBalances(client, meeting.startsAt + 60_000);
check(bonusStore.getTakings(meeting.id) === null, "a meeting isn't an opening");

// ---- Counting ------------------------------------------------------------------------------------
let page = await get("/treasury/bonus?period=" + last.key);
check(page.status === 200 && page.body.includes("2 openings haven't been counted") && page.body.includes("Count it") && page.body.includes("+$12,000"), "uncounted openings are flagged, with the balance change beside them", page.body.slice(0, 200));
res = await post(`/treasury/bonus/openings/${open1.id}/count`, { amount: "10000", note: "" });
check(/screenshot of the till/.test(res.flash) && bonusStore.getTakings(open1.id).counted === null, "a count needs a screenshot of the till", res.flash);
res = await post(`/treasury/bonus/openings/${open1.id}/count`, { amount: "10000", note: "" }, { bytes: Buffer.from("not a picture at all"), type: "image/png", name: "till.png" });
check(/PNG, JPEG or WebP/.test(res.flash), "and it has to be a picture", res.flash);
res = await post(`/treasury/bonus/openings/${open1.id}/count`, { amount: "lots", note: "" }, { bytes: PNG, type: "image/png", name: "till.png" });
check(/whole number of dollars/.test(res.flash), "the figure has to be dollars", res.flash);
res = await post(`/treasury/bonus/openings/${open1.id}/count`, { amount: "$10,000", note: "Two cash sales" }, { bytes: PNG, type: "image/png", name: "till.png" });
taken = bonusStore.getTakings(open1.id);
check(taken.counted === 10_000 && taken.hasTill && taken.countedBy === ownerId && /balance moved \+\$12,000/.test(res.flash), "counted at $10,000, with a word that the balance moved more", res.flash + JSON.stringify(taken));
res = await post(`/treasury/bonus/openings/${open2.id}/count`, { amount: "20000", note: "" }, { bytes: PNG, type: "image/png", name: "till.png" });
check(bonusStore.getTakings(open2.id).counted === 20_000, "the second is counted too", res.flash);
res = await post(`/treasury/bonus/openings/${open2.id}/count`, { amount: "20000", note: "kept the picture" });
check(bonusStore.getTakings(open2.id).note === "kept the picture" && bonusStore.getTakings(open2.id).hasTill, "a recount can keep the screenshot already there", res.flash);
const till = await get(`/treasury/bonus/openings/${open1.id}/till`);
check(till.status === 200 && till.type === "image/png", "the screenshot is shown", till.type);
page = await get(`/treasury/bonus/openings/${open1.id}`);
check(page.body.includes("$100,000") && page.body.includes("$112,000") && page.body.includes("+$12,000") && page.body.includes("$3,000") && page.body.includes("Two cash sales"), "the opening's page has both balances, the change, the payment links paid and the note");

// ---- The bonus ------------------------------------------------------------------------------------
let bonus = salesBonusFor(guildId, last.start, last.end);
check(bonus.totals.get(ava)?.amount === 6000 && bonus.totals.get(bo)?.amount === 3000 && !bonus.totals.has(cy) && bonus.uncounted === 0, "Ava earns 30% of Saturday and half of 30% of Sunday; Bo half of Sunday's; the clerk nothing", JSON.stringify([...bonus.totals.values()]));
let run = buildPayrollRun(guildId, last);
const avaLine = run.payable.find((line) => line.userId === ava);
const bonusPart = avaLine?.components.find((part) => part.label === "Sales bonus");
check(bonusPart?.amount === 6000 && /30% of the counted takings of 2 openings, shared/.test(bonusPart.detail) && avaLine.amount === 2 * 1000 + 6000, "payroll pays it as its own line, on top of shift pay", JSON.stringify(avaLine?.components));
res = await post("/treasury/bonus/settings", { kinds: "shift", split: "0", auto: "off", delay_hours: "24" });
check(salesBonusFor(guildId, last.start, last.end).totals.get(ava)?.amount === 9000, "set so each takes the full share, Ava's Sunday is 30% of it", res.flash);
await post("/treasury/bonus/settings", { kinds: "shift", split: "1", auto: "off", delay_hours: "24" });
page = await get("/treasury/bonus?period=" + last.key);
check(page.body.includes("$6,000") && page.body.includes("$30,000") && !page.body.includes("haven't been counted"), "the page has each person's bonus and the counted takings");

// ---- Payroll on a timer ---------------------------------------------------------------------------
res = await post("/treasury/bonus/settings", { kinds: "shift", split: "1", auto: "draft", delay_hours: "24" });
check(/first automatic run is for/.test(res.flash) && bonusStore.getSalesBonusSettings(guildId).autoLastPeriod === last.key, "turning it on leaves the week already over alone", res.flash);
const later = last.end + 25 * H;
await ops.sweepAutoPayroll(client, later);
check(store.getPayrollRuns(guildId, 10).length === 0, "so nothing is drafted for it");
db.prepare("UPDATE sales_bonus_settings SET auto_last_period = NULL").run();
await ops.sweepAutoPayroll(client, last.end + 2 * H);
check(store.getPayrollRuns(guildId, 10).length === 0, "and nothing runs before the wait is over");
await ops.sweepAutoPayroll(client, later);
let runs = store.getPayrollRuns(guildId, 10);
check(runs.length === 1 && runs[0].state === "draft" && runs[0].periodKey === last.key && runs[0].totalAmount === run.totalAmount, "after the wait, the week's run is drafted with the bonus in it", JSON.stringify(runs));
await ops.sweepAutoPayroll(client, later + 5 * 60_000);
check(store.getPayrollRuns(guildId, 10).length === 1, "once only");
check((await ops.runAutomatically(client, guildId, last, "pay")) === "left the open draft", "a period with a draft open is left to whoever has it");
store.deleteDraftRun(runs[0].id);
const outcome = await ops.runAutomatically(client, guildId, last, "pay");
runs = store.getPayrollRuns(guildId, 10);
check(outcome === "sent" && runs[0].state === "paid" && bank.transfers.some((t) => t.amount === avaLine.amount), "set to send, it pays the run through Fleeca", outcome + JSON.stringify(bank.transfers));
res = await post(`/treasury/bonus/openings/${open1.id}/count`, { amount: "50000", note: "" });
check(/has been paid/.test(res.flash) && bonusStore.getTakings(open1.id).counted === 10_000, "once the week is paid, its counts can't change", res.flash);

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
