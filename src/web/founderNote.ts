import { EMPLOYMENT_STATUS_META, type ApplicationRow } from "../types.js";

/**
 * A line for the Founder, at the top of every page.
 *
 * Nothing to do with running the place — a quote and a note from Tom, for the
 * one person the dashboard is ultimately theirs. Read off the position on the
 * record of the character they're acting as, the same way every rank is, so
 * it follows them rather than a role and stops if they ever step down.
 */

export interface Quote {
  text: string;
  /** Who said it. Left off a line that's simply Tom's own. */
  by?: string;
}

/*
 * Kept to lines whose authorship holds up, since a misattributed quote is the
 * one way a kind note can end up wrong. Weighted towards growing things, for a
 * charity that grows things.
 */
export const QUOTES: readonly Quote[] = [
  { text: "He who plants a tree plants a hope.", by: "Lucy Larcom" },
  { text: "The creation of a thousand forests is in one acorn.", by: "Ralph Waldo Emerson" },
  { text: "The earth laughs in flowers.", by: "Ralph Waldo Emerson" },
  {
    text: "A society grows great when old men plant trees whose shade they know they shall never sit in.",
    by: "Greek proverb",
  },
  {
    text: "The best time to plant a tree was twenty years ago. The second best time is now.",
    by: "Proverb",
  },
  {
    text: "In every walk with nature one receives far more than he seeks.",
    by: "John Muir",
  },
  {
    text: "Great things are done by a series of small things brought together.",
    by: "Vincent van Gogh",
  },
  { text: "Well done is better than well said.", by: "Benjamin Franklin" },
  {
    text: "Hope is the thing with feathers that perches in the soul.",
    by: "Emily Dickinson",
  },
  {
    text: "Autumn is a second spring when every leaf is a flower.",
    by: "Albert Camus",
  },
  {
    text: "Alone we can do so little; together we can do so much.",
    by: "Helen Keller",
  },
  {
    text: "No act of kindness, no matter how small, is ever wasted.",
    by: "Aesop",
  },
];

/**
 * October's lines, in place of the usual ones for the whole month.
 *
 * Mostly Tom's own, so they carry no name; the two that are somebody else's
 * are ones whose authorship holds up, like the rest.
 */
export const HALLOWEEN_QUOTES: readonly Quote[] = [
  { text: "I'm so glad I live in a world where there are Octobers.", by: "L. M. Montgomery" },
  { text: "Of all the pumpkins in the patch, you're my favourite." },
  { text: "Have a spook-tacular day. You're the pick of the patch." },
  { text: "Boo! Just checking you remembered to smile today." },
  { text: "Sweeter than a whole bag of candy corn." },
  { text: "You're un-boo-lievably wonderful." },
  { text: "Witch way to the best Founder in Los Santos? Right here." },
  { text: "No ghosts in this nursery, just good vibes and growing things." },
  { text: "May your coffee be strong and your pumpkins be plump." },
  { text: "There is something haunting in the light of the moon.", by: "Joseph Conrad" },
  { text: "Hey, pumpkin. The whole patch is proud of you." },
  { text: "Even the scarecrows think you're doing a great job." },
  { text: "Wishing you more treats than tricks today." },
  { text: "Gourd job today. Seriously, gourd job." },
  { text: "Every leaf that falls is cheering you on." },
  { text: "You'll always be my boo." },
];

/**
 * December's lines: Christmas, and love notes from Tom, for the whole month.
 *
 * Mostly his own, so they carry no name; the few that are somebody else's
 * are ones whose authorship holds up, like the rest.
 */
export const CHRISTMAS_QUOTES: readonly Quote[] = [
  { text: "Love came down at Christmas.", by: "Christina Rossetti" },
  { text: "Mariah had it right. All I want for Christmas is you." },
  { text: "You're the star on top of my tree." },
  { text: "Under the mistletoe or anywhere else, it's always you." },
  { text: "The best gift I ever got didn't come wrapped. It came as you." },
  { text: "Of all the lights in Los Santos this month, you shine the brightest." },
  { text: "Warmer than cocoa and sweeter than a candy cane: that's you." },
  { text: "Santa checked his list twice. You're at the top of mine, every year." },
  { text: "I will honour Christmas in my heart, and try to keep it all the year.", by: "Charles Dickens" },
  { text: "Every carol sounds like a love song when I'm with you." },
  { text: "It never snows in Los Santos, but you still make it feel like a white Christmas." },
  { text: "Meet me under the mistletoe?" },
  { text: "You're my favourite thing about this season, and every other one." },
  { text: "Baby, it's cold outside. Never next to you, though." },
  {
    text: "Christmas waves a magic wand over this world, and behold, everything is softer and more beautiful.",
    by: "Norman Vincent Peale",
  },
  { text: "The only thing I need under the tree is you beside it." },
  { text: "Merry Christmas to the one who makes every day feel like the twenty-fifth." },
  { text: "Home for the holidays means wherever you are." },
];

/**
 * February's lines: Valentine's, and love notes from Tom, for the whole month.
 *
 * Mostly his own, so they carry no name; the few that are somebody else's
 * are ones whose authorship holds up, like the rest.
 */
export const VALENTINES_QUOTES: readonly Quote[] = [
  { text: "How do I love thee? Let me count the ways.", by: "Elizabeth Barrett Browning" },
  { text: "Be mine? I ask every February and mean it every day." },
  { text: "Of everything in the nursery, you're still my favourite rose." },
  { text: "If I had a flower for every time I thought of you, we'd need a bigger nursery." },
  { text: "Roses are red, violets are blue, nothing we grow is as lovely as you." },
  { text: "Grow old along with me! The best is yet to be.", by: "Robert Browning" },
  { text: "Cupid didn't miss. Best shot he ever made." },
  { text: "You make Los Santos feel like Paris." },
  { text: "Of all the things we've grown together, us is my favourite." },
  { text: "Sweeter than every box of chocolates in the city." },
  { text: "You still give me butterflies, and not just the ones in the garden." },
  {
    text: "Doubt thou the stars are fire; doubt that the sun doth move; doubt truth to be a liar; but never doubt I love.",
    by: "William Shakespeare",
  },
  { text: "Love you to the moon and back, and round the farm twice." },
  { text: "You had my heart from the start, and you've grown it every day since." },
  { text: "Happy Valentine's, my love. You're still my favourite person to build things with." },
  { text: "My valentine, this year and every year." },
  { text: "Every day with you feels like the fourteenth." },
  { text: "I'd pick you over every flower in the field." },
];

/** Whether it's October, UTC, when the Halloween lines take over. */
export function isHalloweenSeason(now = Date.now()): boolean {
  return new Date(now).getUTCMonth() === 9;
}

/** Whether it's December, UTC, when the Christmas lines take over. */
export function isChristmasSeason(now = Date.now()): boolean {
  return new Date(now).getUTCMonth() === 11;
}

/** Whether it's February, UTC, when the Valentine's lines take over. */
export function isValentinesSeason(now = Date.now()): boolean {
  return new Date(now).getUTCMonth() === 1;
}

/** The month's lines and what the note is signed off with. */
function seasonFor(now: number): { quotes: readonly Quote[]; signOff: string } {
  if (isValentinesSeason(now)) return { quotes: VALENTINES_QUOTES, signOff: "💘" };
  if (isHalloweenSeason(now)) return { quotes: HALLOWEEN_QUOTES, signOff: "🎃" };
  if (isChristmasSeason(now)) return { quotes: CHRISTMAS_QUOTES, signOff: "🎄" };
  return { quotes: QUOTES, signOff: "❤️" };
}

/** What the note is signed off with: a cupid's heart, a pumpkin, a tree, or a heart. */
export function signOffFor(now = Date.now()): string {
  return seasonFor(now).signOff;
}

/** Whether this reader is the Founder, as the character they're acting as. */
export function isFounder(record: ApplicationRow | null): boolean {
  if (!record) return false;
  if (EMPLOYMENT_STATUS_META[record.employmentStatus].former) return false;
  return record.currentPosition?.trim() === "Founder";
}

/**
 * Today's quote.
 *
 * One a day rather than one a page load: a line that changes every click reads
 * as noise, and one that stays put all day is something to come back to. The
 * day is UTC's, like everything else here.
 */
export function quoteFor(now = Date.now()): Quote {
  const day = Math.floor(now / 86_400_000);
  const pool = seasonFor(now).quotes;
  return pool[day % pool.length]!;
}
