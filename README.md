# BriefReady

**Turn a vague project request into a clear brief, without guessing.**

Team **ASCEND** (solo: Hizkia Kenji Ng) · TryHackingMe Hackathon 2026 · Round 2: The Build

- **Live web app:** https://ngkenji0812-commits.github.io/briefready/
- **Android app:** [BriefReady.apk](docs/BriefReady.apk) (45 KB; Android 7.0 or newer; works offline)

Paste one client message, such as *"Hi! I need a modern website for my bakery, Roti Hangat, ASAP…"*, and BriefReady shows:

1. **Review:** every point in the request labelled **Confirmed**, **Unclear** or **Missing**.
   - Confirmed and Unclear points quote the client's exact words, highlighted in the original text.
   - Each Unclear point says why it is unclear, for example *"ASAP" is a vague deadline, and it differs from "live by 20 January"*.
   - Missing points name a decision that every website project needs but the request never mentions.
2. **Brief:** an editable draft brief and a deliverables checklist built **only from Confirmed points**. Everything else reads *To be confirmed*.
3. **Questions:** a prioritised list of questions for the client, at most 7 shown, ready to copy. In the Android app they can also be shared to WhatsApp or other apps.

The user always has the final say. You can change any label, remove a point, select the client's words to add a point the rules missed, and edit any brief field.

## The rule that matters most: no quote, no Confirmed

BriefReady never invents a requirement. Every Confirmed or Unclear point stores the client's exact words and their position in the original text. Before anything is shown, the engine checks that `text.slice(start, end) === quote`, and any point that fails is dropped. A Missing point has nothing to quote, so it can never become Confirmed. The only way to confirm it is to select the client's own words.

## How it works

```
Paste ─► Segment ─► Detect ─► Label ─► Verify quotations ─► Compose ─► Review / Brief / Questions
```

| Step | What happens |
|---|---|
| **Segment** | Splits the text into sentences and clauses by punctuation, line breaks, list markers and joining words ("and", "but"). Every clause keeps its start and end position. The original string is never changed. Abbreviations such as "Rp." do not end a sentence. |
| **Detect** | Category rules put each clause into a category: deliverable, pages, feature, deadline, budget, responsibility, domain/hosting, changes after launch, definition of done, look and feel, or constraint. The quotation is trimmed to the useful words, for example *"It should show our menu"* becomes *"show our menu"*. |
| **Label** | A point is **Unclear** if it contains a hedge word ("maybe", "around"), a vague term ("modern", "ASAP", "cheap"), a relative date ("next month"), an open list ("etc"), a feature with no method ("a way for people to order") or a question, or if it conflicts with another point (two dates or two budgets). Otherwise it is **Confirmed**. Each of the 10 website decisions with no point becomes **Missing**. |
| **Verify** | Every quotation is checked against the original at its stored position. Failures are dropped. |
| **Compose** | Builds the brief (Confirmed only), checklist, coverage panel and questions. Questions come from fixed templates, ranked High (scope, deadline, definition of done), Medium (content, budget, hosting) or Low (style, optional extras, changes after launch). |

Rules are data, not code. All word lists, patterns, the website checklist and the question templates are in [`docs/rules.js`](docs/rules.js), and the engine is [`docs/engine.js`](docs/engine.js).

### Files

```
docs/            the web app (served by GitHub Pages)
  index.html     three screens: Paste, Review, Brief
  styles.css     layout and look (desktop and phone)
  rules.js       rule data: categories, vague terms, hedges, checklist, question templates
  engine.js      Segment → Detect → Label → Verify → Compose
  app.js         user interface, editing, copy/share, draft saved in localStorage
android/         Android wrapper (WebView) and a build script that needs no Gradle
tests/           22 labelled requests + test harness
tools/serve.js   tiny local web server for trying it on a computer
```

## Testing

Run `node tests/run_tests.js` (add `-v` for details).

**Labelled test set:** 22 requests in [`tests/cases.json`](tests/cases.json), each with the expected points and missing decisions. They include clear requests, vague ones, conflicting dates and budgets, lists, emoji, all-lowercase chat style, WhatsApp-style line breaks, "Rp." amounts and very short requests.

Result on 11 December 2026:

| Check | Result |
|---|---|
| Expected Confirmed points found | 49 / 49 |
| Expected Unclear points found | 32 / 32 |
| Expected Missing decisions found | 119 / 119 |
| Points put in the expected category | 79 / 81 |
| Invariant failures (22 requests + 300 random inputs) | 0 |

**Invariants checked on every run:**
- every quotation equals the original text at its position
- no brief field uses an Unclear or Missing point
- every Missing decision reads *To be confirmed*
- at most 7 questions are shown
- a forged point with a wrong quotation is rejected

**Limits of these numbers:** I wrote the test requests and expected answers myself, and the rules were adjusted while this set was being written. A score on requests the rules have never seen would be lower. The set mostly checks that expected points are found. Extra points and extra Missing decisions are listed with `-v` but not scored.

**Manual testing:**
- Web app: Chrome/Edge on desktop and at a 375 px phone width. Tested paste, review, label changes, adding a point from a selection, brief editing, copy, and the draft surviving a reload.
- Android app: installed and used on a Redmi Note 12 Pro 5G.
- No testing with outside users yet.

## Privacy, safety and accessibility

- **Nothing leaves the device.** There is no server, account, analytics or network request. A Content-Security-Policy blocks all connections (`connect-src 'none'`). The Android app has **no permissions**, not even internet.
- The draft is kept only in the browser's localStorage. **Clear** deletes it.
- The Android app only shows its own pages. Copy and Share use Android's normal clipboard and share sheet.
- Labels are written as words, not only colours. Buttons are reachable by keyboard and have visible focus. Phone layouts have 44 px tap targets.

## Run it yourself

- **Web:** open `docs/index.html`, or run `node tools/serve.js` and go to http://localhost:8765.
- **Tests:** `node tests/run_tests.js`
- **Android APK:** `powershell -ExecutionPolicy Bypass -File android\build_apk.ps1`
  - Needs a JDK plus Android build-tools 35.0.0 and platform android-35.
  - On the first run it creates a signing key, which is not in this repo.

## Changes from the Round 1 plan

- **The engine runs in JavaScript in the browser, not PHP on a server.** This lets the same engine run offline inside the Android app, and means the client's text never leaves the device. The design is the one in the proposal: the same pipeline and the same "no quote, no Confirmed" rule. Only where it runs changed.
- **The test harness is written in Node.js instead of Python,** so it can load the same engine file the app uses.
- **Rules are a JavaScript file (`rules.js`) instead of JSON files,** because the Android app loads pages from local files, where reading separate JSON files is blocked.
- **An Android app was added.** It was not in the original plan.

## Known limitations

- The rules are written for **English website requests**. Other project types and Indonesian-language requests will miss points. A warning is shown when no website words are found.
- It is rule-based, so unusual wording can be missed or put in the wrong category. The **coverage panel** lists sentences that no rule used, so you can check them, and you can add points by hand.
- The client reply round, more project types and export are planned improvements, not built yet.

## Libraries, tools and AI disclosure

- **Libraries:** none. Plain HTML, CSS and JavaScript, and plain Android Java (WebView). No frameworks or third-party packages.
- **Tools:**
  - Node.js for tests
  - Android SDK build-tools 35 (aapt2, d8, zipalign, apksigner), the Android 35 platform and the JDK for the APK
  - Microsoft Edge (headless) for checks
- **AI assistance:** most of the code was written with AI help, and this is disclosed in full.
  - **Claude** (Anthropic) wrote the analysis engine (`engine.js`), the rules (`rules.js`), the interface logic (`app.js`), the page structure (`index.html`), the Android wrapper and build script, the tests and this README. It worked from the Round 1 proposal.
  - **Codex** (OpenAI) designed the stylesheet (`styles.css`).
  - The app itself uses **no AI**: all analysis is fixed rules that anyone can read in `rules.js`.

## Team and contributions

**ASCEND** is a solo team: **Hizkia Kenji Ng** (declared role: Backend).

- Chose the problem statement and approved the plan in the Round 1 proposal (problem, users, features and the "no quote, no Confirmed" rule).
- Directed the build with AI tools, as disclosed above.
- Installed and tested the Android app on a real phone.
- Owns all submission decisions.

## Planned improvements (Round 3)

1. **Client reply round:** paste the client's answer. Answered questions become Confirmed with quotes from the reply, and the brief shows what changed.
2. **More project types:** rule sets beyond websites.
3. **Export and saved drafts:** export the brief and keep several drafts.
