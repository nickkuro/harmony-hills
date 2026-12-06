import { sniffImage } from "./public/images.js";

/**
 * What an uploaded document really is, read from its own bytes.
 *
 * For files kept as records, like a finished background check: a PDF, or a
 * screenshot of one. As with the website's photos, neither the file's name nor
 * the type the browser claims is believed, only the signature at its start.
 * Anything else, a Word file or an SVG that could carry script, is refused.
 */

export type DocumentType = "application/pdf" | "image/png" | "image/jpeg" | "image/webp" | "image/gif";

export const DOCUMENT_LABEL: Record<DocumentType, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
  "image/gif": "GIF",
};

export const DOCUMENT_EXTENSION: Record<DocumentType, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** What an upload form's file picker should offer. */
export const DOCUMENT_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.gif,application/pdf,image/png,image/jpeg,image/webp,image/gif";

export function sniffDocument(bytes: Buffer): DocumentType | null {
  if (bytes.length >= 5 && bytes.toString("ascii", 0, 5) === "%PDF-") return "application/pdf";
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.toString("ascii", 0, 6))) return "image/gif";
  return sniffImage(bytes)?.mime ?? null;
}
