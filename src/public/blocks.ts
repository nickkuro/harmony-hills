import { randomBytes } from "node:crypto";
import { readFrame, type PhotoFrame } from "../photoFrame.js";
import {
  IF_SOMETHING_LOOKS_WRONG,
  RATHER_THAN_A_TRANSFER,
  WHAT_YOU_NEED,
  WORTH_KNOWING,
  largeGifts,
} from "../donationInfo.js";

/**
 * What a page on the public website is made of.
 *
 * A page is an ordered list of blocks, and a block is one of the sections the
 * site was designed from: a hero, a run of cards, a question-and-answer list.
 * Every block type is described once, here, by the fields it holds — and that
 * one description is what the renderer reads, what the editor draws its form
 * from and what a save is checked against. A field can only ever be edited as
 * the thing that reads it back.
 *
 * Nothing in here trusts what it is given. Blocks arrive from the database,
 * from a form and from the editor's script, and all three go through
 * `readBlocks`, which keeps what it recognises, trims it to size and drops the
 * rest.
 */

export const BLOCK_TYPES = [
  "hero",
  "intro",
  "text",
  "split",
  "cards",
  "faq",
  "gallery",
  "cta",
  "positions",
  "events",
  "leadership",
  "position",
  "donate",
  "pantry",
  "pantries",
  "pantryLink",
  "news",
  "registration",
  "sponsor",
] as const;

export type BlockType = (typeof BLOCK_TYPES)[number];

/**
 * The Donate section's starting wording: the same words the Discord donation
 * panel and `/help topic:Donating` use. Once on a page they belong to the page,
 * and editing them there changes the website alone.
 */
export const DONATE_WORDING = {
  needs: [...WHAT_YOU_NEED, "", ...WORTH_KNOWING].join("\n"),
  more: [RATHER_THAN_A_TRANSFER, "", ...largeGifts("{organisation}"), "", IF_SOMETHING_LOOKS_WRONG].join("\n"),
};

/** The Pantry providers page: fixed, so its address never changes under the button. */
export const PANTRY_PROVIDERS_SLUG = "pantry-providers";

/** What the Pantry providers list says before there are any. */
export const PANTRIES_EMPTY =
  "There aren't any open just yet. Check back soon.\n\nRun a business? [Host a pantry with us.](/pantry-partners)";

/** The Pantry providers button's starting words, also put on the home page. */
export const PANTRY_LINK = {
  heading: "Need food?",
  body: "Our food pantries are free, for anybody who needs them, no questions asked.",
  label: "Find a food pantry",
};

export function isBlockType(value: string): value is BlockType {
  return (BLOCK_TYPES as readonly string[]).includes(value);
}

/** A button: what it says and where it goes. */
export interface LinkButton {
  label: string;
  href: string;
}

/**
 * How one field is edited and checked.
 *
 * `markdown` is a paragraph box whose contents are rendered with the same
 * markdown the rest of the site uses. `image` holds an uploaded image's id,
 * and beside it, under the same key with `Frame` on the end, how the photo
 * sits in its frame (see `PhotoFrame`).
 * `list` is a repeating group — cards, questions, stats — each item described
 * by `item`.
 */
export type FieldSpec =
  | { key: string; label: string; kind: "text"; max: number; hint?: string }
  | { key: string; label: string; kind: "textarea" | "markdown"; max: number; hint?: string }
  | { key: string; label: string; kind: "image"; hint?: string }
  | { key: string; label: string; kind: "link"; hint?: string }
  | { key: string; label: string; kind: "toggle"; hint?: string }
  | { key: string; label: string; kind: "number"; min: number; max: number; hint?: string }
  | { key: string; label: string; kind: "choice"; options: readonly { value: string; label: string }[]; hint?: string }
  | { key: string; label: string; kind: "list"; item: readonly FieldSpec[]; max: number; itemLabel: string; hint?: string }
  | { key: string; label: string; kind: "images"; max: number; hint?: string };

export { FRAME_ZOOM, readFrame, type PhotoFrame } from "../photoFrame.js";

/**
 * Where an image field's framing is kept: `image` → `imageFrame`. For a
 * gallery's `images`, `imagesFrame` holds one per photo, by the photo's id,
 * so taking a photo out or moving it along takes its framing with it.
 */
export function frameKey(key: string): string {
  return `${key}Frame`;
}

/**
 * Each photo field's framing, copied across from `source`: none for a field
 * with no photo, and for a gallery only the photos it still shows.
 */
function readFrames(specs: readonly FieldSpec[], source: Record<string, unknown>, into: Record<string, unknown>): void {
  for (const spec of specs) {
    if (spec.kind === "image") {
      into[frameKey(spec.key)] = into[spec.key] === null ? null : readFrame(source[frameKey(spec.key)]);
    } else if (spec.kind === "images") {
      const given = source[frameKey(spec.key)];
      const frames: Record<string, PhotoFrame> = {};
      if (given && typeof given === "object") {
        for (const id of into[spec.key] as number[]) {
          const frame = readFrame((given as Record<string, unknown>)[String(id)]);
          if (frame) frames[String(id)] = frame;
        }
      }
      into[frameKey(spec.key)] = frames;
    }
  }
}

export const CARD_ICONS = [
  "sprout",
  "farm",
  "book",
  "heart",
  "people",
  "sun",
  "drop",
  "tool",
  "calendar",
  "star",
] as const;

const EYEBROW: FieldSpec = { key: "eyebrow", label: "Small heading above", kind: "text", max: 60 };
const HEADING: FieldSpec = { key: "heading", label: "Heading", kind: "text", max: 140 };
const TINT: FieldSpec = {
  key: "tint",
  label: "Shaded background",
  kind: "toggle",
  hint: "Alternating shaded and plain sections is what keeps a long page readable.",
};

export interface BlockTypeMeta {
  label: string;
  /** One line, for the "add a section" picker. */
  blurb: string;
  /** Filled from the database rather than typed. The editor sets the words around it. */
  live: boolean;
  fields: readonly FieldSpec[];
}

export const BLOCK_META: Record<BlockType, BlockTypeMeta> = {
  hero: {
    label: "Hero",
    blurb: "The big photo at the top of a page, with a headline and buttons.",
    live: false,
    fields: [
      EYEBROW,
      { key: "heading", label: "Headline", kind: "text", max: 120 },
      { key: "body", label: "Tagline", kind: "textarea", max: 400 },
      { key: "image", label: "Background photo", kind: "image", hint: "Landscape, 1920 wide or more." },
      { key: "primary", label: "Main button", kind: "link" },
      { key: "secondary", label: "Second button", kind: "link" },
    ],
  },
  intro: {
    label: "Page heading",
    blurb: "A plain title and a line of introduction, for the top of a page with no photo.",
    live: false,
    fields: [EYEBROW, { key: "heading", label: "Title", kind: "text", max: 120 }, { key: "body", label: "Introduction", kind: "markdown", max: 1200 }],
  },
  text: {
    label: "Text",
    blurb: "A heading and as many paragraphs as you like.",
    live: false,
    fields: [EYEBROW, HEADING, { key: "body", label: "Text", kind: "markdown", max: 8000 }, TINT],
  },
  split: {
    label: "Text beside a photo",
    blurb: "Words on one side and a photo on the other, with optional figures underneath.",
    live: false,
    fields: [
      EYEBROW,
      HEADING,
      { key: "body", label: "Text", kind: "markdown", max: 4000 },
      { key: "image", label: "Photo", kind: "image" },
      {
        key: "side",
        label: "Photo on the",
        kind: "choice",
        options: [
          { value: "right", label: "Right" },
          { value: "left", label: "Left" },
        ],
      },
      {
        key: "stats",
        label: "Figures",
        kind: "list",
        itemLabel: "Figure",
        max: 4,
        hint: "Type a number, or {staff}, {shifts} or {events} for the live count.",
        item: [
          { key: "value", label: "Figure", kind: "text", max: 20 },
          { key: "label", label: "What it counts", kind: "text", max: 40 },
        ],
      },
      TINT,
    ],
  },
  cards: {
    label: "Cards",
    blurb: "Two to six short cards side by side — what we do, our values.",
    live: false,
    fields: [
      EYEBROW,
      HEADING,
      { key: "intro", label: "Introduction", kind: "markdown", max: 1200 },
      {
        key: "cards",
        label: "Cards",
        kind: "list",
        itemLabel: "Card",
        max: 6,
        item: [
          {
            key: "icon",
            label: "Icon",
            kind: "choice",
            options: CARD_ICONS.map((icon) => ({ value: icon, label: icon[0]!.toUpperCase() + icon.slice(1) })),
          },
          { key: "title", label: "Title", kind: "text", max: 60 },
          { key: "body", label: "Text", kind: "textarea", max: 400 },
          { key: "image", label: "Photo", kind: "image", hint: "Optional. Shown under the card's text." },
        ],
      },
      TINT,
    ],
  },
  faq: {
    label: "Questions and answers",
    blurb: "A list of questions that open to show their answers.",
    live: false,
    fields: [
      EYEBROW,
      HEADING,
      {
        key: "items",
        label: "Questions",
        kind: "list",
        itemLabel: "Question",
        max: 40,
        item: [
          { key: "question", label: "Question", kind: "text", max: 200 },
          { key: "answer", label: "Answer", kind: "markdown", max: 2000 },
        ],
      },
      TINT,
    ],
  },
  gallery: {
    label: "Photo gallery",
    blurb: "A grid of photos.",
    live: false,
    fields: [EYEBROW, HEADING, { key: "images", label: "Photos", kind: "images", max: 24 }, TINT],
  },
  cta: {
    label: "Call to action",
    blurb: "The dark band with one line and one button — donate, apply, get in touch.",
    live: false,
    fields: [
      { key: "heading", label: "Headline", kind: "text", max: 120 },
      { key: "body", label: "Line underneath", kind: "textarea", max: 300 },
      { key: "button", label: "Button", kind: "link" },
    ],
  },
  positions: {
    label: "Open positions",
    blurb: "The jobs you can apply for, with pay read live from the pay scale.",
    live: true,
    fields: [
      EYEBROW,
      HEADING,
      { key: "intro", label: "Introduction", kind: "markdown", max: 1200 },
      { key: "limit", label: "How many to show (0 for all)", kind: "number", min: 0, max: 20 },
      { key: "filters", label: "Paid and volunteer tabs", kind: "toggle" },
      TINT,
    ],
  },
  events: {
    label: "What's on",
    blurb: "Upcoming events, straight from the events calendar.",
    live: true,
    fields: [
      EYEBROW,
      HEADING,
      { key: "intro", label: "Introduction", kind: "markdown", max: 1200 },
      { key: "limit", label: "How many to show (0 for all)", kind: "number", min: 0, max: 50 },
      TINT,
    ],
  },
  leadership: {
    label: "Leadership",
    blurb: "Everybody in a senior position, read from the roster, with a portrait where you've given one.",
    live: true,
    fields: [
      EYEBROW,
      HEADING,
      { key: "intro", label: "Introduction", kind: "markdown", max: 1200 },
      {
        key: "portraits",
        label: "Portraits",
        kind: "list",
        itemLabel: "Portrait",
        max: 12,
        hint: "The name as it's written on their record, and a photo of them.",
        item: [
          { key: "name", label: "Name", kind: "text", max: 80 },
          { key: "image", label: "Photo", kind: "image" },
        ],
      },
      TINT,
    ],
  },
  position: {
    label: "Position facts",
    blurb: "Pay, minimum age, whether it's open and the Apply button, for this position.",
    live: true,
    fields: [
      { key: "heading", label: "Heading", kind: "text", max: 80 },
      { key: "body", label: "Next to the button", kind: "textarea", max: 400 },
    ],
  },
  donate: {
    label: "Donate",
    blurb: "Somebody signed in says how much and goes straight to the bank's payment page.",
    live: true,
    fields: [
      EYEBROW,
      HEADING,
      { key: "intro", label: "Introduction", kind: "markdown", max: 1500 },
      {
        key: "amounts",
        label: "Suggested amounts",
        kind: "text",
        max: 120,
        hint: "Whole dollars, separated by commas, like 1000, 5000, 25000. Offered as quick picks; any amount still works.",
      },
      {
        key: "needs",
        label: "Left-hand box",
        kind: "markdown",
        max: 4000,
        hint: "Starts with what a donor needs and what's worth knowing. Write whatever suits; leave it empty to leave the box out.",
      },
      {
        key: "more",
        label: "Right-hand box",
        kind: "markdown",
        max: 4000,
        hint: "Starts with giving another way and the rules on large gifts. {organisation} becomes the charity's name. Leave it empty to leave the box out.",
      },
      TINT,
    ],
  },
  news: {
    label: "News",
    blurb: "The latest news articles, written on the dashboard under Administration → News.",
    live: true,
    fields: [
      EYEBROW,
      HEADING,
      { key: "intro", label: "Introduction", kind: "markdown", max: 1200 },
      { key: "limit", label: "How many to show (0 for all)", kind: "number", min: 0, max: 30 },
      TINT,
    ],
  },
  pantry: {
    label: "Pantry partners form",
    blurb: "Businesses register interest in hosting a food pantry: name, business, foot traffic and their staff contacts.",
    live: true,
    fields: [
      EYEBROW,
      HEADING,
      { key: "intro", label: "Introduction", kind: "markdown", max: 1500 },
      {
        key: "aside",
        label: "Beside the form",
        kind: "markdown",
        max: 2000,
        hint: "What happens next, what you ask of them, anything worth knowing. Leave it empty to leave the box out.",
      },
      TINT,
    ],
  },
  registration: {
    label: "Registration form",
    blurb: "A paid sign-up, like a 5K run: the entry fee, places left, and the form that sends them to pay.",
    live: true,
    fields: [
      EYEBROW,
      HEADING,
      { key: "intro", label: "Introduction", kind: "markdown", max: 1500 },
      {
        key: "registration",
        label: "Which registration",
        kind: "text",
        max: 40,
        hint: "Its short name, like 5k, from Scheduling → Registrations on the dashboard.",
      },
      {
        key: "aside",
        label: "Beside the form",
        kind: "markdown",
        max: 2000,
        hint: "What's included, the rules, anything worth knowing. Leave it empty to leave the box out.",
      },
      TINT,
    ],
  },
  sponsor: {
    label: "Sponsor form",
    blurb: "Businesses ask to sponsor a registration, like the 5K, and get a booth: you approve them, then they pay here.",
    live: true,
    fields: [
      EYEBROW,
      HEADING,
      { key: "intro", label: "Introduction", kind: "markdown", max: 1500 },
      {
        key: "registration",
        label: "Which registration",
        kind: "text",
        max: 40,
        hint: "The short name of what's being sponsored, like 5k, from Scheduling → Registrations on the dashboard.",
      },
      {
        key: "aside",
        label: "Beside the form",
        kind: "markdown",
        max: 2000,
        hint: "What a sponsor gets: the booth, a mention, anything else. Leave it empty to leave the box out.",
      },
      TINT,
    ],
  },
  pantries: {
    label: "Pantry providers",
    blurb: "The food pantries open now: every pantry partner marked Partner, with where to find it.",
    live: true,
    fields: [
      EYEBROW,
      HEADING,
      { key: "intro", label: "Introduction", kind: "markdown", max: 1200 },
      {
        key: "empty",
        label: "When there are none yet",
        kind: "markdown",
        max: 600,
        hint: "Shown instead of the list until the first pantry partner is accepted.",
      },
      TINT,
    ],
  },
  pantryLink: {
    label: "Pantry providers button",
    blurb: "A line and a button to the Pantry providers page, showing how many pantries are open.",
    live: true,
    fields: [
      { key: "heading", label: "Headline", kind: "text", max: 120 },
      { key: "body", label: "Line underneath", kind: "textarea", max: 300 },
      {
        key: "label",
        label: "Button words",
        kind: "text",
        max: 40,
        hint: "How many pantries are open is added to the button by itself.",
      },
      TINT,
    ],
  },
};

/** One block, as it is stored: its type, an id, and whatever its fields hold. */
export interface Block {
  id: string;
  type: BlockType;
  hidden: boolean;
  [field: string]: unknown;
}

export function newBlockId(): string {
  return randomBytes(6).toString("base64url");
}

// ---------------------------------------------------------------------------
// Reading untrusted blocks
// ---------------------------------------------------------------------------

/** Where a button may point: somewhere on this site, or anywhere over https. */
export function isSafeLink(href: string): boolean {
  const value = href.trim();
  if (/^\/(?!\/)[^\s]*$/.test(value)) return true;
  return /^https:\/\/[^\s]+$/i.test(value);
}

function readText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // Line endings made uniform, and nothing kept that can't be seen.
  return value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
}

function readLine(value: unknown, max: number): string {
  return readText(value, max).replace(/\s+/g, " ");
}

function readLink(value: unknown): LinkButton | null {
  if (!value || typeof value !== "object") return null;
  const link = value as Record<string, unknown>;
  const label = readLine(link.label, 40);
  const href = readLine(link.href, 500);
  if (!label || !href || !isSafeLink(href)) return null;
  return { label, href };
}

function readImage(value: unknown): number | null {
  const id = typeof value === "string" ? Number(value) : value;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
}

function readField(spec: FieldSpec, value: unknown): unknown {
  switch (spec.kind) {
    case "text":
      return readLine(value, spec.max);
    case "textarea":
    case "markdown":
      return readText(value, spec.max);
    case "image":
      return readImage(value);
    case "link":
      return readLink(value);
    case "toggle":
      return value === true || value === 1 || value === "1" || value === "on";
    case "number": {
      const n = typeof value === "string" ? Number(value) : value;
      if (typeof n !== "number" || !Number.isFinite(n)) return spec.min;
      return Math.min(spec.max, Math.max(spec.min, Math.round(n)));
    }
    case "choice": {
      const options = spec.options.map((option) => option.value);
      return typeof value === "string" && options.includes(value) ? value : options[0];
    }
    case "images":
      return Array.isArray(value)
        ? value.map(readImage).filter((id): id is number => id !== null).slice(0, spec.max)
        : [];
    case "list":
      if (!Array.isArray(value)) return [];
      return value
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
        .map((item) => {
          const read: Record<string, unknown> = {};
          for (const inner of spec.item) read[inner.key] = readField(inner, item[inner.key]);
          readFrames(spec.item, item, read);
          return read;
        })
        // An item with nothing typed into it is an empty row, not an item.
        .filter((item) => spec.item.some((inner) => isFilled(item[inner.key]) && inner.kind !== "choice"))
        .slice(0, spec.max);
  }
}

function isFilled(value: unknown): boolean {
  if (typeof value === "string") return value.length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return value !== null && value !== undefined && value !== false;
}

/** One block, kept to what its type allows. Null for anything unrecognised. */
export function readBlock(raw: unknown): Block | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const type = typeof source.type === "string" ? source.type : "";
  if (!isBlockType(type)) return null;

  const id =
    typeof source.id === "string" && /^[A-Za-z0-9_-]{4,24}$/.test(source.id)
      ? source.id
      : newBlockId();

  const block: Block = { id, type, hidden: source.hidden === true };
  for (const spec of BLOCK_META[type].fields) {
    block[spec.key] = readField(spec, source[spec.key]);
  }
  readFrames(BLOCK_META[type].fields, source, block);

  /*
   * A Donate section from before its two boxes could be written in. Where it
   * showed the standard wording, that wording becomes its starting text, so
   * the page reads exactly as it did and the words are now there to edit.
   * One saved since has both keys, even empty, and is left as it is.
   */
  if (type === "donate" && source.needs === undefined && source.more === undefined && source.details !== false) {
    block.needs = DONATE_WORDING.needs;
    block.more = DONATE_WORDING.more;
  }
  return block;
}

/** A page's blocks, from JSON or already parsed. Anything unreadable is dropped. */
export function readBlocks(raw: unknown): Block[] {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const blocks: Block[] = [];
  for (const item of value.slice(0, 60)) {
    const block = readBlock(item);
    if (!block) continue;
    // Ids must be unique on a page: they are how the editor finds a block.
    if (seen.has(block.id)) block.id = newBlockId();
    seen.add(block.id);
    blocks.push(block);
  }
  return blocks;
}

/** A fresh block of a type, with sensible starting words. */
export function blankBlock(type: BlockType): Block {
  const starts: Partial<Record<BlockType, Record<string, unknown>>> = {
    hero: { heading: "A new headline", body: "A sentence or two about it." },
    intro: { heading: "A new page" },
    text: { heading: "A new section", body: "Write here." },
    split: { heading: "A new section", body: "Write here.", side: "right" },
    cards: {
      heading: "A new set of cards",
      cards: [
        { icon: "sprout", title: "First", body: "A line about it." },
        { icon: "people", title: "Second", body: "A line about it." },
        { icon: "sun", title: "Third", body: "A line about it." },
      ],
    },
    faq: { heading: "Questions", items: [{ question: "A question?", answer: "Its answer." }] },
    gallery: { heading: "Photos" },
    cta: { heading: "A call to action", body: "One line on why.", button: { label: "Go", href: "/" } },
    positions: { eyebrow: "Join the team", heading: "Open positions", limit: 0, filters: true },
    events: { eyebrow: "What's on", heading: "Coming up", limit: 0 },
    leadership: { eyebrow: "Who we are", heading: "Leadership" },
    position: { heading: "Interested?", body: "Sign in with GTA:World and choose which character is applying." },
    donate: { eyebrow: "Give", heading: "Make a donation", amounts: "1000, 5000, 25000" },
    pantry: { eyebrow: "Get involved", heading: "Register your interest" },
    pantries: { eyebrow: "Food pantries", heading: "Where to find one", empty: PANTRIES_EMPTY },
    pantryLink: PANTRY_LINK,
    news: { eyebrow: "News", heading: "The latest from us", limit: 3 },
    registration: { eyebrow: "Sign up", heading: "Enter now" },
    sponsor: { eyebrow: "Sponsors", heading: "Sponsor it" },
  };
  return readBlock({ type, ...(starts[type] ?? {}) })!;
}

/** Every image a set of blocks points at, so an image in use can't be deleted. */
export function imagesIn(blocks: Block[]): number[] {
  const found = new Set<number>();
  const walk = (specs: readonly FieldSpec[], holder: Record<string, unknown>) => {
    for (const spec of specs) {
      const value = holder[spec.key];
      if (spec.kind === "image" && typeof value === "number") found.add(value);
      if (spec.kind === "images" && Array.isArray(value)) {
        for (const id of value) if (typeof id === "number") found.add(id);
      }
      if (spec.kind === "list" && Array.isArray(value)) {
        for (const item of value) walk(spec.item, item as Record<string, unknown>);
      }
    }
  };
  for (const block of blocks) walk(BLOCK_META[block.type].fields, block);
  return [...found];
}
