import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as notes from "../db/caseNoteStore.js";
import type { CaseNote } from "../db/caseNoteStore.js";
import { logAction } from "../audit.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Case notes: what staff want each other to know about an application, kept
 * on it and never sent anywhere. Anybody who can work on applications writes
 * them; the writer, or management, takes one down.
 */

export const NOTE_MAX = 4000;

export function addCaseNote(
  client: Client | null,
  input: { guildId: string; applicationId: number; authorId: string; authorName: string; body: string },
): OpResult<CaseNote> {
  const application = store.getApplication(input.applicationId);
  if (!application || application.guildId !== input.guildId) return fail("That application has gone.");
  const body = input.body.replace(/\r\n/g, "\n").trim();
  if (!body) return fail("Write the note first.");
  if (body.length > NOTE_MAX) return fail(`Keep a note to ${NOTE_MAX} characters.`);
  const note = notes.addNote({ ...input, body });
  if (client) {
    logAction(client, {
      guildId: input.guildId,
      actorId: input.authorId,
      action: "application.note",
      summary: `Added a case note to application #${application.sequence}`,
      level: "minor",
      target: `Application #${application.sequence}`,
      targetUserId: application.userId,
    });
  }
  return ok(note, ["Note added. Only staff see it."]);
}

export function deleteCaseNote(
  client: Client | null,
  input: { guildId: string; applicationId: number; noteId: number; actorId: string; isManagement: boolean },
): OpResult<null> {
  const note = notes.getNote(input.noteId);
  if (!note || note.guildId !== input.guildId || note.applicationId !== input.applicationId) return fail("That note has gone.");
  if (note.authorId !== input.actorId && !input.isManagement) return fail("Only whoever wrote a note, or management, can take it down.");
  notes.deleteNote(note.id);
  const application = store.getApplication(note.applicationId);
  if (client && application) {
    logAction(client, {
      guildId: input.guildId,
      actorId: input.actorId,
      action: "application.note.deleted",
      summary: `Deleted a case note on application #${application.sequence}${note.authorId === input.actorId ? "" : ` written by ${note.authorName}`}`,
      level: "minor",
      target: `Application #${application.sequence}`,
      targetUserId: application.userId,
      details: [{ name: "It said", value: note.body.slice(0, 1000) }],
    });
  }
  return ok(null, ["Note deleted."]);
}
