import { getDatabase } from "./schema.js";

/**
 * The public website's pages, their history and their images.
 *
 * Kept apart from `store.ts` because nothing else touches these tables, and a
 * reader looking for how the website is stored should find all of it in one
 * short file rather than scattered through four thousand lines of the bot's.
 *
 * Blocks go in and come out as JSON strings. What a block may contain is the
 * editor's business (`src/public/blocks.ts`); this only keeps them.
 */

export interface SitePageRow {
  id: number;
  guildId: string;
  /** Empty for the home page; otherwise the path without its slash. */
  slug: string;
  title: string;
  /** One or two sentences, used where a page is listed rather than shown. */
  summary: string;
  inNav: number;
  navOrder: number;
  /** JSON blocks visitors see, or null for a page never published. */
  published: string | null;
  /** JSON blocks being worked on, or null when there is nothing unpublished. */
  draft: string | null;
  version: number;
  draftBy: string | null;
  draftAt: number | null;
  publishedBy: string | null;
  publishedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

interface SitePageDbRow {
  id: number;
  guild_id: string;
  slug: string;
  title: string;
  summary: string;
  in_nav: number;
  nav_order: number;
  published: string | null;
  draft: string | null;
  version: number;
  draft_by: string | null;
  draft_at: number | null;
  published_by: string | null;
  published_at: number | null;
  created_at: number;
  updated_at: number;
}

function toPage(row: SitePageDbRow): SitePageRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    inNav: row.in_nav,
    navOrder: row.nav_order,
    published: row.published,
    draft: row.draft,
    version: row.version,
    draftBy: row.draft_by,
    draftAt: row.draft_at,
    publishedBy: row.published_by,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getSitePage(guildId: string, slug: string): SitePageRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM site_pages WHERE guild_id = ? AND slug = ?")
    .get(guildId, slug) as SitePageDbRow | undefined;
  return row ? toPage(row) : null;
}

export function getSitePageById(id: number): SitePageRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM site_pages WHERE id = ?")
    .get(id) as SitePageDbRow | undefined;
  return row ? toPage(row) : null;
}

/** Every page, in navigation order and then by title. */
export function getSitePages(guildId: string): SitePageRow[] {
  const rows = getDatabase()
    .prepare(
      "SELECT * FROM site_pages WHERE guild_id = ? ORDER BY in_nav DESC, nav_order ASC, title ASC",
    )
    .all(guildId) as SitePageDbRow[];
  return rows.map(toPage);
}

export function countSitePages(guildId: string): number {
  const row = getDatabase()
    .prepare("SELECT COUNT(*) AS n FROM site_pages WHERE guild_id = ?")
    .get(guildId) as { n: number };
  return row.n;
}

export function createSitePage(input: {
  guildId: string;
  slug: string;
  title: string;
  summary?: string;
  inNav?: boolean;
  navOrder?: number;
  published: string | null;
  publishedBy?: string | null;
}): SitePageRow {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO site_pages
         (guild_id, slug, title, summary, in_nav, nav_order, published,
          published_by, published_at, created_at, updated_at)
       VALUES (@guildId, @slug, @title, @summary, @inNav, @navOrder, @published,
               @publishedBy, @publishedAt, @now, @now)`,
    )
    .run({
      guildId: input.guildId,
      slug: input.slug,
      title: input.title,
      summary: input.summary ?? "",
      inNav: input.inNav ? 1 : 0,
      navOrder: input.navOrder ?? 0,
      published: input.published,
      publishedBy: input.publishedBy ?? null,
      publishedAt: input.published ? now : null,
      now,
    });
  return getSitePageById(Number(result.lastInsertRowid))!;
}

/**
 * Writes a page, but only if nobody else has since.
 *
 * `expectedVersion` is the version the change was built on. If the row has
 * moved on, nothing is written and null comes back, which is how two people
 * editing one page find out rather than one of them quietly losing an
 * afternoon's work.
 */
export function updateSitePage(
  id: number,
  expectedVersion: number,
  patch: Partial<
    Pick<
      SitePageRow,
      | "slug"
      | "title"
      | "summary"
      | "inNav"
      | "navOrder"
      | "published"
      | "draft"
      | "draftBy"
      | "draftAt"
      | "publishedBy"
      | "publishedAt"
    >
  >,
): SitePageRow | null {
  const columns: Record<string, string> = {
    slug: "slug",
    title: "title",
    summary: "summary",
    inNav: "in_nav",
    navOrder: "nav_order",
    published: "published",
    draft: "draft",
    draftBy: "draft_by",
    draftAt: "draft_at",
    publishedBy: "published_by",
    publishedAt: "published_at",
  };

  const sets = ["version = version + 1", "updated_at = @now"];
  const params: Record<string, unknown> = { id, expectedVersion, now: Date.now() };
  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column) continue;
    sets.push(`${column} = @${key}`);
    params[key] = value;
  }

  const result = getDatabase()
    .prepare(
      `UPDATE site_pages SET ${sets.join(", ")} WHERE id = @id AND version = @expectedVersion`,
    )
    .run(params);

  return result.changes === 0 ? null : getSitePageById(id);
}

export function deleteSitePage(id: number): void {
  getDatabase().prepare("DELETE FROM site_pages WHERE id = ?").run(id);
}

// ---------------------------------------------------------------------------
// Revisions
// ---------------------------------------------------------------------------

export interface SiteRevisionRow {
  id: number;
  pageId: number;
  blocks: string;
  author: string;
  note: string | null;
  createdAt: number;
}

export function addSiteRevision(input: {
  pageId: number;
  blocks: string;
  author: string;
  note: string | null;
}): void {
  getDatabase()
    .prepare(
      `INSERT INTO site_revisions (page_id, blocks, author, note, created_at)
       VALUES (@pageId, @blocks, @author, @note, @now)`,
    )
    .run({ ...input, now: Date.now() });
}

export function getSiteRevisions(pageId: number, limit = 50): SiteRevisionRow[] {
  const rows = getDatabase()
    .prepare(
      "SELECT * FROM site_revisions WHERE page_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
    )
    .all(pageId, limit) as {
    id: number;
    page_id: number;
    blocks: string;
    author: string;
    note: string | null;
    created_at: number;
  }[];
  return rows.map((row) => ({
    id: row.id,
    pageId: row.page_id,
    blocks: row.blocks,
    author: row.author,
    note: row.note,
    createdAt: row.created_at,
  }));
}

export function getSiteRevision(id: number): SiteRevisionRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM site_revisions WHERE id = ?")
    .get(id) as
    | {
        id: number;
        page_id: number;
        blocks: string;
        author: string;
        note: string | null;
        created_at: number;
      }
    | undefined;
  return row
    ? {
        id: row.id,
        pageId: row.page_id,
        blocks: row.blocks,
        author: row.author,
        note: row.note,
        createdAt: row.created_at,
      }
    : null;
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

export interface SiteAssetRow {
  id: number;
  guildId: string;
  hash: string;
  mime: string;
  width: number | null;
  height: number | null;
  alt: string;
  name: string;
  size: number;
  uploadedBy: string;
  createdAt: number;
  /** Where it lives on the CDN, for one kept there rather than here. */
  url: string | null;
  /** Zipline's id for it, for deleting it there. */
  cdnId: string | null;
}

/** The address a page shows a photo from: the CDN's, or this site's own. */
export function assetSrc(asset: SiteAssetRow): string {
  return asset.url ?? `/site-assets/${asset.id}`;
}

interface SiteAssetDbRow {
  id: number;
  guild_id: string;
  hash: string;
  mime: string;
  width: number | null;
  height: number | null;
  alt: string;
  name: string;
  size: number;
  uploaded_by: string;
  created_at: number;
  url: string | null;
  cdn_id: string | null;
}

function toAsset(row: SiteAssetDbRow): SiteAssetRow {
  return {
    id: row.id,
    guildId: row.guild_id,
    hash: row.hash,
    mime: row.mime,
    width: row.width,
    height: row.height,
    alt: row.alt,
    name: row.name,
    size: row.size,
    uploadedBy: row.uploaded_by,
    createdAt: row.created_at,
    url: row.url,
    cdnId: row.cdn_id,
  };
}

// Everything but the bytes, which only the one route that serves them reads.
const ASSET_COLUMNS =
  "id, guild_id, hash, mime, width, height, alt, name, COALESCE(byte_size, length(bytes)) AS size, uploaded_by, created_at, url, cdn_id";

export function getSiteAsset(id: number): SiteAssetRow | null {
  const row = getDatabase()
    .prepare(`SELECT ${ASSET_COLUMNS} FROM site_assets WHERE id = ?`)
    .get(id) as SiteAssetDbRow | undefined;
  return row ? toAsset(row) : null;
}

export function getSiteAssetByHash(guildId: string, hash: string): SiteAssetRow | null {
  const row = getDatabase()
    .prepare(`SELECT ${ASSET_COLUMNS} FROM site_assets WHERE guild_id = ? AND hash = ?`)
    .get(guildId, hash) as SiteAssetDbRow | undefined;
  return row ? toAsset(row) : null;
}

export function getSiteAssets(guildId: string): SiteAssetRow[] {
  const rows = getDatabase()
    .prepare(`SELECT ${ASSET_COLUMNS} FROM site_assets WHERE guild_id = ? ORDER BY created_at DESC`)
    .all(guildId) as SiteAssetDbRow[];
  return rows.map(toAsset);
}

export function getSiteAssetBytes(
  id: number,
): { mime: string; bytes: Buffer; hash: string; url: string | null; name: string } | null {
  const row = getDatabase()
    .prepare("SELECT mime, bytes, hash, url, name FROM site_assets WHERE id = ?")
    .get(id) as { mime: string; bytes: Buffer; hash: string; url: string | null; name: string } | undefined;
  return row ?? null;
}

/** Photos still kept here rather than on the CDN. */
export function getLocalSiteAssetIds(guildId: string): number[] {
  return (
    getDatabase()
      .prepare("SELECT id FROM site_assets WHERE guild_id = ? AND url IS NULL ORDER BY id")
      .all(guildId) as { id: number }[]
  ).map((row) => row.id);
}

/** A photo now on the CDN: its address is kept, and its bytes here are let go. */
export function moveSiteAssetToCdn(id: number, url: string, cdnId: string | null, size: number): void {
  getDatabase()
    .prepare("UPDATE site_assets SET url = ?, cdn_id = ?, byte_size = ?, bytes = X'' WHERE id = ?")
    .run(url, cdnId, size, id);
}

export function createSiteAsset(input: {
  guildId: string;
  hash: string;
  mime: string;
  bytes: Buffer;
  width: number | null;
  height: number | null;
  alt: string;
  name: string;
  uploadedBy: string;
}): SiteAssetRow {
  const result = getDatabase()
    .prepare(
      `INSERT INTO site_assets
         (guild_id, hash, mime, bytes, width, height, alt, name, uploaded_by, created_at)
       VALUES (@guildId, @hash, @mime, @bytes, @width, @height, @alt, @name, @uploadedBy, @now)`,
    )
    .run({ ...input, now: Date.now() });
  return getSiteAsset(Number(result.lastInsertRowid))!;
}

export function updateSiteAssetAlt(id: number, alt: string): void {
  getDatabase().prepare("UPDATE site_assets SET alt = ? WHERE id = ?").run(alt, id);
}

export function deleteSiteAsset(id: number): void {
  getDatabase().prepare("DELETE FROM site_assets WHERE id = ?").run(id);
}
