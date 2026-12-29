// What the market removed, gone from a database made before it was: the
// volunteer track's settings, farm jobs (their tables and settings), and the
// exempt track (its settings, with its records and positions moved to paid). Every
// other setting is left as it was. (A new database never makes any of it,
// which every other suite's fresh database covers.)
import { S, B, oldBuild } from "./support/env.mjs";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const oldPath = `${S}/volcols-old.db`;
const guildId = "900000000000000001";
const FARM_TABLES = ["farm_tasks", "farm_task_runs", "farm_job_proofs", "farm_proof_images"];
const FARM_COLUMNS = ["farm_task_channel_id", "farm_task_enabled", "farm_task_quiet_minutes", "farm_task_daily_cap", "farm_helper_bonus", "farm_proof_channel_id", "farm_task_ping_role_ids"];
const EXEMPT = ["exempt_open", "exempt_hidden", "exempt_ping_role_ids", "exempt_accept_role_ids", "exempt_min_age", "exempt_heading", "exempt_body", "exempt_requirements", "exempt_button_label"];
const VOLUNTEER = ["volunteer_ping_role_ids", "volunteer_accept_role_ids", "volunteer_hidden", "volunteer_open", "volunteer_heading", "volunteer_body", "volunteer_requirements", "volunteer_button_label", "volunteer_min_age"];

// Made by the older build, which still had the volunteer track.
if (process.argv[2] === "old") {
  process.env.DISCORD_TOKEN = "x"; process.env.CLIENT_ID = "111111111111111111";
  const O = await oldBuild();
  const { openDatabase, getDatabase } = await import(`${O}/db/schema.js`);
  openDatabase(oldPath);
  const store = await import(`${O}/db/store.js`);
  store.getConfig(guildId);
  const { DEFAULT_POSITIONS } = await import(`${O}/types.js`);
  store.updateConfig(guildId, { paidHeading: "Kept heading", paidMinAge: 21, volunteerHeading: "Old volunteer words", volunteerOpen: 1, farmTaskEnabled: 1, exemptHeading: "Owners", exemptOpen: 1, positions: DEFAULT_POSITIONS });
  store.createApplication({ guildId, userId: "900000000000000005", track: "exempt", workspaceMode: "private_thread" });
  store.createFarmTask({ guildId, title: "Mend the fence", body: "x", createdBy: "1" });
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
const tablesOf = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);

const Database = (await import(`${B}/node_modules/better-sqlite3/lib/index.js`).catch(() => import("better-sqlite3"))).default;
const before = new Database(oldPath, { readonly: true });
check(VOLUNTEER.every((c) => columnsOf(before).includes(c)), "the older database has the volunteer columns", columnsOf(before).filter((c) => c.startsWith("volunteer")).join(","));
// That version predates some of farm jobs (the proof channel came later), so
// only what it had is asked for here; afterwards, all of it must be gone.
check(["farm_tasks", "farm_task_runs"].every((t) => tablesOf(before).includes(t)) && columnsOf(before).includes("farm_task_channel_id") && before.prepare("SELECT COUNT(*) n FROM farm_tasks").get().n === 1, "and farm jobs, with a job in them", tablesOf(before).filter((t) => t.startsWith("farm")).join(","));
check(EXEMPT.every((c) => columnsOf(before).includes(c)) && before.prepare("SELECT COUNT(*) n FROM applications WHERE track = 'exempt'").get().n === 1 && /"track":"exempt"/.test(before.prepare("SELECT positions FROM guild_config").get().positions), "and the exempt track, with an owner's record and positions on it");
before.close();

const { openDatabase, closeDatabase, getDatabase } = await import(`${B}/db/schema.js`);
openDatabase(oldPath);
const store = await import(`${B}/db/store.js`);
let cols = columnsOf(getDatabase());
check(VOLUNTEER.every((c) => !cols.includes(c)), "opening it drops every volunteer column", cols.filter((c) => c.startsWith("volunteer")).join(","));
check(FARM_COLUMNS.every((c) => !cols.includes(c)), "and every farm setting", cols.filter((c) => c.startsWith("farm")).join(","));
check(FARM_TABLES.every((t) => !tablesOf(getDatabase()).includes(t)), "and the farm job tables", tablesOf(getDatabase()).filter((t) => t.startsWith("farm")).join(","));
check(EXEMPT.every((c) => !cols.includes(c)), "and every exempt setting", cols.filter((c) => c.startsWith("exempt")).join(","));
const db = getDatabase();
check(db.prepare("SELECT COUNT(*) n FROM applications WHERE track = 'exempt'").get().n === 0 && !/"track":"exempt"/.test(db.prepare("SELECT positions FROM guild_config").get().positions), "an owner's record and the stored positions are on the paid track now");
const config = store.getConfig(guildId);
const { hireablePostings } = await import(`${B}/positions.js`);
check(config.positions.find((p) => p.name === "Owner")?.track === "paid" && !hireablePostings(config).includes("Owner") && !hireablePostings(config).includes("Co-Owner") && hireablePostings(config).includes("Store Clerk"), "Owner and Co-Owner are paid positions nobody applies for", JSON.stringify(hireablePostings(config)));
check(config.paidHeading === "Kept heading" && config.paidMinAge === 21, "and every other setting is as it was", JSON.stringify({ h: config.paidHeading, a: config.paidMinAge }));
store.updateConfig(guildId, { paidOpen: 0 });
check(store.getConfig(guildId).paidOpen === 0, "settings still save");
check(getDatabase().prepare("PRAGMA integrity_check").get().integrity_check === "ok", "and the file is sound");
(closeDatabase ?? (() => getDatabase().close()))();

// Opening again finds nothing to do.
const again = new Database(oldPath);
check(VOLUNTEER.every((c) => !columnsOf(again).includes(c)) && EXEMPT.every((c) => !columnsOf(again).includes(c)) && FARM_TABLES.every((t) => !tablesOf(again).includes(t)), "they stay gone");
again.close();

console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
