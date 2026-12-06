import { formatMoment } from "./dates.js";
import { Resvg } from "@resvg/resvg-js";
import type { Track } from "./types.js";
import { trackEngagement } from "./tracks.js";

/**
 * Renders the signed background-consent statement as a PNG, styled after the
 * form applicants used to fill in. This is the artefact the LSPD criminal
 * history request's "Link to the signed authorisation" is meant to point at.
 */

export interface ConsentImageInput {
  organisationName: string;
  track: Track;
  /** The full legal name the applicant typed as their signature. */
  signature: string;
  /** The date they gave, already normalised to DD/MMM/YYYY. */
  signedDate: string;
  applicationSequence: number;
  applicantTag: string;
  applicantId: string;
  recordedAt: Date;
}

const WIDTH = 780;
const MARGIN = 24;
const CARD_PADDING = 28;
/** Small enough that a long Discord handle still fits the provenance line. */
const FOOTER_FONT_SIZE = 11;
const FONT_STACK =
  "Roboto, Segoe UI, Helvetica Neue, DejaVu Sans, Arial, Helvetica, sans-serif";

const COLOURS = {
  headerBg: "#E9C98F",
  headerText: "#202124",
  cardBg: "#FFFFFF",
  cardBorder: "#DADCE0",
  label: "#202124",
  body: "#1F3D7A",
  asterisk: "#D93025",
  answer: "#202124",
  rule: "#BDC1C6",
  footer: "#5F6368",
  pageBg: "#F8F9FA",
};

/** XML-escapes text before it goes anywhere near the SVG source. */
function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Advance widths for DejaVu Sans, as a fraction of the font size.
 *
 * SVG has no automatic wrapping, so lines are broken up here and the estimate
 * has to be close or text runs past the edge of the card. These are DejaVu's
 * real metrics because that is the font the container renders with — an earlier
 * rough guess was ~12% narrow, which looked fine against the narrower font a
 * Windows dev box picks and overflowed badly in production.
 */
const GLYPH_WIDTHS: Record<string, number> = {
  " ": 0.318, "!": 0.401, '"': 0.46, "#": 0.838, $: 0.636, "%": 0.95,
  "&": 0.78, "'": 0.275, "(": 0.39, ")": 0.39, "*": 0.5, "+": 0.838,
  ",": 0.318, "-": 0.361, ".": 0.318, "/": 0.337, ":": 0.337, ";": 0.337,
  "<": 0.838, "=": 0.838, ">": 0.838, "?": 0.531, "@": 1.0, "[": 0.39,
  "\\": 0.337, "]": 0.39, "^": 0.838, _: 0.5, "`": 0.5, "{": 0.636,
  "|": 0.337, "}": 0.636, "’": 0.275, "—": 1.0, "–": 0.636,
  "·": 0.318, "…": 1.0, "“": 0.46, "”": 0.46, "‘": 0.275,
  A: 0.684, B: 0.686, C: 0.698, D: 0.77, E: 0.632, F: 0.575, G: 0.775,
  H: 0.752, I: 0.295, J: 0.295, K: 0.656, L: 0.557, M: 0.863, N: 0.748,
  O: 0.787, P: 0.603, Q: 0.787, R: 0.695, S: 0.635, T: 0.611, U: 0.732,
  V: 0.684, W: 0.989, X: 0.685, Y: 0.611, Z: 0.685,
  a: 0.613, b: 0.635, c: 0.55, d: 0.635, e: 0.615, f: 0.352, g: 0.635,
  h: 0.634, i: 0.278, j: 0.278, k: 0.579, l: 0.278, m: 0.974, n: 0.634,
  o: 0.612, p: 0.635, q: 0.635, r: 0.411, s: 0.521, t: 0.392, u: 0.634,
  v: 0.592, w: 0.818, x: 0.592, y: 0.592, z: 0.525,
};

/** Widest common glyph, used for anything not in the table. */
const FALLBACK_WIDTH = 1.0;

/**
 * Safety margin. Fonts differ slightly between hosts and hinting nudges widths
 * around, so lines are broken a little early rather than a little late —
 * under-filling a line is invisible, overflowing the card is not.
 */
const WIDTH_SAFETY = 1.05;

function charWidth(char: string, fontSize: number): number {
  const ratio = GLYPH_WIDTHS[char] ?? FALLBACK_WIDTH;
  return fontSize * ratio * WIDTH_SAFETY;
}

/** Exported so the layout tests can check the estimate never runs short. */
export function textWidth(text: string, fontSize: number): number {
  let total = 0;
  for (const char of text) total += charWidth(char, fontSize);
  return total;
}

/** Hard-splits a single word too long to fit on a line of its own. */
function breakLongWord(
  word: string,
  maxWidth: number,
  fontSize: number,
): string[] {
  const pieces: string[] = [];
  let current = "";

  for (const char of word) {
    const candidate = current + char;
    if (textWidth(candidate, fontSize) > maxWidth && current) {
      pieces.push(current);
      current = char;
    } else {
      current = candidate;
    }
  }

  if (current) pieces.push(current);
  return pieces;
}

function wrapText(text: string, maxWidth: number, fontSize: number): string[] {
  const lines: string[] = [];
  let current = "";

  const push = (): void => {
    if (current) lines.push(current);
    current = "";
  };

  for (const word of text.split(/\s+/).filter(Boolean)) {
    // A word that can't fit alone would otherwise run off the card.
    if (textWidth(word, fontSize) > maxWidth) {
      push();
      const pieces = breakLongWord(word, maxWidth, fontSize);
      lines.push(...pieces.slice(0, -1));
      current = pieces[pieces.length - 1] ?? "";
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (textWidth(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      push();
      current = word;
    }
  }

  push();
  return lines;
}

/** Shortens text with an ellipsis until it fits the given width. */
function truncateToWidth(
  text: string,
  maxWidth: number,
  fontSize: number,
): string {
  if (textWidth(text, fontSize) <= maxWidth) return text;

  let result = text;
  while (result.length > 1 && textWidth(`${result}…`, fontSize) > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

/** The consent wording, matching what the applicant was shown in-thread. */
export function consentStatement(
  organisationName: string,
  track: Track,
): string {
  const employment =
    trackEngagement(track);
  return `" I hereby grant permission to ${organisationName} to conduct a criminal record research and background check on me as a condition of ${employment}. I understand that this research will be conducted in compliance with all applicable laws and regulations. I consent to the release of this information by law enforcement agencies, educational institutions, previous employers, and other relevant parties, as required, to ${organisationName} or its authorized agents conducting the background check."`;
}

/**
 * A form field label followed by its required-field asterisk. Both live in one
 * text element so the renderer lays the asterisk out naturally after the label.
 */
function fieldLabel(x: number, y: number, label: string): string {
  return (
    `<text x="${x}" y="${y}" font-family="${FONT_STACK}" font-size="16" fill="${COLOURS.label}">` +
    `${esc(label)}<tspan dx="6" fill="${COLOURS.asterisk}">*</tspan>` +
    `</text>`
  );
}

export function buildConsentSvg(input: ConsentImageInput): string {
  const cardWidth = WIDTH - MARGIN * 2;
  const textWidthAvailable = cardWidth - CARD_PADDING * 2;

  const statement = consentStatement(input.organisationName, input.track);
  const statementLines = wrapText(statement, textWidthAvailable, 15);

  const parts: string[] = [];
  let y = 0;

  // --- Header bar ----------------------------------------------------------
  const headerHeight = 52;
  parts.push(
    `<rect x="${MARGIN}" y="${MARGIN}" width="${cardWidth}" height="${headerHeight}" rx="8" fill="${COLOURS.headerBg}"/>`,
    // Square off the bottom corners so the header sits flush against the card.
    `<rect x="${MARGIN}" y="${MARGIN + headerHeight - 8}" width="${cardWidth}" height="8" fill="${COLOURS.headerBg}"/>`,
    `<text x="${MARGIN + CARD_PADDING}" y="${MARGIN + 33}" font-family="${FONT_STACK}" font-size="17" fill="${COLOURS.headerText}">Background Consent</text>`,
  );
  y = MARGIN + headerHeight;

  // --- Card body -----------------------------------------------------------
  const cardTop = y;
  const bodyParts: string[] = [];
  let cursor = cardTop + CARD_PADDING + 6;
  const left = MARGIN + CARD_PADDING;

  // Question label with its required asterisk. The asterisk is a tspan in the
  // same text element so the renderer places it after the label itself —
  // positioning it by a measured x offset put it on top of the last letter.
  bodyParts.push(
    fieldLabel(left, cursor + 12, "Background Consent Signature"),
  );
  cursor += 42;

  // Consent statement.
  for (const line of statementLines) {
    bodyParts.push(
      `<text x="${left}" y="${cursor}" font-family="${FONT_STACK}" font-size="15" fill="${COLOURS.body}">${esc(line)}</text>`,
    );
    cursor += 23;
  }
  cursor += 14;

  // Instruction line, with FULL emphasised as it is on the form.
  const before = "If you agree with the statement above, please enter your ";
  const emphasis = "FULL";
  const after = " legal name below.";
  bodyParts.push(
    `<text x="${left}" y="${cursor}" font-family="${FONT_STACK}" font-size="15" fill="${COLOURS.body}">` +
      `${esc(before)}<tspan font-weight="700">${esc(emphasis)}</tspan>${esc(after)}` +
      `</text>`,
  );
  cursor += 34;

  // Signature, on a dotted rule like a filled-in form field.
  bodyParts.push(
    `<text x="${left}" y="${cursor}" font-family="${FONT_STACK}" font-size="15" fill="${COLOURS.answer}">${esc(truncateToWidth(input.signature, textWidthAvailable, 15))}</text>`,
  );
  cursor += 9;
  bodyParts.push(
    `<line x1="${left}" y1="${cursor}" x2="${left + 380}" y2="${cursor}" stroke="${COLOURS.rule}" stroke-width="1" stroke-dasharray="1 3"/>`,
  );
  cursor += 34;

  // Date field, mirroring the form's follow-up question.
  bodyParts.push(fieldLabel(left, cursor, "Today's Date ((Server Time))"));
  cursor += 28;
  bodyParts.push(
    `<text x="${left}" y="${cursor}" font-family="${FONT_STACK}" font-size="15" fill="${COLOURS.answer}">${esc(truncateToWidth(input.signedDate, textWidthAvailable, 15))}</text>`,
  );
  cursor += 9;
  bodyParts.push(
    `<line x1="${left}" y1="${cursor}" x2="${left + 220}" y2="${cursor}" stroke="${COLOURS.rule}" stroke-width="1" stroke-dasharray="1 3"/>`,
  );
  cursor += CARD_PADDING;

  const cardHeight = cursor - cardTop;
  parts.push(
    `<rect x="${MARGIN}" y="${cardTop}" width="${cardWidth}" height="${cardHeight}" fill="${COLOURS.cardBg}" stroke="${COLOURS.cardBorder}" stroke-width="1"/>`,
    ...bodyParts,
  );
  y = cardTop + cardHeight;

  // --- Provenance footer ---------------------------------------------------
  // Outside the card, so the form replica stays clean while the image still
  // carries enough to tie it back to a specific applicant and submission.
  const recorded = formatMoment(input.recordedAt.getTime());
  const footer = `Application #${input.applicationSequence} · signed by ${input.applicantTag} (${input.applicantId}) · recorded ${recorded} UTC`;
  y += 22;
  parts.push(
    `<text x="${MARGIN}" y="${y}" font-family="${FONT_STACK}" font-size="${FOOTER_FONT_SIZE}" fill="${COLOURS.footer}">${esc(truncateToWidth(footer, cardWidth, FOOTER_FONT_SIZE))}</text>`,
  );

  const height = y + MARGIN;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">`,
    `<rect width="${WIDTH}" height="${height}" fill="${COLOURS.pageBg}"/>`,
    ...parts,
    "</svg>",
  ].join("");
}

/** Renders the consent record to a PNG buffer at 2x for a crisp image. */
export function renderConsentPng(input: ConsentImageInput): Buffer {
  const resvg = new Resvg(buildConsentSvg(input), {
    fitTo: { mode: "zoom", value: 2 },
    font: { loadSystemFonts: true, defaultFontFamily: "DejaVu Sans" },
    background: COLOURS.pageBg,
  });
  return Buffer.from(resvg.render().asPng());
}

/** Filename used for the attachment. */
export function consentFileName(sequence: number): string {
  return `consent-application-${sequence}.png`;
}
