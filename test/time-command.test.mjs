import { B, S } from "./support/env.mjs";
import { rmSync } from "node:fs";
rmSync(`${S}/timecmd.db`, { force: true });
process.env.DISCORD_TOKEN = "x"; process.env.CLIENT_ID = "1"; process.env.DATABASE_PATH = `${S}/timecmd.db`;
const { openDatabase, getDatabase } = await import(`${B}/db/schema.js`);
openDatabase(`${S}/timecmd.db`);
const store = await import(`${B}/db/store.js`);
const { handleTimeCommand } = await import(`${B}/commands/time.js`);
const prefs = await import(`${B}/db/timePreferenceStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const guildId = "900000000000000001";
const run = async (userId, opts = {}) => {
  let sent = null;
  await handleTimeCommand({
    guildId, user: { id: userId },
    options: { getBoolean: (n) => opts[n] ?? null, getString: (n) => opts[n] ?? null },
    reply: async (p) => { sent = p; },
  });
  const embed = sent.embeds?.[0]?.toJSON();
  const text = [sent.content ?? "", embed?.title ?? "", ...(embed?.fields ?? []).map((f) => `${f.name}: ${f.value}`), embed?.footer?.text ?? ""].join("\n");
  return { sent, embed, text };
};
const ava = "800000000000000001", bea = "800000000000000002", cy = "800000000000000003";

let r = await run(ava);
check(r.embed.title === "Time" && r.embed.fields[0].name === "UTC" && /<t:\d+:T>/.test(r.embed.fields[1].value) && r.sent.flags, "a bare /time is the clock it always was, just for them");
r = await run(ava, { time: "7pm" });
check(/need to know where you are/.test(r.text) && /timezone:/.test(r.text), "with no zone known, it asks for one", r.text);
r = await run(ava, { time: "7pm", timezone: "Narnia" });
check(/couldn't read \*\*Narnia\*\*/.test(r.text) && prefs.getUserTimezone(guildId, ava) === null, "a zone it can't read is refused, and not remembered", r.text);
r = await run(ava, { now: true, timezone: "EST" });
check(r.embed.title === "Your time now, in UTC" && /EST \(UTC−5\)/.test(r.text) && /UTC\*\*/.test(r.text) && prefs.getUserTimezone(guildId, ava) === "EST" && /Remembered/.test(r.text), "now:yes with a timezone: their time and UTC, and the zone remembered", r.text);
// Their own words for now, checked against the clock.
const now = new Date(); const estHour = (now.getUTCHours() + 24 - 5) % 24;
check(r.text.includes(`(${String(estHour).padStart(2, "0")}:`), "their time now is right for EST", r.text);
r = await run(ava, { time: "tomorrow 7pm" });
const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + (now.getUTCHours() < 5 ? 0 : 1)));
check(r.embed.title === "Your time → UTC" && /7:00 PM \(19:00\)/.test(r.text) && /12:00 AM \(00:00\) UTC/.test(r.text) && /Your timezone, EST/.test(r.text), "next time it uses the remembered zone: 7pm EST → 00:00 UTC", r.text);
check(/<t:\d+:F>/.test(r.text) && /`<t:\d+:F>`/.test(r.text), "with the time in everyone's own zone, and how to paste it");
r = await run(ava, { time: "06/DEC/2026 19:30", timezone: "Europe/London" });
check(/7:30 PM \(19:30\) UTC/.test(r.text) && /Europe\/London \(UTC\)/.test(r.text), "a named zone in winter: London 19:30 is 19:30 UTC", r.text);
r = await run(ava, { time: "10/JUL/2026 19:30" });
check(/6:30 PM \(18:30\) UTC/.test(r.text) && /UTC\+1/.test(r.text), "and in summer it's an hour on (remembered Europe/London)", r.text);
r = await run(ava, { time: "teatime" });
check(/couldn't read \*\*teatime\*\* as a time/.test(r.text), "a time it can't read says so, with examples", r.text);

// Bea is on our books with a timezone on her application.
const a = store.createApplication({ guildId, userId: bea, track: "paid", workspaceMode: "private_thread" });
getDatabase().prepare("UPDATE applications SET state='submitted', status='accepted', employment_status='active' WHERE id=?").run(a.id);
store.saveAnswer(a.id, "ooc_timezone", "GMT+1", "GMT+1");
r = await run(bea, { time: "9am", from: "mine" });
check(/8:00 AM \(08:00\) UTC/.test(r.text) && /on your application, GMT\+1/.test(r.text), "staff fall back to the timezone on their application", r.text);

r = await run(cy, { time: "19:00", from: "utc" });
check(r.embed.title === "UTC → your time" && /7:00 PM \(19:00\) UTC/.test(r.text) && /<t:\d+:t>/.test(r.embed.fields[1].value), "UTC → theirs needs no zone: Discord draws it in theirs", r.text);
r = await run(ava, { time: "19:00", from: "utc" });
check(/2:00 PM \(14:00\)|7:00 PM \(19:00\)/.test(r.embed.fields[1].value) && /Europe\/London/.test(r.text), "and in words when the zone is known", r.text);
r = await run(cy, { now: true });
check(/<t:\d+:T>/.test(r.text) && /Add timezone:/.test(r.text), "now:yes with no zone still shows their time, via Discord, and says how to get it in words", r.text);

console.log(fails.length ? `${fails.length} failed` : "all passed");
