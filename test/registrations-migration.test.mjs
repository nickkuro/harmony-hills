// Make a database with the old code, then open it with the new code.
import { B, S, oldBuild } from "./support/env.mjs";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const dbPath = `${S}/regmigrate.db`;
const phase = process.argv[2] ?? "run";
const guildId = "900000000000000001";
process.env.DISCORD_TOKEN = "x"; process.env.CLIENT_ID = "111111111111111111";

if (phase === "old") {
  const B = await oldBuild();
  const { openDatabase, getDatabase } = await import(`${B}/db/schema.js`);
  openDatabase(dbPath);
  const reg = await import(`${B}/db/registrationStore.js`);
  const r = reg.createRegistration({ guildId, slug: "5k", title: "5K Run", fee: 1000, capacity: null, shiftId: null, open: true, sponsorsOpen: true, sponsorMin: null, booths: null, createdBy: "website" });
  const a = reg.upsertEntry({ registrationId: r.id, guildId, gtawId: 11, characterId: 101, name: "Ann Lee", userId: null, phone: "555-0101", notes: "Running with my dog" });
  const b = reg.upsertEntry({ registrationId: r.id, guildId, gtawId: 12, characterId: 102, name: "Bo Diaz", userId: null, phone: null, notes: "First 5K" });
  reg.addPayment({ paymentId: "pay-a", entryId: a.id, guildId, link: "https://x/a", amount: 1000 });
  reg.markEntryPaid(a.id, { at: Date.now(), amount: 1000, how: "fleeca", payerName: "Ann", markedBy: null });
  console.log(JSON.stringify({ reg: r.id, a: a.id, b: b.id }));
  getDatabase().close();
  process.exit(0);
}

rmSync(dbPath, { force: true }); rmSync(`${dbPath}-wal`, { force: true }); rmSync(`${dbPath}-shm`, { force: true });
// It opens a database made by an older version, so it needs that version built.
if (!(await oldBuild())) {
  console.log("skip: this checkout's history doesn't reach the older version these tests start from");
  process.exit(0);
}
const made = JSON.parse(execFileSync("node", [new URL(import.meta.url).pathname, "old"], { env: process.env }).toString().trim().split("\n").at(-1));
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 400)}`); if (!ok) fails.push(what); };
const { openDatabase, getDatabase, closeDatabase } = await import(`${B}/db/schema.js`);
openDatabase(dbPath);
const db = getDatabase();
const forms = await import(`${B}/db/registrationFormStore.js`);
const reg = await import(`${B}/db/registrationStore.js`);
const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'registration_entries'").get().sql;
check(!/UNIQUE/i.test(sql) && /hidden_at/.test(sql), "the entries table lost its one-per-character rule", sql);
const qs = forms.questionsFor(made.reg);
check(qs.length === 2 && qs[0].label === "Phone number" && qs[1].label === "Anything else" && qs[0].kind === "text" && qs[1].kind === "long", "the 5K got its two old questions", JSON.stringify(qs));
const aAns = forms.answersFor(made.a), bAns = forms.answersFor(made.b);
check(aAns.get(qs[0].id) === "555-0101" && aAns.get(qs[1].id) === "Running with my dog", "Ann's phone and notes became answers");
check(!bAns.has(qs[0].id) && bAns.get(qs[1].id) === "First 5K", "Bo's empty phone stayed empty, his notes copied");
const a = reg.getEntry(made.a);
check(a.status === "paid" && a.number === 1 && a.paidHow === "fleeca", "Ann's paid entry and number survived");
check(reg.latestPayment(made.a)?.paymentId === "pay-a", "her payment link still points at her entry");
const r = reg.getRegistration(made.reg);
check(r.maxEntries === 1 && r.judging === "none" && r.fee === 1000, "the 5K is one entry each, no judging, still $1,000");
check(db.pragma("foreign_key_check").length === 0, "no broken references");
// A second entry for the same character is allowed now.
const extra = reg.addEntry({ registrationId: made.reg, guildId, gtawId: 11, characterId: 101, name: "Ann Lee", userId: null });
check(reg.entriesFor(made.reg, 101).length === 2, "a character can hold a second entry", extra.id);
closeDatabase();
// Opening again changes nothing.
const { openDatabase: again } = await import(`${B}/db/schema.js`);
again(dbPath);
check(forms.questionsFor(made.reg).length === 2, "opening it again adds no more questions");
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
