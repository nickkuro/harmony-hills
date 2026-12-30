/**
 * Choosing who a letter goes to: a box per line (To, Cc) where each person
 * becomes a tag, with the address book suggesting as you type the next one.
 *
 * The browser's own suggestions (a datalist) match the whole box, so after the
 * first name they suggest nothing and picking one replaces what's there: one
 * person was all the list could add. This keeps the plain text field as the
 * thing that's sent, written as "Name <address>; Name <address>", so with
 * scripting off the form still takes several, separated by ; as before.
 *
 * Shared by the dashboard's script and the website's, since both show the same
 * compose form. Functions only, dropped into each script's own wrapper;
 * `mailRecipients()` is the one to call. No backticks or dollar-braces in here:
 * it lives inside a template literal.
 */
export const MAIL_SCRIPT = `
  /** "Ann Lee <ann@harmony.ls>" into its parts. */
  function mailParse(entry) {
    var match = /^(.*?)\\s*<([^>]+)>\\s*$/.exec(entry);
    return match ? { name: match[1] || match[2], address: match[2].toLowerCase(), raw: entry } : { name: entry, address: "", raw: entry };
  }

  function mailSplit(value) {
    return value.split(/[;,\\n]/).map(function (part) { return part.trim(); }).filter(Boolean);
  }

  function mailRecipients() {
    var fields = document.querySelectorAll("input[data-recipients]");
    for (var i = 0; i < fields.length; i++) mailPicker(fields[i]);
    mailSelection();
  }

  /** The list's select-all box, and how many are ticked beside it. */
  function mailSelection() {
    var all = document.querySelector("input[data-select-all]");
    if (!all || all.getAttribute("data-wired") === "on") return;
    all.setAttribute("data-wired", "on");
    var form = all.form;
    var label = form.querySelector("[data-selected-count]");
    var boxes = function () { return form.querySelectorAll('.mail-row input[name="ids"]'); };
    function count() {
      var list = boxes(), ticked = 0;
      for (var i = 0; i < list.length; i++) if (list[i].checked) ticked++;
      all.checked = ticked > 0 && ticked === list.length;
      all.indeterminate = ticked > 0 && ticked < list.length;
      if (label) label.textContent = ticked ? ticked + " selected" : "Select";
    }
    all.addEventListener("change", function () {
      var list = boxes();
      for (var i = 0; i < list.length; i++) list[i].checked = all.checked;
      count();
    });
    form.addEventListener("change", function (event) {
      if (event.target !== all && event.target.name === "ids") count();
    });
    count();
  }

  function mailPicker(field) {
    if (field.getAttribute("data-picker") === "on") return;
    field.setAttribute("data-picker", "on");
    var list = document.getElementById(field.getAttribute("list") || "");
    var book = [];
    if (list) {
      var options = list.querySelectorAll("option");
      for (var o = 0; o < options.length; o++) book.push(mailParse(options[o].value));
    }

    var chosen = mailSplit(field.value).map(mailParse);
    var box = document.createElement("div");
    box.className = "mail-picker";
    var tags = document.createElement("span");
    tags.className = "mail-tags";
    var entry = document.createElement("input");
    entry.type = "text";
    entry.className = "mail-entry";
    entry.autocomplete = "off";
    entry.setAttribute("aria-label", "Add somebody to the " + (field.name === "cc" ? "Cc" : "To") + " line");
    entry.setAttribute("aria-autocomplete", "list");
    entry.placeholder = chosen.length ? "" : (field.getAttribute("placeholder") || "");
    var menu = document.createElement("ul");
    menu.className = "mail-suggest";
    menu.setAttribute("role", "listbox");
    menu.hidden = true;
    var listId = "mail-suggest-" + field.name;
    menu.id = listId;
    entry.setAttribute("aria-controls", listId);

    box.appendChild(tags);
    box.appendChild(entry);
    box.appendChild(menu);
    // The real field stays in the form, out of sight, holding what's sent.
    field.type = "hidden";
    field.removeAttribute("list");
    field.parentNode.insertBefore(box, field.nextSibling);

    var active = -1;
    var shown = [];

    function sameAs(a, b) {
      return a.address && b.address ? a.address === b.address : a.name.toLowerCase() === b.name.toLowerCase();
    }

    function write() {
      field.value = chosen.map(function (one) { return one.raw; }).join("; ");
      entry.placeholder = chosen.length ? "" : (field.getAttribute("placeholder") || "");
    }

    function draw() {
      tags.textContent = "";
      chosen.forEach(function (one, index) {
        var tag = document.createElement("span");
        tag.className = "mail-tag" + (one.address ? "" : " typed");
        tag.title = one.address || "Typed in: checked when it's sent";
        var label = document.createElement("span");
        label.textContent = one.name;
        var remove = document.createElement("button");
        remove.type = "button";
        remove.className = "mail-tag-x";
        remove.setAttribute("aria-label", "Take " + one.name + " off");
        remove.textContent = "\\u00d7";
        remove.addEventListener("click", function () {
          chosen.splice(index, 1);
          write();
          draw();
          entry.focus();
        });
        tag.appendChild(label);
        tag.appendChild(remove);
        tags.appendChild(tag);
      });
    }

    function add(person) {
      if (!chosen.some(function (one) { return sameAs(one, person); })) chosen.push(person);
      entry.value = "";
      write();
      draw();
      close();
    }

    /** Whatever's typed and not yet a tag: matched to the book where it can be, else kept as typed. */
    function addTyped() {
      var text = entry.value.trim();
      if (!text) return;
      var wanted = text.toLowerCase();
      var exact = book.filter(function (one) { return one.name.toLowerCase() === wanted || one.address === wanted; });
      add(exact.length === 1 ? exact[0] : mailParse(text));
    }

    function close() {
      menu.hidden = true;
      active = -1;
      entry.removeAttribute("aria-activedescendant");
    }

    function suggest() {
      var wanted = entry.value.trim().toLowerCase();
      menu.textContent = "";
      shown = !wanted
        ? []
        : book
            .filter(function (one) {
              return (one.name.toLowerCase().indexOf(wanted) !== -1 || one.address.indexOf(wanted) !== -1) &&
                !chosen.some(function (taken) { return sameAs(taken, one); });
            })
            .slice(0, 8);
      if (shown.length === 0) return close();
      shown.forEach(function (one, index) {
        var item = document.createElement("li");
        item.id = listId + "-" + index;
        item.setAttribute("role", "option");
        var name = document.createElement("strong");
        name.textContent = one.name;
        var address = document.createElement("span");
        address.textContent = one.address;
        item.appendChild(name);
        item.appendChild(address);
        // mousedown, not click, so it lands before the entry loses focus.
        item.addEventListener("mousedown", function (event) {
          event.preventDefault();
          add(one);
          entry.focus();
        });
        menu.appendChild(item);
      });
      menu.hidden = false;
      highlight(0);
    }

    function highlight(index) {
      var items = menu.querySelectorAll("li");
      if (items.length === 0) return;
      active = (index + items.length) % items.length;
      for (var n = 0; n < items.length; n++) items[n].setAttribute("aria-selected", n === active ? "true" : "false");
      entry.setAttribute("aria-activedescendant", items[active].id);
    }

    entry.addEventListener("input", function () {
      // A separator typed or pasted ends a name.
      if (/[;,]/.test(entry.value)) {
        var parts = mailSplit(entry.value);
        var last = /[;,]\\s*$/.test(entry.value) ? "" : parts.pop() || "";
        parts.forEach(function (part) { entry.value = part; addTyped(); });
        entry.value = last;
      }
      suggest();
    });

    entry.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown" && !menu.hidden) { event.preventDefault(); highlight(active + 1); return; }
      if (event.key === "ArrowUp" && !menu.hidden) { event.preventDefault(); highlight(active - 1); return; }
      if (event.key === "Escape") { close(); return; }
      if (event.key === "Enter" || event.key === "Tab") {
        if (!menu.hidden && active >= 0 && shown[active]) {
          event.preventDefault();
          add(shown[active]);
          return;
        }
        if (entry.value.trim()) {
          // Enter on a typed name adds it rather than sending the letter.
          if (event.key === "Enter") event.preventDefault();
          addTyped();
        }
        return;
      }
      if (event.key === "Backspace" && !entry.value && chosen.length) {
        chosen.pop();
        write();
        draw();
      }
    });

    entry.addEventListener("blur", function () {
      close();
      addTyped();
    });

    // Clicking anywhere in the box types into it.
    box.addEventListener("click", function (event) {
      if (event.target === box || event.target === tags) entry.focus();
    });

    // Anything still being typed counts when the form goes.
    var form = field.form;
    if (form) form.addEventListener("submit", addTyped);

    draw();
  }
`;
