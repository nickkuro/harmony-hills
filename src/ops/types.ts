/**
 * The shape every operation shares.
 *
 * An op is the work an action does, with no idea which surface asked for it.
 * It never takes an `Interaction`, never replies or renders, and owns its own
 * store writes and its own `logAction` — so the audit trail is identical
 * whether a slash command or the dashboard fired it.
 *
 * `notes` are the bullet lines describing what happened. A slash command joins
 * them into an ephemeral reply; the dashboard shows them as a flash message.
 * Both wanted exactly this list already, which is why it is the return value
 * rather than something each surface rebuilds.
 */
export type OpResult<T> =
  | { ok: true; value: T; notes: string[] }
  | { ok: false; reason: string };

export function ok<T>(value: T, notes: string[] = []): OpResult<T> {
  return { ok: true, value, notes };
}

export function fail<T>(reason: string): OpResult<T> {
  return { ok: false, reason };
}
