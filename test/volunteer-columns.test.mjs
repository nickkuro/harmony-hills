// The volunteer track's columns: dropped from a database that has them, with
// every other setting left as it was. (A new database never makes them, which
// every other suite's fresh database covers.)
import { S, B, oldBuild } from "./support/env.mjs";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const oldPath = `${S}/volcols-old.db`;
const guildId = "900000000000000001";
const VOLUNTEER = ["volunteer_ping_role_ids", "volunteer_accept_role_ids", "volunteer_hidden", "volunteer_open", "volunteer_heading", "volunteer_body", "volunteer_requirements", "volunteer_button_label", "volunteer_min_age"];

// Made by the older build, which still had the volunteer track.
if (process.argv[2] === "old") {
  process.env.DISCORD_TOKEN = "x"; process.env.CLIENT_ID = "111111111111111111";
  const O = await oldBuild();
  const { openDatabase, getDatabase } = await import(`${O}/db/schema.js`);
  openDatabase(oldPath);
  const store = await import(`${O}/db/store.js`);
  store.getConfig(guildId);
  store.updateConfig(guildId, { paidHeading: "Kept heading", paidMinAge: 21, volunteerHeading: "Old volunteer words", volunteerOpen: 1 });
  getDatabase().close();
  process.exit(0);
}

for (const f of ["", "-wal", "-shm"]) rmSync(`${oldPath}${f}`, { force: true });
if (!(await oldBuild())) {
  console.log("skip: this checkout's history doesn't reach the older version these tests start from");
  process.exit(0);
}
execFileSync("node", [new URL(import.meta.url).pathname, "old"], { stdio: "inherit" });

process.env.DISCORD_TOKEN = "x"; process.env.CLIENT_ID = "111111111111111111";
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const columnsOf = (db) => db.prepare("PRAGMA table_info(guild_config)").all().map((c) => c.name);

const Database = (await import(`${B}/node_modules/better-sqlite3/lib/index.js`).catch(() => import("better-sqlite3"))).default;
const before = new Database(oldPath, { readonly: true });
check(VOLUNTEER.every((c) => columnsOf(before).includes(c)), "the older database has the volunteer columns", columnsOf(before).filter((c) => c.startsWith("volunteer")).join(","));
before.close();

const { openDatabase, closeDatabase, getDatabase } = await import(`${B}/db/schema.js`);
openDatabase(oldPath);
const store = await import(`${B}/db/store.js`);
let cols = columnsOf(getDatabase());
check(VOLUNTEER.every((c) => !cols.includes(c)), "opening it drops every one", cols.filter((c) => c.startsWith("volunteer")).join(","));
const config = store.getConfig(guildId);
check(config.paidHeading === "Kept heading" && config.paidMinAge === 21, "and every other setting is as it was", JSON.stringify({ h: config.paidHeading, a: config.paidMinAge }));
store.updateConfig(guildId, { paidOpen: 0 });
check(store.getConfig(guildId).paidOpen === 0, "settings still save");
check(getDatabase().prepare("PRAGMA integrity_check").get().integrity_check === "ok", "and the file is sound");
(closeDatabase ?? (() => getDatabase().close()))();

// Opening again finds nothing to do.
const again = new Database(oldPath);
check(VOLUNTEER.every((c) => !columnsOf(again).includes(c)), "they stay gone");
again.close();

console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
