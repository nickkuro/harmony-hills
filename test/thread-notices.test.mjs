import { B, ROOT, S } from "./support/env.mjs";
const { MessageType } = (await import("node:module")).createRequire(`${ROOT}/package.json`)("discord.js");
const { clearThreadNotice } = await import(`${B}/threadNotices.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + extra}`); if (!ok) fails.push(what); };
const bot = "111111111111111111";
const noWait = async () => {};
const make = ({ type = MessageType.ThreadCreated, author = bot, threadId = "222", appears = 0, deleteFails = false } = {}) => {
  let looks = 0;
  const m = {
    type, author: { id: author }, channelId: "333", reference: threadId ? { channelId: threadId } : null, deleted: false,
    client: { user: { id: bot }, channels: { fetch: async (id) => (++looks > appears && id === threadId ? { isThread: () => true } : null) } },
    delete: async () => { if (deleteFails) throw new Error("Missing Permissions"); m.deleted = true; },
    get looks() { return looks; },
  };
  return m;
};
let m = make();
check(await clearThreadNotice(m, noWait) === true && m.deleted, "the bot's notice goes once its thread is there");
m = make({ appears: 2 });
check(await clearThreadNotice(m, noWait) === true && m.deleted && m.looks === 3, "it waits for a thread that takes a moment to appear");
m = make({ appears: 99 });
check(await clearThreadNotice(m, noWait) === false && !m.deleted && m.looks === 3, "a thread that never turns up: the notice stays");
m = make({ author: "999" });
check(await clearThreadNotice(m, noWait) === false && !m.deleted, "a member's thread notice is left alone");
m = make({ type: MessageType.Default });
check(await clearThreadNotice(m, noWait) === false && !m.deleted, "an ordinary message is left alone");
m = make({ threadId: null });
check(await clearThreadNotice(m, noWait) === false && !m.deleted, "a notice pointing nowhere is left alone");
m = make({ deleteFails: true });
const warn = console.warn; let warnings = 0; console.warn = () => warnings++;
await clearThreadNotice(m, noWait); await clearThreadNotice(make({ deleteFails: true }), noWait);
console.warn = warn;
check(warnings === 1, "no permission to delete: said once in the log, not every time", warnings);
console.log(fails.length ? `${fails.length} failed` : "all passed");
