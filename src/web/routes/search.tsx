import type { FC } from "hono/jsx";
import { icon, type IconName } from "../icons.js";

/**
 * Search everything: one box in the top bar, and this page of what it found,
 * grouped by where it lives. Each group is only searched for somebody who can
 * open what's in it, so a result is never a door they'd find locked.
 */

export interface SearchHit {
  title: string;
  href: string;
  /** A line under the title: a position, a status, who sent it. */
  meta?: string;
  /** Where the words were found, when it isn't the title. */
  snippet?: string;
}

export interface SearchGroup {
  key: string;
  label: string;
  icon: IconName;
  hits: SearchHit[];
  /** More were found than are shown. */
  more: boolean;
  /** The group's own page, searching the same words, where it has one. */
  seeAll?: string;
}

/** The words, each of which has to be somewhere in what's searched. */
export function searchWords(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.trim())
    .filter(Boolean)
    .slice(0, 8);
}

/** Whether every word is somewhere in the haystack. */
export function matches(words: string[], ...haystack: (string | number | null | undefined)[]): boolean {
  const text = haystack
    .filter((part) => part !== null && part !== undefined && part !== "")
    .join(" \u0001 ")
    .toLowerCase();
  return words.length > 0 && words.every((word) => text.includes(word));
}

/** A short piece of a long text around the first word found, for a snippet. */
export function snippetOf(text: string | null | undefined, words: string[], width = 120): string | undefined {
  if (!text) return undefined;
  const flat = text.replace(/\s+/g, " ").trim();
  const lower = flat.toLowerCase();
  const at = words.map((word) => lower.indexOf(word)).filter((index) => index >= 0).sort((a, b) => a - b)[0];
  if (at === undefined) return undefined;
  const start = Math.max(0, at - Math.floor(width / 3));
  const piece = flat.slice(start, start + width);
  return `${start > 0 ? "…" : ""}${piece}${start + width < flat.length ? "…" : ""}`;
}

/** The text with each word picked out, for showing. */
const Marked: FC<{ text: string; words: string[] }> = ({ text, words }) => {
  if (words.length === 0) return <>{text}</>;
  const escaped = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = text.split(new RegExp(`(${escaped.join("|")})`, "gi"));
  return (
    <>
      {parts.map((part, index) => (index % 2 === 1 ? <mark>{part}</mark> : part))}
    </>
  );
};

export const SearchPage: FC<{ query: string; groups: SearchGroup[]; tooShort: boolean }> = ({ query, groups, tooShort }) => {
  const words = searchWords(query);
  const found = groups.reduce((total, group) => total + group.hits.length, 0);
  return (
    <div class="search-page">
      <h1>Search</h1>
      <form method="get" action="/search" class="search-big" role="search">
        <input
          type="search"
          name="q"
          value={query}
          placeholder="A name, a job, a subject, a number…"
          aria-label="Search the dashboard"
          autocomplete="off"
          autofocus
        />
        <button class="btn" type="submit">
          Search
        </button>
      </form>
      <p class="sub">
        People, applications, the Records Desk, registrations and their entries, farm jobs, incidents, policies, and
        your mail. Only what you can open is searched.
      </p>

      {query === "" ? null : tooShort ? (
        <p class="muted">Type at least two letters.</p>
      ) : found === 0 ? (
        <div class="empty">
          <p>Nothing found for “{query}”.</p>
          <p class="muted small">Every word has to be there, so fewer words find more.</p>
        </div>
      ) : (
        <>
          <nav class="search-jump" aria-label="Jump to">
            {groups
              .filter((group) => group.hits.length > 0)
              .map((group) => (
                <a href={`#search-${group.key}`}>
                  {group.label} <span class="count">{group.more ? `${group.hits.length}+` : group.hits.length}</span>
                </a>
              ))}
          </nav>
          {groups
            .filter((group) => group.hits.length > 0)
            .map((group) => (
              <section class="search-group" id={`search-${group.key}`}>
                <h2>
                  <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon(group.icon) }} />
                  {group.label}
                </h2>
                <ul>
                  {group.hits.map((hit) => (
                    <li>
                      <a href={hit.href}>
                        <span class="search-title">
                          <Marked text={hit.title} words={words} />
                        </span>
                        {hit.meta ? <span class="search-meta">{hit.meta}</span> : null}
                        {hit.snippet ? (
                          <span class="search-snippet">
                            <Marked text={hit.snippet} words={words} />
                          </span>
                        ) : null}
                      </a>
                    </li>
                  ))}
                </ul>
                {group.more ? (
                  <p class="search-more muted small">
                    More were found than are shown here.
                    {group.seeAll ? (
                      <>
                        {" "}
                        <a href={group.seeAll}>See them all</a>
                      </>
                    ) : (
                      " Add a word to narrow it down."
                    )}
                  </p>
                ) : null}
              </section>
            ))}
        </>
      )}
    </div>
  );
};
