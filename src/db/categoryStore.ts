import { getDatabase } from "./schema.js";

/**
 * What the market's products are filed under.
 *
 * One list serves both catalogues, the public shop and the wholesale one,
 * since a crate of apples and a bag of apples are both fruit. An item can be
 * in as many categories as suit it (Fruit and Seasonal, say), or none, and
 * there can be as many categories as the market likes. The storefronts show
 * items under each of their categories' headings, in the categories' order,
 * with anything uncategorised last.
 */

/** Which catalogue an item is from. */
export type Catalogue = "shop" | "wholesale";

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

/** Removes a category. Its items stay, in whatever other categories they're in. */
export function deleteCategory(id: number): void {
  const database = getDatabase();
  database.transaction(() => {
    database.prepare("DELETE FROM product_category_items WHERE category_id = ?").run(id);
    database.prepare("DELETE FROM product_categories WHERE id = ?").run(id);
  })();
}

/** Each item's categories, by item id, for one catalogue. Items in none are left out. */
export function categoriesOf(catalogue: Catalogue, itemIds: number[]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  if (itemIds.length === 0) return out;
  const rows = getDatabase()
    .prepare(
      `SELECT l.item_id, l.category_id FROM product_category_items l
         JOIN product_categories c ON c.id = l.category_id
        WHERE l.catalogue = ? AND l.item_id IN (${itemIds.map(() => "?").join(", ")})
        ORDER BY c.sort_order, c.name COLLATE NOCASE`,
    )
    .all(catalogue, ...itemIds) as { item_id: number; category_id: number }[];
  for (const row of rows) out.set(row.item_id, [...(out.get(row.item_id) ?? []), row.category_id]);
  return out;
}

/** Puts an item in exactly these categories, taking it out of any others. */
export function setItemCategories(catalogue: Catalogue, itemId: number, categoryIds: number[]): void {
  const database = getDatabase();
  database.transaction(() => {
    database.prepare("DELETE FROM product_category_items WHERE catalogue = ? AND item_id = ?").run(catalogue, itemId);
    const add = database.prepare("INSERT OR IGNORE INTO product_category_items (category_id, catalogue, item_id) VALUES (?, ?, ?)");
    for (const categoryId of new Set(categoryIds)) add.run(categoryId, catalogue, itemId);
  })();
}

/** How many shop and wholesale items each category has, by id. */
export function categoryCounts(guildId: string): Map<number, { shop: number; wholesale: number }> {
  const counts = new Map<number, { shop: number; wholesale: number }>();
  const rows = getDatabase()
    .prepare(
      `SELECT l.category_id AS id, l.catalogue, COUNT(*) AS n FROM product_category_items l
         JOIN product_categories c ON c.id = l.category_id
        WHERE c.guild_id = ? GROUP BY l.category_id, l.catalogue`,
    )
    .all(guildId) as { id: number; catalogue: Catalogue; n: number }[];
  for (const row of rows) {
    const entry = counts.get(row.id) ?? { shop: 0, wholesale: 0 };
    entry[row.catalogue] = row.n;
    counts.set(row.id, entry);
  }
  return counts;
}

/**
 * Items in their categories, for a storefront or a list: each category with
 * its items, in order, then anything in none. An item in two categories is
 * in both groups. Empty categories are left out.
 */
export function groupByCategory<T extends { categoryIds: number[] }>(
  items: T[],
  categories: ProductCategory[],
): { category: ProductCategory | null; items: T[] }[] {
  const groups: { category: ProductCategory | null; items: T[] }[] = categories
    .map((category) => ({ category, items: items.filter((item) => item.categoryIds.includes(category.id)) }))
    .filter((group) => group.items.length > 0);
  const known = new Set(categories.map((category) => category.id));
  const loose = items.filter((item) => !item.categoryIds.some((id) => known.has(id)));
  if (loose.length > 0) groups.push({ category: null, items: loose });
  return groups;
}
