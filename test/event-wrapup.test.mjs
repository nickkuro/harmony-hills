/** An event's wrap-up: who worked it, what it raised, who won, and a summary for a news post. */
import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/wrapup.db${f}`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002", finnId = "800000000000000001", veraId = "800000000000000002";
const port = 5421, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, member, B } = await boot({ port, dbPath: `${S}/wrapup.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const reg = await import(`${B}/db/registrationStore.js`);
const forms = await import(`${B}/db/registrationFormStore.js`);
const sponsors = await import(`${B}/db/sponsorStore.js`);
const payLinks = await import(`${B}/db/payLinkStore.js`);
const refunds = await import(`${B}/db/refundStore.js`);
const regOps = await import(`${B}/ops/registrations.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 600)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const people = { sess: ownerId, finn: finnId };
store.createWebSession({ id: "finn", guildId, userId: finnId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
const as = (sid) => { const id = people[sid]; member.id = id; member.user.id = id; member.permissions.has = () => sid === "sess"; };
const get = async (path, sid = "sess") => { as(sid); const r = await fetch(base + path, { redirect: "manual", headers: { cookie: `sh_session=${sid}` } }); return { status: r.status, body: html(await r.text()) }; };

const person = (userId, first, last, position) => {
  const a = store.createApplication({ guildId, userId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, employment_status='active' WHERE id=?").run(position, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", last, last);
};
person(ownerId, "Nick", "Kuro", "Founder");
person(finnId, "Finn", "Harlow", "Farmhand/Worker");
person(veraId, "Vera", "Lund", "Volunteer");

const DAY = 86_400_000;
const fair = store.createShift({ guildId, kind: "event", title: "Harvest Fair", description: null, location: "Harmony Hills", startsAt: Date.now() - 2 * DAY, durationMinutes: 180, createdBy: ownerId });
for (const [userId, status, asAgency] of [[finnId, "present", null], [veraId, "late", null], ["800000000000000007", "present", "LSFD"], ["800000000000000008", "absent", null]]) {
  store.setRsvp(fair.id, userId, "attending");
  store.setAttendance({ shiftId: fair.id, userId, status, minutes: 180, recordedBy: ownerId, note: null, asAgency });
}
store.toggleEventInterest(fair.id, "800000000000000009");

// A pie contest at the fair: two paid entries, paid votes, a sponsor, results out.
const pie = regOps.createRegistration(client, ownerId, guildId, { slug: "pie", title: "Pie Contest", fee: 500, capacity: null, shiftId: fair.id, open: true, sponsorsOpen: true, sponsorMin: null, booths: null, maxEntries: 1, judging: "staff", voteOpensAt: null, voteClosesAt: null, voteFee: 0, announce: false }, [{ kind: "text", label: "Your pie", help: null, required: true, options: [], public: true, max: 60 }]).value;
const q = forms.questionsFor(pie.id)[0];
const entry = (name, gtawId, pieName, place) => {
  const e = reg.addEntry({ registrationId: pie.id, guildId, gtawId, characterId: gtawId * 10, name, userId: null });
  forms.saveAnswers(e.id, new Map([[q.id, pieName]]));
  reg.markEntryPaid(e.id, { at: Date.now() - DAY, amount: 500, how: "hand", payerName: name, markedBy: ownerId });
  if (place) reg.setEntryPlace(e.id, place);
  return e;
};
const ann = entry("Ann Lee", 11, "Apple crumble", 1);
const bo = entry("Bo Diaz", 12, "Pecan", 2);
entry("Cy Moss", 13, "Cherry", null);
const buy = forms.addVoteBuy({ registrationId: pie.id, guildId, entryId: ann.id, gtawId: 21, characterId: 210, name: "Dee Park", userId: null, votes: 3, amount: 300 });
forms.markVoteBuyPaid(buy.id, { at: Date.now() - DAY, amount: 300, payerName: "Dee Park", counted: true });
const farmShop = sponsors.upsertSponsor({ registrationId: pie.id, guildId, gtawId: 31, characterId: 310, contactName: "Eve Ross", userId: null, business: "Ross Farm Shop", phone: null, amount: 2000, booth: null, notes: null });
sponsors.setSponsorStatus(farmShop.id, { status: "approved", handledBy: ownerId });
sponsors.markSponsorPaid(farmShop.id, { at: Date.now() - DAY, amount: 2000, how: "hand", payerName: "Eve Ross" });
reg.setResults(pie.id, Date.now() - DAY / 2);
// One refund still owed, for somebody who paid twice.
refunds.noteRefund({ guildId, kind: "entry", refId: bo.id, cause: "paid-twice", paymentId: "dup-1", amount: 500, payerName: "Bo Diaz", payerRouting: null, userId: null, reason: "Paid twice" });

// A payment link for the fair, with two paid through it.
const link = payLinks.createLink({ guildId, createdBy: ownerId, name: "fair-raffle", label: "Raffle ticket", amount: 250, shiftId: fair.id, donation: true });
for (const id of ["r1", "r2", "r3"]) payLinks.recordVisit(link, id);
payLinks.markPaid("r1", Date.now() - DAY, 250); payLinks.markPaid("r2", Date.now() - DAY, 250);

// ---- The page ---------------------------------------------------------------------------------------
let page = await get(`/events/${fair.id}`);
check(page.body.includes(`href="/events/${fair.id}/wrap-up"`), "the event's page links to its wrap-up once it's started");
page = await get(`/events/${fair.id}/wrap-up`);
check(page.status === 200 && page.body.includes("Wrap-up: Harvest Fair") && page.body.includes("Harmony Hills"), "the wrap-up opens", page.status);
check(page.body.includes("$4,300") , "raised: $1,500 entries + $300 votes + $2,000 sponsor + $500 links = $4,300", page.body.match(/tile green[\s\S]{0,200}/)?.[0]);
const people_ = page.body.match(/<ul class="wrap-people">[\s\S]*?<\/ul>/)?.[0] ?? "";
check(people_.includes("Finn Harlow") && people_.includes("Vera Lund") && people_.includes("late") && people_.includes("for LSFD"), "who worked it, by their names on our books, late and agency marked", people_);
check(!people_.includes("800000000000000008") && (people_.match(/<li>/g) ?? []).length === 3, "nobody who didn't come");
check(/<div class="n">2<\/div>\s*<div class="l">Worked it<\/div>/.test(page.body) && page.body.includes("4 signed up, 1 from agencies"), "the tile counts ours, and says who signed up", page.body.match(/Worked it[\s\S]{0,120}/)?.[0]);
check(page.body.includes("3 entries in, $1,500") && page.body.includes("3 paid votes, $300"), "the contest's entries and votes");
check(/1st<\/strong> Ann Lee[\s\S]*?Apple crumble/.test(page.body) && /2nd<\/strong> Bo Diaz/.test(page.body) && !/<strong>[^<]*<\/strong> Cy Moss/.test(page.body), "its winners with what they entered");
check(page.body.includes("Ross Farm Shop ($2,000)"), "its sponsors");
check(page.body.includes("/pay/fair-raffle") && page.body.includes("2 paid, $500"), "the payment links");
check(page.body.includes("One refund still to send from this event") && page.body.includes("$500 in all") && page.body.includes('href="/treasury/refunds"'), "a refund still owed is pointed out");

const summary = page.body.match(/<pre data-copy-value[^>]*>([\s\S]*?)<\/pre>/)?.[1] ?? "";
check(summary.startsWith("Harvest Fair, ") && summary.includes("at Harmony Hills."), "the summary opens with the event, when and where", summary.slice(0, 200));
check(summary.includes("Thank you to the 2 people who worked it: Finn Harlow and Vera Lund."), "thanks the people who worked it", summary);
check(summary.includes("With help from LSFD."), "and the agencies");
check(summary.includes("Together we raised $4,300: $1,500 from entries, $300 from votes, $2,000 from sponsors and $500 in payments and donations."), "says what was raised and from where", summary);
check(summary.includes("Pie Contest: 1st, Ann Lee (Apple crumble); 2nd, Bo Diaz (Pecan)."), "names the winners", summary);
check(summary.includes("Thank you to our sponsors: Ross Farm Shop."), "thanks the sponsors");

// ---- Before results, and before it's over ---------------------------------------------------------------
reg.setResults(pie.id, null);
page = await get(`/events/${fair.id}/wrap-up`);
check(page.body.includes("No results announced yet.") && !page.body.includes("1st</strong>") && !(page.body.match(/<pre data-copy-value[^>]*>([\s\S]*?)<\/pre>/)?.[1] ?? "").includes("Pie Contest:"), "no winners shown until results are out");
const later = store.createShift({ guildId, kind: "event", title: "Winter Market", description: null, location: null, startsAt: Date.now() - 30 * 60_000, durationMinutes: 240, createdBy: ownerId });
page = await get(`/events/${later.id}/wrap-up`);
check(page.status === 200 && page.body.includes("hasn't finished yet") && page.body.includes("Nobody's been recorded yet"), "an event still running says so, and that nobody's recorded");
const future = store.createShift({ guildId, kind: "event", title: "Spring Fete", description: null, location: null, startsAt: Date.now() + 5 * DAY, durationMinutes: 60, createdBy: ownerId });
check(!(await get(`/events/${future.id}`)).body.includes("/wrap-up"), "an event yet to start has no wrap-up link");

// ---- Who may open it ---------------------------------------------------------------------------------------
const meeting = store.createShift({ guildId, kind: "meeting", title: "Board meeting", description: null, location: null, startsAt: Date.now() - DAY, durationMinutes: 60, createdBy: ownerId });
check((await get(`/events/${meeting.id}/wrap-up`)).status === 404, "a meeting has no wrap-up");
check((await get(`/events/999999/wrap-up`)).status === 404, "nor an event that doesn't exist");
check((await get(`/events/${fair.id}/wrap-up`, "finn")).status === 403, "somebody without Events can't open it");

// ---- In a browser ---------------------------------------------------------------------------------------------
reg.setResults(pie.id, Date.now());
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
    await tab.goto(origin + `/events/${fair.id}/wrap-up`);
    check(await tab.locator(".copy-list button[data-copy]").isVisible(), `${theme}: the summary has a Copy button`);
    await tab.screenshot({ path: `${S}/wrapup-${theme}.png`, fullPage: true });
    await ctx.close();
  }
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await phone.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
  const ph = await phone.newPage();
  await ph.goto(origin + `/events/${fair.id}/wrap-up`);
  check(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "phone: no sideways scroll");
  check(errors.length === 0, "no script errors", errors.join(" | "));
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
