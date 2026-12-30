/**
 * A formatting toolbar for the text boxes that take Discord markdown: bold,
 * italic, underline, strikethrough, a heading, lists, a quote, a link, code,
 * small print, and a preview drawn by the server's own renderer, so it shows
 * exactly what the page or Discord will.
 *
 * It only ever writes markdown into the box, the same characters somebody
 * could type, so what's saved and posted is unchanged and the box works as
 * before with scripting off. Edits go through the browser's own typing where
 * it can (execCommand insertText), so Ctrl+Z undoes a button press.
 *
 * Shared by the dashboard's script and the website's. Functions only, dropped
 * into each script's own wrapper; `markdownToolbars()` is the one to call. No
 * backticks or dollar-braces in here: it lives inside a template literal.
 */
export const MARKDOWN_SCRIPT = `
  function markdownToolbars() {
    var areas = document.querySelectorAll("textarea[data-markdown]");
    for (var i = 0; i < areas.length; i++) mdToolbar(areas[i]);
  }

  /** Puts text in place of a range, keeping the browser's undo where it can. */
  function mdReplace(area, start, end, text, selStart, selEnd) {
    area.focus();
    area.setSelectionRange(start, end);
    var done = false;
    try { done = document.execCommand("insertText", false, text); } catch (error) { done = false; }
    if (!done || area.value.slice(start, start + text.length) !== text) {
      area.setRangeText(text, start, end, "end");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    }
    area.setSelectionRange(selStart, selEnd);
  }

  /** **like this**: added round the selection, or taken off if it's already there. */
  function mdWrap(area, mark, placeholder) {
    var value = area.value, start = area.selectionStart, end = area.selectionEnd;
    var chosen = value.slice(start, end);
    var size = mark.length;
    if (chosen.length > size * 2 && chosen.slice(0, size) === mark && chosen.slice(-size) === mark) {
      var inner = chosen.slice(size, -size);
      return mdReplace(area, start, end, inner, start, start + inner.length);
    }
    if (value.slice(start - size, start) === mark && value.slice(end, end + size) === mark) {
      return mdReplace(area, start - size, end + size, chosen, start - size, end - size);
    }
    var text = chosen || placeholder;
    mdReplace(area, start, end, mark + text + mark, start + size, start + size + text.length);
  }

  /** "- " or "> " at the start of every line the selection touches, or off them all. */
  function mdLines(area, kind) {
    var value = area.value, start = area.selectionStart, end = area.selectionEnd;
    var from = value.lastIndexOf("\\n", start - 1) + 1;
    var to = value.indexOf("\\n", end > start && value.charAt(end - 1) === "\\n" ? end - 1 : end);
    if (to < 0) to = value.length;
    var lines = value.slice(from, to).split("\\n");
    var pattern = kind.pattern;
    // Turning bullets into numbers, or back, swaps the marker rather than adding one.
    var strip = kind.strip || pattern;
    var all = lines.every(function (line) { return pattern.test(line); });
    var next = lines.map(function (line, index) {
      return all ? line.replace(pattern, "") : kind.prefix(index) + line.replace(strip, "");
    }).join("\\n");
    mdReplace(area, from, to, next, from, from + next.length);
  }

  function mdLink(area) {
    var value = area.value, start = area.selectionStart, end = area.selectionEnd;
    var chosen = value.slice(start, end);
    var looksLikeUrl = /^https?:\\/\\/\\S+$/.test(chosen);
    var label = looksLikeUrl || !chosen ? "link text" : chosen;
    var url = looksLikeUrl ? chosen : "https://";
    var text = "[" + label + "](" + url + ")";
    // Select whichever part is still to be filled in.
    var at = looksLikeUrl || !chosen ? start + 1 : start + label.length + 3;
    var length = looksLikeUrl || !chosen ? label.length : url.length;
    mdReplace(area, start, end, text, at, at + length);
  }

  var MD_LINE_KINDS = {
    heading: { pattern: /^#{1,3} /, prefix: function () { return "## "; } },
    bullets: { pattern: /^[-*] /, strip: /^([-*] |\\d+\\. )/, prefix: function () { return "- "; } },
    numbers: { pattern: /^\\d+\\. /, strip: /^([-*] |\\d+\\. )/, prefix: function (index) { return (index + 1) + ". "; } },
    quote: { pattern: /^> /, prefix: function () { return "> "; } },
    small: { pattern: /^-# /, prefix: function () { return "-# "; } },
  };

  var MD_BUTTONS = [
    { key: "bold", label: "B", title: "Bold (Ctrl+B)", run: function (a) { mdWrap(a, "**", "bold text"); } },
    { key: "italic", label: "I", title: "Italic (Ctrl+I)", run: function (a) { mdWrap(a, "*", "italic text"); } },
    { key: "underline", label: "U", title: "Underline (Ctrl+U)", run: function (a) { mdWrap(a, "__", "underlined text"); } },
    { key: "strike", label: "S", title: "Strikethrough", run: function (a) { mdWrap(a, "~~", "struck text"); } },
    { gap: true },
    { key: "heading", label: "H", title: "Heading", run: function (a) { mdLines(a, MD_LINE_KINDS.heading); } },
    { key: "bullets", label: "\\u2022 List", title: "Bulleted list", run: function (a) { mdLines(a, MD_LINE_KINDS.bullets); } },
    { key: "numbers", label: "1. List", title: "Numbered list", run: function (a) { mdLines(a, MD_LINE_KINDS.numbers); } },
    { key: "quote", label: "\\u275D", title: "Quote", run: function (a) { mdLines(a, MD_LINE_KINDS.quote); } },
    { gap: true },
    { key: "link", label: "Link", title: "Link (Ctrl+K)", run: mdLink },
    { key: "code", label: "</>", title: "Code", run: function (a) { mdWrap(a, "\\u0060", "code"); } },
    { key: "small", label: "Small", title: "Small print", run: function (a) { mdLines(a, MD_LINE_KINDS.small); } },
  ];

  function mdToolbar(area) {
    if (area.getAttribute("data-toolbar") === "on") return;
    area.setAttribute("data-toolbar", "on");

    var bar = document.createElement("div");
    bar.className = "md-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Formatting");
    var buttons = [];
    MD_BUTTONS.forEach(function (spec) {
      if (spec.gap) {
        var gap = document.createElement("span");
        gap.className = "md-gap";
        gap.setAttribute("aria-hidden", "true");
        bar.appendChild(gap);
        return;
      }
      var button = document.createElement("button");
      button.type = "button";
      button.className = "md-btn md-" + spec.key;
      button.textContent = spec.label;
      button.title = spec.title;
      button.setAttribute("aria-label", spec.title);
      // mousedown kept from taking the focus, so the selection stays put.
      button.addEventListener("mousedown", function (event) { event.preventDefault(); });
      button.addEventListener("click", function () { spec.run(area); });
      bar.appendChild(button);
      buttons.push(button);
    });

    var spacer = document.createElement("span");
    spacer.className = "md-spacer";
    bar.appendChild(spacer);
    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "md-btn md-preview-toggle";
    toggle.textContent = "Preview";
    toggle.setAttribute("aria-pressed", "false");
    bar.appendChild(toggle);

    var preview = document.createElement("div");
    preview.className = "md-preview prose";
    preview.hidden = true;
    preview.setAttribute("aria-live", "polite");

    area.parentNode.insertBefore(bar, area);
    area.parentNode.insertBefore(preview, area.nextSibling);

    function showPreview(on) {
      toggle.setAttribute("aria-pressed", on ? "true" : "false");
      toggle.textContent = on ? "Edit" : "Preview";
      buttons.forEach(function (button) { button.disabled = on; });
      if (!on) {
        preview.hidden = true;
        area.hidden = false;
        area.focus();
        return;
      }
      preview.style.minHeight = area.offsetHeight + "px";
      preview.textContent = "Drawing the preview\\u2026";
      preview.hidden = false;
      area.hidden = true;
      var body = new FormData();
      body.append("text", area.value);
      fetch("/assets/markdown-preview", { method: "POST", body: body, credentials: "same-origin" })
        .then(function (response) { return response.ok ? response.json() : { html: "" }; })
        .then(function (data) {
          if (data.html) preview.innerHTML = data.html;
          else preview.textContent = area.value.trim() ? "The preview couldn't be drawn. What you wrote is still there." : "Nothing written yet.";
        })
        .catch(function () { preview.textContent = "The preview couldn't be drawn. What you wrote is still there."; });
    }
    toggle.addEventListener("click", function () { showPreview(toggle.getAttribute("aria-pressed") !== "true"); });

    area.addEventListener("keydown", function (event) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      var key = event.key.toLowerCase();
      var run = key === "b" ? MD_BUTTONS[0].run : key === "i" ? MD_BUTTONS[1].run : key === "u" ? MD_BUTTONS[2].run : key === "k" ? mdLink : null;
      if (!run) return;
      event.preventDefault();
      run(area);
    });

    // A form sent from the preview still sends what's in the box.
    if (area.form) area.form.addEventListener("submit", function () { area.hidden = false; });
  }
`;
