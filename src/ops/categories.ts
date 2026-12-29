import type { Client } from "discord.js";
import * as categories from "../db/categoryStore.js";
import type { ProductCategory } from "../db/categoryStore.js";
import { logAction } from "../audit.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Product categories: adding, renaming, reordering and removing them.
 * Removing one leaves its items where they were, uncategorised.
 */

export const MAX_CATEGORIES = 40;

/**
 * The category a form chose, by id: null for none, undefined where the form
 * didn't say (so an edit keeps what the item had), or a reason it can't be.
 */
export function readCategory(guildId: string, raw: string | undefined): number | null | undefined | { error: string } {
  if (raw === undefined) return undefined;
  const text = raw.trim();
  if (text === "" || text === "none") return null;
  const category = categories.getCategory(Number(text));
  if (!category || category.guildId !== guildId) return { error: "That category doesn't exist any more. Pick another." };
  return category.id;
}

export function saveCategory(
  client: Client,
  actorId: string,
  guildId: string,
  input: { id?: number; name: string; blurb: string; sortOrder: string },
): OpResult<ProductCategory> {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return fail("A category needs a name.");
  if (name.length > 40) return fail("Keep a category's name to 40 characters.");
  const blurb = input.blurb.trim().slice(0, 200) || null;
  const sortOrder = input.sortOrder.trim() === "" ? 0 : Number(input.sortOrder);
  if (!Number.isInteger(sortOrder) || Math.abs(sortOrder) > 10_000) return fail("The order on the page has to be a whole number.");
  const same = categories.findCategoryByName(guildId, name);

  if (input.id === undefined) {
    if (same) return fail(`There's a **${same.name}** category already.`);
    if (categories.listCategories(guildId).length >= MAX_CATEGORIES) return fail(`That's ${MAX_CATEGORIES} categories already, the most there can be.`);
    const category = categories.createCategory({ guildId, name, blurb, sortOrder });
    logAction(client, { guildId, actorId, action: "products.category", summary: `Added the ${name} product category`, level: "minor" });
    return ok(category, [`Added **${name}**. File items under it from the catalogues.`]);
  }
  const existing = categories.getCategory(input.id);
  if (!existing || existing.guildId !== guildId) return fail("That category doesn't exist any more.");
  if (same && same.id !== existing.id) return fail(`There's a **${same.name}** category already.`);
  categories.updateCategory(existing.id, { name, blurb, sortOrder });
  logAction(client, {
    guildId,
    actorId,
    action: "products.category",
    summary: existing.name === name ? `Changed the ${name} product category` : `Renamed the ${existing.name} product category to ${name}`,
    level: "minor",
  });
  return ok(categories.getCategory(existing.id)!, [`Saved **${name}**.`]);
}

export function removeCategory(client: Client, actorId: string, guildId: string, id: number): OpResult<null> {
  const existing = categories.getCategory(id);
  if (!existing || existing.guildId !== guildId) return fail("That category doesn't exist any more.");
  const counts = categories.categoryCounts(guildId).get(id) ?? { shop: 0, wholesale: 0 };
  categories.deleteCategory(id);
  logAction(client, { guildId, actorId, action: "products.category", summary: `Removed the ${existing.name} product category`, level: "minor" });
  const left = counts.shop + counts.wholesale;
  return ok(null, [
    `Removed **${existing.name}**.${left > 0 ? ` Its ${left === 1 ? "item is" : `${left} items are`} still there, uncategorised.` : ""}`,
  ]);
}
