import { getCookie, setCookie } from "hono/cookie";
import type { Context, Hono } from "hono";
import * as store from "../db/store.js";
import * as mailStore from "../db/mailStore.js";
import * as mailOps from "../mail.js";
import { field, fields, setFlash, type FormBody } from "../web/forms.js";
import { MailPage, MailboxOptions, pageOf, viewOf, type MailPlace, type MailSide } from "../web/routes/mail.js";
import { checkPublicCsrf, type Visitor } from "./session.js";
import { needCharacter } from "./account.js";
import { EMPLOYMENT_STATUS_META, type GtawCharacterRef } from "../types.js";
import { backfillCharacters, normaliseName, recordName } from "../characters.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * Mail on the website: for everybody who isn't staff. Visitors, partners'
 * characters and agency members on file get `first.last@` a general domain,
 * the same three panes as the dashboard's, and write to our staff and teams.
 *
 * Signed in with GTA:World, as a character. A character on our books is sent
 * to their staff mailbox on the dashboard instead.
 */

export const MAIL_BASE = "/site/mail";

/** Set when somebody who shares a staff member's name chooses mail on the website anyway. */
const MAIL_HERE_COOKIE = "sh_mail_here";

type Signed = Visitor & { character: GtawCharacterRef };

const OUTSIDER = { outsider: true } as const;

/** Unread in a visitor's Inbox, for the account menu; null with no character yet. */
export function visitorUnread(guildId: string, visitor: Visitor): number | null {
  if (!visitor.character) return null;
  const box = mailStore.mailboxForCharacter(guildId, visitor.character.id);
  return box ? mailStore.unreadInboxes([box.id]) : 0;
}

export function registerMail(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const { web, client } = deps;
  const guildId = web.guildId;

  /** The visitor's own mailbox, or where they should be instead. */
  async function mine(c: Context, next: string): Promise<{ visitor: Signed; box: mailStore.Mailbox } | Response> {
    const visitor = needCharacter(c, deps, next);
    if (visitor instanceof Response) return visitor;
    let record = store.getPersonnelRecordByCharacter(guildId, visitor.character.id);
    // Linked to Discord, but their file was never matched to this character
    // (they linked before it had a name, say): match it now.
    if (!record && visitor.link) {
      backfillCharacters(guildId, visitor.link.userId, visitor.session.characters);
      record = store.getPersonnelRecordByCharacter(guildId, visitor.character.id);
    }
    if (record && !EMPLOYMENT_STATUS_META[record.employmentStatus].former) return c.redirect("/mail");
    // On the books by this name, but the site can't tell it's them: their mail
    // is their staff mailbox, so say so rather than open a second one here.
    // "Use mail on the website" is remembered, for somebody who only shares a name.
    if (c.req.query("anyway") === "1") {
      setCookie(c, MAIL_HERE_COOKIE, "1", { path: MAIL_BASE, httpOnly: true, sameSite: "Lax", secure: web.publicUrl.startsWith("https://"), maxAge: 365 * 86_400 });
    } else if (!visitor.link && getCookie(c, MAIL_HERE_COOKIE) !== "1") {
      const name = normaliseName(`${visitor.character.firstname} ${visitor.character.lastname}`);
      const staff = store
        .getRoster(guildId)
        .find((one) => one.gtawCharacterId === null && !EMPLOYMENT_STATUS_META[one.employmentStatus].former && normaliseName(recordName(one) ?? "") === name);
      if (staff) return staffElsewhere(c, `${visitor.character.firstname} ${visitor.character.lastname}`.trim());
    }
    const box = mailOps.ensureVisitorMailbox(guildId, visitor.character, visitor.link?.userId ?? null);
    return { visitor, box };
  }

  /** Somebody on the books, signed in on the website before it knows it's them. */
  function staffElsewhere(c: Context, name: string): Promise<Response> {
    return kit.frame(
      c,
      { title: "Your mail", path: MAIL_BASE, noindex: true },
      <section class="wrap page-head narrow">
        <p class="eyebrow">Mail</p>
        <h1>Your mail is your staff mailbox</h1>
        <div class="card">
          <p>
            You're on our books as <strong>{name}</strong>, so your mail is in your staff mailbox, on the staff dashboard,
            where your team writes to you and where groups like all-staff reach you.
          </p>
          <p>
            The website can't tell it's you yet, because your GTA:World account isn't linked to your Discord one. Link them
            once and the website takes you straight to your staff mail from then on.
          </p>
          <div class="actions">
            <a class="btn primary" href="/mail">
              Open my staff mail
            </a>
            <a class="btn ghost" href={`/link-discord?next=${encodeURIComponent(MAIL_BASE)}`}>
              Link my Discord account
            </a>
          </div>
          <p class="muted small">
            Not {name} from our team? <a href={`${MAIL_BASE}?anyway=1`}>Use mail on the website</a>.
          </p>
        </div>
      </section>,
    );
  }

  /** Only ever their own: any other mailbox's number takes them to theirs. */
  const theirs = (c: Context, box: mailStore.Mailbox) => Number(c.req.param("box")) === box.id;

  const filterOf = (raw: string | undefined): mailStore.ListFilter =>
    raw === "unread" || raw === "flagged" ? raw : "all";

  const COMPOSE_MODES: mailOps.ComposeMode[] = ["new", "reply", "replyall", "forward", "draft"];

  async function render(
    c: Context,
    visitor: Signed,
    box: mailStore.Mailbox,
    folder: string,
    extra: { side?: (place: MailPlace) => MailSide; refused?: { start: mailOps.Composed; error: string } } = {},
  ): Promise<Response> {
    const place: MailPlace = {
      base: MAIL_BASE,
      box,
      folder,
      filter: filterOf(c.req.query("f")),
      query: (c.req.query("q") ?? "").slice(0, 80),
      view: viewOf(c.req.query("v")),
      page: pageOf(c.req.query("p")),
    };
    const book = mailOps.addressBook(guildId, OUTSIDER);
    const note = "You can write to our staff and our teams, by name or address.";

    let compose: Parameters<typeof MailPage>[0]["compose"] = null;
    let selected: mailStore.ItemWithMessage | null = null;
    let earlier: mailStore.MailMessage[] = [];
    const asked = c.req.query("compose") as mailOps.ComposeMode | undefined;
    if (extra.refused) {
      compose = { mode: extra.refused.start.draftItemId ? "draft" : "new", start: extra.refused.start, token: "", book, note, error: extra.refused.error };
    } else if (!extra.side && asked && COMPOSE_MODES.includes(asked)) {
      const of = c.req.query("of") ? mailStore.getItem(Number(c.req.query("of"))) : null;
      const item = of && of.mailboxId === box.id ? of : null;
      compose = { mode: item ? asked : "new", start: mailOps.composeStart(box, item ? asked : "new", item), token: "", book, note };
    } else if (!extra.side && c.req.query("m")) {
      selected = mailOps.openItem(box, Number(c.req.query("m")));
      if (selected) {
        const at = selected.message.sentAt ?? selected.message.createdAt;
        earlier = mailStore
          .threadFor(box.id, guildId, selected.message.threadKey)
          .filter((message) => message.id !== selected!.messageId && (message.sentAt ?? 0) <= at);
      }
    }

    return kit.frame(
      c,
      { title: selected ? selected.message.subject || "Mail" : "Mail", path: MAIL_BASE, noindex: true },
      <section class="mail-wrap">
        {MailPage({
          place,
          boxes: [box],
          folders: mailStore.listFolders(box.id),
          unread: mailStore.unreadByFolder(box.id),
          counts: mailStore.countByFolder(box.id),
          items: mailStore.listItems(box.id, folder, { filter: place.filter, query: place.query }),
          selected,
          earlier,
          compose,
          csrf: visitor.session.csrfToken,
          setupHref: null,
          side: extra.side ? extra.side(place) : undefined,
          now: Date.now(),
        })}
      </section>,
    );
  }

  app.get(MAIL_BASE, async (c) => {
    const found = await mine(c, MAIL_BASE);
    if (found instanceof Response) return found;
    return c.redirect(`${MAIL_BASE}/${found.box.id}/inbox`);
  });

  app.get(`${MAIL_BASE}/:box/options`, async (c) => {
    const found = await mine(c, MAIL_BASE);
    if (found instanceof Response) return found;
    if (!theirs(c, found.box)) return c.redirect(`${MAIL_BASE}/${found.box.id}/inbox`);
    const csrf = found.visitor.session.csrfToken;
    return render(c, found.visitor, found.box, "inbox", {
      side: (place) => MailboxOptions({ place, csrf, alertsPossible: found.box.userId !== null }),
    });
  });

  app.get(`${MAIL_BASE}/:box/:folder`, async (c) => {
    const found = await mine(c, MAIL_BASE);
    if (found instanceof Response) return found;
    const folder = theirs(c, found.box) ? mailOps.folderKey(c.req.param("folder"), found.box.id) : null;
    if (!folder) return c.redirect(`${MAIL_BASE}/${found.box.id}/inbox`);
    return render(c, found.visitor, found.box, folder);
  });

  /** Back somewhere in their own mailbox. */
  const backTo = (box: mailStore.Mailbox, back: string) =>
    back.startsWith(`${MAIL_BASE}/${box.id}/`) ? back : `${MAIL_BASE}/${box.id}/inbox`;

  /** A form in their mailbox: theirs, the form checked, then the work. */
  function action(
    path: string,
    run: (c: Context, found: { visitor: Signed; box: mailStore.Mailbox }, body: FormBody) => Promise<Response> | Response,
  ) {
    app.post(`${MAIL_BASE}/:box${path}`, async (c) => {
      const found = await mine(c, MAIL_BASE);
      if (found instanceof Response) return found;
      if (!theirs(c, found.box)) return c.redirect(`${MAIL_BASE}/${found.box.id}/inbox`);
      const body = await c.req.parseBody({ all: true });
      const refused = checkPublicCsrf(c, web, found.visitor, field(body, "_csrf"));
      if (refused) {
        setFlash(c, web, { tone: "bad", lines: [refused] });
        return c.redirect(`${MAIL_BASE}/${found.box.id}/inbox`);
      }
      return run(c, found, body);
    });
  }

  const done = (c: Context, result: { ok: true; notes: string[] } | { ok: false; reason: string }, to: string) => {
    setFlash(c, web, { tone: result.ok ? "ok" : "bad", lines: result.ok ? result.notes : [result.reason] });
    return c.redirect(to);
  };

  action("/send", async (c, { visitor, box }, body) => {
    const back = backTo(box, field(body, "back"));
    const input: mailOps.Composed = {
      to: field(body, "to"),
      cc: field(body, "cc"),
      subject: field(body, "subject"),
      body: field(body, "body"),
      importance: field(body, "importance") === "high" ? "high" : "normal",
      inReplyTo: Number(field(body, "in_reply_to")) || null,
      draftItemId: Number(field(body, "draft")) || null,
    };
    const writer: mailOps.Writer = { userId: visitor.link?.userId ?? null, rules: OUTSIDER };
    if (field(body, "do") === "draft") {
      const saved = mailOps.saveDraft(box, input, writer);
      return done(c, saved, saved.ok ? `${MAIL_BASE}/${box.id}/drafts?compose=draft&of=${saved.value.id}` : back);
    }
    const sent = mailOps.send(client, box, input, writer);
    if (!sent.ok) {
      // Straight back, as it was written, with why.
      c.status(400);
      const folder = mailOps.folderKey(back.split("/")[4]?.split("?")[0] ?? "inbox", box.id) ?? "inbox";
      return render(c, visitor, box, folder, { refused: { start: input, error: sent.reason } });
    }
    return done(c, sent, back);
  });

  action("/act", (c, { box }, body) => {
    // A conversation's box carries every message in it, as "12,13,14".
    const ids = fields(body, "ids").flatMap((one) => one.split(",")).map(Number).filter((id) => Number.isInteger(id) && id > 0);
    const verb = field(body, "do") as mailOps.ItemAction;
    const known: mailOps.ItemAction[] = ["read", "unread", "flag", "unflag", "archive", "delete", "restore", "move"];
    const result = known.includes(verb) ? mailOps.actOn(box, ids, verb, field(body, "to")) : { ok: false as const, reason: "Pick what to do." };
    return done(c, result, backTo(box, field(body, "back")));
  });

  action("/folders", (c, { box }, body) => {
    const made = mailOps.createFolder(box, field(body, "name"));
    return done(c, made, made.ok ? `${MAIL_BASE}/${box.id}/f${made.value.id}` : `${MAIL_BASE}/${box.id}/inbox`);
  });
  action("/folders/:id/rename", (c, { box }, body) =>
    done(c, mailOps.renameFolder(box, Number(c.req.param("id")), field(body, "name")), `${MAIL_BASE}/${box.id}/f${c.req.param("id")}`),
  );
  action("/folders/:id/delete", (c, { box }) =>
    done(c, mailOps.deleteFolder(box, Number(c.req.param("id"))), `${MAIL_BASE}/${box.id}/inbox`),
  );
  action("/empty", (c, { box }) => done(c, mailOps.emptyDeleted(box), `${MAIL_BASE}/${box.id}/deleted`));
  action("/options", (c, { box }, body) =>
    done(
      c,
      mailOps.saveMailboxSettings(box, { signature: field(body, "signature"), notify: fields(body, "notify").includes("1") }),
      `${MAIL_BASE}/${box.id}/options`,
    ),
  );
}
