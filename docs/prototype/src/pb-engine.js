/* Prototype stand-in for the real engine: same numbers as data/sample-data.json, simplified rules. */
(function(){
const D=PB_DATA.data;
const G=3.27,T=1.26,P=3.02,UNIT_OUT=52.52,FLOOR=1.2,SEP=0.84;
const DER=D.rules.derived,LIM=D.rules.profile.limits;
const MIN_H=+DER.minHeight.toFixed(1),FLAP=+DER.flapTop.toFixed(1),MIN_SET=DER.minConnectorWall,UNTESTED_H=LIM.untestedBelowHeight,UNTESTED_SET=LIM.untestedBelowSet,BED=D.rules.profile.print.bed;
const COLORS={postcard:'#B9D9C8',envelope:'#F3D9A4',tray:'#C9D6EE',custom:'#E4E0D8'};
const META={
postcard_a6:{kind:'postcard',uk:'Листівки A6 · дві колоди',en:'Postcard A6 · two decks',note:'evPostcard'},
postcard_a6_open:{kind:'postcard',uk:'Листівки A6 · одне відділення',en:'Postcard A6 · one compartment',note:'evOpen'},
postcard_a6_triple:{kind:'postcard',uk:'Листівки A6 · три тонкі колоди',en:'Postcard A6 · three thin decks',note:'evTriple'},
envelope_119:{kind:'envelope',uk:'Конверти 119 мм',en:'Envelope 119 mm',note:'evEnvelope'},
envelope_119_1u:{kind:'envelope',uk:'Перехідник для конвертів · один модуль',en:'Envelope adapter · one unit',note:'evAdapter'},
utility_tray_29_2u:{kind:'tray',uk:'Вузький лоток 29 мм',en:'Narrow tray 29 mm',note:'evTray'}};
const COMBO={};D.sideCombinations.forEach(c=>{COMBO[c.needs==='–'?'':c.needs]=c;});
const ORDER=['N','S','E','W'];
const STEMS=D.variantNames.map(v=>v.stem);
const SIDES_OF={};D.variantNames.forEach(v=>SIDES_OF[v.stem]=v.sides?v.sides.split(' '):[]);
const units=d=>Math.max(1,Math.round((d+G)/(UNIT_OUT+G)));
const PRESETS=D.presets.map(p=>{const m=META[p.id];return{id:p.id,preset:true,kind:m.kind,title:{uk:m.uk,en:m.en},outer:p.outer,inner:p.inner,separators:p.separators,
lockable:p.lockableSides.split(' '),evidence:p.evidence.level,noteKey:m.note,refs:p.evidence.refs,
variants:p.variants.map(v=>({stem:v.stem,massG:v.massG,extents:v.extents})),
payload:p.payload,stand:p.payload&&p.payload.h?+(p.payload.h+FLOOR).toFixed(1):null,visible:p.payload&&p.payload.h?+(p.payload.h+FLOOR-p.outer[2]).toFixed(1):null,units:units(p.outer[1]),color:COLORS[m.kind]};});
const SAMPLE_CUSTOM={};D.customFamilies.forEach(c=>SAMPLE_CUSTOM[c.args.id]=c);

/* Custom type from what it stores. Returns {fam, issues, ok}. */
function deriveCustom(a){
  const issues=[];
  const pw=+a.payloadW,ph=+a.payloadH,vis=+a.visible;
  if(!(pw>0)||!(ph>0)||!(vis>=0))return{ok:false,issues:[{level:'error',code:'params.invalid',v:{field:!(pw>0)?'payloadW':!(ph>0)?'payloadH':'visible'}}]};
  const free=a.freeMode==='pct'?pw*(+a.freePct||0)/100:(a.free==null||a.free===''?6:+a.free);
  const u=Math.max(1,Math.round(+a.units||1)),du=+a.innerDUnit||50,sep=Math.max(0,Math.min(2,+a.separators||0));
  const iw=+(pw+free).toFixed(2),id=+(u*du+(u-1)*(G+2*T)).toFixed(2);
  const ow=+(iw+2*T).toFixed(2),od=+(id+2*T).toFixed(2);
  const h=+(a.height?+a.height:(FLOOR+ph-vis)).toFixed(2);
  const lock=['N','E','S','W'].filter(s=>(s==='N'||s==='S'?ow:od)>=MIN_SET);
  if(h<MIN_H)issues.push({level:'error',code:'box.height.belowMin',v:{h,min:MIN_H}});
  else if(h<UNTESTED_H)issues.push({level:'warning',code:'box.height.untested',v:{h}});
  if(ow>BED[0]||od>BED[1]||h>BED[2])issues.push({level:'error',code:'box.bed.tooLarge',v:{w:ow,d:od,h}});
  const short=[];if(od<UNTESTED_SET)short.push('E','W');if(ow<UNTESTED_SET)short.push('N','S');
  if(short.length)issues.push({level:'warning',code:'face.set.untested',v:{len:Math.min(od,ow),sides:short.filter(s=>lock.includes(s))}});
  const comp=+((id-sep*SEP)/(sep+1)).toFixed(2);
  if(sep&&comp<8)issues.push({level:'warning',code:'separators.shallow',v:{depth:comp}});
  const ok=!issues.some(i=>i.level==='error');
  const sample=SAMPLE_CUSTOM[a.id];
  const same=sample&&['payloadW','payloadH','visible'].every(k=>+sample.args[k]===+a[k])&&(+sample.args.separators||0)===sep&&u===1&&!a.height;
  let m09,estimated=false;
  if(same&&sample.variant09)m09=sample.variant09.massG;
  else{const vol=(2*(ow+od)*h*T+ow*od*FLOOR+sep*iw*(h-FLOOR)*SEP+lock.length*u*28.4*h*0.5)/1000;m09=Math.round(vol*1.27);estimated=true;}
  const variants=STEMS.map(st=>{const n=SIDES_OF[st].length;return{stem:st,massG:Math.round(m09*(1-0.042*(4-n))),estimated:estimated||st!=='09_interior'};});
  const fam={id:a.id,preset:false,kind:'custom',title:{uk:a.title,en:a.title},outer:[ow,od,h],inner:[iw,id],separators:sep,lockable:lock,evidence:'derived',noteKey:'evDerived',refs:[],
    variants,payload:{w:pw,h:ph},stand:+(ph+FLOOR).toFixed(1),visible:vis,units:u,color:COLORS.custom,args:Object.assign({},a),issues,compartment:comp};
  return{ok,issues,fam};
}
function families(doc){const m={};PRESETS.forEach(f=>m[f.id]=f);(doc.customs||[]).forEach(a=>{const r=deriveCustom(a);if(r.fam)m[a.id]=r.fam;});return m;}
function variantFor(needs){const k=ORDER.filter(s=>needs.has(s)).join(' ');const c=COMBO[k];return{variant:c.variant,turned:c.turned};}
function lockable(f,side){return f.lockable.includes(side);}

function compute(doc){
  const F=families(doc),cols=doc.columns||[];const cells=[];const colDepth=[];const colX=[];let x=0;
  cols.forEach((col,ci)=>{const cw=Math.max(...col.map(id=>F[id]?F[id].outer[0]:0),0);colX[ci]=x;let y=0;
    col.forEach((id,ri)=>{const f=F[id];if(!f)return;cells.push({index:cells.length,col:ci,row:ri,family:id,x,y,w:f.outer[0],d:f.outer[1],h:f.outer[2],needs:new Set(),contacts:[]});y+=f.outer[1]+G;});
    colDepth[ci]=col.length?+(y-G).toFixed(2):0;x+=cw+G;});
  const W=cols.length?+(x-G).toFixed(2):0,Dp=colDepth.length?Math.max(...colDepth):0;
  const contacts=[],issues=[];const byCol=cols.map((_,ci)=>cells.filter(c=>c.col===ci));
  const mixedDone={};
  byCol.forEach((cc,ci)=>{for(let i=0;i+1<cc.length;i++){const a=cc[i],b=cc[i+1];let kind;
    if(Math.abs(a.w-b.w)>0.01){kind='misaligned';if(!mixedDone[ci]){mixedDone[ci]=1;issues.push({level:'error',code:'layout.column.mixedWidth',v:{col:ci+1,a:Math.max(a.w,b.w),b:Math.min(a.w,b.w)},cells:cc.map(c=>c.index)});}
      issues.push({level:'error',code:'contact.misaligned',v:{a:a.family,ai:a.index+1,b:b.family,bi:b.index+1,wa:a.w,wb:b.w},cells:[a.index,b.index]});}
    else if(lockable(F[a.family],'N')&&lockable(F[b.family],'S')){kind='joint';a.needs.add('N');b.needs.add('S');}
    else kind='loose';
    const ct={a:a.index,b:b.index,dir:'NS',kind,x0:Math.max(a.x,b.x),x1:Math.min(a.x+a.w,b.x+b.w),y:a.y+a.d};contacts.push(ct);a.contacts.push(ct);b.contacts.push(ct);}});
  for(let ci=0;ci+1<byCol.length;ci++){byCol[ci].forEach(a=>byCol[ci+1].forEach(b=>{
    if(Math.abs(a.x+a.w+G-b.x)>0.05)return;const y0=Math.max(a.y,b.y),y1=Math.min(a.y+a.d,b.y+b.d);if(y1-y0<1)return;let kind;
    if(lockable(F[a.family],'E')&&lockable(F[b.family],'W')){if(y1-y0>=Math.min(a.d,b.d)-0.05){kind='joint';a.needs.add('E');b.needs.add('W');}
      else{kind='misaligned';issues.push({level:'error',code:'contact.misaligned',v:{a:a.family,ai:a.index+1,b:b.family,bi:b.index+1,wa:a.d,wb:b.d,ew:1},cells:[a.index,b.index]});}}
    else kind='loose';
    const ct={a:a.index,b:b.index,dir:'EW',kind,x:a.x+a.w,y0,y1};contacts.push(ct);a.contacts.push(ct);b.contacts.push(ct);}));}
  const nonEmpty=colDepth.filter((d,i)=>cols[i].length);
  if(nonEmpty.length>1&&Math.max(...nonEmpty)-Math.min(...nonEmpty)>0.05)issues.push({level:'error',code:'layout.columns.ragged',v:{depths:colDepth.slice()},cells:[]});
  cells.forEach(c=>{const v=variantFor(c.needs);c.variant=v.variant;c.turned=v.turned;const f=F[c.family];const vv=f.variants.find(x=>x.stem===c.variant)||f.variants[0];c.massG=vv.massG;c.estimated=!!vv.estimated;
    if(!f.variants.find(x=>x.stem===c.variant)){c.variant=f.variants[0].stem;}});
  // family-level warnings for types in use
  const used=[...new Set(cells.map(c=>c.family))];
  used.forEach(id=>{const f=F[id];(f.issues||[]).forEach(i=>issues.push(Object.assign({},i,{family:id,cells:cells.filter(c=>c.family===id).map(c=>c.index)})));});
  const maxH=cells.length?Math.max(...cells.map(c=>c.h)):0;
  const dr=doc.drawer;
  if(dr&&cells.length){
    if(W>dr.width+0.01||Dp>dr.depth+0.01)issues.push({level:'error',code:'drawer.overflow',v:{lw:W,ld:Dp,dw:dr.width,dd:dr.depth},cells:cells.filter(c=>c.x+c.w>dr.width+0.01||c.y+c.d>dr.depth+0.01).map(c=>c.index)});
    if(dr.height){if(maxH>dr.height)issues.push({level:'error',code:'drawer.tooLow',v:{bh:maxH,dh:dr.height},cells:cells.filter(c=>c.h>dr.height).map(c=>c.index)});
      else{const tall=used.map(id=>F[id]).filter(f=>f.stand&&f.stand>dr.height);if(tall.length){const f=tall[0];issues.push({level:'warning',code:'drawer.payloadTooTall',v:{fam:f.id,ph:f.stand,above:f.visible,dh:dr.height},cells:cells.filter(c=>c.family===f.id).map(c=>c.index)});}}}
  }
  // bom
  const rows={};cells.forEach(c=>{const f=F[c.family];const file=`${c.family}_${c.variant}.stl`;const k=file+(c.turned?'|t':'');
    (rows[k]=rows[k]||{file,family:c.family,variant:c.variant,turned:c.turned,qty:0,massEachG:c.massG,estimated:c.estimated,evidence:f.evidence}).qty++;});
  const bom=Object.values(rows).sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:(a.turned-b.turned));
  const massG=bom.reduce((s,r)=>s+r.qty*r.massEachG,0);
  const rank={printed:0,simulated:1,derived:2};let ev='printed';used.forEach(id=>{if(rank[F[id].evidence]>rank[ev])ev=F[id].evidence;});
  const notPrinted=used.filter(id=>F[id].evidence!=='printed');
  const j=contacts.filter(c=>c.kind==='joint').length,lo=contacts.filter(c=>c.kind==='loose').length,mis=contacts.filter(c=>c.kind==='misaligned').length;
  issues.forEach((it,i)=>it.n=i+1);
  return{F,cells,contacts,issues,W,D:Dp,colDepth,colX,maxH,bom,totals:{boxes:cells.length,files:new Set(bom.map(r=>r.file)).size,massG},check:{joints:j,loose:lo,misaligned:mis,collisions:0},evidence:ev,notPrinted,
    errors:issues.filter(i=>i.level==='error'),warnings:issues.filter(i=>i.level==='warning')};
}

/* Drawer: every mix of envelope and postcard columns. */
function drawerOptions(w,d,slackW,slackD){
  const issues=[];const u=Math.floor((d-slackD+G)/(UNIT_OUT+G));
  if(u<1){issues.push({level:'error',code:'drawer.tooShallow',v:{dd:d,min:+(UNIT_OUT+slackD).toFixed(2)}});return{units:0,options:[],issues};}
  const usedD=+(u*UNIT_OUT+(u-1)*G).toFixed(2);const EW=128.32,PW=113.52,lim=w-slackW;const opts=[];
  for(let e=0;;e++){let p=-1;for(let q=0;;q++){const n=e+q;if(!n){continue;}const uw=e*EW+q*PW+(n-1)*G;if(uw<=lim)p=q;else break;}
    if(p<0||(e+p)===0)break;const n=e+p,usedW=+(e*EW+p*PW+(n-1)*G).toFixed(2);
    opts.push({envelopeColumns:e,postcardColumns:p,units:u,usedW,usedD,spareW:+(w-usedW).toFixed(2),spareD:+(d-usedD).toFixed(2),envelopeBoxes:e*Math.floor(u/2),adapters:e*(u%2),postcardBoxes:p*u,coverage:usedW*usedD/(w*d)});if(p===0)break;}
  return{units:u,options:opts,issues};
}
function trayFill(opt){if(opt.units%2)return 0;return Math.floor(opt.spareW/(G+31.52));}
function drawerColumns(opt,trays){const cols=[];const u=opt.units;
  for(let i=0;i<opt.envelopeColumns;i++){const c=[];for(let k=0;k<Math.floor(u/2);k++)c.push('envelope_119');if(u%2)c.push('envelope_119_1u');cols.push(c);}
  for(let i=0;i<opt.postcardColumns;i++)cols.push(Array(u).fill('postcard_a6'));
  const nt=trays?trayFill(opt):0;for(let i=0;i<nt;i++)cols.push(Array(u/2).fill('utility_tray_29_2u'));return cols;}

window.PBE={D,G,T,P,UNIT_OUT,FLOOR,SEP,MIN_H,FLAP,MIN_SET,UNTESTED_H,UNTESTED_SET,BED,COLORS,PRESETS,SIDES_OF,STEMS,deriveCustom,families,compute,drawerOptions,drawerColumns,trayFill,units};
})();
