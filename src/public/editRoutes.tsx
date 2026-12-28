import type { Context, Hono } from "hono";
import type { Viewer } from "../web/auth.js";
import { checkCsrf, setFlash } from "../web/forms.js";
import { namesFor } from "../web/memberNames.js";
import * as store from "../db/store.js";
import * as site from "../db/siteStore.js";
import * as siteOps from "../ops/site.js";
import type { OpResult } from "../ops/types.js";
import { addBlock, applyAction, blockFromForm, isBlockAction, setFrame, setText, type FormValues } from "./edits.js";
import { EditCanvas, EditorBar, History, PageList, Photos, PreviewBar, editUrl, pageUrl } from "./editor.js";
import { RenderBlock, type RenderContext } from "./render.js";
import { ensureSite } from "./seed.js";
import { EDITOR_CSS, EDITOR_JS } from "./assets.js";
import type { SiteDeps, SiteKit } from "./site.js";
import * as profiles from "../db/positionProfileStore.js";
import { profileKey, publicPositions } from "./live.js";
import { savePositionWords, setPositionPhoto } from "../ops/positionProfiles.js";
import { PositionsEditor } from "./positionsEditor.js";

/**
 * The editor's routes.
 *
 * Open to anybody signed in to the dashboard with the right to edit the site,
 * and to nobody else. They sit in front of the dashboard's sign-in wall along
 * with the rest of the site, so each checks for itself: no staff session sends
 * a browser to sign in, a session without the permission gets a plain refusal.
 * The ops behind them check the permission again, so a hand-built request
 * meets the same answer.
 */

export function registerEditor(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const { client, web } = deps;
  const guildId = web.guildId;

  /** The editor behind this request, or the response that turns them away. */
  async function editor(c: Context): Promise<Viewer | Response> {
    const viewer = await deps.staffViewer(c);
    if (!viewer) {
      // A form sent after the session ran out goes back to the page it came
      // from once they've signed in, not to an address that only takes posts.
      const path = new URL(c.req.url);
      let next = path.pathname + path.search;
      if (c.req.method !== "GET") {
        const referer = c.req.header("referer");
        let from: URL | null = null;
        try {
          from = referer ? new URL(referer) : null;
        } catch {
          from = null;
        }
        const ours = from !== null && from.origin === new URL(deps.web.publicUrl).origin;
        next = ours && from!.pathname.startsWith("/site/") ? from!.pathname + from!.search : "/site/pages";
      }
      return c.redirect(`/auth/login?next=${encodeURIComponent(next)}`);
    }
    if (!viewer.mayEditSite()) {
      c.status(403);
      return kit.frame(
        c,
        { title: "Not for you", path: "/site", staff: true, noindex: true },
        <div class="wrap page-head">
          <h1>That's for the website's editors</h1>
          <p class="muted">
            Editing the site is for the Owner, the Co-Owner, anybody with Config, and anybody
            given the Website permission in the dashboard's settings.
          </p>
        </div>,
      );
    }
    return viewer;
  }

  /** A write's answer: JSON for the script, a flash and a redirect for a form. */
  function answer(c: Context, result: OpResult<unknown>, back: string, version?: number): Response {
    if ((c.req.header("accept") ?? "").includes("application/json")) {
      return c.json(result.ok ? { ok: true, version } : { ok: false, reason: result.reason }, result.ok ? 200 : 409);
    }
    setFlash(c, web, result.ok ? { tone: "ok", lines: result.notes.length ? result.notes : ["Saved."] } : { tone: "bad", lines: [result.reason] });
    return c.redirect(back);
  }

  async function form(c: Context, viewer: Viewer): Promise<{ values: FormValues } | Response> {
    const body = (await c.req.parseBody({ all: true })) as Record<string, string | string[] | File | File[]>;
    const values: FormValues = {};
    for (const [key, value] of Object.entries(body)) {
      if (typeof value === "string" || (Array.isArray(value) && value.every((v) => typeof v === "string"))) {
        values[key] = value as string | string[];
      }
    }
    const token = Array.isArray(values._csrf) ? values._csrf[0] : values._csrf;
    const failure = checkCsrf(c, web, viewer, token);
    if (failure) {
      c.status(403);
      return kit.frame(
        c,
        { title: "Not sent", path: "/site", staff: true, noindex: true },
        <div class="wrap page-head">
          <h1>That didn't go through</h1>
          <p class="muted">{failure.reason}</p>
        </div>,
      );
    }
    return { values };
  }

  const one = (values: FormValues, key: string): string => {
    const value = values[key];
    return (Array.isArray(value) ? value[value.length - 1] : value) ?? "";
  };

  /** The page a form names, with the version it was looking at. */
  function target(values: FormValues): { page: site.SitePageRow; version: number } | null {
    const page = site.getSitePageById(Number(one(values, "page")));
    if (!page || page.guildId !== guildId) return null;
    return { page, version: Number(one(values, "version")) };
  }

  // -------------------------------------------------------------------------
  // Pages
  // -------------------------------------------------------------------------

  app.get("/site/pages", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    ensureSite(guildId);
    return kit.frame(
      c,
      { title: "Pages", path: "/site/pages", staff: true, noindex: true, styles: EDITOR_CSS },
      <PageList pages={site.getSitePages(guildId)} csrf={viewer.session.csrfToken} />,
    );
  });

  app.post("/site/pages/new", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const result = await siteOps.createPage(client, viewer.member.id, guildId, {
      slug: one(parsed.values, "slug"),
      title: one(parsed.values, "title"),
    });
    return answer(c, result, result.ok ? editUrl(result.value) : "/site/pages");
  });

  app.post("/site/pages/delete", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const result = await siteOps.deletePage(client, viewer.member.id, guildId, Number(one(parsed.values, "page")));
    return answer(c, result, "/site/pages");
  });

  // -------------------------------------------------------------------------
  // Editing a page
  // -------------------------------------------------------------------------

  app.get("/site/edit", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    ensureSite(guildId);

    const page = site.getSitePage(guildId, c.req.query("page") ?? "");
    if (!page) return c.redirect("/site/pages");
    // A position's page is built from its words and photo, changed on their own page.
    if (page.slug.startsWith("positions/")) return c.redirect(`/site/positions#position-${page.slug.slice("positions/".length)}`);

    const blocks = siteOps.workingBlocks(page);
    const ctx: RenderContext = { guildId, page, editing: true, assets: kit.assetsFor(blocks), signedIn: false, organisation: store.getConfig(guildId).organisationName };
    const names = page.draftBy ? await namesFor(client.guilds.cache.get(guildId) ?? null, [page.draftBy]) : new Map();

    return kit.frame(
      c,
      {
        title: `Editing ${page.title}`,
        path: pageUrl(page),
        staff: true,
        user: null,
        noindex: true,
        editBar: <EditorBar page={page} csrf={viewer.session.csrfToken} editedBy={page.draftBy ? names.get(page.draftBy) ?? null : null} />,
        styles: EDITOR_CSS,
        script: EDITOR_JS,
      },
      <EditCanvas page={page} blocks={blocks} csrf={viewer.session.csrfToken} ctx={ctx} assets={site.getSiteAssets(guildId)} />,
    );
  });

  app.get("/site/preview", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const page = site.getSitePage(guildId, c.req.query("page") ?? "");
    if (!page) return c.redirect("/site/pages");
    // A position's page is built from its words and photo, changed on their own page.
    if (page.slug.startsWith("positions/")) return c.redirect(`/site/positions#position-${page.slug.slice("positions/".length)}`);

    const blocks = siteOps.workingBlocks(page);
    const ctx: RenderContext = { guildId, page, editing: false, assets: kit.assetsFor(blocks), signedIn: false, organisation: store.getConfig(guildId).organisationName };
    return kit.frame(
      c,
      { title: page.title, path: pageUrl(page), staff: true, user: null, noindex: true, editBar: <PreviewBar page={page} />, styles: EDITOR_CSS },
      <>
        {blocks.map((block) => (
          <RenderBlock ctx={ctx} block={block} />
        ))}
      </>,
    );
  });

  /** A change to one section's settings, from its form. */
  app.post("/site/edit/block", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const found = target(parsed.values);
    if (!found) return answer(c, { ok: false, reason: "That page has gone." }, "/site/pages");

    const blockId = one(parsed.values, "block");
    const blocks = siteOps.workingBlocks(found.page);
    const index = blocks.findIndex((block) => block.id === blockId);
    if (index < 0) return answer(c, { ok: false, reason: "That section has gone. Reload the page." }, editUrl(found.page));

    blocks[index] = blockFromForm(blocks[index]!, parsed.values);
    const result = await siteOps.writeDraft(client, viewer.member.id, guildId, found.page.id, found.version, blocks);
    return answer(
      c,
      result.ok ? { ok: true, value: null, notes: ["Section saved. Publish when you're ready for visitors to see it."] } : result,
      `${editUrl(found.page)}#b-${blockId}`,
      result.ok ? result.value.version : undefined,
    );
  });

  /** Typing straight into the page. Only ever from the script, so JSON back. */
  app.post("/site/edit/text", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const found = target(parsed.values);
    if (!found) return c.json({ ok: false, reason: "That page has gone." }, 404);

    const blocks = setText(siteOps.workingBlocks(found.page), one(parsed.values, "block"), one(parsed.values, "path"), one(parsed.values, "text"));
    if (!blocks) return c.json({ ok: false, reason: "That text can't be changed here — use the section's settings." }, 400);

    const result = await siteOps.writeDraft(client, viewer.member.id, guildId, found.page.id, found.version, blocks);
    return result.ok ? c.json({ ok: true, version: result.value.version }) : c.json({ ok: false, reason: result.reason }, 409);
  });

  /** Dragging and zooming a photo where it stands. Only ever from the script, so JSON back. */
  app.post("/site/edit/frame", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const found = target(parsed.values);
    if (!found) return c.json({ ok: false, reason: "That page has gone." }, 404);

    const blocks = setFrame(siteOps.workingBlocks(found.page), one(parsed.values, "block"), one(parsed.values, "path"), {
      x: one(parsed.values, "x"),
      y: one(parsed.values, "y"),
      zoom: one(parsed.values, "zoom"),
    });
    if (!blocks) return c.json({ ok: false, reason: "That photo has gone. Reload the page." }, 400);

    const result = await siteOps.writeDraft(client, viewer.member.id, guildId, found.page.id, found.version, blocks);
    return result.ok ? c.json({ ok: true, version: result.value.version }) : c.json({ ok: false, reason: result.reason }, 409);
  });

  app.post("/site/edit/action", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const found = target(parsed.values);
    if (!found) return answer(c, { ok: false, reason: "That page has gone." }, "/site/pages");

    const action = one(parsed.values, "action");
    const blockId = one(parsed.values, "block");
    const blocks = isBlockAction(action) ? applyAction(siteOps.workingBlocks(found.page), blockId, action) : null;
    if (!blocks) return answer(c, { ok: false, reason: "That section has gone. Reload the page." }, editUrl(found.page));

    const result = await siteOps.writeDraft(client, viewer.member.id, guildId, found.page.id, found.version, blocks);
    const anchor = action === "delete" ? "" : `#b-${action === "duplicate" ? blocks[blocks.findIndex((b) => b.id === blockId) + 1]?.id ?? blockId : blockId}`;
    return answer(c, result.ok ? { ok: true, value: null, notes: [] } : result, `${editUrl(found.page)}${anchor}`);
  });

  app.post("/site/edit/add", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const found = target(parsed.values);
    if (!found) return answer(c, { ok: false, reason: "That page has gone." }, "/site/pages");

    const added = addBlock(siteOps.workingBlocks(found.page), one(parsed.values, "after") || null, one(parsed.values, "type"));
    if (!added) return answer(c, { ok: false, reason: "Pick a kind of section to add." }, editUrl(found.page));

    const result = await siteOps.writeDraft(client, viewer.member.id, guildId, found.page.id, found.version, added.blocks);
    return answer(c, result.ok ? { ok: true, value: null, notes: ["Section added — open its settings below it to fill it in."] } : result, `${editUrl(found.page)}#b-${added.added.id}`);
  });

  app.post("/site/edit/publish", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const found = target(parsed.values);
    if (!found) return answer(c, { ok: false, reason: "That page has gone." }, "/site/pages");

    const result = await siteOps.publish(client, viewer.member.id, guildId, found.page.id, found.version, one(parsed.values, "note") || null);
    return answer(c, result, result.ok ? pageUrl(result.value) : editUrl(found.page));
  });

  app.post("/site/edit/discard", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const found = target(parsed.values);
    if (!found) return answer(c, { ok: false, reason: "That page has gone." }, "/site/pages");

    const result = await siteOps.discard(client, viewer.member.id, guildId, found.page.id, found.version);
    return answer(c, result, editUrl(found.page));
  });

  app.post("/site/edit/settings", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const found = target(parsed.values);
    if (!found) return answer(c, { ok: false, reason: "That page has gone." }, "/site/pages");

    const slug = parsed.values.slug === undefined ? null : one(parsed.values, "slug");
    const result = await siteOps.updateSettings(client, viewer.member.id, guildId, found.page.id, found.version, {
      title: one(parsed.values, "title"),
      summary: one(parsed.values, "summary"),
      slug,
      inNav: one(parsed.values, "inNav") === "1",
      navOrder: Number(one(parsed.values, "navOrder")),
    });
    return answer(c, result, editUrl(result.ok ? result.value : found.page));
  });

  // -------------------------------------------------------------------------
  // History
  // -------------------------------------------------------------------------

  app.get("/site/history", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const page = site.getSitePage(guildId, c.req.query("page") ?? "");
    if (!page) return c.redirect("/site/pages");
    const revisions = site.getSiteRevisions(page.id);
    const names = await namesFor(client.guilds.cache.get(guildId) ?? null, revisions.map((revision) => revision.author));
    return kit.frame(
      c,
      { title: `History of ${page.title}`, path: "/site/history", staff: true, noindex: true, styles: EDITOR_CSS },
      <History page={page} revisions={revisions} names={names} csrf={viewer.session.csrfToken} />,
    );
  });

  app.post("/site/history/restore", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const result = await siteOps.restore(client, viewer.member.id, guildId, Number(one(parsed.values, "revision")));
    return answer(c, result, result.ok ? editUrl(result.value) : "/site/pages");
  });

  // -------------------------------------------------------------------------
  // Photos
  // -------------------------------------------------------------------------

  // -------------------------------------------------------------------------
  // Positions: each one's words and photo
  // -------------------------------------------------------------------------

  app.get("/site/positions", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    ensureSite(guildId);
    const all = profiles.profilesFor(guildId);
    return kit.frame(
      c,
      { title: "Positions", path: "/site/positions", staff: true, noindex: true, styles: EDITOR_CSS, script: EDITOR_JS },
      <PositionsEditor
        positions={publicPositions(guildId).map((position) => ({ position, key: profileKey(position), profile: all.get(profileKey(position)) }))}
        assets={site.getSiteAssets(guildId)}
        csrf={viewer.session.csrfToken}
      />,
    );
  });

  for (const verb of ["words", "photo"] as const) {
    app.post(`/site/positions/${verb}`, async (c) => {
      const viewer = await editor(c);
      if (viewer instanceof Response) return viewer;
      const body = await c.req.parseBody();
      const text = (name: string) => (typeof body[name] === "string" ? (body[name] as string) : "");
      const slug = /^[a-z0-9-]{1,80}$/.test(text("slug")) ? text("slug") : "";
      const back = `/site/positions${slug ? `#position-${slug}` : ""}`;
      const failure = checkCsrf(c, web, viewer, text("_csrf") || undefined);
      if (failure) return answer(c, { ok: false, reason: failure.reason }, back);
      const result =
        verb === "words"
          ? savePositionWords(client, viewer.member.id, guildId, text("position"), {
              summary: text("summary"),
              about: text("about"),
              duties: text("duties"),
              requirements: text("requirements"),
            })
          : setPositionPhoto(client, viewer.member.id, guildId, text("position"), text("photo") ? Number(text("photo")) : null);
      return answer(c, result, back);
    });
  }

  app.get("/site/images", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const assets = site.getSiteAssets(guildId);
    const usage = new Map<number, string[]>();
    for (const asset of assets) {
      usage.set(
        asset.id,
        siteOps.pagesUsing(guildId, asset.id).map((page) => page.title),
      );
    }
    return kit.frame(
      c,
      { title: "Photos", path: "/site/images", staff: true, noindex: true, styles: EDITOR_CSS, script: EDITOR_JS },
      <Photos assets={assets} usage={usage} csrf={viewer.session.csrfToken} cdn={siteOps.cdnWanted(guildId)} />,
    );
  });

  app.post("/site/images/to-cdn", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    return answer(c, await siteOps.moveImagesToCdn(client, viewer.member.id, guildId), "/site/images");
  });

  app.post("/site/images/upload", async (c) => {
    // The body is read before anything is answered, even a refusal: the site
    // is behind a reverse proxy, and answering an upload part-way through
    // drops the connection under it and shows a 502 instead of the reason.
    // The size limit in front of this caps what that can cost.
    const body = await c.req.parseBody();
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const failure = checkCsrf(c, web, viewer, typeof body._csrf === "string" ? body._csrf : undefined);
    const back = typeof body.back === "string" && /^\/site\//.test(body.back) ? body.back : "/site/images";
    if (failure) return answer(c, { ok: false, reason: failure.reason }, back);

    const file = body.file;
    if (!(file instanceof File)) return answer(c, { ok: false, reason: "Choose a photo to upload." }, back);

    const result = await siteOps.uploadImage(client, viewer.member.id, guildId, {
      bytes: Buffer.from(await file.arrayBuffer()),
      name: file.name,
      alt: typeof body.alt === "string" ? body.alt : "",
    });
    return answer(c, result.ok ? { ok: true, value: null, notes: [...result.notes, "Tick it in the section's settings to use it."] } : result, back);
  });

  app.post("/site/images/alt", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const result = await siteOps.setImageAlt(client, viewer.member.id, guildId, Number(one(parsed.values, "asset")), one(parsed.values, "alt"));
    return answer(c, result, "/site/images");
  });

  app.post("/site/images/delete", async (c) => {
    const viewer = await editor(c);
    if (viewer instanceof Response) return viewer;
    const parsed = await form(c, viewer);
    if (parsed instanceof Response) return parsed;
    const result = await siteOps.deleteImage(client, viewer.member.id, guildId, Number(one(parsed.values, "asset")));
    return answer(c, result, "/site/images");
  });

}
