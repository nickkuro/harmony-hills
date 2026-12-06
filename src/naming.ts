import { formatDay } from "./dates.js";
import { trackLabel } from "./tracks.js";
import type { ApplicationRow } from "./types.js";

/**
 * Token substitution for thread names, channel names and review post titles.
 *
 * Character-name tokens ({firstname}, {surname}, {fullname}, {title},
 * {position}) only resolve once the applicant has answered those questions, so
 * templates used at workspace-creation time should stick to the user tokens.
 */
export const NAMING_TOKENS = [
  "{sequence}",
  "{id}",
  "{username}",
  "{displayname}",
  "{userid}",
  "{track}",
  "{tracklabel}",
  "{position}",
  "{positionortrack}",
  "{title}",
  "{firstname}",
  "{surname}",
  "{fullname}",
  "{date}",
  "{time}",
] as const;

/** Human-readable list of tokens, for the config command's help output. */
export const NAMING_TOKENS_HELP = NAMING_TOKENS.join(" ");

export interface NamingContext {
  application: ApplicationRow;
  answers: Map<string, string>;
  username: string;
  displayName: string;
}

export function renderTemplate(template: string, ctx: NamingContext): string {
  const { application, answers } = ctx;

  const firstName = answers.get("first_name") ?? "";
  const surname = answers.get("surname") ?? "";
  const fullName = [firstName, surname].filter(Boolean).join(" ");
  const now = new Date();

  // Their position now, not the one they originally applied for — otherwise a
  // personnel record would keep showing the role they were first taken on as.
  // Before acceptance `currentPosition` is unset, so review post titles still
  // render the applied-for position correctly.
  const position =
    application.currentPosition ?? answers.get("position") ?? "";

  const values: Record<string, string> = {
    sequence: String(application.sequence),
    id: String(application.id),
    username: ctx.username,
    displayname: ctx.displayName,
    userid: application.userId,
    track: application.track,
    tracklabel: trackLabel(application.track),
    position: position || trackLabel(application.track),
    positionortrack: position || `${trackLabel(application.track)} Position`,
    title: answers.get("title") ?? "",
    firstname: firstName,
    surname: surname,
    fullname: fullName || ctx.displayName,
    date: formatDay(now.getTime()),
    time: now.toISOString().slice(11, 16),
  };

  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    const value = values[token.toLowerCase()];
    return value === undefined ? match : value;
  });
}

/** Trims to Discord's 100-character limit for thread and post names. */
export function sanitiseThreadName(name: string, fallback: string): string {
  const cleaned = name.replace(/\s+/g, " ").trim();
  const result = cleaned.length > 0 ? cleaned : fallback;
  return result.length > 100 ? `${result.slice(0, 97)}...` : result;
}

/** Discord caps nicknames at 32 characters. */
export function sanitiseNickname(name: string): string | null {
  const cleaned = name.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.length > 32 ? cleaned.slice(0, 32).trim() : cleaned;
}

/**
 * Discord lowercases and hyphenates channel names server-side; doing it here
 * keeps the stored name and the real name in agreement.
 */
export function sanitiseChannelName(name: string, fallback: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
  const result = cleaned.length > 0 ? cleaned : fallback;
  return result.length > 100 ? result.slice(0, 100) : result;
}
