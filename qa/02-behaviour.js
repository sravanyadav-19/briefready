/* Behavioural QA: load the real index.html + app.js, click every control,
   assert that the button's LABEL matches what actually HAPPENS.
   Starts from a genuinely empty state — no sample data is pre-loaded. */
const fs = require("fs");
const { JSDOM } = require("jsdom");

const htmlRaw = fs.readFileSync(__dirname + "/../index.html", "utf8");
const appJs = fs.readFileSync(__dirname + "/../app.js", "utf8");

let clipboardMode = "none"; // 'none' | 'ok' | 'deny'
let clipboardWrites = [];
let execCommandCalls = 0;

function boot() {
  clipboardWrites = [];
  execCommandCalls = 0;
  // inline the script so DOMContentLoaded is guaranteed to run after wiring
  /* Security scanners: this concatenates THIS REPO'S OWN app.js (literal path, never user or
     network input) so jsdom boots the real page without a script fetch. */
  const html = htmlRaw.replace('<script src="app.js" defer></script>', "<script>" + appJs + "</script>");
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    url: "http://127.0.0.1:8000/index.html",
  });
  const { window } = dom;
  window.HTMLElement.prototype.scrollIntoView = function () { window.__scrolled = (window.__scrolled || 0) + 1; };
  Object.defineProperty(window.document, "execCommand", {
    value: function (c) { if (c === "copy") execCommandCalls++; throw new Error("jsdom: execCommand not implemented"); },
    configurable: true,
  });
  if (clipboardMode === "ok") {
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText: t => { clipboardWrites.push(t); return Promise.resolve(); } }, configurable: true,
    });
  } else if (clipboardMode === "deny") {
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText: t => { clipboardWrites.push("!!rejected!!"); return Promise.reject(new Error("NotAllowedError")); } },
      configurable: true,
    });
  }
  window.document.dispatchEvent(new window.Event("DOMContentLoaded", { bubbles: true }));
  return window;
}
const $ = (w, id) => w.document.getElementById(id);
const vis = (w, id) => !$(w, id).hidden;

let pass = 0, fail = 0;
const results = [];
function t(name, cond, detail) {
  (cond ? (pass++, results) : (fail++, results)).push(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "\n        -> " + detail : ""}`);
}

/* ============================ T0. FIRST LOAD ============================ */
let w = boot();
t("T0.1 starts with an EMPTY textarea (no inbuilt default data)", $(w, "request").value === "",
  `textarea value = ${JSON.stringify($(w, "request").value)}`);
t("T0.2 results hidden on first load", !vis(w, "resultsBody") && vis(w, "emptyState"));
t("T0.3 summary chips hidden on first load", !vis(w, "summaryChips"));
t("T0.4 textarea receives focus on load", w.document.activeElement === $(w, "request"),
  "activeElement=" + (w.document.activeElement || {}).id);
t("T0.5 checklist/questions empty", $(w, "checklist").children.length === 0 && $(w, "questions").children.length === 0);

/* ============================ T1. "Review request →" WITH NOTHING ============================ */
/* The label promises a review. With empty input, what does the user get? */
const beforeText = w.document.body.textContent;
$(w, "reviewBtn").click();
const afterText = w.document.body.textContent;
const newNodes = w.document.querySelectorAll("[role=alert],[role=status],.error,.msg,.toast,.hint.visible");
const changed = beforeText !== afterText;
t("T1.1 empty input gives SOME visible feedback (diff the whole page)", changed || newNodes.length > 0,
  `body text identical after click (${beforeText.length} chars -> ${afterText.length} chars), ` +
  `${newNodes.length} alert nodes -> the button is indistinguishable from a dead one`);
const a11ySignal = !!$(w, "request").getAttribute("aria-invalid") || !!$(w, "request").getAttribute("aria-describedby") ||
    !!w.document.querySelector("[role=alert],[role=status]");
t("T1.2 the failure is surfaced to assistive tech", a11ySignal,
  "no aria-invalid, no aria-describedby, no alert/status node -> a screen-reader user hears nothing at all");
// whitespace-only
$(w, "request").value = "     \n\t  ";
$(w, "reviewBtn").click();
t("T1.3 whitespace-only treated as empty (not reviewed)", !vis(w, "resultsBody"));

/* ============================ T2. VAGUE TEXT, NO DEFAULT DATA ============================ */
const VAGUE = "Hi, we need a website for my clinic. Make it simple and professional, not too expensive. " +
  "Don't use WordPress. No deadline as such and we haven't decided a budget yet. Maybe a few pages, " +
  "something clean. Patients should be able to see timings. Images can come from stock. ASAP would be great.";
w = boot();
$(w, "request").value = VAGUE;
$(w, "reviewBtn").click();
t("T2.1 Review renders results", vis(w, "results") && !vis(w, "emptyState"));
t("T2.2 original request quoted verbatim", $(w, "originalQuote").textContent.trim() === VAGUE.trim());
t("T2.3 chips unhidden", vis(w, "summaryChips"));
const cC = +$(w, "cCount").textContent, uC = +$(w, "uCount").textContent, mC = +$(w, "mCount").textContent, nC = +$(w, "nCount").textContent;
const rows = $(w, "reqBody").children.length;
t("T2.4 chip counts == rendered table rows (4 states now)", cC + uC + nC + mC === rows, `chips ${cC}+${uC}+${nC}+${mC}=${cC + uC + nC + mC} vs rows ${rows}`);
t("T2.5 scrollIntoView fired after review", w.__scrolled === 1);

/* NEGATION BLINDNESS — the headline engine defect */
const confItems = [...$(w, "reqBody").querySelectorAll("tr")].map(tr => ({
  status: tr.children[0].textContent.trim(),
  item: tr.children[1].textContent.trim(),
  cite: tr.children[2].textContent.trim(),
}));
const neg = confItems.filter(r => r.status === "Confirmed" && /don't|not |no |haven'?t|never|without/i.test(r.cite));
t("T2.6 NO Confirmed row cites a sentence that NEGATES it", neg.length === 0,
  neg.map(r => `"${r.item}" <- cited "${r.cite}"`).join(" | "));
const budgetRow = confItems.find(r => /Budget/i.test(r.item));
t("T2.7 'no budget yet' must NOT be Confirmed", !(budgetRow && budgetRow.status === "Confirmed"),
  budgetRow ? `row says "${budgetRow.status}: ${budgetRow.item}" cited "${budgetRow.cite}"` : "budget row absent");
const wpRow = confItems.find(r => /Platform|stack/i.test(r.item));
t("T2.8 \"Don't use WordPress\" must NOT confirm the stack", !(wpRow && wpRow.status === "Confirmed"),
  wpRow ? `"${wpRow.status}: ${wpRow.item}" cited "${wpRow.cite}"` : "no stack row");

/* ============================ T3. "Clear" — does it actually clear? ============================ */
w = boot();
$(w, "request").value = VAGUE; $(w, "reviewBtn").click();
$(w, "briefSummary").value = "USER TYPED THIS";
$(w, "clearBtn").click();
const staleBrief = $(w, "briefSummary").value;
const staleQuote = $(w, "originalQuote").textContent;
const staleRows = $(w, "reqBody").children.length;
t("T3.1 Clear empties the request box", $(w, "request").value === "");
t("T3.2 Clear hides results + chips", !vis(w, "resultsBody") && !vis(w, "summaryChips") && vis(w, "emptyState"));
t("T3.3 Clear wipes the drafted brief (label says Clear)", staleBrief === "",
  `briefSummary still holds ${staleBrief.length} chars of previous draft`);
t("T3.4 Clear removes the stale verbatim quote", staleQuote === "" || staleRows === 0,
  `#${staleQuote.length} chars + ${staleRows} rows remain in the DOM`);

/* ============================ T4. STALE RESULTS ON EDIT (the trust bug) ============================ */
w = boot();
$(w, "request").value = VAGUE; $(w, "reviewBtn").click();
const quoteBefore = $(w, "originalQuote").textContent;
$(w, "request").value = "Actually forget all that. I need a mobile app for dog walking, £50, next Friday.";
$(w, "request").dispatchEvent(new w.Event("input", { bubbles: true }));
const staleFlagged = vis(w, "staleFlag");
const copyBlocked = $(w, "copyBrief").disabled === true;
t("T4.1 editing the request flags the review as stale", staleFlagged && copyBlocked,
  `staleFlag visible=${staleFlagged}, copy disabled=${copyBlocked}`);
$(w, "reviewBtn").click();
t("T4.1b re-review clears the stale flag and re-enables copy", !vis(w, "staleFlag") && $(w, "copyBrief").disabled === false);
t("T4.2 the input handler is not a no-op",
  !/if \(!\$\("results"\)\.hidden\) return;/.test(appJs),
  "app.js contains an `input` listener whose body is `if (...) return;` — it does nothing either branch");

/* ============================ T5. "Copy brief" / "Copy all questions" — HONESTY ============================ */
function copyTest(mode, label) {
  clipboardMode = mode;
  const win = boot();
  $(win, "request").value = VAGUE; $(win, "reviewBtn").click();
  const btn = $(win, label === "brief" ? "copyBrief" : "copyQuestions");
  btn.click();
  return new Promise(res => setTimeout(() => res({
    text: btn.textContent, wrote: clipboardWrites.length ? clipboardWrites[0] !== "!!rejected!!" : false,
    execCalls: execCommandCalls,
  }), 50));
}
(async () => {
  const a = await copyTest("ok", "brief");
  t("T5.1 Copy brief writes the clipboard when permitted", a.wrote && a.text === "Copied ✓");
  const b = await copyTest("deny", "brief");
  t("T5.2 Copy brief does NOT claim success when the clipboard rejects it",
    !b.wrote && b.text !== "Copied ✓",
    `writeText rejected + execCommand threw, yet button now reads "${b.text}"`);
  const c = await copyTest("none", "brief");
  t("T5.3 Copy brief handles a browser with no clipboard API at all", c.text !== "Copied ✓",
    `navigator.clipboard undefined, execCommand unavailable, button still says "${c.text}"`);
  const d = await copyTest("none", "questions");
  t("T5.4 Copy all questions same honesty test", d.text !== "Copied ✓",
    `button says "${d.text}" after a guaranteed-failed copy`);

  /* ============================ T6. WHAT THE COPY ACTUALLY CONTAINS ============================ */
  clipboardMode = "ok";
  const win = boot();
  $(win, "request").value = VAGUE; $(win, "reviewBtn").click();
  const edited = "MY OWN SUMMARY — ignore the rest";
  $(win, "briefSummary").value = edited;
  clipboardWrites = [];
  $(win, "copyBrief").click();
  await new Promise(r => setTimeout(r, 40));
  t("T6.1 Copy brief respects the user's edits", clipboardWrites[0] && clipboardWrites[0].includes(edited));
  t("T6.2 copied text marks unconfirmed fields", /To be confirmed/i.test(clipboardWrites[0] || ""));
  t("T6.3 copied brief does NOT contain an invented promise", !/we will deliver|guarantee|within \d+ weeks/i.test(clipboardWrites[0] || ""),
    (clipboardWrites[0] || "").split("\n").filter(l => /we will|guarantee/i.test(l))[0] || "clean");

  // checklist interactivity: does ticking anything change any output?
  const boxes = [...win.document.querySelectorAll("#checklist input[type=checkbox]")];
  boxes.forEach(b => { b.checked = true; b.dispatchEvent(new win.Event("change", { bubbles: true })); });
  clipboardWrites = [];
  $(win, "copyBrief").click();
  await new Promise(r => setTimeout(r, 40));
  t("T6.4 ticking the deliverables checklist changes an output", clipboardWrites[0] !== undefined && boxes.length > 0 &&
    /- \[x\]/.test(clipboardWrites[0] || ""),
    `${boxes.length} checkboxes are all ticked and the copied brief is byte-identical -> the checklist is decorative`);

  clipboardWrites = [];
  $(win, "copyQuestions").click();
  await new Promise(r => setTimeout(r, 40));
  const qText = clipboardWrites[0] || "";
  t("T6.5 copied questions keep their priority labels", /Blocks scope|Vague wording|Confirm reading/i.test(qText),
    qText.split("\n")[2] || "no prioritisation survives the copy");
  t("T6.6 question count in copy == rendered count", (qText.match(/^\d+\./gm) || []).length === $(win, "questions").children.length,
    `copied ${(qText.match(/^\d+\./gm) || []).length} vs rendered ${$(win, "questions").children.length}`);

  /* ============================ T7. XSS / INJECTION ============================ */
  const win2 = boot();
  const PAYLOAD = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2<\/script>';
  $(win2, "request").value = "Need " + PAYLOAD + " and it must be modern.";
  $(win2, "reviewBtn").click();
  await new Promise(r => setTimeout(r, 60));
  t("T7.1 pasted HTML cannot execute (quote pane)", win2.__pwned === undefined, "window.__pwned=" + win2.__pwned);
  t("T7.2 pasted HTML cannot execute (table cells)", $(win2, "reqBody").querySelector("img,script") === null);
  t("T7.3 payload survives as literal text", $(win2, "originalQuote").textContent.includes("<img src=x"));
  const win3 = boot();
  $(win3, "request").value = "modern site"; $(win3, "reviewBtn").click();
  $(win3, "briefScope").value = "<b>bold</b> & \"quoted\" <img src=y onerror=alert(1)>";
  clipboardWrites = []; $(win3, "copyBrief").click(); await new Promise(r => setTimeout(r, 40));
  t("T7.4 user-entered markup in the editable brief is copied literally", /<img src=y/.test(clipboardWrites[0] || ""));

  /* ============================ T8. WIRING INTEGRITY (after removing Load example) ============================
     Deleting a control is exactly when dangling references appear: app.js looks an id up,
     gets null, and throws on the first listener bind. Assert the contract instead of hoping. */
  const win4 = boot();
  t("T8.1 the removed demo controls are gone from the DOM",
    !win4.document.getElementById("sampleBtn") && !win4.document.getElementById("undoSample"));
  const idRefs = [...new Set([...appJs.matchAll(/\$\("([A-Za-z][\w-]*)"/g)].map(m => m[1]))];
  const dangling = idRefs.filter(id => !win4.document.getElementById(id));
  t(`T8.2 all ${idRefs.length} ids app.js looks up exist in index.html`, dangling.length === 0,
    "missing: " + dangling.join(", "));
  const btns = [...win4.document.querySelectorAll("button[id]")];
  const unwired = btns.filter(b => appJs.indexOf('("' + b.id + '"') === -1);
  t(`T8.3 all ${btns.length} remaining buttons are bound by id`, unwired.length === 0,
    "unbound: " + unwired.map(b => b.id).join(", "));
  t("T8.4 no button label promises something the code never does",
    !btns.some(b => /\b(load|demo|sample)\b/i.test(b.textContent)), btns.map(b => b.textContent.trim()).join(" | "));



  /* ============================ T9. ROUGH INPUTS ============================ */
  const win5 = boot();
  $(win5, "request").value = "modern";
  $(win5, "reviewBtn").click();
  t("T9.1 a 1-word input still yields a usable review", vis(win5, "results") && $(win5, "reqBody").children.length > 0);
  const q5 = $(win5, "questions").children.length;
  $(win5, "request").value = Array(200).fill("please build a modern simple fast responsive website with some pages asap").join(" ");
  const t0 = Date.now(); $(win5, "reviewBtn").click(); const ms = Date.now() - t0;
  t("T9.2 14 KB of text analyses in <250ms", ms < 250, ms + "ms");
  const win6 = boot();
  $(win6, "request").value = "website for https://extremely-long-domain-name.example.com/very/deep/path/that/never/ends and emoji 🚀 clinic, modern";
  $(win6, "reviewBtn").click();
  t("T9.3 a bare URL does not break rendering", vis(win6, "results") && $(win6, "originalQuote").textContent.includes("https://"));
  t("T9.4 emoji survive", $(win6, "originalQuote").textContent.includes("🚀"));
  const win7 = boot();
  const dup = Array(30).fill("modern").join(" ");
  $(win7, "request").value = dup; $(win7, "reviewBtn").click();
  const unclearRows = [...$(win7, "reqBody").querySelectorAll("tr")].filter(r => r.children[0].textContent.trim() === "Unclear").length;
  t("T9.5 repeated vague word is not listed 30 times", unclearRows <= 5, "Unclear rows for 30x 'modern': " + unclearRows);
  t("T9.6 no character limit or warning shown for huge input", !/\d+\/\d+|characters/.test(win7.document.body.textContent),
    "14 KB pasted with zero indication — and no counter at all in the product");

  /* ---- T10: the four states stay visually distinct (clay redesign guard) ----
     If a CSS rewrite reuses one class for two states, the engine's whole
     four-state promise is invisible to the user. Guard it here, not in prose. */
  const CSS = fs.readFileSync(__dirname + "/../styles.css", "utf8");
  const w10 = boot();
  $(w10, "request").value = "We need a website, maybe a blog? No budget yet, dont use wordpress, asap please.";
  $(w10, "reviewBtn").click();
  const clsOf = st => [...$(w10, "reqBody").querySelectorAll(".badge")]
    .filter(b => b.textContent.trim() === st).map(b => b.className)[0] || "";
  const c4 = { Confirmed: clsOf("Confirmed"), Unclear: clsOf("Unclear"), "Not settled": clsOf("Not settled"), Missing: clsOf("Missing") };
  t("T10.1 all four statuses render", Object.values(c4).every(Boolean), JSON.stringify(c4));
  t("T10.2 'Not settled' is NOT styled as 'Unclear'", c4["Not settled"] !== c4.Unclear, c4["Not settled"] + " == " + c4.Unclear);
  t("T10.3 the four badges carry four different classes", new Set(Object.values(c4)).size === 4, JSON.stringify(c4));
  ["confirmed", "unclear", "notsettled", "missing"].forEach(k => {
    t("T10.4 .badge." + k + " and .chip." + k + " both have CSS rules",
      CSS.indexOf(".badge." + k) !== -1 && CSS.indexOf(".chip." + k) !== -1, "no rule for " + k);
    t("T10.5 --" + k + " ink and --" + k + "-soft fill exist",
      new RegExp("--" + k + ":").test(CSS) && new RegExp("--" + k + "-soft:").test(CSS), "no token for " + k);
  });
  t("T10.6 the four inks are four different colours",
    new Set(["confirmed", "unclear", "notsettled", "missing"].map(k => (CSS.match(new RegExp("--" + k + ":\\s*(#[0-9a-fA-F]{6})")) || [])[1])).size === 4);
  const nChipCls = $(w10, "nCount").parentElement.className.split(/\s+/);
  t("T10.7 the Not settled chip carries its own class",
    nChipCls.indexOf("chip") !== -1 && nChipCls.indexOf("notsettled") !== -1,
    JSON.stringify(nChipCls));

  /* ============================ REPORT ============================ */
  console.log("\n================ BEHAVIOURAL QA ================");
  results.forEach(r => console.log("  " + r));
  console.log(`\n  ${pass} passed, ${fail} FAILED out of ${pass + fail} executed assertions`);
})();
