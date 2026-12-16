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
# Clusters are the architecture's areas. Grantmaking sits in the middle; the others surround it on a 3 x 2 grid.
# Each cluster lists its tables in sub-columns, the one nearest the middle last on the left and first on the right.
CLUSTERS = [
    {"name": "Admin Control Center", "cell": (0, 0), "cols": [["Users", "User Access Roles"]]},
    {"name": "Strategic Areas and Budgets", "cell": (0, 1), "cols": [["Funding Sources", "Budgets"], ["Strategic Areas", "Classifications"], ["Grant Budget Allocations", "Payment Budget Allocations"]]},
    {"name": "Application Programs and Review", "cell": (0, 2), "cols": [["Application Programs", "Form Responses", "Review Scores"]]},
    {"name": "Contact and Organization Relationships", "cell": (1, 0), "cols": [["Findings", "Filings", "Identifiers", "Organization Relationships", "Contact Relationships"], ["Organizations", "Engagement Parties", "Roles", "Contacts", "Activities", "Activity Links"]]},
    {"name": "Grantmaking", "cell": (1, 1), "cols": [["Reviews", "Budget Lines"], ["Engagement Relationships", "Engagements", "Disbursements"], ["Reports", "Milestones", "Results"]]},
    {"name": "Agreements", "cell": (1, 2), "cols": [["Agreements"]]},
    {"name": "Document Management", "cell": (1, 2), "cols": [["Documents", "Document Links"]]},
]
TYPE = {"text": "text", "longtext": "text", "url": "url", "email": "email", "phone": "phone", "date": "date", "money": "money", "percent": "percent",
        "boolean": "yes/no", "select": "list", "term": "code", "list": "text[]", "json": "json", "relationship": "list", "number": "number"}

def singular(t):
    w = snake(t)
    return w[:-3] + "y" if w.endswith("ies") else w[:-1] if w.endswith("s") else w

def build(m, C):
    place = {t: (ci, si, oi) for ci, cl in enumerate(CLUSTERS) for si, col in enumerate(cl["cols"]) for oi, t in enumerate(col)}
    nodes, edges = [], []
    def add_node(o, kind):
        name = o["name"]
        assert name in place, name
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
        nodes.append({"id": name, "row": o["row"], "kind": kind, "cl": place[name][0], "sc": place[name][1], "ord": place[name][2],
                      "area": C.AREA_OF_AREA[C.TABLE_AREA[name]], "areaName": C.TABLE_AREA[name], "keys": keys, "rest": rest})
    for o in m["objects"]: add_node(o, "object")
    for j in m["junctions"]: add_node(j, "junction")
    areas = [{"name": n, "key": k} for n, k in C.AREA_OF_AREA.items() if any(x["areaName"] == n for x in nodes)]
    clusters = [{"name": c["name"], "key": C.AREA_OF_AREA[c["name"]], "r": c["cell"][0], "c": c["cell"][1], "n": len(c["cols"])} for c in CLUSTERS]
    assert set(place) == {n["id"] for n in nodes}
    data = json.dumps({"nodes": nodes, "areas": areas, "clusters": clusters}).replace("</", "<\\/")
    return ('<div class="erd-controls" id="erd-controls"></div>'
            '<div class="erd-legend">'
            '<span class="kl"><b class="kb">PK</b>Primary key</span><span class="kl"><b class="kb">FK</b>Foreign key</span>'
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
#erd-svg .cluster rect{fill:var(--ar-bg);fill-opacity:.35;stroke:var(--ar);stroke-opacity:.45;stroke-width:1.2}
#erd-svg .cluster.core rect{fill-opacity:.6;stroke-opacity:.9;stroke-width:2}
#erd-svg .cluster text{font:800 13px var(--font);fill:var(--ar);letter-spacing:.01em}
#erd-svg.focus .cluster{opacity:.4}
#erd-svg .box{cursor:pointer}
#erd-svg .box .frame{fill:var(--bg);stroke:var(--ar);stroke-width:1.6}
#erd-svg .box .head{fill:var(--ar-bg)}
#erd-svg .box.junction .frame{stroke-dasharray:5 3}
#erd-svg .box.core .frame{stroke-width:2.6}
#erd-svg .box.core .title{font-size:16px}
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
  var off={}, open={}, all=false, keys=true, staff=false, fan=false, cur=null;
  function vis(n){return !off[n.area]}
  function rowsOf(n){return (all||open[n.id])?n.keys.concat(n.rest):keys?n.keys.concat(n.rest.slice(0,CORE[n.id]?4:2)):[]}
  var CORE={'Engagements':1,'Organizations':1,'Contacts':1}, SG=34, CP=18, LAB=34, CG=64, RG=56;
  function layout(){
    D.clusters.forEach(function(cl,i){cl.cols=[];for(var k=0;k<cl.n;k++)cl.cols.push([])});
    D.nodes.forEach(function(n){D.clusters[n.cl].cols[n.sc].push(n);n.w=CORE[n.id]?W+56:W;n.h=HEAD+rowsOf(n).length*RH+PAD});
    D.clusters.forEach(function(cl){
      cl.cols.forEach(function(c){c.sort(function(a,b){return a.ord-b.ord});c.h=c.reduce(function(s,n){return s+n.h},0)+(c.length-1)*VGAP});
      cl.cols.forEach(function(c){c.w=Math.max.apply(null,c.map(function(n){return n.w}))});cl.w=cl.cols.reduce(function(s,c){return s+c.w},0)+(cl.n-1)*SG+2*CP;cl.h=LAB+Math.max.apply(null,cl.cols.map(function(c){return c.h}))+CP;
    });
    var cells={},colW=[0,0,0],rowH=[0,0];
    D.clusters.forEach(function(cl){var k=cl.r+','+cl.c;(cells[k]=cells[k]||[]).push(cl)});
    Object.keys(cells).forEach(function(k){var l=cells[k],r=l[0].r,c=l[0].c;
      l.w=Math.max.apply(null,l.map(function(x){return x.w}));l.h=l.reduce(function(s,x){return s+x.h},0)+(l.length-1)*RG/2;
      colW[c]=Math.max(colW[c],l.w);rowH[r]=Math.max(rowH[r],l.h)});
    var colX=[M,M+colW[0]+CG,M+colW[0]+CG+colW[1]+CG],rowY=[M,M+rowH[0]+RG];
    Object.keys(cells).forEach(function(k){var l=cells[k],r=l[0].r,c=l[0].c,y=rowY[r]+(r===0?rowH[r]-l.h:0);
      l.forEach(function(cl){
        cl.x=c===0?colX[c]+colW[c]-cl.w:c===2?colX[c]:colX[c]+(colW[c]-cl.w)/2;cl.y=y;y+=cl.h+RG/2;
        var inner=cl.h-LAB-CP;
        cl.cols.forEach(function(col,si){var x=cl.x+CP+cl.cols.slice(0,si).reduce(function(s,c){return s+c.w+SG},0)+(col.w-0)/2,yy=cl.y+LAB+(inner-col.h)/2;col.forEach(function(n){n.x=x-n.w/2;n.y=yy;yy+=n.h+VGAP})});
      })});
    return {w:colX[2]+colW[2]+M, h:rowY[1]+rowH[1]+M};
  }
  function hash(s){var h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return Math.abs(h)}
  function draw(){
    while(svg.firstChild)svg.removeChild(svg.firstChild);
    var size=layout();svg.setAttribute('viewBox','0 0 '+size.w+' '+size.h);
    var defs=el('defs',{},svg);
    function marker(id,f){var mk=el('marker',{id:id,viewBox:'0 -8 20 16',refX:20,refY:0,markerWidth:20,markerHeight:16,markerUnits:'userSpaceOnUse',orient:'auto-start-reverse'},defs);f(mk)}
    marker('one',function(m){el('path',{d:'M11,-7 V7 M15,-7 V7','class':'mk'},m)});
    marker('zone',function(m){el('circle',{cx:8,cy:0,r:3.5,'class':'mkc'},m);el('path',{d:'M16,-7 V7','class':'mk'},m)});
    marker('many',function(m){el('circle',{cx:5,cy:0,r:3.5,'class':'mkc'},m);el('path',{d:'M11,0 L20,-7 M11,0 L20,7 M11,0 L20,0','class':'mk'},m)});
    var gC=el('g',{},svg), gE=el('g',{},svg), gN=el('g',{},svg);
    D.clusters.forEach(function(cl){
      var g=el('g',{'class':'cluster'+(cl.name==='Grantmaking'?' core':''),style:'--ar:var(--ar-'+cl.key+');--ar-bg:var(--ar-'+cl.key+'-bg)'},gC);
      el('rect',{x:cl.x,y:cl.y,width:cl.w,height:cl.h,rx:18},g);
      var t=el('text',{x:cl.x+CP,y:cl.y+23},g);t.textContent=cl.name;cl.g=g;
    });
    D.edges=[];
    D.nodes.forEach(function(c){c.keys.forEach(function(r,ri){if(!r.to)return;var p=byId[r.to];if(p)D.edges.push({a:c,b:p,row:ri,r:r})})});
    D.edges.forEach(function(e){
      var c=e.a,p=e.b,yc=e.row<rowsOf(c).length?c.y+HEAD+e.row*RH+RH/2+2:c.y+HEAD/2,yp=p.y+HEAD/2,d,off=(hash(p.id)%5-2)*6;
      if(c===p){var x=c.x+c.w;d='M'+x+','+yc+' H'+(x+16)+' V'+yp+' H'+x}
      else if(c.x+c.w<p.x){var x=(c.x+c.w+p.x)/2+off;d='M'+(c.x+c.w)+','+yc+' H'+x+' V'+yp+' H'+p.x}
      else if(p.x+p.w<c.x){var x=(p.x+p.w+c.x)/2+off;d='M'+c.x+','+yc+' H'+x+' V'+yp+' H'+(p.x+p.w)}
      else if(Math.abs(c.x-p.x)<1){var x=c.x+c.w+12+(hash(p.id)%3)*6;d='M'+(c.x+c.w)+','+yc+' H'+x+' V'+yp+' H'+(p.x+p.w)}
      else{var down=p.y>c.y,y0=down?c.y+c.h:c.y,y1=down?p.y:p.y+p.h,ym=(y0+y1)/2+off,xc=c.x+c.w/2,xp=p.x+p.w/2;d='M'+xc+','+y0+' V'+ym+' H'+xp+' V'+y1}
      var g2=el('g',{'class':'edge'},gE);el('path',{d:d,'marker-start':'url(#many)','marker-end':'url(#'+(e.r.card||'one')+')'},g2);e.g=g2;
    });
    D.nodes.forEach(function(n){
      var g=el('g',{'class':'box '+n.kind+(CORE[n.id]?' core':''),tabindex:0,role:'button','aria-label':n.id,style:'--ar:var(--ar-'+n.area+');--ar-bg:var(--ar-'+n.area+'-bg)'},gN);
      el('rect',{x:n.x,y:n.y,width:n.w,height:n.h,rx:8,'class':'frame'},g);
      el('path',{d:'M'+(n.x+1)+','+(n.y+HEAD)+' V'+(n.y+8)+' Q'+(n.x+1)+','+(n.y+1)+' '+(n.x+8)+','+(n.y+1)+' H'+(n.x+n.w-8)+' Q'+(n.x+n.w-1)+','+(n.y+1)+' '+(n.x+n.w-1)+','+(n.y+8)+' V'+(n.y+HEAD)+' Z','class':'head'},g);
      el('line',{x1:n.x,x2:n.x+n.w,y1:n.y+HEAD,y2:n.y+HEAD,'class':'rule'},g);
      var t=el('text',{x:n.x+10,y:n.y+20,'class':'title'},g);t.textContent=n.id;
      if(n.rest.length&&!all){var tg=el('text',{x:n.x+n.w-10,y:n.y+21,'text-anchor':'end','class':'tog'},g);tg.textContent=open[n.id]?'−':'+';
        var hit=el('rect',{x:n.x+n.w-28,y:n.y,width:28,height:HEAD,fill:'transparent'},g);
        hit.addEventListener('click',function(ev){ev.stopPropagation();open[n.id]=!open[n.id];draw()})}
      rowsOf(n).forEach(function(r,i){
        var y=n.y+HEAD+i*RH+RH/2+6;
        if(r.k){var k=el('text',{x:n.x+10,y:y,'class':'k'},g);k.textContent=r.k}
        var f=el('text',{x:n.x+34,y:y,'class':'f'+(r.id||r.k==='PK'?' id':'')},g);f.textContent=r.n;
        if(r.t){var tt=el('text',{x:n.x+n.w-10,y:y,'text-anchor':'end','class':'t'},g);tt.textContent=r.t}
        if(i===n.keys.length-1&&rowsOf(n).length>n.keys.length)el('line',{x1:n.x+8,x2:n.x+n.w-8,y1:y+6,y2:y+6,'class':'rule'},g);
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
    D.clusters.forEach(function(cl){cl.g.style.display=off[cl.key]?'none':''});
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
  btn('Key fields','plain',true,function(b){keys=!keys;b.setAttribute('aria-pressed',keys?'true':'false');legend();draw()});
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
