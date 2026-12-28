import { S, needBrowser, pngFixture } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
rmSync(`${S}/farmweb.db`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002";
const finnId = "800000000000000001", veraId = "800000000000000002", halId = "800000000000000003";
const port = 5391, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, member, B } = await boot({ port, dbPath: `${S}/farmweb.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const proofs = await import(`${B}/db/farmProofStore.js`);
const { handleFarmTaskCommand } = await import(`${B}/commands/farmtask.js`);
const { handlePositionAutocomplete } = await import(`${B}/commands/positionAutocomplete.js`);
const { buildTaskEmbed } = await import(`${B}/farmTasks.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const people = { sess: ownerId, finn: finnId, vera: veraId, hal: halId };
for (const [sid, userId] of Object.entries(people)) if (sid !== "sess") store.createWebSession({ id: sid, guildId, userId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
const as = (sid) => { const id = people[sid]; member.id = id; member.user.id = id; member.permissions.has = () => sid === "sess"; };
const get = async (path, sid = "sess") => { as(sid); const r = await fetch(base + path, { redirect: "manual", headers: { cookie: `sh_session=${sid}` } }); return { status: r.status, type: r.headers.get("content-type"), body: html(await r.text()) }; };
const post = async (path, fields, sid = "sess") => {
  as(sid);
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) for (const one of [].concat(v)) body.append(k, one);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_session=${sid}`, "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
const postForm = async (path, form, sid) => {
  as(sid);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_session=${sid}` }, body: form });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
const tokenOf = (body, action) => body.match(new RegExp(`action="${action}"[\\s\\S]*?name="_action" value="([^"]+)"`))?.[1];
const person = (userId, first, track, position) => {
  const a = store.createApplication({ guildId, userId, track, workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, employment_status='active', routing_number='1234567' WHERE id=?").run(position, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", "Reed", "Reed");
};
person(ownerId, "Valentina", "exempt", "Founder");
person(finnId, "Finn", "paid", "Farmhand/Worker");
person(veraId, "Vera", "volunteer", "Volunteer");
person(halId, "Hal", "paid", "Farmhand/Worker");
store.updateConfig(guildId, { farmHelperBonus: 150 });

// ---- Setting pay -----------------------------------------------------------------------
let page = await get("/farm/new");
check(page.body.includes('name="pay"'), "the job form has a Pays field");
const fence = store.createFarmTask({ guildId, title: "Mend the north fence", body: "Posts down by the orchard.", createdBy: ownerId, pay: 0, location: "North field", activeUntil: 0 });
page = await get(`/farm/${fence.id}/edit`);
let res = await post(`/farm/${fence.id}`, { _action: tokenOf(page.body, `/farm/${fence.id}`), title: fence.title, body: fence.body, location: "North field", urgency: "routine", assignment: "anyone", trigger: "chance", chance_percent: "15", active_from: "00:00", active_until: "00:00", weekdays: ["0","1","2","3","4","5","6"], cooldown_minutes: "720", weight: "1", claimable: "1", enabled: "1", pay: "$1,200" });
check(store.getFarmTask(fence.id).pay === 1200, "saved from the dashboard, $ and commas forgiven", res.flash);
page = await get(`/farm/${fence.id}/edit`);
res = await post(`/farm/${fence.id}`, { _action: tokenOf(page.body, `/farm/${fence.id}`), title: fence.title, body: fence.body, urgency: "routine", assignment: "anyone", trigger: "chance", chance_percent: "15", active_from: "00:00", active_until: "00:00", weekdays: ["0","1","2","3","4","5","6"], cooldown_minutes: "720", weight: "1", claimable: "1", enabled: "1", pay: "lots" });
check(/Pay has to be a whole number/.test(res.flash) && store.getFarmTask(fence.id).pay === 1200, "nonsense pay is refused", res.flash);
const water = store.createFarmTask({ guildId, title: "Water the polytunnel", body: "Dry again.", createdBy: ownerId, pay: 250, activeUntil: 0 });
page = await get("/farm");
check(page.body.includes("$1,200") && page.body.includes("Proof of paid jobs"), "the list shows what jobs pay, and where proof goes");
const card = buildTaskEmbed(store.getFarmTask(fence.id), { id: 1, doneAt: null, claimedBy: null, assignedTo: null, postedAt: Date.now() }).toJSON();
check(card.fields.some((f) => f.name === "Pays" && /\$1,200, once proof is approved/.test(f.value)), "and the Discord card says what it pays");

// ---- Discord: /farmtask edit pay:, pick, mine, proof ----------------------------------------
const discord = async (sub, opts, userId) => {
  member.id = userId; member.user.id = userId; member.permissions.has = () => userId === ownerId;
  let sent = null;
  await handleFarmTaskCommand({
    guildId, user: { id: userId }, member, client, inCachedGuild: () => true, isChatInputCommand: () => true, isModalSubmit: () => false, commandName: "farmtask",
    options: {
      getSubcommand: () => sub, getSubcommandGroup: () => null, data: [{ options: Object.keys(opts).map((name) => ({ name })) }],
      getString: (n) => opts[n] ?? null, getInteger: (n) => opts[n] ?? null, getBoolean: (n) => opts[n] ?? null,
      getUser: (n) => (opts[n] ? { id: opts[n] } : null), getAttachment: (n) => opts[n] ?? null,
    },
    reply: async (p) => { sent = p; }, deferReply: async () => {}, editReply: async (p) => { sent = p; },
  });
  return typeof sent === "string" ? sent : sent?.content ?? "";
};
let said = await discord("edit", { id: water.id, pay: 300 }, ownerId);
check(store.getFarmTask(water.id).pay === 300, "/farmtask edit pay:", said);
said = await discord("edit", { id: water.id, weight: 2 }, ownerId);
check(store.getFarmTask(water.id).pay === 300, "an edit that doesn't mention pay keeps it", said);
said = await discord("pick", { job: String(fence.id) }, finnId);
check(/Mend the north fence/.test(said) && /\$1,200/.test(said) && /\/farmtask proof job:/.test(said), "/farmtask pick, from anybody on the books", said);
const finnRun = proofs.openJobsFor(guildId, finnId)[0];
let choices = null;
await handlePositionAutocomplete({ inCachedGuild: () => true, guildId, user: { id: finnId }, commandName: "farmtask", options: { getFocused: () => ({ name: "job", value: "" }), getSubcommand: () => "proof" }, respond: async (c) => { choices = c; } });
check(choices?.length === 1 && choices[0].value === finnRun.id && /\$1,200/.test(choices[0].name), "proof's job: autocomplete lists their own jobs", JSON.stringify(choices));
await handlePositionAutocomplete({ inCachedGuild: () => true, guildId, user: { id: finnId }, commandName: "farmtask", options: { getFocused: () => ({ name: "job", value: "wat" }), getSubcommand: () => "pick" }, respond: async (c) => { choices = c; } });
check(choices?.length === 1 && /Water the polytunnel · \$300/.test(choices[0].name), "pick's job: autocomplete lists the catalogue with pay", JSON.stringify(choices));
said = await discord("proof", { job: finnRun.id, screenshot: { url: "x", contentType: "application/pdf", size: 10 } }, finnId);
check(/PNG, JPEG/.test(said), "a non-image attachment is refused before it's fetched", said);
said = await discord("mine", {}, finnId);
check(/On the go/.test(said) && said.includes(`#${finnRun.id}`) && /\$1,200/.test(said), "/farmtask mine", said);
said = await discord("list", {}, veraId);
check(/needs \*\*See farm jobs\*\*/.test(said), "staff subcommands still need their permission");

// ---- The employment page: pick, proof with screenshots, put back ------------------------------
page = await get("/employment", "vera");
check(page.body.includes('id="farm-jobs"') && page.body.includes("Water the polytunnel · $300") && page.body.includes("$150 for you"), "Your employment: jobs to pick with their pay, and the bonus explained");
res = await post("/employment/farm/pick", { task: String(water.id) }, "vera");
check(/Water the polytunnel/.test(res.flash) && res.location === "/employment#farm-jobs", "Vera picks one on the dashboard", res.flash);
page = await get("/employment", "vera");
const veraRun = proofs.openJobsFor(guildId, veraId)[0];
check(page.body.includes(`/employment/farm/${veraRun.id}/proof`) && page.body.includes('type="file"') && page.body.includes("Finn Reed") && page.body.includes("Put it back"), "her job with a proof form: screenshots, who came along, and Put it back");
const png = new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4])], { type: "image/png" });
const form = new FormData();
form.append("_csrf", "csrf"); form.append("note", "Watered every bed.");
form.append("screenshots", png, "proof.png"); form.append("helpers", finnId); form.append("helpers", halId);
res = await postForm(`/employment/farm/${veraRun.id}/proof`, form, "vera");
const veraProof = proofs.getProof(veraRun.id);
check(veraProof && veraProof.helpers.length === 2 && proofs.imageIdsFor(veraRun.id).length === 1 && /Proof sent/.test(res.flash), "proof sent from the dashboard with a screenshot and two helpers", res.flash);
const imageId = proofs.imageIdsFor(veraRun.id)[0];
let img = await get(`/farm/proof/image/${imageId}`, "vera");
check(img.status === 200 && img.type === "image/png", "she can see her own screenshot");
img = await get(`/farm/proof/image/${imageId}`, "hal");
check(img.status === 404, "nobody else without farm jobs access can");

// ---- Review -----------------------------------------------------------------------------------
page = await get("/farm/proof");
check(page.status === 200 && page.body.includes("Water the polytunnel") && page.body.includes("Watered every bed.") && page.body.includes(`/farm/proof/image/${imageId}`) && page.body.includes("Approve"), "the review queue shows the job, the note and the screenshot");
check(/plus a \$150 bonus to Vera Reed and each of the 2 paid helpers/.test(page.body), "and what it comes to, bonus and all", page.body.match(/Comes to[\s\S]{0,200}/)?.[0]);
check(/class="count"[^>]*>1</.test((await get("/dashboard")).body), "the menu badges proof waiting");
const token = tokenOf(page.body, `/farm/proof/${veraRun.id}`);
res = await post(`/farm/proof/${veraRun.id}`, { _action: token, decision: "reject", note: "" });
check(/Say why/.test(res.flash), "a rejection needs a reason", res.flash);
page = await get("/farm/proof");
res = await post(`/farm/proof/${veraRun.id}`, { _action: tokenOf(page.body, `/farm/proof/${veraRun.id}`), decision: "approve", note: "Good job" });
check(proofs.getProof(veraRun.id).state === "approved" && /Approved/.test(res.flash), "approved from the dashboard", res.flash);
res = await post(`/farm/proof/${veraRun.id}`, { _action: tokenOf(page.body, `/farm/proof/${veraRun.id}`), decision: "approve" });
check(/already been used|already approved/.test(res.flash), "and once only", res.flash);
page = await get("/employment", "vera");
check(page.body.includes("Proof you've sent") && page.body.includes("Approved") && page.body.includes("Good job"), "her page shows it approved, with the note");
res = await post(`/farm/proof/${veraRun.id}`, { decision: "approve" }, "hal");
check(res.status === 403 || res.status === 302 && !/Approved/.test(res.flash), "somebody without Manage farm jobs can't review");

// Payroll: the volunteer earned nothing; Finn and Hal each the bonus.
const { buildPayrollRun } = await import(`${B}/treasury.js`);
const run = buildPayrollRun(guildId, { key: "t", start: Date.now() - 86_400_000, end: Date.now() + 1000, label: "t" });
const amount = (id) => [...run.payable, ...run.excluded].find((l) => l.userId === id)?.amount ?? 0;
check(amount(finnId) === 150 && amount(halId) === 150 && amount(veraId) === 0, "payroll: the paid helpers get their bonus; a volunteer doing it draws nothing", JSON.stringify([amount(finnId), amount(halId), amount(veraId)]));

// Settings: the bonus.
page = await get("/settings/farm");
check(page.body.includes('name="farmHelperBonus"'), "the bonus is set in Settings → Farm jobs");

// ---- Pictures -------------------------------------------------------------------------------------
{
  // Something waiting to review, and Finn's page with a job on the go.
  const shot = pngFixture(400, 240);
  const f2 = new FormData(); f2.append("_csrf", "csrf"); f2.append("note", "Four new posts, wire tightened."); f2.append("screenshots", new Blob([shot], { type: "image/png" }), "a.png"); f2.append("helpers", halId); f2.append("helpers", veraId);
  const finnSent = await postForm(`/employment/farm/${finnRun.id}/proof`, f2, "finn");
  check(/Proof sent/.test(finnSent.flash), "Finn sends proof with a real screenshot", finnSent.flash);
  const finnPage = await get("/employment", "finn");
  check(!/<option value="\d+">Mend the north fence/.test(finnPage.body), "a job just done isn't offered to pick again until its cooldown has passed");
  await post("/employment/farm/pick", { task: String(water.id) }, "finn");
  const { chromium } = await needBrowser(fails);
  const browser = await chromium.launch();
  for (const [sid, path, name] of [["sess", "/farm/proof", "farm-proof"], ["finn", "/employment#farm-jobs", "farm-employment"]]) {
    as(sid);
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
    await ctx.addCookies([{ name: "sh_session", value: sid, url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
    const tab = await ctx.newPage();
    await tab.goto(origin + path);
    if (name === "farm-employment") await tab.locator("#farm-jobs").screenshot({ path: `${S}/${name}.png` });
    else await tab.screenshot({ path: `${S}/${name}.png`, fullPage: true });
    await ctx.close();
  }
  as("sess");
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.addCookies([{ name: "sh_session", value: "sess", url: origin }]);
  const ph = await phone.newPage();
  await ph.goto(origin + "/farm/proof");
  check(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "phone: no sideways scroll on the review page");
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
