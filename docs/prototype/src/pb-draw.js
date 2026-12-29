/* Drawings: pictograms (engine SVGs, or the same geometry generated), plan, isometric 3D placeholder, Rules diagrams. */
(function(){
const E=PBE,PIC=PB_DATA.picto,{G,T,P}=E;
const WALL='#B4B2A9',WALLS='#5F5E5A',RAIL='#5DCAA5',RAILS='#0F6E56',SLOT='#F0997B',SLOTS='#993C1D',INK='#2b241d';
const f2=n=>+(+n).toFixed(2);
function rr(x,y,w,h,r){r=Math.min(r,w/2,h/2);return`M${f2(x+r)} ${f2(y)}H${f2(x+w-r)}A${r} ${r} 0 0 1 ${f2(x+w)} ${f2(y+r)}V${f2(y+h-r)}A${r} ${r} 0 0 1 ${f2(x+w-r)} ${f2(y+h)}H${f2(x+r)}A${r} ${r} 0 0 1 ${f2(x)} ${f2(y+h-r)}V${f2(y+r)}A${r} ${r} 0 0 1 ${f2(x+r)} ${f2(y)}Z`;}
/* Faces clockwise from the top: rail at 1/4 of each set, slot at 3/4. */
function faceGeo(side,x0,y0,w,d){
  if(side==='N')return{o:[x0,y0],t:[1,0],n:[0,-1],L:w,sets:1};
  if(side==='E')return{o:[x0+w,y0],t:[0,1],n:[1,0],L:d,sets:E.units(d)};
  if(side==='S')return{o:[x0+w,y0+d],t:[-1,0],n:[0,1],L:w,sets:1};
  return{o:[x0,y0+d],t:[0,-1],n:[-1,0],L:d,sets:E.units(d)};
}
function frect(g,t1,t2,n1,n2){const p=(t,n)=>[g.o[0]+g.t[0]*t+g.n[0]*n,g.o[1]+g.t[1]*t+g.n[1]*n];const a=[p(t1,n1),p(t2,n1),p(t2,n2),p(t1,n2)];return'M'+a.map(q=>f2(q[0])+' '+f2(q[1])).join('L')+'Z';}
function connectors(sides,x0,y0,w,d){let rail='',slot='';
  sides.forEach(s=>{const g=faceGeo(s,x0,y0,w,d);const seg=(g.L-(g.sets-1)*G)/g.sets;
    for(let k=0;k<g.sets;k++){const s0=k*(seg+G),cr=s0+seg/4,cs=s0+3*seg/4;
      rail+=frect(g,cr-0.63,cr+0.63,-0.63,1.76)+frect(g,cr-4,cr+4,1.76,3.02);
      slot+=frect(g,cs-5.51,cs-4.25,-0.63,3.02)+frect(g,cs+4.25,cs+5.51,-0.63,3.02)+frect(g,cs-4.25,cs-0.88,1.76,3.02)+frect(g,cs+0.88,cs+4.25,1.76,3.02);}});
  return{rail,slot};}
function separators(f,x0,y0){let s='';const n=f.separators;if(!n)return'';const iw=f.inner[0],id=f.inner[1];
  for(let i=1;i<=n;i++){const cy=y0+T+id*i/(n+1);s+=`M${f2(x0+T)} ${f2(cy-0.42)}H${f2(x0+T+iw)}V${f2(cy+0.42)}H${f2(x0+T)}Z`;}return s;}
function genPicto(f,stem){const sides=E.SIDES_OF[stem];const [w,d]=f.outer;const has=s=>sides.includes(s);
  const x0=1.5+(has('W')?P:0),y0=1.5+(has('N')?P:0),vw=f2(w+3+P*(has('E')+has('W'))),vh=f2(d+3+P*(has('N')+has('S')));
  const c=connectors(sides,x0,y0,w,d);
  let body='';if(c.rail)body+=`<path class="rail" d="${c.rail}" fill="${RAIL}" stroke="${RAILS}" stroke-width="0.75" vector-effect="non-scaling-stroke"/>`;
  if(c.slot)body+=`<path class="slot" d="${c.slot}" fill="${SLOT}" stroke="${SLOTS}" stroke-width="0.75" vector-effect="non-scaling-stroke"/>`;
  body+=`<path class="wall" d="${rr(x0,y0,w,d,3)}${rr(x0+T,y0+T,w-2*T,d-2*T,3-T)}" fill-rule="evenodd" fill="${WALL}" stroke="${WALLS}" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  const sp=separators(f,x0,y0);if(sp)body+=`<path class="separator" d="${sp}" fill="${WALLS}"/>`;
  return{vw,vh,body,x0,y0};}
const cache={};
function picto(f,stem){const key=(f.preset?'':'custom/')+f.id+'/'+stem;if(cache[key])return cache[key];
  const sides=E.SIDES_OF[stem];const has=s=>sides.includes(s);let r;
  if(PIC[key]){const s=PIC[key];const vb=s.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);r={vw:+vb[1],vh:+vb[2],body:s.replace(/^<svg[^>]*>/,'').replace(/<\/svg>$/,''),x0:1.5+(has('W')?P:0),y0:1.5+(has('N')?P:0)};}
  else r=genPicto(f,stem);
  return cache[key]=r;}
function pictoSVG(f,stem,turned,cls){const p=picto(f,stem);const inner=`<path class="interior" d="${rr(p.x0+T,p.y0+T,f.outer[0]-2*T,f.outer[1]-2*T,3-T)}" fill="${f.color}"/>`+p.body;
  return`<svg class="${cls||'pic'}" viewBox="0 0 ${p.vw} ${p.vh}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${turned?`<g transform="rotate(180 ${p.vw/2} ${p.vh/2})">${inner}</g>`:inner}</svg>`;}

/* Plan: top view, N up, mm. o = {s px/mm, drawer, sel, hover, flash:Set, problemCells:Map(index→n), t (i18n), fmt} */
function plan(L,o){
  const s=o.s,px=v=>v/s;const dr=o.drawer;const H=Math.max(L.D,dr?dr.depth:0),Wd=Math.max(L.W,dr?dr.width:0);
  const ml=px(54),mr=px(24),mt=px(dr?44:30),mb=px(66);
  const VW=Wd+ml+mr,VH=H+mt+mb;const fs=px(11),fsS=px(10);
  const Y=(y,d)=>H-y-d;let out=`<svg class="plan" overflow="visible" xmlns="http://www.w3.org/2000/svg" viewBox="${f2(-ml)} ${f2(-mt)} ${f2(VW)} ${f2(VH)}" width="${Math.round(VW*s)}" height="${Math.round(VH*s)}" font-family="JetBrains Mono, monospace">`;
  out+=`<defs><pattern id="hatch" patternUnits="userSpaceOnUse" width="${f2(px(6))}" height="${f2(px(6))}" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${f2(px(6))}" stroke="#8a7862" stroke-width="1" vector-effect="non-scaling-stroke"/></pattern></defs>`;
  if(dr){const fy=H-dr.depth;
    out+=`<rect x="0" y="${f2(fy)}" width="${dr.width}" height="${dr.depth}" fill="#fff" stroke="none"/>`;
    const sw=dr.width-L.W,sd=dr.depth-L.D;
    if(L.cells.length&&sw>0.01){out+=`<rect class="spare" x="${f2(L.W)}" y="${f2(H-Math.min(L.D,dr.depth))}" width="${f2(sw)}" height="${f2(Math.min(L.D,dr.depth))}" fill="url(#hatch)" opacity=".55"/>`;}
    if(L.cells.length&&sd>0.01){out+=`<rect class="spare" x="0" y="${f2(fy)}" width="${dr.width}" height="${f2(sd)}" fill="url(#hatch)" opacity=".55"/>`;}
  }
  L.cells.forEach(c=>{const f=L.F[c.family];const p=picto(f,c.variant);const X=c.x,Yc=Y(c.y,c.d);
    let wx=p.x0,wy=p.y0;if(c.turned){wx=p.vw-p.x0-c.w;wy=p.vh-p.y0-c.d;}
    const tr=`translate(${f2(X-wx)} ${f2(Yc-wy)})`+(c.turned?` rotate(180 ${f2(p.vw/2)} ${f2(p.vh/2)})`:'');
    const cls=['cell'];if(o.sel===c.index)cls.push('sel');if(o.flash&&o.flash.has(c.index))cls.push('flash');if(o.dim&&o.dim.size&&!o.dim.has(c.index))cls.push('dim');
    out+=`<g class="${cls.join(' ')}" data-index="${c.index}" data-family="${c.family}" data-variant="${c.variant}" data-turn="${c.turned?180:0}">`;
    out+=`<g transform="${tr}"><path class="interior" d="${rr(p.x0+T,p.y0+T,c.w-2*T,c.d-2*T,3-T)}" fill="${f.color}"/>${p.body}</g>`;
    out+=`<rect class="hit" x="${f2(X)}" y="${f2(Yc)}" width="${c.w}" height="${c.d}" fill="transparent"/>`;
    const rot=c.w*s<28&&c.d>c.w?` transform="rotate(-90 ${f2(X+c.w/2)} ${f2(Yc+c.d/2)})"`:'';out+=`<text${rot} x="${f2(X+c.w/2)}" y="${f2(Yc+c.d/2+fs*0.36)}" font-size="${f2(fs)}" text-anchor="middle" fill="${INK}" stroke="${f.color}" stroke-width="${f2(px(3))}" paint-order="stroke">${c.variant.slice(0,2)}${c.turned?'↻':''}</text>`;
    out+=`</g>`;});
  // selection / flash outlines (ink, never terracotta)
  L.cells.forEach(c=>{const Yc=Y(c.y,c.d);
    if(o.sel===c.index)out+=`<path d="${rr(c.x-px(3),Yc-px(3),c.w+px(6),c.d+px(6),3+px(3))}" fill="none" stroke="${INK}" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    if(o.flash&&o.flash.has(c.index))out+=`<path class="flashring" d="${rr(c.x-px(3),Yc-px(3),c.w+px(6),c.d+px(6),3+px(3))}" fill="none" stroke="${INK}" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;});
  // problems: dashed ink outline + numbered marker
  if(o.problemCells){const marked=new Set();o.problemCells.forEach((n,idx)=>{const c=L.cells[idx];if(!c)return;const Yc=Y(c.y,c.d);
    out+=`<path class="problem" d="${rr(c.x,Yc,c.w,c.d,3)}" fill="none" stroke="${INK}" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" pointer-events="none"/>`;});
    (o.markers||[]).forEach(m=>{const c=L.cells[m.cell];if(!c||marked.has(m.cell+'_'+m.slot))return;marked.add(m.cell+'_'+m.slot);const Yc=Y(c.y,c.d);const sz=px(15);const mx=c.x+px(4)+m.slot*(sz+px(3)),my=Yc+px(4);
      out+=`<g class="marker" data-issue="${m.n}"><rect x="${f2(mx)}" y="${f2(my)}" width="${f2(sz)}" height="${f2(sz)}" fill="${INK}"/><text x="${f2(mx+sz/2)}" y="${f2(my+sz*0.7)}" font-size="${f2(px(10))}" text-anchor="middle" fill="#fff">${m.n}</text></g>`;});}
  // hover joints: drawn into <g id="hov"> by hoverJoints()
  out+=`<g id="hov" pointer-events="none"></g>`;
  if(dr){const fy=H-dr.depth;out+=`<rect x="0" y="${f2(fy)}" width="${dr.width}" height="${dr.depth}" fill="none" stroke="#5b4e3e" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    out+=`<text x="0" y="${f2(fy-px(24))}" font-size="${f2(fsS)}" fill="#8a7862" letter-spacing=".06em">${o.t.drawerLabel(dr)}</text>`;
    const sw=dr.width-L.W,sd=dr.depth-L.D;
    if(L.cells.length&&sw>0.01&&L.W<dr.width){const lx=dr.width+px(12),ly=H-Math.min(L.D,dr.depth)/2;out+=`<text x="${f2(lx)}" y="${f2(ly)}" font-size="${f2(fsS)}" fill="#5b4e3e" text-anchor="middle" transform="rotate(-90 ${f2(lx)} ${f2(ly)})">↔ ${o.fmt.mm(sw)}</text>`;}
    if(L.cells.length&&sd>0.01&&L.D<dr.depth)out+=`<text x="${dr.width}" y="${f2(fy-px(8))}" font-size="${f2(fsS)}" fill="#5b4e3e" text-anchor="end">↕ ${o.fmt.mm(sd)}</text>`;}
  // front / back labels
  const topY=dr?H-dr.depth:0;
  out+=`<text x="${f2(Wd/2)}" y="${f2(topY-px(8))}" font-size="${f2(fsS)}" fill="#5b4e3e" text-anchor="middle" letter-spacing=".08em">▲ ${o.t.front}</text>`;
  out+=`<text x="${f2(Wd/2)}" y="${f2(H+px(17))}" font-size="${f2(fsS)}" fill="#8a7862" text-anchor="middle" letter-spacing=".08em">${o.t.back}</text>`;
  // dimensions of the layout
  if(L.cells.length){const dy=H+px(32);
    out+=`<g stroke="#8a7862" stroke-width="1" vector-effect="non-scaling-stroke"><line x1="0" y1="${f2(dy)}" x2="${L.W}" y2="${f2(dy)}" vector-effect="non-scaling-stroke"/><line x1="0" y1="${f2(dy-px(4))}" x2="0" y2="${f2(dy+px(4))}" vector-effect="non-scaling-stroke"/><line x1="${L.W}" y1="${f2(dy-px(4))}" x2="${L.W}" y2="${f2(dy+px(4))}" vector-effect="non-scaling-stroke"/></g>`;
    out+=`<text x="${f2(L.W/2)}" y="${f2(dy-px(5))}" font-size="${f2(fsS)}" fill="#5b4e3e" text-anchor="middle">${o.fmt.mm(L.W)}</text>`;
    const dx=-px(20);out+=`<g stroke="#8a7862" stroke-width="1"><line x1="${f2(dx)}" y1="${f2(H-L.D)}" x2="${f2(dx)}" y2="${f2(H)}" vector-effect="non-scaling-stroke"/><line x1="${f2(dx-px(4))}" y1="${f2(H-L.D)}" x2="${f2(dx+px(4))}" y2="${f2(H-L.D)}" vector-effect="non-scaling-stroke"/><line x1="${f2(dx-px(4))}" y1="${f2(H)}" x2="${f2(dx+px(4))}" y2="${f2(H)}" vector-effect="non-scaling-stroke"/></g>`;
    out+=`<text x="${f2(dx-px(5))}" y="${f2(H-L.D/2)}" font-size="${f2(fsS)}" fill="#5b4e3e" text-anchor="middle" transform="rotate(-90 ${f2(dx-px(5))} ${f2(H-L.D/2)})">${o.fmt.mm(L.D)}</text>`;}
  // scale bar
  const sb=Wd>300?100:50,sx=Wd-sb,sy=H+px(52);
  out+=`<g><rect x="${f2(sx)}" y="${f2(sy)}" width="${sb/2}" height="${f2(px(4))}" fill="#5b4e3e"/><rect x="${f2(sx+sb/2)}" y="${f2(sy)}" width="${sb/2}" height="${f2(px(4))}" fill="#fff" stroke="#5b4e3e" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  out+=`<text x="${f2(sx-px(6))}" y="${f2(sy+px(4))}" font-size="${f2(fsS)}" fill="#8a7862" text-anchor="end">${o.fmt.mm(sb)}</text></g>`;
  return out+'</svg>';}

/* Isometric placeholder of the real 3D view: east and front (N) faces visible. */
const C30=Math.cos(Math.PI/6);
function iso(boxes,o){o=o||{};let minx=1e9,miny=1e9,maxx=-1e9,maxy=-1e9,out='';
  const sorted=boxes.slice().sort((a,b)=>(a.x+a.w/2+a.y+a.d/2)-(b.x+b.w/2+b.y+b.d/2)||(a.z||0)-(b.z||0));
  const OFF=0.4;
  const P2=(X,Yn,Z)=>[(X-Yn)*C30,(X+Yn)*0.5-Z];
  const pp=(pts,attrs)=>{const q=pts.map(p=>P2(...p));q.forEach(([a,b])=>{minx=Math.min(minx,a);maxx=Math.max(maxx,a);miny=Math.min(miny,b);maxy=Math.max(maxy,b);});return`<path d="M${q.map(p=>f2(p[0])+' '+f2(p[1])).join('L')}Z" ${attrs}/>`;};
  const sw=`stroke="${WALLS}" stroke-width="0.8" vector-effect="non-scaling-stroke" stroke-linejoin="round"`;
  sorted.forEach(b=>{const {x,y,w,d,h}=b,z=b.z||0,top=z+h;const fam=b.f;const X0=x,X1=x+w,N0=y,N1=y+d;
    let g=`<g class="iso${b.flash?' flash':''}">`;
    // east face (X=X1), north face (Yn=N1)
    g+=pp([[X1,N0,z],[X1,N1,z],[X1,N1,top],[X1,N0,top]],`fill="#A9A79E" ${sw}`);
    g+=pp([[X0,N1,z],[X1,N1,z],[X1,N1,top],[X0,N1,top]],`fill="#BDBBB3" ${sw}`);
    // connectors on visible faces
    const sides=b.sides||[];
    const conn=(side)=>{let s='';const L=side==='E'?d:w;const sets=side==='E'?E.units(d):1;const seg=(L-(sets-1)*G)/sets;
      for(let k=0;k<sets;k++){const s0=k*(seg+G);const cr=s0+seg/4,cs=s0+3*seg/4;
        if(side==='E'){// t runs north→south: plan y from N1 downward
          const ry=N1-cr,sy=N1-cs;
          s+=pp([[X1+OFF,ry-4,z],[X1+OFF,ry+4,z],[X1+OFF,ry+4,top],[X1+OFF,ry-4,top]],`fill="${RAIL}" stroke="${RAILS}" stroke-width="0.6" vector-effect="non-scaling-stroke"`);
          s+=pp([[X1+OFF,sy-5.5,z],[X1+OFF,sy+5.5,z],[X1+OFF,sy+5.5,top],[X1+OFF,sy-5.5,top]],`fill="${SLOT}" stroke="${SLOTS}" stroke-width="0.6" vector-effect="non-scaling-stroke"`);
          if(o.tabs&&h>=30){const ty=(ry+sy)/2;s+=tab([X1,ty],'E',z);}
        }else{const rx=X0+cr,sx=X0+cs;
          s+=pp([[rx-4,N1+OFF,z],[rx+4,N1+OFF,z],[rx+4,N1+OFF,top],[rx-4,N1+OFF,top]],`fill="${RAIL}" stroke="${RAILS}" stroke-width="0.6" vector-effect="non-scaling-stroke"`);
          s+=pp([[sx-5.5,N1+OFF,z],[sx+5.5,N1+OFF,z],[sx+5.5,N1+OFF,top],[sx-5.5,N1+OFF,top]],`fill="${SLOT}" stroke="${SLOTS}" stroke-width="0.6" vector-effect="non-scaling-stroke"`);
          if(o.tabs&&h>=30){s+=tab([(rx+sx)/2,N1],'N',z);}}}
      return s;};
    const tab=(at,side,z0)=>{const pts=side==='E'?[[at[0],at[1]-6,z0+3.2],[at[0],at[1]+6,z0+16],[at[0],at[1]-6,z0+29]]:[[at[0]+6,at[1],z0+3.2],[at[0]-6,at[1],z0+16],[at[0]+6,at[1],z0+29]];
      const q=pts.map(p=>P2(...p));return`<path d="M${q.map(p=>f2(p[0])+' '+f2(p[1])).join('L')}" fill="none" stroke="${INK}" stroke-width="1.2" vector-effect="non-scaling-stroke"/>`;};
    if(sides.includes('E'))g+=conn('E');if(sides.includes('N'))g+=conn('N');
    // top rim + opening
    g+=pp([[X0,N0,top],[X1,N0,top],[X1,N1,top],[X0,N1,top]],`fill="#CFCDC6" ${sw}`);
    g+=pp([[X0+T,N0+T,top],[X1-T,N0+T,top],[X1-T,N1-T,top],[X0+T,N1-T,top]],`fill="${fam.color}" stroke="${WALLS}" stroke-width="0.5" vector-effect="non-scaling-stroke"`);
    for(let i=1;i<=fam.separators;i++){const yy=N0+T+(d-2*T)*i/(fam.separators+1);const a=P2(X0+T,yy,top),c=P2(X1-T,yy,top);g+=`<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(c[0])}" y2="${f2(c[1])}" stroke="${WALLS}" stroke-width="1.2" vector-effect="non-scaling-stroke"/>`;}
    if(b.cut)g+=pp([[X0,N0,top],[X1,N0,top],[X1,N1,top],[X0,N1,top]],`fill="none" stroke="${INK}" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"`);
    out+=g+'</g>';});
  const pad=12;return`<svg class="iso3d" width="100%" height="${Math.round(o.height||400)}" xmlns="http://www.w3.org/2000/svg" viewBox="${f2(minx-pad)} ${f2(miny-pad)} ${f2(maxx-minx+2*pad)} ${f2(maxy-miny+2*pad)}" preserveAspectRatio="xMidYMid meet">${out}</svg>`;}

/* Rules: the T-lock in cross-section (top view), redrawn in the domain colours. */
function lockSection(t,fmt){const k=22;const W=40;const ax=W/2;
  const A0=12,AT=A0-T,Bf=A0-G,BT=Bf-T;// wall A outer face at y=A0 (rail grows up toward B), wall B outer face at Bf
  const R=(x,y,w,h,f,s)=>`<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" fill="${f}" stroke="${s}" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  let g='';g+=R(0,A0,W,T,WALL,WALLS)+R(0,BT,W,T,WALL,WALLS);
  // slot on B, growing down (toward A)
  g+=R(ax-5.51,Bf,1.26,P,SLOT,SLOTS)+R(ax+4.25,Bf,1.26,P,SLOT,SLOTS)+R(ax-4.25,Bf+1.76,3.37,1.26,SLOT,SLOTS)+R(ax+0.88,Bf+1.76,3.37,1.26,SLOT,SLOTS);
  // rail on A, growing up
  g+=R(ax-0.63,A0-1.76,1.26,1.76,RAIL,RAILS)+R(ax-4,A0-P,8,1.26,RAIL,RAILS);
  const dim=(x1,y1,x2,y2,label,lx,ly,anchor)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${INK}" stroke-width="1" vector-effect="non-scaling-stroke" marker-start="url(#ar)" marker-end="url(#ar)"/><text x="${lx}" y="${ly}" font-size="1.05" fill="${INK}" text-anchor="${anchor||'middle'}">${label}</text>`;
  g+=dim(ax-4,A0-P-0.9,ax+4,A0-P-0.9,'',0,0);
  g+=`<text x="${ax}" y="${f2(BT-1.1)}" font-size="1.05" fill="${INK}" text-anchor="middle">${t.lockHead(fmt.n(8,1),fmt.n(8.5,1))}</text>`;
  g+=dim(W-3,Bf,W-3,A0,'',0,0)+`<text x="${W-2.3}" y="${f2((Bf+A0)/2+0.4)}" font-size="1.05" fill="${INK}">G ${fmt.n(3.27,2)}</text>`;
  g+=`<text x="1" y="${f2(BT-1.1)}" font-size="0.95" fill="#5b4e3e">${t.wallB}</text><text x="1" y="${f2(A0+T+1.9)}" font-size="0.95" fill="#5b4e3e">${t.wallA}</text>`;
  g+=`<text x="${ax}" y="${f2(A0+T+1.9)}" font-size="0.95" fill="#5b4e3e" text-anchor="middle">T ${fmt.n(1.26,2)} · ${t.stem} ${fmt.n(1.76,2)} · ${t.protr} ${fmt.n(3.02,2)}</text>`;
  return`<svg class="diag" viewBox="0 ${f2(BT-2.6)} ${W+5} ${f2(T*2+G+5.6)}" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace"><defs><marker id="ar" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L6 3L0 6Z" fill="${INK}"/></marker></defs>${g}</svg>`;}
/* Rules: the click tab cut into the wall, wall plane seen from inside. */
function clickTab(t,fmt){const W=52.52,H=44;const sy=z=>H-z;let g='';
  g+=`<rect x="0" y="0" width="${W}" height="${H}" fill="${WALL}" stroke="${WALLS}" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  const v=[[32,2.2],[20,14.6],[20,18.2],[32,30.6]];
  const path=pts=>'M'+pts.map(p=>f2(p[0])+' '+f2(sy(p[1]))).join('L');
  g+=`<path d="${path(v)}" fill="none" stroke="${INK}" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="miter"/>`;
  g+=`<path d="${path([[32,3],[20.8,14.9],[20.8,17.9],[32,29.8]])}L${f2(32)} ${f2(sy(3))}Z" fill="#9E9C93" stroke="none"/>`;
  g+=`<line x1="0" x2="${W}" y1="${f2(sy(29))}" y2="${f2(sy(29))}" stroke="${INK}" stroke-width="1" stroke-dasharray="3 2" vector-effect="non-scaling-stroke"/><text x="${W+1}" y="${f2(sy(29)+0.5)}" font-size="1.9" fill="${INK}">${t.tabTop} ${fmt.n(29,1)}</text>`;
  g+=`<line x1="0" x2="${W}" y1="${f2(sy(35))}" y2="${f2(sy(35))}" stroke="#8a7862" stroke-width="1" stroke-dasharray="1 2" vector-effect="non-scaling-stroke"/><text x="${W+1}" y="${f2(sy(35)+0.5)}" font-size="1.9" fill="#5b4e3e">${t.minH} ${fmt.n(35,1)}</text>`;
  g+=`<text x="${W+1}" y="${f2(sy(16)+0.5)}" font-size="1.9" fill="#5b4e3e">${t.tabLabel}</text>`;
  g+=`<text x="${W/2}" y="${H+3}" font-size="1.9" fill="#8a7862" text-anchor="middle">${t.tabAxis}</text>`;
  [0,10,20,30,40].forEach(z=>{g+=`<text x="-1" y="${f2(sy(z)+0.6)}" font-size="1.6" fill="#8a7862" text-anchor="end">${z}</text>`;});
  return`<svg class="diag" viewBox="-5 -2 ${W+30} ${H+6.5}" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace">${g}</svg>`;}

function hoverJoints(L,idx,dr){const H=Math.max(L.D,dr?dr.depth:0);const c=L.cells[idx];if(!c)return'';let out='';
  const Yc=H-c.y-c.d;out+=`<path d="${rr(c.x,Yc,c.w,c.d,3)}" fill="none" stroke="${INK}" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  c.contacts.forEach(ct=>{const j=ct.kind==='joint';const dash=j?'':` stroke-dasharray="4 3"`;const sw=j?3:1.5;const col=ct.kind==='misaligned'?'#8a7862':INK;
    if(ct.dir==='NS'){const yy=H-ct.y-G/2;out+=`<line x1="${f2(ct.x0+6)}" y1="${f2(yy)}" x2="${f2(ct.x1-6)}" y2="${f2(yy)}" stroke="${col}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke"/>`;}
    else{const xx=ct.x+G/2;out+=`<line x1="${f2(xx)}" y1="${f2(H-ct.y1+6)}" x2="${f2(xx)}" y2="${f2(H-ct.y0-6)}" stroke="${col}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke"/>`;}});
  return out;}
window.PBD={picto,pictoSVG,plan,iso,lockSection,clickTab,rr,hoverJoints};
})();
