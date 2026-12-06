/**
 * What somebody typed, kept across a failed submission.
 *
 * Every form here posts and redirects, which is what stops a refresh repeating
 * an action — and what threw away a page of typing whenever the answer came
 * back "that isn't a date I can read". The browser's own back button restores
 * a form on some browsers, on some pages, sometimes; that is not a promise
 * anybody can rely on after writing four paragraphs of a letter.
 *
 * So a failed write parks its body here on the way past, keyed by the page the
 * reader is about to land on, and the page picks it up as it renders. It is
 * read once and gone: a draft that outlived its own page would put yesterday's
 * text into today's empty form.
 *
 * Held in memory rather than in the database. It is scratch — the worth of it
 * expires in the seconds between the redirect and the page — and a restart
 * losing it costs somebody one retype of something still in their scrollback.
 * Keeping half-written letters in a table would be a worse trade in every
 * direction, privacy included.
 */

/**
 * One field as it was sent.
 *
 * A list where the form repeated the name — a row of tick-boxes posts one
 * value per box ticked, and none at all when none are.
 */
export type DraftValue = string | string[];

export interface Draft {
  /** The form that failed, as the `action` on it. */
  form: string;
  /** The fields, as they were sent. Files and tokens are left out. */
  values: Record<string, DraftValue>;
}

interface Held extends Draft {
  keptAt: number;
}

/**
 * How long a draft is worth keeping.
 *
 * Generous, because it only has to survive one redirect but might have to
 * survive a phone locking itself mid-form. Short enough that nothing lingers.
 */
const TTL_MS = 30 * 60 * 1000;

/** A ceiling, so a runaway loop cannot grow this without bound. */
const MAX_HELD = 500;

/** Fields never worth keeping: the page that renders mints them afresh. */
const SKIP = new Set(["_csrf", "_action"]);

const held = new Map<string, Held>();

function keyFor(sessionId: string, page: string): string {
  return `${sessionId} ${page}`;
}

/** Drops anything past its time. Called on write, so nothing is scheduled. */
export function pruneDrafts(now = Date.now()): void {
  for (const [key, draft] of held) {
    if (now - draft.keptAt > TTL_MS) held.delete(key);
  }
}

/**
 * Parks what was submitted.
 *
 * Strings only: an upload cannot be handed back to a file input by anybody,
 * and the CSRF and single-use tokens are the page's to mint rather than the
 * draft's to carry — a stale one would fail the very submission this exists to
 * rescue.
 */
export function keep(
  sessionId: string,
  page: string,
  form: string,
  body: Record<string, unknown>,
): void {
  pruneDrafts();

  const values: Record<string, DraftValue> = {};
  for (const [name, value] of Object.entries(body)) {
    if (SKIP.has(name)) continue;

    if (typeof value === "string") {
      values[name] = value;
    } else if (Array.isArray(value)) {
      // A row of tick-boxes. Only the strings: an upload among them is not
      // something that can be handed back.
      const list = value.filter((entry): entry is string => typeof entry === "string");
      if (list.length > 0) values[name] = list;
    }
  }

  if (Object.keys(values).length === 0) return;

  // Oldest out first. A map keeps insertion order, so the first key is it.
  if (held.size >= MAX_HELD) {
    const oldest = held.keys().next();
    if (!oldest.done) held.delete(oldest.value);
  }

  held.set(keyFor(sessionId, page), { form, values, keptAt: Date.now() });
}

/** Takes the draft for a page, and forgets it. */
export function take(sessionId: string, page: string): Draft | null {
  const key = keyFor(sessionId, page);
  const draft = held.get(key);
  if (!draft) return null;

  held.delete(key);
  if (Date.now() - draft.keptAt > TTL_MS) return null;

  return { form: draft.form, values: draft.values };
}

/** Everything a session was holding, for a sign-out. */
export function forgetDrafts(sessionId: string): void {
  const prefix = `${sessionId} `;
  for (const key of [...held.keys()]) {
    if (key.startsWith(prefix)) held.delete(key);
  }
}

/**
 * The values for one form, or nothing.
 *
 * Every page carries several forms and only one of them failed; handing the
 * reply box the reasons somebody typed into the hold box would be worse than
 * handing it nothing at all.
 */
export function valuesFor(
  draft: Draft | null | undefined,
  form: string,
): Record<string, DraftValue> {
  return draft && draft.form === form ? draft.values : {};
}

/** Whether these are a draft's values at all, rather than the empty stand-in. */
export function isDraft(values: Record<string, DraftValue>): boolean {
  return Object.keys(values).length > 0;
}

/** One field as text, or nothing where it was a list or was never sent. */
export function text(
  values: Record<string, DraftValue>,
  name: string,
): string | undefined {
  const value = values[name];
  return typeof value === "string" ? value : undefined;
}

/**
 * One field as the list it was.
 *
 * A single tick posts a bare string rather than a list of one, so both shapes
 * have to be read — and a name that is missing entirely means every box in
 * that row was cleared, which is a real answer rather than an absent one.
 */
export function list(
  values: Record<string, DraftValue>,
  name: string,
): string[] {
  const value = values[name];
  if (Array.isArray(value)) return value;
  return typeof value === "string" ? [value] : [];
}
