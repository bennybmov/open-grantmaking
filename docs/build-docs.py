#!/usr/bin/env python3
"""Build docs/index.html (the one-pager) and docs/start.html (the three steps) from the model and the recipes.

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

# ---------- one-pager ----------
counts = (len(m["objects"]), len(m["junctions"]))
one = f'''<header class="top"><div class="wrap"><span class="org">Open source</span><h1>Open Grantmaking</h1><p>An open source, full grantmaking system. Free to use and yours to shape.</p>
<nav><a href="start.html">Start here</a><a href="{BLUEPRINT}">Blueprint</a><a href="{REPO}">Code</a></nav></div></header><main class="wrap">
<section><h2>The problem</h2><p class="big">Grantmakers spend tens to hundreds of thousands of dollars a year on subscriptions to Salesforce, Fluxx and similar systems, then often as much again on consultants to fit them to their work.</p>
<p class="big" style="margin-top:12px">All of that money serves one job: running the core grantmaking processes, with room to work their own way and one consistent base of data to learn from.</p></section>
<section><h2>What we&rsquo;re building</h2><p class="big">One shared core every funder runs on, and a custom suit for each one.</p>
<div class="grid" style="margin-top:16px"><div class="card"><h3>The core</h3><p>A data model, a database that enforces its rules, connections to your systems and the screens your staff, board, reviewers and grantees use.</p></div>
<div class="card"><h3>Your specifics</h3><p>Your mission, process, strategy and words, held as configuration. Change them without a developer.</p></div>
<div class="card"><h3>Your tools</h3><p>Google or Microsoft, your accounting system, e-signature, storage and HR, switched on as connections.</p></div>
<div class="card"><h3>Your AI tool</h3><p>Claude Code or Codex reads the project&rsquo;s instructions and does the setup, configuration and migration with you.</p></div></div></section>
<section><h2>Built around five core processes</h2>{streams()}</section>
<section><h2>Three steps from your current system</h2>{steps_bar()}<p style="margin-top:14px"><a class="btn" href="start.html" style="text-decoration:none;display:inline-block">Start here</a></p></section>
<section><h2>What&rsquo;s in the box</h2><ul class="box">
<li><strong>The data model</strong>{counts[0]} objects and {counts[1]} junctions, with Candid PCS, NTEE, IRS and ISO code sets built in</li>
<li><strong>A database with rules</strong>Stage checks, payment gates, locked agreements and a full audit trail, enforced in PostgreSQL</li>
<li><strong>Connections</strong>Sign-in, HR, accounting, payments, email, storage, e-signature, public 990 data and sanctions checks</li>
<li><strong>The app</strong>Staff workspace, board docket, reviewer and advisor views, and an applicant and grantee portal</li>
<li><strong>Two sample funders</strong>One runs open calls with board approval; one is trust-based and invite only. Same core, different suits</li>
<li><strong>MIT license</strong>Change it freely and run it yourself. The software costs nothing; you pay for hosting and your AI tool</li></ul></section></main>'''

# ---------- start page ----------
P1, P2 = prompt("1-build-your-instance.md"), prompt("2-bring-your-data.md")
PR = m["principles"]
pick = [p for p in PR if p[0] in ("The value stream is the center", "Same core, custom suit", "One home per meaning", "Machines propose, people decide")]
# The walkthrough uses this site's own look: header, chevrons, cards, buttons, prompt boxes.
TRAINING = {"Claude Code": "https://code.claude.com/docs/en/quickstart", "Codex": "https://developers.openai.com/codex/quickstart"}  # swap for our own training when it exists
INSTALL = {"Claude Code": "https://claude.ai/download", "Codex": "https://developers.openai.com/codex/app"}
# Test organizations: an email at one of these domains skips the IRS lookup, so the walkthrough can be tried end to end.
TEST_ORGS = {"copaceticsolutions.org": {"name": "Copacetic Solutions", "city": "", "state": "", "ein": "", "domain": "copaceticsolutions.org", "test": True}}
STAGES = ["Your foundation", "Your tools", "Your AI tool", "Your recipes"]
GOAL = STEPS[2][2]
MINI = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" style="vertical-align:-3px;margin-right:6px"><circle cx="10" cy="10" r="9" fill="none" stroke="#fff" stroke-width="1.5"/><circle cx="10" cy="10" r="5.5" fill="none" stroke="#fff" stroke-width="1.5"/><circle cx="10" cy="10" r="2.5" fill="#fff"/></svg>'  # the last chevron is the destination, as everywhere else on the site

def sel(i, label, opts):
    return f'<div><label for="{i}">{label}</label><select id="{i}">' + "".join(f"<option>{E(o)}</option>" for o in opts) + "</select></div>"

def picks(name, items):
    return ('<div class="picks">' + "".join(f'<label class="card pick"><input type="radio" name="{name}" value="{E(v)}"><span><strong>{t}</strong>'
            + (f'<small>{h}</small>' if h else "") + "</span></label>" for v, t, h in items) + "</div>")

def screen(key, stage, title, body):
    return f'<div class="scr" data-key="{key}" data-stage="{stage}" hidden><h2 tabindex="-1">{E(title)}</h2>{body}</div>'

screens = "".join([
    screen("org", 0, "Is this your foundation?", '<div id="org-box"></div>'),
    screen("tools", 1, "Which tools do you use?", '<form class="wform" onsubmit="return false"><div class="row">' + "".join(sel(i, l, o) for i, l, o in [
        ("suite", "Office suite", ["Google Workspace", "Microsoft 365"]),
        ("accounting", "Accounting", ["QuickBooks Online", "Xero", "Sage Intacct", "NetSuite", "Other", "None"]),
        ("payments", "Payments", ["BILL", "Bank payment file", "Checks from accounting", "Other"]),
        ("esign", "E-signature", ["DocuSign", "Dropbox Sign", "Adobe Acrobat Sign", "None"]),
        ("hr", "HR", ["None", "BambooHR", "Rippling", "Gusto", "Workday", "ADP", "Other"])]) + "</div></form>"),
    screen("builder", 2, "Have you used Claude Code or Codex?", f'''<fieldset><legend>Which one will you use?</legend>
{picks("ai", [("Claude Code", "Claude Code", "Comes with the Claude desktop app"), ("Codex", "Codex", "Comes with the Codex app")])}</fieldset>
<fieldset><legend>How well do you know it?</legend>
{picks("xp", [("regular", "I use it regularly", ""), ("new", "It&rsquo;s installed, but I&rsquo;m new to it", ""), ("none", "Not yet", "")])}</fieldset>
<div id="xp-help"></div>'''),
    screen("recipes", 3, "Your recipes are ready", f'''<p class="note">Open <span class="ai-name">Claude Code</span> now. You&rsquo;ll paste two prompts into it.</p>
<h3>1. Get the code</h3><pre class="cmd">git clone {REPO}.git</pre><p>Or <a href="{REPO}/archive/refs/heads/main.zip">download it as a zip</a> and unzip it.</p>
<h3>2. Open the folder in <span class="ai-name">Claude Code</span> and paste recipe 1</h3><p>It installs what&rsquo;s missing, shows you the sample instance, then builds yours.</p>
<div class="prompt"><button type="button" class="btn copy" data-copy="p1">Copy</button><pre id="p1"></pre></div><p class="result">Result: {E(STEPS[1][2]).lower()}</p>
<h3>3. Send in your data and paste recipe 2</h3><p>Your AI tool tells you exactly what to export from your current system. Put the files in the <code>imports</code> folder (they never leave your computer), then paste recipe 2 in the same session.</p>
<div class="prompt"><button type="button" class="btn copy" data-copy="p2">Copy</button><pre id="p2"></pre></div><p class="result">Result: {E(STEPS[2][2]).lower()}</p>'''),
])

track = ("".join(f'<li data-stage="{n}"><span class="chev">{n + 1}. {E(s)}<small></small></span></li>' for n, s in enumerate(STAGES))
         + f'<li class="goal"><span class="chev"><span>{MINI}By the end</span><small>{E(GOAL)}</small></span></li>')

start = f'''<header class="top"><div class="wrap"><span class="org">Open source</span><h1>Open Grantmaking</h1><p>Set up your grants management system and move off your current one, in three steps.</p>
<nav><a href="index.html">What this is</a><a href="{BLUEPRINT}">Blueprint</a><a href="{REPO}">Code</a></nav></div></header><main class="wrap">
<section><h2>One core, your suit</h2><div class="core">
<div class="card"><h3>You bring your specifics</h3><ul><li>Mission and strategic areas</li><li>Process: stages, reviews, approvals</li><li>Your words for things</li><li>Your forms and messages</li></ul></div>
<div class="card middle"><h3>The core: five value streams</h3>{streams()}</div>
<div class="card"><h3>You bring your tools</h3><ul><li>Google or Microsoft</li><li>Accounting and payments</li><li>E-signature and storage</li><li>HR and sign-in</li></ul></div></div>
<div class="principles">{"".join(f"<div><strong>{E(h)}</strong>{E(b)}</div>" for h, b in pick)}</div></section>
<section><h2>Three steps</h2>{steps_bar(link=True)}

<div class="panel" id="step-1"><h3>1. Your current stuff</h3>
<form id="start-form" class="og-start" novalidate><label for="email">Your work email</label><div class="og-go"><input id="email" type="email" autocomplete="email" placeholder="you@yourfoundation.org"><button class="btn" type="submit">Start</button></div>
<p class="og-err" id="email-err" hidden>Enter an email address like name@yourfoundation.org</p>
<p id="resume" hidden style="margin:8px 0 0"><a href="#" id="resume-btn">Pick up where you left off</a></p></form></div>

<div class="panel" id="step-2"><h3>2. Pull down and run</h3>
<p>Get the code into a folder on your computer:</p><pre class="cmd">git clone {REPO}.git</pre>
<p>Or <a href="{REPO}/archive/refs/heads/main.zip">download it as a zip</a> and unzip it. Open the folder in Claude Code or Codex and paste recipe 1 from step 1. It installs what&rsquo;s missing, shows you the sample instance, then builds yours.</p>
<p class="result">Result: your interface and database, in your words, with your strategic areas, people and tools.</p></div>

<div class="panel" id="step-3"><h3>3. Send in your data</h3>
<p>Your AI tool tells you exactly what to export from your current system. Put the export files in the <code>imports</code> folder (they never leave your computer), then paste recipe 2 in the same session. It maps your fields, shows you a dry run, imports on your go-ahead and checks the totals against your current system.</p>
<p class="result">Result: a working setup with your organizations, people, grants, payments and reports.</p></div>
</section></main>
<div id="wiz" role="dialog" aria-modal="true" aria-label="Set up Open Grantmaking" hidden>
<header class="top wtop"><div class="wrap"><div><span class="org">Open source</span><strong class="wname">Open Grantmaking</strong><span class="worg" id="w-org"></span></div>
<nav><a href="index.html" target="_blank" rel="noopener">What this is</a><a href="{BLUEPRINT}" target="_blank" rel="noopener">Blueprint</a><a href="{BLUEPRINT}#architecture" target="_blank" rel="noopener">Architecture</a><a href="{REPO}" target="_blank" rel="noopener">Code</a><a href="#" id="w-exit">Save and exit</a></nav></div></header>
<div class="wrap"><ol class="chevs wtrack" aria-label="Your progress">{track}</ol></div>
<main class="wrap wbody">{screens}
<div class="wfoot"><button type="button" class="btn ghost" id="w-back">Back</button><button type="button" class="btn" id="w-next">Continue</button></div></main></div>'''

START_CSS = """
.og-start{max-width:520px;margin-top:8px}
.og-go{display:flex;gap:8px}.og-go input{flex:1}
.og-err{color:var(--cds-colour-error);font-weight:700;margin:6px 0 0}
body.wiz-open{overflow:hidden}
#wiz{position:fixed;inset:0;z-index:50;overflow:auto;background:var(--bg)}
#wiz[hidden]{display:none}
#wiz .wtop{padding:16px 0}
#wiz .wtop .wrap{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
#wiz .wtop .org{margin:0 10px 0 0}#wiz .wname{font-size:1.1rem}#wiz .worg{margin-left:10px;color:var(--ink-2)}
#wiz .wtop nav{margin:0}
#wiz .wtrack{margin:20px auto 0}
#wiz .wtrack .chev{min-height:56px;font-size:15px}
#wiz .wtrack li .chev{background:var(--cds-colour-neutral-tint);color:var(--ink-2);font-weight:400}
#wiz .wtrack li.done .chev{color:var(--ink)}#wiz .wtrack li.done small:before{content:"Done"}
#wiz .wtrack li.now .chev{background:var(--brand-tint);color:var(--ink);font-weight:700}#wiz .wtrack li.now small:before{content:"You are here";color:var(--brand);font-weight:700}
#wiz .wtrack li.goal .chev{background:var(--brand);color:var(--brand-ink);font-weight:700}
#wiz .wbody{max-width:760px;padding-top:32px;padding-bottom:40px}
#wiz .scr h2{font-size:clamp(1.5rem,3vw,2rem);margin:0 0 16px;outline:none}
#wiz .scr h3{margin-top:24px}
#wiz .picks{display:grid;gap:10px;margin:6px 0 18px}
#wiz .pick{display:flex;gap:12px;align-items:flex-start;cursor:pointer;margin:0}
#wiz .pick input{width:auto;margin-top:4px}#wiz .pick small{display:block;color:var(--ink-2);font-size:14px}
#wiz .pick:has(input:checked){border:2px solid var(--brand);background:var(--brand-tint)}
#wiz .note{border-left:4px solid var(--brand);background:var(--brand-tint);padding:12px 16px;font-weight:700}
#wiz .help{margin-top:8px}
#wiz .wfoot{display:flex;justify-content:space-between;margin-top:28px;padding-top:20px;border-top:1px solid var(--line)}
#wiz .btn:disabled{opacity:.45;cursor:not-allowed}
@media (max-width:760px){#wiz .wtrack li:not(.now):not(.goal){display:none}}
"""

JS = r"""
var P1=__P1__, P2=__P2__, SUPPORTED=__SUPPORTED__, TEST_ORGS=__TEST__, TRAINING=__TRAINING__, INSTALL=__INSTALL__, KEY='og-intake';
var FREE=['gmail.com','googlemail.com','yahoo.com','aol.com','hotmail.com','outlook.com','live.com','msn.com','icloud.com','me.com','comcast.net','att.net','verizon.net','proton.me','protonmail.com'];
var ids=['suite','accounting','payments','esign','hr'];
function $(i){return document.getElementById(i)}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function radio(n){var c=document.querySelector('input[name='+n+']:checked');return c?c.value:null}
function setRadio(n,v){var r=v&&document.querySelector('input[name='+n+'][value="'+v+'"]');if(r)r.checked=true}
var S={};try{S=JSON.parse(localStorage.getItem(KEY)||'{}')}catch(e){}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
ids.forEach(function(i){if(S[i]!=null)$(i).value=S[i]});setRadio('ai',S.ai);setRadio('xp',S.xp);
if(S.email){$('email').value=S.email;if(S.org)$('resume').hidden=false}

// ---------- prompts ----------
function tool(kind,name){if(name==='None')return null;var ok=(SUPPORTED[kind]||[]).indexOf(name)>-1;return name+(ok||!SUPPORTED[kind]?'':' (no connector yet: build one on the same contract as the existing ones, or use its CSV export)')}
function fill(){
  var v={};ids.forEach(function(i){v[i]=$(i).value;S[i]=v[i]});S.ai=radio('ai');S.xp=radio('xp');
  var ai=S.ai||'Claude Code', fname=(S.org&&S.org.name)||'';
  var name=fname||'our foundation', key=(fname.toLowerCase().replace(/\b(the|foundation|fund|trust|inc)\b/g,'').replace(/[^a-z0-9]+/g,'')||'ourfund').slice(0,20);
  var prefix=(fname.match(/\b[A-Za-z]/g)||['G','R']).join('').toUpperCase().slice(0,4)||'GR';
  var g=v.suite==='Google Workspace';
  var tools=[(g?'sign-in with Google Workspace, email and calendar capture from Gmail, documents in Google Drive':'sign-in with Microsoft Entra ID, email and calendar capture from Microsoft 365, documents in SharePoint or OneDrive'),
    tool('accounting',v.accounting)&&'accounting in '+tool('accounting',v.accounting), 'payments through '+tool('payments',v.payments),
    tool('esign',v.esign)&&'e-signature with '+tool('esign',v.esign), tool('hr',v.hr)&&'HR from '+tool('hr',v.hr),
    'public data from ProPublica, the IRS and OFAC (no account needed)'].filter(Boolean).join('; ');
  var doms=[S.org&&S.org.domain,S.domain].filter(function(d,i,a){return d&&FREE.indexOf(d)<0&&a.indexOf(d)===i});
  var ASK='(ask me)';
  var map={funder_name:name,key:key,prefix:prefix,domains:doms.join(', ')||ASK,fy_month:ASK,how_we_fund:ASK,words:'(ask me; keep the defaults if we have none)',areas:ASK,people:ASK,
    process:'(ask me, then propose one based on the sample funder closest to how we fund)',tools:tools,current_system:'our current grants system',
    export_hint:'ask me which system we use, then give me the exact export steps for it.'};
  function sub(t){return t.replace(/{{(\w+)}}/g,function(_,k){return map[k]!=null?map[k]:''})}
  $('p1').textContent=sub(P1);$('p2').textContent=sub(P2);
  document.querySelectorAll('.ai-name').forEach(function(e){e.textContent=ai});
  xpHelp();save();gate();
}
document.querySelectorAll('#wiz select,#wiz input[type=radio]').forEach(function(el){el.addEventListener('change',fill)});

// ---------- AI tool help ----------
function xpHelp(){
  var xp=S.xp, ai=S.ai||'Claude Code', box=$('xp-help');
  var train='<a href="'+TRAINING[ai]+'" target="_blank" rel="noopener">Learn '+esc(ai)+' in a few minutes</a>';
  if(!xp||xp==='regular'){box.innerHTML='';return}
  if(xp==='new')box.innerHTML='<div class="card help"><strong>All you need to do</strong><ol><li>Open '+esc(ai)+' and choose the project folder you download next.</li><li>Paste the prompt we give you and press Enter.</li><li>Read what it proposes and say yes or no. It asks before it changes anything that matters.</li></ol><p>'+train+'</p></div>';
  if(xp==='none')box.innerHTML='<div class="card help"><p><strong>Install it first:</strong> <a href="'+INSTALL[ai]+'" target="_blank" rel="noopener">get '+esc(ai)+'</a>. It’s free to download and needs a paid plan to use.</p><p style="margin-top:8px">'+train+'</p><p style="margin-top:8px">Your answers are saved in this browser. Come back to this page when it’s installed and pick up here.</p></div>';
}

// ---------- organization lookup ----------
var cache={};
function shard(path){if(!cache[path])cache[path]=fetch('data/foundations/'+path).then(function(r){if(!r.ok)throw 0;return r.json()}).catch(function(){return null});return cache[path]}
function byEin(ein){ein=String(ein).replace(/\D/g,'');if(ein.length!==9)return Promise.resolve(null);
  return shard('ein/'+ein.slice(0,2)+'.json').then(function(d){var o=d&&d[ein];return o?{ein:ein,name:o[0],city:o[1],state:o[2],domain:o[3]}:null})}
function cleanDomain(s){return String(s||'').trim().toLowerCase().replace(/^[a-z]+:\/\//,'').split(/[\/?#]/)[0].replace(/^www\d?\./,'')}
function byDomain(d){d=cleanDomain(d);if(!d)return Promise.resolve([]);if(TEST_ORGS[d])return Promise.resolve([TEST_ORGS[d]]);
  var tries=[d],parts=d.split('.');if(parts.length>2)tries.push(parts.slice(1).join('.'));
  return tries.reduce(function(p,t){return p.then(function(found){if(found.length)return found;
    return shard('domain/'+t[0]+'.json').then(function(m){var eins=(m&&m[t])||[];return Promise.all(eins.map(byEin)).then(function(a){return a.filter(Boolean)})})})},Promise.resolve([]))}
function fmtEin(e){return e?e.slice(0,2)+'-'+e.slice(2):''}
function orgHelp(o){return [[o.city,o.state].filter(Boolean).join(', '),o.ein&&'EIN '+fmtEin(o.ein),o.domain,o.test&&'Test organization'].filter(Boolean).join(' · ')}
var found=[], orgState='looking';
function setTitle(t){scr[0].querySelector('h2').textContent=t}
function orgScreen(state){
  orgState=state;var box=$('org-box');
  if(state==='looking'){setTitle('Looking you up');box.innerHTML='<p>Checking IRS records for '+esc(S.domain)+'…</p>'}
  else if(state==='match'){setTitle(found.length>1?'Which of these is your foundation?':'Is this your foundation?');
    box.innerHTML='<div class="picks">'+found.map(function(o,i){return '<label class="card pick"><input type="radio" name="org" value="'+i+'"'+(found.length===1?' checked':'')+'><span><strong>'+esc(o.name)+'</strong><small>'+esc(orgHelp(o))+'</small></span></label>'}).join('')+
      '<label class="card pick"><input type="radio" name="org" value="none"><span><strong>'+(found.length>1?'None of these':'No, that’s not us')+'</strong><small>Look it up by EIN or website</small></span></label></div>';
    box.querySelectorAll('input[name=org]').forEach(function(r){r.onchange=function(){if(r.value==='none')orgScreen('search');gate()}})}
  else if(state==='confirmed'){setTitle('Your foundation');var o=S.org;
    box.innerHTML='<div class="card"><strong>'+esc(o.name)+'</strong><p>'+esc(orgHelp(o))+'</p></div><p style="margin-top:10px"><a href="#" id="org-change">Not right? Change it</a></p>';
    $('org-change').onclick=function(e){e.preventDefault();S.org=null;save();orgScreen('search')}}
  else{setTitle('Find your foundation');var personal=FREE.indexOf(S.domain)>-1;
    box.innerHTML=(state==='miss'?'<p>We couldn’t find '+esc(S.domain)+' in IRS private foundation records.</p>':personal?'<p>That looks like a personal email, so we can’t tell your foundation from it.</p>':'')+
      '<form class="wform" onsubmit="return false"><div class="row"><div><label for="f-ein">EIN <span>on your 990-PF, like 12-3456789</span></label><input id="f-ein" inputmode="numeric" autocomplete="off"></div>'+
      '<div><label for="f-web">Or your website</label><input id="f-web" placeholder="yourfoundation.org" value="'+(personal?'':esc(S.domain||''))+'"></div></div>'+
      '<p class="og-err" id="f-err" hidden></p><button type="button" class="btn ghost" id="f-go">Look it up</button>'+
      '<details style="margin-top:20px"><summary>We’re not in IRS records</summary><div class="row"><div><label for="f-name">Organization name</label><input id="f-name"></div></div><button type="button" class="btn ghost" id="f-manual">Use this name</button></details></form>';
    $('f-go').onclick=function(){var e=$('f-ein').value,w=$('f-web').value;$('f-err').hidden=true;
      (e.replace(/\D/g,'').length===9?byEin(e).then(function(o){return o?[o]:[]}):byDomain(w)).then(function(a){
        if(a.length){found=a;orgScreen('match')}else{$('f-err').textContent='No match in IRS private foundation records. Check the number, or use the link below.';$('f-err').hidden=false}})};
    $('f-manual').onclick=function(){var n=$('f-name').value.trim();if(n)pick({name:n,ein:'',city:'',state:'',domain:cleanDomain($('f-web').value)})};
    ['f-ein','f-web'].forEach(function(i){$(i).addEventListener('keydown',function(ev){if(ev.key==='Enter'){ev.preventDefault();$('f-go').click()}})})}
  gate();
}
function pick(o){S.org=o;save();fill();orgScreen('confirmed');go(1)}
function lookup(){orgScreen('looking');
  if(FREE.indexOf(S.domain)>-1){orgScreen('search');return}
  byDomain(S.domain).then(function(a){found=a;orgScreen(a.length?'match':'miss')})}

// ---------- the walkthrough ----------
var scr=[].slice.call(document.querySelectorAll('.scr')), at=0, maxAt=0;
function stageOf(i){return +scr[i].dataset.stage}
function gate(){var k=scr[at]&&scr[at].dataset.key;
  $('w-next').disabled=(k==='org'&&!S.org&&!(orgState==='match'&&/^\d+$/.test(radio('org')||'')))||(k==='builder'&&!(S.ai&&S.xp))}
function show(i){
  at=Math.max(0,Math.min(scr.length-1,i));maxAt=Math.max(maxAt,at);S.at=at;S.maxAt=maxAt;save();
  scr.forEach(function(s,n){s.hidden=n!==at});
  var st=stageOf(at), reached=stageOf(maxAt);
  document.querySelectorAll('.wtrack li[data-stage]').forEach(function(li){var n=+li.dataset.stage;
    li.className=n===st?'now':n<=reached?'done':'';
    if(n===st)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current')});
  $('w-back').style.visibility=at?'visible':'hidden';
  $('w-next').textContent=at===scr.length-1?'Done':'Continue';
  $('w-org').textContent=S.org?S.org.name:'';
  gate();$('wiz').scrollTop=0;scr[at].querySelector('h2').focus();
}
function go(d){show(at+d)}
function openWiz(){$('wiz').hidden=false;document.body.classList.add('wiz-open');fill();maxAt=S.maxAt||0}
function closeWiz(){$('wiz').hidden=true;document.body.classList.remove('wiz-open');if(S.org)$('resume').hidden=false;$('email').focus()}
$('start-form').addEventListener('submit',function(e){e.preventDefault();var em=$('email').value.trim();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)){$('email-err').hidden=false;$('email').focus();return}$('email-err').hidden=true;
  var d=em.split('@')[1].toLowerCase();
  if(d!==S.domain){S.org=null;S.at=0;S.maxAt=0}S.email=em;S.domain=d;save();openWiz();
  if(S.org){orgScreen('confirmed');show(S.at||1)}else{show(0);lookup()}});
$('resume-btn').onclick=function(e){e.preventDefault();openWiz();orgScreen('confirmed');show(S.at||1)};
$('w-exit').onclick=function(e){e.preventDefault();closeWiz()};
$('w-back').onclick=function(){go(-1)};
$('w-next').onclick=function(){
  if(scr[at].dataset.key==='org'&&!S.org){var r=radio('org');if(/^\d+$/.test(r||''))pick(found[+r]);return}
  if(at===scr.length-1){closeWiz();return}go(1)};
document.querySelectorAll('[data-copy]').forEach(function(b){var label=b.textContent;b.addEventListener('click',function(){
  var t=$(b.getAttribute('data-copy')).textContent;
  (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent=label},1500)},function(){
    var r=document.createRange();r.selectNodeContents($(b.getAttribute('data-copy')));var s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent='Selected: press copy'})})});
fill();
"""

SUPPORTED = {"accounting": ["QuickBooks Online", "Xero"], "payments": ["BILL", "Bank payment file"], "esign": ["DocuSign", "Dropbox Sign"], "hr": ["BambooHR", "Rippling"]}
JS = (JS.replace("__P1__", json.dumps(P1)).replace("__P2__", json.dumps(P2)).replace("__SUPPORTED__", json.dumps(SUPPORTED))
      .replace("__TEST__", json.dumps(TEST_ORGS)).replace("__TRAINING__", json.dumps(TRAINING)).replace("__INSTALL__", json.dumps(INSTALL)))

(here / "index.html").write_text(page("Open Grantmaking", "An open source, full grantmaking system: one shared core, a custom suit for each funder.", one))
(here / "start.html").write_text(page("Open Grantmaking: Start", "Set up Open Grantmaking in three steps: your tools, the code, your data.", start, JS, f"<style>{START_CSS}</style>"))
print("docs/index.html and docs/start.html written")
