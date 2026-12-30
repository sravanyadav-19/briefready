/* Static inventory + claim-vs-code audit. No browser needed. */
const fs = require("fs");
const html = fs.readFileSync(__dirname + "/../index.html", "utf8");
const css  = fs.readFileSync(__dirname + "/../styles.css", "utf8");
const app  = fs.readFileSync(__dirname + "/../app.js", "utf8");
const out = [];
const p = (...a) => { console.log(...a); };

p("=== A. EVERY INTERACTIVE CONTROL IN index.html ===");
const ctrls = [...html.matchAll(/<(button|input|textarea|select|a)\b([^>]*)>/gi)];
ctrls.forEach((m, i) => {
  const tag = m[1], at = m[2];
  const id = (at.match(/id="([^"]+)"/) || [])[1] || "-";
  const cls = (at.match(/class="([^"]+)"/) || [])[1] || "-";
  const type = (at.match(/type="([^"]+)"/) || [])[1] || "";
  let label = "";
  if (tag === "button") {
    const rest = html.slice(m.index);
    label = (rest.match(/>([^<]+)</) || [])[1] || "";
  }
  const aria = (at.match(/aria-label="([^"]+)"/) || [])[1] || "";
  p(`  ${String(i).padStart(2)} <${tag}${type ? ":" + type : ""}> #${id} .${cls}  text="${label.trim()}" aria-label="${aria}"`);
});

p("\n=== B. BUTTON -> WIRING MAP (does every button have a handler?) ===");
const btnIds = [...html.matchAll(/<button[^>]*id="([^"]+)"[^>]*>([^<]*)/g)]
  .map(m => ({ id: m[1], text: m[2].trim() }));
btnIds.forEach(b => {
  const wired = new RegExp(`\\$\\("${b.id}"\\)\\.addEventListener`).test(app) ||
                new RegExp(`getElementById\\(['"]${b.id}['"]\\)`).test(app);
  p(`  #${b.id.padEnd(15)} "${b.text}"  -> ${wired ? "handler found" : "!! NO HANDLER !!"}`);
});
// every id referenced in JS must exist in HTML
const jsIds = [...new Set([...app.matchAll(/\$\("([^"]+)"\)/g)].map(m => m[1]))];
p("\n  ids referenced by app.js vs present in index.html:");
jsIds.forEach(id => p(`    ${id.padEnd(16)} ${html.includes('id="' + id + '"') ? "exists" : "!! MISSING IN HTML (null deref) !!"}`));

p("\n=== C. CLAIMS IN THE DOCS vs CODE ===");
const readme = fs.existsSync(__dirname + "/../README.md") ? fs.readFileSync(__dirname + "/../README.md", "utf8") : "";
const tex = fs.existsSync(__dirname + "/../docs/main.tex") ? fs.readFileSync(__dirname + "/../docs/main.tex", "utf8") : "";
const claims = [
  ["localStorage", /localStorage/, [["app",app],["readme",readme],["tex",tex]]],
  ["navigator.clipboard", /navigator\.clipboard/, [["app",app]]],
  ["prefers-color-scheme", /prefers-color-scheme/, [["css",css]]],
  ["@media (responsive)", /@media/, [["css",css]]],
  ["reduced-motion", /prefers-reduced-motion/, [["css",css]]],
  ["aria-live", /aria-live/, [["html",html],["app",app]]],
  ["role=status", /role="status"/, [["html",html]]],
  ["aria-invalid/msg live", /aria-invalid/, [["html",html],["app",app]]],
  ["label for= in markup", /<label[^>]*for=/, [["html",html]]],
  ["autocapitalize/autocomplete", /autocomplete/, [["html",html]]],
];
const NAMES = { app: "app.js", readme: "README.md", tex: "main.tex", css: "styles.css", html: "index.html" };
claims.forEach(([name, re, pairs]) => {
  const where = pairs.filter(([k, src]) => re.test(src)).map(([k]) => NAMES[k]);
  p(`  ${name.padEnd(24)} ${where.length ? "FOUND in " + where.join(", ") : "ABSENT everywhere"}`);
});
p(`\n  localStorage occurrences in app.js: ${(app.match(/localStorage/g) || []).length}`);
p(`  README mentions localStorage: ${/localStorage/i.test(readme)}`);
p(`  main.tex mentions localStorage: / auto-save: ${/localStorage|auto[- ]?sav/i.test(tex)}`);

p("\n=== D. EXTERNAL NETWORK REFERENCES (the 'nothing leaves the page' claim) ===");
const urls = [...new Set([...html.matchAll(/https?:\/\/[^\s"')]+/g), ...css.matchAll(/https?:\/\/[^\s"')]+/g),
  ...css.matchAll(/url\(([^)]+)\)/g), ...app.matchAll(/https?:\/\/[^\s"')]+/g)])].map(String);
const real = urls.filter(u => !/w3\.org/.test(u));
p("  refs: " + (real.length ? real.join(" | ") : "NONE — claim holds"));
p("  fetch/XHR/sendBeacon in app.js: " + /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource)\b/.test(app));

p("\n=== E. A11Y ATTRIBUTE SWEEP ===");
const checks = [
  ["imgs without alt", (html.match(/<img\b(?![^>]*alt=)/g) || []).length],
  ["buttons without type", (html.match(/<button(?![^>]*type=)/g) || []).length],
  ["<input> with no label/aria", (html.match(/<input\b(?![^>]*(aria-label|id=))/g) || []).length],
  ["title-attribute-only info", (html.match(/title="/g) || []).length],
  ["emoji in UI text", (html.match(/[\u{1F300}-\u{1FAFF}]/gu) || []).length],
  ["landmarks (main/header/footer/nav)", (html.match(/<(main|header|footer|nav)\b/g) || []).length],
  ["aria-labelledby on sections", (html.match(/aria-labelledby/g) || []).length],
  ["sections total", (html.match(/<section\b/g) || []).length],
  ["role= on results", (html.match(/id="results"[^>]*role=/g) || []).length],
  ["lang attr on <html>", /<html[^>]*lang=/.test(html) ? 1 : 0],
  ["checklist inputs (built in JS, labelless)", (app.match(/cb\.type = "checkbox"/g) || []).length],
  ["checkbox wrapped in <label>", /label[\s\S]{0,120}checkbox/.test(app + html) ? "yes" : "NO"],
];
checks.forEach(([k, v]) => p(`  ${k.padEnd(38)} ${v}`));
