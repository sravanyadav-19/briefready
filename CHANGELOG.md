# Changelog

All dates are IST. **Pre-window notice:** everything below was built before the Round 2 build
window opened (31 Dec 10:00 → 3 Jan 10:30 IST). It is disclosed rather than hidden, per the
event rule that work completed before the window does not count toward judging. The audit trail
is in [`docs/ROAST.md`](docs/ROAST.md).

## V.1.0 — base version

### Product
- Paste one project request → editable draft brief, always with a verbatim quote for anything the
  client actually said.
- Four honest states: **Confirmed**, **Unclear**, **Not settled**, **Missing**. Nothing inferred is
  presented as agreed; `Not settled` exists for requests that name a decision and refuse it
  (“no budget yet”), which a three-state model would have to file as either confirmed or missing.
- Deliverables checklist (ticks are carried into the copied text as `- [x]`), prioritised copyable
  client questions, `Copy brief`, `Download .md`, `Copy all questions`.
- Draft autosaves to `localStorage`; `Clear` wipes the box, the brief, the checklist and the draft,
  and says so in a live region.
- Fully client-side: no integrations, no web fonts, no third-party scripts, nothing leaves the browser.

### Surface
- Claymorphism: one shadow recipe at three sizes, five radii scales, 5% inline-SVG grain, pressed
  controls invert the shadow. Light lavender palette, system rounded font stack only.
- All four status colours are dark ink on a pastel fill — measured ≥ 4.5:1; white-on-pastel cannot
  reach AA, so it is never used.
- Responsive at 1240 / 900 / 620 / 390 / 360 px; status chips go 2×2 on phones.

### Removed
- `Load example` and its `Undo`. It overwrote pasted text, so it needed a safety net; deleting it
  removed the hazard and the net with it. The empty state now tells you what to do instead.

### Verification
- `npm test` — engine + real-DOM suites.
- `npm run audit` — behavioural click-through (every button label compared with what happens),
  WCAG contrast math parsed out of `styles.css`, staleness of the generated single-file build,
  and the project-tree verifier.
- `npm run score` — weighted scorecard that re-runs the audits to obtain its own numbers.

### Known limits
- Rules-based, so paraphrase is missed (“make it work on phones” is not tagged responsive).
- One request per review; re-reviewing a client's reply is not built.
- No real screen-reader pass, so this is “0 detected AA failures”, not AA certified.
