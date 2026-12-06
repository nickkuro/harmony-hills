import { getDatabase } from "./schema.js";
import { readFrame, type PhotoFrame } from "../photoFrame.js";

/**
 * News articles for the public website.
 *
 * Written on the dashboard and shown on the site's News page, each at its own
 * address. A draft has no publish date; only published ones are public.
 */

export interface NewsArticle {
  id: number;
  guildId: string;
  /** The address part: /news/<slug>. */
  slug: string;
  title: string;
  /** A line or two, for the list and the top of the article. */
  summary: string;
  /** Markdown. */
  body: string;
  /** A photo from the website's image library. */
  imageId: number | null;
  /** How the photo sits where it's cropped to fit. */
  imageFrame: PhotoFrame | null;
  /** Whose name it goes out under. */
  byline: string;
  authorId: string;
  /** The post sharing it made on the charity's Facebrowser page, if it's been shared. */
  facebrowserPostId: string | null;
  facebrowserPostedAt: number | null;
  publishedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

interface NewsDbRow {
  id: number;
  guild_id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  image_id: number | null;
  image_frame: string | null;
  facebrowser_post_id: string | null;
  facebrowser_posted_at: number | null;
  byline: string;
  author_id: string;
  published_at: number | null;
  created_at: number;
  updated_at: number;
}

function readStoredFrame(json: string | null): PhotoFrame | null {
  if (!json) return null;
  try {
    return readFrame(JSON.parse(json));
  } catch {
    return null;
  }
}

function toArticle(row: NewsDbRow): NewsArticle {
  return {
    id: row.id,
    guildId: row.guild_id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    body: row.body,
    imageId: row.image_id,
    imageFrame: row.image_id === null ? null : readStoredFrame(row.image_frame),
    byline: row.byline,
    authorId: row.author_id,
    facebrowserPostId: row.facebrowser_post_id,
    facebrowserPostedAt: row.facebrowser_posted_at,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface ArticleFields {
  slug: string;
  title: string;
  summary: string;
  body: string;
  imageId: number | null;
  imageFrame: PhotoFrame | null;
  byline: string;
}

export function createArticle(input: ArticleFields & { guildId: string; authorId: string }): NewsArticle {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO news_articles (guild_id, slug, title, summary, body, image_id, image_frame, byline, author_id, created_at, updated_at)
       VALUES (@guildId, @slug, @title, @summary, @body, @imageId, @imageFrame, @byline, @authorId, @now, @now)`,
    )
    .run({ ...input, imageFrame: input.imageFrame ? JSON.stringify(input.imageFrame) : null, now });
  return getArticle(Number(result.lastInsertRowid))!;
}

export function updateArticle(id: number, fields: ArticleFields): NewsArticle | null {
  getDatabase()
    .prepare(
      `UPDATE news_articles SET slug = @slug, title = @title, summary = @summary, body = @body,
         image_id = @imageId, image_frame = @imageFrame, byline = @byline, updated_at = @now WHERE id = @id`,
    )
    .run({ ...fields, imageFrame: fields.imageFrame ? JSON.stringify(fields.imageFrame) : null, id, now: Date.now() });
  return getArticle(id);
}

/** The Facebrowser post an article was shared as, or none once that's gone. */
export function setFacebrowserPost(id: number, postId: string | null): NewsArticle | null {
  getDatabase()
    .prepare("UPDATE news_articles SET facebrowser_post_id = ?, facebrowser_posted_at = ? WHERE id = ?")
    .run(postId, postId ? Date.now() : null, id);
  return getArticle(id);
}

export function setPublished(id: number, publishedAt: number | null): NewsArticle | null {
  getDatabase()
    .prepare("UPDATE news_articles SET published_at = ?, updated_at = ? WHERE id = ?")
    .run(publishedAt, Date.now(), id);
  return getArticle(id);
}

export function deleteArticle(id: number): void {
  getDatabase().prepare("DELETE FROM news_articles WHERE id = ?").run(id);
}

export function getArticle(id: number): NewsArticle | null {
  const row = getDatabase().prepare("SELECT * FROM news_articles WHERE id = ?").get(id) as NewsDbRow | undefined;
  return row ? toArticle(row) : null;
}

export function getArticleBySlug(guildId: string, slug: string): NewsArticle | null {
  const row = getDatabase()
    .prepare("SELECT * FROM news_articles WHERE guild_id = ? AND slug = ?")
    .get(guildId, slug) as NewsDbRow | undefined;
  return row ? toArticle(row) : null;
}

/** Every article, drafts first and then newest published, for the dashboard. */
export function listArticles(guildId: string): NewsArticle[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM news_articles WHERE guild_id = ?
          ORDER BY published_at IS NOT NULL, COALESCE(published_at, updated_at) DESC, id DESC`,
      )
      .all(guildId) as NewsDbRow[]
  ).map(toArticle);
}

/** Published ones, newest first. `limit` 0 for all. */
export function listPublished(guildId: string, limit = 0): NewsArticle[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM news_articles WHERE guild_id = ? AND published_at IS NOT NULL
          ORDER BY published_at DESC, id DESC ${limit > 0 ? "LIMIT ?" : ""}`,
      )
      .all(...(limit > 0 ? [guildId, limit] : [guildId])) as NewsDbRow[]
  ).map(toArticle);
}

/** Articles that show a photo, so it can't be deleted from under them. */
export function articlesUsingImage(guildId: string, imageId: number): NewsArticle[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM news_articles WHERE guild_id = ? AND image_id = ?")
      .all(guildId, imageId) as NewsDbRow[]
  ).map(toArticle);
}
