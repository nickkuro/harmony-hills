import type { FC } from "hono/jsx";

import type { QuestionOption } from "../../questions.js";
import { text, valuesFor, type Draft } from "../drafts.js";
import type { ApplicationRow, OocInfo } from "../../types.js";

/**
 * Your account: the two halves of yourself.
 *
 * The dashboard holds two quite different sets of facts about a person and,
 * until this page, neither was theirs to touch. One is their character's — the
 * name on their file, their date of birth, where they live — which is what the
 * organisation knows about the person it employs. The other is the player's:
 * a forum name, a timezone, which theme they read in.
 *
 * Keeping them on one page but visibly apart is the whole point. Every field
 * here is somebody's own, so it all belongs in one place; but a page that let
 * you edit a character's address next to your real timezone without saying
 * which was which would guarantee somebody typed the wrong one into the wrong
 * box. So: two panels, two headings, and each says plainly what it is.
 */

export interface AccountField {
  id: string;
  label: string;
  value: string;
  help?: string;
  maxLength?: number;
  /** Suggestions for a field that had a dropdown when it was first asked. */
  options: QuestionOption[];
}

const Field: FC<{ field: AccountField; kept?: string }> = ({ field, kept }) => (
  <label>
    {field.label}
    {/*
      A suggestion list rather than a dropdown for the three that had one.
      All three take a typed answer as well — "Mx.", a race that isn't on a
      list of six — and a <select> would quietly take that away from anybody
      whose file already carries one.
    */}
    <input
      type="text"
      name={field.id}
      value={kept ?? field.value}
      maxlength={field.maxLength ?? 200}
      autocomplete="off"
      list={field.options.length > 0 ? `opt-${field.id}` : undefined}
    />
    {field.options.length > 0 ? (
      <datalist id={`opt-${field.id}`}>
        {field.options.map((option) => (
          <option value={option.value} />
        ))}
      </datalist>
    ) : null}
  </label>
);

export const AccountPage: FC<{
  displayName: string;
  organisation: string;
  /** Their own record, or null for somebody who has no file here. */
  record: ApplicationRow | null;
  fields: AccountField[];
  ooc: OocInfo;
  csrf: string;
  detailsToken: string;
  oocToken: string;
  /** What was typed last time, when the last time was a refusal. */
  draft?: Draft | null;
  /**
   * The characters of theirs we have taken on, or null where there are none.
   *
   * Only characters with a personnel file appear: the records are what say
   * somebody works here, so they are what say which character may act.
   */
  characters?: {
    options: { id: number; name: string; detail: string }[];
    activeId: number | null;
    token: string;
  } | null;
}> = ({
  displayName,
  organisation,
  record,
  fields,
  ooc,
  csrf,
  detailsToken,
  oocToken,
  draft,
  characters,
}) => {
  const details = valuesFor(draft, "/account/details");
  const kept = valuesFor(draft, "/account/ooc");

  return (
  <>
    <h1>Your account</h1>
    <p class="sub">
      Signed in as <strong>{displayName}</strong>
      {record?.currentPosition ? <> · {record.currentPosition}</> : null}
    </p>

    {characters ? (
      <>
        <h2>Your characters</h2>
        <p class="muted small">
          Only characters we've taken on are listed. Acting as one decides
          whose employment you're looking at and whose hours count. It does not
          change what you're allowed to do, which still comes from your Discord
          roles.
        </p>
        <form class="manage stacked" method="post" action="/employment/character">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={characters.token} />
          <input type="hidden" name="back" value="/account" />
          <label>
            Acting as
            <select name="character">
              {characters.options.map((option) => (
                <option
                  value={String(option.id)}
                  selected={option.id === characters.activeId}
                >
                  {option.name} ({option.detail})
                </option>
              ))}
            </select>
          </label>
          <button class="btn" type="submit">
            Switch
          </button>
        </form>
      </>
    ) : null}

    {record ? (
      // In character on the left, out of character beside it: the two halves
      // of the page, side by side where there's room.
      <div class="columns">
        <div class="col">
        <h2>Your details — in character</h2>
        <div class="notice ic">
          {/*
            Said before the fields rather than after them. Somebody who reads
            this afterwards has already typed the wrong name into the box.

            Written in the second person and about the file, never about "your
            character": this is the in-character half of the page, and a box
            that reminds you there is a person behind you is a box written from
            outside the fiction. The heading above says which half this is, and
            that is where the telling belongs.
          */}
          <strong>This is your file.</strong> Everything in this box is what{" "}
          {organisation} has on record about you — the name on your paperwork,
          the address a letter would go to, the number somebody rings when a
          shift changes. It is all in character, and it appears on your
          personnel record where staff can see it.
          <br />
          Changes are recorded on your file with your name against them, the
          same as if a manager had made them. That isn't suspicion — it is so
          that a detail nobody can account for doesn't quietly appear on a
          record.
        </div>

        <form class="manage stacked" method="post" action="/account/details">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={detailsToken} />

          <div class="pairs">
            {fields.map((field) => (
              <Field field={field} kept={text(details, field.id)} />
            ))}
          </div>

          <p class="muted tiny">
            Leave a box empty to leave that detail as it is. Write dates as{" "}
            <code>04/JUN/1990</code>; American <code>06/04/1990</code> works
            too, since numbers-only dates are read month first.
          </p>

          <button class="btn" type="submit">
            Save my details
          </button>
        </form>
        </div>

        <div class="col">
        <h2>(( Out of character ))</h2>
        <div class="notice ooc">
          <strong>(( This part is about you, the player. ))</strong> None of it
          is ever said in character or posted anywhere in character. It is here
          so staff can reach you when something needs sorting out of character
          — a shift in the middle of your night, or a forum post that needs
          your name on it.
        </div>

        <form class="manage stacked" method="post" action="/account/ooc">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={oocToken} />

          <div class="pairs">
            <label>
              GTA:W forum name
              <input
                type="text"
                name="ooc_forum"
                value={text(kept, "ooc_forum") ?? ooc.forumName ?? ""}
                maxlength={64}
                autocomplete="off"
                placeholder="Your username on the forums"
              />
            </label>
            <label>
              Discord handle
              <input
                type="text"
                name="ooc_discord"
                value={text(kept, "ooc_discord") ?? ooc.discordName ?? ""}
                maxlength={64}
                autocomplete="off"
                placeholder="So a nickname change doesn't lose it"
              />
            </label>
            <label>
              Timezone
              <input
                type="text"
                name="ooc_timezone"
                value={text(kept, "ooc_timezone") ?? ooc.timezone ?? ""}
                maxlength={64}
                autocomplete="off"
                placeholder="GMT+1, US Eastern, whatever you'd say"
              />
            </label>
          </div>

          <p class="muted tiny">
            All three are optional, and clearing one removes it from your file.
          </p>

          <button class="btn" type="submit">
            Save the OOC details
          </button>
        </form>
        </div>
      </div>
    ) : (
      <div class="notice">
        You don't have a personnel file here yet, so there's nothing to edit.
      </div>
    )}
  </>
  );
};
