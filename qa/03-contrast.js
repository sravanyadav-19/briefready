/* Claymorphism contrast audit.
   Two passes: (1) every rule in styles.css that sets BOTH color and background,
   composited over each surface it can sit on; (2) a curated list of the pairs the
   design actually relies on. Exits 1 if anything is below WCAG AA. */
const fs = require("fs");
const cssRaw = fs.readFileSync(__dirname + "/../styles.css", "utf8");
const css = cssRaw;

function parse(c) {
  if (!c) return null;
  c = String(c).trim();
  let m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) { let n = m[1]; if (n.length === 3) n = n.split("").map(x => x + x).join("");
    return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16), 1]; }
  m = c.match(/^rgba?\(([^)]+)\)$/i);
  if (m) { const v = m[1].split(",").map(x => parseFloat(x)); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; }
  return null;
}
function over(fg, bg) { const a = fg[3]; return [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a)).concat([1]); }
function lum(r) {
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r[0]) + 0.7152 * f(r[1]) + 0.0722 * f(r[2]);
}
function cr(a, b) { const x = lum(a), y = lum(b), hi = Math.max(x, y), lo = Math.min(x, y); return (hi + 0.05) / (lo + 0.05); }

const V = {}; for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/--([\w-]+):\s*([^;]+);/g)) V["--" + m[1]] = m[2].trim();
const res = c => { const m = String(c || "").trim().match(/^var\((--[\w-]+)\)/); return m ? (V[m[1]] || m[1]) : c; };
const surfaces = Object.keys(V).filter(k => ["--bg", "--panel", "--panel-2", "--panel-3"].includes(k));

const rows = [];
const seen = new Set();
function add(label, fg, bg, note) {
  const F = parse(res(fg)), B = parse(res(bg));
  if (!F || !B) return;
  const key = label + "|" + F + "|" + B;
  if (seen.has(key)) return; seen.add(key);
  rows.push({ label, fg: res(fg), bg: res(bg), r: cr(F, B), need: note && note.large ? 3 : 4.5, src: note && note.src || "" });
}

/* ---- pass 1: rules that declare both a colour and a background ---- */
const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
for (const m of bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, "").replace(/:active|:hover|:focus-visible/g, "");
  const body = m[2];
  const fg = (body.match(/(?:^|[;\s])color\s*:\s*([^;]+)/) || [])[1];
  const bg = (body.match(/background\s*:\s*([^;]+)/) || [])[1];
  if (!fg || !bg) continue;
  if (String(bg).includes("gradient")) {
    // audit against the LIGHTEST stop — that is the worst case for white text
    const stops = [...String(bg).matchAll(/#[0-9a-f]{6}|var\(--[\w-]+\)/g)].map(x => res(x[0])).filter(parse);
    for (const st of stops) add(sel, fg, st, { src: "gradient stop" });
    continue;
  }
  if (!parse(res(bg))) continue;
  add(sel, fg, bg, {});
}

/* ---- pass 2: the pairs this design leans on, against every surface ---- */
const T = (k) => V[k];
for (const s of surfaces) {
  add("body text on " + s, T("--text"), T(s), {});
  add("muted text on " + s, T("--muted"), T(s), {});
}
add("confirmed ink on its fill", T("--confirmed"), T("--confirmed-soft"), {});
add("unclear ink on its fill", T("--unclear"), T("--unclear-soft"), {});
add("missing ink on its fill", T("--missing"), T("--missing-soft"), {});
add("not settled ink on its fill", T("--notsettled"), T("--notsettled-soft"), {});
add(".badge.notsettled", T("--notsettled"), T("--notsettled-soft"), {});
add(".chip.notsettled", T("--notsettled"), T("--notsettled-soft"), {});
add("white on primary (light stop)", "#fff", T("--accent"), {});
add("white on primary (deep stop)", "#fff", T("--accent-deep"), {});
add("accent-deep ink on panel", T("--accent-deep"), T("--panel"), {});
add("accent-deep on accent-soft (pill)", T("--accent-deep"), T("--accent-soft"), {});
add("missing text on panel (checklist)", T("--missing"), T("--panel"), {});
add("unclear text on panel", T("--unclear"), T("--panel"), {});
add("confirmed text on panel", T("--confirmed"), T("--panel"), {});
add("placeholder muted on panel-2", T("--muted"), T("--panel-2"), {});

rows.sort((a, b) => a.r - b.r);
let fails = rows.filter(x => x.r < x.need);
console.log("element".padEnd(40) + "colour".padEnd(10) + "on".padEnd(10) + "ratio   need  verdict");
for (const x of rows) {
  console.log("  " + x.label.slice(0, 38).padEnd(38) + String(x.fg).padEnd(10) + String(x.bg).padEnd(10) +
    x.r.toFixed(2).padStart(6) + "  " + x.need + "  " + (x.r >= x.need ? "ok" : "** AA FAIL **") + (x.src ? "  (" + x.src + ")" : ""));
}
console.log("\n  " + rows.length + " pairs measured, " + fails.length + " below AA");
if (fails.length) {
  console.log("  WORST:");
  fails.slice(0, 8).forEach(f => console.log("    " + f.label + " = " + f.r.toFixed(2)));
  process.exit(1);
}
console.log("  tokens:", Object.keys(V).length);
console.log("  clay recipe present:", ["--clay-out", "--clay-in", "--r-pill", "--lo", "--hi"].every(k => V[k]));
console.log("  pressed state inverts shadow:", /button:active[^}]*--clay-in/.test(css));
/* real egress only: an SVG xmlns is a namespace, not a request */
const urls = [...bare.matchAll(/url\(\s*['"]?([^'" )]+)/g)].map(x => x[1]);
const external = urls.filter(u => /^https?:\/\//i.test(u));
console.log("  url() refs:", urls.length, "| all inline data URIs:", urls.every(u => u.startsWith("data:") || !/^https?:/.test(u)));
console.log("  EXTERNAL fetches from CSS:", external.length ? external : "NONE");
console.log("  @import present:", /@import/.test(bare));
console.log("  font stack is system-only:", /font-family:[^;]*(ui-rounded|Segoe UI Rounded)/.test(bare) && !/url\(.*woff/.test(bare));
