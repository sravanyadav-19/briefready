# BriefReady — V.1.0

Paste one vague project request. Get back an **honest, editable brief**: what the client actually
confirmed, what is too vague to build on, what they named and refused, and what they never mentioned
— each with the original wording quoted, so nothing is silently invented.

Client-side only. No build step, **no runtime dependencies**, no network calls. The test suites need
`jsdom` (a devDependency); the optional real-browser check also needs Chromium.

## Try it

```bash
npm run serve      # http://localhost:8000/index.html
```

Or open `build/briefready-standalone.html` directly — the same app with the CSS and JS inlined, so it
renders offline, in a sandboxed preview iframe, and from an email attachment. It is generated
(`npm run build`), never edited; `qa/04-singlefile.js --check` fails if it goes stale.

## Layout

```
briefready/
├── index.html                 product entry point — at the root so GitHub Pages needs no config
├── styles.css                 claymorphism surface: shadow recipe, radii scale, status pastels
├── app.js                     rules engine + UI. BriefReadyCore is the engine, usable headless
├── robots.txt  sitemap.xml    must sit at the web root to be honoured
├── package.json  package-lock.json   no runtime deps; jsdom + playwright are devDependencies
├── README.md  CHANGELOG.md  START-HERE.md
├── assets/
│   └── og-image.png           1200×630 social preview card (built locally, no external image)
├── build/
│   └── briefready-standalone.html   generated single-file artefact
├── tests/
│   ├── test.js                engine suite (analyze/build artefacts, run headless in Node)
│   └── test-dom.js            real-DOM suite (jsdom: boots index.html, clicks controls)
├── qa/
│   ├── 01-inventory.js        every control, and whether it is wired
│   ├── 02-behaviour.js        click-through: button LABEL vs what actually happens
│   ├── 03-contrast.js         WCAG contrast derived from styles.css itself
│   ├── 04-singlefile.js       builds/verifies the single-file artefact
│   ├── 05-tree.js             this layout, asserted rather than described
│   ├── 06-browser.js          real Chromium: clipboard, download, focus, painted shadows
│   ├── score.js               weighted scorecard; re-runs the audits for its own numbers
│   └── REPORT.md              dated QA snapshot (left as written, including since-fixed findings)
└── docs/
    ├── ROAST.md               external audit + remediation log
    ├── main.tex               Round 1 plan source
    ├── lint_tex.py            static LaTeX checker
    └── BriefReady_Round1_Plan_TeamBoggalu.pdf   the submitted Round 1 document
```

## How it maps to the problem statement

| Requirement | Where it is implemented |
|---|---|
| Accept **one pasted request** as core input | `#request` textarea → `analyze()` |
| Display **original wording** alongside the review | "Original request" blockquote, verbatim |
| **Extract** deliverables, features, constraints, dates, responsibilities when stated | `FEATURE_KEYWORDS` (31 detectors) + `AREAS` (8 decision areas) |
| Label each point **Confirmed / Unclear / Not settled / Missing** | badges in the breakdown table + matching count chips |
| **Cite the relevant phrase** for cited items | `citeAround()` — every such row carries a quote from the user's own text; a row cannot be Confirmed without one |
| Flag **vague terms** ("modern", "simple", "ASAP") | `VAGUE_TERMS` (20 patterns) → Unclear |
| Identify **decisions the request does not settle** | 8 areas: pages, deadline, budget, content owner, platform, audience, definition of done, revisions |
| Generate an **editable brief + checklist** from confirmed details only | three editable fields; gaps rendered *To be confirmed* |
| **Prioritised, copyable questions** | *Blocks scope → Mentioned, not settled → Vague wording → Sign-off*, each copyable |
| Users can **edit and copy** the result | `Copy brief`, `Download .md`, `Copy all questions`, per-question `Copy` |
| **No integrations required** | zero external calls |
| **Never present assumptions as facts** | structural, not aspirational: only a matched span of the user's own text can be Confirmed, and `negContext()` demotes any match whose own clause refuses it |

## Design decisions

1. **Rules engine, not an LLM.** The product promise is "it will not invent details". A rules engine
   can only report what it found, so every Confirmed row is auditable back to a quote — and the app
   stays free, offline and private.
2. **A mention is not a decision.** `negContext()` reads the clause around each keyword hit. If the
   client refused or deferred it ("no budget yet", "don't use WordPress"), the item becomes
   **Not settled** with a question instead of a confirmed row. When ambiguous it demotes: a false
   "Confirmed" is the one error this product must not make.
3. **Four states, not three.** "We haven't decided a budget" is neither confirmed nor absent — it is
   an open decision the client already engaged with, and it belongs in its own bucket with its cue
   quoted.
4. **Nothing is reported as done unless it was observed.** Copy buttons confirm only after a resolved
   write; on failure they say so and reveal a selectable fallback.
5. **Claims are derived, never typed.** `qa/03-contrast.js` parses the CSS to build its pairs and
   `qa/score.js` runs the other harnesses to get its numbers. Hardcoded expectations in a checker
   certify yesterday's build.

## Design system (claymorphism)

Every surface is raised clay from one shadow recipe used at three sizes (`--clay-out`,
`--clay-out-sm`, `--clay-out-deep`); pressed controls invert it (`--clay-in`). Five radii scales
(`--r-sm` 12 → `--r-xl` 34 plus `--r-pill`), a 5% inline-SVG turbulence grain on the page background,
and a system rounded font stack — `Nunito`, `Segoe UI Rounded`, `ui-rounded` — with no web fonts.

Four status pastels, each paired with a dark ink (white on pastel cannot reach 4.5:1, so it is never
used). Ratios from `node qa/03-contrast.js`:

| State | Ink | Fill | Ratio |
|---|---|---|---|
| Confirmed | `#145f38` | `#d9f6e6` | 6.71 |
| Unclear | `#8a5300` | `#fdf0d5` | 5.61 |
| Not settled | `#3a3d8f` | `#dfe0fa` | 7.21 |
| Missing | `#a8283a` | `#ffe1e7` | 5.67 |

Body text is `#3a3452` on `#e7e2f4` (9.25:1). Chips are four across on desktop, 2×2 under 620px — at
four across on a phone the label broke mid-word, which a screenshot caught and no assertion had.

## Verify it

```bash
npm ci         # installs the dev toolchain (jsdom + playwright); the app itself has no deps
npm test       # engine + real-DOM suites
npm run audit  # behaviour + contrast + single-file staleness + project tree
npm run score  # weighted scorecard (re-runs the audits to obtain its own numbers)
npm run verify # all of the above
```

Optional, but it is the only check that verifies what the other suites can only simulate:

```bash
npm run verify:browser   # headless Chromium: a real clipboard write, a real download event,
                         # painted box-shadow geometry, focus ring, reload persistence, and
                         # overflow at 360/390/620/768/1024/1240px. Skips cleanly (exit 0) when
                         # Chromium is absent — a missing tool is not a project defect.
```

What a passing run prints: two `Results: N passed, 0 failed` lines, `N passed, 0 FAILED out of N`,
`N pairs measured, 0 below AA`, and `ok … matches styles.css + app.js + index.html`. Numbers are
deliberately not quoted in this README — they are the first thing to go stale in a document.

## Security scanning

`npm run lint:security` → semgrep (`p/security-audit`, `p/owasp-top-ten`, `p/secrets`) over the
shipped product — `app.js`, `index.html`, `styles.css` → **0 findings**.
`gitleaks detect` over the git history → **0 leaks**.

A repo-wide semgrep run reports exactly two hits, both inside `qa/`: `02-behaviour.js` and
`04-singlefile.js` concatenate *this repo's own tracked `app.js`* into an HTML fixture, read from a
literal path with no user, network or filesystem input. `unknown-value-with-script-tag` cannot be
silenced with `nosemgrep` in semgrep 1.190 — I tried both trailing and preceding-line directives and
neither suppressed it — so the scan is scoped to the product and the exclusion is stated here rather
than buried in a config file.

## Known limitations

- **Paraphrase is missed.** "make it work on phones" is not tagged responsive; the detectors look for
  vocabulary, not meaning.
- **One request per review.** Re-reviewing a client's reply is not built — it is the obvious next
  feature and it is not here yet.
- **Negation reads cues, not intent.** Segment-scoped, so "the old site was not good, budget is
  $2,500" correctly keeps the budget; a negation spanning several segments can still be missed. A
  reference to an *existing* thing ("the old site was not good") also still counts as a requested
  deliverable.
- **No real screen-reader pass.** That means "0 detected AA failures", not AA conformant. Automated
  checks cannot evaluate how a announcements and reading order actually feel.
- **Rendering is partial.** The page has been rasterised in headless Chromium at 360/390/768/1240px
  with 0 console errors, but that sandbox has no rounded system font, so captures show DejaVu Sans.
  Tablet/zoom-reflow layouts were not rendered.
- **Storage is per browser.** `localStorage` only: no accounts, no sync, no server anywhere.
- Thin coverage of domain-specific deliverables (legal, embedded, data pipelines).

## Roadmap

1. Re-review: diff a client's reply against the open questions and move items out of Missing.
2. Optional LLM pass **constrained to spans it found**, to catch paraphrase without losing citations.
3. Conversation/thread input with per-message attribution.
4. Export to PDF / `.docx`; shareable read-only brief link.
5. Team templates (agency vs solo freelancer question sets).
6. Screen-reader and zoom/reflow pass with a real user.

## Submission

Team **Boggalu** — Kata Sravan Yadav (VIT-AP University), for **BuildWithBold India 2026**.
Repo: `github.com/sravanyadav-19/briefready`.

The event name appears as *BuildWithBold India 2026* here and in `docs/main.tex`; the already-submitted
Round 1 PDF was rendered from an earlier source and names the event differently. Round 1 is frozen, so
that mismatch is disclosed rather than quietly patched — see `docs/ROAST.md`.
