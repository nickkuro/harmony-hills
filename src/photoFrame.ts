/**
 * How a photo sits in the space it fills, set by dragging it about and
 * zooming, the way a cover photo is repositioned.
 *
 * Photos are cropped to fit wherever they go: a wide strip for a hero, 4:3 in
 * a card, 16:9 on a news card. `x` and `y` are the point that stays in view,
 * as a percentage across and down the photo, and `zoom` is how far in it is,
 * as a percentage. Whole numbers on purpose: pages draw them with a class per
 * value (`frameClasses`, `FRAME_RULES`), because neither the website's nor the
 * dashboard's security policy allows a style written on the element itself.
 * Kept beside wherever the photo is used rather than on the photo, so the
 * same photo can be framed one way in a hero and another in a card.
 */
export interface PhotoFrame {
  x: number;
  y: number;
  zoom: number;
}

export const FRAME_ZOOM = { min: 100, max: 300, step: 5 } as const;

/** A frame, kept in range. Null for none, or for centred and unzoomed, which is the same thing. */
export function readFrame(value: unknown): PhotoFrame | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const whole = (input: unknown, min: number, max: number, step = 1): number | null => {
    const n = typeof input === "string" && input.trim() !== "" ? Number(input) : input;
    if (typeof n !== "number" || !Number.isFinite(n)) return null;
    return Math.min(max, Math.max(min, Math.round(n / step) * step));
  };
  const x = whole(raw.x, 0, 100);
  const y = whole(raw.y, 0, 100);
  const zoom = whole(raw.zoom ?? FRAME_ZOOM.min, FRAME_ZOOM.min, FRAME_ZOOM.max, FRAME_ZOOM.step);
  if (x === null || y === null || zoom === null) return null;
  if (x === 50 && y === 50 && zoom === FRAME_ZOOM.min) return null;
  return { x, y, zoom };
}

/** The classes that draw a frame, or nothing for none. */
export function frameClasses(frame: unknown): string {
  const framed = readFrame(frame);
  return framed ? `framed fx-${framed.x} fy-${framed.y} fz-${framed.zoom}` : "";
}

/**
 * The stylesheet rules behind those classes: one per whole-number position
 * across and down, and per zoom step, each setting a custom property the
 * `.framed` rule reads. Zooming goes in towards the point being kept in view.
 * Shared by the website's stylesheet and the dashboard's, which previews a
 * news photo the way the site will show it.
 */
export const FRAME_RULES = [
  "img.framed { object-position: var(--fx, 50%) var(--fy, 50%); transform-origin: var(--fx, 50%) var(--fy, 50%); transform: scale(var(--fz, 1)); }",
  ...Array.from({ length: 101 }, (_, n) => `.fx-${n} { --fx: ${n}%; } .fy-${n} { --fy: ${n}%; }`),
  ...Array.from({ length: (FRAME_ZOOM.max - FRAME_ZOOM.min) / FRAME_ZOOM.step + 1 }, (_, i) => {
    const zoom = FRAME_ZOOM.min + i * FRAME_ZOOM.step;
    return `.fz-${zoom} { --fz: ${zoom / 100}; }`;
  }),
].join("\n");
