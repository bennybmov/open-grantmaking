#!/usr/bin/env python3
"""Build grantmaking-blueprint.html: five tabs (core objective, users and needs, functional architecture, processes, data model).

    python3 blueprint/build-blueprint.py

Data comes from data-model/ideal-model.json; words and layout from content.py; the ERD from erd_section.py.
"""
import json, re, html, pathlib, sys
here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here))
import content as C
import erd_section
m = json.loads((here.parent / "data-model" / "ideal-model.json").read_text())
E = lambda s: html.escape(str(s), quote=True)
snake = lambda s: re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")
slug = lambda s: re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")

SQL = {"text": "text", "longtext": "text", "url": "text", "email": "text", "phone": "text", "date": "date", "money": "numeric(14,2)",
       "percent": "numeric(5,2)", "boolean": "boolean", "select": "text", "term": "text", "list": "text[]", "json": "jsonb", "relationship": "text"}
KIND = {"text": "Text", "longtext": "Long text", "url": "Link", "email": "Email", "phone": "Phone", "date": "Date", "money": "Money",
        "percent": "Percent", "boolean": "Yes/no", "list": "List of text", "json": "Structured", "number": "Number", "select": "List", "term": "Code",
        "relationship": "Relationship type"}
def typ(f):
    if f["type"] == "link": return "uuid[]" if f.get("many") else "uuid"
    if f["type"] == "number": return "integer" if f.get("precision", 0) == 0 else "numeric"
    return SQL[f["type"]]
def kind(f):
    if f["type"] == "link": return "Link to " + f["linkTo"] + (", many" if f.get("many") else "")
    return KIND[f["type"]]
def notes(f):
    v = ""
    if f["type"] == "select": v = '<span class="vals">' + ", ".join(E(c) for c in f["choices"]) + "</span> "
    if f["type"] == "term": v = f'<span class="vals">Code set <code>{E(f["scheme"])}</code></span> '
    return v + E(f.get("description", ""))

H = C.HOUSE
area_key = lambda name: C.AREA_OF_AREA.get(name, "neutral")
INFO = {}  # block id -> explanation shown in the panel
AREA_TABLES = {}  # area -> the tables it owns, so each block links to the records behind it
for t, a in C.TABLE_AREA.items(): AREA_TABLES.setdefault(a, []).append(t)
ROW = {o["name"]: o["row"] for o in m["objects"] + m["junctions"]}
SETTING = {n: holds for n, holds in m["configuration"]} | {r["name"]: r["row"] for r in m["reference"]}
CONN = {}  # block label -> the connections that serve it, from content.UTILITY_GROUPS
for _g, _p, _items in C.UTILITY_GROUPS:
    for _u in _items:
        for _f in _u["faces"]: CONN.setdefault(_f, []).append([_u["name"], _u["connects"], "u-" + slug(_u["name"])])
def recs(lbl):
    out = []
    for t in C.BLOCK_OBJECTS[lbl]:
        assert t in ROW or t in SETTING, (lbl, t)
        out.append([t, ROW[t], "o-" + slug(t)] if t in ROW else [t, SETTING[t], ""])
    return out
def block(lbl, cid, desc, area_name):
    bid = "b-" + slug(lbl)
    INFO[bid] = {"name": lbl, "area": area_name, "text": desc, "records": recs(lbl), "conns": CONN.get(lbl, [])}
    return f'<button type="button" class="blk" data-b="{bid}">{E(lbl)}</button>'
def area(name, blocks, cls=""):
    st = f'--ar:var(--ar-{area_key(name)});--ar-bg:var(--ar-{area_key(name)}-bg)'
    return f'<div class="area {cls}" style="{st}"><div class="area-name">{E(name)}</div><div class="blks">' + "".join(block(*b, name) for b in blocks) + '</div></div>'

P = ["""<title>Grantmaking System Blueprint</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>
/* Layout: three tabs under a dark header; GOV.UK-style system sans from the project's design system; areas color-coded across the house and the ERD. */
:root{
  --bg:#171b19; --surface:#1c211e; --sunk:#232925; --ink:#f5f5ef; --ink-2:#b9c0b8; --line:#ffffff25; --line-strong:#ffffff55;
  --brand:#d4e2cf; --brand-tint:#d4e2cf1f; --focus:#d4e2cf; --head:#171b19; --head-ink:#f5f5ef; --edge:#8f998f;
  --ar-relationships:#7fd0c4; --ar-relationships-bg:#7fd0c41f; --ar-program:#b9a6f2; --ar-program-bg:#b9a6f21f;
  --ar-grantmaking:#d4e2cf; --ar-grantmaking-bg:#d4e2cf1f; --ar-rounds:#efb27a; --ar-rounds-bg:#efb27a1f;
  --ar-agreements:#eb9cc4; --ar-agreements-bg:#eb9cc41f; --ar-documents:#9fd49a; --ar-documents-bg:#9fd49a1f;
  --ar-utilities:#b9c0b8; --ar-utilities-bg:#ffffff12; --ar-neutral:#8f998f; --ar-neutral-bg:#ffffff0d;
  --font:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
  --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  --s2:8px; --s3:16px; --s4:24px; --s5:32px; --s6:48px; --page:1240px; color-scheme:dark;
}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--ink);font-family:var(--font);font-size:16px;line-height:1.5;margin:0}
body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top,0px);z-index:10;background:var(--head)}
.wrap{max-width:var(--page);margin:0 auto;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
a{color:var(--brand)}
a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid var(--focus);outline-offset:1px}
summary:focus{outline:none} summary:focus-visible{outline:3px solid var(--focus);outline-offset:-3px}
header.top{background:var(--head);color:var(--head-ink)}
header.top .wrap{padding-block:var(--s4) 0}
h1{font-size:clamp(2rem,4.4vw,3.4rem);font-weight:800;letter-spacing:-.04em;line-height:1.02;margin:0 0 var(--s4)}
.tabs{display:flex;gap:4px;overflow-x:auto}
.tabs{border-bottom:1px solid var(--line)}
.tabs a{display:block;padding:12px 18px;border-bottom:3px solid transparent;color:var(--head-ink);text-decoration:none;font-weight:700;white-space:nowrap;opacity:.6}
.tabs a:hover{opacity:1}
.tabs a[aria-selected="true"]{border-bottom-color:var(--brand);color:var(--brand);opacity:1}
.panel-tab{padding-block:var(--s5) var(--s6)}
h3{font-size:1.15rem;margin:0 0 var(--s2)}
code{font-family:var(--mono);font-size:13px;background:var(--sunk);padding:0 4px;border-radius:3px}
/* overview */
.ov{display:grid;gap:var(--s6);max-width:1080px}
.ov h3{color:var(--ink-2);font-size:14px;letter-spacing:.06em;text-transform:uppercase;margin:0 0 var(--s3)}
.big{font-size:clamp(1.5rem,3vw,2.3rem);font-weight:800;letter-spacing:-.03em;line-height:1.18;margin:0 0 var(--s3);max-width:30ch;color:var(--brand)}
.mid{font-size:1.15rem;line-height:1.45;margin:0;max-width:60ch}
.emo{font-size:1.6rem;line-height:1}
.vs{display:grid;grid-template-columns:1fr 56px 1fr;align-items:stretch;gap:var(--s3)}
.vs-col{border-radius:22px;padding:var(--s4);border:1px solid var(--line)}
.vs-col ul{list-style:none;margin:0;padding:0;display:grid;gap:var(--s3)}
.vs-col li{display:grid;grid-template-columns:40px 1fr;gap:12px;align-items:start}
.vs-col strong{display:block;font-size:1.1rem;margin-bottom:2px}
.vs-col.today{background:var(--surface);color:var(--ink-2)} .vs-col.today strong{color:var(--ink)}
.vs-col.with{border:2px solid var(--brand);background:var(--brand-tint)} .vs-col.with h3{color:var(--brand)}
.vs-arrow{display:grid;place-items:center;align-self:center;width:56px;height:56px;border-radius:50%;background:var(--brand);color:var(--bg);font-size:26px;font-weight:800}
.believe{display:grid;gap:12px} .believe p{margin:0;font-size:1.15rem;line-height:1.45;max-width:70ch} .believe .emo{margin-right:10px;font-size:1.3rem}
.ov-steps{list-style:none;margin:0 0 var(--s4);padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--s3)}
.ov-steps li{display:flex;flex-direction:column;gap:4px;padding:var(--s4);border-radius:18px;background:var(--surface);border:1px solid var(--line)}
.ov-steps b{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--brand);color:var(--bg);margin-bottom:8px}
.ov-steps strong{font-size:1.1rem} .ov-steps span{font-weight:700;margin-top:auto;padding-top:8px;color:var(--brand)}
.ov-go{display:inline-flex;align-items:center;gap:12px;padding:14px 26px;border-radius:999px;background:var(--brand);color:var(--bg);font-weight:800;font-size:1.1rem;text-decoration:none;transition:transform .2s}
.ov-go:hover{transform:translateX(6px)}
@media (max-width:760px){.vs,.ov-steps{grid-template-columns:1fr}.vs-arrow{transform:rotate(90deg);justify-self:center}}
/* value streams */
.streams{display:grid;gap:var(--s4)}
.stream-head{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:baseline;margin-bottom:10px}
.stream-head h3{margin:0;font-size:1.2rem}.stream-head span{color:var(--ink-2);font-size:14px}
.chevs{list-style:none;margin:0;padding:0;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(150px,1fr);gap:4px;overflow-x:auto}
.chevs li{display:flex;flex-direction:column;gap:8px;min-width:0}
.chev{display:flex;align-items:center;justify-content:center;text-align:center;font-weight:700;font-size:15px;min-height:52px;padding:6px 24px 6px 30px;background:var(--brand-tint);color:var(--ink);
  clip-path:polygon(0 0,calc(100% - 18px) 0,100% 50%,calc(100% - 18px) 100%,0 100%,18px 50%)}
.chevs li:first-child .chev{clip-path:polygon(0 0,calc(100% - 18px) 0,100% 50%,calc(100% - 18px) 100%,0 100%);padding-left:16px}
.chevs li:last-child .chev{background:var(--brand);color:var(--bg)}
.rec{font-size:13px;color:var(--ink-2);padding:0 10px 0 18px;line-height:1.4}
/* house */
.pick{display:inline-flex;border:2px solid var(--ink);border-radius:999px;padding:3px;margin:0 0 var(--s4);gap:2px}
.pick button{font:inherit;font-weight:700;font-size:15px;border:0;border-radius:999px;padding:8px 18px;background:transparent;color:var(--ink);cursor:pointer}
.pick button[aria-pressed="true"]{background:var(--ink);color:var(--bg)}
.house-wrap{overflow-x:auto;padding-bottom:var(--s2)}
.house{display:grid;gap:var(--s3);min-width:1100px}
.house[data-view="core"]{grid-template-columns:1.15fr 2fr 1.15fr 64px 64px;grid-template-areas:
  "por por por ai an" "apr gm agr ai an" "apr gm dm ai an" "fnd fnd fnd ai an" "adm adm adm ai an"}
.house[data-view="conn"]{min-width:1180px;grid-template-columns:190px 1fr 1.5fr 1fr 190px 56px 56px;grid-template-areas:
  ". com com mkt mkt ai an" "idp por por por . ai an" "idp apr gm agr doc ai an" "pub apr gm dm doc ai an" "pub fnd fnd fnd fin ai an" "stw adm adm adm fin ai an"}
.house[data-view="core"] .lane{display:none}
.area{border:2px dashed var(--ar);border-radius:22px;padding:14px var(--s3) var(--s3);display:flex;flex-direction:column;gap:12px;background:var(--bg);min-width:0}
.area-name{font-weight:700;font-size:1.05rem;color:var(--ar)}
.blks{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;flex:1}
.area.wide .blks{grid-template-columns:repeat(4,1fr)}
.area.tall .blks,.area.center .blks{grid-template-columns:1fr}
.area.center .blks{grid-template-columns:repeat(3,1fr)}
.found{display:grid;grid-template-columns:1fr 1fr;gap:var(--s3)}
.area.half .blks{grid-template-columns:repeat(2,1fr)}
.area.floor{border-style:solid}
.area.floor .blks{grid-template-columns:repeat(6,1fr)}
.house[data-view="conn"] .area .blks{gap:6px}
.house[data-view="conn"] .area .blk{min-height:40px;font-size:13px;padding:6px 8px;opacity:.55}
.house[data-view="conn"] .area .blk.faced{opacity:1;border:2px solid var(--ar-utilities);box-shadow:0 0 0 3px var(--ar-utilities-bg)}
.house[data-view="conn"] .area.center .blks{grid-template-columns:repeat(2,1fr)}
.house[data-view="conn"] .area.floor .blks{grid-template-columns:repeat(3,1fr)}
.house[data-view="conn"] .area.half .blks{grid-template-columns:repeat(2,1fr)}
.lane{--ar:var(--ar-utilities);--ar-bg:var(--ar-utilities-bg);border:2px solid var(--ar);border-radius:22px;padding:12px;display:flex;flex-direction:column;gap:10px;background:var(--surface);min-width:0}
.lane-name{font-weight:700;font-size:.95rem;color:var(--ink)}
.lane .blks{grid-template-columns:1fr;align-content:start}
.lane.horiz .blks{grid-template-columns:repeat(3,1fr)}
.lane.horiz .blk{min-height:40px;font-size:13px;padding:6px 8px}
.lane .blk{background:var(--bg);border:1px solid var(--line);min-height:46px;font-size:14px}
.lane.later{border-style:dashed;background:transparent}
.blk.later{background:transparent;border:1.5px dashed var(--line-strong);color:var(--ink-2);flex-direction:column;gap:4px}
.tag-later{font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--ink-2)}
.rail-ai{border-color:var(--brand)!important;color:var(--brand)!important}
.blk{font:inherit;font-size:15px;line-height:1.3;display:flex;align-items:center;justify-content:center;text-align:center;min-height:60px;padding:10px 12px;border:1px solid transparent;border-radius:14px;background:var(--ar-bg);color:var(--ink);cursor:pointer}
.blk:hover{border-color:var(--ar)}
.blk[aria-pressed="true"]{border:2px solid var(--ar);box-shadow:0 0 0 3px var(--ar-bg)}
.rail{font:inherit;display:flex;align-items:flex-start;justify-content:center;padding-top:20px;border:2px solid var(--ink);border-radius:22px;color:var(--ink);font-weight:700;background:var(--surface);cursor:pointer}
.rail span{writing-mode:vertical-rl;font-size:1.1rem;letter-spacing:.04em}
.info{position:fixed;z-index:20;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));width:min(420px,calc(100vw - 32px));background:var(--bg);border:2px solid var(--ar,var(--ink));border-radius:18px;padding:var(--s3) var(--s4) var(--s4);box-shadow:0 12px 40px rgba(0,0,0,.5)}
.info .area-tag{font-size:14px;font-weight:700;color:var(--ar)}
.info h3{font-size:1.3rem;margin:2px 0 8px;color:var(--ink)}
.info p{margin:0}
.info{max-height:min(78vh,720px);overflow:auto}
.info h4{margin:18px 0 6px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--ar)}
.info ul{margin:0;padding-left:1.1em;font-size:14px}
.info ul.recs{list-style:none;padding:0;display:grid;gap:8px}
.info .recs li{display:grid;gap:1px}.info .recs a,.info .recs strong{font-weight:700;color:var(--ink)}.info .recs span{color:var(--ink-2);font-size:13px}
.info .recs .set{display:inline;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--ar)}
.info dt{color:var(--ink-2);font-weight:700} .info dd{margin:0} .info ul{margin:0;padding-left:1.1em}
.info .close{position:absolute;top:10px;right:12px;font:inherit;font-size:22px;line-height:1;border:0;background:none;color:var(--ink-2);cursor:pointer;padding:4px 8px}
/* tables */
.toolbar{display:flex;flex-wrap:wrap;gap:var(--s2);align-items:center;margin:var(--s5) 0 var(--s3)}
.toolbar h3{margin:0 var(--s3) 0 0}
.toolbar input{font:inherit;padding:8px 12px;border:2px solid var(--line-strong);border-radius:10px;background:var(--bg);color:var(--ink);flex:1 1 260px;max-width:420px;min-width:0}
.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:10px}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{text-align:left;vertical-align:top;padding:8px 12px;border-bottom:1px solid var(--line)}
thead th{background:var(--surface);font-size:13px}
tbody tr:last-child td{border-bottom:0}
.vals{color:var(--ink-2);font-size:13px}
details.tbl{border:1px solid var(--line);border-left:6px solid var(--ar);border-radius:12px;margin-bottom:var(--s2)}
details.tbl>summary{cursor:pointer;padding:12px var(--s3);display:flex;flex-wrap:wrap;gap:var(--s2);align-items:baseline;list-style:none}
details.tbl>summary::-webkit-details-marker{display:none}
details.tbl>summary::before{content:"+";font-weight:700;width:1em;color:var(--ar)}
details.tbl[open]>summary::before{content:"\\2212"}
details.tbl .row{color:var(--ink-2);font-size:14px;flex:1 1 280px;min-width:0}
details.tbl .body{padding:0 var(--s3) var(--s3)}
.rules{color:var(--ink-2);font-size:14px;margin:8px 0 0}
.sub-h{margin-top:var(--s5)}
.principles{margin:0 0 var(--s6);padding-left:1.4em;columns:2 420px;column-gap:var(--s6);font-size:15px;color:var(--ink-2)}
.principles li{break-inside:avoid;margin:0 0 10px} .principles strong{color:var(--ink)}
.lede{margin:0 0 var(--s3)} .lede h2{margin:0 0 4px;font-size:1.6rem;letter-spacing:-.02em} .lede p{margin:0;color:var(--ink-2);max-width:70ch}
#processes .lede{margin-bottom:var(--s5)}
details.more{margin-top:var(--s5);border-top:1px solid var(--line);padding-top:var(--s3)}
details.more>summary{cursor:pointer;font-weight:700;color:var(--brand)}
#data .wrap{max-width:1720px}
.ug-key{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s3);margin:0 0 var(--s5)}
.ug-col{border:1px solid var(--line);border-radius:20px;padding:var(--s3);display:flex;flex-direction:column;gap:8px;background:var(--surface)}
.ug-col h3{margin:0;font-size:1.05rem} .ug-col p{margin:0 0 6px;color:var(--brand);font-size:14px;font-weight:700}
.u-chip{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px;color:var(--ink);text-decoration:none;font-weight:700;font-size:15px}
.u-chip:hover{background:var(--brand-tint)}
.u-ico{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:12px;background:var(--brand-tint);font-size:22px}
.ug{margin-top:var(--s6)} .ug h2{margin:0 0 4px;font-size:1.6rem;letter-spacing:-.02em}
.ug-t{color:var(--ink-2);margin:0 0 var(--s3);max-width:70ch}
.ucards{display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:var(--s3)}
.ucard{border:1px solid var(--line);border-radius:20px;padding:var(--s4);background:var(--surface)}
.u-head{display:flex;gap:14px;align-items:center;margin-bottom:12px} .u-head .u-ico{width:56px;height:56px;font-size:30px;border-radius:16px}
.ucard h3{margin:0} .u-who{color:var(--ink-2);margin:2px 0 0;font-size:15px}
.u-work{margin:0 0 12px} .ucard h4{margin:0 0 6px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--brand)}
ul.stories{margin:0;padding-left:1.1em;display:grid;gap:6px;font-size:15px}
.u-surf{margin:12px 0 0;font-size:14px;color:var(--ink-2)}
@media (max-width:900px){.ug-key{grid-template-columns:1fr 1fr}} @media (max-width:640px){.ug-key,.ucards{grid-template-columns:1fr}}
details.tbl .grp{font-size:13px;color:var(--ar);font-weight:700}
details.tbl.jn{border-left-style:dashed}
dl.def{display:grid;grid-template-columns:8.5em 1fr;gap:6px 16px;margin:4px 0 14px;font-size:15px}
dl.def dt{font-weight:700;color:var(--ink-2)} dl.def dd{margin:0;min-width:0} dl.def ul{margin:0;padding-left:1.1em}
@media (max-width:640px){dl.def{grid-template-columns:1fr}}
.hint{color:var(--ink-2);margin:0 0 var(--s2);font-size:15px}
footer{padding-block:var(--s4);color:var(--ink-2);font-size:14px;border-top:1px solid var(--line)}
""" + erd_section.CSS + """
</style>""",
"""<header class="top"><div class="wrap">
<h1>Grantmaking System Blueprint</h1>
<nav class="tabs" role="tablist" aria-label="Blueprint">
<a href="#overview" role="tab" id="tab-overview" aria-controls="overview">Core objective</a>
<a href="#users" role="tab" id="tab-users" aria-controls="users">Users and needs</a>
<a href="#architecture" role="tab" id="tab-architecture" aria-controls="architecture">Functional architecture</a>
<a href="#processes" role="tab" id="tab-processes" aria-controls="processes">Processes</a>
<a href="#data" role="tab" id="tab-data" aria-controls="data">Data model</a>
</nav></div></header><main>"""]

# ---------- Tab 1 ----------
# Show the problem instead of describing it: today's stack next to what this gives you, then the beliefs and the three steps.
def vs_col(cls, title, items):
    return (f'<div class="vs-col {cls}"><h3>{E(title)}</h3><ul>' + "".join(f'<li><span class="emo" aria-hidden="true">{e}</span><div><strong>{E(h)}</strong>{E(b)}</div></li>' for e, h, b in items) + '</ul></div>')
P.append('<div class="panel-tab" id="overview" role="tabpanel" aria-labelledby="tab-overview"><div class="wrap"><div class="ov">')
P.append(f'<div class="goal"><p class="big">{E(C.GOAL)}</p><p class="mid">{E(C.MISSION)}</p></div>')
P.append('<div class="vs">' + vs_col("today", "Grantmaking systems today", C.TODAY) + '<div class="vs-arrow" aria-hidden="true">→</div>'
         + vs_col("with", "With Open Grantmaking", C.WITH) + '</div>')
P.append('<div class="believe"><h3>We believe</h3>' + "".join(f'<p><span class="emo" aria-hidden="true">{e}</span><strong>{E(h)}.</strong> {E(b)}</p>' for e, h, b in C.BELIEFS) + '</div>')
P.append('<div class="promise"><h3>Three steps to ' + E(C.PROMISE[0].lower() + C.PROMISE[1:-1]) + '</h3><ol class="ov-steps">'
         + "".join(f'<li><b>{i + 1}</b><strong>{E(a)}</strong>{E(b)}<span>→ {E(r)}</span></li>' for i, (a, b, r) in enumerate(C.STEPS))
         + f'</ol><a class="ov-go" href="{E(C.WALKTHROUGH)}">Start the walkthrough <span aria-hidden="true">→</span></a></div>')
P.append('</div></div></div>')

# ---------- Users ----------
# User types and their core stories come from the model (userGroups, userTypes); icons from content.py.
missing = [u["name"] for u in m["userTypes"] if u["name"] not in C.USER_ICON]
assert not missing, missing
ico = lambda u: f'<span class="u-ico" aria-hidden="true">{C.USER_ICON[u["name"]]}</span>'
P.append('<div class="panel-tab" id="users" role="tabpanel" aria-labelledby="tab-users"><div class="wrap">')
P.append('<div class="ug-key">' + "".join(
    f'<div class="ug-col"><h3>{E(g["name"])}</h3><p>{E(g["contributes"])}</p>'
    + "".join(f'<a class="u-chip" href="#u-{slug(u["name"])}">{ico(u)}{E(u["name"])}</a>' for u in m["userTypes"] if u["group"] == g["name"])
    + '</div>' for g in m["userGroups"]) + '</div>')
for g in m["userGroups"]:
    P.append(f'<section class="ug" id="ug-{slug(g["name"])}"><h2>{E(g["name"])}</h2><p class="ug-t">{E(g["text"])}</p><div class="ucards">')
    for u in [u for u in m["userTypes"] if u["group"] == g["name"]]:
        P.append(f'<article class="ucard" id="u-{slug(u["name"])}"><div class="u-head">{ico(u)}<div><h3>{E(u["name"])}</h3><p class="u-who">{E(u["who"])}</p></div></div>'
                 f'<p class="u-work">{E(u["work"])}</p><h4>Needs</h4><ul class="stories">')
        for st in u["stories"]:
            P.append(f'<li>I want {E(st["want"])}, so that {E(st["soThat"])}.</li>')
        P.append(f'</ul><p class="u-surf">Works in: {E(u["surface"])}</p></article>')
    P.append('</div></section>')
P.append('</div></div>')

# ---------- Tab 2 ----------
# One grid holds the house. The picker switches between the core view (areas only) and the connections view, where each
# connection group sits as a bar beside the areas it serves. Admin is the floor; the AI and Analytics rails run the full height.
GRID = {"Applicant and Grantee Portal": "por", "Application Programs and Review": "apr", "Grantmaking": "gm", "Agreements": "agr",
        "Document Management": "dm", "Admin Control Center": "adm"}
LABEL_ID = {}
for side in ("left", "right", "foundations"):
    for n, _, bl in H[side]:
        for b in bl: LABEL_ID[b[0]] = "b-" + slug(b[0])
for b in H["center"][2] + H["floor"][2]: LABEL_ID[b[0]] = "b-" + slug(b[0])
def placed(name, blocks, cls=""):
    return area(name, blocks, cls).replace('style="', f'style="grid-area:{GRID[name]};', 1) if name in GRID else area(name, blocks, cls)
P.append('<div class="panel-tab" id="architecture" role="tabpanel" aria-labelledby="tab-architecture"><div class="wrap">')
P.append('<p class="hint">Click any part to see what it does, the records it works with and the connections that fit.</p>')
P.append('<div class="pick" role="group" aria-label="View"><button type="button" data-view="core" aria-pressed="true">Core functionality</button>'
         '<button type="button" data-view="conn" aria-pressed="false">Connections and utilities</button></div>')
sv = []
for v in m["valueStreams"]:
    steps = "".join(f'<li><span class="chev">{E(a)}</span><span class="rec">{E(b)}</span></li>' for a, b in v["steps"])
    sv.append(f'<div class="stream"><div class="stream-head"><h3>{E(v["name"])}</h3><span>{E(v["from"])} to {E(v["to"])} · {E(v["who"])} · centered on <a href="#o-{slug(v["center"])}">{E(v["center"])}</a></span></div><ol class="chevs">{steps}</ol></div>')
P.append('<div class="house-wrap" id="house-wrap"><div class="house" id="house" data-view="core">')
areas = {n: bl for side in ("left", "right") for n, _, bl in H[side]}
P.append(placed("Applicant and Grantee Portal", areas["Applicant and Grantee Portal"], "wide"))
P.append(placed("Application Programs and Review", areas["Application Programs and Review"], "tall"))
P.append(placed("Grantmaking", H["center"][2], "center"))
P.append(placed("Agreements", areas["Agreements"]))
P.append(placed("Document Management", areas["Document Management"]))
P.append('<div class="found" style="grid-area:fnd">' + "".join(area(n, bl, "half") for n, _, bl in H["foundations"]) + '</div>')
P.append(placed("Admin Control Center", H["floor"][2], "floor"))
for gname, gpurpose, items in C.UTILITY_GROUPS:
    bl = []
    for u in items:
        bid = "u-" + slug(u["name"])
        miss = [f for f in u["faces"] if f not in LABEL_ID]
        assert not miss, (u["name"], miss)
        INFO[bid] = {"name": u["name"], "area": gname, "text": u["does"], "connects": u["connects"], "writes": u["writes"], "when": u["when"],
                     "faces": u["faces"], "ids": [LABEL_ID[f] for f in u["faces"]]}
        later = ' later' if u.get("later") else ''
        bl.append(f'<button type="button" class="blk ublk{later}" data-b="{bid}">{E(u["name"])}{" <span class=tag-later>Later</span>" if later else ""}</button>')
    code = C.LANE_AREA[gname]
    horiz = code in ("com", "mkt")
    P.append(f'<div class="lane{" horiz" if horiz else ""}{" later" if code == "mkt" else ""}" style="grid-area:{code}"><div class="lane-name">{E(gname)}</div><div class="blks">' + "".join(bl) + '</div></div>')
for rname, rcid, rdesc, caps in C.RAILS:
    bid = "r-" + slug(rname)
    INFO[bid] = {"name": rname, "area": "Across every area", "text": rdesc, "caps": caps}
    P.append(f'<button type="button" class="rail rail-{slug(rname)}" style="grid-area:{"ai" if rname == "AI" else "an"}" data-b="{bid}"><span>{E(rname)}</span></button>')
P.append('</div></div></div></div>')
# ---------- Processes ----------
P.append('<div class="panel-tab" id="processes" role="tabpanel" aria-labelledby="tab-processes"><div class="wrap"><div class="lede"><h2>The library of processes</h2><p>These are the processes the system drives, start to finish. Each row is one process; under each step are the records it creates or changes.</p></div><div class="streams" id="streams">' + "".join(sv) + '</div></div></div>')
AREA_STYLE = {n: area_key(n) for n in list(C.AREA_OF_AREA)}
P.append('<aside class="info" id="info" hidden aria-live="polite"><button type="button" class="close" aria-label="Close">×</button><div class="area-tag" id="info-area"></div><h3 id="info-name"></h3><p id="info-text"></p><div id="info-dl"></div></aside>')

# ---------- Tab 3 ----------
GROUP_ORDER = ["center", "identity", "strategy", "money", "deciding", "committing", "accountability", "evidence", "system"]
def ftype(f):
    t = f["type"]
    if t == "link": return "Link to " + f["linkTo"]
    if t == "select": return "List"
    if t == "term": return "Code"
    return KIND.get(t, t.title())
def fnotes(f):
    v = ""
    if f["type"] == "select": v = '<span class="vals">' + ", ".join(E(c) for c in f["choices"]) + "</span> "
    if f["type"] == "term": v = f'<span class="vals">Code set <code>{E(f["scheme"])}</code></span> '
    return v + E(f.get("description", ""))
def ftable(fields):
    rows = "".join(f'<tr><td><strong>{E(f["name"])}</strong></td><td>{E(ftype(f))}</td><td>{fnotes(f)}</td></tr>' for f in fields)
    return f'<div class="scroll"><table><thead><tr><th>Field</th><th>Type</th><th>Values and notes</th></tr></thead><tbody>{rows}</tbody></table></div>'
P.append('<div class="panel-tab" id="data" role="tabpanel" aria-labelledby="tab-data"><div class="wrap">')
P.append('<div class="lede"><h2>Principles</h2></div><ol class="principles">' + "".join(f'<li><strong>{E(h)}.</strong> {E(b)}</li>' for h, b in m["principles"]) + '</ol>')
P.append('<div class="lede"><h2>How the records connect</h2><p>Click a box to see what it links to. Turn on keys or fields for the full detail.</p></div>')
P.append(erd_section.build(m, C))
P.append('<div class="toolbar"><h3>Objects</h3><input id="q" type="search" placeholder="Find a field" aria-label="Find a field"></div><div id="tbls">')
for g in GROUP_ORDER:
    for o in [o for o in m["objects"] if o["group"] == g]:
        ak = area_key(C.TABLE_AREA[o["name"]])
        der = "".join(f"<li>{E(x)}</li>" for x in o["derived"])
        rul = "".join(f"<li>{E(x)}</li>" for x in o["rules"])
        P.append(f'<details class="tbl" id="o-{slug(o["name"])}" style="--ar:var(--ar-{ak})"><summary><strong>{E(o["name"])}</strong><span class="row">{E(o["row"])}</span><span class="grp">{E(m["groups"][g])}</span></summary><div class="body">'
                 f'<dl class="def"><dt>Example</dt><dd>{E(o["example"])}</dd><dt>Why it exists</dt><dd>{E(o["why"])}</dd>'
                 f'<dt>Area</dt><dd><a href="#architecture">{E(C.TABLE_AREA[o["name"]])}</a></dd><dt>Created by</dt><dd>{E(o["createdBy"])}</dd><dt>Lifecycle</dt><dd>{E(o["lifecycle"])}</dd>'
                 + (f'<dt>Derived</dt><dd><ul>{der}</ul></dd>' if der else "") + (f'<dt>Rules</dt><dd><ul>{rul}</ul></dd>' if rul else "")
                 + f'</dl>{ftable(o["fields"])}</div></details>')
P.append('</div><h3 class="sub-h">Junctions</h3><div id="jns">')
for j in m["junctions"]:
    ak = area_key(C.TABLE_AREA[j["name"]])
    joins = " × ".join(" or ".join(x) if isinstance(x, list) else x for x in j["joins"])
    rul = "".join(f"<li>{E(x)}</li>" for x in j["rules"])
    P.append(f'<details class="tbl jn" id="o-{slug(j["name"])}" style="--ar:var(--ar-{ak})"><summary><strong>{E(j["name"])}</strong><span class="row">{E(j["row"])}</span><span class="grp">{E(joins)}</span></summary><div class="body">'
             f'<dl class="def"><dt>Example</dt><dd>{E(j["example"])}</dd>' + (f'<dt>Rules</dt><dd><ul>{rul}</ul></dd>' if rul else "") + '</dl>'
             + (ftable(j["fields"]) if j["fields"] else "") + '</div></details>')
P.append('</div><details class="more"><summary>Every job traced, what is not modeled, and reference tables</summary><h3 class="sub-h">Every job, traced</h3><div class="scroll"><table><thead><tr><th>Stage</th><th>Job</th><th>Tables</th></tr></thead><tbody>')
for stage, job, tabs in m["jobs"]: P.append(f'<tr><td>{E(stage)}</td><td><strong>{E(job)}</strong></td><td>{E(tabs)}</td></tr>')
P.append('</tbody></table></div><h3 class="sub-h">Deliberately not modeled</h3><div class="scroll"><table><tbody>')
for n, why in m["notModeled"]: P.append(f'<tr><td><strong>{E(n)}</strong></td><td>{E(why)}</td></tr>')
P.append('</tbody></table></div><h3 class="sub-h">Beside the objects</h3><div class="scroll"><table><tbody>')
for r in m["reference"]: P.append(f'<tr><td><strong>{E(r["name"])}</strong></td><td>Reference</td><td>{E(r["row"])}</td></tr>')
for n, holds in m["configuration"]: P.append(f'<tr><td><strong>{E(n)}</strong></td><td>{"System" if n == "Audit Log" else "Configuration"}</td><td>{E(holds)}</td></tr>')
P.append('</tbody></table></div></details></div></div></main>')
P.append(f'<footer><div class="wrap">Model v{E(m["version"])} · {E(m["date"])} · Candid PCS used under CC BY 4.0</div></footer>')

info_json = json.dumps({"info": INFO, "areas": AREA_STYLE}).replace("</", "<\\/")
P.append(f'<script type="application/json" id="info-data">{info_json}</script>')
P.append("<script>" + erd_section.JS + "</script>")
P.append("""<script>
(function(){
  var TABS=['overview','users','architecture','processes','data'];
  function show(){
    var h=(location.hash||'#overview').slice(1), tab=TABS.indexOf(h)>-1?h:'overview', el=null;
    if(TABS.indexOf(h)<0){el=document.getElementById(h);if(el){var p=el;while(p&&TABS.indexOf(p.id)<0)p=p.parentElement;if(p)tab=p.id}}
    TABS.forEach(function(t){document.getElementById(t).hidden=t!==tab;document.getElementById('tab-'+t).setAttribute('aria-selected',t===tab?'true':'false')});
    if(tab!=='architecture')hide();
    if(el){if(el.tagName==='DETAILS')el.open=true;el.scrollIntoView()}else window.scrollTo(0,0);
  }
  window.addEventListener('hashchange',show);
  var D=JSON.parse(document.getElementById('info-data').textContent), box=document.getElementById('info'), cur=null;
  function unface(){document.querySelectorAll('.blk.faced').forEach(function(e){e.classList.remove('faced')})}
  function hide(){box.hidden=true;if(cur)cur.setAttribute('aria-pressed','false');cur=null;unface()}
  var house=document.getElementById('house');
  document.querySelectorAll('.pick button').forEach(function(b){b.addEventListener('click',function(){
    hide();house.setAttribute('data-view',b.getAttribute('data-view'));
    document.querySelectorAll('.pick button').forEach(function(o){o.setAttribute('aria-pressed',o===b?'true':'false')})})});
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  document.querySelectorAll('[data-b]').forEach(function(b){
    b.setAttribute('aria-pressed','false');
    b.addEventListener('click',function(){
      if(cur===b){hide();return}
      if(cur)cur.setAttribute('aria-pressed','false');cur=b;b.setAttribute('aria-pressed','true');
      var x=D.info[b.getAttribute('data-b')], key=D.areas[x.area]||(['Identity and People','Finance','Grant Communications','Marketing and Mass Communications','Documents and Signatures','Public Data','Data Stewardship'].indexOf(x.area)>-1?'utilities':'neutral');
      box.style.setProperty('--ar','var(--ar-'+key+')');
      document.getElementById('info-area').textContent=x.area;
      document.getElementById('info-name').textContent=x.name;
      document.getElementById('info-text').textContent=x.text;
      var dl='';
      if(x.caps)dl='<h4>What it does</h4><ul>'+x.caps.map(function(c){return '<li>'+esc(c)+'</li>'}).join('')+'</ul>';
      if(x.records)dl+='<h4>Records it works with</h4><ul class="recs">'+x.records.map(function(r){return '<li>'+(r[2]?'<a href="#'+r[2]+'">'+esc(r[0])+'</a>':'<strong>'+esc(r[0])+'</strong> <span class="set">setting</span>')+'<span>'+esc(r[1])+'</span></li>'}).join('')+'</ul>';
      if(x.conns&&x.conns.length)dl+='<h4>Connections that fit</h4><ul class="recs">'+x.conns.map(function(c){return '<li><a href="#" data-goto="'+c[2]+'">'+esc(c[0])+'</a><span>'+esc(c[1])+'</span></li>'}).join('')+'</ul>';
      if(x.connects)dl='<h4>Serves</h4><p>'+x.faces.map(esc).join(', ')+'</p><h4>Connects to</h4><p>'+esc(x.connects)+'</p><h4>Writes</h4><p>'+esc(x.writes)+'</p><h4>Runs</h4><p>'+esc(x.when)+'</p>';
      document.getElementById('info-dl').innerHTML=dl;box.hidden=false;box.scrollTop=0;
      unface();if(x.ids)x.ids.forEach(function(id){var e=document.querySelector('[data-b="'+id+'"]');if(e)e.classList.add('faced')});
    })});
  box.querySelector('.close').addEventListener('click',hide);
  box.addEventListener('click',function(e){var a=e.target.closest('[data-goto]');if(!a)return;e.preventDefault();
    var id=a.getAttribute('data-goto');document.querySelector('.pick [data-view="conn"]').click();
    var t=document.querySelector('[data-b="'+id+'"]');if(t){t.click();t.scrollIntoView({block:'center'})}});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')hide()});
  show();
  var q=document.getElementById('q'),tb=document.getElementById('tbls');
  q.addEventListener('input',function(){var v=q.value.trim().toLowerCase();
    tb.querySelectorAll('details.tbl').forEach(function(d){var any=false;
      d.querySelectorAll('tbody tr').forEach(function(tr){var hit=!v||tr.textContent.toLowerCase().indexOf(v)>-1;tr.hidden=!hit;if(hit)any=true});
      var head=d.querySelector('summary').textContent.toLowerCase();d.hidden=!(any||(v&&head.indexOf(v)>-1));d.open=!!v&&any})});
})();
</script>""")
out = here / "grantmaking-blueprint.html"
out.write_text("\n".join(P))
print(out, round(out.stat().st_size / 1024), "KB")

