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
const picture=v=>v?.fit3d?.preview&&v.fit3d.confidence>=.70&&Math.abs(v.fit3d.angle||0)>4?v.fit3d.preview:v?.captureMode==="flat"&&v.cutout&&v.useCutout?v.cutout:v?.fit3d?.preview||(v?.cutout&&v.useCutout?v.cutout:v?.photo);
const loaded=new Map(),analysisCache=new Map(),patchCache=new Map(),drawCache=new WeakMap();
function cached(map,key,fn,max){if(map.has(key))return map.get(key);let result=Promise.resolve().then(fn).catch(e=>{map.delete(key);throw e});map.set(key,result);if(map.size>max)map.delete(map.keys().next().value);return result}
function load(src){return cached(loaded,src,()=>image(src).then(trim),12)}
// Keep only the largest connected person component. Disconnected furniture
// and other people must not affect the fitted body.
function silhouette(mask,w,h){
 if(!mask)return null;
 const seen=new Uint8Array(mask.length),queue=new Int32Array(mask.length);let best=null;
 for(let k=0;k<mask.length;k++){if(!mask[k]||seen[k])continue;let head=0,tail=0,l=w,r=0,t=h,b=0;queue[tail++]=k;seen[k]=1;
  while(head<tail){const i=queue[head++],x=i%w,y=(i-x)/w;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
   const visit=j=>{if(mask[j]&&!seen[j]){seen[j]=1;queue[tail++]=j}};
   if(x>0)visit(i-1);if(x+1<w)visit(i+1);if(y>0)visit(i-w);if(y+1<h)visit(i+w);
  }
  if(!best||tail>best.count)best={count:tail,l,r,t,b,indices:queue.slice(0,tail)};
 }
 if(!best||best.count<w*h*.018||best.count>w*h*.82||best.b-best.t<h*.30)return null;
 const out=new Uint8Array(mask.length);for(const i of best.indices)out[i]=1;
 const {l,r,t,b}=best;return {mask:out,l,r,t,b,w:r-l+1,h:b-t+1};
}
function runs(s,w,y){
 let a=[],x=s.l;y=clamp(Math.round(y),s.t,s.b);
 while(x<=s.r){while(x<=s.r&&!s.mask[y*w+x])x++;const l=x;while(x<=s.r&&s.mask[y*w+x])x++;if(x-l>=Math.max(3,s.h*.009))a.push([l,x-1])}
 return a;
}
function poseScore(p,w,h,s){
 const v=i=>p?.[i]?.[2]||0,P=i=>p[i].slice(0,2);
 if(![11,12,23,24].every(i=>v(i)>.20))return -1;
 const sh=mid(P(11),P(12)),hip=mid(P(23),P(24)),d=sub(hip,sh),L=len(d),sw=len(sub(P(11),P(12))),hw=len(sub(P(23),P(24)));
 if(L<h*.07||d[1]<L*.65||sw<L*.40||sw>L*1.85||hw<L*.24||hw>L*1.65)return -1;
 const ids=[11,12,13,14,15,16,23,24,25,26,27,28],vis=ids.reduce((sum,i)=>sum+v(i),0)/ids.length;
 let match=0,total=0;
 if(s){for(const i of ids){if(v(i)<.25)continue;total++;let [x,y]=P(i);const radius=Math.round(L*.05);let inside=false;for(let dy=-radius;dy<=radius&&!inside;dy+=Math.max(1,radius))for(let dx=-radius;dx<=radius;dx+=Math.max(1,radius)){let X=Math.round(x+dx),Y=Math.round(y+dy);if(X>=0&&X<w&&Y>=0&&Y<h&&s.mask[Y*w+X])inside=true}if(inside)match++}
  if(total>=5&&match/total<.58)return -1;
  if(sh[1]<s.t+s.h*.04||hip[1]>s.b-s.h*.10||L<s.h*.12)return -1;
 }
 return vis*.68+(s?match/Math.max(1,total):.75)*.32;
}
// A constrained recovery for an upright full-body silhouette, e.g. a
// back-facing subject not detected by the pose network. Distinct legs,
// head-to-foot bounds and a shoulder transition are required. No image-
// relative default is used. Do not invent points for an ambiguous crop.
function contourPose(s,w,h){
 if(!s||s.h<s.w*1.45||s.t<2||s.b>=h-2)return null;
 const H=s.h,at=f=>runs(s,w,s.t+f*H),extent=f=>{let a=at(f);return a.length?[a[0][0],a.at(-1)[1]]:null},span=a=>a?a[1]-a[0]:0;
 const heads=[.055,.075,.095].map(extent).filter(Boolean);if(heads.length<2)return null;
 const headW=median(heads.map(span));if(headW<H*.065||headW>H*.22)return null;
 let neck=null;
 for(let f=.105;f<=.20;f+=.007){const a=extent(f);if(a&&(!neck||span(a)<neck.width))neck={f,width:span(a),a}}
 if(!neck||neck.width>headW*1.15)return null;
 let shoulder=null;
 for(let f=neck.f+.025;f<=.28;f+=.007){let a=extent(f);if(a&&span(a)>headW*1.58&&span(a)<H*.43){shoulder={f,a};break}}
 if(!shoulder)return null;
 const legs=f=>{const a=at(f).filter(r=>span(r)>H*.022);return a.length===2&&a[1][0]-a[0][1]>H*.006?a:null};
 const legObservations=[];for(let f=.58;f<.91;f+=.025){let a=legs(f);if(a)legObservations.push({f,a})}
 if(legObservations.length<5)return null;
 let crotch=legObservations[0].f;for(let f=.44;f<crotch;f+=.01){if(legs(f)){crotch=f;break}}
 if(crotch<.43||crotch>.66)return null;
 const pairs=[0,1].map(i=>legObservations.map(r=>[(r.a[i][0]+r.a[i][1])/2,s.t+r.f*H]));
 const sample=(i,f)=>{let a=pairs[i].slice().sort((a,b)=>Math.abs(a[1]-(s.t+f*H))-Math.abs(b[1]-(s.t+f*H))).slice(0,3);return [median(a.map(p=>p[0])),s.t+f*H]};
 const cx=(shoulder.a[0]+shoulder.a[1])/2,sy=s.t+(shoulder.f+.025)*H,shW=span(shoulder.a)*.80,hipF=crotch-.073,hy=s.t+hipF*H;
 const upper=extent(hipF);if(!upper||span(upper)>H*.49)return null;
 const hc=(sample(0,.63)[0]+sample(1,.63)[0])/2,hipW=clamp(Math.abs(sample(0,.63)[0]-sample(1,.63)[0])*.90,H*.10,H*.22);
 if(Math.abs(hc-cx)>H*.13||hy-sy<H*.16)return null;
 let p=Array.from({length:33},()=>[cx,sy,0,0]);const set=(i,x,y,v=.56)=>p[i]=[x,y,v,0];
 for(let i=0;i<2;i++){let sign=i===0?-1:1,sh=cx+sign*shW/2,hx=hc+sign*hipW/2;
  set(11+i,sh,sy);set(23+i,hx,hy);const knee=sample(i,.72),ankle=sample(i,.925);set(25+i,...knee);set(27+i,...ankle);set(29+i,ankle[0],s.t+H*.965);set(31+i,ankle[0],s.t+H*.98);
  // Detect the exterior arms only when the silhouette supports them. Near
  // torso/hip rows also contain arms, so use the outside edge with a margin.
  let er=extent(shoulder.f+.145),wr=extent(Math.min(crotch-.015,shoulder.f+.30));
  if(er&&wr){let ex=er[i]-sign*H*.022,wx=wr[i]-sign*H*.020;set(13+i,ex,sy+H*.145,.44);set(15+i,wx,sy+H*.285,.40)}
 }
 return p;
}
// If the rear detector cannot see a face, register the already-validated
// front landmarks to the actual rear silhouette. This is a last-resort
// prior, not a fixed canvas position. Both full-person masks must agree.
function transferredPose(front,s,w,h){
 if(!front?.pose||!front.rect||front.quality<.78||!s)return null;
 const [fl,ft,fr,fb]=front.rect,FH=fb-ft+1,FW=fr-fl+1;
 if(s.h<s.w*1.30||Math.abs((s.w/s.h)/(FW/FH)-1)>.38||s.t<2||s.b>=h-2)return null;
 const v=i=>front.pose[i]?.[2]||0,P=i=>front.pose[i].slice(0,2);
 if(![11,12,23,24,25,26,27,28].every(i=>v(i)>.40)||mid(P(27),P(28))[1]-mid(P(23),P(24))[1]<FH*.30)return null;
 const p=front.pose.map(z=>[s.l+(1-(z[0]-fl)/FW)*s.w,s.t+(z[1]-ft)/FH*s.h,Math.min(.70,z[2]),z[3]]);
 // Anchor both legs to independently measured foreground runs. No leg
 // positions are borrowed from a differently posed photo.
 let observed=0;
 for(const ids of [[25,26],[27,28]]){
  const y=mid(p[ids[0]],p[ids[1]])[1],rs=runs(s,w,y).filter(r=>r[1]-r[0]>s.h*.019);
  if(rs.length!==2)continue;
  const order=ids.slice().sort((a,b)=>p[a][0]-p[b][0]);
  for(let j=0;j<2;j++){const i=order[j],cx=(rs[j][0]+rs[j][1])/2;if(Math.abs(cx-p[i][0])>s.h*.075)return null;p[i][0]=cx}
  observed++;
 }
 if(!observed)return null;
 return poseScore(p,w,h,s)>=.65?p:null
}
async function analyze(source,key="front",reference=null){
 return cached(analysisCache,key+":"+source+(key==="back"&&reference?":"+reference:""),async()=>{
  const im=await image(source,780);let s=null,skin=null,best=null,quality=-1,method="none",passes=0;
  try{const b=await ClosetteGarmentAI.personMask(im.c);s=silhouette(b?.mask,im.w,im.h);skin=b?.skin}catch(e){console.warn("Closette contour unavailable",e)}
  const evaluate=async(l,t,r,b,flip)=>{
   if(r-l<15||b-t<15)return;const c=make(r-l,b-t),g=c.getContext("2d");if(flip){g.translate(c.width,0);g.scale(-1,1)}g.drawImage(im.c,l,t,r-l,b-t,0,0,c.width,c.height);passes++;
   try{for(const p of await ClosetteGarmentFit.bodyCandidates(c)){
    const q=p.map(v=>[l+(flip?1-v[0]:v[0])*(r-l),t+v[1]*(b-t),v[2],v[3]]);
    const score=poseScore(q,im.w,im.h,s);if(score>quality){quality=score;best=q;method=flip?"mirror":l||t||r!==im.w||b!==im.h?"crop":"pose"}
   }}catch(e){console.warn("Closette pose pass",e)}
  };
  await evaluate(0,0,im.w,im.h,false);
  if(s&&(quality<.86||key==="back")){
   const xpad=s.h*.09,ypad=s.h*.04,l=Math.max(0,Math.floor(s.l-xpad)),r=Math.min(im.w,Math.ceil(s.r+xpad)),t=Math.max(0,Math.floor(s.t-ypad)),b=Math.min(im.h,Math.ceil(s.b+ypad));
   await evaluate(l,t,r,b,false);
   if(quality<.77)await evaluate(l,t,r,b,true);
  }else if(!s&&quality<.68){await evaluate(0,0,im.w,im.h,true);if(quality<.60){const dx=Math.round(im.w*.10),dy=Math.round(im.h*.035);await evaluate(dx,dy,im.w-dx,im.h-dy,false)}}
  if(quality<.64&&s){const q=contourPose(s,im.w,im.h);if(q){best=q;method="contour";quality=.64}}
  if(quality<.64&&key==="back"&&reference&&reference!==source&&s){
   try{const front=await analyze(reference,"front"),q=transferredPose(front,s,im.w,im.h);if(q){best=q;method="registered-front";quality=.66}}catch(e){console.warn("Closette rear registration",e)}
  }
  let labels=null,light=null;
  if(quality>=.60&&globalThis.ClosetteSemanticScan?.available()){
   try{const map=await ClosetteSemanticScan.request(source);labels=ClosetteSemanticScan.scaled(map,im.w,im.h);
    light=Uint8Array.from(labels,(_,i)=>(im.d[i*4]*54+im.d[i*4+1]*183+im.d[i*4+2]*19)>>8)
   }catch(e){console.warn("Body parsing unavailable",e)}
  }
  return {labels,light,w:im.w,h:im.h,pose:quality>=.60?best:null,mask:s?.mask,rect:s?[s.l,s.t,s.r,s.b]:null,skin,method,quality,passes};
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
 const src=(item.useCutout||item.fit3d)?picture(item):null,c=make(w,h),g=c.getContext("2d");g.fillStyle=item.color||"#777777";g.fillRect(0,0,w,h);
 if(src){
  const patch=await fabricPatch(src,item.color),pg=patch.getContext("2d"),px=pg.getImageData(0,0,patch.width,patch.height).data;
  let rgb=[0,0,0],n=0;for(let i=0;i<px.length;i+=4){for(let j=0;j<3;j++)rgb[j]+=px[i+j];n++}
  g.fillStyle="rgb("+rgb.map(x=>Math.round(x/Math.max(1,n))).join(",")+")";g.fillRect(0,0,w,h);
  // A low-opacity, rotated/mirrored weave preserves material without
  // turning a small swatch into prominent repeated stripes.
  g.globalAlpha=.16;g.fillStyle=g.createPattern(patch,"repeat");g.fillRect(0,0,w,h);g.globalAlpha=1;
  const noise=make(Math.max(32,Math.round(w*.5)),Math.max(32,Math.round(h*.5))),ng=noise.getContext("2d"),ni=ng.createImageData(noise.width,noise.height);let seed=197;
  for(let i=0;i<ni.data.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)|0;let v=(seed>>>24);ni.data[i]=ni.data[i+1]=ni.data[i+2]=v>128?255:0;ni.data[i+3]=Math.abs(v-128)*.10}
  ng.putImageData(ni,0,0);g.drawImage(noise,0,0,w,h)
 }
 // Small light variation gives a side/back surface, not a duplicated print.
 let shade=g.createLinearGradient(0,0,w,0);shade.addColorStop(0,"#0002");shade.addColorStop(.48,"#ffffff08");shade.addColorStop(1,"#0002");g.fillStyle=shade;g.fillRect(0,0,w,h);return c
}
async function sourceFor(item,key){
 const rec=key==="front"?item:item.garmentViews?.[key],src=picture(rec);
 if(src&&(rec?.useCutout||rec?.fit3d))return {im:await load(src),real:true,rec};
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
 const c=make(96,160),g=c.getContext("2d"),im=g.createImageData(c.width,c.height),strength=estimated?.65:.27;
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
 // Estimate the actual torso panel from the connected middle of the hem,
 // not from the outer sleeve-to-sleeve bounding box. Keep the central
 // textile coordinates steady to avoid enlarged or duplicated prints.
 const sample=[];
 for(let f=.57;f<=.96;f+=.045){
  const y=Math.min(im.h-1,Math.round(f*im.h)),runs=[];let x=0;
  while(x<im.w){while(x<im.w&&im.d[(y*im.w+x)*4+3]<115)x++;let a=x;while(x<im.w&&im.d[(y*im.w+x)*4+3]>=115)x++;if(x-a>im.w*.025)runs.push([a,x-1])}
  let central=runs.filter(r=>r[0]<im.w*.63&&r[1]>im.w*.37);
  if(central.length){let l=central[0][0],r=central.at(-1)[1];sample.push({l,r,w:r-l})}
 }
 const usable=sample.filter(q=>q.w>im.w*.20),width=median(usable.map(q=>q.w))||im.w*.67,center=median(usable.map(q=>(q.l+q.r)/2))||im.w*.5;
 let l=clamp(center-width*.51,0,im.w-1),r=clamp(center+width*.51,l+1,im.w-1);
 if(["tank","bra","dress"].includes(kind)){l=0;r=im.w-1}
 // Long sleeves often end at the same height as the hem. Exclude both
 // independently where a central panel contour could not be separated.
 if(["long","jacket"].includes(kind)&&r-l>im.w*.78){l=im.w*.19;r=im.w*.81}
 return v=>{let y=clamp(v*(im.h-1),0,im.h-1),rr=rowRange(im,y,l,r);
  if(rr&&v>.25){const pad=(r-l)*.11;return [[clamp(rr[0],l,l+pad),y],[clamp(rr[1],r-pad,r),y]]}
  return [[l,y],[r,y]]
 }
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
 const top=kind==="bra"?-.015:kind==="tank"?-.16:-.205,rows=[];
 for(let j=0;j<=32;j++){
  const v=j/32,y=mix(top,length,v),center=add(t.s,mul(t.d,t.L*y));let r=mix(baseW,hip,clamp(y,0,1));
  if(y<.08){
   // Collar and shoulder are different anatomical levels. The outer
   // silhouette descends from the collar to the rounded shoulder cap.
   const q=clamp((y-top)/(.04-top),0,1),neck=t.L*(side?.14:.158);
   r=mix(neck,r,Math.sin(q*Math.PI/2));
   rows.push(section(center,t.n,r+ease*.30));continue
  }
  if(kind==="dress"&&y>1)r*=1+(y-1)*.48;
  const max=side?r*1.25:r*1.10;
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
 const side=key==="left"||key==="right",neck=t.L*(side?.135:.155),low=t.L*(key==="back"?.075:side?.076:.145),facing=side&&t.ok(0,7,8)?Math.sign(dot(sub(t.P(0),mid(t.P(7),t.P(8))),t.n)):0,center=add(add(t.s,mul(t.d,-t.L*.205)),mul(t.n,facing*t.L*.084)),point=(x,y)=>add(center,add(mul(t.n,x),mul(t.d,y)));
 g.save();g.globalCompositeOperation="destination-out";g.beginPath();g.moveTo(...point(-neck,-t.L*.24));g.lineTo(...point(neck,-t.L*.24));g.lineTo(...point(neck,0));g.bezierCurveTo(...point(neck*.96,low*.66),...point(neck*.36,low),...point(0,low));g.bezierCurveTo(...point(-neck*.36,low),...point(-neck*.96,low*.66),...point(-neck,0));g.closePath();g.fill();g.restore()
}
const armIds=[[11,13,15],[12,14,16]];
function nearLimb(t,ids){return ids.slice().sort((a,b)=>{
 const av=a.reduce((s,i)=>s+t.p[i][2],0)/a.length,bv=b.reduce((s,i)=>s+t.p[i][2],0)/b.length,az=a.reduce((s,i)=>s+(t.p[i][3]||0),0)/a.length,bz=b.reduce((s,i)=>s+(t.p[i][3]||0),0)/b.length;
 return (Math.abs(az-bz)>.035?az-bz:bv-av)
})[0]}
function pointOnSegment(p,a,b){const d=sub(b,a),v=clamp(dot(sub(p,a),d)/(dot(d,d)||1),0,1);return {v,distance:len(sub(p,add(a,mul(d,v))))}}
function pantSource(im,real){
 let crotch=.36,split=im.w*.5;
 if(real){
  // Track the first persistent interior gap rather than assuming a central
  // pixel is the crotch; a tilted or asymmetric flat lay can move the gap.
  let found=[];
  for(let j=18;j<73;j++){let y=Math.round(im.h*j/100),rr=rowRange(im,y);if(!rr)continue;let gaps=[],x=Math.round(Math.max(rr[0]+im.w*.08,im.w*.25)),end=Math.min(rr[1]-im.w*.08,im.w*.75);
   while(x<end){while(x<end&&im.d[(y*im.w+x)*4+3]>100)x++;let a=x;while(x<end&&im.d[(y*im.w+x)*4+3]<=100)x++;if(x-a>=im.w*.013)gaps.push([a,x-1])}
   if(gaps.length){let gap=gaps.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];found.push({f:j/100,x:(gap[0]+gap[1])/2});if(found.length>=3&&found.at(-1).f-found[0].f<=.055){crotch=found[0].f;split=median(found.map(g=>g.x));break}}else found=[];
  }
 }
 return {crotch,waist:v=>{let y=clamp(v*im.h*crotch,0,im.h-1),rr=rowRange(im,y);return [[rr?.[0]??0,y],[rr?.[1]??im.w-1,y]]},leg:side=>v=>{
  let y=clamp(mix(im.h*crotch,im.h-1,v),0,im.h-1),l=side<0?0:split,r=side<0?split:im.w-1,rr=rowRange(im,y,l,r);return [[rr?.[0]??l,y],[rr?.[1]??r,y]]
 }}
}
function coordinates(a,b,c,long,v){return long?(v<.51?lerp(a,b,v/.51):lerp(b,c,(v-.51)/.49)):lerp(a,b,v)}
function pantEnd(t,knee,ankle,heel,toe){
 const d=unit(sub(ankle,knee)),heelDist=heel?dot(sub(heel,ankle),d):0,toeDist=toe?dot(sub(toe,ankle),d):0;
 return add(ankle,mul(d,clamp(Math.max(t.L*.15,heelDist*.80,toeDist*.54),t.L*.12,t.L*.31)))
}
function legRows(body,t,hip,knee,ankle,kind,key,item,heel,toe){
 let start=lerp(hip,knee,.10),short=kind==="short",end=short?lerp(hip,knee,.70):pantEnd(t,knee,ankle,heel,toe);
 const side=key==="left"||key==="right",thigh=Math.max(side?t.L*.21:t.hw*.34,t.L*.13),loose=/jogging|baggy|wide|cargo/i.test(item.category+" "+item.type+" "+item.name),ease=t.L*(loose?.063:.043),rows=[];
 for(let j=0;j<=28;j++){
  let v=j/28,p=coordinates(start,short?end:knee,end,!short,v),q=coordinates(start,short?end:knee,end,!short,Math.min(1,v+.018)),prev=coordinates(start,short?end:knee,end,!short,Math.max(0,v-.018)),n=perp(unit(sub(q,prev))),guess=thigh*mix(1,.48,v),room=ease*mix(1,.36,v);
  rows.push(contourRow(body,p,n,guess,guess*.73,guess*1.48,room))
 }
 return smooth(rows)
}
// On a profile with both legs overlapping, a pair of trousers has one
// uninterrupted side seam from the waistband to the ankle. Mapping a
// separate shorts-shaped waist panel creates a visibly false horizontal
// seam, so use a single continuous cloth surface instead.
function profilePantsRows(body,t,hip,knee,ankle,heel,toe,kind,item){
 const loose=/jogging|baggy|wide|cargo/i.test(item.category+" "+item.type+" "+item.name),end=kind==="short"?lerp(hip,knee,.70):pantEnd(t,knee,ankle,heel,toe),start=add(t.h,mul(t.d,-t.L*.25)),thigh=lerp(hip,knee,.26),stops=kind==="short"?[[0,start],[.30,hip],[.65,thigh],[1,end]]:[[0,start],[.16,hip],[.34,thigh],[.59,knee],[1,end]],
 at=v=>{for(let i=1;i<stops.length;i++)if(v<=stops[i][0])return lerp(stops[i-1][1],stops[i][1],clamp((v-stops[i-1][0])/(stops[i][0]-stops[i-1][0]),0,1));return end};
 const rows=[];
 for(let j=0;j<=65;j++){
  const v=j/65,p=at(v),n=perp(unit(sub(at(Math.min(1,v+.018)),at(Math.max(0,v-.018))))),hipR=t.L*.25,legR=t.L*(loose?.182:.148),
  guess=v<.18?mix(hipR*.86,hipR,v/.18):v<.35?mix(hipR,legR,(v-.18)/.17):mix(legR,legR*.66,(v-.35)/.65),room=t.L*(loose?.035:.024)*mix(1,.58,v);
  rows.push(contourRow(body,p,n,guess,guess*.79,guess*1.23,room))
 }return smooth(rows)
}
function bounds(c){let d=c.getContext("2d",{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data,l=c.width,r=0,t=c.height,b=0;for(let y=0;y<c.height;y+=2)for(let x=0;x<c.width;x+=2)if(d[(y*c.width+x)*4+3]>60){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}return r>l&&b>t?[l,t,r+1,b+1]:null}
// Bounded local mapping: sleeve texels never enter the torso and pant
// legs never cross. No global spline/extrapolation can fold a logo.
function sourceSleeve(im,side,long,torso){
 const inner=torso(.53)[side<0?0:1][0],start=[inner,im.h*(long?.14:.18)],points=[],step=Math.max(2,Math.round(Math.min(im.w,im.h)/90)),limit=im.h*(long?.99:.57);
 for(let y=im.h*.035;y<limit;y+=step)for(let x=side<0?0:inner+im.w*.025;x<(side<0?inner-im.w*.025:im.w);x+=step){
  let X=Math.round(x),Y=Math.round(y);if(im.d[(Y*im.w+X)*4+3]<175)continue;
  points.push({p:[X,Y],d:len(sub([X,Y],start))});
 }
 if(points.length<10)return null;
 points.sort((a,b)=>b.d-a.d);
 const far=points.slice(0,Math.max(6,Math.round(points.length*(long?.11:.23)))).map(q=>q.p);
 let end=[median(far.map(q=>q[0])),median(far.map(q=>q[1]))];end=lerp(start,end,.91);
 const dir=unit(sub(end,start)),n=perp(dir),L=len(sub(end,start));if(L<im.w*.075)return null;
 const at=p=>{let x=Math.round(p[0]),y=Math.round(p[1]);return x>=0&&x<im.w&&y>=0&&y<im.h&&im.d[(y*im.w+x)*4+3]>125};
 const max=Math.min(im.w,im.h)*(long?.14:.20);
 return v=>{
  const center=lerp(start,end,clamp(.06+v*.94,0,1)),limits=[];
  for(const sign of [-1,1]){let last=0,miss=0,hit=false;for(let d=0;d<max;d+=Math.max(1,step*.65)){const p=add(center,mul(n,sign*d));if(at(p)){last=d;hit=true;miss=0}else if(hit&&++miss>=3)break}limits.push(clamp(last,max*.16,max))}
  return [add(center,mul(n,-limits[0])),add(center,mul(n,limits[1]))];
 }
}
// Follow a visible short-sleeve reference only when pose, extent and overlap
// agree. Transfer local reference shading without copying its color or print.
function fitReference(c,body,t,label=3){
 const {w,h,labels,light}=body;if(!labels)return false;
 const ctx=c.getContext("2d"),im=ctx.getImageData(0,0,w,h),d=im.data,src=d.slice();
 let total=0,overlap=0,old=0,lo=h,hi=0;
 const queue=new Int32Array(w*h),dist=new Uint16Array(w*h);dist.fill(65535);let tail=0;
 for(let k=0;k<w*h;k++){
  if(src[k*4+3]>120){old++;queue[tail++]=k;dist[k]=0}
  if(labels[k]===label){total++;if(src[k*4+3]>120)overlap++;lo=Math.min(lo,Math.floor(k/w));hi=Math.max(hi,Math.floor(k/w))}
 }
 if(!old||overlap<old*.72||overlap<total*.74||hi-lo>t.L*(label===6?2.45:1.48)||hi-lo<t.L*(label===6?1.54:.86))return false;
 const radius=Math.round(t.L*.13);
 for(let head=0;head<tail;head++){
  const k=queue[head],x=k%w;if(dist[k]>=radius)continue;
  for(const j of [x?k-1:-1,x<w-1?k+1:-1,k-w,k+w])if(j>=0&&j<w*h&&dist[j]===65535){
   dist[j]=dist[k]+1;queue[tail++]=j;for(let a=0;a<3;a++)src[j*4+a]=src[k*4+a]
  }
 }
 const matte=make(w,h),mg=matte.getContext("2d"),m=mg.createImageData(w,h);
 for(let k=0;k<w*h;k++){
  if(labels[k]!==label||dist[k]>radius)continue;
  let sum=0,n=0;const x=k%w,y=Math.floor(k/w);
  for(let dy=-9;dy<=9;dy+=3)for(let dx=-9;dx<=9;dx+=3){
   const j=k+dy*w+dx;if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h||labels[j]!==label)continue;
   sum+=light[j];n++
  }
  const shade=clamp(1+(light[k]-sum/n)/180,.84,1.15);
  for(let a=0;a<3;a++)m.data[k*4+a]=src[k*4+a]*shade;
  m.data[k*4+3]=255;
 }
 mg.putImageData(m,0,0);ctx.clearRect(0,0,w,h);ctx.save();ctx.filter="blur(1px)";ctx.drawImage(matte,0,0);ctx.restore();ctx.drawImage(matte,0,0);return true;
}
// A photo stage, not a 3D scan. Body and all layers share one transform.
const portraits=new WeakMap();
async function studio(source,key,result,reference=null){
 const b=await analyze(source,key,reference),{w,h}=b;
 if(!b.rect||!b.mask)return result;
 let base=portraits.get(b);
 if(!base){
  const pic=await image(source,780),cut=make(w,h),ctx=cut.getContext("2d");
  const parsed=b.labels&&silhouette(b.labels,w,h);
  const mask=parsed&&Math.abs(parsed.h-(b.rect[3]-b.rect[1]))<h*.09?parsed.mask:b.mask;
  const pixels=ctx.createImageData(w,h);
  for(let k=0;k<mask.length;k++)pixels.data[4*k+3]=mask[k]?255:0;
  ctx.putImageData(pixels,0,0);
  ctx.globalCompositeOperation="source-in";ctx.drawImage(pic.c,0,0,w,h);
  const [l,t,r,bt]=bounds(cut),scale=Math.min(.91*h/(bt-t),.88*w/(r-l)),dx=(w-(r+l)*scale)/2,dy=(h-(bt+t)*scale)/2;
  const stage=make(w,h),g=stage.getContext("2d"),grad=g.createRadialGradient(w/2,h*.38,0,w/2,h*.38,h*.75);
  grad.addColorStop(0,"#fafaf9");grad.addColorStop(1,"#d4d7d4");g.fillStyle=grad;g.fillRect(0,0,w,h);
  g.save();g.translate(w/2,bt*scale+dy-2);g.scale(w*.36,h*.024);
  const shadow=g.createRadialGradient(0,0,0,0,0,1);shadow.addColorStop(0,"#23272144");shadow.addColorStop(1,"#23272100");g.fillStyle=shadow;g.fillRect(-1,-1,2,2);g.restore();
  g.drawImage(cut,dx,dy,w*scale,h*scale);
  base={stage,dx,dy,scale};portraits.set(b,base)
 }
 const {stage,dx,dy,scale}=base,canvas=make(w,h),g=canvas.getContext("2d"),boxes={};
 g.drawImage(stage,0,0);g.drawImage(result.canvas,dx,dy,w*scale,h*scale);
 for(const [id,[x,y,a,z]] of Object.entries(result.boxes))boxes[id]=[x*scale+dx/w,y*scale+dy/h,a*scale,z*scale];
 return {...result,canvas,boxes,studio:true,scale}
}
// Add subdued seams and folds only for an unobserved rear. Never copy a print.
function rearDetail(g,t,kind,item){
 if(!["tee","long","jacket","pants","short","tank"].includes(kind))return;
 g.save();g.globalCompositeOperation="source-atop";
 const bottom=["pants","short"].includes(kind),L=t.L;
 g.translate(...(bottom?t.h:t.s));g.rotate(Math.atan2(t.d[1],t.d[0])-Math.PI/2);g.scale(L,L);
 const seam=(x,y,u,v,a,b)=>{
  for(const [offset,color] of [[.006,"#ffffff24"],[0,"#11111135"]]){
   g.strokeStyle=color;g.lineWidth=.005;g.beginPath();g.moveTo(x,y+offset);g.quadraticCurveTo(u,v+offset,a,b+offset);g.stroke()
  }
 };
 if(bottom){
  seam(0,-.17,0,.03,0,.26);
  if(/jeans|denim/i.test(item.category+" "+item.name)){
   for(const s of [-1,1]){
    seam(s*.052,-.015,s*.14,-.024,s*.239,-.048);
    seam(s*.052,-.015,s*.065,.071,s*.074,.15);
    seam(s*.074,.15,s*.15,.22,s*.223,.126);
    seam(s*.223,.126,s*.23,.03,s*.239,-.048)
   }
  }
 }else seam(-.15,-.104,0,.018,.15,-.104);
 for(const s of [-1,1])for(let n=0;n<3;n++){
  const y=bottom?.29+n*.46:.64+n*.115,x=s*(bottom?.19:.31);
  const f=g.createLinearGradient(0,y-.027,0,y+.024);
  f.addColorStop(0,"#0000");f.addColorStop(.4,"#12121210");f.addColorStop(.62,"#ffffff09");f.addColorStop(1,"#0000");
  g.save();g.translate(x,y);g.rotate(s*(n%2?.18:-.19));g.translate(-x,-y);
  g.fillStyle=f;g.beginPath();g.ellipse(x,y,.13,.025,0,0,Math.PI*2);g.fill();g.restore()
 }
 g.restore()
}
async function drawPiece(body,item,key){
 const c=make(body.w,body.h),g=c.getContext("2d",{willReadFrequently:true}),kind=ClosetteGarmentFit.expectedKind(item),t=getTorso(body,key);
 if(!t)return null;
 if(kind==="pants"&&!t.ok(25,26,27,28)||kind==="short"&&!t.ok(25,26)||["shoes","sock"].includes(kind)&&!t.ok(27,28))return null;
 const {im,real,rec}=await sourceFor(item,key),side=key==="left"||key==="right",color=item.color||"#777",source=picture(rec);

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
 let approx=!real,uncertain=false;
 if(["tee","tank","long","jacket","bra","dress","jumpsuit"].includes(kind)){
  let rows=torsoRows(body,t,key,kind,item),short=kind==="tee",long=kind==="long"||kind==="jacket",a=im;
  const closed=["tee","long"].includes(kind);
  let torso=im,mapper=real?torsoSource(im,kind):rowStrip(im,0,im.w-1,0,im.h-1);
  if(real&&rec.fit3d?.format==="top"&&rec.captureMode==="worn"&&!side&&rec.fit3d?.atlas){
   a=await image(rec.fit3d.atlas,1000);torso=crop(a,0,0,Math.round(a.w/2),a.h);mapper=rowStrip(torso,0,torso.w-1,0,torso.h-1)
  }
  if(short||long){
   let arms=armIds.filter(ids=>t.ok(ids[0],ids[1])&&(!long||t.ok(ids[2])));uncertain=arms.length<(side?1:2);if(side&&arms.length>1)arms=[nearLimb(t,arms)];
   for(const ids of arms){
    const sh=t.P(ids[0]),el=t.P(ids[1]),wr=t.ok(ids[2])?t.P(ids[2]):lerp(sh,el,2),dir=unit(sub(el,sh)),guess=Math.max(t.sw*.14,t.L*.104)*(kind==="jacket"?1.20:1),which=sh[0]<t.s[0]?-1:1;
    const start=add(add(sh,mul(dir,-t.L*.15)),mul(t.n,-which*t.L*.045)),end=short?lerp(sh,el,.61):wr,rs=[];
    const at=v=>short?lerp(start,end,v):armPath(start,el,end,true,v);
    for(let j=0;j<=22;j++){const v=j/22,p=at(v),n=perp(unit(sub(at(Math.min(1,v+.025)),at(Math.max(0,v-.025))))),r=guess*mix(1,.68,v);
     const cap=short?.27:.115;rs.push(v<cap?section(p,n,r*mix(kind==="jacket"?.60:.28,1,Math.sin(v/cap*Math.PI/2))):contourRow(body,p,n,r,r*.74,r*1.20,t.L*(kind==="jacket"?.035:.023)))}
    let sleeve=im,sm=real?sourceSleeve(im,which,long,torsoSource(im,kind)):null;
    if(a!==im){let x=which<0?a.w*.5:a.w*.75;sleeve=crop(a,Math.round(x),0,Math.round(x+a.w*.25),a.h);sm=rowStrip(sleeve,0,sleeve.w-1,0,sleeve.h-1)}
    if(!sm){sleeve=backing;sm=rowStrip(backing,0,backing.w-1,0,backing.h-1)}
    fill(smooth(rs),sleeve,sm,true,"sleeve",!real);
   }
  }
  let open=false;
  if(kind==="jacket"&&real){let gaps=0;for(let j=25;j<85;j+=5){const r=mapper(j/100),x=Math.round((r[0][0]+r[1][0])/2),y=Math.round(r[0][1]);if(torso.d[(y*torso.w+x)*4+3]<90)gaps++}open=gaps>=6}
  fill(rows,torso,mapper,!open);
  collarOpening(g,t,key,item,kind);
  if(short&&!side&&!/oversize|baggy/i.test(item.name||""))fitReference(c,body,t);
 }else if(["pants","short","skirt"].includes(kind)){
  let hs=t.hs,ks=[t.P(25),t.P(26)],as=[t.ok(27)?t.P(27):lerp(hs[0],ks[0],2),t.ok(28)?t.P(28):lerp(hs[1],ks[1],2)],ps=pantSource(im,real);
  let waist=[],start=add(t.h,mul(t.d,-t.L*.25)),end=add(t.h,mul(t.d,t.L*(kind==="skirt"?1.02:.26))),guess=side?Math.max(t.L*.32,t.hw*.55):Math.max(t.hw*.57,t.L*.285);
  for(let j=0;j<=24;j++){let v=j/24,p=lerp(start,end,v),r=guess*(kind==="skirt"?mix(.87,1.30,v):mix(.84,1.06,v));waist.push(contourRow(body,p,t.n,r,r*.78,r*1.16,t.L*.027))}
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
     // Ease the separate thigh panels into the actual waistband, avoiding
     // a hard horizontal ledge at the start of either leg.
     for(let j=0;j<7;j++){
      const index=which<0?0:1,edge=waist[17][index],pt=rs[j][index];
      const excess=which*(pt[0]-edge[0]);
      if(excess>0)pt[0]-=which*excess*(1-j/7)**2;
     }
     if(body.labels){
      // Reject arm and hand pixels when estimating the outer thigh.
      const loose=/jogging|baggy|wide|cargo/i.test(item.category+" "+item.type+" "+item.name);
      for(let j=0;j<rs.length;j++){
       const pt=rs[j][which<0?0:1],y=Math.round(pt[1]),cx=Math.round(mid(...rs[j])[0]);
       if(y<0||y>=body.h||cx<0||cx>=body.w)continue;
       const leg=x=>x>=0&&x<body.w&&[6,14].includes(body.labels[y*body.w+x]);
       if(!leg(cx))continue;
       let x=cx;while(leg(x+which)&&Math.abs(x-cx)<t.L*.31)x+=which;
       const radius=Math.abs(x-cx);
       if(radius<t.L*.045||radius>t.L*.29)continue;
       const edge=x+which*t.L*(loose?.049:.025);
       if(which*(pt[0]-edge)>0)pt[0]=edge;
      }
     }
     fill(smooth(rs),im,real?ps.leg(which):rowStrip(im,0,im.w-1,0,im.h-1),true,"leg",!real)
    }
    fill(smooth(waist),im,real?ps.waist:rowStrip(im,0,im.w-1,0,im.h*.38),true,"torso",!real,true)
   }
  }
 }else{
  // Accessories use pose anchors rather than a fixed screen rectangle.
  const category=item.category||"",p=t.P,ok=t.ok;let a,b,w;
  if(["shoes","sock"].includes(kind)&&ok(27,28)){
   const ids=side?[t.p[27][2]>=t.p[28][2]?27:28]:[27,28];
   for(let id of ids){
    const an=p(id),heel=ok(id+2)?p(id+2):an,toe=ok(id+4)?p(id+4):add(an,[t.L*.15,t.L*.025]),center=mid(heel,toe);
    let L=an[0]-t.L*.125,R=an[0]+t.L*.125,T=an[1]-t.L*.035,B=Math.max(heel[1],toe[1],an[1]+t.L*.14);
    if(body.mask){
     let l=body.w,r=0,b=0;const limit=Math.max(t.L*.18,len(sub(toe,heel))*.66);
     for(let y=Math.max(0,Math.floor(an[1]));y<Math.min(body.h,Math.ceil(B+t.L*.12));y++)for(let x=Math.max(0,Math.floor(center[0]-limit));x<Math.min(body.w,Math.ceil(center[0]+limit));x++){
      if(body.mask[y*body.w+x]&&Math.abs(x-an[0])<limit){l=Math.min(l,x);r=Math.max(r,x);b=Math.max(b,y)}
     }
     if(r-l>t.L*.065&&b>an[1]){L=l-t.L*.009;R=r+t.L*.009;B=b+1}
    }
    const ww=R-L,hh=kind==="sock"?t.L*.27:B-T;if(kind==="sock")T=B-hh;
    g.save();g.beginPath();g.moveTo(L+ww*.25,T);g.quadraticCurveTo(L+ww*.5,T-t.L*.015,R-ww*.23,T);g.quadraticCurveTo(R,T+hh*.30,R,B-hh*.17);g.quadraticCurveTo(R-ww*.03,B,L+ww*.18,B);g.quadraticCurveTo(L,B,L,B-hh*.20);g.quadraticCurveTo(L,T+hh*.35,L+ww*.25,T);g.closePath();g.clip();
    g.drawImage(backing.c,0,0,backing.w,backing.h,L,T,ww,hh);
    if(real)g.drawImage(im.c,L,T,ww,hh);
    g.restore();
   }
  }else{
   if(/Mütze|Hut|Kappe/.test(category)&&ok(0,7,8)){let head=mid(p(7),p(8));a=add(head,mul(t.d,-t.L*.31));b=add(head,mul(t.d,-t.L*.045));w=Math.max(len(sub(p(7),p(8)))*1.3,t.L*.36)}
   else if(/Brille/.test(category)&&ok(2,5)){a=mid(p(2),p(5));b=add(a,mul(t.d,.07*t.L));w=t.L*.35}
   else if(/Gürtel/.test(category)){a=add(t.h,mul(t.d,-t.L*.22));b=add(a,mul(t.d,.10*t.L));w=Math.max(t.hw*1.3,t.L*.51)}
   else if(/Schal|Krawatte/.test(category)){a=add(t.s,mul(t.d,-t.L*.16));b=add(t.s,mul(t.d,t.L*.60));w=Math.max(t.sw*.72,t.L*.32)}
   else {a=add(t.h,mul(t.n,t.L*.43));b=add(a,mul(t.d,t.L*.46));w=t.L*.37}
   let q=mid(a,b),hh=len(sub(a,b));g.drawImage(im.c,q[0]-w/2,q[1]-hh/2,w,hh)
  }
 }
 if(kind==="pants"&&!side&&!/baggy|wide|oversize/i.test(item.name||""))fitReference(c,body,t,6);
 if(!real&&key==="back")rearDetail(g,t,kind,item);
 return {canvas:c,bounds:bounds(c),approx,uncertain}
}
async function render(source,key,items,adjustments={},reference=null){
 const b=await analyze(source,key,reference),c=make(b.w,b.h),g=c.getContext("2d"),boxes={},missing=[];
 if(!b.pose||!getTorso(b,key))return {canvas:c,boxes,untracked:true,missing:items.map(i=>i.id),estimated:false};
 let estimated=false,meshes=0;
 for(const i of items){
  try{
   let map=drawCache.get(b);if(!map){map=new Map();drawCache.set(b,map)}
   const rec=key==="front"?i:i.garmentViews?.[key],cacheKey=[key,i.id,i.category,i.type,i.name,i.color,picture(rec)||picture(i),rec?.fit3d?.atlas||""].join("|");
   const r=await cached(map,cacheKey,()=>drawPiece(b,i,key),10);if(!r?.bounds){missing.push(i.id);continue}
   const [l,t,rr,bb]=r.bounds,w=rr-l,h=bb-t,a=adjustments[i.id]||{},sx=clamp(Number(a.w)||1,.65,1.55),sy=clamp(Number(a.h)||1,.65,1.55),dx=clamp(Number(a.x)||0,-.30,.30)*b.w,dy=clamp(Number(a.y)||0,-.30,.30)*b.h,cx=(l+rr)/2,cy=(t+bb)/2;
   g.save();g.translate(cx+dx,cy+dy);g.scale(sx,sy);g.translate(-cx,-cy);g.drawImage(r.canvas,0,0);g.restore();
   boxes[i.id]=[(cx+dx-w*sx/2)/b.w,(cy+dy-h*sy/2)/b.h,w*sx/b.w,h*sy/b.h];estimated||=r.approx;if(r.uncertain)missing.push(i.id);if(r.mesh)meshes++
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
     if(b.labels?.[j]===13){alpha.data[j*4+3]=0;continue}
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
 return {canvas:c,boxes,untracked:false,estimated,missing,meshes,method:b.method,quality:b.quality,passes:b.passes}
}
globalThis.ClosettePhotoFit={studio,analyze,render,drawPiece,fabricSurface,sourceFor,diagnostics:{silhouette,contourPose,transferredPose,poseScore,getTorso,torsoRows,legRows,pantSource}};
})();
