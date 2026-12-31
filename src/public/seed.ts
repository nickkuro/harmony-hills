import * as site from "../db/siteStore.js";
import { readBlocks, type BlockType } from "./blocks.js";
import { profileKey, publicPositions, type PublicPosition } from "./live.js";
import * as profiles from "../db/positionProfileStore.js";

/**
 * The pages the site starts with.
 *
 * Harmony Hills Farmers Market's own words where we have them (the banner's
 * "Local, Organic, Fresh", the address and the weekend opening) and
 * placeholder words that say they are placeholders everywhere else.
 * Everything here is a starting point for the editor, not a fixture: once a
 * page exists it is never seeded again, so nothing written through the
 * editor is ever overwritten by this.
 */

type Seed = { type: BlockType } & Record<string, unknown>;

const PLACEHOLDER = "Placeholder — ";

const HOME: Seed[] = [
  {
    type: "hero",
    eyebrow: "Local · Organic · Fresh",
    heading: "Fresh from the hills, every weekend.",
    body: "Locally grown, organic produce, picked fresh and brought straight to the stalls. Every day guaranteed. Find us in Harmony, on Bay Tree Canyon Road.",
    primary: { label: "Plan your visit", href: "/visit" },
    secondary: { label: "Work with us", href: "/positions" },
  },
  {
    type: "split",
    eyebrow: "The market",
    heading: "Grown nearby, sold by the people who grew it",
    body: `${PLACEHOLDER}two or three paragraphs about the market: how it started, where the produce comes from, and what a Saturday morning at Harmony Hills looks like.`,
    side: "right",
    stats: [
      { value: "{staff}", label: "on the team" },
      { value: "{shifts}", label: "shifts this month" },
      { value: "{events}", label: "events coming up" },
    ],
  },
  {
    type: "cards",
    eyebrow: "What you'll find",
    heading: "On the stalls this season",
    tint: true,
    cards: [
      { icon: "sprout", title: "Fresh produce", body: `${PLACEHOLDER}seasonal fruit and vegetables, picked the morning they're sold.` },
      { icon: "farm", title: "From our farm", body: `${PLACEHOLDER}eggs, honey, preserves and whatever else the farm turns out.` },
      { icon: "sun", title: "Weekend market", body: "Open every weekend in Harmony, on Bay Tree Canyon Road. Come early for the best of it." },
    ],
  },
  { type: "positions", eyebrow: "Join the team", heading: "We're hiring", limit: 3 },
  { type: "events", eyebrow: "What's on", heading: "Coming up at the market", limit: 3, tint: true },
  {
    type: "cta",
    heading: "Open every weekend!",
    body: "Harmony, on Bay Tree Canyon Road. Local, organic and fresh, every day guaranteed.",
    button: { label: "Get directions", href: "/visit" },
  },
];

const ABOUT: Seed[] = [
  {
    type: "intro",
    eyebrow: "About us",
    heading: "Who we are",
    body: `${PLACEHOLDER}an introduction to Harmony Hills Farmers Market in a sentence or two.`,
  },
  {
    type: "split",
    eyebrow: "Our story",
    heading: "From the hills to your table",
    body: `${PLACEHOLDER}how the market started, who started it, and what it has grown into since.`,
    side: "left",
  },
  {
    type: "cards",
    eyebrow: "What we stand for",
    heading: "Local, organic, fresh",
    tint: true,
    cards: [
      { icon: "farm", title: "Local", body: `${PLACEHOLDER}a line on where the produce is grown.` },
      { icon: "sprout", title: "Organic", body: `${PLACEHOLDER}a line on how it's grown.` },
      { icon: "sun", title: "Fresh", body: `${PLACEHOLDER}a line on how quickly it gets from the field to the stall.` },
    ],
  },
  { type: "leadership", eyebrow: "Who runs it", heading: "The people behind the market" },
];

const PRODUCE: Seed[] = [
  {
    type: "intro",
    eyebrow: "Our produce",
    heading: "What's in season",
    body: `${PLACEHOLDER}a line on what's on the stalls right now.`,
  },
  {
    type: "season",
    heading: "On the stalls",
    boxes: [
      { icon: "sprout", title: "Vegetables", category: "Vegetables", count: 4 },
      { icon: "sun", title: "Fruit", category: "Fruit", count: 4 },
      { icon: "farm", title: "Farm goods", category: "Farm goods", count: 4 },
    ],
    prices: true,
    orderLink: true,
  },
  {
    type: "text",
    heading: "Buying wholesale?",
    body: `Run a restaurant, a shop or a kitchen? We supply businesses as well as the weekend crowd. Get in touch and we'll put an order together. ${PLACEHOLDER}how to reach the market about wholesale.`,
  },
];

const VISIT: Seed[] = [
  {
    type: "intro",
    eyebrow: "Visit us",
    heading: "Open every weekend",
    body: "Find us in Harmony, on Bay Tree Canyon Road.",
  },
  {
    type: "text",
    heading: "Opening hours",
    body: `${PLACEHOLDER}Saturday and Sunday, the hours the stalls are open.\n\n**Getting here**\nHarmony, Bay Tree Canyon Road. ${PLACEHOLDER}parking, and anything that makes it easier to find.`,
  },
];

const POSITIONS: Seed[] = [
  {
    type: "intro",
    eyebrow: "Join the team",
    heading: "Work at the market",
    body: `${PLACEHOLDER}a short introduction to working at Harmony Hills. Pay below is read live from the pay scale, so it's never out of date.`,
  },
  { type: "positions", limit: 0 },
];

const WHATS_ON: Seed[] = [
  {
    type: "intro",
    eyebrow: "What's on",
    heading: "Coming up at the market",
    body: `${PLACEHOLDER}a line about the market days and events we run.`,
  },
  { type: "events", limit: 0 },
];

const FAQ: Seed[] = [
  { type: "intro", eyebrow: "Questions", heading: "Frequently asked" },
  {
    type: "faq",
    items: [
      { question: "When are you open?", answer: "Every weekend. The hours are on the Visit us page." },
      { question: "Where are you?", answer: "In Harmony, on Bay Tree Canyon Road." },
      { question: "Is everything organic?", answer: `${PLACEHOLDER}its answer.` },
    ],
  },
];

const NEWS: Seed[] = [
  { type: "intro", eyebrow: "News", heading: "News from the market" },
  { type: "news", limit: 0 },
];

function positionSeed(position: PublicPosition): Seed[] {
  return [
    {
      type: "intro",
      eyebrow: "Join the team",
      heading: position.name,
      body: `${PLACEHOLDER}a sentence on what this role is.`,
    },
    {
      type: "text",
      heading: "What you'll do",
      body: `${PLACEHOLDER}the duties, the typical hours, and what a good market weekend looks like.\n\n**Requirements**\n${PLACEHOLDER}anything an applicant needs.`,
    },
    { type: "position", heading: "Interested?", body: "Sign in with GTA:World and choose which of your characters is applying." },
  ];
}

const PAGES: { slug: string; title: string; nav: number | null; seed: Seed[] }[] = [
  { slug: "", title: "Home", nav: null, seed: HOME },
  { slug: "about", title: "About", nav: 1, seed: ABOUT },
  { slug: "produce", title: "Our produce", nav: 2, seed: PRODUCE },
  { slug: "visit", title: "Visit us", nav: 3, seed: VISIT },
  { slug: "positions", title: "Positions", nav: 4, seed: POSITIONS },
  { slug: "whats-on", title: "What's on", nav: 5, seed: WHATS_ON },
  { slug: "faq", title: "FAQ", nav: 6, seed: FAQ },
  { slug: "news", title: "News", nav: 7, seed: NEWS },
];

function write(guildId: string, slug: string, title: string, nav: number | null, seed: Seed[], summary = ""): void {
  site.createSitePage({
    guildId,
    slug,
    title,
    summary,
    inNav: nav !== null,
    navOrder: nav ?? 0,
    published: JSON.stringify(readBlocks(seed)),
  });
}

/**
 * Makes sure every starting page exists.
 *
 * Cheap enough to call on every request: it looks for a page only where one
 * is missing. A page somebody has deleted on purpose is only ever one of the
 * fixed ones, which the editor refuses to delete, so nothing removed by hand
 * comes back.
 */
export function ensureSite(guildId: string): void {
  for (const page of PAGES) {
    if (site.getSitePage(guildId, page.slug)) continue;
    write(guildId, page.slug, page.title, page.nav, page.seed);
  }

  fillProduceFromShop(guildId);

  // A position added to the scale after the site was seeded gets its page too.
  for (const position of publicPositions(guildId)) {
    const slug = `positions/${position.slug}`;
    if (!site.getSitePage(guildId, slug)) {
      write(guildId, slug, position.name, null, positionSeed(position), `${PLACEHOLDER}a line on this role.`);
    }
    importPositionWords(guildId, position);
  }
}

/**
 * The produce page's "On the stalls" cards, as first seeded, become the In
 * season section, once: they were only ever placeholders for what's in
 * season, which the shop now knows. Cards anybody has written in are left as
 * they are, and so is a page with unpublished changes.
 */
function fillProduceFromShop(guildId: string): void {
  const page = site.getSitePage(guildId, "produce");
  // Most requests: already done, or written over. Checked before parsing anything.
  if (!page?.published || page.draft !== null || !page.published.includes(PLACEHOLDER) || page.published.includes('"season"')) return;
  const blocks = readBlocks(JSON.parse(page.published));
  const at = blocks.findIndex(
    (block) =>
      block.type === "cards" &&
      Array.isArray(block.cards) &&
      block.cards.length > 0 &&
      (block.cards as { body?: unknown }[]).every((card) => typeof card.body === "string" && card.body.startsWith(PLACEHOLDER)),
  );
  if (at < 0 || blocks.some((block) => block.type === "season")) return;
  const old = blocks[at]!;
  const swapped = readBlocks([{ ...PRODUCE.find((seed) => seed.type === "season")!, id: old.id, heading: old.heading, eyebrow: old.eyebrow, tint: old.tint, hidden: old.hidden }])[0]!;
  blocks[at] = swapped;
  site.updateSitePage(page.id, page.version, { published: JSON.stringify(blocks) });
}

/** Text with the seed's placeholder lines taken out: what's left is somebody's own words. */
function ownWords(text: string): string {
  return text
    .split("\n")
    .filter((line) => !line.trim().startsWith(PLACEHOLDER))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * A position's words moved to the dashboard, once: whatever somebody wrote on
 * its page in the site editor (the summary, the intro, what you'll do and the
 * requirements) becomes the start of what the dashboard edits from now on.
 * Placeholders are left behind.
 */
function importPositionWords(guildId: string, position: PublicPosition): void {
  const key = profileKey(position);
  if (profiles.getProfile(guildId, key)) return;
  const page = site.getSitePage(guildId, `positions/${position.slug}`);
  const blocks = page ? readBlocks(page.draft ?? page.published ?? "[]") : [];
  const about = ownWords(String(blocks.find((block) => block.type === "intro")?.body ?? ""));
  const text = blocks
    .filter((block) => block.type === "text")
    .map((block) => String(block.body ?? ""))
    .join("\n\n");
  const [before, after = ""] = text.split(/\*\*Requirements\*\*/);
  profiles.saveProfile(
    guildId,
    key,
    { summary: ownWords(page?.summary ?? ""), about, duties: ownWords(before ?? ""), requirements: ownWords(after) },
    null,
  );
}

/** The pages the site can't do without, which the editor won't delete. */
export const FIXED_SLUGS = new Set(PAGES.map((page) => page.slug));
