/** Search everything, and the Who can do what page. */
import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/search.db${f}`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002", finnId = "800000000000000001", veraId = "800000000000000002";
const port = 5411, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, member, B } = await boot({ port, dbPath: `${S}/search.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const mailStore = await import(`${B}/db/mailStore.js`);
const mail = await import(`${B}/mail.js`);
const desk = await import(`${B}/db/recordsDeskStore.js`);
const regOps = await import(`${B}/ops/registrations.js`);
const forms = await import(`${B}/db/registrationFormStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const people = { sess: ownerId, finn: finnId };
store.createWebSession({ id: "finn", guildId, userId: finnId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
const as = (sid) => { const id = people[sid]; member.id = id; member.user.id = id; member.permissions.has = () => sid === "sess"; };
const get = async (path, sid = "sess") => { as(sid); const r = await fetch(base + path, { redirect: "manual", headers: { cookie: `sh_session=${sid}` } }); return { status: r.status, body: html(await r.text()) }; };
/** The groups a search page shows, by heading. */
const groupsOf = (body) => [...body.matchAll(/<section class="search-group" id="search-([a-z]+)"/g)].map((m) => m[1]);
/** A group's markup, with the picked-out words joined back up so text can be matched. */
const groupHtml = (body, key) => (body.match(new RegExp(`id="search-${key}"[\\s\\S]*?</section>`))?.[0] ?? "").replace(/<\/?mark>/g, "");

const person = (userId, first, last, position, extra = {}) => {
  const a = store.createApplication({ guildId, userId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status=?, current_position=?, employment_status=?, also_position=? WHERE id=?")
    .run(extra.status ?? "accepted", position, extra.employment ?? "active", extra.also ?? null, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", last, last);
  return store.getApplication(a.id);
};
const boss = person(ownerId, "Nick", "Kuro", "Owner");
const finn = person(finnId, "Finn", "Harlow", "Store Clerk", { also: "Part Time Clerk" });
const vera = person(veraId, "Vera", "Harlow", "Part Time Clerk");
person("800000000000000003", "Gus", "Harlow", "Store Clerk", { employment: "resigned" });
const applicant = person("800000000000000004", "Hana", "Harlow", null, { status: "pending", employment: "active" });

store.createFarmTask({ guildId, title: "Feed the Harlow goats", body: "x", createdBy: ownerId, category: "Animals", pay: 250 });
store.createFarmTask({ guildId, title: "Mend the fence", body: "x", createdBy: ownerId, category: "Fields", location: "Harlow field" });
store.createIncident({ guildId, reporterId: ownerId, title: "Tractor in the ditch", occurredAt: "Yesterday", location: "Lane", involved: null, description: "Finn Harlow saw the tractor roll into the ditch by the gate.", proof: null });
store.createPolicy({ guildId, actorId: ownerId, title: "Animal welfare", category: "Farm", summary: "How we look after the animals", body: "Every goat is checked twice a day. Ask Harlow if unsure.", state: "published" });
store.createPolicy({ guildId, actorId: ownerId, title: "Harlow draft", category: null, summary: null, body: "Not yet.", state: "draft" });
desk.addNotice({ guildId, kind: "appointment", eventId: null, applicationId: finn.id, employeeName: "Finn Harlow", employeePosition: "Store Clerk", previousPosition: null, employeeTrack: "paid", issuerId: ownerId, issuerName: "Nick Kuro", issuerPosition: "Owner", reason: null, details: null, actionAt: Date.now() });
const naming = regOps.createRegistration(client, ownerId, guildId, { slug: "goat-name", title: "Name the goat", fee: 0, capacity: null, shiftId: null, open: true, sponsorsOpen: false, sponsorMin: null, booths: null, maxEntries: 3, judging: "none", voteOpensAt: null, voteClosesAt: null, voteFee: 0, announce: false }, [{ kind: "text", label: "Name", help: null, required: true, options: [], public: true, max: 60 }]).value;
const q = forms.questionsFor(naming.id)[0];
await regOps.enter(client, guildId, "goat-name", { gtawId: 11, characterId: 101, name: "Ann Lee", userId: null }, { [`q${q.id}`]: "Sir Harlowby" });
await regOps.enter(client, guildId, "goat-name", { gtawId: 12, characterId: 102, name: "Bo Diaz", userId: null }, { [`q${q.id}`]: "Buttons" });

// Mail: Nick's own box has one about Harlow; Finn's own has another nobody else may read.
const nickBox = mail.ensureStaffMailbox(boss), finnBox = mail.ensureStaffMailbox(finn);
const message = (box, subject, body) => {
  const m = mailStore.insertMessage({ guildId, threadKey: `t-${subject}`, inReplyTo: null, fromMailboxId: box.id, fromName: box.displayName, fromAddress: box.address, recipients: [], subject, body, importance: "normal", writtenByUserId: null, sentAt: Date.now() });
  return mailStore.addItem(box.id, m.id, "inbox");
};
const nickMail = message(nickBox, "Harlow goats", "The Harlow goats need hay by Friday.");
message(finnBox, "Private Harlow note", "Only for Finn.");
const binned = message(nickBox, "Harlow binned", "Gone.");
mailStore.moveItems([binned.id], "deleted");

// ---- The top bar ----------------------------------------------------------------------------------------
let page = await get("/dashboard");
check(/<form class="tb-search" method="get" action="\/search" role="search">/.test(page.body) && page.body.includes('href="/search"'), "every page has a search box in the top bar");

// ---- Searching for a surname, as the Owner -----------------------------------------------------------------
page = await get("/search?q=harlow");
check(page.status === 200, "the search page opens", page.status);
const groups = groupsOf(page.body);
check(["people", "applications", "desk", "registrations", "farm", "incidents", "policies", "mail"].every((key) => groups.includes(key)), "it finds Harlow in every kind of place", groups.join());
const peopleHtml = groupHtml(page.body, "people");
check(peopleHtml.includes(`/personnel/${finn.id}`) && peopleHtml.includes(`/personnel/${vera.id}`) && peopleHtml.includes("also Part Time Clerk"), "people, linked to their files, with a second job shown");
check(peopleHtml.includes("Gus") && /Resigned|resigned/.test(peopleHtml), "someone who's left is found too, marked as such");
check(!peopleHtml.includes("Hana") && groupHtml(page.body, "applications").includes(`/applications/${applicant.id}`), "an applicant not yet taken on is under Applications, not People");
check(groupHtml(page.body, "registrations").includes("Sir Harlowby") && groupHtml(page.body, "registrations").includes(`/registrations/${naming.id}#entry-`), "an entry is found by what it said");
check(!groupHtml(page.body, "registrations").includes("Buttons"), "and entries that don't match aren't");
check(groupHtml(page.body, "farm").includes("Feed the Harlow goats") && groupHtml(page.body, "farm").includes("Harlow field"), "farm jobs by name and by where");
check(groupHtml(page.body, "incidents").includes("Tractor in the ditch") && /<mark>Harlow<\/mark>/.test(page.body.match(/id="search-incidents"[\s\S]*?<\/section>/)?.[0] ?? ""), "an incident found in its description, with the words picked out");
check(groupHtml(page.body, "policies").includes("Animal welfare") && groupHtml(page.body, "policies").includes("Harlow draft"), "policies, drafts included for somebody who writes them");
const mailHtml = groupHtml(page.body, "mail");
check(mailHtml.includes("Harlow goats") && mailHtml.includes(`/mail/${nickBox.id}/inbox?m=${nickMail.id}`), "their own mail, linked to the message");
check(!mailHtml.includes("Private Harlow note"), "but not somebody else's mailbox, Owner or not");
check(!mailHtml.includes("Harlow binned"), "nor what's in Deleted Items");
check(groupHtml(page.body, "desk").includes(`Notice of Appointment`) && groupHtml(page.body, "desk").includes("Finn Harlow"), "the Records Desk");

// ---- Several words: every one has to be there -----------------------------------------------------------------
page = await get("/search?q=" + encodeURIComponent("vera harlow"));
check(groupHtml(page.body, "people").includes("Vera") && !groupHtml(page.body, "people").includes("Finn"), "two words narrow it to whoever has both");
page = await get("/search?q=zzzqqq");
check(page.body.includes("Nothing found") && groupsOf(page.body).length === 0, "nothing found says so");
page = await get("/search?q=a");
check(page.body.includes("at least two letters"), "a single letter isn't searched");
page = await get("/search");
check(page.status === 200 && groupsOf(page.body).length === 0 && page.body.includes('name="q"'), "the empty page is just the box");
page = await get("/search?q=" + encodeURIComponent("<script>harlow"));
check(!page.body.includes("<script>harlow"), "what's typed is escaped");

// ---- Searching as somebody with less access ----------------------------------------------------------------
page = await get("/search?q=harlow", "finn");
const finnGroups = groupsOf(page.body);
check(!finnGroups.includes("people") && !finnGroups.includes("applications") && !finnGroups.includes("incidents") && !finnGroups.includes("farm") && !finnGroups.includes("registrations"), "a Farmhand isn't shown what they can't open", finnGroups.join());
check(finnGroups.includes("desk") && finnGroups.includes("policies"), "but the Records Desk and the policies are for everybody");
check(!groupHtml(page.body, "policies").includes("Harlow draft"), "drafts only for those who write policies");
check(groupHtml(page.body, "mail").includes("Private Harlow note") && !groupHtml(page.body, "mail").includes("Harlow goats"), "and their own mail, not the Owner's");

// ---- Who can do what ----------------------------------------------------------------------------------------
{
  const features = store.getConfig(guildId).positionFeatures;
  store.updateConfig(guildId, { positionFeatures: { ...features, "Store Clerk": ["farmtasks.view"], "Part Time Clerk": ["events.view", "events.attendance"] } });
}
page = await get("/access");
check(page.status === 200 && page.body.includes("Who can do what"), "the page opens for the Owner");
check(page.body.includes('href="/access"') && page.body.includes("Who can do what</"), "it's on the menu");
const row = (key) => page.body.match(new RegExp(`<tr id="access-${key}">[\\s\\S]*?</tr>`))?.[0] ?? "";
check(row("farmtasks-view").includes("Store Clerk") && row("farmtasks-view").includes("Finn Harlow"), "See farm jobs: the Store Clerk position and Finn in it", row("farmtasks-view"));
check(!row("farmtasks-view").includes("Gus"), "nobody who's left");
check(row("events-attendance").includes("Part Time Clerk") && row("events-attendance").includes("Finn Harlow") && row("events-attendance").includes("Vera Harlow"), "a second job counts: Finn's Part Time Clerk job gives him event attendance", row("events-attendance"));
check(!row("farmtasks-manage").includes("Finn"), "Manage farm jobs: not Finn", row("farmtasks-manage"));
check(row("power-board").includes("Owner") && row("power-board").includes("Nick Kuro") && !row("power-board").includes("Finn"), "rank: the board");
check(page.body.includes("strict permissions are off"), "and it says what Manage Server does here");
page = await get(`/access?person=${finn.id}`);
check(page.body.includes("Finn Harlow") && page.body.includes("See farm jobs") && page.body.includes("Record event attendance") && page.body.includes("From their second job: See events, Record event attendance"), "one person: what they can do, and what came from the second job", page.body.match(/access-person[\s\S]{0,1200}/)?.[0]);
page = await get("/access?only=farmtasks");
check(page.body.includes('id="access-farmtasks-view"') && !page.body.includes('id="access-events-view"') && !page.body.includes('id="access-power-board"'), "one area alone");
const finnAccess = await get("/access", "finn");
check(finnAccess.status === 403, "a Farmhand without personnel or configuration can't open it", finnAccess.status);
check(!(await get("/dashboard", "finn")).body.includes('href="/access"'), "nor sees it on the menu");

// ---- In a browser ----------------------------------------------------------------------------------------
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
    await tab.goto(origin + "/dashboard");
    await tab.locator(".tb-search input").fill("harlow");
    await tab.locator(".tb-search input").press("Enter");
    await tab.waitForURL(/\/search\?q=harlow/);
    check(await tab.locator(".search-group").count() >= 6, `${theme}: searching from the top bar lands on the results`);
    await tab.screenshot({ path: `${S}/search-${theme}.png`, fullPage: true });
    await tab.goto(origin + "/access");
    await tab.screenshot({ path: `${S}/access-${theme}.png` });
    if (theme === "dark") {
      await tab.goto(origin + `/access?person=${finn.id}`);
      await tab.screenshot({ path: `${S}/access-person.png` });
    }
    await ctx.close();
  }
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await phone.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
  const ph = await phone.newPage();
  await ph.goto(origin + "/dashboard");
  check(await ph.locator(".tb-search-link").isVisible() && !(await ph.locator(".tb-search").isVisible()), "phone: the top bar has the search mark instead of the box");
  for (const path of ["/search?q=harlow", "/access"]) {
    await ph.goto(origin + path);
    check(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `phone: ${path} doesn't scroll sideways`);
  }
  await ph.goto(origin + "/search?q=harlow");
  await ph.screenshot({ path: `${S}/search-phone.png` });
  check(errors.length === 0, "no script errors", errors.join(" | "));
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
