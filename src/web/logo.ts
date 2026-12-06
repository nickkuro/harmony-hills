/**
 * The brand mark, as an SVG string.
 *
 * Same reasoning as `styles.ts` and `scripts.ts`: `tsc` only emits JavaScript,
 * so a file in `src` would never reach `dist` and the Dockerfile would need a
 * copy step. Keeping it in a module means the build stays exactly `tsc`.
 *
 * SVG rather than the original PNG for three reasons: it is text, so it fits
 * that pattern instead of needing a base64 blob; it stays crisp at any size,
 * and the sidebar renders it at 28px where the full artwork's detail would turn
 * to mud; and it costs about a kilobyte.
 *
 * Served from `/assets/logo.svg`, which the recommended vhost allows under
 * `img-src 'self'` — no external host, nothing for the CSP to block.
 *
 * The palette here is the source of the theme's brand tokens. Change a colour
 * in one place and it should change in the other.
 */
export const LOGO_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img"
     aria-label="Sustainable Horizons">
  <defs>
    <clipPath id="mark-circle">
      <circle cx="32" cy="32" r="32" />
    </clipPath>
    <linearGradient id="mark-sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f8d79b" />
      <stop offset="1" stop-color="#eaa841" />
    </linearGradient>
  </defs>

  <g clip-path="url(#mark-circle)">
    <rect width="64" height="64" fill="#235450" />
    <circle cx="32" cy="28" r="10.5" fill="url(#mark-sun)" />

    <!-- Three ridges, back to front: the sunlit tops, the clay middle
         distance, and the near-black treeline. -->
    <path d="M-2 41 L9 29 L17 35 L26 25 L34 34 L43 27 L53 37 L66 31 L66 66 L-2 66 Z"
          fill="#e8a33d" />
    <path d="M-2 47 L8 39 L17 45 L27 37 L37 46 L47 39 L57 47 L66 42 L66 66 L-2 66 Z"
          fill="#ab6c31" />
    <path d="M-2 55 L11 48 L23 54 L33 49 L45 55 L57 50 L66 56 L66 66 L-2 66 Z"
          fill="#2e2419" />

    <!-- The path out of the valley, which is the logo's one light shape
         below the sun and the thing that makes it read as a landscape. -->
    <path d="M31 49 C 26 55, 39 59, 29 66 L39 66 C 45 58, 34 55, 36 49 Z"
          fill="#e6dcc8" />

    <!-- Two firs for character. Any more is noise at 28px. -->
    <path d="M14 53 L17 45 L20 53 Z" fill="#241c13" />
    <path d="M46 54 L49 46 L52 54 Z" fill="#241c13" />
  </g>
</svg>
`.trim();
