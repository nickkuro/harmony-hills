import { randomBytes } from "node:crypto";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type Client,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "./db/store.js";
import * as mail from "./db/mailStore.js";
import type { Importance, ItemWithMessage, Mailbox, MailMessage, Recipient } from "./db/mailStore.js";
import { logAction } from "./audit.js";
import { normaliseName, recordName } from "./characters.js";
import { env } from "./config.js";
import { formatMoment } from "./dates.js";
import { isBoardPosition, isPositionName } from "./positions.js";
import { fail, ok, type OpResult } from "./ops/types.js";
import { blockFor } from "./ops/hiringBlocks.js";
import * as partners from "./db/partnerStore.js";
import * as agencyMembers from "./db/agencyMemberStore.js";
import { EMPLOYMENT_STATUS_META, type ApplicationRow, type GtawCharacterRef, type GuildConfig } from "./types.js";

/**
 * In-character mail, kept the way Outlook keeps it.
 *
 * Nothing here is real email: it's letters between characters, held on our
 * own site. Staff get `first.last@<our domain>` on the dashboard, teams share
 * mailboxes like `hr@`, opened by position, and people from outside, on the
 * website, get an address of their own on a general domain.
 *
 * A message is stored once, and each mailbox it reaches gets its own copy (an
 * item) to file, flag, read or delete. Names and addresses on a message are
 * as they stood when it was written, like a letter's.
 */

// --- Folders -----------------------------------------------------------------

export type StandardFolder = "inbox" | "drafts" | "sent" | "archive" | "deleted";

export const STANDARD_FOLDERS: { key: StandardFolder; label: string }[] = [
  { key: "inbox", label: "Inbox" },
  { key: "drafts", label: "Drafts" },
  { key: "sent", label: "Sent Items" },
  { key: "archive", label: "Archive" },
  { key: "deleted", label: "Deleted Items" },
];

/** Copies left in Deleted Items go for good after this long. */
export const DELETED_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

const FOLDER_NAME_MAX = 40;
const FOLDERS_MAX = 30;

/** A folder key as it's written in a URL: a standard one, or `f<id>` for a mailbox's own. */
export function folderKey(raw: string, mailboxId: number): string | null {
  if (STANDARD_FOLDERS.some((folder) => folder.key === raw)) return raw;
  const own = /^f(\d+)$/.exec(raw);
  if (!own) return null;
  const folder = mail.getFolder(Number(own[1]));
  return folder && folder.mailboxId === mailboxId ? `f:${folder.id}` : null;
}

/** The other way: a stored folder key as it goes in a URL. */
export function folderSlug(key: string): string {
  return key.startsWith("f:") ? `f${key.slice(2)}` : key;
}

export function folderLabel(key: string): string {
  const standard = STANDARD_FOLDERS.find((folder) => folder.key === key);
  if (standard) return standard.label;
  const folder = key.startsWith("f:") ? mail.getFolder(Number(key.slice(2))) : null;
  return folder?.name ?? "Folder";
}

// --- Addresses ---------------------------------------------------------------

/**
 * The domain after staff and team addresses: the one set, or the
 * organisation's name as one, `harmonyhills.com`. Not the website's:
 * that's a listing on somebody else's site.
 */
export function staffDomain(config: GuildConfig): string {
  if (config.mailDomain.trim()) return config.mailDomain.trim().toLowerCase();
  const slug = normaliseName(config.organisationName).replace(/ /g, "");
  return `${slug || "market"}.com`;
}

/** The domain after everybody else's. */
export function guestDomain(config: GuildConfig): string {
  return (config.mailGuestDomain.trim() || "mail.sa").toLowerCase();
}

/** `elena.rousseau`, from "Elena Rousseau". */
export function localPart(name: string): string {
  return normaliseName(name).split(" ").filter(Boolean).join(".") || "mail";
}

/** The first free address for a name: `elena.rousseau@`, then `elena.rousseau.2@`, and so on. */
export function freeAddress(guildId: string, local: string, domain: string): string {
  let address = `${local}@${domain}`;
  for (let n = 2; mail.addressTaken(guildId, address); n += 1) address = `${local}.${n}@${domain}`;
  return address;
}

const LOCAL_PART = /^[a-z0-9](?:[a-z0-9._-]{0,38}[a-z0-9])?$/;
const DOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** "Elena Rousseau <elena.rousseau@…>", the way a mail client writes somebody. */
export function nameAndAddress(name: string, address: string): string {
  return `${name} <${address}>`;
}

// --- Mailboxes ---------------------------------------------------------------

const isFormer = (record: ApplicationRow) => EMPLOYMENT_STATUS_META[record.employmentStatus].former;

/**
 * A staff file's mailbox, opened if it has none. Null for a file with no name
 * yet, which has nothing to put before the @, or one that has left.
 */
export function ensureStaffMailbox(record: ApplicationRow): Mailbox | null {
  const box = staffMailboxFor(record);
  if (box && record.gtawCharacterId !== null) adoptVisitorMailbox(box, record.gtawCharacterId);
  return box;
}

/**
 * A staff member who wrote from the website before it knew they were staff
 * did it from a visitor's mailbox, so what they sent, and the replies, sat
 * where they never look. Once their file knows their character, that mailbox's
 * mail moves into their staff one. A reply to the old address still finds them
 * by name.
 */
function adoptVisitorMailbox(box: Mailbox, characterId: number): void {
  const visitor = mail.mailboxForCharacter(box.guildId, characterId);
  if (!visitor || visitor.id === box.id || visitor.agencyMemberId !== null) return;
  mail.mergeMailbox(visitor.id, box.id);
}

function staffMailboxFor(record: ApplicationRow): Mailbox | null {
  const existing = mail.mailboxForApplication(record.id);
  const name = recordName(record);
  if (record.status !== "accepted" || isFormer(record)) {
    if (existing && !existing.closedAt) mail.updateMailbox(existing.id, { closedAt: Date.now() });
    return null;
  }
  if (existing) {
    const patch: Parameters<typeof mail.updateMailbox>[1] = {};
    if (existing.closedAt) patch.closedAt = null;
    if (name && existing.displayName !== name) patch.displayName = name;
    if (existing.userId !== record.userId) patch.userId = record.userId;
    if (record.gtawCharacterId && existing.characterId !== record.gtawCharacterId) patch.characterId = record.gtawCharacterId;
    if (Object.keys(patch).length > 0) mail.updateMailbox(existing.id, patch);
    return mail.getMailbox(existing.id);
  }
  if (!name) return null;
  const config = store.getConfig(record.guildId);
  return mail.createMailbox({
    guildId: record.guildId,
    kind: "person",
    address: freeAddress(record.guildId, localPart(name), staffDomain(config)),
    displayName: name,
    applicationId: record.id,
    characterId: record.gtawCharacterId,
    userId: record.userId,
  });
}

/** Every file on the books gets a mailbox; everybody who's left has theirs closed. */
export function ensureStaffMailboxes(guildId: string): void {
  for (const record of store.getRoster(guildId)) ensureStaffMailbox(record);
  realignAddresses(guildId);
}

/**
 * Every address on the domain it belongs on: staff and teams on ours,
 * everybody else on the general one. What's before the @ stays. Run after a
 * domain changes, and every sweep, so an address never sits on an old one.
 */
export function realignAddresses(guildId: string): number {
  const config = store.getConfig(guildId);
  const ours = staffDomain(config);
  const theirs = guestDomain(config);
  let moved = 0;
  for (const box of mail.listMailboxes(guildId)) {
    const [local, domain] = box.address.split("@") as [string, string];
    const wanted = box.kind !== "person" || box.applicationId !== null ? ours : theirs;
    if (domain === wanted) continue;
    mail.updateMailbox(box.id, { address: freeAddress(guildId, local, wanted) });
    moved += 1;
  }
  return moved;
}

// --- Mailboxes from outside --------------------------------------------------

/** As the website writes it (see `characterName` in src/public/session.ts). */
const characterName = (character: GtawCharacterRef) =>
  `${character.firstname} ${character.lastname}`.trim() || `Character ${character.id}`;

/** Somebody's mailbox from outside, opened on a general domain. */
function openOutsider(
  guildId: string,
  name: string,
  owner: { characterId?: number | null; agencyMemberId?: number | null; userId?: string | null },
): Mailbox {
  return mail.createMailbox({
    guildId,
    kind: "person",
    address: freeAddress(guildId, localPart(name), guestDomain(store.getConfig(guildId))),
    displayName: name,
    characterId: owner.characterId ?? null,
    agencyMemberId: owner.agencyMemberId ?? null,
    userId: owner.userId ?? null,
  });
}

/**
 * A character's mailbox on the website, opened on their first visit.
 *
 * An agency member on file already has one, opened for them so staff could
 * write first: it's theirs once they sign in as the character of that name,
 * through the same Discord account they're on file with.
 */
export function ensureVisitorMailbox(guildId: string, character: GtawCharacterRef, userId: string | null): Mailbox {
  const name = characterName(character);
  const existing = mail.mailboxForCharacter(guildId, character.id);
  if (existing) {
    const patch: Parameters<typeof mail.updateMailbox>[1] = {};
    if (userId && existing.userId !== userId) patch.userId = userId;
    if (existing.closedAt) patch.closedAt = null;
    if (Object.keys(patch).length) mail.updateMailbox(existing.id, patch);
    return mail.getMailbox(existing.id)!;
  }
  if (userId) {
    const wanted = normaliseName(name);
    for (const member of agencyMembers.listMembers(guildId)) {
      if (member.userId !== userId || normaliseName(member.name) !== wanted) continue;
      const theirs = mail.mailboxForAgencyMember(member.id);
      if (theirs && theirs.characterId === null) {
        mail.updateMailbox(theirs.id, { characterId: character.id, userId, closedAt: null });
        return mail.getMailbox(theirs.id)!;
      }
    }
  }
  return openOutsider(guildId, name, { characterId: character.id, userId });
}

/**
 * Partners' characters and agency members on file get a mailbox before they
 * ever visit, so staff can write to them first.
 */
export function ensureOutsiderMailboxes(guildId: string): void {
  for (const partner of partners.listPartners(guildId)) {
    for (const member of partners.membersOf(partner.id)) {
      if (!mail.mailboxForCharacter(guildId, member.characterId)) {
        openOutsider(guildId, member.name, { characterId: member.characterId });
      }
    }
  }
  for (const member of agencyMembers.listMembers(guildId)) {
    if (!mail.mailboxForAgencyMember(member.id)) {
      openOutsider(guildId, member.name, { agencyMemberId: member.id, userId: member.userId });
    }
  }
}

/** Who's reading, for deciding what they may open. */
export interface MailReader {
  /** Their own staff file, as the character they're acting as. */
  record: ApplicationRow | null;
  /** The board and Config open every team mailbox. */
  admin: boolean;
}

export function canOpen(reader: MailReader, box: Mailbox): boolean {
  if (box.kind === "person") return reader.record !== null && box.applicationId === reader.record.id;
  // A distribution group has no inbox of its own: what's sent to it is in its members'.
  if (box.kind === "group") return false;
  if (reader.admin) return true;
  const position = reader.record && !isFormer(reader.record) ? reader.record.currentPosition : null;
  return position !== null && mail.positionsFor(box.id).includes(position);
}

/** The mailboxes somebody may open on the dashboard: their own, then their teams'. */
export function mailboxesFor(guildId: string, reader: MailReader): Mailbox[] {
  const own = reader.record ? ensureStaffMailbox(reader.record) : null;
  const teams = mail.listMailboxes(guildId, { kind: "shared" }).filter((box) => canOpen(reader, box));
  return [...(own ? [own] : []), ...teams];
}

// --- Distribution groups -----------------------------------------------------

/** The positions somebody on the books holds now: their main one, and a second job. */
function heldPositions(record: ApplicationRow): string[] {
  if (isFormer(record) || record.status !== "accepted") return [];
  return [record.currentPosition, record.alsoPosition].filter((one): one is string => Boolean(one));
}

/**
 * Whose mailboxes a group delivers to now: everybody on the books in its
 * positions (or everybody, for EVERYONE), each once, opening a mailbox for
 * anybody who hasn't one yet.
 */
export function groupMembers(group: Mailbox): Mailbox[] {
  const { members } = mail.groupRules(group.id);
  if (members.length === 0) return [];
  const everyone = members.includes(mail.EVERYONE);
  const boxes = new Map<number, Mailbox>();
  for (const record of store.getRoster(group.guildId)) {
    const held = heldPositions(record);
    if (held.length === 0 || !(everyone || held.some((position) => members.includes(position)))) continue;
    const box = ensureStaffMailbox(record);
    if (box && !box.closedAt) boxes.set(box.id, box);
  }
  return [...boxes.values()];
}

/**
 * Whether the person writing may send to a group: a position in its senders
 * (or anybody on the books, for EVERYONE), or the board, who always may.
 * Nobody writing from outside, on the website, ever may.
 */
export function maySendToGroup(group: Mailbox, userId: string | null, rules: SenderRules): boolean {
  if (rules.outsider || !userId) return false;
  const { senders } = mail.groupRules(group.id);
  const config = store.getConfig(group.guildId);
  const held = store
    .getRoster(group.guildId)
    .filter((record) => record.userId === userId)
    .flatMap(heldPositions);
  if (held.some((position) => isBoardPosition(config, position))) return true;
  if (senders.includes(mail.EVERYONE)) return held.length > 0;
  return held.some((position) => senders.includes(position));
}

/** "the board" or "General Manager, Human Resources and the board", for saying who may write. */
export function groupSendersText(group: Mailbox): string {
  const { senders } = mail.groupRules(group.id);
  if (senders.includes(mail.EVERYONE)) return "anybody on the books";
  return senders.length === 0 ? "the board" : `${senders.join(", ")} and the board`;
}

// --- Recipients --------------------------------------------------------------

/** Who may write to whom: staff to anybody, outsiders to staff and teams only. */
export interface SenderRules {
  outsider: boolean;
}

const RECIPIENTS_MAX = 20;
const OUTSIDER_RECIPIENTS_MAX = 5;
const OUTSIDER_SENDS_PER_DAY = 20;
const SUBJECT_MAX = 150;
const BODY_MAX = 10_000;

/** Somebody an outsider may write to: our staff and teams. */
const isOurs = (box: Mailbox) => box.kind === "shared" || box.applicationId !== null;

/** The pieces of a To or Cc line: `;` or `,` between them, as Outlook takes either. */
function splitLine(line: string): string[] {
  return line
    .split(/[;,\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

type Resolved = { ok: true; box: Mailbox } | { ok: false; reason: string };

/** One name or address, read the way a mail client reads it. */
function resolveOne(guildId: string, token: string, directory: Mailbox[]): Resolved {
  const angled = /<([^>]+)>/.exec(token);
  const wanted = (angled ? angled[1]! : token).trim().toLowerCase();
  if (wanted.includes("@")) {
    const box = mail.getMailboxByAddress(guildId, wanted);
    if (box) return { ok: true, box };
    // "Name <old@address>", from a reply to mail sent before an address
    // moved: the name still finds them.
    const named = angled ? token.slice(0, angled.index).trim() : "";
    if (named) return resolveOne(guildId, named, directory);
    return { ok: false, reason: `There's no mailbox at ${wanted}.` };
  }
  const name = normaliseName(wanted);
  if (!name) return { ok: false, reason: `"${token}" isn't a name or an address.` };
  const open = directory.filter((box) => !box.closedAt);
  const exact = open.filter((box) => normaliseName(box.displayName) === name || box.address.split("@")[0] === wanted);
  if (exact.length === 1) return { ok: true, box: exact[0]! };
  if (exact.length > 1) {
    return {
      ok: false,
      reason: `More than one ${token}: use their address, ${exact.map((box) => box.address).join(" or ")}.`,
    };
  }
  const near = open.filter((box) => normaliseName(box.displayName).includes(name)).slice(0, 3);
  return {
    ok: false,
    reason: near.length
      ? `Nobody's called ${token}. Did you mean ${near.map((box) => nameAndAddress(box.displayName, box.address)).join(", or ")}?`
      : `Nobody's called ${token}.`,
  };
}

/** Everybody a sender can find in the address book: groups only for those who may write to them. */
export function addressBook(guildId: string, rules: SenderRules, userId: string | null = null): Mailbox[] {
  return mail
    .listMailboxes(guildId, { open: true })
    .filter((box) => (box.kind === "group" ? maySendToGroup(box, userId, rules) : !rules.outsider || isOurs(box)));
}

/**
 * A To and a Cc line, read into mailboxes. Refused whole if any of it can't
 * be read, with every reason, so nothing goes to half the people meant.
 */
export function resolveRecipients(
  guildId: string,
  lines: { to: string; cc: string },
  rules: SenderRules,
  userId: string | null = null,
): OpResult<Recipient[]> {
  const directory = mail.listMailboxes(guildId);
  const recipients: Recipient[] = [];
  const problems: string[] = [];
  for (const [line, cc] of [
    [lines.to, false],
    [lines.cc, true],
  ] as const) {
    for (const token of splitLine(line)) {
      const found = resolveOne(guildId, token, directory);
      if (!found.ok) {
        problems.push(found.reason);
        continue;
      }
      if (found.box.kind === "group" && !maySendToGroup(found.box, userId, rules)) {
        problems.push(
          rules.outsider
            ? `You can only write to our staff and teams, not ${found.box.displayName}.`
            : `Only ${groupSendersText(found.box)} can write to ${found.box.displayName} (${found.box.address}). Take it off to send to the rest.`,
        );
        continue;
      }
      if (rules.outsider && !isOurs(found.box)) {
        problems.push(`You can only write to our staff and teams, not ${found.box.displayName}.`);
        continue;
      }
      if (recipients.some((recipient) => recipient.mailboxId === found.box.id)) continue;
      recipients.push({ mailboxId: found.box.id, name: found.box.displayName, address: found.box.address, cc });
    }
  }
  if (problems.length > 0) return fail(problems.join(" "));
  if (recipients.filter((recipient) => !recipient.cc).length === 0) return fail("Put somebody on the To line.");
  const max = rules.outsider ? OUTSIDER_RECIPIENTS_MAX : RECIPIENTS_MAX;
  if (recipients.length > max) return fail(`That's ${recipients.length} people: ${max} at most on one message.`);
  return ok(recipients);
}

/** A To or Cc line written back out, for a draft or a reply. */
export function recipientLine(recipients: Recipient[], cc: boolean): string {
  return recipients
    .filter((recipient) => recipient.cc === cc)
    .map((recipient) => (recipient.address ? nameAndAddress(recipient.name, recipient.address) : recipient.name))
    .join("; ");
}

// --- Writing -----------------------------------------------------------------

export interface Composed {
  to: string;
  cc: string;
  subject: string;
  body: string;
  importance: Importance;
  /** The message this answers, for the thread. */
  inReplyTo: number | null;
  /** The draft this was, if it was one: the sender's copy of it. */
  draftItemId: number | null;
}

/** Who actually wrote it, and under what rules. */
export interface Writer {
  userId: string | null;
  rules: SenderRules;
}

function newThreadKey(): string {
  return randomBytes(9).toString("base64url");
}

function cleanSubject(subject: string): string {
  return subject.replace(/\s+/g, " ").trim().slice(0, SUBJECT_MAX);
}

/** The draft being sent or saved again, if it's really this mailbox's draft. */
function draftOf(box: Mailbox, itemId: number | null): ItemWithMessage | null {
  if (!itemId) return null;
  const item = mail.getItem(itemId);
  return item && item.mailboxId === box.id && item.folder === "drafts" && item.message.sentAt === null ? item : null;
}

/** The thread a reply joins: the original's, if this mailbox holds it. */
function threadOf(box: Mailbox, inReplyTo: number | null): { key: string; inReplyTo: number | null } {
  const original = inReplyTo ? mail.itemFor(box.id, inReplyTo) : null;
  return original ? { key: original.message.threadKey, inReplyTo: original.message.id } : { key: newThreadKey(), inReplyTo: null };
}

/** Saves a draft. Recipients nobody could find are kept as typed, to fix later. */
export function saveDraft(box: Mailbox, input: Composed, writer: Writer): OpResult<ItemWithMessage> {
  if (box.closedAt) return fail("This mailbox is closed.");
  const directory = mail.listMailboxes(box.guildId);
  const recipients: Recipient[] = [];
  for (const [line, cc] of [
    [input.to, false],
    [input.cc, true],
  ] as const) {
    for (const token of splitLine(line)) {
      const found = resolveOne(box.guildId, token, directory);
      recipients.push(
        found.ok
          ? { mailboxId: found.box.id, name: found.box.displayName, address: found.box.address, cc }
          : { mailboxId: 0, name: token, address: "", cc },
      );
    }
  }
  const subject = cleanSubject(input.subject);
  const body = input.body.slice(0, BODY_MAX);
  const draft = draftOf(box, input.draftItemId);
  if (draft) {
    mail.updateMessage(draft.messageId, {
      recipients,
      subject,
      body,
      importance: input.importance,
      sentAt: null,
      writtenByUserId: writer.userId,
    });
    return ok(mail.getItem(draft.id)!, ["Draft saved."]);
  }
  const thread = threadOf(box, input.inReplyTo);
  const message = mail.insertMessage({
    guildId: box.guildId,
    threadKey: thread.key,
    inReplyTo: thread.inReplyTo,
    fromMailboxId: box.id,
    fromName: box.displayName,
    fromAddress: box.address,
    recipients,
    subject,
    body,
    importance: input.importance,
    writtenByUserId: writer.userId,
    sentAt: null,
  });
  const item = mail.addItem(box.id, message.id, "drafts", { read: true, alerted: true });
  return ok(mail.getItem(item.id)!, ["Draft saved."]);
}

/**
 * Sends a message: the sender keeps it in Sent Items, and everybody on it gets
 * a copy in their Inbox. A mailbox that's been closed sends a delivery failure
 * back instead, the way a mail server would.
 */
export function send(client: Client | null, box: Mailbox, input: Composed, writer: Writer): OpResult<MailMessage> {
  if (box.closedAt) return fail("This mailbox is closed.");
  const subject = cleanSubject(input.subject);
  const body = input.body.trim();
  if (!subject && !body) return fail("Write something first: a subject or a message.");
  if (input.body.length > BODY_MAX) return fail(`That's ${input.body.length} characters: ${BODY_MAX} at most.`);
  if (writer.rules.outsider) {
    // Somebody we won't hire, or have banned, doesn't write to us either.
    if (blockFor(box.guildId, { userId: writer.userId, characterId: box.characterId, name: box.displayName })) {
      return fail("Your mail can't be sent to us.");
    }
    if (mail.sentSince(box.id, Date.now() - 86_400_000) >= OUTSIDER_SENDS_PER_DAY) {
      return fail(`That's ${OUTSIDER_SENDS_PER_DAY} messages today, the most in a day. Try again tomorrow.`);
    }
  }
  const resolved = resolveRecipients(box.guildId, { to: input.to, cc: input.cc }, writer.rules, writer.userId);
  if (!resolved.ok) return resolved;
  const recipients = resolved.value;

  const now = Date.now();
  const draft = draftOf(box, input.draftItemId);
  let message: MailMessage;
  if (draft) {
    mail.updateMessage(draft.messageId, {
      recipients,
      subject: subject || "(no subject)",
      body,
      importance: input.importance,
      sentAt: now,
      writtenByUserId: writer.userId,
    });
    mail.moveItems([draft.id], "sent");
    message = mail.getMessage(draft.messageId)!;
  } else {
    const thread = threadOf(box, input.inReplyTo);
    message = mail.insertMessage({
      guildId: box.guildId,
      threadKey: thread.key,
      inReplyTo: thread.inReplyTo,
      fromMailboxId: box.id,
      fromName: box.displayName,
      fromAddress: box.address,
      recipients,
      subject: subject || "(no subject)",
      body,
      importance: input.importance,
      writtenByUserId: writer.userId,
      sentAt: now,
    });
    mail.addItem(box.id, message.id, "sent", { read: true, alerted: true });
  }

  const failed: Recipient[] = [];
  // Each mailbox gets the message once, however many ways it was addressed:
  // directly, and through a group or two. The sender's own box keeps its Sent copy.
  const delivered = new Set<number>([box.id]);
  const deliver = (target: Mailbox) => {
    if (delivered.has(target.id)) return;
    delivered.add(target.id);
    mail.addItem(target.id, message.id, "inbox");
  };
  const reached: string[] = [];
  for (const recipient of recipients) {
    const target = mail.getMailbox(recipient.mailboxId);
    if (!target || target.closedAt) {
      failed.push(recipient);
      continue;
    }
    if (target.kind === "group") {
      const members = groupMembers(target);
      members.forEach(deliver);
      reached.push(`${target.displayName} (${members.length === 1 ? "1 person" : `${members.length} people`})`);
      continue;
    }
    deliver(target);
  }
  if (failed.length > 0) bounce(box, message, failed);

  if (box.kind === "shared" && writer.userId && client) {
    logAction(client, {
      guildId: box.guildId,
      actorId: writer.userId,
      action: "mail.send",
      summary: `Sent mail as ${box.address}`,
      level: "minor",
      target: box.address,
    });
  }

  const sentTo = recipients.length - failed.length;
  return ok(message, [
    sentTo > 0 ? `✉️ Sent to ${sentTo === 1 ? recipients.find((r) => !failed.includes(r))!.name : `${sentTo} people`}.` : "Not delivered.",
    ...(reached.length > 0 ? [`Delivered through ${reached.join(" and ")}.`] : []),
    ...(failed.length > 0 ? [`${failed.map((r) => r.name).join(", ")} couldn't be reached: see your Inbox.`] : []),
  ]);
}

/** A delivery failure, back to the sender, for mailboxes that have closed. */
function bounce(box: Mailbox, original: MailMessage, failed: Recipient[]): void {
  const config = store.getConfig(box.guildId);
  const domain = staffDomain(config);
  const notice = mail.insertMessage({
    guildId: box.guildId,
    threadKey: original.threadKey,
    inReplyTo: original.id,
    fromMailboxId: 0,
    fromName: "Mail Delivery System",
    fromAddress: `postmaster@${domain}`,
    recipients: [{ mailboxId: box.id, name: box.displayName, address: box.address, cc: false }],
    subject: `Undeliverable: ${original.subject}`,
    body: [
      "Your message couldn't be delivered to:",
      "",
      ...failed.map((recipient) => `- **${recipient.name}** (${recipient.address}): this mailbox is closed. They may no longer be with ${config.organisationName}.`),
      "",
      `-# Sent ${formatMoment(original.sentAt ?? Date.now())} UTC · Subject: ${original.subject}`,
    ].join("\n"),
    importance: "normal",
    writtenByUserId: null,
    sentAt: Date.now() + 1,
  });
  mail.addItem(box.id, notice.id, "inbox");
}

// --- Replying and forwarding -------------------------------------------------

export type ComposeMode = "new" | "reply" | "replyall" | "forward" | "draft";

function prefixed(prefix: "RE" | "FW", subject: string): string {
  const bare = subject.replace(/^((re|fw|fwd)\s*:\s*)+/i, "");
  return cleanSubject(`${prefix}: ${bare}`);
}

/** The earlier message, quoted under the header a mail client puts on it. */
function quoted(message: MailMessage): string {
  const to = recipientLine(message.recipients, false);
  const cc = recipientLine(message.recipients, true);
  return [
    "",
    "",
    "———",
    `**From:** ${nameAndAddress(message.fromName, message.fromAddress)}`,
    `**Sent:** ${formatMoment(message.sentAt ?? message.createdAt)} UTC`,
    `**To:** ${to || "—"}`,
    ...(cc ? [`**Cc:** ${cc}`] : []),
    `**Subject:** ${message.subject}`,
    "",
    ...message.body.split("\n").map((line) => `> ${line}`),
  ].join("\n");
}

/** What the compose form starts with: a fresh message, a reply, a forward, or a draft. */
export function composeStart(
  box: Mailbox,
  mode: ComposeMode,
  item: ItemWithMessage | null,
): Composed {
  const signature = box.signature ? `\n\n${box.signature}` : "";
  const blank: Composed = {
    to: "",
    cc: "",
    subject: "",
    body: signature,
    importance: "normal",
    inReplyTo: null,
    draftItemId: null,
  };
  if (!item || mode === "new") return blank;
  const message = item.message;
  if (mode === "draft") {
    return {
      to: recipientLine(message.recipients, false),
      cc: recipientLine(message.recipients, true),
      subject: message.subject,
      body: message.body,
      importance: message.importance,
      inReplyTo: message.inReplyTo,
      draftItemId: item.id,
    };
  }
  if (mode === "forward") {
    return { ...blank, subject: prefixed("FW", message.subject), body: `${signature}${quoted(message)}`, inReplyTo: message.id };
  }
  const mine = message.fromMailboxId === box.id;
  // Answering your own sent message goes to the people it went to.
  const sender = mine
    ? recipientLine(message.recipients, false)
    : message.fromMailboxId === 0
      ? ""
      : nameAndAddress(message.fromName, message.fromAddress);
  const others = (cc: boolean) =>
    message.recipients.filter((recipient) => recipient.cc === cc && recipient.mailboxId !== box.id);
  const to =
    mode === "replyall" && !mine
      ? [sender, recipientLine(others(false), false)].filter(Boolean).join("; ")
      : sender;
  return {
    ...blank,
    to,
    cc: mode === "replyall" ? recipientLine(others(true), true) : "",
    subject: prefixed("RE", message.subject),
    body: `${signature}${quoted(message)}`,
    inReplyTo: message.id,
  };
}

// --- Filing ------------------------------------------------------------------

export type ItemAction = "read" | "unread" | "flag" | "unflag" | "archive" | "delete" | "restore" | "move";

/**
 * Something done to some of a mailbox's messages. Ids that aren't this
 * mailbox's are left alone, so a hand-made form can't reach anybody else's.
 */
export function actOn(box: Mailbox, ids: number[], action: ItemAction, target?: string): OpResult<number> {
  const items = mail.itemsIn(box.id, ids);
  if (items.length === 0) return fail("Pick a message first.");
  const all = items.map((item) => item.id);
  const many = (n: number, what: string) => `${n === 1 ? "Message" : `${n} messages`} ${what}.`;
  switch (action) {
    case "read":
    case "unread":
      mail.setRead(all, action === "read");
      return ok(items.length, [many(items.length, `marked ${action}`)]);
    case "flag":
    case "unflag":
      mail.setFlag(all, action === "flag");
      return ok(items.length, [many(items.length, action === "flag" ? "flagged" : "unflagged")]);
    case "archive":
      mail.moveItems(all, "archive");
      return ok(items.length, [many(items.length, "archived")]);
    case "delete": {
      // Deleting from Deleted Items, or a draft, is for good; anything else is a move.
      const gone = items.filter((item) => item.folder === "deleted" || item.folder === "drafts").map((item) => item.id);
      const binned = all.filter((id) => !gone.includes(id));
      if (gone.length) mail.removeItems(gone);
      if (binned.length) mail.moveItems(binned, "deleted");
      return ok(items.length, [
        ...(binned.length ? [many(binned.length, "moved to Deleted Items")] : []),
        ...(gone.length ? [many(gone.length, "deleted for good")] : []),
      ]);
    }
    case "restore": {
      for (const item of items) {
        const message = mail.getMessage(item.messageId);
        mail.moveItems([item.id], message && message.fromMailboxId === box.id && message.sentAt ? "sent" : "inbox");
      }
      return ok(items.length, [many(items.length, "restored")]);
    }
    case "move": {
      const folder = target ? folderKey(target, box.id) : null;
      if (!folder || folder === "drafts") return fail("Pick a folder to move it to.");
      mail.moveItems(all, folder);
      return ok(items.length, [many(items.length, `moved to ${folderLabel(folder)}`)]);
    }
  }
}

/** Empties Deleted Items, for good. */
export function emptyDeleted(box: Mailbox): OpResult<number> {
  const ids = mail.listItems(box.id, "deleted", { limit: 10_000 }).map((item) => item.id);
  if (ids.length === 0) return fail("Deleted Items is already empty.");
  mail.removeItems(ids);
  return ok(ids.length, [`Deleted Items emptied: ${ids.length === 1 ? "1 message" : `${ids.length} messages`} gone for good.`]);
}

export function createFolder(box: Mailbox, name: string): OpResult<mail.MailFolder> {
  const clean = name.replace(/\s+/g, " ").trim();
  if (!clean) return fail("Give the folder a name.");
  if (clean.length > FOLDER_NAME_MAX) return fail(`Keep the name to ${FOLDER_NAME_MAX} characters.`);
  const existing = mail.listFolders(box.id);
  if (existing.length >= FOLDERS_MAX) return fail(`That's ${FOLDERS_MAX} folders, the most a mailbox keeps.`);
  const taken = [...STANDARD_FOLDERS.map((folder) => folder.label), ...existing.map((folder) => folder.name)];
  if (taken.some((other) => other.toLowerCase() === clean.toLowerCase())) return fail(`There's already a folder called ${clean}.`);
  return ok(mail.createFolder(box.id, clean), [`Folder **${clean}** made.`]);
}

export function renameFolder(box: Mailbox, folderId: number, name: string): OpResult<null> {
  const folder = mail.getFolder(folderId);
  if (!folder || folder.mailboxId !== box.id) return fail("That folder isn't here.");
  const clean = name.replace(/\s+/g, " ").trim();
  if (!clean) return fail("Give the folder a name.");
  if (clean.length > FOLDER_NAME_MAX) return fail(`Keep the name to ${FOLDER_NAME_MAX} characters.`);
  const taken = [
    ...STANDARD_FOLDERS.map((other) => other.label),
    ...mail.listFolders(box.id).filter((other) => other.id !== folder.id).map((other) => other.name),
  ];
  if (taken.some((other) => other.toLowerCase() === clean.toLowerCase())) return fail(`There's already a folder called ${clean}.`);
  mail.renameFolder(folder.id, clean);
  return ok(null, [`Folder renamed to **${clean}**.`]);
}

export function deleteFolder(box: Mailbox, folderId: number): OpResult<null> {
  const folder = mail.getFolder(folderId);
  if (!folder || folder.mailboxId !== box.id) return fail("That folder isn't here.");
  mail.deleteFolder(folder);
  return ok(null, [`Folder **${folder.name}** deleted. What was in it is back in the Inbox.`]);
}

/** Opening a message reads it. */
export function openItem(box: Mailbox, itemId: number): ItemWithMessage | null {
  const item = mail.getItem(itemId);
  if (!item || item.mailboxId !== box.id) return null;
  if (!item.readAt) mail.setRead([item.id], true);
  return mail.getItem(item.id);
}

// --- Settings ----------------------------------------------------------------

export function saveMailboxSettings(box: Mailbox, input: { signature: string; notify: boolean }): OpResult<null> {
  const signature = input.signature.trim();
  if (signature.length > 500) return fail("Keep the signature to 500 characters.");
  mail.updateMailbox(box.id, { signature: signature || null, notify: input.notify });
  return ok(null, ["Mailbox settings saved."]);
}

/**
 * The two domains, and every address moved onto the new one. A team or
 * person's address keeps what's before the @.
 */
export function setDomains(
  client: Client | null,
  actorId: string,
  guildId: string,
  input: { staff: string; guest: string },
): OpResult<null> {
  const staff = input.staff.trim().toLowerCase();
  const guest = input.guest.trim().toLowerCase();
  if (staff && !DOMAIN.test(staff)) return fail(`${staff} isn't a domain: something like harmonyhills.com.`);
  if (!DOMAIN.test(guest)) return fail(`${guest || "That"} isn't a domain: something like mail.sa.`);
  const before = store.getConfig(guildId);
  const oldStaff = staffDomain(before);
  const oldGuest = guestDomain(before);
  const after = { ...before, mailDomain: staff, mailGuestDomain: guest };
  const newStaff = staffDomain(after);
  if (newStaff === guest) return fail("Staff and everybody else need different domains.");
  if (oldStaff === newStaff && oldGuest === guest && before.mailDomain === staff) return fail("Nothing to change.");

  store.updateConfig(guildId, { mailDomain: staff, mailGuestDomain: guest });
  realignAddresses(guildId);
  if (client) {
    logAction(client, {
      guildId,
      actorId,
      action: "mail.domains",
      summary: `Set the mail domains to ${newStaff} and ${guest}`,
      level: "important",
      target: "Mail",
    });
  }
  return ok(null, [`Staff mail is now @${newStaff}, and everybody else's @${guest}.`]);
}

export interface TeamInput {
  local: string;
  displayName: string;
  positions: string[];
  alertChannelId: string;
}

function checkTeam(guildId: string, input: TeamInput): OpResult<TeamInput> {
  const local = input.local.trim().toLowerCase();
  if (!LOCAL_PART.test(local)) return fail("The address before the @ takes letters, numbers, dots, dashes and underscores.");
  const displayName = input.displayName.replace(/\s+/g, " ").trim();
  if (!displayName || displayName.length > 60) return fail("Give the mailbox a name, up to 60 characters.");
  const config = store.getConfig(guildId);
  const unknown = input.positions.filter((position) => !isPositionName(config, position));
  if (unknown.length) return fail(`${unknown.join(", ")} isn't a position.`);
  const channel = input.alertChannelId.trim();
  if (channel && !/^\d{17,20}$/.test(channel)) return fail("The channel needs to be a channel ID, or left empty.");
  return ok({ local, displayName, positions: [...new Set(input.positions)], alertChannelId: channel });
}

export function createTeamMailbox(client: Client | null, actorId: string, guildId: string, input: TeamInput): OpResult<Mailbox> {
  const checked = checkTeam(guildId, input);
  if (!checked.ok) return checked;
  const address = `${checked.value.local}@${staffDomain(store.getConfig(guildId))}`;
  if (mail.addressTaken(guildId, address)) return fail(`${address} is already somebody's.`);
  const box = mail.createMailbox({ guildId, kind: "shared", address, displayName: checked.value.displayName });
  mail.setPositions(box.id, checked.value.positions);
  mail.updateMailbox(box.id, { alertChannelId: checked.value.alertChannelId || null });
  if (client) {
    logAction(client, {
      guildId,
      actorId,
      action: "mail.team.create",
      summary: `Opened the team mailbox ${address}`,
      level: "important",
      target: address,
    });
  }
  return ok(mail.getMailbox(box.id)!, [`📫 **${box.displayName}** opened at ${address}.`]);
}

export function updateTeamMailbox(
  client: Client | null,
  actorId: string,
  box: Mailbox,
  input: TeamInput,
): OpResult<null> {
  if (box.kind !== "shared") return fail("That isn't a team mailbox.");
  const checked = checkTeam(box.guildId, input);
  if (!checked.ok) return checked;
  const domain = box.address.split("@")[1]!;
  const address = `${checked.value.local}@${domain}`;
  if (address !== box.address && mail.addressTaken(box.guildId, address)) return fail(`${address} is already somebody's.`);
  mail.updateMailbox(box.id, {
    address,
    displayName: checked.value.displayName,
    alertChannelId: checked.value.alertChannelId || null,
  });
  mail.setPositions(box.id, checked.value.positions);
  if (client) {
    logAction(client, {
      guildId: box.guildId,
      actorId,
      action: "mail.team.update",
      summary: `Changed the team mailbox ${address}`,
      level: "minor",
      target: address,
    });
  }
  return ok(null, [`**${checked.value.displayName}** saved.`]);
}

export function deleteTeamMailbox(client: Client | null, actorId: string, box: Mailbox): OpResult<null> {
  if (box.kind !== "shared") return fail("That isn't a team mailbox.");
  mail.deleteMailbox(box.id);
  if (client) {
    logAction(client, {
      guildId: box.guildId,
      actorId,
      action: "mail.team.delete",
      summary: `Deleted the team mailbox ${box.address}`,
      level: "important",
      target: box.address,
    });
  }
  return ok(null, [`**${box.displayName}** deleted, with its mail.`]);
}

// --- Distribution groups, set up ---------------------------------------------

export interface GroupInput {
  local: string;
  displayName: string;
  /** Positions it goes to, or EVERYONE. */
  members: string[];
  /** Positions that may write to it, or EVERYONE. The board always may. */
  senders: string[];
}

function checkGroup(guildId: string, input: GroupInput): OpResult<GroupInput> {
  const local = input.local.trim().toLowerCase();
  if (!LOCAL_PART.test(local)) return fail("The address before the @ takes letters, numbers, dots, dashes and underscores.");
  const displayName = input.displayName.replace(/\s+/g, " ").trim();
  if (!displayName || displayName.length > 60) return fail("Give the group a name, up to 60 characters.");
  const config = store.getConfig(guildId);
  const tidy = (list: string[]) => {
    const unique = [...new Set(list.map((one) => one.trim()).filter(Boolean))];
    return unique.includes(mail.EVERYONE) ? [mail.EVERYONE] : unique;
  };
  const members = tidy(input.members);
  const senders = tidy(input.senders);
  const unknown = [...members, ...senders].filter((position) => position !== mail.EVERYONE && !isPositionName(config, position));
  if (unknown.length) return fail(`${[...new Set(unknown)].join(", ")} isn't a position.`);
  if (members.length === 0) return fail("Pick who it goes to: one position or more, or everybody on the books.");
  return ok({ local, displayName, members, senders });
}

export function createGroup(client: Client | null, actorId: string, guildId: string, input: GroupInput): OpResult<Mailbox> {
  const checked = checkGroup(guildId, input);
  if (!checked.ok) return checked;
  const address = `${checked.value.local}@${staffDomain(store.getConfig(guildId))}`;
  if (mail.addressTaken(guildId, address)) return fail(`${address} is already somebody's.`);
  const box = mail.createMailbox({ guildId, kind: "group", address, displayName: checked.value.displayName });
  mail.setGroupRules(box.id, { members: checked.value.members, senders: checked.value.senders });
  if (client) {
    logAction(client, { guildId, actorId, action: "mail.group.create", summary: `Made the distribution group ${address}`, level: "important", target: address });
  }
  const reach = groupMembers(box).length;
  return ok(box, [`📣 **${box.displayName}** made at ${address}: it reaches ${reach === 1 ? "1 person" : `${reach} people`} now.`]);
}

export function updateGroup(client: Client | null, actorId: string, box: Mailbox, input: GroupInput): OpResult<null> {
  if (box.kind !== "group") return fail("That isn't a distribution group.");
  const checked = checkGroup(box.guildId, input);
  if (!checked.ok) return checked;
  const address = `${checked.value.local}@${box.address.split("@")[1]!}`;
  if (address !== box.address && mail.addressTaken(box.guildId, address)) return fail(`${address} is already somebody's.`);
  mail.updateMailbox(box.id, { address, displayName: checked.value.displayName });
  mail.setGroupRules(box.id, { members: checked.value.members, senders: checked.value.senders });
  if (client) {
    logAction(client, { guildId: box.guildId, actorId, action: "mail.group.update", summary: `Changed the distribution group ${address}`, level: "minor", target: address });
  }
  return ok(null, [`**${checked.value.displayName}** saved.`]);
}

/** Removes a group. What was sent through it stays where it was delivered. */
export function deleteGroup(client: Client | null, actorId: string, box: Mailbox): OpResult<null> {
  if (box.kind !== "group") return fail("That isn't a distribution group.");
  mail.deleteMailbox(box.id);
  if (client) {
    logAction(client, { guildId: box.guildId, actorId, action: "mail.group.delete", summary: `Removed the distribution group ${box.address}`, level: "important", target: box.address });
  }
  return ok(null, [`**${box.displayName}** removed. Mail already sent through it stays in people's inboxes.`]);
}

// --- The minute sweep --------------------------------------------------------

/** Where somebody opens a mailbox: the dashboard for staff and teams, the website for everybody else. */
export function mailboxUrl(box: Mailbox): string | null {
  if (!env.web) return null;
  // A group is read by nobody as itself, so there's nowhere to open it.
  if (box.kind === "group") return null;
  return box.kind === "shared" || box.applicationId !== null
    ? `${env.web.publicUrl}/mail/${box.id}/inbox`
    : `${env.web.publicUrl}/site/mail`;
}

/** The short notice of new mail: who from and what about, never what it says. */
export function alertText(box: Mailbox, items: ItemWithMessage[]): string {
  const shown = items.slice(-5);
  const lines = shown.map(
    (item) =>
      `• **${item.message.fromName}**${item.message.importance === "high" ? " ❗" : ""}: ${item.message.subject || "(no subject)"}`,
  );
  const more = items.length > shown.length ? [`…and ${items.length - shown.length} more.`] : [];
  const head =
    items.length === 1 ? `📧 **New mail** for ${box.address}` : `📧 **${items.length} new messages** for ${box.address}`;
  return [head, ...lines, ...more].join("\n");
}

async function alert(client: Client, box: Mailbox, items: ItemWithMessage[]): Promise<void> {
  const url = mailboxUrl(box);
  const components = url
    ? [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setLabel("Open mail").setURL(url).setStyle(ButtonStyle.Link),
        ),
      ]
    : [];
  const payload = { content: alertText(box, items), components, allowedMentions: { parse: [] as [] } };
  if (box.kind === "shared") {
    if (!box.alertChannelId) return;
    const channel = await client.channels.fetch(box.alertChannelId).catch(() => null);
    if (channel && channel.isTextBased() && !channel.isDMBased()) {
      await (channel as GuildTextBasedChannel).send(payload).catch(() => null);
    }
    return;
  }
  if (!box.notify || !box.userId) return;
  const user = await client.users.fetch(box.userId).catch(() => null);
  await user?.send(payload).catch(() => null);
}

/** Tells everybody about mail they haven't heard about: one message per mailbox. */
export async function sendAlerts(client: Client, guildId: string): Promise<void> {
  const byBox = new Map<number, ItemWithMessage[]>();
  for (const item of mail.unalerted(guildId)) {
    byBox.set(item.mailboxId, [...(byBox.get(item.mailboxId) ?? []), item]);
  }
  for (const [boxId, items] of byBox) {
    // Marked first: a DM that can't be delivered isn't worth trying every minute.
    mail.markAlerted(items.map((item) => item.id));
    const box = mail.getMailbox(boxId);
    if (box) await alert(client, box, items);
  }
}

/** Empties copies that have sat in Deleted Items for 30 days. */
export function purgeDeleted(guildId: string): number {
  const ids = mail.deletedBefore(guildId, Date.now() - DELETED_KEEP_MS);
  if (ids.length) mail.removeItems(ids);
  return ids.length;
}

/** Every minute: mailboxes opened and closed, alerts sent, Deleted Items emptied. */
export async function sweepMail(client: Client): Promise<void> {
  for (const guildId of client.guilds.cache.keys()) {
    ensureStaffMailboxes(guildId);
    ensureOutsiderMailboxes(guildId);
    await sendAlerts(client, guildId);
    purgeDeleted(guildId);
  }
}
