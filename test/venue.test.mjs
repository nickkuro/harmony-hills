// The event venue: asking for a date on the website, and answering on the dashboard.
import { S } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["venue.db", "venue.db-wal", "venue.db-shm"]) rmSync(`${S}/${f}`, { force: true });

const guildId = "900000000000000001", ownerId = "900000000000000002";
const port = 5413, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { store, handle, B } = await boot({ port, dbPath: `${S}/venue.db`, guildId, ownerId, viewerId: ownerId });
const venue = await import(`${B}/db/venueStore.js`);
const publicStore = await import(`${B}/db/publicStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const staffGet = async (path) => { const r = await fetch(base + path, { redirect: "manual", headers: { cookie: "sh_session=sess" } }); return { status: r.status, body: html(await r.text()) }; };
const staffPost = async (path, fields) => {
  const body = new URLSearchParams({ _csrf: "csrf" });
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
for (const [name, gtawId, id, firstname, lastname] of [["cy", 13, 103, "Cy", "Moss"], ["dee", 14, 104, "Dee", "Park"]]) {
  publicStore.createPublicSession({ id: `pub-${name}`, guildId, gtawId, username: name, characters: [{ id, firstname, lastname }], characterId: id, csrfToken: "p", expiresAt: Date.now() + 3600_000 });
}
const pubGet = async (path, who) => { const r = await fetch(base + path, { redirect: "manual", headers: who ? { cookie: `sh_public=pub-${who}` } : {} }); return { status: r.status, body: html(await r.text()) }; };
const pubPost = async (path, who, fields) => {
  const body = new URLSearchParams({ _csrf: "p" });
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: `sh_public=pub-${who}`, "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r), body: r.status === 400 ? html(await r.text()) : "" };
};
const DAY = 86_400_000;
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const ask = (who, fields) => pubPost("/venue/requests", who, { event_name: "Harvest Social", kind: "Party", organiser: "", date: day(Date.now() + 10 * DAY), time: "18:00", hours: "4", guests: "50", needs: "Tables and power", notes: "", phone: "555-0101", ...fields });

// ---- Setting the venue up -----------------------------------------------------------------------------
await pubGet("/");
let res = await staffPost("/venue-requests/settings", { open: "1", name: "The Barn", capacity: "120", max_days: "60", intro: "Our big red barn, with a dance floor." });
const settings = venue.getVenueSettings(guildId);
check(settings.name === "The Barn" && settings.capacity === 120 && settings.maxDays === 60, "the venue's settings are saved", res.flash);
res = await staffPost("/venue-requests/settings", { open: "1", name: "", capacity: "lots", max_days: "60", intro: "" });
check(/capacity/.test(res.flash) && venue.getVenueSettings(guildId).capacity === 120, "a capacity that isn't a number is refused", res.flash);

// ---- On the website -----------------------------------------------------------------------------------
let page = await pubGet("/venue");
check(page.status === 200 && page.body.includes("Book The Barn") && page.body.includes("Our big red barn") && page.body.includes("Up to 120") && page.body.includes("60 days") && !page.body.includes('name="event_name"'), "anybody can read about the venue, but only a signed-in character gets the form");
page = await pubGet("/venue", "cy");
check(page.body.includes('name="event_name"') && page.body.includes('name="date"') && page.body.includes("UTC"), "signed in, Cy gets the form, with times said to be UTC");
page = await pubGet("/");
check(page.body.includes('href="/venue"'), "the site links to it");

res = await ask("cy", { event_name: "" });
check(res.status === 400 && res.body.includes("Give your event a name"), "an event needs a name");
res = await ask("cy", { date: day(Date.now()), time: "00:00" });
check(res.status === 400 && res.body.includes("a day's notice"), "less than a day's notice is refused");
res = await ask("cy", { date: day(Date.now() + 90 * DAY) });
check(res.status === 400 && res.body.includes("up to 60 days ahead"), "too far ahead is refused");
res = await ask("cy", { date: "2027-02-31" });
check(res.status === 400 && res.body.includes("Pick the day"), "a day that doesn't exist is refused");
res = await ask("cy", { guests: "200" });
check(res.status === 400 && res.body.includes("holds 120 at most"), "more guests than it holds is refused");
res = await ask("cy", { hours: "20" });
check(res.status === 400 && res.body.includes("half an hour to twelve hours"), "longer than twelve hours is refused");

res = await ask("cy", {});
const cyAsk = venue.listVenueRequests(guildId, { characterId: 103 })[0];
check(cyAsk && cyAsk.eventName === "Harvest Social" && cyAsk.guests === 50 && cyAsk.durationMinutes === 240 && cyAsk.status === "new" && new Date(cyAsk.startsAt).getUTCHours() === 18, "the request is in, as new, at 18:00 UTC for four hours", JSON.stringify(cyAsk) + res.flash);
check(res.location === `/venue#request-${cyAsk.id}`, "and Cy is taken to it");
page = await pubGet("/venue", "cy");
check(page.body.includes(`Request #${cyAsk.id}`) && page.body.includes("we'll be in touch") && page.body.includes("Withdraw this request"), "Cy sees it waiting, and can withdraw it");

// ---- On the dashboard -----------------------------------------------------------------------------------
page = await staffGet("/venue-requests");
check(page.body.includes(`/venue-requests/${cyAsk.id}`) && page.body.includes("Harvest Social"), "staff see it under Venue requests");
page = await staffGet("/dashboard");
check(page.body.includes('href="/venue-requests"'), "and in the menu");
res = await staffPost(`/venue-requests/${cyAsk.id}`, { status: "approved", reply: "Doors open at 17:30.", fee: "5000", calendar: "1" });
const approved = venue.getVenueRequest(cyAsk.id);
const event = approved.shiftId ? store.getShift(approved.shiftId) : null;
check(approved.status === "approved" && approved.fee === 5000 && event && event.kind === "event" && event.title === "Harvest Social" && event.startsAt === cyAsk.startsAt && event.durationMinutes === 240 && event.location === "The Barn", "approving it puts it on the events calendar, at its time and place", JSON.stringify({ approved, event }));
res = await staffPost(`/venue-requests/${cyAsk.id}`, { status: "approved", reply: "Doors open at 17:30.", fee: "5000", calendar: "1" });
check(/Nothing there was any different/.test(res.flash) && store.getShift(approved.shiftId) && venue.getVenueRequest(cyAsk.id).shiftId === approved.shiftId, "saving it again adds nothing twice", res.flash);
page = await pubGet("/venue", "cy");
check(page.body.includes("Doors open at 17:30.") && page.body.includes("$5,000") && page.body.includes("Approved") && !page.body.includes("Withdraw this request"), "Cy reads the answer and the fee, and it can't be withdrawn now");
res = await pubPost(`/venue/requests/${cyAsk.id}/withdraw`, "cy", {});
check(/settled already/.test(res.flash), "a settled request can't be withdrawn", res.flash);

// A clash, a withdrawal, and a closed venue.
res = await ask("dee", { event_name: "Book Club", date: day(Date.now() + 10 * DAY), time: "20:00", hours: "2", guests: "12" });
const deeAsk = venue.listVenueRequests(guildId, { characterId: 104 })[0];
page = await staffGet("/venue-requests");
check(page.body.includes("Clashes"), "an open request overlapping an approved booking is marked as clashing");
page = await staffGet(`/venue-requests/${deeAsk.id}`);
check(page.body.includes("clashes with a booking") && page.body.includes("Harvest Social"), "and its page says which");
res = await pubPost(`/venue/requests/${deeAsk.id}/withdraw`, "cy", {});
check(/isn't one of yours/.test(res.flash) && venue.getVenueRequest(deeAsk.id).status === "new", "nobody else can withdraw it", res.flash);
res = await staffPost(`/venue-requests/${deeAsk.id}`, { status: "withdrawn", reply: "", fee: "" });
check(/Only whoever asked/.test(res.flash), "staff can't withdraw it for them", res.flash);
res = await pubPost(`/venue/requests/${deeAsk.id}/withdraw`, "dee", {});
check(venue.getVenueRequest(deeAsk.id).status === "withdrawn", "Dee can", res.flash);
res = await staffPost(`/venue-requests/${deeAsk.id}`, { status: "approved", reply: "", fee: "" });
check(/withdrew/.test(res.flash) && venue.getVenueRequest(deeAsk.id).status === "withdrawn", "and once withdrawn, it can't be approved", res.flash);
await staffPost("/venue-requests/settings", { open: "0", name: "The Barn", capacity: "120", max_days: "60", intro: "" });
res = await ask("dee", { event_name: "Another" });
check(res.status === 400 && res.body.includes("isn't taking requests"), "a closed venue takes no requests", res.status);

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
