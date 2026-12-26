/* Closette Fit 2: local anatomical garment warping. No remote pixels.
   A pose + silhouette defines independent torso, arm and leg bands.
   True captured views are prioritized. Unseen views use fabric patches,
   never a mirrored front logo. Results are approximate, not a 3D scan. */
(()=>{
"use strict";
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),mix=(a,b,t)=>a+(b-a)*t,
 add=(a,b)=>[a[0]+b[0],a[1]+b[1]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],mul=(a,n)=>a.map(v=>v*n),
 len=a=>Math.hypot(...a),unit=a=>mul(a,1/(len(a)||1)),perp=a=>[a[1],-a[0]],mid=(a,b)=>mul(add(a,b),.5),lerp=(a,b,t)=>add(a,mul(sub(b,a),t));
const make=(w,h)=>{const c=document.createElement("canvas");c.width=Math.max(2,Math.round(w));c.height=Math.max(2,Math.round(h));return c};
async function image(src,max=1000){const i=new Image();i.src=src;await i.decode();let s=Math.min(1,max/Math.max(i.width,i.height)),c=make(i.width*s,i.height*s),g=c.getContext("2d",{willReadFrequently:true});g.drawImage(i,0,0,c.width,c.height);return {c,w:c.width,h:c.height,d:g.getImageData(0,0,c.width,c.height).data}}
function crop(im,l,t,r,b){let c=make(r-l,b-t),g=c.getContext("2d",{willReadFrequently:true});g.drawImage(im.c,l,t,r-l,b-t,0,0,c.width,c.height);return {c,w:c.width,h:c.height,d:g.getImageData(0,0,c.width,c.height).data}}
function trim(im){let l=im.w,t=im.h,r=-1,b=-1;for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++)if(im.d[(y*im.w+x)*4+3]>100){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}return r>l&&b>t?crop(im,l,t,r+1,b+1):im}
function rowRange(im,y,start=0,end=im.w){y=clamp(Math.round(y),0,im.h-1);let l=im.w,r=-1;for(let x=Math.max(0,Math.floor(start));x<Math.min(im.w,Math.ceil(end));x++)if(im.d[(y*im.w+x)*4+3]>115){l=Math.min(l,x);r=Math.max(r,x)}return r>l?[l,r]:null}
function median(a){a.sort((x,y)=>x-y);return a[a.length>>1]||0}
const picture=v=>v?.fit3d?.preview||(v?.cutout&&v.useCutout?v.cutout:v?.photo);
const loaded=new Map(),analysisCache=new Map(),patchCache=new Map(),drawCache=new WeakMap();
function cached(map,key,fn,max){if(map.has(key))return map.get(key);let result=Promise.resolve().then(fn).catch(e=>{map.delete(key);throw e});map.set(key,result);if(map.size>max)map.delete(map.keys().next().value);return result}
function load(src){return cached(loaded,src,()=>image(src).then(trim),12)}
async function analyze(source){
 return cached(analysisCache,source,async()=>{
  const im=await image(source,780);
  let pose=await ClosetteGarmentFit.bodyLandmarks(source),mask=null,skin=null;
  try{const b=await ClosetteGarmentAI.personMask(im.c);mask=b?.mask;skin=b?.skin}catch(e){console.warn("Closette contour fallback",e)}
  if(!pose?.points)return {w:im.w,h:im.h,pose:null,mask,skin};
  return {w:im.w,h:im.h,pose:pose.points.map(v=>[v[0]*im.w,v[1]*im.h,v[2]]),mask,skin};
 },5)
}
// A fabric sample selected from an opaque, low-contrast region close to the
// dominant garment color, away from central prints. Tiled without logos.
function fabricPatch(src,color){
 return cached(patchCache,src,async()=>{
  const im=await load(src),s=clamp(Math.round(Math.min(im.w,im.h)*.105),8,42),c=make(s*2,s*2),g=c.getContext("2d");
  let rgb=[0,2,4].map(i=>parseInt((color||"#777777").slice(1+i,3+i),16)||0),best=null;
  for(let y=im.h*.18;y<im.h-s;y+=Math.max(3,Math.floor(s*.8)))for(let x=0;x<im.w-s;x+=Math.max(3,Math.floor(s*.8))){
   if(x>im.w*.32&&x<im.w*.68&&y<im.h*.55)continue;
   let sums=[0,0,0],v=0,n=0,all=0;
   for(let yy=Math.round(y);yy<y+s;yy+=3)for(let xx=Math.round(x);xx<x+s;xx+=3){all++;const k=(yy*im.w+xx)*4;if(im.d[k+3]<230)continue;for(let j=0;j<3;j++)sums[j]+=im.d[k+j];v+=(im.d[k]+im.d[k+1]+im.d[k+2])**2;n++}
   if(n<all*.98)continue;const avg=sums.map(a=>a/n),variance=Math.sqrt(Math.max(0,v/n-(avg[0]+avg[1]+avg[2])**2))/3,score=variance*.8+Math.hypot(...avg.map((a,j)=>a-rgb[j]))*.12;
   if(!best||score<best.score)best={x,y,score}
  }
  g.fillStyle=color||"#777777";g.fillRect(0,0,c.width,c.height);
  if(best)for(let y=0;y<2;y++)for(let x=0;x<2;x++){g.save();g.translate(x*s+(x?s:0),y*s+(y?s:0));g.scale(x?-1:1,y?-1:1);g.drawImage(im.c,best.x,best.y,s,s,0,0,s,s);g.restore()}
  return c
 },16)
}
async function fabricSurface(item,w=256,h=384){
 const src=picture(item),c=make(w,h),g=c.getContext("2d");g.fillStyle=item.color||"#777777";g.fillRect(0,0,w,h);
 if(src){const patch=await fabricPatch(src,item.color);g.fillStyle=g.createPattern(patch,"repeat");g.fillRect(0,0,w,h)}
 // Small light variation gives a side/back surface, not a duplicated print.
 let shade=g.createLinearGradient(0,0,w,0);shade.addColorStop(0,"#0002");shade.addColorStop(.48,"#ffffff08");shade.addColorStop(1,"#0002");g.fillStyle=shade;g.fillRect(0,0,w,h);return c
}
async function sourceFor(item,key){
 const rec=key==="front"?item:item.garmentViews?.[key],src=picture(rec);
 if(src)return {im:await load(src),real:true,rec};
 const c=await fabricSurface(item,220,340),g=c.getContext("2d");return {im:{c,w:c.width,h:c.height,d:g.getImageData(0,0,c.width,c.height).data},real:false,rec:item}
}
// Draw a source rectangle to a triangle; the slight overlap avoids cracks
// from antialiasing between neighboring mesh strips.
function triangle(g,src,a,b,c,A,B,C){
 const d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);if(Math.abs(d)<.00001)return;
 const x=(B[0]-A[0])*(c[1]-a[1])-(C[0]-A[0])*(b[1]-a[1]),y=(B[0]-A[0])*(c[0]-a[0])-(C[0]-A[0])*(b[0]-a[0]),
 u=(B[1]-A[1])*(c[1]-a[1])-(C[1]-A[1])*(b[1]-a[1]),v=(B[1]-A[1])*(c[0]-a[0])-(C[1]-A[1])*(b[0]-a[0]);
 const m=[x/d,u/d,-y/d,-v/d,0,0];m[4]=A[0]-m[0]*a[0]-m[2]*a[1];m[5]=A[1]-m[1]*a[0]-m[3]*a[1];
 g.save();g.beginPath();g.moveTo(...A);g.lineTo(...B);g.lineTo(...C);g.closePath();g.clip();g.transform(...m);g.drawImage(src,0,0);g.restore()
}
function band(g,im,rows,source){
 // rows contain actual left/right endpoints; the texture's original width
 // remains independent of the target silhouette.
 let n=rows.length-1;
 for(let j=0;j<n;j++){
  const a=source(j/n),b=source((j+1)/n),[A,B]=rows[j],[C,D]=rows[j+1];
  triangle(g,im.c,a[0],a[1],b[0],A,B,C);triangle(g,im.c,a[1],b[1],b[0],B,D,C)
 }
}
function solidBand(g,rows,color){
 g.fillStyle=color||"#777";g.beginPath();rows.forEach((r,j)=>j?g.lineTo(...r[0]):g.moveTo(...r[0]));for(let j=rows.length-1;j>=0;j--)g.lineTo(...rows[j][1]);g.closePath();g.fill()
}
function section(center,n,r){return [add(center,mul(n,-r)),add(center,mul(n,r))]}
function contourRadius(body,center,n,guess,low,high){
 if(!body.mask)return guess;
 const {w,h,mask}=body,at=p=>{let x=Math.round(p[0]),y=Math.round(p[1]);return x>=0&&x<w&&y>=0&&y<h&&mask[y*w+x]};
 let sides=[];
 for(let sign of [-1,1]){
  let back=0,miss=0,hit=0;
  for(let v=0;v<=high*1.25;v+=1.2){if(at(add(center,mul(n,v*sign)))){back=v;miss=0;hit++}else if(++miss>3&&hit)break}
  sides.push(back)
 }
 if(sides[0]+sides[1]<low*1.25)return guess;
 return clamp((sides[0]+sides[1])*.5,low,high)
}
function contourRow(body,center,n,guess,low,high,room){
 let radius=contourRadius(body,center,n,guess,low,high)+room;
 return section(center,n,radius)
}
function smooth(rows){
 return rows.map((r,j)=>{if(j===0||j===rows.length-1)return r;let a=rows.slice(Math.max(0,j-2),Math.min(rows.length,j+3));return [0,1].map(k=>[0,1].map(d=>a.reduce((s,x)=>s+x[k][d],0)/a.length))})
}
function rowStrip(im,l,r,t,b){return v=>{let yy=mix(t,b,v);return [[l,yy],[r,yy]]}}
function torsoSource(im,kind){
 const sample=[];for(let t=.43;t<.84;t+=.07){const rr=rowRange(im,t*im.h);if(rr)sample.push(rr[1]-rr[0])}
 const width=median(sample)||im.w*.70,center=im.w*.5;let l=clamp(center-width*.51,0,im.w-1),r=clamp(center+width*.51,l+1,im.w-1);
 if(kind==="tank"||kind==="bra"||kind==="dress"){l=0;r=im.w-1}
 return v=>{let y=clamp(v*(im.h-1),0,im.h-1),rr=rowRange(im,y,l,r);if(rr&&v>.14){const w=Math.max(1,rr[1]-rr[0]);return [[Math.max(l,rr[0]-w*.02),y],[Math.min(r,rr[1]+w*.02),y]]}return [[l,y],[r,y]]}
}
function armPath(a,b,c,full,t){if(!full)return lerp(a,b,t*.66);return t<.51?lerp(a,b,t/.51):lerp(b,c,(t-.51)/.49)}
function armSource(im,side,long){const x0=side<0?0:im.w*.75,x1=side<0?im.w*.25:im.w-1;return rowStrip(im,x0,x1,im.h*.11,long?im.h*.88:im.h*.36)}
function getTorso(body,key="front"){
 const original=body.pose;if(!original)return null;const p=original.map(q=>q.slice()),side=key==="left"||key==="right",visible=i=>p[i]?.[2]>.27;
 // Side views often hide the far shoulder, hip, knee and ankle. The near
 // chain is enough; estimated far points are used only to stabilize fitting.
 if(side)for(const [a,b] of [[11,12],[23,24],[25,26],[27,28]]){if(visible(a)&&!visible(b))p[b]=[p[a][0]+body.w*.012,p[a][1],.28];else if(visible(b)&&!visible(a))p[a]=[p[b][0]-body.w*.012,p[b][1],.28]}
 const ok=(...ids)=>ids.every(i=>p[i]?.[2]>.25),P=i=>p[i].slice(0,2);
 if(!ok(11,12,23,24))return null;
 const a=P(11),b=P(12),s=mid(a,b),hs=[P(23),P(24)],h=mid(...hs),d=unit(sub(h,s)),n=perp(d),L=len(sub(h,s));if(L<body.h*.08)return null;
 return {p,P,ok,a,b,s,hs,h,d,n,L,sw:len(sub(a,b)),hw:len(sub(...hs))}
}
function torsoRows(b,t,key,kind,item){
 const side=key==="left"||key==="right",baseW=side?Math.max(t.L*.34,t.sw*.5):Math.max(t.sw*.49,t.L*.36),hip=side?Math.max(t.L*.28,t.hw*.5):Math.max(t.hw*.59,t.L*.31);
 const loose=/oversize|baggy|locker|wide/i.test([item.name,item.type,item.size].join(" ")),ease=(kind==="jacket"?.10:loose?.09:.055)*t.L;
 const length=kind==="bra"?.62:kind==="dress"||kind==="jumpsuit"?2.18:clamp(item.fit3d?.bodyLength||1.06,kind==="jacket"?.85:.78,kind==="jacket"?1.65:1.28);
 let rows=[];
 for(let j=0;j<=42;j++){
  const v=j/42,y=mix(-.11,length,v),center=add(t.s,mul(t.d,t.L*y));let r=mix(baseW,hip,clamp(y,0,1));
  if(y<.09)r*=mix(.78,1,clamp((y+.11)/.20,0,1));
  if(kind==="dress"&&y>1)r*=1+(y-1)*.48;
  const max=side?r*1.59:r*1.22;
  rows.push(contourRow(b,center,t.n,r,r*.79,max,ease*(y<0?.45:1)));
 }
 return smooth(rows)
}
function pantSource(im,real){
 let crotch=.36;
 if(real){for(let j=18;j<68;j++){let y=Math.round(im.h*j/100),l=rowRange(im,y,0,im.w*.47),r=rowRange(im,y,im.w*.53,im.w);if(l&&r&&im.d[(y*im.w+Math.floor(im.w/2))*4+3]<85){crotch=j/100;break}}}
 return {crotch,waist:rowStrip(im,0,im.w-1,0,im.h*crotch),leg:side=>v=>{
  let y=clamp(mix(im.h*crotch,im.h-1,v),0,im.h-1),l=side<0?0:im.w*.5,r=side<0?im.w*.5:im.w-1,rr=rowRange(im,y,l,r);return [[rr?.[0]??l,y],[rr?.[1]??r,y]]
 }}
}
function coordinates(a,b,c,long,v){return long?(v<.51?lerp(a,b,v/.51):lerp(b,c,(v-.51)/.49)):lerp(a,b,v)}
function legRows(body,t,hip,knee,ankle,kind,key,item){
 let start=add(hip,mul(t.d,t.L*.02)),short=kind==="short",end=short?lerp(hip,knee,.70):ankle;
 const side=key==="left"||key==="right",thigh=Math.max(side?t.L*.21:t.hw*.34,t.L*.13),loose=/jogging|baggy|wide|cargo/i.test(item.category+" "+item.type+" "+item.name),ease=t.L*(loose?.067:.037),rows=[];
 for(let j=0;j<=40;j++){
  let v=j/40,p=coordinates(start,short?end:knee,end,!short,v),q=coordinates(start,short?end:knee,end,!short,Math.min(1,v+.018)),prev=coordinates(start,short?end:knee,end,!short,Math.max(0,v-.018)),n=perp(unit(sub(q,prev))),guess=thigh*mix(1,.48,v),r=contourRadius(body,p,n,guess,guess*.70,guess*1.40)+ease*mix(1,.58,v);
  rows.push(section(p,n,r))
 }
 return smooth(rows)
}
function bounds(c){let d=c.getContext("2d",{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data,l=c.width,r=0,t=c.height,b=0;for(let y=0;y<c.height;y+=2)for(let x=0;x<c.width;x+=2)if(d[(y*c.width+x)*4+3]>60){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}return r>l&&b>t?[l,t,r+1,b+1]:null}
async function drawPiece(body,item,key){
 const c=make(body.w,body.h),g=c.getContext("2d",{willReadFrequently:true}),kind=ClosetteGarmentFit.expectedKind(item),t=getTorso(body,key);
 if(!t)return null;
 const {im,real,rec}=await sourceFor(item,key),side=key==="left"||key==="right",color=item.color||"#777",source=picture(rec);
 const fill=async(rows,im,mapper,under=true)=>{if(under)solidBand(g,rows,color);band(g,im,rows,mapper)};
 let approx=!real;
 if(["tee","tank","long","jacket","bra","dress","jumpsuit"].includes(kind)){
  let rows=torsoRows(body,t,key,kind,item),short=kind==="tee",long=kind==="long"||kind==="jacket",a=im;
  if(real&&kind!=="jacket"&&kind!=="bra"&&kind!=="tank"&&kind!=="dress"){const backing=await fabricSurface(item,150,240),imB={c:backing,w:backing.width,h:backing.height};band(g,imB,rows.slice(7),rowStrip(imB,0,imB.w-1,0,imB.h-1))}
  if(real&&rec.fit3d?.format==="top"&&!side){a=await image(rec.fit3d.atlas,1000);const torso=crop(a,0,0,Math.round(a.w/2),a.h);await fill(rows,torso,rowStrip(torso,0,torso.w-1,0,torso.h-1),false);
  }else await fill(rows,im,real?torsoSource(im,kind):rowStrip(im,0,im.w-1,0,im.h-1),!real);
  // When the source neckline or side folds are transparent, fill gaps only
  // below the neckline; preserve a visible open jacket instead of filling it.
  if(short||long){
   let arms=[[11,13,15],[12,14,16]].filter(ids=>t.ok(ids[0],ids[1]));
   if(side&&arms.length>1)arms=[arms.sort((u,v)=>t.p[v[0]][2]+t.p[v[1]][2]-t.p[u[0]][2]-t.p[u[1]][2])[0]];
   for(const ids of arms){
    const shoulder=t.P(ids[0]),elbow=t.P(ids[1]),wrist=t.ok(ids[2])?t.P(ids[2]):lerp(shoulder,elbow,2),dir=unit(sub(elbow,shoulder)),sr=t.sw*.16||t.L*.14,guess=Math.max(sr,t.L*.105),which=shoulder[0]<t.s[0]?-1:1;
    let start=add(shoulder,mul(dir,-t.L*.075)),end=short?lerp(shoulder,elbow,.62):wrist,rs=[];
    for(let j=0;j<=22;j++){let v=j/22,p=short?lerp(start,end,v):armPath(start,elbow,end,true,v),q=short?lerp(start,end,Math.min(1,v+.025)):armPath(start,elbow,end,true,Math.min(1,v+.025)),prev=short?lerp(start,end,Math.max(0,v-.025)):armPath(start,elbow,end,true,Math.max(0,v-.025)),n=perp(unit(sub(q,prev))),r=guess*mix(1,.63,v);rs.push(contourRow(body,p,n,r,r*.65,r*1.45,t.L*.032))}
    let sleeve=im,mapper=real?armSource(im,which,long):rowStrip(im,0,im.w-1,0,im.h-1);
    if(real&&a!==im){let x=which<0?a.w*.5:a.w*.75;sleeve=crop(a,Math.round(x),0,Math.round(x+a.w*.25),a.h);mapper=rowStrip(sleeve,0,sleeve.w-1,0,sleeve.h-1)}
    // Sleeves are real surface geometry with a fabric backing. They follow
    // elbow/wrist and never place the torso logo onto the arm.
    await fill(smooth(rs),sleeve,mapper,true);
   }
  }
 }else if(["pants","short","skirt"].includes(kind)&&t.ok(25,26)){
  let hs=t.hs,ks=[t.P(25),t.P(26)],as=[t.ok(27)?t.P(27):lerp(hs[0],ks[0],2),t.ok(28)?t.P(28):lerp(hs[1],ks[1],2)],ps=pantSource(im,real);
  let waist=[],start=add(t.h,mul(t.d,-t.L*.22)),end=add(t.h,mul(t.d,t.L*(kind==="skirt"?1.02:.32))),guess=side?Math.max(t.L*.32,t.hw*.55):Math.max(t.hw*.65,t.L*.31);
  for(let j=0;j<=24;j++){let v=j/24,p=lerp(start,end,v),r=guess*(kind==="skirt"?mix(.87,1.30,v):mix(.88,1.06,v));waist.push(contourRow(body,p,t.n,r,r*.78,r*1.43,t.L*.055))}
  if(kind==="skirt")await fill(smooth(waist),im,rowStrip(im,0,im.w-1,0,im.h-1),true);
  else{
   let ids=[0,1];if(side&&len(sub(hs[0],hs[1]))<t.L*.20)ids=[t.p[23][2]+t.p[25][2]>=t.p[24][2]+t.p[26][2]?0:1];
   // Draw far leg first. Each leg follows its own hip/knee/ankle and width;
   // the source crotch does not get stretched into a single rectangle.
   ids.sort((a,b)=>hs[a][0]-hs[b][0]);
   for(const i of ids){const which=hs[i][0]<=t.h[0]?-1:1,rs=legRows(body,t,hs[i],ks[i],as[i],kind,key,item);await fill(rs,im,real&&!side?ps.leg(which):rowStrip(im,0,im.w-1,0,im.h-1),true)}
   await fill(smooth(waist),im,real&&!side?ps.waist:rowStrip(im,0,im.w-1,0,im.h*.38),true)
  }
 }else{
  // Accessories use pose anchors rather than a fixed screen rectangle.
  const category=item.category||"",p=t.P,ok=t.ok;let a,b,w;
  if(["shoes","sock"].includes(kind)&&ok(27,28)){
   const ids=side?[t.p[27][2]>=t.p[28][2]?27:28]:[27,28];
   for(let id of ids){let an=p(id),heel=ok(id+2)?p(id+2):an,toe=ok(id+4)?p(id+4):add(an,[t.L*.15,t.L*.025]),ww=side?Math.max(len(sub(toe,heel)),t.L*.21):t.L*.18,hh=t.L*(kind==="sock"?.24:.115),center=kind==="sock"?add(an,mul(t.d,-hh*.29)):mid(heel,toe);g.drawImage(im.c,center[0]-ww/2,center[1]-hh*.73,ww,hh)} 
  }else{
   if(/Mütze|Hut|Kappe/.test(category)&&ok(0,7,8)){let head=mid(p(7),p(8));a=add(head,mul(t.d,-t.L*.31));b=add(head,mul(t.d,-t.L*.045));w=Math.max(len(sub(p(7),p(8)))*1.3,t.L*.36)}
   else if(/Brille/.test(category)&&ok(2,5)){a=mid(p(2),p(5));b=add(a,mul(t.d,.07*t.L));w=t.L*.35}
   else if(/Gürtel/.test(category)){a=add(t.h,mul(t.d,-t.L*.22));b=add(a,mul(t.d,.10*t.L));w=Math.max(t.hw*1.3,t.L*.51)}
   else if(/Schal|Krawatte/.test(category)){a=add(t.s,mul(t.d,-t.L*.16));b=add(t.s,mul(t.d,t.L*.60));w=Math.max(t.sw*.72,t.L*.32)}
   else {a=add(t.h,mul(t.n,t.L*.43));b=add(a,mul(t.d,t.L*.46));w=t.L*.37}
   let q=mid(a,b),hh=len(sub(a,b));g.drawImage(im.c,q[0]-w/2,q[1]-hh/2,w,hh)
  }
 }
 return {canvas:c,bounds:bounds(c),approx}
}
async function render(source,key,items,adjustments={}){
 const b=await analyze(source),c=make(b.w,b.h),g=c.getContext("2d"),boxes={},missing=[];
 if(!b.pose||!getTorso(b,key))return {canvas:c,boxes,untracked:true,missing:items.map(i=>i.id),estimated:false};
 let estimated=false;
 for(const i of items){
  try{
   let map=drawCache.get(b);if(!map){map=new Map();drawCache.set(b,map)}
   const rec=key==="front"?i:i.garmentViews?.[key],cacheKey=[key,i.id,i.category,i.type,i.name,i.color,picture(rec)||picture(i),rec?.fit3d?.atlas||""].join("|");
   const r=await cached(map,cacheKey,()=>drawPiece(b,i,key),10);if(!r?.bounds){missing.push(i.id);continue}
   const [l,t,rr,bb]=r.bounds,w=rr-l,h=bb-t,a=adjustments[i.id]||{},sx=clamp(Number(a.w)||1,.65,1.55),sy=clamp(Number(a.h)||1,.65,1.55),dx=clamp(Number(a.x)||0,-.30,.30)*b.w,dy=clamp(Number(a.y)||0,-.30,.30)*b.h,cx=(l+rr)/2,cy=(t+bb)/2;
   g.save();g.translate(cx+dx,cy+dy);g.scale(sx,sy);g.translate(-cx,-cy);g.drawImage(r.canvas,0,0);g.restore();
   boxes[i.id]=[(cx+dx-w*sx/2)/b.w,(cy+dy-h*sy/2)/b.h,w*sx/b.w,h*sy/b.h];estimated||=r.approx
  }catch(e){console.warn("Closette photo fit",e);missing.push(i.id)}
 }
 if(b.skin&&b.pose){
  const ctx=g,alpha=ctx.getImageData(0,0,c.width,c.height),p=b.pose,t=getTorso(b,key),rad=t.L*.115;
  for(const [wrist,index,pinky] of [[15,19,17],[16,20,18]]){
   if(p[wrist]?.[2]<.50||p[index]?.[2]<.4)continue;const a=p[wrist],z=p[index],cx=(a[0]+z[0])/2,cy=(a[1]+z[1])/2,r=Math.max(rad,len(sub(a.slice(0,2),z.slice(0,2)))*.70);
   for(let y=Math.max(0,Math.floor(cy-r));y<Math.min(b.h,Math.ceil(cy+r));y++)for(let x=Math.max(0,Math.floor(cx-r));x<Math.min(b.w,Math.ceil(cx+r));x++){const j=y*b.w+x;if(b.skin[j]>.63&&Math.hypot(x-cx,y-cy)<r)alpha.data[j*4+3]=0}
  }
  ctx.putImageData(alpha,0,0)
 }
 return {canvas:c,boxes,untracked:false,estimated,missing}
}
globalThis.ClosettePhotoFit={analyze,render,drawPiece,fabricSurface,sourceFor};
})();
