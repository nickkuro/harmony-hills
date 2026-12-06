import { calculateAge, formatDate, isFuture, parseDate, today } from "./dates.js";
import type { GuildConfig, Track } from "./types.js";
import { exemptPositions, isPositionName } from "./positions.js";
import { openPaidPositions, trackEngagement, trackMinAge, trackRoleWording } from "./tracks.js";

/**
 * The application questions.
 *
 * Voice: everything the applicant reads is written in character, as their
 * Human Resources contact at the charity would say it. Anything that is really
 * an instruction to the player — formats, buttons, how to send an answer — goes
 * inside (( double parentheses )), which is the convention on GTA:W.
 */

export type QuestionKind = "text" | "paragraph" | "select";

export interface QuestionOption {
  label: string;
  value: string;
  description?: string;
}

export interface ValidationContext {
  track: Track;
  config: GuildConfig;
}

export type ValidationResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

export interface Question {
  /** Stable id; also the token name used by the templates. */
  id: string;
  /** Short label used in the staff embed. */
  label: string;
  /** The question as shown to the applicant. */
  prompt: string;
  /** Optional explanatory copy shown beneath the prompt. */
  help?: string;
  kind: QuestionKind;
  /**
   * Tracks this question is asked on. Omitted means every track, so a new
   * track gets the whole form rather than silently inheriting an empty one.
   */
  tracks?: Track[];
  options?: QuestionOption[];
  /**
   * Lets the applicant type their own answer instead of using the dropdown.
   * Select questions without this flag only accept a menu choice.
   */
  allowCustom?: boolean;
  placeholder?: string;
  maxLength?: number;
  /** Normalises and validates the raw answer. */
  validate?: (raw: string, ctx: ValidationContext) => ValidationResult;
  /**
   * Said back after an answer is accepted, when it looks like the wrong thing.
   *
   * For the answers that are valid but probably not what was meant — a full
   * name typed into a field asking for half of one. Refusing those outright
   * would be wrong: a first name really can be two words. Taking it and saying
   * so lets somebody put it right without arguing with anybody who is called
   * Mary Jane.
   */
  note?: (value: string) => string | null;
  /** Overrides `help` per track (used for the consent wording). */
  helpFor?: (ctx: ValidationContext) => string;
  /** Overrides `options` per track, for questions whose choices differ. */
  optionsFor?: (ctx: ValidationContext) => QuestionOption[];
}

/** Answers that mean "leave this blank" rather than being the answer itself. */
const DECLINED = /^(none|n\/?a|skip|no|nope|prefer not( to say)?|-|—)$/i;

/**
 * A question the applicant may decline.
 *
 * The interview only moves on when something is sent, so there's no way to
 * submit nothing. A word like `none` or `skip` is therefore treated as a blank
 * rather than stored as though somebody's forum name were literally "skip".
 */
function optional(max = 100) {
  return (raw: string): ValidationResult => {
    const value = raw.trim().replace(/\s+/g, " ");
    if (DECLINED.test(value)) return { ok: true, value: "" };
    if (value.length > max) {
      return {
        ok: false,
        error: `That's longer than the box allows. Could you shorten it? (( ${max} characters maximum; you sent ${value.length}. ))`,
      };
    }
    return { ok: true, value };
  };
}

/**
 * Standard "we still need this" validator. `subject` completes the sentence
 * "We'll need …", so it should read as a noun phrase.
 */
function required(subject: string, max = 100) {
  return (raw: string): ValidationResult => {
    const value = raw.trim().replace(/\s+/g, " ");
    if (!value) {
      return {
        ok: false,
        error: `We'll need ${subject} before we can carry on. (( Type it as a message in this thread. ))`,
      };
    }
    if (value.length > max) {
      return {
        ok: false,
        error: `That's rather longer than our forms have room for. Could you shorten it? (( ${max} characters maximum; you sent ${value.length}. ))`,
      };
    }
    return { ok: true, value };
  };
}

/**
 * Tidies the casing of a name typed entirely in one case, and otherwise leaves
 * it exactly as written.
 *
 * The name ends up on a document staff submit to LSPD, so `john doe` and
 * `JOHN DOE` are worth cleaning up — but anything with deliberate internal
 * capitals (McAllister, O'Brien, van der Berg, DeSantis) is left alone, since
 * any rule that "fixes" those gets a good share of real names wrong.
 */
function normaliseNameCase(input: string): string {
  const hasLower = input !== input.toUpperCase();
  const hasUpper = input !== input.toLowerCase();
  if (hasLower && hasUpper) return input;

  return input
    .toLowerCase()
    .replace(
      /(^|[\s'’-])([a-z])/g,
      (_match, separator: string, letter: string) =>
        separator + letter.toUpperCase(),
    );
}

export const QUESTIONS: Question[] = [
  {
    id: "position",
    label: "Position Applied For",
    prompt: "Which position are you applying for?",
    help: "Let us know which role you'd like to be considered for and we'll pass your application to the right department.",
    kind: "select",
    tracks: ["paid", "exempt"],
    // Each track offers its own list: the founders are not applying to be a
    // Farmhand, and nobody is applying to be a founder.
    // A filled posting isn't offered.
    optionsFor: (ctx) =>
      (ctx.track === "exempt" ? exemptPositions(ctx.config) : openPaidPositions(ctx.config)).map(
        (position) => ({ label: position, value: position }),
      ),
    // And isn't taken, for a menu that was posted before it was filled.
    validate: (raw, ctx) => {
      const value = raw.trim();
      const offered = ctx.track === "exempt" ? exemptPositions(ctx.config) : openPaidPositions(ctx.config);
      if (offered.includes(value)) return { ok: true, value };
      return {
        ok: false,
        error: isPositionName(ctx.config, value)
          ? `I'm sorry, the ${value} position has just been filled. Could you choose another from the list?`
          : "Please choose one of the positions from the list.",
      };
    },
  },
  {
    id: "title",
    label: "Title",
    prompt: "Your Title: (Mr. Ms. Dr. Etc)",
    help: "How you'd like to be addressed on your file.",
    kind: "select",
    allowCustom: true,
    options: [
      { label: "Mr.", value: "Mr." },
      { label: "Ms.", value: "Ms." },
      { label: "Mrs.", value: "Mrs." },
      { label: "Miss", value: "Miss" },
      { label: "Mx.", value: "Mx." },
      { label: "Dr.", value: "Dr." },
      { label: "Prof.", value: "Prof." },
      { label: "Rev.", value: "Rev." },
    ],
    maxLength: 24,
    validate: required("a title for your file", 24),
  },
  {
    id: "first_name",
    label: "First Name",
    prompt: "What is your first name?",
    help:
      "**First name only** — your surname is the next question.\nAs it appears on your identification, so `John`, not `John Doe`.",
    kind: "text",
    placeholder: "John — first name only, not John Doe",
    maxLength: 48,
    validate: (raw) => {
      const base = required("your first name", 48)(raw);
      if (!base.ok) return base;

      // A comma is somebody filling in "Doe, John", and three words is a whole
      // name however you read it. Neither is a first name anybody has.
      if (base.value.includes(",")) {
        return {
          ok: false,
          error:
            "Just your first name here, with no comma — your surname is the next question.",
        };
      }
      if (base.value.trim().split(/\s+/).length > 2) {
        return {
          ok: false,
          error:
            "That looks like a whole name. Just your first name here — your surname is the next question.",
        };
      }

      return { ok: true, value: normaliseNameCase(base.value) };
    },
    /*
     * Two words might be a compound first name, so it is taken and queried
     * rather than refused.
     *
     * No advice about putting it right, deliberately. Mid-interview there is
     * nothing they can do — the amend button only arrives if staff put the
     * application on hold, and anything typed in the thread is read as the
     * answer to the next question. So it says what the field wanted and
     * leaves it: they get the surname right, and staff see the rest on review.
     */
    note: (value) =>
      /\s/.test(value.trim())
        ? "(( Only your first name is needed here — your surname is the next question. If your first name really is two words, that's fine. ))"
        : null,
  },
  {
    id: "surname",
    label: "Surname",
    prompt: "And your surname?",
    help:
      "**Surname only** — your last name, as it appears on your identification. So `Doe`, not `John Doe`.",
    kind: "text",
    placeholder: "e.g. Doe",
    maxLength: 48,
    validate: (raw) => {
      const base = required("your surname", 48)(raw);
      if (!base.ok) return base;
      return { ok: true, value: normaliseNameCase(base.value) };
    },
  },
  {
    id: "dob",
    label: "Date of Birth",
    prompt: "Date of Birth:",
    help:
      "Your date of birth, as it appears on your identification.\n(( Write it as `04/JUN/1990`. American `06/04/1990` works too — numbers-only dates are always read month first. ))",
    kind: "text",
    placeholder: "DD/MMM/YYYY — e.g. 04/JUN/1990",
    maxLength: 32,
    validate: (raw, ctx) => {
      const parsed = parseDate(raw);
      if (!parsed) {
        return {
          ok: false,
          error:
            "That isn't a date we can put on file. (( Write it as `04/JUN/1990`, or month first as `06/04/1990`. ))",
        };
      }
      if (isFuture(parsed)) {
        return {
          ok: false,
          error:
            "That date hasn't happened yet. Could you check it and send it again?",
        };
      }

      const age = calculateAge(parsed);
      if (age > 120) {
        return {
          ok: false,
          error: `That would put you at ${age} years old, which we suspect isn't right. Could you check the year?`,
        };
      }

      if (ctx.config.enforceAge) {
        const minimum =
          trackMinAge(ctx.config, ctx.track);
        if (age < minimum) {
          const role =
            trackRoleWording(ctx.track);
          return {
            ok: false,
            error: `We're only able to take on applicants aged ${minimum} or over for ${role}, and that date puts you at ${age}. (( If you mistyped, just send the correct date. Otherwise press **Cancel Application** above. ))`,
          };
        }
      }

      return { ok: true, value: formatDate(parsed) };
    },
  },
  {
    id: "address",
    label: "Address",
    prompt: "Address:",
    help: "Street address, including any apartment or unit number.",
    kind: "text",
    placeholder: "e.g. 4 Blvd Del Perro, Apt 3",
    maxLength: 120,
    validate: required("an address for your file", 120),
  },
  {
    id: "city",
    label: "City",
    prompt: "City:",
    kind: "text",
    placeholder: "e.g. Los Santos",
    maxLength: 64,
    validate: required("a city", 64),
  },
  {
    id: "state",
    label: "State",
    prompt: "State:",
    kind: "text",
    placeholder: "e.g. San Andreas",
    maxLength: 64,
    validate: required("a state", 64),
  },
  {
    id: "phone",
    label: "Phone Number",
    prompt: "Phone Number:",
    help: "The best number to reach you on about your application.",
    kind: "text",
    placeholder: "e.g. 5551234",
    maxLength: 24,
    validate: (raw) => {
      const value = raw.trim();
      if (!value) {
        return {
          ok: false,
          error:
            "We'll need a contact number before we can carry on. (( Type it as a message in this thread. ))",
        };
      }
      if (value.length > 24) {
        return {
          ok: false,
          error: "That number is longer than our forms allow. Could you check it?",
        };
      }
      const digits = value.replace(/\D/g, "");
      if (digits.length < 3) {
        return {
          ok: false,
          error:
            "That doesn't look like a number we could reach you on. Could you check it and send it again?",
        };
      }
      return { ok: true, value };
    },
  },
  {
    id: "gender",
    label: "Gender",
    prompt: "Gender:",
    help: "For our records.",
    kind: "select",
    allowCustom: true,
    options: [
      { label: "Male", value: "Male" },
      { label: "Female", value: "Female" },
      { label: "Other", value: "Other" },
    ],
    maxLength: 32,
    validate: required("this for our records", 32),
  },
  {
    id: "race",
    label: "Race",
    prompt: "Race:",
    help: "For our records.",
    kind: "select",
    allowCustom: true,
    options: [
      { label: "Caucasian", value: "Caucasian" },
      { label: "Black", value: "Black" },
      { label: "Asian", value: "Asian" },
      { label: "Hispanic", value: "Hispanic" },
      { label: "American Indian", value: "American Indian" },
      { label: "Other", value: "Other" },
    ],
    maxLength: 48,
    validate: required("this for our records", 48),
  },
  {
    id: "consent_signature",
    label: "Background Consent Signature",
    prompt: "Background Consent Signature",
    helpFor: ({ track, config }) => {
      const employment =
        trackEngagement(track);
      return [
        `> *"I hereby grant permission to ${config.organisationName} to conduct a criminal record research and background check on me as a condition of ${employment}. I understand that this research will be conducted in compliance with all applicable laws and regulations. I consent to the release of this information by law enforcement agencies, educational institutions, previous employers, and other relevant parties, as required, to ${config.organisationName} or its authorized agents conducting the background check."*`,
        "",
        "**A criminal record does not disqualify you from working with us.** We run this check to understand your history, not to screen you out. If you have convictions you would like cleared, helping people through expungement is part of what we do.",
        "",
        "If you agree with the statement above, please enter your **FULL** legal name below.",
      ].join("\n");
    },
    kind: "text",
    placeholder: "Your full legal name",
    maxLength: 96,
    validate: (raw) => {
      const value = raw.trim().replace(/\s+/g, " ");
      if (!value) {
        return {
          ok: false,
          error:
            "We'll need your signature before the check can go ahead. (( Type your full legal name, or press **Cancel Application** to stop. ))",
        };
      }
      if (value.length < 3) {
        return {
          ok: false,
          error: "Could you sign with your full legal name, please?",
        };
      }
      if (value.length > 96) {
        return {
          ok: false,
          error: "That's longer than the signature line allows. Could you check it?",
        };
      }
      if (!value.includes(" ")) {
        return {
          ok: false,
          error:
            "We'll need your **full** name to sign: first name and surname, exactly as you gave them above.",
        };
      }
      return { ok: true, value };
    },
  },
  {
    id: "consent_date",
    label: "Consent Date",
    prompt: "Today's Date ((Server Time))",
    help:
      "The date you're signing this consent.\n(( Send `today` and I'll fill it in for you, or type the date yourself. ))",
    kind: "text",
    placeholder: "DD/MMM/YYYY, or today",
    maxLength: 32,
    validate: (raw) => {
      const text = raw.trim().toLowerCase();
      if (text === "today" || text === "now" || text === "t") {
        return { ok: true, value: formatDate(today()) };
      }
      const parsed = parseDate(raw);
      if (!parsed) {
        return {
          ok: false,
          error:
            "That isn't a date we can put on file. (( Send `today`, or a date like `04/JUN/2026` — month first, `06/04/2026`, works too. ))",
        };
      }
      return { ok: true, value: formatDate(parsed) };
    },
  },
  {
    id: "felony",
    label: "Felony Charges (OOC)",
    prompt: "((In your background story, did your character face any felony charges?))",
    help: [
      "(( **Saying yes will not get your application denied.** Felons are actively encouraged to apply. A good number of the people we take on came to us precisely because they were rebuilding, and helping with expungement is part of the charity's work.",
      "",
      "We ask so we understand your character's background fully, and so nothing on the record request takes us by surprise. Do your best to explain the circumstances and what your character has done since.",
      "",
      "`No` is a perfectly fine answer if it doesn't apply. ))",
    ].join("\n"),
    kind: "paragraph",
    placeholder: "Answer here. `No` is a perfectly fine answer.",
    maxLength: 1500,
    validate: required("an answer to this one", 1500),
  },
  {
    id: "ooc_forum",
    label: "GTA:W Forums (OOC)",
    prompt: "(( What's your username on the GTA:W forums? ))",
    help: [
      "(( This is recorded on your personnel file so we can reach you outside of Discord, and so staff can match you up on the forums.",
      "",
      "Send your username exactly as it appears there. If you don't have a forum account, send `none`. ))",
    ].join("\n"),
    kind: "text",
    placeholder: "e.g. JohnDoe, or `none`",
    maxLength: 100,
    validate: optional(100),
  },
  {
    id: "ooc_discord",
    label: "Discord (OOC)",
    prompt: "(( What's your Discord username? ))",
    help: [
      "(( The handle you're messaging us from. We record it rather than reading it live, so a later name change doesn't lose track of who's who.",
      "",
      "Send `same` and we'll use the account you're applying from. ))",
    ].join("\n"),
    kind: "text",
    placeholder: "e.g. johndoe, or `same`",
    maxLength: 100,
    validate: optional(100),
  },
  {
    id: "ooc_timezone",
    label: "Timezone (OOC)",
    prompt: "(( What timezone are you in? ))",
    help: [
      "(( Only so we know roughly when you're about when we're arranging shifts and interviews. Nobody is expected to play at any particular hour.",
      "",
      "Something like `GMT`, `EST` or `UTC+2` is plenty. Send `skip` if you'd rather not say. ))",
    ].join("\n"),
    kind: "text",
    placeholder: "e.g. GMT, EST, UTC+2, or `skip`",
    maxLength: 60,
    validate: optional(60),
  },
];

/** The ordered questions asked on a given track. */
export function questionsForTrack(track: Track): Question[] {
  return QUESTIONS.filter(
    (question) => !question.tracks || question.tracks.includes(track),
  );
}

export function getQuestion(id: string): Question | undefined {
  return QUESTIONS.find((question) => question.id === id);
}

/** Resolves the help text for a question, honouring `helpFor`. */
export function helpTextFor(
  question: Question,
  ctx: ValidationContext,
): string | undefined {
  if (question.helpFor) return question.helpFor(ctx);
  return question.help;
}

/** Runs a question's validator, falling back to a generic required check. */
export function validateAnswer(
  question: Question,
  raw: string,
  ctx: ValidationContext,
): ValidationResult {
  if (question.validate) return question.validate(raw, ctx);
  return required("an answer", question.maxLength ?? 500)(raw);
}

/** The dropdown choices for a question, honouring `optionsFor`. */
export function optionsForQuestion(
  question: Question,
  ctx: ValidationContext,
): QuestionOption[] {
  if (question.optionsFor) return question.optionsFor(ctx);
  return question.options ?? [];
}
