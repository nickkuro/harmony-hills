import { EmbedBuilder, type Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import { parseDate } from "../dates.js";
import { refreshStaffPost } from "../review.js";
import {
  RECORDING_LIMIT,
  STATUS_META,
  type ApplicationRow,
  type InterviewRecordingRow,
} from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Filing the interview itself.
 *
 * An interview is played out, and what it leaves behind is a log — a scene
 * running to tens of thousands of characters. There has never been anywhere to
 * put it: a modal field stops at 4,000, a message at 2,000, and an embed at
 * 4,096, so the record of the single most substantial thing in a hiring
 * decision lived in whoever's client scrollback until it scrolled away.
 *
 * So it is pasted into the dashboard, where a textarea has no opinion about
 * length, and the staff post carries a link to it rather than a fraction of
 * it.
 */

/** Long enough that a stray paste is caught, short enough that a scene is not. */
const MIN_BODY = 40;

/** How much of the log the staff-post notice quotes, to prove it is the right one. */
const PREVIEW = 300;

export interface RecordingInput {
  /** What sitting this was. Free text, optional. */
  title: string;
  /** The log itself. */
  body: string;
  /** Who held it — a Discord user id, or empty. */
  heldBy: string;
  /** When it was held. Empty means the day it was filed. */
  heldAt: string;
}

/** The opening of a log, for the notice that says one has been filed. */
function preview(body: string): string {
  const flat = body.trim().replace(/\s+/g, " ");
  return flat.length > PREVIEW ? `${flat.slice(0, PREVIEW)}…` : flat;
}

export async function fileRecording(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  input: RecordingInput,
  /** Where to read it, put in the notice so nobody has to go hunting. */
  link: string | null,
): Promise<OpResult<InterviewRecordingRow>> {
  const body = input.body.trim();

  if (!body) {
    return fail("There's nothing in the box. Paste the interview log into it.");
  }
  if (body.length < MIN_BODY) {
    return fail(
      `That's only ${body.length} characters, which doesn't look like an interview. Paste the whole log — if there's genuinely nothing more to it, put the detail in the title instead.`,
    );
  }
  if (body.length > RECORDING_LIMIT) {
    return fail(
      `That's ${body.length.toLocaleString("en-US")} characters, past the ${RECORDING_LIMIT.toLocaleString("en-US")} this will take. Split it across two entries — a first and second sitting, say — rather than cutting the end off.`,
    );
  }

  const heldBy = input.heldBy.trim();
  if (heldBy && !/^\d{17,20}$/.test(heldBy)) {
    return fail(
      "That isn't a Discord user ID for whoever held it. Turn on Developer Mode, right-click them and Copy User ID — or leave it empty.",
    );
  }

  let heldAt: number | null = null;
  if (input.heldAt.trim()) {
    const parsed = parseDate(input.heldAt);
    if (!parsed) {
      return fail("I couldn't read that date. Write it as `15/SEP/2026`, or `09/15/2026` month first.");
    }
    heldAt = Date.UTC(parsed.year, parsed.month - 1, parsed.day);

    // A day's grace, so somebody filing at 1am their time is not argued with.
    if (heldAt > Date.now() + 86_400_000) {
      return fail("That date is in the future. An interview is filed after it happens.");
    }
  }

  const recording = store.addInterviewRecording({
    guildId: application.guildId,
    applicationId: application.id,
    title: input.title.trim().slice(0, 120) || null,
    body,
    heldBy: heldBy || application.interviewWith,
    heldAt,
    filedBy: actorId,
  });

  /*
   * The staff post gets a notice, not the log.
   *
   * Posting the thing itself is the problem this exists to solve, so the
   * thread carries the opening line or two — enough to recognise it by — and
   * the address of the place it can be read whole.
   */
  if (application.staffThreadId) {
    const embed = new EmbedBuilder()
      .setTitle(`📼 Interview recording filed${recording.title ? `: ${recording.title}` : ""}`)
      .setColor(STATUS_META[application.status].color)
      .setDescription(
        [
          `<@${actorId}> filed **${body.length.toLocaleString("en-US")} characters** against application **#${application.sequence}**.`,
          recording.heldBy ? `Held by <@${recording.heldBy}>.` : "",
          "",
          `> ${preview(body)}`,
          "",
          link
            ? `[Read it in full on the dashboard](${link})`
            : "*Read it on the dashboard — the record page for this application.*",
        ]
          .filter(Boolean)
          .join("\n"),
      )
      .setFooter({ text: `Application #${application.sequence}` });

    const thread = await client.channels
      .fetch(application.staffThreadId)
      .catch(() => null);

    if (thread?.isThread()) {
      await thread
        .send({ embeds: [embed], allowedMentions: { parse: [] } })
        .catch(() => undefined);
    }
  }

  // The post's own summary counts them, so it has to be redrawn.
  await refreshStaffPost(client, application).catch(() => undefined);

  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.recording",
    summary: `Filed an interview recording on #${application.sequence}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    details: [
      { name: "Length", value: `${body.length.toLocaleString("en-US")} characters` },
      ...(recording.title ? [{ name: "Sitting", value: recording.title }] : []),
      ...(recording.heldBy ? [{ name: "Held by", value: `<@${recording.heldBy}>` }] : []),
    ],
  });

  return ok(recording, [
    `Interview recording filed — ${body.length.toLocaleString("en-US")} characters on application **#${application.sequence}**.`,
  ]);
}

/**
 * Takes a recording back off.
 *
 * For the mis-paste: half a log, the wrong application, somebody's own chat
 * window instead of the scene. What it said is gone, which is why the audit
 * entry keeps its length and title — enough to answer "what happened to the
 * second interview?" without keeping a copy of something somebody asked to
 * have removed.
 */
export function removeRecording(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  recording: InterviewRecordingRow,
): OpResult<InterviewRecordingRow> {
  if (!store.deleteInterviewRecording(recording.id)) {
    return fail("That recording has already gone.");
  }

  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.recording.remove",
    summary: `Removed an interview recording from #${application.sequence}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    details: [
      { name: "Length", value: `${recording.body.length.toLocaleString("en-US")} characters` },
      ...(recording.title ? [{ name: "Sitting", value: recording.title }] : []),
      { name: "Filed by", value: `<@${recording.filedBy}>` },
    ],
  });

  return ok(recording, ["That recording has been taken off the record."]);
}
