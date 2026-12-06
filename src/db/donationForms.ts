import { getDatabase } from "./schema.js";

/**
 * Who gave what, by donor and by year, and the large-donation form.
 *
 * Past a set amount in a calendar year a donor has to have their funds
 * verified and sign a donation form. The bank only reports the paying
 * account, so each payment link is written down here with the donor it was
 * made for; adding a donor's year up is then a join on the payment's id.
 */

// ---------------------------------------------------------------------------
// Payment links
// ---------------------------------------------------------------------------

/** Notes who a payment link was made for, so the payment can be counted to them. */
export function recordDonationLink(input: {
  paymentId: string;
  guildId: string;
  donorKey: string;
  donorName: string;
  userId: string | null;
  amount: number;
}): void {
  getDatabase()
    .prepare(
      `INSERT OR REPLACE INTO donation_links
         (payment_id, guild_id, donor_key, donor_name, user_id, amount, created_at)
       VALUES (@paymentId, @guildId, @donorKey, @donorName, @userId, @amount, @now)`,
    )
    .run({ ...input, now: Date.now() });
}

export interface DonorYear {
  /** "char:<id>", "user:<id>", or "payer:<name>" for a payment made without our link. */
  donorKey: string;
  name: string;
  userId: string | null;
  total: number;
  payments: number;
}

/** The first moment of a UTC calendar year, and of the next. */
export function yearBounds(year: number): [number, number] {
  return [Date.UTC(year, 0, 1), Date.UTC(year + 1, 0, 1)];
}

export function currentYear(now = Date.now()): number {
  return new Date(now).getUTCFullYear();
}

/**
 * Every donor's giving in a calendar year, largest first.
 *
 * Only money that really arrived counts: live payments the bank calls
 * successful. A payment made through a link we recorded is counted to that
 * link's donor; anything else to the name on the paying account, which is the
 * best there is for a transfer nobody made a link for.
 */
export function donorYears(guildId: string, year: number): DonorYear[] {
  const [from, to] = yearBounds(year);
  const rows = getDatabase()
    .prepare(
      `SELECT
         COALESCE(l.donor_key, 'payer:' || lower(trim(d.payer_name))) AS donor_key,
         MAX(COALESCE(l.donor_name, d.payer_name))                    AS name,
         MAX(l.user_id)                                                 AS user_id,
         SUM(d.amount)                                                  AS total,
         COUNT(*)                                                       AS payments
       FROM donations d
       LEFT JOIN donation_links l ON l.payment_id = d.payment_id AND l.guild_id = d.guild_id
       WHERE d.guild_id = ?
         AND d.status = 'payment_successful' AND d.mode = 'live'
         AND COALESCE(d.paid_at, d.seen_at) >= ? AND COALESCE(d.paid_at, d.seen_at) < ?
         AND (l.donor_key IS NOT NULL OR trim(COALESCE(d.payer_name, '')) != '')
       GROUP BY 1
       ORDER BY total DESC`,
    )
    .all(guildId, from, to) as {
    donor_key: string;
    name: string | null;
    user_id: string | null;
    total: number;
    payments: number;
  }[];

  return rows.map((row) => ({
    donorKey: row.donor_key,
    name: row.name ?? "Unknown donor",
    userId: row.user_id,
    total: row.total,
    payments: row.payments,
  }));
}

export function donorYear(guildId: string, year: number, donorKey: string): DonorYear | null {
  return donorYears(guildId, year).find((entry) => entry.donorKey === donorKey) ?? null;
}

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------

export type LimitLevel = "approaching" | "passed";

/** Marks a donor as alerted at a level this year. False if they already were. */
export function markLimitAlert(guildId: string, donorKey: string, year: number, level: LimitLevel): boolean {
  return (
    getDatabase()
      .prepare(
        `INSERT OR IGNORE INTO donation_limit_alerts (guild_id, donor_key, year, level, alerted_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(guildId, donorKey, year, level, Date.now()).changes > 0
  );
}

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------

export const FORM_STATUSES = ["open", "submitted", "signed", "closed"] as const;
export type FormStatus = (typeof FORM_STATUSES)[number];

/** What the form asks for, in the order it asks. */
export interface FormAnswers {
  title: string;
  name: string;
  routing: string;
  address: string;
  forum: string;
  total: string;
  reason: string;
}

export interface DonationFormRow {
  id: number;
  guildId: string;
  token: string;
  year: number;
  donorKey: string | null;
  donorName: string;
  userId: string | null;
  status: FormStatus;
  answers: Partial<FormAnswers>;
  /** Who made the link; null when the bot made it for a donor nearing the limit. */
  madeBy: string | null;
  createdAt: number;
  submittedAt: number | null;
  signedAt: number | null;
  signedBy: string | null;
  closedAt: number | null;
}

interface FormDbRow {
  id: number;
  guild_id: string;
  token: string;
  year: number;
  donor_key: string | null;
  donor_name: string;
  user_id: string | null;
  status: string;
  answers: string;
  made_by: string | null;
  created_at: number;
  submitted_at: number | null;
  signed_at: number | null;
  signed_by: string | null;
  closed_at: number | null;
}

function toForm(row: FormDbRow): DonationFormRow {
  let answers: Partial<FormAnswers> = {};
  try {
    const parsed: unknown = JSON.parse(row.answers);
    if (parsed && typeof parsed === "object") answers = parsed as Partial<FormAnswers>;
  } catch {
    // An unreadable record reads as an unanswered one.
  }
  return {
    id: row.id,
    guildId: row.guild_id,
    token: row.token,
    year: row.year,
    donorKey: row.donor_key,
    donorName: row.donor_name,
    userId: row.user_id,
    status: (FORM_STATUSES as readonly string[]).includes(row.status) ? (row.status as FormStatus) : "open",
    answers,
    madeBy: row.made_by,
    createdAt: row.created_at,
    submittedAt: row.submitted_at,
    signedAt: row.signed_at,
    signedBy: row.signed_by,
    closedAt: row.closed_at,
  };
}

export function createDonationForm(input: {
  guildId: string;
  token: string;
  year: number;
  donorKey: string | null;
  donorName: string;
  userId: string | null;
  madeBy: string | null;
}): DonationFormRow {
  const result = getDatabase()
    .prepare(
      `INSERT INTO donation_forms (guild_id, token, year, donor_key, donor_name, user_id, made_by, created_at)
       VALUES (@guildId, @token, @year, @donorKey, @donorName, @userId, @madeBy, @now)`,
    )
    .run({ ...input, now: Date.now() });
  return getDonationForm(Number(result.lastInsertRowid))!;
}

export function getDonationForm(id: number): DonationFormRow | null {
  const row = getDatabase().prepare("SELECT * FROM donation_forms WHERE id = ?").get(id) as FormDbRow | undefined;
  return row ? toForm(row) : null;
}

export function getDonationFormByToken(guildId: string, token: string): DonationFormRow | null {
  const row = getDatabase()
    .prepare("SELECT * FROM donation_forms WHERE guild_id = ? AND token = ?")
    .get(guildId, token) as FormDbRow | undefined;
  return row ? toForm(row) : null;
}

/** A donor's form for a year that is still in play, if there is one. */
export function getLiveFormFor(guildId: string, donorKey: string, year: number): DonationFormRow | null {
  const row = getDatabase()
    .prepare(
      `SELECT * FROM donation_forms
       WHERE guild_id = ? AND donor_key = ? AND year = ? AND status != 'closed'
       ORDER BY id DESC LIMIT 1`,
    )
    .get(guildId, donorKey, year) as FormDbRow | undefined;
  return row ? toForm(row) : null;
}

export function getDonationForms(guildId: string, limit = 200): DonationFormRow[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM donation_forms WHERE guild_id = ?
         ORDER BY CASE status WHEN 'submitted' THEN 0 WHEN 'open' THEN 1 WHEN 'signed' THEN 2 ELSE 3 END, id DESC
         LIMIT ?`,
      )
      .all(guildId, limit) as FormDbRow[]
  ).map(toForm);
}

export function saveFormAnswers(id: number, answers: FormAnswers): DonationFormRow {
  getDatabase()
    .prepare(
      `UPDATE donation_forms
       SET answers = ?, status = 'submitted', submitted_at = COALESCE(submitted_at, ?)
       WHERE id = ? AND status IN ('open', 'submitted')`,
    )
    .run(JSON.stringify(answers), Date.now(), id);
  return getDonationForm(id)!;
}

export function setFormStatus(id: number, status: FormStatus, actorId: string): DonationFormRow {
  const now = Date.now();
  const db = getDatabase();
  if (status === "signed") {
    db.prepare("UPDATE donation_forms SET status = 'signed', signed_at = ?, signed_by = ? WHERE id = ?").run(now, actorId, id);
  } else if (status === "closed") {
    db.prepare("UPDATE donation_forms SET status = 'closed', closed_at = ? WHERE id = ?").run(now, id);
  } else {
    db.prepare("UPDATE donation_forms SET status = ?, closed_at = NULL WHERE id = ?").run(status, id);
  }
  return getDonationForm(id)!;
}
