import type { Client } from "discord.js";
import * as store from "./db/store.js";
import { logAction } from "./audit.js";
import { updatePersonnelRecord } from "./personnel.js";
import { announce } from "./ops/employment.js";
import {
  describeProgress,
  describeTerms,
  isOnProbation,
  probationProgress,
  type ProbationProgress,
} from "./probation.js";
import { EMPLOYMENT_STATUS_META, type ApplicationRow } from "./types.js";

/**
 * Moving people off probation once they've done enough.
 *
 * Nobody has to remember. Every tick looks at whoever is on probation and on
 * the rota, and passes anybody who has met their terms with nothing in the way
 * — no leave, no warning issued during it, no activity check unanswered, no
 * resignation waiting. Anybody held stays exactly where they are for a person
 * to decide; the record page says why.
 */
export async function sweepProbation(client: Client): Promise<void> {
  for (const guildId of client.guilds.cache.keys()) {
    await sweepProbationForGuild(client, guildId).catch((error: unknown) => {
      console.error(`[probation] sweep failed for ${guildId}`, error);
    });
  }
}

/** One server's pass. Returns who was passed, for tests and the log. */
export async function sweepProbationForGuild(
  client: Client,
  guildId: string,
  now = Date.now(),
): Promise<ApplicationRow[]> {
  const config = store.getConfig(guildId);
  const passed: ApplicationRow[] = [];

  for (const record of store.getRoster(guildId, "probation")) {
    if (!isOnProbation(record)) continue;

    const progress = probationProgress(record, config, now);
    if (!progress || !progress.met || progress.held) continue;

    passed.push(await passProbation(client, record, progress, now));
  }

  return passed;
}

/**
 * Takes one person off probation, having met their terms.
 *
 * The actor is the bot, and the history says what they did to earn it rather
 * than that a machine decided — "14 days served" is the reason, and it is the
 * one somebody reading the file later will want.
 */
async function passProbation(
  client: Client,
  record: ApplicationRow,
  progress: ProbationProgress,
  now: number,
): Promise<ApplicationRow> {
  const botId = client.user?.id ?? "bot";
  const reached = describeProgress(progress);

  const updated = store.updateApplication(record.id, {
    employmentStatus: "active",
    probationPassedAt: now,
  })!;

  store.addPersonnelEvent(
    record.id,
    "status",
    EMPLOYMENT_STATUS_META.probation.label,
    EMPLOYMENT_STATUS_META.active.label,
    botId,
    `Completed probation — ${reached}`,
  );

  logAction(client, {
    guildId: record.guildId,
    actorId: botId,
    action: "personnel.probation.passed",
    summary: "Came off probation",
    level: "important",
    target: `Record #${record.sequence}`,
    targetUserId: record.userId,
    details: [
      {
        name: "Terms",
        value: `${describeTerms(progress.terms)}${progress.terms.own ? "" : " (default)"}`,
      },
      { name: "Reached", value: reached },
    ],
  });

  await updatePersonnelRecord(client, updated).catch(() => false);

  const organisation = store.getConfig(record.guildId).organisationName;
  const user = await client.users.fetch(record.userId).catch(() => null);
  await user
    ?.send({
      content: [
        `🟢 You've completed your probation with **${organisation}** — ${reached}.`,
        "You're marked **Active** from today. Well done, and thank you.",
      ].join("\n"),
    })
    .catch(() => undefined);

  await announce(
    client,
    record.guildId,
    `🟢 <@${record.userId}> has completed their probation (${reached}) and is now **Active**.`,
  );

  return updated;
}
