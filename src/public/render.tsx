import type { FC } from "hono/jsx";
import * as store from "../db/store.js";
import { PantryForm, PantrySent, currentFor } from "./pantry.js";
import { REGISTER_ANCHOR, RegistrationPanel } from "./registrations.js";
import { SPONSOR_ANCHOR, SponsorPanel } from "./sponsors.js";
import { NewsCards, moreNewsThan } from "./news.js";
import { assetSrc, type SiteAssetRow, type SitePageRow } from "../db/siteStore.js";
import { renderDiscordMarkdown } from "../web/markdown.js";
import { formatDay } from "../dates.js";
import { At } from "./times.js";
import { formatDuration } from "../shiftTime.js";
import { publicStart, shiftEnd } from "../types.js";
import { getEventInterest } from "../db/store.js";
import { PANTRY_LINK, PANTRY_PROVIDERS_SLUG, readFrame, type Block, type LinkButton } from "./blocks.js";
import { listActivePantries } from "../db/pantryStore.js";
import {
  leaders,
  liveFigure,
  publicEvents,
  publicPosition,
  publicPositions,
  type PublicPosition,
} from "./live.js";

/**
 * Blocks into markup.
 *
 * The page is identical whether somebody is reading it or editing it. Editing
 * only adds `data-edit` marks to the text a person can type straight into, so
 * the editor's script knows which field a heading is — what an editor sees
 * while they work is what a visitor will see when they publish.
 */

export interface RenderContext {
  guildId: string;
  page: SitePageRow;
  editing: boolean;
  /** Images by id, for the ones these blocks point at. */
  assets: Map<number, SiteAssetRow>;
  /** Whether the reader is signed in with GTA:World, for the Apply buttons. */
  signedIn: boolean;
  /**
   * What the page's own forms need from somebody signed in: their form token,
   * and the Discord account they have linked, if any. Null for everybody else
   * and while editing.
   */
  visitor?: {
    csrf: string;
    linkedUserId: string | null;
    /** The character they've chosen, for forms that are filled in as one. */
    character?: { id: number; name: string } | null;
  } | null;
  /** Whether the bank is set up to make payment links. */
  donations?: boolean;
  /** The organisation's name, for wording that names it. */
  organisation?: string;
}

/** Where a form on this page sends somebody back to. */
function hereOf(ctx: RenderContext): string {
  return ctx.page.slug ? `/${ctx.page.slug}` : "/";
}

/** An editable mark, only while editing. */
function mark(ctx: RenderContext, block: Block, path: string): Record<string, string> {
  return ctx.editing ? { "data-edit": `${block.id}:${path}` } : {};
}

const str = (value: unknown): string => (typeof value === "string" ? value : "");
const num = (value: unknown): number => (typeof value === "number" ? value : 0);
const list = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

const Markdown: FC<{ text: string; class?: string }> = ({ text, class: className }) =>
  text ? <div class={className ?? "prose"} dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(text) }} /> : null;

const Button: FC<{ link: unknown; tone: "primary" | "ghost" | "on-hero" }> = ({ link, tone }) => {
  const button = link as LinkButton | null;
  if (!button || !button.label) return null;
  return (
    <a class={`btn ${tone}`} href={button.href}>
      {button.label}
    </a>
  );
};

/**
 * An uploaded image, or nothing if it has gone.
 *
 * `frame` is how it sits in its space, drawn as classes the stylesheet
 * defines, one per value. `edit` marks it for the editor's script, which
 * lets it be dragged and zoomed where it stands: the block's id and the
 * field's path, as `data-edit` does for text.
 */
const Picture: FC<{
  ctx: RenderContext;
  id: unknown;
  class?: string;
  eager?: boolean;
  frame?: unknown;
  edit?: { block: Block; path: string };
}> = ({ ctx, id, class: className, eager, frame, edit }) => {
  const asset = typeof id === "number" ? ctx.assets.get(id) : undefined;
  if (!asset) return null;
  const framed = readFrame(frame);
  const classes = [className, framed ? `framed fx-${framed.x} fy-${framed.y} fz-${framed.zoom}` : null].filter(Boolean).join(" ");
  const marks =
    ctx.editing && edit
      ? {
          "data-frame": `${edit.block.id}:${edit.path}`,
          "data-x": String(framed?.x ?? 50),
          "data-y": String(framed?.y ?? 50),
          "data-zoom": String(framed?.zoom ?? 100),
        }
      : {};
  return (
    <img
      {...marks}
      class={classes || undefined}
      src={assetSrc(asset)}
      alt={asset.alt}
      width={asset.width ?? undefined}
      height={asset.height ?? undefined}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
    />
  );
};

/**
 * The drawn landscape that stands in for a photo nobody has uploaded yet.
 *
 * Deliberately handsome rather than a grey box: a site that goes live before
 * its photographs arrive should still look finished.
 */
const Scene: FC<{ id: string }> = ({ id }) => (
  <svg class="scene-art" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#1d4a46" />
        <stop offset=".55" stop-color="#e8a33d" />
        <stop offset="1" stop-color="#f8d79b" />
      </linearGradient>
      <linearGradient id={`field-${id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#3f7a4f" />
        <stop offset="1" stop-color="#17403d" />
      </linearGradient>
    </defs>
    <rect width="1440" height="900" fill={`url(#sky-${id})`} />
    <circle cx="1040" cy="330" r="110" fill="#f8d79b" opacity=".95" />
    <path d="M0 470 C 240 380 420 430 640 400 C 860 370 1060 430 1440 380 L1440 900 L0 900Z" fill="#235450" opacity=".85" />
    <path d="M0 540 C 300 480 520 520 760 500 C 1000 480 1200 530 1440 500 L1440 900 L0 900Z" fill={`url(#field-${id})`} />
    {Array.from({ length: 14 }, (_, i) => (
      <path class="row" d={`M${-200 + i * 130} 900 L ${520 + i * 32} 540`} stroke="#8fbf6a" stroke-width="6" opacity=".35" />
    ))}
    {/* The canopies carry a class each so a seasonal look can recolour them
        from the stylesheet; the fill attributes are the everyday greens. */}
    {Array.from({ length: 7 }, (_, i) => (
      <g transform={`translate(${140 + i * 190} ${560 - (i % 2) * 14})`}>
        <rect x="-4" y="0" width="8" height="46" fill="#2e2419" />
        <circle class={`crown t${i % 4}`} r="30" cy="-6" fill="#2f6b45" />
        <circle class={`crown-side t${(i + 2) % 4}`} r="20" cx="-14" cy="8" fill="#3f7a4f" />
      </g>
    ))}
  </svg>
);

const ICONS: Record<string, string> = {
  sprout: "M12 21v-8M12 13c0-3-2.5-5-6-5 0 3 2.5 5 6 5M12 13c0-3 2.5-5 6-5 0 3-2.5 5-6 5",
  farm: "M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6",
  book: "M12 6C10 4.5 7.5 4 4 4v14c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4c-3.5 0-6 .5-8 2M12 6v16",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10",
  people: "M4 20v-2a4 4 0 0 1 8 0v2M8 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6M16 20v-2a4 4 0 0 0-3-3.9M15 4.2a3 3 0 0 1 0 5.6",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  drop: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11",
  tool: "M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8-3-3 8-8-1.3-1.3a4 4 0 0 0-5-5L14 6z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z",
};

const Icon: FC<{ name: string }> = ({ name }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={ICONS[name] ?? ICONS.sprout!} />
  </svg>
);

/** The eyebrow-and-heading pair most blocks open with. */
const Heading: FC<{ ctx: RenderContext; block: Block; level?: 1 | 2 }> = ({ ctx, block, level = 2 }) => {
  const eyebrow = str(block.eyebrow);
  const heading = str(block.heading);
  return (
    <>
      {eyebrow || ctx.editing ? (
        <div class="eyebrow" {...mark(ctx, block, "eyebrow")}>
          {eyebrow}
        </div>
      ) : null}
      {heading || ctx.editing
        ? level === 1
          ? <h1 {...mark(ctx, block, "heading")}>{heading}</h1>
          : <h2 {...mark(ctx, block, "heading")}>{heading}</h2>
        : null}
    </>
  );
};

/** The band a section sits in: plain, or shaded. */
const Band: FC<{ block: Block; class?: string; children?: unknown }> = ({ block, class: className, children }) => (
  <section class={`band${block.tint === true ? " tint" : ""}${className ? ` ${className}` : ""}`}>
    <div class="wrap">{children as never}</div>
  </section>
);

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

const Hero: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => (
  <section class="hero">
    <div class="scene">
      {typeof block.image === "number" && ctx.assets.has(block.image) ? (
        <Picture ctx={ctx} id={block.image} class="scene-photo" eager frame={block.imageFrame} edit={{ block, path: "image" }} />
      ) : (
        <Scene id={block.id} />
      )}
    </div>
    {/* A few leaves for the autumn look. The stylesheet hides them in any
        other season, and for anybody who has asked for less motion. */}
    <div class="leaves" aria-hidden="true">
      {Array.from({ length: 9 }, () => (
        <i />
      ))}
    </div>
    <div class="wrap">
      {str(block.eyebrow) || ctx.editing ? (
        <div class="eyebrow on-hero" {...mark(ctx, block, "eyebrow")}>
          {str(block.eyebrow)}
        </div>
      ) : null}
      <h1 {...mark(ctx, block, "heading")}>{str(block.heading)}</h1>
      {str(block.body) || ctx.editing ? <p {...mark(ctx, block, "body")}>{str(block.body)}</p> : null}
      <div class="ctas">
        <Button link={block.primary} tone="primary" />
        <Button link={block.secondary} tone="on-hero" />
      </div>
    </div>
  </section>
);

const Intro: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => (
  <div class="wrap page-head">
    <Heading ctx={ctx} block={block} level={1} />
    <Markdown text={str(block.body)} class="prose lead" />
  </div>
);

const Text: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => (
  <Band block={block}>
    <div class="measure">
      <Heading ctx={ctx} block={block} />
      <Markdown text={str(block.body)} />
    </div>
  </Band>
);

const Split: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const stats = list<{ value: string; label: string }>(block.stats);
  return (
    <Band block={block}>
      <div class={`split${block.side === "left" ? " flip" : ""}`}>
        <div>
          <Heading ctx={ctx} block={block} />
          <Markdown text={str(block.body)} class="prose muted" />
          {stats.length > 0 ? (
            <div class="stats">
              {stats.map((stat, i) => (
                <div class="stat">
                  <b {...mark(ctx, block, `stats.${i}.value`)}>{ctx.editing ? stat.value : liveFigure(ctx.guildId, stat.value)}</b>
                  <span class="muted small" {...mark(ctx, block, `stats.${i}.label`)}>
                    {stat.label}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <div class="photo">
          {typeof block.image === "number" && ctx.assets.has(block.image) ? (
            <Picture ctx={ctx} id={block.image} frame={block.imageFrame} edit={{ block, path: "image" }} />
          ) : (
            <Scene id={block.id} />
          )}
        </div>
      </div>
    </Band>
  );
};

const Cards: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const cards = list<{ icon: string; title: string; body: string; image: number | null; imageFrame: unknown }>(block.cards);
  return (
    <Band block={block}>
      <Heading ctx={ctx} block={block} />
      <Markdown text={str(block.intro)} class="prose muted" />
      <div class={`grid cards-${Math.min(3, Math.max(2, cards.length))}`}>
        {cards.map((card, i) => {
          const photo = typeof card.image === "number" && ctx.assets.has(card.image);
          return (
            <div class={photo ? "card has-photo" : "card"}>
              <div class="ico">
                <Icon name={card.icon} />
              </div>
              <h3 {...mark(ctx, block, `cards.${i}.title`)}>{card.title}</h3>
              <p class="muted small" {...mark(ctx, block, `cards.${i}.body`)}>
                {card.body}
              </p>
              {photo ? (
                <div class="card-photo">
                  <Picture ctx={ctx} id={card.image} frame={card.imageFrame} edit={{ block, path: `cards.${i}.image` }} />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </Band>
  );
};

const Faq: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const items = list<{ question: string; answer: string }>(block.items);
  return (
    <Band block={block}>
      <div class="measure">
        <Heading ctx={ctx} block={block} />
        <div class="faq">
          {items.map((item, i) => (
            <details open={ctx.editing ? true : undefined}>
              <summary {...mark(ctx, block, `items.${i}.question`)}>{item.question}</summary>
              <Markdown text={item.answer} />
            </details>
          ))}
        </div>
      </div>
    </Band>
  );
};

const Gallery: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const images = list<number>(block.images).filter((id) => ctx.assets.has(id));
  return (
    <Band block={block}>
      <Heading ctx={ctx} block={block} />
      {images.length === 0 ? (
        ctx.editing ? <p class="muted">No photos yet — add some in this section's settings.</p> : null
      ) : (
        <div class="gallery">
          {images.map((id) => (
            <figure>
              <Picture ctx={ctx} id={id} frame={frameOf(block.imagesFrame, id)} edit={{ block, path: `images.${id}` }} />
            </figure>
          ))}
        </div>
      )}
    </Band>
  );
};

/** One gallery photo's framing, from the section's frames kept by photo id. */
function frameOf(frames: unknown, id: number): unknown {
  return frames && typeof frames === "object" ? (frames as Record<string, unknown>)[String(id)] : null;
}

const Cta: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => (
  <section class="band">
    <div class="wrap">
      <div class="cta">
        <div>
          <h2 {...mark(ctx, block, "heading")}>{str(block.heading)}</h2>
          {str(block.body) || ctx.editing ? <p {...mark(ctx, block, "body")}>{str(block.body)}</p> : null}
        </div>
        <Button link={block.button} tone="primary" />
      </div>
    </div>
  </section>
);

const PositionCard: FC<{ position: PublicPosition }> = ({ position }) => (
  <article class="card pos">
    <div class="meta">
      <span class={`tag ${position.open ? "ok" : "warn"}`}>
        {position.open ? (position.track === "volunteer" ? "Always welcome" : "Hiring") : position.filled ? "Filled" : "Closed for now"}
      </span>
      <span class="tag">{position.track === "volunteer" ? "Volunteer" : "Paid"}</span>
    </div>
    <h3>{position.name}</h3>
    {position.summary ? <p class="muted small">{position.summary}</p> : null}
    <div class="foot">
      <span class="pay">{position.pay}</span>
      <a class="btn ghost" href={`/positions/${position.slug}`}>
        Details →
      </a>
    </div>
  </article>
);

const Positions: FC<{ ctx: RenderContext; block: Block; filter: string | null }> = ({ ctx, block, filter }) => {
  const limit = num(block.limit);
  let positions = publicPositions(ctx.guildId);
  if (block.filters === true && (filter === "paid" || filter === "volunteer")) {
    positions = positions.filter((position) => position.track === filter);
  }
  const shown = limit > 0 ? positions.slice(0, limit) : positions;
  const teaser = limit > 0 && positions.length > limit;

  return (
    <Band block={block}>
      <div class="head-row">
        <div>
          <Heading ctx={ctx} block={block} />
          <Markdown text={str(block.intro)} class="prose muted" />
        </div>
        {teaser ? (
          <a class="btn ghost" href="/positions">
            All positions →
          </a>
        ) : null}
      </div>
      {block.filters === true ? (
        <nav class="filters" aria-label="Filter positions">
          {[
            ["", "Everything"],
            ["paid", "Paid"],
            ["volunteer", "Volunteer"],
          ].map(([value, label]) => (
            <a
              href={value ? `?track=${value}` : "?"}
              aria-current={(filter ?? "") === value ? "page" : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
      ) : null}
      <div class="grid cards-3">
        {shown.map((position) => (
          <PositionCard position={position} />
        ))}
      </div>
    </Band>
  );
};

const Events: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const limit = num(block.limit);
  const events = publicEvents(ctx.guildId, limit > 0 ? limit + 1 : 0);
  const shown = limit > 0 ? events.slice(0, limit) : events;

  return (
    <Band block={block}>
      <div class="head-row">
        <div>
          <Heading ctx={ctx} block={block} />
          <Markdown text={str(block.intro)} class="prose muted" />
        </div>
        {limit > 0 && events.length > limit ? (
          <a class="btn ghost" href="/whats-on">
            Everything on →
          </a>
        ) : null}
      </div>
      {shown.length === 0 ? (
        <div class="card empty">Nothing on the calendar just now — check back soon.</div>
      ) : (
        <div class="list">
          {shown.map((event) => {
            const at = publicStart(event);
            const [day, month] = formatDay(at).split("/");
            return (
              <div class="card event">
                <div class="date">
                  <b>{day}</b>
                  <span>{month}</span>
                </div>
                <div>
                  <h3>{event.title}</h3>
                  <div class="muted small">
                    <At ms={at} />
                    {" · "}
                    {formatDuration(Math.round((shiftEnd(event) - at) / 60_000))}
                    {event.location ? ` · ${event.location}` : ""}
                  </div>
                  {event.publicDescription ? <div class="small blurb">{event.publicDescription}</div> : null}
                  <Interest ctx={ctx} shiftId={event.id} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Band>
  );
};

const Leadership: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const portraits = list<{ name: string; image: number | null }>(block.portraits);
  const people = leaders(ctx.guildId);
  return (
    <Band block={block}>
      <Heading ctx={ctx} block={block} />
      <Markdown text={str(block.intro)} class="prose muted" />
      {people.length === 0 ? (
        ctx.editing ? <p class="muted">Nobody on the roster holds a senior position yet.</p> : null
      ) : (
        <div class="grid cards-3 people">
          {people.map((person) => {
            const portrait = portraits.find(
              (entry) => entry.name.trim().toLowerCase() === person.name.trim().toLowerCase(),
            );
            const initials = person.name
              .split(/\s+/)
              .map((part) => part[0] ?? "")
              .join("")
              .slice(0, 2)
              .toUpperCase();
            return (
              <div class="card person">
                {portrait && typeof portrait.image === "number" && ctx.assets.has(portrait.image) ? (
                  <Picture ctx={ctx} id={portrait.image} class="portrait" />
                ) : (
                  <div class="avatar">{initials}</div>
                )}
                <h3>{person.name}</h3>
                <p class="muted small">{person.position}</p>
              </div>
            );
          })}
        </div>
      )}
    </Band>
  );
};

/**
 * "I'm interested", for somebody signed in with a Discord account linked:
 * the same mark the Interested button on the Discord post makes, so they get
 * the same reminder.
 */
const Interest: FC<{ ctx: RenderContext; shiftId: number }> = ({ ctx, shiftId }) => {
  if (ctx.editing || !ctx.visitor) return null;
  const marks = getEventInterest(shiftId);
  const count = marks.length;
  const mine = ctx.visitor.linkedUserId ? marks.some((entry) => entry.userId === ctx.visitor!.linkedUserId) : false;
  const tally = count > 0 ? <span class="muted small">{count} interested</span> : null;

  if (!ctx.visitor.linkedUserId) {
    return (
      <div class="event-interest small">
        {tally} {tally ? " · " : ""}
        <a href={`/link-discord?next=${encodeURIComponent(hereOf(ctx))}`}>Link Discord</a> to get a reminder.
      </div>
    );
  }
  return (
    <form class="event-interest" method="post" action="/whats-on/interest">
      <input type="hidden" name="_csrf" value={ctx.visitor.csrf} />
      <input type="hidden" name="shift" value={String(shiftId)} />
      <input type="hidden" name="next" value={hereOf(ctx)} />
      <button class={`btn small ${mine ? "primary" : "ghost"}`} type="submit" aria-pressed={mine ? "true" : "false"}>
        {mine ? "✓ Interested" : "I'm interested"}
      </button>{" "}
      {tally}
    </form>
  );
};

/** Quick-pick amounts, from "1000, 5000" to numbers. */
function amountsOf(raw: string): number[] {
  return raw
    .split(/[,\s]+/)
    .map((part) => Number(part.replace(/[^0-9]/g, "")))
    .filter((value) => Number.isInteger(value) && value > 0)
    .slice(0, 6);
}

/** Say how much, and go to the bank. */
const Donate: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const amounts = amountsOf(str(block.amounts));
  const organisation = ctx.organisation ?? "";
  // The two boxes of wording, whichever have anything in them.
  const boxes = [str(block.needs), str(block.more)]
    .map((text) => text.split("{organisation}").join(organisation).trim())
    .filter(Boolean);
  const form = !ctx.donations ? (
    <p class="muted">Giving online isn't set up just yet. Any member of staff can make you a payment link in the meantime.</p>
  ) : ctx.editing ? (
    <p class="muted small">Visitors who are signed in see an amount box and a button here.</p>
  ) : ctx.visitor ? (
    <form method="post" action="/donate/link" class="donate-form">
      <input type="hidden" name="_csrf" value={ctx.visitor.csrf} />
      <input type="hidden" name="next" value={hereOf(ctx)} />
      <label for="donate-amount">How much would you like to give?</label>
      <div class="donate-row">
        <input id="donate-amount" name="amount" type="text" inputmode="numeric" placeholder="5000" list="donate-amounts" required />
        <button class="btn primary" type="submit">
          Go to the payment page
        </button>
      </div>
      {amounts.length > 0 ? (
        <>
          <datalist id="donate-amounts">
            {amounts.map((amount) => (
              <option value={String(amount)} />
            ))}
          </datalist>
          <div class="quick">
            {amounts.map((amount) => (
              <button class="btn small ghost" type="submit" name="amount" value={String(amount)} formnovalidate>
                ${amount.toLocaleString("en-US")}
              </button>
            ))}
          </div>
        </>
      ) : null}
      <p class="muted small">It reaches us marked with the name of the character you're signed in as.</p>
    </form>
  ) : (
    <a class="btn gtaw" href={`/auth/login?for=site&next=${encodeURIComponent(hereOf(ctx))}`}>
      <span class="pip">GW</span> Sign in with GTA:World to give
    </a>
  );

  return (
    <Band block={block}>
      <Heading ctx={ctx} block={block} />
      <Markdown text={str(block.intro)} class="prose muted" />
      <div class="card donate-card">{form}</div>
      {boxes.length > 0 ? (
        <div class={`grid ${boxes.length === 2 ? "cards-2" : ""} donate-info`}>
          {boxes.map((text) => (
            <Markdown text={text} class="prose card" />
          ))}
        </div>
      ) : null}
    </Band>
  );
};

/** The latest news articles. */
const News: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const limit = num(block.limit);
  return (
    <Band block={block}>
      <div class="head-row">
        <div>
          <Heading ctx={ctx} block={block} />
          <Markdown text={str(block.intro)} class="prose muted" />
        </div>
        {moreNewsThan(ctx.guildId, limit) && ctx.page.slug !== "news" ? (
          <a class="btn ghost" href="/news">
            All the news →
          </a>
        ) : null}
      </div>
      <NewsCards guildId={ctx.guildId} limit={limit} />
    </Band>
  );
};

/**
 * The food pantries open now: every pantry partner marked Partner on the
 * dashboard, read as the page is drawn, so one appears the moment it's
 * accepted and goes when it's moved on.
 */
const Pantries: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const pantries = listActivePantries(ctx.guildId);
  return (
    <Band block={block}>
      <Heading ctx={ctx} block={block} />
      <Markdown text={str(block.intro)} class="prose muted" />
      {pantries.length === 0 ? (
        <div class="card empty">
          <Markdown text={str(block.empty)} class="prose" />
        </div>
      ) : (
        <div class={`grid cards-${Math.min(3, Math.max(2, pantries.length))} pantries`}>
          {pantries.map((pantry) => (
            <article class="card pantry-card">
              <div class="meta">
                <span class="tag ok">Active</span>
              </div>
              <h3>{pantry.business}</h3>
              {pantry.listingAddress || pantry.listingHours ? (
                <dl class="pantry-facts">
                  {pantry.listingAddress ? (
                    <>
                      <dt>Where</dt>
                      <dd>{pantry.listingAddress}</dd>
                    </>
                  ) : null}
                  {pantry.listingHours ? (
                    <>
                      <dt>When</dt>
                      <dd>{pantry.listingHours}</dd>
                    </>
                  ) : null}
                </dl>
              ) : ctx.editing ? (
                <p class="muted small">No address yet: add it on the dashboard, under Pantry partners.</p>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </Band>
  );
};

/** A line and a button to the Pantry providers page, with how many are open on it. */
const PantryLink: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const open = listActivePantries(ctx.guildId).length;
  return (
    <Band block={block} class="pantry-link">
      <div class="pantry-cta">
        <div>
          <h2 {...mark(ctx, block, "heading")}>{str(block.heading)}</h2>
          {str(block.body) || ctx.editing ? <p {...mark(ctx, block, "body")}>{str(block.body)}</p> : null}
        </div>
        <a class="btn primary" href={`/${PANTRY_PROVIDERS_SLUG}`}>
          {str(block.label) || PANTRY_LINK.label}
          {open > 0 ? <span class="btn-count">{open} open</span> : null}
        </a>
      </div>
    </Band>
  );
};

/** Businesses registering to host a pantry: the form, or where theirs has got to. */
const Pantry: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const here = hereOf(ctx);
  const character = ctx.visitor?.character ?? null;
  const sent = character ? currentFor(ctx.guildId, character.id) : null;
  const body = ctx.editing ? (
    <p class="muted small">Visitors who are signed in see the form here: name, business name, foot traffic and their staff contacts.</p>
  ) : store.getConfig(ctx.guildId).pantryOpen !== 1 && !sent ? (
    <p class="muted">We aren't taking on new pantry partners at the moment. Do check back.</p>
  ) : !ctx.visitor ? (
    <a class="btn gtaw" href={`/auth/login?for=site&next=${encodeURIComponent(here)}`}>
      <span class="pip">GW</span> Sign in with GTA:World to register
    </a>
  ) : !character ? (
    <a class="btn" href={`/characters?next=${encodeURIComponent(here)}`}>
      Choose which character is registering
    </a>
  ) : sent ? (
    <PantrySent interest={sent} />
  ) : (
    <PantryForm csrf={ctx.visitor.csrf} next={here} values={{ name: character.name }} />
  );
  const aside = str(block.aside);

  return (
    <Band block={block}>
      <div id="pantry">
        <Heading ctx={ctx} block={block} />
        <Markdown text={str(block.intro)} class="prose muted" />
        <div class={aside ? "grid cards-2 pantry-grid" : ""}>
          <div class="card">{body}</div>
          {aside ? <Markdown text={aside} class="prose card" /> : null}
        </div>
      </div>
    </Band>
  );
};

/** A paid sign-up: its fee and places, and the form, or where their entry stands. */
const Registration: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const aside = str(block.aside);
  return (
    <Band block={block}>
      <div id={REGISTER_ANCHOR}>
        <Heading ctx={ctx} block={block} />
        <Markdown text={str(block.intro)} class="prose muted" />
        <div class={aside ? "grid cards-2 pantry-grid" : ""}>
          <div class="card">
            <RegistrationPanel
              guildId={ctx.guildId}
              slug={str(block.registration).trim().toLowerCase()}
              here={hereOf(ctx)}
              viewer={ctx.visitor ? { csrf: ctx.visitor.csrf, character: ctx.visitor.character ?? null } : null}
              editing={ctx.editing}
            />
          </div>
          {aside ? <Markdown text={aside} class="prose card" /> : null}
        </div>
      </div>
    </Band>
  );
};

/** Sponsoring a registration: the application, where it stands, and thanks to those who have. */
const SponsorSection: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const aside = str(block.aside);
  return (
    <Band block={block}>
      <div id={SPONSOR_ANCHOR}>
        <Heading ctx={ctx} block={block} />
        <Markdown text={str(block.intro)} class="prose muted" />
        <div class={aside ? "grid cards-2 pantry-grid" : ""}>
          <div class="card">
            <SponsorPanel
              guildId={ctx.guildId}
              slug={str(block.registration).trim().toLowerCase()}
              here={hereOf(ctx)}
              viewer={ctx.visitor ? { csrf: ctx.visitor.csrf, character: ctx.visitor.character ?? null } : null}
              editing={ctx.editing}
            />
          </div>
          {aside ? <Markdown text={aside} class="prose card" /> : null}
        </div>
      </div>
    </Band>
  );
};

/** The facts about the position this page is for, and the way to apply. */
const PositionFacts: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const slug = ctx.page.slug.startsWith("positions/") ? ctx.page.slug.slice("positions/".length) : "";
  const position = publicPosition(ctx.guildId, slug);
  if (!position) {
    return ctx.editing ? (
      <Band block={block}>
        <p class="muted">This section only shows on a position's own page.</p>
      </Band>
    ) : null;
  }

  return (
    <Band block={block}>
      <div class="card facts">
        <div class="facts-list">
          <div>
            <span class="muted small">Pay</span>
            <b>{position.pay}</b>
            {position.ceiling ? <span class="muted small">{position.ceiling}</span> : null}
          </div>
          {position.minAge ? (
            <div>
              <span class="muted small">Minimum age</span>
              <b>{position.minAge}</b>
            </div>
          ) : null}
          <div>
            <span class="muted small">Applications</span>
            <b>{position.open ? "Open" : position.filled ? "Filled" : "Closed for now"}</b>
          </div>
        </div>
        <div class="facts-cta">
          <h3 {...mark(ctx, block, "heading")}>{str(block.heading)}</h3>
          {str(block.body) || ctx.editing ? (
            <p class="muted small" {...mark(ctx, block, "body")}>
              {str(block.body)}
            </p>
          ) : null}
          {position.open ? (
            <a class={ctx.signedIn ? "btn primary" : "btn gtaw"} href={`/apply/${position.slug}`}>
              {ctx.signedIn ? "Apply now" : "Sign in with GTA:World to apply"}
            </a>
          ) : (
            <span class="tag warn">
              {position.filled ? "This position has been filled" : "Not taking applications just now"}
            </span>
          )}
        </div>
      </div>
    </Band>
  );
};

/** One block, or nothing if it is hidden and nobody is editing. */
export const RenderBlock: FC<{ ctx: RenderContext; block: Block; filter?: string | null }> = ({ ctx, block, filter }) => {
  if (block.hidden && !ctx.editing) return null;
  switch (block.type) {
    case "hero":
      return <Hero ctx={ctx} block={block} />;
    case "intro":
      return <Intro ctx={ctx} block={block} />;
    case "text":
      return <Text ctx={ctx} block={block} />;
    case "split":
      return <Split ctx={ctx} block={block} />;
    case "cards":
      return <Cards ctx={ctx} block={block} />;
    case "faq":
      return <Faq ctx={ctx} block={block} />;
    case "gallery":
      return <Gallery ctx={ctx} block={block} />;
    case "cta":
      return <Cta ctx={ctx} block={block} />;
    case "positions":
      return <Positions ctx={ctx} block={block} filter={filter ?? null} />;
    case "events":
      return <Events ctx={ctx} block={block} />;
    case "leadership":
      return <Leadership ctx={ctx} block={block} />;
    case "position":
      return <PositionFacts ctx={ctx} block={block} />;
    case "donate":
      return <Donate ctx={ctx} block={block} />;
    case "pantry":
      return <Pantry ctx={ctx} block={block} />;
    case "pantries":
      return <Pantries ctx={ctx} block={block} />;
    case "registration":
      return <Registration ctx={ctx} block={block} />;
    case "sponsor":
      return <SponsorSection ctx={ctx} block={block} />;
    case "pantryLink":
      return <PantryLink ctx={ctx} block={block} />;
    case "news":
      return <News ctx={ctx} block={block} />;
  }
};
