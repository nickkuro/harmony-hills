import type { FC } from "hono/jsx";
import { formatDay } from "../../dates.js";
import { Empty, Member, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { isDraft, text, valuesFor, type Draft } from "../drafts.js";
import {
  RECORDING_LIMIT,
  type ApplicationRow,
  type InterviewRecordingRow,
} from "../../types.js";

/**
 * Interview recordings: the page that takes one, and the list that shows them.
 *
 * The whole reason this lives in a browser is that Discord has nowhere to put
 * a scene. A modal field stops at 4,000 characters, a message at 2,000. A
 * textarea has no such opinion, so the log goes in whole and stays whole.
 */

/** A rough page count, so a length means something to a person reading it. */
function describeLength(body: string): string {
  const characters = body.length.toLocaleString("en-US");
  const words = body.trim().split(/\s+/).length.toLocaleString("en-US");
  return `${characters} characters · about ${words} words`;
}

/** The name at the top of a recording, for a heading or a summary line. */
function titleOf(recording: InterviewRecordingRow, index: number, total: number): string {
  if (recording.title) return recording.title;
  if (total === 1) return "The interview";
  // Numbered from the oldest, so "First sitting" stays the first sitting when
  // a later one is filed above it.
  const ordinals = ["First", "Second", "Third", "Fourth", "Fifth"];
  const from = total - index;
  return `${ordinals[from - 1] ?? `${from}th`} sitting`;
}

export const RecordingForm: FC<{
  application: ApplicationRow;
  name: string;
  /** Who it defaults to having been held by. */
  heldBy: string | null;
  csrf: string;
  token: string;
  draft?: Draft | null;
}> = ({ application, name, heldBy, csrf, token, draft }) => {
  const action = `/applications/${application.id}/recording`;
  const kept = valuesFor(draft, action);
  const refused = isDraft(kept);
  const was = (field: string, fallback: string) => text(kept, field) ?? fallback;

  return (
    <>
      <h1>File the interview — #{application.sequence}</h1>
      <p class="sub">
        {name}. Paste the log of the interview below; it is kept whole and read
        back from the record, not from anybody's scrollback.
      </p>

      {refused ? null : (
        <div class="callout">
          Nothing here is shown to the applicant. The staff post gets a note
          saying a recording was filed and a link back to this page — not the
          log itself, which is the whole point of it being here.
        </div>
      )}

      <form method="post" action={action} class="filing">
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />

        <label>
          The log
          <textarea
            name="body"
            rows={24}
            required
            autocomplete="off"
            placeholder="Paste the whole scene. Line breaks and formatting are kept as they are."
          >
            {was("body", "")}
          </textarea>
          <span class="muted">
            Up to {RECORDING_LIMIT.toLocaleString("en-US")} characters — a long
            way past anything Discord would carry. Longer than that and it wants
            splitting into two sittings rather than cutting short.
          </span>
        </label>

        <label>
          Which sitting
          <input
            type="text"
            name="title"
            autocomplete="off"
            maxlength={120}
            value={was("title", "")}
            placeholder="First interview"
          />
          <span class="muted">Optional. Useful once there is more than one.</span>
        </label>

        <label>
          Held by
          <input
            type="text"
            name="heldBy"
            autocomplete="off"
            value={was("heldBy", heldBy ?? "")}
            placeholder="A Discord user ID"
          />
          <span class="muted">
            Whoever actually sat the interview, where that isn't you. Leave it
            as it is otherwise.
          </span>
        </label>

        <label>
          When it was held
          <input
            type="text"
            name="heldAt"
            autocomplete="off"
            placeholder="DD/MMM/YYYY"
            value={was(
              "heldAt",
              formatDay(application.interviewAt ?? Date.now()),
            )}
          />
          <span class="muted">
            The day the interview happened, not the day you're typing it up.
          </span>
        </label>

        <button class="btn" type="submit">
          File it
        </button>
      </form>

      <p class="spaced">
        <a class="btn ghost" href={`/applications/${application.id}`}>
          Back to the application
        </a>
      </p>
    </>
  );
};

export const InterviewRecordings: FC<{
  application: ApplicationRow;
  recordings: InterviewRecordingRow[];
  members: MemberNames;
  /** Whether this reader may file one, and take their own back off. */
  canFile: boolean;
  viewerId: string;
  /** Management may remove anybody's, not only their own. */
  canRemoveAny: boolean;
  csrf: string;
}> = ({
  application,
  recordings,
  members,
  canFile,
  viewerId,
  canRemoveAny,
  csrf,
}) => (
  <>
    <h2>Interview recordings</h2>

    {recordings.length === 0 ? (
      <Empty>
        Nothing filed.{" "}
        {canFile ? (
          <>
            When the interview has been held,{" "}
            <a href={`/applications/${application.id}/recording`}>paste the log here</a>{" "}
            and it stays on the record.
          </>
        ) : (
          "Whoever holds the interview files the log here afterwards."
        )}
      </Empty>
    ) : (
      <>
        {recordings.map((recording, index) => (
          <details class="recording">
            <summary>
              <span class="rtitle">
                {titleOf(recording, index, recordings.length)}
              </span>
              <span class="muted">
                {recording.heldAt ? (
                  <>
                    {" · "}
                    <When ms={recording.heldAt} dateOnly />
                  </>
                ) : null}
                {" · "}
                {describeLength(recording.body)}
              </span>
            </summary>

            <p class="muted small">
              Held by{" "}
              <Member id={recording.heldBy} names={members} none="nobody named" />
              {" · filed by "}
              <Member id={recording.filedBy} names={members} />
              {" · "}
              <When ms={recording.filedAt} />
            </p>

            {/*
              Printed as it was pasted rather than rendered. This is a
              transcript: asterisks around an action are the convention the
              game itself uses, and turning them into italics would quietly
              rewrite what somebody typed into a record of record.
            */}
            <pre class="log">{recording.body}</pre>

            {canRemoveAny || (canFile && recording.filedBy === viewerId) ? (
              <form
                method="post"
                action={`/applications/${application.id}/recording/${recording.id}/delete`}
              >
                <input type="hidden" name="_csrf" value={csrf} />
                <button class="btn ghost small" type="submit">
                  Take this off the record
                </button>
              </form>
            ) : null}
          </details>
        ))}

        {canFile ? (
          <p class="spaced">
            <a class="btn ghost" href={`/applications/${application.id}/recording`}>
              File another sitting
            </a>
          </p>
        ) : null}
      </>
    )}
  </>
);
