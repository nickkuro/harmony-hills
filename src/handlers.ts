import * as store from "./db/store.js";
import { recordName } from "./characters.js";
import { permissionsForPosition } from "./permissions.js";
import { EMPLOYMENT_STATUS_META } from "./types.js";

/**
 * Who an application can be handed to.
 *
 * Everybody working here whose position (or second job) lets them work on
 * applications, read from the personnel files the same way access is, plus
 * the server owner, who can always open them. Manage Server holders aren't
 * listed: Discord is the only place that knows who they are, and a list that
 * depends on the gateway's member cache would change from one page load to
 * the next.
 */
export interface HandlerChoice {
  userId: string;
  /** The character name on their file, or null for somebody with no file. */
  name: string | null;
  position: string | null;
  /** Their GTA:World account, where they've linked one. */
  gtaw: { username: string; gtawId: number } | null;
}

export function handlerChoices(guildId: string, ownerId: string | null): HandlerChoice[] {
  const config = store.getConfig(guildId);
  const chosen = new Map<string, HandlerChoice>();

  for (const record of store.getRoster(guildId)) {
    if (EMPLOYMENT_STATUS_META[record.employmentStatus].former) continue;
    if (chosen.has(record.userId)) continue;
    const position = [record.currentPosition, record.alsoPosition].find((held) =>
      permissionsForPosition(config, held).has("applications.work"),
    );
    if (!position) continue;
    chosen.set(record.userId, {
      userId: record.userId,
      name: recordName(record) || null,
      position,
      gtaw: null,
    });
  }

  if (ownerId && !chosen.has(ownerId)) {
    const record = store.getPersonnelRecord(guildId, ownerId);
    chosen.set(ownerId, {
      userId: ownerId,
      name: record ? recordName(record) || null : null,
      position: record?.currentPosition ?? null,
      gtaw: null,
    });
  }

  for (const choice of chosen.values()) {
    const link = store.getGtawLinkByUserId(guildId, choice.userId);
    choice.gtaw = link ? { username: link.username, gtawId: link.gtawId } : null;
  }

  return [...chosen.values()].sort((a, b) =>
    (a.name ?? "￿").localeCompare(b.name ?? "￿"),
  );
}
