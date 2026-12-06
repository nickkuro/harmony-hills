import type { FC } from "hono/jsx";
import type { HelpTopic } from "../../commands/help.js";

/**
 * The `/help` topics, read on the dashboard.
 *
 * Not a second copy of the documentation. The text comes from the same
 * `buildHelpEmbed` the slash command uses, rendered through the same markdown
 * renderer that draws staff replies, so a topic edited once changes in both
 * places. Two copies of the same explanation is how one of them goes stale.
 */

export const DocsPage: FC<{
  topics: HelpTopic[];
  current: string;
  title: string;
  /** Already-rendered HTML from `renderDiscordMarkdown`. */
  body: string;
}> = ({ topics, current, title, body }) => (
  <>
    <h1>Documents</h1>
    <p class="sub">
      The same guides as <code>/help</code> in Discord. Nothing here is
      in-character.
    </p>

    <div class="docs">
      <nav class="docs-list" aria-label="Documents">
        <a
          href="/docs"
          class={current === "overview" ? "current" : undefined}
          aria-current={current === "overview" ? "page" : undefined}
        >
          Overview
        </a>
        {topics.map((topic) => (
          <a
            href={`/docs/${topic.key}`}
            class={current === topic.key ? "current" : undefined}
            aria-current={current === topic.key ? "page" : undefined}
          >
            {topic.label}
            {topic.staff ? <span class="tag-staff">staff</span> : null}
          </a>
        ))}
      </nav>

      <article class="docs-body">
        <h2>{title}</h2>
        {/*
          The renderer escapes every piece of caller text before introducing a
          tag and emits only a fixed set of them, so this is the same trust
          boundary the reply pages already sit behind.
        */}
        <div dangerouslySetInnerHTML={{ __html: body }} />
      </article>
    </div>
  </>
);
