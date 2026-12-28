import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
rmSync(`${S}/farmsheet.db`, { force: true });
const guildId = "900000000000000001", ownerId = "900000000000000002", finnId = "800000000000000001";
const port = 5393, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, handle, member, B } = await boot({ port, dbPath: `${S}/farmsheet.db`, guildId, ownerId, viewerId: ownerId });
const db = (await import(`${B}/db/schema.js`)).getDatabase();
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 600)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const people = { sess: ownerId, finn: finnId, foreman: finnId };
store.createWebSession({ id: "foreman", guildId, userId: finnId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
store.createWebSession({ id: "finn", guildId, userId: finnId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
const as = (sid) => { const id = people[sid]; member.id = id; member.user.id = id; member.permissions.has = () => sid === "sess"; };
const get = async (path, sid = "sess") => { as(sid); const r = await fetch(base + path, { redirect: "manual", headers: { cookie: `sh_session=${sid}` } }); return { status: r.status, body: html(await r.text()) }; };
const postPairs = async (path, pairs, sid = "sess") => {
  as(sid);
  const body = new URLSearchParams();
  for (const [k, v] of pairs) body.append(k, v);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_session=${sid}`, "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r), body: html(await r.text()) };
};

/** What a browser would send for the sheet form, as served, with `edits` applied by name. */
function serialise(page, edits = {}) {
  const form = page.match(/<form method="post" action="\/farm\/sheet" data-sheet(?:="true")?>([\s\S]*?)<\/form>/)?.[1] ?? "";
  const pairs = [];
  for (const tag of form.match(/<input[^>]*>|<select[^>]*>[\s\S]*?<\/select>/g) ?? []) {
    const name = tag.match(/name="([^"]*)"/)?.[1];
    if (!name) continue;
    if (tag.startsWith("<select")) {
      const chosen = tag.match(/<option value="([^"]*)" selected/)?.[1] ?? tag.match(/<option value="([^"]*)"/)?.[1];
      pairs.push([name, name in edits ? edits[name] : chosen]);
      continue;
    }
    const type = tag.match(/type="([^"]*)"/)?.[1];
    const value = tag.match(/value="([^"]*)"/)?.[1] ?? "";
    if (type === "checkbox") {
      const on = name in edits ? edits[name] : / checked/.test(tag);
      if (on) pairs.push([name, value]);
      continue;
    }
    if (type === "hidden" && value === "0" && form.includes(`name="${name}" value="1"`)) { pairs.push([name, value]); continue; }
    pairs.push([name, type !== "hidden" && name in edits ? edits[name] : value]);
  }
  return pairs;
}
const audits = () => db.prepare("SELECT action FROM audit_log WHERE action = 'farmtask.sheet'").all().length;

store.updateConfig(guildId, {});
{
  const a = store.createApplication({ guildId, userId: finnId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position='Farmhand/Worker', employment_status='active' WHERE id=?").run(a.id);
  store.saveAnswer(a.id, "first_name", "Finn", "Finn"); store.saveAnswer(a.id, "surname", "Reed", "Reed");
}
const make = (title, extra = {}) => store.createFarmTask({ guildId, title, body: `${title}.`, createdBy: ownerId, activeUntil: 0, ...extra });
const fence = make("Mend the north fence", { category: "Fields", location: "North field", pay: 400 });
const water = make("Water the polytunnel", { category: "Greenhouse", pay: 0 });
const eggs = make("Collect the eggs", { category: "Animals", location: "Hen house" });
const feed = make("Feed the goats", { category: "Animals" });
for (let i = 1; i <= 14; i += 1) make(`Weed bed ${i}`, { category: i % 2 ? "Fields" : "Greenhouse", pay: i * 50 });

// ---- Who sees it ----------------------------------------------------------------------------
let page = await get("/farm");
check(page.body.includes('href="/farm/sheet"'), "the Farm jobs page links to the sheet for managers");
page = await get("/farm/sheet");
check(page.status === 200 && page.body.includes("Edit jobs in a sheet") && page.body.includes(`name="r${fence.id}_pay" value="400"`), "the sheet renders, a row each", page.status);
check((page.body.match(/name="rows"/g) ?? []).length === 18, "every job is a row");
const finnPage = await get("/farm/sheet", "finn");
check(finnPage.status === 403 || finnPage.status === 302, "somebody without Manage farm jobs can't open it", finnPage.status + " " + finnPage.body.match(/<title>[^<]*/)?.[0]);
const farmFinn = await get("/farm", "finn");
check(!farmFinn.body.includes('href="/farm/sheet"'), "nor sees the link");
{
  // A foreman who manages farm jobs but hasn't the mass-editing power.
  const features = store.getConfig(guildId).positionFeatures;
  store.updateConfig(guildId, { positionFeatures: { ...features, "Farmhand/Worker": ["farmtasks.view", "farmtasks.manage"] } });
  as("foreman");
  let r = await fetch(base + "/farm/sheet", { redirect: "manual", headers: { cookie: "sh_session=foreman" } });
  check(r.status === 302 && r.headers.get("location") === "/farm" && /for the Founder, the Co-Founder/.test(flashOf(r)), "a farm manager without mass editing is sent back, told why", `${r.status} ${flashOf(r)}`);
  const farmPage = await get("/farm", "foreman");
  check(farmPage.body.includes("Mend the north fence") && !farmPage.body.includes('href="/farm/sheet"'), "and isn't shown the link");
  const sheetForOwner = await get("/farm/sheet");
  const forged = await postPairs("/farm/sheet", serialise(sheetForOwner.body, { [`r${fence.id}_pay`]: "5" }).map(([k, v]) => [k, k === "_csrf" ? "csrf" : v]), "foreman");
  check(forged.status === 302 && store.getFarmTask(fence.id).pay === 400, "nor can save one", `${forged.status} ${forged.flash}`);
  store.updateConfig(guildId, { positionFeatures: features });
}

// ---- Filters --------------------------------------------------------------------------------
page = await get("/farm/sheet?area=Animals");
check((page.body.match(/name="rows"/g) ?? []).length === 2 && page.body.includes("2 of 18 jobs"), "filtered to an area");
page = await get("/farm/sheet?q=weed");
check((page.body.match(/name="rows"/g) ?? []).length === 14, "searched by name");
page = await get("/farm/sheet?q=zzz");
check(page.body.includes("No jobs match that."), "a search with nothing found says so");

// ---- Saving several rows at once ------------------------------------------------------------
page = await get("/farm/sheet");
let res = await postPairs("/farm/sheet", serialise(page.body, {
  [`r${fence.id}_pay`]: "$1,250",
  [`r${water.id}_pay`]: "300",
  [`r${water.id}_location`]: "The polytunnel",
  [`r${eggs.id}_urgency`]: "urgent",
  [`r${feed.id}_enabled`]: false,
  [`r${feed.id}_category`]: "Goats",
}));
const after = (t) => store.getFarmTask(t.id);
check(res.status === 302 && /Saved 4 jobs/.test(res.flash), "four rows changed, saved together", `${res.status} ${res.flash} ${res.body.slice(0, 300)}`);
check(after(fence).pay === 1250 && after(water).pay === 300 && after(water).location === "The polytunnel", "pay with $ and commas, and a new location");
check(after(eggs).urgency === "urgent" && after(feed).enabled === 0 && after(feed).category === "Goats", "urgency, live and area too");
check(after(fence).body === "Mend the north fence." && after(fence).trigger === fence.trigger, "what the sheet doesn't show is kept");
check(audits() === 1, "one audit entry for the lot", audits());
const untouched = store.getFarmTasks(guildId, 500).filter((t) => t.title.startsWith("Weed"));
check(untouched.every((t) => t.updatedAt === store.getFarmTask(t.id).updatedAt), "rows nobody changed aren't touched");

// ---- A refresh can't save twice ---------------------------------------------------------------
const replay = serialise(page.body, { [`r${fence.id}_pay`]: "9" });
res = await postPairs("/farm/sheet", replay);
check(after(fence).pay === 1250, "the old form's single-use token is spent", res.flash);

// ---- Nothing changed --------------------------------------------------------------------------
page = await get("/farm/sheet");
res = await postPairs("/farm/sheet", serialise(page.body));
check(res.status === 302 && /Nothing had changed/.test(res.flash) && audits() === 1, "an untouched sheet saves nothing", res.flash);

// ---- A bad row refuses everything -------------------------------------------------------------
page = await get("/farm/sheet");
res = await postPairs("/farm/sheet", serialise(page.body, {
  [`r${fence.id}_pay`]: "lots",
  [`r${water.id}_pay`]: "999",
  [`r${eggs.id}_title`]: "",
}));
check(res.status === 400, "a bad row comes back as a refusal", res.status);
check(after(water).pay === 300, "and nothing is saved, not even the good rows");
check(res.body.includes("Nothing was saved") && res.body.includes(`#${fence.id}:`) && /whole number/i.test(res.body), "the wrong rows are marked with why", res.body.match(/sheet-error[\s\S]{0,300}/)?.[0]);
check(res.body.includes(`name="r${water.id}_pay" value="999"`) && res.body.includes(`name="r${fence.id}_pay" value="lots"`), "and what was typed is kept");
check(/name="r\d+_pay" value="999" data-was="300"[^>]*class="changed"/.test(res.body), "with the changed cells still marked");
// The refused page carries a fresh token, so fixing it and saving works.
res = await postPairs("/farm/sheet", serialise(res.body, { [`r${fence.id}_pay`]: "1300", [`r${eggs.id}_title`]: "Collect the eggs" }));
check(res.status === 302 && after(fence).pay === 1300 && after(water).pay === 999, "fixed and saved from the refused page", res.flash);

// ---- Somebody else changed a row meanwhile ----------------------------------------------------
page = await get("/farm/sheet");
await new Promise((r) => setTimeout(r, 5));
store.updateFarmTask(eggs.id, { pay: 75 });
res = await postPairs("/farm/sheet", serialise(page.body, { [`r${eggs.id}_pay`]: "80", [`r${feed.id}_pay`]: "20" }));
check(res.status === 400 && /changed this job since you opened the sheet/i.test(res.body) && after(eggs).pay === 75 && after(feed).pay === 0, "a row changed elsewhere since is refused, not overwritten", res.body.match(/sheet-error[\s\S]{0,300}/)?.[0]);
page = await get("/farm/sheet");
res = await postPairs("/farm/sheet", serialise(page.body, { [`r${eggs.id}_pay`]: "75" }));
check(/Nothing had changed/.test(res.flash), "an unchanged row isn't a conflict", res.flash);

// ---- Timing ------------------------------------------------------------------------------------
page = await get("/farm/sheet");
res = await postPairs("/farm/sheet", serialise(page.body, { [`r${water.id}_trigger`]: "daily", [`r${water.id}_at`]: "07:30" }));
check(res.status === 302 && after(water).trigger === "daily" && after(water).dailyMinute === 450, "made daily at 07:30", `${res.flash} ${res.body.match(/sheet-error[\s\S]{0,300}/)?.[0]}`);

// ---- A forged back is ignored ---------------------------------------------------------------------
page = await get("/farm/sheet");
res = await postPairs("/farm/sheet", serialise(page.body).map(([k, v]) => [k, k === "back" ? "https://evil.example/" : v]));
check(res.location === "/farm/sheet", "the redirect stays on the sheet", res.location);

// ---- Fill a column, without scripting ------------------------------------------------------------
{
  const weeds = store.getFarmTasks(guildId, 500).filter((t) => /^Weed bed [1-3]$/.test(t.title)).map((t) => t.id);
  page = await get("/farm/sheet");
  check(page.body.includes('name="pick"') && page.body.includes('name="fill_column"') && page.body.includes("Fill ticked rows"), "each row has a tick, and the bar a Fill");
  const auditsBefore = audits();
  const withPicks = (body, picks, extra) => [...serialise(body, Object.fromEntries(picks.map((id) => [`pick`, true]))).filter(([k]) => k !== "pick"), ...picks.map((id) => ["pick", String(id)]), ...extra];
  res = await postPairs("/farm/sheet", withPicks(page.body, weeds, [["fill", "1"]]).map(([k, v]) => [k, k === "fill_column" ? "pay" : k === "fill_value" ? "777" : v]));
  check(res.status === 200 && /Filled Pays for 3 rows/.test(res.body), "Fill sends the sheet back filled, and says so", `${res.status} ${res.body.match(/sheet-fill-note[^<]*<?[^<]*/)?.[0]}`);
  check(weeds.every((id) => new RegExp(`name="r${id}_pay" value="777" data-was="\\d+"[^>]*class="changed"`).test(res.body)), "each ticked row's cell is filled and marked changed");
  check(weeds.every((id) => new RegExp(`name="pick" value="${id}" checked`).test(res.body)), "the ticked rows stay ticked");
  check(weeds.every((id) => store.getFarmTask(id).pay !== 777) && audits() === auditsBefore, "nothing is saved by filling");
  // Save what came back.
  res = await postPairs("/farm/sheet", serialise(res.body));
  check(res.status === 302 && /Saved 3 jobs/.test(res.flash) && weeds.every((id) => store.getFarmTask(id).pay === 777), "and Save keeps the filled cells", res.flash);

  page = await get("/farm/sheet");
  res = await postPairs("/farm/sheet", withPicks(page.body, weeds, [["fill", "1"]]).map(([k, v]) => [k, k === "fill_column" ? "urgency" : k === "fill_value" ? "Urgent" : v]));
  check(weeds.every((id) => new RegExp(`name="r${id}_urgency"[^>]*>[\\s\\S]*?<option value="urgent" selected`).test(res.body)), "a pick column fills by its label");
  res = await postPairs("/farm/sheet", withPicks(page.body, weeds, [["fill", "1"]]).map(([k, v]) => [k, k === "fill_column" ? "live" : k === "fill_value" ? "no" : v]));
  check(weeds.every((id) => !new RegExp(`name="r${id}_enabled" value="1" checked`).test(res.body)), "a tick column fills with yes or no");
  res = await postPairs("/farm/sheet", withPicks(page.body, weeds, [["fill", "1"]]).map(([k, v]) => [k, k === "fill_column" ? "urgency" : k === "fill_value" ? "panic" : v]));
  check(res.status === 400 && /Urgency has to be one of/.test(res.body), "a pick that isn't one is refused, saying what it can be", res.body.match(/sheet-fill-note[^>]*>[^<]*/)?.[0]);
  res = await postPairs("/farm/sheet", [...serialise(page.body), ["fill", "1"]].map(([k, v]) => [k, k === "fill_value" ? "x" : v]));
  check(res.status === 400 && /Tick the rows to fill first/.test(res.body), "with nothing ticked, it says to tick rows first");
  res = await postPairs("/farm/sheet", withPicks(page.body, weeds, [["fill", "1"]]).map(([k, v]) => [k, k === "fill_column" ? "nonsense" : v]));
  check(res.status === 400 && /Pick the column/.test(res.body), "a made-up column is refused");
  // Filling spends no token: the page's own form still saves.
  res = await postPairs("/farm/sheet", serialise(page.body, { [`r${weeds[0]}_weight`]: "7" }));
  check(res.status === 302 && store.getFarmTask(weeds[0]).weight === 7, "the sheet still saves after a fill or two", res.flash);
  const forgedFill = await postPairs("/farm/sheet", withPicks(page.body, weeds, [["fill", "1"]]).map(([k, v]) => [k, k === "fill_column" ? "pay" : k === "fill_value" ? "5" : v]), "finn");
  check(forgedFill.status !== 200 || !forgedFill.body.includes("Filled"), "somebody without the sheet can't use Fill either", forgedFill.status);
}

// ---- In a browser ----------------------------------------------------------------------------------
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
    tab.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await tab.goto(origin + "/farm/sheet");
    check(await tab.locator("[data-sheet-cols]").isVisible(), `${theme}: the column picker shows with scripting`);
    if (theme === "dark") {
      const pinned = await tab.evaluate(() => {
        const sc = document.querySelector(".sheet-scroll");
        sc.scrollLeft = 600; sc.scrollTop = 200;
        const td = document.querySelector("td.sheet-title").getBoundingClientRect(), th = document.querySelector("thead th").getBoundingClientRect(), box = sc.getBoundingClientRect();
        const ok = Math.abs(td.left - box.left) < 3 && Math.abs(th.top - box.top) < 3;
        sc.scrollLeft = 0; sc.scrollTop = 0;
        return ok;
      });
      check(pinned, "the Job column and the header row stay put as the sheet scrolls");
    }
    const pay = tab.locator(`input[name="r${fence.id}_pay"]`);
    await pay.fill(theme === "dark" ? "1500" : "1600");
    await tab.locator(`input[name="r${water.id}_location"]`).fill(theme === "dark" ? "Polytunnel 2" : "Polytunnel 3");
    await tab.locator(`input[name="r${feed.id}_enabled"][type=checkbox]`).setChecked(theme === "dark");
    check(await pay.evaluate((el) => el.classList.contains("changed")), `${theme}: a changed cell is marked`);
    check(/3 unsaved changes in 3 jobs/.test(await tab.locator("[data-sheet-count]").textContent()), `${theme}: the bar counts them`, await tab.locator("[data-sheet-count]").textContent());
    // Enter moves down the column instead of sending the form.
    await pay.focus();
    await tab.keyboard.press("Enter");
    const focused = await tab.evaluate(() => document.activeElement?.getAttribute("name"));
    check(/^r\d+_pay$/.test(focused) && focused !== `r${fence.id}_pay`, `${theme}: Enter moves down the column`, focused);
    await tab.keyboard.press("ArrowUp");
    check(await tab.evaluate(() => document.activeElement?.getAttribute("name")) === `r${fence.id}_pay`, `${theme}: and ArrowUp back`);
    // Hide a column; it stays hidden on the next visit.
    await tab.locator("[data-sheet-cols] summary").click();
    await tab.locator('[data-sheet-cols] input[value="weight"]').uncheck();
    check(!(await tab.locator('th[data-col="weight"]').isVisible()), `${theme}: a column can be hidden`);
    if (theme === "dark") {
      await tab.locator("[data-sheet-cols] summary").click();
      await tab.screenshot({ path: `${S}/farm-sheet-dark.png` });
      // Leaving asks first.
      let asked = false;
      tab.on("dialog", async (d) => { asked = d.type() === "beforeunload"; await d.dismiss(); });
      await tab.locator(".desk-back a").click();
      await tab.waitForTimeout(300);
      check(asked && tab.url().endsWith("/farm/sheet"), "leaving with unsaved changes asks first", `${asked} ${tab.url()}`);
      // Save from the browser.
      await tab.locator("[data-sheet-save]").click();
      await tab.waitForURL(/\/farm\/sheet$/);
      check(after(fence).pay === 1500 && after(water).location === "Polytunnel 2" && after(feed).enabled === 1, "saved from the browser");
      check(!(await tab.locator('th[data-col="weight"]').isVisible()), "the hidden column is remembered");
      await tab.locator("[data-sheet-cols] summary").click();
      await tab.locator('[data-sheet-cols] input[value="weight"]').check();
    } else {
      await tab.locator("[data-sheet-cols] summary").click();
      await tab.screenshot({ path: `${S}/farm-sheet-light.png` });
    }
    await ctx.close();
  }
  // A refused save, as it looks.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await ctx.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
    const tab = await ctx.newPage();
    await tab.goto(origin + "/farm/sheet");
    await tab.locator(`input[name="r${eggs.id}_pay"]`).fill("a dozen");
    await tab.locator(`input[name="r${feed.id}_weight"]`).fill("3");
    await tab.locator("[data-sheet-save]").click();
    await tab.waitForLoadState();
    check(await tab.locator("tr.sheet-error").count() === 1, "the browser shows the refused row");
    await tab.screenshot({ path: `${S}/farm-sheet-refused.png` });
    await ctx.close();
  }
  // Fill, in the page.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await ctx.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
    const tab = await ctx.newPage();
    tab.on("pageerror", (e) => errors.push(e.message));
    await tab.goto(origin + "/farm/sheet?area=Greenhouse");
    const ids = await tab.locator("input.sheet-pick").evaluateAll((els) => els.map((el) => el.value));
    check(await tab.locator("[data-sheet-all]").isVisible(), "a box to tick every row shows with scripting");
    await tab.locator("[data-sheet-all] input").check();
    check(await tab.locator("input.sheet-pick:checked").count() === ids.length && (await tab.locator("[data-fill-go]").textContent()) === `Fill ${ids.length} rows` && ids.length > 1, "ticking it ticks them all, and the button counts them", await tab.locator("[data-fill-go]").textContent());
    await tab.locator("[name=fill_column]").selectOption("urgency");
    check(await tab.locator('[data-fill-choice="urgency"]').isVisible() && !(await tab.locator("[data-fill-text]").isVisible()), "a pick column offers its choices instead of typing");
    await tab.locator('[data-fill-choice="urgency"]').selectOption("timely");
    await tab.locator("[data-fill-go]").click();
    check(tab.url().endsWith("/farm/sheet?area=Greenhouse"), "Fill stays on the page", tab.url());
    const filled = await tab.evaluate((list) => list.map((id) => document.querySelector(`select[name="r${id}_urgency"]`).value), ids);
    check(filled.every((v) => v === "timely"), "every ticked row is filled", filled.join());
    check(/unsaved change/.test(await tab.locator("[data-sheet-count]").textContent()) && (await tab.locator("[data-fill-note]").textContent()).startsWith(`Filled Urgency for ${ids.length} rows`), "marked as changes to save, and it says so");
    await tab.locator("[name=fill_column]").selectOption("weight");
    await tab.locator("[data-sheet-all] input").uncheck();
    // Shift-click ticks a run of rows.
    await tab.goto(origin + "/farm/sheet?q=weed");
    const boxes = tab.locator("input.sheet-pick");
    await boxes.nth(1).click();
    await boxes.nth(4).click({ modifiers: ["Shift"] });
    check(await tab.locator("input.sheet-pick:checked").count() === 4, "shift-click ticks the rows between", await tab.locator("input.sheet-pick:checked").count());
    await tab.locator("[name=fill_column]").selectOption("pay");
    await tab.locator("[data-fill-text]").fill("650");
    await tab.locator("[data-fill-text]").press("Enter");
    const picked = await tab.locator("input.sheet-pick:checked").evaluateAll((els) => els.map((el) => el.value));
    check((await tab.evaluate((list) => list.map((id) => document.querySelector(`input[name="r${id}_pay"]`).value), picked)).every((v) => v === "650"), "Enter in the value fills too, and doesn't send the form");
    await tab.screenshot({ path: `${S}/farm-sheet-fill.png` });
    await tab.locator("[data-sheet-save]").click();
    await tab.waitForURL(/\/farm\/sheet\?q=weed$/);
    check(picked.every((id) => store.getFarmTask(Number(id)).pay === 650), "and Save keeps it");
    await ctx.close();
  }
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await phone.addCookies([{ name: "sh_session", value: "sess", url: origin }, { name: "sh_theme", value: "dark", url: origin }]);
  const ph = await phone.newPage();
  await ph.goto(origin + "/farm/sheet");
  check(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "phone: the page doesn't scroll sideways (the sheet scrolls inside its box)");
  await ph.screenshot({ path: `${S}/farm-sheet-phone.png` });
  check(errors.length === 0, "no script errors", errors.join(" | "));
  await browser.close();
}

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
