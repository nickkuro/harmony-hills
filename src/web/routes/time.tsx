import type { FC } from "hono/jsx";
import { utcDate, utcTime } from "../../clock.js";

/**
 * The clocks.
 *
 * The rail carries the UTC time on every page, which answers the question
 * while you are already looking at something else. This is the page for when
 * that is the question: the same clock at a size you can read across a desk,
 * and under it the same instant as the reader's own machine tells it.
 *
 * Both faces are the same instant, not two readings taken a moment apart —
 * they tick together off one call, so the pair can be read as a conversion.
 */
export const TimePage: FC<{ now: Date }> = ({ now }) => {
  const iso = now.toISOString();

  return (
    <>
      <h1>Time</h1>
      <p class="sub">
        Shifts, payment periods and every line of the log are filed in UTC, and
        the times elsewhere on the dashboard are turned into your own timezone
        as they are drawn. This is the clock they are all filed against.
      </p>

      <div class="clocks">
        <section class="clock-face">
          <h2>UTC</h2>
          <time class="face" datetime={iso} data-clock="time">
            {utcTime(now)}
          </time>
          <time class="on" datetime={iso.slice(0, 10)} data-clock="date">
            {utcDate(now)}
          </time>
          <p class="muted tiny">What the records are kept in.</p>
        </section>

        {/*
          Under the clock that matters and quieter than it, because it is the
          one figure here the reader already has: it is on the phone in their
          hand and in the corner of the screen they are reading this on. It
          earns its place by sitting next to UTC, not by being said loudly.

          Bracketed because it is the reader's own hour rather than anything
          the records know about — as out of character as the footer.
        */}
        <section class="clock-face quiet">
          <h2>(( Where you are ))</h2>
          {/*
            An em dash until the script fills it in. The server cannot know the
            reader's timezone — the browser is the only thing that does — so
            this is the one figure on the dashboard that cannot be rendered
            with scripting off, and the line underneath says so rather than
            leaving a dash to be puzzled over.
          */}
          <time class="face" datetime={iso} data-clock="local-time">
            —
          </time>
          <time class="on" datetime={iso} data-clock="local-date">
            —
          </time>
          <p class="muted tiny" data-clock="zone">
            Read off your own machine, so this one needs scripting.
          </p>
        </section>
      </div>

      {/*
        The converter. Worked out in the browser, which is the only thing that
        knows the reader's timezone, as they type: no round trip, nothing
        sent. Each row's date starts on today, so a time alone is enough.
      */}
      <section class="converter" data-converter>
        <h2>Convert a time</h2>
        <p class="muted tiny" data-conv="noscript">
          The converter works your timezone out in your browser, so it needs scripting.
        </p>
        <div class="convert-row">
          <p class="convert-head">
            (( Your time )) → UTC <span class="muted tiny" data-conv="zone" />
          </p>
          <div class="convert-inputs">
            <input type="date" data-conv="mine-date" aria-label="Your date" />
            <input type="time" data-conv="mine-time" aria-label="Your time" />
            <button class="btn small ghost" type="button" data-conv="mine-now">
              Use my current time
            </button>
          </div>
          <p class="convert-out" data-conv="mine-out" aria-live="polite" />
        </div>
        <div class="convert-row">
          <p class="convert-head">UTC → (( your time ))</p>
          <div class="convert-inputs">
            <input type="date" data-conv="utc-date" aria-label="UTC date" />
            <input type="time" data-conv="utc-time" aria-label="UTC time" />
            <button class="btn small ghost" type="button" data-conv="utc-now">
              Use UTC now
            </button>
          </div>
          <p class="convert-out" data-conv="utc-out" aria-live="polite" />
        </div>
        <p class="muted tiny">
          In Discord, <code>/time</code> does the same: try <code>/time time:7pm timezone:EST</code>.
        </p>
      </section>
    </>
  );
};
