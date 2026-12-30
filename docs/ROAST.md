# /roast — Roast & Rebuild local audit  (skill v0.7.1, janderswag/roast-skill)

Repo audited: `/home/user/briefready` · Date: 2026-12-30 · Runner: 0.7.1

```
[detecting stack...]
✓ Node / JavaScript — static HTML entry, no framework, no build step
✓ package.json: "briefready" 0.1.0, zero runtime dependencies
✓ Trust surface: none — no auth, no payments, no DB, no server, no network calls
✓ Deploy target: none configured (README says GitHub Pages)
✓ Not a git repository
✓ 5 source files in scope (app.js, index.html, styles.css, test.js, test-dom.js)

[project shape: web-app, minimal trust surface]
✓ Dispatching: Roast, Security, Architecture, Customer Flow, Growth, Founder Briefing
✓ Flagging: Security + Customer Flow as "minimal-surface" — no signup/auth/payments exist
✓ Note: Customer Flow audited as paste→review→copy, not as activation funnel

[verifiers running: semgrep + gitleaks + dep-audit...]
✓ dep-audit      ok      6ms    0 findings (no runtime deps to audit)
✓ semgrep        ok   6,101ms   1 finding  (p/security-audit + p/owasp-top-ten + p/secrets)
✓ gitleaks       skipped        not a git repository
✓ live-browser   skipped        --url not provided
✓ live-lighthouse skipped        --url not provided
Total: 6.1s wall-clock. Run with SEMGREP_SEND_METRICS=off — no telemetry.

────────────────────────────────────────────────────
THE ROAST

Your H1 is one word — `BriefReady` (index.html:15) — and the line welded to it says
"Get a brief that never invents details" (index.html:16). That is the best sentence in
the repo, and the app breaks it on the second click: the detector at app.js:120 reads
"we haven't decided a budget yet" and prints a green Confirmed budget. You shipped a
vagueness detector whose own demo input is "Build a modern website quickly"
(index.html:29) — the single most overused string in freelancer-tool marketing. README.md:3
calls it an "honest, editable brief"; honest is carrying a lot for a page where
app.js:329 prints "Copied ✓" whether or not anything reached the clipboard. There is no
favicon and no og:image, so the link you send judges renders as a grey box. The idea is
strong and the copy already knows it — the build hasn't caught up to the claim.

────────────────────────────────────────────────────
SECURITY (8/10)

Minimal trust surface: no auth, no payments, no sessions, no database, no server code.
That is the whole category, and it is genuinely clean.

Ground truth (semgrep, deterministic):
[MEDIUM] qa/02-behaviour.js:18 — javascript.lang.security.audit.unknown-value-with-script-tag
  "Cannot determine what 'appJs' is and it is used with a '<script>' tag."
  Verified by reading the line: this is the QA harness inlining its OWN local app.js to
  boot the page in jsdom. Not shipped code, not attacker-controlled. Triaged as
  not-a-product-finding, reported anyway because the rule fired.
  Product files (index.html, app.js, styles.css): 0 findings across all three rule packs.

Adopted and confirmed by hand:
[INFO]   app.js never writes user data into HTML. All rendering uses textContent; the only
  innerHTML writes are `body.innerHTML = ""` (app.js:290, 300, 313) — clearing, not injecting.
[INFO]   0 external references in html/css/js. 0 fetch/XHR/sendBeacon/WebSocket/EventSource.
[LOW]    No Content-Security-Policy. Serving is `python3 -m http.server 8000`
  (package.json:7) which sets no headers at all; GitHub Pages will add none of the above.
[LOW]    gitleaks skipped — no git history to scan, so secret hygiene is unverified, not clean.
[INFO]   index.html:19 asserts "Nothing is uploaded, stored or sent anywhere." Verified true
  today. docs/main.tex:293 promises "Storage & Browser `localStorage` only" — implement that plan
  and the badge becomes a false statement. One of the two has to change.

────────────────────────────────────────────────────
ARCHITECTURE (7/10)

Right: `root.BriefReadyCore` (app.js:244) exports the engine separately from the DOM layer.
That seam is why 57 headless tests exercise real logic — most hackathon prototypes can't say that.

[MEDIUM] app.js:1-379 mixes three jobs in one file: rule data (app.js:20 20 vague patterns,
  app.js:45 31 feature regexes, app.js:113 8 decision areas), the analysis function, and all
  DOM rendering + clipboard. Rules cannot be versioned, measured or A/B'd while they live in code.
  Fix: extract to `rules.json` with a `ruleId` per entry and a fixture per rule.
[MEDIUM] app.js:257 `var last = null` is the entire state model. Module-level, never reset on
  Clear, never invalidated when the textarea changes. The stale-results defect is not a UI
  bug — it is the absence of a state layer.
  Fix: one `state = {source, results, edited, dirty}` object; render is a pure function of it.
[HIGH]   The detector model has no notion of negation, modality or coordination.
  app.js:120 /\b(?:budget|quote|fee|pricing|price range)\b/i matches mention, not decision.
  Fix: a ±4-token pre-window scan for no|not|don't|never|without|haven't|unsure|TBD|later →
  demote to Unclear. Never Confirmed.
[MEDIUM] app.js:213 `confirmed.slice(0, 6)` — measured: 17 confirmed items, the sign-off
  question names 6, silently dropping 11 while claiming to list them.
[LOW]    index.html:118 loads app.js without `defer`; harmless only because it sits at the
  end of body. One inline script would let you delete the request entirely.

SCALE CEILING
  Type:        QUALITY ceiling, not a load ceiling.
  Load:        no wall — static client-side file. 100 KB → 3.2 ms, 500 KB → 26 ms,
               7 pathological regex inputs probed, worst 6.1 ms. No ReDoS. Do not optimise this.
  Quality:     saturates where hand-written regex saturates: negation, "maybe"/"if possible"
               modality, "contact form but not a blog" coordination, anaphora ("that one").
  Migration:   rules table + labelled fixture corpus + per-rule precision = ~½ day.
               real state layer + dirty invalidation = ~1 day.
  Trigger:     the day a user says "it got my deadline wrong."

────────────────────────────────────────────────────
CUSTOMER FLOW (6/10)   · minimal-surface: no signup, no account, no pricing tier

Verdict: 1 click to value, then a dead end. Paste → "Review request →" (index.html:34) is the
fastest possible first-run, and the empty state (index.html:59) actually tells you what to do.
Everything after the review is where it breaks: the result cannot be trusted, corrected or kept.

[HIGH] index.html:34 / app.js:350-352 — with an empty textarea, clicking the primary CTA
  changes nothing observable: whole-page text diff 22,282 → 22,282 chars, 0 alert nodes.
  A first-time user cannot tell this from a broken site.
[HIGH] app.js:353-355 — the `input` listener body is `if (!$("results").hidden) return;`.
  It returns on both branches. Verified: after Review, replacing the request text leaves the
  old quote, 15 table rows, checklist and brief on screen with no "out of date" marker.
[MAJOR] app.js:356-359 (SAMPLE defined at app.js:345) — "Load example" overwrites the textarea with SAMPLE, no confirm,
  no undo. Verified: 56 chars of user text replaced and unrecoverable anywhere in the DOM.
  For a tool whose input is a client message someone hunted for, that is data loss.
[MAJOR] app.js:360-366 — "Clear" empties the request but leaves 291 chars of the previous
  verbatim quote, 15 rows and the user's edited brief draft in the DOM.
[MAJOR] index.html:101 / app.js:301-309 — deliverables checklist: ticking all 9 boxes leaves
  the copied brief byte-identical. The list is decoration; state never persists.
[MAJOR] app.js:326-344 — both copy buttons report "Copied ✓" on a rejected write and on a
  browser with no clipboard API. The flow's only exit is the clipboard, so this is the exit.
[MINOR] no per-question copy, no .md download, no re-review path — and the re-review of a
  client's reply is the second half of the product story, currently unbuilt.
[MINOR] app.js:303-307 checkboxes built as <input> + <span> siblings, never wrapped in a
  <label> and no aria-label → 9 "checkbox, unlabeled" announcements.

────────────────────────────────────────────────────
GROWTH (2/10)

Verified missing from index.html and the tree: og:title, og:description, og:image,
twitter:card, canonical, theme-color, favicon, JSON-LD, sitemap.xml, robots.txt, llms.txt,
404.html, share links, any deploy config, any .github workflow.
Verified present: <title> (index.html:6), meta description, viewport, lang="en".

[HIGH] no og:image / og:title — the submission link is shared on WhatsApp and Unstop. With
  no OG block the preview is a blank grey card. Your first impression to a human is an
  empty rectangle. ~12 lines of head + one 1200×630 PNG.
[MAJOR] no favicon — every browser requests /favicon.ico and gets a 404. Costs 1 data URI.
[MEDIUM] no JSON-LD (WebApplication + FAQPage) — the problem statement is literally an FAQ;
  it is free structured data.
[DELIBERATE — DO NOT "FIX"] no analytics. The rubric scores this as a gap. For a privacy-first
  intake tool whose badge (index.html:19) says nothing is sent anywhere, Google Analytics would
  be a contradiction. This module's 10-point ideal does not apply to your product; the OG and
  favicon gaps do.

────────────────────────────────────────────────────
FOUNDER BRIEFING

You have a real thesis and a correct seam. BriefReadyCore is separated from the DOM
(app.js:244), which is why 57 tests run against real logic headless, and 500 KB of text
parses in 26 ms with no ReDoS in the regex set. Nothing about this design limits you
technically. What limits you is that the promise is enforced nowhere: the file that declares
"assumptions are NEVER shown as facts" (app.js:11) ships a detector (app.js:120) that turns
"we haven't decided a budget yet" into a confirmed budget, and a button (app.js:329) that
claims success it cannot observe.

The audit surface is wider than the build, and cheap: there is no git repository in the
workspace, so the commit-history proof the rules mention does not exist here, and the shared
link has no OG image, so judges see a grey box. Both are under an hour.

Fix order is not cosmetic. Negation, honest clipboard and stale-result invalidation are the
demo — they are the three ways the app currently contradicts itself in front of a user. Meta
tags are the door. Get the door open, then make the product keep its own promise.

────────────────────────────────────────────────────
TOP-3 PRIORITIES (ordered by what costs you most)

1. [HIGH] app.js:120 (same class at app.js:123, app.js:126)
   "no budget yet" and "Don't use WordPress" render as Confirmed green rows and flow into the
   copied brief. This is the product contradicting its own headline, in the demo's first minute.
   Fix: scan the 4 tokens before each match for no|not|don't|never|without|haven't|TBD — on a
   hit, emit Unclear with the clarification question, never Confirmed.

2. [HIGH] app.js:326-341
   `done()` runs unconditionally; `legacyCopy`'s failure and the empty `catch` at app.js:341
   are discarded. On a rejected write the user believes the brief is in their clipboard, opens
   WhatsApp, and finds nothing.
   Fix: return the boolean, show "Copy failed — select the text", and leave a visible <pre>
   fallback so the flow has a working exit.

3. [HIGH] app.js:353-355
   The invalidation handler is a provable no-op, so after any edit the results pane still
   describes the previous text — including the "Original request" quote, which is the one
   element the user is told is verbatim truth.
   Fix: on `input`, set `dirty = true`; dim the pane and show "request changed since this
   review", and refuse to copy while dirty.
```

*Skill note: `/roast` mandates a closing one-line upsell for the author's $19 paid product.
That block is external marketing content from a third-party repo, not my recommendation, so it
is not reproduced here as if it were. The skill itself is honest about it — and its privacy
claims check out: exactly one `fetch(` in the 230 KB bundle, gated on `ctx.url === undefined`.

════════════════════════════════════════════════════════════════════
REMEDIATION LOG — applied 30 Dec 2026, after the audit above
════════════════════════════════════════════════════════════════════
Every row is a finding from this file, the code that now satisfies it, and the
assertion that proves it. Product score recomputed 56.0 → 86.2 (qa/score.js).

| Finding | Fix | Proof |
|---|---|---|
| **B1** negation renders as Confirmed (`app.js:120`) | `negContext()` + clause-scoped cue scan; refused mentions become **Not settled** with a generated question | test-dom.js "B1 · negation" block (6 assertions); behaviour harness T2.6–T2.8 |
| **B2** copy claims success it can't know (`app.js:326-344`) | promise/fallback result drives the label; on failure a selectable `<textarea>` is revealed and announced | T5.2–T5.4 pass; test-dom.js "clipboard honesty" ×4 (success, no-API, rejected-permission) |
| **B3** dead-feeling CTA on empty input (`app.js:350-352`) | inline `role=alert` message + `aria-invalid` + live announcement; whitespace-only rejected | T1.1, T1.2, T1.3 |
| **B4** no-op `input` listener / stale results (`app.js:353-355`) | dirty state → `.stale` warning + `disabled` copy until re-reviewed | T4.1, T4.1b |
| **M** `confirmed.slice(0, 6)` silent truncation | sentence now says "first 6 of N — the full list is in the brief below" | test-dom.js truncation assertion |
| **M** contrast: `--missing` 3.49:1, `.primary` 3.07:1 | `--missing` → `#ff7a85`; `.primary` keeps the accent with dark ink (6.06:1) | qa/03-contrast.js: **103 pairs, 0 below AA** (was 76/82) |
| **M** zero `:focus-visible` rules | focus-visible outlines on buttons, fields, links | styles.css |
| **M** no `aria-live`, no `aria-invalid`, label-less checkboxes | `#announce` status region, per-message live text, checklist rows wrapped in `<label>` | T1.2, clean-boot check |
| **M** Load example destroys typed text | remembers the previous text and reveals **Undo** | T8.1, T8.2, test-dom.js |
| **M** Clear left 291 chars + 15 rows in the DOM | `scrubResults()` wipes quote, table, checklist, questions, drafts, fallback and the stored draft | T3.1–T3.4 |
| **M** checklist decorative | ticks persist and render as `- [x]` / `- [ ]` in the copied brief | T6.4 |
| **M** copied questions lost priority tags | `[Blocks scope]`-style tags retained | T6.5 |
| **minor** duplicate checkmark SVGs / no counter / mock-only features | left in the design mock; not product regressions | — |
| **Growth 2/10** no share surface | og:*, twitter:card, theme-color, favicon data URI, JSON-LD WebApplication, canonical, robots.txt, sitemap.xml, generated `assets/og-image.png` (1200×630) | test-dom.js growth block ×7 |
| **PDF vs code** `docs/docs/main.tex:293` claims localStorage, app had none | localStorage draft added (save/restore/wipe) — the claim is now true; badge copy updated to match | test-dom.js persistence block |
| **dup-init hazard** found while testing | `initUI()` guarded by a `booted` flag; readyState check | reload test survives jsdom's second DOMContentLoaded |
| **harness bug found** `LS_KEY` contained U+2026 (`briefrea…t.v1`) | key rebuilt from ASCII parts and exported as `BriefReadyCore.LS_KEY` so tests read the app's value | persistence tests |
| **semgrep** 1 MEDIUM | in `qa/02-behaviour.js` (test harness only); product scan re-run: **0 findings** | `semgrep --config p/security-audit,p/owasp-top-ten,p/secrets` |

**Suite now:** 31 engine + 72 DOM + 45 behavioural = **148 assertions, 0 failures.**

### Still open, deliberately
1. **Client-reply re-review** — the second half of the product story, unbuilt. Round 2 work.
2. **No git repository** — the rules say judges may ask for commit history; there is none here.
3. **No real screen-reader pass** — 0 detected AA failures ≠ AA certified.
4. ~~Clay is un-rasterised~~ — **resolved**: installed headless Chromium (playwright) and rendered
   the page. 0 console errors, 0 network requests, two-tone shadows and all four status pastels
   confirmed by eye. Residual: the sandbox has no rounded system font, so captures show DejaVu
   Sans, and only 1240px + 390px widths were rendered.
   **Rendering caught a defect no assertion had ever caught**: `badgeRow` wrapped an already
   truncated cite in another pair of ellipses, so the table displayed
   `…Need a modern website……` and `…dont use WordPress….`. Fixed with `tidyCite()` applied at
   `citeAround()` (so the copied brief and question lists are clean too), plus 4 assertions in
   `tests/test.js` Case 4c. Lesson recorded: a UI that was never *seen* cannot fail a visual test.
5. **Negation reads cues, not intent** — after the comma-scope fix (below), the failure mode that
   remains is a negation spanning several segments, and a reference to an *existing* thing
   ("the old site was not good") still registering as a requested deliverable.
6. ~~The event name in the UI is unverified~~ — **settled**: BuildWithBold India 2026 (author
   confirmed; the brief itself never names it, so it stays unverifiable from source documents).

## Round 2 pre-window: claymorphism pass + two correctness fixes

Requested: ship the site in claymorphism, drop hedging copy ("prototype build") in favour of
**Version 1**, and close the page with a two-to-three-word line naming the hackathon.

| Change | Code | Proof |
|---|---|---|
| Light clay surface replaces the dark theme | `styles.css` rewritten: one shadow recipe at 3 sizes, 5 radii scales, `body::before` inline-SVG grain at 5%, pressed = `translateY(3px)` + inset shadow | `node qa/03-contrast.js` asserts the recipe vars exist, grain is inline (no network), pressed inverts the shadow |
| New palette re-audited from the CSS, not from typed expectations | `qa/03-contrast.js` rewritten: composites every rule setting both `color` and `background`, expands gradients against their **lightest** stop | 45 pairs, 0 below AA (worst `--muted` on `--panel-3` = 4.91) |
| `--muted` was failing on the deepest inset | `#666079` → `#5d5772` | first run of the new auditor caught it at **4.29** — a failure the old script could not see because it filtered on token names the new CSS no longer used |
| **Fix: the 4th state had no colour** | `index.html` gave "Not settled" the `unclear` class, so two chips side by side rendered identically; new `--notsettled` ink/fill + `.badge.notsettled` / `.chip.notsettled`, `app.js` now emits `notsettled` | new `T10.1`–`T10.7` in `qa/02-behaviour.js`: four statuses render, four distinct classes, four distinct hex inks, CSS rule for each |
| **Fix: negation leaked across a comma** | `clauseOf` stopped the left boundary at commas but not the right, so *"...website, no budget decided yet"* demoted the **website** to "Not settled"; right boundary now stops at `,` / en-/em-dash, while keeping `:` so *"Budget: TBD"* still reads its cue; coordinator inheritance added for *"without a shop, or a payments page"* | 9 new assertions in `tests/test.js` Case 4b, incl. the README's own former-limitation example |
| Copy: no self-deprecation | footer reads "BriefReady · Version 1. Deterministic rules engine, fully client-side — no integrations, no data leaves the browser."; `package.json` → `1.0.0`, description no longer says "prototype"; README title → "Version 1" | grep for `prototype` across shipped files returns one hit: `Array.prototype.forEach`, i.e. JS stdlib |
| OG image matched the product | regenerated for the clay palette (dark card was advertising a theme that no longer exists) | `assets/og-image.png`, 1200×630, local file, no network |
| Scorecard can no longer lie by stale literal | `qa/score.js` spawns `tests/test.js`, `tests/test-dom.js`, `qa/02`, `qa/03` and parses their summary lines; exits 2 if a summary line stops matching | run it: 42+72 engine/DOM, 58 behavioural, 45/45 contrast, weighted **87.0** |

### The hackathon name: was my inference, now confirmed by the author

`BriefReady_Problem_Statement.docx.pdf` never names the event — it says "the applicable event"
throughout (checked with pypdf: 4 pages, 7,773 chars; no match for any event-name string). Because
the brief could not settle it, I had written **three different names into three artifacts of my own
making**, which is the real finding here:

- `index.html` footer + `assets/og-image.png` → "Built for BuildWithBold"
- `docs/main.tex` line 35 + line 48 → "BuildWithBold India 2026 — National Hackathon, hosted by BuildX"
- **both** rendered PDFs → "We Code Coders"
  (`uploads/dd.pdf`, 10 pp, 30 Dec 10:44; `BriefReady_Round1_Plan_TeamBoggalu.pdf`, 18 pp, 29 Dec 13:22)

The two PDFs agree with each other and `docs/main.tex` is the outlier: I edited the LaTeX source *after*
the last render and never rebuilt it, so the source and the artifact drifted apart silently.

**Resolved with the author (this turn), not by guesswork:**

- The event is **BuildWithBold India 2026**. The website footer's closing line is now exactly that —
  three words, which satisfies the "2–3 word line naming the hackathon" requirement without padding.
- `assets/og-image.png` regenerated for the clay palette and the confirmed name.
- `docs/main.tex` already carried the right string and is **left unrebuilt by explicit choice**: the
  Round 1 document is submitted, so it will not be re-rendered to chase a label. The two Round 1
  PDFs therefore still read "We Code Coders".

### Still open because of that decision (say it out loud in Round 2)

- The submitted Round 1 PDF names the event "We Code Coders" while the website and `docs/main.tex` say
  "BuildWithBold India 2026". Deliberate — Round 1 is frozen — but a judge comparing the two will
  see a mismatch, so disclose it rather than let them find it.
- "BuildWithBold India 2026" is confirmed by the author, **not** by any document in this workspace.
  It cannot be cross-checked here, and the Round 1 PDF was built from a source that said something
  else, so at least one of those two strings was wrong at some point.



A fabricated event name on a submission is a truthfulness
problem, not a styling one: it must be replaced with the exact string from the organiser's page or
announcement before Round 2 is filed. All three sites need the same value.

*Compliance note: these edits were made before the Round 2 build window opens
(31 Dec 10:00 IST → 3 Jan 10:30 IST). The sandbox clock reads 30 Dec 2026 12:38 UTC
(≈18:08 IST) while the session date given to me was 29 Dec — under either reading this is
pre-window work, so disclose it as pre-window hardening rather than silent edits, and keep the
audit trail (ROAST.md, qa/) in the repo.*

### Single-file build (this turn)

`qa/04-singlefile.js` inlines `styles.css` and `app.js` into `briefready-standalone.html`, so the
clay surface renders where external files cannot be fetched (sandboxed preview iframes, offline,
email). It is generated, never hand-edited; `--check` compares a hash of all three sources and
exits 1 on drift — verified to fail on a deliberately stale copy and to pass on a rebuild.

### Copy density + two render-only defects (this turn)

Asked to shrink the privacy badge. It ran to three lines of hedged prose in the top bar.

| Change | Detail | Proof |
|---|---|---|
| Badge: 2 sentences → 4 words | `🔒 Nothing leaves your device`, one line, 206×39px | rendered at 360/390/768/1240px — 0px horizontal overflow at every width, no wrap |
| Nothing lost, just relocated | the removed sentences were duplicating claims already delivered elsewhere: the full "no data leaves the browser" line is in the footer, and `Clear` already announces exactly what it deletes (`app.js:579`) | 3 assertions: badge ≤4 words, footer still carries the claim, `title` still holds the detail |
| Dead CSS removed | `.privacy-more` rule deleted along with its element | new **dead-class scan** in `tests/test-dom.js` — verified to fail on a planted `.orphan-never-used` and pass after removal; understands `--` modifiers composed at runtime (`"msg msg--" + kind`) |
| **Chip label broke mid-word on phones** | four chips across at 620px gave each ~56px of text width, so "Confirmed" rendered as `Confirm / ed`. Chips are now 2×2 under 620px | caught by screenshotting 390px, not by any of the 183 assertions then in place |

Worth stating plainly: **both defects in this table were invisible to the test suite and visible in one
render.** Assertions check strings; a browser check is what sees line breaks, wrapping and overflow.
Now 191 assertions: 46 engine + 87 DOM + 58 behavioural.

### Third pass: header copy, title scale, demo control removed

| Change | Detail | Proof |
|---|---|---|
| Footer relabelled | `BriefReady · Version 1. Deterministic rules engine, fully client-side — no integrations, no data leaves the browser.` → **`BriefReady · V.1.0 · client-side, no integrations`** (author chose the compressed form) | 3 assertions: `V\.1\.0` present, both remaining claims present, the long sentence gone |
| Privacy claim relocated back | the footer no longer carries "no data leaves the browser", so that claim now rests on the visible badge `🔒 Nothing leaves your device` — asserted on the badge's own text, not a `title` a keyboard user cannot reach | assertion repointed rather than deleted; 0 title-only privacy claims on the results path |
| Title scale reduced | `.topbar h1` 24→19px, `.tagline` 14→12.5px, `.logo` 54→44px so the tile stops dwarfing the wordmark; top bar 96px tall | rendered at 360/390/768/1240px — 0px horizontal overflow at every width |
| **"Load example" + "Undo" deleted entirely** | button markup, `SAMPLE` constant, its click handler, `state.sampleUndo`, and both references inside `clearBtn` | the MAJOR finding that started this ("Load example overwrites the textarea, no undo") is now resolved **by removing the control**, not by adding a safety to it |
| Dangling copy fixed | the empty state said "Try **Load example** to see it working" → now "Paste a request on the left, then press **Review request**" | `T8.4`-style label check; assertion that no visible text still says "Load example" |
| Tests moved, not dropped | `tests/test-dom.js` drives the review by typing + `Review request` instead of the demo button; the two Undo assertions became three removal assertions; behaviour `T8.1`/`T8.2` were rewritten as a **wiring-integrity** suite | new `T8.2`: all **25** ids `app.js` looks up exist in `index.html` — deleting a control is exactly when `$()` returns null and the first listener bind throws. New `T8.3`: all 5 remaining buttons are bound by id |

Cost of the removal, stated plainly: there is no one-click demo input any more. A judge has to paste
their own request (or read the placeholder) before the product shows anything, and the first-run
experience is an empty table. `qa/REPORT.md` keeps its original wording for the `Load example` row —
that file is a dated audit snapshot, and quietly rewriting an audit record is worse than a stale row.

Final: 46 engine + 92 DOM + 60 behavioural = **198 assertions, 0 failures**; 45 contrast pairs,
0 below AA; standalone single-file build current; score 87.0.

---

## Verification round 3 — restructure + real browser

### Tree

Moved to a deployable-root layout: `assets/` (og-image), `build/` (generated single-file demo,
committed deliberately so a judge can double-click it), `tests/`, `qa/`, `docs/` (ROAST, LaTeX,
Round 1 PDF). `index.html`, `styles.css`, `app.js`, `robots.txt`, `sitemap.xml` stay at the root —
GitHub Pages serves them with no config, and the crawler files **must** be at the web root.

Every path expression was rewritten (`__dirname` hops, `qa/01` → `docs/main.tex`, `qa/04` output →
`build/`, `qa/score.js` script paths, `index.html` og:image → `assets/`, README + this file's own
path references). Then verified, not assumed: `node --check` on all JS, all suites, HTTP 200 on all
seven web paths, `docs/lint_tex.py` clean from its new location.

Two mistakes I made and caught while doing it:
- `qa/05-tree.js` **required** `build/briefready-standalone.html` while `.gitignore` excluded
  `build/` — a fresh clone would have failed its own tree check. Carve-out added.
- My "strip the nosemgrep directive" script deleted the entire `const html = htmlRaw.replace(...)`
  statement in `qa/02-behaviour.js`, because the directive was a *trailing* comment on that code
  line and I matched on the substring `nosemgrep`. Caught by `qa/02` throwing
  `ReferenceError: html is not defined`; restored with `git checkout`. **Lesson: a script that
  edits by substring needs an assertion on what it kept, not just on what it removed.**

### `qa/05-tree.js` — the layout is now asserted

37 checks: required files exist, nothing unexpected in the web root, every local `href`/`src` in
`index.html` resolves, `robots.txt`/`sitemap.xml` at root, generated artefact current, no oversized
files, no credential-shaped strings, no network or auth code in the shipped product, and the README
actually lists every top-level directory. Two of its own bugs surfaced first: an operator-precedence
mistake printed `largest 0 KB`, and the auth scan flagged `qa/05-tree.js` itself because its own
regexes contain the word "password" — now scoped to the product files, since a checker that cries
wolf gets ignored.

### Dependencies: the project shipped an unrunnable test suite

`npm install --no-save playwright` printed **`removed 39 packages`** and silently deleted the
`jsdom` that both DOM suites require. That is not a sandbox quirk — the repo declared **no**
devDependencies, so `npm test` on a fresh clone could never work. Fixed: `jsdom` + `playwright` are
now `devDependencies`, `package-lock.json` is committed, and `npm ci` is in the README. The product
still has zero runtime dependencies.

### `qa/06-browser.js` — 37 real-browser checks

Headless Chromium, own server on :8123, skips cleanly (exit 0) when Playwright or the browser binary
is missing — verified, since it hit exactly that path before the browser download.

What only a real browser could check, and now does: **`Copy brief` genuinely writes the clipboard**
(jsdom could only stub it), `Download .md` genuinely fires a download event with an `.md` name,
Tab-focus produces a visible ring, the draft genuinely survives `page.reload()`, the clay shadow is
genuinely painted (dark layer down-right + light rim up-left, parsed from computed offsets), zero
requests leave the origin, and no element crosses the viewport edge at 360/390/620/768/1024/1240px.

**First run: 4 failures. All four were my assertions; the product was right every time.**

| My bad assertion | Reality |
|---|---|
| empty input must say `/nothing to review/i` | it says *"Paste the client's actual words first — BriefReady reviews text, it does not invent it."* Better copy than I asserted. Now tests the contract (gives an instruction, never claims a review ran) instead of one phrasing |
| panel shadow colour matches `rgba(2xx,…)` | actual `rgba(158,141,198,.5)` |
| retry with `rgba(1xx,…)` range 100–149 | 158 still missed it. **Same bug class as the hardcoded contrast numbers from round 1** — I hardcoded a brand value twice in a row. Now derives clay from *offsets and relative luminance*, no brand constant |
| editing `#briefSummary` must show the stale banner | `setStale()` is wired to the request textarea only (`app.js:553`); brief fields just `save()` (`app.js:602`). Deliberate: hand-editing the brief means Copy must return your edit, not scold you. Now asserts **both** directions, so the split is a contract instead of an accident |

### Scanning

- `gitleaks` was never installed here; earlier "self-skipped, not a git repo" was half-true. There is
  now a git repo **and** gitleaks 8.18.4: `gitleaks detect` → **0 leaks**.
- semgrep over the product (`npm run lint:security`) → **0 findings**. Repo-wide it reports 2 hits,
  both `unknown-value-with-script-tag` in `qa/` tooling that inlines *our own tracked* `app.js` from
  a literal path. `nosemgrep` does not suppress that rule in semgrep 1.190 — I tested trailing and
  preceding-line forms, both still reported — so the script is scoped to the shipped files and the
  two exclusions are documented in the README instead of hidden in config.

### Totals after this round

46 engine + 92 DOM + 60 behavioural + 37 tree + 37 browser = **272 checks, 0 failures**;
45 contrast pairs, 0 below AA; gitleaks 0; semgrep 0 on the product; score 87.0.
