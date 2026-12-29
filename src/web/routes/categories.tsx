import type { FC } from "hono/jsx";
import { Empty } from "../layout.js";
import type { ProductCategory } from "../../db/categoryStore.js";

/**
 * Product categories: one list for the shop and the wholesale catalogue.
 * Items are filed under them from each catalogue's item form.
 */

export const CategoriesPage: FC<{
  categories: ProductCategory[];
  counts: Map<number, { shop: number; wholesale: number }>;
  canSetUp: boolean;
  csrf: string;
}> = ({ categories, counts, canSetUp, csrf }) => (
  <>
    <h1>Product categories</h1>
    <p class="sub">
      What the market's products are filed under, for the <a href="/shop-orders/catalogue">shop</a> and the{" "}
      <a href="/orders/catalogue">wholesale catalogue</a> alike. Both storefronts show items under their category's heading,
      in the order set here, with anything uncategorised last. Pick an item's category on its form in either catalogue.
    </p>
    {categories.length === 0 ? <Empty>No categories yet. Add the first below: Fruit, say.</Empty> : null}
    <section class="manage positions">
      {categories.map((category) => {
        const count = counts.get(category.id) ?? { shop: 0, wholesale: 0 };
        return (
          <details class="position-card" id={`category-${category.id}`}>
            <summary>
              <span class="position-name">{category.name}</span>
              <span class="muted small">
                {count.shop} in the shop · {count.wholesale} wholesale
              </span>
            </summary>
            <div class="position-body">
              {canSetUp ? (
                <>
                  <CategoryForm category={category} csrf={csrf} />
                  <form method="post" action={`/orders/categories/${category.id}/remove`} class="actions">
                    <input type="hidden" name="_csrf" value={csrf} />
                    <button class="btn ghost small" type="submit">
                      Remove {category.name}
                    </button>
                    <span class="muted small">Its items stay, uncategorised.</span>
                  </form>
                </>
              ) : (
                <p class="muted">{category.blurb ?? ""}</p>
              )}
            </div>
          </details>
        );
      })}
    </section>
    {canSetUp ? (
      <section class="manage">
        <h2>Add a category</h2>
        <CategoryForm category={null} csrf={csrf} />
      </section>
    ) : null}
  </>
);

const CategoryForm: FC<{ category: ProductCategory | null; csrf: string }> = ({ category, csrf }) => (
  <form method="post" action={category ? `/orders/categories/${category.id}` : "/orders/categories/new"} class="stacked">
    <input type="hidden" name="_csrf" value={csrf} />
    <label>
      Name
      <input type="text" name="name" maxlength={40} required value={category?.name ?? ""} placeholder="Fruit" autocomplete="off" />
    </label>
    <label>
      A line under the heading
      <input type="text" name="blurb" maxlength={200} value={category?.blurb ?? ""} placeholder="Optional: picked this week from the orchard" autocomplete="off" />
    </label>
    <label>
      Place on the page
      <input type="text" name="sort_order" inputmode="numeric" value={category ? String(category.sortOrder) : "0"} autocomplete="off" />
      <span class="muted">Lower comes first. Equal places go by name.</span>
    </label>
    <button class="btn" type="submit">
      {category ? `Save ${category.name}` : "Add category"}
    </button>
  </form>
);

/**
 * The category picker on an item's form, in either catalogue: a box for each
 * category, as many ticked as suit it. The hidden field says the form had
 * the picker, so ticking none takes an item out of every category.
 */
export const CategoryPicker: FC<{ categories: ProductCategory[]; selected: number[] }> = ({ categories, selected }) => (
  <fieldset class="category-picker">
    <legend>Categories</legend>
    <input type="hidden" name="categories_sent" value="1" />
    {categories.length === 0 ? (
      <span class="muted">
        <a href="/orders/categories">Add categories</a> to file items under them.
      </span>
    ) : (
      <div class="chips">
        {categories.map((category) => (
          <label class="chip">
            <input type="checkbox" name="categories" value={String(category.id)} checked={selected.includes(category.id) ? true : undefined} />
            <span class="mark" aria-hidden="true" />
            <span>{category.name}</span>
          </label>
        ))}
      </div>
    )}
    {categories.length > 0 ? <span class="muted small">Tick as many as suit it, or none.</span> : null}
  </fieldset>
);

/** The names of an item's categories, as tags beside it in a list. */
export const CategoryTags: FC<{ categories: ProductCategory[]; ids: number[] }> = ({ categories, ids }) => (
  <>
    {categories
      .filter((category) => ids.includes(category.id))
      .map((category) => (
        <span class="tag category-tag">{category.name}</span>
      ))}
  </>
);

/**
 * Items for a dashboard list: each once, under the first of its categories
 * (the order on the categories page), then anything in none.
 */
export function firstCategoryGroups<T extends { categoryIds: number[] }>(
  items: T[],
  categories: ProductCategory[],
): { category: ProductCategory | null; items: T[] }[] {
  const known = new Set(categories.map((category) => category.id));
  const firstOf = (item: T) => categories.find((category) => item.categoryIds.includes(category.id)) ?? null;
  const groups = categories
    .map((category) => ({ category: category as ProductCategory | null, items: items.filter((item) => firstOf(item)?.id === category.id) }))
    .filter((group) => group.items.length > 0);
  const loose = items.filter((item) => !item.categoryIds.some((id) => known.has(id)));
  if (loose.length > 0) groups.push({ category: null, items: loose });
  return groups;
}
