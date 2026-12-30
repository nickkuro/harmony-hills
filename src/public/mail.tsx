import type { Context, Hono } from "hono";
import * as store from "../db/store.js";
import * as mailStore from "../db/mailStore.js";
import * as mailOps from "../mail.js";
import { field, fields, setFlash, type FormBody } from "../web/forms.js";
import { MailPage, MailboxOptions, pageOf, viewOf, type MailPlace, type MailSide } from "../web/routes/mail.js";
import { checkPublicCsrf, type Visitor } from "./session.js";
import { needCharacter } from "./account.js";
import { EMPLOYMENT_STATUS_META, type GtawCharacterRef } from "../types.js";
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
  function mine(c: Context, next: string): { visitor: Signed; box: mailStore.Mailbox } | Response {
    const visitor = needCharacter(c, deps, next);
    if (visitor instanceof Response) return visitor;
    const record = store.getPersonnelRecordByCharacter(guildId, visitor.character.id);
    if (record && !EMPLOYMENT_STATUS_META[record.employmentStatus].former) return c.redirect("/mail");
    const box = mailOps.ensureVisitorMailbox(guildId, visitor.character, visitor.link?.userId ?? null);
    return { visitor, box };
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

  app.get(MAIL_BASE, (c) => {
    const found = mine(c, MAIL_BASE);
    if (found instanceof Response) return found;
    return c.redirect(`${MAIL_BASE}/${found.box.id}/inbox`);
  });

  app.get(`${MAIL_BASE}/:box/options`, async (c) => {
    const found = mine(c, MAIL_BASE);
    if (found instanceof Response) return found;
    if (!theirs(c, found.box)) return c.redirect(`${MAIL_BASE}/${found.box.id}/inbox`);
    const csrf = found.visitor.session.csrfToken;
    return render(c, found.visitor, found.box, "inbox", {
      side: (place) => MailboxOptions({ place, csrf, alertsPossible: found.box.userId !== null }),
    });
  });

  app.get(`${MAIL_BASE}/:box/:folder`, async (c) => {
    const found = mine(c, MAIL_BASE);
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
      const found = mine(c, MAIL_BASE);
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
