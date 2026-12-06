import type { GuildMember } from "discord.js";
import * as store from "./db/store.js";
import { activeAgenciesFor } from "./db/agencyMemberStore.js";
import { EMPLOYMENT_STATUS_META, type GuildConfig } from "./types.js";

/**
 * Which hat somebody turned up in.
 *
 * One Discord account can play several characters. Somebody may be a Farmhand
 * here *and* a SanFire hand, and which one they are on a given day decides
 * whether the work is ours to pay for. A role check alone can't answer that,
 * because both roles sit on the same account at once.
 *
 * So attendance carries the answer. When they sign up, whoever has more than
 * one hat is asked which one they are wearing, and the choice is stored beside
 * the sign-up. Payroll counts only the work done as one of ours.
 */

/** A named partner organisation, or our own staff. */
export interface Identity {
  /** The agency name, or null for our own. */
  agency: string | null;
  label: string;
}

/** Our own staff, which is what a null `asAgency` means everywhere. */
export const OWN_IDENTITY: Identity = { agency: null, label: "Sustainable Horizons" };

/** Every agency name configured, in a stable order. */
export function agencyNames(config: GuildConfig): string[] {
  return Object.keys(config.agencyRoleIds).sort((a, b) => a.localeCompare(b));
}

/** Role IDs for one named agency. */
export function rolesForAgency(config: GuildConfig, name: string): string[] {
  return config.agencyRoleIds[name] ?? [];
}

/** Every agency role, flattened — used to spot an agency member at a glance. */
export function allAgencyRoleIds(config: GuildConfig): string[] {
  return [...new Set(Object.values(config.agencyRoleIds).flat())];
}

/** The agencies a member holds a role for. */
export function agenciesFor(
  member: GuildMember,
  config: GuildConfig,
): string[] {
  return agencyNames(config).filter((name) =>
    rolesForAgency(config, name).some((roleId) => member.roles.cache.has(roleId)),
  );
}

/**
 * Every hat a member could turn up in.
 *
 * Our own comes first and only when they are actually on the roster and not
 * former staff: an agency hand with no record here has one identity, not two,
 * and should never be asked a question with only one answer.
 */
export function identitiesFor(
  member: GuildMember,
  config: GuildConfig,
  guildId: string,
): Identity[] {
  const identities: Identity[] = [];

  const record = store.getPersonnelRecord(guildId, member.id);
  if (record && !EMPLOYMENT_STATUS_META[record.employmentStatus].former) {
    identities.push({
      agency: null,
      label: record.currentPosition ?? config.organisationName,
    });
  }

  // Their agency's role, or a file with the agency here, or both: one hat
  // each way, and only for an agency that's still set up.
  const configured = new Set(agencyNames(config));
  const agencies = new Set([
    ...agenciesFor(member, config),
    ...activeAgenciesFor(guildId, member.id).filter((name) => configured.has(name)),
  ]);
  for (const name of [...agencies].sort((a, b) => a.localeCompare(b))) {
    identities.push({ agency: name, label: name });
  }

  return identities;
}

/**
 * The hat to record without asking, or null when there is a genuine choice.
 *
 * Nobody with one identity is ever asked. Somebody with none is a guest: their
 * sign-up is worth having and pays nothing, which `null` already means.
 */
export function soleIdentity(identities: Identity[]): Identity | null {
  if (identities.length === 0) return OWN_IDENTITY;
  return identities.length === 1 ? identities[0]! : null;
}

/**
 * Whether an attendance row counts towards pay.
 *
 * The stored agency is the whole test. Somebody who turned up as SanFire is not
 * owed anything by us for it, however many of our roles they also hold.
 */
export function countsTowardsPay(asAgency: string | null): boolean {
  return asAgency === null;
}

/**
 * The hat to record attendance under.
 *
 * Taken from their sign-up, because that is where the choice was made and
 * asking twice would let the two disagree. Somebody who turned up without
 * signing up counts as one of ours, which is the common case and the one a
 * staff member can correct by hand, unless they're on file with one agency
 * and not on our books: then it can only be that agency's work.
 */
export function agencyForAttendance(
  shiftId: number,
  userId: string,
): string | null {
  const rsvp = store
    .getRsvps(shiftId)
    .find((entry) => entry.userId === userId);
  if (rsvp) return rsvp.asAgency;

  const shift = store.getShift(shiftId);
  if (!shift) return null;
  const ours = store.getPersonnelRecord(shift.guildId, userId);
  if (ours && !EMPLOYMENT_STATUS_META[ours.employmentStatus].former) return null;
  const onFile = activeAgenciesFor(shift.guildId, userId);
  return onFile.length === 1 ? onFile[0]! : null;
}

/** How a sign-up reads once a hat is on it. */
export function describeIdentity(asAgency: string | null): string {
  return asAgency ?? "Sustainable Horizons";
}
