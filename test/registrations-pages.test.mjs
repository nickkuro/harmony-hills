import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync, readFileSync } from "node:fs";
for (const f of ["regshots.db", "regshots.db-wal", "regshots.db-shm"]) rmSync(`${S}/${f}`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002";
const port = 5396, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { client, handle, B } = await boot({ port, dbPath: `${S}/regshots.db`, guildId, ownerId, viewerId: ownerId });
// Harmony Hills seeds no 5K; these checks borrow its page, made here.
await (await import("./support/market.mjs")).seedPaidEvent(B, guildId);
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const reg = await import(`${B}/db/registrationStore.js`);
const forms = await import(`${B}/db/registrationFormStore.js`);
const ops = await import(`${B}/ops/registrations.js`);
const judging = await import(`${B}/ops/registrationJudging.js`);
const publicStore = await import(`${B}/db/publicStore.js`);
const site = await import(`${B}/db/siteStore.js`);
const { TEMPLATES } = await import(`${B}/registrationQuestions.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 300)}`); if (!ok) fails.push(what); };
await fetch(base + "/");

const people = [
  ["ann", 11, 101, "Ann", "Lee"], ["bo", 12, 102, "Bo", "Diaz"], ["cy", 13, 103, "Cy", "Moss"], ["dee", 14, 104, "Dee", "Park"],
  ["eve", 15, 105, "Eve", "Ruiz"], ["fin", 16, 106, "Fin", "Odum"], ["gus", 17, 107, "Gus", "Hale"],
];
for (const [name, gtawId, id, firstname, lastname] of people) {
  publicStore.createPublicSession({ id: `pub-${name}`, guildId, gtawId, username: name, characters: [{ id, firstname, lastname }], characterId: id, csrfToken: "p", expiresAt: Date.now() + 3600_000 });
}
const who = (name) => { const p = people.find((x) => x[0] === name); return { gtawId: p[1], characterId: p[2], name: `${p[3]} ${p[4]}`, userId: null }; };

// A naming contest with a couple of extra questions, on its own page.
const made = ops.createRegistration(client, ownerId, guildId, { slug: "goat-name", title: "Name the Goat", fee: 0, capacity: null, shiftId: null, open: true, sponsorsOpen: false, sponsorMin: null, booths: null, maxEntries: 3, judging: "vote", voteOpensAt: null, voteClosesAt: null, voteFee: 0 }, [
  ...TEMPLATES.naming.questions,
  { kind: "choice", label: "Which goat is it for?", help: null, required: true, options: ["Billy", "Nanny", "The new kid"], public: true, max: null },
  { kind: "yesno", label: "Coming to the naming day?", help: "We'll save you a seat.", required: false, options: [], public: false, max: null },
]);
const goat = made.value;
const qs = forms.questionsFor(goat.id);
const fivePage = site.getSitePage(guildId, "5k");
const blocks = JSON.parse(fivePage.published)
  .filter((b) => b.type !== "sponsor")
  .map((b) => (b.type === "registration" ? { ...b, registration: "goat-name", heading: "Suggest a name", eyebrow: "Naming contest" } : b))
  .map((b) => (b.type === "hero" ? { ...b, heading: "Name the Goat", body: "Our newest kid needs a name. Send up to three, then vote for your favourite." } : b));
site.createSitePage({ guildId, slug: "names", title: "Name the Goat", published: JSON.stringify(blocks) });

const answer = (name, why, goatName = "The new kid", coming = "yes") => ({ [`q${qs[0].id}`]: name, [`q${qs[1].id}`]: why, [`q${qs[2].id}`]: goatName, [`q${qs[3].id}`]: coming });
await ops.enter(client, guildId, "goat-name", who("ann"), answer("Clover", "She was born on St Patrick's Day, so she's our lucky one."));
await ops.enter(client, guildId, "goat-name", who("ann"), answer("Daisy", "She keeps eating the daisies by the fence."));
await ops.enter(client, guildId, "goat-name", who("bo"), answer("Biscuit", "Same colour as one."));
await ops.enter(client, guildId, "goat-name", who("cy"), answer("Moonbeam", "Pale coat, wakes everyone at night."));
await ops.enter(client, guildId, "goat-name", who("dee"), answer("Pepper", "Tiny, and full of beans."));
await ops.enter(client, guildId, "goat-name", who("eve"), answer("Juniper", "After the bush she hides under."));

const { chromium } = await needBrowser(fails);
const browser = await chromium.launch();
const errors = [];
const open = async ({ path, cookies, theme = "dark", width = 1400, height = 2600, mobile = false }) => {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width, height }, deviceScaleFactor: 2 });
  await ctx.addCookies([...cookies.map(([name, value]) => ({ name, value, url: origin })), { name: "sh_theme", value: theme, url: origin }, { name: "sh_site_theme", value: theme, url: origin }]);
  const tab = await ctx.newPage();
  tab.on("pageerror", (e) => errors.push(`${path}: ${e.message}`));
  await tab.goto(origin + path);
  return { ctx, tab };
};
const shot = async (opts, name, selector) => {
  const { ctx, tab } = await open(opts);
  if (opts.prep) await opts.prep(tab);
  const wide = await tab.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (opts.mobile) check(!wide, `${name}: no sideways scroll on a phone`);
  if (selector && !opts.mobile) await tab.locator(selector).first().screenshot({ path: `${S}/${name}.png` });
  else await tab.screenshot({ path: `${S}/${name}.png`, fullPage: true });
  await ctx.close();
};

// The dashboard: templates, then the contest's own page.
await shot({ path: "/registrations?template=naming#new", cookies: [["sh_session", "sess"]] }, "reg-templates", "#new");
await shot({ path: `/registrations/${goat.id}`, cookies: [["sh_session", "sess"]] }, "reg-dashboard-form", "#form");

// The website: entering, with Ann's two entries above the form.
await shot({ path: "/names", cookies: [["sh_public", "pub-ann"]], prep: async (t) => t.locator(".reg-more summary").click() }, "reg-site-entries", "#register");
await shot({ path: "/names", cookies: [["sh_public", "pub-gus"]], theme: "light" }, "reg-site-form-light", "#register");
await shot({ path: "/names", cookies: [["sh_public", "pub-gus"]], mobile: true }, "reg-site-form-phone", "#register");

// Voting.
judging.openVotingNow(client, ownerId, reg.getRegistration(goat.id));
reg.setVoting(goat.id, Date.now() - 1000, Date.now() + 2 * 86400_000);
const ids = Object.fromEntries(reg.listEntries(goat.id).map((e) => [forms.answersFor(e.id).get(qs[0].id), e.id]));
for (const [voter, pick] of [["bo", "Clover"], ["cy", "Clover"], ["dee", "Clover"], ["eve", "Moonbeam"], ["fin", "Pepper"], ["ann", "Moonbeam"], ["gus", "Biscuit"]]) {
  const r = judging.castVote(guildId, "goat-name", who(voter), ids[pick]);
  if (!r.ok) console.log("vote refused", voter, pick, r.reason);
}
await shot({ path: "/names", cookies: [["sh_public", "pub-gus"]] }, "reg-site-ballot", "#register");
await shot({ path: "/names", cookies: [["sh_public", "pub-gus"]], mobile: true }, "reg-site-ballot-phone", "#register");
await shot({ path: `/registrations/${goat.id}`, cookies: [["sh_session", "sess"]] }, "reg-dashboard-judging", "#judging");
await shot({ path: `/registrations/${goat.id}`, cookies: [["sh_session", "sess"]], width: 1600 }, "reg-dashboard-entries", "#entries + *");

// Results.
judging.closeVotingNow(client, ownerId, reg.getRegistration(goat.id));
const out = await judging.announceResults(client, ownerId, reg.getRegistration(goat.id));
check(out.ok, "results announced", out.ok ? "" : out.reason);
await shot({ path: "/names", cookies: [["sh_public", "pub-gus"]], prep: async (t) => t.locator(".reg-count summary").click() }, "reg-site-results", "#register");
await shot({ path: "/names", cookies: [["sh_public", "pub-gus"]], theme: "light" }, "reg-site-results-light", "#register");
await shot({ path: "/names", cookies: [], mobile: true }, "reg-site-results-phone", "#register");
await shot({ path: `/registrations/${goat.id}`, cookies: [["sh_session", "sess"]], mobile: true }, "reg-dashboard-phone");

check(errors.length === 0, "no script errors", errors.join(" | "));
await browser.close();
await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
