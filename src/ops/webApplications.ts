import type { Client } from "discord.js";
import * as store from "../db/store.js";
import * as publicStore from "../db/publicStore.js";
import { applicantRefusal, blockFor } from "./hiringBlocks.js";
import { logAction } from "../audit.js";
import {
  checkEligibility,
  closeWorkspace,
  createWorkspace,
  fetchWorkspace,
  submitApplication,
} from "../interview.js";
import { applyStatusChange, relayApplicantReply } from "../review.js";
import { questionsForTrack, validateAnswer, optionsForQuestion, type Question } from "../questions.js";
import { closedMessageFor, trackIsOpen } from "../tracks.js";
import { formatDay, formatMoment, today, formatDate } from "../dates.js";
import { publicPosition, type PublicPosition } from "../public/live.js";
import {
  EMPLOYMENT_STATUS_META,
  STATUS_META,
  type ApplicationRow,
  type GtawCharacterRef,
  type GtawLinkRow,
  type GuildConfig,
} from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Applying from the website.
 *
 * The form is the Discord interview's own questions, asked all at once, and
 * checked by the same validators. Submitting it goes through exactly the path
 * a finished Discord interview does — a thread for the applicant, the review
 * post, the status history and the audit line — so staff handle both alike.
 */

/** Asked on the website without a box: the page, the character or the link answers them. */
const ANSWERED_FOR_THEM = new Set(["position", "first_name", "surname", "ooc_discord"]);

export interface FormGroup {
  legend: string;
  questions: Question[];
}

const GROUPS: { legend: string; ids: string[] }[] = [
  { legend: "Your details", ids: ["title", "dob", "phone", "address", "city", "state", "gender", "race"] },
  { legend: "Background check", ids: ["consent_signature", "consent_date", "felony"] },
  { legend: "(( Out of character ))", ids: ["ooc_forum", "ooc_timezone"] },
];

/** The questions the website asks for a track, in the interview's order. */
export function webQuestions(position: PublicPosition): Question[] {
  return questionsForTrack(position.track).filter((question) => !ANSWERED_FOR_THEM.has(question.id));
}

/** The same questions, in the fieldsets the form shows them in. */
export function webGroups(position: PublicPosition): FormGroup[] {
  const questions = webQuestions(position);
  const placed = new Set<string>();
  const groups = GROUPS.map((group) => {
    const members = questions.filter((question) => group.ids.includes(question.id));
    for (const question of members) placed.add(question.id);
    return { legend: group.legend, questions: members };
  });
  const rest = questions.filter((question) => !placed.has(question.id));
  if (rest.length > 0) groups[0]!.questions.push(...rest);
  return groups.filter((group) => group.questions.length > 0);
}

/**
 * Discord's wording, made to read on a web page.
 *
 * The questions and their refusals were written for a thread: "type it as a
 * message", "press Cancel Application", channel and time mentions. The advice
 * about a thread is dropped, and a mention becomes words.
 */
export function forWeb(text: string): string {
  return text
    .replace(/\(\([^()]*\b(thread|Cancel Application|dropdown|as a message|press)\b[^()]*\)\)/gi, "")
    .replace(/<#\d+>/g, "your application thread")
    .replace(/<t:(\d+)(?::[a-zA-Z])?>/g, (_match, seconds: string) => formatMoment(Number(seconds) * 1000) + " UTC")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** What is filled in for somebody before they type anything. */
export function startingAnswers(username: string): Record<string, string> {
  return {
    ooc_forum: username,
    consent_date: formatDate(today()),
  };
}

export interface Checked {
  /** Normalised values, for the questions that passed. */
  values: Record<string, string>;
  /** Why each failing question failed, in the website's words. */
  errors: Record<string, string>;
}

/** Checks every answer the form asks for. Blank required answers fail. */
export function checkAnswers(
  config: GuildConfig,
  position: PublicPosition,
  raw: Record<string, string>,
): Checked {
  const ctx = { track: position.track, config };
  const values: Record<string, string> = {};
  const errors: Record<string, string> = {};

  for (const question of webQuestions(position)) {
    const given = (raw[question.id] ?? "").trim();

    // A menu with no "type your own" only takes one of its own choices.
    if (question.kind === "select" && !question.allowCustom) {
      const choices = optionsForQuestion(question, ctx).map((option) => option.value);
      if (!choices.includes(given)) {
        errors[question.id] = "Choose one of the options.";
        continue;
      }
    }

    const result = validateAnswer(question, given, ctx);
    if (result.ok) values[question.id] = result.value;
    else errors[question.id] = forWeb(result.error);
  }

  return { values, errors };
}

/** Why the website isn't taking applications for this position, or null when it is. */
export function closedReason(config: GuildConfig, position: PublicPosition): string | null {
  if (!config.webApplicationsOpen) {
    return "Applications on the website are paused for now. You can still apply in our Discord server.";
  }
  if (!trackIsOpen(config, position.track)) {
    return forWeb(closedMessageFor(config, position.track)) || "This position isn't taking applications right now.";
  }
  if (position.filled) {
    return position.track === "volunteer"
      ? "We have all the volunteers we need for the moment, so we're not taking volunteer applications right now. Do check back with us."
      : `The ${position.name} position has been filled, so we're not taking applications for it right now. Have a look at our other open positions.`;
  }
  return null;
}

/** A character who already works here, which the application would clash with. */
function employedAs(guildId: string, characterId: number): ApplicationRow | null {
  const record = store.getPersonnelRecordByCharacter(guildId, characterId);
  if (!record) return null;
  return EMPLOYMENT_STATUS_META[record.employmentStatus].former ? null : record;
}

/** An application this character has waiting on a decision. */
export function waitingFor(guildId: string, characterId: number): ApplicationRow | null {
  for (const id of publicStore.applicationIdsForCharacters(guildId, [characterId])) {
    const application = store.getApplication(id);
    if (application && application.state === "submitted" && !STATUS_META[application.status].terminal) {
      return application;
    }
  }
  return null;
}

/**
 * Anything that would stop this character applying, before they fill anything
 * in: so nobody writes out a whole form to be told no at the end.
 */
export function blockerFor(
  config: GuildConfig,
  guildId: string,
  position: PublicPosition,
  character: GtawCharacterRef,
  linkedUserId: string | null = null,
): string | null {
  const closed = closedReason(config, position);
  if (closed) return closed;

  const barred = blockFor(guildId, {
    userId: linkedUserId,
    characterId: character.id,
    name: `${character.firstname} ${character.lastname}`,
  });
  if (barred) return forWeb(applicantRefusal(barred));

  const employed = employedAs(guildId, character.id);
  if (employed) {
    return `${character.firstname} already works with us as ${employed.currentPosition ?? "a member of staff"}. A change of role goes through Human Resources rather than a new application.`;
  }

  const waiting = waitingFor(guildId, character.id);
  if (waiting) {
    return `${character.firstname} already has an application with us waiting on a decision (#${waiting.sequence}). You can follow it under My applications.`;
  }
  return null;
}

export interface SubmitInput {
  guildId: string;
  slug: string;
  gtawId: number;
  username: string;
  character: GtawCharacterRef;
  link: GtawLinkRow | null;
  answers: Record<string, string>;
}

/**
 * Sends a finished form in as an application.
 *
 * Needs a Discord account linked and in the server: everything after this —
 * the thread, the review post, messages, roles, pay — is addressed to one.
 */
export async function submitWebApplication(
  client: Client,
  input: SubmitInput,
): Promise<OpResult<ApplicationRow>> {
  const position = publicPosition(input.guildId, input.slug);
  if (!position) return fail("That position isn't one we offer.");

  const config = store.getConfig(input.guildId);
  const blocker = blockerFor(config, input.guildId, position, input.character, input.link?.userId ?? null);
  if (blocker) return fail(blocker);

  if (!input.link) {
    return fail("Link your Discord account first, so Human Resources can reach you once it's in.");
  }
  const userId = input.link.userId;

  const guild = await client.guilds.fetch(input.guildId).catch(() => null);
  const member = guild ? await guild.members.fetch(userId).catch(() => null) : null;
  if (!guild || !member) {
    return fail(
      config.discordInviteUrl
        ? `Your linked Discord account isn't in our server. Join it first: ${config.discordInviteUrl}`
        : "Your linked Discord account isn't in our server. Join it first, then send this again.",
    );
  }

  const eligibility = checkEligibility(config, input.guildId, userId, position.track);
  if (!eligibility.ok) return fail(forWeb(eligibility.reason));

  const checked = checkAnswers(config, position, input.answers);
  const problems = Object.keys(checked.errors).length;
  if (problems > 0) {
    return fail(`${problems === 1 ? "One answer needs" : `${problems} answers need`} another look before this can be sent.`);
  }

  const created = store.createApplication({
    guildId: input.guildId,
    userId,
    track: position.track,
    workspaceMode: config.workspaceMode,
  });
  store.updateApplication(created.id, {
    source: "web",
    questionIndex: questionsForTrack(position.track).length,
  });
  store.setApplicationCharacter(created.id, input.guildId, input.character.id);

  // What the page answered for them, then what they typed.
  const save = (id: string, raw: string, value = raw) => store.saveAnswer(created.id, id, raw, value);
  if (position.track !== "volunteer") save("position", position.name);
  save("first_name", input.character.firstname);
  save("surname", input.character.lastname);
  save("ooc_discord", member.user.username);
  for (const question of webQuestions(position)) {
    save(question.id, (input.answers[question.id] ?? "").trim(), checked.values[question.id] ?? "");
  }

  /*
   * A thread for them, exactly as a Discord applicant gets. It is where Human
   * Resources write back, and where their replies from the website land. An
   * application that couldn't have one still goes in: the review post is what
   * matters, and a reply reaches them by DM regardless.
   */
  let application = store.getApplication(created.id)!;
  try {
    const workspace = await createWorkspace(
      guild,
      config,
      application,
      userId,
      member.user.username,
      member.displayName,
    );
    application = store.updateApplication(application.id, { workspaceId: workspace.id })!;
    await workspace.send({
      content: [
        `## ${position.name} Application`,
        `Thank you for applying to ${config.organisationName}, <@${userId}>. This one came in through our website, as ${input.character.firstname} ${input.character.lastname}.`,
        "",
        "Human Resources will talk to you here. Anything you write in this thread, or under **My applications** on the website, reaches them.",
      ].join("\n"),
      allowedMentions: { users: [userId] },
    });
  } catch (error) {
    console.error("[web] couldn't open a thread for a website application", error);
  }

  await submitApplication(client, application);
  publicStore.deleteWebDraft(input.guildId, input.gtawId, input.character.id, input.slug);

  logAction(client, {
    guildId: input.guildId,
    actorId: userId,
    action: "application.web",
    summary: `Applied on the website as ${input.character.firstname} ${input.character.lastname}`,
    level: "minor",
    target: `Application #${application.sequence}`,
    targetUserId: userId,
    details: [{ name: "GTA:World account", value: `${input.username} (${input.gtawId})` }],
  });

  return ok(store.getApplication(application.id)!, [
    `Application #${application.sequence} is in. Human Resources will be in touch.`,
  ]);
}

// ---------------------------------------------------------------------------
// After it's in
// ---------------------------------------------------------------------------

/** Whether this GTA:World account may see and act on an application. */
export function ownsApplication(
  application: ApplicationRow,
  characters: GtawCharacterRef[],
  link: GtawLinkRow | null,
): boolean {
  if (application.gtawCharacterId === null) return false;
  if (!characters.some((entry) => entry.id === application.gtawCharacterId)) return false;
  // Filed under one of their characters, and by their own Discord account
  // where they have one linked: a character id alone isn't a key to it.
  return !link || link.userId === application.userId;
}

const REPLY_WINDOW_MS = 10 * 60_000;
const REPLY_LIMIT = 8;

/** A message from the applicant, sent from the website. */
export async function replyFromWeb(
  client: Client,
  application: ApplicationRow,
  typed: string,
): Promise<OpResult<null>> {
  const text = typed.trim();
  if (!text) return fail("There was nothing to send.");
  if (text.length > 1800) return fail(`That's a little long. Keep it under 1,800 characters (it's ${text.length}).`);
  if (application.state !== "submitted" || STATUS_META[application.status].terminal) {
    return fail("This application is closed, so there's nobody at the other end of it now.");
  }
  if (publicStore.countRecentApplicantMessages(application.id, REPLY_WINDOW_MS) >= REPLY_LIMIT) {
    return fail("That's a lot of messages in a few minutes. Give Human Resources a moment to catch up.");
  }

  publicStore.addApplicantMessage(application.id, text);

  // Into their thread, so the conversation stays in one place for staff too.
  let jumpUrl: string | null = null;
  const workspace = await fetchWorkspace(client, application);
  if (workspace) {
    const posted = await workspace
      .send({
        content: `🌐 **From the website:**\n${text
          .split("\n")
          .map((line) => `> ${line}`)
          .join("\n")}`,
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
    jumpUrl = posted?.url ?? null;
  }

  // Already kept and in their thread, so a hiccup reaching the staff thread
  // is logged rather than turned into an error for the applicant.
  await relayApplicantReply(client, application, text, [], jumpUrl).catch((error: unknown) => {
    console.error("[web] couldn't relay a website reply to the staff thread", error);
  });

  logAction(client, {
    guildId: application.guildId,
    actorId: application.userId,
    action: "application.web.reply",
    summary: "Replied from the website",
    level: "minor",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
  });

  return ok(null, ["Sent. Human Resources will see it in their thread."]);
}

/** Withdraws an application still waiting on a decision. */
export async function withdrawFromWeb(
  client: Client,
  application: ApplicationRow,
): Promise<OpResult<ApplicationRow>> {
  if (application.state !== "submitted" || STATUS_META[application.status].terminal) {
    return fail("That application has already been decided or closed.");
  }

  const result = await applyStatusChange(client, application, "withdrawn", application.userId, {
    notifyApplicant: false,
    note: "Withdrawn by the applicant on the website.",
  });

  const workspace = await fetchWorkspace(client, application);
  await workspace
    ?.send({ content: "The applicant withdrew this application from the website." })
    .catch(() => undefined);
  await closeWorkspace(client, application, "Withdrawn by the applicant.", true);

  return ok(result.updated, ["Withdrawn. You're welcome to apply again whenever you like."]);
}

/** How far along an application is, for the timeline. */
export function stageOf(application: ApplicationRow): number {
  switch (application.status) {
    case "pending":
      return 0;
    case "under_review":
    case "on_hold":
      return 1;
    case "interview":
      return 2;
    default:
      return 3;
  }
}

export { formatDay, formatMoment };
