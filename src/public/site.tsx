import { isBoardPosition } from "../positions.js";
import { EMPLOYMENT_STATUS_META } from "../types.js";
import type { Context, Hono, Next } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Client } from "discord.js";
import type { WebSettings } from "../config.js";
import type { Viewer } from "../web/auth.js";
import * as store from "../db/store.js";
import * as site from "../db/siteStore.js";
import { SITE_STYLESHEET } from "./styles.js";
import { SiteLayout, type SiteFlash, type SiteUser } from "./layout.js";
import { RenderBlock, type RenderContext } from "./render.js";
import { imagesIn, readBlocks, type Block } from "./blocks.js";
import { ensureSite } from "./seed.js";
import { profileKey, publicPosition, type PublicPosition } from "./live.js";
import * as profiles from "../db/positionProfileStore.js";
import { EditBar, editUrl } from "./editor.js";
import { EDITOR_STYLESHEET } from "./editorStyles.js";
import { EDITOR_SCRIPT } from "./editorScript.js";
import { EDITOR_CSS, SITE_CSS_VERSION } from "./assets.js";
import { SITE_SCRIPT } from "./siteScript.js";
import { registerTimes, visitorTimeOwner } from "./times.js";
import { getTimePreference } from "../db/timePreferenceStore.js";
import { registerEditor } from "./editRoutes.js";
import { registerAccount } from "./account.js";
import { registerApply } from "./apply.js";
import { registerActions } from "./actions.js";
import { registerMail, visitorUnread } from "./mail.js";
import { registerPortal } from "./portal.js";
import { registerShop } from "./shop.js";
import { registerVenue } from "./venue.js";
import { registerRegistrations } from "./registrations.js";
import { registerNews } from "./news.js";
import { registerPayLinks } from "./payLinks.js";
import { membershipOf } from "../db/partnerStore.js";
import { characterName, initials, readVisitor, safeNext, type Visitor } from "./session.js";

/**
 * Whether the header offers **Go to dashboard**.
 *
 * Decided by the character being acted as, like everything else on the site:
 * a staff member browsing as an alt who doesn't work here sees what that alt
 * would. The exceptions are account-wide on purpose:
 *
 *   - the board (any character on the account holding a position with the
 *     Board power) and the server owner see it whoever they're acting as;
 *   - an account whose records aren't tied to characters yet, or that has no
 *     records at all (a server admin, say), goes by its dashboard session, as
 *     there is no character to be strict about.
 *
 * Only a hint: the dashboard decides for itself who gets in.
 */
async function showsDashboard(deps: SiteDeps, c: Context, visitor: Visitor | null): Promise<boolean> {
  const staffSession = async () => Boolean(await deps.staffViewer(c));
  if (!visitor) return staffSession();
  const userId = visitor.link?.userId;
  if (!userId) return staffSession();

  const guildId = deps.web.guildId;
  if (deps.client.guilds.cache.get(guildId)?.ownerId === userId) return true;

  const config = store.getConfig(guildId);
  const records = store
    .getPersonnelRecordsForUser(guildId, userId)
    .filter((record) => !EMPLOYMENT_STATUS_META[record.employmentStatus].former);
  if (records.some((record) => isBoardPosition(config, record.currentPosition))) return true;
  if (records.length === 0) return staffSession();
  if (records.every((record) => record.gtawCharacterId === null)) return true;

  return Boolean(
    visitor.character && records.some((record) => record.gtawCharacterId === visitor.character!.id),
  );
}

/** How a signed-in visitor shows in the header. */
export function siteUser(visitor: Visitor): SiteUser {
  const name = visitor.character ? characterName(visitor.character) : visitor.session.username;
  // The character being acted as, and nobody else on the account.
  const partner = visitor.character
    ? Boolean(membershipOf(visitor.session.guildId, visitor.character.id))
    : false;
  const owner = visitorTimeOwner(visitor);
  const times = owner
    ? { ...getTimePreference(visitor.session.guildId, owner), csrf: visitor.session.csrfToken }
    : null;
  const mail = visitorUnread(visitor.session.guildId, visitor);
  return { name, initials: initials(name), partner, times, mail };
}

/**
 * The public website's routes.
 *
 * Registered on the dashboard's own app, ahead of the wall that asks for a
 * staff session, so a visitor reaches these without signing in and a member
 * of staff reaches them still signed in — which is how the editor knows who
 * may edit. Anything that isn't a page on the site falls through to the
 * dashboard's routes behind it, untouched.
 */



const THEME_COOKIE = "sh_theme";
/** Set when an editor has hidden the editing bar on the live site. */
const EDIT_BAR_COOKIE = "sh_editbar";

/** What the site borrows from the dashboard's server. */
export interface SiteDeps {
  client: Client;
  web: WebSettings;
  /** The staff session behind this request, if there is one. Never redirects. */
  staffViewer: (c: Context) => Promise<Viewer | null>;
  /** Writes a page with the dashboard's security headers. */
  page: (c: Context, node: unknown) => Promise<Response>;
  /** The theme cookie, read the same way as the dashboard reads it. */
  themeFrom: (c: Context) => "light" | "dark" | null;
  /** A flash message left by a redirect, if any. */
  takeFlash: (c: Context) => SiteFlash | null;
  /** Whether GTA:World sign-in is configured at all. */
  gtawEnabled: boolean;
}

/** What every page render needs besides its blocks. */
export interface Frame {
  title: string;
  path: string;
  /** Left out, it is read from the request. */
  staff?: boolean;
  /** Left out, it is read from the request. */
  user?: SiteUser | null;
  editBar?: unknown;
  script?: string | null;
  styles?: string | null;
  noindex?: boolean;
}

// The dashboard's app carries its own variables; the site reads none of them.
export function registerPublicSite(app: Hono<any>, deps: SiteDeps): SiteKit {
  const { web } = deps;
  const guildId = web.guildId;
  const organisation = () => store.getConfig(guildId).organisationName;

  app.get("/assets/site.css", (c) => {
    c.header("Content-Type", "text/css; charset=utf-8");
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    return c.body(SITE_STYLESHEET);
  });

  app.get("/assets/site.js", (c) => {
    c.header("Content-Type", "text/javascript; charset=utf-8");
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    return c.body(SITE_SCRIPT);
  });

  app.get("/assets/site-editor.css", (c) => {
    c.header("Content-Type", "text/css; charset=utf-8");
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    return c.body(EDITOR_STYLESHEET);
  });

  app.get("/assets/site-editor.js", (c) => {
    c.header("Content-Type", "text/javascript; charset=utf-8");
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    return c.body(EDITOR_SCRIPT);
  });

  /*
   * Uploaded images. Unauthenticated, like the logo: a photo on a public page
   * is public. An image is never changed in place — a new upload is a new id —
   * so it can be cached for as long as a browser likes.
   */
  app.get("/site-assets/:id", (c) => {
    const id = Number(c.req.param("id"));
    const asset = Number.isInteger(id) ? site.getSiteAssetBytes(id) : null;
    if (!asset) return c.text("Not found", 404);
    // Moved to the CDN since: anything still holding this address follows it.
    if (asset.url) return c.redirect(asset.url, 301);

    if (c.req.header("if-none-match") === `"${asset.hash}"`) return c.body(null, 304);
    c.header("Content-Type", asset.mime);
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    c.header("ETag", `"${asset.hash}"`);
    c.header("X-Content-Type-Options", "nosniff");
    return c.body(new Uint8Array(asset.bytes));
  });

  /*
   * The colour switch in the footer. Checked by origin rather than a token:
   * all it does is set a colour preference, and a visitor with no session has
   * nowhere to keep a token.
   */
  app.post("/site/theme", async (c) => {
    const origin = c.req.header("origin");
    const referer = c.req.header("referer");
    const sameSite = origin ? origin === web.publicUrl : Boolean(referer?.startsWith(`${web.publicUrl}/`));
    const body = await c.req.parseBody();
    const next = safeNext(typeof body.next === "string" ? body.next : undefined);
    if (!sameSite) return c.redirect(next);

    const chosen = body.theme;
    if (chosen === "light" || chosen === "dark") {
      setCookie(c, THEME_COOKIE, chosen, {
        httpOnly: false,
        secure: web.publicUrl.startsWith("https://"),
        sameSite: "Lax",
        path: "/",
        maxAge: 31_536_000,
      });
    } else {
      deleteCookie(c, THEME_COOKIE, { path: "/" });
    }
    return c.redirect(next);
  });

  /*
   * Hiding the editing bar on the live site, for an editor who wants to read
   * it as visitors do. A preference about this browser, like the theme, so it
   * is checked by origin and kept in a cookie.
   */
  app.post("/site/edit-bar", async (c) => {
    const origin = c.req.header("origin");
    const referer = c.req.header("referer");
    const sameSite = origin ? origin === web.publicUrl : Boolean(referer?.startsWith(`${web.publicUrl}/`));
    const body = await c.req.parseBody();
    const next = safeNext(typeof body.next === "string" ? body.next : undefined);
    if (!sameSite) return c.redirect(next);

    if (body.bar === "hide") {
      setCookie(c, EDIT_BAR_COOKIE, "hidden", {
        httpOnly: true,
        secure: web.publicUrl.startsWith("https://"),
        sameSite: "Lax",
        path: "/",
        maxAge: 31_536_000,
      });
    } else {
      deleteCookie(c, EDIT_BAR_COOKIE, { path: "/" });
    }
    return c.redirect(next);
  });

  const kit = makeKit(deps, organisation);

  // The editor first: its addresses are under /site, which the catch-all
  // below would otherwise read as a page called "site".
  registerEditor(app, deps, kit);

  app.get("/", async (c) => kit.renderPage(c, "", null));

  app.get("/positions/:slug", async (c, next: Next) => {
    const slug = c.req.param("slug");
    // A position page exists for every position the site offers, made on
    // first sight if the position is newer than the site.
    // Neither address belongs to the dashboard, so an unknown one is the
    // site's own "nothing here" rather than the staff sign-in.
    const position = publicPosition(guildId, slug);
    if (!position) return kit.notFound(c);
    // Built from the dashboard's Positions page, not the site editor: the
    // words from there, and the pay, hiring and the apply button live.
    return kit.renderPage(c, `positions/${slug}`, next, {
      blocks: positionBlocks(position, profiles.getProfile(guildId, profileKey(position))),
      // Website editors change it in the site editor; Configuration, on the dashboard.
      editBar: (inSiteEditor: boolean) => (
        <div class="ed-bar">
          <div class="ed-wrap">
            <span class="ed-dot" aria-hidden="true" />
            <span>This page is built from its position's words and photo.</span>
            <span class="ed-spacer" />
            <a
              class="ed-btn primary"
              href={inSiteEditor ? `/site/positions#position-${position.slug}` : `/settings/positions#website-${position.slug}`}
            >
              {inSiteEditor ? "Edit this page" : "Edit on the dashboard"}
            </a>
          </div>
        </div>
      ),
    });
  });

  registerAccount(app, deps, kit);
  registerApply(app, deps, kit);
  registerActions(app, deps);
  registerPortal(app, deps, kit);
  registerShop(app, deps, kit);
  registerVenue(app, deps, kit);
  registerMail(app, deps, kit);
  registerRegistrations(app, deps);
  registerNews(app, deps, kit);
  registerPayLinks(app, deps, kit);
  registerTimes(app, deps);

  app.get("/:slug", async (c, next: Next) => kit.renderPage(c, c.req.param("slug"), next));

  return kit;
}

/** The pieces other public routes — the editor, applying — build their pages from. */
export interface SiteKit {
  frame: (c: Context, frame: Frame, body: unknown) => Promise<Response>;
  renderPage: (
    c: Context,
    slug: string,
    next: Next | null,
    built?: { blocks: Block[]; editBar: (inSiteEditor: boolean) => unknown },
  ) => Promise<Response>;
  /** The site's own "nothing here", with a 404. */
  notFound: (c: Context) => Promise<Response>;
  assetsFor: (blocks: Block[]) => Map<number, site.SiteAssetRow>;
}

function makeKit(deps: SiteDeps, organisation: () => string): SiteKit {
  const guildId = deps.web.guildId;

  const assetsFor = (blocks: Block[]) => {
    const map = new Map<number, site.SiteAssetRow>();
    for (const id of imagesIn(blocks)) {
      const asset = site.getSiteAsset(id);
      if (asset) map.set(id, asset);
    }
    return map;
  };

  const frame = async (c: Context, f: Frame, body: unknown) => {
    // Any page may be the first one visited, and the menu is made of pages.
    ensureSite(guildId);
    const home = site.getSitePage(guildId, "");
    const visitor = f.user === undefined ? readVisitor(c, deps.web) : null;
    const user = f.user !== undefined ? f.user : visitor ? siteUser(visitor) : null;
    const staff = f.staff ?? (await showsDashboard(deps, c, visitor));
    return deps.page(
      c,
      SiteLayout({
        title: f.title,
        organisation: organisation(),
        description: home?.summary ?? "",
        path: f.path,
        // Only what visitors can open: a page ticked for the menu joins it once
        // it's published, rather than sitting there leading to "not found".
        nav: site.getSitePages(guildId).filter((page) => page.published !== null),
        cssVersion: SITE_CSS_VERSION,
        theme: deps.themeFrom(c),
        user,
        staff,
        signInAvailable: deps.gtawEnabled,
        season: store.getConfig(guildId).siteSeason,
        discordInvite: store.getConfig(guildId).discordInviteUrl,
        facebrowser: store.getConfig(guildId).facebrowserUrl,
        hotline: store.getConfig(guildId).hotline,
        flash: deps.takeFlash(c),
        editBar: f.editBar,
        script: f.script,
        styles: f.styles,
        noindex: f.noindex,
        children: body as never,
      }),
    );
  };

  const notFound = (c: Context): Promise<Response> => {
    c.status(404);
    return frame(
      c,
      { title: "Nothing here", path: "/", noindex: true },
      <section class="wrap page-head">
        <h1>Nothing here</h1>
        <p class="muted">
          That page doesn't exist, or has moved. <a href="/">Back to the front page</a>.
        </p>
      </section>,
    );
  };

  const renderPage = async (
    c: Context,
    slug: string,
    next: Next | null,
    built?: { blocks: Block[]; editBar: (inSiteEditor: boolean) => unknown },
  ): Promise<Response> => {
    ensureSite(guildId);
    const found = site.getSitePage(guildId, slug);
    const viewer = found ? await deps.staffViewer(c) : null;
    const editor = viewer?.mayEditSite() ?? false;

    // A page nobody has published yet is the editor's business alone.
    if (!built && found && found.published === null && editor) return c.redirect(editUrl(found));

    if (!found || (found.published === null && !built)) {
      if (next) {
        await next();
        return c.res;
      }
      return notFound(c);
    }

    const visitor = readVisitor(c, deps.web);
    const blocks = built?.blocks ?? readBlocks(found.published);
    const ctx: RenderContext = {
      guildId,
      page: found,
      editing: false,
      assets: assetsFor(blocks),
      signedIn: Boolean(visitor),
      visitor: visitor
        ? {
            csrf: visitor.session.csrfToken,
            linkedUserId: visitor.link?.userId ?? null,
            gtawId: visitor.session.gtawId,
            character: visitor.character ? { id: visitor.character.id, name: characterName(visitor.character) } : null,
          }
        : null,
      organisation: organisation(),
    };
    const filter = c.req.query("track") ?? null;

    return frame(
      c,
      {
        title: found.title,
        path: slug ? `/${slug}` : "/",
        // A built page is changed where its words are kept, by whoever can change those.
        editBar: built
          ? editor || viewer?.can("config")
            ? built.editBar(editor)
            : null
          : editor
            ? EditBar({ page: found, hidden: getCookie(c, EDIT_BAR_COOKIE) === "hidden", path: slug ? `/${slug}` : "/" })
            : null,
        styles: editor || viewer?.can("config") ? EDITOR_CSS : null,
      },
      <>
        {blocks.map((block) => (
          <RenderBlock ctx={ctx} block={block} filter={filter} />
        ))}
      </>,
    );
  };

  return { frame, renderPage, notFound, assetsFor };
}

/**
 * A position's own page: what the dashboard says about it, then the facts and
 * the way to apply. Sections with nothing written are left out.
 */
function positionBlocks(position: PublicPosition, profile: profiles.PositionProfile | null): Block[] {
  const about = profile?.about || profile?.summary || "";
  const eyebrow = "Paid position";
  return readBlocks([
    // With a photo, the words sit beside it; without, they open the page.
    profile?.photoId
      ? { id: "intro", type: "split", eyebrow, heading: position.name, body: about, image: profile.photoId, side: "right" }
      : { id: "intro", type: "intro", eyebrow, heading: position.name, body: about },
    ...(profile?.duties ? [{ id: "duties", type: "text", heading: "What you'll do", body: profile.duties }] : []),
    ...(profile?.requirements ? [{ id: "requirements", type: "text", heading: "Requirements", body: profile.requirements }] : []),
    {
      id: "apply",
      type: "position",
      heading: "Interested?",
      body: "Sign in with GTA:World and choose which of your characters is applying.",
    },
  ]);
}
