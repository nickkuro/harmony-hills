import { getDatabase } from "./schema.js";
import { rowsWithIds } from "./byIds.js";

/**
 * What a registration asks, what each entry answered, the pictures sent in
 * answer to image questions, and the public vote.
 *
 * Questions are kept in order by `position`. A question taken off the form is
 * marked removed rather than deleted, so the answers already given to it stay
 * on record. Votes are one per GTA:World account, so a player's several
 * characters count once.
 */

export type QuestionKind = "text" | "long" | "choice" | "multi" | "number" | "yesno" | "image";
export const QUESTION_KINDS: readonly QuestionKind[] = ["text", "long", "choice", "multi", "number", "yesno", "image"];

export interface RegistrationQuestion {
  id: number;
  registrationId: number;
  position: number;
  kind: QuestionKind;
  label: string;
  help: string | null;
  required: boolean;
  /** The choices, for a pick-one or pick-several question. */
  options: string[];
  /** Shown with the entry on the website when voting, and in the results. */
  public: boolean;
  /** Most characters for text, or the highest number allowed for a number. */
  max: number | null;
  createdAt: number;
  removedAt: number | null;
}

interface QuestionDbRow {
  id: number;
  registration_id: number;
  position: number;
  kind: string;
  label: string;
  help: string | null;
  required: number;
  options: string;
  public: number;
  max: number | null;
  created_at: number;
  removed_at: number | null;
}

function parseOptions(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function toQuestion(row: QuestionDbRow): RegistrationQuestion {
  return {
    id: row.id,
    registrationId: row.registration_id,
    position: row.position,
    kind: (QUESTION_KINDS as readonly string[]).includes(row.kind) ? (row.kind as QuestionKind) : "text",
    label: row.label,
    help: row.help,
    required: row.required === 1,
    options: parseOptions(row.options),
    public: row.public === 1,
    max: row.max,
    createdAt: row.created_at,
    removedAt: row.removed_at,
  };
}

/** What a question says, as checked from the dashboard's form. */
export interface QuestionFields {
  kind: QuestionKind;
  label: string;
  help: string | null;
  required: boolean;
  options: string[];
  public: boolean;
  max: number | null;
}

/** The questions on a registration's form, in order. With `removed`, those taken off too. */
export function questionsFor(registrationId: number, opts: { removed?: boolean } = {}): RegistrationQuestion[] {
  return (
    getDatabase()
      .prepare(
        `SELECT * FROM registration_questions WHERE registration_id = ?${opts.removed ? "" : " AND removed_at IS NULL"}
         ORDER BY position, id`,
      )
      .all(registrationId) as QuestionDbRow[]
  ).map(toQuestion);
}

export function getQuestion(id: number): RegistrationQuestion | null {
  const row = getDatabase().prepare("SELECT * FROM registration_questions WHERE id = ?").get(id) as QuestionDbRow | undefined;
  return row ? toQuestion(row) : null;
}

/** A new question, at the end of the form. */
export function addQuestion(registrationId: number, fields: QuestionFields): RegistrationQuestion {
  const db = getDatabase();
  const last = (
    db.prepare("SELECT COALESCE(MAX(position), 0) AS p FROM registration_questions WHERE registration_id = ?").get(registrationId) as {
      p: number;
    }
  ).p;
  const result = db
    .prepare(
      `INSERT INTO registration_questions
         (registration_id, position, kind, label, help, required, options, public, max, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      registrationId,
      last + 1,
      fields.kind,
      fields.label,
      fields.help,
      fields.required ? 1 : 0,
      JSON.stringify(fields.options),
      fields.public ? 1 : 0,
      fields.max,
      Date.now(),
    );
  return getQuestion(Number(result.lastInsertRowid))!;
}

export function updateQuestion(id: number, fields: QuestionFields): RegistrationQuestion | null {
  getDatabase()
    .prepare(
      `UPDATE registration_questions
         SET kind = ?, label = ?, help = ?, required = ?, options = ?, public = ?, max = ?
       WHERE id = ?`,
    )
    .run(
      fields.kind,
      fields.label,
      fields.help,
      fields.required ? 1 : 0,
      JSON.stringify(fields.options),
      fields.public ? 1 : 0,
      fields.max,
      id,
    );
  return getQuestion(id);
}

/** Off the form. Its answers stay. */
export function removeQuestion(id: number): void {
  getDatabase().prepare("UPDATE registration_questions SET removed_at = ? WHERE id = ?").run(Date.now(), id);
}

/** Swapped with its neighbour above (-1) or below (+1), if it has one. */
export function moveQuestion(id: number, by: -1 | 1): void {
  const db = getDatabase();
  db.transaction(() => {
    const question = getQuestion(id);
    if (!question) return;
    const list = questionsFor(question.registrationId);
    const at = list.findIndex((q) => q.id === id);
    const other = list[at + by];
    if (at < 0 || !other) return;
    // Renumbered from scratch so two questions sharing a position can't stick.
    const order = [...list];
    order[at] = other;
    order[at + by] = question;
    const set = db.prepare("UPDATE registration_questions SET position = ? WHERE id = ?");
    order.forEach((q, i) => set.run(i + 1, q.id));
  })();
}

/** Whether anybody has answered it yet (an image counts). */
export function hasAnswers(questionId: number): boolean {
  const db = getDatabase();
  return Boolean(
    db.prepare("SELECT 1 FROM registration_answers WHERE question_id = ? LIMIT 1").get(questionId) ??
      db.prepare("SELECT 1 FROM registration_images WHERE question_id = ? LIMIT 1").get(questionId),
  );
}

// --- Answers ----------------------------------------------------------------------

/** An entry's answers, by question. */
export function answersFor(entryId: number): Map<number, string> {
  const rows = getDatabase()
    .prepare("SELECT question_id, value FROM registration_answers WHERE entry_id = ?")
    .all(entryId) as { question_id: number; value: string }[];
  return new Map(rows.map((row) => [row.question_id, row.value]));
}

/** Every entry's answers for a registration, by entry and then question. */
export function answersForRegistration(registrationId: number): Map<number, Map<number, string>> {
  const rows = getDatabase()
    .prepare(
      `SELECT a.entry_id, a.question_id, a.value FROM registration_answers a
         JOIN registration_entries e ON e.id = a.entry_id
       WHERE e.registration_id = ?`,
    )
    .all(registrationId) as { entry_id: number; question_id: number; value: string }[];
  const out = new Map<number, Map<number, string>>();
  for (const row of rows) {
    let map = out.get(row.entry_id);
    if (!map) out.set(row.entry_id, (map = new Map()));
    map.set(row.question_id, row.value);
  }
  return out;
}

/**
 * An entry's answers replaced with these, for the questions named: an empty
 * value clears one. Answers to questions not named (a removed one, say) stay.
 */
export function saveAnswers(entryId: number, answers: Map<number, string | null>): void {
  const db = getDatabase();
  db.transaction(() => {
    const put = db.prepare(
      `INSERT INTO registration_answers (entry_id, question_id, value) VALUES (?, ?, ?)
       ON CONFLICT (entry_id, question_id) DO UPDATE SET value = excluded.value`,
    );
    const clear = db.prepare("DELETE FROM registration_answers WHERE entry_id = ? AND question_id = ?");
    for (const [questionId, value] of answers) {
      if (value === null || value === "") clear.run(entryId, questionId);
      else put.run(entryId, questionId, value);
    }
  })();
}

// --- Images -------------------------------------------------------------------------

export interface RegistrationImage {
  id: number;
  entryId: number;
  questionId: number;
  contentType: string;
  data: Buffer;
}

/** A picture in answer to an image question, replacing any sent before for it. */
export function putImage(entryId: number, questionId: number, contentType: string, data: Buffer): number {
  const db = getDatabase();
  let id = 0;
  db.transaction(() => {
    db.prepare("DELETE FROM registration_images WHERE entry_id = ? AND question_id = ?").run(entryId, questionId);
    id = Number(
      db
        .prepare(
          "INSERT INTO registration_images (entry_id, question_id, content_type, data, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .run(entryId, questionId, contentType, data, Date.now()).lastInsertRowid,
    );
  })();
  return id;
}

export function removeImage(entryId: number, questionId: number): void {
  getDatabase().prepare("DELETE FROM registration_images WHERE entry_id = ? AND question_id = ?").run(entryId, questionId);
}

export function getImage(id: number): RegistrationImage | null {
  const row = getDatabase()
    .prepare("SELECT id, entry_id, question_id, content_type, data FROM registration_images WHERE id = ?")
    .get(id) as { id: number; entry_id: number; question_id: number; content_type: string; data: Buffer } | undefined;
  return row
    ? { id: row.id, entryId: row.entry_id, questionId: row.question_id, contentType: row.content_type, data: row.data }
    : null;
}

/** Image ids for a registration's entries, by entry and then question. */
export function imageIdsForRegistration(registrationId: number): Map<number, Map<number, number>> {
  const rows = getDatabase()
    .prepare(
      `SELECT i.id, i.entry_id, i.question_id FROM registration_images i
         JOIN registration_entries e ON e.id = i.entry_id
       WHERE e.registration_id = ?`,
    )
    .all(registrationId) as { id: number; entry_id: number; question_id: number }[];
  const out = new Map<number, Map<number, number>>();
  for (const row of rows) {
    let map = out.get(row.entry_id);
    if (!map) out.set(row.entry_id, (map = new Map()));
    map.set(row.question_id, row.id);
  }
  return out;
}

// --- Votes --------------------------------------------------------------------------

export interface RegistrationVote {
  registrationId: number;
  gtawId: number;
  characterId: number;
  entryId: number;
  votedAt: number;
}

/** This account's vote in a registration, if it has one. */
export function voteOf(registrationId: number, gtawId: number): RegistrationVote | null {
  const row = getDatabase()
    .prepare("SELECT * FROM registration_votes WHERE registration_id = ? AND gtaw_id = ?")
    .get(registrationId, gtawId) as
    | { registration_id: number; gtaw_id: number; character_id: number; entry_id: number; voted_at: number }
    | undefined;
  return row
    ? {
        registrationId: row.registration_id,
        gtawId: row.gtaw_id,
        characterId: row.character_id,
        entryId: row.entry_id,
        votedAt: row.voted_at,
      }
    : null;
}

/** A vote cast, replacing any earlier one from the same account. */
export function castVote(registrationId: number, gtawId: number, characterId: number, entryId: number): void {
  getDatabase()
    .prepare(
      `INSERT INTO registration_votes (registration_id, gtaw_id, character_id, entry_id, voted_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (registration_id, gtaw_id) DO UPDATE SET
         character_id = excluded.character_id, entry_id = excluded.entry_id, voted_at = excluded.voted_at`,
    )
    .run(registrationId, gtawId, characterId, entryId, Date.now());
}

/** Every vote for an entry taken back (it was hidden), and how many that was. */
export function clearVotesFor(entryId: number): number {
  return getDatabase().prepare("DELETE FROM registration_votes WHERE entry_id = ?").run(entryId).changes;
}

/** Votes per entry, for a registration. Entries nobody voted for aren't in it. */
export function voteCounts(registrationId: number): Map<number, number> {
  const rows = getDatabase()
    .prepare("SELECT entry_id, COUNT(*) AS n FROM registration_votes WHERE registration_id = ? GROUP BY entry_id")
    .all(registrationId) as { entry_id: number; n: number }[];
  return new Map(rows.map((row) => [row.entry_id, row.n]));
}

export function totalVotes(registrationId: number): number {
  return (
    getDatabase().prepare("SELECT COUNT(*) AS n FROM registration_votes WHERE registration_id = ?").get(registrationId) as {
      n: number;
    }
  ).n;
}

// --- Votes bought -------------------------------------------------------------------

export type VoteBuyStatus = "unpaid" | "paid" | "late" | "refunded";

export interface VoteBuy {
  id: number;
  registrationId: number;
  guildId: string;
  entryId: number;
  gtawId: number;
  characterId: number;
  name: string;
  userId: string | null;
  votes: number;
  amount: number;
  status: VoteBuyStatus;
  paidAt: number | null;
  paidAmount: number | null;
  payerName: string | null;
  createdAt: number;
}

interface VoteBuyDbRow {
  id: number;
  registration_id: number;
  guild_id: string;
  entry_id: number;
  gtaw_id: number;
  character_id: number;
  name: string;
  user_id: string | null;
  votes: number;
  amount: number;
  status: string;
  paid_at: number | null;
  paid_amount: number | null;
  payer_name: string | null;
  created_at: number;
}

function toVoteBuy(row: VoteBuyDbRow): VoteBuy {
  return {
    id: row.id,
    registrationId: row.registration_id,
    guildId: row.guild_id,
    entryId: row.entry_id,
    gtawId: row.gtaw_id,
    characterId: row.character_id,
    name: row.name,
    userId: row.user_id,
    votes: row.votes,
    amount: row.amount,
    status: row.status === "paid" || row.status === "late" || row.status === "refunded" ? row.status : "unpaid",
    paidAt: row.paid_at,
    paidAmount: row.paid_amount,
    payerName: row.payer_name,
    createdAt: row.created_at,
  };
}

export function addVoteBuy(input: {
  registrationId: number;
  guildId: string;
  entryId: number;
  gtawId: number;
  characterId: number;
  name: string;
  userId: string | null;
  votes: number;
  amount: number;
}): VoteBuy {
  const result = getDatabase()
    .prepare(
      `INSERT INTO registration_vote_buys
         (registration_id, guild_id, entry_id, gtaw_id, character_id, name, user_id, votes, amount, created_at)
       VALUES (@registrationId, @guildId, @entryId, @gtawId, @characterId, @name, @userId, @votes, @amount, @now)`,
    )
    .run({ ...input, now: Date.now() });
  return getVoteBuy(Number(result.lastInsertRowid))!;
}

export function getVoteBuy(id: number): VoteBuy | null {
  const row = getDatabase().prepare("SELECT * FROM registration_vote_buys WHERE id = ?").get(id) as VoteBuyDbRow | undefined;
  return row ? toVoteBuy(row) : null;
}

/** This account's votes bought in a registration, newest first. */
export function voteBuysOf(registrationId: number, gtawId: number): VoteBuy[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM registration_vote_buys WHERE registration_id = ? AND gtaw_id = ? ORDER BY id DESC")
      .all(registrationId, gtawId) as VoteBuyDbRow[]
  ).map(toVoteBuy);
}

/** Every lot bought in a registration, newest first. */
export function voteBuysFor(registrationId: number): VoteBuy[] {
  return (
    getDatabase().prepare("SELECT * FROM registration_vote_buys WHERE registration_id = ? ORDER BY id DESC").all(registrationId) as VoteBuyDbRow[]
  ).map(toVoteBuy);
}

export function markVoteBuyPaid(
  id: number,
  paid: { at: number; amount: number; payerName: string | null; counted: boolean },
): VoteBuy | null {
  getDatabase()
    .prepare("UPDATE registration_vote_buys SET status = ?, paid_at = ?, paid_amount = ?, payer_name = ? WHERE id = ?")
    .run(paid.counted ? "paid" : "late", paid.at, paid.amount, paid.payerName, id);
  return getVoteBuy(id);
}

/** Paid votes that count, per entry. */
export function paidVoteCounts(registrationId: number): Map<number, number> {
  const rows = getDatabase()
    .prepare(
      "SELECT entry_id, SUM(votes) AS n FROM registration_vote_buys WHERE registration_id = ? AND status = 'paid' GROUP BY entry_id",
    )
    .all(registrationId) as { entry_id: number; n: number }[];
  return new Map(rows.map((row) => [row.entry_id, row.n]));
}

/** What votes have raised: counted, and paid too late to count. */
export function voteMoney(registrationId: number): { raised: number; votes: number; late: number; lateVotes: number } {
  const row = getDatabase()
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'paid' THEN paid_amount END), 0) AS raised,
         COALESCE(SUM(CASE WHEN status = 'paid' THEN votes END), 0) AS votes,
         COALESCE(SUM(CASE WHEN status = 'late' THEN paid_amount END), 0) AS late,
         COALESCE(SUM(CASE WHEN status = 'late' THEN votes END), 0) AS lateVotes
       FROM registration_vote_buys WHERE registration_id = ?`,
    )
    .get(registrationId) as { raised: number; votes: number; late: number; lateVotes: number };
  return row;
}

/** Paid votes and money for one entry: what hiding it would strand. */
export function paidVotesForEntry(entryId: number): { votes: number; amount: number } {
  return getDatabase()
    .prepare(
      "SELECT COALESCE(SUM(votes), 0) AS votes, COALESCE(SUM(paid_amount), 0) AS amount FROM registration_vote_buys WHERE entry_id = ? AND status = 'paid'",
    )
    .get(entryId) as { votes: number; amount: number };
}

export interface VotePayment {
  paymentId: string;
  buyId: number;
  guildId: string;
  link: string;
  amount: number;
  createdAt: number;
  paidAt: number | null;
}

interface VotePaymentDbRow {
  payment_id: string;
  buy_id: number;
  guild_id: string;
  link: string;
  amount: number;
  created_at: number;
  paid_at: number | null;
}

const toVotePayment = (row: VotePaymentDbRow): VotePayment => ({
  paymentId: row.payment_id,
  buyId: row.buy_id,
  guildId: row.guild_id,
  link: row.link,
  amount: row.amount,
  createdAt: row.created_at,
  paidAt: row.paid_at,
});

export function addVotePayment(input: { paymentId: string; buyId: number; guildId: string; link: string; amount: number }): void {
  getDatabase()
    .prepare(
      `INSERT OR IGNORE INTO registration_vote_payments (payment_id, buy_id, guild_id, link, amount, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(input.paymentId, input.buyId, input.guildId, input.link, input.amount, Date.now());
}

export function latestVotePayment(buyId: number): VotePayment | null {
  const row = getDatabase()
    .prepare("SELECT * FROM registration_vote_payments WHERE buy_id = ? ORDER BY created_at DESC LIMIT 1")
    .get(buyId) as VotePaymentDbRow | undefined;
  return row ? toVotePayment(row) : null;
}

export function votePaymentsWithIds(ids: readonly string[]): Map<string, VotePayment> {
  return new Map(
    rowsWithIds<VotePaymentDbRow>("registration_vote_payments", "payment_id", ids).map((row) => [row.payment_id, toVotePayment(row)]),
  );
}

export function markVotePaymentPaid(paymentId: string, paidAt: number, amount: number): boolean {
  return (
    getDatabase()
      .prepare("UPDATE registration_vote_payments SET paid_at = ?, amount = ? WHERE payment_id = ? AND paid_at IS NULL")
      .run(paidAt, amount, paymentId).changes > 0
  );
}

/** Whether a vote link made in the last week is still unpaid: worth reading the bank for. */
export function anyRecentUnpaidVoteLinks(): boolean {
  return Boolean(
    getDatabase()
      .prepare("SELECT 1 FROM registration_vote_payments WHERE paid_at IS NULL AND created_at > ? LIMIT 1")
      .get(Date.now() - 7 * 24 * 60 * 60 * 1000),
  );
}

/** Votes paid for and given back: they don't count, whatever happens to the entry. */
export function setVoteBuyRefunded(buyId: number): void {
  getDatabase().prepare("UPDATE registration_vote_buys SET status = 'refunded' WHERE id = ? AND status IN ('paid', 'late')").run(buyId);
}

/** The payment that paid for a lot of votes, if it has been. */
export function paidVotePayment(buyId: number): VotePayment | null {
  const row = getDatabase()
    .prepare("SELECT * FROM registration_vote_payments WHERE buy_id = ? AND paid_at IS NOT NULL ORDER BY paid_at LIMIT 1")
    .get(buyId) as VotePaymentDbRow | undefined;
  return row ? toVotePayment(row) : null;
}

/** Paid lots for an entry: what hiding it strands. */
export function paidVoteBuysForEntry(entryId: number): VoteBuy[] {
  return (
    getDatabase().prepare("SELECT * FROM registration_vote_buys WHERE entry_id = ? AND status = 'paid'").all(entryId) as VoteBuyDbRow[]
  ).map(toVoteBuy);
}
