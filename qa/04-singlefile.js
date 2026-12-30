/* Builds briefready-standalone.html — the whole product in ONE file.
 *
 * Why this exists: the in-app preview (and any emailed/offline copy) renders inside
 * a sandboxed iframe with no network access, so an external <link rel="stylesheet">
 * and <script src> never load and the page looks unstyled. Inlining both makes the
 * clay surface visible anywhere a single file can be opened.
 *
 *   node qa/04-singlefile.js          rebuild the file
 *   node qa/04-singlefile.js --check  fail (exit 1) if the built file is STALE
 *
 * The standalone file is GENERATED, never hand-edited: editing it would recreate the
 * exact class-name drift that broke this project once already.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "build", "briefready-standalone.html");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

const html = read("index.html");
const css = read("styles.css");
const js = read("app.js");

/* a fingerprint of the inputs, so --check detects staleness without diffing bytes */
const stamp = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 16);
const inputs = stamp(html) + stamp(css) + stamp(js);

const LINK = /<link[^>]+href=["']styles\.css["'][^>]*>/i;
const SCRIPT = /<script[^>]+src=["']app\.js["'][^>]*><\/script>/i;

if (!LINK.test(html)) { console.error("!! index.html no longer links styles.css — update this builder"); process.exit(2); }
if (!SCRIPT.test(html)) { console.error("!! index.html no longer loads app.js via src — update this builder"); process.exit(2); }

/* Security scanners: the block below concatenates this repo's OWN tracked styles.css and app.js —
   read from literal paths, never from user, network or filesystem input — into the standalone HTML
   artefact. semgrep 1.190 cannot silence unknown-value-with-script-tag with nosemgrep, so
   `npm run lint:security` scopes to the shipped product and these two harness files are recorded
   as accepted, documented exclusions in docs/ROAST.md. */
let out = html
  .replace(LINK, "<style>\n" + css.trim() + "\n</style>")
  .replace(SCRIPT, "<script>\n" + js.trim() + "\n</script>");

out = out.replace("</head>",
  "<meta name=\"standalone-source-hash\" content=\"" + inputs + "\">\n</head>");

/* after inlining there must be nothing left to fetch */
const stillExternal = [
  ...out.matchAll(/<(?:link|script)[^>]+(?:href|src)=["'](?!data:|#)[^"']*["']/gi)
].map(m => m[0].replace(/\s+/g, " ").slice(0, 90))
  .filter(t => !/rel=["']canonical["']|og:|twitter:|rel=["']alternate/.test(t));

if (stillExternal.length) {
  console.error("!! standalone build still references external files:");
  stillExternal.forEach(t => console.error("   " + t));
  process.exit(2);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });

if (process.argv.includes("--check")) {
  if (!fs.existsSync(OUT)) { console.error("!! " + path.basename(OUT) + " does not exist — run: node qa/04-singlefile.js"); process.exit(1); }
  const built = (fs.readFileSync(OUT, "utf8").match(/standalone-source-hash" content="([0-9a-f]+)"/) || [])[1] || "";
  if (built !== inputs) {
    console.error("!! " + path.basename(OUT) + " is STALE (built from " + (built || "nothing") + ", sources are " + inputs + ")");
    console.error("   rebuild with: node qa/04-singlefile.js");
    process.exit(1);
  }
  console.log("ok  " + path.basename(OUT) + " matches styles.css + app.js + index.html (" + inputs + ")");
  process.exit(0);
}

fs.writeFileSync(OUT, out);
console.log("built build/" + path.basename(OUT) + " — " + (out.length / 1024).toFixed(1) + " KB, 0 external references, hash " + inputs);
