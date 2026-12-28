import * as registrations from "./db/registrationStore.js";
import * as forms from "./db/registrationFormStore.js";
import type { Registration } from "./db/registrationStore.js";
import { answerText } from "./registrationQuestions.js";
import { voteTotals } from "./ops/registrationJudging.js";

/**
 * A registration's entries as a spreadsheet: one row each, with every
 * question's answer, for prizes, follow-ups or a printed list. Pictures are
 * links to the dashboard's copy, which needs a staff sign-in to open.
 */

/** A cell, quoted where it has to be, and never read by a spreadsheet as a formula. */
export function csvCell(value: unknown): string {
  // A number is a number: -3000 is an amount, not a formula.
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const iso = (ms: number | null) => (ms === null ? "" : new Date(ms).toISOString().replace("T", " ").slice(0, 16));

export function entriesCsv(registration: Registration, publicUrl: string): string {
  const questions = forms.questionsFor(registration.id);
  const answers = forms.answersForRegistration(registration.id);
  const images = forms.imageIdsForRegistration(registration.id);
  const votes = registration.judging === "vote" ? voteTotals(registration) : new Map<number, number>();
  const header = [
    "Number",
    "Entrant",
    "Discord ID",
    "Status",
    "Paid",
    "Paid how",
    "Entered (UTC)",
    ...(registration.judging === "vote" ? ["Votes"] : []),
    ...(registration.judging !== "none" ? ["Place"] : []),
    "Hidden",
    ...(registration.approveEntries ? ["Approved"] : []),
    ...questions.map((question) => question.label),
  ];
  const rows = registrations.listEntries(registration.id).map((entry) => [
    entry.number ?? "",
    entry.name,
    entry.userId ?? "",
    entry.status === "paid" ? (entry.paidHow === "free" ? "In" : "Paid") : entry.status === "unpaid" ? "Not paid yet" : "Cancelled",
    entry.paidAmount ?? "",
    entry.paidHow ?? "",
    iso(entry.createdAt),
    ...(registration.judging === "vote" ? [votes.get(entry.id) ?? 0] : []),
    ...(registration.judging !== "none" ? [entry.place ?? ""] : []),
    entry.hiddenAt ? "Yes" : "",
    ...(registration.approveEntries ? [entry.needsApproval ? (entry.approvedAt ? "Yes" : "Waiting") : "Yes"] : []),
    ...questions.map((question) => {
      if (question.kind === "image") {
        const id = images.get(entry.id)?.get(question.id);
        return id ? `${publicUrl}/registrations/images/${id}` : "";
      }
      return answerText(question, answers.get(entry.id)?.get(question.id));
    }),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
