import type { GuildConfig, Status } from "./types.js";

/**
 * Canned staff replies.
 *
 * Typed as `[interview]` inside the reply modal and expanded on submit, so a
 * standard letter is one word rather than a paste from someone's notes. Writing
 * around the tag works too: anything before or after it is kept, which is how a
 * template gets a personal line without being rewritten.
 */

export interface CannedContext {
  config: GuildConfig;
  /** Display name of the staff member sending it. */
  staffName: string;
  /**
   * Their job title. Falls back to the configured signature title when they
   * have no personnel record of their own, so the signature is never blank.
   */
  staffPosition: string;
  /** The applicant's forename, when it has been collected. */
  applicantName: string;
  /** Why, for a template that needs one: `[denied]` won't send without it. */
  reason?: string | null;
}

interface CannedReply {
  key: string;
  label: string;
  /** Shown in the picker and the help topic. */
  summary: string;
  /**
   * Status the application moves to when this is sent.
   *
   * The letter is the notification, so the usual status message to the
   * applicant is suppressed. Sending both would have the bot repeat, in
   * generic wording, what a person has just written properly.
   */
  status?: Status;
  /** Whether it can only be sent with a reason, which the letter then gives. */
  needsReason?: boolean;
  build: (context: CannedContext) => string;
}

/**
 * Signature block, the one every letter from the charity signs off with.
 *
 * Exported so anything else the organisation sends out signs off identically:
 * the hold letter is built by the status flow rather than from a tag, and it
 * should still look like it came from the same desk.
 */
export function signature(context: CannedContext): string {
  return [
    "Respectfully submitted,",
    "",
    context.staffName,
    context.staffPosition,
    context.config.organisationName,
  ].join("\n");
}

/**
 * A label and what follows it, e.g. `**Reason:** …`.
 *
 * On one line when the text is a plain line of its own. Otherwise the label
 * gets a line to itself: Discord only reads a list, quote or heading at the
 * start of a line, so `**Reason:** * first point` would print the first
 * bullet as a stray asterisk and only list the rest.
 */
export function labelled(label: string, text: string): string {
  const body = text.trim();
  const block = /^\s*([-*+>]\s|#{1,3}\s|\d+[.)]\s|```)/;
  return body.includes("\n") || block.test(body) ? `${label}\n${body}` : `${label} ${body}`;
}

export const CANNED_REPLIES: CannedReply[] = [
  {
    key: "interview",
    label: "Interview invitation",
    summary: "Preliminary background application accepted, asks for availability",
    status: "interview",
    build: (context) =>
      [
        "### PRELIMINARY BACKGROUND APPLICATION – ACCEPTED",
        "",
        "Following a review of your preliminary background application, we are pleased to inform you that your application has been approved and you have been deemed eligible to continue through the hiring process. You will now be required to conduct an interview as soon as possible.",
        "",
        "Please reply to this directly with your availability (( all times should be in Server Time / UTC )) within **forty-eight (48) hours** to attend.",
        "",
        "The interview is expected to last 45 minutes to 1 hour. Ensure you accommodate for this in your availability!",
        "",
        signature(context),
      ].join("\n"),
  },
  {
    key: "accepted",
    label: "Offer of employment",
    summary: "Successful after interview, taken on",
    status: "accepted",
    build: (context) =>
      [
        "### APPLICATION – ACCEPTED",
        "",
        `Following your interview and a review of your application in full, we are pleased to inform you that you have been successful and are being taken on with ${context.config.organisationName}.`,
        "",
        "Your personnel record has been opened and your access has been updated to match. Please keep an eye on this thread, as we will be in touch shortly about your first shift and anything you need to get started.",
        "",
        "On behalf of all of us here, welcome aboard.",
        "",
        signature(context),
      ].join("\n"),
  },
  {
    key: "denied",
    label: "Application unsuccessful",
    summary: "Not progressing, invites them to apply again",
    status: "denied",
    needsReason: true,
    build: (context) =>
      [
        "### APPLICATION – NOT SUCCESSFUL",
        "",
        "Following a review of your application, we regret to inform you that you have not been successful on this occasion and your application will not be progressing any further.",
        "",
        ...(context.reason ? [labelled("**Reason:**", context.reason), ""] : []),
        "This is not a reflection on you personally and it does not close the door on you. You are welcome to approach us again with a fresh application in the future, and we would be glad to look at it properly when you do.",
        "",
        "We are grateful that you took the time to apply, and we wish you well.",
        "",
        signature(context),
      ].join("\n"),
  },
];

const BY_KEY = new Map(CANNED_REPLIES.map((reply) => [reply.key, reply]));

/** Matches `[key]` where key is letters, digits, hyphens or underscores. */
const TAG_PATTERN = /\[([a-z0-9_-]+)\]/gi;

export interface ExpansionResult {
  body: string;
  /** Keys that were expanded, for the confirmation shown to staff. */
  used: string[];
  /** Tags that looked like templates but matched nothing, left as typed. */
  unknown: string[];
  /** Status the application should move to, from the first template that sets one. */
  status: Status | null;
  /**
   * True when two templates disagreed about the status. The first wins and
   * staff are told, rather than a silent coin toss deciding an outcome.
   */
  conflictingStatus: boolean;
  /** Templates used that can't be sent without a reason. */
  needsReason: string[];
}

/**
 * Expands every `[key]` tag in a reply.
 *
 * Unknown tags are left exactly as written rather than stripped: `[sic]` and
 * `[redacted]` are things a person might legitimately type, and silently
 * deleting them would be worse than leaving them alone.
 */
export function expandCannedReplies(
  body: string,
  context: CannedContext,
): ExpansionResult {
  const used: string[] = [];
  const unknown: string[] = [];
  const needsReason: string[] = [];
  let status: Status | null = null;
  let conflictingStatus = false;

  const expanded = body.replace(TAG_PATTERN, (match, rawKey: string) => {
    const reply = BY_KEY.get(rawKey.toLowerCase());
    if (!reply) {
      unknown.push(rawKey);
      return match;
    }
    if (!used.includes(reply.key)) used.push(reply.key);
    if (reply.needsReason && !needsReason.includes(reply.key)) needsReason.push(reply.key);
    if (reply.status) {
      if (status === null) status = reply.status;
      else if (status !== reply.status) conflictingStatus = true;
    }
    return reply.build(context);
  });

  return { body: expanded, used, unknown, status, conflictingStatus, needsReason };
}

/** The status a template sets, or null. Used to describe it to staff. */
export function statusForCannedReply(key: string): Status | null {
  return BY_KEY.get(key)?.status ?? null;
}

/** One line per template, for the modal hint and the help topic. */
export function cannedReplyList(statusLabels: Record<string, string>): string[] {
  return CANNED_REPLIES.map((reply) => {
    const sets = reply.status
      ? ` *(sets the application to ${statusLabels[reply.status] ?? reply.status})*`
      : "";
    const why = reply.needsReason ? " *(needs a reason)*" : "";
    return `\`[${reply.key}]\` — ${reply.label}: ${reply.summary}${sets}${why}`;
  });
}
