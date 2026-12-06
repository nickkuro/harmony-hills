import type { Client } from "discord.js";
import * as changelog from "../db/changelogStore.js";
import * as store from "../db/store.js";
import type { ChangelogEntry } from "../db/changelogStore.js";
import { logAction } from "../audit.js";
import { postPending } from "../changelog.js";
import { fail, ok, type OpResult } from "./types.js";

/** Writing and removing the changelog notes staff add themselves. */

const MAX_TITLE = 120;
const MAX_BODY = 3500;

/** A note, shown on the dashboard and posted to the changelog channel. */
export async function writeNote(
  client: Client,
  actorId: string,
  guildId: string,
  input: { title: string; body: string },
): Promise<OpResult<ChangelogEntry>> {
  const title = input.title.trim().replace(/\s+/g, " ");
  const body = input.body.replace(/\r\n/g, "\n").trim();
  if (!title) return fail("It needs a title.");
  if (title.length > MAX_TITLE) return fail(`Keep the title to ${MAX_TITLE} characters.`);
  if (!body) return fail("Say what changed.");
  if (body.length > MAX_BODY) return fail(`Keep it to ${MAX_BODY} characters.`);

  const entry = changelog.addEntry({
    guildId,
    releaseKey: null,
    title,
    body,
    authorId: actorId,
    createdAt: Date.now(),
  });

  logAction(client, {
    guildId,
    actorId,
    action: "changelog.write",
    summary: `Wrote a changelog entry: ${title}`,
    level: "minor",
  });

  await postPending(client, guildId).catch((error: unknown) => {
    console.error("[changelog] posting failed", error);
  });
  const after = changelog.getEntry(entry.id) ?? entry;

  const channelSet = Boolean(store.getConfig(guildId).changelogChannelId);
  return ok(after, [
    after.postState === "posted"
      ? `Posted **${title}** to the changelog channel.`
      : channelSet
        ? `Added **${title}** to the changelog, but it couldn't be posted to Discord yet. I'll keep trying for a few minutes; check I can post in the changelog channel.`
        : `Added **${title}** to the changelog. No changelog channel is set, so it's on the dashboard only.`,
  ]);
}

/** Takes a note off the dashboard, and its post out of the channel. */
export async function deleteNote(
  client: Client,
  actorId: string,
  guildId: string,
  id: number,
): Promise<OpResult<null>> {
  const entry = changelog.getEntry(id);
  if (!entry || entry.guildId !== guildId) return fail("That entry doesn't exist any more.");
  if (entry.releaseKey) return fail("The bot's own updates stay on the changelog.");

  if (entry.channelId && entry.messageId) {
    try {
      const channel = await client.channels.fetch(entry.channelId);
      if (channel && channel.isTextBased()) {
        const message = await channel.messages.fetch(entry.messageId);
        await message.delete();
      }
    } catch {
      // Already gone, or out of reach: the dashboard copy goes either way.
    }
  }

  changelog.deleteEntry(entry.id);
  logAction(client, {
    guildId,
    actorId,
    action: "changelog.delete",
    summary: `Removed the changelog entry: ${entry.title}`,
    level: "minor",
  });

  return ok(null, [`Removed **${entry.title}**.`]);
}
