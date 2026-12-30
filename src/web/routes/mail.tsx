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
  recipientLine,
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

/** Where a page of mail is: the mailbox, the folder, and what's picked in it. */
export interface MailPlace {
  base: string;
  box: Mailbox;
  folder: string;
  filter: ListFilter;
  query: string;
}

/** A folder's address, keeping the search and filter unless told otherwise. */
export function placeHref(place: MailPlace, change: Partial<{ folder: string; m: number | null; filter: ListFilter; query: string; compose: string; of: number }> = {}): string {
  const folder = change.folder ?? place.folder;
  const params = new URLSearchParams();
  const sameFolder = folder === place.folder;
  const filter = change.filter ?? (sameFolder ? place.filter : "all");
  const query = change.query ?? (sameFolder ? place.query : "");
  if (filter !== "all") params.set("f", filter);
  if (query) params.set("q", query);
  if (change.m) params.set("m", String(change.m));
  if (change.compose) params.set("compose", change.compose);
  if (change.of) params.set("of", String(change.of));
  const search = params.toString();
  return `${place.base}/${place.box.id}/${folderSlug(folder)}${search ? `?${search}` : ""}`;
}

const DAY = 86_400_000;

/** Today, Yesterday, Earlier this week, or Older, in UTC like every time here. */
function bucketOf(ms: number, now: number): string {
  const today = Math.floor(now / DAY);
  const day = Math.floor(ms / DAY);
  if (day >= today) return "Today";
  if (day === today - 1) return "Yesterday";
  // The week starts on Monday.
  const weekday = (new Date(now).getUTCDay() + 6) % 7;
  if (day >= today - weekday) return "Earlier this week";
  return "Older";
}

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
function preview(body: string): string {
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

const FolderPane: FC<{
  place: MailPlace;
  boxes: Mailbox[];
  folders: MailFolder[];
  unread: Map<string, number>;
  counts: Map<string, number>;
  csrf: string;
  setupHref: string | null;
}> = ({ place, boxes, folders, unread, counts, csrf, setupHref }) => (
  <nav class="mail-folders" aria-label="Folders">
    {boxes.length > 1 ? (
      <div class="mail-boxes">
        {boxes.map((box) => (
          <a
            href={`${place.base}/${box.id}/inbox`}
            aria-current={box.id === place.box.id ? "page" : undefined}
            title={box.address}
          >
            <span class="mail-box-name">{box.displayName}</span>
            <span class="mail-box-address">{box.address}</span>
          </a>
        ))}
      </div>
    ) : (
      <p class="mail-me">
        <b>{place.box.displayName}</b>
        <span>{place.box.address}</span>
      </p>
    )}
    <a class="btn mail-new" href={placeHref(place, { compose: "new", m: null })}>
      ✉ New mail
    </a>
    <ul class="mail-folder-list">
      {STANDARD_FOLDERS.map((folder) => {
        // Drafts count what's there; everything else counts what's unread.
        const n = folder.key === "drafts" ? (counts.get("drafts") ?? 0) : (unread.get(folder.key) ?? 0);
        return (
          <li>
            <a href={placeHref(place, { folder: folder.key, m: null })} aria-current={place.folder === folder.key ? "page" : undefined}>
              <span>{folder.label}</span>
              {n > 0 ? <b class="mail-count">{n}</b> : null}
            </a>
          </li>
        );
      })}
      {folders.map((folder) => {
        const key = `f:${folder.id}`;
        const n = unread.get(key) ?? 0;
        return (
          <li>
            <a href={placeHref(place, { folder: key, m: null })} aria-current={place.folder === key ? "page" : undefined}>
              <span>{folder.name}</span>
              {n > 0 ? <b class="mail-count">{n}</b> : null}
            </a>
          </li>
        );
      })}
    </ul>
    <details class="mail-newfolder">
      <summary>+ New folder</summary>
      <form method="post" action={`${place.base}/${place.box.id}/folders`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="text" name="name" maxlength={40} required placeholder="Folder name" autocomplete="off" />
        <button class="btn small" type="submit">
          Make it
        </button>
      </form>
    </details>
    <p class="mail-foot">
      <a href={`${place.base}/${place.box.id}/options`}>⚙ Mailbox settings</a>
      {setupHref ? <a href={setupHref}>Set up mail</a> : null}
    </p>
  </nav>
);

// --- The middle pane ----------------------------------------------------------

const ListPane: FC<{
  place: MailPlace;
  items: ItemWithMessage[];
  selected: number | null;
  folders: MailFolder[];
  csrf: string;
  now: number;
}> = ({ place, items, selected, folders, csrf, now }) => {
  const own = place.folder.startsWith("f:") ? folders.find((folder) => `f:${folder.id}` === place.folder) ?? null : null;
  const buckets: { label: string; rows: ItemWithMessage[] }[] = [];
  for (const item of items) {
    const label = bucketOf(item.message.sentAt ?? item.message.createdAt, now);
    const last = buckets.at(-1);
    if (last && last.label === label) last.rows.push(item);
    else buckets.push({ label, rows: [item] });
  }
  const moveTargets = [
    ...STANDARD_FOLDERS.filter((folder) => folder.key !== "drafts" && folder.key !== place.folder),
    ...folders.filter((folder) => `f:${folder.id}` !== place.folder).map((folder) => ({ key: `f:${folder.id}`, label: folder.name })),
  ];
  const listId = "mail-list-form";

  return (
    <section class="mail-list" aria-label={folderLabel(place.folder)}>
      <div class="mail-list-head">
        <h2>{folderLabel(place.folder)}</h2>
        <form class="mail-search" method="get" action={placeHref({ ...place, filter: "all", query: "" })}>
          {place.filter !== "all" ? <input type="hidden" name="f" value={place.filter} /> : null}
          <input type="search" name="q" value={place.query} placeholder="Search this folder" maxlength={80} autocomplete="off" />
        </form>
        <div class="mail-filter">
          {(["all", "unread", "flagged"] as const).map((filter) => (
            <a href={placeHref(place, { filter, m: null })} aria-current={place.filter === filter ? "page" : undefined}>
              {filter === "all" ? "All" : filter === "unread" ? "Unread" : "Flagged"}
            </a>
          ))}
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
        <p class="mail-nothing">
          {place.query ? "Nothing here matches that." : place.filter !== "all" ? `Nothing ${place.filter} here.` : "Nothing here."}
        </p>
      ) : (
        <form id={listId} method="post" action={`${place.base}/${place.box.id}/act`}>
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="back" value={placeHref(place, { m: selected })} />
          <div class="mail-bulk">
            <button class="btn small ghost" type="submit" name="do" value="read">
              Mark read
            </button>
            {place.folder === "deleted" ? (
              <button class="btn small ghost" type="submit" name="do" value="restore">
                Restore
              </button>
            ) : place.folder !== "archive" && place.folder !== "drafts" ? (
              <button class="btn small ghost" type="submit" name="do" value="archive">
                Archive
              </button>
            ) : null}
            <button class="btn small ghost" type="submit" name="do" value="delete">
              Delete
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
          </div>
          {buckets.map((bucket) => (
            <>
              <p class="mail-bucket">{bucket.label}</p>
              <ul class="mail-rows">
                {bucket.rows.map((item) => {
                  const message = item.message;
                  const classes = ["mail-row", item.readAt ? "" : "unread", item.id === selected ? "selected" : ""]
                    .filter(Boolean)
                    .join(" ");
                  const href =
                    place.folder === "drafts"
                      ? placeHref(place, { compose: "draft", of: item.id })
                      : placeHref(place, { m: item.id });
                  return (
                    <li class={classes}>
                      <input type="checkbox" name="ids" value={String(item.id)} aria-label={`Select ${message.subject}`} />
                      <a href={href} aria-current={item.id === selected ? "true" : undefined}>
                        <span class="mail-row-top">
                          <span class="mail-from">{rowName(place, message)}</span>
                          <span class="mail-when">
                            <RowTime ms={message.sentAt ?? message.createdAt} now={now} />
                          </span>
                        </span>
                        <span class="mail-row-subject">
                          {message.importance === "high" ? <span class="mail-high" title="High importance">!</span> : null}
                          {item.flagged ? <span class="mail-flag" title="Flagged">⚑</span> : null}
                          <span>{message.subject || "(no subject)"}</span>
                        </span>
                        <span class="mail-row-preview">{preview(message.body)}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </>
          ))}
        </form>
      )}
    </section>
  );
};

// --- The right pane -----------------------------------------------------------

const People: FC<{ label: string; message: MailMessage; cc: boolean }> = ({ label, message, cc }) => {
  const line = recipientLine(message.recipients, cc);
  return line ? (
    <p class="mail-people">
      <span class="muted">{label}</span> {line}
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
  now: number;
}> = ({ place, boxes, folders, unread, counts, items, selected, earlier, compose, csrf, setupHref, side, now }) => {
  const open = Boolean(selected || compose || side);
  return (
    <div class={open ? "mail is-open" : "mail"}>
      <FolderPane place={place} boxes={boxes} folders={folders} unread={unread} counts={counts} csrf={csrf} setupHref={setupHref} />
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
            <span aria-hidden="true">✉</span>
            <p>Pick a message to read it.</p>
          </div>
        )}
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

export const MailSetup: FC<{
  staffDomain: string;
  domainSetting: string;
  guestDomain: string;
  teams: { box: Mailbox; positions: string[] }[];
  positions: string[];
  channels: Choice[];
  csrf: string;
}> = ({ staffDomain, domainSetting, guestDomain, teams, positions, channels, csrf }) => (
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
  </div>
);
