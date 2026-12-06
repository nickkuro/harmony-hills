import type { FC } from "hono/jsx";
import { Empty, Member, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { text, valuesFor, type Draft } from "../drafts.js";
import type { HiringBlock } from "../../db/hiringBlockStore.js";

/**
 * The employment blacklist and the OOC ban list, on the dashboard.
 *
 * The board's alone: the page, the panel on a personnel file and the detail on
 * an application are only rendered for the board. Everybody else is only ever
 * told that somebody can't be taken on.
 */

const LiftForm: FC<{ block: HiringBlock; csrf: string; back: string }> = ({ block, csrf, back }) => (
  <details>
    <summary>Lift</summary>
    <form method="post" action={`/blacklist/${block.id}/lift`} class="stacked">
      <input type="hidden" name="_csrf" value={csrf} />
      <input type="hidden" name="back" value={back} />
      <label>
        Why it's being lifted <span class="muted">(optional)</span>
        <input type="text" name="note" maxlength={1000} />
      </label>
      <button class="btn" type="submit">
        Lift it
      </button>
    </form>
  </details>
);

const Entry: FC<{ block: HiringBlock; members: MemberNames }> = ({ block, members }) => (
  <>
    <p class="sub">
      Added <When ms={block.addedAt} dateOnly /> by <Member id={block.addedBy} names={members} />
    </p>
    <p class="prewrap">{block.reason}</p>
  </>
);

/** The panel on a personnel file, for the board. */
export const HiringPanel: FC<{
  recordId: number;
  name: string;
  userId: string;
  blacklisted: HiringBlock | null;
  banned: HiringBlock | null;
  members: MemberNames;
  csrf: string;
  draft?: Draft | null;
}> = ({ recordId, name, userId, blacklisted, banned, members, csrf, draft }) => {
  const back = `/personnel/${recordId}`;
  const markAt = `/personnel/${recordId}/blacklist`;
  const banAt = `/personnel/${recordId}/oocban`;
  const marked = valuesFor(draft, markAt);
  const ban = valuesFor(draft, banAt);
  return (
    <section class="manage">
      <h2>Hiring · board only</h2>
      {blacklisted ? (
        <div class="callout bad">
          <strong>⛔ On the employment blacklist</strong>
          {blacklisted.name && blacklisted.recordId !== recordId ? ` as ${blacklisted.name}` : ""}. They can't be
          taken on again.
          <Entry block={blacklisted} members={members} />
          <LiftForm block={blacklisted} csrf={csrf} back={back} />
        </div>
      ) : (
        <details open={draft?.form === markAt ? true : undefined}>
          <summary>Mark {name || "this character"} unhireable</summary>
          <form method="post" action={markAt} class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <p class="muted">
              Puts this character on the employment blacklist. They can't apply on the website, be accepted, be
              added by hand or be brought back. It's in character: the same player on another character isn't
              affected.
            </p>
            <label>
              Why
              <textarea name="reason" rows={3} maxlength={1000} required>
                {text(marked, "reason") ?? ""}
              </textarea>
            </label>
            <button class="btn danger" type="submit">
              Mark unhireable
            </button>
          </form>
        </details>
      )}

      {banned ? (
        <div class="callout bad">
          <strong>🚫 Their Discord account is on the OOC ban list.</strong> They can't apply or be taken on as any
          character.
          <Entry block={banned} members={members} />
          <LiftForm block={banned} csrf={csrf} back={back} />
        </div>
      ) : (
        <details open={draft?.form === banAt ? true : undefined}>
          <summary>Ban their Discord account (( OOC ))</summary>
          <form method="post" action={banAt} class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <p class="muted">
              Puts <Member id={userId} names={members} /> on the OOC ban list. Whoever plays this account can't apply
              or be taken on, as any character.
            </p>
            <label>
              Why
              <textarea name="reason" rows={3} maxlength={1000} required>
                {text(ban, "reason") ?? ""}
              </textarea>
            </label>
            <button class="btn danger" type="submit">
              Ban from hiring
            </button>
          </form>
        </details>
      )}
    </section>
  );
};

/** On an application, when the applicant can't be taken on. */
export const HiringWarning: FC<{ block: HiringBlock; board: boolean }> = ({ block, board }) => (
  <div class="callout bad" role="note">
    <strong>
      {block.kind === "ooc" ? "🚫 On the OOC ban list" : `⛔ ${block.name || "This character"} is on the employment blacklist`}
    </strong>
    . They can't be accepted.{" "}
    {board ? (
      <>
        <span class="prewrap">{block.reason}</span>{" "}
        <a href={block.recordId ? `/personnel/${block.recordId}` : "/blacklist"}>See the entry</a>.
      </>
    ) : (
      "The board can tell you more."
    )}
  </div>
);

const Lifted: FC<{ blocks: HiringBlock[]; members: MemberNames; ooc: boolean }> = ({ blocks, members, ooc }) =>
  blocks.length === 0 ? null : (
    <details>
      <summary>Lifted ({blocks.length})</summary>
      <div class="scroll">
        <table class="blocklist">
          <thead>
            <tr>
              <th>{ooc ? "Account" : "Character"}</th>
              <th>Why</th>
              <th>Lifted</th>
            </tr>
          </thead>
          <tbody>
            {blocks.map((block) => (
              <tr>
                <td>
                  {ooc ? <Member id={block.userId} names={members} /> : block.name}
                  <div class="tiny muted">
                    Added <When ms={block.addedAt} dateOnly /> by <Member id={block.addedBy} names={members} />
                  </div>
                </td>
                <td class="prewrap">{block.reason}</td>
                <td>
                  <When ms={block.liftedAt} dateOnly /> by <Member id={block.liftedBy} names={members} />
                  {block.liftNote ? <div class="tiny muted">{block.liftNote}</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );

export const HiringBlocksPage: FC<{
  blacklist: HiringBlock[];
  ooc: HiringBlock[];
  members: MemberNames;
  csrf: string;
  draft?: Draft | null;
}> = ({ blacklist, ooc, members, csrf, draft }) => {
  const activeBlacklist = blacklist.filter((block) => block.liftedAt === null);
  const activeOoc = ooc.filter((block) => block.liftedAt === null);
  const character = valuesFor(draft, "/blacklist/character");
  const banned = valuesFor(draft, "/blacklist/ooc");
  return (
    <>
      <h1>Blacklist</h1>
      <p class="sub">
        Who can't be hired. For the board only: nobody else can see this page, and when a hire is refused they're
        only told which list and to ask the board.
      </p>

      {/* The two lists side by side, each with its form under it. */}
      <div class="columns even">
      <div class="col">
      <h2>Employment blacklist</h2>
      <p class="muted">
        Characters who can't be taken on again. Mark somebody from their personnel file, or add a character who
        never had one here. It matches the file, the GTA:W character and the character's name, and stops them
        applying on the website, being accepted, being added by hand or being brought back.
      </p>
      {activeBlacklist.length === 0 ? (
        <Empty>Nobody is on the employment blacklist.</Empty>
      ) : (
        <div class="scroll">
          <table class="blocklist">
            <thead>
              <tr>
                <th>Character</th>
                <th>Why</th>
                <th>Added</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {activeBlacklist.map((block) => (
                <tr>
                  <td>
                    {block.recordId ? <a href={`/personnel/${block.recordId}`}>{block.name || "Unnamed"}</a> : block.name}
                    {block.characterId ? <div class="tiny muted">GTA:W character {block.characterId}</div> : null}
                    {block.userId ? (
                      <div class="tiny muted">
                        <Member id={block.userId} names={members} />
                      </div>
                    ) : null}
                  </td>
                  <td class="prewrap">{block.reason}</td>
                  <td>
                    <When ms={block.addedAt} dateOnly />
                    <div class="tiny muted">
                      by <Member id={block.addedBy} names={members} />
                    </div>
                  </td>
                  <td>
                    <LiftForm block={block} csrf={csrf} back="/blacklist" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Lifted blocks={blacklist.filter((block) => block.liftedAt !== null)} members={members} ooc={false} />

      <section class="manage solo">
        <details open={draft?.form === "/blacklist/character" ? true : undefined}>
          <summary>Add a character with no file here</summary>
          <form method="post" action="/blacklist/character" class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <label>
              Character name
              <input type="text" name="name" maxlength={96} required value={text(character, "name") ?? ""} placeholder="Firstname Lastname" />
            </label>
            <label>
              GTA:W character ID <span class="muted">(optional)</span>
              <input type="text" inputmode="numeric" name="character_id" maxlength={10} value={text(character, "character_id") ?? ""} />
            </label>
            <label>
              Why
              <textarea name="reason" rows={3} maxlength={1000} required>
                {text(character, "reason") ?? ""}
              </textarea>
            </label>
            <button class="btn danger" type="submit">
              Add to the blacklist
            </button>
          </form>
        </details>
      </section>
      </div>

      <div class="col">
      <h2>(( OOC ban list ))</h2>
      <p class="muted">
        Discord accounts whose player can't be hired, as any character. They're turned away when they try to apply,
        on Discord or the website, and can't be accepted or added by hand.
      </p>
      {activeOoc.length === 0 ? (
        <Empty>Nobody is on the OOC ban list.</Empty>
      ) : (
        <div class="scroll">
          <table class="blocklist">
            <thead>
              <tr>
                <th>Account</th>
                <th>Why</th>
                <th>Added</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {activeOoc.map((block) => (
                <tr>
                  <td>
                    <Member id={block.userId} names={members} />
                    {block.name ? <div class="tiny muted">{block.name}</div> : null}
                    <div class="tiny mono">{block.userId}</div>
                  </td>
                  <td class="prewrap">{block.reason}</td>
                  <td>
                    <When ms={block.addedAt} dateOnly />
                    <div class="tiny muted">
                      by <Member id={block.addedBy} names={members} />
                    </div>
                  </td>
                  <td>
                    <LiftForm block={block} csrf={csrf} back="/blacklist" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Lifted blocks={ooc.filter((block) => block.liftedAt !== null)} members={members} ooc />

      <section class="manage solo">
        <details open={draft?.form === "/blacklist/ooc" ? true : undefined}>
          <summary>Ban a Discord account</summary>
          <form method="post" action="/blacklist/ooc" class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <label>
              Discord user ID
              <input type="text" inputmode="numeric" name="user_id" maxlength={20} required value={text(banned, "user_id") ?? ""} placeholder="17 to 20 digits" />
            </label>
            <label>
              Who they are <span class="muted">(optional, e.g. their forum name)</span>
              <input type="text" name="name" maxlength={96} value={text(banned, "name") ?? ""} />
            </label>
            <label>
              Why
              <textarea name="reason" rows={3} maxlength={1000} required>
                {text(banned, "reason") ?? ""}
              </textarea>
            </label>
            <button class="btn danger" type="submit">
              Add to the OOC ban list
            </button>
          </form>
        </details>
      </section>
      </div>
      </div>
    </>
  );
};
