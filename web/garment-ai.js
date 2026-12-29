/* Closette — local point-prompted instance mask + semantic garment prior.
   MagicTouch selects the tapped object; the clothes model rejects skin/hair
   and background. Pose-aware limits separate touching upper/lower garments.
   All pixels and prompts remain on the device. */
(()=>{
"use strict";
let enginePromise=null,touchPromise=null;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),mix=(a,b,t)=>a+(b-a)*t;
async function getEngine(){if(!enginePromise)enginePromise=ClosetteLocalAI.make("ImageSegmenter","ai-clothes.png",{outputCategoryMask:false,outputConfidenceMasks:true}).catch(e=>{enginePromise=null;throw e});return enginePromise}
async function getTouch(){if(!touchPromise)touchPromise=ClosetteLocalAI.make("InteractiveSegmenter","ai-touch.png",{outputCategoryMask:false,outputConfidenceMasks:true}).catch(e=>{touchPromise=null;throw e});return touchPromise}
function component(p,w,h,sx,sy,limit=null,threshold=.36){
 const [l,t,r,b]=limit||[0,0,w,h],N=w*h,out=new Uint8Array(N),queue=new Int32Array(N);
 let best=-1,distance=Infinity,rad=Math.max(5,Math.round(Math.min(w,h)*.07));
 for(let y=Math.max(t,sy-rad);y<Math.min(b,sy+rad+1);y++)for(let x=Math.max(l,sx-rad);x<Math.min(r,sx+rad+1);x++){
  const i=y*w+x,d=(x-sx)**2+(y-sy)**2;if(p[i]>=Math.max(threshold,.40)&&d<distance){best=i;distance=d}
 }
 if(best<0)return null;
 let head=0,tail=0;out[best]=1;queue[tail++]=best;
 while(head<tail){const i=queue[head++],x=i%w,y=(i-x)/w;const visit=j=>{if(!out[j]&&p[j]>=threshold){out[j]=1;queue[tail++]=j}};
  if(x>l)visit(i-1);if(x+1<r)visit(i+1);if(y>t)visit(i-w);if(y+1<b)visit(i+w);
 }
 return {mask:out,count:tail};
}
function resample(m,w,h,rect=null){
 const raw=m.getAsFloat32Array(),mw=m.width,mh=m.height,p=new Float32Array(w*h),[l,t,r,b]=rect||[0,0,w,h],rw=r-l,rh=b-t;
 for(let y=t;y<b;y++)for(let x=l;x<r;x++){
  const mx=clamp((x-l+.5)*mw/rw-.5,0,mw-1),my=clamp((y-t+.5)*mh/rh-.5,0,mh-1),ix=Math.floor(mx),iy=Math.floor(my),fx=mx-ix,fy=my-iy,ix1=Math.min(mw-1,ix+1),iy1=Math.min(mh-1,iy+1);
  p[y*w+x]=mix(mix(raw[iy*mw+ix],raw[iy*mw+ix1],fx),mix(raw[iy1*mw+ix],raw[iy1*mw+ix1],fx),fy)
 }
 return p;
}
async function semantic(canvas){
 const {width:w,height:h}=canvas,engine=await getEngine(),res=engine.segment(canvas);
 try{
  const labels=engine.getLabels(),clothing=labels.indexOf("clothes"),m=res.confidenceMasks[clothing];if(!m)throw Error("KI-Modell liefert keine Kleidungsauswahl.");
  const p=resample(m,w,h),skin=new Float32Array(w*h);
  for(let i=0;i<labels.length;i++)if(/hair|skin|face/i.test(labels[i])){
   let a=resample(res.confidenceMasks[i],w,h);for(let j=0;j<a.length;j++)skin[j]=Math.max(skin[j],a[j])
  }
  return {p,skin}
 }finally{res.close()}
}
// Person silhouette from the same local multi-class network. Hair, skin,
// clothing and accessories are combined only for contour measurement.
async function personMatte(canvas){
 const {width:w,height:h}=canvas,engine=await getEngine(),result=engine.segment(canvas);
 try{
  const index=engine.getLabels().findIndex(l=>/background/i.test(l));
  if(index<0||!result.confidenceMasks[index])return null;
  const p=resample(result.confidenceMasks[index],w,h);
  return Uint8ClampedArray.from(p,v=>Math.round(255*clamp((.88-v)/.76,0,1)));
 }finally{result.close()}
}
async function personMask(canvas){
 const {width:w,height:h}=canvas,engine=await getEngine(),result=engine.segment(canvas);
 try{
  const labels=engine.getLabels(),index=labels.findIndex(l=>/background/i.test(l));
  if(index<0||!result.confidenceMasks[index])return null;
  const p=resample(result.confidenceMasks[index],w,h);
  const mask=Uint8Array.from(p,v=>v<.55?1:0),skin=new Float32Array(w*h),classes=new Uint8Array(w*h),confidence=p.slice();
  // Retain the actual multiclass predictions, not just a binary silhouette.
  // Local class IDs: background 0, hair 2, body skin 12, face 1,
  // cloth 3, accessories/other 17. Pose divides limbs only later.
  let cloth=false,face=false;
  for(let i=0;i<labels.length;i++){
   if(i===index||!result.confidenceMasks[i])continue;
   const name=labels[i].toLowerCase(),id=/face/.test(name)?1:/hair/.test(name)?2:/skin/.test(name)?12:/cloth/.test(name)?3:17,a=resample(result.confidenceMasks[i],w,h);
   cloth||=id===3;face||=id===1;
   for(let j=0;j<a.length;j++){if(id===12)skin[j]=Math.max(skin[j],a[j]);if(a[j]>confidence[j]&&mask[j]){confidence[j]=a[j];classes[j]=id}}
  }
  return {mask,skin,classes:cloth&&face?classes:null};
 }finally{result.close()}
}
async function touch(canvas,seed,rect){
 const {width:w,height:h}=canvas,[l,t,r,b]=rect||[0,0,w,h],c=document.createElement("canvas");c.width=r-l;c.height=b-t;c.getContext("2d").drawImage(canvas,l,t,c.width,c.height,0,0,c.width,c.height);
 const sx=seed[0]*(w-1),sy=seed[1]*(h-1),engine=await getTouch(),res=engine.segment(c,{keypoint:{x:clamp((sx-l)/c.width,0,1),y:clamp((sy-t)/c.height,0,1)}});
 try{
  if(!res.confidenceMasks?.length)throw Error("Keine Objektauswahl.");
  // Some runtime versions expose foreground only; others also background.
  const k=Math.round(sy)*w+Math.round(sx),maps=res.confidenceMasks.map(m=>resample(m,w,h,rect));let best=null;
  for(const a of maps){const border=[a[t*w+l],a[t*w+r-1],a[(b-1)*w+l],a[(b-1)*w+r-1]].reduce((s,n)=>s+n,0)/4,score=a[k]-border*.75;if(!best||score>best.score)best={a,score}}
  return best.a
 }finally{res.close()}
}
function poseConstraint(landmarks,category,seed,w,h,pixels,touchP){
 if(!landmarks?.points)return null;const p=landmarks.points;
 const P=i=>[p[i][0]*w,p[i][1]*h],V=i=>p[i]?.[2]??0,sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],add=(a,b)=>[a[0]+b[0],a[1]+b[1]],mul=(a,n)=>a.map(v=>v*n),dot=(a,b)=>a[0]*b[0]+a[1]*b[1],norm=a=>Math.hypot(...a),mid=(a,b)=>mul(add(a,b),.5);
 const tops=/T-Shirt|Top|Tanktop|Poloshirt|Langarmshirt|Pullover|Hoodie|Sweatshirt|Bluse|Hemd|Strickjacke|Sportoberteil|Unterhemd|Jacke|Blazer|Mantel|BH|Weste/i.test(category),bottoms=/Lange Hose|Jeans|Leggings|Jogginghose|Kurze Hose|Sporthose|Unterhose|Rock|Strumpfhose/i.test(category);
 if(!tops&&!bottoms||[11,12,23,24].some(i=>V(i)<.37))return null;
 const s=mid(P(11),P(12)),hip=mid(P(23),P(24)),d=sub(hip,s),len=norm(d),width=norm(sub(P(11),P(12)));if(len<25||width<15||d[1]<.35*len)return null;
 const down=mul(d,1/len),side=[down[1],-down[0]],point=[seed[0]*w,seed[1]*h],seedT=dot(sub(point,s),down)/len;
 if(tops&&seedT>1.55||bottoms&&seedT<.60)return null;
 const outer=/jacke|mantel|blazer/i.test(category),coat=/mantel/i.test(category),lo=tops?.73:.72,hi=tops?(coat?1.85:outer?1.17:1.12):1.20;
 // Find actual waist/hem boundary along the tilted torso, favor a drop in
 // the point-prompted probability over raw color alone.
 let best={score:-Infinity,t:tops?(coat?1.55:outer?1.13:1.03):.91};
 function at(x,y){x=Math.round(x);y=Math.round(y);return x>=0&&x<w&&y>=0&&y<h?y*w+x:-1}
 for(let k=0;k<=24;k++){
  const t=mix(lo,hi,k/24);if(tops&&t<seedT+.08||bottoms&&t>seedT-.06)continue;
  let score=0,n=0;for(let j=-5;j<=5;j++){
   const center=add(add(s,mul(down,t*len)),mul(side,j*width*.061)),u=add(center,mul(down,-len*.026)),v=add(center,mul(down,len*.026)),a=at(...u),b=at(...v);if(a<0||b<0)continue;
   const color=(Math.abs(pixels[a*4]-pixels[b*4])+Math.abs(pixels[a*4+1]-pixels[b*4+1])+Math.abs(pixels[a*4+2]-pixels[b*4+2]))/(3*255);
   const dp=touchP?(tops?touchP[a]-touchP[b]:touchP[b]-touchP[a]):0;
   score+=color*.6+Math.max(0,dp)*1.5;n++
  }
  if(n<6)continue;score=score/n-.065*Math.abs(t-(tops?(coat?1.55:outer?1.09:1.02):.95));if(score>best.score)best={score,t}
 }
 // No confident seam: use the approximate anatomical boundary. Do not cut
 // long coats high at the hips and keep visible sleeves along arm segments.
 let cut=best.score>.075?best.t:tops?(coat?1.75:outer?1.10:1.07):.82;
 if(tops)cut=Math.max(cut,seedT+.09);else cut=Math.min(cut,seedT-.07);
 const arms=[];if(tops)for(const ids of [[11,13,15],[12,14,16]])for(let j=0;j<2;j++)if(V(ids[j])>.45&&V(ids[j+1])>.35)arms.push([P(ids[j]),P(ids[j+1])]);
 function distSeg(x,y,a,b){let d=sub(b,a),t=clamp(dot(sub([x,y],a),d)/(dot(d,d)||1),0,1),q=add(a,mul(d,t));return norm(sub([x,y],q))}
 return (x,y)=>{const pp=sub([x,y],s),v=dot(pp,down)/len,z=Math.abs(dot(pp,side));if(tops){
  if(v<-.24||z>width*2.7)return 0;
  if(v<=cut+.035)return 1;
  if(arms.some(([a,b])=>distSeg(x,y,a,b)<width*.19)&&z>width*.40&&v<cut+.50)return 1;
  return clamp(1-(v-cut)/.06,0,1)
 }if(/Lange Hose|Jeans|Leggings|Jogginghose/i.test(category)&&V(27)>.45&&V(28)>.45){const ankle=mid(P(27),P(28)),end=dot(sub(ankle,s),down)/len;if(v>end+.05)return 0}
 return v>=cut-.035?1:clamp((v-cut+.08)/.045,0,1)};
}
// If the clicked outer garment and the fabric visible inside it have
// clearly different appearances over several torso rows, remove the
// connected inner layer. Skip when the evidence is weak or patterned.
function separateOuter(mask,pixels,w,h,seed,landmarks,category){
 if(!/jacke|blazer|strickjacke|weste/i.test(category)||!landmarks?.points)return false;
 const L=landmarks.points;if([11,12,23,24].some(i=>L[i][2]<.55))return false;
 const mid=(a,b)=>[(a[0]+b[0])/2*w,(a[1]+b[1])/2*h],s=mid(L[11],L[12]),h0=mid(L[23],L[24]),dx=h0[0]-s[0],dy=h0[1]-s[1],len=Math.hypot(dx,dy),sw=Math.hypot((L[11][0]-L[12][0])*w,(L[11][1]-L[12][1])*h);
 if(len<20||sw<20||dy<len*.6)return false;
 const sx=Math.round(seed[0]*(w-1)),sy=Math.round(seed[1]*(h-1)),dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]),color=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||x>=w||y<0||y>=h||!mask[y*w+x])return null;const i=(y*w+x)*4;return [pixels[i],pixels[i+1],pixels[i+2]]};
 const med=cs=>[0,1,2].map(k=>{const a=cs.map(c=>c[k]).sort((a,b)=>a-b);return a[a.length>>1]});
 let samples=[];for(let y=sy-4;y<=sy+4;y++)for(let x=sx-4;x<=sx+4;x++){let c=color(x,y);if(c)samples.push(c)}
 if(samples.length<10)return false;const outer=med(samples),center=[];
 for(let t=.28;t<.90;t+=.085){let row=[];for(let n=-.12;n<=.12;n+=.06){const c=color(s[0]+dx*t+n*sw*dy/len,s[1]+dy*t-n*sw*dx/len);if(c)row.push(c)}if(row.length>=3)center.push(med(row))}
 if(center.length<5)return false;
 const inner=med(center),difference=dist(inner,outer);
 if(difference<83||center.filter(c=>dist(c,outer)>70&&dist(c,inner)<65).length<center.length*.78)return false;
 // The seed must be on an outer wing; a tap in the center likely means a
 // closed jacket or the garment itself is patterned.
 const across=((sx-s[0])*dy-(sy-s[1])*dx)/len/sw;if(Math.abs(across)<.11)return false;
 let candidates=new Uint8Array(mask.length),number=0,all=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=y*w+x;if(!mask[i])continue;all++;let t=((x-s[0])*dx+(y-s[1])*dy)/(len*len),n=Math.abs(((x-s[0])*dy-(y-s[1])*dx)/len/sw);if(t<.12||t>1.17||n>.54)continue;const c=[pixels[i*4],pixels[i*4+1],pixels[i*4+2]];if(dist(c,inner)+24<dist(c,outer)&&dist(c,inner)<Math.max(58,difference*.60)){candidates[i]=1;number++}}
 if(number<all*.09||number>all*.53)return false;
 // Only remove inner-layer pixels connected to the center of the torso.
 const q=new Int32Array(mask.length);let head=0,tail=0;for(let t=.20;t<1.08;t+=.04){let x=Math.round(s[0]+t*dx),y=Math.round(s[1]+t*dy),i=y*w+x;if(x>=0&&x<w&&y>=0&&y<h&&candidates[i]===1){candidates[i]=2;q[tail++]=i}}
 while(head<tail){const i=q[head++],x=i%w,y=(i-x)/w;const add=j=>{if(candidates[j]===1){candidates[j]=2;q[tail++]=j}};if(x>0)add(i-1);if(x<w-1)add(i+1);if(y>0)add(i-w);if(y<h-1)add(i+w)}
 if(tail<all*.08)return false;
 // Fill the inner fabric's row spans, including its dark checks/buttons.
 // Preserve gaps between distinct outer wings and the remaining shoulders.
 const spans=[];for(let y=0;y<h;y++){let l=w,r=-1;for(let x=0;x<w;x++)if(candidates[y*w+x]){l=Math.min(l,x);r=Math.max(r,x)}spans.push(r-l>=sw*.11?[l,r]:null)}
 for(let y=0;y<h;y++){
  let row=spans[y];if(!row){let a=null,b=null;for(let j=1;j<=Math.max(3,Math.round(len*.07));j++){if(!a&&spans[y-j])a=spans[y-j];if(!b&&spans[y+j])b=spans[y+j];if(a&&b)break}if(a&&b)row=[Math.round((a[0]+b[0])/2),Math.round((a[1]+b[1])/2)]}
  if(row)for(let x=row[0];x<=row[1];x++)mask[y*w+x]=0;
 }
 for(let i=0;i<tail;i++)mask[q[i]]=0;
 return true;
}
function closeSmallHoles(mask,w,h,count){
 const N=w*h,visited=new Uint8Array(N),q=new Int32Array(N),limit=Math.max(8,Math.min(Math.round(count*.018),Math.round(N*.004)));
 for(let start=0;start<N;start++){
  if(mask[start]||visited[start])continue;let head=0,tail=1,border=false;visited[start]=1;q[0]=start;
  while(head<tail){let i=q[head++],x=i%w,y=(i-x)/w;if(x===0||x===w-1||y===0||y===h-1)border=true;const add=j=>{if(!mask[j]&&!visited[j]){visited[j]=1;q[tail++]=j}};if(x>0)add(i-1);if(x<w-1)add(i+1);if(y>0)add(i-w);if(y<h-1)add(i+w)}
  if(!border&&tail<=limit)for(let k=0;k<tail;k++)mask[q[k]]=1
 }
}
function refine(mask,p,skin,pixels,w,h){
 // Preserve original resolution. Only refine a narrow band around boundaries
 // using nearby similarly colored pixels, instead of blurring the whole mask.
 const alpha=new Uint8ClampedArray(w*h),N=w*h;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;
  if(!mask[i])continue;
  const edge=x===0||x===w-1||y===0||y===h-1||!mask[i-1]||!mask[i+1]||!mask[i-w]||!mask[i+w];
  if(!edge){alpha[i]=255;continue}
  let a=0,z=0;
  for(let yy=Math.max(0,y-2);yy<=Math.min(h-1,y+2);yy++)for(let xx=Math.max(0,x-2);xx<=Math.min(w-1,x+2);xx++){
   let k=yy*w+xx,j=k*4,l=i*4,delta=(Math.abs(pixels[j]-pixels[l])+Math.abs(pixels[j+1]-pixels[l+1])+Math.abs(pixels[j+2]-pixels[l+2]))/3,weight=1/(1+delta*.14+((xx-x)**2+(yy-y)**2)*.40);a+=weight*mask[k];z+=weight
  }
  alpha[i]=Math.round(255*clamp(.24+.76*a/Math.max(z,.0001),0,1));
 }
 return alpha
}
// Join only narrow gaps inside the predicted fabric when source pixels
// match both sides. A real hole between legs or an open jacket usually
// contains background/skin with a different color: leave that untouched.
function repairInstanceSeams(mask,pixels,w,h){
 const result=mask.slice(),limit=Math.max(2,Math.min(22,Math.round(Math.min(w,h)*.030)));
 function line(start,step,length){
  let x=0;while(x<length){while(x<length&&!mask[start+x*step])x++;while(x<length&&mask[start+x*step])x++;const a=x;while(x<length&&!mask[start+x*step])x++;
   const gap=x-a;if(a===0||x===length||gap===0||gap>limit)continue;
   const lo=(start+(a-1)*step)*4,hi=(start+x*step)*4;let good=0;
   for(let j=a;j<x;j++){const k=(start+j*step)*4,t=(j-a+1)/(gap+1);let diff=0;for(let c=0;c<3;c++)diff+=Math.abs(pixels[k+c]-(pixels[lo+c]*(1-t)+pixels[hi+c]*t));
    if(diff/3<=32&&pixels[k+3]>100)good++}
   if(good/gap>=.84)for(let j=a;j<x;j++)result[start+j*step]=1;
  }
 }
 for(let y=0;y<h;y++)line(y*w,1,w);for(let x=0;x<w;x++)line(x,w,h);
 mask.set(result);
}
async function segment(canvas,seed,bounds=null,category="",options={}){
 const w=canvas.width,h=canvas.height,sx=clamp(Math.round(seed[0]*(w-1)),0,w-1),sy=clamp(Math.round(seed[1]*(h-1)),0,h-1),N=w*h;
 let rect=bounds?[clamp(Math.floor(bounds[0][0]*w),0,w-1),clamp(Math.floor(bounds[0][1]*h),0,h-1),clamp(Math.ceil(bounds[1][0]*w),1,w),clamp(Math.ceil(bounds[1][1]*h),1,h)]:null;
 if(rect&&(sx<rect[0]||sx>=rect[2]||sy<rect[1]||sy>=rect[3]))throw Error("Tippe innerhalb des markierten Bereichs auf die Kleidung.");
 const pixels=canvas.getContext("2d",{willReadFrequently:true}).getImageData(0,0,w,h).data;
 // Native clothing instances work on laid-out and worn garments.
 // Prefer the clicked garment rather than extracting the entire person.
 if(!options.semanticLabel&&globalThis.ClosetteInstanceScan?.available()){
  try{
   const instances=await ClosetteInstanceScan.request(options.sourcePhoto||canvas.toDataURL("image/jpeg",.92));
   const result=ClosetteInstanceScan.select(instances,w,h,seed,bounds,category,{strict:!!options.strictCategory});
   if(result){
    if(!options.flat&&globalThis.ClosetteSemanticScan?.available()){
     try{
      const map=options.semanticMap||await ClosetteSemanticScan.request(options.sourcePhoto||canvas.toDataURL("image/jpeg",.92)),ids=ClosetteSemanticScan.scaled(map,w,h),expected=ClosetteSemanticScan.categoryLabels(result.category);
      const chosen=ClosetteInstanceScan.separateLayers(result.mask,ids,w,h,seed,ClosetteSemanticScan.categoryLabels(category),options.strictCategory);
      if(chosen<0)throw Error("Tippe auf die gewählte Kategorie oder ändere sie.");
      if(chosen>0){
       if(!expected.includes(chosen))result.category=({3:"T-Shirt",5:"Rock",6:"Lange Hose"})[chosen];
       result.warning="Andere Kleidung wurde entfernt. Bitte Bund und verdeckte Stellen prüfen.";
      }
      let total=0,agree=0;for(let i=0;i<N;i++)if(result.mask[i]){total++;if(expected.includes(ids[i]))agree++}
      // Semantic parsing is complementary: only use it if the two models
      // actually agree, and remove confidently exposed skin/hair and other garments.
      if(total&&agree/total>.62){
       for(let i=0;i<N;i++)if(result.mask[i]&&[1,2,12,13,14,16].includes(ids[i]))result.mask[i]=0;
       // Recover missed sleeves or trouser fragments only when the semantic
       // piece agrees closely and is not an outer layer over another shirt.
       if(!result.kind.endsWith("_outwear")){
        try{const sem=ClosetteSemanticScan.select(map,w,h,seed,bounds,result.category,{strict:true});let n=0,o=0;for(let i=0;i<N;i++)if(sem.mask[i]){n++;if(result.mask[i])o++}
         if(n>0&&o>=n*.73&&o>=total*.75&&n<=total*1.35)for(let i=0;i<N;i++)if(sem.mask[i])result.mask[i]=1;
        }catch{}
       }
      }
     }catch(e){if(e.message?.startsWith("Tippe"))throw e;console.warn("Closette semantic refinement",e)}
    }
    if(options.flat)repairInstanceSeams(result.mask,pixels,w,h);
    result.alpha=refine(result.mask,null,null,pixels,w,h);return result;
   }
  }catch(e){if(e.message?.startsWith("Tippe"))throw e;console.warn("Closette instance scan",e)}
 }
 // Prefer actual learned semantic garment classes for worn clothes. This
 // removes unrelated clothing and skin even when they share the same color.
 // The interactive model may isolate an outer layer, but can never add skin
 // or a different semantic garment to the semantic result.
 if(!options.flat&&globalThis.ClosetteSemanticScan?.available()&&(!options.strictCategory||ClosetteSemanticScan.categoryLabels(category).length)){
  try{const map=options.semanticMap||await ClosetteSemanticScan.request(options.sourcePhoto||canvas.toDataURL("image/jpeg",.92));
  const result=ClosetteSemanticScan.select(map,w,h,seed,bounds,category,{strict:!!options.strictCategory,label:options.semanticLabel??null});
  if(result.label===3&&!options.semanticLabel&&/jacke|blazer|mantel|strickjacke|weste/i.test(category)){
   try{
    const ts=await touch(canvas,seed,rect),sx0=Math.round(seed[0]*(w-1)),sy0=Math.round(seed[1]*(h-1));
    const comp=component(ts,w,h,sx0,sy0,rect,.50);
    if(comp){
     let overlap=0,total=0;for(let i=0;i<N;i++){total+=result.mask[i];if(result.mask[i]&&comp.mask[i])overlap++}
     // Confident partial object only. Never remove most of an outer layer
     // because the interactive model merely selected a logo or a sleeve.
     if(overlap>=total*.42&&overlap<=total*.90&&overlap>=comp.count*.83){
      for(let i=0;i<N;i++)result.mask[i]&=comp.mask[i];
      result.warning="KI hat die sichtbare äußere Schicht eingegrenzt. Bitte beide Ärmel und offene Kanten prüfen.";
     }
    }
   }catch{}
  }
  result.alpha=refine(result.mask,null,null,pixels,w,h);
  return result;
  }catch(e){if(options.semanticLabel)throw e;console.warn("Closette native semantic scan",e)}
 }
 let ts=null,sp=null,skin=null,landmarks=options.landmarks||null;
 // Interactive segmentation works on floor photos as well as people.
 try{ts=await touch(canvas,seed,rect)}catch(e){console.warn("Closette object AI",e)}
 if(!options.flat&&!landmarks&&options.sourcePhoto&&globalThis.ClosetteGarmentFit){
  try{landmarks=await ClosetteGarmentFit.scanPose(options.sourcePhoto,seed)}catch{}
 }
 if(!options.flat)try{const sem=await semantic(canvas);sp=sem.p;skin=sem.skin}catch(e){console.warn("Closette semantic AI",e)}
 if(!ts&&!sp)throw Error("KI konnte nicht starten. Bitte versuche es erneut oder zeichne die Kontur.");
 const semComp=sp?component(sp,w,h,sx,sy,rect,.40):null,touchComp=ts?component(ts,w,h,sx,sy,rect,.48):null;
 let useTouch=!!(touchComp&&touchComp.count>=Math.max(30,N*.0015)&&touchComp.count<N*.87);
 const accessory=/schuh|sock|tasche|gürtel|schal|hut|mütze|brille|schmuck|handschuh/i.test(category);
 if(!options.flat&&sp&&touchComp&&semComp&&!accessory){
  // If the point model captured a person as a whole, its overlap with the
  // semantic garment will be low. Keep the semantic mask and anatomical gate.
  let overlap=0;for(let i=0;i<N;i++)if(touchComp.mask[i]&&sp[i]>.32)overlap++;
  if(overlap/touchComp.count<.26||touchComp.count<semComp.count*.12)useTouch=false
 }
 const candidateGate=!options.flat&&landmarks?poseConstraint(landmarks,category,seed,w,h,pixels,useTouch?ts:null):null;
 // A clean instance mask has priority over guessed waist position. Impose
 // the anatomical gate only if much of the selected object crosses it.
 let gatedFraction=0;
 if(candidateGate&&touchComp){for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(touchComp.mask[y*w+x]&&candidateGate(x,y)<.4)gatedFraction++;gatedFraction/=touchComp.count}
 const gate=!useTouch||gatedFraction>.045?candidateGate:null;
 let p=new Float32Array(N);for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let i=y*w+x,t=ts?.[i]??0,s=sp?.[i]??0,skinP=skin?.[i]??0,v;
  if(useTouch){
   v=options.flat||accessory||!sp?t:Math.min(t,Math.max(s,.16)+.40);
   if(!options.flat&&!accessory&&skinP>.38&&skinP>s*.9)v*=.08;
  }else {v=s;if(skinP>.38&&skinP>s*.9)v*=.08}
  if(gate){const k=gate(x,y);v*=k}
  p[i]=v
 }
 let selected=component(p,w,h,sx,sy,rect,useTouch?.44:.40);
 // The semantic network can disagree on a patterned or partly covered
 // garment. If combining masks lost the selected object, keep the prompt
 // result instead of returning an empty selection (but warn on ambiguity).
 if(!selected&&useTouch&&touchComp&&!gate){selected=touchComp;p=ts}
 if(!selected&&!options.flat&&semComp&&!gate){selected=semComp;p=sp;useTouch=false}
 if(!selected||selected.count<N*.0015||selected.count>N*.88)throw Error("KI-Auswahl unklar. Tippe auf die Mitte oder grenze den Bereich ein.");
 closeSmallHoles(selected.mask,w,h,selected.count);
 const separated=!options.flat&&separateOuter(selected.mask,pixels,w,h,seed,landmarks,category);
 return {mask:selected.mask,alpha:refine(selected.mask,p,skin,pixels,w,h),method:useTouch?"object":"semantic",warning:separated?"Kontrastierende Innenschicht entfernt. Bitte prüfe die offenen Kanten.":!useTouch&&!options.flat?"KI konnte das einzelne Teil nicht eindeutig vom Rest trennen. Prüfe die Kanten.":""};
}
globalThis.ClosetteGarmentAI={segment,poseConstraint,component,personMask,personMatte};
})();
