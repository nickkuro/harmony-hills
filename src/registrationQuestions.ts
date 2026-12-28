import type { QuestionFields, QuestionKind, RegistrationQuestion } from "./db/registrationFormStore.js";
import type { Judging } from "./db/registrationStore.js";
import { sniffImage } from "./public/images.js";
import { fail, ok, type OpResult } from "./ops/types.js";

/**
 * The questions a registration's form can ask, checked: what staff build on
 * the dashboard, and what an entrant sends in on the website.
 *
 * Pure apart from reading an uploaded file's bytes, so both sides share one
 * idea of what a valid question and a valid answer are.
 */

export const KIND_META: Record<QuestionKind, { label: string; hint: string }> = {
  text: { label: "Short text", hint: "A line: a name suggestion, a team name" },
  long: { label: "Long text", hint: "A few sentences: why, or anything else" },
  choice: { label: "Pick one", hint: "One from a list, like a T-shirt size" },
  multi: { label: "Pick several", hint: "Any from a list" },
  number: { label: "Number", hint: "A whole number, like a team size" },
  yesno: { label: "Yes or no", hint: "Like \"Bringing a vehicle?\"" },
  image: { label: "Image", hint: "A picture they upload, for a photo or design contest" },
};

export const LABEL_MAX = 120;
export const HELP_MAX = 300;
export const OPTION_MAX = 80;
export const OPTIONS_MAX = 30;
/** Characters, by default and at most, for the text kinds. */
const TEXT_DEFAULT = { text: 200, long: 1000 } as const;
const TEXT_CEILING = { text: 1000, long: 4000 } as const;
/** The biggest picture an entrant can send. */
export const ENTRY_IMAGE_BYTES = 5 * 1024 * 1024;

/** Where a question's answer is sent from, in the website's form. */
export const fieldName = (question: { id: number }) => `q${question.id}`;

// --- Templates -----------------------------------------------------------------------

export type TemplateKey = "signup" | "naming" | "photo" | "fundraiser" | "blank";

export interface Template {
  label: string;
  blurb: string;
  fee: number;
  maxEntries: number;
  judging: Judging;
  /** Dollars a vote, for a public vote that raises money. */
  voteFee?: number;
  approveEntries?: boolean;
  announce?: boolean;
  questions: QuestionFields[];
}

const q = (kind: QuestionKind, label: string, extra: Partial<QuestionFields> = {}): QuestionFields => ({
  kind,
  label,
  help: null,
  required: false,
  options: [],
  public: false,
  max: kind === "text" || kind === "long" ? TEXT_DEFAULT[kind] : null,
  ...extra,
});

/** Starting points for a new registration. They only fill in the form; everything stays editable. */
export const TEMPLATES: Record<TemplateKey, Template> = {
  signup: {
    label: "Sign-up",
    blurb: "A race or an event to take part in: an entry fee, a phone number and a note",
    fee: 1000,
    maxEntries: 1,
    judging: "none",
    questions: [q("text", "Phone number", { max: 30 }), q("long", "Anything else", { max: 500 })],
  },
  naming: {
    label: "Naming contest",
    blurb: "Free, up to three suggestions each, and the public votes for a winner",
    fee: 0,
    maxEntries: 3,
    judging: "vote",
    announce: true,
    questions: [
      q("text", "Your suggestion", { required: true, public: true, max: 60 }),
      q("long", "Why this name?", { public: true, max: 500 }),
    ],
  },
  photo: {
    label: "Photo contest",
    blurb: "Free, one picture each, and staff pick the winners",
    fee: 0,
    maxEntries: 1,
    judging: "staff",
    questions: [q("image", "Your photo", { required: true, public: true }), q("text", "Its title", { public: true, max: 80 })],
  },
  fundraiser: {
    label: "Fundraiser vote",
    blurb: "Free to enter; each vote is a $100 donation, as many as people like; entries checked first",
    fee: 0,
    maxEntries: 1,
    judging: "vote",
    voteFee: 100,
    approveEntries: true,
    announce: true,
    questions: [q("text", "Your entry", { required: true, public: true, max: 80 }), q("image", "A picture", { public: true })],
  },
    blank: {
    label: "Blank",
    blurb: "Nothing filled in: build it yourself",
    fee: 0,
    maxEntries: 1,
    judging: "none",
    questions: [],
  },
};

export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as TemplateKey[];

// --- Building a question -------------------------------------------------------------------

/** The dashboard's question form, checked. */
export function parseQuestion(raw: {
  kind: string;
  label: string;
  help: string;
  required: boolean;
  options: string;
  public: boolean;
  max: string;
}): OpResult<QuestionFields> {
  const kind = raw.kind as QuestionKind;
  if (!(kind in KIND_META)) return fail("Pick what kind of question it is.");

  const label = raw.label.trim().replace(/\s+/g, " ");
  if (!label) return fail("Give the question its wording, like \"Your suggestion\".");
  if (label.length > LABEL_MAX) return fail(`Keep the question under ${LABEL_MAX} characters.`);

  const help = raw.help.trim();
  if (help.length > HELP_MAX) return fail(`Keep the help under ${HELP_MAX} characters.`);

  let options: string[] = [];
  if (kind === "choice" || kind === "multi") {
    options = raw.options
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/\s+/g, " "))
      .filter(Boolean);
    if (options.length < 2) return fail("A list needs at least two choices, one per line.");
    if (options.length > OPTIONS_MAX) return fail(`Keep it to ${OPTIONS_MAX} choices or fewer.`);
    if (options.some((option) => option.length > OPTION_MAX)) return fail(`Keep each choice under ${OPTION_MAX} characters.`);
    const seen = new Set(options.map((option) => option.toLowerCase()));
    if (seen.size !== options.length) return fail("Two of the choices are the same.");
  }

  let max: number | null = null;
  const typedMax = raw.max.trim();
  if (kind === "text" || kind === "long") {
    max = TEXT_DEFAULT[kind];
    if (typedMax) {
      const n = Number(typedMax);
      if (!Number.isInteger(n) || n < 1 || n > TEXT_CEILING[kind]) {
        return fail(`The most characters should be a whole number from 1 to ${TEXT_CEILING[kind]}.`);
      }
      max = n;
    }
  } else if (kind === "number" && typedMax) {
    const n = Number(typedMax);
    if (!Number.isInteger(n) || n < 0 || n > 1_000_000_000) return fail("The highest number should be a whole number.");
    max = n;
  }

  return ok({ kind, label, help: help || null, required: raw.required, options, public: raw.public, max });
}

// --- Answering ------------------------------------------------------------------------------

type FormValue = string | File;
type FormBody = Record<string, FormValue | FormValue[] | undefined>;

export interface ReadAnswers {
  /** Text answers by question; null clears one. */
  answers: Map<number, string | null>;
  /** New pictures by question. */
  images: Map<number, { contentType: string; data: Buffer }>;
}

const all = (body: FormBody, name: string): FormValue[] => {
  const value = body[name];
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
};
const text = (body: FormBody, name: string): string => {
  const last = all(body, name).filter((v): v is string => typeof v === "string").at(-1);
  return last === undefined ? "" : last.replace(/\r\n/g, "\n").trim();
};

/**
 * What an entrant sent, checked against the form's questions: what's
 * required is there, text fits, a number is a number, a choice is one of the
 * choices, and a picture really is one and isn't too big. `hasImage` says
 * which image questions this entry already has a picture for, so editing an
 * entry needn't send its picture again.
 */
export async function readAnswers(
  questions: readonly RegistrationQuestion[],
  body: FormBody,
  hasImage: ReadonlySet<number> = new Set(),
): Promise<OpResult<ReadAnswers>> {
  const answers = new Map<number, string | null>();
  const images = new Map<number, { contentType: string; data: Buffer }>();

  for (const question of questions) {
    const name = fieldName(question);
    const missing = (): OpResult<ReadAnswers> => fail(`"${question.label}" needs an answer.`);

    switch (question.kind) {
      case "text":
      case "long": {
        const value = question.kind === "text" ? text(body, name).replace(/\s+/g, " ") : text(body, name);
        if (!value && question.required) return missing();
        const max = question.max ?? TEXT_DEFAULT[question.kind];
        if (value.length > max) return fail(`Keep "${question.label}" under ${max} characters.`);
        answers.set(question.id, value || null);
        break;
      }
      case "number": {
        const value = text(body, name).replace(/[, ]/g, "");
        if (!value) {
          if (question.required) return missing();
          answers.set(question.id, null);
          break;
        }
        const n = Number(value);
        if (!/^-?\d+$/.test(value) || !Number.isSafeInteger(n)) return fail(`"${question.label}" should be a whole number.`);
        if (n < 0) return fail(`"${question.label}" can't be below 0.`);
        if (question.max !== null && n > question.max) return fail(`"${question.label}" can be ${question.max} at most.`);
        answers.set(question.id, String(n));
        break;
      }
      case "yesno": {
        const value = text(body, name);
        if (value !== "yes" && value !== "no") {
          if (question.required) return missing();
          answers.set(question.id, null);
          break;
        }
        answers.set(question.id, value);
        break;
      }
      case "choice": {
        const value = text(body, name);
        if (!value) {
          if (question.required) return missing();
          answers.set(question.id, null);
          break;
        }
        if (!question.options.includes(value)) return fail(`Pick one of the choices for "${question.label}".`);
        answers.set(question.id, value);
        break;
      }
      case "multi": {
        const picked = [...new Set(all(body, name).filter((v): v is string => typeof v === "string").map((v) => v.trim()))].filter(Boolean);
        if (picked.some((value) => !question.options.includes(value))) {
          return fail(`Pick from the choices for "${question.label}".`);
        }
        if (picked.length === 0) {
          if (question.required) return missing();
          answers.set(question.id, null);
          break;
        }
        // Kept in the list's own order, whatever order the browser sent them in.
        answers.set(question.id, JSON.stringify(question.options.filter((option) => picked.includes(option))));
        break;
      }
      case "image": {
        const file = all(body, name).find((v): v is File => typeof v !== "string" && v.size > 0);
        if (!file) {
          if (question.required && !hasImage.has(question.id)) return missing();
          break;
        }
        if (file.size > ENTRY_IMAGE_BYTES) {
          return fail(`The picture for "${question.label}" is too big: keep it under ${ENTRY_IMAGE_BYTES / 1024 / 1024} MB.`);
        }
        const data = Buffer.from(await file.arrayBuffer());
        const info = sniffImage(data);
        if (!info) return fail(`The file for "${question.label}" isn't a picture we can take: send a PNG, JPEG or WebP.`);
        images.set(question.id, { contentType: info.mime, data });
        break;
      }
    }
  }
  return ok({ answers, images });
}

/** An answer as words, for lists, tables and plain text. */
export function answerText(question: Pick<RegistrationQuestion, "kind">, value: string | undefined | null): string {
  if (value === undefined || value === null || value === "") return "";
  if (question.kind === "yesno") return value === "yes" ? "Yes" : "No";
  if (question.kind === "multi") {
    try {
      const list: unknown = JSON.parse(value);
      return Array.isArray(list) ? list.join(", ") : value;
    } catch {
      return value;
    }
  }
  return value;
}

/** The picked choices of a pick-several answer, for ticking them again. */
export function pickedOf(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const list: unknown = JSON.parse(value);
    return Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}
