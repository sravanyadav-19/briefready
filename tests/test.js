/* Headless test suite for the BriefReady engine.
 * Run: node tests/test.js (or `npm test`)
 * The DOM block in app.js is skipped in Node (typeof document === "undefined"),
 * so this exercises the real analyze() path used by the UI. */
const path = require("path");
require(path.join(__dirname, "..", "app.js"));
const { analyze, buildBriefText, buildQuestionsText, tidyCite } = globalThis.BriefReadyCore;

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("  PASS  " + name); }
  else { fail++; console.log("  FAIL  " + name + (detail ? "  -> " + detail : "")); }
}
function section(t) { console.log("\n\u001b[1m" + t + "\u001b[0m"); }

/* ---- Case 1: the canonical vague example from the problem statement ---- */
section('Case 1 — "Build a modern website quickly"');
const a1 = analyze("Build a modern website quickly");
ok("not empty", !a1.empty);
ok("flags 'modern' as unclear", a1.unclear.some(u => /modern/i.test(u.term)), JSON.stringify(a1.unclear.map(u => u.term)));
ok("flags 'quickly' as unclear", a1.unclear.some(u => /quick/i.test(u.term)));
ok("records the website as confirmed", a1.confirmed.length > 0, JSON.stringify(a1.confirmed));
ok("page count missing", a1.missing.some(m => m.key === "pages"));
ok("deadline missing (no date given)", a1.missing.some(m => m.key === "deadline"));
ok("budget missing", a1.missing.some(m => m.key === "budget"));
ok("content-owner missing", a1.missing.some(m => m.key === "content"));
ok("definition-of-done missing", a1.missing.some(m => m.key === "done"));
ok("produces questions", a1.questions.length > 3, "got " + a1.questions.length);
ok("original text preserved verbatim", a1.original === "Build a modern website quickly");

/* ---- Invariant: every Confirmed / Unclear item must carry a citation ---- */
section("Invariant — assumptions are never presented as facts");
const all = [a1, analyze("We need a WordPress site with a shop and checkout, 5 pages, by 15 August. Budget $2,500, we provide content."),
             analyze("Make it modern, simple and fast. ASAP please. Maybe a blog?")];
let uncited = [];
all.forEach((a, i) => {
  if (a.empty) return;
  a.confirmed.forEach(c => { if (!c.cite || c.cite.trim() === "") uncited.push("case" + i + ":" + c.item); });
  a.unclear.forEach(u => { if (!u.cite || u.cite.trim() === "") uncited.push("case" + i + ":" + u.term); });
});
ok("no Confirmed/Unclear row lacks a citation", uncited.length === 0, uncited.join(", "));
ok("every Missing row is stated as absent", all.every(a => a.empty || a.missing.every(m => m.ask && m.area)));

/* ---- Case 2: a complete request should leave few gaps ---- */
section("Case 2 — a reasonably complete request");
const a2 = analyze("We need a WordPress website, roughly 5 pages, with a contact form, a shop with payments and checkout, " +
  "and a blog for our customers. We will provide all content and the logo. Budget $2,500. Must go live by 15 August 2026. " +
  "Two revisions included and ongoing maintenance after launch.");
ok("platform confirmed", a2.confirmed.some(c => /Platform/i.test(c.item)), JSON.stringify(a2.confirmed.map(c => c.item)));
ok("pages confirmed", a2.confirmed.some(c => /Number of pages/i.test(c.item)));
ok("deadline confirmed", a2.confirmed.some(c => /Deadline/i.test(c.item)));
ok("budget confirmed", a2.confirmed.some(c => /Budget/i.test(c.item)));
ok("content owner confirmed", a2.confirmed.some(c => /Who supplies content/i.test(c.item)));
ok("revisions confirmed", a2.confirmed.some(c => /Revisions/i.test(c.item)));
ok("fewer missing areas than case 1", a2.missing.length < a1.missing.length, a2.missing.length + " vs " + a1.missing.length);
ok("deliverables list has entries", a2.checklist.length > 5, "got " + a2.checklist.length);

/* ---- Case 3: edge cases ---- */
section("Case 3 — edge cases");
ok("empty input returns empty flag", analyze("").empty === true);
ok("whitespace-only returns empty flag", analyze("   \n  ").empty === true);
ok("undefined input does not throw", analyze(undefined).empty === true);
const a3 = analyze("SEO + API integration, multilingual, admin panel, membership area, chatbot and analytics for an ecommerce store.");
ok("no duplicate confirmed items", new Set(a3.confirmed.map(c => c.item)).size === a3.confirmed.length,
  a3.confirmed.map(c => c.item).join(" | "));
ok("detects several features", a3.confirmed.length >= 6, "got " + a3.confirmed.length);

/* ---- Case 4b: negation SCOPE (comma-leak regression) ---- */
section("Case 4b — negation scope: a cue must not leak across a comma");
const s4 = analyze("Need a modern website, no budget decided yet, dont need a blog, asap.");
const inBucket = (a, bucket, re) => a[bucket].some(x => re.test(x.item || x.area || ""));
ok("website stays confirmed despite ', no budget ... yet' after it",
  inBucket(s4, "confirmed", /Website/), JSON.stringify(s4.notSettled.map(x => x.item)));
ok("the budget cue still lands on the budget", inBucket(s4, "notSettled", /Budget/));
ok("the blog refusal still lands on the blog", inBucket(s4, "notSettled", /Blog/));
ok("no confirmed item is also listed as not settled",
  !s4.confirmed.some(c => s4.notSettled.some(n => n.item === c.item)));

/* The example this project used to list as a KNOWN LIMITATION, now fixed:
   an unrelated "not" in the preceding comma-segment must not demote a stated budget. */
const s7 = analyze("the old site was not good, budget is $2,500");
ok("README example: budget stays confirmed despite 'not good' before it",
  inBucket(s7, "confirmed", /Budget/), JSON.stringify(s7.notSettled.map(x => x.item)));
ok("the money figure is quoted as evidence",
  (s7.confirmed.find(c => /Budget/.test(c.item)) || {}).cite !== undefined);

const s5 = analyze("I want a blog without a shop, or a payments page");
ok("coordinator inherits the cue: store not confirmed",
  !inBucket(s5, "confirmed", /E-commerce/), JSON.stringify(s5.confirmed.map(x => x.item)));
ok("coordinator inherits the cue: payments not confirmed", !inBucket(s5, "confirmed", /Payments/));
ok("both refused items surface as not settled",
  inBucket(s5, "notSettled", /E-commerce/) && inBucket(s5, "notSettled", /Payments/));

const s6 = analyze("Budget: TBD, we need a site");
ok("colon keeps the cue reachable: 'Budget: TBD' is not confirmed",
  !inBucket(s6, "confirmed", /Budget/), JSON.stringify(s6.confirmed.map(x => x.item)));
ok("'Budget: TBD' is reported as not settled", inBucket(s6, "notSettled", /Budget/));

/* ---- Case 4c: cite typography (found by rendering the page, not by reading it) ---- */
section("Case 4c — cites are never doubled or punctuation-clashed");
const cites = [];
["Need a modern website for my clinic, not too expensive, dont use WordPress. No deadline as such and we haven't decided a budget yet. Patients should see timings, images from stock, ASAP.",
 "Build a modern website quickly",
 "website with a blog, contact form, shop, payments, booking, chatbot, analytics, newsletter and search. Make it modern."]
  .forEach(t => { const a = analyze(t);
    ["confirmed", "notSettled", "unclear"].forEach(k => a[k].forEach(x => cites.push(x.cite)));
    a.questions.forEach(q => cites.push(q.text));
    cites.push(buildBriefText(a.brief), buildQuestionsText(a)); });
ok("cites were collected to test", cites.length > 20, "got " + cites.length);
ok("no doubled ellipsis", !cites.some(c => /\u2026\s*\u2026/.test(c)),
  JSON.stringify((cites.find(c => /\u2026\s*\u2026/.test(c)) || "").slice(0, 70)));
ok("no ellipsis glued to punctuation", !cites.some(c => /\u2026\s*[.,;]|[.,;]\s*\u2026/.test(c)),
  JSON.stringify((cites.find(c => /\u2026\s*[.,;]|[.,;]\s*\u2026/.test(c)) || "").slice(0, 70)));
ok("tidyCite is idempotent", cites.every(c => tidyCite(tidyCite(c)) === tidyCite(c)));

/* ---- Case 4: output artefacts ---- */
section("Case 4 — copyable artefacts");
const briefTxt = buildBriefText(a2.brief);
const qTxt = buildQuestionsText(a2);
ok("brief text has a header", briefTxt.includes("PROJECT BRIEF (DRAFT)"));
ok("brief text keeps quotes", briefTxt.includes("quoted:"));
ok("brief marks gaps as To be confirmed", !a2.missing.length || briefTxt.includes("To be confirmed"));
ok("questions are numbered", /^\n1\. /m.test(qTxt) || qTxt.includes("1. "));
ok("no 'undefined'/'NaN' leaks into artefacts", !/undefined|NaN/.test(briefTxt + qTxt));

console.log("\n\u001b[1mResults: " + pass + " passed, " + fail + " failed\u001b[0m");

/* ---- Print one full sample review for eyeballing ---- */
console.log("\n--- sample output for case 1 ---\n");
console.log(a1.brief.summary);
console.log("\nMissing:", a1.missing.map(m => m.area).join(", "));
console.log("Top questions:");
a1.questions.slice(0, 5).forEach((q, i) => console.log("  " + (i + 1) + ". [" + q.tag + "] " + q.text));
process.exit(fail ? 1 : 0);
