/* v2 app: plan builder with game-style placement. */
(function(){
const E=PBE,E2=PBE2,LS='haydamaka-boxes-v2',LSL='haydamaka-boxes-lang';
const DR0={width:518,depth:455,height:160};
const clone=o=>JSON.parse(JSON.stringify(o));
const emptyDoc=()=>({mode:'drawer',drawer:Object.assign({},DR0),boxes:[],nextId:1,env:1});
const S={lang:(()=>{try{return localStorage.getItem(LSL)||'uk'}catch(e){return'uk'}})(),doc:emptyDoc(),undo:[],redo:[],
  v:{sels:[],tab:'plan',tool:'boxes',zoom:1,sel:null,selIssue:null,armed:null,open:{space:true,boxes:true,check:true,print:true}},drag:null,lastP:null,exporting:null,timers:[]};
try{const d=JSON.parse(localStorage.getItem(LS)||'null');if(d&&d.boxes){S.doc=Object.assign(emptyDoc(),d);E2.normalize(S.doc);}}catch(e){}
const uk=()=>S.lang==='uk';
const t=()=>Object.assign({},PB_I18N[S.lang],PB2_I18N[S.lang]);
const F={loc:()=>uk()?'uk-UA':'en-GB',
  n:(v,d=2)=>new Intl.NumberFormat(F.loc(),{maximumFractionDigits:d,useGrouping:false}).format(+v),
  n1:v=>new Intl.NumberFormat(F.loc(),{minimumFractionDigits:1,maximumFractionDigits:1,useGrouping:false}).format(+v),
  mm:(v,d=2)=>F.n(v,d)+'\u00a0'+(uk()?'мм':'mm'),g:v=>F.n(v,0)+'\u00a0'+(uk()?'г':'g'),
  kg:v=>new Intl.NumberFormat(F.loc(),{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false}).format(v/1000)+'\u00a0'+(uk()?'кг':'kg'),
  pl:(n,forms)=>{const r=new Intl.PluralRules(uk()?'uk':'en').select(n);if(uk())return forms[{one:0,few:1,many:2,other:3}[r]];return r==='one'?forms[0]:forms[1];},
  sides:a=>a.map(s=>t().side[s]).join(', '),fam:id=>{const f=E2.PRESETS.find(p=>p.id===id);return f?f.title[S.lang]:id;},field:k=>k,
  issue:it=>{const T=t();const fn=(T.issue2&&T.issue2[it.code])||T.issue[it.code];return fn?fn(it.v||{},F):it.code;},dims:o=>`${F.n(o[0])} × ${F.n(o[1])} × ${F.n(o[2])}`,
  esc:s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))};
const esc=F.esc;
let _lk,_lm;function L(){const k=JSON.stringify(S.doc);if(k!==_lk){_lk=k;_lm=E2.compute(S.doc);}return _lm;}
function trayDims(w,d){return `${F.n(w,1)} × ${F.n(d,1)} ${uk()?'мм':'mm'}`;}
function famTitle(f){return f.type==='tray'?`${uk()?'Лоток':'Tray'} ${trayDims(f.trayInner,f.trayDepth)}`:f.title[S.lang];}

/* ---------- selection ---------- */
function sels(){return S.v.sels.filter(id=>S.doc.boxes.some(b=>b.id===id));}
function setSel(ids,primary){S.v.sels=ids.slice();S.v.sel=primary!=null?primary:(ids.length?ids[ids.length-1]:null);}
/* ---------- commands (undoable) ---------- */
function commit(kind,mut,keep){const before=clone(S.doc);mut(S.doc);E2.normalize(S.doc,keep);S.undo.push({kind,before,after:clone(S.doc)});S.redo=[];persist();render();}
function undo(){const u=S.undo.pop();if(!u)return;S.doc=u.before;S.redo.push(u);setSel([]);persist();render();}
function redo(){const r=S.redo.pop();if(!r)return;S.doc=r.after;S.undo.push(r);setSel([]);persist();render();}
function persist(){try{localStorage.setItem(LS,JSON.stringify(S.doc));}catch(e){}}
function place(g){commit('place',d=>{const b={id:d.nextId++,f:g.f,x:g.x,y:g.y};if(g.f==='tray'){b.tw=g.tw;b.td=g.td;}d.boxes.push(b);});}
function move(id,g){commit('move',d=>{const b=d.boxes.find(x=>x.id===id);b.x=g.x;b.y=g.y;if(g.f==='tray'){b.tw=g.tw;b.td=g.td;}});}
function removeBoxes(ids){if(!ids.length)return;const s=new Set(ids);commit('remove',d=>{d.boxes=d.boxes.filter(b=>!s.has(b.id));});setSel([]);toast(t().removedN(ids.length,F));render();}
function moveBoxes(g){commit('move',d=>{g.items.forEach(it=>{const b=d.boxes.find(x=>x.id===it.src);if(!b)return;b.x=it.x;b.y=it.y;if(it.f==='tray'){b.tw=it.tw;b.td=it.td;}});});}
function copyBoxes(g){const ids=[];commit('copy',d=>{g.items.forEach(it=>{const nb={id:d.nextId++,f:it.f,x:it.x,y:it.y};if(it.f==='tray'){nb.tw=it.tw;nb.td=it.td;}if(it.v)nb.v=it.v;d.boxes.push(nb);ids.push(nb.id);});});setSel(ids,ids[0]);render();toast(t().copied(ids.length,F));}
function lockMany(ids,v){commit('lock',d=>{ids.forEach(id=>{const b=d.boxes.find(x=>x.id===id);if(!b)return;if(!v)delete b.v;else if(E2.famOf(b).variants.some(x=>x.stem===v))b.v=v;});});}

/* ---------- toast / export ---------- */
let toastT;function toast(m){const el=document.getElementById('toast');el.textContent=m;el.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>el.classList.remove('show'),4500);}
function zipState(){const Lx=L(),T=t();if(!Lx.cells.length)return{off:true,tip:T.zipOffEmpty};if(Lx.errors.length)return{off:true,tip:T.zipOffErr(Lx.errors.length,F)};return{off:!!S.exporting,tip:''};}
function startZip(){if(zipState().off)return;const n=L().totals.files;S.exporting={k:1,n};render();
  const step=()=>{if(!S.exporting)return;if(S.exporting.k>=n){S.exporting=null;render();toast(t().zipDone(n,F));return;}S.exporting.k++;render();S.timers.push(setTimeout(step,480));};S.timers.push(setTimeout(step,480));}
function zipBtn(cls){const T=t(),z=zipState();return`<span class="tipw${cls?' blockw':''}" ${z.tip?`data-tip="${esc(z.tip)}"`:''}><button class="pri${cls?' full':''}" data-act="zip" ${z.off?'disabled':''}>${S.exporting?T.zipBusy(S.exporting.k,S.exporting.n,F):T.zip(L().totals.files)}</button></span>`;}

/* ---------- header ---------- */
const GH='<svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';
function header(){const T=t();const u=S.undo[S.undo.length-1],r=S.redo[S.redo.length-1];
  return`<div class="titles"><h1>${T.title}</h1><span class="subtitle">${T.subtitle}</span></div><button class="sm about-btn" data-act="rules">${PB2_ABOUT.S[S.lang].btn}</button><span class="spec"></span><div class="hgroup"><button data-act="undo" ${u?'':'disabled'} title="${esc(T.undoTip(u&&T.cmd2[u.kind]))}">↶ ${T.undo}</button><button data-act="redo" ${r?'':'disabled'} title="${esc(T.redoTip(r&&T.cmd2[r.kind]))}">${T.redo} ↷</button></div>${zipBtn()}
  <select data-k="lang" aria-label="Language"><option value="uk" ${uk()?'selected':''}>Українська</option><option value="en" ${uk()?'':'selected'}>English</option></select><a id="source" href="https://github.com/olya-haydamaka" target="_blank" rel="noopener" title="${T.source}" aria-label="${T.source}">${GH}</a>`;}

/* ---------- plan ---------- */
let VIEW=null;
function viewOf(Lx){const d=S.doc;if(d.mode==='drawer'){const dr=d.drawer,b=Lx.bounds;const v={x0:0,y0:0,x1:dr.width,y1:dr.depth};if(b){v.x0=Math.min(0,b.x0);v.y0=Math.min(0,b.y0);v.x1=Math.max(v.x1,b.x1);v.y1=Math.max(v.y1,b.y1);}return v;}
  const M=200;let v=Lx.bounds?{x0:Lx.bounds.x0-M,y0:Lx.bounds.y0-M,x1:Lx.bounds.x1+M,y1:Lx.bounds.y1+M}:{x0:-60,y0:-40,x1:640,y1:420};
  const gw=700-(v.x1-v.x0),gh=460-(v.y1-v.y0);if(gw>0){v.x0-=gw/2;v.x1+=gw/2;}if(gh>0){v.y0-=gh/2;v.y1+=gh/2;}return v;}
const f2=n=>+(+n).toFixed(2);
/* Trays are drawn from their real lock sets (opposite each neighbour's), not from a stock pictogram. */
function traySVG(c,Ys,extra){const T=E.T,P=E.P,X=c.x,Yc=Ys(c.y+c.d);const sides=(E.SIDES_OF[c.variant]||[]).map(s=>c.turned?E2.ROT[s]:s);
  let rail='',slot='';const R4=(x0,y0,x1,y1)=>{const ax=Math.min(x0,x1),ay=Math.min(y0,y1);return`M${f2(ax)} ${f2(ay)}h${f2(Math.abs(x1-x0))}v${f2(Math.abs(y1-y0))}h${f2(-Math.abs(x1-x0))}Z`;};
  // face rect helper: t = position along face (absolute mm), n = outward offset (mm); returns svg rect
  const fr=(side,t0,t1,n0,n1)=>{if(side==='N')return R4(t0,Ys(c.y+c.d+n0),t1,Ys(c.y+c.d+n1));if(side==='S')return R4(t0,Ys(c.y-n0),t1,Ys(c.y-n1));
    if(side==='E')return R4(c.x+c.w+n0,Ys(t0),c.x+c.w+n1,Ys(t1));return R4(c.x-n0,Ys(t0),c.x-n1,Ys(t1));};
  sides.forEach(sd=>{const sets=(c.custom&&c.custom[sd])||E2.stdSets(c,sd);sets.forEach(st=>{const r=st.rail,s=st.slot;
    rail+=fr(sd,r-0.63,r+0.63,-0.63,1.76)+fr(sd,r-4,r+4,1.76,P);
    slot+=fr(sd,s-5.51,s-4.25,-0.63,P)+fr(sd,s+4.25,s+5.51,-0.63,P)+fr(sd,s-4.25,s-0.88,1.76,P)+fr(sd,s+0.88,s+4.25,1.76,P);});});
  const ns='vector-effect="non-scaling-stroke"';
  return`<g class="cell${extra||''}" data-id="${c.id}" data-index="${c.index}" data-family="${c.family}" data-variant="${c.variant}" data-turn="0"><path class="interior" d="${PBD.rr(X+T,Yc+T,c.w-2*T,c.d-2*T,3-T)}" fill="${c.f.color}"/>${rail?`<path class="rail" d="${rail}" fill="#5DCAA5" stroke="#0F6E56" stroke-width="0.75" ${ns}/>`:''}${slot?`<path class="slot" d="${slot}" fill="#F0997B" stroke="#993C1D" stroke-width="0.75" ${ns}/>`:''}<path class="wall" d="${PBD.rr(X,Yc,c.w,c.d,3)}${PBD.rr(X+T,Yc+T,c.w-2*T,c.d-2*T,3-T)}" fill-rule="evenodd" fill="#B4B2A9" stroke="#5F5E5A" stroke-width="1" ${ns}/><rect class="hit" x="${f2(X)}" y="${f2(Yc)}" width="${c.w}" height="${c.d}" fill="transparent"/></g>`;}
function cellSVG(c,Ys,fs,px,extra){if(c.f.type==='tray')return traySVG(c,Ys,extra);const f=c.f,p=PBD.picto(f,c.variant),X=c.x,Yc=Ys(c.y+c.d);let wx=p.x0,wy=p.y0;if(c.turned){wx=p.vw-p.x0-c.w;wy=p.vh-p.y0-c.d;}
  const tr=`translate(${f2(X-wx)} ${f2(Yc-wy)})`+(c.turned?` rotate(180 ${f2(p.vw/2)} ${f2(p.vh/2)})`:'');
    return`<g class="cell${extra||''}" data-id="${c.id}" data-index="${c.index}" data-family="${c.family}" data-variant="${c.variant}" data-turn="${c.turned?180:0}"><g transform="${tr}"><path class="interior" d="${PBD.rr(p.x0+E.T,p.y0+E.T,c.w-2*E.T,c.d-2*E.T,3-E.T)}" fill="${f.color}"/>${p.body}</g><rect class="hit" x="${f2(X)}" y="${f2(Yc)}" width="${c.w}" height="${c.d}" fill="transparent"/></g>`;}
function planSVG(Lx,v,s){const T=t();const px=n=>n/s;const ml=px(48),mr=px(40),mt=px(42),mb=px(50);const W=v.x1-v.x0,H=v.y1-v.y0;const Ys=y=>v.y1-y;const fs=px(11),fsS=px(10);const P=E2.PITCH;
  const dr=S.doc.mode==='drawer'?S.doc.drawer:null;
  let o=`<svg id="plan" class="plan${S.v.armed?' armed':''}" overflow="visible" xmlns="http://www.w3.org/2000/svg" viewBox="${f2(v.x0-ml)} ${f2(-mt)} ${f2(W+ml+mr)} ${f2(H+mt+mb)}" width="${Math.round((W+ml+mr)*s)}" height="${Math.round((H+mt+mb)*s)}" font-family="JetBrains Mono, monospace">`;
  o+=`<defs><pattern id="blk" patternUnits="userSpaceOnUse" width="${f2(px(7))}" height="${f2(px(7))}" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${f2(px(7))}" stroke="#2b241d" stroke-width="2" vector-effect="non-scaling-stroke"/></pattern></defs>`;
  const gx0=dr?0:v.x0,gx1=dr?dr.width:v.x1,gy0=dr?0:v.y0,gy1=dr?dr.depth:v.y1;
  o+=`<rect class="ground" x="${f2(gx0)}" y="${f2(Ys(gy1))}" width="${f2(gx1-gx0)}" height="${f2(gy1-gy0)}" fill="#f7f3ec"/>`;
  for(let r=Math.ceil((gy0+0.01)/P);r*P<gy1-0.01;r++)o+=`<line x1="${f2(gx0)}" x2="${f2(gx1)}" y1="${f2(Ys(r*P-E2.G/2))}" y2="${f2(Ys(r*P-E2.G/2))}" stroke="#e2d9cb" stroke-width="1" stroke-dasharray="2 3" vector-effect="non-scaling-stroke"/>`;
  if(!dr){const PX=113.52+E2.G;for(let k=Math.ceil(v.x0/PX);k*PX<v.x1;k++)o+=`<line y1="0" y2="${f2(H)}" x1="${f2(k*PX-E2.G/2)}" x2="${f2(k*PX-E2.G/2)}" stroke="#ece5d9" stroke-width="1" stroke-dasharray="2 3" vector-effect="non-scaling-stroke"/>`;}
  if(!Lx.cells.length){const lines=dr?T.emptyPlan:T.emptyPlanFree;const cx=dr?dr.width/2:(v.x0+v.x1)/2,cy=dr?Ys(dr.depth/2):H/2;
    o+=`<text x="${f2(cx)}" y="${f2(cy-(lines.length-1)*px(9))}" font-size="${f2(px(13))}" fill="#8a7862" text-anchor="middle">${lines.map((l,i)=>`<tspan x="${f2(cx)}" dy="${i?f2(px(18)):0}">${esc(l)}</tspan>`).join('')}</text>`;}
  const pc=new Map(),mk=[],slots={};Lx.issues.forEach(it=>{if(it.level==='error')(it.cells||[]).forEach(i=>pc.set(i,it.n));const c0=(it.cells||[])[0];if(c0!=null){slots[c0]=slots[c0]||0;mk.push({cell:c0,n:it.n,slot:slots[c0]++});}});
  let dim=null;if(S.v.selIssue){const it=Lx.issues.find(i=>i.n===S.v.selIssue);if(it)dim=new Set(it.cells||[]);}
  Lx.cells.forEach(c=>{o+=cellSVG(c,Ys,fs,px,(S.v.sels.includes(c.id)?' sel':'')+(dim&&!dim.has(c.index)?' dim':''));});
  Lx.cells.forEach(c=>{const Yc=Ys(c.y+c.d);if(pc.has(c.index))o+=`<path class="problem" d="${PBD.rr(c.x,Yc,c.w,c.d,3)}" fill="none" stroke="#2b241d" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    if(S.v.sels.length===1&&S.v.sels[0]===c.id&&c.f.type==='tray'&&!S.v.armed){const hs=px(11),hh=px(5);o+=`<rect class="rzframe" x="${f2(c.x)}" y="${f2(Yc)}" width="${c.w}" height="${c.d}" fill="none" stroke="#2b241d" stroke-width="1.2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
      [['E',c.x+c.w,Yc+c.d/2,hh,hs],['W',c.x,Yc+c.d/2,hh,hs],['N',c.x+c.w/2,Yc,hs,hh],['S',c.x+c.w/2,Yc+c.d,hs,hh]].forEach(([sd,cx,cy,w,h])=>{o+=`<rect class="rh" data-side="${sd}" data-id="${c.id}" x="${f2(cx-w/2-px(4))}" y="${f2(cy-h/2-px(4))}" width="${f2(w+px(8))}" height="${f2(h+px(8))}" fill="transparent"/><rect class="rhv" x="${f2(cx-w/2)}" y="${f2(cy-h/2)}" width="${f2(w)}" height="${f2(h)}" fill="#fff" stroke="#2b241d" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none"/>`;});}
    if(S.v.sels.includes(c.id)){const k=E.T+1.2;o+=`<path class="selmark" d="${PBD.rr(c.x+k,Yc+k,c.w-2*k,c.d-2*k,1.5)}" fill="#2b241d" fill-opacity=".14" stroke="#2b241d" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;}});
  mk.forEach(m=>{const c=Lx.cells[m.cell];const sz=px(15),mx=c.x+px(4)+m.slot*(sz+px(3)),my=Ys(c.y+c.d)+px(4);o+=`<g class="marker" pointer-events="none"><rect x="${f2(mx)}" y="${f2(my)}" width="${f2(sz)}" height="${f2(sz)}" fill="#2b241d"/><text x="${f2(mx+sz/2)}" y="${f2(my+sz*0.7)}" font-size="${f2(px(10))}" text-anchor="middle" fill="#fff">${m.n}</text></g>`;});
  if(dr){o+=`<rect x="0" y="${f2(Ys(dr.depth))}" width="${dr.width}" height="${dr.depth}" fill="none" stroke="#5b4e3e" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    o+=`<text x="0" y="${f2(Ys(dr.depth)-px(24))}" font-size="${f2(fsS)}" fill="#8a7862" letter-spacing=".06em">${T.drawerLabel(dr,F)}</text>`;
    }
  else if(Lx.bounds){const b=Lx.bounds;o+=`<text x="${f2((b.x0+b.x1)/2)}" y="${f2(Ys(b.y0)+px(30))}" font-size="${f2(fsS)}" fill="#5b4e3e" text-anchor="middle">${T.freeDims(b.x1-b.x0,b.y1-b.y0,F)}</text>`;}
  const fx=dr?dr.width/2:(v.x0+v.x1)/2,top=dr?Ys(dr.depth):0;
  o+=`<text x="${f2(fx)}" y="${f2(top-px(8))}" font-size="${f2(fsS)}" fill="#5b4e3e" text-anchor="middle" letter-spacing=".08em">▲ ${T.front}</text><text x="${f2(fx)}" y="${f2((dr?Ys(0):H)+px(17))}" font-size="${f2(fsS)}" fill="#8a7862" text-anchor="middle" letter-spacing=".08em">${T.back}</text>`;
  const sb=W>300?100:50,sx=v.x1-sb,sy=H+px(34);o+=`<rect x="${f2(sx)}" y="${f2(sy)}" width="${sb/2}" height="${f2(px(4))}" fill="#5b4e3e"/><rect x="${f2(sx+sb/2)}" y="${f2(sy)}" width="${sb/2}" height="${f2(px(4))}" fill="#fff" stroke="#5b4e3e" stroke-width="1" vector-effect="non-scaling-stroke"/><text x="${f2(sx-px(6))}" y="${f2(sy+px(4))}" font-size="${f2(fsS)}" fill="#8a7862" text-anchor="end">${F.mm(sb)}</text>`;
  return o+`<g id="ghost" pointer-events="none"></g><g id="hov" pointer-events="none"></g></svg>`;}
let SCALE=1;
/* ghost: the box under the cursor, valid or blocked, with the variant it would get and the joints it would make */
function ghostAt(p,dd){const d=dd!==undefined?dd:S.drag,fam=d?d.f:S.v.armed;if(!fam||!p)return null;
  const mv=!!(d&&d.kind==='move');const ids=mv?d.ids:[];const copy=mv&&d.copy;const ignore=mv&&!copy?new Set(ids):null;const off=mv?d.off:null;
  let g=E2.snap(S.doc,fam,p.x,p.y,off,ignore);const dr=S.doc.mode==='drawer'?S.doc.drawer:null;
  if(dr&&(p.x<-40||p.y<-40||p.x>dr.width+40||p.y>dr.depth+40)){g.ok=false;g.reason='outside';g.x=p.x-g.w/2;g.y=p.y-g.d/2;}
  const b0=mv?S.doc.boxes.find(b=>b.id===d.id):null;g.copy=copy;g.items=[{src:mv?d.id:null,f:g.f,x:g.x,y:g.y,tw:g.tw,td:g.td,v:b0?b0.v:undefined}];
  if(mv&&ids.length>1&&b0){const dx=g.x-b0.x,dy=g.y-b0.y;
    ids.forEach(id=>{if(id===d.id)return;const b=S.doc.boxes.find(x=>x.id===id);if(!b)return;const it={src:id,f:b.f,x:+(b.x+dx).toFixed(2),y:+(b.y+dy).toFixed(2),tw:b.tw,td:b.td,v:b.v};g.items.push(it);
      if(g.ok){const r=E2.rectOf(it);if(dr&&(r.x<-0.01||r.y<-0.01||r.x+r.w>dr.width+0.01||r.y+r.d>dr.depth+0.01)){g.ok=false;g.reason='outside';}else if(E2.blocked(S.doc,r,ignore)){g.ok=false;g.reason='occupied';}}});}
  return g;}
function drawGhost(g){const el=document.getElementById('ghost');if(!el)return;if(!g){el.innerHTML='';return;}const T=t();const s=SCALE,px=n=>n/s,Ys=y=>VIEW.y1-y,fs=px(11);
  const mv=S.drag&&S.drag.kind==='move';const hide=new Set(mv&&!g.copy?S.drag.ids:[]);
  const doc2=Object.assign({},S.doc,{boxes:S.doc.boxes.filter(b=>!hide.has(b.id)).concat(g.items.map((it,k)=>Object.assign({id:-1-k,f:it.f,x:it.x,y:it.y},it.f==='tray'?{tw:it.tw,td:it.td}:{},it.v?{v:it.v}:{})))});
  const L2=E2.compute(doc2);let h='';let j=0;
  g.items.forEach((it,k)=>{const c=L2.cells.find(x=>x.id===-1-k);if(!c)return;const Yc=Ys(c.y+c.d);
    h+=`<g opacity="${g.ok?0.92:0.45}">${cellSVG(c,Ys,fs,px,' ghostcell')}</g>`;
    if(g.ok){h+=`<path d="${PBD.rr(c.x-px(2),Yc-px(2),c.w+px(4),c.d+px(4),3+px(2))}" fill="none" stroke="#2b241d" stroke-width="2" vector-effect="non-scaling-stroke"/>`;h+=PBD.hoverJoints({cells:L2.cells,D:VIEW.y1},c.index,null).replace(/^<path[^>]*\/>/,'');}
    else h+=`<path d="${PBD.rr(c.x,Yc,c.w,c.d,3)}" fill="url(#blk)" opacity=".5"/><path d="${PBD.rr(c.x,Yc,c.w,c.d,3)}" fill="none" stroke="#2b241d" stroke-width="2" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/>`;
    j+=c.contacts.filter(q=>q.kind==='joint'&&(q.a===c.index||q.b===c.index)).length;});
  const c0=L2.cells.find(x=>x.id===-1);if(!c0){el.innerHTML=h;return;}const Y0=Ys(c0.y+c0.d);
  const n=g.items.length;let label=g.ok?(n>1?T.gGroup(n,F):`${T.gJoints(j,F)}${g.f==='tray'?' · '+trayDims(g.tw,g.td):''}`):(g.reason==='outside'?T.rOutside:g.reason==='narrow'?T.rNarrow:T.rOccupied);
  if(g.copy)label='+ '+T.gCopy+' · '+label;
  const tw=px(label.length*6.9+14),th=px(19),tx=c0.x+c0.w/2-tw/2,ty=Y0-th-px(6);
  h+=`<rect x="${f2(tx)}" y="${f2(ty)}" width="${f2(tw)}" height="${f2(th)}" fill="${g.ok?'#2b241d':'#fff'}" stroke="#2b241d" stroke-width="1" vector-effect="non-scaling-stroke"/><text x="${f2(c0.x+c0.w/2)}" y="${f2(ty+th*0.68)}" font-size="${f2(px(11))}" text-anchor="middle" fill="${g.ok?'#fff':'#2b241d'}">${esc(label)}</text>`;
  el.innerHTML=h;}
function drawRzLabel(r,d){const el=document.getElementById('ghost');if(!el)return;const px=n=>n/SCALE,Ys=y=>VIEW.y1-y;const b=S.doc.boxes.find(x=>x.id===d.id);const f=E2.famOf(b);const label=trayDims(r.tw,r.td)+(r.snapTo==='row'?' · '+t().snapRow:r.snapTo==='edge'?' · '+t().snapEdge:r.snapTo==='align'?' · '+t().snapAlign:'');
  const tw=px(label.length*6.9+14),th=px(19),cx=b.x+f.outer[0]/2,ty=Ys(b.y+f.outer[1])-th-px(8);el.innerHTML=`<rect x="${f2(cx-tw/2)}" y="${f2(ty)}" width="${f2(tw)}" height="${f2(th)}" fill="#2b241d"/><text x="${f2(cx)}" y="${f2(ty+th*0.68)}" font-size="${f2(px(11))}" text-anchor="middle" fill="#fff">${esc(label)}</text>`;}
function toMM(e,free){const svg=document.getElementById('plan');if(!svg||!VIEW)return null;const r=svg.getBoundingClientRect();if(!free&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))return null;
  const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const q=pt.matrixTransform(svg.getScreenCTM().inverse());return{x:q.x,y:VIEW.y1-q.y};}

/* ---------- stage ---------- */
function stage(){const T=t(),Lx=L(),tab=S.v.tab;
  let bar=`<div class="stbar"><div class="seg"><button data-act="tab" data-v="plan" class="${tab==='plan'?'on':''}">${T.tabPlan}</button><button data-act="tab" data-v="3d" class="${tab==='3d'?'on':''}">${T.tab3d}</button><button data-act="tab" data-v="print" class="${tab==='print'?'on':''}">${T.tabPrint}</button></div><span class="sp"></span>`;
  if(tab==='plan')bar+=`<div class="legend"><span><i class="rail"></i>${uk()?'Т-рейка':'T-rail'}</span><span><i class="slot"></i>${uk()?'Т-паз':'T-slot'}</span><span><i class="jt"></i>${uk()?'з’єднання':'joint'}</span><span><i class="lo"></i>${uk()?'дотик без замка':'loose'}</span><span><i class="pr"></i>${uk()?'проблема':'problem'}</span></div><button class="sm" data-act="clear" ${Lx.cells.length?'':'disabled'}>${T.clear}</button>`;
  bar+=`</div>`;
  if(tab==='3d'){const st=document.getElementById('stage');const w=(st&&st.clientWidth||900)-40,h=(st&&st.clientHeight||700)-54;return bar+`<div id="viewport"><div id="view">${PB3D.view(Lx,S.doc.mode==='drawer'?S.doc.drawer:null,{t:T,F,w,h})}</div></div>`;}
  if(tab==='print')return bar+`<div id="viewport"><div id="view">${printList(Lx)}</div></div>`;
  const st=document.getElementById('stage');const vp0=document.getElementById('viewport');const sw=st.clientWidth||900,sh=st.clientHeight||700;VIEW=viewOf(Lx);const W=VIEW.x1-VIEW.x0,H=VIEW.y1-VIEW.y0;
  const vwEl=document.getElementById('view');const vW=S.vsz?S.vsz[0]:(vwEl?vwEl.clientWidth:sw-40),vH=S.vsz?S.vsz[1]:(vwEl?vwEl.clientHeight:sh-170);
  /* fit = #view minus its padding (40), the paper padding (32 / 28) and the SVG's own label margins (88 / 92 px), a few px spare */
  let s=Math.min((vW-40-32-88-6)/W,(vH-40-28-92-6)/H,3);s=Math.max(0.05,s)*S.v.zoom;SCALE=s;
  const zoom=`<div id="zoom"><button data-act="zoom" data-v="-" aria-label="−" title="−">−</button><output>${Math.round(S.v.zoom*100)} %</output><button data-act="zoom" data-v="+" aria-label="+" title="+">+</button><button data-act="zoom" data-v="0" title="${esc(T.fitTip)}">${T.fit}</button></div>`;
  return bar+`<div id="viewport"><div id="view"><div class="paper planp" data-screen-label="Plan">${planSVG(Lx,VIEW,s)}</div></div>${zoom}</div><div class="selbar">${selInfo(Lx)}</div>`;}
function selInfo(Lx){const T=t();
  if(S.v.armed){const f=S.v.armed==='tray'?null:E2.PRESETS.find(p=>p.id===S.v.armed);return`<span class="armedtag">${T.armed(f?f.title[S.lang]:T.trayTitle)}</span><span>${T.armedHint}</span><span class="sp"></span><button class="sm" data-act="disarm">${T.stop}</button>`;}
  const ss=sels();if(ss.length>1)return`<b>${T.selN(ss.length,F)}</b><span>${T.multiShort}</span><span class="sp"></span><button class="sm" data-act="remove">${T.removeAll}</button><button class="sm" data-act="desel" aria-label="×">×</button>`;
  const c=Lx.cells.find(x=>x.id===S.v.sel);if(!c)return`<span>${Lx.cells.length?T.hintIdle:(S.doc.mode==='drawer'?T.hintEmptyDrawer:T.hintEmptyFree)}</span>`;
  return`<b>${T.selBox(c.index+1)}</b><span>${esc(famTitle(c.f))}</span><span>${T.selMore}</span><span class="sp"></span><button class="sm" data-act="remove">${T.remove}</button><button class="sm" data-act="desel" aria-label="×">×</button>`;}
function printList(Lx){const T=t();if(!Lx.cells.length)return`<div class="paper planp"><p class="muted p">${T.empty}</p></div>`;
  const rows=Lx.bom.map(r=>`<tr><td><div class="pv">${PBD.pictoSVG(r.f,r.variant,false)}</div></td><td class="fname mono">${r.file}</td><td class="num">${r.qty}</td><td class="num">${r.estimated?'≈':''}${F.n(r.massEachG,0)}</td><td class="num">${F.n(r.qty*r.massEachG,0)}</td><td><button class="sm" data-act="stl" data-file="${r.file}" ${Lx.errors.length?'disabled':''}>${T.stl}</button></td></tr>`).join('');
  return`<div class="plist" data-screen-label="Print list"><div class="paper"><table class="bom"><thead><tr><th></th><th>${T.thFile}</th><th class="num">${T.thQty}</th><th class="num">${T.thEach}</th><th class="num">${T.thTotal}</th><th></th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td></td><td>${T.totals(Lx.totals,F)}</td><td class="num">${Lx.totals.boxes}</td><td></td><td class="num">${F.n(Lx.totals.massG,0)}</td><td></td></tr></tfoot></table>
  <div class="pfoot"><span class="sp"></span>${zipBtn()}<button data-act="share">${T.share}</button><button data-act="save-proj">${T.saveProj}</button></div></div>
  <div class="cols2"><div class="blk"><h4>${T.printSettings}</h4><ul>${T.settingsLines.map(l=>`<li>${l}</li>`).join('')}</ul></div><div class="blk"><h4>${T.assembly}</h4><ul>${T.assemblyLines.map(l=>`<li>${l}</li>`).join('')}</ul></div></div></div>`;}

/* ---------- panel ---------- */
function info(tip){return`<span class="info" tabindex="0" data-tip="${esc(tip)}">i</span>`;}
function sec(id,title,body,extra){return`<details class="sec" data-sec="${id}" ${S.v.open[id]!==false?'open':''}><summary><h3>${title}${extra||''}</h3></summary><div class="body">${body}</div></details>`;}
function numRow(label,k,val,opt){return`<div class="row"><label for="i-${k}">${label}${opt?` <span class="opt">(${opt})</span>`:''}</label><input id="i-${k}" type="number" data-k="${k}" value="${val==null?'':val}" step="0.5" min="0"><span class="unit">${uk()?'мм':'mm'}</span></div>`;}
const TRAYICON='<svg viewBox="0 0 52 36" aria-hidden="true"><rect x="10" y="4" width="32" height="28" fill="#C9D6EE" fill-opacity=".45" stroke="#5F5E5A" stroke-width="1.4" stroke-dasharray="3 2.5"/><path d="M4 18h4M44 18h4M26 0v2M26 34v2" stroke="#2b241d" stroke-width="1.4"/><path d="M5 15l-2 3 2 3M47 15l2 3-2 3" fill="none" stroke="#2b241d" stroke-width="1.2"/></svg>';
function tile(id,f,title,size,count,tip){return`<div class="tile${S.v.armed===id?' armed':''}${id==='tray'?' anysize':''}" data-fam="${id}" role="button" tabindex="0" aria-pressed="${S.v.armed===id}"><div class="pv">${id==='tray'?TRAYICON:PBD.pictoSVG(f,'00_single',false)}</div><div class="t"><b>${title}</b><span class="sz">${size}</span></div>${tip?info(tip):''}<span class="cnt">${count?'× '+count:''}</span></div>`;}
function inspector(Lx){const T=t();const ss=sels();
  if(ss.length>1){const by={};Lx.cells.filter(c=>ss.includes(c.id)).forEach(c=>{const k=famTitle(c.f);by[k]=(by[k]||0)+1;});
    return sec('sel',T.selN(ss.length,F),`<dl class="kv">${Object.keys(by).map(k=>`<dt>${esc(k)}</dt><dd>× ${by[k]}</dd>`).join('')}</dl><div class="field"><span class="lklabel">${T.lockLabel}</span><div class="btns"><button data-act="lockall" data-v="">${T.lockAuto}</button><button data-act="lockall" data-v="09_interior">${T.lockAll}</button></div></div><p class="muted p">${T.multiHint}</p><div class="btns"><button data-act="remove">${T.removeAll}</button><button data-act="desel">${T.done}</button></div>`);}
  const c=Lx.cells.find(x=>x.id===S.v.sel);if(!c)return'';const cur=c.b.v||null;
  const isT=c.f.type==='tray';const tsel=isT?`<div class="row"><label for="i-tw">${T.trayW}</label><input id="i-tw" type="number" data-k="tray.tw" value="${c.f.trayInner}" step="0.01" min="${E2.TRAY_IN_MIN}"><span class="unit">${uk()?'мм':'mm'}</span></div><div class="row"><label for="i-td">${T.trayD}</label><input id="i-td" type="number" data-k="tray.td" value="${c.f.trayDepth}" step="0.5" min="${E2.TRAY_IN_MIN+2*E.T}"><span class="unit">${uk()?'мм':'mm'}</span></div><p class="muted p">${T.resizeHint}</p>`:`<select class="full" data-k="boxType" aria-label="${T.typeLabel}">${E2.PRESETS.map(p=>`<option value="${p.id}" ${p.id===c.family?'selected':''}>${esc(p.title[S.lang])}</option>`).join('')}</select>`;
  const sidesTxt=st=>{const s=E.SIDES_OF[st];return s.length===4?T.lockAll:s.length?F.sides(s):T.lockNone;};
  const opts=E2.lockOptions(c);const autoO=opts.find(o=>o.stem===c.auto)||{stem:c.auto,turned:c.turned};
  const card=(v,st,turned,cap,on,off)=>`<button class="lkc${on?' on':''}${off?' off':''}" data-act="lock" data-v="${v}" aria-pressed="${on}" ${off?`disabled title="${esc(T.lockTooShort)}"`:''}><span class="pv">${PBD.pictoSVG(c.f,st,turned)}</span><span class="cap">${cap}</span></button>`;
  let g=card('',autoO.stem,autoO.turned,`<b>${T.lockAuto}</b> ${sidesTxt(c.auto)}`,!cur)+opts.filter(o=>o.stem!==c.auto).sort((p,q)=>p.off-q.off).map(o=>card(o.stem,o.stem,o.turned,sidesTxt(o.stem)+(o.off?` · ${T.lockTooShortShort}`:''),cur===o.stem,o.off)).join('');
  return sec('sel',T.selBox(c.index+1),`<div class="field"><span class="lklabel">${isT?T.sizeLabel:T.typeLabel}</span>${tsel}</div><div class="field"><span class="lklabel">${T.lockLabel}</span><div class="lkgrid">${g}</div><p class="muted p">${T.lockNote}</p></div><div class="btns"><button data-act="remove">${T.remove}</button><button data-act="desel">${T.done}</button></div>`);}
function panel(){const T=t(),Lx=L(),d=S.doc;let h=inspector(Lx);
  let sp=`<div class="seg"><button data-act="mode" data-v="drawer" class="${d.mode==='drawer'?'on':''}">${T.modeDrawer}</button><button data-act="mode" data-v="free" class="${d.mode==='free'?'on':''}">${T.modeFree}</button></div>`;
  if(d.mode==='drawer'){sp+=numRow(T.dW,'dr.width',d.drawer.width)+numRow(T.dD,'dr.depth',d.drawer.depth)+numRow(T.dH,'dr.height',d.drawer.height,T.optional);
    sp+=`<div class="row"><span class="lb">${T.fillEnv}</span><div class="stepper"><button data-act="env" data-v="-" ${d.env<=0?'disabled':''} aria-label="−">−</button><output>${d.env}</output><button data-act="env" data-v="+" ${d.env>=3?'disabled':''} aria-label="+">+</button></div></div><button class="full" data-act="fill">${T.fill}</button><p class="muted p">${T.fillNote}</p>`;}
  else sp+=`<p class="muted p">${T.freeNote}</p>`;
  h+=sec('space',T.secSpace,sp);
  let bx='';{const cnt=id=>Lx.cells.filter(c=>id==='tray'?c.f.type==='tray':c.family===id).length;
    bx+=`<div class="tiles">`+E2.PRESETS.map(f=>tile(f.id,f,f.title[S.lang],F.dims(f.outer),cnt(f.id))).join('')+tile('tray',E2.trayFam(29),T.trayTitle,T.traySize,cnt('tray'),T.trayTip)+`</div><p class="muted p">${T.boxesHint}</p>`;}
  h+=sec('boxes',T.secBoxes,bx);
  let c='';if(Lx.cells.length){c+=`<div class="badge">${T.badge2({boxes:Lx.cells.length,joints:Lx.check.joints,loose:Lx.check.loose},F)}</div>`;
    if(!Lx.issues.length)c+=`<span class="st ok">${T.noProblems}</span>`;
    else c+=`<ul class="issues">`+Lx.issues.map(it=>`<li class="${S.v.selIssue===it.n?'on':''}" data-act="issue" data-n="${it.n}"><span class="mk">${it.n}</span><span class="lvl"><span class="st ${it.level==='error'?'bad':'warn'}">${F.issue(it)}</span></span></li>`).join('')+`</ul>`+(Lx.errors.length?`<p class="muted p">${T.errNote}</p>`:'');}
  else c+=`<p class="muted p">${T.empty}</p>`;
  h+=sec('check',T.secCheck,c,Lx.errors.length?` <span class="cnt">· ${Lx.errors.length}</span>`:'');
  let p='';if(Lx.cells.length)p+=`<div class="big">${F.kg(Lx.totals.massG)}</div><span class="muted">${T.totals(Lx.totals,F)}</span>`;
  p+=zipBtn(true)+`<div class="btns"><button data-act="tab" data-v="print" ${Lx.cells.length?'':'disabled'}>${T.openList}</button></div>`;
  h+=sec('print',T.secPrint,p);return h;}
function rulesMini(){const T=t();const fm={n:(v,d)=>d===1?F.n1(v):F.n(v,d)};
  return`<div class="rmini"><p class="muted p">${T.rulesShort}</p><figure class="fig">${PBD.lockSection(T,fm)}<figcaption class="muted">${T.rLockCap}</figcaption></figure><figure class="fig">${PBD.clickTab(T,fm)}<figcaption class="muted">${T.rTabCap}</figcaption></figure>
  <h4>${T.rNumbers}</h4><dl class="kv">${T.sym.map(r=>`<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}</dl><h4>${T.rLimits}</h4><ul>${T.limits.map(x=>`<li>${x}</li>`).join('')}</ul>
  <h4>${T.rProfile}</h4><ul>${T.rProfileL.map(x=>`<li>${x}</li>`).join('')}</ul><h4>${T.rHold}</h4><p class="p0">${T.holdV} · <span class="muted">${T.holdNote}</span></p></div>`;}

/* ---------- render ---------- */
function modal(){const T=t();if(!S.v.rules)return'';return`<div class="mback" data-act="rules-close"></div><div class="mbox" role="dialog" aria-modal="true" aria-label="${esc(PB2_ABOUT.S[S.lang].title)}"><div class="mhead"><h2>${PB2_ABOUT.S[S.lang].title}</h2><button class="x" data-act="rules-close" aria-label="×">×</button></div><div class="mbody">${PB2_ABOUT.html(S.lang,T,F)}</div></div>`;}
function render(){setTimeout(()=>{if(S.v.tab==='3d')PB3D.applyZoom();},0);const T=t();document.documentElement.lang=S.lang;document.title=`${T.title} · ${T.subtitle}`;
  const ae=document.activeElement,fk=ae&&ae.dataset&&ae.dataset.k;const sc={};['panel','view'].forEach(id=>{const el=document.getElementById(id);if(el)sc[id]=[el.scrollLeft,el.scrollTop];});
  document.getElementById('hdr').innerHTML=header();document.getElementById('stage').innerHTML=stage();document.getElementById('panel').innerHTML=panel();const md=document.getElementById('modal');md.innerHTML=modal();md.hidden=!S.v.rules;
  Object.keys(sc).forEach(id=>{const el=document.getElementById(id);if(el){el.scrollLeft=sc[id][0];el.scrollTop=sc[id][1];}});
  if(fk){const el=document.querySelector(`[data-k="${fk}"]`);el&&el.focus();}
  if(S.v.armed&&S.lastP)drawGhost(ghostAt(S.lastP));
  const vw=document.getElementById('view');if(vw&&S.v.tab==='plan'){const nz=[vw.clientWidth,vw.clientHeight];if(!S.vsz||S.vsz[0]!==nz[0]||S.vsz[1]!==nz[1]){S.vsz=nz;if(!S._rr){S._rr=1;render();S._rr=0;}}}}

/* ---------- events ---------- */
function e_stop(el){}
function onAct(el){const a=el.dataset.act,v=el.dataset.v,T=t();
  switch(a){case'undo':undo();break;case'redo':redo();break;case'zip':startZip();break;
    case'tab':S.v.tab=v;S.v.armed=null;render();break;case'rules':S.v.rules=true;render();break;case'rules-close':S.v.rules=false;render();break;case'tool':S.v.tool=v;render();break;
    case'zoom':if(v==='0'){S.v.zoom=1;render();centerView();}else zoomAt(S.v.zoom*(v==='+'?1.25:0.8));break;
    case'mode':if(S.doc.mode!==v)commit('mode',d=>{d.mode=v;});break;
    case'env':S.doc.env=Math.max(0,Math.min(3,S.doc.env+(v==='+'?1:-1)));persist();render();break;
    case'fill':{const r=E2.autoFill(S.doc,S.doc.env);if(!r)break;commit('fill',d=>{d.boxes=r.boxes;d.nextId=r.nextId;});toast(T.filled(r.boxes.length,F));break;}
    case'clear':commit('clear',d=>{d.boxes=[];});setSel([]);toast(T.cleared);render();break;
    case'remove':removeBoxes(sels());break;case'v3figreset':{const g=PB2_ABOUT.FIG[v];g.az=g.az0;g.el=g.el0;g.zoom=1;PB2_ABOUT.redrawFig(v);break;}case'v3elev':PB3D.V.elev=v;render();break;case'v3view':{const p=PB3D.PRE[v];PB3D.V.az=p[0];PB3D.V.el=p[1];PB3D.V.zoom=1;render();break;}case'lockall':lockMany(sels(),v);break;
    case'lock':{const id=S.v.sel;commit('lock',d=>E2.relock(d,id,v));render();break;}case'desel':setSel([]);render();break;
    case'disarm':S.v.armed=null;drawGhost(null);render();break;
    case'issue':{const n=+el.dataset.n;S.v.selIssue=S.v.selIssue===n?null:n;render();break;}
    case'stl':toast(T.dlStl(el.dataset.file));break;case'share':toast(T.linkCopied);break;case'save-proj':toast(T.projSaved);break;}}
document.addEventListener('click',e=>{if(e.target.closest('summary .infob'))e.preventDefault();const el=e.target.closest('[data-act]');if(el&&!el.disabled)onAct(el);});
function centerView(){const vw=document.getElementById('view');if(!vw)return;vw.scrollLeft=(vw.scrollWidth-vw.clientWidth)/2;vw.scrollTop=(vw.scrollHeight-vw.clientHeight)/2;}
/* zoom keeping the mm point under (cx,cy) in place; without a point, keep the view centre */
function zoomAt(z,cx,cy){z=Math.max(0.4,Math.min(6,z));if(Math.abs(z-S.v.zoom)<1e-3)return;const vw=document.getElementById('view');const svg=document.getElementById('plan');if(!vw||!svg){S.v.zoom=z;render();return;}
  const vr=vw.getBoundingClientRect();if(cx==null){cx=vr.left+vr.width/2;cy=vr.top+vr.height/2;}
  const pt=svg.createSVGPoint();pt.x=cx;pt.y=cy;const q=pt.matrixTransform(svg.getScreenCTM().inverse());
  S.v.zoom=z;render();const svg2=document.getElementById('plan'),vw2=document.getElementById('view');if(!svg2||!vw2)return;
  const p2=svg2.createSVGPoint();p2.x=q.x;p2.y=q.y;const s=p2.matrixTransform(svg2.getScreenCTM());vw2.scrollLeft+=s.x-cx;vw2.scrollTop+=s.y-cy;}
let wheelAcc=0,wheelRaf=0,wheelPt=null;
document.addEventListener('wheel',e=>{const vf=e.target.closest&&e.target.closest('[data-v3fig]');if(vf){e.preventDefault();const g=PB2_ABOUT.FIG[vf.dataset.v3fig];g.zoom=Math.max(0.6,Math.min(4,g.zoom*Math.exp(-(e.deltaMode===1?e.deltaY*16:e.deltaY)*0.0015)));PB2_ABOUT.redrawFig(vf.dataset.v3fig);return;}if(S.v.tab==='3d'&&e.target.closest&&e.target.closest('#v3d')){e.preventDefault();PB3D.V.zoom=Math.max(0.5,Math.min(5,PB3D.V.zoom*Math.exp(-(e.deltaMode===1?e.deltaY*16:e.deltaY)*0.0015)));PB3D.redraw(L(),S.doc.mode==='drawer'?S.doc.drawer:null,{t:t()});return;}},{passive:false});
document.addEventListener('wheel',e=>{const vw=e.target.closest&&e.target.closest('#view');if(!vw||S.v.tab!=='plan')return;e.preventDefault();
  if(!e.ctrlKey&&Math.abs(e.deltaX)>Math.abs(e.deltaY)&&!e.shiftKey){vw.scrollLeft+=e.deltaX;return;}
  wheelAcc+=e.deltaMode===1?e.deltaY*16:e.deltaY;wheelPt=[e.clientX,e.clientY];
  if(!wheelRaf)wheelRaf=requestAnimationFrame(()=>{wheelRaf=0;const f=Math.exp(-wheelAcc*(e.ctrlKey?0.01:0.0018));wheelAcc=0;zoomAt(S.v.zoom*f,wheelPt[0],wheelPt[1]);if(S.lastP&&(S.v.armed||S.drag))drawGhost(ghostAt(S.lastP));});},{passive:false});
document.addEventListener('pointerdown',e=>{
  const vf=e.target.closest&&e.target.closest('[data-v3fig]');if(vf&&!e.target.closest('button')&&e.button===0){e.preventDefault();const k=vf.dataset.v3fig,g=PB2_ABOUT.FIG[k];S.forbit={k,x:e.clientX,y:e.clientY,az:g.az,el:g.el};document.body.classList.add('orbiting');return;}
  if(S.v.tab==='3d'&&e.target.closest&&e.target.closest('#v3d')&&!e.target.closest('button')){e.preventDefault();S.orbit={x:e.clientX,y:e.clientY,az:PB3D.V.az,el:PB3D.V.el};document.body.classList.add('orbiting');return;}
  const rh=e.target.closest&&e.target.closest('#plan .rh');if(rh&&e.button===0){e.preventDefault();S.drag={kind:'resize',id:+rh.dataset.id,side:rh.dataset.side,before:clone(S.doc),moved:false};document.body.classList.add('rz-'+(rh.dataset.side==='E'||rh.dataset.side==='W'?'ew':'ns'));return;}
  if((e.button===1||(e.button===0&&!S.v.armed&&!e.target.closest('#plan .cell')))&&e.target.closest('#view')&&S.v.tab==='plan'&&!e.target.closest('#zoom')){if(e.button===0&&e.shiftKey){e.preventDefault();S.marq={p0:toMM(e,true),sx:e.clientX,sy:e.clientY,moved:false,base:sels()};return;}const vw=document.getElementById('view');S.pan={sx:e.clientX,sy:e.clientY,sl:vw.scrollLeft,st:vw.scrollTop,moved:false};if(e.button===1)e.preventDefault();return;}
  if(e.button!==0)return;const tl=e.target.closest('.tile[data-fam]');
  if(tl&&!e.target.closest('.info')){e.preventDefault();S.drag={kind:'new',f:tl.dataset.fam,sx:e.clientX,sy:e.clientY,moved:false};return;}
  if(!e.target.closest('#plan'))return;
  if(S.v.armed)return;
  const cell=e.target.closest('#plan .cell');if(cell){const id=+cell.dataset.id;const b=S.doc.boxes.find(x=>x.id===id);const p=toMM(e);if(b&&p){e.preventDefault();if(e.shiftKey){S.drag={kind:'tap',id,sx:e.clientX,sy:e.clientY,moved:false};return;}const ss=sels();const ids=ss.includes(id)&&ss.length>1?ss:[id];S.drag={kind:'move',id,ids,f:b.f,sx:e.clientX,sy:e.clientY,moved:false,off:{x:p.x-b.x,y:p.y-b.y},copy:e.ctrlKey||e.metaKey||e.altKey};}return;}
  });
function marqRect(e,mm){const m=mm||S.marq,p=toMM(e,true);if(!m.p0||!p)return null;return{x0:Math.min(m.p0.x,p.x),x1:Math.max(m.p0.x,p.x),y0:Math.min(m.p0.y,p.y),y1:Math.max(m.p0.y,p.y)};}
document.addEventListener('pointermove',e=>{if(S.forbit){const o=S.forbit,g=PB2_ABOUT.FIG[o.k];g.az=o.az-(e.clientX-o.x)*0.4;g.el=Math.max(8,Math.min(88,o.el+(e.clientY-o.y)*0.3));PB2_ABOUT.redrawFig(o.k);return;}if(S.orbit){const o=S.orbit;PB3D.V.az=o.az-(e.clientX-o.x)*0.4;PB3D.V.el=Math.max(8,Math.min(88,o.el+(e.clientY-o.y)*0.3));PB3D.redraw(L(),S.doc.mode==='drawer'?S.doc.drawer:null,{t:t()});return;}if(S.marq){const m=S.marq;if(!m.moved&&Math.hypot(e.clientX-m.sx,e.clientY-m.sy)>4)m.moved=true;if(m.moved){const r=marqRect(e);const hv=document.getElementById('hov');if(r&&hv){hv.dataset.i='';hv.innerHTML=`<rect x="${f2(r.x0)}" y="${f2(VIEW.y1-r.y1)}" width="${f2(r.x1-r.x0)}" height="${f2(r.y1-r.y0)}" fill="#2b241d" fill-opacity=".06" stroke="#2b241d" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`;}}return;}
  if(S.pan){const p=S.pan;if(!p.moved&&Math.hypot(e.clientX-p.sx,e.clientY-p.sy)>4){p.moved=true;document.body.classList.add('panning');}if(p.moved){const vw=document.getElementById('view');vw.scrollLeft=p.sl-(e.clientX-p.sx);vw.scrollTop=p.st-(e.clientY-p.sy);}return;}
  const d=S.drag;
  if(d&&d.kind==='tap')return;
  if(d&&d.kind==='resize'){const p=toMM(e,true);if(!p)return;const r=E2.resizeTray(d.before,d.id,d.side,p);if(!r)return;d.moved=true;const nd=clone(d.before);const b=nd.boxes.find(x=>x.id===d.id);Object.assign(b,{x:r.x,y:r.y,tw:r.tw,td:r.td});S.doc=nd;d.r=r;render();drawRzLabel(r,d);return;}
  if(d&&d.kind==='move'){d.copy=e.ctrlKey||e.metaKey||e.altKey;document.body.classList.toggle('copying',!!(d.moved&&d.copy));}
  if(d&&!d.moved&&Math.hypot(e.clientX-d.sx,e.clientY-d.sy)>4){d.moved=true;document.body.classList.add('placing');const hv=document.getElementById('hov');hv&&(hv.innerHTML='');}
  if(d&&d.kind==='move'&&d.moved)d.ids.forEach(id=>{const q=document.querySelector(`#plan .cell[data-id="${id}"]`);q&&q.classList.toggle('lifted',!d.copy);});
  if((d&&d.moved)||S.v.armed){const p=toMM(e);S.lastP=p;const g=ghostAt(p);drawGhost(g);if(d)d.g=g;return;}
  const cell=e.target.closest&&e.target.closest('#plan .cell');const hv=document.getElementById('hov');if(!hv)return;
  if(cell){const i=cell.dataset.index;if(hv.dataset.i!==i){hv.dataset.i=i;hv.innerHTML=PBD.hoverJoints({cells:L().cells,D:VIEW.y1},+i,null);}}else if(hv.dataset.i){hv.dataset.i='';hv.innerHTML='';}});
document.addEventListener('pointerup',e=>{if(S.forbit){S.forbit=null;document.body.classList.remove('orbiting');return;}if(S.orbit){S.orbit=null;document.body.classList.remove('orbiting');render();return;}if(S.marq){const m=S.marq;S.marq=null;const hv=document.getElementById('hov');hv&&(hv.innerHTML='');if(m.moved){const r=marqRect(e,m);if(r){const hit=L().cells.filter(c=>c.x<r.x1&&c.x+c.w>r.x0&&c.y<r.y1&&c.y+c.d>r.y0).map(c=>c.id);const all=[...new Set(m.base.concat(hit))];setSel(all,hit.length?hit[hit.length-1]:S.v.sel);}}render();return;}
  if(S.pan){const p=S.pan;S.pan=null;document.body.classList.remove('panning');if(!p.moved&&e.button===0&&S.v.sel!=null){setSel([]);render();}return;}
  const d=S.drag;S.drag=null;document.body.classList.remove('placing');document.body.classList.remove('copying');
  if(d&&d.kind==='resize'){document.body.classList.remove('rz-ew','rz-ns');if(d.moved&&JSON.stringify(S.doc)!==JSON.stringify(d.before)){E2.normalize(S.doc,new Set([d.id]));S.undo.push({kind:'resize',before:d.before,after:clone(S.doc)});S.redo=[];persist();}else S.doc=d.before;render();return;}
  if(d&&d.kind==='tap'){const ss=sels();const i=ss.indexOf(d.id);if(i>=0){ss.splice(i,1);setSel(ss);}else{ss.push(d.id);setSel(ss,d.id);}render();return;}
  if(d){if(d.kind==='new'){if(d.moved){const g=ghostAt(toMM(e),d);drawGhost(null);if(g&&g.ok)place(g);else render();}else{S.v.armed=S.v.armed===d.f?null:d.f;setSel([]);S.v.tab='plan';drawGhost(null);render();}return;}
    if(d.kind==='move'){if(d.moved){const g=ghostAt(toMM(e),d);drawGhost(null);const b0=S.doc.boxes.find(b=>b.id===d.id);if(g&&g.ok&&g.copy)copyBoxes(g);else if(g&&g.ok&&b0&&(g.items[0].x!==b0.x||g.items[0].y!==b0.y||(g.f==='tray'&&(g.items[0].tw!==b0.tw||g.items[0].td!==b0.td))))moveBoxes(g);else render();}else{setSel([d.id]);render();}return;}}
  if(S.v.armed&&e.button===0&&e.target.closest('#plan')){const g=ghostAt(toMM(e),null);if(g&&g.ok)place(g);}});
document.addEventListener('contextmenu',e=>{if(S.v.armed&&e.target.closest('#plan')){e.preventDefault();S.v.armed=null;drawGhost(null);render();}});
document.addEventListener('pointerleave',()=>drawGhost(null));
document.addEventListener('keydown',e=>{if(e.target.closest&&e.target.closest('input,select,textarea'))return;const m=e.metaKey||e.ctrlKey;
  if(m&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();}else if(m&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}
  else if(e.key==='Escape'&&S.v.rules){S.v.rules=false;render();}
  else if(e.key==='Escape'&&S.drag&&S.drag.kind==='resize'){S.doc=S.drag.before;S.drag=null;document.body.classList.remove('rz-ew','rz-ns');render();}
  else if(e.key==='Escape'){if(S.drag){S.drag=null;document.body.classList.remove('placing');render();}else if(S.v.armed){S.v.armed=null;drawGhost(null);render();}else if(S.v.sel!=null){setSel([]);render();}}
  else if(!m&&S.v.tab==='plan'&&(e.key==='+'||e.key==='='))zoomAt(S.v.zoom*1.25);else if(!m&&S.v.tab==='plan'&&e.key==='-')zoomAt(S.v.zoom*0.8);else if(!m&&S.v.tab==='plan'&&e.key==='0'){S.v.zoom=1;render();centerView();}
  else if((e.key==='Delete'||e.key==='Backspace')&&sels().length){e.preventDefault();removeBoxes(sels());}
  else if(m&&e.key.toLowerCase()==='a'&&S.v.tab==='plan'){e.preventDefault();setSel(S.doc.boxes.map(b=>b.id));render();}
  else if((e.key==='Enter'||e.key===' ')&&e.target.closest&&e.target.closest('.tile[data-fam]')){e.preventDefault();const f=e.target.closest('.tile').dataset.fam;S.v.armed=S.v.armed===f?null:f;render();}});
document.addEventListener('change',e=>{const el=e.target,k=el.dataset&&el.dataset.k;if(!k)return;
  if(k==='lang'){S.lang=el.value;try{localStorage.setItem(LSL,el.value)}catch(err){}render();return;}
  if(k==='v3contents'){PB3D.V.contents=el.checked;render();return;}
  if(k==='tray.tw'||k==='tray.td'){const id=S.v.sel;const val=+el.value;if(!(val>0))return render();commit('resize',d=>{const b=d.boxes.find(x=>x.id===id);if(!b)return;if(k==='tray.tw')b.tw=Math.max(E2.TRAY_IN_MIN,Math.min(E2.TRAY_OUT_MAX-2*E.T,Math.round(val*100)/100));else b.td=Math.max(E2.TRAY_IN_MIN+2*E.T,Math.min(E2.TRAY_OUT_MAX,Math.round(val*100)/100));},new Set([id]));return;}
  if(k==='boxType'){const id=S.v.sel;commit('type',d=>E2.retype(d,id,el.value));render();return;}
  if(k.startsWith('dr.')){const f=k.slice(3);const val=el.value===''?null:+el.value;if(f!=='height'&&!(val>0))return render();commit('drawer',d=>{d.drawer[f]=val;});}});
document.addEventListener('toggle',e=>{const d=e.target;if(d.classList&&d.classList.contains('sec')&&d.dataset.sec)S.v.open[d.dataset.sec]=d.open;},true);
let rzT;window.addEventListener('resize',()=>{clearTimeout(rzT);rzT=setTimeout(render,120);});
window.PBA2={S,render,L};
function boot(){if(!document.getElementById('hdr')){setTimeout(boot,20);return;}render();
  /* zoom 100 % always means "fit": re-render whenever the stage changes size (first layout, fonts, window, panel reflow) */
  let lastSz='',roT;const st=document.getElementById('stage');const check=()=>{const sz=st.clientWidth+'x'+st.clientHeight;if(sz!==lastSz){lastSz=sz;render();}};
  if(window.ResizeObserver)new ResizeObserver(()=>{clearTimeout(roT);roT=setTimeout(check,60);}).observe(st);
  requestAnimationFrame(check);window.addEventListener('load',check);document.fonts&&document.fonts.ready.then(check);}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
