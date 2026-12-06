import {
  BLOCK_META,
  blankBlock,
  frameKey,
  isBlockType,
  newBlockId,
  readBlock,
  type Block,
  type FieldSpec,
  type PhotoFrame,
} from "./blocks.js";

/**
 * The changes an editor makes to a page, as plain functions of its blocks.
 *
 * Every one takes the blocks as they stand and returns them changed, so the
 * editor's buttons, the plain-form fallback and the script all make the same
 * change the same way, and none of them ever writes to the database directly.
 * Saving is `ops/site.ts`'s job.
 */

export type FormValues = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[value.length - 1] ?? "";
  return value ?? "";
}

function all(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value;
  return value === undefined || value === "" ? [] : [value];
}

/**
 * One field's value out of a form, named the way `EditorForm` names it.
 *
 * `heading`, `primary.label`, `cards.2.title`, `images` — a dotted path, with
 * list items numbered. A toggle arrives as a hidden `0` and, when ticked, a
 * `1` after it, so the last value is the answer.
 */
function fieldFromForm(spec: FieldSpec, name: string, form: FormValues): unknown {
  switch (spec.kind) {
    case "link":
      return { label: first(form[`${name}.label`]), href: first(form[`${name}.href`]) };
    case "toggle":
      return first(form[name]) === "1";
    case "images":
      return all(form[name]).map(Number);
    case "list": {
      const items: Record<string, unknown>[] = [];
      for (let i = 0; i < spec.max + 1; i += 1) {
        // A ticked "remove" drops the item; an untouched blank one is dropped
        // by `readBlock` for having nothing in it.
        if (first(form[`${name}.${i}.remove`]) === "1") continue;
        const item: Record<string, unknown> = {};
        let present = false;
        for (const inner of spec.item) {
          const innerName = `${name}.${i}.${inner.key}`;
          if (Object.keys(form).some((key) => key === innerName || key.startsWith(`${innerName}.`))) present = true;
          item[inner.key] = fieldFromForm(inner, innerName, form);
          if (inner.kind === "image") item[frameKey(inner.key)] = frameFromForm(innerName, form, item[inner.key]);
        }
        if (present) items.push(item);
      }
      return items;
    }
    default:
      return first(form[name]);
  }
}

/**
 * An image field's framing from the form's sliders, or undefined where the
 * form had none. The form says which photo the sliders were set for, and a
 * different photo chosen in the same save starts centred: the old framing
 * was for another picture.
 */
function frameFromForm(name: string, form: FormValues, chosen: unknown): PhotoFrame | null | undefined {
  const base = frameKey(name);
  if (form[`${base}.x`] === undefined) return undefined;
  if (first(form[`${base}.for`]) !== String(chosen ?? "")) return null;
  return {
    x: Number(first(form[`${base}.x`])),
    y: Number(first(form[`${base}.y`])),
    zoom: Number(first(form[`${base}.zoom`])),
  };
}

/** A block rebuilt from its settings form. Fields the form didn't carry keep their value. */
export function blockFromForm(current: Block, form: FormValues): Block {
  const raw: Record<string, unknown> = { ...current };
  for (const spec of BLOCK_META[current.type].fields) {
    const carried = Object.keys(form).some((key) => key === spec.key || key.startsWith(`${spec.key}.`));
    if (!carried) continue;
    raw[spec.key] = fieldFromForm(spec, spec.key, form);
    if (spec.kind === "image") {
      const frame = frameFromForm(spec.key, form, raw[spec.key]);
      if (frame !== undefined) raw[frameKey(spec.key)] = frame;
    }
    if (spec.kind === "images") raw[frameKey(spec.key)] = galleryFramesFromForm(spec.key, form, raw[spec.key], current[frameKey(spec.key)]);
  }
  return readBlock(raw) ?? current;
}

/**
 * A gallery's framing from its form: each photo still ticked keeps what its
 * sliders say, or what it had where the form had no sliders for it, as for a
 * photo ticked for the first time. `readBlock` drops the rest.
 */
function galleryFramesFromForm(name: string, form: FormValues, chosen: unknown, before: unknown): Record<string, unknown> {
  const base = frameKey(name);
  const had = before && typeof before === "object" ? (before as Record<string, unknown>) : {};
  const frames: Record<string, unknown> = {};
  for (const id of Array.isArray(chosen) ? chosen : []) {
    const at = `${base}.${id}`;
    frames[String(id)] =
      form[`${at}.x`] === undefined
        ? had[String(id)]
        : { x: Number(first(form[`${at}.x`])), y: Number(first(form[`${at}.y`])), zoom: Number(first(form[`${at}.zoom`])) };
  }
  return frames;
}

/**
 * How one photo sits in its frame, from dragging and zooming it on the page.
 *
 * `path` is the `data-frame` mark the renderer put on the photo: `image`,
 * `cards.2.image`, or `images.14` for photo 14 in a gallery. Null where
 * there's no such photo field, or no photo in it.
 */
export function setFrame(blocks: Block[], blockId: string, path: string, frame: { x: string; y: string; zoom: string }): Block[] | null {
  const index = blocks.findIndex((block) => block.id === blockId);
  if (index < 0) return null;
  const block = blocks[index]!;
  const [key, itemIndex, innerKey] = path.split(".");
  const spec = BLOCK_META[block.type].fields.find((field) => field.key === key);
  if (!spec) return null;
  const value = { x: Number(frame.x), y: Number(frame.y), zoom: Number(frame.zoom) };
  if (![value.x, value.y, value.zoom].every(Number.isFinite)) return null;

  const raw: Record<string, unknown> = { ...block };
  if (spec.kind === "list" && itemIndex !== undefined && innerKey !== undefined) {
    const inner = spec.item.find((field) => field.key === innerKey);
    const items = Array.isArray(block[spec.key]) ? [...(block[spec.key] as Record<string, unknown>[])] : [];
    const i = Number(itemIndex);
    if (!inner || inner.kind !== "image" || !Number.isInteger(i) || typeof items[i]?.[innerKey] !== "number") return null;
    items[i] = { ...items[i], [frameKey(innerKey)]: value };
    raw[spec.key] = items;
  } else if (itemIndex === undefined && spec.kind === "image" && typeof block[spec.key] === "number") {
    raw[frameKey(spec.key)] = value;
  } else if (spec.kind === "images" && itemIndex !== undefined && innerKey === undefined) {
    const shown = Array.isArray(block[spec.key]) ? (block[spec.key] as number[]) : [];
    if (!shown.includes(Number(itemIndex))) return null;
    const had = block[frameKey(spec.key)];
    raw[frameKey(spec.key)] = { ...(had && typeof had === "object" ? had : {}), [itemIndex]: value };
  } else {
    return null;
  }

  const next = [...blocks];
  next[index] = readBlock(raw) ?? block;
  return next;
}

/**
 * One piece of text typed straight into the page.
 *
 * `path` is the `data-edit` mark the renderer put on it: `heading`, or
 * `cards.2.title`. Only plain-text fields can be typed into this way; markdown
 * is edited in the form, where its asterisks can be seen.
 */
export function setText(blocks: Block[], blockId: string, path: string, text: string): Block[] | null {
  const index = blocks.findIndex((block) => block.id === blockId);
  if (index < 0) return null;
  const block = blocks[index]!;
  const parts = path.split(".");
  const [key, itemIndex, innerKey] = parts;
  const spec = BLOCK_META[block.type].fields.find((field) => field.key === key);
  if (!spec) return null;

  const raw: Record<string, unknown> = { ...block };
  if (spec.kind === "list" && parts.length === 3 && itemIndex !== undefined && innerKey !== undefined) {
    const inner = spec.item.find((field) => field.key === innerKey);
    const items = Array.isArray(block[spec.key]) ? [...(block[spec.key] as Record<string, unknown>[])] : [];
    const i = Number(itemIndex);
    if (!inner || !Number.isInteger(i) || !items[i] || (inner.kind !== "text" && inner.kind !== "textarea")) return null;
    items[i] = { ...items[i], [innerKey]: text };
    raw[spec.key] = items;
  } else if (parts.length === 1 && (spec.kind === "text" || spec.kind === "textarea")) {
    raw[spec.key] = text;
  } else {
    return null;
  }

  const next = [...blocks];
  next[index] = readBlock(raw) ?? block;
  return next;
}

export type BlockAction = "up" | "down" | "duplicate" | "hide" | "show" | "delete";

export function isBlockAction(value: string): value is BlockAction {
  return ["up", "down", "duplicate", "hide", "show", "delete"].includes(value);
}

/** Moves, copies, hides or removes one block. Null when the block isn't there. */
export function applyAction(blocks: Block[], blockId: string, action: BlockAction): Block[] | null {
  const index = blocks.findIndex((block) => block.id === blockId);
  if (index < 0) return null;
  const next = [...blocks];

  switch (action) {
    case "up":
      if (index === 0) return next;
      [next[index - 1], next[index]] = [next[index]!, next[index - 1]!];
      return next;
    case "down":
      if (index === next.length - 1) return next;
      [next[index + 1], next[index]] = [next[index]!, next[index + 1]!];
      return next;
    case "duplicate":
      next.splice(index + 1, 0, { ...structuredClone(next[index]!), id: newBlockId() });
      return next;
    case "hide":
    case "show":
      next[index] = { ...next[index]!, hidden: action === "hide" };
      return next;
    case "delete":
      next.splice(index, 1);
      return next;
  }
}

/** A new block of a type, after the one named — or at the top when none is. */
export function addBlock(blocks: Block[], afterId: string | null, type: string): { blocks: Block[]; added: Block } | null {
  if (!isBlockType(type)) return null;
  const added = blankBlock(type);
  const next = [...blocks];
  const index = afterId ? next.findIndex((block) => block.id === afterId) : -1;
  next.splice(index + 1, 0, added);
  return { blocks: next, added };
}
