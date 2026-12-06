import type { FC } from "hono/jsx";
import type { Hono } from "hono";
import * as news from "../db/newsStore.js";
import * as site from "../db/siteStore.js";
import type { NewsArticle } from "../db/newsStore.js";
import { assetSrc } from "../db/siteStore.js";
import { renderDiscordMarkdown } from "../web/markdown.js";
import { formatDay } from "../dates.js";
import { frameClasses } from "../photoFrame.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * News on the public website: the cards a News section shows, and each
 * article at /news/<slug>. Written on the dashboard under Administration →
 * News; only published ones are shown, except to staff who may write them,
 * who can preview a draft at its address.
 */

/** The article's photo, framed the way it was set on the dashboard, in a box that crops it. */
const Photo: FC<{ article: NewsArticle; class?: string; eager?: boolean }> = ({ article, class: className, eager }) => {
  const asset = article.imageId !== null ? site.getSiteAsset(article.imageId) : null;
  if (!asset) return null;
  return (
    <div class={className}>
      <img
        class={frameClasses(article.imageFrame) || undefined}
        src={assetSrc(asset)}
        alt={asset.alt}
        width={asset.width ?? undefined}
        height={asset.height ?? undefined}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
      />
    </div>
  );
};

const dateOf = (ms: number) => formatDay(ms);

/** The newest published articles, as cards. `limit` 0 for all of them. */
export const NewsCards: FC<{ guildId: string; limit: number }> = ({ guildId, limit }) => {
  const articles = news.listPublished(guildId, limit);
  if (articles.length === 0) return <div class="card empty">No news yet. Check back soon.</div>;
  return (
    <div class="grid cards-3 news-grid">
      {articles.map((article) => (
        <a class="card news-card" href={`/news/${article.slug}`}>
          <Photo article={article} class="news-photo" />
          <div class="news-text">
            <span class="muted small">{dateOf(article.publishedAt!)}</span>
            <h3>{article.title}</h3>
            {article.summary ? <p class="small">{article.summary}</p> : null}
            <span class="news-more">Read more →</span>
          </div>
        </a>
      ))}
    </div>
  );
};

/** Whether there's more than a section showing `limit` holds. */
export function moreNewsThan(guildId: string, limit: number): boolean {
  return limit > 0 && news.listPublished(guildId, limit + 1).length > limit;
}

export function registerNews(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const guildId = deps.web.guildId;

  app.get("/news/:slug", async (c) => {
    const article = news.getArticleBySlug(guildId, c.req.param("slug"));
    const viewer = article && article.publishedAt === null ? await deps.staffViewer(c) : null;
    const preview = Boolean(article && article.publishedAt === null && viewer?.mayWriteNews());
    if (!article || (article.publishedAt === null && !preview)) return kit.notFound(c);

    return kit.frame(
      c,
      { title: article.title, path: "/news", noindex: preview },
      <article class="wrap page-head narrow news-article">
        {preview ? (
          <div class="callout" role="note">
            <p>
              <strong>A draft.</strong> Only staff can see this until it's published.{" "}
              <a href={`/articles/${article.id}`}>Back to the dashboard</a>
            </p>
          </div>
        ) : null}
        <p class="eyebrow">
          <a href="/news">News</a>
        </p>
        <h1>{article.title}</h1>
        <p class="muted">
          {article.publishedAt ? dateOf(article.publishedAt) : "Not published yet"}
          {article.byline ? ` · ${article.byline}` : ""}
        </p>
        {article.summary ? <p class="lead">{article.summary}</p> : null}
        <Photo article={article} class="news-hero" eager />
        <div class="prose" dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(article.body) }} />
        <p>
          <a class="btn ghost" href="/news">
            ← All the news
          </a>
        </p>
      </article>,
    );
  });
}
