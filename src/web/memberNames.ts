import type { Guild } from "discord.js";

/**
 * Server nicknames for the ids a page is about to print.
 *
 * A raw snowflake tells a reader nothing. It is the right thing to store and
 * the wrong thing to show, so every page that prints one looks the name up
 * first and falls back to the number only when there is no name to be had.
 *
 * The gateway cache answers almost all of it: the members intent is on, so the
 * bot knows the member list and a nickname is there for the reading. The
 * fetch below is the remainder — somebody who joined in the seconds since the
 * last gateway event, or a page naming an account that has since left — and it
 * is what keeps this working if that intent is ever switched off in the portal
 * rather than the page filling up with numbers.
 */

/** How long a looked-up name is trusted. A nickname changes rarely. */
const CACHE_MS = 10 * 60 * 1000;

/**
 * How many unknown ids one page render will go and ask about.
 *
 * With the intent on this is rarely reached. Without it, a long audit log can
 * name fifty people the bot has never seen, and fifty requests to draw one
 * page is not a trade worth making: whatever is left over shows as its id and
 * is looked up on the next render, by which time the ones fetched this time
 * are already known.
 */
const MAX_LOOKUPS = 25;

/** Null is remembered too: somebody who has left should not be asked after twice. */
const seen = new Map<string, { name: string | null; readAt: number }>();

export type MemberNames = Map<string, string>;

function fresh(id: string): { name: string | null } | null {
  const held = seen.get(id);
  if (!held) return null;
  if (Date.now() - held.readAt > CACHE_MS) {
    seen.delete(id);
    return null;
  }
  return held;
}

/**
 * Looks up every id a page needs, and hands back the ones that have a name.
 *
 * Never throws and never blocks on a slow request for long: a page that could
 * not name somebody still has everything else on it worth reading.
 */
export async function namesFor(
  guild: Guild | null,
  ids: Iterable<string | null | undefined>,
): Promise<MemberNames> {
  const names: MemberNames = new Map();
  if (!guild) return names;

  const wanted = new Set<string>();
  for (const id of ids) {
    if (id && /^\d{17,20}$/.test(id)) wanted.add(id);
  }

  const missing: string[] = [];

  for (const id of wanted) {
    const cached = guild.members.cache.get(id);
    if (cached) {
      names.set(id, cached.displayName);
      continue;
    }

    const held = fresh(id);
    if (held) {
      if (held.name) names.set(id, held.name);
      continue;
    }

    missing.push(id);
  }

  // Fetched one at a time on purpose: asking for a list goes over the gateway
  // and needs the intent this bot deliberately does without.
  await Promise.all(
    missing.slice(0, MAX_LOOKUPS).map(async (id) => {
      const member = await guild.members.fetch(id).catch(() => null);
      seen.set(id, { name: member?.displayName ?? null, readAt: Date.now() });
      if (member) names.set(id, member.displayName);
    }),
  );

  return names;
}

/** Dropped when a session ends, so a rename is picked up on the next sign-in. */
export function forgetMemberNames(): void {
  seen.clear();
}
