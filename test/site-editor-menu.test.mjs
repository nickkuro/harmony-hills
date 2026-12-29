// The website editor and the site's menu: the editor bar is never under the menu, a
// page only joins the menu once it's published, and no page can take an address the
// dashboard already answers on.
import { S } from "./support/env.mjs";
import { boot } from "./support/boot.mjs";
import { rmSync } from "node:fs";
for (const f of ["", "-wal", "-shm"]) rmSync(`${S}/editor-menu.db${f}`, { force: true });

const guildId = "940000000000000001", ownerId = "940000000000000002";
const port = 5423, base = `http://127.0.0.1:${port}`, origin = `http://localhost:${port}`;
const { handle, B } = await boot({ port, dbPath: `${S}/editor-menu.db`, guildId, ownerId, viewerId: ownerId });
const site = await import(`${B}/db/siteStore.js`);
const fails = [];
const check = (ok, what, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : " :: " + String(extra).slice(0, 500)}`); if (!ok) fails.push(what); };
const html = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const flashOf = (r) => { const raw = ((r.headers.get("set-cookie") ?? "").match(/sh_flash=([^;]*)/) || [, ""])[1]; try { return decodeURIComponent(decodeURIComponent(raw)); } catch { return raw; } };
const get = async (path, staff = true) => { const r = await fetch(base + path, { redirect: "manual", headers: staff ? { cookie: "sh_session=sess" } : {} }); return { status: r.status, body: html(await r.text()) }; };
const post = async (path, fields) => {
  const body = new URLSearchParams({ _csrf: "csrf", ...fields });
  const r = await fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie: "sh_session=sess", "content-type": "application/x-www-form-urlencoded" }, body });
  return { status: r.status, location: r.headers.get("location"), flash: flashOf(r) };
};
const menuOf = (body) => (body.match(/<nav class="nav"[\s\S]*?<\/nav>/)?.[0] ?? "");

await get("/", false);

// ---- Addresses the dashboard uses -----------------------------------------------------------------
for (const slug of ["open", "search", "mail", "registrations", "shop", "venue"]) {
  const res = await post("/site/pages/new", { title: `A ${slug} page`, slug });
  check(!site.getSitePage(guildId, slug), `a page can't take /${slug}`, res.flash);
}

// ---- The menu, and publishing ---------------------------------------------------------------------
let res = await post("/site/pages/new", { title: "Holiday hours", slug: "holiday-hours" });
const page = site.getSitePage(guildId, "holiday-hours");
check(page && page.published === null, "a new page starts unpublished", res.flash);
res = await post("/site/edit/settings", { page: String(page.id), version: String(page.version), title: "Holiday hours", summary: "", slug: "holiday-hours", inNav: "1", navOrder: "1" });
check(site.getSitePage(guildId, "holiday-hours").inNav === 1 && /go live as soon/.test((await get("/site/edit?page=holiday-hours")).body), "it can be put in the menu, and the settings say they go live at once", res.flash);
let visitor = await get("/", false);
check(!menuOf(visitor.body).includes("Holiday hours") && (await get("/holiday-hours", false)).status === 404, "unpublished, it isn't in the menu, where it would only lead to not found");
const fresh = site.getSitePage(guildId, "holiday-hours");
res = await post("/site/edit/publish", { page: String(fresh.id), version: String(fresh.version), note: "" });
check(res.location === "/holiday-hours", "publishing goes to the live page", res.flash + res.location);
visitor = await get("/", false);
check(menuOf(visitor.body).includes("Holiday hours") && (await get("/holiday-hours", false)).status === 200, "published, it joins the menu and opens");

// ---- The bar and the header ------------------------------------------------------------------------
const editing = await get("/site/edit?page=holiday-hours");
const cssHref = editing.body.match(/href="(\/assets\/site-editor\.css[^"]*)"/)?.[1];
const css = cssHref ? (await get(cssHref)).body : "";
const siteCss = (await get(editing.body.match(/href="(\/assets\/site\.css[^"]*)"/)?.[1] ?? "/assets/site.css")).body;
const z = (text, selector) => Number(text.match(new RegExp(`${selector.replace(/[.]/g, "\\.")} \\{[^}]*z-index: (\\d+)`))?.[1] ?? NaN);
check(z(css, ".ed-bar") > z(siteCss, ".site-head"), "the editor bar sits above the site's header, so Publish and Page settings are never under it", `${z(css, ".ed-bar")} vs ${z(siteCss, ".site-head")}`);
check(/\.ed-bar\.editing ~ \.site-head[^{]*\{[^}]*position: relative/.test(css), "and while editing the header stops sticking, so only the bar holds the top of the window");
check(editing.body.indexOf('class="ed-bar editing"') < editing.body.indexOf('class="site-head"'), "the bar comes before the header, as that rule needs");

await handle.stop?.();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
