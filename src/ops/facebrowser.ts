import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as news from "../db/newsStore.js";
import * as site from "../db/siteStore.js";
import type { NewsArticle } from "../db/newsStore.js";
import { logAction } from "../audit.js";
import { sniffDocument } from "../documents.js";
import * as fb from "../facebrowser.js";
import type { FacebrowserPage, FacebrowserPost, PostMedia } from "../facebrowser.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * The charity's Facebrowser page, worked from the dashboard: choosing which
 * page it is, posting as it, editing and deleting its posts, answering
 * comments, and sharing the website's news there.
 *
 * Who may is checked on the routes: the Facebrowser permission for the page
 * itself, and writing news for sharing an article. Everything done is in the
 * audit log, since it speaks for the charity in public.
 */

/** The biggest photo, matching the website's own. */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** Long enough for any post; the Page API doesn't say its own limit. */
const MAX_CONTENT = 5000;

/** The page the dashboard posts as, or why there isn't one. */
export function currentPage(guildId: string): OpResult<{ id: number; name: string; username: string | null }> {
  if (!fb.isFacebrowserConfigured()) return fail("Facebrowser isn't set up: there's no API key.");
  const config = store.getConfig(guildId);
  if (config.facebrowserPageId === null) return fail("Choose which Facebrowser page to post as first, on the Facebrowser page.");
  return ok({ id: config.facebrowserPageId, name: config.facebrowserPageName ?? "the page", username: config.facebrowserPageUsername });
}

export async function choosePage(client: Client, actorId: string, guildId: string, pageId: number): Promise<OpResult<FacebrowserPage>> {
  const pages = await fb.listMyPages();
  if (!pages.ok) return fail(pages.error);
  const page = pages.data.find((one) => one.id === pageId);
  if (!page) return fail("The API key can't post as that page. Its owner has to be an owner or admin of it.");

  const before = store.getConfig(guildId).facebrowserPageId;
  store.updateConfig(guildId, {
    facebrowserPageId: page.id,
    facebrowserPageName: page.name,
    facebrowserPageUsername: page.username,
  });
  // Articles shared on the page before point at its posts, which can't be
  // edited or deleted as this one: they're let go, and stay on Facebrowser.
  const unlinked = before !== null && before !== page.id ? news.listArticles(guildId).filter((one) => one.facebrowserPostId) : [];
  for (const article of unlinked) news.setFacebrowserPost(article.id, null);
  logAction(client, {
    guildId,
    actorId,
    action: "facebrowser.page",
    summary: `Set the dashboard to post to Facebrowser as ${page.name}`,
    level: "important",
  });
  return ok(page, [
    `The dashboard posts as **${page.name}** on Facebrowser now.`,
    ...(unlinked.length > 0
      ? [
          `${unlinked.length === 1 ? "One article was" : `${unlinked.length} articles were`} shared on the page before. Those posts are still there, but are managed on Facebrowser now, not from here.`,
        ]
      : []),
  ]);
}

/** Photos for a post, checked by their own bytes: Facebrowser takes JPEG, PNG, GIF and WebP. */
function checkPhotos(files: { name: string; bytes: Buffer }[]): OpResult<PostMedia[]> {
  const given = files.filter((file) => file.bytes.length > 0);
  if (given.length > fb.MAX_POST_MEDIA) return fail(`A post can have ${fb.MAX_POST_MEDIA} photos at most.`);
  const media: PostMedia[] = [];
  for (const file of given) {
    const label = `\`${file.name || "That file"}\``;
    if (file.bytes.length > MAX_PHOTO_BYTES) return fail(`${label} is over 10 MB, so nothing was posted.`);
    const mime = sniffDocument(file.bytes);
    if (!mime || mime === "application/pdf") return fail(`${label} isn't a photo (JPEG, PNG, GIF or WebP), so nothing was posted.`);
    media.push({ name: file.name || `photo.${mime.split("/")[1]}`, mime, bytes: file.bytes });
  }
  return ok(media);
}

function cleanContent(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").trim();
}

/** Room for the two clocks to disagree, when telling a post just made from an older one. */
const CLOCK_SLACK_MS = 2 * 60 * 1000;

/**
 * A post made, and its id. The Page API's answer to a new post isn't
 * documented, so where it doesn't say, the newest post on the page with the
 * same words, made since we asked and not already an article's, is taken to
 * be it. A post with no words is never guessed at: any older photo would
 * match, and an article holding the wrong post's id could delete it.
 */
async function postAndFind(
  guildId: string,
  page: { id: number },
  content: string,
  media: PostMedia[],
): Promise<OpResult<FacebrowserPost | null>> {
  const asked = Date.now();
  const made = await fb.createPost(page.id, content, media);
  if (!made.ok) return fail(made.error);
  if (made.data) return ok(made.data);
  if (!content.trim()) return ok(null);
  const recent = await fb.listPosts(page.id, null);
  if (!recent.ok) return ok(null);
  const taken = new Set(news.listArticles(guildId).map((article) => article.facebrowserPostId));
  const found = recent.data.posts.find(
    (post) =>
      post.content.trim() === content.trim() &&
      !taken.has(post.id) &&
      (post.createdAt === null || post.createdAt >= asked - CLOCK_SLACK_MS),
  );
  return ok(found ?? null);
}

export async function createPagePost(
  client: Client,
  actorId: string,
  guildId: string,
  input: { content: string; photos: { name: string; bytes: Buffer }[] },
): Promise<OpResult<FacebrowserPost | null>> {
  const page = currentPage(guildId);
  if (!page.ok) return page;
  const content = cleanContent(input.content);
  if (content.length > MAX_CONTENT) return fail(`Keep it under ${MAX_CONTENT.toLocaleString("en-US")} characters.`);
  const photos = checkPhotos(input.photos);
  if (!photos.ok) return photos;
  if (!content && photos.value.length === 0) return fail("Write something, or add a photo.");

  const posted = await postAndFind(guildId, page.value, content, photos.value);
  if (!posted.ok) return posted;
  logAction(client, {
    guildId,
    actorId,
    action: "facebrowser.post",
    summary: `Posted to Facebrowser as ${page.value.name}`,
    level: "important",
    details: [
      ...(content ? [{ name: "Words", value: content.slice(0, 1000) }] : []),
      ...(photos.value.length ? [{ name: "Photos", value: String(photos.value.length) }] : []),
    ],
  });
  return ok(posted.value, [`Posted to Facebrowser as **${page.value.name}**.`]);
}

export async function editPagePost(client: Client, actorId: string, guildId: string, postId: string, raw: string): Promise<OpResult<null>> {
  const page = currentPage(guildId);
  if (!page.ok) return page;
  const content = cleanContent(raw);
  if (!content) return fail("A post can't be edited down to nothing. Delete it instead.");
  if (content.length > MAX_CONTENT) return fail(`Keep it under ${MAX_CONTENT.toLocaleString("en-US")} characters.`);
  const result = await fb.editPost(page.value.id, postId, content);
  if (!result.ok) return fail(result.error);
  logAction(client, {
    guildId,
    actorId,
    action: "facebrowser.edit",
    summary: `Edited a Facebrowser post as ${page.value.name}`,
    level: "important",
    target: `Post ${postId}`,
    details: [{ name: "Now reads", value: content.slice(0, 1000) }],
  });
  return ok(null, ["Edited on Facebrowser."]);
}

export async function deletePagePost(client: Client, actorId: string, guildId: string, postId: string): Promise<OpResult<null>> {
  const page = currentPage(guildId);
  if (!page.ok) return page;
  const result = await fb.deletePost(page.value.id, postId);
  if (!result.ok) return fail(result.error);
  // An article shared as this post isn't any more.
  for (const article of news.listArticles(guildId).filter((one) => one.facebrowserPostId === postId)) {
    news.setFacebrowserPost(article.id, null);
  }
  logAction(client, {
    guildId,
    actorId,
    action: "facebrowser.delete",
    summary: `Deleted a Facebrowser post as ${page.value.name}`,
    level: "important",
    target: `Post ${postId}`,
    danger: true,
  });
  return ok(null, ["Deleted from Facebrowser."]);
}

export async function commentOnPost(client: Client, actorId: string, guildId: string, postId: string, raw: string): Promise<OpResult<null>> {
  const page = currentPage(guildId);
  if (!page.ok) return page;
  const content = cleanContent(raw);
  if (!content) return fail("Write something to say.");
  if (content.length > 2000) return fail("Keep a comment under 2,000 characters.");
  const result = await fb.addComment(page.value.id, postId, content);
  if (!result.ok) return fail(result.error);
  logAction(client, {
    guildId,
    actorId,
    action: "facebrowser.comment",
    summary: `Commented on a Facebrowser post as ${page.value.name}`,
    level: "minor",
    target: `Post ${postId}`,
    details: [{ name: "Comment", value: content.slice(0, 1000) }],
  });
  return ok(null, [`Commented as **${page.value.name}**.`]);
}

// ---------------------------------------------------------------------------
// Sharing the website's news
// ---------------------------------------------------------------------------

/** The first paragraph of an article, as plain words, for one with no summary. */
function opening(body: string): string {
  const first = body.split(/\n\s*\n/).find((part) => part.trim() && !part.trim().startsWith("#")) ?? "";
  return first
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_~`>#]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
}

/**
 * What an article says on Facebrowser: its headline, its summary (or its
 * opening), and where to read the rest. Plain words, since a post isn't the
 * website and its asterisks would show.
 */
export function articlePostText(article: NewsArticle, publicUrl: string): string {
  const lead = article.summary.trim() || opening(article.body);
  return [article.title, lead, `Read more: ${publicUrl}/news/${article.slug}`].filter(Boolean).join("\n\n");
}

/** The article's photo, from wherever it's kept. */
async function articlePhoto(article: NewsArticle): Promise<PostMedia[]> {
  if (article.imageId === null) return [];
  const asset = site.getSiteAssetBytes(article.imageId);
  if (!asset) return [];
  let bytes = asset.bytes;
  if ((!bytes || bytes.length === 0) && asset.url) {
    const response = await fetch(asset.url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    bytes = response?.ok ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0);
  }
  if (!bytes || bytes.length === 0) return [];
  return [{ name: asset.name || `photo.${asset.mime.split("/")[1]}`, mime: asset.mime, bytes }];
}

/** Articles being shared right now: the post takes a moment, and its id is only kept once it's up. */
const sharing = new Set<number>();

export async function shareArticle(
  client: Client,
  actorId: string,
  guildId: string,
  articleId: number,
  /** The website's address, for the link to the article. */
  publicUrl: string,
): Promise<OpResult<NewsArticle>> {
  if (sharing.has(articleId)) return fail("It's being shared right now.");
  sharing.add(articleId);
  try {
    return await share(client, actorId, guildId, articleId, publicUrl);
  } finally {
    sharing.delete(articleId);
  }
}

async function share(
  client: Client,
  actorId: string,
  guildId: string,
  articleId: number,
  publicUrl: string,
): Promise<OpResult<NewsArticle>> {
  const article = news.getArticle(articleId);
  if (!article || article.guildId !== guildId) return fail("That article has gone.");
  if (article.publishedAt === null) return fail("Publish it first: the post links to it on the website.");
  if (article.facebrowserPostId) return fail("It's already on Facebrowser. Update that post instead.");
  const page = currentPage(guildId);
  if (!page.ok) return page;

  const content = articlePostText(article, publicUrl);
  const posted = await postAndFind(guildId, page.value, content, await articlePhoto(article));
  if (!posted.ok) return posted;
  // "?" for a post that went up but couldn't be found again to keep its id.
  const shared = news.setFacebrowserPost(article.id, posted.value?.id ?? "?")!;

  logAction(client, {
    guildId,
    actorId,
    action: "news.facebrowser",
    summary: `Shared the news article "${article.title}" on Facebrowser as ${page.value.name}`,
    level: "important",
    target: `/news/${article.slug}`,
  });
  return ok(shared, [
    `Shared on Facebrowser as **${page.value.name}**.`,
    ...(posted.value ? [] : ["Facebrowser didn't say which post it was, so it can't be updated or deleted from here. Do that on Facebrowser."]),
  ]);
}

/** The shared post's words brought up to date with the article. Its photo stays as it was. */
export async function updateSharedArticle(
  client: Client,
  actorId: string,
  guildId: string,
  articleId: number,
  publicUrl: string,
): Promise<OpResult<null>> {
  const article = news.getArticle(articleId);
  if (!article || article.guildId !== guildId) return fail("That article has gone.");
  if (!article.facebrowserPostId || article.facebrowserPostId === "?") return fail("There's no post here to update.");
  const result = await editPagePost(client, actorId, guildId, article.facebrowserPostId, articlePostText(article, publicUrl));
  return result.ok ? ok(null, ["The Facebrowser post's words match the article again. Its photo stays as it was."]) : result;
}

export async function unshareArticle(client: Client, actorId: string, guildId: string, articleId: number): Promise<OpResult<null>> {
  const article = news.getArticle(articleId);
  if (!article || article.guildId !== guildId) return fail("That article has gone.");
  if (!article.facebrowserPostId) return fail("It isn't on Facebrowser.");
  if (article.facebrowserPostId === "?") {
    news.setFacebrowserPost(article.id, null);
    return ok(null, ["Forgotten here. The post itself, if it's still there, has to be deleted on Facebrowser."]);
  }
  return deletePagePost(client, actorId, guildId, article.facebrowserPostId);
}
