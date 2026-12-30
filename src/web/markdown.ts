/**
 * Renders Discord's flavour of markdown to HTML.
 *
 * Staff replies are written in Discord and read back here, and the canned
 * letters lean on headings, bold and bullets. Showing the raw asterisks would
 * make a carefully written letter look like a config file.
 *
 * Safety: every piece of caller text is escaped before any tag is introduced,
 * and the only tags produced are the fixed set below. Link targets are checked
 * against an allowed scheme list, so `javascript:` never survives.
 */

import { formatDay, formatMoment } from "../dates.js";

export interface MentionNames {
  users?: Map<string, string>;
  roles?: Map<string, string>;
  channels?: Map<string, string>;
}

/**
 * Sentinel wrapping held-out fragments.
 *
 * A NUL cannot appear in a Discord message, is left alone by the HTML escaper,
 * and matches none of the markdown rules, so a placeholder cannot be mangled or
 * matched by accident the way a printable marker could.
 */
const PLACEHOLDER = "\u0000";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * True for a link that cannot execute when clicked.
 *
 * Exported because it is not only the markdown renderer that needs it: any
 * page putting a stored URL into an href needs the same answer, and one
 * definition of "safe link" is worth more than each caller having a go.
 */
export function isSafeHref(url: string): boolean {
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed);
}

/** The same check, escaped for building an attribute by hand. */
function safeHref(url: string): string | null {
  const trimmed = url.trim();
  if (!isSafeHref(trimmed)) return null;
  // Escaped, so a quote in the URL can't break out of the attribute.
  return escapeHtml(trimmed);
}

function link(href: string, label: string): string {
  return `<a href="${href}" rel="noreferrer noopener" target="_blank">${label}</a>`;
}

/**
 * Held-out fragments.
 *
 * Code and mentions are pulled out before escaping so their inner text is never
 * treated as markup, then put back once the surrounding text has been through
 * the formatter.
 */
class Vault {
  private readonly items: string[] = [];

  stash(html: string): string {
    this.items.push(html);
    return `${PLACEHOLDER}${this.items.length - 1}${PLACEHOLDER}`;
  }

  restore(text: string): string {
    return text.replace(
      new RegExp(`${PLACEHOLDER}(\\d+)${PLACEHOLDER}`, "g"),
      (_match, index: string) => this.items[Number(index)] ?? "",
    );
  }
}

/** `<t:1700000000:F>` becomes the same localised `<time>` the rest of the UI uses. */
function timestamp(seconds: string, style: string | undefined): string {
  const ms = Number(seconds) * 1000;
  if (!Number.isFinite(ms)) return "";
  const iso = new Date(ms).toISOString();
  const dateOnly = style === "d" || style === "D";
  return `<time datetime="${iso}"${dateOnly ? ' data-fmt="date"' : ""}>${
    dateOnly ? formatDay(ms) : formatMoment(ms)
  } UTC</time>`;
}

function mention(label: string): string {
  return `<span class="mention">${escapeHtml(label)}</span>`;
}

/** Pulls out everything that must not be treated as markup, in priority order. */
function extract(input: string, vault: Vault, names?: MentionNames): string {
  let text = input;

  // Fenced blocks first: their contents are literal, including backticks.
  text = text.replace(/```(?:[a-zA-Z0-9+#-]*\n)?([\s\S]*?)```/g, (_m, code: string) =>
    vault.stash(`<pre class="code"><code>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`),
  );

  text = text.replace(/`([^`\n]+)`/g, (_m, code: string) =>
    vault.stash(`<code>${escapeHtml(code)}</code>`),
  );

  // Discord's angle-bracket forms. Done before escaping so the brackets are
  // still recognisable, and each produces its own finished HTML.
  text = text.replace(/<t:(\d{1,15})(?::([tTdDfFR]))?>/g, (_m, secs: string, style?: string) =>
    vault.stash(timestamp(secs, style)),
  );

  text = text.replace(/<@!?(\d{17,20})>/g, (_m, id: string) =>
    vault.stash(mention(`@${names?.users?.get(id) ?? "unknown"}`)),
  );

  text = text.replace(/<@&(\d{17,20})>/g, (_m, id: string) =>
    vault.stash(mention(`@${names?.roles?.get(id) ?? "role"}`)),
  );

  text = text.replace(/<#(\d{17,20})>/g, (_m, id: string) =>
    vault.stash(mention(`#${names?.channels?.get(id) ?? "channel"}`)),
  );

  // <https://…> suppresses the embed in Discord; here it is just a link.
  text = text.replace(/<((?:https?|mailto):[^\s>]+)>/g, (match, url: string) => {
    const href = safeHref(url);
    return href ? vault.stash(link(href, href)) : match;
  });

  // [label](url)
  text = text.replace(
    /\[([^\]\n]+)\]\(([^)\s]+)\)/g,
    (match, label: string, url: string) => {
      const href = safeHref(url);
      return href ? vault.stash(link(href, escapeHtml(label))) : match;
    },
  );

  return text;
}

/** Bare URLs, once everything else has been taken out of the way. */
function autolink(escaped: string): string {
  return escaped.replace(/(^|[\s(])((?:https?):\/\/[^\s<>"']+)/g, (match, lead: string, url: string) => {
    // The text is already escaped, so unescape for the check then re-escape.
    const raw = url.replace(/&amp;/g, "&");
    const href = safeHref(raw);
    return href ? `${lead}${link(href, escapeHtml(raw))}` : match;
  });
}

function inline(escaped: string): string {
  let text = autolink(escaped);

  text = text.replace(/\|\|([\s\S]+?)\|\|/g, '<span class="spoiler">$1</span>');
  text = text.replace(/\*\*\*([^\n]+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  text = text.replace(/\*\*([^\n]+?)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^\n]+?)__/g, "<u>$1</u>");
  text = text.replace(/~~([^\n]+?)~~/g, "<s>$1</s>");
  // Single markers last, so they don't eat the halves of a doubled one.
  text = text.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>");
  text = text.replace(/(^|[^_])_([^_\n]+?)_(?!_)/g, "$1<em>$2</em>");

  return text;
}

/** Discord's small print: a line starting `-# `, drawn small and muted. */
const SUBTEXT = /^-#\s+(.*)$/;

/**
 * A line inside something else, a quote or a one-line banner, which may be
 * small print of its own, as Discord allows in a quote.
 */
function lineOf(line: string): string {
  const small = SUBTEXT.exec(line);
  return small ? `<small class="subtext">${inline(small[1]!)}</small>` : inline(line);
}

/**
 * Groups lines into blocks, then formats each one.
 *
 * Block structure is decided before inline formatting so a stray `**` can never
 * leave a tag straddling a list item boundary.
 */
function blocks(lines: string[]): string {
  const out: string[] = [];
  let listItems: string[] = [];
  // A bulleted list, or a numbered one and the number it starts from, as Discord shows "1. " lines.
  let listKind: "ul" | number = "ul";
  let quoteLines: string[] = [];
  let subtextLines: string[] = [];
  let paragraph: string[] = [];

  const flushList = (): void => {
    if (listItems.length === 0) return;
    const items = listItems.map((item) => `<li>${inline(item)}</li>`).join("");
    out.push(listKind === "ul" ? `<ul>${items}</ul>` : `<ol${listKind === 1 ? "" : ` start="${listKind}"`}>${items}</ol>`);
    listItems = [];
    listKind = "ul";
  };

  const flushQuote = (): void => {
    if (quoteLines.length === 0) return;
    out.push(`<blockquote>${quoteLines.map(lineOf).join("<br>")}</blockquote>`);
    quoteLines = [];
  };

  // Lines of small print in a row read as one block of it, like a paragraph.
  const flushSubtext = (): void => {
    if (subtextLines.length === 0) return;
    out.push(`<p class="subtext">${subtextLines.map(inline).join("<br>")}</p>`);
    subtextLines = [];
  };

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return;
    out.push(`<p>${paragraph.map(inline).join("<br>")}</p>`);
    paragraph = [];
  };

  const flushAll = (): void => {
    flushList();
    flushQuote();
    flushSubtext();
    flushParagraph();
  };

  for (const line of lines) {
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const subtext = SUBTEXT.exec(line);
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*(\d{1,9})\.\s+(.*)$/.exec(line);
    const quote = /^&gt;\s?(.*)$/.exec(line);

    if (heading) {
      flushAll();
      // h4-h6 rather than h1-h3: the page already has an h1, and a reply is a
      // fragment inside it rather than a document of its own.
      const level = 3 + heading[1]!.length;
      out.push(`<h${level}>${inline(heading[2]!)}</h${level}>`);
      continue;
    }

    if (subtext) {
      flushList();
      flushQuote();
      flushParagraph();
      subtextLines.push(subtext[1]!);
      continue;
    }

    if (bullet || numbered) {
      flushQuote();
      flushSubtext();
      flushParagraph();
      // A bulleted list running into a numbered one, or back, is two lists.
      const kind: "ul" | number = bullet ? "ul" : Number(numbered![1]);
      if (listItems.length > 0 && (listKind === "ul") !== (kind === "ul")) flushList();
      if (listItems.length === 0) listKind = kind;
      listItems.push(bullet ? bullet[1]! : numbered![2]!);
      continue;
    }

    if (quote) {
      flushList();
      flushSubtext();
      flushParagraph();
      quoteLines.push(quote[1]!);
      continue;
    }

    if (line.trim() === "") {
      flushAll();
      continue;
    }

    flushList();
    flushQuote();
    flushSubtext();
    paragraph.push(line);
  }

  flushAll();
  return out.join("");
}

/**
 * Turns a Discord message into HTML safe to insert.
 *
 * Returns an empty string for empty input rather than an empty paragraph, so
 * callers can decide what "nothing" looks like.
 */
export function renderDiscordMarkdown(
  input: string,
  names?: MentionNames,
): string {
  if (!input.trim()) return "";

  const vault = new Vault();
  const extracted = extract(input.replace(/\r\n/g, "\n"), vault, names);
  const escaped = escapeHtml(extracted);
  return vault.restore(blocks(escaped.split("\n")));
}

/**
 * The same thing, kept to one line.
 *
 * Confirmation banners hold a sentence apiece, written in the same markdown as
 * everything else because the notes are shared with the Discord commands. They
 * want the bold and the code chips, but not the block structure: a note reading
 * `• Roles handed out.` is one line of a banner, not a list of one, and a
 * paragraph wrapper would fight the banner's own spacing.
 *
 * Newlines still become breaks, so a note that carries one holds together.
 */
export function renderDiscordMarkdownInline(
  input: string,
  names?: MentionNames,
): string {
  if (!input.trim()) return "";

  const vault = new Vault();
  const extracted = extract(input.replace(/\r\n/g, "\n"), vault, names);
  const escaped = escapeHtml(extracted);
  return vault.restore(escaped.split("\n").map(lineOf).join("<br>"));
}
