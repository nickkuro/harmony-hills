import * as news from "../db/newsStore.js";
import { createHash } from "node:crypto";
import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as site from "../db/siteStore.js";
import { positionsUsingPhoto } from "../db/positionProfileStore.js";
import { partnersUsingPhoto } from "../db/partnerStore.js";
import { logAction } from "../audit.js";
import { mayEditSite } from "../permissions.js";
import { imagesIn, readBlocks, blankBlock, type Block } from "../public/blocks.js";
import { FIXED_SLUGS } from "../public/seed.js";
import { MAX_IMAGE_BYTES, sniffImage } from "../public/images.js";
import { deleteFromZipline, isZiplineConfigured, rawZiplineUrl, uploadToZipline } from "../zipline.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Changing the public website.
 *
 * Every change to a page goes through `writeDraft` or `publish` here, so the
 * version check, the image check and the audit entry can't be skipped by any
 * way into the editor. The rank check is here too, not only on the page:
 * a hand-built request from somebody without the Website permission gets the
 * same answer the missing button would have given.
 */

const NOT_ALLOWED =
  "Editing the website is for the Owner, the Co-Owner, anybody with Config, and anybody given the Website permission.";

const STALE =
  "Somebody else has changed this page since you opened it. Reload to see their changes, then make yours again.";

async function allowed(client: Client, guildId: string, actorId: string): Promise<boolean> {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const member = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  return member ? mayEditSite(member, store.getConfig(guildId)) : false;
}

/** What an editor is working on: the draft if there is one, else what's live. */
export function workingBlocks(page: site.SitePageRow): Block[] {
  return readBlocks(page.draft ?? page.published ?? "[]");
}

/** Every image a page points at, draft and live alike. */
function imagesOnPage(page: site.SitePageRow): number[] {
  return [...imagesIn(readBlocks(page.draft ?? "[]")), ...imagesIn(readBlocks(page.published ?? "[]"))];
}

function missingImages(guildId: string, blocks: Block[]): number[] {
  return imagesIn(blocks).filter((id) => {
    const asset = site.getSiteAsset(id);
    return !asset || asset.guildId !== guildId;
  });
}

/**
 * Saves blocks as the page's draft.
 *
 * `baseVersion` is the version the editor was looking at. If the page has
 * moved on since, nothing is written: the editor is told to reload rather
 * than silently undoing somebody else's afternoon.
 */
export async function writeDraft(
  client: Client,
  actorId: string,
  guildId: string,
  pageId: number,
  baseVersion: number,
  blocks: Block[],
): Promise<OpResult<site.SitePageRow>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);

  const page = site.getSitePageById(pageId);
  if (!page || page.guildId !== guildId) return fail("That page has gone.");
  if (page.version !== baseVersion) return fail(STALE);

  const missing = missingImages(guildId, blocks);
  if (missing.length > 0) return fail("One of those photos has been deleted. Choose another.");

  const updated = site.updateSitePage(page.id, baseVersion, {
    draft: JSON.stringify(blocks),
    draftBy: actorId,
    draftAt: Date.now(),
  });
  return updated ? ok(updated) : fail(STALE);
}

/** Makes the draft live, and keeps it as a revision. */
export async function publish(
  client: Client,
  actorId: string,
  guildId: string,
  pageId: number,
  baseVersion: number,
  note: string | null,
): Promise<OpResult<site.SitePageRow>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);

  const page = site.getSitePageById(pageId);
  if (!page || page.guildId !== guildId) return fail("That page has gone.");
  if (page.version !== baseVersion) return fail(STALE);
  if (page.draft === null) return fail("There's nothing unpublished on this page.");

  const blocks = JSON.stringify(readBlocks(page.draft));
  const updated = site.updateSitePage(page.id, baseVersion, {
    published: blocks,
    draft: null,
    draftBy: null,
    draftAt: null,
    publishedBy: actorId,
    publishedAt: Date.now(),
  });
  if (!updated) return fail(STALE);

  const trimmed = note?.trim().slice(0, 200) || null;
  site.addSiteRevision({ pageId: page.id, blocks, author: actorId, note: trimmed });

  logAction(client, {
    guildId,
    actorId,
    action: "site.publish",
    summary: `Published the "${page.title}" page of the website`,
    level: "important",
    target: page.slug ? `/${page.slug}` : "/",
    details: trimmed ? [{ name: "Note", value: trimmed }] : [],
  });

  return ok(updated, [`**${page.title}** is live.`]);
}

/** Throws the draft away; the live page is untouched. */
export async function discard(
  client: Client,
  actorId: string,
  guildId: string,
  pageId: number,
  baseVersion: number,
): Promise<OpResult<site.SitePageRow>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);

  const page = site.getSitePageById(pageId);
  if (!page || page.guildId !== guildId) return fail("That page has gone.");
  if (page.version !== baseVersion) return fail(STALE);
  if (page.draft === null) return fail("There's no draft to throw away.");
  if (page.published === null) {
    return fail("This page has never been published, so its draft is all there is. Delete the page instead.");
  }

  const updated = site.updateSitePage(page.id, baseVersion, { draft: null, draftBy: null, draftAt: null });
  return updated ? ok(updated, ["Draft thrown away. The page is as it was when last published."]) : fail(STALE);
}

/** Brings an old revision back, as a draft to look over and publish. */
export async function restore(
  client: Client,
  actorId: string,
  guildId: string,
  revisionId: number,
): Promise<OpResult<site.SitePageRow>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);

  const revision = site.getSiteRevision(revisionId);
  const page = revision ? site.getSitePageById(revision.pageId) : null;
  if (!revision || !page || page.guildId !== guildId) return fail("That revision has gone.");

  // Images deleted since are dropped rather than refusing the whole restore.
  const blocks = readBlocks(revision.blocks);
  const updated = site.updateSitePage(page.id, page.version, {
    draft: JSON.stringify(blocks),
    draftBy: actorId,
    draftAt: Date.now(),
  });
  if (!updated) return fail(STALE);

  logAction(client, {
    guildId,
    actorId,
    action: "site.restore",
    summary: `Brought back an earlier version of the "${page.title}" page as a draft`,
    level: "minor",
    target: page.slug ? `/${page.slug}` : "/",
  });

  return ok(updated, ["That version is back as a draft. Look it over, then publish it."]);
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

/**
 * Addresses a new page can't take: every path the dashboard or the site's
 * own machinery answers on. Kept by hand, and checked on creation, so a page
 * can never shadow the dashboard or be shadowed by it.
 */
const RESERVED = new Set([
  "dashboard", "account", "activity", "applications", "archive", "assets", "auth", "connect",
  "discipline", "docs", "employment", "fleeca", "healthz", "incidents", "link", "logs",
  "personnel", "policies", "roster", "settings", "theme", "time", "treasury", "shifts", "meetings",
  "events", "recordings", "site", "site-assets", "characters", "apply", "my-applications", "edit",
  "favicon.ico", "robots.txt", "changelog", "portal", "orders", "articles", "news", "blacklist",
  "shop", "shop-orders", "venue", "venue-requests",
  "access", "agencies", "link-discord", "mail", "open", "pay", "payment-links", "records-desk",
  "register", "registrations", "search", "social",
]);

export function slugProblem(slug: string): string | null {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 40) {
    return "An address is 2 to 40 lower-case letters, numbers and dashes, like `our-partners`.";
  }
  if (RESERVED.has(slug) || FIXED_SLUGS.has(slug)) return `\`/${slug}\` is already in use by the site.`;
  return null;
}

export async function createPage(
  client: Client,
  actorId: string,
  guildId: string,
  input: { slug: string; title: string },
): Promise<OpResult<site.SitePageRow>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);

  const slug = input.slug.trim().toLowerCase();
  const title = input.title.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!title) return fail("Give the page a title.");
  const problem = slugProblem(slug);
  if (problem) return fail(problem);
  if (site.getSitePage(guildId, slug)) return fail(`There's already a page at \`/${slug}\`.`);

  const created = site.createSitePage({ guildId, slug, title, published: null });
  const intro = { ...blankBlock("intro"), heading: title };
  const withDraft = site.updateSitePage(created.id, created.version, {
    draft: JSON.stringify([intro, blankBlock("text")]),
    draftBy: actorId,
    draftAt: Date.now(),
  })!;

  logAction(client, {
    guildId,
    actorId,
    action: "site.page.create",
    summary: `Started a new website page, "${title}"`,
    level: "minor",
    target: `/${slug}`,
  });

  return ok(withDraft, [`**${title}** started at \`/${slug}\`. Nobody can see it until it's published.`]);
}

/** Title, summary, address and whether it's in the navigation. Applied at once. */
export async function updateSettings(
  client: Client,
  actorId: string,
  guildId: string,
  pageId: number,
  baseVersion: number,
  input: { title: string; summary: string; slug: string | null; inNav: boolean; navOrder: number },
): Promise<OpResult<site.SitePageRow>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);

  const page = site.getSitePageById(pageId);
  if (!page || page.guildId !== guildId) return fail("That page has gone.");
  if (page.version !== baseVersion) return fail(STALE);

  const title = input.title.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!title) return fail("Give the page a title.");

  let slug = page.slug;
  const fixed = FIXED_SLUGS.has(page.slug) || page.slug.startsWith("positions/");
  if (input.slug !== null && input.slug.trim() !== page.slug) {
    if (fixed) return fail("This page's address is part of the site and can't be changed.");
    slug = input.slug.trim().toLowerCase();
    const problem = slugProblem(slug);
    if (problem) return fail(problem);
    if (site.getSitePage(guildId, slug)) return fail(`There's already a page at \`/${slug}\`.`);
  }

  const updated = site.updateSitePage(page.id, baseVersion, {
    title,
    summary: input.summary.trim().replace(/\s+/g, " ").slice(0, 300),
    slug,
    // The home page is the logo; it never sits in the navigation.
    inNav: page.slug === "" ? 0 : input.inNav ? 1 : 0,
    navOrder: Math.max(0, Math.min(99, Math.round(input.navOrder) || 0)),
  });
  if (!updated) return fail(STALE);

  logAction(client, {
    guildId,
    actorId,
    action: "site.page.settings",
    summary: `Changed the settings of the "${title}" page`,
    level: "minor",
    target: slug ? `/${slug}` : "/",
  });

  return ok(updated, ["Page settings saved."]);
}

export async function deletePage(
  client: Client,
  actorId: string,
  guildId: string,
  pageId: number,
): Promise<OpResult<null>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);

  const page = site.getSitePageById(pageId);
  if (!page || page.guildId !== guildId) return fail("That page has gone.");
  if (FIXED_SLUGS.has(page.slug) || page.slug.startsWith("positions/")) {
    return fail("This page is part of the site and can't be deleted. Hide its sections instead.");
  }

  site.deleteSitePage(page.id);
  logAction(client, {
    guildId,
    actorId,
    action: "site.page.delete",
    summary: `Deleted the website page "${page.title}"`,
    level: "important",
    danger: true,
    target: `/${page.slug}`,
  });
  return ok(null, [`**${page.title}** deleted.`]);
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

export async function uploadImage(
  client: Client,
  actorId: string,
  guildId: string,
  input: { bytes: Buffer; name: string; alt: string },
): Promise<OpResult<site.SiteAssetRow>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);

  if (input.bytes.length === 0) return fail("That file was empty.");
  if (input.bytes.length > MAX_IMAGE_BYTES) return fail("That photo is over 10 MB. Save it smaller and try again.");

  const info = sniffImage(input.bytes);
  if (!info) return fail("That isn't a PNG, JPEG or WebP image.");

  const hash = createHash("sha256").update(input.bytes).digest("hex");
  const already = site.getSiteAssetByHash(guildId, hash);
  if (already) return ok(already, ["That photo was already in the library, so the one there is used."]);

  const asset = site.createSiteAsset({
    guildId,
    hash,
    mime: info.mime,
    bytes: input.bytes,
    width: info.width,
    height: info.height,
    alt: input.alt.trim().slice(0, 200),
    name: input.name.trim().slice(0, 120),
    uploadedBy: actorId,
  });

  // Kept here first, then sent on to the CDN where that's switched on. A CDN
  // that can't be reached leaves the photo here, working, rather than lost.
  const notes = ["Photo uploaded."];
  if (cdnWanted(guildId)) {
    notes.push(
      (await pushToCdn(asset.id))
        ? "It's on the CDN."
        : "The CDN couldn't be reached, so it's kept on the site for now. **Move them to the CDN** on the Photos page tries again.",
    );
  }

  logAction(client, {
    guildId,
    actorId,
    action: "site.image.upload",
    summary: `Uploaded a photo to the website, "${asset.name || `#${asset.id}`}"`,
    level: "minor",
  });

  return ok(site.getSiteAsset(asset.id)!, notes);
}

/** Whether new photos should go to the CDN: switched on, and Zipline set up. */
export function cdnWanted(guildId: string): boolean {
  return store.getConfig(guildId).siteImagesCdn === 1 && isZiplineConfigured();
}

const KEEP_AS: Record<string, "png" | "jpg" | "webp"> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/**
 * Sends one photo kept here to the CDN, and keeps only its address. The
 * address saved is the file itself (`/raw/`), not Zipline's viewer page
 * (`/u/`), since it goes straight into an `<img>`.
 */
async function pushToCdn(assetId: number): Promise<boolean> {
  const held = site.getSiteAssetBytes(assetId);
  if (!held || held.url || held.bytes.length === 0) return Boolean(held?.url);
  const keepAs = KEEP_AS[held.mime] ?? "png";
  const extension = keepAs === "jpg" ? "jpg" : keepAs;
  const base = held.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9 _-]+/g, "").trim() || `photo-${assetId}`;
  const uploaded = await uploadToZipline(held.bytes, `${base}.${extension}`, held.mime, keepAs);
  if (!uploaded) return false;
  site.moveSiteAssetToCdn(assetId, rawZiplineUrl(uploaded.url), uploaded.id, held.bytes.length);
  return true;
}

/** Sends every photo still kept here to the CDN. */
export async function moveImagesToCdn(
  client: Client,
  actorId: string,
  guildId: string,
): Promise<OpResult<null>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);
  if (!cdnWanted(guildId)) {
    return fail(
      isZiplineConfigured()
        ? "Switch on **Store website photos on the CDN** in Settings → The public website first."
        : "Zipline isn't set up: ZIPLINE_URL and ZIPLINE_TOKEN are needed.",
    );
  }

  const ids = site.getLocalSiteAssetIds(guildId);
  if (ids.length === 0) return ok(null, ["Every photo is already on the CDN."]);

  let moved = 0;
  for (const id of ids) if (await pushToCdn(id)) moved += 1;

  logAction(client, {
    guildId,
    actorId,
    action: "site.image.cdn",
    summary: `Moved ${moved} of ${ids.length} website photo${ids.length === 1 ? "" : "s"} to the CDN`,
    level: "minor",
  });

  return moved === ids.length
    ? ok(null, [`Moved ${moved} photo${moved === 1 ? "" : "s"} to the CDN.`])
    : moved === 0
      ? fail("The CDN couldn't be reached, so nothing was moved. The photos are still here and working.")
      : ok(null, [`Moved ${moved} of ${ids.length}. The rest are still here and working; try again in a moment.`]);
}

export async function setImageAlt(
  client: Client,
  actorId: string,
  guildId: string,
  assetId: number,
  alt: string,
): Promise<OpResult<null>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);
  const asset = site.getSiteAsset(assetId);
  if (!asset || asset.guildId !== guildId) return fail("That photo has gone.");
  site.updateSiteAssetAlt(assetId, alt.trim().slice(0, 200));
  return ok(null, ["Description saved."]);
}

/** Pages an image is used on, draft or live. */
export function pagesUsing(guildId: string, assetId: number): site.SitePageRow[] {
  return site.getSitePages(guildId).filter((page) => imagesOnPage(page).includes(assetId));
}

export async function deleteImage(
  client: Client,
  actorId: string,
  guildId: string,
  assetId: number,
): Promise<OpResult<null>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);
  const asset = site.getSiteAsset(assetId);
  if (!asset || asset.guildId !== guildId) return fail("That photo has gone.");

  const using = [
    ...pagesUsing(guildId, assetId).map((page) => page.title),
    ...news.articlesUsingImage(guildId, assetId).map((article) => `the news article "${article.title}"`),
    ...positionsUsingPhoto(guildId, assetId).map((position) => `${position}'s position page`),
    ...partnersUsingPhoto(guildId, assetId).map((name) => `${name}'s order portal`),
  ];
  if (using.length > 0) {
    return fail(`That photo is still used on ${using.map((title) => `**${title}**`).join(", ")}. Take it off there first.`);
  }

  site.deleteSiteAsset(assetId);
  // Off the CDN too, where Zipline told us its id. Best effort: a file left
  // there costs a little space, not a broken page.
  if (asset.cdnId) void deleteFromZipline(asset.cdnId);
  logAction(client, {
    guildId,
    actorId,
    action: "site.image.delete",
    summary: `Deleted a photo from the website, "${asset.name || `#${asset.id}`}"`,
    level: "minor",
  });
  return ok(null, ["Photo deleted."]);
}
