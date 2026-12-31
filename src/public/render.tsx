import type { FC } from "hono/jsx";
import { REGISTER_ANCHOR, RegistrationPanel } from "./registrations.js";
import { NewsCards, moreNewsThan } from "./news.js";
import { assetSrc, type SiteAssetRow, type SitePageRow } from "../db/siteStore.js";
import { renderDiscordMarkdown } from "../web/markdown.js";
import { formatDay } from "../dates.js";
import { At } from "./times.js";
import { formatDuration } from "../shiftTime.js";
import { publicStart, shiftEnd } from "../types.js";
import { getEventInterest } from "../db/store.js";
import { readFrame, type Block, type LinkButton } from "./blocks.js";
import { listShopItems } from "../db/shopStore.js";
import { listCategories } from "../db/categoryStore.js";
import { SEASON_LABEL, inSeason, seasonAt } from "../seasons.js";
import { formatMoney } from "../treasury.js";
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
    /** Their GTA:World account, for one vote each. */
    gtawId?: number;
    /** The character they've chosen, for forms that are filled in as one. */
    character?: { id: number; name: string } | null;
  } | null;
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
 * The drawn view that stands in for a photo nobody has uploaded yet: the
 * barn and silo on the hill, a fence, and rows running down to it under a
 * morning sun.
 *
 * Deliberately handsome rather than a grey box: a site that goes live before
 * its photographs arrive should still look finished. Composed around the
 * middle, so it reads in the hero's tall arch and a section's wide frame
 * alike.
 */
const Scene: FC<{ id: string }> = ({ id }) => (
  <svg class="scene-art" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fdebcc" />
        <stop offset=".65" stop-color="#f8cd97" />
        <stop offset="1" stop-color="#f1b27a" />
      </linearGradient>
      <clipPath id={`field-${id}`}>
        <path d="M0 640 C 300 596 600 604 900 622 C 1140 636 1300 612 1440 604 V900 H0Z" />
      </clipPath>
    </defs>
    <rect width="1440" height="900" fill={`url(#sky-${id})`} />
    <circle cx="905" cy="235" r="150" fill="#fff4de" opacity=".5" />
    <circle cx="905" cy="235" r="88" fill="#ef9a5c" />
    <path d="M500 196 q15 -13 30 0 q15 -13 30 0 M592 150 q10 -9 20 0 q10 -9 20 0" stroke="#55574a" stroke-width="4" fill="none" stroke-linecap="round" />

    {/* The hills: far, then the one the barn stands on. */}
    <path d="M0 470 C 200 386 380 402 560 440 C 760 482 900 362 1100 380 C 1260 396 1360 430 1440 420 V900 H0Z" fill="#a4a777" />
    <path d="M0 560 C 240 500 420 472 640 500 C 860 528 1040 472 1240 490 C 1340 500 1400 520 1440 515 V900 H0Z" fill="#6b7447" />

    {/* The trees along the ridge. Their crowns carry a class each so the
        autumn look can turn them from the stylesheet. */}
    {[
      [250, 528, 1],
      [340, 512, 0.8],
      [1090, 488, 1],
      [1185, 494, 0.85],
      [1300, 506, 0.95],
    ].map(([x, y, size], i) => (
      <g transform={`translate(${x} ${y}) scale(${size})`}>
        <rect x="-5" y="-6" width="10" height="40" fill="#3f4433" />
        <circle class={`crown t${i % 4}`} r="34" cy="-26" fill="#4f6a3a" />
        <circle class={`crown-side t${(i + 2) % 4}`} r="22" cx="-18" cy="-8" fill="#5e7a44" />
      </g>
    ))}

    {/* The barn, gambrel-roofed, and its silo. */}
    <g transform="translate(628 306)">
      <path d="M-10 98 L16 40 L85 4 L154 40 L180 98 Z" fill="#3f4433" />
      <rect x="62" y="44" width="46" height="36" fill="#fcf0dc" />
      <rect x="69" y="50" width="32" height="30" fill="#a63f05" />
      <rect x="0" y="92" width="170" height="122" fill="#c84e06" />
      <rect x="0" y="92" width="170" height="7" fill="#fcf0dc" />
      <rect x="52" y="130" width="66" height="84" fill="#a63f05" stroke="#fcf0dc" stroke-width="6" />
      <path d="M52 130 L118 214 M118 130 L52 214" stroke="#fcf0dc" stroke-width="5" />
      <rect x="14" y="120" width="24" height="22" fill="#fcf0dc" />
      <rect x="132" y="120" width="24" height="22" fill="#fcf0dc" />
    </g>
    <g transform="translate(826 288)">
      <rect x="0" y="44" width="58" height="188" fill="#e3d0ad" />
      <path d="M0 44 A29 29 0 0 1 58 44 Z" fill="#55574a" />
      <path d="M0 90 H58 M0 140 H58 M0 190 H58" stroke="#c9b48e" stroke-width="4" />
    </g>

    {/* The field in front, its rows running up to the barn. */}
    <path d="M0 640 C 300 596 600 604 900 622 C 1140 636 1300 612 1440 604 V900 H0Z" fill="#55574a" />
    <g clip-path={`url(#field-${id})`}>
      {Array.from({ length: 18 }, (_, i) => (
        <path d={`M${-560 + i * 150} 900 L ${560 + i * 20} 600`} stroke="#7d8650" stroke-width="12" opacity=".7" />
      ))}
    </g>

    {/* A rail fence across the front. */}
    <path d="M0 732 L1440 712 M0 762 L1440 742" stroke="#fcf0dc" stroke-width="6" opacity=".9" />
    {Array.from({ length: 17 }, (_, i) => (
      <rect x={i * 90 + 20} y={712 - i * 1.2} width="10" height="70" fill="#fcf0dc" opacity=".9" />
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

/**
 * The words on the left; the view through a barn-window arch on the right,
 * with the market's stamp pressed over its corner.
 */
const Hero: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => (
  <section class="hero">
    {/* A few leaves for the autumn look. The stylesheet hides them in any
        other season, and for anybody who has asked for less motion. */}
    <div class="leaves" aria-hidden="true">
      {Array.from({ length: 9 }, () => (
        <i />
      ))}
    </div>
    <div class="wrap hero-grid">
      <div class="hero-copy">
        {str(block.eyebrow) || ctx.editing ? (
          <div class="eyebrow on-hero" {...mark(ctx, block, "eyebrow")}>
            {str(block.eyebrow)}
          </div>
        ) : null}
        <h1 {...mark(ctx, block, "heading")}>{str(block.heading)}</h1>
        {str(block.body) || ctx.editing ? <p {...mark(ctx, block, "body")}>{str(block.body)}</p> : null}
        <div class="ctas">
          <Button link={block.primary} tone="primary" />
          <Button link={block.secondary} tone="ghost" />
        </div>
      </div>
      <div class="hero-art">
        <div class="arch scene">
          {typeof block.image === "number" && ctx.assets.has(block.image) ? (
            <Picture ctx={ctx} id={block.image} class="scene-photo" eager frame={block.imageFrame} edit={{ block, path: "image" }} />
          ) : (
            <Scene id={block.id} />
          )}
        </div>
        <div class="stamp" aria-hidden="true">
          <svg viewBox="0 0 140 140">
            <defs>
              <path id={`stamp-${block.id}`} d="M70 70 m-50 0 a50 50 0 1 1 100 0 a50 50 0 1 1 -100 0" />
            </defs>
            <circle class="stamp-disc" cx="70" cy="70" r="67" />
            <circle class="stamp-ring" cx="70" cy="70" r="34" />
            <text>
              <textPath href={`#stamp-${block.id}`} textLength="304" lengthAdjust="spacing">
                Local · Organic · Fresh ·
              </textPath>
            </text>
            <path class="stamp-barn" fill-rule="evenodd" d="M52 84 V64 L70 51 L88 64 V84 Z M64 84 V72 H76 V84 Z" />
          </svg>
        </div>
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
        {position.open ? "Hiring" : position.filled ? "Filled" : "Closed for now"}
      </span>
      <span class="tag">Paid</span>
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

const Positions: FC<{ ctx: RenderContext; block: Block; filter: string | null }> = ({ ctx, block }) => {
  const limit = num(block.limit);
  const positions = publicPositions(ctx.guildId);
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

/** A sign-up or contest: its facts, and the form, the ballot or the results, as it stands. */
const Registration: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const aside = str(block.aside);
  return (
    <Band block={block}>
      <div id={REGISTER_ANCHOR}>
        <Heading ctx={ctx} block={block} />
        <Markdown text={str(block.intro)} class="prose muted" />
        <div class={aside ? "grid cards-2 form-grid" : ""}>
          <div class="card">
            <RegistrationPanel
              guildId={ctx.guildId}
              slug={str(block.registration).trim().toLowerCase()}
              here={hereOf(ctx)}
              viewer={
                ctx.visitor ? { csrf: ctx.visitor.csrf, character: ctx.visitor.character ?? null, gtawId: ctx.visitor.gtawId } : null
              }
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

/**
 * What's in season, in boxes: each a shop category, filled at random from its
 * items in season now (and those marked all year), so the page changes as the
 * seasons do and from one visit to the next, without anybody editing it.
 */
const InSeason: FC<{ ctx: RenderContext; block: Block }> = ({ ctx, block }) => {
  const season = seasonAt(Date.now());
  const boxes = list<{ icon: string; title: string; category: string; count: number }>(block.boxes);
  const prices = block.prices === true;
  const items = listShopItems(ctx.guildId, true).filter((item) => item.showcase && inSeason(item.seasons, season));
  const categories = listCategories(ctx.guildId);
  const filled = boxes.map((box) => {
    const wanted = box.category.trim().toLowerCase();
    const category = wanted ? categories.find((one) => one.name.trim().toLowerCase() === wanted) : null;
    const pool = wanted ? (category ? items.filter((item) => item.categoryIds.includes(category.id)) : []) : items;
    return { box, category, picks: pickAtRandom(pool, Math.max(1, box.count || 4)) };
  });

  return (
    <Band block={block} class="in-season">
      <div class="head-row">
        <div>
          <Heading ctx={ctx} block={block} />
          <Markdown text={str(block.intro)} class="prose muted" />
        </div>
        <span class={`season-badge ${season}`}>{SEASON_LABEL[season]}</span>
      </div>
      <div class={`grid cards-${Math.min(3, Math.max(2, boxes.length))}`}>
        {filled.map(({ box, category, picks }, i) => (
          <div class="card season-box">
            <div class="ico">
              <Icon name={box.icon} />
            </div>
            <h3 {...mark(ctx, block, `boxes.${i}.title`)}>{box.title || category?.name || "In season"}</h3>
            {picks.length === 0 ? (
              <p class="muted small">
                {ctx.editing && box.category.trim() && !category
                  ? `There's no shop category called "${box.category.trim()}".`
                  : "Nothing in season here just now. Check back soon."}
              </p>
            ) : (
              <ul class="season-items">
                {picks.map((item) => (
                  <li>
                    <span class="season-name">{item.name}</span>
                    {prices ? (
                      <span class="season-price">
                        {formatMoney(item.price)}
                        {item.unit ? <span class="muted"> / {item.unit}</span> : null}
                      </span>
                    ) : null}
                    {item.description ? <span class="season-desc muted small">{item.description}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {block.orderLink === true ? (
        <div class="actions">
          <a class="btn primary" href="/shop">
            Order from the market →
          </a>
        </div>
      ) : null}
    </Band>
  );
};

/** Up to `count` of them, a different handful each time. */
function pickAtRandom<T>(pool: readonly T[], count: number): T[] {
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, count);
}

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
    case "registration":
      return <Registration ctx={ctx} block={block} />;
    case "news":
      return <News ctx={ctx} block={block} />;
    case "season":
      return <InSeason ctx={ctx} block={block} />;
  }
};
