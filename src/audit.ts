import {
  ChannelType,
  EmbedBuilder,
  type Client,
  type ForumChannel,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "./db/store.js";
import type { EventLevel, GuildConfig } from "./types.js";

/**
 * Audit logging.
 *
 * Every entry is written to SQLite and, if a destination is configured, posted
 * to Discord. Logging is strictly best-effort: a failure here must never break
 * the action being logged, so nothing in this module throws and every call site
 * fires and forgets.
 */

/** Colour per area, so the log is scannable at a glance. */
/**
 * Colour per area, taken from the first segment of the action key.
 *
 * `meeting`, `event` and `web` were falling through to grey — the two newer
 * kinds because they post `meeting.cancel` and `event.conclude` rather than
 * `shift.*`, and the dashboard because nothing there was ever coloured.
 */
const AREA_COLOURS: Record<string, number> = {
  application: 0x3b82f6,
  personnel: 0x1abc9c,
  shift: 0x8b5cf6,
  meeting: 0x8b5cf6,
  event: 0xf59e0b,
  treasury: 0x16a34a,
  web: 0x235450,
  config: 0xf59e0b,
  danger: 0xef4444,
};

export interface AuditEntry {
  guildId: string;
  /** Who did it. */
  actorId: string;
  /** Dotted key, e.g. `application.status` — also used to filter `/logs`. */
  action: string;
  /** One-line human description. */
  summary: string;
  level: EventLevel;
  /** What was acted on, e.g. `Application #12`. */
  target?: string | null;
  /** The person acted upon, when there is one. */
  targetUserId?: string | null;
  /** Extra key/value context shown as embed fields. */
  details?: { name: string; value: string }[];
  /** Jump link to the thing that changed. */
  link?: string | null;
  /** Marks destructive actions so they stand out in red. */
  danger?: boolean;
}

function shouldPost(config: GuildConfig, level: EventLevel): boolean {
  if (config.logLevel === "off") return false;
  if (config.logLevel === "all") return true;
  return level === "important";
}

/**
 * Records an action. Returns immediately — the Discord post happens in the
 * background so logging can never slow down or fail the caller.
 */
export function logAction(client: Client, entry: AuditEntry): void {
  try {
    store.recordAuditEntry({
      guildId: entry.guildId,
      actorId: entry.actorId,
      action: entry.action,
      summary: entry.summary,
      level: entry.level,
      target: entry.target ?? null,
      targetUserId: entry.targetUserId ?? null,
      details: entry.details ? JSON.stringify(entry.details) : null,
    });
  } catch (error) {
    console.error("[audit] failed to record entry", error);
  }

  void postToDiscord(client, entry).catch((error: unknown) => {
    console.error("[audit] failed to post entry", error);
  });
}

async function postToDiscord(client: Client, entry: AuditEntry): Promise<void> {
  const config = store.getConfig(entry.guildId);
  if (!config.logChannelId || !shouldPost(config, entry.level)) return;

  const channel = await resolveLogChannel(client, config);
  if (!channel) return;

  const area = entry.action.split(".")[0] ?? "";
  const embed = new EmbedBuilder()
    .setAuthor({ name: entry.summary })
    .setColor(
      entry.danger ? AREA_COLOURS.danger! : (AREA_COLOURS[area] ?? 0x9aa0a6),
    )
    .setDescription(
      [
        `**Who:** <@${entry.actorId}>`,
        entry.targetUserId ? `**Subject:** <@${entry.targetUserId}>` : "",
        entry.target ? `**What:** ${entry.target}` : "",
        entry.link ? `**Where:** ${entry.link}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .setFooter({ text: `${entry.action}${entry.level === "minor" ? " · minor" : ""}` })
    .setTimestamp();

  if (entry.details && entry.details.length > 0) {
    embed.addFields(
      entry.details.slice(0, 10).map((field) => ({
        name: field.name.slice(0, 256),
        value: field.value.slice(0, 1024) || "—",
        inline: field.value.length <= 40,
      })),
    );
  }

  await channel.send({
    embeds: [embed],
    allowedMentions: { parse: [] },
  });
}

/**
 * Resolves where the log should go.
 *
 * The configured target may be a text channel, a thread someone else made, or a
 * forum. Forums can't hold messages directly, so one thread is opened and its
 * id remembered; if that thread is later archived it is reopened, and if it is
 * deleted a fresh one is made.
 */
async function resolveLogChannel(
  client: Client,
  config: GuildConfig,
): Promise<GuildTextBasedChannel | null> {
  // A thread already resolved for a forum target.
  if (config.logThreadId) {
    const thread = await client.channels
      .fetch(config.logThreadId)
      .catch(() => null);

    if (thread?.isThread()) {
      if (thread.archived) {
        await thread.setArchived(false, "New audit log entry").catch(() => undefined);
      }
      return thread;
    }

    // Thread is gone — fall through and make a new one.
    store.updateConfig(config.guildId, { logThreadId: null });
  }

  const target = await client.channels
    .fetch(config.logChannelId!)
    .catch(() => null);
  if (!target) return null;

  if (target.type === ChannelType.GuildForum) {
    const thread = await (target as ForumChannel).threads
      .create({
        name: config.logThreadName || "Audit log",
        message: {
          content: "Audit log opened. Actions taken through the bot are recorded here.",
        },
        reason: "Audit log destination",
      })
      .catch((error: unknown) => {
        console.error("[audit] couldn't open a log thread in the forum", error);
        return null;
      });

    if (!thread) return null;

    store.updateConfig(config.guildId, { logThreadId: thread.id });
    return thread;
  }

  // A text channel, or a thread the target itself points at.
  if (target.isTextBased() && !target.isDMBased()) {
    if (target.isThread() && target.archived) {
      await target.setArchived(false, "New audit log entry").catch(() => undefined);
    }
    return target as GuildTextBasedChannel;
  }

  return null;
}
