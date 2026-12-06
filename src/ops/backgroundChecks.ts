import { EmbedBuilder, type Client } from "discord.js";
import * as checks from "../db/backgroundCheckStore.js";
import type { BackgroundCheckFile } from "../db/backgroundCheckStore.js";
import { logAction } from "../audit.js";
import { DOCUMENT_EXTENSION, DOCUMENT_LABEL, sniffDocument } from "../documents.js";
import { refreshStaffPost } from "../review.js";
import { STATUS_META, type ApplicationRow } from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * The finished background check: what LSPD sends back once the criminal
 * history request has been dealt with, uploaded against the application.
 *
 * It's somebody's criminal record, so it stays on this server: kept in the
 * database, shown only to signed-in staff, and never posted to Discord. The
 * staff thread is told one has been uploaded, with a link, and the review post
 * says it's on file.
 */

/** The biggest single file, as for the website's photos. */
export const MAX_CHECK_BYTES = 10 * 1024 * 1024;

/** How many go up at once: a PDF, or the pages of it as screenshots. */
export const MAX_CHECK_FILES = 10;

export interface UploadedFile {
  name: string;
  bytes: Buffer;
}

/** A file's name, kept to something printable that still says what it was. */
function cleanName(raw: string, fallback: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const name = base.replace(/[\u0000-\u001f\u007f"]/g, "").trim().slice(0, 120);
  return name || fallback;
}

function megabytes(bytes: number): string {
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

/**
 * All or nothing: every file is checked before any is kept, so a refused one
 * doesn't leave half an upload behind to be tidied up.
 */
export async function uploadBackgroundCheck(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  files: UploadedFile[],
  link: string | null,
): Promise<OpResult<BackgroundCheckFile[]>> {
  const given = files.filter((file) => file.bytes.length > 0 || file.name);
  if (given.length === 0) return fail("Choose the finished background check to upload.");
  if (given.length > MAX_CHECK_FILES) return fail(`That's ${given.length} files. Upload ${MAX_CHECK_FILES} at most at a time.`);

  const checked: { name: string; mime: keyof typeof DOCUMENT_LABEL; bytes: Buffer }[] = [];
  for (const [index, file] of given.entries()) {
    const label = file.name ? `\`${cleanName(file.name, "That file")}\`` : "That file";
    if (file.bytes.length === 0) return fail(`${label} is empty, so nothing was uploaded.`);
    if (file.bytes.length > MAX_CHECK_BYTES) {
      return fail(`${label} is ${megabytes(file.bytes.length)}, over the 10 MB a file may be, so nothing was uploaded.`);
    }
    const mime = sniffDocument(file.bytes);
    if (!mime) {
      return fail(`${label} isn't a PDF or a picture (PNG, JPEG, WebP or GIF), so nothing was uploaded.`);
    }
    const fallback = `background-check-${application.sequence}${given.length > 1 ? `-${index + 1}` : ""}.${DOCUMENT_EXTENSION[mime]}`;
    checked.push({ name: cleanName(file.name, fallback), mime, bytes: file.bytes });
  }

  const stored = checked.map((file) =>
    checks.addFile({
      guildId: application.guildId,
      applicationId: application.id,
      name: file.name,
      mime: file.mime,
      bytes: file.bytes,
      uploadedBy: actorId,
    }),
  );
  const names = stored.map((file) => `${file.name} (${DOCUMENT_LABEL[file.mime as keyof typeof DOCUMENT_LABEL]})`);

  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.background_check_upload",
    summary: `Uploaded the finished background check for application #${application.sequence}`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    details: [{ name: stored.length === 1 ? "File" : "Files", value: names.join("\n").slice(0, 1000) }],
  });

  // The thread hears that it's there, never what it says.
  if (application.staffThreadId) {
    const thread = await client.channels.fetch(application.staffThreadId).catch(() => null);
    if (thread?.isThread()) {
      const embed = new EmbedBuilder()
        .setTitle("🗂️ Background check uploaded")
        .setColor(STATUS_META[application.status].color)
        .setDescription(
          [
            `<@${actorId}> uploaded the finished background check for application **#${application.sequence}**: ${names.join(", ")}.`,
            "",
            link ? `[Read it on the dashboard](${link})` : "*Read it on the dashboard, on this application's page.*",
          ].join("\n").slice(0, 4000),
        )
        .setFooter({ text: `Application #${application.sequence}` });
      await thread.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => undefined);
    }
  }
  await refreshStaffPost(client, application);

  return ok(stored, [
    `Uploaded ${stored.length === 1 ? `**${stored[0]!.name}**` : `${stored.length} files`} to application #${application.sequence}'s background check.`,
    "It's kept here on the dashboard, for staff only.",
  ]);
}

export async function removeBackgroundCheck(
  client: Client,
  actorId: string,
  application: ApplicationRow,
  file: BackgroundCheckFile,
): Promise<OpResult<null>> {
  checks.deleteFile(file.id);
  logAction(client, {
    guildId: application.guildId,
    actorId,
    action: "application.background_check_remove",
    summary: `Removed ${file.name} from application #${application.sequence}'s background check`,
    level: "important",
    target: `Application #${application.sequence}`,
    targetUserId: application.userId,
    danger: true,
  });
  await refreshStaffPost(client, application);
  return ok(null, [`Removed **${file.name}**.`]);
}
