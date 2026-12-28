import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/regextras.db${f}`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002";
const port = 5401, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, B } = await boot({ port, dbPath: `${S}/regextras.db`, guildId, ownerId, viewerId: ownerId });
// Harmony Hills seeds no 5K; these checks borrow its page, made here.
await (await import("./support/market.mjs")).seedPaidEvent(B, guildId);
const reg = await import(`${B}/db/registrationStore.js`);
const forms = await import(`${B}/db/registrationFormStore.js`);
const ops = await import(`${B}/ops/registrations.js`);
const judging = await import(`${B}/ops/registrationJudging.js`);
const announce = await import(`${B}/ops/registrationAnnounce.js`);
const publicStore = await import(`${B}/db/publicStore.js`);
const site = await import(`${B}/db/siteStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };

// A channel that keeps what's posted to it.
const posted = [];
store.updateConfig(guildId, { eventPublicChannelId: "700000000000000009" });
client.channels.fetch = async (id) => (id === "700000000000000009" ? { id, isTextBased: () => true, send: async (p) => { posted.push(p); return {}; } } : null);

const get = async (path, cookie = "sh_session=sess") => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie } }); return { status: r.status, type: r.headers.get("content-type"), body: html(await r.text()), raw: r }; };
const post = async (path, fields) => {
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
for (const [name, gtawId, id, first, last] of [["ann", 11, 101, "Ann", "Lee"], ["bo", 12, 102, "Bo", "Diaz"], ["cy", 13, 103, "Cy", "Moss"]]) {
  publicStore.createPublicSession({ id: `pub-${name}`, guildId, gtawId, username: name, characters: [{ id, firstname: first, lastname: last }], characterId: id, csrfToken: "p", expiresAt: Date.now() + 3600_000 });
}
const who = (n, g, c) => ({ gtawId: g, characterId: c, name: n, userId: null });
await fetch(base + "/");

// ---- The paid vote contest template ------------------------------------------------------------------------
let page = await get("/registrations?template=fundraiser");
check(page.body.includes("Paid vote contest") && /name="voteFee"[^>]*value="100"/.test(page.body) && /name="approveEntries"[^>]*checked/.test(page.body) && /name="announce"[^>]*checked/.test(page.body), "the Paid vote contest template fills in a $100 vote, entries checked first, and announcing");
let res = await post("/registrations/new", { template: "fundraiser", title: "Best Scarecrow", slug: "scarecrow", fee: "0", maxEntries: "1", judging: "vote", open: "1", capacity: "", shiftId: "", sponsorMin: "", booths: "", voteFee: "100", approveEntries: "1", announce: "1" });
const crow = reg.registrationBySlug(guildId, "scarecrow");
check(crow && crow.approveEntries && crow.announce && crow.voteFee === 100 && forms.questionsFor(crow.id).map((q) => q.kind).join(",") === "text,image", "made it, with its questions", res.flash);
site.createSitePage({ guildId, slug: "scarecrow", title: "Best Scarecrow", published: site.getSitePage(guildId, "5k").published.replace(/"registration":"5k"/g, '"registration":"scarecrow"').replace(/"sponsor"/g, '"text"') });
const q = forms.questionsFor(crow.id)[0];

// ---- Checking entries first ----------------------------------------------------------------------------
let out = await ops.enter(client, guildId, "scarecrow", who("Ann Lee", 11, 101), { [`q${q.id}`]: "Mr Straw" });
check(out.ok && out.notes.some((n) => /once staff have checked it/.test(n)), "entering says it shows once checked", JSON.stringify(out));
await ops.enter(client, guildId, "scarecrow", who("Bo Diaz", 12, 102), { [`q${q.id}`]: "=HYPERLINK(\"x\")" });
await ops.enter(client, guildId, "scarecrow", who("Cy Moss", 13, 103), { [`q${q.id}`]: "Crow, \"the\" Scarer" });
const [ann, bo, cy] = reg.listEntries(crow.id).sort((a, b) => a.number - b.number);
check(ann.needsApproval && ann.approvedAt === null && !judging.standing(ann), "entries wait to be checked");
page = await get("/scarecrow", "sh_public=pub-ann");
check(page.body.includes("Waiting for staff to check it"), "the entrant sees theirs is waiting");
page = await get("/dashboard");
check(/Registrations[\s\S]{0,200}>3</.test(page.body), "the menu badges the entries waiting", page.body.match(/Registrations[\s\S]{0,200}/)?.[0]);
page = await get(`/registrations/${crow.id}`);
check(page.body.includes("Waiting to be checked") && page.body.includes(`/registrations/entries/${ann.id}/approve`) && page.body.includes("Approve all 3 waiting"), "the dashboard marks them, with Approve and Approve all");
res = await post(`/registrations/entries/${ann.id}/approve`, {});
check(reg.getEntry(ann.id).approvedAt !== null && /on the website now/.test(res.flash), "approved one", res.flash);
judging.openVotingNow(client, ownerId, reg.getRegistration(crow.id));
page = await get("/scarecrow", "sh_public=pub-cy");
check(page.body.includes("Mr Straw") && !page.body.includes("HYPERLINK") && !page.body.includes("Scarer"), "only the approved entry is on the ballot");
res = await post(`/registrations/${crow.id}/approve-all`, {});
check(/Approved 2 entries/.test(res.flash) && reg.listEntries(crow.id).every((e) => e.approvedAt !== null), "the rest approved at once", res.flash);
check(judging.ballot(reg.getRegistration(crow.id)).length === 3, "and all three are on the ballot");

// Editing an approved entry sends it back to be checked (in a contest still taking entries).
const pie = ops.createRegistration(client, ownerId, guildId, { slug: "pie", title: "Pie Contest", fee: 0, capacity: null, shiftId: null, open: true, sponsorsOpen: false, sponsorMin: null, booths: null, maxEntries: 1, judging: "staff", voteOpensAt: null, voteClosesAt: null, voteFee: 0, approveEntries: true, announce: false }, [{ kind: "text", label: "Pie", help: null, required: true, options: [], public: true, max: 60 }]).value;
const pq = forms.questionsFor(pie.id)[0];
await ops.enter(client, guildId, "pie", who("Ann Lee", 11, 101), { [`q${pq.id}`]: "Apple" });
const pieAnn = reg.entriesFor(pie.id, 101)[0];
judging.approveEntry(client, ownerId, pieAnn);
out = await ops.editEntry(client, guildId, "pie", who("Ann Lee", 11, 101), pieAnn.id, { [`q${pq.id}`]: "Rude word pie" });
check(out.ok && reg.getEntry(pieAnn.id).approvedAt === null && out.notes.some((n) => /check it again/.test(n)), "changing an approved entry sends it back to be checked", JSON.stringify(out));
res = await post(`/registrations/${pie.id}/edit`, { title: "Pie Contest", slug: "pie", fee: "0", maxEntries: "1", judging: "staff", open: "1", capacity: "", shiftId: "", sponsorMin: "", booths: "", voteFee: "" });
check(reg.getEntry(pieAnn.id).approvedAt !== null && /1 waiting is shown now/.test(res.flash), "turning checking off shows whatever was waiting", res.flash);

// ---- Announcing in Discord ---------------------------------------------------------------------------------
await announce.sweepRegistrationAnnouncements(client);
check(posted.length === 1 && posted[0].embeds[0].toJSON().title === "🗳️ Voting is open: Best Scarecrow" && /costs \*\*\$100\*\*/.test(posted[0].embeds[0].toJSON().description), "voting opening is announced, with the price", JSON.stringify(posted[0]?.embeds?.[0]));
const button = posted[0].components[0].toJSON().components[0];
check(button.url === `http://localhost:${port}/scarecrow` && button.label === "Vote on the website", "with a button to the page that shows it", JSON.stringify(button));
await announce.sweepRegistrationAnnouncements(client);
check(posted.length === 1, "and only once");
reg.setVoting(crow.id, Date.now() - 3 * 86400_000, Date.now() + 3600_000);
await announce.sweepRegistrationAnnouncements(client);
check(posted.length === 2 && /One day left to vote/.test(posted[1].embeds[0].toJSON().title), "its last day is announced", posted[1]?.embeds?.[0]?.toJSON().title);
await announce.sweepRegistrationAnnouncements(client);
check(posted.length === 2, "once");
judging.closeVotingNow(client, ownerId, reg.getRegistration(crow.id));
await judging.buyVotes; // nobody bought votes: place by hand for the results
judging.setPlace(client, ownerId, reg.getEntry(cy.id), 1);
res = await post(`/registrations/${crow.id}/results/announce`, {});
check(posted.length === 3 && /The results: Best Scarecrow/.test(posted[2].embeds[0].toJSON().title) && /Crow, “?"?the/.test(posted[2].embeds[0].toJSON().description) && /posted in Discord too/.test(res.flash), "the results are announced", res.flash + JSON.stringify(posted[2]?.embeds?.[0]));
res = await post(`/registrations/${crow.id}/results/withdraw`, {});
res = await post(`/registrations/${crow.id}/results/announce`, {});
check(posted.length === 4, "taken down and announced again, they're posted again");
await announce.sweepRegistrationAnnouncements(client);
check(posted.length === 4, "nothing more once the results are out");
const quiet = ops.createRegistration(client, ownerId, guildId, { slug: "quiet", title: "Quiet", fee: 0, capacity: null, shiftId: null, open: true, sponsorsOpen: false, sponsorMin: null, booths: null, maxEntries: 1, judging: "vote", voteOpensAt: Date.now() - 1000, voteClosesAt: null, voteFee: 0, announce: false }).value;
await announce.sweepRegistrationAnnouncements(client);
check(posted.length === 4 && quiet, "a contest that isn't announced isn't");

// ---- The spreadsheet ---------------------------------------------------------------------------------------
page = await get(`/registrations/${crow.id}/entries.csv`);
const lines = page.body.trim().split(/\r\n/);
check(page.type?.startsWith("text/csv") && /attachment; filename="scarecrow-entries.csv"/.test(page.raw.headers.get("content-disposition")), "the entries download as a CSV file");
check(lines[0] === "Number,Entrant,Discord ID,Status,Paid,Paid how,Entered (UTC),Votes,Place,Hidden,Approved,Your entry,A picture", "a column for everything, and one per question", lines[0]);
check(lines[1].startsWith("1,Ann Lee,,In,0,free,") && lines[1].includes(",Mr Straw,"), "a row per entry", lines[1]);
check(lines[2].includes(`"'=HYPERLINK(""x"")"`), "a formula is never run by the spreadsheet", lines[2]);
check(lines[3].includes(`"Crow, ""the"" Scarer"`) && /,1,,Yes,/.test(lines[3]), "commas and quotes kept whole; the place shows", lines[3]);
page = await get(`/registrations/${crow.id}/entries.csv`, "sh_public=pub-ann");
check(page.status !== 200 || !page.body.includes("Mr Straw"), "visitors can't download it");

{
  const { chromium } = await needBrowser(fails);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 2400 }, deviceScaleFactor: 2 });
  await ctx.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
  const tab = await ctx.newPage();
  await tab.goto(origin + "/registrations?template=fundraiser#new");
  await tab.locator("#new").screenshot({ path: `${S}/reg-extras-form.png` });
  await ctx.close();
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
