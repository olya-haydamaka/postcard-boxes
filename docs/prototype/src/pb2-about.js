/* «Про систему / About»: the story first, then a box, the join and the lock, numbers last. */
(function(){
const S={
uk:{btn:'Про систему',title:'Про систему коробок',
lead:'Художники зберігають листівки, конверти й картки в шухлядах, коробках з-під взуття, на полицях. Ця система дає їм простий порядок: набір однакових коробок, що стоять рівними рядами й тримаються одна одної.',
whyH:'Навіщо вона',why:['Спланувати набір можна за кілька хвилин: розмір шухляди або вільне місце — і коробки самі стають на свої місця.','Кожну коробку друкує звичайний 3D-принтер, без підтримок і без складання з деталей.','Стінки — у три лінії пластику, без заповнення: коробка важить стільки, скільки потрібно, щоб стояти й тримати листівки, і не більше.','Набір росте разом із колекцією: додайте ще коробку збоку чи попереду — вона замкнеться з сусідами.'],
boxH:'Коробка',boxP:'Одна коробка — тонкі стінки, дно й перегородка всередині. На стінках — замки: зелена Т-рейка з одного боку, коралевий Т-паз з другого. Інструмент сам вирішує, на яких стінках вони потрібні.',
joinH:'Як вони з’єднуються',joinP:'Коробку опускають згори на сусідню: її рейка входить у паз сусідки. В останні 2–3 мм пружний язичок у стінці клацає, і коробки стоять як одна.',
cap1:'Коробку опускають прямо вниз уздовж рейки.',cap2:'Клац — і вони з’єднані.',lockH:'Замок зблизька',lockP:'Т-рейка сидить у Т-пазу з маленьким зазором, щоб друковані деталі входили без зусилля. Язичок тримає коробки разом, коли набір переносять порожнім.',
numH:'Числа',numP:'Для тих, хто друкує або змінює систему. Значення округлено.',
holdH:'Утримання одного замка',holdV:'17,6–25,6 Н',holdNote:'Оцінка. Замок не розрахований на те, щоб переносити з’єднані коробки, коли вони повні: піднімайте набір знизу.',limitsH:'Межі'},
en:{btn:'Learn more',title:'About the box system',
lead:'Artists keep postcards, envelopes and cards in drawers, shoe boxes and on shelves. This system gives them a simple order: a set of matching boxes that stand in straight rows and hold on to each other.',
whyH:'Why it exists',why:['Planning a set takes minutes: give the drawer size or free space, and the boxes fall into place.','Every box prints on an ordinary 3D printer, with no supports and nothing to assemble.','Walls are three lines of plastic with no infill: a box weighs what it needs to stand and hold postcards, and no more.','The set grows with the collection: add a box at the side or the front and it locks to its neighbours.'],
boxH:'A box',boxP:'One box: thin walls, a floor and a separator inside. The walls carry the locks: a green T-rail on one side, a coral T-slot on the other. The tool decides which walls need them.',
joinH:'How they join',joinP:'Lower a box from above onto its neighbour: its rail slides into the neighbour’s slot. In the last 2–3 mm a springy tab in the wall clicks, and the boxes stand as one.',
cap1:'Lower the box straight down along the rail.',cap2:'Click: they are joined.',lockH:'The lock up close',lockP:'The T-rail sits in the T-slot with a small clearance, so printed parts go together without force. The tab keeps boxes together when an empty set is carried.',
numH:'Numbers',numP:'For those who print or change the system. Values are rounded.',
holdH:'Hold per lock',holdV:'17.6–25.6 N',holdNote:'Estimate. The lock is not made to carry joined boxes when they are full: lift the set from below.',limitsH:'Limits'}};
const FIG={};
function figSVG(k){const g=FIG[k];let s=PB3D.mini(g.boxes,{az:g.az,el:g.el,height:g.height,guides:g.guides});if(g.zoom&&g.zoom!==1)s=s.replace(/viewBox="([^"]+)"/,(m,v)=>{const b=v.split(' ').map(Number);const cx=b[0]+b[2]/2,cy=b[1]+b[3]/2,w=b[2]/g.zoom,h=b[3]/g.zoom;return`viewBox="${[cx-w/2,cy-h/2,w,h].map(n=>+n.toFixed(2)).join(' ')}"`;});return s;}
function fig(k,spec,hint){if(!FIG[k])FIG[k]=Object.assign({zoom:1,az0:spec.az,el0:spec.el},spec);else Object.assign(FIG[k],{boxes:spec.boxes,guides:spec.guides,height:spec.height});return`<div class="v3fig" data-v3fig="${k}" title="${hint}">${figSVG(k)}<button class="sm v3reset" data-act="v3figreset" data-v="${k}">↺</button></div>`;}
function redrawFig(k){const el=document.querySelector(`[data-v3fig="${k}"]`);if(!el)return;const svg=el.querySelector('svg');const t=document.createElement('div');t.innerHTML=figSVG(k);svg.replaceWith(t.firstChild);}
function html(lang,T,F){const A=S[lang];const E=PBE;const pc=E.PRESETS.find(f=>f.id==='postcard_a6');const fm={n:(v,d)=>d===1?F.n1(v):F.n(v,d)};
  const [w,d,h]=pc.outer;
  const hint=T.v3Hint;const one=fig('one',{boxes:[{x:0,y:0,w,d,h,f:pc,sides:['N','E','S','W']}],az:-35,el:30,height:250},hint);
  const x2=w+E.G,lift=h*1.05,gd='fill="none" stroke="#2b241d" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"';
  // camera from the west: box 2's west wall (its rail and slot) shows above box 1, and dashed lines drop to where it lands
  const guides=[[x2,0],[x2+w,0],[x2+w,d]].map(([x,y])=>({pts:[[x,y,lift],[x,y,0],[x,y,0]],attrs:gd})).concat([{pts:[[x2+w,0,0],[x2+w,d,0],[x2+w,d,0]],attrs:gd},{pts:[[x2,0,0],[x2+w,0,0],[x2+w,0,0]],attrs:gd}]);
  const two=fig('two',{boxes:[{x:0,y:0,w,d,h,f:pc,sides:['N','E']},{x:x2,y:0,w,d,h,f:pc,sides:['N','W'],z:lift}],az:40,el:22,height:320,guides},hint);
  const done=fig('done',{boxes:[{x:0,y:0,w,d,h,f:pc,sides:['N','E']},{x:x2,y:0,w,d,h,f:pc,sides:['N','W']}],az:-35,el:30,height:200},hint);
  return`<div class="about">
  <p class="alead">${A.lead}</p>
  <h3>${A.whyH}</h3><ul class="awhy">${A.why.map(x=>`<li>${x}</li>`).join('')}</ul>
  <h3>${A.boxH}</h3><div class="afig">${one}</div><p class="muted p v3fighint">${hint}</p><p>${A.boxP}</p>
  <h3>${A.joinH}</h3><div class="afig2"><figure class="fig">${two}<figcaption class="muted">${A.cap1}</figcaption></figure><figure class="fig">${done}<figcaption class="muted">${A.cap2}</figcaption></figure></div><p>${A.joinP}</p>
  <h3>${A.lockH}</h3><figure class="fig">${PBD.lockSection(T,fm)}<figcaption class="muted">${T.rLockCap}</figcaption></figure><figure class="fig">${PBD.clickTab(T,fm)}<figcaption class="muted">${T.rTabCap}</figcaption></figure><p>${A.lockP}</p>
  <h3>${A.numH}</h3><p class="muted p">${A.numP}</p><dl class="kv">${T.sym.map(r=>`<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}</dl>
  <h4>${A.holdH}</h4><p class="p0"><b class="ahold">${A.holdV}</b> · <span class="muted">${A.holdNote}</span></p>
  <h4>${A.limitsH}</h4><ul>${T.limits.map(x=>`<li>${x}</li>`).join('')}</ul></div>`;}
window.PB2_ABOUT={S,html,FIG,redrawFig};
})();
