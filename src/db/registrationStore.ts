import { getDatabase } from "./schema.js";
import { rowsWithIds } from "./byIds.js";

/**
 * Paid sign-ups on the website: a market event, say, with an entry fee.
 *
 * A registration is made on the dashboard and shown on a page by its
 * Registration section, which names it by its slug. Somebody signed in with
 * GTA:World enters as one of their characters, and is sent to a Fleeca link
 * made for their entry alone; when the bank reports that link paid, the entry
 * is paid. Every link an entry is given is kept, so a payment is always known
 * to be that entry's, and never mistaken for a donation.
 */

export interface Registration {
  id: number;
  guildId: string;
  /** What a page's Registration section names it by, like `harvest-fair`. */
  slug: string;
  title: string;
  fee: number;
  /** Paid entries at most, or null for no limit. */
  capacity: number | null;
  /** The event it's for, if any. */
  shiftId: number | null;
  open: boolean;
  /** Whether businesses can ask to sponsor it, where a page has a Sponsor form section for it. */
  sponsorsOpen: boolean;
  /** The least a sponsor gives, or null for whatever they offer. */
  sponsorMin: number | null;
  /** How many sponsors can have a booth, or null for no limit. */
  booths: number | null;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  removedAt: number | null;
}

interface RegistrationDbRow {
  id: number;
  guild_id: string;
  slug: string;
  title: string;
  fee: number;
  capacity: number | null;
  shift_id: number | null;
  open: number;
  sponsors_open: number;
  sponsor_min: number | null;
  booths: number | null;
  created_by: string;
  created_at: number;
  updated_at: number;
  removed_at: number | null;
}

function toRegistration(row: RegistrationDbRow): Registration {
  return {
    id: row.id,
    guildId: row.guild_id,
    slug: row.slug,
    title: row.title,
    fee: row.fee,
    capacity: row.capacity,
    shiftId: row.shift_id,
    open: row.open === 1,
    sponsorsOpen: row.sponsors_open === 1,
    sponsorMin: row.sponsor_min,
    booths: row.booths,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    removedAt: row.removed_at,
  };
}

export interface RegistrationFields {
  slug: string;
  title: string;
  fee: number;
  capacity: number | null;
  shiftId: number | null;
  open: boolean;
  sponsorsOpen: boolean;
  sponsorMin: number | null;
  booths: number | null;
}

export function createRegistration(input: RegistrationFields & { guildId: string; createdBy: string }): Registration {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO registrations
         (guild_id, slug, title, fee, capacity, shift_id, open, sponsors_open, sponsor_min, booths, created_by,
          created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.guildId,
      input.slug,
      input.title,
      input.fee,
      input.capacity,
      input.shiftId,
      input.open ? 1 : 0,
      input.sponsorsOpen ? 1 : 0,
      input.sponsorMin,
      input.booths,
      input.createdBy,
      now,
      now,
    );
  return getRegistration(Number(result.lastInsertRowid))!;
}

export function getRegistration(id: number): Registration | null {
  const row = getDatabase().prepare("SELECT * FROM registrations WHERE id = ?").get(id) as
    | RegistrationDbRow
    | undefined;
  return row ? toRegistration(row) : null;
}

/** The one a slug names, unless it's been taken off the list. */
export function registrationBySlug(guildId: string, slug: string): Registration | null {
  const row = getDatabase()
    .prepare("SELECT * FROM registrations WHERE guild_id = ? AND slug = ? AND removed_at IS NULL")
    .get(guildId, slug) as RegistrationDbRow | undefined;
  return row ? toRegistration(row) : null;
}

/** Every one still on the list, newest first. */
export function listRegistrations(guildId: string): Registration[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM registrations WHERE guild_id = ? AND removed_at IS NULL ORDER BY id DESC")
      .all(guildId) as RegistrationDbRow[]
  ).map(toRegistration);
}

/** How many have ever been made, taken off the list or not: zero only before the first. */
export function countEverMade(guildId: string): number {
  return (
    getDatabase().prepare("SELECT COUNT(*) AS n FROM registrations WHERE guild_id = ?").get(guildId) as { n: number }
  ).n;
}

export function updateRegistration(id: number, fields: RegistrationFields): Registration | null {
  getDatabase()
    .prepare(
      `UPDATE registrations
         SET slug = ?, title = ?, fee = ?, capacity = ?, shift_id = ?, open = ?, sponsors_open = ?, sponsor_min = ?,
             booths = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      fields.slug,
      fields.title,
      fields.fee,
      fields.capacity,
      fields.shiftId,
      fields.open ? 1 : 0,
      fields.sponsorsOpen ? 1 : 0,
      fields.sponsorMin,
      fields.booths,
      Date.now(),
      id,
    );
  return getRegistration(id);
}

/** Off the list. Its entries and payments stay, and a payment still settles. */
export function removeRegistration(id: number): void {
  getDatabase().prepare("UPDATE registrations SET removed_at = ?, open = 0 WHERE id = ?").run(Date.now(), id);
}

// --- Entries --------------------------------------------------------------------

export type EntryStatus = "unpaid" | "paid" | "cancelled";

export const ENTRY_STATUS_META: Record<EntryStatus, { label: string; emoji: string }> = {
  unpaid: { label: "Not paid yet", emoji: "⏳" },
  paid: { label: "Paid", emoji: "✅" },
  cancelled: { label: "Cancelled", emoji: "⛔" },
};

export interface RegistrationEntry {
  id: number;
  registrationId: number;
  guildId: string;
  gtawId: number;
  characterId: number;
  /** The character's name, as it was when they entered. */
  name: string;
  /** The Discord account their GTA:World account is linked to, if any. */
  userId: string | null;
  phone: string | null;
  notes: string | null;
  status: EntryStatus;
  /** Given in the order entries are paid, from 1. */
  number: number | null;
  paidAt: number | null;
  paidAmount: number | null;
  /** Through the bank's link, or marked by hand by staff. */
  paidHow: "fleeca" | "hand" | null;
  /** Who the bank says paid. */
  payerName: string | null;
  /** The member of staff who marked it paid by hand, or cancelled it. */
  markedBy: string | null;
  createdAt: number;
  updatedAt: number;
}

interface EntryDbRow {
  id: number;
  registration_id: number;
  guild_id: string;
  gtaw_id: number;
  character_id: number;
  name: string;
  user_id: string | null;
  phone: string | null;
  notes: string | null;
  status: string;
  number: number | null;
  paid_at: number | null;
  paid_amount: number | null;
  paid_how: string | null;
  payer_name: string | null;
  marked_by: string | null;
  created_at: number;
  updated_at: number;
}

function toEntry(row: EntryDbRow): RegistrationEntry {
  return {
    id: row.id,
    registrationId: row.registration_id,
    guildId: row.guild_id,
    gtawId: row.gtaw_id,
    characterId: row.character_id,
    name: row.name,
    userId: row.user_id,
    phone: row.phone,
    notes: row.notes,
    status: row.status === "paid" || row.status === "cancelled" ? row.status : "unpaid",
    number: row.number,
    paidAt: row.paid_at,
    paidAmount: row.paid_amount,
    paidHow: row.paid_how === "fleeca" || row.paid_how === "hand" ? row.paid_how : null,
    payerName: row.payer_name,
    markedBy: row.marked_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getEntry(id: number): RegistrationEntry | null {
  const row = getDatabase().prepare("SELECT * FROM registration_entries WHERE id = ?").get(id) as
    | EntryDbRow
    | undefined;
  return row ? toEntry(row) : null;
}

/** A character's entry, in whatever state. */
export function entryFor(registrationId: number, characterId: number): RegistrationEntry | null {
  const row = getDatabase()
    .prepare("SELECT * FROM registration_entries WHERE registration_id = ? AND character_id = ?")
    .get(registrationId, characterId) as EntryDbRow | undefined;
  return row ? toEntry(row) : null;
}

/** Every entry: paid ones by number, then the rest by when they entered. */
export function listEntries(registrationId: number): RegistrationEntry[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM registration_entries WHERE registration_id = ?
         ORDER BY CASE status WHEN 'paid' THEN 0 WHEN 'unpaid' THEN 1 ELSE 2 END, number, created_at, id`,
      )
      .all(registrationId) as EntryDbRow[]
  ).map(toEntry);
}

export interface EntryCounts {
  paid: number;
  unpaid: number;
  /** Money taken for paid entries. */
  taken: number;
}

export function countsFor(registrationId: number): EntryCounts {
  const row = getDatabase()
    .prepare(
      `SELECT
         COALESCE(SUM(status = 'paid'), 0) AS paid,
         COALESCE(SUM(status = 'unpaid'), 0) AS unpaid,
         COALESCE(SUM(CASE WHEN status = 'paid' THEN paid_amount ELSE 0 END), 0) AS taken
       FROM registration_entries WHERE registration_id = ?`,
    )
    .get(registrationId) as { paid: number; unpaid: number; taken: number };
  return { paid: row.paid, unpaid: row.unpaid, taken: row.taken };
}

/**
 * A new entry, or one cancelled before brought back, with whatever they've
 * typed this time, waiting for payment. One cancelled after paying was
 * refunded, or should have been, so it pays again: what it paid before is
 * cleared off it, and stays on its payment links.
 */
export function upsertEntry(input: {
  registrationId: number;
  guildId: string;
  gtawId: number;
  characterId: number;
  name: string;
  userId: string | null;
  phone: string | null;
  notes: string | null;
}): RegistrationEntry {
  const now = Date.now();
  getDatabase()
    .prepare(
      `INSERT INTO registration_entries
         (registration_id, guild_id, gtaw_id, character_id, name, user_id, phone, notes, created_at, updated_at)
       VALUES (@registrationId, @guildId, @gtawId, @characterId, @name, @userId, @phone, @notes, @now, @now)
       ON CONFLICT (registration_id, character_id) DO UPDATE SET
         name = excluded.name, user_id = excluded.user_id, phone = excluded.phone, notes = excluded.notes,
         status = CASE status WHEN 'cancelled' THEN 'unpaid' ELSE status END,
         paid_at = CASE status WHEN 'cancelled' THEN NULL ELSE paid_at END,
         paid_amount = CASE status WHEN 'cancelled' THEN NULL ELSE paid_amount END,
         paid_how = CASE status WHEN 'cancelled' THEN NULL ELSE paid_how END,
         payer_name = CASE status WHEN 'cancelled' THEN NULL ELSE payer_name END,
         marked_by = CASE status WHEN 'cancelled' THEN NULL ELSE marked_by END,
         updated_at = excluded.updated_at`,
    )
    .run({ ...input, now });
  return entryFor(input.registrationId, input.characterId)!;
}

/**
 * Paid: given the next number, unless it had one from before it was
 * cancelled. Done in one go, so two payments landing together can't be given
 * the same number.
 */
export function markEntryPaid(
  id: number,
  paid: { at: number; amount: number; how: "fleeca" | "hand"; payerName: string | null; markedBy: string | null },
): RegistrationEntry | null {
  const db = getDatabase();
  db.transaction(() => {
    const entry = db.prepare("SELECT registration_id, number FROM registration_entries WHERE id = ?").get(id) as
      | { registration_id: number; number: number | null }
      | undefined;
    if (!entry) return;
    const number =
      entry.number ??
      (
        db
          .prepare("SELECT COALESCE(MAX(number), 0) + 1 AS next FROM registration_entries WHERE registration_id = ?")
          .get(entry.registration_id) as { next: number }
      ).next;
    db.prepare(
      `UPDATE registration_entries
         SET status = 'paid', number = ?, paid_at = ?, paid_amount = ?, paid_how = ?, payer_name = ?, marked_by = ?,
             updated_at = ?
       WHERE id = ?`,
    ).run(number, paid.at, paid.amount, paid.how, paid.payerName, paid.markedBy, Date.now(), id);
  })();
  return getEntry(id);
}

/** Cancelled. Anything paid stays recorded against it, for a refund. */
export function cancelEntry(id: number, by: string | null): RegistrationEntry | null {
  getDatabase()
    .prepare("UPDATE registration_entries SET status = 'cancelled', marked_by = ?, updated_at = ? WHERE id = ?")
    .run(by, Date.now(), id);
  return getEntry(id);
}

// --- Payment links ----------------------------------------------------------------

export interface EntryPayment {
  paymentId: string;
  entryId: number;
  guildId: string;
  link: string;
  amount: number;
  createdAt: number;
  paidAt: number | null;
}

interface PaymentDbRow {
  payment_id: string;
  entry_id: number;
  guild_id: string;
  link: string;
  amount: number;
  created_at: number;
  paid_at: number | null;
}

function toPayment(row: PaymentDbRow): EntryPayment {
  return {
    paymentId: row.payment_id,
    entryId: row.entry_id,
    guildId: row.guild_id,
    link: row.link,
    amount: row.amount,
    createdAt: row.created_at,
    paidAt: row.paid_at,
  };
}

export function addPayment(input: { paymentId: string; entryId: number; guildId: string; link: string; amount: number }): void {
  getDatabase()
    .prepare(
      `INSERT OR IGNORE INTO registration_payments (payment_id, entry_id, guild_id, link, amount, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(input.paymentId, input.entryId, input.guildId, input.link, input.amount, Date.now());
}

/** The newest link made for an entry, if any. */
export function latestPayment(entryId: number): EntryPayment | null {
  const row = getDatabase()
    .prepare("SELECT * FROM registration_payments WHERE entry_id = ? ORDER BY created_at DESC LIMIT 1")
    .get(entryId) as PaymentDbRow | undefined;
  return row ? toPayment(row) : null;
}

/** The links made for entries, in any server, among these payment ids. */
export function entryPaymentsWithIds(ids: readonly string[]): Map<string, EntryPayment> {
  return new Map(
    rowsWithIds<PaymentDbRow>("registration_payments", "payment_id", ids).map((row) => [row.payment_id, toPayment(row)]),
  );
}

/** With what the bank says was paid. False if it was already marked. */
export function markPaymentPaid(paymentId: string, paidAt: number, amount: number): boolean {
  return (
    getDatabase()
      .prepare("UPDATE registration_payments SET paid_at = ?, amount = ? WHERE payment_id = ? AND paid_at IS NULL")
      .run(paidAt, amount, paymentId).changes > 0
  );
}

/**
 * Whether a link made lately is still unpaid: worth reading the bank for even
 * where nobody watches donations. Older than a week, it's taken as abandoned.
 */
export function anyRecentUnpaidEntries(): boolean {
  return Boolean(
    getDatabase()
      .prepare("SELECT 1 FROM registration_payments WHERE paid_at IS NULL AND created_at > ? LIMIT 1")
      .get(Date.now() - 7 * 24 * 60 * 60 * 1000),
  );
}
