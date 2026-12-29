/* Drawer view: orbitable isometric 3D of the plan inside the drawer, plus a front / side elevation with the usable height. */
(function(){
const f2=n=>+(+n).toFixed(2);
const WALL=['#C9C7BF','#B4B2A9','#A3A198','#BDBBB3'],WS='#5F5E5A',INK='#2b241d',PAPER='#fffaf2';
const PRE={front:[0,22],iso:[-28,32],top:[0,88]};const V={az:PRE.iso[0],el:PRE.iso[1],zoom:1,elev:'front'};
function boxesOf(Lx){return Lx.cells.map(c=>({x:c.x,y:c.y,w:c.w,d:c.d,h:c.h,f:c.f,stand:c.f.stand||null,sep:c.f.separators||0,z:c.z||0,sides:c.sides||null,ghost:!!c.ghost}));}
function proj(az,el){const a=az*Math.PI/180,e=el*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a),se=Math.sin(e),ce=Math.cos(e);
  // camera at the front (+Y, north) looking south; az turns it around the drawer
  return(X,Y,Z)=>{const xr=-X*ca-Y*sa,yr=-X*sa+Y*ca;return[xr,yr*se-Z*ce,-yr];};}
let SEQ=0;function scene(Lx,dr,o){const SID='s'+(++SEQ)+'_';const P=proj(V.az,V.el);let minx=1e9,miny=1e9,maxx=-1e9,maxy=-1e9;const polys=[];
  const add=(pts,attrs,depth,layer)=>{const q=pts.map(p=>P(...p));q.forEach(([u,v])=>{minx=Math.min(minx,u);maxx=Math.max(maxx,u);miny=Math.min(miny,v);maxy=Math.max(maxy,v);});
    polys.push({d:depth!=null?depth:q.reduce((s,p)=>s+p[2],0)/q.length,layer:layer||0,svg:`<path d="M${q.map(p=>f2(p[0])+' '+f2(p[1])).join('L')}Z" ${attrs}/>`});};
  const ns='vector-effect="non-scaling-stroke" stroke-linejoin="round"';
  const dir=(nx,ny)=>{const a=V.az*Math.PI/180;return -nx*Math.sin(a)+ny*Math.cos(a);};// >0 → faces the camera
  const prism=(x,y,w,d,z0,z1,fills,stroke,extra,depthBias)=>{const out=[];const cz=(z0+z1)/2;
    const faces=[[[x,y+d,z0],[x+w,y+d,z0],[x+w,y+d,z1],[x,y+d,z1],0,1],[[x+w,y,z0],[x+w,y+d,z0],[x+w,y+d,z1],[x+w,y,z1],1,0],[[x,y,z0],[x+w,y,z0],[x+w,y,z1],[x,y,z1],0,-1],[[x,y,z0],[x,y+d,z0],[x,y+d,z1],[x,y,z1],-1,0]];
    faces.forEach((fc,i)=>{if(dir(fc[4],fc[5])<=0)return;out.push([fc.slice(0,4),`fill="${fills[i]}" stroke="${stroke}" stroke-width="0.8" ${ns}${extra||''}`]);});
    out.push([[[x,y,z1],[x+w,y,z1],[x+w,y+d,z1],[x,y+d,z1]],`fill="${fills[4]}" stroke="${stroke}" stroke-width="0.8" ${ns}${extra||''}`]);return out;};
  // drawer: floor, three walls behind, clearance frame
  const H=dr&&dr.height?dr.height:null;
  if(dr){add([[0,0,0],[dr.width,0,0],[dr.width,dr.depth,0],[0,dr.depth,0]],`fill="#f7f2ea" stroke="#5b4e3e" stroke-width="1.2" ${ns}`,1e6,-2);
    // floor grid every 50 mm so empty floor reads as floor
    for(let x=50;x<dr.width;x+=50)add([[x,0,0],[x,dr.depth,0],[x,dr.depth,0]],`fill="none" stroke="#e6ddcf" stroke-width="0.8" ${ns}`,1e6-0.5,-2);
    for(let y=50;y<dr.depth;y+=50)add([[0,y,0],[dr.width,y,0],[dr.width,y,0]],`fill="none" stroke="#e6ddcf" stroke-width="0.8" ${ns}`,1e6-0.5,-2);
    // only the two walls behind are drawn (low and see-through); the near walls are cut away
    const wh=Math.min(H||40,40);
    [[[0,0],[dr.width,0],0,1],[[dr.width,0],[dr.width,dr.depth],-1,0],[[0,dr.depth],[dr.width,dr.depth],0,-1],[[0,0],[0,dr.depth],1,0]].forEach(([a,b,nx,ny])=>{
      if(dir(nx,ny)<=0)return;add([[a[0],a[1],0],[b[0],b[1],0],[b[0],b[1],wh],[a[0],a[1],wh]],`fill="#e9e1d4" fill-opacity=".55" stroke="#8a7862" stroke-width="0.8" ${ns}`,1e6-1,-1);});
    // usable height: the lid's far corner and its two edges sit behind the boxes, the rest in front
    if(H){const C=[[0,0],[dr.width,0],[dr.width,dr.depth],[0,dr.depth]];let far=0,fd=-1e9;C.forEach((c,k)=>{const dd=P(c[0],c[1],0)[2];if(dd>fd){fd=dd;far=k;}});
      add(C.map(c=>[c[0],c[1],H]),`fill="#2b241d" fill-opacity=".03" stroke="none"`,1e6-2,-1);
      const dash=`fill="none" stroke="${INK}" stroke-width="1" stroke-dasharray="6 4" ${ns}`,dot=`fill="none" stroke="${INK}" stroke-width="0.8" stroke-dasharray="2 3" ${ns}`;
      for(let k=0;k<4;k++){const a=C[k],b=C[(k+1)%4];const behind=k===far||(k+1)%4===far;add([[a[0],a[1],H],[b[0],b[1],H],[b[0],b[1],H]],dash,behind?1e6-3:-1e6,behind?-1:4);}
      C.forEach((c,k)=>{const behind=k===far;add([[c[0],c[1],0],[c[0],c[1],H],[c[0],c[1],H]],dot,behind?1e6-3:-1e6,behind?-1:4);});}}
  else{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;Lx.cells.forEach(c=>{x0=Math.min(x0,c.x);y0=Math.min(y0,c.y);x1=Math.max(x1,c.x+c.w);y1=Math.max(y1,c.y+c.d);});
    if(Lx.cells.length)add([[x0-20,y0-20,0],[x1+20,y0-20,0],[x1+20,y1+20,0],[x0-20,y1+20,0]],`fill="#f7f2ea" stroke="#ddd3c5" stroke-width="1" ${ns}`,1e6,-2);}
  if(dr&&o.frontLabel&&dir(0,1)>0){const q=P(dr.width/2,dr.depth+14,0);polys.push({d:-2e6,layer:5,svg:`<text class="flbl" x="${f2(q[0])}" y="${f2(q[1])}" font-size="@FS@" text-anchor="middle" fill="#5b4e3e" letter-spacing=".08em" font-family="JetBrains Mono, monospace">${o.frontLabel}</text>`});}
  // boxes, sorted back to front by their centre's camera depth
  // paint order: a topological sort of "behind" for axis-aligned boxes on one floor (centre depth fails for boxes of different sizes)
  const a=V.az*Math.PI/180,cx=-Math.sin(a),cy=Math.cos(a);// toward the camera
  const topo=arr=>{arr.forEach(b=>b.dz=P(b.x+b.w/2,b.y+b.d/2,0)[2]);const bs=arr;const n=bs.length,after=bs.map(()=>[]),indeg=bs.map(()=>0);
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const A=bs[i],B=bs[j];let v=0;// v>0: A is behind B
    const sx=A.x+A.w<=B.x+0.01?1:B.x+B.w<=A.x+0.01?-1:0,sy=A.y+A.d<=B.y+0.01?1:B.y+B.d<=A.y+0.01?-1:0;
    const vx=sx*Math.sign(cx),vy=sy*Math.sign(cy);// +1: the one with larger coordinate is nearer → A behind
    if(sx&&sy){v=vx===vy?vx:0;}else v=sx?vx:sy?vy:0;
    if(v>0){after[i].push(j);indeg[j]++;}else if(v<0){after[j].push(i);indeg[i]++;}}
  const order=[];const ready=bs.map((b,i)=>i).filter(i=>!indeg[i]);
  while(order.length<n){if(!ready.length){const rest=bs.map((b,i)=>i).filter(i=>!order.includes(i)&&indeg[i]>=0).sort((p,q)=>bs[q].dz-bs[p].dz);ready.push(rest[0]);indeg[rest[0]]=0;}
    ready.sort((p,q)=>bs[q].dz-bs[p].dz);const i=ready.shift();if(order.includes(i))continue;order.push(i);indeg[i]=-1;after[i].forEach(j=>{if(indeg[j]>0&&--indeg[j]===0)ready.push(j);});}
    return order;};
  const bs=o.boxes||boxesOf(Lx);const order=topo(bs);const cards=[];
  let clipDefs='';
  order.forEach((bi,rank)=>{const b=bs[bi];const T=1.26,FL=(b.z||0)+1.2,g=[];const zb=b.z||0,top=zb+b.h,x0=b.x,y0=b.y,x1=b.x+b.w,y1=b.y+b.d,ix0=x0+T,iy0=y0+T,ix1=x1-T,iy1=y1-T;
    prism(x0,y0,b.w,b.d,zb,top,WALL.concat(['none']),WS,b.ghost?' fill-opacity=".55" stroke-dasharray="3 2"':'').filter(p=>!p[1].startsWith('fill="none"')).forEach(p=>g.push(p));
    if(b.sides){const E=PBE;const G=E.G,PP=E.P;
      // real profiles (mm): t along the face, n out of the wall. Rail = stem + head; slot = two jaws + two lips.
      const RAIL=[[-0.63,0.63,-0.63,1.76],[-4,4,1.76,PP]],SLOT=[[-5.51,-4.25,-0.63,PP],[4.25,5.51,-0.63,PP],[-4.25,-0.88,1.76,PP],[0.88,4.25,1.76,PP]];
      const rect=(sd,pos,t0,t1,n0,n1)=>sd==='N'?[pos+t0,y1+n0,t1-t0,n1-n0]:sd==='S'?[pos-t1,y0-n1,t1-t0,n1-n0]:sd==='E'?[x1+n0,pos-t1,n1-n0,t1-t0]:[x0-n1,pos+t0,n1-n0,t1-t0];
      const parts=[];
      b.sides.forEach(sd=>{const nn={N:[0,1],S:[0,-1],E:[1,0],W:[-1,0]}[sd];if(dir(nn[0],nn[1])<=0)return;const ns2=sd==='N'||sd==='S';const L=ns2?b.w:b.d,n=ns2?1:E.units(b.d),seg=(L-(n-1)*G)/n;
        const at=v=>sd==='N'?x0+v:sd==='E'?y1-v:sd==='S'?x1-v:y0+v;
        for(let k=0;k<n;k++){const s0=k*(seg+G);const rp=at(s0+seg/4),sp=at(s0+3*seg/4);
          RAIL.forEach(r=>parts.push({r:rect(sd,rp,...r),c:['#5DCAA5','#4FB592','#45A383','#58C29E','#7FD9BA'],s:'#0F6E56'}));
          SLOT.forEach(r=>parts.push({r:rect(sd,sp,...r),c:['#F0997B','#DE8869','#CC7A5D','#E89273','#F6B59C'],s:'#993C1D'}));
          // click tab: a V-shaped cut through the wall between rail and slot, seen on the outer face
          const k2=seg/52.52,V=[[32,2.2],[20,14.6],[20,18.2],[32,30.6]].map(([tv,zv])=>{const p=at(s0+tv*k2),o=0.08;return sd==='N'?[p,y1+o,zb+zv]:sd==='S'?[p,y0-o,zb+zv]:sd==='E'?[x1+o,p,zb+zv]:[x0-o,p,zb+zv];});
          parts.push({tab:V});}});
      parts.filter(p=>p.tab).forEach(p=>{const q=p.tab.map(v=>P(...v));g.push({raw:`<path d="M${q.map(z=>f2(z[0])+' '+f2(z[1])).join('L')}" fill="none" stroke="#2b241d" stroke-width="1.4" stroke-linejoin="miter" ${ns}/>`});});
      parts.filter(p=>p.r).map(p=>Object.assign(p,{dz:P(p.r[0]+p.r[2]/2,p.r[1]+p.r[3]/2,0)[2]})).sort((p,q)=>q.dz-p.dz)
        .forEach(p=>prism(p.r[0],p.r[1],p.r[2],p.r[3],zb,top,p.c,p.s).forEach(f=>g.push(f)));}
    // open top: rim ring, then the cavity seen through the opening (clipped to it)
    const ring=[[x0,y0,top],[x1,y0,top],[x1,y1,top],[x0,y1,top]],hole=[[ix0,iy0,top],[ix0,iy1,top],[ix1,iy1,top],[ix1,iy0,top]];
    const pq=pts=>pts.map(p=>P(...p)).map(q=>f2(q[0])+' '+f2(q[1])).join('L');
    const cid=SID+'cp'+rank;clipDefs+=`<clipPath id="${cid}"><path d="M${pq(hole)}Z"/></clipPath>`;
    let cav=`<path d="M${pq([[ix0,iy0,FL],[ix1,iy0,FL],[ix1,iy1,FL],[ix0,iy1,FL]])}Z" fill="${b.f.color}" stroke="none"/>`;
    [[[ix0,iy1],[ix1,iy1],0,-1],[[ix1,iy0],[ix1,iy1],-1,0],[[ix0,iy0],[ix1,iy0],0,1],[[ix0,iy0],[ix0,iy1],1,0]].forEach(([p0,p1,nx,ny],k)=>{if(dir(nx,ny)<=0)return;// inner face visible when its inward normal faces the camera
      cav+=`<path d="M${pq([[p0[0],p0[1],FL],[p1[0],p1[1],FL],[p1[0],p1[1],top],[p0[0],p0[1],top]])}Z" fill="${b.f.color}" stroke="${WS}" stroke-width="0.5" ${ns}/><path d="M${pq([[p0[0],p0[1],FL],[p1[0],p1[1],FL],[p1[0],p1[1],top],[p0[0],p0[1],top]])}Z" fill="#2b241d" fill-opacity="${[0.06,0.16,0.10,0.2][k]}"/>`;});
    const seps=[];for(let k=1;k<=b.sep;k++){const yy=iy0+(iy1-iy0)*k/(b.sep+1);seps.push(yy);}
    seps.sort((p,q)=>(cy>0?p-q:q-p)).forEach(yy=>{cav+=`<path d="M${pq([[ix0,yy,FL],[ix1,yy,FL],[ix1,yy,top-0.5],[ix0,yy,top-0.5]])}Z" fill="#B4B2A9" stroke="${WS}" stroke-width="0.6" ${ns}/>`;});
    g.push({raw:`<g clip-path="url(#${cid})">${cav}</g>`});
    g.push([ring,`fill="#D9D7D0" stroke="${WS}" stroke-width="0.8" ${ns}`,hole]);
    if(b.stand&&o.contents){const nn=b.sep+1,id=b.d-2*T,cd=(id-b.sep*0.84)/nn;
      for(let k=0;k<nn;k++)cards.push({x:b.x+T+2.5,y:b.y+T+k*(cd+0.84)+cd*0.18,w:b.w-2*T-5,d:cd*0.64,z0:top,z1:b.stand});}
    g.forEach((it,k)=>{const dd=1e5-rank-k*1e-6;
      if(it.raw){polys.push({d:dd,layer:1,svg:it.raw});return;}
      const [pts,attrs,hole2]=it;if(hole2){const q=pts.map(p=>P(...p)),h=hole2.map(p=>P(...p));polys.push({d:dd,layer:1,svg:`<path fill-rule="evenodd" d="M${q.map(p=>f2(p[0])+' '+f2(p[1])).join('L')}ZM${h.map(p=>f2(p[0])+' '+f2(p[1])).join('L')}Z" ${attrs}/>`});}
      else add(pts,attrs,dd,1);});});
  (o.guides||[]).forEach(gd=>add(gd.pts,gd.attrs,1e5+1,1));
  topo(cards).forEach((ci,rank)=>{const c=cards[ci];const over=H&&c.z1>H;const z1=over?H:c.z1;const g=[];
    prism(c.x,c.y,c.w,c.d,c.z0,z1,[PAPER,'#f3ecdf','#efe6d6','#f6f0e5',PAPER],'#8a7862','').forEach(p=>g.push(p));
    if(over)prism(c.x,c.y,c.w,c.d,H,c.z1,['url(#over3)','url(#over3)','url(#over3)','url(#over3)','url(#over3)'],INK,' stroke-dasharray="3 2"').forEach(p=>g.push(p));
    g.forEach(([pts,attrs],k)=>add(pts,attrs,5e4-rank-k*1e-6,1));});
  polys.sort((a,b)=>a.layer-b.layer||b.d-a.d);
  const pad=24;const vb=[minx-pad,miny-pad,maxx-minx+2*pad,maxy-miny+2*pad];const k=Math.max(vb[2]/(o.pxw||800),vb[3]/o.height)/V.zoom;
  return`<svg id="v3dsvg" class="v3d" xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map(f2).join(' ')}" width="100%" height="${Math.round(o.height)}" preserveAspectRatio="xMidYMid meet"><defs><pattern id="over3" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fff"/><line x1="0" y1="0" x2="0" y2="6" stroke="${INK}" stroke-width="1.4"/></pattern>${clipDefs}</defs><g transform="scale(1)">${polys.map(p=>p.svg).join('').replace('@FS@',f2(11*k))}</g></svg>`;}

/* Elevation: front (x across, looking from the front) or side (y across, looking from the east). */
function elevation(Lx,dr,o){const T=o.t,F=o.F;const side=V.elev==='side';const H=dr&&dr.height?dr.height:null;
  const bs=boxesOf(Lx);if(!bs.length)return'';const span=side?(dr?dr.depth:Math.max(...bs.map(b=>b.y+b.d))):(dr?dr.width:Math.max(...bs.map(b=>b.x+b.w)));
  const s0=side?(dr?0:Math.min(...bs.map(b=>b.y))):(dr?0:Math.min(...bs.map(b=>b.x)));
  const top=Math.max(H||0,...bs.map(b=>Math.max(b.h,b.stand||0)))+12;const W=span-s0;let ml=56;const mr=150,mt=14,mb=26;
  const s=Math.min((o.width-ml-mr)/W,(o.height-mt-mb)/top);ml=Math.max(56,(o.width-W*s-mr+56)/2);const X0=v=>ml+(v-s0)*s,X=side?X0:(v=>ml+(s0+W-v)*s),Z=z=>mt+(top-z)*s;let g='';const XL=ml,XR=ml+W*s;
  // floor + drawer walls
  g+=`<line x1="${f2(XL-8)}" x2="${f2(XR+8)}" y1="${f2(Z(0))}" y2="${f2(Z(0))}" stroke="#5b4e3e" stroke-width="1.5"/>`;
  if(dr){g+=`<line x1="${f2(X(0))}" x2="${f2(X(0))}" y1="${f2(Z(0))}" y2="${f2(Z(Math.min(H||60,60)))}" stroke="#5b4e3e" stroke-width="1.5"/><line x1="${f2(X(span))}" x2="${f2(X(span))}" y1="${f2(Z(0))}" y2="${f2(Z(Math.min(H||60,60)))}" stroke="#5b4e3e" stroke-width="1.5"/>`;}
  // boxes: farthest first so the nearest outline sits on top (front view: nearest = largest y; side view from east: nearest = largest x)
  const order=bs.slice().sort((a,b)=>side?a.x-b.x:a.y-b.y);
  order.forEach(b=>{const a0=side?b.y:b.x,len=side?b.d:b.w;
    const L0=side?X(a0):X(a0+len);g+=`<rect x="${f2(L0)}" y="${f2(Z(b.h))}" width="${f2(len*s)}" height="${f2(b.h*s)}" fill="#B4B2A9" stroke="${WS}" stroke-width="1"/>`;
    g+=`<rect x="${f2(L0+1.26*s)}" y="${f2(Z(b.h)-0.6)}" width="${f2((len-2.52)*s)}" height="2" fill="${b.f.color}"/>`;
    if(b.stand){const over=H&&b.stand>H;const z1=over?H:b.stand;const inset=side?(len*0.18):3.8;
      const Li=side?X(a0+inset):X(a0+len-inset);g+=`<rect x="${f2(Li)}" y="${f2(Z(z1))}" width="${f2((len-2*inset)*s)}" height="${f2((z1-b.h)*s)}" fill="${PAPER}" stroke="#8a7862" stroke-width="1"/>`;
      if(over)g+=`<rect x="${f2(Li)}" y="${f2(Z(b.stand))}" width="${f2((len-2*inset)*s)}" height="${f2((b.stand-H)*s)}" fill="url(#over2)" stroke="${INK}" stroke-width="1" stroke-dasharray="3 2"/>`;}});
  // heights on the right: box top, contents top, usable height
  const tags=[];const hb=Math.max(...bs.map(b=>b.h)),hs=Math.max(0,...bs.map(b=>b.stand||0));tags.push([hb,T.v3Box,'#5b4e3e','']);if(hs)tags.push([hs,T.v3Contents,'#5b4e3e','']);
  if(H){g+=`<line x1="${f2(XL-8)}" x2="${f2(XR+8)}" y1="${f2(Z(H))}" y2="${f2(Z(H))}" stroke="${INK}" stroke-width="1.5" stroke-dasharray="6 4"/>`;tags.push([H,T.v3Clear,INK,'500']);}
  tags.sort((a,b)=>b[0]-a[0]);let lastY=-1e9;tags.forEach(([z,label,col,wt])=>{let y=Z(z)+4;if(y-lastY<14)y=lastY+14;lastY=y;
    g+=`<line x1="${f2(XR+10)}" x2="${f2(XR+16)}" y1="${f2(Z(z))}" y2="${f2(Z(z))}" stroke="${col}" stroke-width="1"/><text x="${f2(XR+20)}" y="${f2(y)}" font-size="10.5" fill="${col}" ${wt?`font-weight="${wt}"`:''}>${F.mm(z,1)} · ${label}</text>`;});
  g+=`<text x="${f2(XL)}" y="${f2(Z(0)+18)}" font-size="10" fill="#8a7862" letter-spacing=".06em">${side?T.v3SideCap:T.v3FrontCap}</text>`;
  return`<svg class="elev" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.width} ${o.height}" width="100%" height="${o.height}" font-family="JetBrains Mono, monospace"><defs><pattern id="over2" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fff"/><line x1="0" y1="0" x2="0" y2="6" stroke="${INK}" stroke-width="1.4"/></pattern></defs>${g}</svg>`;}

function verdict(Lx,dr,T,F){if(!Lx.cells.length)return'';const H=dr&&dr.height?dr.height:null;const hb=Math.max(...Lx.cells.map(c=>c.h));const tall=Lx.cells.filter(c=>c.f.stand).sort((a,b)=>b.f.stand-a.f.stand)[0];
  if(!H)return`<span class="st">${T.v3NoH}</span>`;
  if(hb>H)return`<span class="st bad">${T.v3BoxOver(F.mm(hb-H,1))}</span>`;
  if(tall&&tall.f.stand>H)return`<span class="st warn">${T.v3Over(F.mm(tall.f.stand-H,1))}</span>`;
  return`<span class="st ok">${T.v3Ok(F.mm(H-Math.max(hb,tall?tall.f.stand:0),1))}</span>`;}

function view(Lx,dr,o){const T=o.t;const vh=Math.max(180,o.h-40-34-150-50-24-12);
  const ctr=`<div class="v3bar"><div class="seg sm"><button data-act="v3elev" data-v="front" class="${V.elev==='front'?'on':''}">${T.v3Front}</button><button data-act="v3elev" data-v="side" class="${V.elev==='side'?'on':''}">${T.v3Side}</button></div><label class="chk v3chk"><input type="checkbox" data-k="v3contents" ${V.contents!==false?'checked':''}>${T.v3ShowContents}</label><span class="sp"></span>${verdict(Lx,dr,T,o.F)}</div>`;
  if(!Lx.cells.length)return`<div class="paper v3p"><p class="muted p">${T.v3Empty}</p></div>`;
  return`<div class="paper v3p" data-screen-label="3D"><div id="v3d" class="v3wrap" title="${o.F.esc(T.v3Hint)}">${scene(Lx,dr,{height:vh,pxw:o.w-48,contents:V.contents!==false,frontLabel:T.v3FrontLbl})}<div class="v3ctl">${["front","iso","top"].map(k=>`<button class="sm${PRE[k][0]===V.az&&PRE[k][1]===V.el?" on":""}" data-act="v3view" data-v="${k}" aria-pressed="${PRE[k][0]===V.az&&PRE[k][1]===V.el}">${T[{front:"v3ViewFront",iso:"v3ViewIso",top:"v3ViewTop"}[k]]}</button>`).join("")}</div><span class="v3hint">${T.v3Hint}</span></div>${ctr}<div class="elevwrap">${elevation(Lx,dr,{t:T,F:o.F,width:Math.max(420,o.w-48-4),height:150})}</div></div>`;}

function redraw(Lx,dr,o){const el=document.getElementById('v3d');if(!el)return;const svg=el.querySelector('svg');if(!svg)return;const h=svg.getAttribute('height');
  const tmp=document.createElement('div');tmp.innerHTML=scene(Lx,dr,{height:+h,pxw:el.clientWidth,contents:V.contents!==false,frontLabel:o.t.v3FrontLbl});svg.replaceWith(tmp.firstChild);applyZoom();}
function applyZoom(){const svg=document.getElementById('v3dsvg');if(!svg)return;const vb=svg.getAttribute('viewBox').split(' ').map(Number);if(V.zoom!==1){const cx=vb[0]+vb[2]/2,cy=vb[1]+vb[3]/2,w=vb[2]/V.zoom,h=vb[3]/V.zoom;svg.setAttribute('viewBox',[cx-w/2,cy-h/2,w,h].map(f2).join(' '));}}
function mini(boxes,o){const sv=[V.az,V.el,V.zoom];V.az=o.az;V.el=o.el;V.zoom=1;let out;try{out=scene({cells:[]},null,{height:o.height,pxw:o.pxw||460,contents:false,boxes:boxes.map(b=>Object.assign({stand:null,sep:b.f.separators||0,z:0},b)),guides:o.guides});}finally{[V.az,V.el,V.zoom]=sv;}return out.replace('id="v3dsvg"','');}
window.PB3D={mini,V,view,redraw,applyZoom,PRE};
})();
