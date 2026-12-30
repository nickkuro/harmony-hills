import type { FC } from "hono/jsx";
import type { Choice } from "../guildChoices.js";
import { formatDay, formatMoment } from "../../dates.js";
import { renderDiscordMarkdown } from "../markdown.js";
import type { ItemWithMessage, Mailbox, MailFolder, MailMessage, ListFilter } from "../../db/mailStore.js";
import {
  STANDARD_FOLDERS,
  folderLabel,
  folderSlug,
  nameAndAddress,
  type ComposeMode,
  type Composed,
} from "../../mail.js";

/**
 * Mail, Outlook's way: folders down the left, the folder's messages in the
 * middle, and the open message (or a new one) on the right.
 *
 * Drawn the same on the dashboard and the website; `base` is where each keeps
 * it. Everything is a link or a form, so it works with no script at all. On a
 * phone it folds to one pane: the list, or the message once one is open.
 */

/** Something drawn in the right pane instead of a message. */
export type MailSide = ReturnType<FC>;

/** Threads together, one row each, or every message on its own. */
export type MailView = "conversations" | "messages";

/** Where a page of mail is: the mailbox, the folder, and what's picked in it. */
export interface MailPlace {
  base: string;
  box: Mailbox;
  folder: string;
  filter: ListFilter;
  query: string;
  /** Conversations unless asked otherwise. */
  view?: MailView;
  /** Which page of the list, from 1. */
  page?: number;
}

/** Rows on one page of the list. */
export const MAIL_PAGE_SIZE = 20;

/** The view and page asked for in an address, for the two places that draw mail. */
export function viewOf(raw: string | undefined): MailView {
  return raw === "messages" ? "messages" : "conversations";
}
export function pageOf(raw: string | undefined): number {
  const page = Number(raw);
  return Number.isInteger(page) && page > 1 ? Math.min(page, 1000) : 1;
}

/** A folder's address, keeping the search, filter and view unless told otherwise. */
export function placeHref(
  place: MailPlace,
  change: Partial<{ folder: string; m: number | null; filter: ListFilter; query: string; compose: string; of: number; view: MailView; page: number }> = {},
): string {
  const folder = change.folder ?? place.folder;
  const params = new URLSearchParams();
  const sameFolder = folder === place.folder;
  const filter = change.filter ?? (sameFolder ? place.filter : "all");
  const query = change.query ?? (sameFolder ? place.query : "");
  const view = change.view ?? place.view ?? "conversations";
  // The page holds while reading; anything that changes the list starts it again.
  const listChanged = !sameFolder || change.filter !== undefined || change.query !== undefined || change.view !== undefined;
  const page = change.page ?? (listChanged ? 1 : (place.page ?? 1));
  if (filter !== "all") params.set("f", filter);
  if (query) params.set("q", query);
  if (view === "messages") params.set("v", "messages");
  if (page > 1) params.set("p", String(page));
  if (change.m) params.set("m", String(change.m));
  if (change.compose) params.set("compose", change.compose);
  if (change.of) params.set("of", String(change.of));
  const search = params.toString();
  return `${place.base}/${place.box.id}/${folderSlug(folder)}${search ? `?${search}` : ""}`;
}

const DAY = 86_400_000;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Today, Yesterday, This week, Last week, This month, then by month: in UTC like every time here. */
export function bucketOf(ms: number, now: number): string {
  const today = Math.floor(now / DAY);
  const day = Math.floor(ms / DAY);
  if (day >= today) return "Today";
  if (day === today - 1) return "Yesterday";
  // The week starts on Monday.
  const weekStart = today - ((new Date(now).getUTCDay() + 6) % 7);
  if (day >= weekStart) return "This week";
  if (day >= weekStart - 7) return "Last week";
  const date = new Date(ms);
  const current = new Date(now);
  if (date.getUTCFullYear() === current.getUTCFullYear() && date.getUTCMonth() === current.getUTCMonth()) return "This month";
  return date.getUTCFullYear() === current.getUTCFullYear()
    ? MONTHS[date.getUTCMonth()]!
    : `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** The little line drawings down the side and on the buttons, drawn inline so nothing is fetched. */
const ICONS: Record<string, string> = {
  mail: "M3 6.5h18v11H3z M3 7l9 6.5L21 7",
  inbox: "M3 13h5l1.5 2.5h5L16 13h5 M5 5h14l2 8v5H3v-5z",
  sent: "M3 11.5 21 4l-7.5 17-2.5-7.5z M11 13.5 21 4",
  drafts: "M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4",
  archive: "M3 5h18v4H3z M5 9v10h14V9 M10 13h4",
  deleted: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13",
  folder: "M3 6h6l2 2h10v11H3z",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M19 12l2-1-1-3-2 .3-1.4-1.4.3-2-3-1-1 2h-2l-1-2-3 1 .3 2L5.8 7.3 4 7l-1 3 2 1v2l-2 1 1 3 2-.3 1.4 1.4-.3 2 3 1 1-2h2l1 2 3-1-.3-2 1.4-1.4 2 .3 1-3-2-1z",
  refresh: "M20 12a8 8 0 1 1-2.3-5.6 M20 4v5h-5",
  read: "M3 9l9-5 9 5v10H3z M3 9l9 6 9-6",
  unread: "M3 6.5h18v11H3z M3 7l9 6.5L21 7 M18 3.5a2 2 0 1 0 .01 0",
  plus: "M12 5v14 M5 12h14",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M15.5 15.5 20 20",
  team: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M2.5 19c.5-3 3-4.5 5.5-4.5s5 1.5 5.5 4.5 M16.5 11a2.5 2.5 0 1 0 0-5 M16 14.5c2.5 0 4.5 1.3 5 4.5",
  chevron: "M8 10l4 4 4-4",
};

export const Ico: FC<{ name: string; label?: string }> = ({ name, label }) => (
  <svg class="mail-ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden={label ? undefined : "true"} role={label ? "img" : undefined} aria-label={label}>
    <path d={ICONS[name] ?? ICONS.folder} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

const FOLDER_ICON: Record<string, string> = { inbox: "inbox", drafts: "drafts", sent: "sent", archive: "archive", deleted: "deleted" };

/** A time on a list row: the time today, the date before. */
const RowTime: FC<{ ms: number; now: number }> = ({ ms, now }) =>
  Math.floor(ms / DAY) === Math.floor(now / DAY) ? (
    <time datetime={new Date(ms).toISOString()} data-fmt="clock">
      {formatMoment(ms).slice(-5)} UTC
    </time>
  ) : (
    <time datetime={new Date(ms).toISOString()} data-fmt="date">
      {formatDay(ms)} UTC
    </time>
  );

const FullTime: FC<{ ms: number }> = ({ ms }) => <time datetime={new Date(ms).toISOString()}>{formatMoment(ms)} UTC</time>;

/** The first line or so of a message, without its markdown. */
export function preview(body: string): string {
  const text = body
    .split("\n")
    .filter((line) => !line.startsWith(">") && line.trim() !== "———")
    .join(" ")
    .replace(/[*_`~|#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 110 ? `${text.slice(0, 110)}…` : text || "No words.";
}

/** Who a row is about: the sender, or in Sent Items and Drafts, who it's to. */
function rowName(place: MailPlace, message: MailMessage): string {
  if (place.folder === "sent" || place.folder === "drafts") {
    const to = message.recipients.filter((recipient) => !recipient.cc).map((recipient) => recipient.name);
    return to.length ? `To: ${to.join(", ")}` : "(no recipient)";
  }
  return message.fromName;
}

// --- The left pane ------------------------------------------------------------

/** A mailbox's folders: in full for the one open, its main ones for the rest. */
const BoxFolders: FC<{
  place: MailPlace;
  box: Mailbox;
  folders: MailFolder[];
  unread: Map<string, number>;
  counts: Map<string, number>;
  inboxUnread: number;
  csrf: string;
}> = ({ place, box, folders, unread, counts, inboxUnread, csrf }) => {
  const current = box.id === place.box.id;
  const here = current ? place : { ...place, box, folder: "inbox", filter: "all" as ListFilter, query: "", page: 1 };
  const shown = current ? STANDARD_FOLDERS : STANDARD_FOLDERS.filter((folder) => folder.key === "inbox" || folder.key === "sent" || folder.key === "deleted");
  const countOf = (key: string): number =>
    !current ? (key === "inbox" ? inboxUnread : 0) : key === "drafts" ? (counts.get("drafts") ?? 0) : (unread.get(key) ?? 0);
  const link = (key: string, label: string, icon: string, nested = false) => {
    const n = countOf(key);
    return (
      <li class={nested ? "nested" : undefined}>
        <a href={placeHref(here, { folder: key, m: null })} aria-current={current && place.folder === key ? "page" : undefined}>
          <Ico name={icon} />
          <span class="mail-folder-name">{label}</span>
          {n > 0 ? <b class="mail-count">{n}</b> : null}
        </a>
      </li>
    );
  };
  return (
    <ul class="mail-folder-list">
      {shown.map((folder) => (
        <>
          {link(folder.key, folder.label, FOLDER_ICON[folder.key] ?? "folder")}
          {/* A mailbox's own folders sit under its Inbox. */}
          {current && folder.key === "inbox" ? (
            <>
              {folders.map((own) => link(`f:${own.id}`, own.name, "folder", true))}
              <li class="nested">
                <details class="mail-newfolder">
                  <summary>
                    <Ico name="plus" /> New folder
                  </summary>
                  <form method="post" action={`${place.base}/${box.id}/folders`}>
                    <input type="hidden" name="_csrf" value={csrf} />
                    <input type="text" name="name" maxlength={40} required placeholder="Folder name" autocomplete="off" />
                    <button class="btn small" type="submit">
                      Make it
                    </button>
                  </form>
                </details>
              </li>
            </>
          ) : null}
        </>
      ))}
    </ul>
  );
};

const FolderPane: FC<{
  place: MailPlace;
  boxes: Mailbox[];
  folders: MailFolder[];
  unread: Map<string, number>;
  counts: Map<string, number>;
  inboxUnread: Map<number, number>;
  csrf: string;
  setupHref: string | null;
}> = ({ place, boxes, folders, unread, counts, inboxUnread, csrf, setupHref }) => {
  const all = boxes.some((box) => box.id === place.box.id) ? boxes : [place.box, ...boxes];
  const own = all.filter((box) => box.kind !== "shared");
  const teams = all.filter((box) => box.kind === "shared");
  const me = own.find((box) => box.id === place.box.id) ?? own[0] ?? place.box;
  const section = (box: Mailbox) => (
    <BoxFolders place={place} box={box} folders={folders} unread={unread} counts={counts} inboxUnread={inboxUnread.get(box.id) ?? 0} csrf={csrf} />
  );
  return (
    <nav class="mail-folders" aria-label="Mailboxes and folders">
      <div class="mail-me">
        <b>{me.displayName}</b>
        <span>{me.address}</span>
        <a class="mail-settings" href={`${place.base}/${place.box.id}/options`}>
          <Ico name="gear" /> Settings
        </a>
      </div>
      <p class="mail-section">{own.length > 1 ? "Your mailboxes" : "Mailbox"}</p>
      {own.map((box) => (
        <div class={box.id === place.box.id ? "mail-box current" : "mail-box"}>
          {own.length > 1 ? <p class="mail-box-name">{box.displayName}</p> : null}
          {section(box)}
        </div>
      ))}
      {teams.length > 0 ? (
        <>
          <p class="mail-section">Team inboxes</p>
          {teams.map((box) => (
            <div class={box.id === place.box.id ? "mail-box team current" : "mail-box team"}>
              <p class="mail-box-name" title={box.address}>
                <span class="mail-dot" aria-hidden="true" />
                {box.displayName}
              </p>
              {section(box)}
            </div>
          ))}
        </>
      ) : null}
      {setupHref ? (
        <p class="mail-foot">
          <a href={setupHref}>Set up mail</a>
        </p>
      ) : null}
    </nav>
  );
};

// --- The middle pane ----------------------------------------------------------

/** One row of the list: a message, or a conversation shown by its newest. */
interface Row {
  item: ItemWithMessage;
  ids: number[];
  count: number;
  unread: boolean;
  flagged: boolean;
}

/** The rows a folder shows: a conversation each, or a message each. */
export function rowsOf(items: ItemWithMessage[], view: MailView): Row[] {
  if (view === "messages") {
    return items.map((item) => ({ item, ids: [item.id], count: 1, unread: !item.readAt, flagged: item.flagged }));
  }
  const rows = new Map<string, Row>();
  for (const item of items) {
    const found = rows.get(item.message.threadKey);
    if (found) {
      found.ids.push(item.id);
      found.count += 1;
      found.unread ||= !item.readAt;
      found.flagged ||= item.flagged;
    } else {
      // Items come newest first, so the first of a thread is the one shown.
      rows.set(item.message.threadKey, { item, ids: [item.id], count: 1, unread: !item.readAt, flagged: item.flagged });
    }
  }
  return [...rows.values()];
}

/** Page links: the first, the last, and a few either side of where you are. */
function pageNumbers(page: number, pages: number): (number | null)[] {
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, index) => {
    if (index > 0 && n - sorted[index - 1]! > 1) out.push(null);
    out.push(n);
  });
  return out;
}

const ListPane: FC<{
  place: MailPlace;
  items: ItemWithMessage[];
  selected: number | null;
  folders: MailFolder[];
  csrf: string;
  now: number;
}> = ({ place, items, selected, folders, csrf, now }) => {
  const own = place.folder.startsWith("f:") ? folders.find((folder) => `f:${folder.id}` === place.folder) ?? null : null;
  // Drafts are each their own; everywhere else can show conversations.
  const view: MailView = place.folder === "drafts" ? "messages" : (place.view ?? "conversations");
  const rows = rowsOf(items, view);
  const pages = Math.max(1, Math.ceil(rows.length / MAIL_PAGE_SIZE));
  const page = Math.min(place.page ?? 1, pages);
  const from = (page - 1) * MAIL_PAGE_SIZE;
  const shown = rows.slice(from, from + MAIL_PAGE_SIZE);
  const buckets: { label: string; rows: Row[] }[] = [];
  for (const row of shown) {
    const label = bucketOf(row.item.message.sentAt ?? row.item.message.createdAt, now);
    const last = buckets.at(-1);
    if (last && last.label === label) last.rows.push(row);
    else buckets.push({ label, rows: [row] });
  }
  const moveTargets = [
    ...STANDARD_FOLDERS.filter((folder) => folder.key !== "drafts" && folder.key !== place.folder),
    ...folders.filter((folder) => `f:${folder.id}` !== place.folder).map((folder) => ({ key: `f:${folder.id}`, label: folder.name })),
  ];
  const listId = "mail-list-form";
  const noun = view === "conversations" ? (rows.length === 1 ? "conversation" : "conversations") : rows.length === 1 ? "message" : "messages";
  const at = { ...place, page };

  return (
    <section class="mail-list" aria-label={folderLabel(place.folder)}>
      <div class="mail-list-head">
        <div class="mail-list-title">
          <div>
            <h2>{folderLabel(place.folder)}</h2>
            <p class="mail-list-count">
              {rows.length} {noun}
              {rows.length > MAIL_PAGE_SIZE ? ` · showing ${from + 1}–${from + shown.length}` : ""}
              {place.query ? ` matching “${place.query}”` : ""}
            </p>
          </div>
          <a class="mail-icon-btn" href={placeHref(at, { m: selected })} title="Check for new mail" aria-label="Check for new mail">
            <Ico name="refresh" />
          </a>
        </div>
        <div class="mail-tabs">
          {place.folder !== "drafts" ? (
            <span class="mail-views" role="group" aria-label="Show">
              {(["conversations", "messages"] as const).map((one) => (
                <a href={placeHref(place, { view: one, m: null })} aria-current={view === one ? "page" : undefined}>
                  {one === "conversations" ? "Conversations" : "Messages"}
                </a>
              ))}
            </span>
          ) : (
            <span />
          )}
          <span class="mail-filter" role="group" aria-label="Which">
            {(["all", "unread", "flagged"] as const).map((filter) => (
              <a href={placeHref(place, { filter, m: null })} aria-current={place.filter === filter ? "page" : undefined}>
                {filter === "all" ? "All" : filter === "unread" ? "Unread" : "Flagged"}
              </a>
            ))}
          </span>
        </div>
      </div>

      {own ? (
        <details class="mail-manage-folder">
          <summary>Folder options</summary>
          <form method="post" action={`${place.base}/${place.box.id}/folders/${own.id}/rename`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="text" name="name" value={own.name} maxlength={40} required autocomplete="off" />
            <button class="btn small ghost" type="submit">
              Rename
            </button>
          </form>
          <form method="post" action={`${place.base}/${place.box.id}/folders/${own.id}/delete`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <button class="btn small ghost danger" type="submit">
              Delete folder
            </button>
            <span class="muted small">What's in it goes back to the Inbox.</span>
          </form>
        </details>
      ) : null}

      {place.folder === "deleted" && items.length > 0 ? (
        <form class="mail-empty-bin" method="post" action={`${place.base}/${place.box.id}/empty`}>
          <input type="hidden" name="_csrf" value={csrf} />
          <span class="muted small">Messages here go for good after 30 days.</span>
          <button class="btn small ghost danger" type="submit">
            Empty Deleted Items
          </button>
        </form>
      ) : null}

      {items.length === 0 ? (
        <div class="mail-nothing">
          <span class="mail-nothing-ico" aria-hidden="true">
            <Ico name={FOLDER_ICON[place.folder] ?? "folder"} />
          </span>
          <p>{place.query ? "Nothing here matches that." : place.filter !== "all" ? `Nothing ${place.filter} here.` : "Nothing here."}</p>
        </div>
      ) : (
        <form id={listId} class="mail-list-form" method="post" action={`${place.base}/${place.box.id}/act`}>
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="back" value={placeHref(at, { m: selected })} />
          <div class="mail-bulk">
            <label class="mail-select-all">
              <input type="checkbox" data-select-all aria-label="Select everything on this page" />
              <span data-selected-count>Select</span>
            </label>
            <span class="mail-bulk-actions">
              <button class="mail-icon-btn" type="submit" name="do" value="read" title="Mark read" aria-label="Mark read">
                <Ico name="read" />
              </button>
              <button class="mail-icon-btn" type="submit" name="do" value="unread" title="Mark unread" aria-label="Mark unread">
                <Ico name="unread" />
              </button>
              {place.folder === "deleted" ? (
                <button class="mail-icon-btn" type="submit" name="do" value="restore" title="Restore" aria-label="Restore">
                  <Ico name="inbox" />
                </button>
              ) : place.folder !== "archive" && place.folder !== "drafts" ? (
                <button class="mail-icon-btn" type="submit" name="do" value="archive" title="Archive" aria-label="Archive">
                  <Ico name="archive" />
                </button>
              ) : null}
              <button class="mail-icon-btn danger" type="submit" name="do" value="delete" title={place.folder === "deleted" ? "Delete for good" : "Delete"} aria-label="Delete">
                <Ico name="deleted" />
              </button>
              {place.folder !== "drafts" && moveTargets.length > 0 ? (
                <span class="mail-move">
                  <select name="to" aria-label="Move to">
                    {moveTargets.map((folder) => (
                      <option value={folderSlug(folder.key)}>{folder.label}</option>
                    ))}
                  </select>
                  <button class="btn small ghost" type="submit" name="do" value="move">
                    Move
                  </button>
                </span>
              ) : null}
            </span>
          </div>
          <div class="mail-scroll">
            {buckets.map((bucket) => (
              <details class="mail-bucket" open>
                <summary>
                  <Ico name="chevron" />
                  <span>{bucket.label}</span>
                  <span class="mail-bucket-n">{bucket.rows.length}</span>
                </summary>
                <ul class="mail-rows">
                  {bucket.rows.map((row) => {
                    const { item } = row;
                    const message = item.message;
                    const open = row.ids.includes(selected ?? -1);
                    const classes = ["mail-row", row.unread ? "unread" : "", open ? "selected" : ""].filter(Boolean).join(" ");
                    const href =
                      place.folder === "drafts" ? placeHref(at, { compose: "draft", of: item.id }) : placeHref(at, { m: item.id });
                    return (
                      <li class={classes}>
                        <input type="checkbox" name="ids" value={row.ids.join(",")} aria-label={`Select ${message.subject || "(no subject)"}`} />
                        <a href={href} aria-current={open ? "true" : undefined}>
                          <span class="mail-row-top">
                            <span class="mail-from">{rowName(place, message)}</span>
                            <span class="mail-when">
                              <RowTime ms={message.sentAt ?? message.createdAt} now={now} />
                            </span>
                          </span>
                          <span class="mail-row-subject">
                            {message.importance === "high" ? <span class="mail-high" title="High importance">!</span> : null}
                            {row.flagged ? <span class="mail-flag" title="Flagged">⚑</span> : null}
                            <span class="mail-subject-text">{message.subject || "(no subject)"}</span>
                            {row.count > 1 ? <span class="mail-thread-n">{row.count} messages</span> : null}
                          </span>
                          <span class="mail-row-preview">{preview(message.body)}</span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </details>
            ))}
          </div>
          {pages > 1 ? (
            <nav class="mail-pages" aria-label="Pages">
              <span class="muted small">
                {from + 1}–{from + shown.length} of {rows.length}
              </span>
              <span class="mail-page-links">
                {page > 1 ? (
                  <a href={placeHref(place, { page: page - 1, m: null })} aria-label="Newer">
                    ‹
                  </a>
                ) : (
                  <span class="off">‹</span>
                )}
                {pageNumbers(page, pages).map((n) =>
                  n === null ? (
                    <span class="gap">…</span>
                  ) : (
                    <a href={placeHref(place, { page: n, m: null })} aria-current={n === page ? "page" : undefined}>
                      {n}
                    </a>
                  ),
                )}
                {page < pages ? (
                  <a href={placeHref(place, { page: page + 1, m: null })} aria-label="Older">
                    ›
                  </a>
                ) : (
                  <span class="off">›</span>
                )}
              </span>
            </nav>
          ) : null}
        </form>
      )}
    </section>
  );
};

// --- The right pane -----------------------------------------------------------

/** Who it went to, a name each, with the address on hover. */
const People: FC<{ label: string; message: MailMessage; cc: boolean }> = ({ label, message, cc }) => {
  const people = message.recipients.filter((recipient) => recipient.cc === cc);
  return people.length > 0 ? (
    <p class="mail-people">
      <span class="muted">{label}</span>
      {people.map((person) => (
        <span class="mail-person" title={person.address ? nameAndAddress(person.name, person.address) : person.name}>
          {person.name}
        </span>
      ))}
    </p>
  ) : null;
};

const Body: FC<{ text: string }> = ({ text }) => (
  <div class="mail-body" dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(text) || "<p class=\"muted\">No words.</p>" }} />
);

/** One small form per button: the reading pane's toolbar. */
const Act: FC<{ place: MailPlace; item: ItemWithMessage; csrf: string; action: string; label: string; back?: string; danger?: boolean }> = ({
  place,
  item,
  csrf,
  action,
  label,
  back,
  danger,
}) => (
  <form method="post" action={`${place.base}/${place.box.id}/act`}>
    <input type="hidden" name="_csrf" value={csrf} />
    <input type="hidden" name="ids" value={String(item.id)} />
    <input type="hidden" name="back" value={back ?? placeHref(place, { m: item.id })} />
    <button class={danger ? "btn small ghost danger" : "btn small ghost"} type="submit" name="do" value={action}>
      {label}
    </button>
  </form>
);

const ReadingPane: FC<{
  place: MailPlace;
  item: ItemWithMessage;
  earlier: MailMessage[];
  csrf: string;
  canReply: boolean;
}> = ({ place, item, earlier, csrf, canReply }) => {
  const message = item.message;
  const list = placeHref(place, { m: null });
  return (
    <article class="mail-read" aria-label={message.subject}>
      <p class="mail-back">
        <a href={list}>← {folderLabel(place.folder)}</a>
      </p>
      <div class="mail-toolbar">
        {canReply ? (
          <>
            <a class="btn small" href={placeHref(place, { compose: "reply", of: item.id })}>
              ↩ Reply
            </a>
            <a class="btn small ghost" href={placeHref(place, { compose: "replyall", of: item.id })}>
              ↩↩ Reply all
            </a>
            <a class="btn small ghost" href={placeHref(place, { compose: "forward", of: item.id })}>
              ↪ Forward
            </a>
          </>
        ) : null}
        {place.folder === "deleted" ? (
          <Act place={place} item={item} csrf={csrf} action="restore" label="Restore" back={list} />
        ) : place.folder !== "archive" ? (
          <Act place={place} item={item} csrf={csrf} action="archive" label="Archive" back={list} />
        ) : null}
        <Act place={place} item={item} csrf={csrf} action="delete" label={place.folder === "deleted" ? "Delete for good" : "Delete"} back={list} danger />
        <Act place={place} item={item} csrf={csrf} action={item.flagged ? "unflag" : "flag"} label={item.flagged ? "⚑ Unflag" : "⚑ Flag"} />
        <Act place={place} item={item} csrf={csrf} action="unread" label="Mark unread" back={list} />
      </div>

      <h2 class="mail-subject">
        {message.importance === "high" ? <span class="mail-high" title="High importance">!</span> : null}
        {message.subject || "(no subject)"}
      </h2>
      <div class="mail-head">
        <span class="mail-avatar" aria-hidden="true">
          {initials(message.fromName)}
        </span>
        <div>
          <p class="mail-sender">
            <b>{message.fromName}</b> <span class="muted">&lt;{message.fromAddress}&gt;</span>
          </p>
          <People label="To" message={message} cc={false} />
          <People label="Cc" message={message} cc={true} />
        </div>
        <span class="mail-when">
          <FullTime ms={message.sentAt ?? message.createdAt} />
        </span>
      </div>

      {earlier.length > 0 ? (
        <details class="mail-thread">
          <summary>
            {earlier.length === 1 ? "1 earlier message" : `${earlier.length} earlier messages`} in this conversation
          </summary>
          {earlier.map((other) => (
            <div class="mail-thread-item">
              <p>
                <b>{other.fromName}</b> · <FullTime ms={other.sentAt ?? other.createdAt} />
              </p>
              <Body text={other.body} />
            </div>
          ))}
        </details>
      ) : null}

      <Body text={message.body} />
    </article>
  );
};

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join("") || "?"
  );
}

const COMPOSE_TITLES: Record<ComposeMode, string> = {
  new: "New message",
  reply: "Reply",
  replyall: "Reply all",
  forward: "Forward",
  draft: "Draft",
};

export const ComposePane: FC<{
  place: MailPlace;
  mode: ComposeMode;
  start: Composed;
  csrf: string;
  token: string;
  book: Mailbox[];
  /** A note for outsiders about who they can write to. */
  note?: string;
  /** Why the last send was refused, when the form comes straight back. */
  error?: string;
}> = ({ place, mode, start, csrf, token, book, note, error }) => (
  <section class="mail-compose" aria-label={COMPOSE_TITLES[mode]}>
    <p class="mail-back">
      <a href={placeHref(place, { m: null })}>← {folderLabel(place.folder)}</a>
    </p>
    <h2>{COMPOSE_TITLES[mode]}</h2>
    <p class="muted small mail-from-line">
      From {nameAndAddress(place.box.displayName, place.box.address)}
    </p>
    {note ? <p class="muted small">{note}</p> : null}
    {error ? (
      <p class="mail-error" role="alert">
        {error}
      </p>
    ) : null}
    <form method="post" action={`${place.base}/${place.box.id}/send`} class="stacked">
      <input type="hidden" name="_csrf" value={csrf} />
      <input type="hidden" name="_action" value={token} />
      <input type="hidden" name="in_reply_to" value={start.inReplyTo ? String(start.inReplyTo) : ""} />
      <input type="hidden" name="draft" value={start.draftItemId ? String(start.draftItemId) : ""} />
      <input type="hidden" name="back" value={placeHref(place, { m: null })} />
      <label>
        To
        <input type="text" name="to" value={start.to} list="mail-book" autocomplete="off" data-recipients placeholder="A name or an address; separate several with ;" />
      </label>
      <label>
        Cc
        <input type="text" name="cc" value={start.cc} list="mail-book" autocomplete="off" data-recipients placeholder="Anybody else to keep in the loop" />
      </label>
      <datalist id="mail-book">
        {book.map((box) => (
          <option value={nameAndAddress(box.displayName, box.address)} />
        ))}
      </datalist>
      <label>
        Subject
        <input type="text" name="subject" value={start.subject} maxlength={150} autocomplete="off" />
      </label>
      <label>
        Message <span class="muted">(Discord's markdown works: **bold**, *italic*, lists, &gt; quotes)</span>
        <textarea data-markdown name="body" rows={14} maxlength={10000}>
          {start.body}
        </textarea>
      </label>
      <label class="inline">
        <input type="checkbox" name="importance" value="high" checked={start.importance === "high" ? true : undefined} /> High importance
      </label>
      <div class="mail-compose-actions">
        <button class="btn" type="submit" name="do" value="send">
          Send
        </button>
        <button class="btn ghost" type="submit" name="do" value="draft">
          Save draft
        </button>
        <a class="btn ghost" href={placeHref(place, { m: null })}>
          {start.draftItemId ? "Close" : "Discard"}
        </a>
      </div>
    </form>
  </section>
);

// --- The page ----------------------------------------------------------------

export const MailPage: FC<{
  place: MailPlace;
  boxes: Mailbox[];
  folders: MailFolder[];
  unread: Map<string, number>;
  counts: Map<string, number>;
  items: ItemWithMessage[];
  selected: ItemWithMessage | null;
  earlier: MailMessage[];
  compose: { mode: ComposeMode; start: Composed; token: string; book: Mailbox[]; note?: string; error?: string } | null;
  csrf: string;
  setupHref: string | null;
  /** Something for the right pane instead of a message, like the mailbox's settings. */
  side?: MailSide;
  /** Unread in each mailbox's Inbox, for the ones listed that aren't open. */
  inboxUnread?: Map<number, number>;
  now: number;
}> = ({ place, boxes, folders, unread, counts, items, selected, earlier, compose, csrf, setupHref, side, inboxUnread, now }) => {
  const open = Boolean(selected || compose || side);
  const newHref = placeHref(place, { compose: "new", m: null });
  const inboxNew = unread.get("inbox") ?? 0;
  return (
    <div class="mail-shell">
      <header class="mail-top">
        <span class="mail-brand">
          <Ico name="mail" /> Mail
        </span>
        <form class="mail-search" method="get" action={placeHref({ ...place, filter: "all", query: "" }, { page: 1 })} role="search">
          {place.filter !== "all" ? <input type="hidden" name="f" value={place.filter} /> : null}
          {place.view === "messages" ? <input type="hidden" name="v" value="messages" /> : null}
          <Ico name="search" />
          <input type="search" name="q" value={place.query} placeholder={`Search ${folderLabel(place.folder)}`} maxlength={80} autocomplete="off" aria-label={`Search ${folderLabel(place.folder)}`} />
        </form>
        <span class="mail-top-end">
          <a class="mail-icon-btn" href={`${place.base}/${place.box.id}/options`} title="Mailbox settings" aria-label="Mailbox settings">
            <Ico name="gear" />
          </a>
          <span class="mail-avatar small" title={nameAndAddress(place.box.displayName, place.box.address)} aria-hidden="true">
            {initials(place.box.displayName)}
          </span>
        </span>
      </header>
      <div class="mail-actions">
        <a class="btn mail-new" href={newHref}>
          <Ico name="drafts" /> New message
        </a>
        <span class="mail-total">{inboxNew > 0 ? `${inboxNew} unread in ${place.box.displayName}'s Inbox` : `${place.box.displayName}: nothing unread`}</span>
      </div>
    <div class={open ? "mail is-open" : "mail"}>
      <FolderPane place={place} boxes={boxes} folders={folders} unread={unread} counts={counts} inboxUnread={inboxUnread ?? new Map()} csrf={csrf} setupHref={setupHref} />
      <ListPane place={place} items={items} selected={selected?.id ?? null} folders={folders} csrf={csrf} now={now} />
      <div class="mail-pane">
        {compose ? (
          <ComposePane
            place={place}
            mode={compose.mode}
            start={compose.start}
            csrf={csrf}
            token={compose.token}
            book={compose.book}
            note={compose.note}
            error={compose.error}
          />
        ) : selected ? (
          <ReadingPane place={place} item={selected} earlier={earlier} csrf={csrf} canReply={selected.message.sentAt !== null} />
        ) : side ? (
          side
        ) : (
          <div class="mail-idle">
            <span class="mail-idle-ico" aria-hidden="true">
              <Ico name="read" />
            </span>
            <h3>Select a message to read</h3>
            <p>Choose a conversation, or start a new message.</p>
            <a href={newHref}>New message →</a>
          </div>
        )}
      </div>
    </div>
    </div>
  );
};

/** The mailbox's own settings, in the right pane. */
export const MailboxOptions: FC<{ place: MailPlace; csrf: string; alertsPossible: boolean }> = ({ place, csrf, alertsPossible }) => (
  <section class="mail-compose" aria-label="Mailbox settings">
    <p class="mail-back">
      <a href={placeHref(place, { m: null })}>← {folderLabel(place.folder)}</a>
    </p>
    <h2>Mailbox settings</h2>
    <p class="muted small">{nameAndAddress(place.box.displayName, place.box.address)}</p>
    <form method="post" action={`${place.base}/${place.box.id}/options`} class="stacked">
      <input type="hidden" name="_csrf" value={csrf} />
      <label>
        Signature <span class="muted">(added to the bottom of every new message)</span>
        <textarea data-markdown name="signature" rows={5} maxlength={500}>
          {place.box.signature ?? ""}
        </textarea>
      </label>
      {alertsPossible ? (
        <label class="inline">
          <input type="hidden" name="notify" value="0" />
          <input type="checkbox" name="notify" value="1" checked={place.box.notify ? true : undefined} /> DM me on Discord when new mail
          comes in (who it's from and the subject, never what it says)
        </label>
      ) : null}
      <button class="btn" type="submit">
        Save
      </button>
    </form>
  </section>
);

/** Nobody to read mail as yet. */
export const NoMailbox: FC<{ setupHref: string | null }> = ({ setupHref }) => (
  <div class="mail-none">
    <h1>Mail</h1>
    <p class="sub">
      Mail comes with a personnel file: once you're on the books with a character's name, your mailbox opens here. Team
      mailboxes open to the positions they're set up for.
    </p>
    {setupHref ? (
      <p>
        <a class="btn" href={setupHref}>
          Set up mail
        </a>
      </p>
    ) : null}
  </div>
);

// --- Setup, for whoever holds the configuration -------------------------------

export const MailTabs: FC<{ on: "mail" | "setup" }> = ({ on }) => (
  <nav class="tabs" aria-label="Mail">
    <a href="/mail" aria-current={on === "mail" ? "page" : undefined}>
      Mail
    </a>
    <a href="/mail/setup" aria-current={on === "setup" ? "page" : undefined}>
      Setup
    </a>
  </nav>
);

const ChannelPick: FC<{ value: string | null; channels: Choice[] }> = ({ value, channels }) => (
  <select name="alert_channel_id">
    <option value="">No channel</option>
    {value && !channels.some((channel) => channel.id === value) ? (
      <option value={value} selected>
        Not in this server any more ({value})
      </option>
    ) : null}
    {channels.map((channel) => (
      <option value={channel.id} selected={channel.id === value ? true : undefined}>
        {channel.group ? `${channel.group} › ` : ""}#{channel.label}
      </option>
    ))}
  </select>
);

const PositionPicks: FC<{ positions: string[]; ticked: string[] }> = ({ positions, ticked }) => (
  <div class="picks">
    <input type="hidden" name="positions" value="" />
    {positions.map((position) => (
      <label class="chip">
        <input type="checkbox" name="positions" value={position} checked={ticked.includes(position) ? true : undefined} />
        <span class="mark" aria-hidden="true" />
        <span>{position}</span>
      </label>
    ))}
  </div>
);

/** Positions to tick for a group, with everybody on the books as one more. */
const GroupPicks: FC<{ name: string; positions: string[]; ticked: string[]; everyone: string }> = ({ name, positions, ticked, everyone }) => (
  <div class="picks">
    <input type="hidden" name={name} value="" />
    <label class="chip">
      <input type="checkbox" name={name} value="*" checked={ticked.includes("*") ? true : undefined} />
      <span class="mark" aria-hidden="true" />
      <span>{everyone}</span>
    </label>
    {positions.map((position) => (
      <label class="chip">
        <input type="checkbox" name={name} value={position} checked={ticked.includes(position) ? true : undefined} />
        <span class="mark" aria-hidden="true" />
        <span>{position}</span>
      </label>
    ))}
  </div>
);

const GroupForm: FC<{ group: { box: Mailbox; members: string[]; senders: string[] } | null; positions: string[]; staffDomain: string; csrf: string }> = ({
  group,
  positions,
  staffDomain,
  csrf,
}) => (
  <form method="post" action={group ? `/mail/setup/groups/${group.box.id}` : "/mail/setup/groups"} class="stacked">
    <input type="hidden" name="_csrf" value={csrf} />
    <label>
      Address, before the @{group ? group.box.address.split("@")[1] : staffDomain}
      <input type="text" name="local" value={group ? group.box.address.split("@")[0] : ""} required maxlength={40} placeholder="allstaff" autocomplete="off" />
    </label>
    <label>
      Name
      <input type="text" name="display_name" value={group?.box.displayName ?? ""} required maxlength={60} placeholder="All staff" autocomplete="off" />
    </label>
    <label>
      Goes to
      <GroupPicks name="members" positions={positions} ticked={group?.members ?? []} everyone="Everybody on the books" />
      <span class="muted">Whoever holds these now, a second job included. People who join or leave are in or out from the next message.</span>
    </label>
    <label>
      Who can send to it
      <GroupPicks name="senders" positions={positions} ticked={group?.senders ?? []} everyone="Anybody on the books" />
      <span class="muted">The board always can. Nobody writing from the website can.</span>
    </label>
    <button class="btn" type="submit">
      {group ? "Save" : "Make it"}
    </button>
  </form>
);

export const MailSetup: FC<{
  staffDomain: string;
  domainSetting: string;
  guestDomain: string;
  teams: { box: Mailbox; positions: string[] }[];
  groups: { box: Mailbox; members: string[]; senders: string[]; reach: number }[];
  positions: string[];
  channels: Choice[];
  csrf: string;
}> = ({ staffDomain, domainSetting, guestDomain, teams, groups, positions, channels, csrf }) => (
  <div class="mail-setup">
    <h1>Mail</h1>
    <MailTabs on="setup" />
    <p class="sub">
      In-character mail between staff, our teams, and people from outside on the website. Nothing here is real email:
      it never leaves this site.
    </p>

    <section class="manage">
      <h2>Addresses</h2>
      <form method="post" action="/mail/setup/domains" class="stacked">
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          Staff and teams
          <span class="muted">
            Leave it empty to make it from the organisation's name. Now: <b>first.last@{staffDomain}</b>
          </span>
          <input type="text" name="staff" value={domainSetting} placeholder={staffDomain} autocomplete="off" />
        </label>
        <label>
          Everybody else, on the website
          <span class="muted">
            Now: <b>first.last@{guestDomain}</b>
          </span>
          <input type="text" name="guest" value={guestDomain} required autocomplete="off" />
        </label>
        <p class="muted small">Changing a domain moves every address onto it. What's before the @ stays the same.</p>
        <button class="btn" type="submit">
          Save
        </button>
      </form>
    </section>

    <h2>Team mailboxes</h2>
    <p class="muted">
      Shared by a team, like hr@ or info@. Everybody in the positions ticked can open one, read what's come in, and
      send as the team. The board and Config can open them all. Who sent what as a team is kept in the audit log.
    </p>
    {teams.map(({ box, positions: ticked }) => (
      <details class="manage mail-team">
        <summary>
          <b>{box.displayName}</b> <span class="muted">{box.address}</span>
          <span class="muted small"> · {ticked.length ? ticked.join(", ") : "the board and Config only"}</span>
        </summary>
        <form method="post" action={`/mail/setup/teams/${box.id}`} class="stacked">
          <input type="hidden" name="_csrf" value={csrf} />
          <label>
            Address, before the @{box.address.split("@")[1]}
            <input type="text" name="local" value={box.address.split("@")[0]} required maxlength={40} autocomplete="off" />
          </label>
          <label>
            Name
            <input type="text" name="display_name" value={box.displayName} required maxlength={60} autocomplete="off" />
          </label>
          <label>
            Who can open it
            <PositionPicks positions={positions} ticked={ticked} />
          </label>
          <label>
            Post a short notice of new mail in
            <ChannelPick value={box.alertChannelId} channels={channels} />
          </label>
          <button class="btn" type="submit">
            Save
          </button>
        </form>
        <form method="post" action={`/mail/setup/teams/${box.id}/delete`} class="inline-form">
          <input type="hidden" name="_csrf" value={csrf} />
          <label class="inline">
            <input type="checkbox" name="confirm" value="1" required /> Delete it, and all its mail
          </label>
          <button class="btn small ghost danger" type="submit">
            Delete
          </button>
        </form>
      </details>
    ))}

    <section class="manage">
      <h2>Open a team mailbox</h2>
      <form method="post" action="/mail/setup/teams" class="stacked">
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          Address, before the @{staffDomain}
          <input type="text" name="local" required maxlength={40} placeholder="hr" autocomplete="off" />
        </label>
        <label>
          Name
          <input type="text" name="display_name" required maxlength={60} placeholder="Human Resources" autocomplete="off" />
        </label>
        <label>
          Who can open it
          <PositionPicks positions={positions} ticked={[]} />
        </label>
        <label>
          Post a short notice of new mail in
          <ChannelPick value={null} channels={channels} />
        </label>
        <button class="btn" type="submit">
          Open it
        </button>
      </form>
    </section>

    <h2>Distribution groups</h2>
    <p class="muted">
      An address that sends to everybody in some positions at once, like allstaff@ or managers@. Nobody reads mail as the
      group: what's sent to it lands in each member's own Inbox, with the group on the To line. Only the positions you pick
      can send to it; the board always can. A reply to everyone goes back through the group, so the same rule applies.
    </p>
    {groups.map((group) => {
      const goes = group.members.includes("*") ? "everybody on the books" : group.members.join(", ");
      const sends = group.senders.includes("*") ? "anybody on the books" : group.senders.length ? `${group.senders.join(", ")} and the board` : "the board";
      return (
        <details class="manage mail-team">
          <summary>
            <b>{group.box.displayName}</b> <span class="muted">{group.box.address}</span>
            <span class="muted small">
              {" "}
              · to {goes} ({group.reach === 1 ? "1 person" : `${group.reach} people`}) · from {sends}
            </span>
          </summary>
          <GroupForm group={group} positions={positions} staffDomain={staffDomain} csrf={csrf} />
          <form method="post" action={`/mail/setup/groups/${group.box.id}/delete`} class="inline-form">
            <input type="hidden" name="_csrf" value={csrf} />
            <label class="inline">
              <input type="checkbox" name="confirm" value="1" required /> Remove the group (mail already sent through it stays)
            </label>
            <button class="btn small ghost danger" type="submit">
              Remove
            </button>
          </form>
        </details>
      );
    })}
    <section class="manage">
      <h2>Make a distribution group</h2>
      <GroupForm group={null} positions={positions} staffDomain={staffDomain} csrf={csrf} />
    </section>
  </div>
);
