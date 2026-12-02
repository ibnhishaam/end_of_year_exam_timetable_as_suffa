/* Personal view mockup, second round: two pages (View, Options), roles Student / Teacher / Admin,
   full names in the popup, "Today / Tomorrow" in the next-exam strip, teacher days that show every
   exam with the teacher's own ones strong and the rest faded.
   For testing only: add ?now=2026-12-07T19:30:00Z to pretend it is that moment (UTC),
   and ?tz=America/New_York to pretend the phone is in another country. */
(function () {
  "use strict";

  var DATA = window.DATA, NAMES = window.NAMES;
  var KEY = "personal-mockup";
  var params = new URLSearchParams(location.search);
  var TZ = params.get("tz") || undefined;               // undefined = the visitor's own zone

  var store = load();                                   // { role, skipped, theme }
  var ui = { tab: "view", draft: { kind: "", year: 0, group: "", pid: 0 } };

  function load() {
    try { return Object.assign({ role: null, skipped: false, theme: "auto" }, JSON.parse(localStorage.getItem(KEY)) || {}); }
    catch (e) { return { role: null, skipped: false, theme: "auto" }; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* ignore */ } }

  // ---------- small helpers ----------
  function esc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function $(id) { return document.getElementById(id); }
  function icon(kind) {
    return '<span class="mk ' + kind + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + DATA.icons[kind] + "</svg></span>";
  }
  function kindsOf(item) { return ["written", "oral"].filter(function (k) { return item.mode.indexOf(k) >= 0; }); }
  function iconsOf(item) { return kindsOf(item).map(icon).join(""); }
  function full(name) { return name === "TBC" ? name : (NAMES.short[name] || name); }   // short name -> full title and name

  // ---------- time: the exam is one real moment; everyone compares against it ----------
  function nowMs() { var n = params.get("now"); return n ? Date.parse(n) : Date.now(); }

  function londonOffsetMin(ms) {                        // minutes London is ahead of UTC at that moment
    var p = {};
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    var asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
  }
  function londonToMs(iso, hh, mm) {                    // a London wall-clock time -> the real moment
    var guess = Date.parse(iso + "T" + hh + ":" + mm + ":00Z");
    return guess - londonOffsetMin(guess) * 60000;
  }
  function parseClock(s) {                              // "7:00 pm" -> [19, "00"]
    var m = /^(\d+):(\d+) (am|pm)$/.exec(s || "7:00 pm");
    var h = Number(m[1]) % 12 + (m[3] === "pm" ? 12 : 0);
    return [h, m[2]];
  }
  function atMs(iso, clock) {
    var c = parseClock(clock);
    return londonToMs(iso, (c[0] < 10 ? "0" : "") + c[0], c[1]);
  }
  function startMs(iso) { var d = DATA.days[iso]; return atMs(iso, d && d.start); }
  function isPast(iso) { return nowMs() >= startMs(iso); }

  function clockText(ms, zone) {                        // "7 PM" or "7:30 PM"
    var p = {};
    new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true })
      .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return p.hour + (p.minute === "00" ? "" : ":" + p.minute) + " " + String(p.dayPeriod).toUpperCase();
  }
  function dayKey(ms, zone) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  }
  function sameAsUK(ms) { return clockText(ms, TZ) === clockText(ms, "Europe/London") && dayKey(ms, TZ) === dayKey(ms, "Europe/London"); }

  function timeText(iso) {                              // "7 PM" in the UK, "7 PM UK · 2 PM your time" elsewhere
    var ms = startMs(iso), uk = clockText(ms, "Europe/London");
    if (sameAsUK(ms)) return uk;
    var other = dayKey(ms, TZ) !== dayKey(ms, "Europe/London")
      ? new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short" }).format(new Date(ms)) + " " : "";
    return uk + " UK · " + other + clockText(ms, TZ) + " your time";
  }
  function arriveText(iso) {
    var ms = atMs(iso, DATA.days[iso] && DATA.days[iso].arrive);
    var uk = clockText(ms, "Europe/London");
    return sameAsUK(ms) ? uk : uk + " UK · " + clockText(ms, TZ) + " your time";
  }
  function whenText(iso) {                              // "Today at 2 PM", "Tomorrow at 7 PM", "Mon 7 Dec at 7 PM"
    var ms = startMs(iso);
    var diff = Math.round((Date.parse(dayKey(ms, TZ)) - Date.parse(dayKey(nowMs(), TZ))) / 86400000);
    var day = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" :
      new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(ms));
    var t = day + " at " + clockText(ms, TZ);
    return sameAsUK(ms) ? t : t + " (" + clockText(ms, "Europe/London") + " UK)";
  }
  function longDate(iso) {
    return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(iso + "T12:00:00Z"));
  }

  // ---------- who sees what ----------
  function teacherName(pid) { return NAMES.pid[pid] || ""; }
  function allItems(iso) { return DATA.days[iso] ? DATA.days[iso].items : []; }

  function isMine(it, iso, pid) {                       // is this exam one of this teacher's duties?
    var duty = (DATA.staff[iso] || []).filter(function (s) { return s.pid === pid; });
    if (!duty.length) return false;
    var names = duty.map(function (d) { return d.name; });
    var kinds = kindsOf(it);
    if (kinds.indexOf("oral") >= 0 && it.examiners.some(function (n) { return names.indexOf(n) >= 0; })) return true;
    return kinds.indexOf("written") >= 0 && duty.some(function (d) { return d.duty === "written invigilation"; });
  }

  // One subject on one day is one entry, however the years sit it (written, oral or both).
  function itemKey(it) { return it.subject; }
  function mergeItems(items) {
    var out = [], pos = {};
    items.forEach(function (it) {
      var k = itemKey(it);
      if (k in pos) {
        var m = out[pos[k]];
        m.ids.push(it.id); m.parts.push(it);
        it.years.forEach(function (y) { if (m.years.indexOf(y) < 0) m.years.push(y); });
      } else {
        pos[k] = out.length;
        out.push(Object.assign({}, it, { ids: [it.id], years: it.years.slice(), parts: [it] }));
      }
    });
    out.forEach(function (m) {
      m.years.sort();
      m.mode = ["written", "oral"].filter(function (k) { return m.parts.some(function (p) { return kindsOf(p).indexOf(k) >= 0; }); }).join(" and ");
      var ex = [];
      m.parts.forEach(function (p) { if (kindsOf(p).indexOf("oral") >= 0) p.examiners.forEach(function (n) { if (ex.indexOf(n) < 0) ex.push(n); }); });
      m.examiners = ex;
    });
    return out;
  }
  function mineMerged(m, iso, pid) { return m.parts.some(function (p) { return isMine(p, iso, pid); }); }

  function itemsFor(iso, role) {                        // the exams this viewer cares about on that day
    var items = allItems(iso);
    if (!role) return items;
    if (role.kind === "student") return items.filter(function (it) { return it.years.indexOf(role.year) >= 0; });
    return items.filter(function (it) { return isMine(it, iso, role.pid); });
  }

  function writtenNames(iso, gender) {
    return (DATA.staff[iso] || []).filter(function (s) { return s.duty === "written invigilation" && s.gender === gender; })
      .map(function (s) { return s.name; });
  }

  // Lines for the popup / strip: [{label, names: [...]}], full names
  function invigilators(item, iso, role) {
    var out = [], kinds = kindsOf(item);
    if (kinds.indexOf("written") >= 0) {
      var men = writtenNames(iso, "M"), women = writtenNames(iso, "F"), names;
      if (role && role.kind === "student") {
        names = role.group === "sister" ? (women.length ? women : ["Designated Ustādhah"]) : (men.length ? men : ["TBC"]);
      } else {
        names = (men.length ? men : ["TBC"]).concat(women.length ? women : ["Designated Ustādhah"]);
      }
      out.push({ label: "Invigilator", names: names });
    }
    if (kinds.indexOf("oral") >= 0) out.push({ label: "Examiner", names: item.examiners.length ? item.examiners : ["TBC"] });
    return out;
  }
  function plainList(names) { return names.map(function (n) { return esc(full(n)); }).join(" and "); }

  // ---------- the next-exam strip ----------
  function nextStrip() {
    var role = store.role;
    var isos = Object.keys(DATA.days).sort();
    for (var i = 0; i < isos.length; i++) {
      var iso = isos[i];
      if (isPast(iso)) continue;
      var items = itemsFor(iso, role);
      if (!items.length) continue;
      var it = mergeItems(items)[0];
      var lines = invigilators(it, iso, role).map(function (l) { return esc(l.label) + (l.names.length > 1 ? "s" : "") + ": " + plainList(l.names); }).join("<br>");
      return '<div class="next" id="next" data-iso="' + iso + '" data-id="' + it.ids.join(",") + '"><div class="lab">' +
        (role && role.kind === "teacher" ? "Next duty" : "Next exam") + " · " + esc(whenText(iso)) +
        '</div><div class="big">' + esc(it.subject) + " " + iconsOf(it) + '</div><div class="sm">' + lines + "</div></div>";
    }
    return '<div class="next"><div class="lab">Next exam</div><div class="big">No more exams</div></div>';
  }

  // ---------- personal calendar ----------
  var DOW = ["Mon", "Tue", "Wed", "Thu", "Fri"];

  function dateLabel(iso, first) {
    var num = Number(iso.slice(8));
    if (!first && num !== 1) return String(num);
    return num + " " + new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "short" }).format(new Date(iso + "T12:00:00Z"));
  }

  function personalHtml() {
    var role = store.role, teacher = role.kind === "teacher";
    var h = '<div class="pg">' + nextStrip() + '<div class="dow">' + DOW.map(function (d) { return "<span>" + d + "</span>"; }).join("") + "</div>";
    DATA.weeks.forEach(function (w) {
      if (!teacher && w.days.every(function (d) { return !itemsFor(d.iso, role).length; })) return;   // nothing this week: no row
      h += '<div class="wk' + (teacher ? " teacher" : "") + '">';
      w.days.forEach(function (d, i) {
        var items = mergeItems(teacher ? allItems(d.iso) : itemsFor(d.iso, role));
        var dt = dateLabel(d.iso, i === 0);
        var past = isPast(d.iso) ? " past" : "";
        if (!items.length) { h += '<div class="cell none' + past + '"><span class="dt">' + dt + '</span><span class="nx">No exam</span></div>'; return; }
        var mineDay = teacher && items.some(function (it) { return mineMerged(it, d.iso, role.pid); }) ? " mine" : "";
        h += '<button class="cell' + past + mineDay + '" data-iso="' + d.iso + '"><span class="dt">' + dt + "</span>" +
          items.map(function (it) {
            if (!teacher) return '<span class="it"><span class="subj">' + esc(it.subject) + "</span>" + iconsOf(it) + "</span>";
            return '<span class="it"><span class="subj' + (mineMerged(it, d.iso, role.pid) ? "" : " dim") + '">' + esc(it.subject) + "</span></span>";
          }).join("") + "</button>";
      });
      h += "</div>";
    });
    return h + "</div>";
  }

  // ---------- full timetable: 3 weeks, 3 year rows (Options > Full timetable) ----------
  function overviewHtml() {
    var h = ui.tab === "overview" ? '<button class="back" id="back">‹ Options</button>' :
      store.role ? "" : '<div class="banner"><span>Showing everything</span><button id="choose">Choose your role</button></div>';
    DATA.weeks.forEach(function (w) {
      h += '<div class="week"><div class="wkt">' + esc(w.title) + '</div><div class="ovgrid"><span></span>' +
        w.days.map(function (d, i) { return '<span class="h">' + DOW[i] + " " + Number(d.iso.slice(8)) + "</span>"; }).join("");
      [1, 2, 3].forEach(function (y) { h += '<span class="yl" style="grid-column:1;grid-row:' + (y + 1) + '">Y' + y + "</span>"; });
      w.days.forEach(function (d, i) {
        var past = isPast(d.iso) ? " past" : "";
        var byYear = {};
        allItems(d.iso).forEach(function (it) { it.years.forEach(function (y) { byYear[y] = it; }); });
        var y = 1;
        while (y <= 3) {
          var it = byYear[y], span = 1;
          if (it) while (y + span <= 3 && byYear[y + span] && itemKey(byYear[y + span]) === itemKey(it)) span++;
          var pos = 'style="grid-column:' + (i + 2) + ";grid-row:" + (y + 1) + " / span " + span + '"';
          if (!it) {
            h += '<div class="cell none' + past + '" ' + pos + "></div>";
          } else {
            var parts = [], yrs = [];
            for (var k = y; k < y + span; k++) { yrs.push(k); if (parts.indexOf(byYear[k]) < 0) parts.push(byYear[k]); }
            var merged = mergeItems(parts)[0];
            h += '<button class="cell' + past + (span > 1 ? " span" : "") + '" data-iso="' + d.iso + '" data-id="' + merged.ids.join(",") + '" ' + pos + '><span class="it"><span class="subj">' +
              esc(it.subject) + "</span>" + iconsOf(merged) + "</span>" +
              (span > 1 ? '<span class="yt">' + (yrs.length === 3 ? "Y1–3" : "Y" + yrs.join("+")) + "</span>" : "") + "</button>";
          }
          y += span;
        }
      });
      h += "</div></div>";
    });
    return h;
  }

  // ---------- role screen (stays in the page so the sliding highlight can animate) ----------
  function track(id, labels) {
    return '<div class="trk" id="' + id + '" style="grid-template-columns:repeat(' + labels.length + ',1fr)"><span class="hl" style="width:calc((100% - 0.4rem)/' + labels.length + ');opacity:0"></span>' +
      labels.map(function (l, i) { return '<button data-i="' + i + '">' + l + "</button>"; }).join("") + "</div>";
  }
  function setTrack(id, idx) {
    var t = $(id); if (!t) return;
    var hl = t.querySelector(".hl");
    hl.style.opacity = idx < 0 ? 0 : 1;
    if (idx >= 0) hl.style.transform = "translateX(" + idx * 100 + "%)";
    t.querySelectorAll("button").forEach(function (b, i) { b.classList.toggle("on", i === idx); });
  }

  function roleHtml() {
    var opts = '<option value="">Choose your name</option>' + DATA.teachers.map(function (t) {
      return '<option value="' + t.id + '">' + esc(teacherName(t.id)) + "</option>";
    }).join("");
    return '<div class="role"><h1>Who are you?</h1><p>Your timetable shows only what matters to you.</p>' +
      '<div class="fld"><label>I am</label>' + track("t-kind", ["Student", "Teacher"]) + "</div>" +
      '<div class="fld" id="f-year" hidden><label>Year</label>' + track("t-year", ["Year 1", "Year 2", "Year 3"]) + "</div>" +
      '<div class="fld" id="f-group" hidden><label>Group</label>' + track("t-group", ["Brothers", "Sisters"]) + "</div>" +
      '<div class="fld" id="f-name" hidden><label>Name</label><select class="select" id="sel">' + opts + "</select></div>" +
      '<button class="go" id="go" disabled>Show my timetable</button>' +
      '<button class="skip" id="skip">Skip for now</button></div>';
  }

  function syncRole() {
    var d = ui.draft;
    $("f-year").hidden = $("f-group").hidden = d.kind !== "student";
    $("f-name").hidden = d.kind !== "teacher";
    setTrack("t-kind", ["student", "teacher"].indexOf(d.kind));
    setTrack("t-year", d.year ? d.year - 1 : -1);
    setTrack("t-group", d.group === "brother" ? 0 : d.group === "sister" ? 1 : -1);
    $("go").disabled = !((d.kind === "student" && d.year && d.group) || (d.kind === "teacher" && d.pid));
  }

  // ---------- popup: subject first; a written card and an oral card, each with its own years and names ----------
  function yearsText(a) {
    if (a.length === 1) return "Year " + a[0];
    return "Years " + a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  }
  function card(kind, word, years, inner) {
    return '<div class="cd"><div class="cdh">' + icon(kind) + '<span class="cl">' + esc(word) + "</span>" +
      (years ? '<span class="cy">' + esc(yearsText(years)) + "</span>" : "") + "</div>" + inner + "</div>";
  }
  function nameList(names) { return "<ul>" + names.map(function (n) { return "<li>" + esc(full(n)) + "</li>"; }).join("") + "</ul>"; }

  function openPop(iso, ids) {
    var role = store.role;
    var teacher = role && role.kind === "teacher" && ui.tab === "view";
    var student = role && role.kind === "student" && ui.tab === "view";
    var viewer = ui.tab === "view" ? role : null;
    var items = allItems(iso).filter(function (it) { return ids.indexOf(it.id) >= 0; });
    var subjects = mergeItems(items), body = "", invShown = false;
    subjects.forEach(function (m) {
      var parts = student ? m.parts.filter(function (p) { return p.years.indexOf(role.year) >= 0; }) : m.parts;
      var yrsOf = function (list) {
        var u = [];
        list.forEach(function (p) { p.years.forEach(function (y) { if (u.indexOf(y) < 0) u.push(y); }); });
        return (student ? [role.year] : u.sort());
      };
      var written = parts.filter(function (p) { return kindsOf(p).indexOf("written") >= 0; });
      var oral = parts.filter(function (p) { return kindsOf(p).indexOf("oral") >= 0; });
      var mine = teacher && mineMerged(m, iso, role.pid) ? '<div class="meta"><span class="mine">Your duty</span></div>' : "";
      var cards = "";
      if (written.length) {
        var inv = invigilators(written[0], iso, viewer).filter(function (l) { return l.label === "Invigilator"; })[0];
        var inner = invShown ? '<p class="same">Same invigilators as above</p>' : nameList(inv.names);
        cards += card("written", inv.names.length > 1 ? "Invigilators" : "Invigilator", student ? null : yrsOf(written), inner);
        invShown = true;
      }
      var groups = {}, order = [];                      // oral parts with the same examiners share one card
      oral.forEach(function (p) {
        var k = p.examiners.join(",");
        if (!(k in groups)) { groups[k] = []; order.push(k); }
        groups[k].push(p);
      });
      order.forEach(function (k) {
        var g = groups[k], ex = g[0].examiners.length ? g[0].examiners : ["TBC"];
        cards += card("oral", ex.length > 1 ? "Examiners" : "Examiner", student ? null : yrsOf(g), nameList(ex));
      });
      body += '<section class="blk"><h3>' + esc(m.subject) + "</h3>" + mine + cards + "</section>";
    });
    $("pop").innerHTML = '<div class="top"><div class="date">' + esc(longDate(iso)) + " · " + esc(timeText(iso)) +
      '</div><button class="x" id="popx" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M18 6l-12 12"/><path d="M6 6l12 12"/></svg></button></div>' +
      body + '<div class="arrive">Arrive by ' + esc(arriveText(iso)) + (isPast(iso) ? ". This exam has started." : ".") + "</div>";
    $("popwrap").classList.add("open");
  }
  function closePop() { $("popwrap").classList.remove("open"); }

  // ---------- options page ----------
  function optionsHtml() {
    var r = store.role, who = "No role chosen";
    if (r && r.kind === "student") who = "Student · Year " + r.year + " · " + (r.group === "sister" ? "Sisters" : "Brothers");
    if (r && r.kind === "teacher") who = "Teacher · " + teacherName(r.pid);
    var zone = TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;
    return '<div class="opt"><h1>Options</h1>' +
      '<div class="fld"><label>Mode</label>' + track("t-mode", ["Light", "Dark", "Auto"]) + "</div>" +
      '<div class="fld"><label>You</label><div class="who">' + esc(who) + '</div><button class="btn2" id="rechange">Change role</button></div>' +
      '<div class="fld"><label>Timetable</label><button class="btn2 row" id="fulltt"><span>Full timetable</span><span>›</span></button></div>' +
      '<div class="tz">Exams start at 7 PM UK time. Your time zone: ' + esc(zone) + ".</div></div>";
  }

  // ---------- drawing ----------
  function applyTheme() {
    var t = store.theme;
    if (t === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", t);
  }

  function renderScreen() {
    var s = $("screen");
    if (ui.tab === "options") {
      s.innerHTML = optionsHtml();
      setTrack("t-mode", ["light", "dark", "auto"].indexOf(store.theme));
    } else if (ui.tab === "overview") {
      s.innerHTML = overviewHtml();
    } else if (!store.role && !store.skipped) {
      s.innerHTML = roleHtml(); syncRole();
    } else if (!store.role) {
      s.innerHTML = overviewHtml();                     // skipped: the whole timetable, with a way to choose a role
    } else {
      s.innerHTML = personalHtml();
    }
    s.scrollTop = 0;
    var barTab = ui.tab === "view" ? "view" : "options";     // the full timetable lives under Options
    $("barhl").style.transform = "translateX(" + (barTab === "view" ? 0 : 100) + "%)";
    $("bar").querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === barTab); });
  }

  function chooseRole() {
    store.role = null; store.skipped = false; save();
    ui.draft = { kind: "", year: 0, group: "", pid: 0 }; ui.tab = "view"; renderScreen();
  }

  // ---------- events ----------
  document.addEventListener("click", function (e) {
    var t = e.target;
    var tab = t.closest("#bar button");
    if (tab) { ui.tab = tab.dataset.tab; renderScreen(); return; }
    if (t.closest("#popx") || t === $("popwrap")) { closePop(); return; }

    var cell = t.closest("button.cell, #next");
    if (cell && cell.dataset.iso) {
      var iso = cell.dataset.iso;
      var teacher = store.role && store.role.kind === "teacher";
      var ids = cell.dataset.id ? cell.dataset.id.split(",").map(Number) : (teacher ? allItems(iso) : itemsFor(iso, store.role)).map(function (x) { return x.id; });
      if (ids.length) openPop(iso, ids);
      return;
    }

    var tb = t.closest(".trk button");
    if (tb) {
      var id = tb.parentNode.id, i = Number(tb.dataset.i);
      if (id === "t-mode") { store.theme = ["light", "dark", "auto"][i]; save(); applyTheme(); setTrack("t-mode", i); return; }
      if (id === "t-kind") ui.draft.kind = ["student", "teacher"][i];
      if (id === "t-year") ui.draft.year = i + 1;
      if (id === "t-group") ui.draft.group = i === 0 ? "brother" : "sister";
      syncRole(); return;
    }
    if (t.closest("#go")) {
      var d = ui.draft;
      store.role = d.kind === "student" ? { kind: "student", year: d.year, group: d.group } : { kind: "teacher", pid: d.pid };
      store.skipped = false; save(); ui.tab = "view"; renderScreen(); return;
    }
    if (t.closest("#skip")) { store.skipped = true; save(); renderScreen(); return; }
    if (t.closest("#choose") || t.closest("#rechange")) { chooseRole(); return; }
    if (t.closest("#fulltt")) { ui.tab = "overview"; renderScreen(); return; }
    if (t.closest("#back")) { ui.tab = "options"; renderScreen(); return; }
  });

  document.addEventListener("change", function (e) {
    if (e.target.id === "sel") { ui.draft.pid = Number(e.target.value); syncRole(); }
  });

  applyTheme();
  renderScreen();
})();
