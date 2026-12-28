import { S, pngFixture } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync, readFileSync } from "node:fs";
for (const f of ["regflow.db", "regflow.db-wal", "regflow.db-shm"]) rmSync(`${S}/${f}`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002";
const port = 5395, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, member, B } = await boot({ port, dbPath: `${S}/regflow.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const reg = await import(`${B}/db/registrationStore.js`);
const forms = await import(`${B}/db/registrationFormStore.js`);
const publicStore = await import(`${B}/db/publicStore.js`);
const site = await import(`${B}/db/siteStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const dms = [];
client.users.fetch = async (id) => ({ id, username: `u${id}`, displayAvatarURL: () => "", send: async (p) => { dms.push({ id, p }); } });

// ---- Staff side helpers ----------------------------------------------------------------------
const staffGet = async (path) => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie: "sh_session=sess" } }); return { status: r.status, body: html(await r.text()) }; };
const staffPost = async (path, fields) => {
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) for (const one of [].concat(v)) body.append(k, one);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};

// ---- Visitors ---------------------------------------------------------------------------------
const visitors = {
  ann: { gtawId: 11, chars: [{ id: 101, firstname: "Ann", lastname: "Lee" }] },
  bo: { gtawId: 12, chars: [{ id: 102, firstname: "Bo", lastname: "Diaz" }] },
  cy: { gtawId: 13, chars: [{ id: 103, firstname: "Cy", lastname: "Moss" }, { id: 104, firstname: "Cy", lastname: "Alt" }] },
  dee: { gtawId: 14, chars: [{ id: 105, firstname: "Dee", lastname: "Park" }] },
  eve: { gtawId: 15, chars: [{ id: 106, firstname: "Eve", lastname: "Ruiz" }] },
};
for (const [name, v] of Object.entries(visitors)) {
  publicStore.createPublicSession({ id: `pub-${name}`, guildId, gtawId: v.gtawId, username: name, characters: v.chars, characterId: v.chars[0].id, csrfToken: "pcsrf", expiresAt: Date.now() + 3600_000 });
}
const asChar = (name, characterId) => db.prepare("UPDATE public_sessions SET character_id = ? WHERE id = ?").run(characterId, `pub-${name}`);
const pubGet = async (path, who) => { const r = await fetch(base + path, { redirect: "manual", headers: who ? { cookie: `sh_public=pub-${who}` } : {} }); return { status: r.status, type: r.headers.get("content-type"), body: html(await r.text()) }; };
const pubPost = async (path, who, fields, files = {}) => {
  const fd = new FormData();
  fd.append("_csrf", "pcsrf"); fd.append("next", "/names");
  for (const [k, v] of Object.entries(fields)) for (const one of [].concat(v)) fd.append(k, one);
  for (const [k, f] of Object.entries(files)) fd.append(k, f.blob, f.name);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_public=pub-${who}` }, body: fd });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};

// ---- The 5K on a fresh install ------------------------------------------------------------------
await pubGet("/");
const fiveK = reg.registrationBySlug(guildId, "5k");
check(fiveK && forms.questionsFor(fiveK.id).map((q) => q.label).join("|") === "Phone number|Anything else", "a fresh install's 5K asks its phone number and anything else");

// ---- Making a naming contest from its template ---------------------------------------------------
let page = await staffGet("/registrations?template=naming");
check(page.body.includes('value="naming"') && page.body.includes("Naming contest") && /name="maxEntries"[^>]*value="3"/.test(page.body), "the naming template fills in the form: free, 3 each, public vote");
let res = await staffPost("/registrations/new", { template: "naming", title: "Name the Goat", slug: "goat-name", fee: "0", maxEntries: "3", judging: "vote", open: "1", capacity: "" , shiftId: "", sponsorMin: "", booths: "" });
const goat = reg.registrationBySlug(guildId, "goat-name");
check(res.status === 302 && goat && goat.fee === 0 && goat.maxEntries === 3 && goat.judging === "vote", "made it", res.flash);
const qs0 = forms.questionsFor(goat.id);
check(qs0.length === 2 && qs0[0].label === "Your suggestion" && qs0[0].public && qs0[0].required, "with the template's questions", JSON.stringify(qs0));

// ---- Building the form ---------------------------------------------------------------------------
res = await staffPost(`/registrations/${goat.id}/questions`, { kind: "choice", label: "Which goat?", options: "Billy\nNanny\nKid", required: "1" });
res = await staffPost(`/registrations/${goat.id}/questions`, { kind: "multi", label: "Favourite treats", options: "Hay\nCarrots\nApples" });
res = await staffPost(`/registrations/${goat.id}/questions`, { kind: "number", label: "Age", max: "120" });
res = await staffPost(`/registrations/${goat.id}/questions`, { kind: "yesno", label: "Coming to the naming day?" });
res = await staffPost(`/registrations/${goat.id}/questions`, { kind: "image", label: "A drawing", public: "1" });
let qs = forms.questionsFor(goat.id);
check(qs.length === 7 && qs.map((q) => q.kind).join(",") === "text,long,choice,multi,number,yesno,image", "a question of every kind added", qs.map((q) => q.kind).join(","));
res = await staffPost(`/registrations/${goat.id}/questions`, { kind: "choice", label: "Bad list", options: "Only one" });
check(/at least two choices/.test(res.flash) && forms.questionsFor(goat.id).length === 7, "a list of one is refused", res.flash);
const ageQ = qs.find((q) => q.label === "Age");
res = await staffPost(`/registrations/${goat.id}/questions/${ageQ.id}/up`, {});
check(forms.questionsFor(goat.id)[3].label === "Age", "moved up", forms.questionsFor(goat.id).map((q) => q.label).join("|"));
res = await staffPost(`/registrations/${goat.id}/questions/${ageQ.id}/down`, {});
qs = forms.questionsFor(goat.id);
const [suggQ, whyQ, goatQ, treatQ, , rsvpQ, drawQ] = qs;
check(qs[4].label === "Age", "and back down");
page = await staffGet(`/registrations/${goat.id}`);
check(page.status === 200 && page.body.includes("The form (7)") && page.body.includes("Add a question") && page.body.includes("Winners"), "the dashboard page shows the form and the judging panel");

// ---- A page for it on the website ------------------------------------------------------------------
const fivePage = site.getSitePage(guildId, "5k");
site.createSitePage({ guildId, slug: "names", title: "Name the Goat", published: fivePage.published.replace(/"registration":"5k"/g, '"registration":"goat-name"').replace(/"sponsor"/g, '"text"') });
page = await pubGet("/names");
check(page.status === 200 && page.body.includes("Sign in with GTA:World to enter") && page.body.includes("Free"), "signed out, the page says sign in, and that it's free");
page = await pubGet("/names", "ann");
check(page.body.includes('enctype="multipart/form-data"') && page.body.includes(`name="q${suggQ.id}"`) && page.body.includes("Send my entry") && page.body.includes(`name="q${drawQ.id}"`), "signed in, the form is built from the questions");

// ---- Entering --------------------------------------------------------------------------------------
const png = pngFixture();
const good = { [`q${suggQ.id}`]: "Clover", [`q${whyQ.id}`]: "She's lucky", [`q${goatQ.id}`]: "Nanny", [`q${treatQ.id}`]: ["Apples", "Hay"], [`q${ageQ.id}`]: "7", [`q${rsvpQ.id}`]: "yes" };
res = await pubPost("/register/goat-name", "ann", { ...good, [`q${goatQ.id}`]: "" });
check(/Which goat\?\W{0,3} needs an answer/.test(res.flash) && reg.entriesFor(goat.id, 101).length === 0, "a missing required answer is refused", res.flash);
res = await pubPost("/register/goat-name", "ann", { ...good, [`q${goatQ.id}`]: "Ram" });
check(/Pick one of the choices/.test(res.flash), "a choice that isn't on the list is refused", res.flash);
res = await pubPost("/register/goat-name", "ann", { ...good, [`q${ageQ.id}`]: "seven" });
check(/whole number/.test(res.flash), "a number that isn't one is refused", res.flash);
res = await pubPost("/register/goat-name", "ann", { ...good, [`q${ageQ.id}`]: "500" });
check(/120 at most/.test(res.flash), "a number over the most is refused", res.flash);
res = await pubPost("/register/goat-name", "ann", good, { [`q${drawQ.id}`]: { blob: new Blob(["not a picture at all, just words"], { type: "image/png" }), name: "x.png" } });
check(/isn't a picture/.test(res.flash), "a file that isn't a picture is refused", res.flash);
res = await pubPost("/register/goat-name", "ann", good, { [`q${drawQ.id}`]: { blob: new Blob([Buffer.alloc(6 * 1024 * 1024, 1)]), name: "big.png" } });
check(/too big/.test(res.flash), "a picture over 5 MB is refused", res.flash);
res = await pubPost("/register/goat-name", "ann", good, { [`q${drawQ.id}`]: { blob: new Blob([png], { type: "image/png" }), name: "goat.png" } });
let annEntries = reg.entriesFor(goat.id, 101);
check(res.status === 302 && /Ann Lee is in: entry #1/.test(res.flash) && annEntries.length === 1 && annEntries[0].status === "paid" && annEntries[0].paidHow === "free", "a free entry is in at once, numbered", res.flash);
const annAns = forms.answersFor(annEntries[0].id);
check(annAns.get(treatQ.id) === JSON.stringify(["Hay", "Apples"]) && annAns.get(rsvpQ.id) === "yes" && annAns.get(ageQ.id) === "7", "answers saved, pick-several in the list's order");
check(db.prepare("SELECT COUNT(*) n FROM registration_payments").get().n === 0, "and nothing went near Fleeca");
const annImage = forms.imageIdsForRegistration(goat.id).get(annEntries[0].id)?.get(drawQ.id);
check(Boolean(annImage), "her drawing is kept");
for (const name of ["Daisy", "Pepper"]) res = await pubPost("/register/goat-name", "ann", { ...good, [`q${suggQ.id}`]: name });
check(reg.entriesFor(goat.id, 101).length === 3, "three entries from one person", res.flash);
res = await pubPost("/register/goat-name", "ann", { ...good, [`q${suggQ.id}`]: "Fourth" });
check(/3 entries, the most/.test(res.flash) && reg.entriesFor(goat.id, 101).length === 3, "a fourth is refused", res.flash);
page = await pubGet("/names", "ann");
check(page.body.includes("Your entries (3)") && page.body.includes("Daisy") && page.body.includes("most each person can") && !page.body.includes("Send another"), "the page lists her three entries and offers no more");

// Editing, taking one back, and the old kind can't change once answered.
const pepper = reg.entriesFor(goat.id, 101)[2];
res = await pubPost(`/register/goat-name/entries/${pepper.id}/edit`, "ann", { ...good, [`q${suggQ.id}`]: "Peppercorn" });
check(forms.answersFor(pepper.id).get(suggQ.id) === "Peppercorn" && /Saved your changes/.test(res.flash), "an entry can be changed", res.flash);
res = await pubPost(`/register/goat-name/entries/${pepper.id}/edit`, "bo", { ...good, [`q${suggQ.id}`]: "Hijack" });
check(/haven't got that entry/.test(res.flash) && forms.answersFor(pepper.id).get(suggQ.id) === "Peppercorn", "nobody else can change it", res.flash);
res = await pubPost(`/register/goat-name/entries/${pepper.id}/cancel`, "ann", {});
check(reg.getEntry(pepper.id).status === "cancelled" && reg.liveEntryCount(goat.id, 101) === 2, "she takes one back", res.flash);
res = await staffPost(`/registrations/${goat.id}/questions/${goatQ.id}/edit`, { kind: "text", label: "Which goat?" });
check(/has to stay pick one/.test(res.flash), "an answered question can't change kind", res.flash);

// Others enter. Cy's two characters share one account.
res = await pubPost("/register/goat-name", "bo", { ...good, [`q${suggQ.id}`]: "Biscuit" });
res = await pubPost("/register/goat-name", "cy", { ...good, [`q${suggQ.id}`]: "Moonbeam" });
res = await pubPost("/register/goat-name", "dee", { ...good, [`q${suggQ.id}`]: "Rude Word" });
const [clover, daisy] = reg.entriesFor(goat.id, 101);
const biscuit = reg.entriesFor(goat.id, 102)[0], moon = reg.entriesFor(goat.id, 103)[0], rude = reg.entriesFor(goat.id, 105)[0];
check(biscuit && moon && rude && rude.number === 6, "others are in too", rude?.number);

// ---- Images: who can see them ------------------------------------------------------------------------
let img = await pubGet(`/register/images/${annImage}`, "ann");
check(img.status === 200 && img.type === "image/png", "she can see her own drawing");
img = await pubGet(`/register/images/${annImage}`, "bo");
check(img.status === 404, "nobody else can before voting");
img = await pubGet(`/register/images/${annImage}`);
check(img.status === 404, "nor somebody signed out");
img = await staffGet(`/registrations/images/${annImage}`);
check(img.status === 200, "staff always can");

// ---- Voting --------------------------------------------------------------------------------------------
res = await pubPost("/register/goat-name/vote", "bo", { entry: String(clover.id) });
check(/isn't open/.test(res.flash), "no voting before it opens", res.flash);
res = await staffPost(`/registrations/entries/${rude.id}/hide`, {});
check(reg.getEntry(rude.id).hiddenAt !== null, "staff hide an entry that won't do", res.flash);
res = await staffPost(`/registrations/${goat.id}/voting/open`, {});
const g1 = reg.getRegistration(goat.id);
check(g1.voteOpensAt !== null && /Voting for \*\*Name the Goat\*\* is open/.test(res.flash), "voting opened", res.flash);
res = await pubPost("/register/goat-name", "eve", { ...good, [`q${suggQ.id}`]: "Late" });
check(/voting has started/.test(res.flash), "entries are closed once voting opens", res.flash);
page = await pubGet("/names", "bo");
check(page.body.includes("Voting is open") && page.body.includes("Clover") && page.body.includes("Moonbeam") && !page.body.includes("Rude Word") && !page.body.includes("Ann Lee"), "the ballot shows the entries, not the hidden one, and no names");
check(!/\d+ votes?/.test(page.body.replace(/One vote each/, "")), "no counts on the ballot");
img = await pubGet(`/register/images/${annImage}`, "bo");
check(img.status === 200, "a public picture shows while voting");
res = await pubPost("/register/goat-name/vote", "ann", { entry: String(clover.id) });
check(/can't vote for your own/.test(res.flash), "no voting for your own entry", res.flash);
res = await pubPost("/register/goat-name/vote", "bo", { entry: String(rude.id) });
check(/isn't on the ballot/.test(res.flash), "no voting for a hidden entry", res.flash);
res = await pubPost("/register/goat-name/vote", "bo", { entry: String(daisy.id) });
res = await pubPost("/register/goat-name/vote", "bo", { entry: String(clover.id) });
check(/Changed your vote/.test(res.flash) && forms.voteOf(goat.id, 12).entryId === clover.id && forms.totalVotes(goat.id) === 1, "a vote can be changed, and still counts once", res.flash);
res = await pubPost("/register/goat-name/vote", "cy", { entry: String(clover.id) });
asChar("cy", 104);
res = await pubPost("/register/goat-name/vote", "cy", { entry: String(biscuit.id) });
check(forms.totalVotes(goat.id) === 2 && forms.voteOf(goat.id, 13).entryId === biscuit.id, "a second character on the same account changes the vote rather than adding one");
res = await pubPost("/register/goat-name/vote", "dee", { entry: String(biscuit.id) });
res = await pubPost("/register/goat-name/vote", "eve", { entry: String(clover.id) });
// Clover 2 (bo, eve), Biscuit 2 (cy, dee): a tie.
page = await staffGet(`/registrations/${goat.id}`);
check(page.body.includes("4 votes so far"), "staff see the count while voting runs");
res = await staffPost(`/registrations/${goat.id}/results/announce`, {});
check(/still open/.test(res.flash), "results can't go out while voting is open", res.flash);
res = await staffPost(`/registrations/${goat.id}/voting/close`, {});
res = await pubPost("/register/goat-name/vote", "ann", { entry: String(biscuit.id) });
check(/Voting has closed/.test(res.flash), "no voting once it's closed", res.flash);
dms.length = 0;
res = await staffPost(`/registrations/${goat.id}/results/announce`, {});
const placed = reg.listEntries(goat.id).filter((e) => e.place).map((e) => [e.id, e.place]);
check(/results of \*\*Name the Goat\*\* are out/.test(res.flash) && placed.length === 2 && placed.every(([, p]) => p === 1), "announced: a tie shares 1st", JSON.stringify(placed) + res.flash);
check(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'registration.results'").get().n === 1, "and it's in the audit log");
page = await pubGet("/names");
check(page.body.includes("The results are in") && page.body.includes("Clover") && page.body.includes("by Ann Lee") && /<b>2<\/b> votes/.test(page.body), "the results show the winners, their names and the count", page.body.match(/reg-results[\s\S]{0,1500}/)?.[0]);
res = await staffPost(`/registrations/entries/${daisy.id}/hide`, {});
check(/Take them down first/.test(res.flash), "nothing can be hidden once results are out", res.flash);
res = await staffPost(`/registrations/${goat.id}/results/withdraw`, {});
check(reg.getRegistration(goat.id).resultsAt === null, "results taken down", res.flash);

// Hiding an entry takes its votes back.
res = await staffPost(`/registrations/entries/${biscuit.id}/hide`, {});
check(forms.totalVotes(goat.id) === 2 && /2 votes for it were taken back/.test(res.flash), "hiding an entry takes back the votes for it", res.flash);

// ---- Staff pick: a photo contest ----------------------------------------------------------------------
res = await staffPost("/registrations/new", { template: "photo", title: "Farm Photos", slug: "photos", fee: "", maxEntries: "1", judging: "staff", open: "1", capacity: "", shiftId: "", sponsorMin: "", booths: "" });
const photos = reg.registrationBySlug(guildId, "photos");
const photoQs = forms.questionsFor(photos.id);
check(photos.fee === 0 && photoQs[0].kind === "image" && photoQs[0].required, "a photo contest from its template");
res = await pubPost("/register/photos", "bo", { [`q${photoQs[1].id}`]: "Sunrise" });
check(/Your photo\W{0,3} needs an answer/.test(res.flash), "its photo is required", res.flash);
res = await pubPost("/register/photos", "bo", { [`q${photoQs[1].id}`]: "Sunrise" }, { [`q${photoQs[0].id}`]: { blob: new Blob([png]), name: "s.png" } });
const sunrise = reg.entriesFor(photos.id, 102)[0];
check(sunrise?.status === "paid", "an entry with its photo", res.flash);
res = await pubPost(`/register/photos/entries/${sunrise.id}/edit`, "bo", { [`q${photoQs[1].id}`]: "Sunrise over the barn" });
check(forms.answersFor(sunrise.id).get(photoQs[1].id) === "Sunrise over the barn" && forms.imageIdsForRegistration(photos.id).get(sunrise.id)?.size === 1, "editing keeps the photo without sending it again", res.flash);
res = await staffPost(`/registrations/${photos.id}/results/announce`, {});
check(/at least one entry a place/.test(res.flash), "nothing to announce until something's placed", res.flash);
res = await staffPost(`/registrations/entries/${sunrise.id}/place`, { place: "1" });
check(reg.getEntry(sunrise.id).place === 1, "staff place it 1st", res.flash);
dms.length = 0;
res = await staffPost(`/registrations/${photos.id}/results/announce`, {});
check(reg.getRegistration(photos.id).resultsAt !== null && /results of \*\*Farm Photos\*\* are out/.test(res.flash), "and announce it", res.flash);

// ---- The 5K still works: paid, through Fleeca ---------------------------------------------------------
const fiveQs = forms.questionsFor(fiveK.id);
const fleeca = await import(`${B}/ops/registrations.js`);
const r5k = await fleeca.enter(client, guildId, "5k", { gtawId: 12, characterId: 102, name: "Bo Diaz", userId: null }, { [`q${fiveQs[0].id}`]: "555-0123", [`q${fiveQs[1].id}`]: "Fast" });
const boRun = reg.entriesFor(fiveK.id, 102)[0];
check(r5k.ok && (r5k.value.kind === "pay" || r5k.value.kind === "later") && boRun.status === "unpaid" && forms.answersFor(boRun.id).get(fiveQs[0].id) === "555-0123", "a 5K entry is saved, waiting to pay, with its answers", JSON.stringify(r5k));
res = await staffPost(`/registrations/entries/${boRun.id}/paid`, {});
check(reg.getEntry(boRun.id).status === "paid" && reg.getEntry(boRun.id).paidHow === "hand", "marked paid by hand", res.flash);
page = await staffGet(`/registrations/${fiveK.id}/participants`);
check(page.body.includes("Phone number") && page.body.includes("555-0123") && page.body.includes("#1 · Bo Diaz · 555-0123 · Fast"), "the participants list is built from the questions");
res = await staffPost(`/registrations/${fiveK.id}/edit`, { title: "5K Run", slug: "5k", fee: "0", maxEntries: "1", judging: "none", open: "1", capacity: "", shiftId: "", sponsorMin: "", booths: "", sponsorsOpen: "1" });
check(/can't become free/.test(res.flash) && reg.getRegistration(fiveK.id).fee === 1000, "a paid registration with entries can't turn free", res.flash);

// ---- Sponsors still apply through the shared form reader ------------------------------------------------
res = await pubPost("/sponsor/5k", "eve", { business: "Ruiz Feed & Seed", phone: "555-0199", amount: "5000", booth: "Free samples", notes: "Happy to help" });
const sponsorRow = db.prepare("SELECT business, booth, notes, amount FROM sponsors WHERE character_id = 106").get();
check(sponsorRow?.business === "Ruiz Feed & Seed" && sponsorRow.booth === "Free samples" && sponsorRow.notes === "Happy to help" && sponsorRow.amount === 5000, "a sponsor application still reads every field", JSON.stringify(sponsorRow) + res.flash);

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
