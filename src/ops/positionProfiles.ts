import type { Client } from "discord.js";
import * as profiles from "../db/positionProfileStore.js";
import type { PositionProfile } from "../db/positionProfileStore.js";
import { logAction } from "../audit.js";
import { profileKey, publicPositions } from "../public/live.js";
import { fail, ok, type OpResult } from "./types.js";
import { getSiteAsset } from "../db/siteStore.js";

/**
 * What the website says about a position, saved from the dashboard's
 * Positions page: the line on its card, and the words on its own page.
 */

export const PROFILE_LIMITS = { summary: 300, about: 1000, duties: 4000, requirements: 2000 } as const;

const LABEL: Record<keyof typeof PROFILE_LIMITS, string> = {
  summary: "the line on its card",
  about: "what the role is",
  duties: "what you'll do",
  requirements: "the requirements",
};

export function savePositionWords(
  client: Client,
  actorId: string,
  guildId: string,
  key: string,
  raw: { summary: string; about: string; duties: string; requirements: string },
): OpResult<PositionProfile> {
  const position = publicPositions(guildId).find((one) => profileKey(one) === key);
  if (!position) return fail("That position isn't on the website: only paid positions and volunteering are.");

  const tidy = (text: string) => text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const fields = {
    summary: raw.summary.replace(/\s+/g, " ").trim(),
    about: tidy(raw.about),
    duties: tidy(raw.duties),
    requirements: tidy(raw.requirements),
  };
  for (const name of Object.keys(PROFILE_LIMITS) as (keyof typeof PROFILE_LIMITS)[]) {
    if (fields[name].length > PROFILE_LIMITS[name]) return fail(`Keep ${LABEL[name]} under ${PROFILE_LIMITS[name]} characters.`);
  }

  const before = profiles.getProfile(guildId, key);
  const saved = profiles.saveProfile(guildId, key, fields, actorId);
  const changed = (Object.keys(PROFILE_LIMITS) as (keyof typeof PROFILE_LIMITS)[]).filter((name) => (before?.[name] ?? "") !== fields[name]);
  if (changed.length === 0) return ok(saved, ["Nothing had changed."]);
  logAction(client, {
    guildId,
    actorId,
    action: "position.website",
    summary: `Changed what the website says about ${position.name}: ${changed.map((name) => LABEL[name]).join(", ")}`,
    level: "minor",
    target: `Position ${position.name}`,
  });
  return ok(saved, [`Saved what the website says about **${position.name}**. It shows at once.`]);
}

/** A photo from the site's library beside a position's words, or none. */
export function setPositionPhoto(client: Client, actorId: string, guildId: string, key: string, photoId: number | null): OpResult<PositionProfile> {
  const position = publicPositions(guildId).find((one) => profileKey(one) === key);
  if (!position) return fail("That position isn't on the website.");
  if (photoId !== null) {
    const asset = getSiteAsset(photoId);
    if (!asset || asset.guildId !== guildId) return fail("That photo isn't in the site's library any more.");
  }
  const before = profiles.getProfile(guildId, key);
  if ((before?.photoId ?? null) === photoId) return ok(before!, ["Nothing had changed."]);
  const saved = profiles.setProfilePhoto(guildId, key, photoId, actorId);
  logAction(client, {
    guildId,
    actorId,
    action: "position.photo",
    summary: photoId === null ? `Took the photo off ${position.name}'s page` : `Set the photo on ${position.name}'s page`,
    level: "minor",
    target: `Position ${position.name}`,
  });
  return ok(saved, [photoId === null ? `Took the photo off **${position.name}**'s page.` : `Set the photo on **${position.name}**'s page.`]);
}
