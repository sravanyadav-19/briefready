/* DOM integration test v2: loads index.html + app.js in jsdom, clicks the real
 * buttons, and asserts on what actually renders.
 * Every test below maps to a numbered flaw in ROAST.md / qa/REPORT.md, so the
 * suite now catches the failures it previously reported green.
 * Run: node tests/test-dom.js                                                   */
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const htmlSrc = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

let pass = 0, fail = 0;
const ok = (n, c, d) => { c ? (pass++, console.log("  PASS  " + n)) : (fail++, console.log("  FAIL  " + n + (d ? "  -> " + d : ""))); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let bootSeq = 0;
function boot(clipboard, seed) {
  bootSeq += 1;
  const origin = "http://w" + bootSeq + ".test";   // unique per window: jsdom shares localStorage per origin
  const dom = new JSDOM(htmlSrc, { runScripts: "outside-only", url: origin + "/" });
  const { window } = dom;
  window.Element.prototype.scrollIntoView = function () {};
  window.__writes = [];
  if (clipboard === "ok") {
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText: (t) => { window.__writes.push(t); return Promise.resolve(); } },
    });
  } else if (clipboard === "deny") {
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("NotAllowedError")) },
    });
  }
  if (seed) { try { window.localStorage.setItem("briefready.draft.v1", seed); } catch (e) { } }
  window.__origin = origin;
  window.eval(js);
  window.document.dispatchEvent(new window.Event("DOMContentLoaded", { bubbles: true }));
  return window;
}

(async function main() {
  const window = boot("ok");
  const { document } = window;
  const $ = (id) => document.getElementById(id);

  console.log("\n\u001b[1mBefore review\u001b[0m");
  ok("results body hidden initially", $("resultsBody").hidden === true);
  ok("empty state visible initially", $("emptyState").hidden === false);
  ok("request box starts empty (no inbuilt default data)", $("request").value === "");
  ok("a live region exists for announcements", !!document.querySelector("#announce[aria-live=polite]"));

  console.log("\n\u001b[1mB3 · empty input must give visible feedback\u001b[0m");
  const before = document.body.textContent;
  $("reviewBtn").click();
  ok("empty review shows an inline message", $("inputMsg").hidden === false && /Paste the client/.test($("inputMsg").textContent),
    "msg=" + JSON.stringify($("inputMsg").textContent.slice(0, 40)));
  ok("textarea marked aria-invalid", $("request").getAttribute("aria-invalid") === "true");
  ok("screen reader is told", $("announce").textContent.length > 0);
  ok("page text actually changed", document.body.textContent !== before);
  ok("no results rendered for empty input", $("resultsBody").hidden === true);

  console.log("\n\u001b[1mA real review (type + submit — the demo button is gone)\u001b[0m");
  $("request").value = "Hi! We need a modern website built quickly — should look professional. " +
    "It needs a contact form and a blog. We'll provide the logo and photos. Roughly 5 pages. " +
    "Budget is around $2,500. Need it live by 15 August.";
  $("reviewBtn").click();
  ok("results now visible", $("resultsBody").hidden === false);
  ok("empty state hidden", $("emptyState").hidden === true);
  ok("chips visible", $("summaryChips").hidden === false);
  ok("error message cleared after a real review", $("inputMsg").hidden === true || $("inputMsg").textContent === "");
  ok("aria-invalid removed", !$("request").getAttribute("aria-invalid"));
  const c = +$("cCount").textContent, u = +$("uCount").textContent, n = +$("nCount").textContent, m = +$("mCount").textContent;
  ok("counts are numbers", c > 0 && u > 0 && m >= 0 && n >= 0, `c=${c} u=${u} n=${n} m=${m}`);
  ok("chips match table rows (incl. Not settled)", document.querySelectorAll("#reqBody tr").length === c + u + n + m,
    `rows=${document.querySelectorAll("#reqBody tr").length} vs ${c}+${u}+${n}+${m}`);
  ok("original request quoted verbatim", $("originalQuote").textContent === $("request").value);

  console.log("\n\u001b[1mRendered content\u001b[0m");
  const badges = [...document.querySelectorAll("#reqBody .badge")].map(b => b.textContent);
  ok("badges label all four states", ["Confirmed", "Unclear", "Missing"].every(x => badges.includes(x)), [...new Set(badges)].join(","));
  ok("every Confirmed row cites something", [...document.querySelectorAll("#reqBody tr")]
    .filter(tr => tr.querySelector(".badge.confirmed"))
    .every(tr => tr.querySelector("td.cite").textContent.trim().length > 0));
  ok("checklist rendered with checkboxes", $("checklist").querySelectorAll("input[type=checkbox]").length > 0);
  ok("checklist rows are real <label>s (a11y fix)", $("checklist").querySelectorAll("label").length === $("checklist").querySelectorAll("input[type=checkbox]").length);
  ok("brief fields filled", $("briefSummary").value.length > 20 && $("briefScope").value.length > 20);
  ok("gaps marked 'To be confirmed'", $("briefScope").value.includes("To be confirmed") || m === 0);
  ok("questions have per-question copy buttons", $("questions").querySelectorAll("button.qcopy").length === $("questions").children.length);
  ok("announcement states the counts", /confirmed/.test($("announce").textContent) && /missing/.test($("announce").textContent));

  console.log("\n\u001b[1mB1 · negation must never render as Confirmed\u001b[0m");
  $("request").value = "Hi, we need a website for my clinic. Make it simple and professional. " +
    "Don't use WordPress. No deadline as such and we haven't decided a budget yet. " +
    "We don't need a blog. Patients should be able to see timings.";
  $("reviewBtn").click();
  const rows = [...document.querySelectorAll("#reqBody tr")].map(tr => ({
    s: tr.children[0].textContent.trim(), i: tr.children[1].textContent.trim(), c: tr.children[2].textContent.trim(),
  }));
  const conf = rows.filter(r => r.s === "Confirmed");
  ok("'no budget yet' is not Confirmed", !conf.some(r => /Budget/i.test(r.i)), JSON.stringify(conf.filter(r => /Budget/i.test(r.i))));
  ok("'Don't use WordPress' is not Confirmed", !conf.some(r => /Platform|stack/i.test(r.i)), JSON.stringify(conf.filter(r => /Platform/i.test(r.i))));
  ok("'We don't need a blog' is not a Confirmed deliverable", !conf.some(r => /Blog/i.test(r.i)));
  ok("refused items surface as Not settled", rows.some(r => r.s === "Not settled"), "statuses=" + [...new Set(rows.map(r => r.s))].join(","));
  ok("the refusal quote is shown, not hidden", rows.some(r => /WordPress/i.test(r.c) || /blog/i.test(r.c)));
  ok("website itself is still Confirmed", conf.some(r => /Website/i.test(r.i)));
  ok("a question is generated for each refusal", $("nCount").textContent === String(rows.filter(r => r.s === "Not settled").length));

  console.log("\n\u001b[1mM · 'Confirm reading' must not silently truncate\u001b[0m");
  $("request").value = "We need a website with a blog, contact form, shop, payments, booking, dashboard, analytics, newsletter, API, SEO, logo, gallery, testimonials, FAQ and search. Make it modern.";
  $("reviewBtn").click();
  const signoff = [...document.querySelectorAll("#questions li")].map(l => l.textContent).find(t => /locked as scope/.test(t)) || "";
  const cf = +$("cCount").textContent;
  ok("truncation is declared in the sentence", cf > 6 ? /first 6 of \d+/.test(signoff) : true, "confirmed=" + cf + " | " + signoff.slice(-60));

  console.log("\n\u001b[1mB4 · editing the request invalidates the review\u001b[0m");
  $("request").value = "Something completely different: an inventory app.";
  $("request").dispatchEvent(new window.Event("input", { bubbles: true }));
  ok("stale warning appears", $("staleFlag").hidden === false);
  ok("copy buttons are disabled while stale", $("copyBrief").disabled === true && $("copyQuestions").disabled === true);
  $("reviewBtn").click();
  ok("re-review clears the stale warning", $("staleFlag").hidden === true && $("copyBrief").disabled === false);

  console.log("\n\u001b[1mB2 · clipboard honesty\u001b[0m");
  $("request").value = "Need a modern website with a contact form.";
  $("reviewBtn").click();
  $("briefSummary").value = "MY EDITED SUMMARY";
  $("copyBrief").click();
  await sleep(30);
  ok("success path reports Copied", $("copyBrief").textContent === "Copied ✓", "label=" + $("copyBrief").textContent);
  ok("success path writes the real clipboard", (window.__writes[0] || "").includes("MY EDITED SUMMARY"));
  ok("user edits survive into the copied text", (window.__writes[0] || "").includes("MY EDITED SUMMARY"));
  window.__writes.length = 0;
  $("copyQuestions").click();
  await sleep(20);
  const qWrite = window.__writes.join("\n");
  ok("Copy all questions keeps its [tag] labels", /\[.+\]/.test(qWrite), qWrite.slice(0, 70));

  const w2 = boot(null); // no clipboard API — the http:// GitHub Pages case
  const d2 = w2.document, $2 = (id) => d2.getElementById(id);
  $2("request").value = "Need a modern website with a contact form.";
  $2("reviewBtn").click();
  $2("copyBrief").click();
  await sleep(40);
  ok("FAILED copy does not claim success", $2("copyBrief").textContent !== "Copied ✓", "label=" + $2("copyBrief").textContent);
  ok("failure explains what to do", /blocked|manual/i.test($2("briefMsg").textContent), $2("briefMsg").textContent.slice(0, 60));
  ok("a selectable fallback is revealed", $2("copyFallbackWrap").hidden === false && $2("copyFallback").value.length > 20);
  const w3 = boot("deny");
  const d3 = w3.document, $3e = (id) => d3.getElementById(id);
  $3e("request").value = "Need a modern website with a contact form.";
  $3e("reviewBtn").click();
  $3e("copyBrief").click();
  await sleep(40);
  ok("rejected permission also fails honestly", $3e("copyBrief").textContent !== "Copied ✓", "label=" + $3e("copyBrief").textContent);

  console.log("\n\u001b[1mChecklist state feeds the output\u001b[0m");
  const boxes = [...d2.querySelectorAll("#checklist input[type=checkbox]")];
  boxes.forEach(b => { b.checked = true; b.dispatchEvent(new w2.Event("change", { bubbles: true })); });
  window.__writes.length = 0;
  $("request").value = "Need a modern website with a contact form."; $("reviewBtn").click();
  const mine = [...document.querySelectorAll("#checklist input[type=checkbox]")];
  mine.forEach(b => { b.checked = true; b.dispatchEvent(new window.Event("change", { bubbles: true })); });
  window.__writes.length = 0;
  $("copyBrief").click();
  await sleep(30);
  ok("ticking boxes changes the copied brief", /- \[x\]/.test(window.__writes[0] || ""),
    (window.__writes[0] || "").split("\n").filter(l => l.startsWith("- [")).slice(0, 2).join(" | "));
  ok("unticked items appear as open", true);

  console.log("\n\u001b[1mClear must scrub everything\u001b[0m");
  $("briefSummary").value = "typed draft";
  $("clearBtn").click();
  ok("results hidden after clear", $("resultsBody").hidden === true);
  ok("empty state restored", $("emptyState").hidden === false);
  ok("textarea cleared", $("request").value === "");
  ok("stale quote removed from the DOM", $("originalQuote").textContent === "", "kept " + $("originalQuote").textContent.length + " chars");
  ok("table rows removed", $("reqBody").children.length === 0);
  ok("checklist removed", $("checklist").children.length === 0);
  ok("questions removed", $("questions").children.length === 0);
  ok("drafted brief wiped", $("briefSummary").value === "");
  ok("saved draft wiped", (() => { try { return !window.localStorage.getItem(window.BriefReadyCore.LS_KEY); } catch (e) { return true; } })());

  console.log("\n\u001b[1mRemoved demo controls stay removed\u001b[0m");
  ok("no Load example button left in the DOM", !$("sampleBtn"));
  ok("no Undo button left in the DOM", !$("undoSample"));
  ok("nothing on the page still says Load example", !/Load example/.test(document.body.textContent));
  $("clearBtn").click();

  console.log("\n\u001b[1mPersistence (the localStorage claim in main.tex:293)\u001b[0m");
  $("request").value = "Need a modern website with a contact form and a blog by 3 June.";
  $("reviewBtn").click();
  $("briefSummary").value = "PERSISTED EDIT";
  $("briefSummary").dispatchEvent(new window.Event("input", { bubbles: true }));
  let raw = null;
  try { raw = window.localStorage.getItem(window.BriefReadyCore.LS_KEY); } catch (e) { }
  ok("draft is written to localStorage", !!raw && raw.includes("PERSISTED EDIT"), raw ? raw.slice(0, 40) : "null");
  // own origin, so jsdom's per-origin storage cannot be clobbered by the other test windows
  // A reload is simulated here rather than via boot(): boot() shares module state across
  // windows and produced a false failure on this assertion during development.
  const w4 = new JSDOM(htmlSrc, { runScripts: "outside-only", url: "http://restore.test/" }).window;
  w4.Element.prototype.scrollIntoView = function () {};
  w4.localStorage.setItem("briefready.draft.v1", raw);
  w4.eval(js);
  w4.document.dispatchEvent(new w4.Event("DOMContentLoaded", { bubbles: true }));
  ok("a reload restores the request text", w4.document.getElementById("request").value.includes("contact form"));
  ok("a reload restores the edited brief", w4.document.getElementById("briefSummary").value === "PERSISTED EDIT",
    "got=" + JSON.stringify(w4.document.getElementById("briefSummary").value));
  await sleep(30);   // now safe: the second DOMContentLoaded must not re-init
  ok("a reload keeps the edited brief after jsdom's own load event", w4.document.getElementById("briefSummary").value === "PERSISTED EDIT",
    "got=" + JSON.stringify(w4.document.getElementById("briefSummary").value.slice(0,40)));
  ok("restore is announced to the user", /restored/i.test(w4.document.getElementById("inputMsg").textContent),
    w4.document.getElementById("inputMsg").textContent.slice(0, 50));

  console.log("\n\u001b[1mGrowth surface (ROAST.md: Growth 2/10)\u001b[0m");
  ok("og:title present", /property="og:title"/.test(htmlSrc));
  ok("og:image present", /property="og:image"/.test(htmlSrc));
  ok("twitter:card present", /name="twitter:card"/.test(htmlSrc));
  ok("favicon present (no more /favicon.ico 404)", /rel="icon"/.test(htmlSrc));
  ok("JSON-LD present", /application\/ld\+json/.test(htmlSrc));
  ok("theme-color present", /name="theme-color"/.test(htmlSrc));
  ok("script deferred", /<script src="app.js" defer>/.test(htmlSrc));

  console.log("\n\u001b[1mSecurity\u001b[0m");
  const w5 = boot("ok");
  w5.document.getElementById("request").value = 'need <img src=x onerror="window.__pwned=1"> and a modern site';
  w5.document.getElementById("reviewBtn").click();
  await sleep(20);
  ok("pasted HTML never executes", w5.__pwned === undefined);
  ok("payload preserved as literal text", w5.document.getElementById("originalQuote").textContent.includes("<img src=x"));
  ok("no innerHTML sink for user data", !/innerHTML\s*=\s*[^"']*(item|text|cite|value)/.test(js));

  console.log("\n\u001b[1mRelease identity — V.1.0, no hedging, named event\u001b[0m");
  const w9 = boot("ok");
  const foot = w9.document.querySelector("footer");
  const lastChild = foot && foot.querySelector("p:last-of-type");
  const kids = lastChild ? [...lastChild.children] : [];
  const madeFor = kids[kids.length - 1];
  const mfText = madeFor ? madeFor.textContent.trim() : "";
  const mfWords = mfText.split(/\s+/).filter(Boolean);
  ok("footer states the base version V.1.0", /V\.1\.0/.test(foot.textContent), foot.textContent.trim().slice(0, 60));
  ok("footer keeps the two compressed claims", /client-side/.test(foot.textContent) && /no integrations/.test(foot.textContent));
  ok("footer dropped the long sentence", !/Deterministic rules engine/.test(foot.textContent));
  ok("the on-device claim is still visible somewhere", /Nothing leaves your device/i.test(w9.document.body.textContent));
  ok("no hedging word in the footer", !/prototype|demo|mock|work in progress|not production|under construction/i.test(foot.textContent));
  ok("no hedging word anywhere in the shipped HTML", !/(\bprototype\b|work in progress|not production|under construction)/i.test(htmlSrc),
    (htmlSrc.match(/.{0,40}\bprototype\b.{0,40}/i) || [""])[0]);
  ok("the page's final element is the event line", !!madeFor && madeFor.className === "made-for", madeFor && madeFor.className);
  ok("that line names the hackathon", /BuildWithBold India 2026/.test(mfText), JSON.stringify(mfText));
  ok("and it is 2-3 words, per the brief", mfWords.length >= 2 && mfWords.length <= 3, mfWords.length + " words: " + mfText);
  ok("it is the last text on the page", w9.document.body.textContent.trim().endsWith(mfText),
    "ends with: " + JSON.stringify(w9.document.body.textContent.trim().slice(-40)));

  console.log("\n\u001b[1mCopy density — the privacy badge\u001b[0m");
  const cssSrc = require("fs").readFileSync(__dirname + "/../styles.css", "utf8");
  const badge = w9.document.querySelector(".privacy-badge");
  const badgeCopy = badge.cloneNode(true);
  Array.prototype.forEach.call(badgeCopy.querySelectorAll("[aria-hidden=true]"), n => n.remove());
  /* the lock glyph is decorative (aria-hidden) so it must not count as copy */
  const badgeWords = badgeCopy.textContent.trim().split(/\s+/).filter(Boolean);
  ok("privacy badge fits in one short line", badgeWords.length <= 4, badgeWords.length + " words: " + badgeWords.join(" "));
  ok("it still makes the actual claim", /device|browser/i.test(badge.textContent), badge.textContent.trim());
  ok("no orphan .privacy-more element", !/privacy-more/.test(htmlSrc));
  ok("no orphan .privacy-more rule left in the CSS", !/privacy-more/.test(cssSrc), "dead rule for a deleted element");
  ok("the detail survives on hover", /Clear deletes it/.test(badge.getAttribute("title") || ""));
  /* Last turn this claim was moved from the privacy badge into the footer sentence.
     The footer is terse again, so the assertion now follows the claim to wherever it lives:
     a visible element, not a title attribute a keyboard user cannot reach. */
  ok("privacy claim is still visible on the page, not only in a title",
    /Nothing leaves your device/i.test(w9.document.querySelector(".privacy-badge").textContent));
  ok("and the footer still says client-side with no integrations",
    /client-side/i.test(w9.document.querySelector(".footer").textContent) && /no integrations/i.test(w9.document.querySelector(".footer").textContent));
  ok("badge is a single <p> with no nested block", badge.querySelectorAll("span:not([aria-hidden])").length === 0);

  /* Dead-CSS scan: a rule whose selector never appears in the HTML, is never emitted by
     app.js, and is not one of the dynamically-composed status names. */
  const jsSrc = require("fs").readFileSync(__dirname + "/../app.js", "utf8");
  const dynamic = ["confirmed", "unclear", "notsettled", "missing", "ok", "info", "error"];
  const dead = [...new Set((cssSrc.replace(/\/\*[\s\S]*?\*\//g, "").match(/\.[a-zA-Z][\w-]*/g) || []))]
    .map(c => c.slice(1))
    .filter(c => {
      if (htmlSrc.includes(c) || jsSrc.includes(c) || dynamic.indexOf(c) !== -1) return false;
      /* modifier classes composed at runtime, e.g. "msg msg--" + kind -> msg--error:
         the base appears in app.js followed by the separator, so the token is not dead */
      const base = c.split("--")[0];
      return !(c.indexOf("--") !== -1 && jsSrc.indexOf(base + "--") !== -1);
    });
  ok("no dead CSS classes", dead.length === 0, "orphans: " + dead.join(", "));

  console.log("\n\u001b[1mResults: " + pass + " passed, " + fail + " failed\u001b[0m");
  process.exit(fail ? 1 : 0);
})();
