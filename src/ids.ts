import { randomBytes } from "node:crypto";

/**
 * The id for something held in memory until a button is pressed.
 *
 * A pending payment, a previewed sweep, a rebuild waiting to be confirmed:
 * each is stashed under an id that then travels in a Discord custom id, and
 * pressing the button is what carries it out.
 *
 * Random from the system's own source rather than `Math.random`, which is not
 * unguessable and never promised to be. Each of these ids stands in front of
 * something that cannot be undone — one of them sends money — and while every
 * handler also checks that the person pressing is the person who asked, that
 * check should be the second thing standing in the way rather than the only
 * one.
 *
 * Twelve characters of base64url, so it costs nothing against Discord's
 * hundred-character ceiling on a custom id.
 */
export function newPendingId(): string {
  return randomBytes(9).toString("base64url");
}
