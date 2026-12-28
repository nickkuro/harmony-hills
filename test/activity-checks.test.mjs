/** Activity checks from the activity page: tick people or everybody gone quiet, see who'd be asked, send. */
import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/actchecks.db${f}`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002", hrId = "800000000000000050";
const port = 5461, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, member, B } = await boot({ port, dbPath: `${S}/actchecks.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 600)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const people = { sess: ownerId, hr: hrId };
store.createWebSession({ id: "hr", guildId, userId: hrId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
const as = (sid) => { const id = people[sid]; member.id = id; member.user.id = id; member.permissions.has = () => sid === "sess"; };
const get = async (path, sid = "sess") => { as(sid); const r = await fetch(base + path, { redirect: "manual", headers: { cookie: `sh_session=${sid}` } }); return { status: r.status, body: html(await r.text()) }; };
const postPairs = async (path, pairs, sid = "sess") => {
  as(sid);
  const body = new URLSearchParams([["_csrf", "csrf"], ...pairs]);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_session=${sid}`, "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r), body: html(await r.text()) };
};

// DMs, kept.
const dms = [];
client.users.fetch = async (id) => ({ id, username: `u${id.slice(-3)}`, displayAvatarURL: () => "", send: async (m) => { if (id === "800000000000000004") throw new Error("DMs closed"); dms.push({ id, ...m }); return {}; } });

const DAY = 86_400_000;
const person = (userId, first, last, position, { status = "active", daysAgo = 90 } = {}) => {
  const a = store.createApplication({ guildId, userId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, employment_status=?, submitted_at=? WHERE id=?").run(position, status, Date.now() - daysAgo * DAY, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", last, last);
  return store.getApplication(a.id);
};
person(ownerId, "Nick", "Kuro", "Founder", { daysAgo: 1 });
person(hrId, "Meadow", "Mancini", "Human Resources", { daysAgo: 2 });
const quietA = person("800000000000000001", "Quinn", "Hale", "Farmhand/Worker");
const quietB = person("800000000000000002", "Ruth", "Bell", "Farmhand/Worker");
const fresh = person("800000000000000003", "Nova", "Ray", "Farmhand/Worker", { daysAgo: 3 });
const closed = person("800000000000000004", "Otto", "Kane", "Farmhand/Worker");
const gone = person("800000000000000005", "Gus", "Lowe", "Farmhand/Worker", { status: "resigned" });
{
  const features = store.getConfig(guildId).positionFeatures;
  store.updateConfig(guildId, { activityCheckDays: 5, positionFeatures: { ...features, "Human Resources": ["personnel.view", "discipline.view"] } });
}

// ---- The page ----------------------------------------------------------------------------------------------
let page = await get("/activity");
check(page.status === 200 && page.body.includes("Activity checks") && page.body.includes("Send an activity check to the ticked people"), "the activity page offers activity checks", page.status);
check(page.body.includes(`name="who" value="${quietA.userId}"`) && page.body.includes("<th>Activity check</th>"), "a tick box on each row, and a column for their last check");
check(/name="days"[^>]*value="5"/.test(page.body), "the days to answer start at the setting's");
const quietForm = page.body.match(/<form method="post" action="\/activity\/checks" class="check-quiet">[\s\S]*?<\/form>/)?.[0] ?? "";
check(quietForm.includes(quietA.userId) && quietForm.includes(quietB.userId) && quietForm.includes(closed.userId) && !quietForm.includes(fresh.userId) && !quietForm.includes(ownerId), "Check everybody gone quiet takes the quiet ones, not somebody new", quietForm.match(/\(\d+\)/)?.[0]);
check(/Check everybody gone quiet \(3\)/.test(quietForm), "and says how many");

// ---- Preview -------------------------------------------------------------------------------------------------
let res = await postPairs("/activity/checks", [["who", quietA.userId], ["who", quietB.userId], ["who", gone.userId], ["who", "123"], ["days", "4"], ["note", "Haven't seen you lately!"]]);
check(res.status === 200 && res.body.includes("Send 2 activity checks?") && res.body.includes("Quinn Hale") && res.body.includes("Ruth Bell"), "the preview says who'd be asked", res.status);
check(res.body.includes("Gus Lowe") && res.body.includes("has left") && res.body.includes("4 days") && res.body.includes("Haven't seen you lately!"), "who's left out and why, the deadline and the note");
check(dms.length === 0 && db.prepare("SELECT COUNT(*) AS n FROM disciplinary_actions WHERE type='activity_check'").get().n === 0, "and nothing is sent or filed by looking");
const sendPairs = [...res.body.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]).filter(([k]) => k !== "_csrf");
res = await postPairs("/activity/checks", []);
check(res.status === 302 && /Tick at least one person/.test(res.flash), "nobody ticked is refused", res.flash);
res = await postPairs("/activity/checks", [["who", quietA.userId], ["days", "90"]]);
check(/between 1 and 30 days/.test(res.flash), "a silly deadline is refused", res.flash);

// ---- Send ------------------------------------------------------------------------------------------------------
res = await postPairs("/activity/checks/send", sendPairs);
check(res.status === 302 && /2 activity checks are on the way/.test(res.flash) && /4 days/.test(res.flash), "sending says they're on the way", res.flash);
const filed = db.prepare("SELECT user_id, state, reason, deadline_at, issued_by FROM disciplinary_actions WHERE type='activity_check' ORDER BY id").all();
check(filed.length === 2 && filed.every((row) => row.state === "pending" && row.reason === "Haven't seen you lately!" && row.issued_by === ownerId), "each is filed straight away, waiting, with the note", JSON.stringify(filed));
check(filed.every((row) => Math.abs(row.deadline_at - (Date.now() + 4 * DAY)) < 60_000), "due in four days");
await new Promise((r) => setTimeout(r, 2500));
check(dms.length === 2 && dms.every((dm) => dm.embeds?.[0]?.toJSON?.().title?.includes("Activity Check")), "the DMs go out, a little apart", dms.length);
check(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'discipline.activity_sweep'").get().n === 1, "logged once for the batch");
res = await postPairs("/activity/checks/send", sendPairs);
check(/already|used|spent|again/i.test(res.flash) && db.prepare("SELECT COUNT(*) AS n FROM disciplinary_actions WHERE type='activity_check'").get().n === 2, "pressing Send again sends nothing twice", res.flash);

// ---- Waiting, answered, no reply ------------------------------------------------------------------------------------
page = await get("/activity");
const row = (record) => page.body.match(new RegExp(`<tr>\\s*<td class="tick-col">\\s*<input[^>]*value="${record.userId}"[\\s\\S]*?</tr>`))?.[0] ?? "";
check(row(quietA).includes("Waiting") && row(quietA).includes("4 days left"), "a waiting check shows on their row", row(quietA).slice(-400));
check(/<div class="n">2<\/div>\s*<div class="l">Waiting on a check/.test(page.body), "and in the tiles");
const after = page.body.match(/<form method="post" action="\/activity\/checks" class="check-quiet">[\s\S]*?<\/form>/)?.[0] ?? "";
check(!after.includes(quietA.userId) && after.includes(closed.userId), "the quiet shortcut leaves out anybody already waiting");
res = await postPairs("/activity/checks", [["who", quietA.userId], ["who", closed.userId]]);
check(res.body.includes("Send an activity check?") && res.body.includes("Quinn Hale") && res.body.includes("already waiting on a check"), "ticking somebody already waiting leaves them out");
const pairs2 = [...res.body.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]).filter(([k]) => k !== "_csrf");
res = await postPairs("/activity/checks/send", pairs2);
await new Promise((r) => setTimeout(r, 300));
const ottoCheck = db.prepare("SELECT state FROM disciplinary_actions WHERE user_id = ?").get(closed.userId);
check(ottoCheck?.state === "no_response", "somebody whose DMs are shut is marked no reply straight away", JSON.stringify(ottoCheck));
db.prepare("UPDATE disciplinary_actions SET state='acknowledged', acknowledged_at=?, notes='Taking a break' WHERE user_id=?").run(Date.now(), quietB.userId);
page = await get("/activity");
check(row(quietB).includes("Taking a break") && row(closed).includes("No reply"), "answers show: taking a break, no reply");
const quietNow = page.body.match(/<form method="post" action="\/activity\/checks" class="check-quiet">[\s\S]*?<\/form>/)?.[0] ?? "";
check(!quietNow.includes(quietB.userId) && quietNow.includes(closed.userId), "the quiet shortcut leaves out somebody who's just answered, but not somebody who never did", quietNow.match(/\(\d+\)/)?.[0]);

// ---- Who can ------------------------------------------------------------------------------------------------------------
const hrPage = await get("/activity", "hr");
check(hrPage.status === 200 && hrPage.body.includes("<th>Activity check</th>") && !hrPage.body.includes('name="who"') && !hrPage.body.includes("Send an activity check"), "somebody who can see conduct records sees the column, but no ticks to send");
res = await postPairs("/activity/checks", [["who", quietA.userId]], "hr");
check(res.status === 403, "and can't send one", res.status);
{
  const features = store.getConfig(guildId).positionFeatures;
  store.updateConfig(guildId, { positionFeatures: { ...features, "Human Resources": ["personnel.view"] } });
  // A fresh session: a signed-in viewer's permissions are held for a minute.
  store.createWebSession({ id: "hr2", guildId, userId: hrId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
  people.hr2 = hrId;
  const plain = await get("/activity", "hr2");
  check(!plain.body.includes("<th>Activity check</th>") && !plain.body.includes("Waiting on a check"), "without Discipline, no check column at all");
}

// ---- In a browser -----------------------------------------------------------------------------------------------------------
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
    await tab.goto(origin + "/activity");
    await tab.screenshot({ path: `${S}/activity-checks-${theme}.png`, fullPage: true });
    if (theme === "dark") {
      await tab.locator(`input[name="who"][value="${fresh.userId}"]`).check();
      await tab.locator(".check-bar button").click();
      await tab.waitForLoadState();
      check(await tab.locator("h1").textContent() === "Send an activity check?", "ticking in the browser goes to the preview");
      await tab.screenshot({ path: `${S}/activity-checks-preview.png` });
    }
    await ctx.close();
  }
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await phone.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
  const ph = await phone.newPage();
  await ph.goto(origin + "/activity");
  check(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "phone: no sideways scroll");
  check(errors.length === 0, "no script errors", errors.join(" | "));
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
