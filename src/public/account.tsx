import type { Context, Hono } from "hono";
import { randomInt } from "node:crypto";
import * as store from "../db/store.js";
import * as publicStore from "../db/publicStore.js";
import { setFlash, field } from "../web/forms.js";
import { namesFor } from "../web/memberNames.js";
import { renderDiscordMarkdown } from "../web/markdown.js";
import { At } from "./times.js";
import { trackLabel } from "../tracks.js";
import { publicPosition } from "./live.js";
import {
  checkPublicCsrf,
  characterName,
  initials,
  readVisitor,
  safeNext,
  type Visitor,
} from "./session.js";
import {
  ownsApplication,
  replyFromWeb,
  stageOf,
  waitingFor,
  withdrawFromWeb,
} from "../ops/webApplications.js";
import { EMPLOYMENT_STATUS_META, STATUS_META, type ApplicationRow, type GtawCharacterRef } from "../types.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * The pages for somebody signed in with GTA:World: which character they are,
 * their Discord link, and the applications they have made.
 */

/** How long a link code lasts. */
const CODE_TTL_MS = 15 * 60_000;
/** No 0/O or 1/I, so a code read off a screen can't be misread. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newLinkCode(): string {
  const pick = () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  const half = () => Array.from({ length: 4 }, pick).join("");
  return `${half()}-${half()}`;
}

/** A signed-in visitor, or the redirect that signs them in first. */
export function needVisitor(c: Context, deps: SiteDeps, next: string): Visitor | Response {
  const visitor = readVisitor(c, deps.web);
  if (visitor) return visitor;
  if (!deps.gtawEnabled) {
    setFlash(c, deps.web, { tone: "bad", lines: ["Signing in with GTA:World isn't switched on yet."] });
    return c.redirect("/");
  }
  return c.redirect(`/auth/login?for=site&next=${encodeURIComponent(next)}`);
}

/** The same, with a character chosen, or the picker. */
export function needCharacter(
  c: Context,
  deps: SiteDeps,
  next: string,
): (Visitor & { character: GtawCharacterRef }) | Response {
  const visitor = needVisitor(c, deps, next);
  if (visitor instanceof Response) return visitor;
  if (!visitor.character) return c.redirect(`/characters?next=${encodeURIComponent(next)}`);
  return visitor as Visitor & { character: GtawCharacterRef };
}

/** Where a character stands with us, for the picker's cards. */
function standing(guildId: string, character: GtawCharacterRef): { text: string; tone: "ok" | "warn" | "" } {
  const record = store.getPersonnelRecordByCharacter(guildId, character.id);
  if (record && !EMPLOYMENT_STATUS_META[record.employmentStatus].former) {
    return { text: `Works here · ${record.currentPosition ?? "Staff"}`, tone: "ok" };
  }
  if (waitingFor(guildId, character.id)) return { text: "Application in review", tone: "warn" };
  return { text: "No application yet", tone: "" };
}

function applicationTitle(application: ApplicationRow): string {
  const answers = store.getAnswerMap(application.id);
  return answers.get("position") || (application.track === "volunteer" ? "Volunteer" : trackLabel(application.track));
}

const STAGES = ["Submitted", "Under review", "Interview", "Decision"];

export function registerAccount(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const { web, client } = deps;
  const guildId = web.guildId;

  // --- Choosing a character -----------------------------------------------

  app.get("/characters", async (c) => {
    const next = safeNext(c.req.query("next"), "/positions");
    const visitor = needVisitor(c, deps, `/characters?next=${encodeURIComponent(next)}`);
    if (visitor instanceof Response) return visitor;

    const characters = visitor.session.characters;
    return kit.frame(
      c,
      { title: "Choose your character", path: "/characters", noindex: true },
      <section class="wrap page-head narrow">
        <p class="eyebrow">Signed in with GTA:World</p>
        <h1>Who is this for?</h1>
        <p class="lead muted">
          Pick the character you're acting as. Their name goes on anything you send exactly as GTA:World has it,
          and you can switch whenever you like.
        </p>
        <div class="who-banner">
          <span class="pip">GW</span>
          <span>
            <strong>{visitor.session.username}</strong>{" "}
            <span class="muted small">
              · GTA:World account · {characters.length} character{characters.length === 1 ? "" : "s"}
            </span>
          </span>
          <a class="small push" href="/auth/logout?site=1">
            Not you? Sign out
          </a>
        </div>
        {characters.length === 0 ? (
          <div class="card empty">
            GTA:World didn't list any characters on this account. Make one on the UCP, then sign in again.
          </div>
        ) : (
          <form method="post" action="/characters" class="chars">
            <input type="hidden" name="_csrf" value={visitor.session.csrfToken} />
            <input type="hidden" name="next" value={next} />
            {characters.map((character) => {
              const name = characterName(character);
              const where = standing(guildId, character);
              const chosen = character.id === visitor.session.characterId;
              return (
                <button type="submit" name="character" value={String(character.id)} class={`card char${chosen ? " selected" : ""}`}>
                  {chosen ? <span class="check" aria-hidden="true">✓</span> : null}
                  <span class="avatar" aria-hidden="true">{initials(name)}</span>
                  <strong class="char-name">{name}</strong>
                  <span class={`tag${where.tone ? ` ${where.tone}` : ""}`}>{where.text}</span>
                  <span class="line">{chosen ? "Chosen · carry on" : "Choose this character"}</span>
                </button>
              );
            })}
          </form>
        )}
      </section>,
    );
  });

  app.post("/characters", async (c) => {
    const visitor = needVisitor(c, deps, "/characters");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const next = safeNext(field(body, "next"), "/positions");

    const problem = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (problem) {
      setFlash(c, web, { tone: "bad", lines: [problem] });
      return c.redirect(`/characters?next=${encodeURIComponent(next)}`);
    }

    const id = Number(field(body, "character"));
    if (!Number.isInteger(id) || !publicStore.choosePublicCharacter(visitor.session.id, id)) {
      setFlash(c, web, { tone: "bad", lines: ["That isn't one of your characters."] });
      return c.redirect(`/characters?next=${encodeURIComponent(next)}`);
    }

    const chosen = visitor.session.characters.find((entry) => entry.id === id)!;
    setFlash(c, web, { tone: "ok", lines: [`You're now acting as ${characterName(chosen)}.`] });
    return c.redirect(next);
  });

  // --- Linking Discord ----------------------------------------------------

  app.get("/link-discord", async (c) => {
    const next = safeNext(c.req.query("next"), "/my-applications");
    const visitor = needVisitor(c, deps, "/link-discord");
    if (visitor instanceof Response) return visitor;
    const config = store.getConfig(guildId);

    if (visitor.link) {
      const user = await client.users.fetch(visitor.link.userId).catch(() => null);
      return kit.frame(
        c,
        { title: "Discord account", path: "/link-discord", noindex: true },
        <section class="wrap page-head narrow">
          <p class="eyebrow">Discord</p>
          <h1>You're linked</h1>
          <div class="card">
            <p>
              Your GTA:World account <strong>{visitor.session.username}</strong> is linked to the Discord account{" "}
              <strong>{user?.username ?? "on file"}</strong>. Applications you send from here arrive in Discord under
              that account, and that's where Human Resources will reach you.
            </p>
            <p class="muted small">Linked the wrong account? Ask a member of staff to disconnect it.</p>
            <a class="btn primary" href={next}>
              Carry on
            </a>
          </div>
        </section>,
      );
    }

    const code =
      publicStore.getLinkCodeFor(guildId, visitor.session.gtawId) ??
      publicStore.saveLinkCode({
        code: newLinkCode(),
        guildId,
        gtawId: visitor.session.gtawId,
        username: visitor.session.username,
        characters: visitor.session.characters,
        expiresAt: Date.now() + CODE_TTL_MS,
      });

    return kit.frame(
      c,
      { title: "Link your Discord", path: "/link-discord", noindex: true },
      <section class="wrap page-head narrow">
        <p class="eyebrow">One last step</p>
        <h1>Link your Discord account</h1>
        <p class="lead muted">
          Everything after an application — your thread with Human Resources, interviews, messages — happens in our
          Discord server, so it needs to know which account is yours. It only takes a moment, and only once.
        </p>
        <ol class="steps-list">
          <li>
            {config.discordInviteUrl && /^https:\/\/\S+$/i.test(config.discordInviteUrl) ? (
              <>
                Join our Discord server: <a href={config.discordInviteUrl}>{config.discordInviteUrl}</a>
              </>
            ) : (
              "Be in our Discord server."
            )}
          </li>
          <li>
            In any channel there, type this and press Enter:
            <div class="code-box">
              <code>/link code:{code.code}</code>
            </div>
            <span class="muted small">The code works once, for the next {Math.max(1, Math.round((code.expiresAt - Date.now()) / 60_000))} minutes.</span>
          </li>
          <li>Come back here and press the button below.</li>
        </ol>
        <div class="actions">
          <form method="post" action="/link-discord/new" class="inline">
            <input type="hidden" name="_csrf" value={visitor.session.csrfToken} />
            <button class="btn ghost" type="submit">
              New code
            </button>
          </form>
          <a class="btn primary" href={`/link-discord?next=${encodeURIComponent(next)}`}>
            I've done it
          </a>
        </div>
      </section>,
    );
  });

  app.post("/link-discord/new", async (c) => {
    const visitor = needVisitor(c, deps, "/link-discord");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const problem = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    if (problem) {
      setFlash(c, web, { tone: "bad", lines: [problem] });
      return c.redirect("/link-discord");
    }
    publicStore.saveLinkCode({
      code: newLinkCode(),
      guildId,
      gtawId: visitor.session.gtawId,
      username: visitor.session.username,
      characters: visitor.session.characters,
      expiresAt: Date.now() + CODE_TTL_MS,
    });
    setFlash(c, web, { tone: "ok", lines: ["Here's a fresh code. The old one no longer works."] });
    return c.redirect("/link-discord");
  });

  // --- My applications ----------------------------------------------------

  app.get("/my-applications", async (c) => {
    const visitor = needCharacter(c, deps, "/my-applications");
    if (visitor instanceof Response) return visitor;

    const name = characterName(visitor.character);
    const applications = publicStore
      .applicationIdsForCharacters(guildId, [visitor.character.id])
      .map((id) => store.getApplication(id))
      .filter((entry): entry is ApplicationRow => entry !== null)
      .filter((entry) => ownsApplication(entry, visitor.session.characters, visitor.link));
    const drafts = publicStore
      .getWebDraftsFor(guildId, visitor.session.gtawId, visitor.character.id)
      .filter((draft) => publicPosition(guildId, draft.position));

    const guild = await client.guilds.fetch(guildId).catch(() => null);
    const staffIds = applications.flatMap((application) => [
      ...store.getReplies(application.id).map((reply) => reply.actorId),
      application.interviewWith,
    ]);
    const names = await namesFor(guild, staffIds);

    return kit.frame(
      c,
      { title: "My applications", path: "/my-applications", noindex: true },
      <section class="wrap page-head narrow">
        <p class="eyebrow">{name}</p>
        <h1>My applications</h1>
        {visitor.session.characters.length > 1 ? (
          <p class="muted">
            Showing {name}'s. <a href="/characters?next=%2Fmy-applications">Switch character</a> to see another's.
          </p>
        ) : null}

        {drafts.map((draft) => {
          const position = publicPosition(guildId, draft.position)!;
          return (
            <div class="card app-card">
              <div class="app-head">
                <div>
                  <h3>{position.name}</h3>
                  <span class="muted small">Not sent yet · last saved <At ms={draft.updatedAt} /></span>
                </div>
                <span class="tag">Draft</span>
              </div>
              <a class="btn primary" href={`/apply/${position.slug}`}>
                Carry on →
              </a>
            </div>
          );
        })}

        {applications.length === 0 && drafts.length === 0 ? (
          <div class="card empty">
            <p>{name} hasn't applied for anything yet.</p>
            <a class="btn primary" href="/positions">
              See open positions
            </a>
          </div>
        ) : null}

        {applications.map((application) => {
          const stage = stageOf(application);
          const meta = STATUS_META[application.status];
          const open = application.state === "submitted" && !meta.terminal;
          const tone = application.status === "accepted" ? "ok" : meta.terminal ? "" : "warn";
          const conversation = [
            ...store.getReplies(application.id).map((reply) => ({
              at: reply.createdAt,
              by: `${names.get(reply.actorId) ?? "Human Resources"}, Human Resources`,
              body: reply.body,
              mine: false,
            })),
            ...publicStore.getApplicantMessages(application.id).map((message) => ({
              at: message.createdAt,
              by: "You",
              // A file sent in Discord with no words.
              body: message.body || (message.attachments.length > 0 ? "*Sent an attachment in Discord.*" : ""),
              mine: true,
            })),
          ].sort((a, b) => a.at - b.at);

          return (
            <article class="card app-card" id={`a${application.id}`}>
              <div class="app-head">
                <div>
                  <h3>
                    {applicationTitle(application)} <span class="muted small">#{application.sequence}</span>
                  </h3>
                  <span class="muted small">
                    Submitted {application.submittedAt ? <At ms={application.submittedAt} /> : "—"}
                  </span>
                </div>
                <span class={`tag${tone ? ` ${tone}` : ""}`}>{meta.label}</span>
              </div>

              <ol class="timeline" aria-label="Progress">
                {STAGES.map((label, index) => (
                  <li class={index < stage || (index === 3 && stage === 3) ? "done" : index === stage ? "now" : ""}>
                    {index === 3 && stage === 3 ? meta.label : label}
                  </li>
                ))}
              </ol>

              {application.interviewAt ? (
                <div class="callout">
                  <strong>Interview</strong> · <At ms={application.interviewAt} />
                  {application.interviewLocation ? ` · ${application.interviewLocation}` : ""}
                  {application.interviewWith ? ` · with ${names.get(application.interviewWith) ?? "Human Resources"}` : ""}
                </div>
              ) : null}

              {application.status === "on_hold" ? (
                <div class="callout">
                  Human Resources have put this on hold and need something from you. Their message is below, and the
                  thread in Discord lets you amend your answers.
                </div>
              ) : null}

              {(() => {
                if (application.status !== "denied") return null;
                // Said once: a [denied] letter already gives it in the messages.
                const reason = store
                  .getStatusHistory(application.id)
                  .filter((entry) => entry.toStatus === "denied" && entry.note)
                  .at(-1)?.note;
                if (!reason || conversation.some((message) => message.body.includes(reason))) return null;
                return (
                  <div class="callout">
                    <strong>Why</strong>
                    <div class="prose" dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(reason) }} />
                  </div>
                );
              })()}

              {conversation.length > 0 ? <h4>Messages</h4> : null}
              {conversation.map((message) => (
                <div class={`msg${message.mine ? " mine" : ""}`}>
                  <div class="by">
                    {message.by} · <At ms={message.at} />
                  </div>
                  <div class="prose" dangerouslySetInnerHTML={{ __html: renderDiscordMarkdown(message.body) }} />
                </div>
              ))}

              {open ? (
                <form method="post" action={`/my-applications/${application.id}/reply`}>
                  <input type="hidden" name="_csrf" value={visitor.session.csrfToken} />
                  <label>
                    Reply
                    <textarea name="body" rows={3} maxlength={1800} required placeholder="Goes straight to Human Resources." />
                  </label>
                  <div class="actions spread">
                    <a class="small" href={`/my-applications/${application.id}/withdraw`}>
                      Withdraw this application
                    </a>
                    <button class="btn primary" type="submit">
                      Send
                    </button>
                  </div>
                </form>
              ) : null}
            </article>
          );
        })}
      </section>,
    );
  });

  /** The application behind a URL, if this visitor may act on it. */
  const own = (c: Context, visitor: Visitor): ApplicationRow | null => {
    const id = Number(c.req.param("id"));
    const application = Number.isInteger(id) ? store.getApplication(id) : null;
    if (!application || application.guildId !== guildId) return null;
    return ownsApplication(application, visitor.session.characters, visitor.link) ? application : null;
  };

  app.post("/my-applications/:id/reply", async (c) => {
    const visitor = needVisitor(c, deps, "/my-applications");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const problem = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    const application = own(c, visitor);
    if (problem || !application) {
      setFlash(c, web, { tone: "bad", lines: [problem ?? "That isn't one of your applications."] });
      return c.redirect("/my-applications");
    }

    const result = await replyFromWeb(client, application, typeof body.body === "string" ? body.body : "");
    setFlash(c, web, result.ok ? { tone: "ok", lines: result.notes } : { tone: "bad", lines: [result.reason] });
    return c.redirect(`/my-applications#a${application.id}`);
  });

  app.get("/my-applications/:id/withdraw", async (c) => {
    const visitor = needVisitor(c, deps, "/my-applications");
    if (visitor instanceof Response) return visitor;
    const application = own(c, visitor);
    if (!application) return kit.notFound(c);

    return kit.frame(
      c,
      { title: "Withdraw your application", path: "/my-applications", noindex: true },
      <section class="wrap page-head narrow">
        <p class="eyebrow">Application #{application.sequence}</p>
        <h1>Withdraw this application?</h1>
        <p class="lead muted">
          Human Resources will stop considering your {applicationTitle(application)} application and its thread will be
          closed. You're welcome to apply again afterwards.
        </p>
        <form method="post" action={`/my-applications/${application.id}/withdraw`} class="actions">
          <input type="hidden" name="_csrf" value={visitor.session.csrfToken} />
          <a class="btn ghost" href="/my-applications">
            Keep it
          </a>
          <button class="btn danger" type="submit">
            Withdraw it
          </button>
        </form>
      </section>,
    );
  });

  app.post("/my-applications/:id/withdraw", async (c) => {
    const visitor = needVisitor(c, deps, "/my-applications");
    if (visitor instanceof Response) return visitor;
    const body = await c.req.parseBody();
    const problem = checkPublicCsrf(c, web, visitor, field(body, "_csrf"));
    const application = own(c, visitor);
    if (problem || !application) {
      setFlash(c, web, { tone: "bad", lines: [problem ?? "That isn't one of your applications."] });
      return c.redirect("/my-applications");
    }

    const result = await withdrawFromWeb(client, application);
    setFlash(c, web, result.ok ? { tone: "ok", lines: result.notes } : { tone: "bad", lines: [result.reason] });
    return c.redirect("/my-applications");
  });
}
