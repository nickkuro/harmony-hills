import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { getDatabase } from "../db/schema.js";
import { renameProfile } from "../db/positionProfileStore.js";
import { logAction } from "../audit.js";
import { FEATURE_META, PERMISSIONS, expandGrants, isPermission, permissionMeta } from "../permissions.js";
import { findPosition, orderPowers, positionsOf } from "../positions.js";
import { updatePersonnelRecord } from "../personnel.js";
import { syncPositionRoles } from "../acceptance.js";
import { refreshPanel } from "../panelManager.js";
import {
  EMPLOYMENT_STATUS_META,
  POSITION_TRACK_LABEL,
  POWER_META,
  VOLUNTEER_POSTING,
  isPower,
  type GuildConfig,
  type PositionDef,
  type PositionTrack,
} from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Making and changing positions.
 *
 * Dashboard only, by design: a position is the thing everything else is read
 * off — permissions, standing, Discord roles, pay, the website's postings —
 * and changing one deserves a page that shows all of that at once rather than
 * a command that changes one corner of it blind. Behind the Configuration
 * feature, like the rest of the server's set-up.
 */

// Short enough to ride in a Discord custom id (100 characters at most) beside
// a user id and a track, which /personnel add needs it to.
const MAX_NAME = 40;

/** A name a position may take, or why not. */
function checkName(
  config: GuildConfig,
  raw: string,
  track: PositionTrack,
  except?: string,
): OpResult<string> {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) return fail("A position needs a name.");
  if (name.length > MAX_NAME) return fail(`Keep the name to ${MAX_NAME} characters.`);
  if (name.toLowerCase() === VOLUNTEER_POSTING.toLowerCase() && track !== "volunteer") {
    return fail(`**${VOLUNTEER_POSTING}** is the volunteer posting, so only a volunteer position can take the name.`);
  }
  const clash = positionsOf(config).find(
    (position) => position.name.toLowerCase() === name.toLowerCase() && position.name !== except,
  );
  if (clash) return fail(`There's already a position called **${clash.name}**.`);
  return ok(name);
}

/** Whether a position is the server's only volunteer position. */
function lastVolunteer(config: GuildConfig, name: string): boolean {
  return positionsOf(config).every((one) => one.track !== "volunteer" || one.name === name);
}

/** Records currently holding a position, as their job or their second job. */
function holders(guildId: string, name: string) {
  return store
    .getRoster(guildId)
    .filter((record) => !EMPLOYMENT_STATUS_META[record.employmentStatus].former)
    .filter((record) => record.currentPosition === name || record.alsoPosition === name);
}

function save(guildId: string, positions: PositionDef[]): GuildConfig {
  return store.updateConfig(guildId, { positions });
}

/** Adds a position at the bottom of the order, with nothing granted yet. */
export async function createPosition(
  client: Client,
  actorId: string,
  guildId: string,
  input: { name: string; track: PositionTrack },
): Promise<OpResult<PositionDef>> {
  const config = store.getConfig(guildId);
  const named = checkName(config, input.name, input.track);
  if (!named.ok) return named;

  const position: PositionDef = { name: named.value, track: input.track, powers: [] };
  save(guildId, [...positionsOf(config), position]);

  logAction(client, {
    guildId,
    actorId,
    action: "positions.create",
    summary: `Made the position ${position.name}`,
    level: "important",
    details: [{ name: "Track", value: POSITION_TRACK_LABEL[position.track] }],
  });

  if (position.track === "paid") void refreshPanel(client, guildId).catch(() => undefined);

  return ok(position, [
    `Made **${position.name}** (${POSITION_TRACK_LABEL[position.track].toLowerCase()}), at the bottom of the order.`,
    "It opens nothing yet. Tick what it may do below.",
  ]);
}

/**
 * Changes one position: its name, track, powers, the dashboard sections it
 * opens and the Discord roles that come with it, all in one go.
 *
 * A new name is carried to everything that wrote the old one down — the
 * records, the pay scale, farm jobs, applications in flight — so renaming a
 * post never leaves its people holding a title that no longer exists.
 */
export async function updatePosition(
  client: Client,
  actorId: string,
  guildId: string,
  name: string,
  input: {
    name: string;
    track: PositionTrack;
    powers: string[];
    features: string[];
    roleIds: string[];
  },
): Promise<OpResult<PositionDef>> {
  const config = store.getConfig(guildId);
  const existing = findPosition(config, name);
  if (!existing) return fail("That position doesn't exist any more.");

  const named = checkName(config, input.name, input.track, existing.name);
  if (!named.ok) return named;
  const newName = named.value;
  const renamed = newName !== existing.name;

  const held = holders(guildId, existing.name);
  if (input.track !== existing.track && held.length > 0) {
    return fail(
      `**${existing.name}** is held by ${held.length} ${held.length === 1 ? "person" : "people"}, so it can't change track. Move them to another position first, or make a new one.`,
    );
  }

  if (input.track !== existing.track && existing.track === "volunteer" && lastVolunteer(config, existing.name)) {
    return fail(
      `**${existing.name}** is the only volunteer position, and accepted volunteers are taken on as it. Make another volunteer position first.`,
    );
  }

  const badRole = input.roleIds.find((id) => !/^\d{17,20}$/.test(id));
  if (badRole) return fail(`\`${badRole}\` isn't a Discord role ID.`);

  const powers = orderPowers(input.powers.filter(isPower));
  // Stored one action at a time, in the catalogue's order. A bare feature from
  // an older form still arrives as everything in it.
  const ticked = expandGrants(input.features);
  const features = PERMISSIONS.filter((key) => ticked.has(key));
  const roleIds = [...new Set(input.roleIds)];

  const before = {
    powers: existing.powers,
    features: PERMISSIONS.filter((key) => expandGrants(config.positionFeatures[existing.name] ?? []).has(key)) as string[],
    roleIds: config.positionRoleIds[existing.name] ?? [],
  };

  const position: PositionDef = { name: newName, track: input.track, powers };
  const positions = positionsOf(config).map((one) => (one.name === existing.name ? position : one));

  const moveKey = <T,>(map: Record<string, T>, value: T | null): Record<string, T> => {
    const next = { ...map };
    delete next[existing.name];
    if (value !== null) next[newName] = value;
    return next;
  };

  const pay = config.positionPay[existing.name];
  store.updateConfig(guildId, {
    positions,
    positionFeatures: moveKey(config.positionFeatures, features.length > 0 ? features : null),
    positionRoleIds: moveKey(config.positionRoleIds, roleIds.length > 0 ? roleIds : null),
    ...(renamed && pay ? { positionPay: moveKey(config.positionPay, pay) } : {}),
    // The volunteer posting keeps its own name whatever its position is called.
    ...(renamed && existing.track === "paid"
      ? {
          filledPositions: config.filledPositions.map((one) =>
            one === existing.name ? newName : one,
          ),
        }
      : {}),
  });

  if (renamed) renameEverywhere(guildId, existing.name, newName);

  const changes: string[] = [];
  if (renamed) changes.push(`Renamed **${existing.name}** → **${newName}**`);
  if (input.track !== existing.track) {
    changes.push(`Track → ${POSITION_TRACK_LABEL[input.track]}`);
  }
  const listChange = (label: string, was: string[], now: string[], show: (one: string) => string) => {
    const added = now.filter((one) => !was.includes(one));
    const removed = was.filter((one) => !now.includes(one));
    if (added.length > 0) changes.push(`${label} added: ${added.map(show).join(", ")}`);
    if (removed.length > 0) changes.push(`${label} taken away: ${removed.map(show).join(", ")}`);
  };
  listChange("Powers", before.powers, powers, (one) => (isPower(one) ? POWER_META[one].label : one));
  listChange("Opens", before.features, features, (one) =>
    isPermission(one) ? `${FEATURE_META[permissionMeta(one).feature].label}: ${permissionMeta(one).label}` : one,
  );
  listChange("Discord roles", before.roleIds, roleIds, (id) => `<@&${id}>`);

  if (changes.length === 0) return fail("Nothing there was any different, so nothing was changed.");

  logAction(client, {
    guildId,
    actorId,
    action: "positions.update",
    summary: `Changed the position ${newName}`,
    level: "important",
    details: changes.map((line, at) => ({ name: at === 0 ? "Changes" : "​", value: line })),
  });

  // Roles and records follow, in the background: a big roster shouldn't hold
  // the page up, and each one is best-effort anyway.
  const rolesChanged = before.roleIds.join() !== roleIds.join() || renamed;
  const released = before.roleIds.filter((id) => !roleIds.includes(id));
  if (held.length > 0 && rolesChanged) {
    void (async () => {
      for (const record of held) {
        const fresh = store.getApplication(record.id);
        if (!fresh) continue;
        await syncPositionRoles(client, fresh, released).catch(() => undefined);
        if (renamed) await updatePersonnelRecord(client, fresh).catch(() => false);
      }
    })();
  }
  if (renamed || input.track !== existing.track) {
    void refreshPanel(client, guildId).catch(() => undefined);
  }

  return ok(position, [
    ...changes,
    ...(held.length > 0 && rolesChanged
      ? [`Updating Discord roles for the ${held.length} ${held.length === 1 ? "person" : "people"} who hold it.`]
      : []),
  ]);
}

/** Writes a new name over the old one wherever a record or job kept it. */
function renameEverywhere(guildId: string, from: string, to: string): void {
  const db = getDatabase();
  db.transaction(() => {
    db.prepare(
      "UPDATE applications SET current_position = ? WHERE guild_id = ? AND current_position = ?",
    ).run(to, guildId, from);
    db.prepare(
      "UPDATE applications SET also_position = ? WHERE guild_id = ? AND also_position = ?",
    ).run(to, guildId, from);
    // An application in flight that named it, so it is reviewed under the
    // name it will be hired as.
    db.prepare(
      `UPDATE answers SET value = ?, raw_value = ?
       WHERE question_id = 'position' AND value = ?
         AND application_id IN (SELECT id FROM applications WHERE guild_id = ?)`,
    ).run(to, to, from, guildId);

    // What the website says about it goes with it.
    renameProfile(guildId, from, to);

    for (const task of store.getFarmTasks(guildId, 10_000)) {
      if (!task.positions.includes(from)) continue;
      store.updateFarmTask(task.id, {
        positions: task.positions.map((one) => (one === from ? to : one)),
      });
    }
  })();
}

/** Moves a position one place up or down the order. */
export async function movePosition(
  client: Client,
  actorId: string,
  guildId: string,
  name: string,
  direction: "up" | "down",
): Promise<OpResult<PositionDef[]>> {
  const config = store.getConfig(guildId);
  const positions = [...positionsOf(config)];
  const at = positions.findIndex((position) => position.name === name);
  if (at < 0) return fail("That position doesn't exist any more.");

  const to = direction === "up" ? at - 1 : at + 1;
  if (to < 0 || to >= positions.length) {
    return fail(`**${name}** is already at the ${direction === "up" ? "top" : "bottom"}.`);
  }
  const [moved] = positions.splice(at, 1);
  positions.splice(to, 0, moved!);
  save(guildId, positions);

  logAction(client, {
    guildId,
    actorId,
    action: "positions.order",
    summary: `Moved ${name} ${direction}`,
    level: "minor",
    details: [{ name: "Order now", value: positions.map((one) => one.name).join(" › ") }],
  });

  return ok(positions, [`Moved **${name}** ${direction === "up" ? "up" : "down"} the order.`]);
}

/**
 * Removes a position nobody holds.
 *
 * Refused while anybody current has it as their job or second job: they would
 * be left holding a title that grants nothing and pays nothing. Former staff
 * keep the title on their file as history.
 */
export async function deletePosition(
  client: Client,
  actorId: string,
  guildId: string,
  name: string,
): Promise<OpResult<null>> {
  const config = store.getConfig(guildId);
  const existing = findPosition(config, name);
  if (!existing) return fail("That position doesn't exist any more.");

  const held = holders(guildId, existing.name);
  if (held.length > 0) {
    return fail(
      `**${existing.name}** is held by ${held.length} ${held.length === 1 ? "person" : "people"}. Move them to another position first.`,
    );
  }
  if (positionsOf(config).length <= 1) {
    return fail("That's the last position. Make another before taking this one away.");
  }
  if (existing.track === "volunteer" && lastVolunteer(config, existing.name)) {
    return fail(
      `**${existing.name}** is the only volunteer position, and accepted volunteers are taken on as it. Make another volunteer position first.`,
    );
  }

  const without = <T,>(map: Record<string, T>): Record<string, T> => {
    const next = { ...map };
    delete next[existing.name];
    return next;
  };

  store.updateConfig(guildId, {
    positions: positionsOf(config).filter((one) => one.name !== existing.name),
    positionFeatures: without(config.positionFeatures),
    positionRoleIds: without(config.positionRoleIds),
    positionPay: without(config.positionPay),
    filledPositions:
      existing.track === "paid"
        ? config.filledPositions.filter((one) => one !== existing.name)
        : config.filledPositions,
  });

  logAction(client, {
    guildId,
    actorId,
    action: "positions.delete",
    summary: `Took away the position ${existing.name}`,
    level: "important",
    danger: true,
  });

  if (existing.track === "paid") void refreshPanel(client, guildId).catch(() => undefined);

  return ok(null, [`**${existing.name}** is gone, with its pay, roles and permissions.`]);
}
