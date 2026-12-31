# BriefReady

**Turn a vague project request into a brief you can actually send back.**

**Live demo:** https://briefready-team-boggalu.vercel.app/

---

## The problem

Freelancers and small teams win work through informal channels. A client sends a message — a WhatsApp
note, an email, a ticket — that reads like an instruction:

> Need a modern website for my clinic, not too expensive, patients should see timings, ASAP.

It feels complete. It is not. The message never says how many pages, who writes the content, what
"modern" costs to build, whether there is a real deadline, or what "done" means. Every one of those
omissions becomes a change request later, and change requests are where fixed-price projects lose money.

The cost is not the missing information itself — it is the asymmetry. The client believes they have
given a brief; the developer believes they have received one. Neither party knows which decisions are
actually settled until someone starts building against an assumption.

Standard answers fail here. A discovery questionnaire is too long to send to a warm lead, and a
summary written by hand after reading the message quietly fills gaps with the writer's own assumptions —
which is exactly the behaviour that causes the dispute.

## What BriefReady does

BriefReady reads that one message and sorts it into four states. Nothing is inferred, nothing is
smoothed over, and every claim points back to the client's own words.

| State | What it means | What the user sees |
|---|---|---|
**Confirmed** | The request actually states it | The requirement, with the exact phrase it came from |
**Unclear** | Wording too subjective to build on | The flagged word — *modern*, *simple*, *ASAP* — in its sentence |
**Not settled** | The client named the decision and then refused or deferred it | The clause plus the cue that triggered it, e.g. *"no budget yet"* |
**Missing** | Never mentioned at all | A blank with a question attached — no invented answer |

From that review it produces everything needed to reply to the client:

- **The original request, verbatim**, displayed beside the analysis so nothing can be misquoted.
- **A deliverables checklist** separating what is locked from what is still open.
- **An editable brief** — summary, scope and assumptions — that can be corrected in place before sending.
- **A prioritised question list**, ranked *Blocks scope → Mentioned, not settled → Vague wording → Confirm reading*, copyable as a whole or one question at a time.
- **One-click handoff** — copy the brief, or download it as Markdown to paste into email or a proposal.

The output is a draft, not a decision. Gaps stay visibly open as *To be confirmed*, so the document can
never be read as more agreed than the client actually agreed.

## How it works

`app.js` is a deterministic rules engine rather than a language model. It runs **31 feature detectors**,
**8 decision areas** and **20 vague-word patterns** over the pasted text — 58 regular expressions — and
can only report what it matched.

The principle that drives the design is that **a mention is not a decision**. Before a keyword hit
becomes a confirmed requirement, the engine reads the clause around it. If that clause refuses or defers
the item — *"no budget decided yet"*, *"don't use WordPress"* — the row is demoted to **Not settled** and
turns into a question instead of a fact. So *"the old site was not good, budget is $2,500"* keeps the
budget as Confirmed, because the negation belongs to a different clause, while *"we haven't decided a
budget yet"* never becomes a budget.

Two structural guarantees follow from this. A row **cannot** be marked Confirmed unless a verbatim span
of the user's own text is attached to it. And where the reading is ambiguous, the engine demotes rather
than claims — because a false *Confirmed* is the one error this product must not make.

Because it is rules-based, the same input always produces the same output, the analysis is auditable line
by line, and the tool works offline, free, and without sending a client's unfinished brief to anyone.

## How it answers the brief

| Requirement | Implementation |
|---|---|
Accept one pasted request as the core input | The `#request` textarea, feeding `analyze()` |
Show the original wording alongside the review | Verbatim "Original request" block |
Extract deliverables, features, constraints, dates and responsibilities when stated | 31 feature detectors across 8 decision areas |
Label each point by how settled it is | Four-state badges in the breakdown table, with matching count chips |
Cite the relevant phrase for cited items | `citeAround()` — every cited row carries a quote from the input |
Flag vague terms such as *modern*, *simple*, *ASAP* | 20 vague-word patterns → **Unclear** |
Identify decisions the request does not settle | Pages, deadline, budget, content owner, platform, audience, definition of done, revisions |
Generate an editable brief and checklist from confirmed details only | Three editable fields; unstated areas render as *To be confirmed* |
Produce prioritised, copyable questions | Four-tier ranking, each row copyable individually |
Allow the user to edit and copy the result | Edit in place, then Copy brief, Download .md, Copy all questions |
Require no integrations | No account, no API key, no server, no build step |
Never present assumptions as facts | Structural: only a matched span of the input can be Confirmed, and clause-level negation demotes refusals |

## Technical notes

Three static files and no dependencies: `index.html`, `styles.css`, `app.js`. No framework, no bundler,
no runtime package to install or audit. Work is preserved between visits with `localStorage` on the
visitor's own device and cleared explicitly by the **Clear** action. The page issues no network requests
of its own, so the tool is fully functional offline.

## Repository

```
briefready/
├── index.html      page structure, meta, accessibility attributes
├── styles.css      the visual system
├── app.js          the rules engine and all interaction logic
├── README.md
├── LICENSE
└── docs/
    └── BriefReady_Round1_Plan_TeamBoggalu.pdf   plan document, linked from the site footer
```

---

## Licence

Released under the **MIT Licence**. See [LICENSE](LICENSE) for the full text.

Copyright © 2026 Kata Sravan Yadav

Built by **Team Boggalu** — Kata Sravan Yadav, VIT-AP University — for **BuildWithBold India 2026**.
