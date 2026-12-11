/*
 * BriefReady analysis engine.
 *
 * Pipeline: Segment -> Detect -> Label -> Verify quotations -> Compose.
 *
 * The one rule that matters most: NO QUOTE, NO CONFIRMED.
 * Every Confirmed or Unclear point carries the client's exact words and their
 * position (start, end) in the original text. verifyQuote() checks that
 * text.slice(start, end) === quote; a point that fails is dropped, never shown.
 * The original text is never modified. Positions are JavaScript string indices
 * (UTF-16), the same ones the browser uses, so emoji cannot shift them.
 */
(function (root) {
  "use strict";

  var RULES = root.BRIEF_RULES || (typeof require === "function" ? require("./rules.js") : null);
  if (!RULES) throw new Error("BriefReady: rules.js must load before engine.js");

  // ---------- helpers ----------
  var reCache = {};
  function re(src, flags) {
    var k = (flags || "i") + "|" + src;
    if (!reCache[k]) reCache[k] = new RegExp(src, flags || "i");
    return reCache[k];
  }
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function overlaps(a, b) { return a.start < b.end && b.start < a.end; }
  function inside(inner, outer) { return inner.start >= outer.start && inner.end <= outer.end; }

  function verifyQuote(text, p) {
    return typeof p.quote === "string" && p.quote.length > 0 &&
      p.start >= 0 && p.end <= text.length && p.start < p.end &&
      text.slice(p.start, p.end) === p.quote;
  }

  // Shrink [start,end) so it has no spaces at either side.
  function tighten(text, start, end) {
    while (start < end && /[\s]/.test(text[start])) start++;
    while (end > start && /[\s]/.test(text[end - 1])) end--;
    return { start: start, end: end };
  }

  // ---------- 1. Segment ----------
  // Returns clauses with their positions in the original text.
  function segment(text) {
    var sentences = [];
    var start = 0;
    var abbr = RULES.abbreviations;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      var cut = false, skip = 0;
      if (ch === "\n") {
        cut = true;
      } else if (ch === ";" ) {
        cut = true;
      } else if (/[.!?]/.test(ch)) {
        var j = i;
        while (j + 1 < text.length && /[.!?]/.test(text[j + 1])) j++;
        var next = text[j + 1];
        if (next === undefined || /\s/.test(next) || /["')\]]/.test(next)) {
          // Do not cut after abbreviations such as "Rp." or "e.g."
          var before = text.slice(start, i).match(/([A-Za-z.]+)$/);
          var word = before ? before[1].toLowerCase().replace(/\.$/, "") : "";
          if (ch === "." && j === i && abbr.indexOf(word) !== -1 && next !== undefined && /\s/.test(next) && /[a-z0-9]/.test(text[j + 2] || "")) {
            cut = false;
          } else {
            cut = true; skip = j - i;
          }
        }
      }
      if (cut) {
        sentences.push({ start: start, end: i + skip + 1 });
        i += skip;
        start = i + 1;
      }
    }
    if (start < text.length) sentences.push({ start: start, end: text.length });

    // Split sentences into clauses at ", and", " but ", ", plus" and at " and "
    // when the next words start a new clause.
    var clauses = [];
    var starters = RULES.clauseStarters;
    sentences.forEach(function (s) {
      var str = text.slice(s.start, s.end);
      var cuts = [];
      var rx = /(,\s*(and|but|plus|also)\s+|\s+but\s+|\s+and\s+(?=(\S+)))/gi, m;
      while ((m = rx.exec(str)) !== null) {
        if (/^\s+and\s+$/i.test(m[0])) {
          var nextWord = (str.slice(m.index + m[0].length).match(/^([a-z']+)/i) || [])[1];
          if (!nextWord || starters.indexOf(nextWord.toLowerCase()) === -1) continue;
        }
        cuts.push({ at: m.index, len: m[0].length });
      }
      var pos = 0;
      cuts.forEach(function (c) {
        clauses.push({ start: s.start + pos, end: s.start + c.at });
        pos = c.at + c.len;
      });
      clauses.push({ start: s.start + pos, end: s.end });
    });

    // "a website for my band with a contact form": the part after "with" is a
    // feature or pages statement of its own, so it becomes its own clause.
    var split = [];
    var featureRx = RULES.categories.filter(function (c) { return c.key === "feature" || c.key === "pages"; });
    clauses.forEach(function (c) {
      var str = text.slice(c.start, c.end);
      var m = str.match(/^(.*?\b(website|web site|site|webpage|web page|landing page|online store|online shop|web ?app|company profile)\b[^,.;!?\n]*?)\s+(with|including)\s+(?=\S)/i);
      if (m) {
        var right = str.slice(m[0].length);
        var isFeature = featureRx.some(function (cat) { return cat.patterns.some(function (p) { return re(p).test(right); }); });
        if (isFeature) {
          split.push({ start: c.start, end: c.start + m[1].length });
          split.push({ start: c.start + m[0].length, end: c.end });
          return;
        }
      }
      split.push(c);
    });
    clauses = split;

    // Remove list markers ("- ", "* ", "1. ") and spaces; drop empty clauses.
    var out = [];
    clauses.forEach(function (c) {
      var t = tighten(text, c.start, c.end);
      var str = text.slice(t.start, t.end);
      var lm = str.match(/^([-*•·>]+|\d{1,2}[.)])\s+/);
      if (lm) t.start += lm[0].length;
      if (t.end > t.start && /[A-Za-z0-9]/.test(text.slice(t.start, t.end))) {
        out.push({ start: t.start, end: t.end, text: text.slice(t.start, t.end) });
      }
    });
    return out;
  }

  // ---------- quotation trimming ----------
  function trimQuote(text, seg, cat) {
    var s = seg.start, e = seg.end;
    var changed = true, guard = 0;
    while (changed && guard++ < 12) {
      changed = false;
      var str = text.slice(s, e);
      for (var k = 0; k < RULES.leadTrim.length; k++) {
        var m = str.match(re(RULES.leadTrim[k]));
        if (m && m[0].length > 0 && m[0].length < str.length) {
          s += m[0].length; changed = true; break;
        }
      }
      // Leading style/quality adjectives ("a clean, modern website") are reported
      // as their own Unclear points, so they are not part of this quotation.
      if (!changed && (cat === "deliverable" || cat === "feature")) {
        var adj = leadingVagueAdjective(text.slice(s, e));
        if (adj > 0) { s += adj; changed = true; }
      }
    }
    // Trailing vague time words (", ASAP") become their own Deadline point.
    var tail = text.slice(s, e);
    if (cat !== "deadline") {
      var tm = tail.match(/[\s,]+(asap|a\.s\.a\.p|as soon as possible|soon|urgently|right away|immediately)[\s!.,]*$/i);
      if (tm && tm.index > 0) { e = s + tm.index; tail = text.slice(s, e); }
    }
    var tt = tail.match(re(RULES.tailTrim));
    if (tt && tt.index > 0) e = s + tt.index;
    var t = tighten(text, s, e);
    if (t.end <= t.start) return { start: seg.start, end: seg.end };
    return t;
  }

  var styleWords = null;
  function leadingVagueAdjective(str) {
    if (!styleWords) {
      styleWords = [];
      RULES.vagueTerms.forEach(function (g) {
        if (g.kind === "style" || g.kind === "quality") styleWords = styleWords.concat(g.terms);
      });
      styleWords.sort(function (a, b) { return b.length - a.length; });
    }
    var rx = re("^((a|an|the)\\s+)?(" + styleWords.map(escapeRe).join("|") + ")(\\s*,\\s*|\\s+and\\s+|\\s+)(?=\\S)");
    var m = str.match(rx);
    return m ? m[0].length : 0;
  }

  // ---------- 2. Detect ----------
  function categorise(clauseText) {
    var cats = RULES.categories;
    for (var i = 0; i < cats.length; i++) {
      for (var j = 0; j < cats[i].patterns.length; j++) {
        if (re(cats[i].patterns[j]).test(clauseText)) return cats[i].key;
      }
    }
    return null;
  }

  // All matches of a pattern inside [start,end), as absolute positions.
  function findAll(text, start, end, src) {
    var out = [], str = text.slice(start, end), rx = re(src, "gi"), m;
    while ((m = rx.exec(str)) !== null) {
      if (m[0].length === 0) { rx.lastIndex++; continue; }
      out.push({ start: start + m.index, end: start + m.index + m[0].length, text: m[0] });
    }
    return out;
  }

  var vagueIndex = null;
  function vagueTermList() {
    if (vagueIndex) return vagueIndex;
    vagueIndex = [];
    RULES.vagueTerms.forEach(function (g) {
      g.terms.forEach(function (t) { vagueIndex.push({ term: t, kind: g.kind, reason: g.reason }); });
    });
    vagueIndex.sort(function (a, b) { return b.term.length - a.term.length; });
    return vagueIndex;
  }

  // Vague terms inside [start,end), longest first, never overlapping hedges given.
  function findVague(text, start, end, taken) {
    var found = [];
    vagueTermList().forEach(function (v) {
      var src = "(^|[^a-z0-9-])(" + escapeRe(v.term) + ")(?![a-z0-9-])";
      var str = text.slice(start, end), rx = re(src, "gi"), m;
      while ((m = rx.exec(str)) !== null) {
        var s = start + m.index + m[1].length, e = s + m[2].length;
        var span = { start: s, end: e };
        var clash = found.concat(taken).some(function (f) { return overlaps(f, span); });
        if (!clash) found.push({ start: s, end: e, text: text.slice(s, e), kind: v.kind, reason: v.reason });
        if (rx.lastIndex === m.index) rx.lastIndex++;
      }
    });
    return found.sort(function (a, b) { return a.start - b.start; });
  }

  function fill(tpl, vars) {
    return tpl.replace(/\{(\w+)\}/g, function (_, k) { return vars[k] !== undefined ? vars[k] : ""; });
  }

  // ---------- 3. Label ----------
  function analyse(text, opts) {
    opts = opts || {};
    text = String(text || "");
    var segments = segment(text);
    var points = [];
    var nextId = opts.firstId || 1;
    function add(p) { p.id = "p" + (nextId++); points.push(p); return p; }

    segments.forEach(function (seg) {
      if (re(RULES.smallTalk).test(seg.text)) return;
      var cat = categorise(seg.text);
      var span = cat ? trimQuote(text, seg, cat) : null;
      var clausePoint = null;
      var hedgeSpans = [];

      if (cat) {
        clausePoint = { cat: cat, label: "Confirmed", start: span.start, end: span.end,
          quote: text.slice(span.start, span.end), reason: "", trigger: null, segStart: seg.start, segEnd: seg.end };

        // Unclear triggers, in order of importance.
        var qstr = clausePoint.quote;
        if (/\?\s*$/.test(seg.text)) {
          clausePoint.label = "Unclear"; clausePoint.trigger = "question";
          clausePoint.reason = "The client asked this as a question, so it is not decided.";
        }
        RULES.hedges.forEach(function (h) {
          findAll(text, span.start, span.end, h.pattern).forEach(function (f) { hedgeSpans.push(f); });
          if (clausePoint.label === "Confirmed") {
            var m = qstr.match(re(h.pattern));
            if (m) {
              var word = m[0].replace(/\s*(rp\.?|idr|\$|€|£|₹)?\s*\d.*$/i, "").trim() || m[0].trim();
              clausePoint.label = "Unclear";
              clausePoint.trigger = h.approx ? "approx" : "hedge";
              clausePoint.optional = !!h.optional;
              clausePoint.term = word;
              clausePoint.reason = fill(h.reason, { t: word });
            }
          }
        });
        if (clausePoint.label === "Confirmed" && cat === "deadline" && re(RULES.relativeDate).test(qstr) && !re(RULES.explicitDate).test(qstr)) {
          var rm = qstr.match(re(RULES.relativeDate));
          clausePoint.label = "Unclear"; clausePoint.trigger = "relative"; clausePoint.term = rm[0];
          clausePoint.reason = "\"" + rm[0] + "\" is a relative date: the exact day depends on when it was written.";
        }
        if (clausePoint.label === "Confirmed" && cat === "feature") {
          RULES.vagueMethod.some(function (v) {
            if (re(v.pattern).test(qstr)) {
              clausePoint.label = "Unclear"; clausePoint.trigger = "method"; clausePoint.reason = v.reason;
              return true;
            }
            return false;
          });
        }
        if (cat === "deadline" && re(RULES.explicitDate).test(qstr)) clausePoint.explicitDate = qstr.match(re(RULES.explicitDate))[0];
        if (cat === "budget") {
          var amt = qstr.match(/(\d[\d.,]*)\s*(k|jt|juta|million|thousand|rb|ribu)?/i);
          if (amt) clausePoint.amount = normaliseAmount(amt[1], amt[2]);
        }
      }

      // Vague terms anywhere in the clause.
      var vague = findVague(text, seg.start, seg.end, hedgeSpans);
      vague.forEach(function (v) {
        var inQuote = clausePoint && inside(v, clausePoint);
        if (v.kind === "quantity") {
          if (clausePoint && inQuote && RULES.quantityCategories.indexOf(clausePoint.cat) !== -1 && clausePoint.label === "Confirmed") {
            clausePoint.label = "Unclear"; clausePoint.trigger = "quantity"; clausePoint.term = v.text;
            clausePoint.reason = fill(v.reason, { t: v.text });
          }
          return;
        }
        var vcat = RULES.vagueKindCategory[v.kind];
        // A vague word of the clause's own kind makes the clause itself Unclear.
        if (clausePoint && inQuote && vcat === clausePoint.cat && (v.kind === "time" || v.kind === "budget")) {
          if (clausePoint.label === "Confirmed") {
            clausePoint.label = "Unclear"; clausePoint.trigger = v.kind; clausePoint.term = v.text;
            clausePoint.reason = fill(v.reason, { t: v.text });
          }
          return;
        }
        // Style and quality words in a Look-and-feel clause make that clause Unclear.
        if (clausePoint && inQuote && clausePoint.cat === "style" && (v.kind === "style" || v.kind === "quality")) {
          if (clausePoint.label === "Confirmed") {
            clausePoint.label = "Unclear"; clausePoint.trigger = v.kind; clausePoint.term = v.text;
            clausePoint.reason = fill(v.reason, { t: v.text });
          }
          return;
        }
        add({ cat: vcat, label: "Unclear", start: v.start, end: v.end, quote: v.text,
          reason: fill(v.reason, { t: v.text }), trigger: v.kind, term: v.text, standalone: true });
      });

      if (clausePoint) {
        if (clausePoint.label === "Confirmed") clausePoint.reason = confirmedReason(clausePoint);
        add(clausePoint);

        // A deliverable named inside a sentence about something else.
        if (clausePoint.cat !== "deliverable") {
          var dm = seg.text.match(re(RULES.deliverableSpan));
          if (dm) {
            var spanText = (dm[1] || "") + dm[2] + (dm[3] || "");
            var ds = seg.start + dm.index + dm[0].length - spanText.length;
            var dt = tighten(text, ds, ds + spanText.length);
            var dp = { cat: "deliverable", label: "Confirmed", start: dt.start, end: dt.end,
              quote: text.slice(dt.start, dt.end), reason: "Stated clearly in the client's words.", trigger: null };
            if (clausePoint.trigger === "question" || clausePoint.trigger === "hedge") {
              dp.label = "Unclear"; dp.trigger = clausePoint.trigger; dp.reason = clausePoint.reason; dp.term = clausePoint.term;
            }
            var dup = points.some(function (p) { return p.cat === "deliverable" && overlaps(p, dp); });
            if (!dup && dp.end > dp.start) add(dp);
          }
        }
      }
    });

    resolveConflicts(points);

    // ---------- 4. Verify quotations ----------
    var verified = points.filter(function (p) { return verifyQuote(text, p); });
    verified.sort(function (a, b) { return a.start - b.start || b.end - a.end; });

    var detected = re(RULES.websiteWords).test(text) ? "website" : "unknown";
    return { text: text, points: verified, nextId: nextId, detectedType: detected, rejected: points.length - verified.length };
  }

  function confirmedReason(p) {
    switch (p.cat) {
      case "deadline": return p.explicitDate ? "An exact date is given." : "Stated clearly.";
      case "budget": return "An exact amount is given.";
      case "responsibility": return "The client says who does this.";
      default: return "Stated clearly in the client's words.";
    }
  }

  function normaliseAmount(num, unit) {
    var n = parseFloat(String(num).replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));
    if (isNaN(n)) return null;
    var u = (unit || "").toLowerCase();
    if (u === "k" || u === "thousand" || u === "rb" || u === "ribu") n *= 1e3;
    if (u === "jt" || u === "juta" || u === "million") n *= 1e6;
    return n;
  }

  // Deadline and budget points that disagree with each other.
  function resolveConflicts(points) {
    var dl = points.filter(function (p) { return p.cat === "deadline"; });
    var explicit = dl.filter(function (p) { return p.explicitDate; });
    var vagueDl = dl.filter(function (p) { return !p.explicitDate && p.label === "Unclear"; });
    if (explicit.length >= 1) {
      vagueDl.forEach(function (v) {
        v.conflictWith = explicit[0].id;
        v.reason += " It also differs from \"" + explicit[0].quote + "\".";
      });
    }
    var dates = {};
    explicit.forEach(function (p) { dates[p.explicitDate.toLowerCase().replace(/\s+/g, " ")] = true; });
    if (Object.keys(dates).length >= 2) {
      explicit.forEach(function (p, i) {
        var other = explicit[i === 0 ? 1 : 0];
        p.label = "Unclear"; p.trigger = "dateConflict"; p.conflictWith = other.id;
        p.reason = "Two different dates are given: \"" + p.quote + "\" and \"" + other.quote + "\".";
      });
    }
    var bud = points.filter(function (p) { return p.cat === "budget" && p.amount; });
    var amounts = {};
    bud.forEach(function (p) { amounts[p.amount] = true; });
    if (Object.keys(amounts).length >= 2) {
      bud.forEach(function (p, i) {
        var other = bud[i === 0 ? 1 : 0];
        p.label = "Unclear"; p.trigger = "budgetConflict"; p.conflictWith = other.id;
        p.reason = "Two different amounts are given: \"" + p.quote + "\" and \"" + other.quote + "\".";
      });
    }
  }

  // ---------- 5. Compose ----------
  // Builds decisions, Missing points, brief, checklist, questions and coverage
  // from the current (possibly user-edited) points. Pure: same input, same output.
  function compose(text, pointsIn) {
    var points = pointsIn.filter(function (p) { return verifyQuote(text, p); });
    var byId = {};
    points.forEach(function (p) { byId[p.id] = p; });

    var decisions = RULES.decisions.map(function (d) {
      var mine = points.filter(function (p) { return pointMeetsDecision(p, d); });
      var conf = mine.filter(function (p) { return p.label === "Confirmed"; });
      var status = conf.length ? "Confirmed" : (mine.length ? "Unclear" : "Missing");
      return { key: d.key, name: d.name, priority: d.priority, status: status,
        pointIds: mine.map(function (p) { return p.id; }), question: d.question };
    });

    var missing = decisions.filter(function (d) { return d.status === "Missing"; }).map(function (d) {
      return { id: "m-" + d.key, decision: d.key, cat: d.key, label: "Missing", title: d.name,
        reason: "The request does not say anything about this.", priority: d.priority };
    });

    // Brief: Confirmed points only. Everything else is "To be confirmed".
    function quotes(filter) {
      return points.filter(function (p) { return p.label === "Confirmed" && filter(p); })
        .map(function (p) { return { text: p.quote, id: p.id, user: !!p.user }; });
    }
    function dec(key) { return RULES.decisions.filter(function (d) { return d.key === key; })[0]; }
    var brief = [
      { key: "project", title: "Project", items: quotes(function (p) { return p.cat === "deliverable"; }) },
      { key: "pages", title: "Pages", items: quotes(function (p) { return p.cat === "pages"; }) },
      { key: "features", title: "Features", items: quotes(function (p) { return p.cat === "feature"; }) },
      { key: "provides", title: "Client provides", items: quotes(function (p) { return p.cat === "responsibility"; }) },
      { key: "content", title: "Page text", items: quotes(function (p) { return pointMeetsDecision(p, dec("content")); }) },
      { key: "deadline", title: "Deadline", items: quotes(function (p) { return p.cat === "deadline"; }) },
      { key: "budget", title: "Budget", items: quotes(function (p) { return p.cat === "budget"; }) },
      { key: "done", title: "Done when", items: quotes(function (p) { return p.cat === "done"; }) },
      { key: "hosting", title: "Domain and hosting", items: quotes(function (p) { return p.cat === "hosting"; }) },
      { key: "style", title: "Look and feel", items: quotes(function (p) { return p.cat === "style"; }) },
      { key: "revisions", title: "Changes after launch", items: quotes(function (p) { return p.cat === "revisions"; }) },
      { key: "other", title: "Other requirements", items: quotes(function (p) { return p.cat === "constraint" || p.cat === "other"; }), optional: true }
    ];

    // Checklist: Confirmed deliverables, pages, features, provided content and deadline.
    var checklist = points.filter(function (p) {
      return p.label === "Confirmed" && ["deliverable", "pages", "feature", "responsibility", "deadline", "constraint", "other"].indexOf(p.cat) !== -1;
    }).map(function (p) { return { id: p.id, text: p.quote, cat: p.cat, user: !!p.user }; });
    var waiting = decisions.filter(function (d) {
      return d.status !== "Confirmed" && ["purpose", "pages", "features", "content", "deadline", "done"].indexOf(d.key) !== -1;
    }).map(function (d) { return d.name; });

    var questions = buildQuestions(points, decisions, byId);

    // Coverage: clauses no point uses (greetings and thanks are ignored).
    var all = points.concat([]);
    var unused = segment(text).filter(function (s) {
      if (re(RULES.smallTalk).test(s.text)) return false;
      return !all.some(function (p) { return overlaps(p, s) || (p.segStart !== undefined && overlaps({ start: p.segStart, end: p.segEnd }, s)); });
    });

    var counts = { Confirmed: 0, Unclear: 0, Missing: missing.length };
    points.forEach(function (p) { counts[p.label]++; });

    return { points: points, missing: missing, decisions: decisions, brief: brief, checklist: checklist,
      waiting: waiting, questions: questions, unused: unused, counts: counts };
  }

  function pointMeetsDecision(p, d) {
    if (d.cats.indexOf(p.cat) !== -1) return true;
    if (d.key === "pages" && /landing page|one[- ]page|single[- ]page/i.test(p.quote)) return true;
    if (d.match && (p.cat === "responsibility" || p.cat === "constraint" || p.cat === "other") && re(d.match).test(p.quote)) return true;
    return false;
  }

  function shortQuote(q) {
    q = q.replace(/\s+/g, " ").trim();
    if (q.length <= 70) return q;
    var cut = q.slice(0, 70);
    var sp = cut.lastIndexOf(" ");
    return (sp > 40 ? cut.slice(0, sp) : cut) + "…";
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function buildQuestions(points, decisions, byId) {
    var T = RULES.questionTemplates;
    var qs = [];
    var decOrder = {};
    RULES.decisions.forEach(function (d, i) { decOrder[d.key] = i; });
    var catToDecision = {};
    RULES.decisions.forEach(function (d) { d.cats.forEach(function (c) { catToDecision[c] = d; }); });
    var done = {};

    points.forEach(function (p) {
      if (p.label !== "Unclear" || done[p.id]) return;
      var d = catToDecision[p.cat] || RULES.decisions.filter(function (x) { return pointMeetsDecision(p, x); })[0];
      var priority = d ? d.priority : 2;
      var tier = 1; // within a priority: 0 = conflicts, 1 = other unclear, 2 = missing
      var q = shortQuote(p.quote), t = p.term || p.quote;
      var vars = { q: q, t: t, T: cap(t) };
      var other = p.conflictWith ? byId[p.conflictWith] : null;
      if (other) { vars.o = shortQuote(other.quote); vars.od = other.explicitDate || other.quote; }
      var tpl;
      switch (p.trigger) {
        case "style": tpl = T.style; break;
        case "quality": tpl = T.quality; break;
        case "time": tpl = other ? T.timeConflict : T.time; if (other) tier = 0; break;
        case "relative": tpl = other ? T.timeConflict : T.relative; if (other) tier = 0; break;
        case "dateConflict": tpl = T.dateConflict; tier = 0; break;
        case "budgetConflict": tpl = T.budgetConflict; tier = 0; break;
        case "budget": tpl = T.budget; break;
        case "quantity": tpl = T.quantity; break;
        case "approx": tpl = p.cat === "budget" ? T.approx : T.approxOther; break;
        case "hedge": tpl = T.hedge; if (p.cat === "feature" && p.optional) priority = 3; break;
        case "method":
          tpl = /\b(order|buy|purchase|pay|checkout)/i.test(p.quote) ? T.methodOrder :
                /\b(contact|reach|message|ask)/i.test(p.quote) ? T.methodContact :
                /\b(book|booking|reserve|reservation|appointment)/i.test(p.quote) ? T.methodBooking : T.method;
          break;
        case "question": tpl = T.question; break;
        default: tpl = T.user;
      }
      if (other) done[other.id] = true; // one question covers both sides of a conflict
      done[p.id] = true;
      qs.push({ text: fill(tpl, vars), why: p.reason, priority: priority, tier: tier,
        order: d ? decOrder[d.key] : 99, pos: p.start, pointIds: other ? [p.id, other.id] : [p.id], kind: "unclear" });
    });

    decisions.forEach(function (d) {
      if (d.status !== "Missing") return;
      qs.push({ text: d.question, why: "Missing: " + d.name.toLowerCase() + " is not mentioned.", priority: d.priority, tier: 2,
        order: decOrder[d.key], pos: 1e9, pointIds: ["m-" + d.key], kind: "missing" });
    });

    // Remove exact duplicates, then rank: priority, conflicts first, checklist order, position.
    var seen = {};
    qs = qs.filter(function (q) { if (seen[q.text]) return false; seen[q.text] = true; return true; });
    qs.sort(function (a, b) {
      return a.priority - b.priority || a.order - b.order || a.tier - b.tier || a.pos - b.pos;
    });
    return qs;
  }

  // ---------- plain-text exports ----------
  function briefText(brief, edits) {
    var lines = ["PROJECT BRIEF (draft)", "Only details the client stated clearly are filled in. Everything else is \"To be confirmed\".", ""];
    brief.forEach(function (f) {
      var val = edits && edits[f.key] !== undefined ? edits[f.key] :
        (f.items.length ? f.items.map(function (i) { return "\"" + i.text + "\""; }).join("; ") : "To be confirmed");
      if (f.optional && !f.items.length && !(edits && edits[f.key])) return;
      lines.push(f.title + ": " + val);
    });
    return lines.join("\n");
  }
  function checklistText(items, waiting, checks) {
    var lines = ["DELIVERABLES CHECKLIST"];
    items.forEach(function (i) { lines.push((checks && checks[i.id] ? "[x] " : "[ ] ") + i.text); });
    if (waiting.length) lines.push("", "Waiting for the client: " + waiting.join(", ") + ".");
    return lines.join("\n");
  }
  function questionsText(qs) {
    var lines = ["A few questions before I start:", ""];
    qs.forEach(function (q, i) { lines.push((i + 1) + ". " + q.text); });
    lines.push("", "Thank you!");
    return lines.join("\n");
  }

  var api = {
    version: RULES.version,
    rules: RULES,
    segment: segment,
    analyse: analyse,
    compose: compose,
    verifyQuote: verifyQuote,
    briefText: briefText,
    checklistText: checklistText,
    questionsText: questionsText,
    tighten: tighten
  };
  root.BriefEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
