import { parseDate } from "./dates.js";

/**
 * The LSPD's Criminal History Record Request, as the fields staff fill in.
 *
 * LSPD take these on their Community Portal now, as a web form rather than a
 * forum post, and there is no API to send one through. So staff fill it in by
 * hand, and everything here is laid out for that: the portal's own sections,
 * labels and order, with every value already in the shape the portal takes —
 * its date format, and one of its own options wherever it offers a list.
 *
 * This is the one place an application is mapped onto the form. The dashboard
 * and Discord only lay out what comes back, so the two can't disagree. LSPD
 * have been asked for an API; if one arrives, it should send this same list,
 * keyed by `key`, which is the portal's own name for each field.
 */

/** The form itself, on the LSPD Community Portal. */
export const LSPD_RECORD_REQUEST_URL =
  "https://lspd.gta.world/portal/records/criminal-history";

/**
 * How a field is filled in on the portal.
 *
 * Only `text` is typed or pasted. A `choice` is one of the portal's own
 * options, picked from its list or its buttons, so there is nothing to paste.
 * A `tick` is a box to tick, and `blank` is a field to leave alone.
 */
export type PortalInput = "text" | "choice" | "tick" | "blank";

export interface PortalField {
  /** The portal's own name for the field. */
  key: string;
  /** The heading the portal puts it under. */
  section: string;
  /** Word for word as the portal labels it. */
  label: string;
  input: PortalInput;
  /** What goes in, already in the portal's format. Empty when there's nothing to give. */
  value: string;
  /** Whether the portal refuses the form without it. */
  required: boolean;
  /** Anything to know before entering it. */
  note?: string;
  /** Set when the note is something to put right, not just something to know. */
  flagged?: boolean;
}

export interface RecordRequestInput {
  /** The application's stored answers. */
  answers: Map<string, string>;
  /** The charity, which is the company asking. */
  organisationName: string;
  /** The signed consent record: what the portal calls the signed authorisation. */
  consentUrl: string;
  /** The employee filing it, who is "Your name" and signs the declaration. */
  filedBy: string;
}

const WHO = "Who is asking";
const WHOSE = "Whose record";
const DECLARATION = "Declaration";
const DESK = "For Criminal Records Desk use only";

/**
 * Whether the charity has an authorisation contract with the division.
 *
 * Not yet. Until it has, it asks as a company without one, with each
 * applicant's signed consent, and the portal rejects a request without the
 * signed authorisation, so the consent link is required. Once the contract
 * comes through, set this and it asks as an authorised company, and the
 * consent link becomes optional on the dashboard and in Discord alike.
 */
export const AUTHORISED_COMPANY = false;

const REQUESTER_KIND = AUTHORISED_COMPANY ? "An authorised company" : "A company without an authorisation contract";

const TITLES = ["Mr", "Ms", "Mx"];
const GENDERS = ["Male", "Female", "Other"];
const RACES = ["Caucasian", "Black", "Asian", "Hispanic", "American Indian", "Other"];

/** Common words for one of the portal's options, typed instead of picked. */
const GENDER_WORDS: Record<string, string> = {
  m: "Male",
  man: "Male",
  f: "Female",
  woman: "Female",
};
const RACE_WORDS: Record<string, string> = {
  white: "Caucasian",
  "african american": "Black",
  latino: "Hispanic",
  latina: "Hispanic",
  latinx: "Hispanic",
  "native american": "American Indian",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Filled = Pick<PortalField, "value" | "note" | "flagged">;

/** What a field says when the application has nothing to put in it. */
function missing(required: boolean): Filled {
  return required
    ? {
        value: "",
        note: "Not on their application, and the portal won't take the form without it.",
        flagged: true,
      }
    : { value: "", note: "Not on their application. The portal lets this one be left blank." };
}

/** An answer typed straight across. */
function typed(answer: string, required: boolean): Filled {
  return answer ? { value: answer } : missing(required);
}

/**
 * Their title, as one of the portal's three.
 *
 * Ours offers more — Mrs, Miss, Dr and the rest — and the portal has only Mr,
 * Ms and Mx. Mrs and Miss are Ms there. Anything else has no match, and since
 * the portal lets Title be left blank, it is left blank rather than guessed.
 */
function title(answer: string): Filled {
  if (!answer) return missing(false);

  const bare = answer.replace(/\.$/, "").toLowerCase();
  const exact = TITLES.find((option) => option.toLowerCase() === bare);
  if (exact) return { value: exact };

  const only = "the portal only has Mr, Ms and Mx";
  if (bare === "mrs" || bare === "miss") {
    return { value: "Ms", note: `They gave "${answer}", and ${only}.` };
  }
  return { value: "", note: `They gave "${answer}", and ${only}. Leave it blank, which it allows.` };
}

/**
 * Their date of birth as the portal shows it once it is in: `4 Jun 1990`.
 *
 * The portal's box reads numbers day first, which is the opposite way round
 * from ours, so the month is written out: that is the one form nobody can get
 * backwards. The portal takes it as it is, and the note has the numbers for
 * anybody typing them.
 */
function dateOfBirth(answer: string): Filled {
  if (!answer) return missing(true);

  const parsed = parseDate(answer);
  if (!parsed) {
    return {
      value: answer,
      note: "Couldn't read this as a date. Check it against their application before entering it.",
      flagged: true,
    };
  }

  const dd = String(parsed.day).padStart(2, "0");
  const mm = String(parsed.month).padStart(2, "0");
  return {
    value: `${parsed.day} ${MONTHS[parsed.month - 1]} ${parsed.year}`,
    note: `As numbers it's day first: ${dd}/${mm}/${parsed.year}.`,
  };
}

/**
 * One of the portal's options, for an answer that may have been typed.
 *
 * The applicant picks from the same list the portal has, but may type their
 * own answer instead. A match, or a common word for one, goes straight
 * across. Anything else is Other, which the portal offers for it, and the
 * note says what they actually wrote.
 */
function option(answer: string, options: string[], words: Record<string, string>): Filled {
  if (!answer) return missing(false);

  const bare = answer.replace(/\.$/, "").toLowerCase();
  const exact = options.find((choice) => choice.toLowerCase() === bare);
  if (exact) return { value: exact };

  const word = words[bare];
  if (word) return { value: word, note: `They gave "${answer}".` };

  return { value: "Other", note: `They gave "${answer}", which the portal has no option for.` };
}

/**
 * The signed consent record, which is what the portal means by the signed
 * authorisation. An authorised company needn't give one, so none is fine. The
 * portal refuses Imgur links anywhere on the site, so one of those is flagged
 * here rather than found out on submitting.
 */
function authorisation(url: string): Filled {
  if (!url) {
    return AUTHORISED_COMPANY
      ? { value: "", note: "Leave it blank: an authorised company doesn't need one." }
      : { value: "", note: "Not given, and the portal rejects the request without it.", flagged: true };
  }

  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    // Not a link at all; generateBackgroundCheck refuses those before here.
  }

  if (/(^|\.)imgur\.com$/i.test(host)) {
    return {
      value: url,
      note: AUTHORISED_COMPANY
        ? "The portal doesn't accept Imgur links, so this will be refused. Leave it blank, which an authorised company may, or press Consent Record on the review post to host it properly."
        : "The portal doesn't accept Imgur links, so this will be refused. Press Consent Record on the review post to host it properly, or use another link.",
      flagged: true,
    };
  }
  return {
    value: url,
    note: AUTHORISED_COMPANY
      ? "Their signed consent record. Not needed as an authorised company, but it does no harm."
      : "Their signed consent record. Without it the portal rejects the request.",
  };
}

/**
 * Every field of the portal's request, in its order, filled from the
 * application.
 *
 * "Before you start" is left out, as it has nothing to fill in. The records
 * desk's own section is kept, so the list ends where the form does and says to
 * leave it alone.
 */
export function buildRecordRequest(input: RecordRequestInput): PortalField[] {
  const get = (key: string): string => input.answers.get(key)?.trim() ?? "";
  const filedBy = input.filedBy.trim();

  return [
    {
      key: "requester_kind",
      section: WHO,
      label: "You are asking as",
      input: "choice",
      required: true,
      value: REQUESTER_KIND,
      note: AUTHORISED_COMPANY
        ? "The charity has an authorisation contract with the division."
        : "The charity asks with the applicant's signed consent, linked below. It has no authorisation contract with the division yet.",
    },
    {
      key: "company_or_firm_name",
      section: WHO,
      label: "Company or firm",
      input: "text",
      required: false,
      value: input.organisationName.trim(),
    },
    {
      key: "consent_proof",
      section: WHO,
      label: "Link to the signed authorisation",
      input: "text",
      required: !AUTHORISED_COMPANY,
      ...authorisation(input.consentUrl.trim()),
    },
    {
      key: "requester_name",
      section: WHO,
      label: "Your name",
      input: "text",
      required: true,
      ...typed(filedBy, true),
      ...(filedBy ? { note: "Yours, as the employee filing it." } : {}),
    },
    { key: "title", section: WHOSE, label: "Title", input: "choice", required: false, ...title(get("title")) },
    { key: "forename", section: WHOSE, label: "Forename", input: "text", required: false, ...typed(get("first_name"), false) },
    { key: "surname", section: WHOSE, label: "Surname", input: "text", required: true, ...typed(get("surname"), true) },
    { key: "date_of_birth", section: WHOSE, label: "Date of birth", input: "text", required: true, ...dateOfBirth(get("dob")) },
    { key: "address", section: WHOSE, label: "Address", input: "text", required: false, ...typed(get("address"), false) },
    { key: "city", section: WHOSE, label: "City", input: "text", required: false, ...typed(get("city"), false) },
    { key: "state", section: WHOSE, label: "State", input: "text", required: false, ...typed(get("state"), false) },
    { key: "phone_number", section: WHOSE, label: "Phone number", input: "text", required: false, ...typed(get("phone"), false) },
    { key: "gender", section: WHOSE, label: "Gender", input: "choice", required: false, ...option(get("gender"), GENDERS, GENDER_WORDS) },
    { key: "race", section: WHOSE, label: "Race", input: "choice", required: false, ...option(get("race"), RACES, RACE_WORDS) },
    {
      key: "declaration",
      section: DECLARATION,
      label:
        "The information I have given is true, and I understand the record is provided without reasons or details for anything it holds.",
      input: "tick",
      required: true,
      value: "Tick the box",
    },
    {
      key: "signature",
      section: DECLARATION,
      label: "Signature",
      input: "text",
      required: true,
      ...typed(filedBy, true),
      ...(filedBy
        ? { note: "Yours again, as the person filing. The applicant's own signature is on the consent record." }
        : {}),
    },
    {
      key: "record_overview",
      section: DESK,
      label: "Record overview",
      input: "blank",
      required: false,
      value: "",
      note: "Leave blank. The records desk fills this in.",
    },
  ];
}

/**
 * The fields grouped under the portal's headings, in order, for anything
 * laying them out section by section.
 */
export function recordRequestSections(
  fields: PortalField[],
): { title: string; fields: PortalField[] }[] {
  const sections: { title: string; fields: PortalField[] }[] = [];
  for (const field of fields) {
    const last = sections[sections.length - 1];
    if (last && last.title === field.section) last.fields.push(field);
    else sections.push({ title: field.section, fields: [field] });
  }
  return sections;
}

/** True when the URL is a plain http(s) link, which is all the portal takes. */
export function isValidConsentUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
