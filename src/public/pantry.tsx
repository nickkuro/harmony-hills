import type { FC } from "hono/jsx";
import type { Hono } from "hono";
import { setFlash } from "../web/forms.js";
import * as store from "../db/store.js";
import * as pantry from "../db/pantryStore.js";
import { PANTRY_STATUS_META } from "../db/pantryStore.js";
import { PANTRY_QUESTIONS, submitFromWeb, type PantryQuestion } from "../ops/pantry.js";
import { checkPublicCsrf, characterName, safeNext } from "./session.js";
import { needCharacter } from "./account.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * The pantry partners form on the website.
 *
 * Shown by the Pantry partners section of a page, which the site editor
 * places and words like any other; the form and what's already been sent are
 * the live part. Sent here, and back to the page it came from.
 */

export const PANTRY_ACTION = "/pantry-partners/interest";

type Values = Partial<Record<PantryQuestion["key"], string>>;

export const PantryForm: FC<{
  csrf: string;
  next: string;
  values: Values;
  errors?: Partial<Record<PantryQuestion["key"], string>>;
}> = ({ csrf, next, values, errors = {} }) => (
  <form method="post" action={PANTRY_ACTION} class="pantry-form">
    <input type="hidden" name="_csrf" value={csrf} />
    <input type="hidden" name="next" value={next} />
    {PANTRY_QUESTIONS.map((question) => {
      const id = `pantry-${question.key}`;
      const error = errors[question.key];
      return (
        <div class="field">
          <label for={id}>{question.label}</label>
          {question.long ? (
            <textarea
              id={id}
              name={question.key}
              rows={4}
              maxlength={question.max}
              required
              placeholder={question.placeholder}
              class={error ? "err" : undefined}
            >
              {values[question.key] ?? ""}
            </textarea>
          ) : (
            <input
              id={id}
              type="text"
              name={question.key}
              maxlength={question.max}
              required
              value={values[question.key] ?? ""}
              placeholder={question.placeholder}
              class={error ? "err" : undefined}
            />
          )}
          <p class={error ? "hint bad" : "hint"}>{error ?? question.help}</p>
        </div>
      );
    })}
    <div class="actions start">
      <button class="btn primary" type="submit">
        Register our interest
      </button>
    </div>
  </form>
);

/** What this character has already sent, if they've anything still open or settled. */
export const PantrySent: FC<{ interest: pantry.PantryInterest }> = ({ interest }) => {
  const meta = PANTRY_STATUS_META[interest.status];
  return (
    <div class={interest.status === "accepted" ? "callout ok" : "callout"}>
      <p>
        <strong>
          {meta.emoji} {interest.business}: {meta.label}
        </strong>
      </p>
      <p>{meta.theirNote}</p>
      {interest.staffNote ? (
        <p>
          <strong>From us:</strong> {interest.staffNote}
        </p>
      ) : null}
      {interest.status === "accepted" ? (
        <p>
          Running low? <a href="/portal#refills">Ask for a refill</a>.
        </p>
      ) : null}
    </div>
  );
};

/** The most recent one a character sent, unless it was turned down: then they may ask again. */
export function currentFor(guildId: string, characterId: number): pantry.PantryInterest | null {
  const latest = pantry.interestsForCharacter(guildId, characterId)[0] ?? null;
  return latest && latest.status !== "declined" ? latest : null;
}

export function registerPantry(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const { web, client } = deps;
  const guildId = web.guildId;

  app.get(PANTRY_ACTION, (c) => c.redirect("/pantry-partners"));

  app.post(PANTRY_ACTION, async (c) => {
    const body = await c.req.parseBody();
    const next = safeNext(typeof body.next === "string" ? body.next : undefined, "/pantry-partners");
    const visitor = needCharacter(c, deps, next);
    if (visitor instanceof Response) return visitor;

    const refused = checkPublicCsrf(c, web, visitor, typeof body._csrf === "string" ? body._csrf : "");
    if (refused) {
      setFlash(c, web, { tone: "bad", lines: [refused] });
      return c.redirect(next);
    }

    const values: Values = {};
    for (const question of PANTRY_QUESTIONS) {
      const raw = body[question.key];
      values[question.key] = typeof raw === "string" ? raw : "";
    }

    const result = await submitFromWeb(client, guildId, {
      gtawId: visitor.session.gtawId,
      characterId: visitor.character.id,
      userId: visitor.link?.userId ?? null,
      answers: values,
    });
    if (result.ok) {
      setFlash(c, web, { tone: "ok", lines: result.notes });
      return c.redirect(`${next}#pantry`);
    }

    // Refused: the form again, holding what they typed, with why.
    c.status(400);
    return kit.frame(
      c,
      { title: "Pantry partners", path: "/pantry-partners", noindex: true },
      <section class="wrap page-head narrow" id="pantry">
        <p class="eyebrow">{characterName(visitor.character)}</p>
        <h1>Become a pantry partner</h1>
        <div class="callout" role="alert">
          <p>{result.reason}</p>
        </div>
        <div class="card">
          {store.getConfig(guildId).pantryOpen === 1 ? (
            <PantryForm csrf={visitor.session.csrfToken} next={next} values={values} />
          ) : null}
        </div>
      </section>,
    );
  });
}
