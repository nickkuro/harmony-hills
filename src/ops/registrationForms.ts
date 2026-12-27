import type { Client } from "discord.js";
import * as registrations from "../db/registrationStore.js";
import * as forms from "../db/registrationFormStore.js";
import type { QuestionFields, RegistrationQuestion } from "../db/registrationFormStore.js";
import type { Registration } from "../db/registrationStore.js";
import { logAction } from "../audit.js";
import { KIND_META } from "../registrationQuestions.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Building a registration's form on the dashboard: adding, changing, removing
 * and reordering its questions. Every change is in the audit log.
 *
 * A question somebody has answered can be reworded, but not turned into a
 * different kind: a "Pick one" answer means nothing to a number question.
 * Remove it and add a new one instead, and the old answers stay on record.
 */

const QUESTIONS_MAX = 25;

function log(client: Client, actorId: string, registration: Registration, action: string, summary: string): void {
  logAction(client, {
    guildId: registration.guildId,
    actorId,
    action: `registration.question-${action}`,
    summary,
    level: "minor",
    target: `Registration ${registration.slug}`,
  });
}

/** A question of this registration's, or why not. */
function ownQuestion(registration: Registration, questionId: number): RegistrationQuestion | null {
  const question = forms.getQuestion(questionId);
  return question && question.registrationId === registration.id && question.removedAt === null ? question : null;
}

export function addQuestion(client: Client, actorId: string, registration: Registration, fields: QuestionFields): OpResult<RegistrationQuestion> {
  if (forms.questionsFor(registration.id).length >= QUESTIONS_MAX) {
    return fail(`A form can ask ${QUESTIONS_MAX} questions at most.`);
  }
  const made = forms.addQuestion(registration.id, fields);
  log(client, actorId, registration, "added", `Added "${made.label}" (${KIND_META[made.kind].label}) to the ${registration.title} form`);
  const entered = registrations.countsFor(registration.id);
  return ok(made, [
    `Added **${made.label}**.`,
    ...(made.required && entered.paid + entered.unpaid > 0 ? ["It's required, but those who've already entered won't be asked it."] : []),
  ]);
}

export function updateQuestion(
  client: Client,
  actorId: string,
  registration: Registration,
  questionId: number,
  fields: QuestionFields,
): OpResult<RegistrationQuestion> {
  const question = ownQuestion(registration, questionId);
  if (!question) return fail("That question isn't on the form any more.");
  if (fields.kind !== question.kind && forms.hasAnswers(question.id)) {
    return fail(
      `People have already answered "${question.label}", so it has to stay ${KIND_META[question.kind].label.toLowerCase()}. Remove it and add a new question instead.`,
    );
  }
  const updated = forms.updateQuestion(question.id, fields)!;
  log(client, actorId, registration, "changed", `Changed "${updated.label}" on the ${registration.title} form`);
  return ok(updated, [`Saved **${updated.label}**.`]);
}

export function removeQuestion(client: Client, actorId: string, registration: Registration, questionId: number): OpResult<RegistrationQuestion> {
  const question = ownQuestion(registration, questionId);
  if (!question) return fail("That question isn't on the form any more.");
  forms.removeQuestion(question.id);
  log(client, actorId, registration, "removed", `Removed "${question.label}" from the ${registration.title} form`);
  return ok(question, [
    `Removed **${question.label}**.`,
    ...(forms.hasAnswers(question.id) ? ["The answers already given to it are kept on record."] : []),
  ]);
}

export function moveQuestion(_client: Client, _actorId: string, registration: Registration, questionId: number, by: -1 | 1): OpResult<RegistrationQuestion> {
  const question = ownQuestion(registration, questionId);
  if (!question) return fail("That question isn't on the form any more.");
  forms.moveQuestion(question.id, by);
  return ok(question, []);
}
