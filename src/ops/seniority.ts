import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { isBoard } from "../permissions.js";
import { isSeniorPosition } from "../positions.js";

/**
 * Senior positions are the board's business.
 *
 * A senior position sits on the board, is management, or opens Configuration.
 * Taking somebody on into one, moving somebody into or out of one, and
 * changing the standing of somebody who holds one are for the board alone
 * (and the server owner, and Manage Server unless strict mode is on, the same
 * as every other board decision).
 *
 * Returns why not, or null where the actor may.
 */
export async function seniorRefusal(
  client: Client,
  guildId: string,
  actorId: string,
  positions: (string | null)[],
  doing: string,
): Promise<string | null> {
  const config = store.getConfig(guildId);
  const senior = positions.find((name) => isSeniorPosition(config, name));
  if (!senior) return null;

  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const member = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  if (member && isBoard(member, config)) return null;

  return `**${senior}** is a senior position, so only the board can ${doing}.`;
}

/** The position an application is for, where its track picks one. */
export function appliedPosition(applicationId: number): string | null {
  return store.getAnswerMap(applicationId).get("position") ?? null;
}
