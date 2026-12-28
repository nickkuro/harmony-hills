/** The monthly money report: in by source, out by payroll and spending, the year so far, and the CSV. */
import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/money.db${f}`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002", finnId = "800000000000000001";
const port = 5431, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, handle, member, B } = await boot({ port, dbPath: `${S}/money.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const report = await import(`${B}/moneyReport.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 600)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const people = { sess: ownerId, finn: finnId };
store.createWebSession({ id: "finn", guildId, userId: finnId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
const as = (sid) => { const id = people[sid]; member.id = id; member.user.id = id; member.permissions.has = () => sid === "sess"; };
const get = async (path, sid = "sess") => { as(sid); const r = await fetch(base + path, { redirect: "manual", headers: { cookie: `sh_session=${sid}` } }); return { status: r.status, type: r.headers.get("content-type"), disposition: r.headers.get("content-disposition"), body: html(await r.text()) }; };

store.updateConfig(guildId, { treasuryPeriod: "monthly" });
const a = store.createApplication({ guildId, userId: finnId, track: "paid", workspaceMode: "private_thread" });
db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position='Store Clerk', employment_status='active' WHERE id=?").run(a.id);

// November 2026, in full; and a little of October for the trend.
const nov = (day, hour = 12) => Date.UTC(2026, 10, day, hour);
let n = 0;
const pay = (amount, at, extra = {}) => {
  const id = extra.id ?? `pay-${++n}`;
  store.recordDonation({ guildId, paymentId: id, amount, description: extra.description ?? null, payerRouting: null, payerName: extra.payer ?? "Someone", status: "payment_successful", mode: extra.mode ?? "live", paidAt: at, flagged: false });
  return id;
};
pay(1000, nov(2), { payer: "Ann Lee", description: "For the goats" });
pay(500, nov(3), { payer: "=HYPERLINK(\"x\")" });
const gift = pay(250, nov(4)); db.prepare("INSERT INTO pay_link_payments (payment_id, link_id, guild_id, amount, donation, created_at, paid_at) VALUES (?, 1, ?, 250, 1, ?, ?)").run(gift, guildId, nov(4), nov(4));
const sale = pay(400, nov(5)); db.prepare("INSERT INTO pay_link_payments (payment_id, link_id, guild_id, amount, donation, created_at, paid_at) VALUES (?, 2, ?, 400, 0, ?, ?)").run(sale, guildId, nov(5), nov(5));
db.pragma("foreign_keys = OFF");
const entry = pay(300, nov(6)); db.prepare("INSERT INTO registration_payments (payment_id, entry_id, guild_id, link, amount, created_at, paid_at) VALUES (?, 1, ?, 'x', 300, ?, ?)").run(entry, guildId, nov(6), nov(6));
const vote = pay(200, nov(7)); db.prepare("INSERT INTO registration_vote_payments (payment_id, buy_id, guild_id, link, amount, created_at, paid_at) VALUES (?, 1, ?, 'x', 200, ?, ?)").run(vote, guildId, nov(7), nov(7));
const sponsor = pay(2000, nov(8)); db.prepare("INSERT INTO sponsor_payments (payment_id, sponsor_id, guild_id, link, amount, created_at, paid_at) VALUES (?, 1, ?, 'x', 2000, ?, ?)").run(sponsor, guildId, nov(8), nov(8));
const order = pay(5000, nov(9)); db.prepare("INSERT INTO partner_order_payments (payment_id, order_id, guild_id, link, amount, made_by, created_at, paid_at) VALUES (?, 1, ?, 'x', 5000, ?, ?, ?)").run(order, guildId, ownerId, nov(9), nov(9));
db.pragma("foreign_keys = ON");
// Not counted: a sandbox payment, a refunded one, and December's.
pay(9999, nov(10), { mode: "sandbox" });
const refunded = pay(700, nov(11)); db.prepare("UPDATE donations SET refunded_at = ? WHERE payment_id = ?").run(nov(12), refunded);
pay(123, Date.UTC(2026, 11, 1, 0, 0));
pay(800, Date.UTC(2026, 9, 15)); // October

// Out: a payroll run paid in November, spending against the budget, a reimbursement.
db.prepare(`INSERT INTO payroll_runs (guild_id, period, period_key, period_start, period_end, total_amount, headcount, created_by, created_at, state, paid_at)
            VALUES (?, 'monthly', '2026-10', ?, ?, 3000, 4, ?, ?, 'paid', ?)`).run(guildId, Date.UTC(2026, 9, 1), Date.UTC(2026, 10, 1), ownerId, nov(1), nov(2));
db.prepare(`INSERT INTO payroll_runs (guild_id, period, period_key, period_start, period_end, total_amount, headcount, created_by, created_at, state)
            VALUES (?, 'monthly', '2026-11', ?, ?, 9999, 4, ?, ?, 'draft')`).run(guildId, Date.UTC(2026, 10, 1), Date.UTC(2026, 11, 1), ownerId, nov(20));
store.setBudgetTarget({ guildId, category: "Feed", amount: 1000, setBy: ownerId });
store.setBudgetTarget({ guildId, category: "Fuel", amount: 500, setBy: ownerId });
store.recordExpense({ guildId, amount: 1200, category: "Feed", description: "Hay", paidTo: "Ross Farm Shop", receiptUrl: null, spentAt: nov(10), recordedBy: ownerId });
const reimb = store.recordExpense({ guildId, amount: 150, category: "Tools", description: "Gloves", paidTo: "Finn", receiptUrl: null, spentAt: nov(12), recordedBy: ownerId });
db.prepare(`INSERT INTO reimbursements (guild_id, user_id, record_id, name, amount, category, description, spent_at, status, paid_by, paid_at, paid_how, expense_id, created_at)
            VALUES (?, ?, ?, 'Finn', 150, 'Tools', 'Gloves', ?, 'paid', ?, ?, 'hand', ?, ?)`).run(guildId, finnId, a.id, nov(12), ownerId, nov(13), reimb.id, nov(12));
// Refunds: one sent in November, one still owed.
db.prepare(`INSERT INTO refunds (guild_id, kind, ref_id, cause, payment_id, amount, reason, status, how, settled_by, settled_at, created_at)
            VALUES (?, 'entry', 1, 'paid-twice', ?, 700, 'twice', 'refunded', 'hand', ?, ?, ?)`).run(guildId, refunded, ownerId, nov(12), nov(11));
db.prepare(`INSERT INTO refunds (guild_id, kind, ref_id, cause, payment_id, amount, reason, status, created_at)
            VALUES (?, 'votes', 1, 'late', 'late-1', 100, 'late', 'owed', ?)`).run(guildId, nov(20));

// ---- The arithmetic ----------------------------------------------------------------------------------------
const month = report.parseMonth("2026-11");
const r = report.buildMonthReport(guildId, month);
const source = Object.fromEntries(r.bySource.map((row) => [row.source, row.total]));
check(r.in === 9650, "in: every live, successful, unrefunded November payment", r.in);
check(source.donation === 1500 && source["paylink-gift"] === 250 && source["paylink-sale"] === 400 && source.entry === 300 && source.vote === 200 && source.sponsor === 2000 && source.order === 5000, "each put down to what it paid for", JSON.stringify(source));
check(r.given === 250 + 2000, "given: gift links and sponsors only; at the market, entries, votes, direct payments and orders are sales", r.given);
check(r.payrollTotal === 3000 && r.payroll.length === 1, "payroll: the run paid in November, not the draft", r.payrollTotal);
check(r.expensesTotal === 1350 && r.out === 4350 && r.net === 5300, "out is payroll and spending; net is in less out", `${r.expensesTotal} ${r.out} ${r.net}`);
const feed = r.expenses.find((line) => line.category === "Feed"), fuel = r.expenses.find((line) => line.category === "Fuel");
check(feed.target === 1000 && feed.spent === 1200 && fuel && fuel.spent === 0 && fuel.target === 500, "spending set against the monthly budget, unspent lines kept", JSON.stringify(r.expenses));
check(r.reimbursed.count === 1 && r.reimbursed.total === 150, "reimbursements paid, counted among the spending");
check(r.refunds.sent === 1 && r.refunds.sentTotal === 700 && r.refunds.owedNow === 1 && r.refunds.owedTotal === 100, "refunds sent this month, and still owed");
const trend = Object.fromEntries(r.trend.map((row) => [row.bounds.key, row]));
check(r.trend.length === 2 && r.trend.at(-1).bounds.key === "2026-11" && trend["2026-10"].in === 800 && trend["2026-11"].in === 9650, "the trend: the year to November, oldest first, from the first month with money", r.trend.map((row) => `${row.bounds.key}:${row.in}`).join(" "));
check(report.parseMonth("2026-13") === null && report.parseMonth("nope") === null && report.parseMonth("2026-02").end === Date.UTC(2026, 2, 1), "months are read carefully");

// ---- The page ------------------------------------------------------------------------------------------------
let page = await get("/treasury/report?month=2026-11");
check(page.status === 200 && page.body.includes("Money in November 2026"), "the page opens", page.status);
check(page.body.includes("$9,650") && page.body.includes("$4,350") && page.body.includes("$5,300"), "in, out and net on the tiles");
check(page.body.includes("Wholesale orders") && page.body.includes("Payment links (sales)") && page.body.includes("Sponsors"), "in by source");
check(/Feed[\s\S]{0,200}budget \$1,000[\s\S]{0,120}\$200 over/.test(page.body), "an overspent line says by how much");
check(page.body.includes("One refund sent this month, $700: already taken off what came in") && page.body.includes("One refund still to send, $100"), "refunds explained");
check(page.body.includes("Spending includes 1 reimbursement paid back to staff, $150"), "reimbursements explained");
check(page.body.includes('href="/treasury/report?month=2026-10"') && page.body.includes('href="/treasury/report?month=2026-12"'), "back and on a month");
check(page.body.includes('href="/treasury/report.csv?month=2026-11"'), "and the spreadsheet");
page = await get("/treasury/report");
const thisMonth = report.monthOf(Date.now());
check(page.body.includes(`Money in ${thisMonth.label}`) && page.body.includes("isn't over yet") && !page.body.includes(`${report.nextMonth(thisMonth).label} →`), "with no month, this month so far, and no going on into the future");
page = await get("/treasury/report?month=2099-01");
check(page.body.includes(`Money in ${thisMonth.label}`), "a month in the future shows this one instead");
check((await get("/treasury/report", "finn")).status === 403, "somebody without Payroll can't open it");
check((await get("/treasury/report.csv?month=2026-11", "finn")).status === 403, "nor download it");
page = await get("/dashboard");
check(page.body.includes('href="/treasury/report"'), "it's on the Treasury menu");

// ---- The spreadsheet ---------------------------------------------------------------------------------------------
const csv = await get("/treasury/report.csv?month=2026-11");
check(csv.status === 200 && /text\/csv/.test(csv.type) && /money-2026-11\.csv/.test(csv.disposition), "the CSV downloads, named for the month", `${csv.type} ${csv.disposition}`);
const lines = csv.body.trim().split("\r\n");
check(lines[0] === "Date (UTC),Direction,Kind,Who,What,Amount,Reference", "with a header", lines[0]);
check(lines.some((line) => line.startsWith("2026-11-02 12:00,In,Direct payments,Ann Lee,For the goats,1000,")), "a line per payment in", lines.slice(1, 4).join(" | "));
check(lines.some((line) => line.includes("Out,Payroll,4 people,\"Payroll run #1, 2026-10\",-3000")), "payroll runs going out", lines.find((line) => line.includes("Payroll")));
check(lines.some((line) => line.includes("Out,Feed,Ross Farm Shop,Hay,-1200")), "spending going out");
check(lines.some((line) => line.includes(`'=HYPERLINK`)) && !lines.some((line) => /,=HYPERLINK/.test(line)), "a payer name that looks like a formula can't run as one");
check(!lines.some((line) => line.includes("9999") || line.includes(",700,") || line.includes(",123,")), "nothing that isn't counted");
check(lines.at(-1) === ",,Net,,,5300," && lines.includes(",,Total in,,,9650,"), "totals at the foot", lines.slice(-3).join(" | "));
const dates = lines.slice(1).filter((line) => /^2026/.test(line)).map((line) => line.slice(0, 16));
check(dates.every((value, index) => index === 0 || dates[index - 1] <= value), "in date order");

// ---- In a browser ---------------------------------------------------------------------------------------------------
{
  const { chromium } = await needBrowser(fails);
  const browser = await chromium.launch();
  as("sess");
  const errors = [];
  for (const theme of ["dark", "light"]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await ctx.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: theme, url: origin }]);
    const tab = await ctx.newPage();
    tab.on("pageerror", (e) => errors.push(e.message));
    await tab.goto(origin + "/treasury/report?month=2026-11");
    await tab.screenshot({ path: `${S}/money-report-${theme}.png`, fullPage: true });
    await ctx.close();
  }
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await phone.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
  const ph = await phone.newPage();
  await ph.goto(origin + "/treasury/report?month=2026-11");
  check(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "phone: no sideways scroll");
  await ph.screenshot({ path: `${S}/money-report-phone.png`, fullPage: true });
  check(errors.length === 0, "no script errors", errors.join(" | "));
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
