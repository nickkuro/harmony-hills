import * as store from "./db/store.js";
import type { ApplicationRow, GtawCharacterRef } from "./types.js";

/**
 * Tying personnel files to GTA:W characters.
 *
 * A file predates the link, so the only thing connecting the two is the name
 * the applicant typed. Matching on it is reliable enough to be worth doing
 * automatically and unreliable enough that it must never guess: an ambiguous
 * match is reported rather than resolved, because putting somebody's hours and
 * pay on the wrong character is worse than leaving the file unassigned.
 */

/**
 * Names as they compare rather than as they read.
 *
 * Case, spacing, accents and punctuation all vary between what somebody types
 * into an application and what the forum holds. None of them mean anything
 * here, so all of them go.
 */
export function normaliseName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The character name on a personnel file, from the answers they gave. */
export function recordName(record: ApplicationRow): string {
  const answers = store.getAnswerMap(record.id);
  return [answers.get("first_name"), answers.get("surname")]
    .filter(Boolean)
    .join(" ")
    .trim();
}

/**
 * The in-character name to sign a member's own work with.
 *
 * Their personnel file first, which since files are keyed per character means
 * the character they are acting as. A Discord display name is the fallback, not
 * the answer: it is whatever they last set it to, and on a paperwork trail that
 * goes to LSPD the name on the file is the one that means something.
 */
export function signingName(
  guildId: string,
  userId: string,
  fallback: string,
): string {
  const record = store.getPersonnelRecord(guildId, userId);
  if (!record) return fallback;
  return recordName(record) || fallback;
}

/**
 * Whether a personnel file has a GTA:W character behind it.
 *
 * Three things have to hold, and a file can fail any of them: it names a
 * character, the person it belongs to has connected an account, and that
 * account still lists that character. The third is the one worth checking
 * rather than assuming — a character sold, renamed away or removed leaves a
 * file pointing at something GTA:W no longer says exists, and reporting that as
 * linked would be reporting a fact that has stopped being true.
 */
export interface RecordLink {
  linked: boolean;
  /** The GTA:W account, for readers who may see that much. Null otherwise. */
  account: string | null;
}

export function linkForRecord(
  guildId: string,
  record: Pick<ApplicationRow, "userId" | "gtawCharacterId">,
): RecordLink {
  const unlinked: RecordLink = { linked: false, account: null };

  if (record.gtawCharacterId === null) return unlinked;

  const link = store.getGtawLinkByUserId(guildId, record.userId);
  if (!link) return unlinked;

  const character = link.characters.find(
    (entry) => entry.id === record.gtawCharacterId,
  );
  if (!character) return unlinked;

  return { linked: true, account: `${link.username} (#${link.gtawId})` };
}

export interface CharacterMatch {
  record: ApplicationRow;
  character: GtawCharacterRef;
}

export interface BackfillReport {
  matched: CharacterMatch[];
  /** Files whose name matched no character, or more than one. */
  unmatched: { record: ApplicationRow; name: string; reason: string }[];
}

/**
 * Assigns characters to a member's unassigned personnel files.
 *
 * Only files with no character yet are considered, so this never moves one that
 * has already been decided, and it is safe to run on every sign-in.
 *
 * A file is only assigned where exactly one character matches it and that
 * character holds no other file. Everything else is reported: two characters
 * with the same name, a file whose name matches nothing, or a character already
 * spoken for. Those are for a person to settle.
 */
export function backfillCharacters(
  guildId: string,
  userId: string,
  characters: GtawCharacterRef[],
): BackfillReport {
  const report: BackfillReport = { matched: [], unmatched: [] };
  if (characters.length === 0) return report;

  const records = store
    .getPersonnelRecordsForUser(guildId, userId)
    .filter((record) => record.gtawCharacterId === null);

  if (records.length === 0) return report;

  for (const record of records) {
    const name = recordName(record);

    if (!name) {
      report.unmatched.push({ record, name: "(no name on file)", reason: "the file has no name to match on" });
      continue;
    }

    const wanted = normaliseName(name);
    const hits = characters.filter(
      (character) =>
        normaliseName(`${character.firstname} ${character.lastname}`) === wanted,
    );

    if (hits.length === 0) {
      report.unmatched.push({ record, name, reason: "no character of that name" });
      continue;
    }

    if (hits.length > 1) {
      report.unmatched.push({
        record,
        name,
        reason: `${hits.length} characters share that name`,
      });
      continue;
    }

    // Rejected by the store when the character already holds another file,
    // which is the check that stops one character owning two.
    if (!store.setApplicationCharacter(record.id, guildId, hits[0].id)) {
      report.unmatched.push({
        record,
        name,
        reason: "that character already has a personnel file",
      });
      continue;
    }

    report.matched.push({ record, character: hits[0] });
  }

  return report;
}
