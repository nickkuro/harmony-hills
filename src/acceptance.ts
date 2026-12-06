import { startingVolunteerPosition } from "./positions.js";
import {
  PermissionFlagsBits,
  type Client,
  type GuildMember,
} from "discord.js";
import * as store from "./db/store.js";
import {
  trackAcceptRoleIds,
  trackIsPaid,
  trackLabel,
  trackPicksPosition,
} from "./tracks.js";
import { renderTemplate, sanitiseNickname } from "./naming.js";
import { fetchWorkspace } from "./interview.js";
import { filePersonnelRecord } from "./personnel.js";
import { logAction } from "./audit.js";
import { describeEnding, describeTerms, probationTerms } from "./probation.js";
import {
  EMPLOYMENT_STATUS_META,
  type ApplicationRow,
  type GuildConfig,
  type Track,
} from "./types.js";

/**
 * Side effects applied when an application is accepted: granting roles and
 * setting the member's server nickname to their character name.
 *
 * Every step is optional and independently fault-tolerant. A missing permission
 * or a role above the bot in the hierarchy is reported back to staff rather
 * than thrown, because the acceptance itself has already happened and must not
 * be undone by a follow-up failing.
 */

export interface AcceptanceOutcome {
  /** Human-readable lines describing what happened, for the staff thread. */
  notes: string[];
  /** True when something didn't work and staff need to act. */
  hadProblem: boolean;
}

export async function applyAcceptance(
  client: Client,
  application: ApplicationRow,
  actorId: string,
): Promise<AcceptanceOutcome> {
  const config = store.getConfig(application.guildId);
  const answers = store.getAnswerMap(application.id);
  const notes: string[] = [];
  let hadProblem = false;

  // Open the employment record: their starting position and the first history
  // entry, so promotions later have something to move away from.
  const startingPosition =
    answers.get("position") ??
    (application.track === "volunteer"
      ? startingVolunteerPosition(config)
      : trackLabel(application.track));

  if (!application.currentPosition) {
    /*
     * Everybody starts on probation. When it ends is `probation.ts`'s
     * business — the organisation's terms, or this person's own if Human
     * Resources set some — and the sweep moves them to Active once it has.
     */
    const now = Date.now();
    const hired = store.updateApplication(application.id, {
      currentPosition: startingPosition,
      employmentStatus: "probation",
      employmentEndedAt: null,
      probationStartedAt: now,
      probationPassedAt: null,
    })!;
    const terms = probationTerms(hired, config);
    store.addPersonnelEvent(
      application.id,
      "hired",
      null,
      startingPosition,
      actorId,
      null,
    );

    logAction(client, {
      guildId: application.guildId,
      actorId,
      action: "personnel.hired",
      summary: `Taken on as ${startingPosition}`,
      level: "important",
      target: `Record #${application.sequence}`,
      targetUserId: application.userId,
      details: [
        { name: "Position", value: startingPosition },
        { name: "Type", value: trackLabel(application.track) },
        { name: "Probation", value: describeTerms(terms) },
      ],
    });

    notes.push(`🟡 Started on probation. ${describeEnding(terms)}`);
  }

  const guild = await client.guilds.fetch(application.guildId).catch(() => null);
  if (!guild) {
    return {
      // What already happened to the record still gets said.
      notes: [...notes, "⚠️ Couldn't reach the server to apply acceptance actions."],
      hadProblem: true,
    };
  }

  const member = await guild.members
    .fetch(application.userId)
    .catch(() => null);

  // Roles and the nickname need the member present; the record does not.
  if (member) {
    const roleResult = await applyRoles(
      guild.members.me,
      member,
      config,
      application,
      answers,
    );
    notes.push(...roleResult.notes);
    hadProblem ||= roleResult.hadProblem;

    if (config.renameOnAccept) {
      const nickResult = await applyNickname(
        guild.members.me,
        member,
        config,
        application,
        answers,
      );
      notes.push(...nickResult.notes);
      hadProblem ||= nickResult.hadProblem;
    }
  } else {
    const wantsMemberActions =
      rolesToGrant(config, application, answers).length > 0 ||
      config.removeOnAcceptRoleIds.length > 0 ||
      config.renameOnAccept === 1;

    if (wantsMemberActions) {
      notes.push(
        "⚠️ They're no longer in the server. No roles or nickname were applied.",
      );
      hadProblem = true;
    }
  }

  // Ask for banking details before filing, so the record is posted knowing
  // whether the routing number is genuinely pending or simply not collected.
  const asksForRouting = shouldCollectRouting(config, application);
  if (asksForRouting) {
    store.updateApplication(application.id, { awaitingRouting: 1 });
  }

  seedOocInfo(application, member);

  const filed = await filePersonnelRecord(
    client,
    store.getApplication(application.id) ?? application,
  );
  if (filed) {
    notes.push(filed.note);
    hadProblem ||= !filed.ok;
  }

  if (asksForRouting) {
    const asked = await promptForRouting(client, application, config);
    notes.push(asked.note);
    hadProblem ||= !asked.ok;
  }

  return { notes, hadProblem };
}

/**
 * Brings a member's position roles in line with every job they hold.
 *
 * Not a swap from one position to another, which is what this used to be. One
 * player can work here as two characters, so an account can hold two personnel
 * files at once — and swapping meant accepting a Farmhand alt took the Foreman
 * roles off the character who had earned them.
 *
 * So it reconciles instead. What they should hold is the union across every
 * file they still hold; what may be taken away is only ever a role some
 * position maps to. Roles outside that set are never touched, so general
 * "Employee" style roles survive, as do roles nothing to do with us.
 *
 * A side effect worth knowing about: a position role granted by hand, for a
 * position the member does not hold, is now removed. It is a managed role and
 * this is what managing it means.
 */
export async function syncPositionRoles(
  client: Client,
  application: ApplicationRow,
  /**
   * Roles a position has just stopped carrying. No position maps them any
   * more, so without naming them here they'd fall outside what this may take
   * away and stay on everybody who held that position.
   */
  released: string[] = [],
): Promise<string[]> {
  const config = store.getConfig(application.guildId);

  const held = store
    .getPersonnelRecordsForUser(application.guildId, application.userId)
    .filter((record) => !EMPLOYMENT_STATUS_META[record.employmentStatus].former);

  const wanted = new Set<string>();
  for (const record of held) {
    // A second job's roles too: they still do it.
    for (const position of [record.currentPosition, record.alsoPosition]) {
      for (const roleId of config.positionRoleIds[position ?? ""] ?? []) {
        wanted.add(roleId);
      }
    }
  }

  // Every role any position maps to. The bounds of what this may take away.
  const managed = new Set<string>(released);
  for (const roleIds of Object.values(config.positionRoleIds)) {
    for (const roleId of roleIds) managed.add(roleId);
  }

  const toRemove = [...managed].filter((id) => !wanted.has(id));
  const newRoles = [...wanted];

  if (toRemove.length === 0 && newRoles.length === 0) return [];

  const member = await fetchMember(client, application);
  if (!member) return ["⚠️ They're not in the server, so no roles were changed."];

  const notes: string[] = [];

  const removing = toRemove.filter((id) => member.roles.cache.has(id));
  if (removing.length > 0) {
    const mentions = removing.map((id) => `<@&${id}>`).join(" ");
    try {
      await member.roles.remove(removing, "Position changed");
      notes.push(`Removed ${mentions}`);
    } catch {
      notes.push(`⚠️ Couldn't remove ${mentions}`);
    }
  }

  const adding = newRoles.filter((id) => !member.roles.cache.has(id));
  if (adding.length > 0) {
    const mentions = adding.map((id) => `<@&${id}>`).join(" ");
    try {
      await member.roles.add(adding, "Position changed");
      notes.push(`Granted ${mentions}`);
    } catch {
      notes.push(`⚠️ Couldn't grant ${mentions}. Check my role is above them.`);
    }
  }

  return notes;
}

/**
 * Swaps the on-acceptance roles over when someone moves between tracks.
 *
 * Same rule as a promotion: a role mapped to both tracks stays put rather than
 * being removed and re-added, so a shared `@Employee` doesn't flicker off, or
 * vanish for good if the re-add fails.
 */
export async function syncTrackRoles(
  client: Client,
  application: ApplicationRow,
  fromTrack: Track,
  toTrack: Track,
): Promise<string[]> {
  const config = store.getConfig(application.guildId);
  const oldRoles = trackAcceptRoleIds(config, fromTrack);
  const newRoles = trackAcceptRoleIds(config, toTrack);

  const keep = new Set(newRoles);
  const toRemove = oldRoles.filter((id) => !keep.has(id));

  if (toRemove.length === 0 && newRoles.length === 0) return [];

  const member = await fetchMember(client, application);
  if (!member) return ["⚠️ They're not in the server, so no roles were changed."];

  const notes: string[] = [];

  const removing = toRemove.filter((id) => member.roles.cache.has(id));
  if (removing.length > 0) {
    const mentions = removing.map((id) => `<@&${id}>`).join(" ");
    try {
      await member.roles.remove(removing, "Track changed");
      notes.push(`Removed ${mentions}`);
    } catch {
      notes.push(`⚠️ Couldn't remove ${mentions}`);
    }
  }

  const adding = newRoles.filter((id) => !member.roles.cache.has(id));
  if (adding.length > 0) {
    const mentions = adding.map((id) => `<@&${id}>`).join(" ");
    try {
      await member.roles.add(adding, "Track changed");
      notes.push(`Granted ${mentions}`);
    } catch {
      notes.push(`⚠️ Couldn't grant ${mentions}. Check my role is above them.`);
    }
  }

  return notes;
}

/**
 * Takes back the roles granted by employment when someone leaves. Only roles
 * this system hands out are touched; anything else they hold is left alone.
 */
export async function stripEmploymentRoles(
  client: Client,
  application: ApplicationRow,
): Promise<string[]> {
  const config = store.getConfig(application.guildId);
  const answers = store.getAnswerMap(application.id);

  const held = new Set(rolesToGrant(config, application, answers));
  const currentPositionRoles = application.currentPosition
    ? (config.positionRoleIds[application.currentPosition] ?? [])
    : [];
  for (const id of currentPositionRoles) held.add(id);
  for (const id of application.alsoPosition ? (config.positionRoleIds[application.alsoPosition] ?? []) : []) {
    held.add(id);
  }

  if (held.size === 0) return [];

  const member = await fetchMember(client, application);
  if (!member) return [];

  const toRemove = [...held].filter((id) => member.roles.cache.has(id));
  if (toRemove.length === 0) return [];

  try {
    await member.roles.remove(toRemove, "No longer with the organisation");
    return [`Removed ${toRemove.map((id) => `<@&${id}>`).join(" ")}`];
  } catch {
    return [
      `⚠️ Couldn't remove ${toRemove.map((id) => `<@&${id}>`).join(" ")}. Check my role is above them.`,
    ];
  }
}

/**
 * Fills the record's OOC block from what the applicant answered.
 *
 * Anything already set by hand wins: staff may have corrected a typo or filled
 * a gap while the application was still open, and re-running acceptance
 * shouldn't undo that.
 */
export function seedOocInfo(
  application: ApplicationRow,
  member: GuildMember | null,
): void {
  const answers = store.getAnswerMap(application.id);
  const existing = application.oocInfo;

  const answered = (key: string): string | null =>
    answers.get(key)?.trim() || null;

  const discordAnswer = answered("ooc_discord");
  const seeded = {
    forumName: existing.forumName ?? answered("ooc_forum"),
    // "same" means the account they applied from, which we already know.
    discordName:
      existing.discordName ??
      (discordAnswer && !/^same$/i.test(discordAnswer)
        ? discordAnswer
        : (member?.user.username ?? null)),
    timezone: existing.timezone ?? answered("ooc_timezone"),
  };

  if (
    seeded.forumName === existing.forumName &&
    seeded.discordName === existing.discordName &&
    seeded.timezone === existing.timezone
  ) {
    return;
  }

  store.updateApplication(application.id, { oocInfo: seeded });
}

async function fetchMember(
  client: Client,
  application: ApplicationRow,
): Promise<GuildMember | null> {
  const guild = await client.guilds.fetch(application.guildId).catch(() => null);
  if (!guild) return null;
  return guild.members.fetch(application.userId).catch(() => null);
}

/** Whether this application's track is set to collect a routing number. */
export function shouldCollectRouting(
  config: GuildConfig,
  application: ApplicationRow,
): boolean {
  if (config.collectRouting === "off") return false;
  if (config.collectRouting === "both") return true;
  return trackIsPaid(application.track);
}

/**
 * Asks the new hire for their bank routing number in their own application
 * thread. Their reply is picked up by the interview message handler.
 */
async function promptForRouting(
  client: Client,
  application: ApplicationRow,
  config: GuildConfig,
): Promise<{ ok: boolean; note: string }> {
  const workspace = await fetchWorkspace(client, application);
  if (!workspace) {
    store.updateApplication(application.id, { awaitingRouting: 0 });
    return {
      ok: false,
      note: "⚠️ Couldn't ask for banking details. Their application thread is gone. Add the routing number with `/application routing`.",
    };
  }

  try {
    await workspace.send({
      content: [
        `## Welcome aboard, <@${application.userId}>`,
        `Your application has been approved and a personnel file has been opened for you with ${config.organisationName}.`,
        "",
        "There's one last thing we need before payroll can be set up: your **bank routing number**. Send it here and we'll add it to your file.",
        "",
        "(( You can find it by running **/banking** in game, or at <https://banking.gta.world>. Just reply with the number. ))",
      ].join("\n"),
      allowedMentions: { users: [application.userId] },
    });

    return { ok: true, note: "✅ Asked them for their routing number" };
  } catch (error) {
    console.error("[acceptance] failed to request routing number", error);
    store.updateApplication(application.id, { awaitingRouting: 0 });
    return {
      ok: false,
      note: "⚠️ Couldn't post the banking request in their thread.",
    };
  }
}

/** Roles the applicant should receive, given their track and position. */
function rolesToGrant(
  config: GuildConfig,
  application: ApplicationRow,
  answers: Map<string, string>,
): string[] {
  const ids =
    [...trackAcceptRoleIds(config, application.track)];

  if (trackPicksPosition(application.track)) {
    const position = answers.get("position");
    if (position) ids.push(...(config.positionRoleIds[position] ?? []));
  } else if (application.track === "volunteer") {
    ids.push(...(config.positionRoleIds[startingVolunteerPosition(config)] ?? []));
  }

  return [...new Set(ids)];
}

async function applyRoles(
  botMember: GuildMember | null,
  member: GuildMember,
  config: GuildConfig,
  application: ApplicationRow,
  answers: Map<string, string>,
): Promise<AcceptanceOutcome> {
  const notes: string[] = [];
  let hadProblem = false;

  const grant = rolesToGrant(config, application, answers);
  const remove = config.removeOnAcceptRoleIds;

  if (grant.length === 0 && remove.length === 0) {
    return { notes, hadProblem };
  }

  if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return {
      notes: ["⚠️ No roles applied. I'm missing the **Manage Roles** permission."],
      hadProblem: true,
    };
  }

  // A role at or above the bot's highest role can't be assigned by it.
  const highest = botMember.roles.highest.position;
  const assignable = (roleId: string): boolean => {
    const role = member.guild.roles.cache.get(roleId);
    return role !== undefined && role.position < highest && !role.managed;
  };

  const granted = grant.filter(assignable);
  const blocked = grant.filter((id) => !assignable(id));
  const removable = remove.filter(assignable);
  const blockedRemoval = remove.filter((id) => !assignable(id));

  if (granted.length > 0) {
    try {
      await member.roles.add(granted, `Application #${application.sequence} accepted`);
      notes.push(`✅ Granted ${granted.map((id) => `<@&${id}>`).join(" ")}`);
    } catch (error) {
      console.error("[acceptance] failed to add roles", error);
      notes.push(`⚠️ Couldn't grant ${granted.map((id) => `<@&${id}>`).join(" ")}`);
      hadProblem = true;
    }
  }

  if (removable.length > 0) {
    try {
      await member.roles.remove(
        removable,
        `Application #${application.sequence} accepted`,
      );
      notes.push(`✅ Removed ${removable.map((id) => `<@&${id}>`).join(" ")}`);
    } catch (error) {
      console.error("[acceptance] failed to remove roles", error);
      notes.push(`⚠️ Couldn't remove ${removable.map((id) => `<@&${id}>`).join(" ")}`);
      hadProblem = true;
    }
  }

  const unreachable = [...blocked, ...blockedRemoval];
  if (unreachable.length > 0) {
    notes.push(
      `⚠️ Skipped ${unreachable.map((id) => `<@&${id}>`).join(" ")}. They sit above my highest role, or are managed by an integration. Move my role higher in **Server Settings → Roles**.`,
    );
    hadProblem = true;
  }

  return { notes, hadProblem };
}

/**
 * Renames a member to the character they have just switched to.
 *
 * Only where the server renames on acceptance in the first place: somewhere
 * that leaves nicknames alone should not suddenly start setting them because
 * somebody picked a character.
 *
 * Failures are swallowed rather than reported. Switching character is not a
 * nickname operation from the member's point of view, and a missing permission
 * should not turn it into an error message about something they did not ask
 * for. Acceptance still reports the same problem properly.
 */
export async function renameForCharacter(
  client: Client,
  application: ApplicationRow,
): Promise<void> {
  const config = store.getConfig(application.guildId);
  if (config.renameOnAccept !== 1) return;

  const member = await fetchMember(client, application);
  if (!member) return;

  const botMember = member.guild.members.me;
  await applyNickname(
    botMember,
    member,
    config,
    application,
    store.getAnswerMap(application.id),
  );
}

async function applyNickname(
  botMember: GuildMember | null,
  member: GuildMember,
  config: GuildConfig,
  application: ApplicationRow,
  answers: Map<string, string>,
): Promise<AcceptanceOutcome> {
  const nickname = sanitiseNickname(
    renderTemplate(config.nicknameTemplate, {
      application,
      answers,
      username: member.user.username,
      displayName: member.displayName,
    }),
  );

  if (!nickname) {
    return {
      notes: ["⚠️ Nickname template produced an empty name. Nickname unchanged."],
      hadProblem: true,
    };
  }

  if (!botMember?.permissions.has(PermissionFlagsBits.ManageNicknames)) {
    return {
      notes: [
        `⚠️ Couldn't set nickname to \`${nickname}\`. I'm missing the **Manage Nicknames** permission.`,
      ],
      hadProblem: true,
    };
  }

  // Discord forbids anyone, including the owner's own bot, renaming the owner,
  // and renaming anyone whose highest role sits at or above the bot's.
  if (member.id === member.guild.ownerId) {
    return {
      notes: [
        `⚠️ Couldn't set nickname to \`${nickname}\`. Discord doesn't allow bots to rename the server owner.`,
      ],
      hadProblem: true,
    };
  }

  if (member.roles.highest.position >= botMember.roles.highest.position) {
    return {
      notes: [
        `⚠️ Couldn't set nickname to \`${nickname}\`. Their highest role is above mine. Move my role higher in **Server Settings → Roles**.`,
      ],
      hadProblem: true,
    };
  }

  try {
    await member.setNickname(
      nickname,
      `Application #${application.sequence} accepted`,
    );
    return { notes: [`✅ Nickname set to \`${nickname}\``], hadProblem: false };
  } catch (error) {
    console.error("[acceptance] failed to set nickname", error);
    return {
      notes: [`⚠️ Couldn't set nickname to \`${nickname}\`.`],
      hadProblem: true,
    };
  }
}
