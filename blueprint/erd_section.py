"""Classic ERD for the blueprint page: each table is a box with its primary key, identifying field and foreign keys,
expandable to every field. Tables sit in columns with the Engagement in the middle; connectors leave the foreign-key row,
run in the channel between columns and enter the parent at its header, with crow's feet at both ends.
Column names follow build-schema.py: a link field is <field>_id; a junction holds <table>_id per side, from_/to_ for self joins."""
import json, html, re
E = lambda s: html.escape(str(s), quote=True)
snake = lambda s: re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")
STAFF = {"Owner", "Submitted By", "Reviewed By", "Assigned To"}
REQUIRED = {("Disbursements", "Engagement"), ("Reviews", "Engagement"), ("Reports", "Engagement"), ("Budgets", "Strategic Area"),
            ("Review Scores", "Review"), ("Budget Lines", "Engagement"), ("Filings", "Organization"), ("Application Programs", "Strategic Area"),
            ("Engagements", "Strategic Area"), ("Form Responses", "Engagement")}
REFERENCE = {"Taxonomy Terms": ["scheme", "code"], "Identifier Schemes": ["scheme"], "Access Roles": ["access_role"]}
# Many-way link tables: their connectors to everything but their owner show only on focus or with the toggle.
FAN = {"Activity Links": "Activities", "Document Links": "Documents"}
COLUMNS = [
    ["Findings", "Filings", "Identifiers", "Activities", "Activity Links"],
    ["Organization Relationships", "Organizations", "Contacts", "Contact Relationships", "Users", "User Access Roles"],
    ["Funding Sources", "Budgets", "Grant Budget Allocations", "Strategic Areas", "Application Programs", "Engagement Parties", "Roles", "Classifications"],
    ["Engagement Relationships", "Engagements", "Form Responses", "Budget Lines"],
    ["Reviews", "Review Scores", "Reports", "Milestones", "Results"],
    ["Disbursements", "Payment Budget Allocations", "Agreements", "Documents", "Document Links"],
]
TYPE = {"text": "text", "longtext": "text", "url": "url", "email": "email", "phone": "phone", "date": "date", "money": "money", "percent": "percent",
        "boolean": "yes/no", "select": "list", "term": "code", "list": "text[]", "json": "json", "relationship": "list", "number": "number"}

def singular(t):
    w = snake(t)
    return w[:-3] + "y" if w.endswith("ies") else w[:-1] if w.endswith("s") else w

def build(m, C):
    col_of = {t: i for i, c in enumerate(COLUMNS) for t in c}
    nodes, edges = [], []
    def add_node(o, kind):
        name = o["name"]
        assert name in col_of, name
        keys, rest = [{"n": "id", "k": "PK"}], []
        if kind == "junction":
            sides = o["joins"]
            self_join = len(sides) == 2 and sides[0] == sides[1]
            for i, side in enumerate(sides):
                opts = side if isinstance(side, list) else [side]
                for t in opts:
                    if t in REFERENCE:
                        keys += [{"n": c, "k": "FK", "ref": t} for c in REFERENCE[t]]; continue
                    col = (("from_", "to_")[i] if self_join else "") + singular(t) + "_id"
                    keys.append({"n": col, "k": "FK", "to": t, "card": "zone" if len(opts) > 1 else "one", "fan": name in FAN and t != FAN[name]})
        for f in o["fields"]:
            if f["type"] == "link":
                keys.append({"n": snake(f["name"]) + "_id", "k": "FK", "to": f["linkTo"], "card": "one" if (name, f["name"]) in REQUIRED else "zone",
                             "staff": f["name"] in STAFF})
            elif kind == "object" and not rest and not any(k.get("id") for k in keys):
                keys.insert(1, {"n": snake(f["name"]), "t": TYPE.get(f["type"], f["type"]), "id": True})
            else:
                rest.append({"n": snake(f["name"]), "t": TYPE.get(f["type"], f["type"])})
        nodes.append({"id": name, "row": o["row"], "kind": kind, "col": col_of[name], "ord": COLUMNS[col_of[name]].index(name),
                      "area": C.AREA_OF_AREA[C.TABLE_AREA[name]], "areaName": C.TABLE_AREA[name], "keys": keys, "rest": rest})
    for o in m["objects"]: add_node(o, "object")
    for j in m["junctions"]: add_node(j, "junction")
    areas = [{"name": n, "key": k} for n, k in C.AREA_OF_AREA.items() if any(x["areaName"] == n for x in nodes)]
    data = json.dumps({"nodes": nodes, "areas": areas}).replace("</", "<\\/")
    return ('<div class="erd-controls" id="erd-controls"></div>'
            '<div class="erd-legend">'
            '<span class="kl" hidden><b class="kb">PK</b>Primary key</span><span class="kl" hidden><b class="kb">FK</b>Foreign key</span>'
            '<span><svg width="36" height="16" aria-hidden="true"><path d="M0,8 H36 M26,1 V15 M30,1 V15" class="lg"/></svg>Exactly one</span>'
            '<span><svg width="36" height="16" aria-hidden="true"><path d="M0,8 H36 M32,1 V15" class="lg"/><circle cx="24" cy="8" r="3.5" class="lgc"/></svg>Zero or one</span>'
            '<span><svg width="36" height="16" aria-hidden="true"><path d="M0,8 H36 M27,8 L36,1 M27,8 L36,15" class="lg"/><circle cx="20" cy="8" r="3.5" class="lgc"/></svg>Zero or many</span>'
            '<span><span class="jn-swatch"></span>Junction</span></div>'
            '<div class="erd-wrap"><svg id="erd-svg" role="img" aria-label="Entity relationship diagram"></svg></div>'
            '<aside class="erd-detail" id="erd-detail" aria-live="polite" hidden></aside>'
            f'<script type="application/json" id="erd-data">{data}</script>')

CSS = '''
.erd-controls{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px;align-items:center}
.erd-controls button{font:inherit;font-size:14px;font-weight:700;display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;cursor:pointer;border:2px solid var(--ar);background:var(--ar-bg);color:var(--ink)}
.erd-controls button[aria-pressed="false"]{background:transparent;border-style:dashed;color:var(--ink-2);opacity:.7}
.erd-controls button .dot{width:12px;height:12px;border-radius:4px;background:var(--ar)}
.erd-controls label{display:inline-flex;align-items:center;gap:6px;font-size:14px;margin-left:8px}
.erd-controls .plain{--ar:var(--line-strong);--ar-bg:var(--bg)}
.erd-controls .sep{width:1px;align-self:stretch;background:var(--line);margin:0 4px}
.erd-legend{display:flex;flex-wrap:wrap;gap:18px;font-size:13px;color:var(--ink-2);margin:0 0 12px;align-items:center}
.erd-legend span{display:inline-flex;align-items:center;gap:6px}.erd-legend [hidden]{display:none}
.erd-legend .lg{stroke:var(--edge);stroke-width:1.5;fill:none}.erd-legend .lgc{stroke:var(--edge);stroke-width:1.5;fill:var(--bg)}
.kb{font:700 10px var(--mono);border:1px solid var(--line-strong);border-radius:4px;padding:1px 4px;color:var(--ink)}
.jn-swatch{display:inline-block;width:30px;height:12px;border:1.5px dashed var(--line-strong);border-radius:4px}
.erd-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:20px;background:var(--surface)}
#erd-svg{display:block;min-width:1180px;width:100%;height:auto}
#erd-svg .box{cursor:pointer}
#erd-svg .box .frame{fill:var(--bg);stroke:var(--ar);stroke-width:1.6}
#erd-svg .box .head{fill:var(--ar-bg)}
#erd-svg .box.junction .frame{stroke-dasharray:5 3}
#erd-svg .box.center .frame{stroke-width:3}
#erd-svg .box .title{fill:var(--ink);font:700 13.5px var(--font)}
#erd-svg .box.junction .title{font-size:12.5px;fill:var(--ink-2)}
#erd-svg .box .rule{stroke:var(--ar);stroke-width:1;opacity:.5}
#erd-svg .box .k{font:700 9.5px var(--mono);fill:var(--ink-2)}
#erd-svg .box .f{font:11.5px var(--mono);fill:var(--ink)}
#erd-svg .box .f.id{font-weight:700}
#erd-svg .box .t{font:11px var(--font);fill:var(--ink-2)}
#erd-svg .box .tog{font:700 15px var(--font);fill:var(--ar)}
#erd-svg .box:focus-visible .frame{stroke:var(--focus);stroke-width:4}
#erd-svg .box:focus{outline:none}
#erd-svg .edge path{fill:none;stroke:var(--edge);stroke-width:1.3;stroke-linejoin:round;opacity:.8}
#erd-svg .mk{stroke:var(--edge);stroke-width:1.3;fill:none}
#erd-svg .mkc{stroke:var(--edge);stroke-width:1.3;fill:var(--bg)}
#erd-svg.focus .edge{opacity:.07}
#erd-svg.focus .box{opacity:.3}
#erd-svg.focus .edge.hot,#erd-svg.focus .box.hot{opacity:1}
#erd-svg.focus .edge.hot path{stroke:var(--ink);stroke-width:2;opacity:1}
#erd-svg .row-hot{fill:var(--ar-bg)}
.erd-detail{position:fixed;z-index:20;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));width:min(420px,calc(100vw - 32px));max-height:60vh;overflow:auto;background:var(--bg);border:2px solid var(--ar,var(--ink));border-radius:18px;padding:var(--s3) var(--s4) var(--s4);box-shadow:0 12px 32px rgba(0,0,0,.22)}
.erd-detail h4{margin:0 0 4px;font-size:1.2rem}
.erd-detail p{margin:0;font-size:15px}
.erd-detail ul{margin:8px 0 0;padding-left:1.2em;font-size:14px}
.erd-detail .close{position:absolute;top:10px;right:12px;font:inherit;font-size:22px;line-height:1;border:0;background:none;color:var(--ink-2);cursor:pointer;padding:4px 8px}
'''

JS = r'''
(function(){
  var D=JSON.parse(document.getElementById('erd-data').textContent);
  var svg=document.getElementById('erd-svg'), ctr=document.getElementById('erd-controls'), det=document.getElementById('erd-detail');
  var NS='http://www.w3.org/2000/svg', W=214, G=88, HEAD=30, RH=19, PAD=6, VGAP=26, M=24;
  function el(n,a,p){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);if(p)p.appendChild(e);return e}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  var byId={};D.nodes.forEach(function(n){byId[n.id]=n});
  var off={}, open={}, all=false, keys=false, staff=false, fan=false, cur=null;
  function vis(n){return !off[n.area]}
  function rowsOf(n){return (all||open[n.id])?n.keys.concat(n.rest):keys?n.keys:[]}
  function layout(){
    var cols=[];D.nodes.forEach(function(n){(cols[n.col]=cols[n.col]||[]).push(n)});
    var hs=cols.map(function(c){c.sort(function(a,b){return a.ord-b.ord});var y=0;c.forEach(function(n){n.h=HEAD+rowsOf(n).length*RH+PAD;y+=n.h+VGAP});return y-VGAP});
    var max=Math.max.apply(null,hs);
    cols.forEach(function(c,i){var y=M+(max-hs[i])/2;c.forEach(function(n){n.x=M+i*(W+G);n.y=y;y+=n.h+VGAP})});
    return {w:M*2+cols.length*W+(cols.length-1)*G, h:M*2+max};
  }
  function draw(){
    while(svg.firstChild)svg.removeChild(svg.firstChild);
    var size=layout();svg.setAttribute('viewBox','0 0 '+size.w+' '+size.h);
    var defs=el('defs',{},svg);
    function marker(id,f){var mk=el('marker',{id:id,viewBox:'0 -8 20 16',refX:20,refY:0,markerWidth:20,markerHeight:16,markerUnits:'userSpaceOnUse',orient:'auto-start-reverse'},defs);f(mk)}
    marker('one',function(m){el('path',{d:'M11,-7 V7 M15,-7 V7','class':'mk'},m)});
    marker('zone',function(m){el('circle',{cx:8,cy:0,r:3.5,'class':'mkc'},m);el('path',{d:'M16,-7 V7','class':'mk'},m)});
    marker('many',function(m){el('circle',{cx:5,cy:0,r:3.5,'class':'mkc'},m);el('path',{d:'M11,0 L20,-7 M11,0 L20,7 M11,0 L20,0','class':'mk'},m)});
    var gE=el('g',{},svg), gN=el('g',{},svg), lanes={}, laneCount={};
    D.edges=[];
    // Channel lanes: connectors into the same parent through the same channel share one lane, so they read as a bus.
    function lane(gap,to,side){var k=gap+'|'+to+'|'+side;if(!(k in lanes)){laneCount[gap]=(laneCount[gap]||0)+1;lanes[k]=laneCount[gap]}return lanes[k]}
    function gapX(gap,i){var x0=M+(gap+1)*(W+G)-G;return x0+12+((i*7)%(G-24))}
    D.nodes.forEach(function(c){
      c.keys.forEach(function(r,ri){
        if(!r.to)return;var p=byId[r.to];if(!p)return;
        var e={a:c,b:p,row:ri,r:r};D.edges.push(e);
      })});
    D.edges.forEach(function(e){
      var c=e.a,p=e.b,yc=e.row<rowsOf(c).length?c.y+HEAD+e.row*RH+RH/2+2:c.y+c.h/2,yp=p.y+HEAD/2,d;
      if(c===p){var x=c.x+W;d='M'+x+','+yc+' H'+(x+16)+' V'+yp+' H'+x}
      else if(c.col===p.col){var g=c.col,x=gapX(g,lane(g,p.id,'r'));d='M'+(c.x+W)+','+yc+' H'+x+' V'+yp+' H'+(p.x+W)}
      else if(p.col>c.col){var g=c.col,x=gapX(g,lane(g,p.id,'r'));d='M'+(c.x+W)+','+yc+' H'+x+' V'+yp+' H'+p.x}
      else{var g=c.col-1,x=gapX(g,lane(g,p.id,'l'));d='M'+c.x+','+yc+' H'+x+' V'+yp+' H'+(p.x+W)}
      var g2=el('g',{'class':'edge'},gE);el('path',{d:d,'marker-start':'url(#many)','marker-end':'url(#'+(e.r.card||'one')+')'},g2);e.g=g2;
    });
    D.nodes.forEach(function(n){
      var g=el('g',{'class':'box '+n.kind+(n.id==='Engagements'?' center':''),tabindex:0,role:'button','aria-label':n.id,style:'--ar:var(--ar-'+n.area+');--ar-bg:var(--ar-'+n.area+'-bg)'},gN);
      el('rect',{x:n.x,y:n.y,width:W,height:n.h,rx:8,'class':'frame'},g);
      el('path',{d:'M'+(n.x+1)+','+(n.y+HEAD)+' V'+(n.y+8)+' Q'+(n.x+1)+','+(n.y+1)+' '+(n.x+8)+','+(n.y+1)+' H'+(n.x+W-8)+' Q'+(n.x+W-1)+','+(n.y+1)+' '+(n.x+W-1)+','+(n.y+8)+' V'+(n.y+HEAD)+' Z','class':'head'},g);
      el('line',{x1:n.x,x2:n.x+W,y1:n.y+HEAD,y2:n.y+HEAD,'class':'rule'},g);
      var t=el('text',{x:n.x+10,y:n.y+20,'class':'title'},g);t.textContent=n.id;
      if(n.rest.length&&!all){var tg=el('text',{x:n.x+W-10,y:n.y+21,'text-anchor':'end','class':'tog'},g);tg.textContent=open[n.id]?'−':'+';
        var hit=el('rect',{x:n.x+W-28,y:n.y,width:28,height:HEAD,fill:'transparent'},g);
        hit.addEventListener('click',function(ev){ev.stopPropagation();open[n.id]=!open[n.id];draw()})}
      rowsOf(n).forEach(function(r,i){
        var y=n.y+HEAD+i*RH+RH/2+6;
        if(r.k){var k=el('text',{x:n.x+10,y:y,'class':'k'},g);k.textContent=r.k}
        var f=el('text',{x:n.x+34,y:y,'class':'f'+(r.id||r.k==='PK'?' id':'')},g);f.textContent=r.n;
        if(r.t){var tt=el('text',{x:n.x+W-10,y:y,'text-anchor':'end','class':'t'},g);tt.textContent=r.t}
        if(i===n.keys.length-1&&n.rest.length&&(all||open[n.id]))el('line',{x1:n.x+8,x2:n.x+W-8,y1:y+6,y2:y+6,'class':'rule'},g);
      });
      n.g=g;
      g.addEventListener('click',function(ev){ev.stopPropagation();focus(n)});
      g.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();focus(n)}});
    });
    apply();
  }
  function shown(e){return vis(e.a)&&vis(e.b)&&(staff||!e.r.staff)&&(fan||!e.r.fan)}
  function apply(){
    D.nodes.forEach(function(n){n.g.style.display=vis(n)?'':'none'});
    D.edges.forEach(function(e){e.g.style.display=shown(e)?'':'none'});
    if(cur&&!vis(cur))clear();else if(cur){var c=cur;cur=null;focus(c)}
  }
  function clear(){cur=null;svg.classList.remove('focus');D.nodes.forEach(function(n){n.g.classList.remove('hot')});D.edges.forEach(function(e){e.g.classList.remove('hot')});det.hidden=true}
  var CARD={one:'exactly one',zone:'zero or one'};
  function focus(n){
    if(cur===n){clear();return}cur=n;svg.classList.add('focus');
    D.nodes.forEach(function(m){m.g.classList.toggle('hot',m===n)});
    var up=[],down=[];
    D.edges.forEach(function(e){
      var hit=(e.a===n||e.b===n)&&vis(e.a)&&vis(e.b);
      e.g.classList.toggle('hot',hit);e.g.style.display=hit||shown(e)?'':'none';
      if(!hit)return;(e.a===n?e.b:e.a).g.classList.add('hot');
      if(e.a===n)up.push('<li><code>'+esc(e.r.n)+'</code> → '+(CARD[e.r.card]||'one')+' <strong>'+esc(e.b.id)+'</strong></li>');
      else down.push('<li>many <strong>'+esc(e.a.id)+'</strong> by <code>'+esc(e.r.n)+'</code></li>');
    });
    det.style.setProperty('--ar','var(--ar-'+n.area+')');
    det.innerHTML='<button type="button" class="close" aria-label="Close">×</button><h4>'+esc(n.id)+'</h4><p>One row is '+esc(n.row.charAt(0).toLowerCase()+n.row.slice(1))+'. <a href="#o-'+n.id.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'">Definition</a></p>'
      +(up.length?'<ul>'+up.join('')+'</ul>':'')+(down.length?'<ul>'+down.join('')+'</ul>':'');
    det.querySelector('.close').addEventListener('click',clear);det.hidden=false;
  }
  svg.addEventListener('click',clear);
  document.addEventListener('keydown',function(e){if(e.key==='Escape')clear()});
  function btn(label,cls,on,fn){var b=document.createElement('button');b.type='button';if(cls)b.className=cls;b.setAttribute('aria-pressed',on?'true':'false');b.innerHTML=label;b.addEventListener('click',function(){fn(b)});ctr.appendChild(b);return b}
  btn('Keys','plain',false,function(b){keys=!keys;b.setAttribute('aria-pressed',keys?'true':'false');legend();draw()});
  btn('All fields','plain',false,function(b){all=!all;open={};b.setAttribute('aria-pressed',all?'true':'false');legend();draw()});
  function legend(){document.querySelectorAll('.erd-legend .kl').forEach(function(e){e.hidden=!(keys||all)})}
  btn('Staff links','plain',false,function(b){staff=!staff;b.setAttribute('aria-pressed',staff?'true':'false');apply()});
  btn('Activity and document links','plain',false,function(b){fan=!fan;b.setAttribute('aria-pressed',fan?'true':'false');apply()});
  var sep=document.createElement('span');sep.className='sep';ctr.appendChild(sep);
  D.areas.forEach(function(a){
    var b=btn('<span class="dot"></span>'+esc(a.name),'',true,function(b){off[a.key]=!off[a.key];b.setAttribute('aria-pressed',off[a.key]?'false':'true');apply()});
    b.style.cssText='--ar:var(--ar-'+a.key+');--ar-bg:var(--ar-'+a.key+'-bg)'});
  draw();
})();
'''
