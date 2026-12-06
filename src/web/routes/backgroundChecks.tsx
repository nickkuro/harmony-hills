import type { FC } from "hono/jsx";
import { Empty, Member, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import type { BackgroundCheckFile } from "../../db/backgroundCheckStore.js";
import { DOCUMENT_ACCEPT, DOCUMENT_LABEL, type DocumentType } from "../../documents.js";
import type { ApplicationRow } from "../../types.js";

/**
 * The finished background check, on the application's page and on the
 * personnel file it became: what LSPD sent back, uploaded here and kept on
 * this server, for staff only.
 */

function size(bytes: number): string {
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const BackgroundChecks: FC<{
  application: ApplicationRow;
  files: BackgroundCheckFile[];
  members: MemberNames;
  /** Whether this reader may upload, and take their own back off. */
  canUpload: boolean;
  viewerId: string;
  /** Management may remove anybody's, not only their own. */
  canRemoveAny: boolean;
  csrf: string;
  /** The page to come back to. */
  back: string;
}> = ({ application, files, members, canUpload, viewerId, canRemoveAny, csrf, back }) => {
  const base = `/applications/${application.id}/check-files`;
  return (
    <>
      <h2 id="background-check">Background check</h2>
      {files.length === 0 ? (
        <Empty>
          Nothing uploaded.{" "}
          {canUpload
            ? "When LSPD send the finished background check back, upload it here."
            : "Whoever handles the application uploads the finished check here."}
        </Empty>
      ) : (
        <div class="scroll">
          <table class="check-files">
            <tbody>
              {files.map((file) => (
                <tr>
                  <td>
                    <a href={`${base}/${file.id}`} target="_blank" rel="noopener">
                      {file.name}
                    </a>
                    <div class="tiny muted">
                      {DOCUMENT_LABEL[file.mime as DocumentType] ?? file.mime} · {size(file.size)} · uploaded by{" "}
                      <Member id={file.uploadedBy} names={members} />, <When ms={file.uploadedAt} />
                    </div>
                  </td>
                  <td class="act">
                    <a class="btn small ghost" href={`${base}/${file.id}?download=1`}>
                      Download
                    </a>
                    {canRemoveAny || (canUpload && file.uploadedBy === viewerId) ? (
                      <form method="post" action={`${base}/${file.id}/delete`} class="act-form">
                        <input type="hidden" name="_csrf" value={csrf} />
                        <input type="hidden" name="back" value={back} />
                        <button class="btn small ghost" type="submit">
                          Remove
                        </button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canUpload ? (
        <section class="manage">
          <form method="post" action={base} enctype="multipart/form-data" class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="back" value={back} />
            <label>
              {files.length === 0 ? "Upload the finished background check" : "Upload another file"}
              <input type="file" name="file" accept={DOCUMENT_ACCEPT} multiple required />
              <span class="muted">
                A PDF, or screenshots of it as PNG, JPEG, WebP or GIF: up to 10 MB each, and 25 MB in one go. It's kept on
                this server, for staff only, and never posted to Discord.
              </span>
            </label>
            <button class="btn" type="submit">
              Upload
            </button>
          </form>
        </section>
      ) : null}
    </>
  );
};
