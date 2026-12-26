/* Closette Fit 3: local anatomical garment warping. No remote pixels.
   A pose + silhouette defines independent torso, arm and leg bands.
   True captured views are prioritized. Unseen views use fabric patches,
   never a mirrored front logo. Results are approximate, not a 3D scan. */
(()=>{
"use strict";
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),mix=(a,b,t)=>a+(b-a)*t,
 add=(a,b)=>[a[0]+b[0],a[1]+b[1]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],mul=(a,n)=>a.map(v=>v*n),
 dot=(a,b)=>a[0]*b[0]+a[1]*b[1],len=a=>Math.hypot(...a),unit=a=>mul(a,1/(len(a)||1)),perp=a=>[a[1],-a[0]],mid=(a,b)=>mul(add(a,b),.5),lerp=(a,b,t)=>add(a,mul(sub(b,a),t));
const make=(w,h)=>{const c=document.createElement("canvas");c.width=Math.max(2,Math.round(w));c.height=Math.max(2,Math.round(h));return c};
async function image(src,max=1000){const i=new Image();i.src=src;await i.decode();let s=Math.min(1,max/Math.max(i.width,i.height)),c=make(i.width*s,i.height*s),g=c.getContext("2d",{willReadFrequently:true});g.drawImage(i,0,0,c.width,c.height);return {c,w:c.width,h:c.height,d:g.getImageData(0,0,c.width,c.height).data}}
function crop(im,l,t,r,b){let c=make(r-l,b-t),g=c.getContext("2d",{willReadFrequently:true});g.drawImage(im.c,l,t,r-l,b-t,0,0,c.width,c.height);return {c,w:c.width,h:c.height,d:g.getImageData(0,0,c.width,c.height).data}}
function trim(im){let l=im.w,t=im.h,r=-1,b=-1;for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++)if(im.d[(y*im.w+x)*4+3]>100){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}return r>l&&b>t?crop(im,l,t,r+1,b+1):im}
function rowRange(im,y,start=0,end=im.w){y=clamp(Math.round(y),0,im.h-1);let l=im.w,r=-1;for(let x=Math.max(0,Math.floor(start));x<Math.min(im.w,Math.ceil(end));x++)if(im.d[(y*im.w+x)*4+3]>115){l=Math.min(l,x);r=Math.max(r,x)}return r>l?[l,r]:null}
function median(a){a.sort((x,y)=>x-y);return a[a.length>>1]||0}
const picture=v=>v?.captureMode==="flat"&&v.cutout&&v.useCutout?v.cutout:v?.fit3d?.preview||(v?.cutout&&v.useCutout?v.cutout:v?.photo);
const loaded=new Map(),analysisCache=new Map(),patchCache=new Map(),drawCache=new WeakMap();
function cached(map,key,fn,max){if(map.has(key))return map.get(key);let result=Promise.resolve().then(fn).catch(e=>{map.delete(key);throw e});map.set(key,result);if(map.size>max)map.delete(map.keys().next().value);return result}
function load(src){return cached(loaded,src,()=>image(src).then(trim),12)}
async function analyze(source){
 return cached(analysisCache,source,async()=>{
  const im=await image(source,780);
  let pose=await ClosetteGarmentFit.bodyLandmarks(source),mask=null,skin=null;
  try{const b=await ClosetteGarmentAI.personMask(im.c);mask=b?.mask;skin=b?.skin}catch(e){console.warn("Closette contour fallback",e)}
  if(!pose?.points)return {w:im.w,h:im.h,pose:null,mask,skin};
  return {w:im.w,h:im.h,pose:pose.points.map(v=>[v[0]*im.w,v[1]*im.h,v[2],v[3]||0]),mask,skin};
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
 if(src){
  const patch=await fabricPatch(src,item.color),pg=patch.getContext("2d"),px=pg.getImageData(0,0,patch.width,patch.height).data;
  let rgb=[0,0,0],n=0;for(let i=0;i<px.length;i+=4){for(let j=0;j<3;j++)rgb[j]+=px[i+j];n++}
  g.fillStyle="rgb("+rgb.map(x=>Math.round(x/Math.max(1,n))).join(",")+")";g.fillRect(0,0,w,h);
  // A low-opacity, rotated/mirrored weave preserves material without
  // turning a small swatch into prominent repeated stripes.
  g.globalAlpha=.33;g.fillStyle=g.createPattern(patch,"repeat");g.fillRect(0,0,w,h);g.globalAlpha=1;
  const noise=make(Math.max(32,Math.round(w*.5)),Math.max(32,Math.round(h*.5))),ng=noise.getContext("2d"),ni=ng.createImageData(noise.width,noise.height);let seed=197;
  for(let i=0;i<ni.data.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)|0;let v=(seed>>>24);ni.data[i]=ni.data[i+1]=ni.data[i+2]=v>128?255:0;ni.data[i+3]=Math.abs(v-128)*.10}
  ng.putImageData(ni,0,0);g.drawImage(noise,0,0,w,h)
 }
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
 const center=mul(add(add(A,B),C),1/3),extend=p=>add(p,mul(unit(sub(p,center)),.78));
 g.save();g.beginPath();g.moveTo(...extend(A));g.lineTo(...extend(B));g.lineTo(...extend(C));g.closePath();g.clip();g.transform(...m);g.drawImage(src,0,0);g.restore()
}
function band(g,im,rows,source){
 // rows contain actual left/right endpoints; the texture's original width
 // remains independent of the target silhouette.
 let n=rows.length-1;g.save();panelPath(g,rows);g.clip();
 for(let j=0;j<n;j++){
  const a=source(j/n),b=source((j+1)/n),[A,B]=rows[j],[C,D]=rows[j+1];
  triangle(g,im.c,a[0],a[1],b[0],A,B,C);triangle(g,im.c,a[1],b[1],b[0],B,D,C)
 }g.restore()
}
function panelPath(g,rows){
 g.beginPath();rows.forEach((r,j)=>j?g.lineTo(...r[0]):g.moveTo(...r[0]));for(let j=rows.length-1;j>=0;j--)g.lineTo(...rows[j][1]);g.closePath()
}
function solidBand(g,rows,color){g.fillStyle=color||"#777";panelPath(g,rows);g.fill()}
const shades=new Map();
// Shading is in garment-local UV space. It moves with the sleeve/leg rather
// than drawing a fixed vertical gradient across the person. Subtle curved
// folds and seams give a sense of material without inventing labels.
function shadeTexture(part,estimated){
 const k=part+estimated;if(shades.has(k))return shades.get(k);
 const c=make(96,160),g=c.getContext("2d"),im=g.createImageData(c.width,c.height),strength=estimated?1:.40;
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
  const u=x/(c.width-1),v=y/(c.height-1),edge=Math.abs(2*u-1),pants=part==="leg",sleeve=part==="sleeve";
  const fold=(pants?Math.sin(15*u+2.7*Math.sin(4.2*v)+v*4)*.035+Math.cos(23*u+v*7)*.013:Math.sin(31*u+v*15+4*Math.sin(v*9))*.015);
  const crease=Math.sin(v*44+u*5)*(pants?Math.exp(-(((v-.52)/.13)**2))+Math.exp(-(((v-.91)/.075)**2)):sleeve?Math.exp(-(((v-.84)/.18)**2)):Math.exp(-(((v-.86)/.13)**2)))*(pants?.088:.055);
  const seam=(Math.exp(-(((u-.035)/.022)**2))+Math.exp(-(((u-.965)/.022)**2)))*.070;
  const brightness=strength*(.070*Math.sqrt(Math.max(0,1-edge*edge))-.14*edge**2.0+fold+crease-seam);
  let i=(y*c.width+x)*4;im.data[i]=im.data[i+1]=im.data[i+2]=brightness>0?255:0;im.data[i+3]=Math.min(89,Math.round(Math.abs(brightness)*255));
 }
 g.putImageData(im,0,0);const value={c,w:c.width,h:c.height};shades.set(k,value);return value
}
function section(center,n,r){return [add(center,mul(n,-r)),add(center,mul(n,r))]}
function contourExtents(body,center,n,guess,low,high){
 if(!body.mask)return [guess,guess];
 const {w,h,mask}=body,at=p=>{let x=Math.round(p[0]),y=Math.round(p[1]);return x>=0&&x<w&&y>=0&&y<h&&mask[y*w+x]};
 let sides=[];
 for(let sign of [-1,1]){
  let back=0,miss=0,hit=0;
  for(let v=0;v<=high*1.12;v+=1.0){if(at(add(center,mul(n,v*sign)))){back=v;miss=0;hit++}else if(++miss>3&&hit)break}
  sides.push(back)
 }
 if(sides[0]+sides[1]<low*1.2)return [guess,guess];
 return sides.map(v=>clamp(v,low,high))
}
function contourRadius(body,center,n,guess,low,high){let a=contourExtents(body,center,n,guess,low,high);return (a[0]+a[1])/2}
function contourRow(body,center,n,guess,low,high,room){
 let [l,r]=contourExtents(body,center,n,guess,low,high);
 return [add(center,mul(n,-l-room)),add(center,mul(n,r+room))]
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
 const side=key==="left"||key==="right",baseW=side?Math.max(t.L*.32,t.sw*.5):Math.max(t.sw*.49,t.L*.36),hip=side?Math.max(t.L*.28,t.hw*.5):Math.max(t.hw*.59,t.L*.31);
 const loose=/oversize|baggy|locker|wide/i.test([item.name,item.type,item.size].join(" ")),ease=(kind==="jacket"?.088:loose?.074:.039)*t.L;
 const length=kind==="bra"?.62:kind==="dress"||kind==="jumpsuit"?2.18:clamp(item.fit3d?.bodyLength||1.06,kind==="jacket"?.85:.78,kind==="jacket"?1.65:1.28);
 const top=kind==="bra"?-.015:kind==="tank"?-.15:-.25,rows=[];
 for(let j=0;j<=54;j++){
  const v=j/54,y=mix(top,length,v),center=add(t.s,mul(t.d,t.L*y));let r=mix(baseW,hip,clamp(y,0,1));
  if(y<.08){
   // Collar and shoulder are different anatomical levels. The outer
   // silhouette descends from the collar to the rounded shoulder cap.
   const q=clamp((y-top)/(.08-top),0,1),neck=t.L*(side?.16:.17);
   r=mix(neck,r,Math.sin(q*Math.PI/2));
   rows.push(section(center,t.n,r+ease*.30));continue
  }
  if(kind==="dress"&&y>1)r*=1+(y-1)*.48;
  const max=side?r*1.25:r*1.20;
  // Do not consider the silhouette stretching out to an overlapping arm
  // as the torso. Subpixel asymmetric contours still follow posture.
  rows.push(contourRow(b,center,t.n,r,r*.79,max,ease));
 }
 return smooth(rows)
}
// Clip a smooth crew neck, placed around the actual neck base rather than
// the line through the shoulder joints. On side views the neckline is
// shallower and slightly forward. Sleeves are never cut out by this path.
function collarOpening(g,t,key,item,kind){
 if(!["tee","long","tank","jacket"].includes(kind))return;
 if(kind==="jacket")return;
 const side=key==="left"||key==="right",neck=t.L*(side?.15:.16),low=t.L*(key==="back"?.09:side?.076:.155),facing=side&&t.ok(0,7,8)?Math.sign(dot(sub(t.P(0),mid(t.P(7),t.P(8))),t.n)):0,center=add(add(t.s,mul(t.d,-t.L*.235)),mul(t.n,facing*t.L*.084)),point=(x,y)=>add(center,add(mul(t.n,x),mul(t.d,y)));
 g.save();g.globalCompositeOperation="destination-out";g.beginPath();g.moveTo(...point(-neck,-t.L*.24));g.lineTo(...point(neck,-t.L*.24));g.lineTo(...point(neck,0));g.bezierCurveTo(...point(neck*.96,low*.66),...point(neck*.36,low),...point(0,low));g.bezierCurveTo(...point(-neck*.36,low),...point(-neck*.96,low*.66),...point(-neck,0));g.closePath();g.fill();g.restore()
}
const armIds=[[11,13,15],[12,14,16]];
function nearLimb(t,ids){return ids.slice().sort((a,b)=>{
 const av=a.reduce((s,i)=>s+t.p[i][2],0)/a.length,bv=b.reduce((s,i)=>s+t.p[i][2],0)/b.length,az=a.reduce((s,i)=>s+(t.p[i][3]||0),0)/a.length,bz=b.reduce((s,i)=>s+(t.p[i][3]||0),0)/b.length;
 return (Math.abs(az-bz)>.035?az-bz:bv-av)
})[0]}
function pointOnSegment(p,a,b){const d=sub(b,a),v=clamp(dot(sub(p,a),d)/(dot(d,d)||1),0,1);return {v,distance:len(sub(p,add(a,mul(d,v))))}}
function pantSource(im,real){
 let crotch=.36;
 if(real){for(let j=18;j<68;j++){let y=Math.round(im.h*j/100),l=rowRange(im,y,0,im.w*.47),r=rowRange(im,y,im.w*.53,im.w);if(l&&r&&im.d[(y*im.w+Math.floor(im.w/2))*4+3]<85){crotch=j/100;break}}}
 return {crotch,waist:rowStrip(im,0,im.w-1,0,im.h*crotch),leg:side=>v=>{
  let y=clamp(mix(im.h*crotch,im.h-1,v),0,im.h-1),l=side<0?0:im.w*.5,r=side<0?im.w*.5:im.w-1,rr=rowRange(im,y,l,r);return [[rr?.[0]??l,y],[rr?.[1]??r,y]]
 }}
}
function coordinates(a,b,c,long,v){return long?(v<.51?lerp(a,b,v/.51):lerp(b,c,(v-.51)/.49)):lerp(a,b,v)}
function pantEnd(t,knee,ankle,heel,toe){
 const d=unit(sub(ankle,knee)),heelDist=heel?dot(sub(heel,ankle),d):0,toeDist=toe?dot(sub(toe,ankle),d):0;
 return add(ankle,mul(d,clamp(Math.max(t.L*.15,heelDist*.80,toeDist*.54),t.L*.12,t.L*.31)))
}
function legRows(body,t,hip,knee,ankle,kind,key,item,heel,toe){
 let start=lerp(hip,knee,.10),short=kind==="short",end=short?lerp(hip,knee,.70):pantEnd(t,knee,ankle,heel,toe);
 const side=key==="left"||key==="right",thigh=Math.max(side?t.L*.21:t.hw*.34,t.L*.13),loose=/jogging|baggy|wide|cargo/i.test(item.category+" "+item.type+" "+item.name),ease=t.L*(loose?.080:.045),rows=[];
 for(let j=0;j<=40;j++){
  let v=j/40,p=coordinates(start,short?end:knee,end,!short,v),q=coordinates(start,short?end:knee,end,!short,Math.min(1,v+.018)),prev=coordinates(start,short?end:knee,end,!short,Math.max(0,v-.018)),n=perp(unit(sub(q,prev))),guess=thigh*mix(1,.48,v),room=ease*mix(1,.36,v);
  rows.push(contourRow(body,p,n,guess,guess*.73,guess*1.48,room))
 }
 return smooth(rows)
}
// On a profile with both legs overlapping, a pair of trousers has one
// uninterrupted side seam from the waistband to the ankle. Mapping a
// separate shorts-shaped waist panel creates a visibly false horizontal
// seam, so use a single continuous cloth surface instead.
function profilePantsRows(body,t,hip,knee,ankle,heel,toe,kind,item){
 const loose=/jogging|baggy|wide|cargo/i.test(item.category+" "+item.type+" "+item.name),end=kind==="short"?lerp(hip,knee,.70):pantEnd(t,knee,ankle,heel,toe),start=add(t.h,mul(t.d,-t.L*.22)),thigh=lerp(hip,knee,.26),stops=kind==="short"?[[0,start],[.30,hip],[.65,thigh],[1,end]]:[[0,start],[.16,hip],[.34,thigh],[.59,knee],[1,end]],
 at=v=>{for(let i=1;i<stops.length;i++)if(v<=stops[i][0])return lerp(stops[i-1][1],stops[i][1],clamp((v-stops[i-1][0])/(stops[i][0]-stops[i-1][0]),0,1));return end};
 const rows=[];
 for(let j=0;j<=65;j++){
  const v=j/65,p=at(v),n=perp(unit(sub(at(Math.min(1,v+.018)),at(Math.max(0,v-.018))))),hipR=t.L*.25,legR=t.L*(loose?.182:.148),
  guess=v<.18?mix(hipR*.86,hipR,v/.18):v<.35?mix(hipR,legR,(v-.18)/.17):mix(legR,legR*.66,(v-.35)/.65),room=t.L*(loose?.035:.024)*mix(1,.58,v);
  rows.push(contourRow(body,p,n,guess,guess*.79,guess*1.23,room))
 }return smooth(rows)
}
function bounds(c){let d=c.getContext("2d",{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data,l=c.width,r=0,t=c.height,b=0;for(let y=0;y<c.height;y+=2)for(let x=0;x<c.width;x+=2)if(d[(y*c.width+x)*4+3]>60){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}return r>l&&b>t?[l,t,r+1,b+1]:null}
// A single inverse deformation field for a frontal garment. All its panels
// share the same texture coordinates. This avoids separate pasted sleeve/
// chest rectangles and a hard waistband seam. Existing preview remains a
// fallback if a garment's outline is too incomplete for the mesh.
function solveTPS(pairs,scale,w,h){
 const clean=[];
 for(const p of pairs){if(!p[0].every(Number.isFinite)||!p[1].every(Number.isFinite))continue;
  if(clean.some(q=>len(sub(q[0],p[0]))<scale*.017))continue;
  clean.push(p)
 }
 if(clean.length<8)return null;
 const n=clean.length,N=n+3,pts=clean.map(p=>mul(p[0],1/scale)),U=(a,b)=>{let r=(a[0]-b[0])**2+(a[1]-b[1])**2;return r*Math.log(r+1e-10)};
 let m=Array.from({length:N},()=>new Float64Array(N+2));
 for(let i=0;i<n;i++){for(let j=0;j<n;j++)m[i][j]=U(pts[i],pts[j])+(i===j?.000055:0);m[i][n]=m[n][i]=1;m[i][n+1]=m[n+1][i]=pts[i][0];m[i][n+2]=m[n+2][i]=pts[i][1];m[i][N]=clean[i][1][0]/w;m[i][N+1]=clean[i][1][1]/h}
 for(let i=0;i<N;i++){let p=i;for(let j=i+1;j<N;j++)if(Math.abs(m[j][i])>Math.abs(m[p][i]))p=j;if(Math.abs(m[p][i])<1e-10)return null;[m[p],m[i]]=[m[i],m[p]];let div=m[i][i];for(let j=i;j<N+2;j++)m[i][j]/=div;for(let k=0;k<N;k++)if(k!==i){let f=m[k][i];if(Math.abs(f)>1e-12)for(let j=i;j<N+2;j++)m[k][j]-=f*m[i][j]}}
 return (x,y)=>{const a=[x/scale,y/scale];let sx=m[n][N]+a[0]*m[n+1][N]+a[1]*m[n+2][N],sy=m[n][N+1]+a[0]*m[n+1][N+1]+a[1]*m[n+2][N+1];for(let i=0;i<n;i++){const k=U(a,pts[i]);sx+=k*m[i][N];sy+=k*m[i][N+1]}return [sx*w,sy*h]}
}
function sourceSection(im,center,n,guess){
 const at=p=>{let x=Math.round(p[0]),y=Math.round(p[1]);return x>=0&&y>=0&&x<im.w&&y<im.h&&im.d[(y*im.w+x)*4+3]>100};
 let r=[];for(let sign of [-1,1]){let end=0,miss=0,hit=false;for(let v=0;v<=guess*1.6;v+=Math.max(1,guess*.035)){if(at(add(center,mul(n,sign*v)))){end=v;hit=true;miss=0}else if(hit&&++miss>=3)break}r.push(clamp(end,guess*.35,guess*1.45))}
 return [add(center,mul(n,-r[0])),add(center,mul(n,r[1]))]
}
function sourceArm(im,mapper,sign,long){
 const row=mapper(.26),s=row[sign<0?0:1],points=[],limit=im.h*(long?.95:.53);
 for(let y=0;y<limit;y+=Math.max(1,Math.floor(im.h/100)))for(let x=0;x<im.w;x+=Math.max(1,Math.floor(im.w/100))){
  if(sign*(x-s[0])<im.w*.025||im.d[(y*im.w+x)*4+3]<170)continue;
  let d=len(sub([x,y],s));points.push({p:[x,y],d})
 }
 if(points.length<8)return null;
 points.sort((a,b)=>b.d-a.d);let far=points.slice(0,Math.max(5,Math.round(points.length*.085))).map(q=>q.p),end=[median(far.map(q=>q[0])),median(far.map(q=>q[1]))];
 if(len(sub(end,s))<im.w*.07)return null;
 const n=perp(unit(sub(end,s))),guess=Math.max(im.w*.065,Math.min(im.w*.13,im.h*.11));
 return v=>sourceSection(im,lerp(s,end,v),n,guess*mix(1,.74,v))
}
function armPanel(body,t,ids,kind){
 const short=kind==="tee",shoulder=t.P(ids[0]),elbow=t.P(ids[1]),wrist=t.ok(ids[2])?t.P(ids[2]):lerp(shoulder,elbow,2),dir=unit(sub(elbow,shoulder)),sr=t.sw*.16||t.L*.12,guess=Math.max(sr,t.L*.108);
 let start=add(shoulder,mul(dir,-t.L*.15)),end=short?lerp(shoulder,elbow,.56):wrist,rs=[];
 for(let j=0;j<=32;j++){
  const v=j/32,p=short?lerp(start,end,v):armPath(start,elbow,end,true,v),q=short?lerp(start,end,Math.min(1,v+.025)):armPath(start,elbow,end,true,Math.min(1,v+.025)),prev=short?lerp(start,end,Math.max(0,v-.025)):armPath(start,elbow,end,true,Math.max(0,v-.025)),n=perp(unit(sub(q,prev))),r=guess*mix(1,.64,v);
  if(v<.16)rs.push(section(p,n,r*(.48+.52*Math.sin(v/.16*Math.PI/2))));
  else rs.push(contourRow(body,p,n,r,r*.65,r*1.18,t.L*.022))
 }
 return smooth(rs)
}
function alignSections(pairs,target,source,values,centers=true){
 for(const f of values){const a=target[Math.round(f*(target.length-1))],b=source(f);if(!a||!b)continue;
  // Orient each strip consistently: source and target sleeve strip normals
  // may otherwise point in opposite directions after the sleeve drapes.
  const ta=sub(a[1],a[0]),tb=sub(b[1],b[0]);let reverse=dot(ta,tb)<0;
  if(centers&&Math.abs(ta[0])>Math.abs(ta[1])&&Math.abs(tb[0])>Math.abs(tb[1]))reverse=ta[0]*tb[0]<0;
  pairs.push([a[0],b[reverse?1:0]],[a[1],b[reverse?0:1]]);
  if(centers)pairs.push([mid(...a),mid(...b)])
 }
}
function rgbaAt(im,x,y){
 if(x<0||y<0||x>=im.w-1||y>=im.h-1)return null;
 let X=Math.floor(x),Y=Math.floor(y),u=x-X,v=y-Y,i=(Y*im.w+X)*4,j=i+im.w*4,out=[];
 for(let k=0;k<4;k++)out[k]=mix(mix(im.d[i+k],im.d[i+k+4],u),mix(im.d[j+k],im.d[j+k+4],u),v);
 return out
}
function paintMesh(body,matte,im,material,pairs,real,open){
 const b=bounds(matte);if(!b)return null;const [l,t,r,bot]=b,dw=r-l,dh=bot-t;
 if(dw<6||dh<6)return null;
 const warp=real?solveTPS(pairs,body.h,im.w,im.h):null;if(real&&!warp)return null;
 const c=make(body.w,body.h),g=c.getContext("2d",{willReadFrequently:true}),mask=matte.getContext("2d",{willReadFrequently:true}).getImageData(l,t,dw,dh).data,out=g.createImageData(dw,dh),md=material.getContext("2d",{willReadFrequently:true}).getImageData(0,0,material.width,material.height).data;
 let grid=[],cols=0,rows=0,step=5,known=0,total=0;
 if(warp){cols=Math.ceil(dw/step)+1;rows=Math.ceil(dh/step)+1;for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)grid.push(warp(l+x*step,t+y*step))}
 for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){
  const i=(y*dw+x)*4,a=mask[i+3];if(!a)continue;total++;
  let p=null;if(warp){const gx=x/step,gy=y/step,X=Math.floor(gx),Y=Math.floor(gy),u=gx-X,v=gy-Y,z=Y*cols+X,uv=lerp(lerp(grid[z],grid[z+1],u),lerp(grid[z+cols],grid[z+cols+1],u),v);p=rgbaAt(im,...uv)}
  let mx=Math.min(material.width-1,Math.floor(x/dw*material.width)),my=Math.min(material.height-1,Math.floor(y/dh*material.height)),k=(my*material.width+mx)*4;
  let alpha=p?clamp(p[3]/255,0,1):0;if(alpha>.70)known++;
  // Reconstruct only tiny missing cloth edges from fabric, never the logo.
  // An open jacket keeps its actual opening instead of becoming a vest.
  if(open&&Math.abs(x/dw-.5)<.22&&y/dh<.97&&alpha<.45){out.data[i+3]=0;continue}
  for(let j=0;j<3;j++)out.data[i+j]=Math.round(mix(md[k+j],p?.[j]??md[k+j],alpha));
  out.data[i+3]=a
 }
 if(real&&known/Math.max(1,total)<.58)return null;
 g.putImageData(out,l,t);return {canvas:c,bounds:bounds(c),approx:!real,mesh:true}
}
async function frontalMesh(body,t,item,key,im,real,rec,kind){
 if(!["front","back"].includes(key)||!["tee","long","tank","jacket","pants","short","skirt","dress"].includes(kind))return null;
 // A source photo with its original background is not a clothing texture.
 if(real&&!rec?.useCutout&&!rec?.fit3d)return null;
 const matte=make(body.w,body.h),g=matte.getContext("2d",{willReadFrequently:true}),pairs=[],material=await fabricSurface(item,192,320);
 const addPanel=rs=>solidBand(g,rs,"#fff");
 if(["tee","long","tank","jacket","dress"].includes(kind)){
  let rs=torsoRows(body,t,key,kind,item),source=torsoSource(im,kind);
  // Fill the shoulder bridge from each collar point to the actual high
  // shoulder before the sleeve/torso curves merge. This is especially
  // important in back photos where the scapulae otherwise remain bare.
  if(["tee","long","jacket"].includes(kind)){
   const shoulder=[t.P(11),t.P(12)].sort((a,b)=>a[0]-b[0]),collar=add(t.s,mul(t.d,-t.L*.20)),L=add(shoulder[0],mul(t.d,-t.L*.095)),R=add(shoulder[1],mul(t.d,-t.L*.095));
   g.fillStyle="#fff";g.beginPath();g.moveTo(...add(collar,mul(t.n,-t.L*.17)));g.quadraticCurveTo(...lerp(collar,L,.50),...L);g.quadraticCurveTo(...add(L,mul(t.n,-t.L*.08)),...add(shoulder[0],mul(t.d,t.L*.19)));g.lineTo(...add(shoulder[1],mul(t.d,t.L*.19)));g.quadraticCurveTo(...add(R,mul(t.n,t.L*.08)),...R);g.quadraticCurveTo(...lerp(collar,R,.50),...add(collar,mul(t.n,t.L*.17)));g.closePath();g.fill()
  }
  addPanel(rs);
  alignSections(pairs,rs,source,[.035,.18,.36,.57,.79,.98],true);
  if(["tee","long","jacket"].includes(kind))for(const ids of armIds.filter(ids=>t.ok(ids[0],ids[1]))){
   const rows=armPanel(body,t,ids,kind);addPanel(rows);
   if(real){const sign=t.P(ids[0])[0]<t.s[0]?-1:1,arm=sourceArm(im,source,sign,kind!=="tee");if(arm)alignSections(pairs,rows,arm,[.22,.58,.96],false)}
  }
  collarOpening(g,t,key,item,kind);
 }else{
  if(!t.ok(25,26))return null;
  let hs=t.hs,ks=[t.P(25),t.P(26)],as=[t.ok(27)?t.P(27):lerp(hs[0],ks[0],2),t.ok(28)?t.P(28):lerp(hs[1],ks[1],2)],ps=pantSource(im,real),waist=[],start=add(t.h,mul(t.d,-t.L*.22)),end=add(t.h,mul(t.d,t.L*(kind==="skirt"?1.02:.32))),guess=Math.max(t.hw*.65,t.L*.33);
  for(let j=0;j<=24;j++){const v=j/24,p=lerp(start,end,v),r=guess*(kind==="skirt"?mix(.87,1.30,v):mix(.88,1.06,v));waist.push(contourRow(body,p,t.n,r,r*.80,r*1.42,t.L*.055))}
  waist=smooth(waist);addPanel(waist);
  if(kind==="skirt")alignSections(pairs,waist,rowStrip(im,0,im.w-1,0,im.h-1),[0,.25,.5,.75,1]);
  else{
   alignSections(pairs,waist,ps.waist,[0,.36,.73,1]);
   for(const i of [0,1]){
    let heel=t.ok(29+i)?t.P(29+i):null,toe=t.ok(31+i)?t.P(31+i):null,rows=legRows(body,t,hs[i],ks[i],as[i],kind,key,item,heel,toe);addPanel(rows);
    const which=hs[i][0]<t.h[0]?-1:1,src=ps.leg(which),lower=rows.slice(Math.round(rows.length*.16));
    alignSections(pairs,lower,src,[.08,.32,.61,.96],true)
   }
  }
 }
 return paintMesh(body,matte,im,material,pairs,real,kind==="jacket"&&real)
}

async function drawPiece(body,item,key){
 const c=make(body.w,body.h),g=c.getContext("2d",{willReadFrequently:true}),kind=ClosetteGarmentFit.expectedKind(item),t=getTorso(body,key);
 if(!t)return null;
 const {im,real,rec}=await sourceFor(item,key),side=key==="left"||key==="right",color=item.color||"#777",source=picture(rec);
 try{const mesh=await frontalMesh(body,t,item,key,im,real,rec,kind);if(mesh?.bounds)return mesh}catch(e){console.warn("Closette unified garment fallback",e)}
 const backingCanvas=await fabricSurface(item,192,320),backing={c:backingCanvas,w:backingCanvas.width,h:backingCanvas.height};
 const fill=(rows,tex,mapper,under=true,part="torso",opaque=false,fadeEnd=false)=>{
  const panel=make(body.w,body.h),pg=panel.getContext("2d");
  if(under){solidBand(pg,rows,color);band(pg,backing,rows,rowStrip(backing,0,backing.w-1,0,backing.h-1))}
  band(pg,tex,rows,mapper);
  const shade=shadeTexture(part,!real||opaque);
  pg.globalCompositeOperation="source-atop";band(pg,shade,rows,rowStrip(shade,0,shade.w-1,0,shade.h-1));
  if(fadeEnd){const m=make(8,80),mg=m.getContext("2d"),grad=mg.createLinearGradient(0,0,0,80);grad.addColorStop(0,"#fff");grad.addColorStop(.83,"#fff");grad.addColorStop(1,"#fff0");mg.fillStyle=grad;mg.fillRect(0,0,8,80);pg.globalCompositeOperation="destination-in";band(pg,{c:m,w:8,h:80},rows,rowStrip(m,0,7,0,79))}
  g.drawImage(panel,0,0)
 };
 let approx=!real;
 if(["tee","tank","long","jacket","bra","dress","jumpsuit"].includes(kind)){
  let rows=torsoRows(body,t,key,kind,item),short=kind==="tee",long=kind==="long"||kind==="jacket",a=im;
  const closed=["tee","long"].includes(kind);
  if(real&&rec.fit3d?.format==="top"&&rec.captureMode==="worn"&&!side){a=await image(rec.fit3d.atlas,1000);const torso=crop(a,0,0,Math.round(a.w/2),a.h);fill(rows,torso,rowStrip(torso,0,torso.w-1,0,torso.h-1),closed)}
  else fill(rows,im,real?torsoSource(im,kind):rowStrip(im,0,im.w-1,0,im.h-1),closed||!real);
  // Remove a shaped neck opening rather than leaving a straight, off-shoulder
  // rectangle. Actual source art is preserved on the chest.
  collarOpening(g,t,key,item,kind);
  if(short||long){
   let arms=armIds.filter(ids=>t.ok(ids[0],ids[1]));
   if(side&&arms.length>1)arms=[nearLimb(t,arms)];
   for(const ids of arms){
    const shoulder=t.P(ids[0]),elbow=t.P(ids[1]),wrist=t.ok(ids[2])?t.P(ids[2]):lerp(shoulder,elbow,2),dir=unit(sub(elbow,shoulder)),sr=t.sw*.16||t.L*.12,guess=Math.max(sr,t.L*.108),which=shoulder[0]<t.s[0]?-1:1;
    let start=add(shoulder,mul(dir,-t.L*.12)),end=short?lerp(shoulder,elbow,.56):wrist,rs=[];
    for(let j=0;j<=29;j++){
     let v=j/29,p=short?lerp(start,end,v):armPath(start,elbow,end,true,v),q=short?lerp(start,end,Math.min(1,v+.025)):armPath(start,elbow,end,true,Math.min(1,v+.025)),prev=short?lerp(start,end,Math.max(0,v-.025)):armPath(start,elbow,end,true,Math.max(0,v-.025)),n=perp(unit(sub(q,prev))),r=guess*mix(1,.64,v);
     if(v<.22){r*=.25+.75*Math.sin(v/.22*Math.PI/2);rs.push(section(p,n,r))}
     else rs.push(contourRow(body,p,n,r,r*.65,r*1.18,t.L*.030))
    }
    let sleeve=im,mapper=real?armSource(im,which,long):rowStrip(im,0,im.w-1,0,im.h-1);
    if(real&&a!==im){let x=which<0?a.w*.5:a.w*.75;sleeve=crop(a,Math.round(x),0,Math.round(x+a.w*.25),a.h);mapper=rowStrip(sleeve,0,sleeve.w-1,0,sleeve.h-1)}
    fill(smooth(rs),sleeve,mapper,true,"sleeve",!real);
   }
  }
 }else if(["pants","short","skirt"].includes(kind)&&t.ok(25,26)){
  let hs=t.hs,ks=[t.P(25),t.P(26)],as=[t.ok(27)?t.P(27):lerp(hs[0],ks[0],2),t.ok(28)?t.P(28):lerp(hs[1],ks[1],2)],ps=pantSource(im,real);
  let waist=[],start=add(t.h,mul(t.d,-t.L*.22)),end=add(t.h,mul(t.d,t.L*(kind==="skirt"?1.02:.32))),guess=side?Math.max(t.L*.32,t.hw*.55):Math.max(t.hw*.65,t.L*.31);
  for(let j=0;j<=24;j++){let v=j/24,p=lerp(start,end,v),r=guess*(kind==="skirt"?mix(.87,1.30,v):mix(.88,1.06,v));waist.push(contourRow(body,p,t.n,r,r*.78,r*1.43,t.L*.055))}
  if(kind==="skirt")await fill(smooth(waist),im,rowStrip(im,0,im.w-1,0,im.h-1),true);
  else{
   const heel=i=>t.ok(29+i)?t.P(29+i):null,toe=i=>t.ok(31+i)?t.P(31+i):null;
   if(side){
    const near=nearLimb(t,[[23,25,27],[24,26,28]])[0]===23?0:1,far=1-near;
    if(len(sub(ks[0],ks[1]))>t.L*.20||len(sub(as[0],as[1]))>t.L*.22){
     const rows=legRows(body,t,hs[far],ks[far],as[far],kind,key,item,heel(far),toe(far));
     fill(rows,im,rowStrip(im,0,im.w-1,im.h*.25,im.h-1),true,"leg",!real)
    }
    const rows=profilePantsRows(body,t,hs[near],ks[near],as[near],heel(near),toe(near),kind,item);
    fill(rows,im,rowStrip(im,0,im.w-1,0,im.h-1),true,"leg",!real)
   }else{
    for(const i of [0,1].sort((a,b)=>hs[a][0]-hs[b][0])){
     const which=hs[i][0]<=t.h[0]?-1:1,rs=legRows(body,t,hs[i],ks[i],as[i],kind,key,item,heel(i),toe(i));
     fill(rs,im,real?ps.leg(which):rowStrip(im,0,im.w-1,0,im.h-1),true,"leg",!real)
    }
    fill(smooth(waist),im,real?ps.waist:rowStrip(im,0,im.w-1,0,im.h*.38),true,"torso",!real,true)
   }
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
 let estimated=false,meshes=0;
 for(const i of items){
  try{
   let map=drawCache.get(b);if(!map){map=new Map();drawCache.set(b,map)}
   const rec=key==="front"?i:i.garmentViews?.[key],cacheKey=[key,i.id,i.category,i.type,i.name,i.color,picture(rec)||picture(i),rec?.fit3d?.atlas||""].join("|");
   const r=await cached(map,cacheKey,()=>drawPiece(b,i,key),10);if(!r?.bounds){missing.push(i.id);continue}
   const [l,t,rr,bb]=r.bounds,w=rr-l,h=bb-t,a=adjustments[i.id]||{},sx=clamp(Number(a.w)||1,.65,1.55),sy=clamp(Number(a.h)||1,.65,1.55),dx=clamp(Number(a.x)||0,-.30,.30)*b.w,dy=clamp(Number(a.y)||0,-.30,.30)*b.h,cx=(l+rr)/2,cy=(t+bb)/2;
   g.save();g.translate(cx+dx,cy+dy);g.scale(sx,sy);g.translate(-cx,-cy);g.drawImage(r.canvas,0,0);g.restore();
   boxes[i.id]=[(cx+dx-w*sx/2)/b.w,(cy+dy-h*sy/2)/b.h,w*sx/b.w,h*sy/b.h];estimated||=r.approx;if(r.mesh)meshes++
  }catch(e){console.warn("Closette photo fit",e);missing.push(i.id)}
 }
 if(b.skin&&b.pose){
  const ctx=g,alpha=ctx.getImageData(0,0,c.width,c.height),p=b.pose,t=getTorso(b,key),rad=t.L*.105,side=key==="left"||key==="right";
  // A short-sleeved garment cannot cover a visible forearm. Restore only
  // the near arm's skin within its landmark corridor, never the entire
  // torso/skin class. This also restores hand overlap with trousers.
  const tops=items.filter(i=>["tee","long","tank","jacket","bra","dress","jumpsuit"].includes(ClosetteGarmentFit.expectedKind(i))),long=tops.some(i=>["long","jacket","jumpsuit"].includes(ClosetteGarmentFit.expectedKind(i)));
  const sleeveStart=long?1:tops.some(i=>ClosetteGarmentFit.expectedKind(i)==="tee")?.59:.12;
  let arms=armIds.filter(ids=>t.ok(...ids));if(side&&arms.length>1)arms=[nearLimb(t,arms)];
  for(const ids of arms){
   const [sh,el,wr]=ids,shoulder=t.P(sh),elbow=t.P(el),wrist=t.P(wr),from=lerp(shoulder,elbow,sleeveStart),hand=t.ok(wr===15?19:20)?t.P(wr===15?19:20):add(wrist,mul(unit(sub(wrist,elbow)),t.L*.115)),segments=long?[[wrist,hand,rad*.66,rad*.67]]:[[from,elbow,rad*.91,rad*.82],[elbow,wrist,rad*.88,rad*.47],[wrist,hand,rad*.58,rad*.72]];
   for(const [a,z,r1,r2] of segments){
    const limit=Math.max(r1,r2)+3;
    for(let y=Math.max(0,Math.floor(Math.min(a[1],z[1])-limit));y<Math.min(b.h,Math.ceil(Math.max(a[1],z[1])+limit));y++)for(let x=Math.max(0,Math.floor(Math.min(a[0],z[0])-limit));x<Math.min(b.w,Math.ceil(Math.max(a[0],z[0])+limit));x++){
     const j=y*b.w+x,near=pointOnSegment([x,y],a,z),r=mix(r1,r2,near.v);
     if(b.skin[j]<.40||near.distance>r+2)continue;
     // Keep a natural cuff edge. Do not remove pixels before the start of
     // a short sleeve or outside the visible arm corridor.
     if(a===from&&dot(sub([x,y],a),unit(sub(z,a)))<0)continue;
     const w=clamp((b.skin[j]-.40)/.38,0,1)*clamp((r+2-near.distance)/3,0,1);alpha.data[j*4+3]=Math.round(alpha.data[j*4+3]*(1-w))
    }
   }
  }
  ctx.putImageData(alpha,0,0)
 }
 return {canvas:c,boxes,untracked:false,estimated,missing,meshes}
}
// A deliberately simple emergency preview, not a second neural model. The
// letterbox is relative to the original photograph; no background photo is
// pasted onto the body. The pose renderer replaces this as soon as possible.
async function quick(source,key,items,adjustments={}){
 const b=await image(source,780),c=make(b.w,b.h),g=c.getContext("2d"),boxes={};
 const placements={tee:[.50,.335,.47,.29],tank:[.50,.335,.34,.29],long:[.50,.37,.57,.36],jacket:[.50,.37,.58,.36],bra:[.50,.275,.33,.13],pants:[.50,.703,.35,.47],short:[.50,.57,.35,.23],skirt:[.50,.59,.42,.29],dress:[.50,.48,.48,.58],jumpsuit:[.50,.55,.49,.73],shoes:[.50,.958,.30,.075],sock:[.50,.91,.23,.13]};
 for(const item of items){
  try{
   const kind=ClosetteGarmentFit.expectedKind(item),cat=item.category,viewRecord=key==="front"?item:item.garmentViews?.[key],a=adjustments[item.id]||{};
   let place=placements[kind]||(cat==="Mütze & Hut"?[.50,.076,.25,.13]:cat==="Brille"?[.50,.11,.21,.045]:cat==="Schal"?[.50,.23,.37,.16]:cat==="Gürtel"?[.50,.47,.33,.06]:cat==="Tasche"?[.75,.46,.24,.25]:[.5,.27,.25,.16]);
   let [cx,cy,w,h]=place;cx=(cx+(Number(a.x)||0))*b.w;cy=(cy+(Number(a.y)||0))*b.h;w*=Math.min(b.w,b.h*.63)*clamp(Number(a.w)||1,.65,1.55);h*=b.h*clamp(Number(a.h)||1,.65,1.55);
   // Front/back captured masks are preferred, then the normalized front
   // silhouette (without its print on an unknown back).
   const original=viewRecord?.cutout||viewRecord?.fit3d?.preview,front=item.cutout||item.fit3d?.preview;
   let src=original||front,im=null;
   if(src){try{im=await load(src);let transparent=0;for(let j=3;j<im.d.length;j+=4)if(im.d[j]<120)transparent++;if(transparent<im.w*im.h*.008)im=null}catch{}}
   const x=cx-w/2,y=cy-h/2,material=item.color||"#777777";
   if(im){
    if(key==="back"&&!original){const shape=make(im.w,im.h),sg=shape.getContext("2d");sg.drawImage(im.c,0,0);sg.globalCompositeOperation="source-in";sg.fillStyle=material;sg.fillRect(0,0,im.w,im.h);g.drawImage(shape,x,y,w,h)}
    else g.drawImage(im.c,x,y,w,h);
   }else{
    // Constrained generic silhouette rather than copying the surroundings or
    // potentially unrelated body parts from an unsegmented photo.
    const poly=kind==="pants"?[[.07,0],[.93,0],[.98,1],[.55,1],[.50,.33],[.45,1],[.02,1]]:
     kind==="short"?[[.06,0],[.94,0],[1,1],[.56,1],[.5,.55],[.44,1],[0,1]]:
     ["tee","long","jacket"].includes(kind)?[[.34,0],[.42,.09],[.58,.09],[.66,0],[.98,.12],[1,kind==="tee"?.40:.86],[.78,kind==="tee"?.45:.88],[.77,1],[.23,1],[.22,kind==="tee"?.45:.88],[0,kind==="tee"?.40:.86],[.02,.12]]:
     kind==="skirt"?[[.16,0],[.84,0],[1,1],[0,1]]:[[.12,0],[.88,0],[.98,1],[.02,1]];
    g.beginPath();poly.forEach(([u,v],j)=>j?g.lineTo(x+u*w,y+v*h):g.moveTo(x+u*w,y+v*h));g.closePath();const shade=g.createLinearGradient(x,y,x+w,y);shade.addColorStop(0,material);shade.addColorStop(.52,material);shade.addColorStop(1,"#555555");g.fillStyle=shade;g.fill();
   }
   boxes[item.id]=[x/b.w,y/b.h,w/b.w,h/b.h];
  }catch(e){console.warn("Closette simple garment preview",e)}
 }
 return {canvas:c,boxes,estimated:true,untracked:true,missing:items.filter(i=>!boxes[i.id]).map(i=>i.id)};
}
globalThis.ClosettePhotoFit={analyze,render,quick,drawPiece,fabricSurface,sourceFor};
})();
