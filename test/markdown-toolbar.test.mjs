// The markdown toolbar: buttons that write markdown into the box (and take it off
// again), keyboard shortcuts, undo, and a preview drawn by the server's renderer.
import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/md-toolbar.db${f}`, { force: true });

const guildId = "960000000000000001", ownerId = "960000000000000002";
const port = 5427, origin = `http://localhost:${port}`;
const { store, handle, B } = await boot({ port, dbPath: `${S}/md-toolbar.db`, guildId, ownerId, viewerId: ownerId });
const { getDatabase } = await import(`${B}/db/schema.js`);
const mail = await import(`${B}/mail.js`);
const mailStore = await import(`${B}/db/mailStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };

const db = getDatabase();
const a = store.createApplication({ guildId, userId: ownerId, track: "paid", workspaceMode: "private_thread" });
db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position='Owner', employment_status='active' WHERE id=?").run(a.id);
store.saveAnswer(a.id, "first_name", "Tom", "Tom"); store.saveAnswer(a.id, "surname", "Kirkland", "Kirkland");
mail.ensureStaffMailboxes(guildId);
const box = mailStore.mailboxForApplication(a.id);

// ---- The preview, from outside -------------------------------------------------------------------
const form = new URLSearchParams({ text: "**hi**" });
let r = await fetch(`http://127.0.0.1:${port}/assets/markdown-preview`, { method: "POST", headers: { origin: "https://elsewhere.example", "content-type": "application/x-www-form-urlencoded" }, body: form });
check(r.status === 403, "another site can't use the preview", r.status);
r = await fetch(`http://127.0.0.1:${port}/assets/markdown-preview`, { method: "POST", headers: { origin, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ text: "**hi** <script>x</script>" }) });
const drawn = (await r.json()).html;
check(drawn.includes("<strong>hi</strong>") && !drawn.includes("<script>"), "our own pages get it drawn, escaped", drawn);

// ---- In a browser ---------------------------------------------------------------------------------
const { chromium } = await needBrowser(fails);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addCookies([{ name: "sh_session", value: "sess", url: origin }]);
const tab = await ctx.newPage();
const errors = [];
tab.on("pageerror", (e) => errors.push(e.message));
await tab.goto(`${origin}/mail/${box.id}/inbox?compose=new`);
const area = tab.locator('textarea[name="body"]');
check(await tab.locator(".md-bar").count() >= 1 && await tab.locator(".md-bar .md-bold").count() >= 1, "the message box has the toolbar");
const value = () => area.inputValue();
const select = (start, end) => area.evaluate((el, [s, e]) => { el.focus(); el.setSelectionRange(s, e); }, [start, end]);
const bar = tab.locator(".md-bar").first();

await area.fill("Hello there\nApples\nPears");
await select(0, 5);
await bar.locator(".md-bold").click();
check((await value()).startsWith("**Hello** there"), "Bold wraps the selection", await value());
await bar.locator(".md-bold").click();
check((await value()).startsWith("Hello there"), "and pressed again takes it off", await value());
await select(0, 5);
await tab.keyboard.press("Control+i");
check((await value()).startsWith("*Hello* there"), "Ctrl+I makes it italic", await value());
await tab.keyboard.press("Control+z");
check((await value()).startsWith("Hello there"), "and Ctrl+Z undoes it", await value());
const v = await value();
await select(v.indexOf("Apples"), v.length);
await bar.locator(".md-bullets").click();
check((await value()).endsWith("- Apples\n- Pears"), "Bulleted list marks every line in the selection", await value());
await bar.locator(".md-numbers").click();
check((await value()).endsWith("1. Apples\n2. Pears"), "Numbered list numbers them in turn", await value());
await select(6, 11);
await bar.locator(".md-link").click();
const linked = await value();
const chosenNow = await area.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd));
check(linked.startsWith("Hello [there](https://)") && chosenNow === "https://", "Link wraps the words and leaves the address selected to type", linked + " | " + chosenNow);
await tab.keyboard.type("https://harmony.example");
await bar.locator(".md-preview-toggle").click();
await tab.waitForFunction(() => !document.querySelector(".md-preview").textContent.includes("Drawing"));
const html = await tab.locator(".md-preview").innerHTML();
check(html.includes('href="https://harmony.example"') && html.includes("<ol") && !(await area.isVisible()), "Preview shows it as it will look, in place of the box", html);
check(await bar.locator(".md-bold").isDisabled(), "and the buttons rest while previewing");
await bar.locator(".md-preview-toggle").click();
check(await area.isVisible(), "Edit brings the box back");
// The words go as written.
await tab.locator('.mail-picker .mail-entry').first().type(box.address + ";");
await tab.fill('input[name="subject"]', "Formatting");
await Promise.all([tab.waitForNavigation(), tab.click('button[name="do"][value="send"]')]);
const sent = db.prepare("SELECT body FROM mail_messages WHERE subject = 'Formatting'").get();
check(sent && sent.body.startsWith("Hello [there](https://harmony.example)") && sent.body.replace(/\r\n/g, "\n").includes("1. Apples\n2. Pears"), "what's sent is the markdown in the box", JSON.stringify(sent?.body));

// The website editor and the policies page carry it too.
await tab.goto(`${origin}/policies/new`);
check(await tab.locator("textarea[data-markdown] + .md-preview, .md-bar + textarea[data-markdown]").count() >= 1 || (await tab.locator(".md-bar").count()) >= 1, "the policy editor has it");
check(errors.length === 0, "no script errors", errors.join(" | "));
await browser.close();

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
