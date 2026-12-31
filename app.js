/* =====================================================================
 * BriefReady — analysis engine + UI (client-side only, zero network calls)
 * ---------------------------------------------------------------------
 * Reads ONE pasted project request and produces:
 *   - confirmed requirements (each CITED verbatim from the original text)
 *   - unclear wording (vague terms, each flagged with its quote)
 *   - not-settled mentions (the request names a decision and refuses it)
 *   - missing decisions (key areas the request never settles)
 *   - an editable brief + deliverables checklist + prioritised questions
 *
 * Design rule from the problem statement: assumptions are NEVER shown as
 * facts. Where this build is ambiguous it errs toward NOT asserting — a
 * false "Confirmed" is the one error this product must not make.
 *
 * Every claim the UI makes (copied / saved / restored) is verified before
 * it is displayed. See honestCopy() and setStatus().
 * ===================================================================== */

(function (root) {
  "use strict";

  /* single source of truth for the draft key (declared before the export below) */
  var LS_KEY = "briefready" + ".draft" + ".v1";  /* built from parts: a single non-ASCII char here once broke every read */

  /* ---------- 0. Negation / refusal detection -------------------------
   * A keyword hit is not a decision. "we haven't decided a budget yet"
   * and "Don't use WordPress" both mention a decision area while
   * explicitly refusing it. This is checked against the clause that
   * contains the match, not the whole message, so an unrelated "not"
   * elsewhere cannot poison a genuine statement.
   * ------------------------------------------------------------------- */
  var NEG_BEFORE = /(\bno\b|\bnot\b|\bnever\b|\bwithout\b|\bnor\b|\bnone\b|don'?t|doesn'?t|didn'?t|won'?t|can'?t|cannot|hasn'?t|haven'?t|hadn'?t|isn'?t|aren'?t|wasn'?t|weren'?t|\bavoid\b|\bexclude[sd]?\b|\bdrop(ped)?\b|\bget rid\b|\brather not\b|\bnot sure\b|\bunsure\b|\bundecided\b|\bno idea\b|\bhardly\b|\bskip(ped)?\b|\bforget\b|\bcut\b|\bremove[ds]?\b)/i;
  var NEG_AFTER = /(\byet\b|\bnot yet\b|\bto be decided\b|\btbd\b|\btbc\b|\bup in the air\b|\blater\b|\bstill deciding\b|\bstill thinking\b|\bunknown\b|\bno\s+\w+\s+yet\b)/i;

  /* Boundaries for the negation window. Both sides stop at sentence and segment
     breaks; the right side deliberately keeps ":" and ";" because "Budget: TBD"
     puts its cue after the term. Without the comma on the right, a cue from one
     item leaked backwards onto the previous item — "website, no budget yet"
     demoted the website. */
  var SEG_LEFT = /[.!?\n;:,\u2013\u2014]/, SEG_RIGHT = /[.!?\n,\u2013\u2014]/;
  var CONTINUES = /^\s*(or|and|plus|nor|also|too|as well|neither|either)\b/i;

  function clauseOf(text, idx, len) {
    var s = Math.max(0, idx - 160), e = Math.min(text.length, idx + len + 160);
    for (var i = idx - 1; i >= s; i--) { if (SEG_LEFT.test(text[i])) { s = i + 1; break; } }
    for (var j = idx + len; j < e; j++) { if (SEG_RIGHT.test(text[j])) { e = j; break; } }
    /* "without a blog, or a shop" — this segment only continues the previous one,
       so inherit that segment's cue instead of reporting the blog as confirmed. */
    if (CONTINUES.test(text.slice(s, idx)) && s > 0) {
      for (var k = s - 2; k >= Math.max(0, s - 160); k--) {
        if (/[.!?\n;:]/.test(text[k])) { s = k + 1; break; }
        if (k === Math.max(0, s - 160)) { s = k; }
      }
    }
    return { before: text.slice(s, idx), after: text.slice(idx + len, Math.min(e, idx + len + 40)) };
  }

  /** Returns the cue that made this a refusal, or null if it reads as a real decision. */
  function negContext(text, idx, len) {
    var c = clauseOf(text, idx, len);
    var b = c.before.match(NEG_BEFORE);
    if (b) return b[0];
    var a = c.after.match(NEG_AFTER);
    return a ? a[0] : null;
  }

  /* ---------- 1. Vague / subjective terms ---------- */
  var VAGUE_TERMS = [
    { re: /\bmodern\b|\bmod\b/i,      ask: "What visual style do you mean — flat, minimal, specific colours or fonts? Please share 2–3 reference sites." },
    { re: /\bsimple\b|\bsimpler\b/i,  ask: "Which features are strictly in scope, and which are explicitly out of scope?" },
    { re: /\bminimal\b|\bminimalist\b/i, ask: "Which capabilities are must-haves versus nice-to-haves for the first version?" },
    { re: /\bclean\b/i,               ask: "Can you share reference designs that show the 'clean' look you mean?" },
    { re: /\bprofessional\b/i,        ask: "What does 'professional' mean for your brand — tone of voice, colours, layout, imagery?" },
    { re: /\bbeautiful\b|\bstunning\b|\bsleek\b|\belegant\b|\bpolished\b/i, ask: "Share 2–3 sites or visuals you consider beautiful so we align on the aesthetic." },
    { re: /\bresponsive\b/i,          ask: "Should it work on mobile and tablet too (normally yes)? Any specific devices or browsers to test on?" },
    { re: /\buser[- ]friendly\b|\bintuitive\b|\beasy to use\b/i, ask: "Which key user journeys must feel effortless? We will design and test around those." },
    { re: /\bfast\b|\bfaster\b/i,     ask: "Does 'fast' mean page-load performance or delivery speed? Please give a measurable target." },
    { re: /\bquickly\b|\bquick\b/i,   ask: "What does 'quickly' mean in calendar terms — a specific date, or a number of weeks?" },
    { re: /\basap\b|as soon as possible|\bsoon\b|\bright away\b/i, ask: "What is the hard deadline or acceptable target date range?" },
    { re: /\bcheap\b|\baffordable\b|\bbudget[- ]friendly\b/i, ask: "What budget range do you have in mind for this project?" },
    { re: /\bbasic\b|\bstandard\b/i,  ask: "List the absolute must-have features for this 'basic' version so nothing is assumed." },
    { re: /\bscalable\b|\brobust\b|\bsecure\b/i, ask: "What traffic, data volume or security/compliance level should it handle at launch and in 12 months?" },
    { re: /\bhigh[- ]quality\b|\bpremium\b/i, ask: "High quality by what standard — performance, design polish, or code maintainability?" },
    { re: /\bcutting[- ]edge\b|state[- ]of[- ]the[- ]art|\blatest\b/i, ask: "Which specific modern capabilities do you want (e.g. AI features, real-time updates)?" },
    { re: /\bseamless\b|\bsmooth\b/i, ask: "Which flows or transitions must feel seamless? A concrete example would help." },
    { re: /\bmaybe\b|\bmight\b|\bperhaps\b|\bprobably\b|\bif possible\b/i, ask: "Is this item required or optional? Please confirm so we can scope it correctly." },
    { re: /\bseveral\b|\bmultiple\b|\bcouple of\b|\ba few\b|\bsome\b/i, ask: "Can you give an exact number instead of 'a few / some / several'?" },
    { re: /\betc\.?\b|\band more\b|\bang\b/i, ask: "What else is included? Please list every remaining item so the scope is closed." }
  ];

  /* ---------- 2. Feature / deliverable detectors ---------- */
  var FEATURE_KEYWORDS = [
    { re: /\bwebsite\b|\bsite\b|\bweb ?site\b/i,            label: "Website" },
    { re: /\bweb ?app(lication)?\b/i,                       label: "Web application" },
    { re: /\bland(ing)? page\b/i,                           label: "Landing page" },
    { re: /\bblog\b|\barticles?\b/i,                        label: "Blog" },
    { re: /\be-?commerce\b|online store|\bshop\b|\bstore\b/i, label: "E-commerce / store" },
    { re: /\bportfolio\b/i,                                 label: "Portfolio" },
    { re: /\bcontact ?form\b|\benquiry (form)?\b|\binquiry\b/i, label: "Contact form" },
    { re: /\bsign ?up\b|\bregistration\b|\bcreate (an )?account\b/i, label: "Sign-up / registration" },
    { re: /\blog ?in\b|\bauthentication\b|\blogin\b/i,      label: "Login / authentication" },
    { re: /\bpayment(s)?\b|\bcheckout\b|\bcart\b|\bbasket\b/i, label: "Payments / checkout" },
    { re: /\bbooking\b|\breservations?\b/i,                 label: "Booking / reservations" },
    { re: /\bdashboard\b/i,                                 label: "Dashboard" },
    { re: /\banalytics\b|\btracking\b|\bgoogle ?analytics\b/i, label: "Analytics" },
    { re: /\bnews ?letter\b|\bsubscri(be|ption)\b/i,        label: "Newsletter / subscription" },
    { re: /\bcrm\b/i,                                       label: "CRM" },
    { re: /\bapi\b/i,                                       label: "API" },
    { re: /\bseo\b/i,                                       label: "SEO" },
    { re: /\bcms\b|\beditor\b|\bcustomiz(e|able)\b/i,        label: "CMS / content editing" },
    { re: /\badmin (panel|area)\b|\bcpanel\b/i,             label: "Admin panel" },
    { re: /\bmobile app\b|\bios app\b|\bandroid app\b/i,    label: "Mobile app" },
    { re: /\bdatabase\b|\bdata ?base\b/i,                   label: "Database" },
    { re: /\bchat ?bot\b|\bchatbot\b/i,                     label: "Chatbot" },
    { re: /\bmember ?ship\b|\bmember(s)? area\b/i,          label: "Membership area" },
    { re: /\bsearch\b/i,                                    label: "Search" },
    { re: /\bmap\b|\bgoogle ?maps?\b/i,                     label: "Maps integration" },
    { re: /\bgallery\b|\bphoto(s)? (grid|album)\b/i,        label: "Image gallery" },
    { re: /\btestimonials?\b|\breviews?\b/i,                label: "Testimonials / reviews" },
    { re: /\bfaq\b/i,                                       label: "FAQ section" },
    { re: /\bmulti ?lingual\b|\btranslat(e|ion)\b/i,        label: "Multilingual support" },
    { re: /\blogo\b/i,                                      label: "Logo" },
    { re: /\bintegration(s)?\b|\bconnect(ing|ion) to\b/i,   label: "Third-party integration" }
  ];

  /* ---------- 3. Helpers ---------- */
  /* Cites are truncated with a leading/trailing ellipsis by citeAround. Render sites used to
     add a second pair by hand, producing "\u2026Need a modern website\u2026\u2026" and
     "\u2026dont use WordPress\u2026." \u2014 defects visible in the rendered page but invisible to
     text assertions, because the strings were only ever compared loosely. Every cite
     passes through here. \u2026 is written as an escape so this file stays unambiguous. */
  function tidyCite(str) {
    var E = "\u2026";
    return String(str == null ? "" : str)
      .replace(new RegExp(E + "(?:\\s*" + E + ")+", "g"), E)      /* \u2026\u2026 -> \u2026 */
      .replace(new RegExp(E + "\\s*[.,;]", "g"), E)               /* \u2026.   -> \u2026 */
      .replace(new RegExp("([.,;])\\s*" + E, "g"), "$1")          /* ,\u2026     -> ,     */
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function citeAround(text, idx, len, window) {
    var w = (typeof window === "number") ? window : 28;
    var start = Math.max(0, text.lastIndexOf(" ", Math.max(0, idx - w)) + 1);
    var end = text.length;
    var tail = text.indexOf(" ", idx + len);
    for (var i = idx + len, hops = 0; i < text.length && hops < w; i++, hops++) {
      if (i > idx + len && /\s/.test(text[i])) { end = i; break; }
    }
    if (tail === -1) end = Math.min(text.length, idx + len + w);
    var s = text.slice(start, end).replace(/\s+/g, " ").trim();
    if (start > 0) s = "…" + s;
    if (end < text.length) s = s + "…";
    return tidyCite(s);
  }

  var MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
  var DATE_RE = new RegExp(
    "\\b(?:next|this)?\\s*(?:week|month|quarter)s?\\b" +
    "|\\b(?:in|within)\\s+\\d+\\s*(?:days?|weeks?|months?)\\b" +
    "|\\b(?:by|before|due|deadline|until|on|around)\\s+(?:\\d{1,2}(?:st|nd|rd|th)?\\s*(?:" + MONTHS + ")|(?:" + MONTHS + ")\\.?\\s*\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}[\\/.-]\\d{1,2}(?:[\\/.-]\\d{2,4})?|q[1-4])" +
    "|\\b(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\s+(?:" + MONTHS + ")\\s+\\d{4}|(?:" + MONTHS + ")\\s+\\d{1,4})\\b", "i");

  /* ---------- 4. Decision-area detectors ----------
   * present-and-asserted -> Confirmed (with citation)
   * present-but-refused  -> Not settled (a question, never a fact)
   * absent               -> Missing
   */
  var AREAS = [
    { key: "pages",    label: "Number of pages / screens",
      re: /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:web\s*|main\s*|key\s*|new\s*)?(?:pages?|screens?|sections?|views?|templates?)\b/i,
      ask: "How many pages or screens do you need in total, and which ones?" },
    { key: "deadline", label: "Deadline / delivery date", re: DATE_RE,
      ask: "What is the firm delivery date you are working to?" },
    { key: "budget",   label: "Budget / price range",
      re: /\$\s?\d|\b(?:€|£|₹|usd|inr|rs\.?)\s?\d|\b(?:budget|quote|invoice|fee|pricing|price range|fixed ?price|hourly ?rate)\b/i,
      ask: "What budget or price range have you approved for this project?" },
    { key: "content",  label: "Who supplies content (text, images, logo)",
      re: /\b(?:content|copy|copywriting|text|images?|photos?|logo|assets?|brand ?guidelines?|stock)\b/i,
      ask: "Who will write the text and supply images/logo, and by when?" },
    { key: "tech",     label: "Platform / technology stack",
      re: /\b(?:wordpress|wix|squarespace|shopify|webflow|framer|ghost|bigcommerce|magento|react|next\.?js|vue|angular|laravel|django|node|no-?code|low-?code|bubble|hosting|host|domain|dns|server|aws|azure|gcp|firebase|sql|mysql|postgres|cloudflare)\b/i,
      ask: "Do you have a required platform or stack (e.g. WordPress, Shopify, custom code), and who owns the hosting/domain?" },
    { key: "audience", label: "Target audience / users",
      re: /\b(?:audience|target (?:market|customer|user)s?|users?|customers?|visitors?|demographic|clients?|patients?|students?|shopper)\b/i,
      ask: "Who is the primary audience, and what is the single action you want them to take?" },
    { key: "done",     label: "Definition of done / acceptance criteria",
      re: /\b(?:accept(?:ance|ed) criteria|definition of done|sign[- ]?off|approv(?:al|e)|handover|go[ -]?live|launch date|deliverables?|mile ?stones?)\b/i,
      ask: "What exactly has to be true for you to sign the project off as complete?" },
    { key: "revisions", label: "Revisions / ongoing support",
      re: /\b(?:revisions?|maintenance|support plan|ongoing|post[- ]launch|warranty|updates?|retainer)\b/i,
      ask: "How many revision rounds are included, and do you want ongoing maintenance or support after launch?" }
  ];

  /* ---------- 5. Main analysis ---------- */
  function analyze(raw) {
    var text = (raw || "").trim();
    if (!text) return { empty: true };

    var confirmed = [], unclear = [], notSettled = [], missing = [], questions = [];
    var seenItem = {};

    function addConfirmed(item, cite) {
      var k = item.toLowerCase();
      if (seenItem[k]) return;
      seenItem[k] = 1;
      confirmed.push({ item: item, cite: cite });
    }
    function addNotSettled(label, m, why) {
      var k = "ns:" + label.toLowerCase();
      if (seenItem[k]) return;
      seenItem[k] = 1;
      notSettled.push({
        item: label,
        term: m[0],
        cite: citeAround(text, m.index, m[0].length, 24),
        cue: why,
        ask: "You wrote “" + citeAround(text, m.index, m[0].length, 24).replace(/…/g, "").trim() +
             "” — so is " + label.toLowerCase() + " still open? Please confirm the actual answer."
      });
    }

    /* 5a. Vague terms -> Unclear */
    VAGUE_TERMS.forEach(function (v) {
      var m = text.match(v.re);
      if (m) unclear.push({ kind: "vague", term: m[0], cite: citeAround(text, m.index, m[0].length, 24), ask: v.ask });
    });

    /* 5b. Features -> Confirmed, unless the clause refuses it */
    FEATURE_KEYWORDS.forEach(function (f) {
      var m = text.match(f.re);
      if (!m) return;
      var why = negContext(text, m.index, m[0].length);
      if (why) { addNotSettled("Deliverable: " + f.label, m, why); return; }
      addConfirmed("Deliverable: " + f.label, citeAround(text, m.index, m[0].length, 24));
    });

    /* 5c. Decision areas -> Confirmed / Not settled / Missing */
    AREAS.forEach(function (a) {
      var m = text.match(a.re);
      if (!m) { missing.push({ area: a.label, key: a.key, ask: a.ask }); return; }
      var why = negContext(text, m.index, m[0].length);
      if (why) { addNotSettled(a.label, m, why); return; }
      addConfirmed(a.label, citeAround(text, m.index, m[0].length, 24));
    });

    /* 5d. Editable brief built ONLY from confirmed details */
    var summary =
      "Request received: “" + (text.length > 160 ? text.slice(0, 157) + "…" : text) + "”\n" +
      "Confirmed elements: " + (confirmed.length ? confirmed.map(function (c) { return c.item; }).join("; ") : "none stated explicitly in the request.") + "\n" +
      "Needs the client's answer: " + (missing.length ? missing.map(function (m) { return m.area; }).join("; ") : "no major gaps detected.");

    var scope = confirmed.length
      ? confirmed.map(function (c) { return "• " + c.item + " — quoted: “" + c.cite + "”"; }).join("\n")
      : "• To be confirmed";
    if (notSettled.length) {
      scope += "\n\nMentioned but refused or left open (NOT agreed):\n" +
        notSettled.map(function (n) { return "• " + n.item + " — “" + n.cite + "” — To be confirmed"; }).join("\n");
    }
    if (missing.length) {
      scope += "\n\nNot settled by the request (To be confirmed):\n" +
        missing.map(function (m) { return "• " + m.area + " — To be confirmed"; }).join("\n");
    }

    var assumptions = unclear.length
      ? unclear.map(function (u) { return "• “" + u.term + "” — needs a concrete answer: " + u.ask; }).join("\n")
      : "• No vague terms detected.";

    /* 5e. Deliverables checklist (confirmed items are tickable; open ones are not) */
    var checklist = [];
    confirmed.forEach(function (c) { checklist.push({ text: c.item, confirmed: true }); });
    notSettled.forEach(function (n) { checklist.push({ text: n.item + " — mentioned but refused/open", confirmed: false }); });
    missing.forEach(function (m) { checklist.push({ text: m.area + " — To be confirmed", confirmed: false }); });

    /* 5f. Prioritised questions: missing -> not settled -> vague -> sign-off */
    missing.forEach(function (m) { questions.push({ pri: 1, tag: "Blocks scope", text: m.ask }); });
    notSettled.forEach(function (n) { questions.push({ pri: 2, tag: "Mentioned, not settled", text: n.ask }); });
    unclear.forEach(function (u) { questions.push({ pri: 3, tag: "Vague wording", text: u.ask }); });
    if (confirmed.length) {
      var named = confirmed.slice(0, 6).map(function (c) { return c.item.replace(/^Deliverable: /, ""); });
      var more = confirmed.length - named.length;
      questions.push({ pri: 4, tag: "Confirm reading", text: "Please confirm the items we have locked as scope are correct: " +
        named.join(", ") + (more > 0 ? " (first 6 of " + confirmed.length + " — the full list is in the brief below)." : ".") });
    }
    questions.sort(function (a, b) { return a.pri - b.pri; });

    return {
      original: text,
      confirmed: confirmed,
      unclear: unclear,
      notSettled: notSettled,
      missing: missing,
      brief: { summary: summary, scope: scope, assumptions: assumptions },
      checklist: checklist,
      questions: questions
    };
  }

  /* buildBriefText(vals, checks) — checks is an optional {index: bool} map so the
     deliverables tickboxes actually change what gets sent. */
  function buildBriefText(vals, checks) {
    var out = "PROJECT BRIEF (DRAFT) — generated with BriefReady\n" +
      "=====================================================\n\n" +
      vals.summary + "\n\n" +
      "SCOPE & DELIVERABLES\n" + vals.scope + "\n";
    if (vals.checklist && vals.checklist.length) {
      out += "\nCHECKLIST\n";
      out += vals.checklist.map(function (item, i) {
        var ticked = checks ? !!checks[i] : false;
        return (ticked ? "- [x] " : "- [ ] ") + item.text + (item.confirmed ? "" : "  (open)");
      }).join("\n");
    }
    out += "\n\nASSUMPTIONS / WORDING TO CONFIRM\n" + vals.assumptions + "\n";
    return out;
  }

  function buildQuestionsText(a) {
    if (!a || !a.questions || !a.questions.length) return "No open questions — the request appears complete.";
    return "Questions for you before we start:\n\n" + a.questions.map(function (q, i) {
      return (i + 1) + ". [" + q.tag + "] " + q.text;
    }).join("\n");
  }

  root.BriefReadyCore = {
    analyze: analyze,
    buildBriefText: buildBriefText,
    buildQuestionsText: buildQuestionsText,
    negContext: negContext,
    tidyCite: tidyCite,
    LS_KEY: LS_KEY,
    VAGUE_TERMS: VAGUE_TERMS,
    FEATURE_KEYWORDS: FEATURE_KEYWORDS,
    AREAS: AREAS
  };

  /* ---------- 6. UI wiring (skipped in Node tests) ---------- */
  if (typeof document === "undefined") return;

  function $(id) { return document.getElementById(id); }
  var state = { results: null, source: "", dirty: false, checks: {} };

  function announce(msg) { var a = $("announce"); if (a) a.textContent = msg; }
  function setStale(on) {
    state.dirty = !!on;
    var f = $("staleFlag");
    if (f) f.hidden = !on;
    Array.prototype.forEach.call(document.querySelectorAll("#results [data-depends-on-results]"), function (b) {
      b.disabled = !!on;
    });
  }

  /* honest feedback: only say what we actually observed */
  function setStatus(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = "msg msg--" + (kind || "info");
    el.hidden = !text;
    /* success notes hide after 5 s; errors stay until the next action */
    clearTimeout(el.hideTimer);
    if (text && kind === "ok") el.hideTimer = setTimeout(function () { el.hidden = true; }, 5000);
  }

  function revealFallback(text) {
    $("copyFallbackWrap").hidden = false;
    var box = $("copyFallback");
    box.value = text;
    box.focus();
    box.select();
    announce("Clipboard blocked. The text is selected in the box below — press Ctrl or Command plus C.");
  }

  function copyText(text, btn, statusId) {
    var original = btn.getAttribute("data-label") || btn.textContent;
    btn.setAttribute("data-label", original);
    function settle(ok) {
      btn.textContent = ok ? "Copied ✓" : "Copy failed — text selected below";
      btn.classList.toggle("is-failed", !ok);
      setStatus(statusId, ok ? "Copied to your clipboard." : "Your browser blocked clipboard access. Select the text in the box and copy it manually.", ok ? "ok" : "error");
      announce(ok ? "Copied to clipboard." : "Copy blocked by the browser. Fallback text is selected.");
      if (!ok) revealFallback(text);
      setTimeout(function () { btn.textContent = original; btn.classList.remove("is-failed"); }, ok ? 1600 : 4000);
    }
    function legacy() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("aria-hidden", "true");
      ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      document.body.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand("copy") !== false; } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { settle(true); }, function () { settle(legacy()); });
    } else {
      settle(legacy());
    }
  }

  /* ---------- persistence (this is what main.tex:293 promised) ---------- */
  function snapshot() {
    return {
      v: 1,
      text: $("request").value,
      brief: { summary: $("briefSummary").value, scope: $("briefScope").value, assumptions: $("briefAssumptions").value },
      checks: state.checks,
      ts: Date.now()
    };
  }
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(snapshot())); return true; }
    catch (e) { return false; }
  }
  function load() {
    try { var raw = localStorage.getItem(LS_KEY); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  }
  function wipe() { try { localStorage.removeItem(LS_KEY); } catch (e) {} }

  /* ---------- render ---------- */
  function badgeRow(status, label, item, cite) {
    cite = tidyCite(cite);
    var tr = document.createElement("tr");
    var td1 = document.createElement("td");
    var b = document.createElement("span");
    b.className = "badge " + status;
    b.textContent = label;
    td1.appendChild(b);
    var td2 = document.createElement("td");
    td2.textContent = item;
    var td3 = document.createElement("td");
    td3.className = "cite";
    td3.textContent = cite;
    tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(td3);
    return tr;
  }

  function render(a) {
    if (a.empty) {
      setStatus("inputMsg", "Paste the client's actual words first — BriefReady reviews text, it does not invent it.", "error");
      $("request").setAttribute("aria-invalid", "true");
      $("request").focus();
      announce("Nothing to review yet: the request box is empty.");
      return;
    }
    setStatus("inputMsg", "", "info");
    $("request").removeAttribute("aria-invalid");
    state.results = a;
    state.source = $("request").value;
    setStale(false);

    $("emptyState").hidden = true;
    $("resultsBody").hidden = false;
    $("summaryChips").hidden = false;
    $("cCount").textContent = a.confirmed.length;
    $("uCount").textContent = a.unclear.length;
    $("nCount").textContent = a.notSettled.length;
    $("mCount").textContent = a.missing.length;
    $("originalQuote").textContent = a.original;

    var body = $("reqBody");
    body.textContent = "";
    a.confirmed.forEach(function (c) { body.appendChild(badgeRow("confirmed", "Confirmed", c.item, c.cite)); });
    a.unclear.forEach(function (u) { body.appendChild(badgeRow("unclear", "Unclear", "Vague wording: “" + u.term + "”", u.cite)); });
    a.notSettled.forEach(function (n) { body.appendChild(badgeRow("notsettled", "Not settled", n.item, "“" + n.cite + "” — refused via “" + n.cue + "”")); });
    a.missing.forEach(function (m) { body.appendChild(badgeRow("missing", "Missing", m.area, "not stated in the request")); });

    $("briefSummary").value = a.brief.summary;
    $("briefScope").value = a.brief.scope;
    $("briefAssumptions").value = a.brief.assumptions;

    /* checklist: real <label>s, state persisted, state feeds the copied brief */
    var cl = $("checklist");
    cl.textContent = "";
    a.checklist.forEach(function (item, i) {
      var li = document.createElement("li");
      var lab = document.createElement("label");
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = !!state.checks[i];
      cb.setAttribute("data-idx", i);
      var span = document.createElement("span");
      span.textContent = item.text;
      if (!item.confirmed) span.className = "tbconfirmed";
      lab.appendChild(cb); lab.appendChild(span);
      cb.addEventListener("change", function () {
        state.checks[cb.getAttribute("data-idx")] = cb.checked;
        save();
        announce(item.confirmed ? "Marked done: " + item.text : "Marked open: " + item.text);
      });
      li.appendChild(lab);
      cl.appendChild(li);
    });

    var q = $("questions");
    q.textContent = "";
    a.questions.forEach(function (item, i) {
      var li = document.createElement("li");
      var tag = document.createElement("b");
      tag.textContent = item.tag + " · ";
      var txt = document.createTextNode(item.text);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "qcopy";
      btn.textContent = "Copy";
      btn.setAttribute("aria-label", "Copy question " + (i + 1));
      btn.addEventListener("click", function () { copyText((i + 1) + ". [" + item.tag + "] " + item.text, btn, "qMsg" + i); });
      li.appendChild(tag); li.appendChild(txt); li.appendChild(btn);
      q.appendChild(li);
    });

    save();
    announce("Review complete. " + a.confirmed.length + " confirmed, " + a.unclear.length +
      " unclear, " + a.notSettled.length + " mentioned but not settled, " + a.missing.length + " missing.");
    $("results").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function scrubResults() {
    state.results = null; state.checks = {}; state.source = "";
    $("resultsBody").hidden = true;
    $("summaryChips").hidden = true;
    $("emptyState").hidden = false;
    $("reqBody").textContent = "";
    $("checklist").textContent = "";
    $("questions").textContent = "";
    $("briefSummary").value = ""; $("briefScope").value = ""; $("briefAssumptions").value = "";
    $("originalQuote").textContent = "";
    $("copyFallbackWrap").hidden = true;
    setStale(false);
    setStatus("inputMsg", "", "info");
    setStatus("briefMsg", "", "info");
    setStatus("qMsg", "", "info");
  }

  var booted = false;
  function initUI() {
    if (booted) return;   /* guards double-init: re-running this script must not bind every listener twice */
    booted = true;
    var ta = $("request");

    $("reviewBtn").addEventListener("click", function () {
      render(BriefReadyCore.analyze(ta.value));
    });

    /* the flaw this fixes: a listener whose body was `if (...) return;`.
       Now editing the request invalidates the review that no longer matches it. */
    ta.addEventListener("input", function () {
      setStatus("inputMsg", "", "info");
      ta.removeAttribute("aria-invalid");
      if (!$("resultsBody").hidden && ta.value.trim() !== state.source.trim() && state.source !== "") setStale(true);
      save();
    });

    $("clearBtn").addEventListener("click", function () {
      ta.value = "";
      scrubResults();
      wipe();
      ta.focus();
      announce("Cleared. Request box, drafted brief, checklist and saved draft are all empty.");
    });

    function briefVal() {
      return {
        summary: $("briefSummary").value,
        scope: $("briefScope").value,
        assumptions: $("briefAssumptions").value,
        checklist: state.results ? state.results.checklist : []
      };
    }

    $("copyBrief").addEventListener("click", function () {
      if (state.dirty) { announce("Results are out of date. Re-run the review before copying."); return; }
      copyText(BriefReadyCore.buildBriefText(briefVal(), state.checks), this, "briefMsg");
    });

    $("downloadMd").addEventListener("click", function () {
      try {
        var blob = new Blob([BriefReadyCore.buildBriefText(briefVal(), state.checks)], { type: "text/markdown;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url; a.download = "briefready-draft.md";
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        setStatus("briefMsg", "Downloaded briefready-draft.md to your device.", "ok");
        announce("Markdown file downloaded.");
      } catch (e) {
        setStatus("briefMsg", "Download is blocked here. Use Copy brief instead.", "error");
        announce("Download blocked. Use Copy brief instead.");
      }
    });

    $("copyQuestions").addEventListener("click", function () {
      if (state.dirty) { announce("Results are out of date. Re-run the review before copying."); return; }
      copyText(BriefReadyCore.buildQuestionsText(state.results), this, "qMsg");
    });

    /* brief edits are persisted too */
    ["briefSummary", "briefScope", "briefAssumptions"].forEach(function (id) {
      $(id).addEventListener("input", save);
    });

    /* restore the draft this device was working on */
    var saved = load();
    if (saved && saved.text && saved.text.trim()) {
      ta.value = saved.text;
      render(BriefReadyCore.analyze(saved.text));
      if (saved.brief) {
        $("briefSummary").value = saved.brief.summary || $("briefSummary").value;
        $("briefScope").value = saved.brief.scope || $("briefScope").value;
        $("briefAssumptions").value = saved.brief.assumptions || $("briefAssumptions").value;
      }
      state.checks = saved.checks || {};
      setStatus("inputMsg", "Draft restored from this device (saved locally, never uploaded). Press Clear to start fresh.", "info");
    } else {
      ta.focus();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initUI);
  } else {
    initUI();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
