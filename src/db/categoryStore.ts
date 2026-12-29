import { getDatabase } from "./schema.js";

/**
 * What the market's products are filed under.
 *
 * One list serves both catalogues, the public shop and the wholesale one,
 * since a crate of apples and a bag of apples are both fruit. An item has one
 * category or none; the storefronts show items under their category's
 * heading, in the categories' order, with anything uncategorised last.
 */

export interface ProductCategory {
  id: number;
  guildId: string;
  name: string;
  /** A line under the heading on the storefronts. */
  blurb: string | null;
  sortOrder: number;
}

interface Row {
  id: number;
  guild_id: string;
  name: string;
  blurb: string | null;
  sort_order: number;
}

const toCategory = (row: Row): ProductCategory => ({
  id: row.id,
  guildId: row.guild_id,
  name: row.name,
  blurb: row.blurb,
  sortOrder: row.sort_order,
});

export function listCategories(guildId: string): ProductCategory[] {
  return (
    getDatabase()
      .prepare("SELECT * FROM product_categories WHERE guild_id = ? ORDER BY sort_order, name COLLATE NOCASE")
      .all(guildId) as Row[]
  ).map(toCategory);
}

export function getCategory(id: number): ProductCategory | null {
  const row = getDatabase().prepare("SELECT * FROM product_categories WHERE id = ?").get(id) as Row | undefined;
  return row ? toCategory(row) : null;
}

export function findCategoryByName(guildId: string, name: string): ProductCategory | null {
  const row = getDatabase()
    .prepare("SELECT * FROM product_categories WHERE guild_id = ? AND name = ? COLLATE NOCASE")
    .get(guildId, name) as Row | undefined;
  return row ? toCategory(row) : null;
}

export function createCategory(input: Omit<ProductCategory, "id">): ProductCategory {
  const result = getDatabase()
    .prepare("INSERT INTO product_categories (guild_id, name, blurb, sort_order, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(input.guildId, input.name, input.blurb, input.sortOrder, Date.now());
  return getCategory(Number(result.lastInsertRowid))!;
}

export function updateCategory(id: number, patch: Pick<ProductCategory, "name" | "blurb" | "sortOrder">): void {
  getDatabase()
    .prepare("UPDATE product_categories SET name = ?, blurb = ?, sort_order = ? WHERE id = ?")
    .run(patch.name, patch.blurb, patch.sortOrder, id);
}

/** Removes a category. Its items stay, uncategorised. */
export function deleteCategory(id: number): void {
  const database = getDatabase();
  database.transaction(() => {
    database.prepare("UPDATE shop_items SET category_id = NULL WHERE category_id = ?").run(id);
    database.prepare("UPDATE catalogue_items SET category_id = NULL WHERE category_id = ?").run(id);
    database.prepare("DELETE FROM product_categories WHERE id = ?").run(id);
  })();
}

/** How many shop and wholesale items each category has, by id. */
export function categoryCounts(guildId: string): Map<number, { shop: number; wholesale: number }> {
  const counts = new Map<number, { shop: number; wholesale: number }>();
  const database = getDatabase();
  for (const [table, key] of [["shop_items", "shop"], ["catalogue_items", "wholesale"]] as const) {
    const rows = database
      .prepare(`SELECT category_id AS id, COUNT(*) AS n FROM ${table} WHERE guild_id = ? AND category_id IS NOT NULL GROUP BY category_id`)
      .all(guildId) as { id: number; n: number }[];
    for (const row of rows) {
      const entry = counts.get(row.id) ?? { shop: 0, wholesale: 0 };
      entry[key] = row.n;
      counts.set(row.id, entry);
    }
  }
  return counts;
}

/**
 * Items in their categories, for a storefront or a list: each category with
 * items, in order, then anything without one. Empty categories are left out.
 */
export function groupByCategory<T extends { categoryId: number | null }>(
  items: T[],
  categories: ProductCategory[],
): { category: ProductCategory | null; items: T[] }[] {
  const groups: { category: ProductCategory | null; items: T[] }[] = categories
    .map((category) => ({ category, items: items.filter((item) => item.categoryId === category.id) }))
    .filter((group) => group.items.length > 0);
  const known = new Set(categories.map((category) => category.id));
  const loose = items.filter((item) => item.categoryId === null || !known.has(item.categoryId));
  if (loose.length > 0) groups.push({ category: null, items: loose });
  return groups;
}
