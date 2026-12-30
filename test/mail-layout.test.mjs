// The mail screens: conversations and messages, date groups, paging, a whole
// conversation ticked at once, team inboxes down the side, and the empty pane.
import { S } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/mail-layout.db${f}`, { force: true });

const guildId = "970000000000000001", ownerId = "970000000000000002";
const port = 5429, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, handle, B } = await boot({ port, dbPath: `${S}/mail-layout.db`, guildId, ownerId, viewerId: ownerId });
const { getDatabase } = await import(`${B}/db/schema.js`);
const mail = await import(`${B}/mail.js`);
const mailStore = await import(`${B}/db/mailStore.js`);
const { bucketOf } = await import(`${B}/web/routes/mail.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const get = async (path) => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie: "sh_session=sess" } }); return { status: r.status, body: html(await r.text()) }; };
const post = async (path, fields) => {
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) for (const one of [].concat(v)) body.append(k, one);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};

const db = getDatabase();
const person = (userId, first, last, position) => {
  const a = store.createApplication({ guildId, userId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, employment_status='active' WHERE id=?").run(position, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", last, last);
  return a.id;
};
const me = mailStore.mailboxForApplication(person(ownerId, "Tom", "Kirkland", "Owner")) ?? (mail.ensureStaffMailboxes(guildId), null);
mail.ensureStaffMailboxes(guildId);
const tom = mailStore.listMailboxes(guildId).find((box) => box.displayName === "Tom Kirkland");
const ann = mailStore.mailboxForApplication(person("970000000000000011", "Ann", "Lee", "Store Clerk")) ?? (mail.ensureStaffMailboxes(guildId), mailStore.listMailboxes(guildId).find((box) => box.displayName === "Ann Lee"));
const team = mailStore.createMailbox({ guildId, kind: "shared", address: "orders@market.example", displayName: "Orders desk", applicationId: null, characterId: null, agencyMemberId: null, userId: null });
mailStore.setPositions(team.id, ["Owner"]);
const rules = { outsider: false };
const DAY = 86_400_000;
const send = (from, to, subject, ago, inReplyTo = null) => {
  const result = mail.send(null, from, { to, cc: "", subject, body: `About ${subject}.`, importance: "normal", inReplyTo, draftItemId: null }, { userId: null, rules });
  if (!result.ok) throw new Error(result.reason);
  db.prepare("UPDATE mail_messages SET sent_at = sent_at - ?, created_at = created_at - ? WHERE id = ?").run(ago, ago, result.value.id);
  return result.value;
};

// A conversation of three, and twenty-two more on their own.
const first = send(ann, tom.address, "Saturday rota", 2 * DAY);
const back = send(tom, ann.address, "RE: Saturday rota", 1.5 * DAY, first.id);
send(ann, tom.address, "RE: RE: Saturday rota", 1 * DAY, back.id);
for (let i = 0; i < 22; i += 1) send(ann, tom.address, `Note ${String(i).padStart(2, "0")}`, (3 + i) * DAY);
send(ann, team.address, "Wholesale query", 0.1 * DAY);

// ---- Date groups ------------------------------------------------------------------------------------
const now = Date.UTC(2026, 11, 30, 12); // a Wednesday
check(bucketOf(now - 1000, now) === "Today" && bucketOf(now - DAY, now) === "Yesterday" && bucketOf(Date.UTC(2026, 11, 28, 9), now) === "This week"
  && bucketOf(Date.UTC(2026, 11, 22), now) === "Last week" && bucketOf(Date.UTC(2026, 11, 3), now) === "This month" && bucketOf(Date.UTC(2026, 9, 3), now) === "October"
  && bucketOf(Date.UTC(2025, 9, 3), now) === "October 2025", "messages fall into Today, Yesterday, This week, Last week, This month, then by month");

// ---- Conversations ------------------------------------------------------------------------------------
let page = await get(`/mail/${tom.id}/inbox`);
check(page.status === 200 && page.body.includes('class="mail-top"') && page.body.includes("Search Inbox") && page.body.includes("New message"), "the page has the bar across the top, with search and New message");
check(/23 conversations/.test(page.body) && page.body.includes("2 messages") && page.body.includes("showing 1–20"), "the Inbox counts conversations, the thread shows once with how many it holds, and the first page is 20", (page.body.match(/\d+ conversations[^<]*/) ?? [""])[0]);
check(page.body.includes(">Yesterday<") || page.body.includes("Yesterday</span>"), "rows sit under their date groups");
check(page.body.includes("Select a message to read") && page.body.includes("New message →"), "with nothing open, the reading pane says to pick one");
check(page.body.includes("Team inboxes") && page.body.includes("Orders desk") && /Orders desk[\s\S]*?mail-count">1</.test(page.body), "team inboxes are down the side, with their unread count");
page = await get(`/mail/${tom.id}/inbox?p=2`);
check(page.body.includes("showing 21–23") && page.body.includes("Note 21"), "page 2 has the rest", (page.body.match(/showing[^<]*/) ?? [""])[0]);
page = await get(`/mail/${tom.id}/inbox?v=messages`);
check(/24 messages/.test(page.body) && !page.body.includes("2 messages</span>"), "Messages shows each one on its own", (page.body.match(/\d+ messages[^<]*/) ?? [""])[0]);

// ---- A whole conversation at once ------------------------------------------------------------------
page = await get(`/mail/${tom.id}/inbox`);
const value = page.body.match(/name="ids" value="(\d+,\d+)"/)?.[1];
check(Boolean(value), "a conversation's box carries all its messages", value);
const res = await post(`/mail/${tom.id}/act`, { ids: value, do: "read", back: `/mail/${tom.id}/inbox` });
const ids = value.split(",").map(Number);
check(ids.every((id) => mailStore.getItem(id).readAt), "ticking it and marking read marks every message in it", res.flash);
const other = mailStore.listItems(ann.id, "inbox")[0];
await post(`/mail/${tom.id}/act`, { ids: `${ids[0]},${other.id}`, do: "delete", back: `/mail/${tom.id}/inbox` });
check(mailStore.getItem(other.id).folder === "inbox", "and it can't reach a message in somebody else's mailbox");

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
