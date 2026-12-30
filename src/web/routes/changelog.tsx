import type { FC } from "hono/jsx";
import { Empty, Tag, When } from "../layout.js";
import { renderDiscordMarkdown } from "../markdown.js";
import type { ChangelogEntry } from "../../db/changelogStore.js";

/**
 * What's changed: the bot's own updates and notes staff have written, newest
 * first. Everybody signed in can read it; Configuration may write and remove
 * notes, which post to the changelog channel the same as an update does.
 */
export const ChangelogPage: FC<{
  entries: ChangelogEntry[];
  authors: Map<string, string>;
  channelId: string | null;
  write: { csrf: string; title: string; body: string } | null;
}> = ({ entries, authors, channelId, write }) => (
  <>
    <h1>Changelog</h1>
    <p class="sub">
      What's changed, newest first: updates to the bot and dashboard, and notes from the team.
      {channelId ? (
        <> Each is also posted to the changelog channel in Discord.</>
      ) : write ? (
        <>
          {" "}
          No changelog channel is set, so these show here only. Pick one in{" "}
          <a href="/settings/channels">Settings → Channels</a>.
        </>
      ) : null}
    </p>

    {write ? (
      <section class="manage changelog-write">
        <details>
          <summary>Write an entry</summary>
          <form method="post" action="/changelog/new" class="stacked">
            <input type="hidden" name="_csrf" value={write.csrf} />
            <label>
              Title
              <input type="text" name="title" maxlength={120} autocomplete="off" required value={write.title} />
            </label>
            <label>
              What changed
              <textarea data-markdown name="body" rows={6} maxlength={3500} required>
                {write.body}
              </textarea>
              <span class="muted">
                Discord markdown: **bold**, *italic*, and lines starting with "- " for a list.
              </span>
            </label>
            <button class="btn" type="submit">
              {channelId ? "Post it" : "Add it"}
            </button>
          </form>
        </details>
      </section>
    ) : null}

    {entries.length === 0 ? (
      <Empty>Nothing yet.</Empty>
    ) : (
      <div class="changelog">
        {entries.map((entry) => (
          <article class="changelog-entry" id={`entry-${entry.id}`}>
            <header>
              <h2>{entry.title}</h2>
              <p class="muted small">
                <When ms={entry.createdAt} dateOnly />
                {" · "}
                {entry.releaseKey ? (
                  <Tag>Bot update</Tag>
                ) : (
                  <>by {authors.get(entry.authorId ?? "") ?? "staff"}</>
                )}
                {write && entry.postState === "failed" ? (
                  <>
                    {" "}
                    <Tag tone="bad">Couldn't post to Discord</Tag>
                  </>
                ) : null}
              </p>
            </header>
            <div
              class="body"
              dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(entry.body) }}
            />
            {write && !entry.releaseKey ? (
              <form method="post" action="/changelog/delete" class="inline-form">
                <input type="hidden" name="_csrf" value={write.csrf} />
                <input type="hidden" name="id" value={String(entry.id)} />
                <button class="btn ghost small" type="submit">
                  Remove{entry.messageId ? " (and its Discord post)" : ""}
                </button>
              </form>
            ) : null}
          </article>
        ))}
      </div>
    )}
  </>
);
