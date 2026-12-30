// Mail with several people on it: choosing them in the browser, one tag each, To
// and Cc; the letter reaching every one of them; and Reply all keeping everybody in.
import { S, needBrowser } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/mail-people.db${f}`, { force: true });

const guildId = "950000000000000001", ownerId = "950000000000000002";
const port = 5425, origin = `http://localhost:${port}`;
const { store, handle, B } = await boot({ port, dbPath: `${S}/mail-people.db`, guildId, ownerId, viewerId: ownerId });
const { getDatabase } = await import(`${B}/db/schema.js`);
const mail = await import(`${B}/mail.js`);
const mailStore = await import(`${B}/db/mailStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };

const db = getDatabase();
const person = (userId, first, last, position) => {
  const a = store.createApplication({ guildId, userId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, employment_status='active' WHERE id=?").run(position, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", last, last);
  return a.id;
};
const boxOf = (appId) => mailStore.mailboxForApplication(appId);
const me = person(ownerId, "Tom", "Kirkland", "Owner");
const finn = person("950000000000000011", "Finn", "Harlow", "Store Clerk");
const marg = person("950000000000000012", "Marguerite", "Bell", "General Manager");
const svet = person("950000000000000013", "Svetka", "Orlova", "General Manager");
mail.ensureStaffMailboxes(guildId);
const [mine, finnBox, margBox, svetBox] = [me, finn, marg, svet].map(boxOf);
check(mine && finnBox && margBox && svetBox, "everybody on the books has a mailbox");

// ---- Several people, in the browser --------------------------------------------------------------
const { chromium } = await needBrowser(fails);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addCookies([{ name: "sh_session", value: "sess", url: origin }]);
const tab = await ctx.newPage();
const errors = [];
tab.on("pageerror", (e) => errors.push(e.message));
await tab.goto(`${origin}/mail/${mine.id}/inbox`);
await tab.locator("a.mail-new").click();
await tab.waitForLoadState();
check(await tab.locator(".mail-picker").count() === 2, "To and Cc each become a box of people");
const to = tab.locator(".mail-picker").first().locator(".mail-entry");
const cc = tab.locator(".mail-picker").nth(1).locator(".mail-entry");
const toValue = () => tab.locator('input[name="to"]').inputValue();

await to.click();
await to.type("Fin");
check((await tab.locator(".mail-suggest li").allInnerTexts()).some((t) => t.includes("Finn Harlow")), "typing suggests from the address book");
await tab.keyboard.press("Enter");
await to.type("Marg");
await tab.locator(".mail-suggest li").first().dispatchEvent("mousedown");
let value = await toValue();
check(value.includes("finn.harlow@") && value.includes("marguerite.bell@") && (await tab.locator(".mail-tag").count()) === 2, "a second person is added beside the first, not in place of them", value);
await to.type("fin");
check(!(await tab.locator(".mail-suggest li").allInnerTexts()).some((t) => t.includes("Finn Harlow")), "somebody already on it isn't suggested again");
await tab.keyboard.press("Escape");
await to.fill("");
await tab.locator(".mail-tag-x").first().click();
value = await toValue();
check(!value.includes("finn.harlow@") && value.includes("marguerite.bell@"), "the × takes one person off", value);
await to.type(`${finnBox.address};`);
value = await toValue();
check(value.includes("Finn Harlow <finn.harlow@"), "an address typed with a ; becomes a tag too", value);
await to.press("Backspace");
check(!(await toValue()).includes("finn.harlow@"), "Backspace in an empty box takes the last one off");
await to.type("Finn Harlow");
await tab.keyboard.press("Enter");
await cc.click();
await cc.type("Svetka Orlova");
await tab.keyboard.press("Enter");
await tab.fill('input[name="subject"]', "Saturday rota");
await tab.fill('textarea[name="body"]', "Hello all.");
await Promise.all([tab.waitForNavigation(), tab.click('button[name="do"][value="send"]')]);
const sent = db.prepare("SELECT * FROM mail_messages WHERE subject = 'Saturday rota'").get();
const recipients = sent ? JSON.parse(sent.recipients) : [];
check(recipients.filter((r) => !r.cc).map((r) => r.mailboxId).sort().join() === [margBox.id, finnBox.id].sort().join() && recipients.filter((r) => r.cc).map((r) => r.mailboxId).join() === String(svetBox.id), "sent with two on To and one on Cc", JSON.stringify(recipients));
for (const box of [finnBox, margBox, svetBox]) {
  check(mailStore.listItems(box.id, "inbox").some((item) => item.message.subject === "Saturday rota"), `it reached ${box.displayName}'s inbox`);
}
check(errors.length === 0, "no script errors", errors.join(" | "));
await browser.close();

// ---- Reply all keeps everybody --------------------------------------------------------------------
const theirs = mailStore.listItems(margBox.id, "inbox").find((item) => item.message.subject === "Saturday rota");
const start = mail.composeStart(margBox, "replyall", theirs);
check(start.to.includes("tom.kirkland@") && start.to.includes("finn.harlow@") && !start.to.includes("marguerite.bell@") && start.cc.includes("svetka.orlova@"), "Marguerite's Reply all goes to the sender and Finn, with Svetka still on Cc, and not to herself", JSON.stringify(start));
const reply = mail.send(null, margBox, { ...start, body: "Works for me." }, { userId: "950000000000000012", rules: { outsider: false } });
check(reply.ok && reply.value.recipients.length === 3, "and sending it reaches all three", reply.ok ? JSON.stringify(reply.value.recipients) : reply.reason);

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
