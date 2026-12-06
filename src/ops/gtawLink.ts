import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as publicStore from "../db/publicStore.js";
import { logAction } from "../audit.js";
import { backfillCharacters } from "../characters.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Ties a GTA:World account to a Discord account with a code from the website.
 *
 * The website knows the GTA:World account, because GTA:World said so at
 * sign-in; Discord knows the Discord account, because it is the one running
 * the command. The code is what carries the first across to the second: it is
 * only ever shown to the signed-in account, lasts a quarter of an hour, and
 * works once.
 */

/** "abcd efgh", "ABCDEFGH" and "ABCD-EFGH" all mean the same code. */
export function normaliseCode(typed: string): string {
  const bare = typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return bare.length === 8 ? `${bare.slice(0, 4)}-${bare.slice(4)}` : bare;
}

export async function linkWithCode(
  client: Client,
  guildId: string,
  userId: string,
  typed: string,
): Promise<OpResult<{ username: string; already: boolean }>> {
  const code = publicStore.takeLinkCode(guildId, normaliseCode(typed));
  if (!code) {
    return fail(
      "That code isn't one I know, or it has run out. Codes last fifteen minutes and work once: get a fresh one from the website.",
    );
  }

  const existing = store.getGtawLinkByGtawId(code.gtawId);
  if (existing && existing.userId !== userId) {
    return fail(
      "That GTA:World account is already linked to a different Discord account. Ask a manager to disconnect it first.",
    );
  }

  const held = store.getGtawLinkByUserId(guildId, userId);
  if (held && held.gtawId !== code.gtawId) {
    return fail(
      "Your Discord account is already linked to a different GTA:World account. Ask a manager to disconnect it first.",
    );
  }

  store.saveGtawLink({
    gtawId: code.gtawId,
    guildId,
    userId,
    username: code.username,
    characters: code.characters,
  });

  // Files from before the link are matched to characters by name, the same
  // as a first sign-in to the dashboard does.
  const report = backfillCharacters(guildId, userId, code.characters);
  const link = store.getGtawLinkByUserId(guildId, userId);
  if (link && link.activeCharacterId === null && link.characters.length === 1) {
    store.setActiveCharacter(guildId, userId, link.characters[0]!.id);
  }

  if (!existing) {
    logAction(client, {
      guildId,
      actorId: userId,
      action: "web.gtaw.link",
      summary: "Linked a GTA:W account from the website",
      level: "important",
      details: [
        { name: "GTA:W account", value: `${code.username} (${code.gtawId})` },
        {
          name: "Characters",
          value:
            code.characters.map((entry) => `${entry.firstname} ${entry.lastname}`.trim()).join(", ") ||
            "none listed",
        },
        ...(report.matched.length > 0
          ? [{ name: "Files matched", value: report.matched.map((match) => `#${match.record.sequence}`).join(", ") }]
          : []),
      ],
    });
  }

  return ok({ username: code.username, already: Boolean(existing) });
}
