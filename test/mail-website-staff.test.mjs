// Staff signed in on the website before it knows it's them: no second mailbox opened
// there, the way to their staff mail instead, and any mail already caught in a
// visitor's mailbox moved into their staff one once their file knows their character.
import { S } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/mail-site-staff.db${f}`, { force: true });

const guildId = "990000000000000001", ownerId = "990000000000000002";
const port = 5433, base = `http://127.0.0.1:${port}`;
const { store, handle, B } = await boot({ port, dbPath: `${S}/mail-site-staff.db`, guildId, ownerId, viewerId: ownerId });
const { getDatabase } = await import(`${B}/db/schema.js`);
const mail = await import(`${B}/mail.js`);
const mailStore = await import(`${B}/db/mailStore.js`);
const publicStore = await import(`${B}/db/publicStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const get = async (path, cookie) => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie } }); return { status: r.status, location: r.headers.get("location"), setCookie: r.headers.get("set-cookie") ?? "", body: html(await r.text()) }; };

const db = getDatabase();
const person = (userId, first, last, position) => {
  const a = store.createApplication({ guildId, userId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, employment_status='active' WHERE id=?").run(position, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", last, last);
  return store.getApplication(a.id);
};
person(ownerId, "Tom", "Kirkland", "Owner");
const svetkaId = "990000000000000011";
let svetka = person(svetkaId, "Svetka", "Koltsova", "General Manager");
mail.ensureStaffMailboxes(guildId);
const tom = mailStore.listMailboxes(guildId).find((box) => box.displayName === "Tom Kirkland");
const staffBox = () => mailStore.mailboxForApplication(svetka.id);
const session = (id, gtawId, characterId) =>
  publicStore.createPublicSession({ id, guildId, gtawId, username: `u${gtawId}`, characters: [{ id: characterId, firstname: "Svetka", lastname: "Koltsova" }], characterId, csrfToken: "p", expiresAt: Date.now() + 3600_000 });
session("pub-svetka", 701, 7001);

// ---- Not linked: told where her mail is, and no second mailbox --------------------------------------
let page = await get("/site/mail", "sh_public=pub-svetka");
check(page.status === 200 && page.body.includes("Your mail is your staff mailbox") && page.body.includes('href="/mail"') && page.body.includes("/link-discord?next="), "a staff member's character on the website is told her mail is her staff mailbox, and how to link", page.status);
check(!mailStore.mailboxForCharacter(guildId, 7001), "and no visitor's mailbox is opened for her");
page = await get("/site/mail?anyway=1", "sh_public=pub-svetka");
check(page.status === 302 && /sh_mail_here=1/.test(page.setCookie), "somebody who only shares the name can use website mail anyway, and it's remembered", page.status + page.setCookie);
page = await get("/site/mail", "sh_public=pub-svetka; sh_mail_here=1");
check(page.status === 302 && page.location.startsWith("/site/mail/"), "after which it opens as usual", page.location);

// What the confused case looked like: she wrote from that visitor's mailbox.
const visitorBox = mailStore.mailboxForCharacter(guildId, 7001);
const sent = mail.send(null, visitorBox, { to: tom.address, cc: "", subject: "Lost in space", body: "Did this arrive?", importance: "normal", inReplyTo: null, draftItemId: null }, { userId: null, rules: { outsider: true } });
check(sent.ok && mailStore.listItems(tom.id, "inbox").some((item) => item.message.subject === "Lost in space"), "(it did reach Tom, from the visitor's address)");
const theirReply = mailStore.listItems(tom.id, "inbox").find((item) => item.message.subject === "Lost in space");
mail.send(null, tom, { ...mail.composeStart(tom, "reply", theirReply), body: "It did!" }, { userId: ownerId, rules: { outsider: false } });
check(mailStore.listItems(visitorBox.id, "inbox").length === 1 && mailStore.listItems(staffBox().id, "inbox").length === 0, "(and Tom's reply went to the visitor's mailbox, not her staff one)");

// ---- Once her file knows her character, that mail moves into her staff mailbox ---------------------
store.setApplicationCharacter(svetka.id, guildId, 7001);
svetka = store.getApplication(svetka.id);
mail.ensureStaffMailbox(svetka);
const mine = staffBox();
check(!mailStore.getMailbox(visitorBox.id) && mailStore.listItems(mine.id, "inbox").some((item) => item.message.body === "It did!") && mailStore.listItems(mine.id, "sent").some((item) => item.message.subject === "Lost in space"), "the visitor's mailbox goes, and its Inbox and Sent Items are in her staff mailbox");
const again = mail.send(null, tom, { to: `Svetka Koltsova <${visitorBox.address}>`, cc: "", subject: "Old address", body: "Hi", importance: "normal", inReplyTo: null, draftItemId: null }, { userId: ownerId, rules: { outsider: false } });
check(again.ok && mailStore.listItems(mine.id, "inbox").some((item) => item.message.subject === "Old address"), "mail to her old address finds her by name", again.ok ? "" : again.reason);
page = await get("/site/mail", "sh_public=pub-svetka");
check(page.status === 302 && page.location === "/mail", "and the website now takes her straight to her staff mail", page.location);

// ---- Linked to Discord, file never matched: matched on the website --------------------------------
const finnId = "990000000000000012";
let finn = person(finnId, "Finn", "Harlow", "Store Clerk");
store.saveGtawLink({ gtawId: 702, guildId, userId: finnId, username: "finn", characters: [{ id: 7002, firstname: "Finn", lastname: "Harlow" }] });
publicStore.createPublicSession({ id: "pub-finn", guildId, gtawId: 702, username: "finn", characters: [{ id: 7002, firstname: "Finn", lastname: "Harlow" }], characterId: 7002, csrfToken: "p", expiresAt: Date.now() + 3600_000 });
page = await get("/site/mail", "sh_public=pub-finn");
finn = store.getApplication(finn.id);
check(page.status === 302 && page.location === "/mail" && finn.gtawCharacterId === 7002 && !mailStore.mailboxForCharacter(guildId, 7002), "a linked staff member whose file was never matched is matched there and then, and sent to their staff mail", `${page.status} ${page.location} ${finn.gtawCharacterId}`);

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
