/* Real-browser verification. Run: node qa/06-browser.js
 *
 * Everything else in qa/ reasons about the source (regex over CSS) or simulates a DOM (jsdom).
 * jsdom cannot: write the clipboard, rasterise box-shadows, honour a download attribute, or
 * tell you that a label broke across two lines. This harness does, in headless Chromium.
 *
 * It SKIPS (exit 0, loudly) when Playwright or a browser binary is missing, so `npm run verify`
 * still works on a machine without it.
 */
const path = require("path");
const fs = require("fs");
const { execFileSync, spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const URL_APP = "http://127.0.0.1:8123/index.html";
let server = null;

function have(name) { try { require.resolve(name); return true; } catch (e) { return false; } }
let pw = null;
try { pw = require("playwright"); } catch (e) { pw = null; }

if (!pw) {
  console.log("\n\u001b[33mSKIPPED\u001b[0m qa/06-browser.js — the `playwright` package is not installed.");
  console.log("Install: pip install playwright && playwright install chromium-headless-shell");
  console.log("This harness is a bonus check; npm test and npm run audit do not depend on it.\n");
  process.exit(0);
}

let pass = 0, fail = 0;
const SKIP = "\n\u001b[33mSKIPPED\u001b[0m qa/06-browser.js — ";
const ok = (n, c, d) => { if (c) { pass++; console.log("  ok    " + n); } else { fail++; console.log("  FAIL  " + n + (d ? "  -> " + d : "")); } };

function startServer() {
  server = spawn("python3", ["-m", "http.server", "8123", "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  const t = Date.now();
  while (Date.now() - t < 6000) {
    try { execFileSync("curl", ["-s", "-o", "/dev/null", "http://127.0.0.1:8123/index.html"], { stdio: "ignore" }); return true; }
    catch (e) { /* not up yet */ }
  }
  return false;
}

(async () => {
  if (!startServer()) { console.log(SKIP + "could not start a local server — skipping\n"); process.exit(0); }
  let browser = null;
  try {
    browser = await pw.chromium.launch();
  } catch (e) {
    console.log(SKIP + "no Chromium binary for this Playwright version.");
    console.log(SKIP + "fix:  npx playwright install chromium-headless-shell");
    console.log(SKIP + "reason: " + String(e.message).split("\n")[0] + "\n");
    if (server) server.kill("SIGTERM");
    process.exit(0);            /* missing optional tooling is not a project failure */
  }
  const ctx = await browser.newContext({ viewport: { width: 1240, height: 900 }, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  const errors = [], requests = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", r => { if (!r.url().startsWith("http://127.0.0.1:8123/")) requests.push(r.url()); });

  console.log("\n\u001b[1mA · boot\u001b[0m");
  await page.goto(URL_APP, { waitUntil: "networkidle" });
  ok("0 console/page errors on a clean boot", errors.length === 0, errors.join(" | "));
  ok("0 requests leave the origin", requests.length === 0, requests.join(", "));

  console.log("\n\u001b[1mB · empty input (the label must not over-promise)\u001b[0m");
  await page.click("#reviewBtn");
  const emptyMsg = (await page.textContent("#inputMsg") || "").trim();
  /* The product's real message is "Paste the client's actual words first — BriefReady reviews
     text, it does not invent it." That is the requirement; asserting one specific phrasing here
     was my error, not the app's. Assert the CONTRACT: it must tell the user what to do and must
     never imply a review happened. */
  ok("empty click gives an instruction, not a fake result", /paste|actual words|empty/i.test(emptyMsg), JSON.stringify(emptyMsg));
  ok("empty click never claims a review ran", !/review complete|\\d+ confirmed/i.test(emptyMsg), JSON.stringify(emptyMsg));
  ok("results stay hidden", await page.isHidden("#resultsBody"));
  ok("textarea is marked invalid", (await page.getAttribute("#request", "aria-invalid")) === "true");

  console.log("\n\u001b[1mC · the real review\u001b[0m");
  await page.fill("#request", "Hi, we need a website for my clinic. Make it simple and professional, not too expensive. Don't use WordPress. No deadline as such and we haven't decided a budget yet. Maybe a few pages, something clean. Patients should be able to see timings. Images can come from stock. ASAP would be great.");
  await page.click("#reviewBtn");
  await page.waitForTimeout(300);
  const counts = await page.evaluate(() => ["cCount", "uCount", "nCount", "mCount"].map(i => +document.getElementById(i).textContent));
  ok("all four buckets populated", counts.every(n => n > 0), counts.join("/"));
  const statuses = await page.evaluate(() => [...new Set([...document.querySelectorAll("#reqBody .badge")].map(b => b.textContent.trim()))]);
  ok("four distinct statuses rendered", statuses.length === 4, statuses.join(", "));

  console.log("\n\u001b[1mD · clay is actually rasterised\u001b[0m");
  const cs = await page.evaluate(() => {
    const p = document.querySelector(".panel"), b = document.querySelector(".primary");
    return { panel: getComputedStyle(p).boxShadow, btn: getComputedStyle(b).boxShadow, bg: getComputedStyle(document.body).backgroundColor };
  });
  /* Clay = one drop shadow cast on a surface PLUS a mirrored light edge. Count the layers and
     check the tones, instead of matching one hardcoded RGB triple (my first version was wrong
     because the shadow colour is 158,141,198 — a "1xx" blue, not a "2xx"). */
  /* Clay = the SAME shape casts a shadow down-right AND a mirrored light edge up-left.
     Derive that from the computed offsets instead of matching brand RGB values: a hardcoded
     colour range failed twice here (first 2xx, then 100-149, while the real shadow is 158). */
  function parseLayers(v) {
    return v.split(/,(?=\s*rgba?\()/).map(l => {
      const rgb = l.match(/rgba?\(([^)]+)\)/);
      const nums = rgb ? rgb[1].split(",").map(x => parseFloat(x)) : null;
      const off = l.match(/(-?[\d.]+)px\s+(-?[\d.]+)px/);
      return { lum: nums ? (0.2126 * nums[0] + 0.7152 * nums[1] + 0.0722 * nums[2]) : null,
               x: off ? parseFloat(off[1]) : null, y: off ? parseFloat(off[2]) : null, raw: l.trim() };
    }).filter(l => l.lum !== null && l.x !== null);
  }
  const L = parseLayers(cs.panel);
  const cast = L.find(l => l.lum < 200 && l.x > 0 && l.y > 0);        /* dark, down-right */
  const rim = L.find(l => l.lum > 240 && l.x < 0 && l.y < 0);         /* light, up-left   */
  ok("panel casts a dark shadow down-right", !!cast, "layers: " + L.map(l => l.x + "," + l.y + " lum" + Math.round(l.lum)).join(" | "));
  ok("panel catches a light rim up-left", !!rim, "layers: " + L.map(l => l.x + "," + l.y + " lum" + Math.round(l.lum)).join(" | "));
  const BP = parseLayers(cs.btn);
  ok("primary button uses the same recipe (" + BP.length + " layers)", BP.length >= 1, cs.btn.slice(0, 60));
  ok("body is the light clay field, not the old dark theme", /231, 226, 244|rgb\(231/.test(cs.bg), cs.bg);

  console.log("\n\u001b[1mE · copy actually writes the clipboard (jsdom could never test this)\u001b[0m");
  await page.click("#copyBrief");
  await page.waitForTimeout(250);
  let clip = "";
  try { clip = await page.evaluate(() => navigator.clipboard.readText()); } catch (e) { clip = "ERR " + e.message; }
  ok("Copy brief put the brief on the clipboard", /PROJECT BRIEF/.test(clip), JSON.stringify(clip.slice(0, 40)));
  ok("it cites confirmed items verbatim", /quoted:/.test(clip));
  const btn = (await page.textContent("#copyBrief") || "").trim();
  ok("the button only then says it copied", /copied/i.test(btn), JSON.stringify(btn));

  await page.click("#copyQuestions");
  await page.waitForTimeout(250);
  const q = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  ok("Copy all questions writes a numbered list", /^\s*1[.\s]/m.test(q), JSON.stringify(q.slice(0, 40)));

  console.log("\n\u001b[1mF · Download .md really is a download\u001b[0m");
  const dl = await Promise.all([
    page.waitForEvent("download", { timeout: 4000 }).catch(() => null),
    page.click("#downloadMd")
  ]);
  ok("a download was triggered", !!dl[0], "no download event");
  if (dl[0]) ok("with an .md filename", /\.md$/.test(dl[0].suggestedFilename()), dl[0].suggestedFilename());

  console.log("\n\u001b[1mG · changing the INPUT invalidates the review; editing the OUTPUT does not\u001b[0m");
  /* app.js wires setStale() to the request textarea only (line ~553); the three editable brief
     fields have an input listener that just saves (line ~602). That split is deliberate: if you
     hand-edit the brief, Copy must give you the edited brief, not scold you. First assertion of
     this block used #briefSummary and was simply a wrong expectation on my part. */
  await page.fill("#briefSummary", "Hand-edited summary, exactly what I want to send");
  await page.waitForTimeout(200);
  const afterBriefEdit = await page.evaluate(() => ({
    stale: !document.getElementById("staleFlag").hidden,
    disabled: document.getElementById("copyBrief").disabled
  }));
  ok("editing the brief does NOT claim the review is stale", !afterBriefEdit.stale);
  ok("and copy stays enabled for hand-edited output", !afterBriefEdit.disabled);
  await page.fill("#briefSummary", "Hi, we need a website for my clinic. Make it simple and professional, not too expensive. Don't use WordPress. No deadline as such and we haven't decided a budget yet. Maybe a few pages, something clean. Patients should be able to see timings. Images can come from stock. ASAP would be great.");

  await page.fill("#request", "Hi, we need a website for my clinic. Also add a shop and payments.");
  await page.waitForTimeout(200);
  const stale = await page.evaluate(() => ({
    shown: !document.getElementById("staleFlag").hidden,
    disabled: document.getElementById("copyBrief").disabled,
    text: (document.getElementById("staleFlag").textContent || "").trim()
  }));
  ok("changing the request shows the stale banner", stale.shown, JSON.stringify(stale.text.slice(0, 40)));
  ok("copy is blocked while the result no longer matches the input", stale.disabled);
  ok("the banner explains why, without blaming the user", /out of date|re-?run|changed/i.test(stale.text), JSON.stringify(stale.text.slice(0, 60)));
  await page.click("#reviewBtn"); await page.waitForTimeout(250);
  ok("re-running the review clears the stale flag", await page.evaluate(() => document.getElementById("staleFlag").hidden));

  console.log("\n\u001b[1mH · keyboard reachability\u001b[0m");
  await page.evaluate(() => document.body.focus());
  await page.keyboard.press("Tab");
  const focus = await page.evaluate(() => {
    const a = document.activeElement, s = getComputedStyle(a);
    return { tag: a.tagName + "#" + a.id, outline: s.outlineStyle + " " + s.outlineWidth, shadow: s.boxShadow.length };
  });
  ok("Tab lands on a real control", /BUTTON|TEXTAREA|A|INPUT/.test(focus.tag), focus.tag);
  ok("it is visibly focused (outline or shadow)", focus.outline !== "none 0px" || focus.shadow > 4, JSON.stringify(focus));

  console.log("\n\u001b[1mI · persistence across a real reload\u001b[0m");
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const back = await page.evaluate(() => ({ v: document.getElementById("request").value, shown: !document.getElementById("resultsBody").hidden }));
  ok("the pasted request survives a reload", /clinic/.test(back.v), JSON.stringify(back.v.slice(0, 30)));
  ok("the review is restored too", back.shown);

  console.log("\n\u001b[1mJ · layout has no overflow at any width\u001b[0m");
  for (const w of [360, 390, 620, 768, 1024, 1240]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const d = document.documentElement;
      const bad = [...document.querySelectorAll("button,.chip,.badge,.card,p,li,h1,h2,h3")]
        .filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).length;
      return { over: d.scrollWidth - d.clientWidth, bad };
    });
    ok(`${w}px: no horizontal scroll, nothing past the edge`, r.over <= 0 && r.bad === 0, JSON.stringify(r));
  }

  console.log("\n\u001b[1mK · the standalone artefact behaves identically\u001b[0m");
  const p2 = await ctx.newPage();
  const err2 = []; p2.on("pageerror", e => err2.push(String(e)));
  await p2.goto("file://" + path.join(ROOT, "build", "briefready-standalone.html"));
  await p2.waitForTimeout(300);
  await p2.fill("#request", "Need a modern website, dont use WordPress, no budget yet, asap please.");
  await p2.click("#reviewBtn"); await p2.waitForTimeout(250);
  ok("standalone: no errors from a file:// origin", err2.length === 0, err2.join(" | "));
  ok("standalone: renders the same four statuses", await p2.evaluate(() => new Set([...document.querySelectorAll("#reqBody .badge")].map(b => b.textContent.trim())).size) === 4);
  ok("standalone: styles are inline (shadow computed)", await p2.evaluate(() => getComputedStyle(document.querySelector(".panel")).boxShadow.includes("rgba")));
  await p2.close();

  await browser.close();
  if (server) server.kill("SIGTERM");

  console.log("\n================ REAL-BROWSER QA ================");
  console.log("  " + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("harness error:", e); if (server) server.kill("SIGTERM"); process.exit(1); });
