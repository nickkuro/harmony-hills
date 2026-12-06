import type { Context, Hono } from "hono";
import * as store from "../db/store.js";
import * as publicStore from "../db/publicStore.js";
import { setFlash, field } from "../web/forms.js";
import { renderDiscordMarkdown, renderDiscordMarkdownInline } from "../web/markdown.js";
import { helpTextFor, optionsForQuestion, type Question } from "../questions.js";
import { publicPosition, type PublicPosition } from "./live.js";
import { checkPublicCsrf, characterName, readVisitor, type Visitor } from "./session.js";
import { needCharacter } from "./account.js";
import {
  blockerFor,
  checkAnswers,
  forWeb,
  startingAnswers,
  submitWebApplication,
  webGroups,
  webQuestions,
} from "../ops/webApplications.js";
import type { GtawCharacterRef, GuildConfig } from "../types.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * Applying for a position on the website.
 *
 * One form of the interview's own questions, saved as a draft whenever it is
 * saved or reviewed, then a page to read it all back, then send. Nothing
 * reaches Human Resources until that last button.
 */

type Signed = Visitor & { character: GtawCharacterRef };

/** A placeholder can't show markdown, so its code marks come off. */
const plain = (text: string): string => forWeb(text).replace(/`/g, "");

/** Applications being sent right now, so a double click sends one. */
const sending = new Set<string>();

const STEPS = ["Character", "Your answers", "Review", "Sent"];

const Steps = ({ at }: { at: number }) => (
  <div class="steps" aria-label="Steps">
    {STEPS.map((label, index) => (
      <span class={index < at ? "done" : index === at ? "on" : ""}>
        {index < at ? "✓ " : ""}
        {label}
      </span>
    ))}
  </div>
);

const Aside = ({ position }: { position: PublicPosition }) => (
  <aside class="card aside">
    <h3>{position.name}</h3>
    {position.summary ? <p class="muted small">{position.summary}</p> : null}
    <p class="small">
      <strong>Pay</strong> · {position.pay}
      {position.ceiling ? `, ${position.ceiling}` : ""}
      {position.minAge ? (
        <>
          <br />
          <strong>Minimum age</strong> · {position.minAge}
        </>
      ) : null}
    </p>
    <hr />
    <p class="muted small">
      Your answers are kept as a draft whenever you save or review them. Nothing is sent until you press Send on the
      review page.
    </p>
  </aside>
);

function FieldFor({
  question,
  config,
  position,
  value,
  error,
}: {
  question: Question;
  config: GuildConfig;
  position: PublicPosition;
  value: string;
  error?: string;
}) {
  const ctx = { track: position.track, config };
  const help = helpTextFor(question, ctx);
  const id = `q-${question.id}`;
  const options = question.kind === "select" ? optionsForQuestion(question, ctx) : [];
  const described = error ? `${id}-err` : help ? `${id}-help` : undefined;
  const common = {
    id,
    name: question.id,
    class: error ? "err" : undefined,
    "aria-invalid": error ? "true" : undefined,
    "aria-describedby": described,
  };

  let input;
  if (question.kind === "paragraph") {
    input = <textarea {...common} rows={5} maxlength={question.maxLength} placeholder={question.placeholder ? plain(question.placeholder) : undefined}>{value}</textarea>;
  } else if (question.kind === "select" && !question.allowCustom) {
    input = (
      <select {...common}>
        <option value="">Choose…</option>
        {options.map((option) => (
          <option value={option.value} selected={option.value === value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  } else {
    input = (
      <>
        <input
          {...common}
          type="text"
          value={value}
          maxlength={question.maxLength}
          list={options.length > 0 ? `${id}-list` : undefined}
          placeholder={question.placeholder ? plain(question.placeholder) : undefined}
          autocomplete="off"
        />
        {options.length > 0 ? (
          <datalist id={`${id}-list`}>
            {options.map((option) => (
              <option value={option.value} />
            ))}
          </datalist>
        ) : null}
      </>
    );
  }

  return (
    <div class={`field${question.kind === "paragraph" || question.id === "consent_signature" ? " wide" : ""}`}>
      <label for={id}>{forWeb(question.prompt).replace(/:\s*$/, "")}</label>
      {help ? (
        <div class="hint prose" id={`${id}-help`} dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(forWeb(help)) }} />
      ) : null}
      {input}
      {error ? (
        <p class="bad small" id={`${id}-err`} dangerouslySetInnerHTML={{ __html: renderDiscordMarkdownInline(error) }} />
      ) : null}
    </div>
  );
}

export function registerApply(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const { web, client } = deps;
  const guildId = web.guildId;

  const draftFor = (visitor: Signed, slug: string): Record<string, string> =>
    publicStore.getWebDraft(guildId, visitor.session.gtawId, visitor.character.id, slug)?.answers ??
    startingAnswers(visitor.session.username);

  /** The page that says why this character can't apply, instead of a form. */
  const blocked = (c: Context, position: PublicPosition, reason: string) =>
    kit.frame(
      c,
      { title: `Apply — ${position.name}`, path: `/apply/${position.slug}`, noindex: true },
      <section class="wrap page-head narrow">
        <p class="eyebrow">Application · {position.name}</p>
        <h1>Not just now</h1>
        <div class="card">
          <p>{reason}</p>
          <div class="actions">
            <a class="btn ghost" href="/characters?next=%2Fpositions">
              Switch character
            </a>
            <a class="btn primary" href="/my-applications">
              My applications
            </a>
          </div>
        </div>
      </section>,
    );

  const form = (
    c: Context,
    visitor: Signed,
    position: PublicPosition,
    values: Record<string, string>,
    errors: Record<string, string>,
  ) => {
    const config = store.getConfig(guildId);
    const problems = Object.keys(errors).length;
    return kit.frame(
      c,
      { title: `Apply — ${position.name}`, path: `/apply/${position.slug}`, noindex: true },
      <section class="wrap page-head">
        <p class="eyebrow">Application · {position.name}</p>
        <h1>Apply as {characterName(visitor.character)}</h1>
        <Steps at={1} />
        {problems > 0 ? (
          <div class="flash bad inline-flash" role="alert">
            {problems === 1 ? "One answer needs" : `${problems} answers need`} another look. They're marked below.
          </div>
        ) : null}
        <div class="form-layout">
          <form method="post" action={`/apply/${position.slug}`} novalidate>
            <input type="hidden" name="_csrf" value={visitor.session.csrfToken} />
            <fieldset>
              <legend>Who's applying</legend>
              <div class="row2">
                <div class="field">
                  <label for="first">First name</label>
                  <input id="first" type="text" value={visitor.character.firstname} readonly />
                </div>
                <div class="field">
                  <label for="last">Surname</label>
                  <input id="last" type="text" value={visitor.character.lastname} readonly />
                </div>
              </div>
              <p class="hint">
                From your GTA:World character, so it can't be changed here.{" "}
                <a href={`/characters?next=${encodeURIComponent(`/apply/${position.slug}`)}`}>Apply as someone else</a>
              </p>
            </fieldset>
            {webGroups(position).map((group) => (
              <fieldset>
                <legend>{group.legend}</legend>
                <div class="row2">
                  {group.questions.map((question) => (
                    <FieldFor
                      question={question}
                      config={config}
                      position={position}
                      value={values[question.id] ?? ""}
                      error={errors[question.id]}
                    />
                  ))}
                </div>
              </fieldset>
            ))}
            <div class="actions">
              <button class="btn ghost" type="submit" name="do" value="save">
                Save draft
              </button>
              <button class="btn primary" type="submit" name="do" value="review">
                Review →
              </button>
            </div>
          </form>
          <Aside position={position} />
        </div>
      </section>,
    );
  };

  /** Everything common to the routes below: the position, the visitor, and whether they may. */
  const begin = (c: Context, suffix = ""): { position: PublicPosition; visitor: Signed } | Response | Promise<Response> => {
    const position = publicPosition(guildId, c.req.param("slug") ?? "");
    if (!position) return kit.notFound(c);
    const visitor = needCharacter(c, deps, `/apply/${position.slug}${suffix}`);
    if (visitor instanceof Response) return visitor;
    const blocker = blockerFor(store.getConfig(guildId), guildId, position, visitor.character, visitor.link?.userId ?? null);
    if (blocker) return blocked(c, position, blocker);
    return { position, visitor };
  };

  app.get("/apply/:slug", async (c) => {
    const position = publicPosition(guildId, c.req.param("slug"));
    if (!position) return kit.notFound(c);

    // Not signed in: say what happens next, rather than bouncing straight to GTA:World.
    if (!readVisitor(c, web)) {
      return kit.frame(
        c,
        { title: `Apply — ${position.name}`, path: `/apply/${position.slug}`, noindex: true },
        <section class="wrap page-head narrow">
          <p class="eyebrow">Application · {position.name}</p>
          <h1>Sign in to apply</h1>
          <p class="lead muted">
            Applications are made as one of your GTA:World characters. Sign in, choose who's applying, and fill in one
            short form — you can save it and come back.
          </p>
          {deps.gtawEnabled ? (
            <a class="btn gtaw" href={`/auth/login?for=site&next=${encodeURIComponent(`/apply/${position.slug}`)}`}>
              <span class="pip">GW</span> Sign in with GTA:World
            </a>
          ) : (
            <div class="card">Applying on the website isn't open yet. You can apply in our Discord server.</div>
          )}
        </section>,
      );
    }

    const started = await begin(c);
    if (started instanceof Response) return started;
    const { position: found, visitor } = started;
    return form(c, visitor, found, draftFor(visitor, found.slug), {});
  });

  app.post("/apply/:slug", async (c) => {
    const started = await begin(c);
    if (started instanceof Response) return started;
    const { position, visitor } = started;

    const body = await c.req.parseBody();
    const problem = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (problem) {
      setFlash(c, web, { tone: "bad", lines: [problem] });
      return c.redirect(`/apply/${position.slug}`);
    }

    // Whatever they typed is kept, right or wrong, so nothing is lost.
    const answers: Record<string, string> = {};
    for (const question of webQuestions(position)) {
      const value = body[question.id];
      answers[question.id] = typeof value === "string" ? value.slice(0, (question.maxLength ?? 500) + 200) : "";
    }
    publicStore.saveWebDraft({
      guildId,
      gtawId: visitor.session.gtawId,
      characterId: visitor.character.id,
      position: position.slug,
      answers,
    });

    if (field(body, "do") !== "review") {
      setFlash(c, web, { tone: "ok", lines: ["Draft saved. Come back to it any time from My applications."] });
      return c.redirect(`/apply/${position.slug}`);
    }

    const checked = checkAnswers(store.getConfig(guildId), position, answers);
    if (Object.keys(checked.errors).length > 0) {
      c.status(422);
      return form(c, visitor, position, answers, checked.errors);
    }
    return c.redirect(`/apply/${position.slug}/review`);
  });

  app.get("/apply/:slug/review", async (c) => {
    const started = await begin(c, "/review");
    if (started instanceof Response) return started;
    const { position, visitor } = started;

    const answers = draftFor(visitor, position.slug);
    const config = store.getConfig(guildId);
    const checked = checkAnswers(config, position, answers);
    if (Object.keys(checked.errors).length > 0) {
      c.status(422);
      return form(c, visitor, position, answers, checked.errors);
    }

    const next = `/apply/${position.slug}/review`;
    return kit.frame(
      c,
      { title: `Review — ${position.name}`, path: `/apply/${position.slug}`, noindex: true },
      <section class="wrap page-head">
        <p class="eyebrow">Application · {position.name}</p>
        <h1>Read it through</h1>
        <Steps at={2} />
        <div class="form-layout">
          <div>
            <div class="card">
              <dl class="answers">
                <dt>Name</dt>
                <dd>{characterName(visitor.character)}</dd>
                <dt>Position</dt>
                <dd>{position.name}</dd>
                {webQuestions(position).map((question) => (
                  <>
                    <dt>{question.label}</dt>
                    <dd>{checked.values[question.id] || <span class="muted">—</span>}</dd>
                  </>
                ))}
              </dl>
            </div>
            {visitor.link ? (
              <form method="post" action={`/apply/${position.slug}/submit`} class="actions">
                <input type="hidden" name="_csrf" value={visitor.session.csrfToken} />
                <a class="btn ghost" href={`/apply/${position.slug}`}>
                  ← Change something
                </a>
                <button class="btn primary" type="submit">
                  Send application
                </button>
              </form>
            ) : (
              <div class="callout">
                <p>
                  <strong>One last step before this can be sent:</strong> link your Discord account. Human Resources
                  talk to applicants in our Discord server, so they need to know which account is yours. Your answers
                  are saved while you do.
                </p>
                <div class="actions">
                  <a class="btn ghost" href={`/apply/${position.slug}`}>
                    ← Change something
                  </a>
                  <a class="btn primary" href={`/link-discord?next=${encodeURIComponent(next)}`}>
                    Link Discord
                  </a>
                </div>
              </div>
            )}
          </div>
          <Aside position={position} />
        </div>
      </section>,
    );
  });

  app.post("/apply/:slug/submit", async (c) => {
    const started = await begin(c, "/review");
    if (started instanceof Response) return started;
    const { position, visitor } = started;

    const body = await c.req.parseBody();
    const problem = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (problem) {
      setFlash(c, web, { tone: "bad", lines: [problem] });
      return c.redirect(`/apply/${position.slug}/review`);
    }

    const key = `${visitor.session.gtawId}:${visitor.character.id}`;
    if (sending.has(key)) {
      setFlash(c, web, { tone: "ok", lines: ["That's already on its way."] });
      return c.redirect("/my-applications");
    }

    sending.add(key);
    try {
      const result = await submitWebApplication(client, {
        guildId,
        slug: position.slug,
        gtawId: visitor.session.gtawId,
        username: visitor.session.username,
        character: visitor.character,
        link: visitor.link,
        answers: draftFor(visitor, position.slug),
      });
      if (!result.ok) {
        setFlash(c, web, { tone: "bad", lines: [result.reason] });
        return c.redirect(`/apply/${position.slug}/review`);
      }
      setFlash(c, web, { tone: "ok", lines: result.notes });
      return c.redirect(`/my-applications#a${result.value.id}`);
    } finally {
      sending.delete(key);
    }
  });
}
