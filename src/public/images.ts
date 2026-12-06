/**
 * What an uploaded file really is, read from its own bytes.
 *
 * A file's name and the type the browser claims for it are both whatever the
 * uploader's machine says, so neither is believed. Only PNG, JPEG and WebP are
 * let in — the three formats a photo arrives in — and each is recognised by
 * the signature at its start. SVG is deliberately not among them: it is a
 * document that can carry script, and a photo never needs to be one.
 *
 * The dimensions come out of the same header, so the page can reserve an
 * image's space before it loads and nothing jumps as it arrives.
 */

export interface ImageInfo {
  mime: "image/png" | "image/jpeg" | "image/webp";
  width: number | null;
  height: number | null;
}

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function sniffImage(bytes: Buffer): ImageInfo | null {
  if (bytes.length < 16) return null;

  // PNG: an 8-byte signature, then the IHDR chunk with width and height.
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return {
      mime: "image/png",
      width: bytes.length >= 24 ? bytes.readUInt32BE(16) : null,
      height: bytes.length >= 24 ? bytes.readUInt32BE(20) : null,
    };
  }

  // JPEG: FF D8, then segments until a start-of-frame says how big it is.
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) {
        at += 1;
        continue;
      }
      const marker = bytes[at + 1]!;
      // SOF0–SOF15, less the three markers in that range that aren't frames.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { mime: "image/jpeg", height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        at += 2;
        continue;
      }
      at += 2 + bytes.readUInt16BE(at + 2);
    }
    return { mime: "image/jpeg", width: null, height: null };
  }

  // WebP: a RIFF container of type WEBP, in one of three flavours.
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" && bytes.length >= 30) {
    const chunk = bytes.toString("ascii", 12, 16);
    if (chunk === "VP8 ") {
      return {
        mime: "image/webp",
        width: bytes.readUInt16LE(26) & 0x3fff,
        height: bytes.readUInt16LE(28) & 0x3fff,
      };
    }
    if (chunk === "VP8L") {
      const b0 = bytes[21]!, b1 = bytes[22]!, b2 = bytes[23]!, b3 = bytes[24]!;
      return {
        mime: "image/webp",
        width: 1 + (((b1 & 0x3f) << 8) | b0),
        height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      };
    }
    if (chunk === "VP8X") {
      return {
        mime: "image/webp",
        width: 1 + bytes.readUIntLE(24, 3),
        height: 1 + bytes.readUIntLE(27, 3),
      };
    }
    return { mime: "image/webp", width: null, height: null };
  }

  return null;
}
