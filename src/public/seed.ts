import * as site from "../db/siteStore.js";
import {
  PANTRIES_EMPTY,
  PANTRY_LINK,
  PANTRY_PROVIDERS_SLUG,
  newBlockId,
  readBlock,
  readBlocks,
  type BlockType,
} from "./blocks.js";
import { publicPositions, type PublicPosition } from "./live.js";
import * as registrations from "../db/registrationStore.js";

/**
 * The pages the site starts with.
 *
 * The layout the mock-ups were approved in, with placeholder words that say
 * they are placeholders. Everything here is a starting point for the editor,
 * not a fixture: once a page exists it is never seeded again, so nothing
 * written through the editor is ever overwritten by this.
 */

type Seed = { type: BlockType } & Record<string, unknown>;

const PLACEHOLDER = "Placeholder — ";

const HOME: Seed[] = [
  {
    type: "hero",
    eyebrow: "A San Andreas charity",
    heading: "Growing Los Santos, one seedling at a time.",
    body: `${PLACEHOLDER}a sentence or two on who we are and why it matters.`,
    primary: { label: "See open positions", href: "/positions" },
    secondary: { label: "Donate", href: "/donate" },
  },
  { type: "pantryLink", ...PANTRY_LINK },
  {
    type: "split",
    eyebrow: "Our mission",
    heading: "Placeholder mission heading",
    body: `${PLACEHOLDER}two or three paragraphs about the charity: where it started, what it does day to day, and what a donation or an afternoon of volunteering actually turns into.`,
    side: "right",
    stats: [
      { value: "{staff}", label: "on the team" },
      { value: "{shifts}", label: "shifts this month" },
      { value: "{events}", label: "events coming up" },
    ],
  },
  {
    type: "cards",
    eyebrow: "What we do",
    heading: "Placeholder \"what we do\" heading",
    tint: true,
    cards: [
      { icon: "sprout", title: "The nursery", body: `${PLACEHOLDER}growing saplings and seedlings for parks, streets and gardens across the county.` },
      { icon: "farm", title: "Community farms", body: `${PLACEHOLDER}plots worked by volunteers, with the harvest going back to the people who need it.` },
      { icon: "book", title: "Open days & education", body: `${PLACEHOLDER}tours, school visits and workshops for anybody curious about where food comes from.` },
    ],
  },
  { type: "positions", eyebrow: "Join the team", heading: "Open positions", limit: 3 },
  { type: "events", eyebrow: "What's on", heading: "Coming up", limit: 3, tint: true },
  {
    type: "cta",
    heading: "Help us plant the next thousand",
    body: `${PLACEHOLDER}every dollar goes on seed, soil and the tools to use them.`,
    button: { label: "Donate", href: "/donate" },
  },
];

const ABOUT: Seed[] = [
  { type: "intro", eyebrow: "About us", heading: "Who we are", body: `${PLACEHOLDER}an introduction to the charity in a sentence or two.` },
  {
    type: "split",
    eyebrow: "Our story",
    heading: "Placeholder story heading",
    body: `${PLACEHOLDER}how it started, who started it, and what it has grown into since.`,
    side: "left",
  },
  {
    type: "cards",
    eyebrow: "What we stand for",
    heading: "Our values",
    tint: true,
    cards: [
      { icon: "heart", title: "Placeholder value", body: `${PLACEHOLDER}a line about it.` },
      { icon: "people", title: "Placeholder value", body: `${PLACEHOLDER}a line about it.` },
      { icon: "sun", title: "Placeholder value", body: `${PLACEHOLDER}a line about it.` },
    ],
  },
  { type: "leadership", eyebrow: "Who runs it", heading: "Leadership" },
];

const POSITIONS: Seed[] = [
  {
    type: "intro",
    eyebrow: "Join the team",
    heading: "Open positions",
    body: `${PLACEHOLDER}a short introduction to working with us. Pay below is read live from the pay scale, so it's never out of date.`,
  },
  { type: "positions", limit: 0, filters: true },
];

const WHATS_ON: Seed[] = [
  { type: "intro", eyebrow: "What's on", heading: "Coming up", body: `${PLACEHOLDER}a line about the events we run and who they're for.` },
  { type: "events", limit: 0 },
];

const DONATE: Seed[] = [
  { type: "intro", eyebrow: "Donate", heading: "Help us grow", body: `${PLACEHOLDER}a short appeal.` },
  {
    type: "text",
    heading: "Where it goes",
    body: `${PLACEHOLDER}what a donation pays for.`,
  },
  { type: "donate", eyebrow: "Give", heading: "Make a donation", amounts: "1000, 5000, 25000" },
];

const FAQ: Seed[] = [
  { type: "intro", eyebrow: "Questions", heading: "Frequently asked" },
  {
    type: "faq",
    items: [
      { question: "Placeholder question?", answer: `${PLACEHOLDER}its answer.` },
      { question: "Another placeholder question?", answer: `${PLACEHOLDER}its answer.` },
    ],
  },
];

/** The 5K's page: made once, with the first registration. */
const FIVE_K_SLUG = "5k";
/** Businesses sponsoring the 5K, for a booth on the day. */
const FIVE_K_SPONSORS: Seed = {
  type: "sponsor",
  eyebrow: "Sponsors",
  heading: "Sponsor the 5K",
  intro:
    "Give to the run and get a booth on the day, in front of every runner and everybody who comes to cheer. Apply below: we'll approve it, and then you pay here to confirm your booth.",
  registration: "5k",
  aside: `${PLACEHOLDER}what a sponsor gets: where the booths are, how big, and anything else.`,
  tint: true,
};
const FIVE_K: Seed[] = [
  {
    type: "intro",
    eyebrow: "Fundraiser",
    heading: "The 5K Run",
    body: `${PLACEHOLDER}when and where it starts, the route, and what the money raised goes towards.`,
  },
  {
    type: "registration",
    eyebrow: "Sign up",
    heading: "Enter the 5K",
    intro:
      "Sign in with GTA:World and enter as your character, and you'll be taken straight to the bank to pay the entry fee. Your entry counts once the bank confirms it, and your runner number shows here.",
    registration: FIVE_K_SLUG,
    aside: `${PLACEHOLDER}what's included, the rules, and anything runners should bring.`,
  },
  FIVE_K_SPONSORS,
  {
    type: "faq",
    eyebrow: "Questions",
    heading: "Before you run",
    items: [
      {
        question: "I've paid, but it still says not paid.",
        answer: "The bank is checked every minute or so. Give it a couple of minutes and look again. If it still hasn't come through, get in touch and we'll sort it out.",
      },
      { question: "Placeholder question?", answer: `${PLACEHOLDER}its answer.` },
    ],
  },
];

const PANTRY: Seed[] = [
  {
    type: "intro",
    eyebrow: "Pantry partners",
    heading: "Host a food pantry with us",
    body: "Run a shop, a bar, a garage or anywhere else people pass through? Give us a corner and we'll keep it stocked with food for anybody who needs it.",
  },
  {
    type: "cards",
    eyebrow: "How it works",
    heading: "We do the heavy lifting",
    tint: true,
    cards: [
      { icon: "farm", title: "We deliver the food", body: "Fresh from our farms and the nursery, brought to your door and stocked for you, on a regular round." },
      { icon: "people", title: "Your staff meet us", body: "A manager or member of staff is on hand when we arrive, to let us in and show us where it goes." },
      { icon: "heart", title: "Your customers take what they need", body: "Free, no questions asked. Your business becomes somewhere people know they can count on." },
    ],
  },
  {
    type: "pantry",
    eyebrow: "Get involved",
    heading: "Register your interest",
    intro: "Tell us a little about your business and who we'd be working with. We'll be in touch to talk it through.",
    aside:
      "**What we ask of you**\n- A spot for the pantry, somewhere customers can reach it.\n- Somebody on your staff to meet us when we deliver.\n\n**What we bring**\n- The food, delivered and stocked.\n- Anything the pantry needs to look the part.\n\n(( You can also register from our Discord: press **Become a pantry partner** on the applications panel. ))",
  },
];

/**
 * The pantries open to the public. Not in the navigation: people reach it
 * from the button under the home page's hero, which counts them.
 */
const PANTRY_PROVIDERS: Seed[] = [
  {
    type: "intro",
    eyebrow: "Food pantries",
    heading: "Find a food pantry",
    body: "Free food for anybody who needs it, no questions asked. These businesses host one of our pantries: we keep it stocked, and their staff are on hand to help.",
  },
  { type: "pantries", heading: "Where to find one", empty: PANTRIES_EMPTY },
  {
    type: "cta",
    heading: "Run a business?",
    body: "Host a pantry with us. We deliver the food; you give it a corner.",
    button: { label: "Become a pantry partner", href: "/pantry-partners" },
  },
];

const NEWS: Seed[] = [
  { type: "intro", eyebrow: "News", heading: "What we've been up to" },
  { type: "news", limit: 0 },
];

function positionSeed(position: PublicPosition): Seed[] {
  return [
    {
      type: "intro",
      eyebrow: position.track === "volunteer" ? "Volunteering" : "Paid position",
      heading: position.name,
      body: `${PLACEHOLDER}a sentence on what this role is.`,
    },
    {
      type: "text",
      heading: "What you'll do",
      body: `${PLACEHOLDER}the duties, the typical hours, and what a good week looks like.\n\n**Requirements**\n${PLACEHOLDER}anything an applicant needs.`,
    },
    { type: "position", heading: "Interested?", body: "Sign in with GTA:World and choose which of your characters is applying." },
  ];
}

const PAGES: { slug: string; title: string; nav: number | null; seed: Seed[] }[] = [
  { slug: "", title: "Home", nav: null, seed: HOME },
  { slug: "about", title: "About", nav: 1, seed: ABOUT },
  { slug: "positions", title: "Positions", nav: 2, seed: POSITIONS },
  { slug: "whats-on", title: "What's on", nav: 3, seed: WHATS_ON },
  { slug: "donate", title: "Donate", nav: 4, seed: DONATE },
  { slug: "faq", title: "FAQ", nav: 5, seed: FAQ },
  { slug: "pantry-partners", title: "Pantry partners", nav: 6, seed: PANTRY },
  { slug: "news", title: "News", nav: 7, seed: NEWS },
  { slug: PANTRY_PROVIDERS_SLUG, title: "Pantry providers", nav: null, seed: PANTRY_PROVIDERS },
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
 * six fixed ones — which the editor refuses to delete — so nothing removed by
 * hand comes back.
 */
export function ensureSite(guildId: string): void {
  const fresh = site.countSitePages(guildId) === 0;
  if (fresh) {
    for (const page of PAGES) write(guildId, page.slug, page.title, page.nav, page.seed);
  }

  /*
   * The Donate page as first seeded had no way to give on it. Where nobody
   * has published over the seed yet, it gets the donate section now; once a
   * person has published it, it's theirs and is left alone.
   */
  const donate = site.getSitePage(guildId, "donate");
  if (donate && donate.publishedBy === null && donate.draft === null && donate.published) {
    const blocks = readBlocks(donate.published);
    if (!blocks.some((block) => block.type === "donate")) {
      site.updateSitePage(donate.id, donate.version, { published: JSON.stringify(readBlocks(DONATE)) });
    }
  }

  // Pages added after a site was first seeded. They're fixed, so never deleted
  // by hand, and this only ever fills a gap the update itself left.
  for (const page of PAGES) {
    if (site.getSitePage(guildId, page.slug)) continue;
    write(guildId, page.slug, page.title, page.nav, page.seed);
    if (page.slug === PANTRY_PROVIDERS_SLUG && !fresh) addPantryLinkToHome(guildId);
  }

  seedFirstRegistration(guildId);
  addSponsorsToFiveK(guildId);

  // A position added to the scale after the site was seeded gets its page too.
  for (const position of publicPositions(guildId)) {
    const slug = `positions/${position.slug}`;
    if (!site.getSitePage(guildId, slug)) {
      write(guildId, slug, position.name, null, positionSeed(position), `${PLACEHOLDER}a line on this role.`);
    }
  }
}

/**
 * Puts the Pantry providers button on a home page that was seeded before it
 * existed, under the hero: the one way people reach that page, as it's left
 * out of the navigation.
 *
 * Done once, as the Pantry providers page is first made, which only ever
 * happens once. After that the section is the home page's like any other:
 * moved or deleted in the editor, it stays that way. It goes into the
 * published page and into any draft alike, so publishing a draft that was
 * started before this doesn't take it off again.
 */
function addPantryLinkToHome(guildId: string): void {
  const home = site.getSitePage(guildId, "");
  if (!home) return;
  const withLink = (json: string | null): string | null => {
    if (json === null) return null;
    const blocks = readBlocks(json);
    if (blocks.some((block) => block.type === "pantryLink")) return json;
    const hero = blocks.findIndex((block) => block.type === "hero");
    const link = readBlock({ type: "pantryLink", id: newBlockId(), ...PANTRY_LINK });
    if (!link) return json;
    blocks.splice(hero >= 0 ? hero + 1 : 0, 0, link);
    return JSON.stringify(blocks);
  };
  site.updateSitePage(home.id, home.version, { published: withLink(home.published), draft: withLink(home.draft) });
}

/** The pages the site can't do without, which the editor won't delete. */
export const FIXED_SLUGS = new Set(PAGES.map((page) => page.slug));

/**
 * The 5K run: the first registration, at $1,000 an entry, and a page for it in
 * the menu. Made once, before any registration has ever existed, so taking it
 * off the list or deleting its page never brings it back.
 */
function seedFirstRegistration(guildId: string): void {
  if (registrations.countEverMade(guildId) > 0) return;
  registrations.createRegistration({
    guildId,
    slug: FIVE_K_SLUG,
    title: "5K Run",
    fee: 1000,
    capacity: null,
    shiftId: null,
    open: true,
    sponsorsOpen: true,
    sponsorMin: null,
    booths: null,
    createdBy: "website",
  });
  if (!site.getSitePage(guildId, FIVE_K_SLUG)) {
    write(guildId, FIVE_K_SLUG, "5K Run", 8, FIVE_K, "Run 5K for us: enter online and pay your entry fee.");
  }
}

/**
 * Puts the sponsor section on a 5K page made before sponsors existed, under
 * its sign-up. Only where nobody has published over the seed: once a person
 * has, the page is theirs, and the section is theirs to add in the editor.
 */
function addSponsorsToFiveK(guildId: string): void {
  const page = site.getSitePage(guildId, FIVE_K_SLUG);
  if (!page || page.publishedBy !== null || page.draft !== null || !page.published) return;
  const blocks = readBlocks(page.published);
  if (blocks.some((block) => block.type === "sponsor")) return;
  const at = blocks.findIndex((block) => block.type === "registration");
  if (at < 0) return;
  const sponsor = readBlock({ ...FIVE_K_SPONSORS, id: newBlockId() });
  if (!sponsor) return;
  blocks.splice(at + 1, 0, sponsor);
  site.updateSitePage(page.id, page.version, { published: JSON.stringify(blocks) });
}
