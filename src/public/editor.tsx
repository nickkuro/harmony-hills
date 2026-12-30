import type { FC } from "hono/jsx";
import { assetSrc, type SiteAssetRow, type SitePageRow, type SiteRevisionRow } from "../db/siteStore.js";
import { At } from "./times.js";
import { BLOCK_META, BLOCK_TYPES, FRAME_ZOOM, frameKey, readFrame, type Block, type FieldSpec, type LinkButton } from "./blocks.js";
import { RenderBlock, type RenderContext } from "./render.js";
import { FIXED_SLUGS } from "./seed.js";

/**
 * The editor, drawn on the page it edits.
 *
 * Every control here is an ordinary form that works with scripting off: a
 * toolbar of buttons on each section, a settings form under it, a picker
 * between sections to add one. The editor's script only makes it quicker —
 * typing straight into a heading, saving as you go — and never makes anything
 * possible that the forms can't already do.
 */

export const pageUrl = (page: SitePageRow) => (page.slug ? `/${page.slug}` : "/");
export const editUrl = (page: SitePageRow) => `/site/edit?page=${encodeURIComponent(page.slug)}`;

/** The slim bar a signed-in editor sees across the top of a live page. */
/**
 * The bar an editor sees on the live site.
 *
 * It can be hidden, so an editor can read the site as visitors do. Hidden, it
 * leaves a small button in the corner that brings it back. The choice is kept
 * in this browser, and works with scripting off: each is a one-button form.
 */
export const EditBar: FC<{ page: SitePageRow; hidden: boolean; path: string }> = ({ page, hidden, path }) =>
  hidden ? (
    <form class="ed-fab" method="post" action="/site/edit-bar">
      <input type="hidden" name="next" value={path} />
      <button type="submit" name="bar" value="show" title="Show the editing bar" aria-label="Show the editing bar">
        ✎{page.draft ? <span class="ed-fab-dot" aria-hidden="true" /> : null}
      </button>
    </form>
  ) : (
    <div class="ed-bar">
      <div class="ed-wrap">
        <span class="ed-dot" aria-hidden="true" />
        <span>
          You can edit this page.
          {page.draft ? <strong> It has unpublished changes.</strong> : null}
        </span>
        <span class="ed-spacer" />
        <form class="ed-inline" method="post" action="/site/edit-bar">
          <input type="hidden" name="next" value={path} />
          <button class="ed-btn" type="submit" name="bar" value="hide" title="See the site as visitors do. A small ✎ in the corner brings this back.">
            Hide
          </button>
        </form>
        <a class="ed-btn" href="/site/pages">
          All pages
        </a>
        <a class="ed-btn primary" href={editUrl(page)}>
          Edit this page
        </a>
      </div>
    </div>
  );

/** The same bar while previewing a draft. */
export const PreviewBar: FC<{ page: SitePageRow }> = ({ page }) => (
  <div class="ed-bar preview">
    <div class="ed-wrap">
      <span class="ed-dot" aria-hidden="true" />
      <span>
        <strong>Preview.</strong> This is the draft — visitors still see what was last published.
      </span>
      <span class="ed-spacer" />
      <a class="ed-btn primary" href={editUrl(page)}>
        Back to editing
      </a>
    </div>
  </div>
);

const Hidden: FC<{ csrf: string; page: SitePageRow }> = ({ csrf, page }) => (
  <>
    <input type="hidden" name="_csrf" value={csrf} />
    <input type="hidden" name="page" value={String(page.id)} />
    <input type="hidden" name="version" value={String(page.version)} data-version />
  </>
);

/** The bar across the top while editing: status, publish, and the way out. */
export const EditorBar: FC<{ page: SitePageRow; csrf: string; editedBy: string | null }> = ({ page, csrf, editedBy }) => (
  <div class="ed-bar editing">
    <div class="ed-wrap">
      <span class="ed-dot" aria-hidden="true" />
      <span class="ed-title">
        Editing <strong>{page.title}</strong>
        <span class="ed-status" data-status>
          {page.draft
            ? (
                <>
                  {` · unpublished changes${editedBy ? ` by ${editedBy}` : ""}`}
                  {page.draftAt ? <>, <At ms={page.draftAt} /></> : null}
                </>
              )
            : page.published
              ? " · everything is published"
              : " · not published yet"}
        </span>
      </span>
      <span class="ed-spacer" />
      <a class="ed-btn" href={pageUrl(page)}>
        Exit
      </a>
      <a class="ed-btn" href={`/site/history?page=${encodeURIComponent(page.slug)}`}>
        History
      </a>
      <a class="ed-btn" href="/site/images">
        Photos
      </a>
      <a class="ed-btn" href="/site/positions">
        Positions
      </a>
      {page.draft ? (
        <a class="ed-btn" href={`/site/preview?page=${encodeURIComponent(page.slug)}`}>
          Preview
        </a>
      ) : null}
      {page.draft && page.published ? (
        <form method="post" action="/site/edit/discard" class="ed-inline">
          <Hidden csrf={csrf} page={page} />
          <button class="ed-btn" type="submit">
            Discard
          </button>
        </form>
      ) : null}
      <details class="ed-pop">
        <summary class="ed-btn primary">Publish</summary>
        <form method="post" action="/site/edit/publish" class="ed-card">
          <Hidden csrf={csrf} page={page} />
          <label>
            A note for the history, if you like
            <input type="text" name="note" maxlength={200} autocomplete="off" placeholder="e.g. New photos on the front page" />
          </label>
          <button class="ed-btn primary" type="submit" disabled={page.draft ? undefined : true}>
            {page.draft ? "Publish now" : "Nothing to publish"}
          </button>
        </form>
      </details>
    </div>
    <details class="ed-settings">
      <summary>Page settings</summary>
      <form method="post" action="/site/edit/settings" class="ed-card">
        <Hidden csrf={csrf} page={page} />
        <div class="ed-row">
          <label>
            Title
            <input type="text" name="title" value={page.title} maxlength={60} required />
          </label>
          {FIXED_SLUGS.has(page.slug) || page.slug.startsWith("positions/") ? (
            <label>
              Address
              <input type="text" value={pageUrl(page)} disabled />
            </label>
          ) : (
            <label>
              Address
              <input type="text" name="slug" value={page.slug} maxlength={40} pattern="[a-z0-9-]+" />
            </label>
          )}
        </div>
        <label>
          Summary — a line or two, shown where this page is listed and to search engines
          <textarea name="summary" rows={2} maxlength={300}>
            {page.summary}
          </textarea>
        </label>
        {page.slug === "" ? null : (
          <div class="ed-row">
            <label class="ed-check">
              <input type="hidden" name="inNav" value="0" />
              <input type="checkbox" name="inNav" value="1" checked={page.inNav ? true : undefined} /> In the menu at the top
            </label>
            <label>
              Place in the menu
              <input type="number" name="navOrder" value={String(page.navOrder)} min="0" max="99" />
            </label>
          </div>
        )}
        <p class="ed-note">
          These go live as soon as they're saved, without publishing.
          {page.published ? "" : " The page joins the menu once it's published."}
        </p>
        <button class="ed-btn primary" type="submit">
          Save settings
        </button>
      </form>
    </details>
  </div>
);

// ---------------------------------------------------------------------------
// A block's settings form
// ---------------------------------------------------------------------------

export const Thumbs: FC<{ name: string; assets: SiteAssetRow[]; selected: number[]; multiple: boolean }> = ({ name, assets, selected, multiple }) => (
  <div class="ed-thumbs">
    {multiple ? null : (
      <label class="ed-thumb none">
        <input type="radio" name={name} value="" checked={selected.length === 0 ? true : undefined} />
        <span>None</span>
      </label>
    )}
    {assets.map((asset) => (
      <label class="ed-thumb" title={asset.name || asset.alt || `Photo #${asset.id}`}>
        <input
          type={multiple ? "checkbox" : "radio"}
          name={name}
          value={String(asset.id)}
          checked={selected.includes(asset.id) ? true : undefined}
        />
        <img src={assetSrc(asset)} alt="" loading="lazy" width="96" height="72" />
      </label>
    ))}
    {assets.length === 0 ? <span class="ed-hint">No photos yet — upload one below.</span> : null}
  </div>
);

/**
 * Sliders for how a photo sits in its frame: what the editor's script does by
 * dragging, for when it isn't running. They say which photo they were set for,
 * so picking a different one in the same save starts that one centred.
 */
const FrameFields: FC<{ base: string; forImage?: unknown; frame: unknown; summary?: string }> = ({ base, forImage, frame, summary }) => {
  const now = readFrame(frame) ?? { x: 50, y: 50, zoom: FRAME_ZOOM.min };
  return (
    <details class="ed-frame-fields">
      <summary>{summary ?? "Adjust how it sits"}</summary>
      {forImage !== undefined ? (
        <input type="hidden" name={`${base}.for`} value={typeof forImage === "number" ? String(forImage) : ""} />
      ) : null}
      <label>
        Left ↔ right
        <input type="range" name={`${base}.x`} min="0" max="100" step="1" value={String(now.x)} />
      </label>
      <label>
        Top ↔ bottom
        <input type="range" name={`${base}.y`} min="0" max="100" step="1" value={String(now.y)} />
      </label>
      <label>
        Zoom
        <input type="range" name={`${base}.zoom`} min={String(FRAME_ZOOM.min)} max={String(FRAME_ZOOM.max)} step={String(FRAME_ZOOM.step)} value={String(now.zoom)} />
      </label>
      <span class="ed-hint">
        Which part of the photo stays in view where it's cropped to fit. On the page itself, press Adjust photo on it to drag it
        about instead.{forImage !== undefined ? " A different photo starts centred." : ""}
      </span>
    </details>
  );
};

const Field: FC<{ spec: FieldSpec; name: string; value: unknown; assets: SiteAssetRow[]; frame?: unknown }> = ({ spec, name, value, assets, frame }) => {
  switch (spec.kind) {
    case "text":
      return (
        <label>
          {spec.label}
          <input type="text" name={name} value={typeof value === "string" ? value : ""} maxlength={spec.max} autocomplete="off" />
          {spec.hint ? <span class="ed-hint">{spec.hint}</span> : null}
        </label>
      );
    case "textarea":
    case "markdown":
      return (
        <label>
          {spec.label}
          {spec.hint ? <span class="ed-hint">{spec.hint}</span> : null}
          {spec.kind === "markdown" ? <span class="ed-hint">**bold**, *italic*, - lists, -# small print, and [links](https://…) all work.</span> : null}
          <textarea name={name} rows={spec.kind === "markdown" ? (spec.max > 2000 ? 12 : 6) : 3} maxlength={spec.max} data-markdown={spec.kind === "markdown" ? true : undefined}>
            {typeof value === "string" ? value : ""}
          </textarea>
        </label>
      );
    case "toggle":
      return (
        <label class="ed-check">
          <input type="hidden" name={name} value="0" />
          <input type="checkbox" name={name} value="1" checked={value === true ? true : undefined} /> {spec.label}
          {spec.hint ? <span class="ed-hint">{spec.hint}</span> : null}
        </label>
      );
    case "number":
      return (
        <label>
          {spec.label}
          <input type="number" name={name} value={String(typeof value === "number" ? value : spec.min)} min={String(spec.min)} max={String(spec.max)} />
        </label>
      );
    case "choice":
      return (
        <label>
          {spec.label}
          <select name={name}>
            {spec.options.map((option) => (
              <option value={option.value} selected={option.value === value ? true : undefined}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      );
    case "link": {
      const link = value as LinkButton | null;
      return (
        <fieldset class="ed-group">
          <legend>{spec.label}</legend>
          <div class="ed-row">
            <label>
              Button words
              <input type="text" name={`${name}.label`} value={link?.label ?? ""} maxlength={40} autocomplete="off" />
            </label>
            <label>
              Goes to
              <input type="text" name={`${name}.href`} value={link?.href ?? ""} maxlength={500} placeholder="/positions or https://…" autocomplete="off" />
            </label>
          </div>
          <span class="ed-hint">Leave both empty for no button.</span>
        </fieldset>
      );
    }
    case "image":
      return (
        <fieldset class="ed-group">
          <legend>{spec.label}</legend>
          <Thumbs name={name} assets={assets} selected={typeof value === "number" ? [value] : []} multiple={false} />
          {spec.hint ? <span class="ed-hint">{spec.hint}</span> : null}
          <FrameFields base={frameKey(name)} forImage={value ?? null} frame={frame} />
        </fieldset>
      );
    case "images":
      return (
        <fieldset class="ed-group">
          <legend>{spec.label}</legend>
          <input type="hidden" name={name} value="" />
          <Thumbs name={name} assets={assets} selected={Array.isArray(value) ? (value as number[]) : []} multiple />
          {(Array.isArray(value) ? (value as number[]) : []).map((id) => {
            const asset = assets.find((one) => one.id === id);
            return asset ? (
              <FrameFields
                base={`${frameKey(name)}.${id}`}
                frame={frame && typeof frame === "object" ? (frame as Record<string, unknown>)[String(id)] : null}
                summary={`Adjust how ${asset.name || asset.alt || `photo #${id}`} sits`}
              />
            ) : null;
          })}
        </fieldset>
      );
    case "list": {
      const items = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
      const rows = items.length < spec.max ? [...items, null] : items;
      return (
        <fieldset class="ed-group">
          <legend>{spec.label}</legend>
          {spec.hint ? <span class="ed-hint">{spec.hint}</span> : null}
          {rows.map((item, i) => (
            <fieldset class={`ed-item${item ? "" : " new"}`}>
              <legend>{item ? `${spec.itemLabel} ${i + 1}` : `Add a ${spec.itemLabel.toLowerCase()}`}</legend>
              {spec.item.map((inner) => (
                <Field
                  spec={inner}
                  name={`${name}.${i}.${inner.key}`}
                  value={item ? item[inner.key] : undefined}
                  frame={item ? item[frameKey(inner.key)] : undefined}
                  assets={assets}
                />
              ))}
              {item ? (
                <label class="ed-check">
                  <input type="checkbox" name={`${name}.${i}.remove`} value="1" /> Remove this {spec.itemLabel.toLowerCase()}
                </label>
              ) : null}
            </fieldset>
          ))}
        </fieldset>
      );
    }
  }
};

const BlockForm: FC<{ page: SitePageRow; csrf: string; block: Block; assets: SiteAssetRow[] }> = ({ page, csrf, block, assets }) => {
  const meta = BLOCK_META[block.type];
  return (
    <details class="ed-panel">
      <summary>Edit this section</summary>
      <form method="post" action="/site/edit/block" class="ed-card">
        <Hidden csrf={csrf} page={page} />
        <input type="hidden" name="block" value={block.id} />
        {meta.live ? (
          <p class="ed-hint">The list itself is read live — {meta.blurb.toLowerCase()} Only the words around it are set here.</p>
        ) : null}
        {meta.fields.map((spec) => (
          <Field spec={spec} name={spec.key} value={block[spec.key]} frame={block[frameKey(spec.key)]} assets={assets} />
        ))}
        <button class="ed-btn primary" type="submit">
          Save this section
        </button>
      </form>
      {meta.fields.some((spec) => spec.kind === "image" || spec.kind === "images") ? (
        <form method="post" action="/site/images/upload" enctype="multipart/form-data" class="ed-card ed-upload">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="back" value={`${editUrl(page)}#b-${block.id}`} />
          <label>
            Upload a new photo — PNG, JPEG or WebP. A big screenshot is made web-sized as it goes up.
            <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required />
          </label>
          <label>
            Describe it, for people who can't see it
            <input type="text" name="alt" maxlength={200} autocomplete="off" placeholder="e.g. Fresh produce on the stalls on a Saturday morning" />
          </label>
          <button class="ed-btn" type="submit">
            Upload
          </button>
        </form>
      ) : null}
    </details>
  );
};

const Toolbar: FC<{ page: SitePageRow; csrf: string; block: Block; first: boolean; last: boolean }> = ({ page, csrf, block, first, last }) => (
  <form method="post" action="/site/edit/action" class="ed-tools">
    <Hidden csrf={csrf} page={page} />
    <input type="hidden" name="block" value={block.id} />
    <span class="ed-type">
      {BLOCK_META[block.type].label}
      {block.hidden ? " · hidden" : ""}
    </span>
    <button type="submit" name="action" value="up" disabled={first ? true : undefined} title="Move up" aria-label="Move up">
      ↑
    </button>
    <button type="submit" name="action" value="down" disabled={last ? true : undefined} title="Move down" aria-label="Move down">
      ↓
    </button>
    <button type="submit" name="action" value="duplicate">
      Duplicate
    </button>
    <button type="submit" name="action" value={block.hidden ? "show" : "hide"}>
      {block.hidden ? "Show" : "Hide"}
    </button>
    <button type="submit" name="action" value="delete" class="danger" data-confirm="Delete this section? You can get it back with Discard until you publish.">
      Delete
    </button>
  </form>
);

const AddSection: FC<{ page: SitePageRow; csrf: string; after: string | null; open?: boolean }> = ({ page, csrf, after, open }) => (
  <details class="ed-add" open={open ? true : undefined}>
    <summary>+ Add a section here</summary>
    <form method="post" action="/site/edit/add" class="ed-card">
      <Hidden csrf={csrf} page={page} />
      <input type="hidden" name="after" value={after ?? ""} />
      <div class="ed-types">
        {BLOCK_TYPES.filter((type) => type !== "position" || page.slug.startsWith("positions/")).map((type) => (
          <button type="submit" name="type" value={type} class="ed-type-card">
            <strong>{BLOCK_META[type].label}</strong>
            <span>{BLOCK_META[type].blurb}</span>
          </button>
        ))}
      </div>
    </form>
  </details>
);

/** The page, as it looks, with the editor's controls around every section. */
export const EditCanvas: FC<{ page: SitePageRow; blocks: Block[]; csrf: string; ctx: RenderContext; assets: SiteAssetRow[] }> = ({ page, blocks, csrf, ctx, assets }) => (
  <div class="ed-canvas" data-page={String(page.id)} data-csrf={csrf}>
    <AddSection page={page} csrf={csrf} after={null} open={blocks.length === 0} />
    {blocks.map((block, i) => (
      <>
        <div class={`ed-block${block.hidden ? " is-hidden" : ""}`} id={`b-${block.id}`} data-block={block.id}>
          <Toolbar page={page} csrf={csrf} block={block} first={i === 0} last={i === blocks.length - 1} />
          <RenderBlock ctx={ctx} block={block} />
          <BlockForm page={page} csrf={csrf} block={block} assets={assets} />
        </div>
        <AddSection page={page} csrf={csrf} after={block.id} />
      </>
    ))}
  </div>
);

// ---------------------------------------------------------------------------
// Pages, history, photos
// ---------------------------------------------------------------------------

export const PageList: FC<{ pages: SitePageRow[]; csrf: string }> = ({ pages, csrf }) => (
  <div class="wrap page-head ed-admin">
    <div class="eyebrow">The website</div>
    <h1>Pages</h1>
    <p class="muted">
      Every page on the site. Open one to edit it in place; nothing you change is seen by
      visitors until you publish it.
    </p>
    <div class="ed-table">
      {pages.filter((page) => !page.slug.startsWith("positions/")).map((page) => (
        <div class="ed-tr">
          <div>
            <strong>{page.title}</strong>
            <div class="muted small">
              {pageUrl(page)}
              {page.inNav ? " · in the menu" : ""}
            </div>
          </div>
          <div>
            {page.published === null ? (
              <span class="tag warn">Not published</span>
            ) : page.draft ? (
              <span class="tag warn">Unpublished changes</span>
            ) : (
              <span class="tag ok">Live</span>
            )}
          </div>
          <div class="ed-actions">
            {page.published ? (
              <a class="ed-btn" href={pageUrl(page)}>
                View
              </a>
            ) : null}
            <a class="ed-btn primary" href={editUrl(page)}>
              Edit
            </a>
            {FIXED_SLUGS.has(page.slug) || page.slug.startsWith("positions/") ? null : (
              <form method="post" action="/site/pages/delete" class="ed-inline">
                <input type="hidden" name="_csrf" value={csrf} />
                <input type="hidden" name="page" value={String(page.id)} />
                <button class="ed-btn danger" type="submit" data-confirm={`Delete the page "${page.title}"? This can't be undone.`}>
                  Delete
                </button>
              </form>
            )}
          </div>
        </div>
      ))}
    </div>

    <p class="muted small">
      Each position's own page is built from its words and photo: change them under{" "}
      <a href="/site/positions">Positions</a>, with the line on its card. The Positions page here lists them by itself.
    </p>

    <h2>Start a new page</h2>
    <form method="post" action="/site/pages/new" class="ed-card ed-new">
      <input type="hidden" name="_csrf" value={csrf} />
      <div class="ed-row">
        <label>
          Title
          <input type="text" name="title" maxlength={60} required placeholder="e.g. Our partners" />
        </label>
        <label>
          Address
          <input type="text" name="slug" maxlength={40} required pattern="[a-z0-9-]+" placeholder="our-partners" />
        </label>
      </div>
      <button class="ed-btn primary" type="submit">
        Start it
      </button>
    </form>
    <p class="muted small">
      <a href="/site/images">The photo library</a> · <a href="/site/positions">Positions</a> · <a href="/dashboard">Back to the dashboard</a>
    </p>
  </div>
);

export const History: FC<{ page: SitePageRow; revisions: SiteRevisionRow[]; names: Map<string, string>; csrf: string }> = ({ page, revisions, names, csrf }) => (
  <div class="wrap page-head ed-admin">
    <div class="eyebrow">History</div>
    <h1>{page.title}</h1>
    <p class="muted">
      Every time this page was published. Bringing one back puts it in the editor as a draft, to
      look over before it goes live again.
    </p>
    {revisions.length === 0 ? (
      <p class="muted">It hasn't been published from the editor yet.</p>
    ) : (
      <div class="ed-table">
        {revisions.map((revision) => (
          <div class="ed-tr">
            <div>
              <strong><At ms={revision.createdAt} /></strong>
              <div class="muted small">
                by {names.get(revision.author) ?? revision.author}
                {revision.note ? ` — ${revision.note}` : ""}
              </div>
            </div>
            <div class="ed-actions">
              <form method="post" action="/site/history/restore" class="ed-inline">
                <input type="hidden" name="_csrf" value={csrf} />
                <input type="hidden" name="revision" value={String(revision.id)} />
                <button class="ed-btn" type="submit">
                  Bring this back
                </button>
              </form>
            </div>
          </div>
        ))}
      </div>
    )}
    <p>
      <a class="ed-btn primary" href={editUrl(page)}>
        Back to editing
      </a>
    </p>
  </div>
);

export const Photos: FC<{
  assets: SiteAssetRow[];
  usage: Map<number, string[]>;
  csrf: string;
  /** Whether new photos go to the CDN. */
  cdn: boolean;
}> = ({ assets, usage, csrf, cdn }) => {
  const local = assets.filter((asset) => !asset.url).length;
  return (
  <div class="wrap page-head ed-admin">
    <div class="eyebrow">The website</div>
    <h1>Photos</h1>
    <p class="muted">
      Everything uploaded for the site. A photo still used on a page can't be deleted until it's taken off.
      {cdn ? " New photos go to the CDN." : ""}
    </p>
    {cdn && local > 0 ? (
      <form method="post" action="/site/images/to-cdn" class="ed-card">
        <input type="hidden" name="_csrf" value={csrf} />
        <p class="small">
          {local === 1 ? "One photo is" : `${local} photos are`} still kept on the site rather than the CDN.
        </p>
        <button class="ed-btn primary" type="submit">
          Move them to the CDN
        </button>
      </form>
    ) : null}
    <form method="post" action="/site/images/upload" enctype="multipart/form-data" class="ed-card ed-upload">
      <input type="hidden" name="_csrf" value={csrf} />
      <input type="hidden" name="back" value="/site/images" />
      <div class="ed-row">
        <label>
          A photo — PNG, JPEG or WebP. A big screenshot is made web-sized as it goes up.
          <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required />
        </label>
        <label>
          Describe it, for people who can't see it
          <input type="text" name="alt" maxlength={200} autocomplete="off" />
        </label>
      </div>
      <button class="ed-btn primary" type="submit">
        Upload
      </button>
    </form>
    <div class="ed-gallery">
      {assets.map((asset) => {
        const used = usage.get(asset.id) ?? [];
        return (
          <div class="ed-photo">
            <img src={assetSrc(asset)} alt={asset.alt} loading="lazy" />
            <div class="small muted">
              {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ""}
              {Math.round(asset.size / 1024)} KB
              {asset.url ? " · on the CDN" : ""}
              {used.length ? ` · on ${used.join(", ")}` : " · not used"}
            </div>
            <form method="post" action="/site/images/alt">
              <input type="hidden" name="_csrf" value={csrf} />
              <input type="hidden" name="asset" value={String(asset.id)} />
              <input type="text" name="alt" value={asset.alt} maxlength={200} placeholder="Describe it" aria-label="Description" />
              <button class="ed-btn" type="submit">
                Save
              </button>
            </form>
            {used.length === 0 ? (
              <form method="post" action="/site/images/delete">
                <input type="hidden" name="_csrf" value={csrf} />
                <input type="hidden" name="asset" value={String(asset.id)} />
                <button class="ed-btn danger" type="submit" data-confirm="Delete this photo?">
                  Delete
                </button>
              </form>
            ) : null}
          </div>
        );
      })}
    </div>
  </div>
  );
};
