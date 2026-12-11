/*
 * BriefReady user interface.
 * Everything runs on this device: no network requests, no account.
 * The draft is kept in localStorage until the user clears it.
 */
(function () {
  "use strict";

  var E = window.BriefEngine;
  var STORE = "briefready.draft.v1";
  var EXAMPLE = "Hi! I need a modern website for my bakery, Roti Hangat, ASAP. It should show our menu and have a way for people to order. Maybe a gallery too. I'll send photos of our cakes. Budget is around 3 million rupiah. We need it live by 20 January.";

  var state = {
    screen: "paste",
    text: "",          // text in the box
    analysedText: null, // text the points belong to
    ptype: "auto",
    detected: null,
    points: [],
    nextId: 1,
    briefEdits: {},
    checks: {},
    showAllQ: false
  };
  var view = null; // last compose() result

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var CAT = E.rules.categoryNames;

  // ---------- storage ----------
  var saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
    }, 250);
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE) || "null");
      if (s && typeof s === "object" && typeof s.text === "string") {
        Object.keys(state).forEach(function (k) { if (s[k] !== undefined) state[k] = s[k]; });
        // Never trust stored points blindly: they must still quote the stored text.
        if (state.analysedText !== null) {
          state.points = (state.points || []).filter(function (p) { return E.verifyQuote(state.analysedText, p); });
        }
      }
    } catch (e) { /* ignore a broken draft */ }
  }

  // ---------- toast ----------
  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  // ---------- copy / share ----------
  function copyText(text, what) {
    function ok() { toast(what + " copied"); }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var done = false;
      try { done = document.execCommand("copy"); } catch (e) { done = false; }
      document.body.removeChild(ta);
      if (done) ok(); else toast("Could not copy. Select the text and copy it by hand.");
    }
    if (window.BriefReadyAndroid && window.BriefReadyAndroid.copy) {
      window.BriefReadyAndroid.copy(text); ok(); return;
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(ok, fallback);
    } else fallback();
  }
  function canShare() { return !!(window.BriefReadyAndroid && window.BriefReadyAndroid.share) || !!navigator.share; }
  function shareText(text, title) {
    if (window.BriefReadyAndroid && window.BriefReadyAndroid.share) { window.BriefReadyAndroid.share(text, title); return; }
    if (navigator.share) navigator.share({ title: title, text: text }).catch(function () {});
  }

  // ---------- screens ----------
  function go(screen) {
    if (screen !== "paste" && state.analysedText === null) screen = "paste";
    state.screen = screen;
    ["paste", "review", "brief"].forEach(function (s) {
      var el = $("screen-" + s);
      var on = s === screen;
      el.hidden = !on;
      el.classList.toggle("is-active", on);
    });
    document.querySelectorAll(".step-tab").forEach(function (b) {
      var on = b.getAttribute("data-step") === screen;
      b.classList.toggle("is-active", on);
      if (on) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      if (b.getAttribute("data-step") !== "paste") b.disabled = state.analysedText === null;
    });
    if (screen === "review") renderReview();
    if (screen === "brief") renderBrief();
    window.scrollTo(0, 0);
    save();
  }

  // ---------- step 1: paste ----------
  function updateCount() {
    var n = $("request").value.length;
    $("char-count").textContent = n.toLocaleString("en") + " / 5,000";
  }
  function showError(msg) {
    var e = $("paste-error");
    e.textContent = msg || ""; e.hidden = !msg;
  }
  function review() {
    var text = $("request").value;
    state.text = text;
    if (!text.trim()) { showError("Paste a project request first."); $("request").focus(); return; }
    if (text.replace(/[^A-Za-z]/g, "").length < 10) { showError("That is too short to review. Paste the whole message from the client."); return; }
    showError("");
    if (state.analysedText !== text) {
      var hadEdits = state.points.some(function (p) { return p.user || p.edited; }) || Object.keys(state.briefEdits).length;
      var a = E.analyse(text);
      state.analysedText = text;
      state.points = a.points;
      state.nextId = a.nextId;
      state.detected = a.detectedType;
      state.briefEdits = {};
      state.checks = {};
      state.showAllQ = false;
      if (hadEdits) toast("The request changed, so it was reviewed again from the start.");
    }
    go("review");
  }

  // ---------- step 2: review ----------
  function recompute() {
    view = E.compose(state.analysedText, state.points);
    return view;
  }

  function renderOriginal() {
    var text = state.analysedText;
    var n = text.length;
    // For each character: which points cover it. Unclear wins over Confirmed.
    var cover = new Array(n);
    state.points.forEach(function (p) {
      for (var i = p.start; i < p.end; i++) (cover[i] = cover[i] || []).push(p);
    });
    var html = "", i = 0;
    while (i < n) {
      var c = cover[i];
      var key = c ? c.map(function (p) { return p.id; }).join(" ") : "";
      var j = i + 1;
      while (j < n) {
        var cj = cover[j];
        var kj = cj ? cj.map(function (p) { return p.id; }).join(" ") : "";
        if (kj !== key) break;
        j++;
      }
      var chunk = esc(text.slice(i, j));
      if (c) {
        var un = c.some(function (p) { return p.label === "Unclear"; });
        var title = c.map(function (p) { return p.label + " · " + (CAT[p.cat] || p.cat); }).join("; ");
        html += '<mark class="mark ' + (un ? "mark-un" : "mark-ok") + '" data-ids="' + key + '" title="' + esc(title) + '">' + chunk + "</mark>";
      } else html += chunk;
      i = j;
    }
    $("original").innerHTML = html;
  }

  function chipFor(label) {
    var cls = label === "Confirmed" ? "chip-ok" : label === "Unclear" ? "chip-un" : "chip-mi";
    return '<span class="chip ' + cls + '">' + label + "</span>";
  }

  function renderPoints() {
    var html = "";
    state.points.slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (p) {
      var cls = p.label === "Confirmed" ? "point-ok" : "point-un";
      html += '<div class="point ' + cls + (p.user ? " is-user" : "") + '" data-id="' + p.id + '">' +
        '<div class="point-head">' + chipFor(p.label) + '<span class="chip chip-cat">' + esc(CAT[p.cat] || p.cat) + "</span>" +
        (p.user ? '<span class="tag-user">added by you</span>' : p.edited ? '<span class="tag-user">changed by you</span>' : "") + "</div>" +
        '<blockquote class="quote">"' + esc(p.quote) + '"</blockquote>' +
        '<p class="reason">' + esc(p.reason || "") + "</p>" +
        '<div class="point-actions">' +
          (p.label === "Confirmed"
            ? '<button class="btn btn-xs btn-soft" type="button" data-act="unclear">Mark unclear</button>'
            : '<button class="btn btn-xs btn-soft" type="button" data-act="confirm">Mark confirmed</button>') +
          '<button class="btn btn-xs btn-ghost" type="button" data-act="show">Show in text</button>' +
          '<button class="btn btn-xs btn-ghost" type="button" data-act="remove">Remove</button>' +
        "</div></div>";
    });
    if (view.missing.length) {
      html += '<h3 class="panel-label group-label">Missing decisions (nothing to quote)</h3>';
      view.missing.forEach(function (m) {
        html += '<div class="point point-mi" data-id="' + m.id + '">' +
          '<div class="point-head">' + chipFor("Missing") + '<span class="point-title">' + esc(m.title) + "</span></div>" +
          '<p class="reason">' + esc(m.reason) + " It can only become Confirmed when the client's own words say it: select them in the original text to add a point.</p></div>";
      });
    }
    if (!state.points.length && !view.missing.length) html = '<p class="hint">No points found.</p>';
    $("points").innerHTML = html;
    var c = view.counts;
    $("counts").innerHTML = '<span class="chip chip-ok">' + c.Confirmed + ' Confirmed</span> <span class="chip chip-un">' + c.Unclear +
      ' Unclear</span> <span class="chip chip-mi">' + c.Missing + " Missing</span>";
  }

  function renderCoverage() {
    var html = "";
    if (state.ptype === "auto" && state.detected !== "website") {
      html += '<p class="hint">No website words were found. This version\'s rules are written for website requests, so some points may be missed.</p>';
    }
    view.decisions.forEach(function (d) {
      html += '<div class="cov-row"><span class="cov-name">' + esc(d.name) + "</span>" + chipFor(d.status) + "</div>";
    });
    if (view.unused.length) {
      html += '<p class="hint cov-unused-title">Sentences no rule used (check them yourself):</p><ul class="cov-unused">';
      view.unused.forEach(function (u) { html += "<li>\"" + esc(u.text) + "\"</li>"; });
      html += "</ul>";
    } else {
      html += '<p class="hint">Every sentence was used by at least one point.</p>';
    }
    $("coverage").innerHTML = html;
  }

  function renderReview() {
    recompute();
    renderOriginal();
    renderPoints();
    renderCoverage();
    hideAddbar();
  }

  function pointById(id) { return state.points.filter(function (p) { return p.id === id; })[0]; }

  function onPointAction(e) {
    var btn = e.target.closest("button[data-act]");
    if (!btn) return;
    var card = btn.closest(".point");
    var p = pointById(card.getAttribute("data-id"));
    if (!p) return;
    var act = btn.getAttribute("data-act");
    if (act === "show") { flash(p.id); return; }
    if (act === "remove") {
      state.points = state.points.filter(function (x) { return x.id !== p.id; });
      toast("Point removed");
    } else if (act === "unclear") {
      p.label = "Unclear"; p.edited = true; p.trigger = "user"; p.prevReason = p.prevReason || p.reason;
      p.reason = "Marked unclear by you.";
    } else if (act === "confirm") {
      // Allowed only because the point has the client's own words (verified below).
      if (!E.verifyQuote(state.analysedText, p)) { toast("This point has no valid quotation, so it cannot be confirmed."); return; }
      p.label = "Confirmed"; p.edited = true; p.trigger = null;
      p.reason = "Marked confirmed by you.";
    }
    renderReview();
    save();
  }

  function flash(id) {
    var marks = $("original").querySelectorAll("mark");
    var first = null;
    marks.forEach(function (m) {
      var on = (" " + m.getAttribute("data-ids") + " ").indexOf(" " + id + " ") !== -1;
      m.classList.toggle("is-focus", on);
      if (on && !first) first = m;
    });
    if (first) {
      first.scrollIntoView({ block: "center", behavior: "smooth" });
      setTimeout(function () { marks.forEach(function (m) { m.classList.remove("is-focus"); }); }, 1800);
    }
  }

  // ---- add a point from a selection in the original text ----
  var pendingSel = null;
  function selectionOffsets() {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    var root = $("original");
    var range = sel.getRangeAt(0);
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
    var pre = document.createRange();
    pre.selectNodeContents(root);
    pre.setEnd(range.startContainer, range.startOffset);
    var start = pre.toString().length;
    var end = start + range.toString().length;
    var t = E.tighten(state.analysedText, start, end);
    if (t.end <= t.start) return null;
    return t;
  }
  function onSelect() {
    if (state.screen !== "review") return;
    var off = selectionOffsets();
    if (!off) return;
    pendingSel = off;
    $("addbar-text").textContent = state.analysedText.slice(off.start, off.end);
    $("addbar").hidden = false;
  }
  function hideAddbar() { $("addbar").hidden = true; pendingSel = null; }
  function addPoint() {
    if (!pendingSel) return;
    var text = state.analysedText;
    var p = {
      id: "u" + (state.nextId++), cat: $("add-cat").value, label: $("add-label").value,
      start: pendingSel.start, end: pendingSel.end, quote: text.slice(pendingSel.start, pendingSel.end),
      reason: "Added by you from the client's words.", trigger: "user", user: true
    };
    if (!E.verifyQuote(text, p)) { toast("Could not add: the selection does not match the original text."); return; }
    state.points.push(p);
    var s = window.getSelection(); if (s) s.removeAllRanges();
    renderReview();
    toast("Point added");
    save();
  }

  // ---------- step 3: brief ----------
  function fieldValueHtml(f) {
    if (state.briefEdits[f.key] !== undefined) return esc(state.briefEdits[f.key]);
    if (!f.items.length) return '<span class="tbc">To be confirmed</span>';
    return f.items.map(function (i) { return "\"" + esc(i.text) + "\""; }).join("<br>");
  }

  function renderBrief() {
    recompute();
    var html = "";
    view.brief.forEach(function (f) {
      if (f.optional && !f.items.length && state.briefEdits[f.key] === undefined) return;
      var edited = state.briefEdits[f.key] !== undefined;
      html += '<section class="brief-sec"><h3 class="brief-h">' + esc(f.title) +
        (edited ? ' <span class="tag-user">edited by you</span> <button class="linkish" type="button" data-reset="' + f.key + '">Reset</button>' :
          f.items.length ? ' <span class="chip chip-ok">quoted</span>' : "") +
        '</h3><div class="brief-field" contenteditable="true" spellcheck="false" role="textbox" aria-multiline="true" aria-label="' + esc(f.title) +
        '" data-key="' + f.key + '">' + fieldValueHtml(f) + "</div></section>";
    });
    $("brief").innerHTML = html;

    var ch = "";
    view.checklist.forEach(function (i) {
      ch += '<li class="check"><label><input type="checkbox" data-id="' + i.id + '"' + (state.checks[i.id] ? " checked" : "") + "> <span>" +
        esc(i.text) + "</span></label> " + '<span class="chip chip-cat">' + esc(CAT[i.cat] || i.cat) + "</span></li>";
    });
    if (!view.checklist.length) ch += '<li class="check"><span class="tbc">No confirmed deliverables yet.</span></li>';
    if (view.waiting.length) ch += '<li class="check check-wait"><span class="tbc">Waiting for the client: ' + esc(view.waiting.join(", ")) + "</span></li>";
    $("checklist").innerHTML = ch;

    renderQuestions();
    document.querySelectorAll(".share-only").forEach(function (b) { b.hidden = !canShare(); });
  }

  function shownQuestions() {
    var max = E.rules.maxQuestions;
    return state.showAllQ ? view.questions : view.questions.slice(0, max);
  }
  function renderQuestions() {
    var max = E.rules.maxQuestions;
    var qs = shownQuestions();
    var names = { 1: "High", 2: "Medium", 3: "Low" };
    $("questions").innerHTML = qs.length ? qs.map(function (q) {
      return '<li class="q"><span class="chip chip-pri p' + q.priority + '">' + names[q.priority] + '</span><span class="q-text">' + esc(q.text) +
        '</span><span class="q-why">' + esc(q.why) + "</span></li>";
    }).join("") : '<li class="q"><span class="q-text">No questions: every decision on the checklist is confirmed.</span></li>';
    var more = view.questions.length - max;
    var btn = $("btn-more");
    if (more > 0) {
      btn.hidden = false;
      btn.textContent = state.showAllQ ? "Show only the top " + max : "Show " + more + " lower-priority question" + (more > 1 ? "s" : "");
    } else btn.hidden = true;
  }

  function briefPlainText() {
    recompute();
    return E.briefText(view.brief, state.briefEdits);
  }

  // ---------- wiring ----------
  function init() {
    load();
    // Inside the Android app there is nothing to download.
    if (window.BriefReadyAndroid) { var apk = $("apk-line"); if (apk) apk.hidden = true; }
    $("request").value = state.text || "";
    $("ptype").value = state.ptype || "auto";
    updateCount();

    $("request").addEventListener("input", function () { state.text = this.value; updateCount(); showError(""); save(); });
    $("ptype").addEventListener("change", function () { state.ptype = this.value; save(); });
    $("btn-review").addEventListener("click", review);
    $("btn-example").addEventListener("click", function () {
      $("request").value = EXAMPLE; state.text = EXAMPLE; updateCount(); showError(""); save();
      $("request").focus();
    });
    $("btn-clear").addEventListener("click", function () {
      $("request").value = ""; state.text = ""; updateCount();
      state.analysedText = null; state.points = []; state.briefEdits = {}; state.checks = {};
      try { localStorage.removeItem(STORE); } catch (e) {}
      go("paste"); toast("Cleared from this device");
    });
    document.querySelectorAll(".step-tab").forEach(function (b) {
      b.addEventListener("click", function () { if (!b.disabled) go(b.getAttribute("data-step")); });
    });
    $("btn-back-paste").addEventListener("click", function () { go("paste"); });
    $("btn-to-brief").addEventListener("click", function () { go("brief"); });
    $("btn-back-review").addEventListener("click", function () { go("review"); });
    $("btn-new").addEventListener("click", function () {
      $("request").value = ""; state.text = ""; state.analysedText = null; state.points = [];
      state.briefEdits = {}; state.checks = {}; updateCount(); go("paste"); $("request").focus();
    });

    $("points").addEventListener("click", onPointAction);
    $("original").addEventListener("mouseup", function () { setTimeout(onSelect, 0); });
    $("original").addEventListener("touchend", function () { setTimeout(onSelect, 300); });
    document.addEventListener("selectionchange", function () {
      if (state.screen !== "review" || !$("addbar").hidden) return;
      clearTimeout(window.__brSel);
      window.__brSel = setTimeout(onSelect, 600);
    });
    $("btn-add").addEventListener("click", addPoint);
    $("btn-add-cancel").addEventListener("click", hideAddbar);

    $("brief").addEventListener("input", function (e) {
      var f = e.target.closest(".brief-field");
      if (!f) return;
      state.briefEdits[f.getAttribute("data-key")] = f.innerText.replace(/\n{3,}/g, "\n\n").trim();
      save();
    });
    $("brief").addEventListener("focusout", function (e) {
      if (e.target.closest(".brief-field")) renderBrief();
    });
    $("brief").addEventListener("click", function (e) {
      var r = e.target.closest("button[data-reset]");
      if (r) { delete state.briefEdits[r.getAttribute("data-reset")]; renderBrief(); save(); }
    });
    $("checklist").addEventListener("change", function (e) {
      if (e.target.matches("input[type=checkbox]")) { state.checks[e.target.getAttribute("data-id")] = e.target.checked; save(); }
    });
    $("btn-more").addEventListener("click", function () { state.showAllQ = !state.showAllQ; renderQuestions(); save(); });

    document.querySelectorAll("[data-copy]").forEach(function (b) {
      b.addEventListener("click", function () {
        recompute();
        var what = b.getAttribute("data-copy");
        if (what === "brief") copyText(briefPlainText(), "Brief");
        if (what === "checklist") copyText(E.checklistText(view.checklist, view.waiting, state.checks), "Checklist");
        if (what === "questions") copyText(E.questionsText(shownQuestions()), "Questions");
      });
    });
    document.querySelectorAll("[data-share]").forEach(function (b) {
      b.addEventListener("click", function () {
        recompute();
        var what = b.getAttribute("data-share");
        if (what === "brief") shareText(briefPlainText(), "Project brief");
        if (what === "questions") shareText(E.questionsText(shownQuestions()), "Questions about your project");
      });
    });

    // Android back button: step back through the screens; at step 1 the app closes.
    window.briefReadyBack = function () {
      if (state.screen === "brief") { go("review"); return true; }
      if (state.screen === "review") { go("paste"); return true; }
      return false;
    };

    go(state.analysedText !== null ? state.screen : "paste");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
