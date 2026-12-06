/**
 * The brand mark, as an SVG string.
 *
 * Same reasoning as `styles.ts` and `scripts.ts`: `tsc` only emits JavaScript,
 * so a file in `src` would never reach `dist` and the Dockerfile would need a
 * copy step. Keeping it in a module means the build stays exactly `tsc`.
 *
 * SVG rather than the original artwork for three reasons: it is text, so it fits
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
     aria-label="Harmony Hills Farmers Market">
  <defs>
    <clipPath id="mark-circle">
      <circle cx="32" cy="32" r="32" />
    </clipPath>
  </defs>

  <g clip-path="url(#mark-circle)">
    <rect width="64" height="64" fill="#fcf0dc" />

    <!-- The barn: a gabled roof a touch wider than its walls. -->
    <path d="M14 25 L32 13.5 L50 25 L46.5 25 L46.5 48 L17.5 48 L17.5 25 Z" fill="#c84e06" />

    <!-- The tall arched door and the short post beside it, cut out in cream. -->
    <path d="M29 47 V28.5 a3 3 0 0 1 6 0 V47" fill="none" stroke="#fcf0dc" stroke-width="2.2" />
    <rect x="37.6" y="35" width="2.6" height="13" fill="#fcf0dc" />

    <!-- The hill sweeping across the foot of the barn: a cream gap, the olive
         ridge, and the dark field beneath it. -->
    <path d="M2 47 C 17 39, 33 40, 49 53" fill="none" stroke="#fcf0dc" stroke-width="7" />
    <path d="M2 47 C 17 39, 33 40, 49 53" fill="none" stroke="#6b7447" stroke-width="3.2" />
    <path d="M3 58 C 12 49, 27 48, 38 58 Z" fill="#55574a" />
    <rect x="0" y="58" width="64" height="6" fill="#fcf0dc" />

    <!-- A sprig of leaves either side. -->
    <g fill="#6b7447">
      <ellipse cx="11" cy="24" rx="1.7" ry="3.4" transform="rotate(-35 11 24)" />
      <ellipse cx="15" cy="26" rx="1.6" ry="3.2" transform="rotate(25 15 26)" />
      <ellipse cx="10" cy="31" rx="1.7" ry="3.4" transform="rotate(-70 10 31)" />
      <ellipse cx="14.5" cy="33" rx="1.6" ry="3" transform="rotate(30 14.5 33)" />
      <ellipse cx="53" cy="31" rx="1.7" ry="3.4" transform="rotate(35 53 31)" />
      <ellipse cx="49.5" cy="35" rx="1.6" ry="3.2" transform="rotate(-25 49.5 35)" />
      <ellipse cx="55" cy="38" rx="1.7" ry="3.4" transform="rotate(70 55 38)" />
      <ellipse cx="50" cy="42" rx="1.7" ry="3.4" transform="rotate(-30 50 42)" />
      <ellipse cx="54" cy="45" rx="1.6" ry="3" transform="rotate(75 54 45)" />
    </g>
  </g>
</svg>
`.trim();
