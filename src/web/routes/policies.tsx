import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { text, valuesFor, type Draft } from "../drafts.js";
import {
  POLICY_STATES,
  POLICY_STATE_META,
  type PolicyRow,
  type PolicyState,
} from "../../types.js";

/**
 * The policy library.
 *
 * Two panes, the same shape as the documents page — the shelf on the left, the
 * page you are reading on the right — because they are the same act. The
 * difference is where the words come from: the documents explain the bot and
 * ship with it, and these are the organisation's own rules, written here.
 *
 * The shelf is on the index as well as on a policy, so somebody who has just
 * finished reading one can pick the next without going back first.
 */

/** Policies under one heading, in the order the store handed them over. */
interface Shelf {
  category: string | null;
  policies: PolicyRow[];
}

function shelves(policies: PolicyRow[]): Shelf[] {
  const found: Shelf[] = [];

  for (const policy of policies) {
    const last = found[found.length - 1];
    if (last && last.category === policy.category) {
      last.policies.push(policy);
    } else {
      found.push({ category: policy.category, policies: [policy] });
    }
  }

  return found;
}

const StateTag: FC<{ state: PolicyState }> = ({ state }) => (
  <Tag tone={POLICY_STATE_META[state].tone}>
    {POLICY_STATE_META[state].emoji} {POLICY_STATE_META[state].label}
  </Tag>
);

export const PolicyLibrary: FC<{
  /** Everything this reader may see, already ordered and filtered. */
  policies: PolicyRow[];
  /** The one being read, or null on the index. */
  current: PolicyRow | null;
  /** Already-rendered HTML of `current`'s body. Empty on the index. */
  body: string;
  canEdit: boolean;
  /** Nicknames for whoever wrote and last changed what is on screen. */
  names: MemberNames;
  /** Whether anything at all is filed, before this reader's filter. */
  anyExist: boolean;
}> = ({ policies, current, body, canEdit, names, anyExist }) => (
  <>
    <h1>Policies</h1>
    <p class="sub">
      How this place is run, written down. Nothing here is in-character.
      {canEdit ? (
        <>
          {" "}
          <a href="/policies/new">Write a new one</a>.
        </>
      ) : null}
    </p>

    {policies.length === 0 ? (
      <Empty>
        {anyExist
          ? "Nothing in force yet — everything filed is still a draft."
          : canEdit
            ? "The library is empty. Write the first policy and it will appear here."
            : "The library is empty."}
      </Empty>
    ) : (
      <div class="docs">
        <nav class="docs-list" aria-label="Policies">
          {shelves(policies).map((shelf) => (
            <>
              <span class="shelf">{shelf.category ?? "Everything else"}</span>
              {shelf.policies.map((policy) => (
                <a
                  href={`/policies/${policy.id}`}
                  class={current?.id === policy.id ? "current" : undefined}
                  aria-current={current?.id === policy.id ? "page" : undefined}
                >
                  {policy.title}
                  {/* Only the states that mean "don't just follow this" are
                      marked. Tagging every line "in force" would be a column
                      of the same word. */}
                  {policy.state === "published" ? null : (
                    <span class="tag-staff">
                      {POLICY_STATE_META[policy.state].label}
                    </span>
                  )}
                </a>
              ))}
            </>
          ))}
        </nav>

        <article class="docs-body">
          {current ? (
            <>
              <h2>{current.title}</h2>
              <p class="sub">
                <StateTag state={current.state} /> · v{current.revision} ·
                last changed <When ms={current.updatedAt} dateOnly /> by{" "}
                <Member id={current.updatedBy} names={names} />
                {canEdit ? (
                  <>
                    {" "}
                    · <a href={`/policies/${current.id}/edit`}>Edit</a>
                  </>
                ) : null}
              </p>
              {current.state === "published" ? null : (
                <p class="notice">{POLICY_STATE_META[current.state].blurb}</p>
              )}
              {/*
                The renderer escapes every piece of caller text before it
                introduces a tag and emits only a fixed set of them, so this
                sits behind the same trust boundary as the reply pages.
              */}
              <div dangerouslySetInnerHTML={{ __html: body }} />
            </>
          ) : (
            <>
              <h2>The library</h2>
              <p>
                {policies.length === 1
                  ? "One policy is filed."
                  : `${policies.length} policies are filed.`}{" "}
                Each one says what it is for; open it to read the whole thing.
              </p>
              {/* The same sections in the same order as the shelf beside it,
                  so the two read as one thing rather than as two lists that
                  happen to hold the same names. */}
              {shelves(policies).map((shelf) => (
                <>
                  <h3>{shelf.category ?? "Everything else"}</h3>
                  <ul>
                    {shelf.policies.map((policy) => (
                      <li>
                        <a href={`/policies/${policy.id}`}>{policy.title}</a>
                        {policy.summary ? <> — {policy.summary}</> : null}{" "}
                        {policy.state === "published" ? null : (
                          <StateTag state={policy.state} />
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              ))}
            </>
          )}
        </article>
      </div>
    )}
  </>
);

/**
 * Writing one, and changing one.
 *
 * The same form either way: a policy that is being rewritten is being written,
 * and a second read-only layout to click "edit" out of would only put a page
 * between somebody and the change they came to make.
 */
export const PolicyEditor: FC<{
  policy: PolicyRow | null;
  categories: string[];
  csrf: string;
  token: string;
  /** What was typed last time, when the last time was a refusal. */
  draft?: Draft | null;
}> = ({ policy, categories, csrf, token, draft }) => {
  const action = policy ? `/policies/${policy.id}` : "/policies/new";
  // A refused save puts the words back rather than the record: what is on
  // file is not what somebody was in the middle of writing.
  const kept = valuesFor(draft, action);
  const was = (field: string, fallback: string) => text(kept, field) ?? fallback;

  return (
  <>
    <h1>{policy ? policy.title : "A new policy"}</h1>
    <p class="sub">
      Written in the same markdown as everything else the bot posts:{" "}
      <code>**bold**</code>, <code>*italic*</code>, <code>## a heading</code>,{" "}
      <code>- a list</code>.
      {policy ? (
        <>
          {" "}
          <a href={`/policies/${policy.id}`}>Back to reading it</a>.
        </>
      ) : (
        <>
          {" "}
          <a href="/policies">Back to the library</a>.
        </>
      )}
    </p>

    <section class="manage">
      <form method="post" action={action} class="stacked">
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />

        <label>
          Title
          <input
            type="text"
            name="title"
            required
            autocomplete="off"
            maxlength={120}
            value={was("title", policy?.title ?? "")}
            placeholder="Calling off a shift"
          />
        </label>

        <label>
          Section
          <input
            type="text"
            name="category"
            autocomplete="off"
            maxlength={60}
            list="policy-categories"
            value={was("category", policy?.category ?? "")}
            placeholder="Working here"
          />
          <span class="muted">
            Groups the shelf. Invent whatever sections suit; leave it empty and
            it files under "Everything else".
          </span>
        </label>
        <datalist id="policy-categories">
          {categories.map((category) => (
            <option value={category} />
          ))}
        </datalist>

        <label>
          One line about it
          <input
            type="text"
            name="summary"
            autocomplete="off"
            maxlength={200}
            value={was("summary", policy?.summary ?? "")}
            placeholder="Who to tell, and how much notice to give"
          />
          <span class="muted">Shown beside the title on the index.</span>
        </label>

        <label>
          The policy
          <textarea data-markdown name="body" rows={22} maxlength={20000} required autocomplete="off">
            {was("body", policy?.body ?? "")}
          </textarea>
        </label>

        <label>
          State
          <select name="state">
            {POLICY_STATES.map((state) => (
              <option
                value={state}
                selected={state === was("state", policy?.state ?? "draft")}
              >
                {POLICY_STATE_META[state].emoji} {POLICY_STATE_META[state].label}{" "}
                — {POLICY_STATE_META[state].blurb}
              </option>
            ))}
          </select>
          <span class="muted">
            A draft is only visible to people who can edit policies.
          </span>
        </label>

        <button class="btn" type="submit">
          {policy ? "Save it" : "File it"}
        </button>
      </form>
    </section>
  </>
  );
};

/**
 * The controls that sit under a policy for whoever may change it.
 *
 * Moving between states is here rather than only in the editor: filing a
 * finished draft is a decision about the policy, not an edit to it, and making
 * somebody open a form full of text to press save unchanged is an invitation
 * to change something on the way past.
 */
export const PolicyActions: FC<{
  policy: PolicyRow;
  csrf: string;
  stateToken: string;
  deleteToken: string;
}> = ({ policy, csrf, stateToken, deleteToken }) => (
  <section class="manage">
    <h2>Manage</h2>

    {POLICY_STATES.filter((state) => state !== policy.state).map((state) => (
      <form method="post" action={`/policies/${policy.id}/state`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={stateToken} />
        <input type="hidden" name="state" value={state} />
        <button class="btn ghost" type="submit">
          {POLICY_STATE_META[state].emoji} Mark it{" "}
          {POLICY_STATE_META[state].label.toLowerCase()}
        </button>
      </form>
    ))}

    <details>
      <summary>Delete it</summary>
      <form method="post" action={`/policies/${policy.id}/delete`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={deleteToken} />
        <p class="muted">
          Retire it instead if it ever was the rule — a retired policy still
          explains decisions made under it. Deleting is for something written in
          the wrong place, and it cannot be undone.
        </p>
        <label>
          Type the title to confirm
          <input type="text" name="confirm" autocomplete="off" required />
        </label>
        <button class="btn ghost" type="submit">
          Delete
        </button>
      </form>
    </details>
  </section>
);
