/**
 * The editor's script, as a string. Served from `/assets/site-editor.js`, and
 * only to somebody editing.
 *
 * Everything it does, the forms already do: this makes it quicker, never
 * possible. It lets a heading be typed into where it stands and saves it a
 * moment after the typing stops, asks before a section is deleted, and keeps
 * a stray click on a button in the page from walking out of the editor.
 *
 * A template literal like the dashboard's script, so no backticks and no
 * dollar-brace anywhere in it.
 */
export const EDITOR_SCRIPT = `
(function () {
  "use strict";

  var canvas = document.querySelector(".ed-canvas");
  var pending = 0;
  var timers = {};

  function toast(text, bad) {
    var old = document.querySelector(".ed-toast");
    if (old) old.remove();
    var el = document.createElement("div");
    el.className = "ed-toast" + (bad ? " bad" : "");
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, bad ? 6000 : 1800);
  }

  function status(text) {
    var el = document.querySelector("[data-status]");
    if (el) el.textContent = " · " + text;
  }

  function version() {
    var input = document.querySelector("[data-version]");
    return input ? input.value : "";
  }

  function setVersion(value) {
    var inputs = document.querySelectorAll("[data-version]");
    for (var i = 0; i < inputs.length; i += 1) inputs[i].value = String(value);
  }

  // --- Typing straight into the page ----------------------------------------

  function save(el) {
    var mark = el.getAttribute("data-edit") || "";
    var split = mark.indexOf(":");
    if (split < 0 || !canvas) return;

    var body = new FormData();
    body.append("_csrf", canvas.getAttribute("data-csrf") || "");
    body.append("page", canvas.getAttribute("data-page") || "");
    body.append("version", version());
    body.append("block", mark.slice(0, split));
    body.append("path", mark.slice(split + 1));
    body.append("text", el.innerText.replace(/\\u00a0/g, " ").trim());

    pending += 1;
    status("saving…");
    fetch("/site/edit/text", { method: "POST", body: body, headers: { Accept: "application/json" }, credentials: "same-origin" })
      .then(function (res) { return res.json(); })
      .then(function (answer) {
        if (answer.ok) {
          setVersion(answer.version);
          status("unpublished changes · saved");
        } else {
          status("not saved");
          toast(answer.reason || "That couldn't be saved.", true);
        }
      })
      .catch(function () {
        status("not saved");
        toast("That couldn't be saved — check your connection.", true);
      })
      .then(function () { pending -= 1; });
  }

  function multiline(el) {
    return el.tagName === "P";
  }

  if (canvas) {
    var editable = canvas.querySelectorAll("[data-edit]");
    for (var i = 0; i < editable.length; i += 1) {
      var el = editable[i];
      try {
        el.setAttribute("contenteditable", "plaintext-only");
        if (el.contentEditable !== "plaintext-only") el.setAttribute("contenteditable", "true");
      } catch (error) {
        el.setAttribute("contenteditable", "true");
      }
      el.setAttribute("spellcheck", "true");
    }

    canvas.addEventListener("input", function (event) {
      var el = event.target.closest && event.target.closest("[data-edit]");
      if (!el) return;
      var key = el.getAttribute("data-edit");
      clearTimeout(timers[key]);
      status("typing…");
      timers[key] = setTimeout(function () { save(el); }, 700);
    });

    canvas.addEventListener("keydown", function (event) {
      var el = event.target.closest && event.target.closest("[data-edit]");
      if (!el) return;
      if (event.key === "Enter" && !multiline(el)) {
        event.preventDefault();
        el.blur();
      }
      if (event.key === "Escape") el.blur();
    });

    // Pasted text arrives as text, not as whatever styling it was copied with.
    canvas.addEventListener("paste", function (event) {
      var el = event.target.closest && event.target.closest("[data-edit]");
      if (!el || !event.clipboardData) return;
      event.preventDefault();
      var text = event.clipboardData.getData("text/plain");
      if (!multiline(el)) text = text.replace(/\\s+/g, " ");
      document.execCommand("insertText", false, text);
    });

    // A button or link inside the page is part of the page being edited, not a
    // way out of the editor. The editor's own controls still work.
    canvas.addEventListener("click", function (event) {
      var link = event.target.closest && event.target.closest("a");
      if (!link) return;
      if (link.closest(".ed-panel, .ed-add, .ed-tools")) return;
      event.preventDefault();
      if (!link.hasAttribute("data-edit")) toast("Buttons are set in the section's settings, below it.");
    });
  }

  // --- Adjusting a photo in its frame ----------------------------------------
  //
  // Each photo on the page gets an Adjust photo button. Pressing it lays a
  // layer over the photo to drag it about by, with a zoom slider, the way a
  // cover photo is repositioned, and Save keeps it. The page draws where a
  // photo sits with a class per value, so this swaps classes rather than
  // writing a style, which the site's security policy wouldn't allow. Without
  // this script the same thing is sliders in the section's settings.
  var ZOOM_MIN = 100;
  var ZOOM_MAX = 300;
  var ZOOM_STEP = 5;
  var adjusting = null;

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function place(img, at) {
    var kept = img.className.replace(/(^|\\s)(framed|f[xyz]-\\d+)(?=\\s|$)/g, " ").replace(/\\s+/g, " ").trim();
    img.className = (kept ? kept + " " : "") + "framed fx-" + at.x + " fy-" + at.y + " fz-" + at.zoom;
  }

  function readAt(img) {
    var number = function (name, fallback) {
      var n = Number(img.getAttribute(name));
      return isFinite(n) && img.hasAttribute(name) ? n : fallback;
    };
    return { x: number("data-x", 50), y: number("data-y", 50), zoom: number("data-zoom", ZOOM_MIN) };
  }

  function button(text, className) {
    var el = document.createElement("button");
    el.type = "button";
    el.className = className;
    el.textContent = text;
    return el;
  }

  // How far the photo can travel, in pixels, across the whole of 0 to 100.
  // A photo cropped to fit spills over its frame one way; zooming in adds
  // room both ways.
  function room(img, at) {
    var w = img.clientWidth, h = img.clientHeight, nw = img.naturalWidth, nh = img.naturalHeight;
    if (!w || !h || !nw || !nh) return { x: 0, y: 0 };
    var cover = Math.max(w / nw, h / nh), z = at.zoom / 100;
    return { x: z * (nw * cover - w) + (z - 1) * w, y: z * (nh * cover - h) + (z - 1) * h };
  }

  function adjust(img, host, opener) {
    if (adjusting) adjusting.cancel();
    var saved = readAt(img);
    var at = { x: saved.x, y: saved.y, zoom: saved.zoom };

    var layer = document.createElement("div");
    layer.className = "ed-framer";
    layer.tabIndex = 0;
    layer.setAttribute("aria-label", "Drag the photo to move it. The arrow keys move it too.");
    var hint = document.createElement("span");
    hint.className = "ed-framer-hint";
    hint.textContent = "Drag to move the photo";
    var bar = document.createElement("div");
    bar.className = "ed-framer-bar";
    var zoomLabel = document.createElement("label");
    zoomLabel.textContent = "Zoom";
    var zoom = document.createElement("input");
    zoom.type = "range";
    zoom.min = String(ZOOM_MIN);
    zoom.max = String(ZOOM_MAX);
    zoom.step = String(ZOOM_STEP);
    zoom.value = String(at.zoom);
    zoomLabel.appendChild(zoom);
    var centre = button("Centre", "ed-btn");
    var cancel = button("Cancel", "ed-btn");
    var keep = button("Save", "ed-btn primary");
    bar.appendChild(zoomLabel);
    bar.appendChild(centre);
    bar.appendChild(cancel);
    bar.appendChild(keep);
    layer.appendChild(hint);
    host.appendChild(layer);
    // On the page itself rather than in the layer: inside, it would share the
    // layer's stacking, and a toolbar from the section below could sit on top
    // of it and take its clicks.
    document.body.appendChild(bar);
    host.classList.add("ed-framing");
    document.body.classList.add("ed-framing-on");
    opener.hidden = true;
    layer.focus({ preventScroll: true });

    function show() {
      place(img, at);
      zoom.value = String(at.zoom);
    }

    function close() {
      layer.remove();
      bar.remove();
      host.classList.remove("ed-framing");
      document.body.classList.remove("ed-framing-on");
      opener.hidden = false;
      adjusting = null;
    }

    function undo() {
      at = { x: saved.x, y: saved.y, zoom: saved.zoom };
      show();
      close();
    }

    var drag = null;
    layer.addEventListener("pointerdown", function (event) {
      drag = { px: event.clientX, py: event.clientY, x: at.x, y: at.y, room: room(img, at) };
      layer.setPointerCapture(event.pointerId);
      layer.classList.add("dragging");
      hint.hidden = true;
      event.preventDefault();
    });
    layer.addEventListener("pointermove", function (event) {
      if (!drag) return;
      if (drag.room.x > 1) at.x = clamp(Math.round(drag.x - ((event.clientX - drag.px) * 100) / drag.room.x), 0, 100);
      if (drag.room.y > 1) at.y = clamp(Math.round(drag.y - ((event.clientY - drag.py) * 100) / drag.room.y), 0, 100);
      show();
    });
    var stop = function () {
      drag = null;
      layer.classList.remove("dragging");
    };
    layer.addEventListener("pointerup", stop);
    layer.addEventListener("pointercancel", stop);

    zoom.addEventListener("input", function () {
      at.zoom = clamp(Math.round(Number(zoom.value) / ZOOM_STEP) * ZOOM_STEP, ZOOM_MIN, ZOOM_MAX);
      show();
    });

    bar.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      undo();
      opener.focus({ preventScroll: true });
    });

    layer.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        undo();
        opener.focus({ preventScroll: true });
        return;
      }
      if (event.target !== layer) return;
      var step = event.shiftKey ? 10 : 2;
      if (event.key === "ArrowLeft") at.x = clamp(at.x + step, 0, 100);
      else if (event.key === "ArrowRight") at.x = clamp(at.x - step, 0, 100);
      else if (event.key === "ArrowUp") at.y = clamp(at.y + step, 0, 100);
      else if (event.key === "ArrowDown") at.y = clamp(at.y - step, 0, 100);
      else if (event.key === "Enter") {
        event.preventDefault();
        keep.click();
        return;
      } else return;
      event.preventDefault();
      show();
    });

    centre.addEventListener("click", function () {
      at = { x: 50, y: 50, zoom: ZOOM_MIN };
      show();
    });

    cancel.addEventListener("click", function () {
      undo();
      opener.focus({ preventScroll: true });
    });

    keep.addEventListener("click", function () {
      var mark = img.getAttribute("data-frame") || "";
      var split = mark.indexOf(":");
      if (split < 0 || !canvas) return;
      var body = new FormData();
      body.append("_csrf", canvas.getAttribute("data-csrf") || "");
      body.append("page", canvas.getAttribute("data-page") || "");
      body.append("version", version());
      body.append("block", mark.slice(0, split));
      body.append("path", mark.slice(split + 1));
      body.append("x", String(at.x));
      body.append("y", String(at.y));
      body.append("zoom", String(at.zoom));

      keep.disabled = true;
      pending += 1;
      status("saving…");
      fetch("/site/edit/frame", { method: "POST", body: body, headers: { Accept: "application/json" }, credentials: "same-origin" })
        .then(function (res) { return res.json(); })
        .then(function (answer) {
          if (answer.ok) {
            setVersion(answer.version);
            status("unpublished changes · saved");
            img.setAttribute("data-x", String(at.x));
            img.setAttribute("data-y", String(at.y));
            img.setAttribute("data-zoom", String(at.zoom));
            close();
            opener.focus({ preventScroll: true });
            toast("Photo adjusted.");
          } else {
            status("not saved");
            keep.disabled = false;
            toast(answer.reason || "That couldn't be saved.", true);
          }
        })
        .catch(function () {
          status("not saved");
          keep.disabled = false;
          toast("That couldn't be saved — check your connection.", true);
        })
        .then(function () { pending -= 1; });
    });

    adjusting = { cancel: undo };
  }

  if (canvas) {
    var photos = canvas.querySelectorAll("img[data-frame]");
    for (var f = 0; f < photos.length; f += 1) {
      (function (img) {
        // A hero's photo sits in its arch, which clips its corners, so its
        // button goes on the space around the arch rather than in it.
        var host = img.closest(".hero-art") || img.parentNode;
        host.classList.add("ed-frameable");
        var opener = button("Adjust photo", "ed-frame-btn");
        opener.addEventListener("click", function () { adjust(img, host, opener); });
        host.appendChild(opener);
      })(photos[f]);
    }
  }

  // --- Asking first ---------------------------------------------------------

  document.addEventListener("submit", function (event) {
    var button = event.submitter;
    var ask = (button && button.getAttribute("data-confirm")) || event.target.getAttribute("data-confirm");
    if (ask && !window.confirm(ask)) event.preventDefault();
  });

  window.addEventListener("beforeunload", function (event) {
    if (pending > 0 || Object.keys(timers).some(function (key) { return timers[key]; })) {
      // Only warns while a save is still on its way.
      if (pending > 0) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
  });

  // --- Photos, made web-sized before they go up -------------------------------
  //
  // A full-size screenshot is easily more than the 10 MB a photo may be, and
  // far more than a page needs. Anything bigger than the site will ever show
  // is scaled down and re-saved as WebP (or JPEG where the browser can't make
  // WebP) before it is sent. Without this script the file goes up as it is,
  // and the server says if it is too big.
  var MAX_EDGE = 2560;
  var SHRINK_OVER = 1.5 * 1024 * 1024;

  function megabytes(bytes) {
    return (bytes / 1048576).toFixed(1) + " MB";
  }

  function uploadNote(input, text) {
    var note = input.parentNode.querySelector(".ed-upload-note");
    if (!note) {
      note = document.createElement("span");
      note.className = "ed-hint ed-upload-note";
      input.parentNode.appendChild(note);
    }
    note.textContent = text;
  }

  function encode(canvas, type, quality) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) { resolve(blob); }, type, quality);
    });
  }

  function shrink(input) {
    var file = input.files && input.files[0];
    if (!file || !window.createImageBitmap || !window.DataTransfer) return Promise.resolve();
    return createImageBitmap(file).then(function (bitmap) {
      var scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      if (scale === 1 && file.size <= SHRINK_OVER) return null;
      var canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return encode(canvas, "image/webp", 0.86)
        .then(function (blob) {
          return blob && blob.type === "image/webp" ? blob : encode(canvas, "image/jpeg", 0.88);
        })
        .then(function (blob) {
          if (!blob || blob.size >= file.size) return null;
          var name = file.name.replace(/\\.[^.]+$/, "") + (blob.type === "image/webp" ? ".webp" : ".jpg");
          var made = new File([blob], name, { type: blob.type });
          var list = new DataTransfer();
          list.items.add(made);
          input.files = list.files;
          uploadNote(input, "Made web-sized: " + megabytes(file.size) + " down to " + megabytes(made.size) + ", " + canvas.width + " × " + canvas.height + ".");
          return null;
        });
    });
  }

  document.addEventListener("change", function (event) {
    var input = event.target;
    if (!input || input.type !== "file" || !input.closest || !input.closest(".ed-upload")) return;
    var form = input.form;
    var buttons = form ? form.querySelectorAll("button[type=submit]") : [];
    for (var b = 0; b < buttons.length; b += 1) buttons[b].disabled = true;
    uploadNote(input, "Getting it ready…");
    shrink(input)
      .catch(function () { return null; })
      .then(function () {
        var file = input.files && input.files[0];
        var note = input.parentNode.querySelector(".ed-upload-note");
        if (note && note.textContent === "Getting it ready…") {
          note.textContent = file && file.size > 10 * 1048576
            ? "This is " + megabytes(file.size) + ", over the 10 MB limit. Save it smaller and choose it again."
            : "";
        }
        for (var b = 0; b < buttons.length; b += 1) buttons[b].disabled = false;
      });
  });

  // Open the section that was just saved, so the result is in front of you.
  if (location.hash && location.hash.indexOf("#b-") === 0) {
    var target = document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView({ block: "start" });
  }
})();
`;
