import { ChannelType, type Guild } from "discord.js";

/**
 * The channels and roles a settings page can offer instead of asking for an ID.
 *
 * Everything here reads the gateway cache and never awaits: a settings page
 * that stalled because Discord was slow would be worse than one asking for a
 * number. Where the cache has nothing to offer — the bot is still connecting,
 * or cannot see the guild — the caller falls back to the plain text box, which
 * is what this replaced and still works.
 */

export interface Choice {
  id: string;
  label: string;
  /** The category it sits under, so a long list can be grouped by it. */
  group?: string;
}

/**
 * What a field is choosing between.
 *
 * These mirror the channel types the matching `/appconfig` option accepts, so
 * the two surfaces refuse and offer the same things. A field with none of these
 * is asking for something this cannot list, and keeps its text box.
 */
export type PickFrom =
  | "text"
  | "textOrForum"
  | "forum"
  | "category"
  /** Anywhere a message can land, threads included. The audit log takes these. */
  | "post"
  | "role";

const TEXT = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const THREADS = [
  ChannelType.PublicThread,
  ChannelType.PrivateThread,
  ChannelType.AnnouncementThread,
];

function typesFor(picks: PickFrom): ChannelType[] {
  switch (picks) {
    case "text":
      return TEXT;
    case "textOrForum":
      return [...TEXT, ChannelType.GuildForum];
    case "forum":
      return [ChannelType.GuildForum];
    case "category":
      return [ChannelType.GuildCategory];
    case "post":
      return [...TEXT, ChannelType.GuildForum, ...THREADS];
    default:
      return [];
  }
}

/**
 * The channels of a kind, in the order they appear in Discord.
 *
 * Sorted by their category and then their position rather than by name, so the
 * list reads the way the server does and somebody scanning it is looking where
 * they already know to look.
 */
export function channelChoices(guild: Guild | null, picks: PickFrom): Choice[] {
  if (!guild || picks === "role") return [];

  const wanted = new Set(typesFor(picks));
  if (wanted.size === 0) return [];

  const channels = [...guild.channels.cache.values()].filter((channel) =>
    wanted.has(channel.type),
  );

  return channels
    .map((channel) => {
      const parent = "parent" in channel ? channel.parent : null;
      return {
        id: channel.id,
        label: channel.name ?? channel.id,
        // A thread's parent is a channel rather than a category, which is the
        // more useful thing to say about it anyway.
        ...(parent ? { group: parent.name } : {}),
        sort: [
          parent && "rawPosition" in parent ? parent.rawPosition : -1,
          "rawPosition" in channel ? channel.rawPosition : 0,
        ] as const,
      };
    })
    .sort((one, two) => one.sort[0] - two.sort[0] || one.sort[1] - two.sort[1])
    .map(({ sort: _sort, ...choice }) => choice);
}

/**
 * The roles, highest first, as Discord lists them.
 *
 * `@everyone` is left out: it is not a role anybody assigns, and a list of
 * roles to ping that offers "everyone" first is a mistake waiting to be made.
 * Managed roles — a bot's own, a boost role — are left out for the same
 * reason: they cannot be handed out by hand.
 */
export function roleChoices(guild: Guild | null): Choice[] {
  if (!guild) return [];

  return [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id && !role.managed)
    .sort((one, two) => two.rawPosition - one.rawPosition)
    .map((role) => ({ id: role.id, label: role.name }));
}

/** Everything a settings page might offer, read once per render. */
export function choicesFor(guild: Guild | null, picks: PickFrom): Choice[] {
  return picks === "role" ? roleChoices(guild) : channelChoices(guild, picks);
}
