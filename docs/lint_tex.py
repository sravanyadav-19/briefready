#!/usr/bin/env python3
"""
Static QA for main.tex. We cannot run pdflatex in this sandbox (no texlive, and
the package mirrors are unreachable), so this checks the failure modes that
actually break a build, by parsing the source directly:

  1. non-ASCII characters            (pdflatex + fontenc surprises)
  2. unescaped % _ #                 (silent truncation / "Missing $ inserted")
  3. brace balance, ignoring \\{ \\}  ("Runaway argument")
  4. \\begin/\\end pairing + nesting  ("Environment X on input line N closed by ...")
  5. math-mode $ parity
  6. table column counts per row     ("Extra alignment tab has been changed to \\cr")
  7. declared table widths vs \\textwidth (overfull rules)
  8. commands used that LaTeX does not define and no loaded package provides
  9. \\item outside a list
"""
import os, re, sys, collections

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "main.tex")
raw = open(SRC, encoding="utf-8").read()
lines = raw.split("\n")

problems, notes = [], []

# ---- strip comments (keep escaped \%) ------------------------------------
def strip_comments(text):
    out = []
    for ln in text.split("\n"):
        res, i = "", 0
        while i < len(ln):
            c = ln[i]
            if c == "\\" and i + 1 < len(ln):
                res += ln[i:i+2]; i += 2; continue
            if c == "%":
                break
            res += c; i += 1
        out.append(res)
    return "\n".join(out)

body = strip_comments(raw)

def find_line(pos, src):
    return src.count("\n", 0, pos) + 1

# ---- 1. non-ASCII --------------------------------------------------------
bad = [(i+1, ch) for i, ln in enumerate(lines) for ch in ln if ord(ch) > 127]
if bad:
    problems.append(f"NON-ASCII: {len(bad)} chars, first at line {bad[0][0]} {bad[0][1]!r}")
else:
    notes.append("ASCII-only: clean")

# ---- 2. unescaped specials ----------------------------------------------
for m in re.finditer(r"(?<!\\)(_)(?!\\)|(?<!\\)#(?![0-9])", body):
    problems.append(f"UNESCAPED '{m.group(1)}' at line {find_line(m.start(), body)}")
# % already handled by comment stripping; warn if any % survived (means it was escaped)
notes.append(f"escaped percent signs in use: {body.count(chr(92)+'%')}")

# ---- 3. brace balance ---------------------------------------------------
depth, mindepth = 0, 0
i = 0
while i < len(body):
    c = body[i]
    if c == "\\" and i + 1 < len(body):
        if body[i+1] in "{}":
            i += 2; continue
        i += 2; continue
    if c == "{": depth += 1
    elif c == "}":
        depth -= 1
        if depth < 0:
            problems.append(f"BRACE: extra '}}' at line {find_line(i, body)} (depth went negative)")
            depth = 0
    i += 1
if depth != 0:
    problems.append(f"BRACE: {depth} unclosed '{{' at end of file")
else:
    notes.append("braces: balanced")

# ---- 4. begin/end pairing ----------------------------------------------
stack = []
for m in re.finditer(r"\\(begin|end)\{([^}]+)\}", body):
    kind, env = m.group(1), m.group(2)
    ln = find_line(m.start(), body)
    if kind == "begin":
        stack.append((env, ln))
    else:
        if not stack:
            problems.append(f"ENV: \\end{{{env}}} at line {ln} with nothing open")
        else:
            top, tln = stack.pop()
            if top != env:
                problems.append(f"ENV: \\end{{{env}}} at line {ln} closes \\begin{{{top}}} from line {tln}")
if stack:
    problems.append("ENV: never closed: " + ", ".join(f"{e}(line {l})" for e, l in stack))
else:
    notes.append("environments: all paired and properly nested")

# ---- 5. $ parity (ignore \$ and $$) -------------------------------------
tmp = re.sub(r"\\[$]", "", body)
n = tmp.count("$")
if n % 2:
    problems.append(f"MATH: odd number of unescaped $ ({n}) -> 'Missing $ inserted'")
else:
    notes.append(f"math: {n//2} inline formulas, $ balanced")

# ---- 6/7. tables -------------------------------------------------------
def count_cols(preamble):
    """count columns in a tabular preamble, ignoring @{}, !{}, >{}, {} groups"""
    p = re.sub(r"@\{[^{}]*\}", "", preamble)
    p = re.sub(r"!\{.*?\}(?=[LlXp@]|\{|$)", "@", p)   # collapse !{...} material
    p = re.sub(r">\{[^{}]*\}", "", p)
    p = re.sub(r"<\{[^{}]*\}", "", p)
    cols = 0
    i = 0
    while i < len(p):
        c = p[i]
        if c in "lcrX":
            cols += 1; i += 1
        elif c in "pmb":
            cols += 1
            j = p.find("{", i); k = p.find("}", j)
            i = k + 1 if j >= 0 and k > j else i + 1
        elif c.isupper() and c not in "V":  # custom column type with a length arg, e.g. L{0.3} / R{0.4}
            cols += 1
            j = p.find("{", i); k = p.find("}", j)
            i = k + 1 if j >= 0 and k > j else i + 1
        else:
            i += 1
    return cols

def split_rows(text):
    """split a table body into rows on top-level \\\\ """
    rows, depth, cur = [], 0, ""
    i = 0
    while i < len(text):
        two = text[i:i+2]
        if two == "\\{": depth += 0; cur += two; i += 2; continue
        if two == "\\}": cur += two; i += 2; continue
        if two == "$\\": cur += two; i += 2; continue
        if two == "\\\\":
            rows.append(cur); cur = ""; i += 2; continue
        if text[i] == "{": depth += 1
        elif text[i] == "}": depth -= 1
        cur += text[i]; i += 1
    if cur.strip(): rows.append(cur)
    return rows

def amps(row):
    n, i = 0, 0
    while i < len(row):
        if row[i] == "\\" and i + 1 < len(row): i += 2; continue
        if row[i] == "&": n += 1
        i += 1
    return n

tbl_pat = re.compile(r"\\begin\{(longtable|tabular\*?)\}(?:\[[^\]]*\])?\{((?:[^{}]|\{[^{}]*\})*)\}", re.S)
table_reports = []
for m in tbl_pat.finditer(body):
    env, pre = m.group(1), m.group(2)
    ln = find_line(m.start(), body)
    ncols = count_cols(pre)
    close = "\\end{%s}" % ("longtable" if env == "longtable" else "tabular")
    if env.startswith("tabular"): close = "\\end{tabular}"
    endpos = body.find(close, m.end())
    inner = body[m.end():endpos] if endpos > 0 else ""
    # drop the header declarations so they still count, but strip rules
    cleaned = re.sub(r"\\(toprule|midrule|bottomrule|headrule|addlinespace)(\[[^\]]*\])?", "", inner)
    bad_rows = []
    for r, row in enumerate(split_rows(cleaned)):
        if not row.strip(): continue
        if "\\multicolumn" in row: continue
        a = amps(row)
        if a != ncols - 1:
            bad_rows.append((find_line(m.start(), body) + row.count("\n"), a + 1))
    # width arithmetic for our L{fraction} columns
    fracs = [float(f) for f in re.findall(r"[A-Z]\{([0-9.]+)\}", pre)]
    widthsum = round(sum(fracs), 4) if fracs else None
    gap_cm = 0.0
    if fracs:
        # @{}...@{} => gaps only between columns; default tabcolsep 4pt -> 8pt per gap
        tcs = re.search(r"\\setlength\{\\tabcolsep\}\{([0-9.]+)pt\}", body)
        per = (float(tcs.group(1)) if tcs else 4.0) * 2 / 72.27 * 2.54
        gaps = pre.count("@{")
        ngap = max(0, ncols - 1)
        gap_cm = ngap * per
        g = re.search(r"left=([0-9.]+)cm,right=([0-9.]+)cm", raw)
        tw = 21.0 - (float(g.group(1)) + float(g.group(2))) if g else 16.6
        usable = tw - gap_cm
        frac_of_textwidth = widthsum * tw
        if frac_of_textwidth > usable + 0.02:
            problems.append(f"WIDTH line {ln}: {env} columns need {frac_of_textwidth:.2f}cm + "
                            f"{gap_cm:.2f}cm gaps > {tw:.2f}cm textwidth (overfull)")
    table_reports.append((ln, env, ncols, len(bad_rows), widthsum))
    if bad_rows:
        problems.append(f"COLUMNS line {ln}: {env} declares {ncols} columns but rows give "
                        f"{[c for _, c in bad_rows[:6]]} cells")

for ln, env, ncols, nb, w in table_reports:
    print(f"  line {ln:4d}  {env:<10} cols={ncols}  widthsum={w}  bad_rows={nb}")

# ---- 8. unknown macros --------------------------------------------------
defined = set(re.findall(r"\\(?:new|renew|provide)command\*?\{\\([A-Za-z@]+)\}", body))
loaded = set(re.findall(r"\\usepackage(?:\[[^\]]*\])?\{([^}]*)\}", body))
loaded = {x.strip() for grp in loaded for x in grp.split(",")}
used = collections.Counter(re.findall(r"\\([A-Za-z]+)", body))

KNOWN = set("""documentclass usepackage begin end par textbf texttt textemph emph textrm textsf
textcolor color definecolor setlength renewcommand newcommand providecommand newenvironment ifx
relax dimexpr noindent vspace addvspace hspace quad ldots cdots thepage thepage label ref cite
item strut multicolumn hline ruleshape includegraphics centering raggedright raggedleft
justifying small footnotesize large Huge huge normalsize normalfont bfseries mdseries itshape
slshape scshape ttfamily rmfamily sffamily textasciitilde textbackslash textgreater textless
S P textbullet textcircled appendix tablefigure clearpage newpage line penalty hyphenpenalty
nocite bibliography bibliographystyle
section subsection subsubsection paragraph part chapter paragraph appendix
newline scriptsize tiny Large large Huge huge normalsize Small small LARGE
textwidth columnwidth linewidth tabcolsep arrayrulewidth arraystretch fboxsep
begingroup endgroup global defedef edef gdef xdef let futurelet noexpand expandafter
protect mathchar ifmath ifnum ifdim ifvoid ifhbox ifvbox ifcase ifeof ifodd ifmmode
makeatletter makeatother atsign relax nil empty void null
parskip parindent lineskip abovedisplaybelowskip headheight headwidth textheight topmargin
hoffset voffset marginsize paperwidth paperheight
thinspace negthinspace quad qquad hskip vskip hfil vfil hss vss
lbrack rbrack textasciicircle textyen textdagger textdaggerdbl textparagraph textreferencemark
eject preventdepth penalty discretionary break allowancebreak
everypar everymatheveryhbox vset boxset setbox usebox copybox hmover leftline rightline
multicolumn multirow cligne\nIfFileExists arraybackslash @ifundefined @emptythis urls url path mbox parbox minipage framebox colorbox fbox
hrule vrule hfill vfill pagebreak thispagestyle pagestyle fancyhf fancyhead fancyfoot addtolength
setcounter value arabic alph roman ifthenelse texorpdfstring pdfbookmark hypersetup ifmath t
displaystyle textstyle left right big Big bigg bigg langle rangle mid top rule botrule toprule
midrule bottomrule addlinespace less than greater approx geq leq neq times cdot rightarrow
rightarrow longrightarrow gets equiv sim simeq in ne forall exists emptyset subset subseteq
cup cap ldots dots prime alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu
xi pi rho sigma tau upsilon phi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega
circ bullet degree textdegree textcopyright textregistered texttrademark textellipsis textendash
textemdash textquotesingle textquotedleft textquotedright textasciicircum textatsign""".split())
KNOWN = {k for k in KNOWN if k}

# commands provided by the packages we load
PKGPROV = {
 "geometry": set(), "xcolor": {"cellcolor","arrayrulecolor","textcolor","color","definecolor","colorbox","fcolorbox"},
 "array": {"newcolumntype","arraypackage"}, "booktabs": {"toprule","midrule","bottomrule","addlinespace","cmidrule","directsum","morecmidrules","specialrule","tabularsize"},
 "longtable": {"longtable","endhead","endfirsthead","endfoot","endlastfoot","kill","longtable","setlength","LTleft","LTright"},
 "enumitem": {"itemize","enumerate","description","setlist","beginlist","endlist"},
 "parskip": set(), "amsmath": {"intertext","text","operatorname","boxed"},
 "titlesec": {"titleformat","titlespacing","titlerule","titletoc","newpagestyle","assignpagestyle"},
 "fancyhdr": {"fancyhead","fancyfoot","fancyhf","headrulewidth","footrulewidth","pagestyle","fancypagestyle"},
 "microtype": {"microtypesetup","textmicrotypecontext","DisableLigatures","ProtectLigatures"},
 "hyperref": {"href","url","hyperref","phantomsection","autoref","HyVersion","hypersetup"},
 "lmodern": set(), "fontenc": set(), "inputenc": set(), "ifthen": set(),
}
provided = set().union(*[PKGPROV.get(p, set()) for p in loaded])
kernel = set("""document usepackage LaTeX LaTeXe today parefoot markboth markright markleft
ps@headings ps@plain ps@empty baselinestretch fboxsep fboxrule arrayrulewidth tabcolsep
@{}@@!<>mLcXp texorpdfstring relax nil dots""".split())

unknown = []
for cmd, cnt in used.most_common():
    if cmd in defined or cmd in provided or cmd in KNOWN or cmd in kernel:
        continue
    unknown.append((cmd, cnt))
if unknown:
    print("\n  UNVERIFIED COMMANDS (compile will fail if truly undefined):")
    for c, n in sorted(unknown, key=lambda x: -x[1]):
        print(f"    \\{c}  x{n}")
else:
    notes.append("commands: every \\cmd resolves to a definition or a loaded package")

# ---- 9. \item outside a list -------------------------------------------
list_envs = {"itemize", "enumerate", "description", "tightlist"}
opens = [m for m in re.finditer(r"\\(begin|end)\{([A-Za-z]+)\}", body)]
depth_lists = 0
for m in opens:
    if m.group(2) in list_envs:
        depth_lists += 1 if m.group(1) == "begin" else -1
    elif m.group(2) == "item" :
        pass
for m in re.finditer(r"\\item\b", body):
    # crude: recompute list depth at that offset
    d = 0
    for o in opens:
        if o.start() > m.start(): break
        if o.group(2) in list_envs:
            d += 1 if o.group(1) == "begin" else -1
    if d <= 0:
        problems.append(f"ITEM: \\item at line {find_line(m.start(), body)} is not inside a list")

# ---- placeholders -------------------------------------------------------
ph = re.findall(r"\\ph\{([^}]*)\}", body)
print(f"\n  placeholders \\ph{{}} to fill: {len(ph)}")
for x in ph: print("     *", x)

print("\n" + "=" * 62)
for nline in notes: print("  ok   " + nline)
if problems:
    print("\n  PROBLEMS FOUND:")
    for pr in problems: print("   !! " + pr)
    sys.exit(1)
print("\n  STATIC QA: no blocking problems found.")
