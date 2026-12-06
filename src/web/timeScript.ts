/**
 * How a time on the page is read back: in UTC, the server's time, with the
 * reader's own after it in (( )), in 12 or 24 hours as they chose.
 *
 * Shared by the dashboard's script and the public website's, so a time reads
 * the same on both: one reader with one choice, kept per character, sees one
 * shape of time wherever they look. Functions only, dropped into each
 * script's own wrapper; `localiseTimes()` is the one to call.
 */
export const TIME_SCRIPT = `
  /**
   * How the reader likes times, as the server set it on the page from their
   * choice in the menu under their name: 12 or 24 hours, and their own time
   * or not.
   */
  function timeStyle() {
    var root = document.documentElement;
    return {
      twelve: root.getAttribute("data-hours") !== "24",
      local: root.getAttribute("data-local") !== "off",
    };
  }

  /**
   * Every time in UTC, the server's time, which is what staff type and what
   * the game runs on, with the reader's own after it in OOC brackets:
   * "25/SEP/2026 7:00 PM UTC (( 3:00 PM your time ))".
   *
   * The server writes UTC already; this redraws it in the reader's 12 or 24
   * hours and adds their own. Their date is only said where it isn't UTC's,
   * and nothing is added for somebody whose own time is UTC. A date with no
   * time stays UTC's date: moving it into their day could make it another day.
   */
  function localiseTimes() {
    var style = timeStyle();
    var nodes = document.querySelectorAll("time[datetime]");
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];

      // The clocks are the exception: each is labelled with the zone it is
      // read in, and ticks on its own.
      if (el.hasAttribute("data-clock")) continue;

      var d = new Date(el.getAttribute("datetime"));
      if (isNaN(d.getTime())) continue;

      // Written the GTA:World way, 25/SEP/2026, rather than in whatever shape
      // the browser's locale prefers: every date on the site reads alike.
      if (el.getAttribute("data-fmt") === "date") {
        el.textContent = gtawDay(d, true);
        continue;
      }
      // Just the time, for something from today: a mail list's newest rows.
      if (el.getAttribute("data-fmt") === "clock") {
        el.textContent = clockOf(d, true, style.twelve) + " UTC";
        el.title = clockOf(d, false, style.twelve) + " your time";
        continue;
      }
      el.textContent = gtawDay(d, true) + " " + clockOf(d, true, style.twelve) + " UTC";
      var own = (gtawDay(d, false) === gtawDay(d, true) ? "" : gtawDay(d, false) + " ") + clockOf(d, false, style.twelve);
      el.title = own + " your time";
      if (style.local && d.getTimezoneOffset() !== 0) {
        // Not "ooc": that class is the bordered OOC callout elsewhere.
        var mine = document.createElement("span");
        mine.className = "own-time";
        mine.textContent = " (( " + own + " your time ))";
        el.appendChild(mine);
      }
    }
  }

  /** 19:00, or 7:00 PM, in UTC or the reader's own. */
  function clockOf(d, utc, twelve) {
    var h = utc ? d.getUTCHours() : d.getHours();
    var m = pad(utc ? d.getUTCMinutes() : d.getMinutes());
    if (!twelve) return pad(h) + ":" + m;
    return (h % 12 || 12) + ":" + m + " " + (h < 12 ? "AM" : "PM");
  }

  /** A clock face, 19:00:05, as 7:00:05 PM for somebody reading 12 hours. */
  function faceIn(time, twelve) {
    if (!twelve) return time;
    var h = Number(time.slice(0, 2));
    return (h % 12 || 12) + time.slice(2) + (h < 12 ? " AM" : " PM");
  }

  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }

  var MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

  /** 25/SEP/2026, in the reader's own day or in UTC's. */
  function gtawDay(d, utc) {
    return utc
      ? pad(d.getUTCDate()) + "/" + MONTHS[d.getUTCMonth()] + "/" + d.getUTCFullYear()
      : pad(d.getDate()) + "/" + MONTHS[d.getMonth()] + "/" + d.getFullYear();
  }
`.trim();
