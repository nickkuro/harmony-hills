import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as members from "../db/agencyMemberStore.js";
import { logAction } from "../audit.js";
import { agencyNames, rolesForAgency } from "../agencies.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Putting somebody from a partner agency on file, and taking them off.
 *
 * Deliberately little: which agency, their Discord account and their
 * character's name. They're unpaid and get no access here: being on file is
 * what lets their turning up be counted for their agency, nothing more.
 */

/** Hands out or takes back an agency's roles, and says how many it could. */
async function changeRoles(
  client: Client,
  guildId: string,
  userId: string,
  roleIds: string[],
  give: boolean,
  reason: string,
): Promise<{ changed: number; failed: number }> {
  const outcome = { changed: 0, failed: 0 };
  if (roleIds.length === 0) return outcome;
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const member = guild ? await guild.members.fetch(userId).catch(() => null) : null;
  if (!member) return { changed: 0, failed: roleIds.length };
  for (const roleId of roleIds) {
    if (member.roles.cache.has(roleId) === give) continue;
    try {
      if (give) await member.roles.add(roleId, reason);
      else await member.roles.remove(roleId, reason);
      outcome.changed += 1;
    } catch {
      outcome.failed += 1;
    }
  }
  return outcome;
}

export async function addAgencyMember(
  client: Client,
  actorId: string,
  guildId: string,
  input: { agency: string; userId: string; name: string; note: string; giveRoles: boolean },
): Promise<OpResult<members.AgencyMember>> {
  const config = store.getConfig(guildId);
  if (!agencyNames(config).includes(input.agency)) {
    return fail("Pick one of the partner agencies set up in Settings → Partner agencies.");
  }
  const userId = input.userId.trim();
  if (!/^\d{17,20}$/.test(userId)) return fail("That doesn't look like a Discord user ID.");
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return fail("They'll need a name: their character's, as they'd give it.");
  if (name.length > 96) return fail("That name is too long.");
  const note = input.note.trim().slice(0, 200) || null;

  const existing = members.activeMember(guildId, input.agency, userId);
  if (existing) return fail(`<@${userId}> is already on file with **${input.agency}**, as ${existing.name}.`);

  const added = members.addMember({ guildId, agency: input.agency, userId, name, note, addedBy: actorId });
  const roles = input.giveRoles
    ? await changeRoles(client, guildId, userId, rolesForAgency(config, input.agency), true, `On file with ${input.agency}`)
    : null;

  logAction(client, {
    guildId,
    actorId,
    action: "agency.add",
    summary: `Put somebody on file with ${input.agency}`,
    level: "important",
    target: `${input.agency} member #${added.id}`,
    targetUserId: userId,
    details: [{ name: "Name", value: name }, ...(note ? [{ name: "Note", value: note }] : [])],
  });

  const notes = [
    `🤝 **${name}** (<@${userId}>) is on file with **${input.agency}**. Unpaid, with no access here; what they turn up for as ${input.agency} is counted on the Agencies page.`,
  ];
  if (roles) {
    if (rolesForAgency(config, input.agency).length === 0) {
      notes.push(`*${input.agency} has no Discord role set in Settings → Partner agencies, so none was given.*`);
    } else if (roles.failed > 0) {
      notes.push(`⚠️ *Couldn't give them ${roles.failed === 1 ? "a role" : `${roles.failed} roles`}: they may not be in the server, or the bot's role sits below it.*`);
    } else {
      notes.push(`Given ${input.agency}'s role, so they can sign up to shifts as ${input.agency}.`);
    }
  }
  return ok(added, notes);
}

export async function removeAgencyMember(
  client: Client,
  actorId: string,
  member: members.AgencyMember,
  takeRoles: boolean,
): Promise<OpResult<null>> {
  if (member.removedAt) return fail("They've already been taken off file.");
  if (!members.removeMember(member.id, actorId)) return fail("Couldn't take them off file. Nothing has changed.");

  const config = store.getConfig(member.guildId);
  // Their roles stay if they're still on file with the agency some other way:
  // there's only one file per agency, so this one going means they're off it.
  const roles = takeRoles
    ? await changeRoles(client, member.guildId, member.userId, rolesForAgency(config, member.agency), false, `Off file with ${member.agency}`)
    : null;

  logAction(client, {
    guildId: member.guildId,
    actorId,
    action: "agency.remove",
    summary: `Took somebody off file with ${member.agency}`,
    level: "important",
    target: `${member.agency} member #${member.id}`,
    targetUserId: member.userId,
    details: [{ name: "Name", value: member.name }],
  });

  return ok(null, [
    `**${member.name}** is off file with **${member.agency}**. What they turned up for still counts towards ${member.agency}.`,
    ...(roles && roles.failed > 0 ? ["⚠️ *Couldn't take their role off: do it by hand in Discord.*"] : []),
    ...(roles && roles.changed > 0 ? [`${member.agency}'s role taken off.`] : []),
  ]);
}
