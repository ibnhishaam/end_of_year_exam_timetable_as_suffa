/* Draws the timetable from the data in index.html, and runs the settings screen.
   Kept by hand (not written by the builder). The merging of cells is one check on the data:
   neighbouring year rows that hold exactly the same exams become one tall cell. */
(function () {
  "use strict";

  var DATA = JSON.parse(document.getElementById("data").textContent);
  var KEY = "timetable-settings";
  var DEFAULTS = { mode: "auto", marks: "icons", years: ["1", "2", "3"] };
  var MODES = ["light", "dark", "auto"];
  var MARKS = ["icons", "words", "letters"];
  var settings = loadSettings();

  // ---------- settings: remembered on this phone only ----------

  function loadSettings() {
    var s = { mode: DEFAULTS.mode, marks: DEFAULTS.marks, years: DEFAULTS.years.slice() };
    try {
      var saved = JSON.parse(localStorage.getItem(KEY));
      if (saved) {
        if (MODES.indexOf(saved.mode) >= 0) s.mode = saved.mode;
        if (MARKS.indexOf(saved.marks) >= 0) s.marks = saved.marks;
        if (Array.isArray(saved.years)) {
          var ok = saved.years.filter(function (y) { return DATA.years[y]; });
          if (ok.length) s.years = ok;
        }
      }
    } catch (e) { /* storage blocked: use the defaults */ }
    return s;
  }

  function saveSettings() {
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
  }

  function applyMode() {
    var root = document.documentElement;
    if (settings.mode === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", settings.mode);
  }

  // ---------- small helpers ----------

  function esc(text) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function svg(name) {
    return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + DATA.icons[name] + "</svg>";
  }

  function visibleYears() {
    return Object.keys(DATA.years).filter(function (y) { return settings.years.indexOf(y) >= 0; });
  }

  // Written / oral marks, in the chosen style
  function marks(mode) {
    var parts = ["written", "oral"].filter(function (p) { return (mode || "").indexOf(p) >= 0; });
    if (!parts.length) return "";
    var label = function (p) { return p.charAt(0).toUpperCase() + p.slice(1); };
    var html = parts.map(function (p) {
      if (settings.marks === "words") {
        return '<span class="tag ' + p + '"><span class="dot">' + svg(p) + "</span>" + label(p) + "</span>";
      }
      var inner = settings.marks === "letters" ? label(p).charAt(0) : svg(p);
      return '<span class="mk ' + p + '" role="img" aria-label="' + label(p) + '">' + inner + "</span>";
    }).join("");
    return '<span class="marks ' + settings.marks + '">' + html + "</span>";
  }

  function none(text) {
    return { html: '<span class="nonetext">' + text + "</span>", cls: "none" };
  }

  // ---------- merging: one check, used by every table ----------
  // rows: year rows only, in order. keyOf(year) says what the row holds.
  // Neighbouring rows with the same key become one cell spanning them.
  function mergeYearRows(cells, yearRows, ci, itemsFor, itemHtml, noneText) {
    var k = 0;
    var keyOf = function (y) {
      return itemsFor(y).map(function (it) { return it.id; }).sort(function (a, b) { return a - b; }).join(",");
    };
    while (k < yearRows.length) {
      var m = k;
      while (m + 1 < yearRows.length && keyOf(yearRows[m + 1].year) === keyOf(yearRows[k].year)) m++;
      var its = itemsFor(yearRows[k].year);
      var cell = its.length ? { html: its.map(itemHtml).join(""), cls: "" } : none(noneText);
      cell.span = m - k + 1;
      cells[yearRows[k].index][ci] = cell;
      for (var q = k + 1; q <= m; q++) cells[yearRows[q].index][ci] = null;
      k = m + 1;
    }
  }

  function tableHtml(heads, rows, cells) {
    var out = '<div class="scroller"><table><tr><th class="label"></th>' +
      heads.map(function (h) { return '<th class="col">' + h + "</th>"; }).join("") + "</tr>";
    rows.forEach(function (row, ri) {
      out += '<tr><th class="label">' + esc(row.label) + "</th>";
      cells[ri].forEach(function (c) {
        if (c === null) return;
        out += '<td class="' + c.cls + '"' + (c.span > 1 ? ' rowspan="' + c.span + '"' : "") + ">" + c.html + "</td>";
      });
      out += "</tr>";
    });
    return out + "</table></div>";
  }

  // ---------- the exam tables, one per week ----------

  var INVIGILATORS = [
    { label: "Brothers invigilators", duty: "written invigilation", gender: "M" },
    { label: "Sisters invigilators", duty: "written invigilation", gender: "F" },
    { label: "Oral invigilators", duty: "oral invigilation", gender: null }
  ];

  function examWeek(week) {
    var rows = [];
    if (!DATA.sameTimes) rows.push({ label: "Time", kind: "time" });
    visibleYears().forEach(function (y) { rows.push({ label: DATA.years[y], kind: "year", year: Number(y) }); });
    INVIGILATORS.forEach(function (inv) { rows.push({ label: inv.label, kind: "inv", inv: inv }); });

    var cells = rows.map(function () { return []; });
    var bodyStart = rows[0].kind === "time" ? 1 : 0;
    var yearRows = [];
    rows.forEach(function (r, i) { if (r.kind === "year") yearRows.push({ index: i, year: r.year }); });

    week.days.forEach(function (d, ci) {
      var day = DATA.days[d.iso];
      var items = day ? day.items : [];

      if (!items.length) {                       // no exam at all that day: one cell, top to bottom
        if (bodyStart) cells[0][ci] = { html: "", cls: "empty" };
        var whole = none("No exam");
        whole.span = rows.length - bodyStart;
        cells[bodyStart][ci] = whole;
        for (var r = bodyStart + 1; r < rows.length; r++) cells[r][ci] = null;
        return;
      }

      if (bodyStart) {
        cells[0][ci] = { html: '<span class="subject">' + esc(day.start) + "</span>" +
          (day.arrive ? '<span class="name">Arrive by ' + esc(day.arrive) + "</span>" : ""), cls: "people" };
      }

      mergeYearRows(cells, yearRows, ci,
        function (y) { return items.filter(function (it) { return it.years.indexOf(y) >= 0; }); },
        function (it) { return '<span class="item"><span class="subject">' + esc(it.subject) + "</span>" + marks(it.mode) + "</span>"; },
        "No exam");

      var staff = DATA.staff[d.iso] || [];
      rows.forEach(function (row, ri) {
        if (row.kind !== "inv") return;
        var names = staff.filter(function (s) {
          return s.duty === row.inv.duty && (row.inv.gender === null || s.gender === row.inv.gender);
        }).map(function (s) { return '<span class="name">' + esc(s.name) + "</span>"; });
        if (!names.length && row.inv.gender === "F") names = ['<span class="name tbc">TBC</span>'];
        cells[ri][ci] = names.length ? { html: names.join(""), cls: "people" } : { html: "", cls: "empty" };
      });
    });

    return "<h3>" + esc(week.title) + "</h3>" +
      tableHtml(week.days.map(function (d) { return esc(d.label); }), rows, cells);
  }

  // ---------- the revision table ----------

  function revisionTable() {
    var rev = DATA.revision;
    var rows = visibleYears().map(function (y) { return { label: DATA.years[y], year: Number(y) }; });
    var cells = rows.map(function () { return []; });
    var yearRows = rows.map(function (r, i) { return { index: i, year: r.year }; });
    rev.slots.forEach(function (slot, ci) {
      mergeYearRows(cells, yearRows, ci,
        function (y) { return rev.items.filter(function (it) { return it.slot === ci && it.years.indexOf(y) >= 0; }); },
        function (it) { return '<span class="item"><span class="subject">' + esc(it.subject) + '</span><span class="name">' + esc(it.name) + "</span></span>"; },
        "No class");
    });
    return tableHtml(rev.slots.map(function (s) { return esc(s.day) + "<br>" + esc(s.time); }), rows, cells);
  }

  // ---------- put it all on the page ----------

  function render() {
    var html = "<h2>Exams</h2>" + (DATA.note ? '<p class="note">' + esc(DATA.note) + "</p>" : "");
    html += DATA.weeks.map(examWeek).join("");
    html += "<h2>Revision</h2>" + revisionTable();
    html += '<p class="updated">Last updated ' + esc(DATA.built) + "</p>";
    document.getElementById("content").innerHTML = html;
  }

  // ---------- the settings screen ----------

  var panel = document.getElementById("panel");
  var gear = document.getElementById("gear");
  var back = document.getElementById("back");

  function syncButtons() {
    Array.prototype.forEach.call(panel.querySelectorAll("[data-key]"), function (b) {
      b.setAttribute("aria-pressed", String(settings[b.dataset.key] === b.dataset.value));
    });
    Array.prototype.forEach.call(panel.querySelectorAll("[data-year]"), function (b) {
      b.setAttribute("aria-pressed", String(settings.years.indexOf(b.dataset.year) >= 0));
    });
  }

  function openPanel() {
    panel.classList.add("open");
    back.focus();
  }

  function closePanel() {
    panel.classList.remove("open");
    gear.focus();
  }

  gear.addEventListener("click", openPanel);
  back.addEventListener("click", closePanel);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && panel.classList.contains("open")) closePanel();
  });

  panel.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.key) {
      settings[b.dataset.key] = b.dataset.value;
    } else if (b.dataset.year) {
      var on = settings.years.indexOf(b.dataset.year) >= 0;
      if (on && settings.years.length === 1) return;          // always keep one year showing
      settings.years = on ? settings.years.filter(function (y) { return y !== b.dataset.year; })
                          : settings.years.concat(b.dataset.year).sort();
    } else if (b.id === "reset") {
      settings = { mode: DEFAULTS.mode, marks: DEFAULTS.marks, years: DEFAULTS.years.slice() };
    } else {
      return;
    }
    saveSettings();
    applyMode();
    syncButtons();
    render();
  });

  applyMode();
  syncButtons();
  render();
})();
