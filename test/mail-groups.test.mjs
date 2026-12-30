// Distribution groups: an address that delivers to everybody in some positions, read
// by nobody as itself, and written to only by the positions allowed (and the board).
import { S } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/mail-groups.db${f}`, { force: true });

const guildId = "980000000000000001", ownerId = "980000000000000002";
const port = 5431, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, handle, B } = await boot({ port, dbPath: `${S}/mail-groups.db`, guildId, ownerId, viewerId: ownerId });
const { getDatabase } = await import(`${B}/db/schema.js`);
const mail = await import(`${B}/mail.js`);
const mailStore = await import(`${B}/db/mailStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const get = async (path) => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie: "sh_session=sess" } }); return { status: r.status, location: r.headers.get("location"), body: html(await r.text()) }; };
const post = async (path, fields) => {
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) for (const one of [].concat(v)) body.append(k, one);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};

const db = getDatabase();
const person = (userId, first, last, position, also = null) => {
  const a = store.createApplication({ guildId, userId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, also_position=?, employment_status='active' WHERE id=?").run(position, also, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", last, last);
  return userId;
};
const tomId = person(ownerId, "Tom", "Kirkland", "Owner");
const margId = person("980000000000000011", "Marguerite", "Bell", "General Manager");
const finnId = person("980000000000000012", "Finn", "Harlow", "Store Clerk");
const annId = person("980000000000000013", "Ann", "Lee", "Human Resources", "Store Clerk");
const bobId = person("980000000000000014", "Bob", "Stone", "Store Clerk");
db.prepare("UPDATE applications SET employment_status='resigned' WHERE user_id=?").run(bobId);
mail.ensureStaffMailboxes(guildId);
const boxOf = (name) => mailStore.listMailboxes(guildId).find((box) => box.displayName === name);
const [tom, marg, finn, ann] = ["Tom Kirkland", "Marguerite Bell", "Finn Harlow", "Ann Lee"].map(boxOf);
const rules = { outsider: false };
const write = (box, userId, to, subject, cc = "", inReplyTo = null) =>
  mail.send(null, box, { to, cc, subject, body: "Hello.", importance: "normal", inReplyTo, draftItemId: null }, { userId, rules });
const inbox = (box) => mailStore.listItems(box.id, "inbox");

// ---- Making one -----------------------------------------------------------------------------------
let res = await post("/mail/setup/groups", { local: "crew", display_name: "The crew", members: ["", "Store Clerk"], senders: ["", "General Manager"] });
const group = mailStore.listMailboxes(guildId, { kind: "group" })[0];
check(group && group.address.startsWith("crew@") && /reaches 2 people/.test(res.flash), "a group is made, reaching the two clerks on the books (Ann by her second job), not the one who left", res.flash);
res = await post("/mail/setup/groups", { local: "empty", display_name: "Nobody", members: [""], senders: [""] });
check(/Pick who it goes to/.test(res.flash), "a group has to go to somebody", res.flash);
res = await post("/mail/setup/groups", { local: "crew", display_name: "Again", members: ["", "Owner"], senders: [""] });
check(/already somebody's/.test(res.flash), "its address can't be taken twice", res.flash);
let page = await get("/mail/setup");
check(page.body.includes("Distribution groups") && page.body.includes("The crew") && page.body.includes("to Store Clerk (2 people)") && page.body.includes("from General Manager and the board"), "Setup lists it: who it goes to, how many, and who can send");

// ---- Sending to it ----------------------------------------------------------------------------------
let sent = write(marg, margId, group.address, "Saturday rota");
check(sent.ok && sent.notes.some((note) => note.includes("The crew (2 people)")), "a General Manager can write to it", sent.ok ? sent.notes.join(" ") : sent.reason);
check(inbox(finn).some((item) => item.message.subject === "Saturday rota") && inbox(ann).some((item) => item.message.subject === "Saturday rota") && !inbox(tom).some((item) => item.message.subject === "Saturday rota"), "it lands in each clerk's Inbox, and nobody else's");
const delivered = inbox(finn).find((item) => item.message.subject === "Saturday rota");
check(delivered.message.recipients.length === 1 && delivered.message.recipients[0].mailboxId === group.id, "with the group on the To line, not everybody in it");
sent = write(finn, finnId, group.address, "Me too");
check(!sent.ok && /Only General Manager and the board can write to The crew/.test(sent.reason), "a clerk can't write to it", sent.ok ? "sent" : sent.reason);
sent = write(tom, tomId, group.address, "From the owner");
check(sent.ok, "the board always can, though not ticked", sent.ok ? "" : sent.reason);
sent = write(marg, margId, `${group.address}; ${finn.address}`, "Twice over");
check(sent.ok && inbox(finn).filter((item) => item.message.subject === "Twice over").length === 1, "addressed directly and through the group, it arrives once");
check(mail.resolveRecipients(guildId, { to: group.address, cc: "" }, { outsider: true }, null).ok === false, "nobody writing from the website can use it");

// ---- The address book and replies -------------------------------------------------------------------
check(mail.addressBook(guildId, rules, margId).some((box) => box.id === group.id) && !mail.addressBook(guildId, rules, finnId).some((box) => box.id === group.id) && !mail.addressBook(guildId, { outsider: true }).some((box) => box.id === group.id), "it's in the address book only for those who may write to it");
const start = mail.composeStart(finn, "replyall", delivered);
check(start.to.includes(group.address), "Reply all from a clerk goes back to the group", start.to);
sent = mail.send(null, finn, { ...start, body: "Thanks." }, { userId: finnId, rules });
check(!sent.ok && /Take it off/.test(sent.reason), "so it's refused, saying how to reply to the rest", sent.ok ? "sent" : sent.reason);
sent = mail.send(null, finn, { ...mail.composeStart(finn, "reply", delivered), body: "Thanks." }, { userId: finnId, rules });
check(sent.ok && inbox(marg).some((item) => item.message.body === "Thanks."), "while Reply, to the sender, goes through");

// ---- Nobody reads it as itself ----------------------------------------------------------------------
page = await get(`/mail/${group.id}/inbox`);
check(page.status !== 200 || !page.body.includes('class="mail-shell"'), "the group can't be opened as a mailbox, even by the board", page.status);
check(inbox({ id: group.id }).length === 0, "and nothing is filed in it");

// ---- Changing and removing it ---------------------------------------------------------------------
res = await post(`/mail/setup/groups/${group.id}`, { local: "crew", display_name: "The crew", members: ["", "*"], senders: ["", "*"] });
check(mail.groupMembers(mailStore.getMailbox(group.id)).length === 4 && mail.maySendToGroup(mailStore.getMailbox(group.id), finnId, rules), "set to everybody, it reaches all four on the books and anybody on them can write", res.flash);
res = await post(`/mail/setup/groups/${group.id}/delete`, { confirm: "1" });
check(!mailStore.getMailbox(group.id) && inbox(finn).some((item) => item.message.subject === "Saturday rota"), "removing it leaves what was sent through it", res.flash);

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
