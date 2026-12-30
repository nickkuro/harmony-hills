import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { text, valuesFor, type Draft } from "../drafts.js";
import type { NewsArticle } from "../../db/newsStore.js";
import { assetSrc, type SiteAssetRow } from "../../db/siteStore.js";
import { FRAME_ZOOM, frameClasses, readFrame } from "../../photoFrame.js";
import { pageAddress } from "../../facebrowser.js";

/** Sharing an article on the market's Facebrowser page. */
export interface ArticleFacebrowser {
  /** The page posted as, or null where Facebrowser isn't set up yet. */
  page: { name: string; username: string | null } | null;
  /** What the post will say. */
  preview: string;
  /** Whether this reader can set Facebrowser up, to point them there. */
  canSetUp: boolean;
}

const Facebrowser: FC<{ article: NewsArticle; facebrowser: ArticleFacebrowser; csrf: string }> = ({ article, facebrowser, csrf }) => {
  const { page } = facebrowser;
  if (!page) {
    return (
      <p class="muted small">
        It can be shared on the market's Facebrowser page once that's set up
        {facebrowser.canSetUp ? (
          <>
            {" "}
            on the <a href="/social">Facebrowser</a> page
          </>
        ) : null}
        .
      </p>
    );
  }
  const on = (
    <a href={pageAddress(page.username)} target="_blank" rel="noopener noreferrer">
      {page.name}
    </a>
  );
  if (article.facebrowserPostId === "?") {
    return (
      <form method="post" action={`/articles/${article.id}/facebrowser/delete`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <p class="muted small">
          Shared on Facebrowser as {on} <When ms={article.facebrowserPostedAt} />, but Facebrowser didn't say which post it
          was, so it's managed there.
        </p>
        <button class="btn small ghost" type="submit">
          Forget it here
        </button>
      </form>
    );
  }
  if (article.facebrowserPostId) {
    return (
      <>
        <p class="muted small">
          Shared on Facebrowser as {on} <When ms={article.facebrowserPostedAt} />.
        </p>
        <div class="row">
          <form method="post" action={`/articles/${article.id}/facebrowser/update`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <button class="btn small" type="submit">
              Update its words
            </button>
          </form>
          <form method="post" action={`/articles/${article.id}/facebrowser/delete`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <button class="btn small danger" type="submit">
              Delete it from Facebrowser
            </button>
          </form>
        </div>
        <p class="muted tiny">Updating brings the post's words back in line with the article; its photo stays as it was.</p>
      </>
    );
  }
  return (
    <form method="post" action={`/articles/${article.id}/facebrowser`}>
      <input type="hidden" name="_csrf" value={csrf} />
      <p class="muted small">
        Share it on Facebrowser as {on}, with its photo. It'll say:
      </p>
      <pre class="fb-preview">{facebrowser.preview}</pre>
      <button class="btn small" type="submit">
        Share on Facebrowser
      </button>
    </form>
  );
};

/**
 * News on the dashboard: everything written for the website's News page,
 * drafts and published, and the form to write one.
 */

export const NewsList: FC<{ articles: NewsArticle[]; members: MemberNames }> = ({ articles, members }) => {
  const drafts = articles.filter((one) => one.publishedAt === null);
  const live = articles.filter((one) => one.publishedAt !== null);
  const Table: FC<{ rows: NewsArticle[] }> = ({ rows }) => (
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th>Headline</th>
            <th>By</th>
            <th>{rows[0]?.publishedAt ? "Published" : "Last saved"}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((article) => (
            <tr>
              <td>
                <a href={`/articles/${article.id}`}>{article.title}</a>
                <div class="tiny muted mono">/news/{article.slug}</div>
              </td>
              <td>{article.byline || <Member id={article.authorId} names={members} />}</td>
              <td>
                <When ms={article.publishedAt ?? article.updatedAt} />
              </td>
              <td class="act">
                {article.publishedAt ? (
                  <a class="btn small ghost" href={`/news/${article.slug}`}>
                    View
                  </a>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <>
      <h1>News</h1>
      <p class="sub">
        Articles for the website's <a href="/news">News</a> page. A draft is yours to work on; publishing puts it on the
        site, newest first, at its own address.
      </p>
      <p>
        <a class="btn" href="/articles/new">
          Write an article
        </a>
      </p>
      <div class="columns even">
        <div class="col">
          <h2>Drafts</h2>
          {drafts.length === 0 ? <Empty>No drafts.</Empty> : <Table rows={drafts} />}
        </div>
        <div class="col">
          <h2>Published</h2>
          {live.length === 0 ? <Empty>Nothing published yet.</Empty> : <Table rows={live} />}
        </div>
      </div>
    </>
  );
};

export const ArticleForm: FC<{
  article: NewsArticle | null;
  images: SiteAssetRow[];
  defaultByline: string;
  csrf: string;
  draft?: Draft | null;
  canAddPhotos: boolean;
  /** Sharing it on Facebrowser, for one that exists. */
  facebrowser?: ArticleFacebrowser | null;
}> = ({ article, images, defaultByline, csrf, draft, canAddPhotos, facebrowser }) => {
  const action = article ? `/articles/${article.id}` : "/articles/new";
  const kept = valuesFor(draft, action);
  const value = (name: string, fallback: string) => text(kept, name) ?? fallback;
  const imageId = value("image", article?.imageId ? String(article.imageId) : "");
  const chosen = images.find((image) => String(image.id) === imageId) ?? null;

  // How the photo sits: from a refused save first, then the article, and
  // centred for a photo the article didn't have.
  const keptFrame = text(kept, "frameFor") === imageId ? readFrame({ x: text(kept, "frameX"), y: text(kept, "frameY"), zoom: text(kept, "frameZoom") }) : null;
  const frame = keptFrame ?? (article && String(article.imageId ?? "") === imageId ? article.imageFrame : null);
  const at = frame ?? { x: 50, y: 50, zoom: FRAME_ZOOM.min };
  return (
    <>
      <h1>{article ? article.title : "Write an article"}</h1>
      <p class="sub">
        {article ? (
          article.publishedAt ? (
            <>
              <Tag tone="ok">Published</Tag> <When ms={article.publishedAt} /> ·{" "}
              <a href={`/news/${article.slug}`}>View it on the site</a>
            </>
          ) : (
            <>
              <Tag tone="warn">Draft</Tag> Only staff can see it until it's published.
            </>
          )
        ) : (
          "Saved as a draft first. Nothing reaches the website until you publish it."
        )}
      </p>

      <section class="manage">
        <form method="post" action={action} class="stacked">
          <input type="hidden" name="_csrf" value={csrf} />
          <label>
            Headline
            <input type="text" name="title" maxlength={120} required value={value("title", article?.title ?? "")} />
          </label>
          <label>
            Summary <span class="muted">(optional)</span>
            <textarea name="summary" rows={2} maxlength={400} placeholder="A line or two, shown on the News page and at the top of the article.">
              {value("summary", article?.summary ?? "")}
            </textarea>
          </label>
          <label>
            The article
            <textarea data-markdown name="body" rows={16} maxlength={20000} required placeholder="Write it here.">
              {value("body", article?.body ?? "")}
            </textarea>
            <span class="muted">
              **bold**, *italics*, # headings, - lists, -# small print and [links](https://…) all work, as they do in Discord.
            </span>
          </label>
          <label>
            Photo <span class="muted">(optional)</span>
            <select name="image">
              <option value="" selected={imageId === ""}>
                None
              </option>
              {images.map((image) => (
                <option value={String(image.id)} selected={imageId === String(image.id)} data-src={assetSrc(image)}>
                  {image.name || image.alt || `Photo #${image.id}`}
                </option>
              ))}
            </select>
            <span class="muted">
              From the website's photos.
              {canAddPhotos ? (
                <>
                  {" "}
                  Add one in <a href="/site/images">Website → Photos</a> first.
                </>
              ) : (
                " Somebody who edits the website can add more."
              )}
            </span>
          </label>
          {/*
            How the photo sits where it's cropped to fit: the preview is the
            News page's 16:9 card. The sliders work alone; the dashboard's
            script lets the preview be dragged, and swaps in a newly chosen
            photo. They say which photo they were set for, so a different one
            chosen in the same save starts centred.
          */}
          <div class="frame-edit" data-frame-edit hidden={chosen ? undefined : true}>
            <span>
              How it sits <span class="muted">(where it's cropped to fit, as on the News page)</span>
            </span>
            <div class="frame-preview" data-frame-preview tabindex={0} aria-label="Photo preview. Drag it, or use the arrow keys, to move the photo.">
              <img src={chosen ? assetSrc(chosen) : undefined} alt="" class={frameClasses(frame) || undefined} />
            </div>
            <input type="hidden" name="frameFor" value={chosen ? String(chosen.id) : ""} />
            <div class="frame-sliders">
              <label>
                Left ↔ right
                <input type="range" name="frameX" min="0" max="100" step="1" value={String(at.x)} />
              </label>
              <label>
                Top ↔ bottom
                <input type="range" name="frameY" min="0" max="100" step="1" value={String(at.y)} />
              </label>
              <label>
                Zoom
                <input type="range" name="frameZoom" min={String(FRAME_ZOOM.min)} max={String(FRAME_ZOOM.max)} step={String(FRAME_ZOOM.step)} value={String(at.zoom)} />
              </label>
            </div>
            <span class="muted">Drag the preview to move the photo, or use the sliders. Saved with the article.</span>
          </div>
          <label>
            Byline <span class="muted">(optional)</span>
            <input type="text" name="byline" maxlength={80} value={value("byline", article?.byline ?? defaultByline)} />
            <span class="muted">Whose name it goes out under. Leave it empty for none.</span>
          </label>
          <label>
            Address <span class="muted">(optional)</span>
            <input type="text" name="slug" maxlength={60} value={value("slug", article?.slug ?? "")} placeholder="Made from the headline" />
            <span class="muted">The end of its address: /news/…</span>
          </label>
          <button class="btn primary" type="submit">
            Save
          </button>
        </form>
      </section>

      {article ? (
        <section class="manage">
          <h2>{article.publishedAt ? "On the website" : "Ready?"}</h2>
          <form method="post" action={`/articles/${article.id}/publish`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="publish" value={article.publishedAt ? "0" : "1"} />
            {!article.publishedAt && facebrowser?.page && !article.facebrowserPostId ? (
              <label class="inline">
                <input type="checkbox" name="facebrowser" value="1" checked /> Share it on Facebrowser as{" "}
                {facebrowser.page.name} too
              </label>
            ) : null}
            <button class={article.publishedAt ? "btn ghost" : "btn primary"} type="submit">
              {article.publishedAt ? "Take it down" : "Publish"}
            </button>
            <span class="muted small">
              {article.publishedAt
                ? " Back to a draft: off the website until it's published again."
                : " Puts it on the website's News page, dated now."}
            </span>
          </form>
          {article.publishedAt && facebrowser ? (
            <div class="fb-share">
              <h2>On Facebrowser</h2>
              <Facebrowser article={article} facebrowser={facebrowser} csrf={csrf} />
            </div>
          ) : null}
          <details>
            <summary>Delete this article</summary>
            <form method="post" action={`/articles/${article.id}/delete`} class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <p class="muted small">Gone for good, from the website and from here. Taking it down keeps it as a draft instead.</p>
              <button class="btn danger" type="submit">
                Delete it
              </button>
            </form>
          </details>
        </section>
      ) : null}
    </>
  );
};
