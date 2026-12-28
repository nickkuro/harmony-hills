import { B, S } from "./support/env.mjs";
import { rmSync } from "node:fs";
rmSync(`${S}/farmpay.db`, { force: true });
process.env.DISCORD_TOKEN = "x"; process.env.CLIENT_ID = "111111111111111111"; process.env.DATABASE_PATH = `${S}/farmpay.db`;
const { openDatabase, getDatabase } = await import(`${B}/db/schema.js`);
openDatabase(`${S}/farmpay.db`);
const db = getDatabase();
const store = await import(`${B}/db/store.js`);
const pay = await import(`${B}/ops/farmPay.js`);
const proofs = await import(`${B}/db/farmProofStore.js`);
const farmOps = await import(`${B}/ops/farmTasks.js`);
const { buildPayrollRun, earningsForMember } = await import(`${B}/treasury.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const guildId = "900000000000000001", boss = "900000000000000002";
const ids = { finn: "800000000000000001", vera: "800000000000000002", hal: "800000000000000003", gone: "800000000000000004", lea: "800000000000000005" };
const person = (userId, first, track, position, status = "active") => {
  const a = store.createApplication({ guildId, userId, track, workspaceMode: "private_thread" });
  db.prepare("UPDATE applications SET state='submitted', status='accepted', current_position=?, employment_status=?, routing_number='1234567' WHERE id=?").run(position, status, a.id);
  store.saveAnswer(a.id, "first_name", first, first); store.saveAnswer(a.id, "surname", "Test", "Test");
  return a.id;
};
person(boss, "Boss", "exempt", "Founder");
person(ids.finn, "Finn", "paid", "Farmhand/Worker");
person(ids.vera, "Vera", "volunteer", "Volunteer");
person(ids.hal, "Hal", "paid", "Farmhand/Worker");
person(ids.gone, "Gus", "paid", "Farmhand/Worker", "resigned");
person(ids.lea, "Lea", "paid", "Farmhand/Worker", "on_leave");
store.updateConfig(guildId, { farmHelperBonus: 100 });
const fence = store.createFarmTask({ guildId, title: "Fix the fence", body: "The north fence is down.", createdBy: boss, pay: 800, cooldownMinutes: 720 });
const water = store.createFarmTask({ guildId, title: "Water the polytunnel", body: "It's dry.", createdBy: boss, pay: 0 });
const hidden = store.createFarmTask({ guildId, title: "Secret", body: "x", createdBy: boss, pay: 500, claimable: 0 });
const png = (n = 10) => ({ contentType: "image/png", data: Buffer.alloc(n, 1) });

// ---- Picking ---------------------------------------------------------------------------------
check(pay.pickableJobs(guildId).map((t) => t.title).join() === "Fix the fence,Water the polytunnel", "the jobs anybody can pick: best paid first, untakeable ones left out");
let r = await pay.pickJob(null, ids.finn, guildId, fence.id);
check(r.ok && r.value.reason === "picked" && r.value.claimedBy === ids.finn && /\$800/.test(r.notes[0]), "Finn picks the fence job, told what it pays", r.reason);
const finnRun = r.value;
check(store.getFarmTask(fence.id).fireCount === 0 && store.getFarmTask(fence.id).lastFiredAt === null && store.countFarmTaskRunsSince(guildId, 0) === 0, "picking doesn't touch the caller: no cooldown, no count, not in the day's allowance");
r = await pay.pickJob(null, ids.finn, guildId, fence.id);
check(!r.ok && /already got/.test(r.reason), "not the same job twice at once", r.reason);
r = await pay.pickJob(null, ids.finn, guildId, hidden.id);
check(!r.ok && /isn't open/.test(r.reason), "not a job that can't be taken", r.reason);
r = await pay.pickJob(null, ids.gone, guildId, fence.id);
check(!r.ok && /on our books/.test(r.reason), "nobody who's left", r.reason);
r = await pay.pickJob(null, ids.lea, guildId, fence.id);
check(!r.ok, "nor somebody on leave", r.reason);
const extra = [1, 2, 3].map((n) => store.createFarmTask({ guildId, title: `Job ${n}`, body: "x", createdBy: boss, pay: 50 }));
await pay.pickJob(null, ids.finn, guildId, extra[0].id); await pay.pickJob(null, ids.finn, guildId, extra[1].id);
r = await pay.pickJob(null, ids.finn, guildId, extra[2].id);
check(!r.ok && /3 jobs on the go/.test(r.reason), "three jobs on the go at most", r.reason);
const third = proofs.openJobsFor(guildId, ids.finn).find((run) => run.taskId === extra[1].id);
r = await pay.putBack(ids.finn, third);
check(r.ok && proofs.openJobsFor(guildId, ids.finn).length === 2, "putting one back frees a place");

// ---- Proof -----------------------------------------------------------------------------------
r = await pay.submitProof(null, ids.hal, finnRun, { note: "", helpers: [], images: [png()] });
check(!r.ok && /Finn|800000000000000001/.test(r.reason), "nobody sends proof for somebody else's job", r.reason);
r = await pay.submitProof(null, ids.finn, finnRun, { note: "", helpers: [], images: [] });
check(!r.ok && /screenshot/.test(r.reason), "a paid job needs a screenshot", r.reason);
r = await pay.submitProof(null, ids.finn, finnRun, { note: "", helpers: [], images: [{ contentType: "application/pdf", data: Buffer.alloc(5) }] });
check(!r.ok && /PNG, JPEG/.test(r.reason), "and it has to be an image", r.reason);
r = await pay.submitProof(null, ids.finn, finnRun, { note: "", helpers: [], images: [png(5 * 1024 * 1024)] });
check(!r.ok && /4 MB/.test(r.reason), "no bigger than 4 MB", r.reason);
r = await pay.submitProof(null, ids.finn, finnRun, { note: "", helpers: [ids.gone], images: [png()] });
check(!r.ok && /isn't on our books/.test(r.reason), "a helper who's left can't be named", r.reason);
r = await pay.submitProof(null, ids.finn, finnRun, { note: "New posts in, wire tightened.", helpers: [ids.vera, ids.hal, ids.finn, ids.hal], images: [png(), png(20)] });
check(r.ok && r.value.state === "pending" && r.value.pay === 800 && r.value.bonus === 100 && r.value.helpers.join() === [ids.vera, ids.hal].join(), "proof sent: pay and bonus kept as they stood, helpers once each and not themselves", r.reason);
check(/\$800/.test(r.notes[0]) && /\$100/.test(r.notes[0]) && r.notes[0].includes(ids.hal) && !r.notes[0].includes(`<@${ids.vera}>`), "told the job's pay, and the bonus for them and the paid helper", r.notes[0]);
check(store.getFarmTaskRun(finnRun.id).doneAt && proofs.imageIdsFor(finnRun.id).length === 2, "the job's done, and the screenshots kept");
r = await pay.submitProof(null, ids.finn, finnRun, { note: "", helpers: [], images: [png()] });
check(!r.ok && /already/.test(r.reason), "proof once only");
store.updateFarmTask(fence.id, { pay: 2000 });
check(proofs.getProof(finnRun.id).pay === 800, "repricing the job later doesn't change what this one earned");

// Unpaid jobs: done is done.
const waterRun = (await pay.pickJob(null, ids.vera, guildId, water.id)).value;
r = await pay.submitProof(null, ids.vera, waterRun, { note: "", helpers: [], images: [] });
check(r.ok && r.value === null && store.getFarmTaskRun(waterRun.id).doneAt && !proofs.getProof(waterRun.id), "an unpaid job is just marked done, no proof needed");

// A random post: Done on a paid job points at proof.
const posted = store.recordFarmTaskRun({ taskId: fence.id, guildId, channelId: null, messageId: null, reason: "chance", assignedTo: null });
const fakeClient = { channels: { fetch: async () => null }, users: { fetch: async () => null } };
r = await farmOps.completeRun(fakeClient, ids.hal, posted);
check(!r.ok && /pays \*\*\$2,000\*\*/.test(r.reason) && /\/farmtask proof job:/.test(r.reason), "Done on a paid post asks for proof instead", r.reason);
r = await pay.submitProof(null, ids.hal, store.getFarmTaskRun(posted.id), { note: "", helpers: [], images: [png()] });
check(r.ok && store.getFarmTaskRun(posted.id).claimedBy === ids.hal, "proof for a post nobody had taken: theirs", r.reason);

// ---- Review ----------------------------------------------------------------------------------
check(proofs.countPendingProofs(guildId) === 2, "two waiting for staff");
r = await pay.reviewProof(null, ids.finn, guildId, finnRun.id, true, "");
check(!r.ok && /Somebody else/.test(r.reason), "nobody approves their own");
r = await pay.reviewProof(null, boss, guildId, posted.id, false, "");
check(!r.ok && /Say why/.test(r.reason), "a rejection needs a reason");
const dms = [];
const dmClient = { users: { fetch: async (id) => ({ send: async (p) => dms.push({ id, text: p.content }) }) } };
r = await pay.reviewProof(dmClient, boss, guildId, posted.id, false, "That's the wrong fence.");
check(r.ok && proofs.getProof(posted.id).state === "rejected" && dms.some((d) => d.id === ids.hal && /wrong fence/.test(d.text)), "rejected, and they're told why");
r = await pay.reviewProof(dmClient, boss, guildId, finnRun.id, true, "Lovely work.");
check(r.ok && proofs.getProof(finnRun.id).state === "approved", "approved", r.reason);
check(dms.some((d) => d.id === ids.finn && /\$900/.test(d.text)) && dms.some((d) => d.id === ids.hal && /\$100/.test(d.text)) && !dms.some((d) => d.id === ids.vera), "Finn told $900 (job and bonus), Hal his $100; the volunteer isn't paid so isn't told", JSON.stringify(dms));
r = await pay.reviewProof(null, boss, guildId, finnRun.id, true, "");
check(!r.ok && /already approved/.test(r.reason), "decided once");

// ---- Payroll ---------------------------------------------------------------------------------
const run = buildPayrollRun(guildId, { key: "test", start: Date.now() - 86_400_000, end: Date.now() + 1000, label: "Today" });
const line = (id) => [...run.payable, ...run.excluded].find((l) => l.userId === id);
const finn = line(ids.finn), hal = line(ids.hal);
check(finn && finn.amount === 900 && finn.components.some((c) => c.label === "Farm jobs" && c.amount === 800 && c.count === 1) && finn.components.some((c) => c.label === "Farm job bonuses" && c.amount === 100), "Finn's payslip: the job and the bonus, on their own lines", JSON.stringify(finn));
check(run.payable.some((l) => l.userId === ids.finn), "and he's payable though he has no shifts, as farm pay is outside the attendance floor");
check(hal && hal.amount === 100 && hal.components.length === 1 && hal.components[0].label === "Farm job bonuses", "Hal gets his helper's bonus only (his own proof was rejected)", JSON.stringify(hal));
check(!line(ids.vera), "the volunteer draws nothing");
const finnFile = store.getPersonnelRecord(guildId, ids.finn);
const est = earningsForMember(guildId, finnFile, Date.now() - 86_400_000, Date.now() + 1000);
check(est.total === 900, "his own earnings page says the same", JSON.stringify(est));
const later = buildPayrollRun(guildId, { key: "later", start: Date.now() + 2000, end: Date.now() + 86_400_000, label: "Later" });
check(!later.payable.some((l) => l.userId === ids.finn), "paid in the period it was approved in, not again");

// ---- Stale picks ------------------------------------------------------------------------------
const stale = proofs.openJobsFor(guildId, ids.finn)[0];
db.prepare("UPDATE farm_task_runs SET claimed_at = ? WHERE id = ?").run(Date.now() - 25 * 3600_000, stale.id);
check(pay.expirePicks() === 1 && store.getFarmTaskRun(stale.id).clearedAt, "a pick held a day without proof goes back");
r = await pay.pickJob(null, ids.finn, guildId, fence.id);
check(!r.ok && /not long ago/.test(r.reason), "the same job can't be picked again inside its cooldown", r.reason);

console.log(fails.length ? `${fails.length} failed` : "all passed");
