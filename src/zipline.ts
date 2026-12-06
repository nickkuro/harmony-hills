import { env } from "./config.js";

/**
 * Uploads the consent record to a self-hosted Zipline instance.
 *
 * Discord's own attachment URLs are signed and expire, so they can't be pasted
 * into a forum post that needs to stay readable. Zipline gives a permanent URL
 * on infrastructure you control, which is what the record request links to.
 *
 * Entirely optional: with no ZIPLINE_URL/ZIPLINE_TOKEN configured, uploads are
 * skipped and the image is still attached to the review post as before.
 */

const UPLOAD_TIMEOUT_MS = 20_000;

export function isZiplineConfigured(): boolean {
  return env.zipline !== null;
}

/**
 * Returns the permanent URL, or null if uploading is not configured or failed.
 * Never throws — a failed upload must not stop an application reaching staff.
 */
export async function uploadConsentRecord(
  png: Buffer,
  fileName: string,
): Promise<string | null> {
  // Zipline compresses images to JPEG by default. This is a document of sharp
  // dark text on white, which is precisely what JPEG handles worst — ringing
  // around every letter. Keep it lossless.
  const uploaded = await uploadToZipline(png, fileName, "image/png", "png");
  return uploaded?.url ?? null;
}

export interface ZiplineFile {
  url: string;
  /** Zipline's own id for the file, where it says, for deleting it later. */
  id: string | null;
}

/**
 * Uploads any file and returns where it lives, or null if Zipline isn't set
 * up or the upload failed. Never throws.
 *
 * `keepAs` is the format Zipline should keep an image in, so it doesn't turn
 * a photo that is already the right size and format into something else.
 */
export async function uploadToZipline(
  bytes: Buffer,
  fileName: string,
  mime: string,
  keepAs: "png" | "jpg" | "webp",
): Promise<ZiplineFile | null> {
  const config = env.zipline;
  if (!config) return null;

  const endpoint = `${config.baseUrl}/api/upload`;

  try {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)], { type: mime }), fileName);

    const headers: Record<string, string> = {
      authorization: config.token,
      // Preserves the descriptive filename when the file is downloaded. The URL
      // slug stays randomised — this only affects the download dialog.
      "x-zipline-original-name": "true",
      "x-zipline-image-compression-type": keepAs,
    };

    // Zipline expects a folder ID here, not a folder name.
    if (config.folder) headers["x-zipline-folder"] = config.folder;

    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: form,
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(
        `[zipline] upload failed: HTTP ${response.status} ${response.statusText} ${detail.slice(0, 300)}`,
      );
      return null;
    }

    const payload: unknown = await response.json();
    const url = extractUrl(payload);

    if (!url) {
      console.error(
        "[zipline] upload succeeded but no URL was found in the response:",
        JSON.stringify(payload).slice(0, 300),
      );
      return null;
    }

    // Older deployments can return a path rather than an absolute URL.
    return {
      url: url.startsWith("http") ? url : new URL(url, config.baseUrl).toString(),
      id: extractId(payload),
    };
  } catch (error) {
    console.error("[zipline] upload failed", error);
    return null;
  }
}

/**
 * Removes a file from Zipline, as far as it will let us. Best effort: a file
 * left behind on the CDN costs some space, not a broken page, so a failure is
 * logged and nothing more.
 */
export async function deleteFromZipline(id: string): Promise<boolean> {
  const config = env.zipline;
  if (!config) return false;
  try {
    const response = await fetch(`${config.baseUrl}/api/user/files/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { authorization: config.token },
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
    if (!response.ok) console.error(`[zipline] delete failed: HTTP ${response.status}`);
    return response.ok;
  } catch (error) {
    console.error("[zipline] delete failed", error);
    return false;
  }
}

/**
 * The address of the file itself, for showing it on a page.
 *
 * Zipline hands back its viewer — `https://cdn.example.com/u/abc.png`, a page
 * about the file — which an `<img>` can't show. The file itself is at
 * `/raw/` in the same place. Anything not shaped like a viewer address is
 * returned as it is.
 */
export function rawZiplineUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.pathname = parsed.pathname.replace(/\/u\//, "/raw/");
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Zipline v4 names each uploaded file's id; v3 doesn't. */
function extractId(payload: unknown): string | null {
  const files = (payload as { files?: unknown }).files;
  if (!Array.isArray(files) || files.length === 0) return null;
  const first: unknown = files[0];
  if (typeof first === "object" && first !== null) {
    const id = (first as { id?: unknown }).id;
    if (typeof id === "string" || typeof id === "number") return String(id);
  }
  return null;
}

/**
 * Pulls the file URL out of an upload response.
 *
 * Zipline v3 returns `{ files: ["https://…"] }` while v4 returns
 * `{ files: [{ url: "https://…" }] }`, so both shapes are accepted rather than
 * pinning this to one server version.
 */
function extractUrl(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;

  const files = (payload as { files?: unknown }).files;
  if (!Array.isArray(files) || files.length === 0) return null;

  const first: unknown = files[0];

  if (typeof first === "string") return first;

  if (typeof first === "object" && first !== null) {
    const url = (first as { url?: unknown }).url;
    if (typeof url === "string") return url;
  }

  return null;
}
