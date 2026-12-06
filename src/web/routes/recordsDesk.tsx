import type { FC } from "hono/jsx";
import { Empty, Tag } from "../layout.js";
import { text, valuesFor, type Draft } from "../drafts.js";
import type { Notice } from "../../db/recordsDeskStore.js";
import {
  NOTICE_CATEGORIES,
  NOTICE_KINDS,
  NOTICE_KIND_META,
  isNoticeKind,
  noticeFooter,
  noticeHeading,
  noticeSummary,
  type NoticeCategory,
} from "../../recordsDesk.js";

/** The Records Desk: the list of notices, one notice, and adding one. */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2 November 2026", the way a notice is dated. UTC, like every record here. */
function longDate(ms: number): string {
  const at = new Date(ms);
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
}

const metaOf = (notice: Notice) => (isNoticeKind(notice.kind) ? NOTICE_KIND_META[notice.kind] : NOTICE_KIND_META.notice);

function deskHref(category: NoticeCategory | null, query: string, hidden: boolean): string {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (query) params.set("q", query);
  if (hidden) params.set("hidden", "1");
  const search = params.toString();
  return search ? `/records-desk?${search}` : "/records-desk";
}

export const RecordsDeskList: FC<{
  notices: Notice[];
  category: NoticeCategory | null;
  query: string;
  includeHidden: boolean;
  canManage: boolean;
}> = ({ notices, category, query, includeHidden, canManage }) => (
  <div class="desk">
    <div class="desk-head">
      <div>
        <p class="eyebrow">Charity Ops / Records Desk</p>
        <h1>Records Desk</h1>
        <p class="sub">The official record of changes across our workforce.</p>
      </div>
      {canManage ? (
        <a class="btn" href="/records-desk/new">
          + Add entry
        </a>
      ) : null}
    </div>

    <div class="filters desk-filters">
      <a href={deskHref(null, query, includeHidden)} aria-current={category ? undefined : "page"}>
        All entries
      </a>
      {NOTICE_CATEGORIES.map((entry) => (
        <a href={deskHref(entry.key, query, includeHidden)} aria-current={category === entry.key ? "page" : undefined}>
          {entry.label}
        </a>
      ))}
    </div>

    <form class="desk-search" method="get" action="/records-desk">
      {category ? <input type="hidden" name="category" value={category} /> : null}
      <label>
        Search records
        <input type="search" name="q" value={query} maxlength={80} autocomplete="off" placeholder="A name, a position, a reason" />
      </label>
      {canManage ? (
        <label class="inline">
          <input type="checkbox" name="hidden" value="1" checked={includeHidden ? true : undefined} /> Include hidden entries
        </label>
      ) : null}
      <button class="btn" type="submit">
        Search
      </button>
      {query || includeHidden ? (
        <a class="btn ghost" href={deskHref(category, "", false)}>
          Reset
        </a>
      ) : null}
    </form>

    <p class="muted small desk-count">
      {notices.length} {notices.length === 1 ? "entry" : "entries"} · newest action first
    </p>

    {notices.length === 0 ? (
      <Empty>{query || category ? "Nothing on the desk matches that." : "Nothing on the desk yet."}</Empty>
    ) : (
      <div class="desk-list">
        {notices.map((notice) => {
          const at = new Date(notice.actionAt);
          return (
            <a class={notice.hidden ? "desk-entry hidden-entry" : "desk-entry"} href={`/records-desk/${notice.id}`}>
              <span class="desk-date">
                <b>{String(at.getUTCDate()).padStart(2, "0")}</b>
                <span>
                  {MONTHS[at.getUTCMonth()]!.slice(0, 3)} {at.getUTCFullYear()}
                </span>
              </span>
              <span class="desk-body">
                <span class="desk-kind">
                  {metaOf(notice).label} <span class="mono">#{notice.sequence}</span>
                  {notice.hidden ? <Tag>hidden</Tag> : null}
                </span>
                <span class="desk-title">{noticeHeading(notice)}</span>
                <span class="desk-summary">{noticeSummary(notice)}</span>
                <span class="desk-by">
                  <span>{notice.employeeName}</span> <span class="muted">Issued by</span> <span>{notice.issuerName}</span>
                </span>
              </span>
              <span class="desk-arrow" aria-hidden="true">
                →
              </span>
            </a>
          );
        })}
      </div>
    )}
  </div>
);

export const NoticeView: FC<{
  notice: Notice;
  organisation: string;
  /** Hide and bring back, for whoever may. */
  manage: { csrf: string } | null;
  /** Whether the reader may open the personnel file it's about. */
  canSeeFile: boolean;
}> = ({ notice, organisation, manage, canSeeFile }) => {
  const meta = metaOf(notice);
  return (
    <div class="desk">
      <p class="desk-back">
        <a href="/records-desk">← Records Desk</a>
      </p>
      {notice.hidden ? (
        <div class="callout">This notice is hidden: only staff who can edit personnel see it. It's kept, and can be brought back.</div>
      ) : null}
      <article class="desk-doc">
        <p class="eyebrow">{meta.label}</p>
        <h1>{meta.title}</h1>
        <p class="desk-doc-date">
          {longDate(notice.actionAt)} · <span class="mono">#{notice.sequence}</span>
        </p>

        <div class="desk-parties">
          <div>
            <p class="desk-label">Issuing authority</p>
            <p class="desk-name">{notice.issuerName}</p>
            {notice.issuerPosition ? <p class="desk-role">{notice.issuerPosition}</p> : null}
            <p class="desk-org">{organisation}</p>
          </div>
          <div>
            <p class="desk-label">Employee</p>
            <p class="desk-name">{notice.employeeName}</p>
            {notice.employeePosition ? <p class="desk-role">{notice.employeePosition}</p> : null}
            <p class="desk-org">{organisation}</p>
            {notice.applicationId ? (
              <p class="desk-ref">
                {canSeeFile ? <a href={`/personnel/${notice.applicationId}`}>Personnel file →</a> : "On file"}
              </p>
            ) : null}
          </div>
        </div>

        <div class="desk-fields">
          <div>
            <p class="desk-label">Employee's assignment</p>
            <p class="desk-assignment">{notice.employeePosition ?? "Not assigned"}</p>
            <p class="desk-sub">
              {organisation}
              {notice.employeeTrack ? ` · ${notice.employeeTrack}` : ""}
              {notice.previousPosition ? ` · previously ${notice.previousPosition}` : ""}
            </p>
          </div>
          <div>
            <p class="desk-label">Reason</p>
            <p class="desk-reason">{notice.reason ?? "Not given"}</p>
          </div>
        </div>

        <hr />
        <p class="desk-wording">{meta.body(organisation)}</p>
        {notice.details ? <p class="desk-wording prewrap">{notice.details}</p> : null}

        <div class="desk-sign">
          <p class="desk-label">Date &amp; issuing authority signature</p>
          <p class="desk-sign-date">{longDate(notice.actionAt)}</p>
          <p class="desk-signature" aria-hidden="true">
            {notice.issuerName}
          </p>
          <p class="desk-sign-name">{notice.issuerName}</p>
        </div>

        <hr />
        <p class="desk-foot">{noticeFooter(organisation)}</p>
      </article>

      {manage ? (
        <form class="desk-actions" method="post" action={`/records-desk/${notice.id}/${notice.hidden ? "show" : "hide"}`}>
          <input type="hidden" name="_csrf" value={manage.csrf} />
          <button class="btn ghost small" type="submit">
            {notice.hidden ? "Bring it back to the desk" : "Hide it from the desk"}
          </button>
          <span class="muted small">
            {notice.eventId ? "Filed from the personnel history." : "Added by hand."} Nothing on the desk is ever deleted.
          </span>
        </form>
      ) : null}
    </div>
  );
};

export const NoticeForm: FC<{
  people: { id: number; label: string }[];
  csrf: string;
  token: string;
  draft?: Draft | null;
}> = ({ people, csrf, token, draft }) => {
  const kept = valuesFor(draft, "/records-desk/new");
  return (
    <div class="desk">
      <p class="desk-back">
        <a href="/records-desk">← Records Desk</a>
      </p>
      <h1>Add an entry</h1>
      <p class="sub">
        Notices for promotions, transfers, suspensions and separations, and appointments to Exempt and
        board-filled positions, are filed on their own as those happen. Leave never goes on the desk. Add one here for anything else, or anything that happened before the desk. You're the issuing
        authority, and it's signed in your name.
      </p>
      <section class="manage">
        <form method="post" action="/records-desk/new" class="stacked">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={token} />
          <label>
            Employee
            <select name="application_id" required>
              <option value="">Pick somebody on the books</option>
              {people.map((person) => (
                <option value={String(person.id)} selected={text(kept, "application_id") === String(person.id) ? true : undefined}>
                  {person.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Kind of notice
            <select name="kind">
              {NOTICE_KINDS.map((kind) => (
                <option value={kind} selected={(text(kept, "kind") ?? "notice") === kind ? true : undefined}>
                  {NOTICE_KIND_META[kind].title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Action date <span class="muted">(UTC; leave it for today)</span>
            <input type="text" name="date" value={text(kept, "date") ?? ""} placeholder="03/NOV/2026" autocomplete="off" />
          </label>
          <label>
            Reason
            <input type="text" name="reason" required maxlength={300} value={text(kept, "reason") ?? ""} autocomplete="off" />
          </label>
          <label>
            Anything more <span class="muted">(optional: printed under the standing wording)</span>
            <textarea name="details" rows={4} maxlength={2000}>
              {text(kept, "details") ?? ""}
            </textarea>
          </label>
          <button class="btn" type="submit">
            Issue the notice
          </button>
        </form>
      </section>
    </div>
  );
};

/** A person's own notices, newest first, for their employment page. */
export const YourNotices: FC<{ notices: Notice[] }> = ({ notices }) =>
  notices.length === 0 ? null : (
    <>
      <h2>Your notices</h2>
      <div class="desk-list compact">
        {notices.map((notice) => (
          <a class="desk-entry" href={`/records-desk/${notice.id}`}>
            <span class="desk-body">
              <span class="desk-kind">
                {metaOf(notice).label} <span class="mono">#{notice.sequence}</span>
              </span>
              <span class="desk-title">{metaOf(notice).title}</span>
              <span class="desk-summary">{longDate(notice.actionAt)}</span>
            </span>
            <span class="desk-arrow" aria-hidden="true">
              →
            </span>
          </a>
        ))}
      </div>
    </>
  );
