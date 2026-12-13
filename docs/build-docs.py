#!/usr/bin/env python3
"""Build docs/index.html (the one-pager) from the model, and docs/start.html, which forwards to the walkthrough on copaceticsolutions.org.

    python3 docs/build-docs.py

Value streams and principles come from data-model/ideal-model.json; prompts from recipes/*.md. Styling is a small set of
tokens on :root so the shared design system can replace it.
"""
import json, re, html, pathlib
here = pathlib.Path(__file__).parent
root = here.parent
m = json.loads((root / "data-model" / "ideal-model.json").read_text())
E = lambda s: html.escape(str(s), quote=True)
REPO = "https://github.com/bennybmov/open-grantmaking"
BLUEPRINT = "../blueprint/grantmaking-blueprint.html"

def prompt(name):
    t = (root / "recipes" / name).read_text()
    return t.split("<!-- prompt -->")[1].split("<!-- /prompt -->")[0].strip()

# Colours, type and spacing come from the Copacetic design system tokens, read from the app's synced copy at build time.
DS_CSS = (root / "app/public/design-system/design-system.css").read_text()
TOKENS = re.search(r":root\{--cds-colour-ink:[^}]*\}", DS_CSS).group(0)
CSS = TOKENS + """
:root{--bg:var(--cds-colour-white);--surface:var(--cds-colour-surface);--ink:var(--cds-colour-ink);--ink-2:var(--cds-colour-ink-secondary);--line:var(--cds-colour-line);
  --brand:var(--cds-colour-brand);--brand-tint:var(--cds-colour-brand-tint);--brand-ink:var(--cds-colour-white);--head:var(--cds-colour-white);--head-ink:var(--cds-colour-ink);
  --focus:var(--cds-colour-focus);--font:var(--cds-font-family);--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;--r:var(--cds-radius)}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 var(--font)}
a{color:var(--brand)} a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid var(--focus);outline-offset:1px}
.wrap{max-width:1240px;margin:0 auto;padding:0 max(16px,env(safe-area-inset-left,0px))}
header.top{background:var(--head);color:var(--head-ink);padding:var(--cds-space-5) 0 var(--cds-space-4);border-bottom:var(--cds-line-width) solid var(--line)}
header.top .org{display:inline-block;margin-bottom:var(--cds-space-3);padding:2px var(--cds-space-2);border-radius:var(--r);background:var(--brand);color:var(--brand-ink);font-size:var(--cds-font-size-s);font-weight:700;letter-spacing:.04em}
header.top h1{margin:0 0 6px;font-size:clamp(1.8rem,4vw,2.6rem);line-height:1.1}
header.top p{margin:0;font-size:clamp(1.05rem,2vw,1.3rem);max-width:46ch;color:var(--ink-2)}
header.top nav{margin-top:18px;display:flex;flex-wrap:wrap;gap:8px 18px}
header.top nav a{color:var(--cds-colour-link);font-weight:700}
section{padding:32px 0;border-bottom:1px solid var(--line)}
h2{font-size:1.45rem;margin:0 0 12px} h3{font-size:1.1rem;margin:0 0 6px}
.big{font-size:clamp(1.15rem,2.2vw,1.4rem);line-height:1.4;margin:0;max-width:60ch}
.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(230px,1fr))}
.card{background:var(--surface);border:var(--cds-line-width) solid var(--line);border-radius:var(--r);padding:16px 18px}
.card p{margin:0;color:var(--ink-2)}
.chevs{list-style:none;margin:0;padding:0;display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px}
.chev{display:flex;flex-direction:column;justify-content:center;min-height:56px;padding:8px 26px 8px 32px;background:var(--cds-colour-neutral-tint);color:var(--ink);font-weight:700;
  clip-path:polygon(0 0,calc(100% - 18px) 0,100% 50%,calc(100% - 18px) 100%,0 100%,18px 50%)}
.chevs li:first-child .chev{clip-path:polygon(0 0,calc(100% - 18px) 0,100% 50%,calc(100% - 18px) 100%,0 100%);padding-left:18px}
.chevs li:last-child .chev{background:var(--brand);color:var(--brand-ink)}
.chevs li:last-child .result{color:inherit;text-decoration:underline}
.chev small{font-weight:400;font-size:13px;opacity:.85}
.stream{display:grid;grid-template-columns:170px 1fr;gap:12px;align-items:center;margin-bottom:10px}
.stream .nm{font-weight:700}.stream .nm span{display:block;font-weight:400;color:var(--ink-2);font-size:14px}
.stream .chev{min-height:42px;font-size:14px}
.steps .chev{min-height:84px;font-size:1.1rem}
.steps .chevs li:last-child .result{color:inherit;text-decoration:underline}
.chev small{font-size:14px}
.result{display:inline-block;margin-top:4px;font-size:14px;font-weight:700;color:var(--brand)}
.core{display:grid;grid-template-columns:210px 1fr 210px;gap:12px;align-items:stretch}
.core .card h3{margin-bottom:8px}.core ul{margin:0;padding-left:1.1em;color:var(--ink-2)}
.core .middle{border:2px solid var(--brand);background:var(--bg)}
.principles{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));margin-top:12px}
.principles div{font-size:14px;color:var(--ink-2)} .principles strong{display:block;color:var(--ink);font-size:15px}
.panel{border:var(--cds-line-width) solid var(--line);border-radius:var(--r);padding:20px;margin-top:16px}
.panel h3{font-size:1.25rem}
form .row{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px 16px;margin:10px 0 16px}
label{display:block;font-weight:700;font-size:14px;margin-bottom:4px}
label span{font-weight:400;color:var(--ink-2)}
input,select,textarea{font:inherit;width:100%;padding:8px 10px;border:2px solid var(--cds-colour-line-strong);border-radius:var(--r);background:var(--bg);color:var(--ink)}
textarea{min-height:64px}
fieldset{border:0;padding:0;margin:0 0 8px} legend{font-weight:700;font-size:1.05rem;margin-bottom:4px;padding:0}
.check{display:flex;gap:10px;align-items:flex-start;margin:6px 0}.check input{width:auto;margin-top:5px}
.prompt{position:relative;margin-top:10px}
.prompt pre{white-space:pre-wrap;background:var(--surface);border:var(--cds-line-width) solid var(--line);border-radius:var(--r);padding:16px;font:13px/1.55 var(--mono);margin:0;max-height:420px;overflow:auto}
.btn{font:inherit;font-weight:700;border:0;border-radius:var(--r);padding:10px 16px;background:var(--brand);color:var(--brand-ink);cursor:pointer}
.btn.ghost{background:transparent;color:var(--ink);border:2px solid var(--ink)}
.copy{position:absolute;top:8px;right:8px;padding:6px 12px;font-size:14px}
code{font:13px var(--mono);background:var(--surface);padding:1px 5px;border-radius:4px}
pre.cmd{background:var(--surface);padding:12px 14px;border-radius:var(--r);font:13px var(--mono);overflow-x:auto;margin:8px 0}
.box{list-style:none;padding:0;margin:0;display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(230px,1fr))}
.box li{background:var(--surface);border:var(--cds-line-width) solid var(--line);border-radius:var(--r);padding:12px 14px;color:var(--ink-2)} .box strong{display:block;color:var(--ink)}
footer{padding:24px 0 40px;color:var(--ink-2);font-size:14px}
@media (max-width:760px){.stream{grid-template-columns:1fr}.core{grid-template-columns:1fr}.chevs{grid-auto-flow:row}
  .chev,.chevs li:first-child .chev{clip-path:polygon(0 0,100% 0,100% calc(100% - 10px),50% 100%,0 calc(100% - 10px));padding:10px 14px 18px}}
"""

def page(title, desc, body, script="", head=""):
    return (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{E(title)}</title><meta name="description" content="{E(desc)}"><style>{CSS}</style>{head}</head><body>{body}'
            f'<footer><div class="wrap">Open Grantmaking · MIT license · model v{E(m["version"])} · <a href="{REPO}">{REPO.replace("https://", "")}</a></div></footer>'
            + (f"<script>{script}</script>" if script else "") + "</body></html>")

def streams(compact=False):
    out = []
    for v in m["valueStreams"]:
        steps = "".join(f'<li><span class="chev">{E(a)}</span></li>' for a, _ in v["steps"])
        out.append(f'<div class="stream"><div class="nm">{E(v["name"])}<span>{E(v["from"])} to {E(v["to"])}</span></div><ol class="chevs">{steps}</ol></div>')
    return "".join(out)

import sys
sys.path.insert(0, str(root / "blueprint"))
from content import STEPS  # one home for the three steps, shared with the blueprint
def steps_bar(link=False):
    li = "".join(f'<li><{"a href=#step-%d" % (i + 1) if link else "span"} class="chev" style="text-decoration:none;color:inherit">{i + 1}. {E(a)}<small>{E(b)}</small><span class="result">{E(r)}</span></{"a" if link else "span"}></li>' for i, (a, b, r) in enumerate(STEPS))
    return f'<ol class="chevs steps">{li}</ol>'

WALK = "https://copaceticsolutions.org/projects/open-source-grantmaking/"  # the setup walkthrough lives on the Copacetic site
# ---------- one-pager ----------
counts = (len(m["objects"]), len(m["junctions"]))
one = f'''<header class="top"><div class="wrap"><span class="org">Open source</span><h1>Open Grantmaking</h1><p>An open source, full grantmaking system. Free to use and yours to shape.</p>
<nav><a href="{WALK}">Start here</a><a href="{BLUEPRINT}">Blueprint</a><a href="{REPO}">Code</a></nav></div></header><main class="wrap">
<section><h2>The problem</h2><p class="big">Grantmakers spend tens to hundreds of thousands of dollars a year on subscriptions to Salesforce, Fluxx and similar systems, then often as much again on consultants to fit them to their work.</p>
<p class="big" style="margin-top:12px">All of that money serves one job: running the core grantmaking processes, with room to work their own way and one consistent base of data to learn from.</p></section>
<section><h2>What we&rsquo;re building</h2><p class="big">One shared core every funder runs on, and a custom suit for each one.</p>
<div class="grid" style="margin-top:16px"><div class="card"><h3>The core</h3><p>A data model, a database that enforces its rules, connections to your systems and the screens your staff, board, reviewers and grantees use.</p></div>
<div class="card"><h3>Your specifics</h3><p>Your mission, process, strategy and words, held as configuration. Change them without a developer.</p></div>
<div class="card"><h3>Your tools</h3><p>Google or Microsoft, your accounting system, e-signature, storage and HR, switched on as connections.</p></div>
<div class="card"><h3>Your AI tool</h3><p>Claude Code or Codex reads the project&rsquo;s instructions and does the setup, configuration and migration with you.</p></div></div></section>
<section><h2>Built around five core processes</h2>{streams()}</section>
<section><h2>Three steps from your current system</h2>{steps_bar()}<p style="margin-top:14px"><a class="btn" href="{WALK}" style="text-decoration:none;display:inline-block">Start here</a></p></section>
<section><h2>What&rsquo;s in the box</h2><ul class="box">
<li><strong>The data model</strong>{counts[0]} objects and {counts[1]} junctions, with Candid PCS, NTEE, IRS and ISO code sets built in</li>
<li><strong>A database with rules</strong>Stage checks, payment gates, locked agreements and a full audit trail, enforced in PostgreSQL</li>
<li><strong>Connections</strong>Sign-in, HR, accounting, payments, email, storage, e-signature, public 990 data and sanctions checks</li>
<li><strong>The app</strong>Staff workspace, board docket, reviewer and advisor views, and an applicant and grantee portal</li>
<li><strong>Two sample funders</strong>One runs open calls with board approval; one is trust-based and invite only. Same core, different suits</li>
<li><strong>MIT license</strong>Change it freely and run it yourself. The software costs nothing; you pay for hosting and your AI tool</li></ul></section></main>'''

# start.html only forwards old links to the walkthrough
(here / "index.html").write_text(page("Open Grantmaking", "An open source, full grantmaking system: one shared core, a custom suit for each funder.", one))
(here / "start.html").write_text(f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Open Grantmaking: Start</title><meta http-equiv="refresh" content="0; url={WALK}"><link rel="canonical" href="{WALK}"></head><body><p><a href="{WALK}">Start the walkthrough</a></p></body></html>\n')
print("docs/index.html and docs/start.html written")
