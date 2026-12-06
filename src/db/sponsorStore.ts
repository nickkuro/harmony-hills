import { getDatabase } from "./schema.js";
import { rowsWithIds } from "./byIds.js";

/**
 * Sponsors for a registration, like the 5K: a business gives money and gets a
 * booth at the event.
 *
 * A business asks on the website, signed in as the character who speaks for
 * it, offering an amount and saying what it'd do at its booth. Staff approve
 * or decline it on the dashboard. Approved, it pays through a Fleeca link made
 * for it alone, and is a sponsor once the bank says that link was paid.
 */

export type SponsorStatus = "pending" | "approved" | "paid" | "declined" | "withdrawn";

export const SPONSOR_STATUS_META: Record<
  SponsorStatus,
  { label: string; emoji: string; colour: number; theirNote: string }
> = {
  pending: {
    label: "Waiting for us",
    emoji: "⏳",
    colour: 0x3b82f6,
    theirNote: "We've got it, and we'll be in touch.",
  },
  approved: {
    label: "Approved, to pay",
    emoji: "👍",
    colour: 0xf59e0b,
    theirNote: "Approved! Pay to confirm your booth.",
  },
  paid: {
    label: "Sponsor",
    emoji: "🤝",
    colour: 0x16a34a,
    theirNote: "You're a sponsor, and your booth is confirmed. Thank you!",
  },
  declined: {
    label: "Not this time",
    emoji: "⛔",
    colour: 0x6b7280,
    theirNote: "We're not able to take this one on.",
  },
  withdrawn: {
    label: "Withdrawn",
    emoji: "↩️",
    colour: 0x6b7280,
    theirNote: "You withdrew it.",
  },
};

export interface Sponsor {
  id: number;
  registrationId: number;
  guildId: string;
  gtawId: number;
  characterId: number;
  /** The character who asked, for the business. */
  contactName: string;
  /** The Discord account their GTA:World account is linked to, if any. */
  userId: string | null;
  business: string;
  phone: string | null;
  /** What they've offered to give. */
  amount: number;
  /** What they'd do at their booth. */
  booth: string | null;
  notes: string | null;
  status: SponsorStatus;
  /** A line from staff, shown to them. */
  staffNote: string | null;
  handledBy: string | null;
  paidAt: number | null;
  paidAmount: number | null;
  paidHow: "fleeca" | "hand" | null;
  payerName: string | null;
  createdAt: number;
  updatedAt: number;
}

interface SponsorDbRow {
  id: number;
  registration_id: number;
  guild_id: string;
  gtaw_id: number;
  character_id: number;
  contact_name: string;
  user_id: string | null;
  business: string;
  phone: string | null;
  amount: number;
  booth: string | null;
  notes: string | null;
  status: string;
  staff_note: string | null;
  handled_by: string | null;
  paid_at: number | null;
  paid_amount: number | null;
  paid_how: string | null;
  payer_name: string | null;
  created_at: number;
  updated_at: number;
}

const STATUSES: SponsorStatus[] = ["pending", "approved", "paid", "declined", "withdrawn"];

function toSponsor(row: SponsorDbRow): Sponsor {
  return {
    id: row.id,
    registrationId: row.registration_id,
    guildId: row.guild_id,
    gtawId: row.gtaw_id,
    characterId: row.character_id,
    contactName: row.contact_name,
    userId: row.user_id,
    business: row.business,
    phone: row.phone,
    amount: row.amount,
    booth: row.booth,
    notes: row.notes,
    status: (STATUSES as string[]).includes(row.status) ? (row.status as SponsorStatus) : "pending",
    staffNote: row.staff_note,
    handledBy: row.handled_by,
    paidAt: row.paid_at,
    paidAmount: row.paid_amount,
    paidHow: row.paid_how === "fleeca" || row.paid_how === "hand" ? row.paid_how : null,
    payerName: row.payer_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getSponsor(id: number): Sponsor | null {
  const row = getDatabase().prepare("SELECT * FROM sponsors WHERE id = ?").get(id) as SponsorDbRow | undefined;
  return row ? toSponsor(row) : null;
}

/** A character's application for a registration, in whatever state. */
export function sponsorFor(registrationId: number, characterId: number): Sponsor | null {
  const row = getDatabase()
    .prepare("SELECT * FROM sponsors WHERE registration_id = ? AND character_id = ?")
    .get(registrationId, characterId) as SponsorDbRow | undefined;
  return row ? toSponsor(row) : null;
}

/** Every application: waiting first, then approved, sponsors, and the rest; oldest first within each. */
export function listSponsors(registrationId: number): Sponsor[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM sponsors WHERE registration_id = ?
         ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 WHEN 'paid' THEN 2 ELSE 3 END, created_at, id`,
      )
      .all(registrationId) as SponsorDbRow[]
  ).map(toSponsor);
}

/** Those who've paid, by when, for thanking on the website. */
export function paidSponsors(registrationId: number): Sponsor[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM sponsors WHERE registration_id = ? AND status = 'paid' ORDER BY paid_at, id")
      .all(registrationId) as SponsorDbRow[]
  ).map(toSponsor);
}

export interface SponsorCounts {
  pending: number;
  /** Approved and not yet paid: their booth is held for them. */
  approved: number;
  paid: number;
  /** Money given by those who've paid. */
  given: number;
}

export function sponsorCounts(registrationId: number): SponsorCounts {
  const row = getDatabase()
    .prepare(
      `SELECT
         COALESCE(SUM(status = 'pending'), 0) AS pending,
         COALESCE(SUM(status = 'approved'), 0) AS approved,
         COALESCE(SUM(status = 'paid'), 0) AS paid,
         COALESCE(SUM(CASE WHEN status = 'paid' THEN paid_amount ELSE 0 END), 0) AS given
       FROM sponsors WHERE registration_id = ?`,
    )
    .get(registrationId) as SponsorCounts;
  return row;
}

/** Applications waiting for a decision, across every registration, for the dashboard's menu. */
export function countPendingSponsors(guildId: string): number {
  return (
    getDatabase()
      .prepare(
        `SELECT COUNT(*) AS n FROM sponsors s JOIN registrations r ON r.id = s.registration_id
         WHERE s.guild_id = ? AND s.status = 'pending' AND r.removed_at IS NULL`,
      )
      .get(guildId) as { n: number }
  ).n;
}

/**
 * A new application, or one declined or withdrawn before, asked again: back
 * to waiting, with what they've said this time and the old note cleared.
 */
export function upsertSponsor(input: {
  registrationId: number;
  guildId: string;
  gtawId: number;
  characterId: number;
  contactName: string;
  userId: string | null;
  business: string;
  phone: string | null;
  amount: number;
  booth: string | null;
  notes: string | null;
}): Sponsor {
  const now = Date.now();
  getDatabase()
    .prepare(
      `INSERT INTO sponsors
         (registration_id, guild_id, gtaw_id, character_id, contact_name, user_id, business, phone, amount, booth, notes,
          created_at, updated_at)
       VALUES (@registrationId, @guildId, @gtawId, @characterId, @contactName, @userId, @business, @phone, @amount, @booth,
          @notes, @now, @now)
       ON CONFLICT (registration_id, character_id) DO UPDATE SET
         contact_name = excluded.contact_name, user_id = excluded.user_id, business = excluded.business,
         phone = excluded.phone, amount = excluded.amount, booth = excluded.booth, notes = excluded.notes,
         status = 'pending', staff_note = NULL, handled_by = NULL, updated_at = excluded.updated_at`,
    )
    .run({ ...input, now });
  return sponsorFor(input.registrationId, input.characterId)!;
}

export function setSponsorStatus(
  id: number,
  patch: { status: SponsorStatus; staffNote?: string | null; handledBy?: string | null },
): Sponsor | null {
  const sets = ["status = ?", "updated_at = ?"];
  const values: unknown[] = [patch.status, Date.now()];
  if (patch.staffNote !== undefined) {
    sets.push("staff_note = ?");
    values.push(patch.staffNote);
  }
  if (patch.handledBy !== undefined) {
    sets.push("handled_by = ?");
    values.push(patch.handledBy);
  }
  getDatabase().prepare(`UPDATE sponsors SET ${sets.join(", ")} WHERE id = ?`).run(...values, id);
  return getSponsor(id);
}

export function markSponsorPaid(
  id: number,
  paid: { at: number; amount: number; how: "fleeca" | "hand"; payerName: string | null; handledBy?: string | null },
): Sponsor | null {
  getDatabase()
    .prepare(
      `UPDATE sponsors SET status = 'paid', paid_at = ?, paid_amount = ?, paid_how = ?, payer_name = ?,
         handled_by = COALESCE(?, handled_by), updated_at = ?
       WHERE id = ?`,
    )
    .run(paid.at, paid.amount, paid.how, paid.payerName, paid.handledBy ?? null, Date.now(), id);
  return getSponsor(id);
}

// --- Payment links ----------------------------------------------------------------

export interface SponsorPayment {
  paymentId: string;
  sponsorId: number;
  guildId: string;
  link: string;
  amount: number;
  createdAt: number;
  paidAt: number | null;
}

interface PaymentDbRow {
  payment_id: string;
  sponsor_id: number;
  guild_id: string;
  link: string;
  amount: number;
  created_at: number;
  paid_at: number | null;
}

function toPayment(row: PaymentDbRow): SponsorPayment {
  return {
    paymentId: row.payment_id,
    sponsorId: row.sponsor_id,
    guildId: row.guild_id,
    link: row.link,
    amount: row.amount,
    createdAt: row.created_at,
    paidAt: row.paid_at,
  };
}

export function addSponsorPayment(input: { paymentId: string; sponsorId: number; guildId: string; link: string; amount: number }): void {
  getDatabase()
    .prepare(
      `INSERT OR IGNORE INTO sponsor_payments (payment_id, sponsor_id, guild_id, link, amount, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(input.paymentId, input.sponsorId, input.guildId, input.link, input.amount, Date.now());
}

/** The newest link made for a sponsor, if any. */
export function latestSponsorPayment(sponsorId: number): SponsorPayment | null {
  const row = getDatabase()
    .prepare("SELECT * FROM sponsor_payments WHERE sponsor_id = ? ORDER BY created_at DESC LIMIT 1")
    .get(sponsorId) as PaymentDbRow | undefined;
  return row ? toPayment(row) : null;
}

/** The links made for sponsors, in any server, among these payment ids. */
export function sponsorPaymentsWithIds(ids: readonly string[]): Map<string, SponsorPayment> {
  return new Map(
    rowsWithIds<PaymentDbRow>("sponsor_payments", "payment_id", ids).map((row) => [row.payment_id, toPayment(row)]),
  );
}

/** With what the bank says was paid. False if it was already marked. */
export function markSponsorPaymentPaid(paymentId: string, paidAt: number, amount: number): boolean {
  return (
    getDatabase()
      .prepare("UPDATE sponsor_payments SET paid_at = ?, amount = ? WHERE payment_id = ? AND paid_at IS NULL")
      .run(paidAt, amount, paymentId).changes > 0
  );
}

/**
 * A link of theirs the bank says was paid while they weren't approved:
 * declined, withdrawn, or waiting again after applying afresh. Approving them
 * settles it with this, rather than asking them to pay twice.
 */
export function paidLinkWhileUnapproved(sponsorId: number): SponsorPayment | null {
  const row = getDatabase()
    .prepare("SELECT * FROM sponsor_payments WHERE sponsor_id = ? AND paid_at IS NOT NULL ORDER BY paid_at LIMIT 1")
    .get(sponsorId) as PaymentDbRow | undefined;
  return row ? toPayment(row) : null;
}

/** Whether a link made in the last week is still unpaid: worth reading the bank for. */
export function anyRecentUnpaidSponsorLinks(): boolean {
  return Boolean(
    getDatabase()
      .prepare("SELECT 1 FROM sponsor_payments WHERE paid_at IS NULL AND created_at > ? LIMIT 1")
      .get(Date.now() - 7 * 24 * 60 * 60 * 1000),
  );
}
