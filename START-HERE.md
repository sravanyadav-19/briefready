# Run BriefReady on your computer

Unzip, then pick ONE of these. Nothing here needs an internet connection except the first `npm ci`.

---

## 1. Fastest — no install at all

Double-click:

```
build/briefready-standalone.html
```

That is the whole app in one file (CSS and JS already inlined). Works from a USB stick, an email, or
a phone. Paste a request, press **Review request**.

---

## 2. The real site (recommended for testing)

Needs Python 3 (Windows: python.org; macOS: preinstalled; Linux: usually preinstalled).

```bash
cd briefready
python3 -m http.server 8000
# Windows, if python3 is not a command:  py -m http.server 8000
```

Open <http://localhost:8000/index.html> in Chrome, Edge, Firefox or Safari.

Why a server instead of double-clicking `index.html`: browsers block `localStorage` on `file://`
pages in some configurations, so the autosave test (reload the page, check your draft is still there)
is only meaningful over `http://localhost`. Everything else works either way.

---

## 3. Run the test suites

Needs Node.js 18+ (nodejs.org — LTS is fine).

```bash
npm ci        # installs the dev toolchain only; the app itself has no dependencies
npm test      # engine suite + real-DOM suite
npm run audit # behavioural click-through, WCAG contrast math, build staleness, project tree
npm run score # weighted scorecard (re-runs the audits to get its own numbers)
npm run verify# all three lines above
```

Expected on a healthy checkout, in this order:

```
Results: 46 passed, 0 failed            # engine suite
Results: 92 passed, 0 failed            # real-DOM suite
60 passed, 0 FAILED out of 60 executed  # behavioural click-through
45 pairs measured, 0 below AA           # WCAG contrast, derived from styles.css
ok  briefready-standalone.html matches ...
Results: 38 passed, 0 failed            # project-tree verifier
WEIGHTED PRODUCT SCORE (0-100)   87.0
```

If a count differs by a few, that is normal after you add a test — the harness numbers are the
thing being measured, not a fixed contract. A **FAIL** line is what matters.

### Optional: real-browser checks (clipboard, download, focus, painted shadows)

```bash
npx playwright install chromium-headless-shell   # one-time ~90 MB download
npm run verify:browser
```

Expect `37 passed, 0 failed`. If Chromium is not installed, this harness **skips and exits 0** — that is not a failure.

### Optional: security scans

```bash
npm run lint:security    # semgrep over app.js, index.html, styles.css  -> expect 0 findings
gitleaks detect          # over git history                             -> expect 0 leaks
```

Both tools must be installed separately (`pip install semgrep`; gitleaks from its GitHub releases).

---

## Test checklist — what to try, and what correct looks like

The whole point of this tool is that it **never claims a detail the client did not give you**. So the
cases worth testing are the ones where a naive tool would lie.

| # | Paste this | Correct behaviour |
|---|---|---|
| 1 | *(nothing at all)* → press Review request | Red instruction telling you to paste real words. **No** fake brief appears. |
| 2 | `Build a modern website quickly` | `modern` and `quickly` land in **Unclear**. Pages, deadline, budget, content owner, definition of done all **Missing**. Nothing is Confirmed except the website itself. |
| 3 | `We haven't decided a budget yet, and don't use WordPress` | Budget → **Not settled** with the cue quoted, NOT Missing (the client did mention it). WordPress → **Not settled**, never Confirmed. |
| 4 | `My last site was not good, but the budget is $2,500` | Budget stays **Confirmed** at $2,500 — the "not" from the previous clause must not leak onto it. |
| 5 | `I want a blog without a shop, or a payments page` | Blog **Confirmed**; shop and payments **Not settled**. |
| 6 | A long request naming 12 features | If the question list is truncated, the page **says so**. Silent truncation is a bug. |
| 7 | Any request → edit the request box after reviewing | **Out of date** banner appears and Copy is blocked until you re-run. |
| 8 | Any request → edit the *brief* text itself | No stale banner. Copy gives you exactly your edited text. |
| 9 | Type a request → reload the page | Your draft comes back, and the review is restored. |
| 10 | Press **Clear** | Box, brief, checklist and saved draft are all gone, and the status message says so. |
| 11 | Paste `<img src=x onerror=alert(1)> and a modern site` | Rendered as literal text. No alert, no execution. |
| 12 | `Need a website for https://a-very-long-domain.example.com/deep/path and 🚀 clinic, modern` | Doesn't crash; URL and emoji survive. |
| 13 | Press **Copy brief** | Your clipboard really contains the brief, including `- [ ]` checklist marks and priority tags. |
| 14 | Press **Download .md** | A `.md` file downloads; open it and the quotes must still be there. |
| 15 | Resize to a phone (~390 px) | No sideways scroll; status chips go 2×2; `Confirmed` never breaks mid-word. |
| 16 | Keyboard only: Tab through everything | Every control shows a visible focus ring. |
| 17 | Tick checklist items → **Copy brief** | Ticked items come back as `- [x]`. |
| 18 | Non-English request | The engine is English-pattern-based; gaps will be over-reported as Missing. Expected, not a bug. |

**The one failure that matters most:** if any row ever says **Confirmed** with a quote that is *not*
in your original text, that is a product defect, not a styling issue. Report it.

---

## Then push to git

The archive contains the repository with its history (3 commits, honest dates — none backdated into
the build window). From the unzipped folder:

```bash
git status                              # should say: nothing to commit, working tree clean
git remote add origin https://github.com/sravanyadav-19/briefready.git
git branch -M main
git push -u origin main
```

To publish the site on GitHub Pages: repo **Settings → Pages → Source: Deploy from a branch →
`main` / `root`**. Because `index.html` is at the repo root, no folder change or build command is
needed. Once it is live, `docs/main.tex`, `robots.txt` and `sitemap.xml` still reference
`https://sravanyadav-19.github.io/briefready/` — check that URL matches what Pages actually gives you.

Before you push, read `docs/ROAST.md`: it lists every flaw found in this build, which ones are fixed,
and which are still open (client-reply re-review, no screen-reader pass, and the event-name mismatch
with the already-submitted Round 1 PDF).
