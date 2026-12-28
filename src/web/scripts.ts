import { TIME_SCRIPT } from "./timeScript.js";

/**
 * The dashboard's only JavaScript, as a string.
 *
 * Served from `/assets/app.js` rather than written inline, because the
 * recommended Apache vhost sets `default-src 'self'` with no `script-src`,
 * and that blocks inline scripts outright. An inline `<script>` here fails
 * silently in production while working perfectly in any local test that
 * renders HTML without executing it, which is exactly how it went unnoticed.
 *
 * Same trick as the stylesheet: kept in a module so the build stays `tsc` and
 * no asset copying enters the Dockerfile.
 *
 * Everything here is an enhancement. With scripting off, or blocked again by
 * some future header, every page still works: times read as UTC and every form
 * field shows.
 */
export const SCRIPT = `
(function () {
  "use strict";

  ${TIME_SCRIPT}

  /**
   * The clock face, cut out of "Sat, 22 Aug 2026 03:22:52 GMT".
   *
   * toUTCString is specified down to the character, so these two slices are
   * the same on every engine and match what the server rendered. See the note
   * in clock.ts, which cuts them at the other end.
   */
  function faceOf(at) {
    var s = at.toUTCString();
    return { time: s.slice(17, 25), date: s.slice(5, 16).replace(/ /g, "/").toUpperCase() };
  }

  /**
   * The same face, read as the reader's own wall clock.
   *
   * Winding the instant back by the timezone offset puts local time into the
   * UTC fields, so one formatter serves both faces and the two read in the
   * same shape — which is the whole point of showing them together.
   */
  function localFaceOf(at) {
    return faceOf(new Date(at.getTime() - at.getTimezoneOffset() * 60000));
  }

  /** "Europe/London · UTC+01:00", or as much of it as the browser will say. */
  function zoneLabel(at) {
    var offset = -at.getTimezoneOffset();
    var mins = Math.abs(offset);
    var label =
      "UTC" + (offset < 0 ? "-" : "+") + pad(Math.floor(mins / 60)) + ":" + pad(mins % 60);

    var name = "";
    try {
      name = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch (error) {
      // An older engine, or one that won't say. The offset alone is enough.
    }

    return name ? name + " · " + label : label;
  }

  function write(nodes, text, stamp) {
    for (var i = 0; i < nodes.length; i += 1) {
      nodes[i].textContent = text;
      nodes[i].setAttribute("datetime", stamp);
    }
  }

  /**
   * Starts every clock on the page.
   *
   * The server rendered the hour it served the page, which is right once and
   * then quietly wrong for as long as the tab is left open — a stale clock is
   * worse than none. The reader's own is worse still: it cannot be rendered at
   * all, because the server has no idea what timezone they are in.
   *
   * All of them are collected rather than the first of each, because the bar
   * clock and the clock on /time are both on the page at once and a face that
   * stopped would be the one thing nobody would check.
   */
  function startClocks() {
    var utcTimes = document.querySelectorAll('[data-clock="time"]');
    var utcDates = document.querySelectorAll('[data-clock="date"]');
    var localTimes = document.querySelectorAll('[data-clock="local-time"]');
    var localDates = document.querySelectorAll('[data-clock="local-date"]');
    var zone = document.querySelector('[data-clock="zone"]');

    if (utcTimes.length + localTimes.length === 0) return;

    // Rewritten when it changes rather than on every tick: naming the zone
    // costs an Intl lookup, and the answer holds until the clocks go back.
    var offset = null;
    var twelve = timeStyle().twelve;

    function tick() {
      var at = new Date();
      var iso = at.toISOString();
      var utc = faceOf(at);
      var local = localFaceOf(at);

      // The dates are written every second too. A tab left open across
      // midnight is exactly the case a slower timer would exist to handle,
      // and this is cheaper than the timer.
      write(utcTimes, faceIn(utc.time, twelve), iso);
      write(utcDates, utc.date, iso.slice(0, 10));

      // Both local faces carry the instant itself: it is the same moment as
      // the UTC one beside it, only said differently.
      write(localTimes, faceIn(local.time, twelve), iso);
      write(localDates, local.date, iso);

      if (zone && at.getTimezoneOffset() !== offset) {
        offset = at.getTimezoneOffset();
        zone.textContent = zoneLabel(at);
      }
    }

    tick();
    setInterval(tick, 1000);
  }

  /**
   * Hides the fields the chosen trigger doesn't read.
   *
   * Only ever hides: with this script gone the whole form shows, which is
   * noisier but entirely usable. The alternative — showing fields by script —
   * would leave half the form unreachable the moment anything went wrong.
   */
  function syncJobForm() {
    // Every form that hides fields by trigger, not just the job editor: the
    // catalogue's bulk panel has the same chance box behind the same choice,
    // and two copies of this loop would be one to forget to fix.
    var forms = document.querySelectorAll("[data-trigger-form]");

    for (var f = 0; f < forms.length; f += 1) wire(forms[f]);

    function wire(form) {
      // Either select names the choice: the job editor picks a trigger, the
      // bulk panel picks one of three things to do to every job.
      var trigger =
        form.querySelector('select[name="trigger"]') ||
        form.querySelector('select[name="mode"]');
      var season = form.querySelector('select[name="season"]');
      if (!trigger) return;

      function apply() {
        var chosen = trigger.value;
        var groups = form.querySelectorAll("[data-triggers]");

        for (var i = 0; i < groups.length; i += 1) {
          var reads = groups[i].getAttribute("data-triggers").split(" ");
          groups[i].hidden = reads.indexOf(chosen) < 0;
        }

        if (season) {
          var dates = form.querySelectorAll("[data-season]");
          for (var j = 0; j < dates.length; j += 1) {
            dates[j].hidden = season.value !== "custom";
          }
        }
      }

      trigger.addEventListener("change", apply);
      if (season) season.addEventListener("change", apply);
      apply();
    }
  }

  /**
   * The menu bar's sections behave as a menu bar does.
   *
   * Each is a <details>, so with scripting off it still opens on a click or a
   * tap. On top of that: only one is open at a time, a click anywhere else or
   * Escape shuts it, and with a mouse it opens as the pointer passes over it
   * and shuts a moment after it leaves. A click on a section opened that way
   * keeps it open rather than shutting it under the pointer.
   *
   * Hovering is left out on the phone menu, which is a list rather than a bar.
   */
  function menuBar() {
    var drops = document.querySelectorAll(".mainnav details.drop");
    if (drops.length === 0) return;

    var hoverable = window.matchMedia
      ? window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 961px)")
      : null;

    function shutAll(except) {
      for (var i = 0; i < drops.length; i += 1) {
        if (drops[i] !== except) drops[i].open = false;
      }
    }

    for (var i = 0; i < drops.length; i += 1) {
      (function (drop) {
        var summary = drop.querySelector("summary");
        var timer = null;
        var byHover = false;

        drop.addEventListener("toggle", function () {
          if (drop.open) shutAll(drop);
          else byHover = false;
        });

        drop.addEventListener("mouseenter", function () {
          if (!hoverable || !hoverable.matches) return;
          clearTimeout(timer);
          if (!drop.open) {
            byHover = true;
            drop.open = true;
          }
        });

        drop.addEventListener("mouseleave", function () {
          if (!hoverable || !hoverable.matches || !byHover) return;
          timer = setTimeout(function () {
            drop.open = false;
          }, 180);
        });

        if (summary) {
          summary.addEventListener("click", function (event) {
            if (drop.open && byHover) {
              event.preventDefault();
              byHover = false;
            }
          });
        }
      })(drops[i]);
    }

    document.addEventListener("click", function (event) {
      var inside = event.target && event.target.closest ? event.target.closest(".mainnav details.drop") : null;
      shutAll(inside);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      for (var i = 0; i < drops.length; i += 1) {
        if (drops[i].open) {
          drops[i].open = false;
          var summary = drops[i].querySelector("summary");
          if (summary) summary.focus();
        }
      }
    });
  }

  /**
   * Remembers whether the section bar's pages were folded away on a phone.
   *
   * The cross works without this: the checkbox and the stylesheet do the
   * folding. Every navigation is a fresh page, though, so without it the
   * pages would come back each time somebody had put them away.
   */
  function rememberSectionFold() {
    var fold = document.getElementById("section-fold");
    if (!fold) return;
    try {
      fold.checked = localStorage.getItem("section-folded") === "1";
    } catch (error) {
      // Unreadable storage: the pages simply show.
    }
    fold.addEventListener("change", function () {
      try {
        localStorage.setItem("section-folded", fold.checked ? "1" : "0");
      } catch (error) {
        // The choice simply won't be remembered.
      }
    });
  }

  /**
   * Remembers a page section somebody folded away.
   *
   * The same problem the nav groups have, with the same answer: every
   * navigation is a fresh page, so a <details> the reader shut would come back
   * open on the next visit and shutting it would feel like it did nothing.
   * Anything carrying a data-fold attribute is watched, keyed by that name.
   *
   * Nothing here is required for the section to work. With scripting off it is
   * still a <details>: it still folds, it simply forgets.
   */
  function rememberFolds() {
    var folds = document.querySelectorAll("details[data-fold]");

    for (var i = 0; i < folds.length; i += 1) {
      watchFold(folds[i]);
    }
  }

  /** Split out so each fold closes over its own element and key. */
  function watchFold(fold) {
    var name = fold.getAttribute("data-fold");
    if (!name) return;

    var key = "fold:" + name;

    try {
      var saved = localStorage.getItem(key);
      if (saved === "open") fold.open = true;
      else if (saved === "shut") fold.open = false;
    } catch (error) {
      // Storage can throw outright — a private window, or a browser set to
      // block it — and a section that works is worth more than a remembered
      // fold, so it is left exactly as the server rendered it.
    }

    fold.addEventListener("toggle", function () {
      try {
        localStorage.setItem(key, fold.open ? "open" : "shut");
      } catch (error) {
        // Same again: the fold simply won't be remembered.
      }
    });
  }

  /**
   * A tick in a table's heading that ticks every box in its column.
   *
   * The heading names which boxes by their field name, so it can only ever
   * reach the ones the form would send. Without this the boxes still work one
   * at a time, and the "everybody listed" box under the table does the rest.
   */
  function checkAll() {
    var heads = document.querySelectorAll("input[data-check-all]");
    for (var i = 0; i < heads.length; i += 1) {
      (function (head) {
        var form = head.form;
        var name = head.getAttribute("data-check-all");
        if (!form || !name) return;
        head.addEventListener("change", function () {
          var boxes = form.querySelectorAll("input[type=checkbox][name='" + name + "']");
          for (var j = 0; j < boxes.length; j += 1) boxes[j].checked = head.checked;
        });
      })(heads[i]);
    }
  }

  /**
   * "Set everyone to" over a shift's attendance table: one click sets every
   * row's status, and any row can still be changed on its own after. Hidden
   * until this runs, since without it the buttons would do nothing.
   */
  function setAllAttendance() {
    var bars = document.querySelectorAll("[data-set-all-bar]");
    for (var i = 0; i < bars.length; i += 1) {
      (function (bar) {
        var form = bar.closest("form");
        if (!form) return;
        bar.hidden = false;
        var buttons = bar.querySelectorAll("button[data-set-all]");
        for (var j = 0; j < buttons.length; j += 1) {
          buttons[j].addEventListener("click", function (event) {
            var value = event.currentTarget.getAttribute("data-set-all") || "";
            var selects = form.querySelectorAll("select[data-attendance]");
            for (var k = 0; k < selects.length; k += 1) selects[k].value = value;
          });
        }
      })(bars[i]);
    }
  }

  /**
   * A news photo's framing: drag the preview to move the photo about, the way
   * a cover photo is repositioned, and the sliders follow. Choosing another
   * photo shows it in the preview, centred.
   *
   * The page draws where a photo sits with a class per value, since the
   * security policy won't take a style written on the element, so this swaps
   * classes. Without it the sliders still do the same job, and save with the
   * form.
   */
  function frameEditors() {
    var boxes = document.querySelectorAll("[data-frame-edit]");
    for (var i = 0; i < boxes.length; i += 1) frameEditor(boxes[i]);
  }

  function frameEditor(box) {
    var form = box.closest("form");
    var preview = box.querySelector("[data-frame-preview]");
    var img = preview ? preview.querySelector("img") : null;
    var x = box.querySelector("input[name=frameX]");
    var y = box.querySelector("input[name=frameY]");
    var zoom = box.querySelector("input[name=frameZoom]");
    var forPhoto = box.querySelector("input[name=frameFor]");
    var select = form ? form.querySelector("select[name=image]") : null;
    if (!preview || !img || !x || !y || !zoom) return;

    function show() {
      var kept = img.className.replace(/(^|\\s)(framed|f[xyz]-\\d+)(?=\\s|$)/g, " ").replace(/\\s+/g, " ").trim();
      img.className = (kept ? kept + " " : "") + "framed fx-" + x.value + " fy-" + y.value + " fz-" + zoom.value;
    }

    // How far the photo can travel, in pixels, across the whole of 0 to 100.
    function room() {
      var w = img.clientWidth, h = img.clientHeight, nw = img.naturalWidth, nh = img.naturalHeight;
      if (!w || !h || !nw || !nh) return { x: 0, y: 0 };
      var cover = Math.max(w / nw, h / nh), z = Number(zoom.value) / 100;
      return { x: z * (nw * cover - w) + (z - 1) * w, y: z * (nh * cover - h) + (z - 1) * h };
    }

    function nudge(input, by) {
      input.value = String(Math.min(100, Math.max(0, Number(input.value) + by)));
    }

    x.addEventListener("input", show);
    y.addEventListener("input", show);
    zoom.addEventListener("input", show);

    preview.classList.add("draggable");
    var drag = null;
    preview.addEventListener("pointerdown", function (event) {
      drag = { px: event.clientX, py: event.clientY, x: Number(x.value), y: Number(y.value), room: room() };
      preview.setPointerCapture(event.pointerId);
      preview.classList.add("dragging");
      event.preventDefault();
    });
    preview.addEventListener("pointermove", function (event) {
      if (!drag) return;
      if (drag.room.x > 1) x.value = String(Math.min(100, Math.max(0, Math.round(drag.x - ((event.clientX - drag.px) * 100) / drag.room.x))));
      if (drag.room.y > 1) y.value = String(Math.min(100, Math.max(0, Math.round(drag.y - ((event.clientY - drag.py) * 100) / drag.room.y))));
      show();
    });
    var stop = function () {
      drag = null;
      preview.classList.remove("dragging");
    };
    preview.addEventListener("pointerup", stop);
    preview.addEventListener("pointercancel", stop);

    preview.addEventListener("keydown", function (event) {
      var step = event.shiftKey ? 10 : 2;
      if (event.key === "ArrowLeft") nudge(x, step);
      else if (event.key === "ArrowRight") nudge(x, -step);
      else if (event.key === "ArrowUp") nudge(y, step);
      else if (event.key === "ArrowDown") nudge(y, -step);
      else return;
      event.preventDefault();
      show();
    });

    if (select) {
      select.addEventListener("change", function () {
        var option = select.options[select.selectedIndex];
        var src = option ? option.getAttribute("data-src") : null;
        box.hidden = !src;
        if (forPhoto) forPhoto.value = src ? select.value : "";
        if (!src) return;
        img.src = src;
        x.value = "50";
        y.value = "50";
        zoom.value = zoom.min || "100";
        show();
      });
    }
  }

  /**
   * The Copy buttons beside each value on the LSPD criminal history request.
   *
   * Rendered hidden and only shown here, so nobody without scripting sees a
   * button that does nothing: the values are still on the page to select by
   * hand, and a click on one selects the whole of it.
   *
   * A button keeps saying Copied once it has, so working down the portal's
   * form leaves a trail of what has gone in already.
   *
   * The clipboard API wants a secure page and can say no anyway, so a refusal
   * falls back to selecting the text and the old copy command, and if that
   * fails too the text is left selected for the reader to copy themselves.
   */
  function copyButtons() {
    var buttons = document.querySelectorAll("button[data-copy]");
    for (var i = 0; i < buttons.length; i += 1) wireCopy(buttons[i]);
  }

  /** Split out so each button closes over its own value. */
  function wireCopy(button) {
    var value = button.parentNode.querySelector("[data-copy-value]");
    if (!value) return;

    function copied() {
      button.textContent = "Copied";
      button.classList.add("copied");
    }

    function byHand() {
      var range = document.createRange();
      range.selectNodeContents(value);
      var selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);

      var done = false;
      try {
        done = document.execCommand("copy");
      } catch (error) {
        // Left selected, which is the next best thing.
      }
      if (done) copied();
      else button.textContent = "Selected";
    }

    button.hidden = false;
    button.addEventListener("click", function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value.textContent).then(copied, byHand);
      } else {
        byHand();
      }
    });
  }

  /**
   * The Time page's converter: the reader's own time into UTC, and UTC into
   * theirs, as they type. Only the browser knows where they are, so it's all
   * done here; each "now" button fills its row with the time at this moment.
   */
  function converter() {
    var root = document.querySelector("[data-converter]");
    if (!root) return;
    var style = timeStyle();
    function part(name) {
      return root.querySelector('[data-conv="' + name + '"]');
    }
    var note = part("noscript");
    if (note) note.hidden = true;

    var zone = "";
    try {
      zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch (error) {
      zone = "";
    }
    var zoneLabel = part("zone");
    if (zoneLabel && zone) zoneLabel.textContent = "(" + zone + ")";

    function said(d, utc) {
      return clockOf(d, utc, style.twelve) + (utc ? " UTC" : " your time") + ", " + gtawDay(d, utc);
    }
    function isoDay(d, utc) {
      return utc
        ? d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate())
        : d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    }
    function isoTime(d, utc) {
      return utc ? pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) : pad(d.getHours()) + ":" + pad(d.getMinutes());
    }

    // Each row: its inputs read as one side, written out as the other.
    function row(side, utcIn) {
      var date = part(side + "-date");
      var time = part(side + "-time");
      var out = part(side + "-out");
      var now = part(side + "-now");
      if (!date || !time || !out) return;
      date.value = isoDay(new Date(), utcIn);

      function convert() {
        if (!date.value || !time.value) {
          out.textContent = "";
          return;
        }
        var d = date.value.split("-");
        var t = time.value.split(":");
        var at = utcIn
          ? new Date(Date.UTC(+d[0], +d[1] - 1, +d[2], +t[0], +t[1]))
          : new Date(+d[0], +d[1] - 1, +d[2], +t[0], +t[1]);
        if (isNaN(at.getTime())) {
          out.textContent = "";
          return;
        }
        out.textContent = "= " + said(at, !utcIn);
      }

      date.addEventListener("input", convert);
      time.addEventListener("input", convert);
      date.addEventListener("change", convert);
      time.addEventListener("change", convert);
      if (now) {
        now.addEventListener("click", function () {
          var at = new Date();
          date.value = isoDay(at, utcIn);
          time.value = isoTime(at, utcIn);
          convert();
        });
      }
    }
    row("mine", false);
    row("utc", true);
  }

  localiseTimes();
  startClocks();
  converter();
  checkAll();
  setAllAttendance();
  copyButtons();
  menuBar();
  rememberSectionFold();
  syncJobForm();
  rememberFolds();
  /**
   * The farm jobs sheet. Marks each changed cell and counts them on the save
   * bar; Enter and the up and down arrows move along a column the way a
   * spreadsheet does; the column picker hides columns, remembered here; and
   * leaving with unsaved changes asks first. The form works without any of it.
   */
  function farmSheet() {
    var form = document.querySelector("form[data-sheet]");
    var page = document.querySelector(".farm-sheet");
    if (!page) return;

    var picker = document.querySelector("[data-sheet-cols]");
    if (picker) {
      picker.hidden = false;
      var hidden = [];
      try {
        hidden = JSON.parse(localStorage.getItem("sheet:hidden") || "[]") || [];
      } catch (error) {
        hidden = [];
      }
      var boxes = picker.querySelectorAll("input[type=checkbox]");
      for (var b = 0; b < boxes.length; b += 1) {
        (function (box) {
          var key = box.value;
          if (hidden.indexOf(key) >= 0) {
            box.checked = false;
            page.classList.add("hide-" + key);
          }
          box.addEventListener("change", function () {
            page.classList.toggle("hide-" + key, !box.checked);
            var now = [];
            for (var k = 0; k < boxes.length; k += 1) if (!boxes[k].checked) now.push(boxes[k].value);
            try {
              localStorage.setItem("sheet:hidden", JSON.stringify(now));
            } catch (error) {
              // Not remembered, but hidden for now all the same.
            }
          });
        })(boxes[b]);
      }
    }

    if (!form) return;
    var count = form.querySelector("[data-sheet-count]");
    var bar = form.querySelector(".sheet-bar");
    var leaving = false;

    function isChanged(input) {
      var was = input.getAttribute("data-was");
      if (input.type === "checkbox") return input.checked !== (was === "1");
      return input.value !== was;
    }

    function tally() {
      var cells = form.querySelectorAll("[data-was]");
      var changed = 0;
      var rows = {};
      for (var i = 0; i < cells.length; i += 1) {
        var on = isChanged(cells[i]);
        cells[i].classList.toggle("changed", on);
        if (on) {
          changed += 1;
          var tr = cells[i].closest("tr");
          if (tr) rows[tr.getAttribute("data-row")] = true;
        }
      }
      var jobs = Object.keys(rows).length;
      if (count) {
        count.textContent = changed === 0
          ? "No unsaved changes."
          : changed + (changed === 1 ? " unsaved change" : " unsaved changes") + " in " + jobs + (jobs === 1 ? " job." : " jobs.");
      }
      if (bar) bar.classList.toggle("dirty", changed > 0);
      return changed;
    }

    form.addEventListener("input", tally);
    form.addEventListener("change", tally);
    if (form.querySelector(".changed")) tally();

    form.addEventListener("keydown", function (event) {
      var input = event.target;
      if (!input || input.tagName !== "INPUT" || (input.type !== "text" && input.type !== "time")) return;
      var step = 0;
      if (event.key === "Enter" || event.key === "ArrowDown") step = event.shiftKey && event.key === "Enter" ? -1 : 1;
      else if (event.key === "ArrowUp") step = -1;
      if (!step) return;
      var cell = input.closest("td");
      var row = input.closest("tr");
      if (!cell || !row) return;
      var name = input.name.replace(/^r\\d+_/, "");
      var next = step > 0 ? row.nextElementSibling : row.previousElementSibling;
      while (next && !next.hasAttribute("data-row")) next = step > 0 ? next.nextElementSibling : next.previousElementSibling;
      // Enter never sends the form from the sheet: Save does that.
      if (event.key === "Enter") event.preventDefault();
      if (!next) return;
      var target = next.querySelector('input[name="r' + next.getAttribute("data-row") + "_" + name + '"]:not([type=hidden])');
      if (target) {
        event.preventDefault();
        target.focus();
        if (target.select) target.select();
      }
    });

    // Ticking rows to fill: a box for all, and shift-click for a run of them.
    var picks = form.querySelectorAll("input.sheet-pick");
    var all = page.querySelector("[data-sheet-all]");
    var allBox = all ? all.querySelector("input") : null;
    var fillBar = form.querySelector("[data-sheet-fill]");
    var fillGo = fillBar ? fillBar.querySelector("[data-fill-go]") : null;
    var lastPick = -1;
    function pickedRows() {
      var ids = [];
      for (var p = 0; p < picks.length; p += 1) if (picks[p].checked) ids.push(picks[p].value);
      return ids;
    }
    function showPicked() {
      var n = pickedRows().length;
      if (bar) {
        bar.classList.add("js-fill");
        bar.classList.toggle("has-picks", n > 0);
      }
      if (fillGo) fillGo.textContent = n === 0 ? "Fill ticked rows" : "Fill " + n + (n === 1 ? " row" : " rows");
      if (allBox) {
        allBox.checked = n > 0 && n === picks.length;
        allBox.indeterminate = n > 0 && n < picks.length;
      }
      for (var q = 0; q < picks.length; q += 1) {
        var tr = picks[q].closest("tr");
        if (tr) tr.classList.toggle("picked", picks[q].checked);
      }
    }
    for (var i = 0; i < picks.length; i += 1) {
      (function (box, index) {
        box.addEventListener("click", function (event) {
          if (event.shiftKey && lastPick >= 0 && lastPick !== index) {
            var from = Math.min(lastPick, index);
            var to = Math.max(lastPick, index);
            for (var r = from; r <= to; r += 1) picks[r].checked = box.checked;
          }
          lastPick = index;
          showPicked();
        });
      })(picks[i], i);
    }
    if (all && allBox) {
      all.hidden = false;
      allBox.addEventListener("change", function () {
        for (var a = 0; a < picks.length; a += 1) picks[a].checked = allBox.checked;
        showPicked();
      });
    }
    showPicked();

    // Fill, done here: the cells change as if typed, and Save keeps them.
    if (fillBar && fillGo) {
      var column = fillBar.querySelector("select[name=fill_column]");
      var text = fillBar.querySelector("[data-fill-text]");
      var note = fillBar.querySelector("[data-fill-note]");
      var choices = fillBar.querySelectorAll("[data-fill-choice]");
      var fieldOf = { area: "category", where: "location", takeable: "claimable", live: "enabled" };
      function choiceFor(key) {
        for (var c = 0; c < choices.length; c += 1) if (choices[c].getAttribute("data-fill-choice") === key) return choices[c];
        return null;
      }
      function showChoice() {
        var pick = choiceFor(column.value);
        for (var c = 0; c < choices.length; c += 1) choices[c].hidden = choices[c] !== pick;
        text.hidden = Boolean(pick);
        text.type = column.value === "at" ? "time" : "text";
      }
      column.addEventListener("change", showChoice);
      showChoice();
      function say(message, bad) {
        if (!note) return;
        note.textContent = message;
        note.classList.toggle("bad", Boolean(bad));
      }
      function fill(event) {
        event.preventDefault();
        var ids = pickedRows();
        if (ids.length === 0) return say("Tick the rows to fill first, in the box beside each job's name.", true);
        var key = column.value;
        var name = fieldOf[key] || key;
        var pick = choiceFor(key);
        var value = pick ? pick.value : text.value.trim();
        for (var f = 0; f < ids.length; f += 1) {
          var cells = form.querySelectorAll('[name="r' + ids[f] + "_" + name + '"]');
          for (var g = 0; g < cells.length; g += 1) {
            var cell = cells[g];
            if (cell.type === "hidden") continue;
            if (cell.type === "checkbox") cell.checked = value === "1";
            else cell.value = value;
          }
        }
        tally();
        var label = column.options[column.selectedIndex].text;
        say("Filled " + label + " for " + ids.length + (ids.length === 1 ? " row" : " rows") + ". Nothing is saved until you press Save.", false);
      }
      fillGo.addEventListener("click", fill);
      if (text) {
        text.addEventListener("keydown", function (event) {
          if (event.key === "Enter") fill(event);
        });
      }
    }

    form.addEventListener("submit", function () {
      leaving = true;
    });
    window.addEventListener("beforeunload", function (event) {
      if (leaving || form.querySelectorAll(".changed").length === 0) return;
      event.preventDefault();
      event.returnValue = "";
    });
  }

  /**
   * A link to something inside a closed fold (a position's website words, say)
   * opens the folds around it and brings it into view.
   */
  function openHashTarget() {
    var id = location.hash ? decodeURIComponent(location.hash.slice(1)) : "";
    if (!id) return;
    var target = document.getElementById(id);
    if (!target) return;
    var opened = false;
    for (var node = target; node; node = node.parentElement) {
      if (node.tagName === "DETAILS" && !node.open) {
        node.open = true;
        opened = true;
      }
    }
    if (opened && target.scrollIntoView) target.scrollIntoView({ block: "start" });
  }

  frameEditors();
  farmSheet();
  openHashTarget();
  window.addEventListener("hashchange", openHashTarget);
})();
`.trim();
