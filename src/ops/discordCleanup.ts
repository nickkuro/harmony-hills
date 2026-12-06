import type { Client } from "discord.js";

/**
 * Taking something the bot posted off Discord, when the record behind it is
 * deleted. Best-effort: a thread or message already gone, or one the bot can
 * no longer reach, is left as it is, and says so by returning false.
 */

/** Deletes a channel or thread. */
export async function dropChannel(client: Client, id: string | null): Promise<boolean> {
  if (!id) return false;
  try {
    const channel = await client.channels.fetch(id);
    if (!channel || channel.isDMBased()) return false;
    await channel.delete();
    return true;
  } catch {
    return false;
  }
}

/**
 * Deletes one message, by its id. Not fetched first: deleting by id needs no
 * Read Message History, which a channel may well not give the bot.
 */
export async function dropMessage(client: Client, channelId: string | null, messageId: string | null): Promise<boolean> {
  if (!channelId || !messageId) return false;
  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return false;
    await channel.messages.delete(messageId);
    return true;
  } catch {
    return false;
  }
}
