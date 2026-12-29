/* v2 engine stand-in: free placement on a unit-row grid. Reuses PBE (data, presets, combos) from pb-engine.js. */
(function(){
const E=PBE,G=E.G,T=E.T,PITCH=+(E.UNIT_OUT+G).toFixed(2),SLACK=4.5,TRAY_D=108.31,TRAY_H=104.2,TRAY_MIN=12,TRAY_MAX=80,TRAY_IN_CAP=597.4;
const KEEP=['postcard_a6','postcard_a6_open','envelope_119','envelope_119_1u'];
const PRESETS=KEEP.map(id=>E.PRESETS.find(f=>f.id===id));
const TRAY0=E.PRESETS.find(f=>f.id==='utility_tray_29_2u');
const trayCache={};
const SLACK_D=3,TRAY_IN_MIN=12,TRAY_OUT_MAX=600,MIN_SET=E.MIN_SET;
const PC=E.PRESETS.find(f=>f.id==='postcard_a6');
const isUnit=d=>Math.abs((d+G)/PITCH-Math.round((d+G)/PITCH))<0.004;
function trayFam(inner,depth){inner=+(+inner).toFixed(2);depth=+(+(depth||TRAY_D)).toFixed(2);const key=inner+'x'+depth;if(trayCache[key])return trayCache[key];const ow=+(inner+2*T).toFixed(2);
  const lockable=[];if(ow>=MIN_SET-0.01)lockable.push('N','S');if(depth>=MIN_SET-0.01)lockable.push('E','W');
  const k=(ow+depth)/(113.52+52.52)*0.86;const exact=Math.abs(inner-29)<0.01&&Math.abs(depth-TRAY_D)<0.01;
  const variants=E.STEMS.filter(st=>E.SIDES_OF[st].every(s=>lockable.includes(s))).map(st=>{const t=exact&&TRAY0.variants.find(v=>v.stem===st);return{stem:st,massG:t?t.massG:Math.max(8,Math.round(PC.variants.find(v=>v.stem===st).massG*k)),estimated:!t};});
  const ws=String(inner).replace('.','_'),ds=String(depth).replace('.','_');
  return trayCache[key]={id:'tray_'+ws+'x'+ds,type:'tray',preset:false,kind:'tray',title:{uk:'Лоток',en:'Tray'},outer:[ow,depth,TRAY_H],inner:[inner,+(depth-2*T).toFixed(2)],separators:0,lockable,evidence:'simulated',
    variants,units:Math.max(1,Math.round((depth+G)/PITCH)),color:E.COLORS.tray,trayInner:inner,trayDepth:depth,file:Math.abs(depth-TRAY_D)<0.01?`utility_tray_${ws}_2u`:`utility_tray_${ws}x${ds}`};}
const BY={};PRESETS.forEach(f=>BY[f.id]=f);
function famOf(b){return b.f==='tray'?trayFam(b.tw||29,b.td||TRAY_D):BY[b.f];}
const COMBO={};E.D.sideCombinations.forEach(c=>COMBO[c.needs==='–'?'':c.needs]=c);
function variantFor(needs){const k=['N','S','E','W'].filter(s=>needs.has(s)).join(' ');return COMBO[k];}
const lock=(f,s)=>f.lockable.includes(s);
const ROT={N:'S',S:'N',E:'W',W:'E'};
function fit(stem,needs){const V=new Set(E.SIDES_OF[stem]||[]);const n=[...needs];if(n.every(s=>V.has(s)))return false;if(n.every(s=>V.has(ROT[s])))return true;return null;}
function lockOptions(c){return E.STEMS.map(st=>{const t=fit(st,c.needs);if(t==null)return null;const v=c.f.variants.find(x=>x.stem===st);return{stem:st,turned:t,off:!v,massG:v?v.massG:0};}).filter(Boolean);}
function stdSets(c,side){const ns=side==='N'||side==='S';const L=ns?c.w:c.d;const n=ns?1:E.units(c.d);const seg=(L-(n-1)*G)/n;const out=[];
  for(let k=0;k<n;k++){const s0=k*(seg+G),r=s0+seg/4,s=s0+3*seg/4;const at=v=>side==='N'?c.x+v:side==='E'?c.y+c.d-v:side==='S'?c.x+c.w-v:c.y+v;out.push({rail:at(r),slot:at(s)});}return out;}
const spanOf=st=>[Math.min(st.rail,st.slot)-5.6,Math.max(st.rail,st.slot)+5.6];
/* A tray is generated for its layout: on a face that meets another box it gets lock sets exactly opposite that box's sets. */
function trayJoint(a,sa,b,sb,lo,hi){const ta=a.f.type==='tray',tb=b.f.type==='tray';if(!ta&&!tb)return false;
  let ref,refSide,tr,trSide;const la=sa==='N'||sa==='S'?a.w:a.d,lb=sb==='N'||sb==='S'?b.w:b.d;
  if(!ta||(tb&&la<=lb)){ref=a;refSide=sa;tr=b;trSide=sb;}else{ref=b;refSide=sb;tr=a;trSide=sa;}
  const sets=stdSets(ref,refSide).filter(st=>{const [p,q]=spanOf(st);return p>=lo-0.05&&q<=hi+0.05;});if(!sets.length)return false;
  (tr.custom[trSide]=tr.custom[trSide]||[]).push(...sets.map(st=>({rail:st.slot,slot:st.rail})));return true;}
function compute(doc){
  const cells=doc.boxes.map((b,i)=>{const f=famOf(b);return{index:i,id:b.id,b,f,family:f.id,x:b.x,y:b.y,w:f.outer[0],d:f.outer[1],h:f.outer[2],needs:new Set(),contacts:[]};});
  const F={};cells.forEach(c=>F[c.family]=c.f);
  const contacts=[],issues=[];
  for(let i=0;i<cells.length;i++)for(let j=0;j<cells.length;j++){if(i===j)continue;const a=cells[i],b=cells[j];
    if(!a.custom)a.custom={};if(!b.custom)b.custom={};const ovy=Math.min(a.y+a.d,b.y+b.d)-Math.max(a.y,b.y),ovx=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
    if(Math.abs(b.x-(a.x+a.w)-G)<0.05&&ovy>1){let kind;
      if((a.f.type==='tray'||b.f.type==='tray')&&lock(a.f,'E')&&lock(b.f,'W')){if(trayJoint(a,'E',b,'W',Math.max(a.y,b.y),Math.min(a.y+a.d,b.y+b.d))){kind='joint';a.needs.add('E');b.needs.add('W');}else kind='loose';}
      else if(lock(a.f,'E')&&lock(b.f,'W')&&!((a.f.type==='tray'&&!isUnit(a.d))||(b.f.type==='tray'&&!isUnit(b.d)))){if(ovy>=Math.min(a.d,b.d)-0.05&&isUnit(a.d)&&isUnit(b.d)&&Math.abs((a.y-b.y)/PITCH-Math.round((a.y-b.y)/PITCH))<0.004){kind='joint';a.needs.add('E');b.needs.add('W');}else kind='misaligned';}else kind='loose';
      const ct={a:a.index,b:b.index,dir:'EW',kind,x:a.x+a.w,y0:Math.max(a.y,b.y),y1:Math.min(a.y+a.d,b.y+b.d)};contacts.push(ct);a.contacts.push(ct);b.contacts.push(ct);
      if(kind==='misaligned')issues.push({level:'error',code:'contact.misaligned',v:{ai:a.index+1,bi:b.index+1,wa:a.d,wb:b.d},cells:[a.index,b.index]});}
    if(Math.abs(b.y-(a.y+a.d)-G)<0.05&&ovx>1){let kind;
      if((a.f.type==='tray'||b.f.type==='tray')&&lock(a.f,'N')&&lock(b.f,'S')){if(trayJoint(a,'N',b,'S',Math.max(a.x,b.x),Math.min(a.x+a.w,b.x+b.w))){kind='joint';a.needs.add('N');b.needs.add('S');}else kind='loose';}
      else if(lock(a.f,'N')&&lock(b.f,'S')){if(Math.abs(a.x-b.x)<0.05&&Math.abs(a.w-b.w)<0.05){kind='joint';a.needs.add('N');b.needs.add('S');}else kind='misaligned';}else kind='loose';
      const ct={a:a.index,b:b.index,dir:'NS',kind,x0:Math.max(a.x,b.x),x1:Math.min(a.x+a.w,b.x+b.w),y:a.y+a.d};contacts.push(ct);a.contacts.push(ct);b.contacts.push(ct);
      if(kind==='misaligned')issues.push({level:'error',code:'contact.misaligned',v:{ai:a.index+1,bi:b.index+1,wa:a.w,wb:b.w},cells:[a.index,b.index]});}}
  for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++){const a=cells[i],b=cells[j];const sx=Math.max(b.x-(a.x+a.w),a.x-(b.x+b.w)),sy=Math.max(b.y-(a.y+a.d),a.y-(b.y+b.d));
    if(sx<G-0.05&&sy<G-0.05)issues.push({level:'error',code:'layout.overlap',v:{ai:a.index+1,bi:b.index+1},cells:[a.index,b.index]});}
  cells.forEach(c=>{const a=variantFor(c.needs);let v=a.variant,tn=a.turned;c.auto=v;
    if(c.b.v){const r=fit(c.b.v,c.needs);if(r!=null&&c.f.variants.find(x=>x.stem===c.b.v)){v=c.b.v;tn=r;}else issues.push({level:'warning',code:'box.variant.fallback',v:{i:c.index+1,want:c.b.v.slice(0,2),got:v.slice(0,2)},cells:[c.index]});}
    c.variant=v;c.turned=tn;if(!c.f.variants.find(x=>x.stem===c.variant))c.variant=c.f.variants[0].stem;const vv=c.f.variants.find(x=>x.stem===c.variant);c.massG=vv.massG;c.estimated=!!vv.estimated;});
  cells.forEach(c=>{let s=E.SIDES_OF[c.variant]||[];if(c.turned)s=s.map(x=>ROT[x]);c.ext=new Set(s.filter(x=>!c.needs.has(x)));const P=E.P;
    c.fx0=c.x-(c.ext.has('W')?P:0);c.fx1=c.x+c.w+(c.ext.has('E')?P:0);c.fy0=c.y-(c.ext.has('S')?P:0);c.fy1=c.y+c.d+(c.ext.has('N')?P:0);});
  const bx=cells.length?{x0:Math.min(...cells.map(c=>c.fx0)),y0:Math.min(...cells.map(c=>c.fy0)),x1:Math.max(...cells.map(c=>c.fx1)),y1:Math.max(...cells.map(c=>c.fy1))}:null;
  const maxH=cells.length?Math.max(...cells.map(c=>c.h)):0;
  if(doc.mode==='drawer'&&cells.length){const dr=doc.drawer;const out=cells.filter(c=>c.fx0<-0.01||c.fy0<-0.01||c.fx1>dr.width+0.01||c.fy1>dr.depth+0.01);
    if(out.length)issues.push({level:'error',code:'drawer.overflow',v:{lw:+(bx.x1-Math.min(0,bx.x0)).toFixed(2),ld:+(bx.y1-Math.min(0,bx.y0)).toFixed(2),dw:dr.width,dd:dr.depth},cells:out.map(c=>c.index)});
    if(dr.height){if(maxH>dr.height)issues.push({level:'error',code:'drawer.tooLow',v:{bh:maxH,dh:dr.height},cells:cells.filter(c=>c.h>dr.height).map(c=>c.index)});
      else{const f=cells.map(c=>c.f).find(f=>f.stand&&f.stand>dr.height);if(f)issues.push({level:'warning',code:'drawer.payloadTooTall',v:{fam:f.id,ph:f.stand,above:f.visible,dh:dr.height},cells:cells.filter(c=>c.f===f).map(c=>c.index)});}}}
  issues.forEach((it,i)=>it.n=i+1);
  const rows={};cells.forEach(c=>{const file=`${c.f.file||c.f.id}_${c.variant}.stl`;(rows[file]=rows[file]||{file,f:c.f,family:c.family,variant:c.variant,qty:0,massEachG:c.massG,estimated:c.estimated}).qty++;});
  const bom=Object.values(rows).sort((a,b)=>a.file<b.file?-1:1);
  return{cells,F,contacts,issues,errors:issues.filter(i=>i.level==='error'),bounds:bx,maxH,bom,
    totals:{boxes:cells.length,files:new Set(bom.map(r=>r.file)).size,massG:bom.reduce((s,r)=>s+r.qty*r.massEachG,0)},
    check:{joints:contacts.filter(c=>c.kind==='joint').length/1,loose:contacts.filter(c=>c.kind==='loose').length}};}

/* Placement: snap to unit rows (y) and to neighbours' edges (x); never onto used space. */
function sep(a,b){return{x:Math.max(b.x-(a.x+a.w),a.x-(b.x+b.w)),y:Math.max(b.y-(a.y+a.d),a.y-(b.y+b.d))};}
const igH=(ig,id)=>ig instanceof Set?ig.has(id):id===ig;
function blocked(doc,c,ignore){return doc.boxes.some(b=>{if(igH(ignore,b.id))return false;const f=famOf(b);const s=sep(c,{x:b.x,y:b.y,w:f.outer[0],d:f.outer[1]});return s.x<G-0.01&&s.y<G-0.01;});}
function others(doc,ignore){return doc.boxes.filter(b=>!igH(ignore,b.id)).map(b=>{const f=famOf(b);return{x:b.x,y:b.y,w:f.outer[0],d:f.outer[1]};});}
function freeAt(doc,px,py,ignore){const dr=doc.mode==='drawer'?doc.drawer:null;const os=others(doc,ignore);
  let w0=dr?0:-Infinity,e0=dr?dr.width-SLACK:Infinity,s0=dr?0:-Infinity,n0=dr?dr.depth-SLACK_D:Infinity;const inside=os.some(b=>px>b.x&&px<b.x+b.w&&py>b.y&&py<b.y+b.d);
  os.forEach(b=>{if(py>b.y-G&&py<b.y+b.d+G){if(b.x+b.w<=px)w0=Math.max(w0,b.x+b.w+G);else if(b.x>=px)e0=Math.min(e0,b.x-G);}
    if(px>b.x-G&&px<b.x+b.w+G){if(b.y+b.d<=py)s0=Math.max(s0,b.y+b.d+G);else if(b.y>=py)n0=Math.min(n0,b.y-G);}});
  return{w0,e0,s0,n0,inside};}
function snap(doc,ftype,px,py,off,ignore){let td=null;
  const dr=doc.mode==='drawer'?doc.drawer:null;const os=others(doc,ignore);
  let tw=null,f=ftype==='tray'?trayFam(29):BY[ftype];let w=f.outer[0],d=f.outer[1];
  let row=Math.round((py-(off?off.y:d/2))/PITCH);if(dr){const maxRow=Math.floor((dr.depth-d)/PITCH+1e-6);row=Math.max(0,Math.min(maxRow,row));}
  const y=+(row*PITCH).toFixed(2);let x,reason=null,snapped=false;
  let yT=null;if(ftype==='tray'){const fr=freeAt(doc,px,py,ignore);if(fr.inside)reason='occupied';
    const hw=fr.e0-fr.w0,vh=fr.n0-fr.s0;let ow,od;
    if(isFinite(hw)&&isFinite(vh)&&vh<hw){const nb=os.filter(b=>px>=b.x&&px<=b.x+b.w&&(b.y+b.d<=py||b.y>=py)).sort((a,b)=>Math.abs((a.y+a.d/2)-py)-Math.abs((b.y+b.d/2)-py))[0];
      if(nb&&nb.x>=fr.w0-0.05&&nb.x+nb.w<=fr.e0+0.05){x=nb.x;ow=nb.w;}else{ow=Math.min(hw,TRAY_OUT_MAX);x=Math.max(fr.w0,Math.min(fr.e0-ow,px-ow/2));}
      od=Math.min(vh,TRAY_OUT_MAX);yT=fr.s0;}
    else if(isFinite(hw)){ow=Math.min(hw,TRAY_OUT_MAX);x=hw>TRAY_OUT_MAX?Math.max(fr.w0,Math.min(fr.e0-ow,px-ow/2)):fr.w0;
      od=TRAY_D;let r2=Math.round((py-od/2)/PITCH);yT=r2*PITCH;const lo=isFinite(fr.s0)?fr.s0:-Infinity,hi=isFinite(fr.n0)?fr.n0:Infinity;
      if(hi-lo<od){od=hi-lo;yT=lo;}else{if(yT<lo-0.01)yT=Math.ceil((lo-0.01)/PITCH)*PITCH;if(yT+od>hi+0.01)yT=Math.floor((hi-od+0.01)/PITCH)*PITCH;if(yT<lo-0.01||yT+od>hi+0.01)yT=lo;}}
    else{ow=29+2*T;od=TRAY_D;const raw=px-ow/2;const cand=[0];os.forEach(b=>cand.push(b.x,b.x+b.w+G,b.x-G-ow));let best=Math.round(raw),bd=28;cand.forEach(c=>{if(Math.abs(c-raw)<bd){bd=Math.abs(c-raw);best=c;}});x=best;yT=y;}
    let inner=Math.floor((ow-2*T)*100)/100;od=Math.floor(od*100)/100;
    if(inner<TRAY_IN_MIN||od<TRAY_IN_MIN+2*T){reason=reason||'narrow';inner=Math.max(inner,TRAY_IN_MIN);od=Math.max(od,TRAY_IN_MIN+2*T);}
    tw=inner;td=od;f=trayFam(inner,od);w=f.outer[0];d=f.outer[1];snapped=true;}
  else{const raw=px-(off?off.x:w/2);const cand=[];if(dr){cand.push(0,dr.width-w,dr.width-SLACK-w);}else cand.push(0);
    os.forEach(b=>cand.push(b.x,b.x+b.w+G,b.x-G-w));let best=null,bd=Infinity;cand.forEach(c=>{const dd=Math.abs(c-raw);if(dd<bd){bd=dd;best=c;}});
    if(best!=null&&bd<=28){x=best;snapped=true;}else x=Math.round(raw);
    if(dr)x=Math.max(0,Math.min(dr.width-w,x));}
  const yy=yT!=null?+(+yT).toFixed(2):y;x=+x.toFixed(2);const c={x,y:yy,w,d};
  if(!reason&&dr&&(x<-0.01||y<-0.01||x+w>dr.width+0.01||y+d>dr.depth+0.01))reason='outside';
  if(!reason&&blocked(doc,c,ignore))reason='occupied';
  return{f:ftype,tw,td,fam:f,x,y:yy,w,d,ok:!reason,reason,snapped};}

/* Auto-fill an empty drawer: the densest mix, then a tray column sized to the strip left. */
function autoFill(doc,env){const dr=doc.drawer;const o=E.drawerOptions(dr.width,dr.depth,SLACK,3);if(!o.options.length)return null;
  const opt=o.options.find(x=>x.envelopeColumns===env)||o.options[Math.min(env,o.options.length-1)];const cols=E.drawerColumns(opt,false);
  const boxes=[];let id=1,x=0;cols.forEach(col=>{const f=BY[col[0]];let r=0;col.forEach(fid=>{const ff=BY[fid];boxes.push({id:id++,f:fid,x:+x.toFixed(2),y:+(r*PITCH).toFixed(2)});r+=ff.units;});x+=f.outer[0]+G;});
  const rem=dr.width-SLACK-x;const inner=Math.min(TRAY_MAX,Math.floor((rem-2*T)*2)/2);
  if(inner>=TRAY_MIN&&opt.units%2===0)for(let r=0;r<opt.units;r+=2)boxes.push({id:id++,f:'tray',tw:inner,td:TRAY_D,x:+x.toFixed(2),y:+(r*PITCH).toFixed(2)});
  return{boxes,nextId:id,opt};}
function rectOf(b){const f=famOf(b);return{x:b.x,y:b.y,w:f.outer[0],d:f.outer[1]};}
function resizeTray(doc,id,side,p){const b=doc.boxes.find(x=>x.id===id);if(!b)return null;const r=rectOf(b);const dr=doc.mode==='drawer'?doc.drawer:null;const os=others(doc,new Set([id]));
  let x0=r.x,x1=r.x+r.w,y0=r.y,y1=r.y+r.d;const SN=6;const ovY=o=>Math.min(o.y+o.d,y1)-Math.max(o.y,y0)>0.5,ovX=o=>Math.min(o.x+o.w,x1)-Math.max(o.x,x0)>0.5;
  const minW=TRAY_IN_MIN+2*T,minD=TRAY_IN_MIN+2*T;let snapTo=null;
  const nsN=os.filter(o=>Math.abs(o.y-(y1+G))<0.1||Math.abs(y0-(o.y+o.d+G))<0.1),ewN=os.filter(o=>Math.abs(o.x-(x1+G))<0.1||Math.abs(x0-(o.x+o.w+G))<0.1);
  const align=(v,cands,lo,hi)=>{let best=null,bd=SN;cands.forEach(c=>{if(c<lo-0.01||c>hi+0.01)return;const dd=Math.abs(c-v);if(dd<bd){bd=dd;best=c;}});return best;};
  if(side==='E'){let lim=dr?dr.width-SLACK:Infinity;os.forEach(o=>{if(ovY(o)&&o.x>=x1-0.05)lim=Math.min(lim,o.x-G);});let nx=Math.min(p.x,lim,x0+TRAY_OUT_MAX);const al=align(nx,nsN.map(o=>o.x+o.w),x0+minW,Math.min(lim,x0+TRAY_OUT_MAX));if(al!=null){nx=al;snapTo='align';}else if(lim-nx<SN){nx=Math.min(lim,x0+TRAY_OUT_MAX);snapTo='edge';}nx=Math.max(nx,x0+minW);x1=snapTo?nx:x0+2*T+Math.floor((nx-x0-2*T)*2)/2;}
  if(side==='W'){let lim=dr?0:-Infinity;os.forEach(o=>{if(ovY(o)&&o.x+o.w<=x0+0.05)lim=Math.max(lim,o.x+o.w+G);});let nx=Math.max(p.x,lim,x1-TRAY_OUT_MAX);const al=align(nx,nsN.map(o=>o.x),Math.max(lim,x1-TRAY_OUT_MAX),x1-minW);if(al!=null){nx=al;snapTo='align';}else if(nx-lim<SN){nx=Math.max(lim,x1-TRAY_OUT_MAX);snapTo='edge';}nx=Math.min(nx,x1-minW);x0=snapTo?nx:x1-2*T-Math.floor((x1-nx-2*T)*2)/2;}
  if(side==='N'){let lim=dr?dr.depth-SLACK_D:Infinity;os.forEach(o=>{if(ovX(o)&&o.y>=y1-0.05)lim=Math.min(lim,o.y-G);});let ny=Math.min(p.y,lim,y0+TRAY_OUT_MAX);const alN=align(ny,ewN.map(o=>o.y+o.d),y0+minD,Math.min(lim,y0+TRAY_OUT_MAX));
    const k=Math.round((ny+G)/PITCH),u=k*PITCH-G;if(alN!=null){ny=alN;snapTo='align';}else if(Math.abs(ny-u)<SN&&u<=lim+0.01&&u-y0>=minD){ny=u;snapTo='row';}else if(lim-ny<SN){ny=Math.min(lim,y0+TRAY_OUT_MAX);snapTo='edge';}else ny=y0+Math.round((ny-y0)*2)/2;ny=Math.max(ny,y0+minD);y1=ny;}
  if(side==='S'){let lim=dr?0:-Infinity;os.forEach(o=>{if(ovX(o)&&o.y+o.d<=y0+0.05)lim=Math.max(lim,o.y+o.d+G);});let ny=Math.max(p.y,lim,y1-TRAY_OUT_MAX);const alS=align(ny,ewN.map(o=>o.y),Math.max(lim,y1-TRAY_OUT_MAX),y1-minD);
    const k=Math.round(ny/PITCH),u=k*PITCH;if(alS!=null){ny=alS;snapTo='align';}else if(Math.abs(ny-u)<SN&&u>=lim-0.01&&y1-u>=minD){ny=u;snapTo='row';}else if(ny-lim<SN){ny=Math.max(lim,y1-TRAY_OUT_MAX);snapTo='edge';}else ny=y1-Math.round((y1-ny)*2)/2;ny=Math.min(ny,y1-minD);y0=ny;}
  return{x:+x0.toFixed(2),y:+y0.toFixed(2),tw:+(x1-x0-2*T).toFixed(2),td:+(y1-y0).toFixed(2),snapTo};}
function extMap(doc){const m={};compute(doc).cells.forEach(c=>m[c.id]=c.ext);return m;}
const PP=E.P;const eP=(m,id,s)=>m[id]&&m[id].has(s)?PP:0;
function wallTrays(doc){const dr=doc.mode==='drawer'?doc.drawer:null;if(!dr)return[];const m=extMap(doc);return doc.boxes.filter(x=>x.f==='tray'&&Math.abs(rectOf(x).x+rectOf(x).w+eP(m,x.id,'E')-(dr.width-SLACK))<1.5).map(x=>x.id);}
/* Push boxes east/north until no footprint (outer + unused locks) touches a wall or a neighbour's footprint. Never pulls. */
function relax(doc){const dr=doc.mode==='drawer'?doc.drawer:null;const m=extMap(doc);
  const pass=ax=>{const bs=doc.boxes.slice().sort((a,b)=>ax==='x'?a.x-b.x:a.y-b.y);
    bs.forEach((b,i)=>{const rb=rectOf(b);let need=ax==='x'?(dr?eP(m,b.id,'W'):-Infinity):(dr?eP(m,b.id,'S'):-Infinity);
      for(let k=0;k<i;k++){const a=bs[k],ra=rectOf(a);
        if(ax==='x'){if(Math.min(ra.y+ra.d,rb.y+rb.d)-Math.max(ra.y,rb.y)<=1||ra.x+ra.w>rb.x+0.05)continue;need=Math.max(need,ra.x+ra.w+Math.max(G,eP(m,a.id,'E')+eP(m,b.id,'W')));}
        else{if(Math.min(ra.x+ra.w,rb.x+rb.w)-Math.max(ra.x,rb.x)<=1||ra.y+ra.d>rb.y+0.05)continue;need=Math.max(need,ra.y+ra.d+Math.max(G,eP(m,a.id,'N')+eP(m,b.id,'S')));}}
      if(ax==='x'&&b.x<need-0.01)b.x=+need.toFixed(2);if(ax==='y'&&b.y<need-0.01)b.y=+need.toFixed(2);});};
  pass('x');pass('y');}
function refitTrays(doc,ids){const dr=doc.mode==='drawer'?doc.drawer:null;if(!dr)return;const m=extMap(doc);
  ids.forEach(tid=>{const x=doc.boxes.find(q=>q.id===tid);if(!x)return;const inner=Math.min(TRAY_IN_CAP,Math.floor((dr.width-SLACK-x.x-eP(m,x.id,'E')-2*T)*2)/2);x.tw=Math.max(TRAY_MIN,inner);});}
function chainOf(doc,b,axis,o){const seen=new Set([b.id]),out=[];const q=[o||rectOf(b)];
  while(q.length){const r=q.shift();doc.boxes.forEach(x=>{if(seen.has(x.id))return;const s=rectOf(x);
    const hit=axis==='x'?(s.x>=r.x+r.w-0.05&&s.x-(r.x+r.w)<=G+2*PP+0.1&&Math.min(s.y+s.d,r.y+r.d)-Math.max(s.y,r.y)>1):(s.y>=r.y+r.d-0.05&&s.y-(r.y+r.d)<=G+2*PP+0.1&&Math.min(s.x+s.w,r.x+r.w)-Math.max(s.x,r.x)>1);
    if(hit){seen.add(x.id);out.push(x);q.push(s);}});}return out;}
/* Change a box's locks; unused locks on a wall side move it (and what's east/north of it) off the wall, removing them moves it back. */
function relock(doc,id,v){const b=doc.boxes.find(x=>x.id===id);if(!b)return;if(v)b.v=v;else delete b.v;normalize(doc);}
/* Change a box's type in place; boxes east (and north) of it shift by the size change; trays against the drawer wall re-fit. Mutates doc. */
function retype(doc,id,nf){const b=doc.boxes.find(x=>x.id===id);if(!b||b.f===nf)return;const o=rectOf(b);
  const wallT=wallTrays(doc);
  b.f=nf;delete b.v;delete b.tw;const n=rectOf(b);const dw=+(n.w-o.w).toFixed(2),dd=+(n.d-o.d).toFixed(2);
  const seed={x:o.x,y:o.y,w:Math.max(o.w,n.w),d:Math.max(o.d,n.d)};
  const chain=axis=>{const seen=new Set([b.id]),out=[];const q=[axis==='x'?{x:o.x,y:seed.y,w:o.w,d:seed.d}:{x:o.x,y:o.y,w:o.w,d:o.d}];
    while(q.length){const r=q.shift();doc.boxes.forEach(x=>{if(seen.has(x.id))return;const s=rectOf(x);
      const hit=axis==='x'?(s.x>=r.x+r.w-0.05&&Math.min(s.y+s.d,r.y+r.d)-Math.max(s.y,r.y)>1):(s.y>=r.y+r.d-0.05&&Math.min(s.x+s.w,r.x+r.w)-Math.max(s.x,r.x)>1);
      if(hit){seen.add(x.id);out.push(x);q.push(s);}});}return out;};
  const ex=dw?doc.boxes.filter(x=>x.id!==b.id&&x.x>=o.x+o.w-0.05):[];const exS=new Set(ex.map(x=>x.id));const ny=dd?chain('y').filter(x=>!exS.has(x.id)):[];
  ex.forEach(x=>x.x=+(x.x+dw).toFixed(2));ny.forEach(x=>x.y=+(x.y+dd).toFixed(2));
  relax(doc);refitTrays(doc,wallT);}
/* Bring any saved or edited plan to a valid footprint. The boxes at the west (south) wall sit off it by the largest unused lock among them;
   the whole plan moves together, so columns and rows stay aligned. Then pushes apart anything that still touches, then re-fits wall trays. Idempotent. */
function normalize(doc,keep){doc.boxes.forEach(b=>{if(b.v&&!famOf(b).variants.some(x=>x.stem===b.v))delete b.v;});if(doc.mode!=='drawer'||!doc.boxes.length)return doc;const wt=wallTrays(doc).filter(id=>!(keep&&keep.has(id)));const m=extMap(doc);
  const wall=(ax,side)=>{const pos=b=>ax==='x'?b.x:b.y;const mn=Math.min(...doc.boxes.map(pos));if(mn>PP+0.5)return;
    const edge=doc.boxes.filter(b=>pos(b)<=mn+0.5);const need=Math.max(0,...edge.map(b=>eP(m,b.id,side)));const d=+(need-mn).toFixed(2);
    if(Math.abs(d)>0.01)doc.boxes.forEach(b=>{if(ax==='x')b.x=+(b.x+d).toFixed(2);else b.y=+(b.y+d).toFixed(2);});};
  wall('x','W');wall('y','S');relax(doc);refitTrays(doc,wt);return doc;}
window.PBE2={stdSets,ROT,resizeTray,TRAY_IN_MIN,TRAY_OUT_MAX,rectOf,blocked,normalize,relock,relax,retype,lockOptions,PRESETS,trayFam,famOf,compute,snap,autoFill,PITCH,SLACK,TRAY_D,G,T};
})();
