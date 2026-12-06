import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as blocks from "../db/hiringBlockStore.js";
import type { HiringBlock, HiringBlockKind } from "../db/hiringBlockStore.js";
import { logAction } from "../audit.js";
import { isBoard } from "../permissions.js";
import { normaliseName, recordName } from "../characters.js";
import { formatMoment } from "../dates.js";
import { EMPLOYMENT_STATUS_META, type ApplicationRow } from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * The employment blacklist and the OOC ban list: who can't be hired.
 *
 * - **The employment blacklist** is in character. It names a character, almost
 *   always marked from their personnel file once they've left, and stops that
 *   character being taken on again. The same player on another character is
 *   not affected.
 * - **The OOC ban list** is out of character. It names a Discord account and
 *   stops whoever plays it applying or being taken on, as any character.
 *
 * Both are the board's alone: only the board sees them, adds to them or lifts
 * them. Everybody else only ever learns that somebody can't be taken on, and
 * that the board can say why.
 */

export const KIND_META: Record<HiringBlockKind, { label: string; emoji: string }> = {
  blacklist: { label: "Employment blacklist", emoji: "⛔" },
  ooc: { label: "OOC ban list", emoji: "🚫" },
};

const MAX_REASON = 1000;

/** Who is being hired, as far as is known at that point. */
export interface Candidate {
  userId?: string | null;
  recordId?: number | null;
  characterId?: number | null;
  name?: string | null;
}

/** The candidate an application or personnel file describes. */
export function candidateOf(application: ApplicationRow): Candidate {
  return {
    userId: application.userId,
    recordId: application.id,
    characterId: application.gtawCharacterId,
    name: recordName(application),
  };
}

/**
 * The entry that stops this candidate being hired, or null.
 *
 * An OOC ban first, since it covers every character. A blacklisting matches
 * on the file it was marked from, the GTA:W character, or the character's
 * name: names are unique on GTA:World, and an applicant who came back through
 * Discord has no character ID until they're linked.
 */
export function blockFor(guildId: string, candidate: Candidate): HiringBlock | null {
  if (candidate.userId) {
    const banned = blocks
      .listBlocks(guildId, "ooc", true)
      .find((block) => block.userId === candidate.userId);
    if (banned) return banned;
  }

  const name = candidate.name ? normaliseName(candidate.name) : "";
  return (
    blocks.listBlocks(guildId, "blacklist", true).find(
      (block) =>
        (candidate.recordId != null && block.recordId === candidate.recordId) ||
        (candidate.characterId != null && block.characterId === candidate.characterId) ||
        (name !== "" && normaliseName(block.name) === name),
    ) ?? null
  );
}

/**
 * What staff are told when a hire is refused.
 *
 * Says which list, never why: the reason is the board's.
 */
export function refusalFor(block: HiringBlock): string {
  return block.kind === "ooc"
    ? "🚫 They can't be taken on: they're on the **OOC ban list**. Only the board can lift that."
    : `⛔ ${block.name || "This character"} can't be taken on: they're on the **employment blacklist**. Only the board can lift that.`;
}

/** Why this candidate can't be hired, for staff, or null where they can. */
export function hiringRefusal(guildId: string, candidate: Candidate): string | null {
  const block = blockFor(guildId, candidate);
  return block ? refusalFor(block) : null;
}

/** What an applicant is told, where they're refused before they start. */
export function applicantRefusal(block: HiringBlock): string {
  return block.kind === "ooc"
    ? "(( You aren't able to apply with us. If you think that's a mistake, please contact a member of the board. ))"
    : `We're not able to take an application from ${block.name || "this character"}.`;
}

/** Fails closed: somebody who can't be looked up isn't the board. */
async function boardRefusal(client: Client, guildId: string, actorId: string): Promise<string | null> {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const member = guild ? await guild.members.fetch(actorId).catch(() => null) : null;
  if (member && isBoard(member, store.getConfig(guildId))) return null;
  return "The blacklist and the OOC ban list are for the board only.";
}

function cleanReason(raw: string): string | OpResult<never> {
  const reason = raw.trim();
  if (!reason) return fail("Say why. The board will want to know later.");
  if (reason.length > MAX_REASON) return fail(`Keep the reason under ${MAX_REASON} characters.`);
  return reason;
}

/** Marks a personnel file's character unhireable. */
export async function blacklistRecord(
  client: Client,
  actorId: string,
  record: ApplicationRow,
  rawReason: string,
): Promise<OpResult<HiringBlock>> {
  const refused = await boardRefusal(client, record.guildId, actorId);
  if (refused) return fail(refused);
  const reason = cleanReason(rawReason);
  if (typeof reason !== "string") return reason;

  const name = recordName(record);
  const existing = blockFor(record.guildId, { recordId: record.id, characterId: record.gtawCharacterId, name });
  if (existing?.kind === "blacklist") {
    return fail(`${existing.name || "This character"} is already on the employment blacklist.`);
  }

  const block = blocks.addBlock({
    guildId: record.guildId,
    kind: "blacklist",
    userId: record.userId,
    recordId: record.id,
    characterId: record.gtawCharacterId,
    name,
    reason,
    addedBy: actorId,
  });
  audit(client, actorId, block, "added");

  const notes = [`⛔ **${name || `Record #${record.sequence}`}** is on the employment blacklist and can't be taken on again.`];
  if (record.status === "accepted" && !isFormer(record)) {
    notes.push("They still hold their position. Change their standing on their file if they're leaving.");
  }
  return ok(block, notes);
}

/** Blacklists a character who has no file here, by name. */
export async function blacklistCharacter(
  client: Client,
  actorId: string,
  guildId: string,
  input: { name: string; characterId: string; reason: string },
): Promise<OpResult<HiringBlock>> {
  const refused = await boardRefusal(client, guildId, actorId);
  if (refused) return fail(refused);
  const reason = cleanReason(input.reason);
  if (typeof reason !== "string") return reason;

  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return fail("Give the character's name.");
  if (name.length > 96) return fail("That name is too long.");
  const rawId = input.characterId.trim();
  if (rawId && !/^\d{1,10}$/.test(rawId)) return fail("A GTA:W character ID is a number.");
  const characterId = rawId ? Number(rawId) : null;

  const existing = blockFor(guildId, { characterId, name });
  if (existing?.kind === "blacklist") return fail(`${existing.name} is already on the employment blacklist.`);

  const block = blocks.addBlock({
    guildId,
    kind: "blacklist",
    userId: null,
    recordId: null,
    characterId,
    name,
    reason,
    addedBy: actorId,
  });
  audit(client, actorId, block, "added");
  return ok(block, [`⛔ **${name}** is on the employment blacklist.`]);
}

/** Bans a Discord account from being hired, as any character. */
export async function banOoc(
  client: Client,
  actorId: string,
  guildId: string,
  input: { userId: string; name: string; reason: string },
): Promise<OpResult<HiringBlock>> {
  const refused = await boardRefusal(client, guildId, actorId);
  if (refused) return fail(refused);
  const userId = input.userId.trim();
  if (!/^\d{17,20}$/.test(userId)) return fail("That doesn't look like a Discord user ID.");
  const reason = cleanReason(input.reason);
  if (typeof reason !== "string") return reason;
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 96);

  if (blocks.listBlocks(guildId, "ooc", true).some((block) => block.userId === userId)) {
    return fail(`<@${userId}> is already on the OOC ban list.`);
  }

  const block = blocks.addBlock({
    guildId,
    kind: "ooc",
    userId,
    recordId: null,
    characterId: null,
    name,
    reason,
    addedBy: actorId,
  });
  audit(client, actorId, block, "added");

  const notes = [`🚫 <@${userId}> is on the OOC ban list. They can't apply or be taken on, as any character.`];
  const employed = store
    .getPersonnelRecordsForUser(guildId, userId)
    .filter((record) => !isFormer(record));
  if (employed.length > 0) {
    notes.push(
      `They still work here (${employed.map((record) => `#${record.sequence}`).join(", ")}). Change their standing on their file if they're leaving.`,
    );
  }
  return ok(block, notes);
}

/** Takes somebody off either list. The entry is kept, marked lifted. */
export async function liftHiringBlock(
  client: Client,
  actorId: string,
  guildId: string,
  id: number,
  rawNote: string,
): Promise<OpResult<HiringBlock>> {
  const refused = await boardRefusal(client, guildId, actorId);
  if (refused) return fail(refused);
  const block = blocks.getBlock(id);
  if (!block || block.guildId !== guildId) return fail("That entry doesn't exist.");
  if (block.liftedAt !== null) {
    return fail(`That was already lifted, ${formatMoment(block.liftedAt)} UTC.`);
  }
  const note = rawNote.trim().slice(0, MAX_REASON) || null;
  const lifted = blocks.liftBlock(id, actorId, note)!;
  audit(client, actorId, lifted, "lifted");
  return ok(lifted, [
    lifted.kind === "ooc"
      ? `<@${lifted.userId}> is off the OOC ban list.`
      : `${lifted.name || "This character"} is off the employment blacklist.`,
  ]);
}

function isFormer(record: ApplicationRow): boolean {
  return EMPLOYMENT_STATUS_META[record.employmentStatus].former;
}

/**
 * The audit line says who and which list, never why. The log is read more
 * widely than the board, and the reason is theirs.
 */
function audit(client: Client, actorId: string, block: HiringBlock, what: "added" | "lifted"): void {
  const meta = KIND_META[block.kind];
  logAction(client, {
    guildId: block.guildId,
    actorId,
    action: `personnel.${block.kind === "ooc" ? "oocban" : "blacklist"}`,
    summary: `${what === "added" ? "Added to" : "Lifted from"} the ${meta.label.toLowerCase()}`,
    level: "important",
    target: block.kind === "ooc" ? null : block.name || null,
    targetUserId: block.userId,
    danger: what === "added",
  });
}
