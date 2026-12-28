/**
 * The navigation icons.
 *
 * Inline paths rather than an icon font or a sprite file: the recommended
 * vhost serves `default-src 'self'`, one more request is one more thing to
 * cache-bust, and a font that fails to load leaves a column of squares where
 * the menu used to be. These are drawn at 24×24 on a stroke of 1.7, which is
 * the weight that survives being scaled to the 16px the rail draws them at.
 *
 * Deliberately plain. An icon here is a landmark — something to aim at once
 * you know where things are — not a picture to work out. Where the shape for
 * a section is not obvious, the label is doing the work and the icon only has
 * to be *different from its neighbours*.
 */
export type IconName =
  | "overview"
  | "employment"
  | "applications"
  | "records"
  | "roster"
  | "activity"
  | "discipline"
  | "incidents"
  | "shifts"
  | "meetings"
  | "events"
  | "farm"
  | "treasury"
  | "budget"
  | "donations"
  | "policies"
  | "logs"
  | "settings"
  | "clock"
  | "docs"
  | "home"
  | "news"
  | "mail"
  | "search"
  | "keys";

const PATHS: Record<IconName, string> = {
  // A dial: the page that tells you where everything is.
  overview:
    "M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0M14.5 9.5 13 13l-3.5 1.5L11 11z",
  // An envelope.
  mail: "M3 6h18v12H3zM3 6l9 7 9-7",
  // A magnifying glass: find anything.
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.3 15.3 20 20",
  // A key: who can open what.
  keys: "M8 10.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M10.5 12.5 20 4M16.5 7.5l2 2M14.5 9.5l1.5 1.5",
  // A badge on a lanyard: your own record.
  employment: "M9 3h6v3H9zM5 6h14v15H5zM9 12h6M9 16h4",
  // A sheet of paper with writing on it.
  applications: "M6 3h9l3 3v15H6zM15 3v3h3M9 11h6M9 15h6",
  // A drawer of files.
  records: "M4 5h16v14H4zM4 10h16M10 5v5M10 14h4",
  // A row of people.
  roster: "M4 20v-2a4 4 0 0 1 8 0v2M8 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6M16 20v-2a4 4 0 0 0-3-3.9M15 4.2a3 3 0 0 1 0 5.6",
  // A pulse line: whether there is any sign of life.
  activity: "M3 12h4l2.5-6 4 13 2.5-7H21",
  // A warning triangle.
  discipline: "M12 4 2.5 20h19zM12 10v4M12 17.2v.1",
  // A flag on a pole.
  incidents: "M6 21V4M6 4h11l-2.5 4L17 12H6",
  // A clipboard with a tick.
  shifts: "M9 3h6v3H9zM5 6h14v15H5zM9 13l2 2 4-4",
  // A calendar page.
  meetings: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  // A tent: the market events.
  events: "M12 4v16M3 20 12 4l9 16M8.5 20l3.5-6 3.5 6",
  // A sprout.
  farm: "M12 21v-8M12 13c0-3-2.5-5-6-5 0 3 2.5 5 6 5M12 13c0-3 2.5-5 6-5 0 3-2.5 5-6 5",
  // A banknote.
  treasury: "M2 6h20v12H2zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M5 9v.1M19 15v.1",
  // Bars on a baseline: what things cost, side by side.
  budget: "M3 21h18M7 21v-7M12 21V7M17 21v-11",
  // A hand holding a heart.
  donations:
    "M12 21c-4-2.5-7-5.3-7-8.5A3.5 3.5 0 0 1 12 10a3.5 3.5 0 0 1 7 2.5c0 3.2-3 6-7 8.5",
  // An open book.
  policies: "M12 6C10 4.5 7.5 4 4 4v14c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4c-3.5 0-6 .5-8 2M12 6v16",
  // A folded newspaper.
  news: "M4 5h13v14H6a2 2 0 0 1-2-2V5M17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 12h7M7 15h4",
  // A list with a magnifier.
  logs: "M4 6h11M4 11h7M4 16h5M16 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M18.6 18.6 21 21",
  // A cog.
  settings:
    "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 0 1-4 0v-.1A1.6 1.6 0 0 0 7.9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H2a2 2 0 0 1 0-4h.1A1.6 1.6 0 0 0 4.6 7.9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V2a2 2 0 0 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H22a2 2 0 0 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1",
  // A clock face.
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3.5 2",
  // A question in a circle: where the writing about how all this works lives.
  docs: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.6 9.3a2.5 2.5 0 0 1 4.6 1.2c0 1.7-2.2 1.9-2.2 3.4M12 17.1v.1",
  // A house: the way back to wherever this reader starts.
  home: "M3 11 12 3.5 21 11M5.5 9v11.5h13V9M10 20.5v-6h4v6",
};

/**
 * One icon as an SVG string.
 *
 * Returned as markup rather than a component because the rail renders it
 * through `dangerouslySetInnerHTML`, and there is nothing here a caller
 * supplies — the name is a key into a table above, so a name that is not in
 * the table draws nothing rather than anything unexpected.
 */
export function icon(name: IconName): string {
  const path = PATHS[name];
  if (!path) return "";

  return (
    `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" ` +
    `fill="none" stroke="currentColor" stroke-width="1.7" ` +
    `stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
  );
}
