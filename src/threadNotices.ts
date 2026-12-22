import { MessageType, type Message } from "discord.js";

/**
 * Tidying away "Sustainable Horizons started a thread: 🔔 …".
 *
 * Discord posts that line in the channel whenever the bot starts a thread
 * under a message, like a shift's reminder thread. The thread is already
 * shown on the post it hangs off, so the line says nothing new and pushes
 * real conversation up the channel. Once the thread is confirmed to exist,
 * the line goes; if the thread can't be found, it stays, so nothing is ever
 * lost from sight.
 *
 * Only the bot's own notices: a member starting a thread is their business.
 */

/** How long to wait before each look for the thread: now, then twice more. */
const LOOKS_MS = [0, 2_000, 5_000];

/** Channels where deleting failed once, so the log says it once, not every time. */
const warned = new Set<string>();

export async function clearThreadNotice(
  message: Message,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<boolean> {
  if (message.type !== MessageType.ThreadCreated) return false;
  const me = message.client.user;
  if (!me || message.author.id !== me.id) return false;
  // The notice points at the thread it announces.
  const threadId = message.reference?.channelId;
  if (!threadId) return false;

  for (const delay of LOOKS_MS) {
    if (delay > 0) await wait(delay);
    const thread = await message.client.channels.fetch(threadId).catch(() => null);
    if (!thread || !thread.isThread()) continue;
    try {
      await message.delete();
      return true;
    } catch (error) {
      if (!warned.has(message.channelId)) {
        warned.add(message.channelId);
        console.warn(`[threads] couldn't remove a "started a thread" notice in channel ${message.channelId}`, error);
      }
      return false;
    }
  }
  return false;
}
