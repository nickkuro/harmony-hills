import type { FC } from "hono/jsx";
import { Empty, When } from "../layout.js";
import { pageAddress, type FacebrowserComment, type FacebrowserPage, type FacebrowserPost } from "../../facebrowser.js";
import type { NewsArticle } from "../../db/newsStore.js";

/**
 * The charity's Facebrowser page, on the dashboard: posting as it, editing
 * and deleting its posts, and answering comments. Everything here is read
 * live from Facebrowser as the page is drawn.
 */

export interface ChosenPage {
  id: number;
  name: string;
  username: string | null;
}

/** A photo on Facebrowser, shown through the dashboard so the security policy lets it in. */
const photoSrc = (url: string) => `/social/photo?u=${encodeURIComponent(url)}`;

export const NotSetUp: FC = () => (
  <>
    <h1>Facebrowser</h1>
    <p class="sub">Post to the charity's Facebrowser page, and share the website's news there, from here.</p>
    <section class="manage">
      <h2>Setting it up</h2>
      <ol class="steps">
        <li>
          Sign in to <a href="https://face.gta.world/api-keys">face.gta.world → API keys</a> as somebody who owns or admins
          the charity's page, and press <strong>Generate key</strong>.
        </li>
        <li>
          Add it to the bot's environment as <code>FACEBROWSER_API_KEY</code>: in Portainer, the stack's{" "}
          <strong>Environment variables</strong>. Then redeploy the stack, pulling the latest version, so the bot
          starts with it. It's a secret: it posts as every page its owner manages.
        </li>
        <li>Come back here and choose which page to post as.</li>
      </ol>
    </section>
  </>
);

/** Before a page is chosen: which one the dashboard posts as. */
export const ChoosePage: FC<{ picker: unknown }> = ({ picker }) => (
  <>
    <h1>Facebrowser</h1>
    <p class="sub">
      Choose which page the dashboard posts as. These are the pages the API key's owner owns or admins on Facebrowser.
    </p>
    {picker as never}
  </>
);

export const PagePicker: FC<{ pages: FacebrowserPage[] | null; error: string | null; current: ChosenPage | null; csrf: string }> = ({
  pages,
  error,
  current,
  csrf,
}) => (
  <>
    {error ? (
      <div class="callout warn" role="alert">
        <p>{error}</p>
      </div>
    ) : null}
    {pages && pages.length === 0 ? (
      <Empty>The key's owner doesn't own or admin any Facebrowser pages yet.</Empty>
    ) : null}
    {pages && pages.length > 0 ? (
      <div class="scroll">
        <table>
          <tbody>
            {pages.map((page) => (
              <tr>
                <td>
                  <strong>{page.name}</strong>
                  <div class="tiny muted">
                    {page.username ? `@${page.username}` : `Page #${page.id}`}
                    {page.category ? ` · ${page.category}` : ""}
                  </div>
                </td>
                <td class="act">
                  {current?.id === page.id ? (
                    <span class="muted small">Posting as this one</span>
                  ) : (
                    <form method="post" action="/social/page" class="act-form">
                      <input type="hidden" name="_csrf" value={csrf} />
                      <input type="hidden" name="page" value={String(page.id)} />
                      <button class="btn small" type="submit">
                        Post as this page
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : null}
  </>
);

const Photos: FC<{ post: FacebrowserPost }> = ({ post }) =>
  post.media.length > 0 ? (
    <div class="fb-photos">
      {post.media.map((url, i) => (
        <a href={url} target="_blank" rel="noopener noreferrer">
          <img src={photoSrc(url)} alt={`Photo ${i + 1}`} loading="lazy" />
        </a>
      ))}
    </div>
  ) : null;

const Counts: FC<{ post: FacebrowserPost }> = ({ post }) => {
  const bits = [
    post.likes !== null ? `${post.likes} ${post.likes === 1 ? "like" : "likes"}` : null,
    post.comments !== null ? `${post.comments} ${post.comments === 1 ? "comment" : "comments"}` : null,
  ].filter(Boolean);
  return bits.length ? <span>{bits.join(" · ")}</span> : null;
};

export const SocialPage: FC<{
  page: ChosenPage;
  posts: FacebrowserPost[];
  next: string | null;
  error: string | null;
  /** Articles shared as posts, by post id, to say so on them. */
  articles: Map<string, NewsArticle>;
  picker: unknown;
  csrf: string;
  draft: string;
}> = ({ page, posts, next, error, articles, picker, csrf, draft }) => (
  <>
    <h1>Facebrowser</h1>
    <p class="sub">
      Posting as{" "}
      <a href={pageAddress(page.username)} target="_blank" rel="noopener noreferrer">
        <strong>{page.name}</strong>
      </a>
      . Share a news article from its page under News; anything else goes up from here. It's all in the audit log.
    </p>

    <section class="manage">
      <h2>Write a post</h2>
      <form method="post" action="/social/posts" enctype="multipart/form-data" class="stacked">
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          What it says
          <textarea name="content" rows={5} maxlength={5000} placeholder="Words, photos, or both.">
            {draft}
          </textarea>
        </label>
        <label>
          Photos <span class="muted">(optional)</span>
          <input type="file" name="photos" accept="image/jpeg,image/png,image/gif,image/webp" multiple />
          <span class="muted">Up to 10: JPEG, PNG, GIF or WebP, 10 MB each. They go in the page's Photos too.</span>
        </label>
        <button class="btn primary" type="submit">
          Post as {page.name}
        </button>
      </form>
    </section>

    <h2>Its posts</h2>
    {error ? (
      <div class="callout warn" role="alert">
        <p>{error}</p>
      </div>
    ) : posts.length === 0 ? (
      <Empty>Nothing posted yet.</Empty>
    ) : (
      <div class="fb-posts">
        {posts.map((post) => {
          const article = articles.get(post.id);
          return (
            <article class="fb-post" id={`post-${post.id}`}>
              <p class="tiny muted">
                {post.createdAt ? <When ms={post.createdAt} /> : null}
                {article ? (
                  <>
                    {" · shared from "}
                    <a href={`/articles/${article.id}`}>{article.title}</a>
                  </>
                ) : null}
              </p>
              {post.content ? <p class="prewrap">{post.content}</p> : null}
              <Photos post={post} />
              <div class="fb-actions">
                <span class="tiny muted">
                  <Counts post={post} />
                </span>
                <a class="btn small ghost" href={`/social/posts/${encodeURIComponent(post.id)}`}>
                  Comments
                </a>
              </div>
              <details>
                <summary class="small">Edit or delete</summary>
                <form method="post" action={`/social/posts/${encodeURIComponent(post.id)}/edit`} class="stacked">
                  <input type="hidden" name="_csrf" value={csrf} />
                  <label>
                    What it says
                    <textarea name="content" rows={4} maxlength={5000}>
                      {post.content}
                    </textarea>
                    <span class="muted">Only the words change. Its photos stay as they are.</span>
                  </label>
                  <button class="btn small" type="submit">
                    Save the change
                  </button>
                </form>
                <form method="post" action={`/social/posts/${encodeURIComponent(post.id)}/delete`} class="fb-delete">
                  <input type="hidden" name="_csrf" value={csrf} />
                  <button class="btn small danger" type="submit">
                    Delete it from Facebrowser
                  </button>
                </form>
              </details>
            </article>
          );
        })}
      </div>
    )}
    {next ? (
      <p>
        <a class="btn ghost" href={`/social?cursor=${encodeURIComponent(next)}`}>
          Older posts
        </a>
      </p>
    ) : null}

    <details class="fb-change">
      <summary>Post as a different page</summary>
      {picker as never}
    </details>
  </>
);

export const PostPage: FC<{
  page: ChosenPage;
  post: FacebrowserPost;
  comments: FacebrowserComment[] | null;
  commentsError: string | null;
  csrf: string;
}> = ({ page, post, comments, commentsError, csrf }) => (
  <>
    <p class="crumbs">
      <a href="/social">Facebrowser</a> ›
    </p>
    <h1>A post by {page.name}</h1>
    <p class="sub">
      {post.createdAt ? <When ms={post.createdAt} /> : null} <Counts post={post} />
    </p>
    <article class="fb-post">
      {post.content ? <p class="prewrap">{post.content}</p> : <p class="muted">Photos only.</p>}
      <Photos post={post} />
    </article>

    <h2>Comments</h2>
    {commentsError ? (
      <div class="callout warn" role="alert">
        <p>{commentsError}</p>
      </div>
    ) : !comments || comments.length === 0 ? (
      <Empty>No comments yet.</Empty>
    ) : (
      <div class="fb-comments">
        {comments.map((comment) => (
          <div class="fb-comment">
            <p class="tiny muted">
              <strong>{comment.author ?? "Somebody"}</strong>
              {comment.createdAt ? (
                <>
                  {" · "}
                  <When ms={comment.createdAt} />
                </>
              ) : null}
            </p>
            <p class="prewrap">{comment.content}</p>
          </div>
        ))}
      </div>
    )}

    <section class="manage">
      <h2>Comment as {page.name}</h2>
      <form method="post" action={`/social/posts/${encodeURIComponent(post.id)}/comment`} class="stacked">
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          Your comment
          <textarea name="content" rows={3} maxlength={2000} required></textarea>
        </label>
        <button class="btn" type="submit">
          Comment
        </button>
      </form>
    </section>
  </>
);
