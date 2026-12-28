/** Proof of paid farm jobs posted for staff in Discord, with Approve and Reject on the post. */
import { B, S } from "./support/env.mjs";
import { rmSync } from "node:fs";
rmSync(`${S}/farmproofpost.db`, { force: true });
process.env.DISCORD_TOKEN = "x"; process.env.CLIENT_ID = "111111111111111111"; process.env.DATABASE_PATH = `${S}/farmproofpost.db`;
process.env.WEB_ENABLED = "true"; process.env.WEB_GUILD_ID = "900000000000000001"; process.env.WEB_PUBLIC_URL = "https://dash.example.org";
process.env.DISCORD_CLIENT_SECRET = "s";
const { openDatabase, getDatabase } = await import(`${B}/db/schema.js`);
openDatabase(`${S}/farmproofpost.db`);
const db = getDatabase();
const store = await import(`${B}/db/store.js`);
const pay = await import(`${B}/ops/farmPay.js`);
const proofs = await import(`${B}/db/farmProofStore.js`);
const handlers = await import(`${B}/commands/farmtask.js`);
const { routeInteraction } = await import(`${B}/interactions.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const guildId = "900000000000000001", boss = "900000000000000002", channelId = "700000000000000001";
const ids = { finn: "800000000000000001", hal: "800000000000000003", nobody: "800000000000000009" };
const person = (userId, first, position) => {
  const a = store.createApplication({ guildId, userId, track: "paid", workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, employment_status='active', routing_number='1234567' WHERE id=?").run(position, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", "Test", "Test");
};
person(boss, "Boss", "Founder");
person(ids.finn, "Finn", "Farmhand/Worker");
person(ids.hal, "Hal", "Farmhand/Worker");
store.updateConfig(guildId, { farmHelperBonus: 100 });

// ---- A pretend Discord ------------------------------------------------------------------------------
const sent = [], edits = [], dms = [];
const messages = new Map();
const channel = {
  id: channelId,
  isTextBased: () => true,
  async send(payload) {
    const id = String(600000000000000000n + BigInt(sent.length + 1));
    sent.push(payload);
    const json = payload.embeds[0].toJSON();
    // Discord swaps attachment:// for the file's own address once it's sent.
    const image = json.image?.url?.replace("attachment://", "https://cdn.example/");
    const message = {
      id, channelId,
      embeds: [{ image: image ? { url: image } : null }],
      async edit(update) { edits.push({ id, update }); },
    };
    messages.set(id, message);
    return message;
  },
  messages: { fetch: async (id) => messages.get(id) },
};
const guild = { id: guildId, ownerId: "900000000000000000" };
const client = {
  channels: { fetch: async (id) => (id === channelId ? channel : null) },
  users: { fetch: async (id) => ({ id, send: async (m) => { dms.push({ id, ...m }); } }) },
  guilds: { fetch: async () => guild, cache: new Map([[guildId, guild]]) },
};
const memberFor = (id, manageServer) => ({ id, guild, user: { id }, permissions: { has: () => manageServer }, roles: { cache: new Map() } });
function interaction(userId, extra = {}) {
  const replies = [], modals = [];
  return {
    replies, modals,
    inCachedGuild: () => true,
    guildId, client,
    user: { id: userId },
    member: memberFor(userId, userId === boss),
    reply: async (o) => { replies.push(o); },
    deferReply: async () => {},
    editReply: async (o) => { replies.push(o); },
    showModal: async (m) => { modals.push(m); },
    ...extra,
  };
}
const said = (i) => i.replies.map((r) => r.content ?? "").join(" | ");

const job = (title, price) => store.createFarmTask({ guildId, title, body: `${title}.`, createdBy: boss, pay: price });
const png = (n = 10) => ({ contentType: "image/png", data: Buffer.alloc(n, 1) });
const jpeg = (n = 10) => ({ contentType: "image/jpeg", data: Buffer.alloc(n, 2) });
async function proofFor(title, price, userId, extra = {}) {
  const picked = await pay.pickJob(null, userId, guildId, job(title, price).id);
  if (!picked.ok) throw new Error(picked.reason);
  const result = await pay.submitProof(client, userId, picked.value, { note: "", helpers: [], images: [png()], ...extra });
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

// ---- No proof channel: nothing posted ------------------------------------------------------------
let first = await proofFor("Fix the fence", 800, ids.finn);
check(sent.length === 0 && first.postMessageId === null && proofs.getProof(first.runId).postMessageId === null, "without a proof channel, proof isn't posted anywhere");

// ---- With one: posted with its screenshots and buttons ----------------------------------------------
store.updateConfig(guildId, { farmProofChannelId: channelId });
check(store.getConfig(guildId).farmProofChannelId === channelId, "the proof channel is a setting");
const second = await proofFor("Mend the gate", 500, ids.finn, { note: "Gate's back on its hinges.", helpers: [ids.hal], images: [png(20), jpeg(30)] });
check(sent.length === 1, "new proof is posted to the proof channel", sent.length);
const post = sent[0];
const embed = post.embeds[0].toJSON();
check(/Mend the gate/.test(embed.title) && embed.description?.includes("Gate's back on its hinges."), "the post names the job and carries the note", JSON.stringify(embed).slice(0, 300));
check(post.files.length === 2 && post.files[0].name === "proof-1.png" && post.files[1].name === "proof-2.jpg" && embed.image?.url === "attachment://proof-1.png", "with both screenshots attached, the first shown", post.files.map((f) => f.name).join());
const fieldText = embed.fields.map((f) => `${f.name}: ${f.value}`).join("\n");
check(fieldText.includes(`<@${ids.finn}>`) && fieldText.includes("$600") && fieldText.includes(`<@${ids.hal}>`) && fieldText.includes("$100 bonus"), "who did it, who came along, and what it pays with the bonus", fieldText);
check(JSON.stringify(post.allowedMentions) === JSON.stringify({ parse: [] }), "nobody is pinged by it");
const rows = post.components.map((row) => row.toJSON());
const buttons = rows.flatMap((row) => row.components);
check(buttons.some((b) => b.custom_id === `app:ftpok:${second.runId}` && b.label === "Approve") && buttons.some((b) => b.custom_id === `app:ftpno:${second.runId}` && b.label === "Reject"), "Approve and Reject buttons, for that job", JSON.stringify(buttons));
check(buttons.some((b) => b.url === "https://dash.example.org/farm/proof"), "and a link to the proof queue on the dashboard");
const stored = proofs.getProof(second.runId);
check(stored.postChannelId === channelId && stored.postMessageId === "600000000000000001", "where it was posted is kept", JSON.stringify(stored));

// ---- Who can press them ------------------------------------------------------------------------------
let i = interaction(ids.nobody);
await handlers.handleProofApprove(i, second.runId);
check(/Manage farm jobs/.test(said(i)) && proofs.getProof(second.runId).state === "pending", "somebody who can't look after farm jobs is turned away", said(i));
i = interaction(ids.finn);
await handlers.handleProofApprove(i, second.runId);
check(/Manage farm jobs/.test(said(i)) && proofs.getProof(second.runId).state === "pending", "nor a worker without that access, even on their own proof", said(i));
{
  // Even with access, your own proof isn't yours to decide.
  const features = store.getConfig(guildId).positionFeatures;
  store.updateConfig(guildId, { positionFeatures: { ...features, "Farmhand/Worker": ["farmtasks.view", "farmtasks.manage"] } });
  i = interaction(ids.finn);
  await handlers.handleProofApprove(i, second.runId);
  check(/your own proof/.test(said(i)) && proofs.getProof(second.runId).state === "pending", "a farm manager can't approve their own proof from the post", said(i));
  i = interaction(ids.finn);
  await handlers.showProofRejectModal(i, second.runId);
  check(i.modals.length === 0 && /your own proof/.test(said(i)), "nor reject it", said(i));
  store.updateConfig(guildId, { positionFeatures: features });
}

// ---- Reject: a form for the reason ----------------------------------------------------------------
i = interaction(boss);
await handlers.showProofRejectModal(i, second.runId);
const modal = i.modals[0]?.toJSON();
check(modal?.custom_id === `app:ftpnom:${second.runId}` && modal.components[0].components[0].required === true, "Reject asks for the reason in a form", JSON.stringify(modal).slice(0, 300));
i = interaction(boss, { fields: { getTextInputValue: () => "The screenshot shows the gate still off." } });
await handlers.handleProofRejectModal(i, second.runId);
let now = proofs.getProof(second.runId);
check(now.state === "rejected" && now.reviewedBy === boss && now.reviewNote === "The screenshot shows the gate still off.", "the proof is rejected with the reason", JSON.stringify(now));
check(/Rejected/.test(said(i)), "the one who pressed it is told", said(i));
check(dms.some((d) => d.id === ids.finn && /wasn't approved/.test(d.content) && d.content.includes("gate still off")), "and the worker is told why");
let edit = edits.find((e) => e.id === stored.postMessageId);
let editEmbed = edit?.update.embeds[0].toJSON();
check(editEmbed && editEmbed.fields.some((f) => /Not approved/.test(f.name) && f.value.includes(`<@${boss}>`) && f.value.includes("gate still off")), "the post now says it wasn't approved, by whom and why", JSON.stringify(editEmbed?.fields));
check(editEmbed?.image?.url === "https://cdn.example/proof-1.png", "keeping its screenshot", editEmbed?.image?.url);
let editButtons = edit.update.components.flatMap((row) => row.toJSON().components);
check(editButtons.length === 1 && editButtons[0].url, "and only the dashboard link is left on it", JSON.stringify(editButtons));

// ---- Pressing a button on proof already decided -----------------------------------------------------
i = interaction(boss);
await handlers.handleProofApprove(i, second.runId);
check(/already rejected/.test(said(i)) && proofs.getProof(second.runId).state === "rejected", "an old button says it's already been decided", said(i));
i = interaction(boss);
await handlers.showProofRejectModal(i, second.runId);
check(i.modals.length === 0 && /already rejected/.test(said(i)), "and won't open the form", said(i));

// ---- Approve from the post --------------------------------------------------------------------------
const third = await proofFor("Muck out the stable", 300, ids.hal);
const thirdPost = proofs.getProof(third.runId).postMessageId;
check(sent.length === 2 && thirdPost, "the next proof gets its own post");
i = interaction(boss);
await handlers.handleProofApprove(i, third.runId);
now = proofs.getProof(third.runId);
check(now.state === "approved" && now.reviewedBy === boss, "Approve approves it", JSON.stringify(now));
check(/Approved: \$300/.test(said(i)), "telling the one who pressed it what it pays", said(i));
check(dms.some((d) => d.id === ids.hal && /approved/.test(d.content) && d.content.includes("$300")), "and the worker");
edit = edits.filter((e) => e.id === thirdPost).at(-1);
editEmbed = edit?.update.embeds[0].toJSON();
check(editEmbed?.fields.some((f) => /Approved/.test(f.name) && f.value.includes("next payroll")) && editEmbed.color === 0x16a34a, "the post says approved, in green", JSON.stringify(editEmbed?.fields));

// ---- Decided on the dashboard: the post follows ------------------------------------------------------
const fourth = await proofFor("Paint the barn", 200, ids.hal);
const fourthPost = proofs.getProof(fourth.runId).postMessageId;
const r = await pay.reviewProof(client, boss, guildId, fourth.runId, true, "Lovely job.");
edit = edits.filter((e) => e.id === fourthPost).at(-1);
editEmbed = edit?.update.embeds[0].toJSON();
check(r.ok && editEmbed?.fields.some((f) => /Approved/.test(f.name) && f.value.includes("Lovely job.")), "approving on the dashboard updates the Discord post too", JSON.stringify(editEmbed?.fields));

// ---- A deleted post doesn't stop the decision ---------------------------------------------------------
const fifth = await proofFor("Sweep the yard", 100, ids.hal);
messages.delete(proofs.getProof(fifth.runId).postMessageId);
const before = edits.length;
const gone = await pay.reviewProof(client, boss, guildId, fifth.runId, false, "Not the yard.");
check(gone.ok && proofs.getProof(fifth.runId).state === "rejected" && edits.length === before, "a deleted post is no bother: the decision stands");

// ---- A channel that can't be reached doesn't stop the proof ---------------------------------------------
store.updateConfig(guildId, { farmProofChannelId: "700000000000000099" });
const sixth = await proofFor("Stack the hay", 150, ids.hal);
check(sixth && proofs.getProof(sixth.runId).state === "pending" && proofs.getProof(sixth.runId).postMessageId === null, "proof is still taken when the channel can't be reached");
store.updateConfig(guildId, { farmProofChannelId: channelId });

// ---- The bot sends the buttons to the right place ----------------------------------------------------
{
  const seventh = await proofFor("Clean the trough", 120, ids.hal);
  const no = () => false;
  const base = (customId, extra) => ({
    ...interaction(boss, extra), customId,
    isAutocomplete: no, isChatInputCommand: no, isButton: no, isStringSelectMenu: no, isUserSelectMenu: no, isModalSubmit: no,
    isRepliable: () => true, deferred: false, replied: false,
  });
  const press = base(`app:ftpno:${seventh.runId}`);
  press.isButton = () => true;
  await routeInteraction(press);
  check(press.modals.length === 1, "the Reject button opens the form", said(press));
  const form = base(`app:ftpnom:${seventh.runId}`, { fields: { getTextInputValue: () => "Wrong trough." } });
  form.isModalSubmit = () => true;
  await routeInteraction(form);
  check(proofs.getProof(seventh.runId).state === "rejected", "the form rejects it", said(form));
  const eighth = await proofFor("Oil the hinges", 90, ids.hal);
  const ok = base(`app:ftpok:${eighth.runId}`);
  ok.isButton = () => true;
  await routeInteraction(ok);
  check(proofs.getProof(eighth.runId).state === "approved", "the Approve button approves it", said(ok));
}

console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
