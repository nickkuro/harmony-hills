/** An application's page: cards down the middle, recruitment actions and case notes down the side. */
import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/apppage.db${f}`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002", hrId = "800000000000000005", readerId = "800000000000000006";
const port = 5451, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, handle, member, B } = await boot({ port, dbPath: `${S}/apppage.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const publicStore = await import(`${B}/db/publicStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 600)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const people = { sess: ownerId, hr: hrId, reader: readerId };
for (const id of ["hr", "reader"]) store.createWebSession({ id, guildId, userId: people[id], csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
const as = (sid) => { const id = people[sid]; member.id = id; member.user.id = id; member.permissions.has = () => sid === "sess"; };
const get = async (path, sid = "sess") => { as(sid); const r = await fetch(base + path, { redirect: "manual", headers: { cookie: `sh_session=${sid}` } }); return { status: r.status, body: html(await r.text()) }; };
const post = async (path, fields, sid = "sess") => {
  as(sid);
  const body = new URLSearchParams({ _csrf: "csrf", ...fields });
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_session=${sid}`, "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};

const staff = (userId, first, last, position) => {
  const a = store.createApplication({ guildId, userId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, employment_status='active' WHERE id=?").run(position, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", last, last);
};
staff(ownerId, "Nick", "Kuro", "Founder");
staff(hrId, "Meadow", "Mancini", "Human Resources");
staff(readerId, "Rae", "Reed", "Volunteer");
{
  const features = store.getConfig(guildId).positionFeatures;
  store.updateConfig(guildId, { positionFeatures: { ...features, "Human Resources": ["applications.view", "applications.work"], Volunteer: ["applications.view"] } });
}

const a = store.createApplication({ guildId, userId: "800000000000000001", track: "paid", workspaceMode: "private_thread" });
db.prepare("UPDATE applications SET state='submitted', status='pending', submitted_at=? WHERE id=?").run(Date.now() - 5 * 86400000, a.id);
for (const [k, v] of Object.entries({ first_name: "Diskovic", surname: "Avganov", dob: "12/MAR/1994", phone: "555-0199", address: "Perrera Motel Room 17" })) store.saveAnswer(a.id, k, v, v);
store.addStatusHistory(a.id, null, "pending", "800000000000000001", null);
store.addReply(a.id, hrId, "Hi Diskovic,\n\n**Interview invitation**\n\nWe'd like to meet you.", true, true);
await new Promise((r) => setTimeout(r, 5));
publicStore.addApplicantMessage(a.id, "My address changed: Perrera Motel Room 17.");
const page$ = () => get(`/applications/${a.id}`);
const panel = (body, id) => body.match(new RegExp(`<details[^>]*id="${id}"[\\s\\S]*?</details>(?=\\s*(<details class="panel|</div>|</aside>|<aside))`))?.[0] ?? "";
const head = (body, id) => body.match(new RegExp(`<details[^>]*id="${id}"[^>]*>`))?.[0] ?? "";

// ---- The layout ---------------------------------------------------------------------------------------------
let page = await page$();
check(page.status === 200 && page.body.includes('class="app-layout"') && page.body.includes('<aside class="app-side">'), "two columns: the application down the middle, actions down the side", page.status);
for (const id of ["interview", "responses", "conversation", "interview-log", "history", "actions", "applicant", "case-notes"]) {
  check(head(page.body, id) !== "", `a "${id}" card`);
}
check(/id="responses"[^>]*open/.test(head(page.body, "responses")) && /data-fold="app-responses"/.test(head(page.body, "responses")), "while it's pending, the answers are open, and the fold is remembered");
check(!/open/.test(head(page.body, "history")), "the history starts folded");
check(page.body.includes("Interview: none arranged") && !/open/.test(head(page.body, "interview")), "no interview: the card says so, folded");
check(/Application responses<\/span><span class="panel-count">5</.test(page.body) && /Conversation<\/span><span class="panel-count">2</.test(page.body), "counts on the cards: answers given, things said");

// ---- The conversation ------------------------------------------------------------------------------------------
const convo = page.body.slice(page.body.indexOf('id="conversation"'), page.body.indexOf('id="interview-log"'));
check(convo.indexOf("My address changed") < convo.indexOf("Interview invitation"), "newest first");
check(convo.includes("Meadow Mancini") && convo.includes(">MM<") && /Reply #\d+ · <span class="role staff">Staff/.test(convo), "a reply is signed by the name on the staff member's file, with initials, its number and Staff", convo.slice(0, 600));
check(convo.includes("Diskovic Avganov") && convo.includes('class="role applicant">Applicant') && convo.includes("on the website"), "the applicant's own message, marked as theirs and where it came from");
check(convo.includes("Sent to their thread and by DM"), "where a reply went");
check(convo.includes("Write reply") && convo.includes(`action="/applications/${a.id}/reply"`) && convo.includes('href="#interview-log"'), "Write reply opens the letter form, and the interview log is a click away");

// ---- Recruitment actions ---------------------------------------------------------------------------------------
const actions = page.body.slice(page.body.indexOf('id="actions"'), page.body.indexOf('id="applicant"'));
check(actions.includes("Status & employee record") && actions.includes(`action="/applications/${a.id}/status"`) && actions.includes(">Save<"), "status: pick one and Save");
check(actions.includes("Put on hold") && actions.includes(`action="/applications/${a.id}/hold"`) && actions.includes(">Deny<"), "hold and deny, each with its reason");
check(actions.includes("Made when they're accepted"), "the employee record, explained before there is one");
check(actions.includes("Handler assignment") && actions.includes("Nobody yet") && actions.includes("Claim it") && actions.includes(`action="/applications/${a.id}/handler"`), "handler: who has it, claim it, hand it to somebody");
check(actions.includes("Interview management") && actions.includes("Set the interview") && /<details[^>]*\bopen[^>]*id="interview-management"|id="interview-management"[^>]*\bopen/.test(actions), "interview management, open while nothing's arranged");
check(actions.includes("Background check") && actions.includes(`action="/applications/${a.id}/background-check"`), "the background check");
check(actions.includes(`href="/applications/${a.id}/delete"`), "and, last, deleting it, for the board");

// The forms still do what they did.
let res = await post(`/applications/${a.id}/claim`, { claiming: "1" });
check(res.status === 302 && store.getApplication(a.id).claimedBy === ownerId, "Claim it claims it", res.flash);
page = await page$();
check(page.body.slice(page.body.indexOf('id="actions"')).includes("Release it"), "and then offers to release it");
db.prepare("UPDATE applications SET status='interview', interview_at=?, interview_with=?, interview_location='The farm office', interview_move_note='Can we make it Saturday?' WHERE id=?").run(Date.now() + 86400000, hrId, a.id);
page = await page$();
check(/open/.test(head(page.body, "interview")) && panel(page.body, "interview").includes("The farm office") && panel(page.body, "interview").includes("Can we make it Saturday?"), "an arranged interview across the top, with their request to move it", panel(page.body, "interview").slice(0, 400));
check(!/id="responses"[^>]*open/.test(head(page.body, "responses")), "past the reading stage, the answers fold away");
check(page.body.slice(page.body.indexOf('id="actions"')).includes("They've asked to move it") && /<details[^>]*\bopen[^>]*id="interview-management"|id="interview-management"[^>]*\bopen/.test(page.body), "the move request opens Interview management");
db.prepare("UPDATE applications SET status='accepted' WHERE id=?").run(a.id);
page = await page$();
check(page.body.includes(`href="/personnel/${a.id}"`) && page.body.includes("Open their personnel file"), "once accepted, the employee record links to the file");
db.prepare("UPDATE applications SET status='interview' WHERE id=?").run(a.id);

// ---- Case notes ------------------------------------------------------------------------------------------------
const audits = (action) => db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = ?").get(action).n;
res = await post(`/applications/${a.id}/notes`, { body: "Arrived ten minutes early. **Tidy**, professional." });
check(res.status === 302 && /Only staff see it/.test(res.flash) && audits("application.note") === 1, "a note is added, and logged", res.flash);
page = await page$();
let notes = page.body.slice(page.body.indexOf('id="case-notes"'));
check(notes.includes("Arrived ten minutes early.") && notes.includes("<strong>Tidy</strong>") && notes.includes("Nick Kuro") && /Case notes<\/span><span class="panel-count">1</.test(page.body), "it shows, formatted, signed and counted");
res = await post(`/applications/${a.id}/notes`, { body: "   " });
check(res.status === 302 && /Write the note first/.test(res.flash), "an empty note is refused", res.flash);
res = await post(`/applications/${a.id}/notes`, { body: "x".repeat(4001) });
check(/4000 characters/.test(res.flash), "so is one that's too long");
page = await page$();
check(/class="mini add-note" open/.test(page.body) && page.body.includes("x".repeat(50)), "a refused note comes back open, with what was typed");
res = await post(`/applications/${a.id}/notes`, { body: "Check his references." }, "hr");
check(res.status === 302 && /Only staff see it/.test(res.flash), "anybody who works on applications can add one", res.flash);
const [hrNote, ownerNote] = db.prepare("SELECT id, author_id FROM application_notes ORDER BY id DESC").all();
page = await get(`/applications/${a.id}`, "hr");
notes = page.body.slice(page.body.indexOf('id="case-notes"'));
check(notes.indexOf("Check his references.") < notes.indexOf("Arrived ten minutes early."), "newest note first");
check(notes.includes(`/notes/${hrNote.id}/delete`) && !notes.includes(`/notes/${ownerNote.id}/delete`), "the writer sees Delete on their own note, not on others'");
res = await post(`/applications/${a.id}/notes/${ownerNote.id}/delete`, {}, "hr");
check(/Only whoever wrote a note, or management/.test(res.flash) && db.prepare("SELECT COUNT(*) AS n FROM application_notes").get().n === 2, "and can't take down somebody else's", res.flash);
res = await post(`/applications/${a.id}/notes/${hrNote.id}/delete`, {});
check(/Note deleted/.test(res.flash) && audits("application.note.deleted") === 1, "management can, and it's logged with what it said", res.flash);
const logged = db.prepare("SELECT details FROM audit_log WHERE action = 'application.note.deleted'").get();
check(String(logged?.details ?? "").includes("Check his references."), "the log keeps what the note said");
res = await post(`/applications/999/notes`, { body: "hello" });
check(res.status === 404, "no note on an application that isn't there");

// Somebody who can only look: no actions, no notes to add, no reply.
page = await get(`/applications/${a.id}`, "reader");
check(page.status === 200 && !page.body.includes('id="actions"') && !page.body.includes("Add note") && !page.body.includes("Write reply"), "somebody who may only look gets no actions, no Add note, no Write reply");
check(page.body.includes("Arrived ten minutes early."), "but can read the notes");
res = await post(`/applications/${a.id}/notes`, { body: "sneaky" }, "reader");
check(res.status === 403, "and can't add one", res.status);
// The applicant never sees a note.
const site = await fetch(`${base}/`, { headers: { cookie: "" } }).then((r) => r.text());
check(!site.includes("Arrived ten minutes early."), "the website never shows a note");

// ---- In a browser -----------------------------------------------------------------------------------------------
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
    await tab.goto(origin + `/applications/${a.id}`);
    const side = await tab.locator(".app-side").boundingBox(), main = await tab.locator(".app-main").boundingBox();
    check(side && main && side.x > main.x + main.width - 1, `${theme}: the actions sit beside the application`);
    if (theme === "dark") {
      await tab.locator(".composer > summary").click();
      check(await tab.locator('.composer textarea[name="body"]').isVisible(), "Write reply opens the letter");
      await tab.locator(".composer > summary").click();
    }
    await tab.screenshot({ path: `${S}/application-${theme}.png`, fullPage: true });
    await ctx.close();
  }
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await phone.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
  const ph = await phone.newPage();
  await ph.goto(origin + `/applications/${a.id}`);
  check(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "phone: no sideways scroll");
  await ph.screenshot({ path: `${S}/application-phone.png`, fullPage: true });
  check(errors.length === 0, "no script errors", errors.join(" | "));
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
