import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as news from "../db/newsStore.js";
import * as site from "../db/siteStore.js";
import type { NewsArticle } from "../db/newsStore.js";
import { logAction } from "../audit.js";
import { mayWriteNews } from "../permissions.js";
import { readFrame } from "../photoFrame.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * News for the public website: written and published from the dashboard,
 * read on the site's News page and at /news/<slug>.
 *
 * The rank check is in here rather than on the routes, the same way the site
 * editor's is, so nothing reaches the public site without it.
 */

const NOT_ALLOWED = "Writing news needs **Write news** (or editing the website), which your position doesn't open.";

async function allowed(client: Client, guildId: string, actorId: string): Promise<boolean> {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const member = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  return member ? mayWriteNews(member, store.getConfig(guildId)) : false;
}

/** An address from a title: "Summer Open Day!" → "summer-open-day". */
export function slugFrom(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export interface ArticleInput {
  title: string;
  slug: string;
  summary: string;
  body: string;
  imageId: string;
  /**
   * How the photo sits, from the form's sliders, and which photo they were
   * set for: a different photo chosen in the same save starts centred.
   */
  frame?: { x: string; y: string; zoom: string; for: string };
  byline: string;
}

function check(guildId: string, input: ArticleInput, id: number | null): OpResult<news.ArticleFields> {
  const title = input.title.trim().replace(/\s+/g, " ");
  if (!title) return fail("Give it a headline.");
  if (title.length > 120) return fail("Keep the headline under 120 characters.");

  const slug = (input.slug.trim() ? slugFrom(input.slug) : slugFrom(title)) || `article-${Date.now()}`;
  if (slug.length < 2) return fail("The address needs at least two letters or numbers.");
  const taken = news.getArticleBySlug(guildId, slug);
  if (taken && taken.id !== id) return fail(`\`/news/${slug}\` is already another article's address. Pick another.`);

  const summary = input.summary.trim();
  if (summary.length > 400) return fail("Keep the summary under 400 characters.");
  const body = input.body.trim();
  if (!body) return fail("The article needs something in it.");
  if (body.length > 20_000) return fail("That's over 20,000 characters. Split it into two articles.");

  let imageId: number | null = null;
  if (input.imageId.trim()) {
    const asset = site.getSiteAsset(Number(input.imageId));
    if (!asset || asset.guildId !== guildId) return fail("That photo isn't in the website's image library any more.");
    imageId = asset.id;
  }

  const imageFrame = imageId !== null && input.frame?.for === String(imageId) ? readFrame(input.frame) : null;

  const byline = input.byline.trim().slice(0, 80);
  return ok({ title, slug, summary, body, imageId, imageFrame, byline });
}

export async function saveArticle(
  client: Client,
  actorId: string,
  guildId: string,
  id: number | null,
  input: ArticleInput,
): Promise<OpResult<NewsArticle>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);
  const existing = id !== null ? news.getArticle(id) : null;
  if (id !== null && (!existing || existing.guildId !== guildId)) return fail("That article has gone.");

  const checked = check(guildId, input, id);
  if (!checked.ok) return checked;

  const article = existing
    ? news.updateArticle(existing.id, checked.value)!
    : news.createArticle({ ...checked.value, guildId, authorId: actorId });
  logAction(client, {
    guildId,
    actorId,
    action: existing ? "news.edit" : "news.create",
    summary: `${existing ? "Edited" : "Started"} the news article "${article.title}"`,
    level: article.publishedAt ? "important" : "minor",
    target: `/news/${article.slug}`,
  });
  return ok(article, [
    existing
      ? article.publishedAt
        ? "Saved. The change is live."
        : "Saved as a draft."
      : "Saved as a draft. Publish it when it's ready.",
  ]);
}

export async function publishArticle(
  client: Client,
  actorId: string,
  guildId: string,
  id: number,
  publish: boolean,
): Promise<OpResult<NewsArticle>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);
  const article = news.getArticle(id);
  if (!article || article.guildId !== guildId) return fail("That article has gone.");
  if (publish === (article.publishedAt !== null)) {
    return fail(publish ? "It's already published." : "It isn't published.");
  }
  const updated = news.setPublished(id, publish ? Date.now() : null)!;
  logAction(client, {
    guildId,
    actorId,
    action: publish ? "news.publish" : "news.unpublish",
    summary: `${publish ? "Published" : "Took down"} the news article "${article.title}"`,
    level: "important",
    target: `/news/${article.slug}`,
  });
  return ok(updated, [
    publish ? `Published. It's live at /news/${updated.slug}.` : "Taken down. It's a draft again, and off the site.",
  ]);
}

export async function deleteArticle(
  client: Client,
  actorId: string,
  guildId: string,
  id: number,
): Promise<OpResult<null>> {
  if (!(await allowed(client, guildId, actorId))) return fail(NOT_ALLOWED);
  const article = news.getArticle(id);
  if (!article || article.guildId !== guildId) return fail("That article has gone.");
  news.deleteArticle(id);
  logAction(client, {
    guildId,
    actorId,
    action: "news.delete",
    summary: `Deleted the news article "${article.title}"`,
    level: "important",
    danger: true,
  });
  return ok(null, [`Deleted "${article.title}".`]);
}
