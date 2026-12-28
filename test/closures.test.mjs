import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
rmSync(`${S}/closures.db`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002", clerkId = "800000000000000055";
const port = 5381, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, member, B } = await boot({ port, dbPath: `${S}/closures.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const ops = await import(`${B}/closures.js`);
const cs = await import(`${B}/db/closureStore.js`);
const tracks = await import(`${B}/tracks.js`);
const { buildPanel } = await import(`${B}/panel.js`);
const { checkEligibility } = await import(`${B}/interview.js`);
const { closedReason } = await import(`${B}/ops/webApplications.js`);
const { publicPositions } = await import(`${B}/public/live.js`).catch(() => ({}));
const { handleApplicationCommand } = await import(`${B}/commands/application.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const get = async (path, sid = "sess") => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie: `sh_session=${sid}` } }); return { status: r.status, body: html(await r.text()) }; };
const post = async (path, fields, sid = "sess") => {
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) for (const one of [].concat(v)) body.append(k, one);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_session=${sid}`, "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
const tokenOf = (body, action) => body.match(new RegExp(`action="${action}"[\\s\\S]*?name="_action" value="([^"]+)"`))?.[1];

// A posted panel, so redraws can be counted.
const edits = [];
store.updateConfig(guildId, { panelChannelId: "700000000000000001", panelMessageId: "700000000000000002", volunteerOpen: 1, paidOpen: 1, exemptOpen: 0 });
client.channels.fetch = async () => ({ type: 0, messages: { fetch: async () => ({ edit: async (p) => edits.push(p) }) } });
const panelText = () => JSON.stringify(buildPanel(store.getConfig(guildId)).toJSON());
const audit = (action) => db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = ?").get(action).n;

const H = 3600_000, D = 24 * H;
const now = Date.now();
const config = () => store.getConfig(guildId);

// ---- The rules ----------------------------------------------------------------------------
let r = await ops.scheduleClosure(client, ownerId, guildId, { tracks: ["volunteer"], startsAt: now + 2 * H, endsAt: now + 3 * D, reason: "the holidays.", yearly: false });
check(r.ok && r.value.reason === "the holidays" && r.value.state === "upcoming" && edits.length === 0, "scheduled ahead: nothing changes yet, and the reason is tidied", r.reason);
const holiday = r.value;
check(tracks.trackIsOpen(config(), "volunteer", now) && tracks.trackIsOpen(config(), "volunteer", now + 4 * D), "open before and after its window");
check(!tracks.trackIsOpen(config(), "volunteer", now + 3 * H) && tracks.trackIsOpen(config(), "paid", now + 3 * H), "closed inside it, for the tracks it names only");
check(/closed for the holidays until \*\*\d\d\/[A-Z]{3}\/\d{4} \d\d:\d\d UTC\*\*/.test(tracks.closedMessageFor(config(), "volunteer", now + 3 * H)) && tracks.closedMessageFor(config(), "paid", now) === config().closedMessage, "the closed message says why and until when; elsewhere the usual one");
for (const [input, why] of [
  [{ tracks: [], startsAt: now + H, endsAt: now + 2 * H, reason: "x" }, /Pick which/],
  [{ tracks: ["paid"], startsAt: now + 2 * H, endsAt: now + H, reason: "x" }, /end after it starts/],
  [{ tracks: ["paid"], startsAt: now - 3 * H, endsAt: now - H, reason: "x" }, /already over/],
  [{ tracks: ["paid"], startsAt: now, endsAt: now + 61 * D, reason: "x" }, /60 days at most/],
  [{ tracks: ["paid"], startsAt: now + H, endsAt: now + 2 * H, reason: "   " }, /what it's for/],
]) {
  const bad = await ops.scheduleClosure(null, ownerId, guildId, { yearly: false, ...input });
  check(!bad.ok && why.test(bad.reason), `refused: ${why.source}`, bad.reason);
}

// ---- The sweep -----------------------------------------------------------------------------
await ops.sweepClosures(client, now);
check(edits.length === 0 && cs.getClosure(holiday.id).state === "upcoming", "the sweep leaves it alone before it starts");
await ops.sweepClosures(client, now + 3 * H);
check(cs.getClosure(holiday.id).state === "active" && edits.length === 1 && audit("application.closure.started") === 1, "when it starts: noticed once, panel redrawn, logged");
await ops.sweepClosures(client, now + 4 * H);
check(edits.length === 1 && audit("application.closure.started") === 1, "and only once");
await ops.sweepClosures(client, now + 4 * D);
check(cs.getClosure(holiday.id).state === "over" && edits.length === 2 && audit("application.closure.ended") === 1, "when it ends: redrawn again and logged");

// Hand-closed stays closed.
store.updateConfig(guildId, { paidOpen: 0 });
r = await ops.scheduleClosure(client, ownerId, guildId, { tracks: ["paid"], startsAt: now + 5 * D, endsAt: now + 6 * D, reason: "a move", yearly: false });
check(!tracks.trackIsOpen(config(), "paid", now + 7 * D), "a track closed by hand stays closed after a closure ends");
store.updateConfig(guildId, { paidOpen: 1 });

// Overlapping: the one ending last.
await ops.scheduleClosure(null, ownerId, guildId, { tracks: ["paid", "volunteer"], startsAt: now + 5 * D + H, endsAt: now + 9 * D, reason: "the staff retreat", yearly: false });
check(tracks.closureNote(config(), "paid", now + 5 * D + 2 * H).includes("the staff retreat"), "two at once: the one that ends last says when it opens");

// Yearly, from 29 February.
const leap = Date.UTC(2028, 1, 29, 0, 0);
check(new Date(ops.nextYear(leap)).toISOString().startsWith("2029-02-28"), "29 February next year is the 28th");
db.prepare("INSERT INTO application_closures (guild_id, tracks, starts_at, ends_at, reason, yearly, state, created_by, created_at) VALUES (?, ?, ?, ?, ?, 1, 'active', ?, ?)").run(guildId, '["volunteer"]', leap, leap + 2 * D, "leap day", ownerId, Date.now());
const leapId = db.prepare("SELECT MAX(id) AS id FROM application_closures").get().id;
await ops.sweepClosures(client, leap + 3 * D);
const moved = cs.getClosure(leapId);
check(new Date(moved.startsAt).toISOString().startsWith("2029-02-28") && moved.state === "upcoming", "a yearly closure moves itself to next year when it ends", new Date(moved.startsAt).toISOString());

// ---- Running now: the panel, Discord and the website ----------------------------------------
const editsBefore = edits.length;
r = await ops.scheduleClosure(client, ownerId, guildId, { tracks: ["volunteer", "paid", "exempt"], startsAt: Date.now() - 1000, endsAt: Date.now() + 2 * D, reason: "the holidays", yearly: true });
const running = r.value;
check(r.ok && running.state === "active" && edits.length === editsBefore + 1 && /closed now/.test(r.notes[0]), "one that's already begun closes now, with the panel redrawn", r.notes);
const panel = panelText();
check(/Volunteer Applications are currently \*\*\*CLOSED\*\*\* for the holidays, until/.test(panel) || /are currently \*\*\*CLOSED\*\*\* for the holidays, until/.test(panel), "the panel says closed, what for and until when", panel.slice(0, 600));
const eligible = checkEligibility(config(), guildId, "800000000000000099", "volunteer");
check(!eligible.ok && /closed for the holidays until/.test(eligible.reason), "starting an application in Discord is refused, with why", JSON.stringify(eligible));
const reason = closedReason(config(), { track: "paid", filled: false, name: "Farmhand/Worker" });
check(/closed for the holidays until/.test(reason ?? ""), "and on the website", reason);

// ---- The dashboard ----------------------------------------------------------------------------
db.prepare("INSERT INTO application_closures (guild_id, tracks, starts_at, ends_at, reason, yearly, state, created_by, created_at) VALUES (?, ?, ?, ?, ?, 0, 'over', ?, ?)").run(guildId, '["paid"]', Date.now() - 30 * D, Date.now() - 20 * D, "last autumn's audit", ownerId, Date.now());
let page = await get("/applications");
check(/class="callout closure-banner"/.test(page.body) && /closed for\s*the holidays until/.test(page.body) && /href="\/applications\/closures"/.test(page.body), "the Current tab says applications are closed, and why");
page = await get("/applications/closures");
check(page.status === 200 && /Closures \(\d+\)/.test(page.body) && page.body.includes("Closed now") && page.body.includes("Coming up") && page.body.includes("Schedule a closure"), "the Closures tab: running, coming up, and the form");
check(/Past[\s\S]*last autumn's audit[\s\S]*Over/.test(page.body), "and the past ones");
const token = tokenOf(page.body, "/applications/closures");
let res = await post("/applications/closures", { _action: token, tracks: ["", "paid"], from_date: "2027-03-01", from_time: "09:00", until_date: "2027-02-01", until_time: "", reason: "spring clean" });
check(/end after it starts/.test(res.flash), "a bad date is refused", res.flash);
page = await get("/applications/closures");
check(page.body.includes('value="spring clean"') && page.body.includes('value="2027-03-01"') && !/value="volunteer" checked/.test(page.body) && /value="paid" checked/.test(page.body), "and the form comes back as it was");
res = await post("/applications/closures", { _action: tokenOf(page.body, "/applications/closures"), tracks: ["", "paid"], from_date: "2027-03-01", from_time: "09:00", until_date: "2027-03-08", until_time: "09:00", reason: "spring clean", yearly: "1" });
const spring = cs.listClosures(guildId).find((c) => c.reason === "spring clean");
check(spring && new Date(spring.startsAt).toISOString() === "2027-03-01T09:00:00.000Z" && spring.yearly && spring.tracks.join() === "paid" && /will close/.test(res.flash), "scheduled from the dashboard, in UTC", res.flash);
res = await post("/applications/closures", { _action: tokenOf(page.body, "/applications/closures"), tracks: ["", "paid"], from_date: "2027-03-01", from_time: "09:00", until_date: "2027-03-08", until_time: "09:00", reason: "spring clean" });
check(/already been used/.test(res.flash) && cs.listClosures(guildId).filter((c) => c.reason === "spring clean").length === 1, "a refresh can't schedule it twice");
page = await get("/applications/closures");
res = await post(`/applications/closures/${running.id}/cancel`, { _action: tokenOf(page.body, `/applications/closures/${running.id}/cancel`) });
check(cs.getClosure(running.id).cancelledAt && tracks.trackIsOpen(config(), "volunteer") && /back to their own/.test(res.flash) && edits.length >= 4, "cancelling a running closure reopens now, panel redrawn", res.flash);

// Somebody who can see applications but not open or close hiring.
const cfg = config();
store.updateConfig(guildId, { positions: [...cfg.positions, { name: "Clerk", track: "paid", powers: [] }], positionFeatures: { ...cfg.positionFeatures, Clerk: ["applications.view"] } });
const clerk = store.createApplication({ guildId, userId: clerkId, track: "paid", workspaceMode: "private_thread" });
db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position='Clerk', employment_status='active' WHERE id=?").run(clerk.id);
store.createWebSession({ id: "clerk", guildId, userId: clerkId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
member.id = clerkId; member.user.id = clerkId; member.permissions.has = () => false;
page = await get("/applications/closures", "clerk");
check(page.status === 200 && page.body.includes("spring clean") && !page.body.includes("Schedule a closure") && !page.body.includes("/cancel"), "a clerk sees the closures but can't schedule or cancel");
res = await post("/applications/closures", { tracks: "paid", from_date: "2027-05-01", until_date: "2027-05-02", reason: "x" }, "clerk");
check(res.status === 403 || res.status === 302 && !cs.listClosures(guildId).some((c) => c.reason === "x"), "and a hand-made form is refused");

// ---- Discord -------------------------------------------------------------------------------------
const discord = async (sub, opts, userId = ownerId) => {
  member.id = userId; member.user.id = userId; member.permissions.has = () => userId === ownerId;
  let sent = null;
  const interaction = {
    guildId, user: { id: userId }, member, client, inCachedGuild: () => true,
    options: {
      getSubcommandGroup: () => "closure", getSubcommand: () => sub,
      getString: (n, req) => opts[n] ?? null, getBoolean: (n) => opts[n] ?? null, getInteger: (n) => opts[n] ?? null,
    },
    reply: async (p) => { sent = p; }, deferReply: async () => {}, editReply: async (p) => { sent = p; },
  };
  await handleApplicationCommand(interaction);
  return typeof sent === "string" ? sent : sent?.content ?? "";
};
const stamp = Math.floor((Date.now() + 10 * D) / 1000);
let said = await discord("schedule", { track: "both", from: `<t:${stamp}:F>`, until: "8d", reason: "the long weekend", yearly: false });
const weekend = cs.listClosures(guildId).find((c) => c.reason === "the long weekend");
check(weekend && weekend.endsAt - weekend.startsAt === 8 * D && weekend.tracks.length === 3 && /Closure #\d+/.test(said) && /<t:\d+:F>/.test(said), "/application closure schedule, from a <t:> and 8d", said);
said = await discord("list", {});
check(said.includes(`#${weekend.id}`) && said.includes("the long weekend") && said.includes("spring clean"), "/application closure list", said);
said = await discord("schedule", { track: "paid", from: "banana", until: "1d", reason: "x" });
check(/\*\*from:\*\*/.test(said), "a time it can't read says which", said);
said = await discord("cancel", { id: weekend.id }, clerkId);
check(/needs \*\*/.test(said) && !cs.getClosure(weekend.id).cancelledAt, "a clerk can't cancel from Discord", said);
said = await discord("cancel", { id: weekend.id });
check(cs.getClosure(weekend.id).cancelledAt && /cancelled/.test(said), "/application closure cancel", said);

// ---- Pictures -----------------------------------------------------------------------------------
{
  await ops.scheduleClosure(null, ownerId, guildId, { tracks: ["volunteer", "paid", "exempt"], startsAt: Date.now() - 1000, endsAt: Date.UTC(2027, 0, 2), reason: "the holidays", yearly: true });
  member.id = ownerId; member.user.id = ownerId; member.permissions.has = () => true;
  const { chromium } = await needBrowser(fails);
  const browser = await chromium.launch();
  for (const theme of ["dark", "light"]) {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1100 } });
    await ctx.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: theme, url: origin }]);
    const tab = await ctx.newPage();
    await tab.goto(`${origin}/applications/closures`);
    await tab.screenshot({ path: `${S}/closures-${theme}.png`, fullPage: true });
    await ctx.close();
  }
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.addCookies([{ name: "sh_session", value: "sess", url: origin }]);
  const ph = await phone.newPage();
  await ph.goto(`${origin}/applications/closures`);
  check(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll("section.manage, .scroll")].every((e) => e.getBoundingClientRect().right <= window.innerWidth + 1)), "phone: no sideways scroll, tables scroll in their own box");
  await ph.screenshot({ path: `${S}/closures-phone.png`, fullPage: true });
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
