# BriefReady — Front-End Teardown Report

**Target:** `index.html` + `styles.css` + `app.js` (the real product, not the design mock)
**Method:** the page is loaded in jsdom exactly as a browser loads it, every control is
clicked by script, and each assertion compares the button's **label** against what
**actually happened**. No default/sample data was used — the app was driven from a
genuinely empty textarea with hand-written vague text.
**Harness:** `qa/01-inventory.js`, `qa/02-behaviour.js`, `qa/03-contrast.js`
**Tally:** 44 behavioural assertions executed — **28 pass, 16 fail**. 82 contrast pairs
measured — **6 below WCAG AA**. Team suite `npm test`: 57/57 green, and it catches
**none** of the 16.

Test text used (deliberately evasive, the realistic case):
> "Hi, we need a website for my clinic. Make it simple and professional, not too
> expensive. Don't use WordPress. No deadline as such and we haven't decided a budget
> yet. Maybe a few pages, something clean. Patients should be able to see timings.
> Images can come from stock. ASAP would be great."

---

## BLOCKERS — defects that contradict the product's own promise

### B1. The engine labels a negation as a *Confirmed* decision
The app promises "assumptions are NEVER shown as facts" (app.js header) and the tagline
promises "a brief that never invents details."

Measured output for the text above:

| Status | Item | Cited from request |
|---|---|---|
| **Confirmed** | Budget / price range | "…and we **haven't decided a budget** yet." |
| **Confirmed** | Platform / technology stack | "…**Don't use WordPress**." |

The keyword regexes are `/\b(?:budget|quote|invoice|fee|…)/i` and
`/\b(?:wordpress|wix|…)/i` — they detect *mention*, not *decision*. Saying **"no budget"**
and **"don't use WordPress"** both produce a confident green Confirmed row, and those
strings then flow straight into the Editable Brief and the copied `.md`. A freelancer
sends that to a client and the client reads "budget confirmed". **This is the exact failure
the whole product exists to prevent, reproduced by the product itself.**
*Fix:* scan a ±4-word window before the match for `no|not|don't|dont|never|without|hasn't|
haven't|decided|unsure|TBD|later|too expensive` and demote to **Unclear** with the question
"What budget have you approved?" — never to Confirmed.

### B2. Every copy button reports success it cannot know
`copyText()` calls `done()` unconditionally. Proven three ways:
- clipboard `writeText` **rejected** (NotAllowedError, happens in Firefox + any denied
  permission) → button reads `Copied ✓`, clipboard empty
- `navigator.clipboard` **undefined** (plain `http://` on GitHub Pages — which is the
  deployment target) → `legacyCopy` → `document.execCommand` **throws**, swallowed by an
  empty catch → button still reads `Copied ✓`

Tested for both `Copy brief` and `Copy all questions` (T5.2–T5.4). The user then pastes
into WhatsApp and finds nothing.
*Fix:* thread the boolean through; on failure say "Copy failed — select the text manually",
set `aria-invalid`, keep a visible `<pre>` fallback.

### B3. `Review request →` does literally nothing on empty input
Whole-page text diff before vs after the click: **22,282 chars → 22,282 chars, identical**.
Zero alert nodes. No `aria-invalid`, no `aria-describedby`, no `role=status`. The only
action is `request.focus()`. To the user the button is indistinguishable from a broken one —
and it is the primary CTA.
*Fix:* an inline message ("Paste a project request first") + `aria-live=polite` +
`.primary:disabled` styling when the box is blank.

### B4. Stale results are silently presented as current
Review → then edit the request → the quote, 15-row table, chips, brief, checklist and
questions **all still describe the previous text**. There is no "out of date" flag. The
`input` listener that exists for exactly this purpose is a no-op:
```js
$("request").addEventListener("input", function () {
  if (!$("results").hidden) return;   // returns either way — does nothing
});
```
This is the single most reachable defect: every user hits it, and it makes the verbatim
quote pane lie.
*Fix:* on `input`, mark results stale (dim + "request has changed since this review —
click Review again") or hide them; compare on copy.

---

## MAJOR — button label vs actual behaviour

| Control | Label implies | Actually does | Verdict |
|---|---|---|---|
| `Load example` | loads a sample | replaces the textarea **and runs a review**, destroying typed text with no confirm; no undo, no draft copy anywhere | **destructive** (T8.1, T8.2) |
| `Clear` | clears | empties `#request`, hides results — but leaves **291 chars of the old quote, 15 table rows, and the edited brief draft in the DOM**, plus the stale `last` object | **half-true** (T3.3, T3.4) |
| Deliverables **checkboxes** | a working checklist | ticking all 9 leaves the copied brief **byte-identical**; state never persists, never feeds the brief | **decorative** (T6.4) |
| `Copy all questions` | copy the questions | copies them **without** their priority labels — "Blocks scope" / "Vague wording" vanish, so the client can't tell a blocker from a nitpick | **loses information** (T6.5) |
| `Copy brief` | copy what you see | correctly uses the user's edits ✓ and marks "To be confirmed" ✓ | works |
| Checkbox markup | — | built in JS as `<input>` + `<span>` siblings, never wrapped in `<label>`, no `aria-label` → announced as "checkbox, unlabeled" ×9 | a11y |

### M1. The "Confirm reading" question truncates and misinforms
For a request with **17** confirmed items, question 10 reads
*"Please confirm the items we have already locked as scope are correct: Website, Blog,
E-commerce…"* — and names **6**. `confirmed.slice(0, 6)` silently drops 11 items while the
sentence claims to list them.
*Fix:* "…are correct (first 6 of 17 shown — full list in the brief)".

### M2. Contrast — the most important colour is the one that fails
`--missing:#e74c5b` is the product's alarm colour, and it is the worst offender:

| Element | Size | Pair | Ratio | Needs |
|---|---|---|---|---|
| `.badge.missing` | 11px/700 | #e74c5b on rgba(231,76,91,.15) over panel | **3.49** | 4.5 |
| `.primary` (CTA) | 13px/600 | #fff on #6c8cff | **3.07** | 4.5 |
| `.missing` text | — | on #1f2438 / #181c2e | **4.08 / 4.49** | 4.5 |

11px bold is *not* large text, so no 3:1 exemption applies. Everything else (muted 6.50,
confirmed 8.03, unclear 8.98, body 15.50) passes.
*Fix:* raise `--missing` to ~`#ff6b78` for text and give badges a solid tinted background;
darken `--accent` or use dark ink on the primary button.

### M3. Zero custom focus styles
`:focus-visible` rules in the stylesheet: **0**. All keyboard navigation depends on the
browser default ring over a #0f1220 background, which Safari renders very faintly.

### M4. Accessibility of results is absent
`aria-live`: **0**. `role=status`: **0**. `prefers-reduced-motion`: **0**. `#results` has no
`role`/`aria-labelledby` (the input panel does). A screen-reader user gets no signal that a
review completed.

---

## MINOR — design and content

1. **The two artefacts look like different products.** The prototype is dark navy
   (`#0f1220`); the claymorphism mock you took design decisions from is light lavender.
   Round 2 will ship whichever is prettier *and* judged on usability — pick one direction now.
2. **Summary chips live in the *input* panel but describe the *results*** — the count of
   Missing items sits under "1 · Paste the request", away from the table it counts.
3. **No character counter** in the product (the mock has one); a 14 KB paste is accepted
   with no indication (T9.6).
4. **Privacy claim is a tooltip.** `title="…Nothing is uploaded, stored or sent anywhere."`
   is unreachable on touch and keyboard. Verified the *claim itself* is true: 0 external
   refs, 0 `fetch/XHR/sendBeacon/WebSocket` in app.js.
5. **That badge contradicts the submitted PDF.** `main.tex:293` states *"Storage & Browser
   `localStorage` only"*, while the badge says *"nothing is … stored"*. Both cannot be true
   once persistence ships. Also `app.js` currently has **0** `localStorage` calls, so the
   PDF describes a feature the prototype doesn't have.
6. **Single breakpoint** (`max-width: 900px`) — phone and 800px tablet get identical layout;
   no `clamp()`/`dvh` usage anywhere.
7. **Decorative emoji** (🔒 in the badge, → inside the button label) are read aloud by
   screen readers; `→` also makes the label ambiguous about whether it navigates.
8. **Question wall:** one realistic message yields **10 questions** (7 blockers). Copying all
   of them into WhatsApp is a wall of text a client won't answer; there's no per-question copy.
9. `11px` badges and `12px` labels are below comfortable minimum for a form-heavy tool.

## What the tests miss
`test.js` + `test-dom.js` = 57 assertions, all green. Grep of both files:
`negation` 0 · `stale` 0 · `aria-live` 0 · `focus` 0 · `localStorage` 0 · clipboard 1
(the one clipboard test asserts the *success* path only). They verify the engine returns
rows; they never verify the UI tells the truth about what happened.

## Punch list for Round 2 (ordered by judge-visible impact)
1. Negation guard on AREAS/FEATURE detectors (B1)
2. Honest clipboard result + fallback (B2)
3. Empty-input feedback + `aria-live` region (B3, M4)
4. Stale-results invalidation on `input` (B4)
5. Wire checklist state into the brief + persist edits (M, and finally make the PDF's
   `localStorage` claim true)
6. Contrast: `--missing` + `.primary` ≥ 4.5 (M2); add `:focus-visible` (M3)
7. `Load example` → confirm-before-overwrite; `Clear` → scrub all output nodes
8. Keep priority tags in the copied questions; add per-question copy
9. Reconcile the dark theme vs claymorphism direction **before** building more screens
