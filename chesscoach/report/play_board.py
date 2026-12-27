"""Saisie d'un coup sur l'échiquier partagé (doigt ou souris), pour les leçons et les parties (D-018).

Toucher une pièce puis sa case d'arrivée, ou la glisser. Les coups légaux viennent de python-chess ; quand un
pion arrive au bout, le joueur choisit sa pièce.
"""

INPUT_CSS = """
.wrap.narrow{max-width:560px}.boardwrap{position:relative}svg.board{max-width:none}
.btn{min-height:44px;padding:10px 16px;font:inherit;display:inline-block}.btn.main{background:#3f6b2f;border-color:#558a41;color:#fff;font-weight:650}
.btn:focus-visible,a:focus-visible,summary:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.row{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}.muted{color:var(--muted)}.panel{margin-top:12px;min-height:150px}
.panel p{margin:8px 0 0}.big{font-size:1.25rem;font-weight:700}.ok{color:var(--green)}.no{color:var(--orange)}
.promo{position:absolute;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;gap:8px;border-radius:8px}
.promo button{width:64px;height:64px;background:#eeeed2;border:0;border-radius:10px;cursor:pointer}.promo svg{width:54px;height:54px}
.bar{height:6px;border-radius:3px;background:var(--panel2);overflow:hidden;margin:10px 0}.bar i{display:block;height:100%;background:var(--green)}
"""

INPUT_JS = """
const post=(u,b)=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json()).then(j=>{if(j.ok===false)throw new Error(j.error);return j});
const fr=s=>s.replace(/[KQRBN]/g,c=>({K:'R',Q:'D',R:'T',B:'F',N:'C'}[c]));
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function boardInput(svg,api){let sel=null,drag=null;
const nm=(f,r)=>'abcdefgh'[f]+(r+1);
const from=(f,r)=>api.legal().filter(c=>c.startsWith(nm(f,r)));
function extra(){const e={hl:[],dots:[]};if(!sel)return e;e.hl.push([sel[0],sel[1],'#f6f669']);const b=parseFen(api.fen());
for(const c of from(...sel)){const t=uciSq(c.slice(2,4));e.dots.push([t[0],t[1],!!b[t[0]+','+t[1]]])}return e}
function attempt(a,s){const codes=from(...a).filter(c=>c.slice(2,4)===nm(...s));if(!codes.length)return false;sel=null;
if(codes.length===1)api.move(codes[0]);else promote(codes);return true}
function promote(codes){const w=api.fen().split(' ')[1];const d=document.createElement('div');d.className='promo';let armed=false;d.addEventListener('pointerdown',()=>{armed=true},true);// le doigt qui vient de jouer ne doit pas choisir

const names={q:'dame',r:'tour',b:'fou',n:'cavalier'};
for(const p of 'qrbn'){const c=codes.find(x=>x[4]===p);if(!c)continue;const b=document.createElement('button');b.setAttribute('aria-label','Promouvoir en '+names[p]);
b.innerHTML=`<svg viewBox="0 0 45 45"><use href="#${w}${p}" width="45" height="45"/></svg>`;b.onclick=e=>{e.stopPropagation();if(!armed&&e.detail)return;d.remove();api.move(c)};d.append(b)}
d.onclick=()=>{if(!armed)return;d.remove();api.draw()};svg.parentNode.append(d)}
svg.addEventListener('pointerdown',ev=>{const s=squareAt(svg,ev);if(!s||!api.legal().length)return;if(sel&&attempt(sel,s))return;
if(from(...s).length){sel=s;api.draw();const el=[...svg.querySelectorAll('.pc')].find(e=>+e.dataset.f===s[0]&&+e.dataset.r===s[1]);drag={from:s,el,x:ev.clientX,y:ev.clientY};svg.setPointerCapture(ev.pointerId)}else{sel=null;api.draw()}});
svg.addEventListener('pointermove',ev=>{if(!drag||!drag.el)return;if(!drag.moved&&Math.hypot(ev.clientX-drag.x,ev.clientY-drag.y)<8)return;
const pt=svg.createSVGPoint();pt.x=ev.clientX;pt.y=ev.clientY;const p=pt.matrixTransform(svg.getScreenCTM().inverse());drag.el.setAttribute('x',p.x-22.5);drag.el.setAttribute('y',p.y-22.5);drag.moved=true});
svg.addEventListener('pointerup',ev=>{if(!drag)return;const d=drag;drag=null;if(!d.moved)return;const s=squareAt(svg,ev);if(!s||!attempt(d.from,s)){sel=null;api.draw()}});
svg.addEventListener('pointercancel',()=>{if(drag){drag=null;sel=null;api.draw()}});
return {extra,clear(){sel=null}}}
function lastHl(e,m){if(m)e.hl.unshift([...uciSq(m.slice(0,2)),'#f6f669'],[...uciSq(m.slice(2,4)),'#f6f669']);return e}
"""
