/*
 * BriefReady test harness.  Run:  node tests/run_tests.js
 *
 * 1. Labelled test set (tests/cases.json): for every expected point, is there a
 *    point with the same label whose quotation contains the expected words?
 *    Expected Missing decisions are checked too. Reports recall per label.
 * 2. Invariants, checked on every case and on random noise:
 *    - every quotation equals the original text at its stated position
 *    - no brief field is filled from an Unclear or Missing point
 *    - every Missing decision shows "To be confirmed" in the brief
 *    - at most 7 questions are shown by default (the app shows rules.maxQuestions)
 *    - a point with a wrong quotation is rejected by compose()
 */
"use strict";
var path = require("path");
var fs = require("fs");
var E = require(path.join(__dirname, "..", "docs", "engine.js"));
var cases = JSON.parse(fs.readFileSync(path.join(__dirname, "cases.json"), "utf8"));

var verbose = process.argv.indexOf("-v") !== -1;
var tally = { Confirmed: [0, 0], Unclear: [0, 0], Missing: [0, 0] };
var catTally = [0, 0];
var invariantFailures = [];
var misses = [];

function checkInvariants(name, text, a, c) {
  a.points.forEach(function (p) {
    if (text.slice(p.start, p.end) !== p.quote) invariantFailures.push(name + ": quotation does not match position for " + p.id);
  });
  var confirmedQuotes = {};
  c.points.forEach(function (p) { if (p.label === "Confirmed") confirmedQuotes[p.quote] = true; });
  c.brief.forEach(function (f) {
    f.items.forEach(function (it) {
      if (!confirmedQuotes[it.text]) invariantFailures.push(name + ": brief field " + f.key + " uses a non-Confirmed point");
    });
  });
  var fieldFor = { purpose: "project", pages: "pages", features: "features", deadline: "deadline", done: "done",
    content: "content", budget: "budget", hosting: "hosting", style: "style", revisions: "revisions" };
  c.missing.forEach(function (m) {
    var f = c.brief.filter(function (b) { return b.key === fieldFor[m.decision]; })[0];
    if (f && f.items.length) invariantFailures.push(name + ": Missing decision " + m.decision + " has a filled brief field");
  });
  if (Math.min(c.questions.length, E.rules.maxQuestions) > 7) invariantFailures.push(name + ": more than 7 questions shown");
  // A forged point must be rejected.
  var forged = { id: "x", cat: "budget", label: "Confirmed", start: 0, end: Math.min(5, text.length), quote: "1 billion" };
  var c2 = E.compose(text, a.points.concat([forged]));
  if (c2.points.some(function (p) { return p.id === "x"; })) invariantFailures.push(name + ": forged quotation was accepted");
}

cases.forEach(function (tc) {
  var a = E.analyse(tc.text);
  var c = E.compose(tc.text, a.points);
  checkInvariants(tc.name, tc.text, a, c);

  tc.expect.forEach(function (ex) {
    var label = ex[0], cat = ex[1], words = ex[2].toLowerCase();
    tally[label][1]++;
    var hit = c.points.filter(function (p) { return p.label === label && p.quote.toLowerCase().indexOf(words) !== -1; })[0];
    if (hit) {
      tally[label][0]++;
      catTally[1]++;
      if (hit.cat === cat) catTally[0]++;
      else if (verbose) misses.push(tc.name + ": category " + hit.cat + " (expected " + cat + ") for \"" + ex[2] + "\"");
    } else {
      var other = c.points.filter(function (p) { return p.quote.toLowerCase().indexOf(words) !== -1; })[0];
      misses.push(tc.name + ": expected " + label + " \"" + ex[2] + "\"" + (other ? " but got " + other.label + " \"" + other.quote + "\"" : " but found nothing"));
    }
  });
  var gotMissing = c.missing.map(function (m) { return m.decision; });
  tc.missing.forEach(function (k) {
    tally.Missing[1]++;
    if (gotMissing.indexOf(k) !== -1) tally.Missing[0]++;
    else misses.push(tc.name + ": expected Missing " + k + " (not reported)");
  });
  gotMissing.forEach(function (k) {
    if (tc.missing.indexOf(k) === -1 && verbose) misses.push(tc.name + ": extra Missing " + k);
  });
});

// Random noise: the invariants must hold for any input.
var alphabet = "abc defg hij klm nop. qrs, tuv! wxyz? 0123 456789 rp $ maybe asap modern\n😊 é ü - * etc";
var seed = 42;
function rnd(n) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; }
for (var r = 0; r < 300; r++) {
  var len = 1 + rnd(400), s = "";
  for (var k = 0; k < len; k++) s += alphabet[rnd(alphabet.length)];
  try {
    var a = E.analyse(s);
    checkInvariants("noise " + r, s, a, E.compose(s, a.points));
  } catch (err) {
    invariantFailures.push("noise " + r + ": crashed: " + err.message);
  }
}

function pct(t) { return t[1] ? Math.round(100 * t[0] / t[1]) + "%" : "-"; }
console.log("BriefReady tests: " + cases.length + " labelled requests, 300 random inputs");
console.log("Found Confirmed: " + tally.Confirmed[0] + "/" + tally.Confirmed[1] + " (" + pct(tally.Confirmed) + ")");
console.log("Found Unclear:   " + tally.Unclear[0] + "/" + tally.Unclear[1] + " (" + pct(tally.Unclear) + ")");
console.log("Found Missing:   " + tally.Missing[0] + "/" + tally.Missing[1] + " (" + pct(tally.Missing) + ")");
console.log("Right category (of points found): " + catTally[0] + "/" + catTally[1] + " (" + pct(catTally) + ")");
console.log("Invariant failures: " + invariantFailures.length);
invariantFailures.slice(0, 20).forEach(function (f) { console.log("  ! " + f); });
if (misses.length) {
  console.log("Not found as expected (" + misses.length + "):");
  misses.forEach(function (m) { console.log("  - " + m); });
}
process.exitCode = invariantFailures.length ? 1 : 0;
