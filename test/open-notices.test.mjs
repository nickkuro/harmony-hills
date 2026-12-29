// Saying we're open: the dashboard pings the staff, and a button in Discord posts
// the public notice, for positions with Say we're open; each held back after it goes.
import { S } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/open.db${f}`, { force: true });

const guildId = "930000000000000001", ownerId = "930000000000000002";
const port = 5421, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, client, handle, member, B } = await boot({ port, dbPath: `${S}/open.db`, guildId, ownerId, viewerId: ownerId });
const openStore = await import(`${B}/db/openStore.js`);
const ops = await import(`${B}/ops/openNotices.js`);
const { handleOpenNow } = await import(`${B}/openButton.js`);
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

// Channels that keep what's posted in them.
const posted = new Map();
let refuse = false;
const channel = (id) => ({
  id, isTextBased: () => true, isDMBased: () => false,
  send: async (message) => { if (refuse) throw new Error("Missing Access"); const list = posted.get(id) ?? []; list.push(message); posted.set(id, list); return { id: `m${list.length}`, edit: async () => {} }; },
  messages: { fetch: async () => null },
});
client.channels.fetch = async (id) => channel(id);
const STAFF = "930000000000000010", PUBLIC = "930000000000000011", PANEL = "930000000000000012", CREW = "930000000000000020", NEWS = "930000000000000021", HIRED = "930000000000000022";
store.updateConfig(guildId, { paidAcceptRoleIds: [HIRED] });

// ---- Setting it up ------------------------------------------------------------------------------
let page = await get("/open");
check(page.status === 200 && page.body.includes("Pick a staff channel below first") && !page.body.includes("ping the staff</button>"), "with nowhere to ping, the page says so and offers no button");
let res = await post("/open/settings", { staff_channel: STAFF, staff_message: "", public_channel: PUBLIC, public_roles: NEWS, public_message: "Fresh peaches today!", panel_channel: PANEL, cooldown: "30" });
let settings = openStore.getOpenSettings(guildId);
check(settings.staffChannelId === STAFF && settings.publicChannelId === PUBLIC && settings.publicRoleIds.join() === NEWS && settings.panelChannelId === PANEL, "where they go is saved", res.flash);
check(ops.staffRolesOf(settings).join() === HIRED, "with no staff roles ticked, the ping goes to the roles every new hire is given");
res = await post("/open/settings", { staff_channel: STAFF, staff_roles: CREW, public_channel: PUBLIC, public_roles: NEWS, public_message: "Fresh peaches today!", panel_channel: PANEL, cooldown: "a while" });
check(/whole number of minutes/.test(res.flash), "a cooldown that isn't minutes is refused", res.flash);
await post("/open/settings", { staff_channel: STAFF, staff_roles: CREW, public_channel: PUBLIC, public_roles: NEWS, public_message: "Fresh peaches today!", panel_channel: PANEL, cooldown: "30" });

// ---- The dashboard: ping the staff -----------------------------------------------------------------
page = await get("/dashboard");
check(page.body.includes('action="/open/staff"') && page.body.includes('href="/open"'), "the Overview has the button, and the menu the page");
res = await post("/open/staff", { back: "/dashboard" });
const staffPost = posted.get(STAFF)?.[0];
check(res.location === "/dashboard" && /pinged/.test(res.flash) && staffPost && staffPost.content.includes(`<@&${CREW}>`) && /is open!/.test(staffPost.content) && staffPost.allowedMentions.roles.join() === CREW, "pressing it pings the staff's roles in the staff channel, and goes back where it was pressed", res.flash + JSON.stringify(staffPost));
res = await post("/open/staff", {});
check(/ago/.test(res.flash) && posted.get(STAFF).length === 1, "pressed again straight away, it's held back", res.flash);
db: {
  const { getDatabase } = await import(`${B}/db/schema.js`);
  getDatabase().prepare("UPDATE open_notice_settings SET last_staff_at = ?").run(Date.now() - 31 * 60_000);
}
refuse = true;
res = await post("/open/staff", {});
check(/refused/.test(res.flash) && openStore.getOpenSettings(guildId).lastStaffAt < Date.now() - 30 * 60_000, "a post Discord refuses doesn't count, so it can be tried again", res.flash);
refuse = false;

// ---- Discord: the button ---------------------------------------------------------------------------
res = await post("/open/panel", {});
const panel = posted.get(PANEL)?.[0];
check(/Posted the button/.test(res.flash) && panel?.components?.[0]?.toJSON().components[0].custom_id === ops.OPEN_NOW_PREFIX && openStore.getOpenSettings(guildId).panelMessageId, "the button is posted in its channel", res.flash);
const press = async (who) => {
  let reply = null;
  const interaction = {
    guildId, user: { id: who.id }, member: who, client,
    inCachedGuild: () => true,
    reply: async (r) => { reply = r.content; }, deferReply: async () => {}, editReply: async (r) => { reply = r.content; },
  };
  await handleOpenNow(interaction);
  return reply;
};
const stranger = { ...member, id: "930000000000000099", user: { id: "930000000000000099" }, permissions: { has: () => false }, roles: { cache: new Map() } };
let said = await press(stranger);
check(/Only supervisors/.test(said) && !posted.get(PUBLIC), "somebody without Say we're open can't post it", said);
said = await press(member);
const notice = posted.get(PUBLIC)?.[0];
check(/Posted in/.test(said) && notice?.embeds?.[0]?.toJSON().description === "Fresh peaches today!" && notice.content === `<@&${NEWS}>`, "a supervisor's press posts the public notice in its channel, with its ping", said + JSON.stringify(notice?.embeds?.[0]?.toJSON()));
said = await press(member);
check(/ago/.test(said) && posted.get(PUBLIC).length === 1, "and a second press straight after is held back", said);
page = await get("/open");
check(page.body.includes("Last told:") && !page.body.includes("Last told: Not yet") && !page.body.includes("Last posted: Not yet") && page.body.includes("Redraw the button"), "the page says when each last went out");

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
