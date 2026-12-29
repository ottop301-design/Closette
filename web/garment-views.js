/* Closette — local photographic material atlas. A photo supplies textile
   appearance, not an entire garment silhouette. Missing views don't copy logos. */
(()=>{
"use strict";
const keys=["front","right","back","left"],W=1024,H=768,TW=W/2,TH=H/2,VERSION=7;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const photo=p=>typeof p==="string"&&/^data:image\/(?:png|jpeg|webp);base64,/.test(p)?p:"";
function record(i){return {original:photo(i.original)||photo(i.photo),photo:photo(i.photo),cutout:photo(i.cutout),useCutout:!!(i.useCutout&&i.cutout),captureMode:i.captureMode==="worn"?"worn":"flat",threshold:Number(i.threshold)||16,selection:i.selection||null,crop:i.crop||null,manualQuad:i.manualQuad||null,fit3d:i.fit3d||null,color:i.color||"#8f968a"}}
async function load(src){const i=new Image();i.src=src;await i.decode();return i}
function canvas(w,h){let c=document.createElement("canvas");c.width=w;c.height=h;return c}
function fittedKind(item){return item.fit3d?.kind||ClosetteGarmentFit.expectedKind(item)}
function pixels(c){const g=c.getContext("2d",{willReadFrequently:true});return {w:c.width,h:c.height,data:g.getImageData(0,0,c.width,c.height).data}}
function opaque(p,x,y){return p.data[(clamp(y,0,p.h-1)*p.w+clamp(x,0,p.w-1))*4+3]>170}
function bounds(p,x0=0,x1=p.w,y0=0,y1=p.h){
 let l=x1,t=y1,r=x0,b=y0,n=0;
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(opaque(p,x,y)){l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1);n++}
 return n>=60&&r-l>=5&&b-t>=5?{l,t,r,b,w:r-l,h:b-t,n}:null
}
const median=a=>a.length?a.sort((x,y)=>x-y)[Math.floor(a.length/2)]:0;
function torsoBox(p,b){
 const mid=(b.l+b.r)/2,rows=[];
 for(let y=Math.round(b.t+b.h*.49);y<b.t+b.h*.89;y+=Math.max(1,Math.round(b.h/40))){
  let x=clamp(Math.round(mid),b.l,b.r-1);if(!opaque(p,x,y))continue;
  let l=x,r=x;while(l>b.l&&opaque(p,l-1,y))l--;while(r<b.r-1&&opaque(p,r+1,y))r++;
  if(r-l>b.w*.20)rows.push({l,r:r+1});
 }
 if(rows.length<5)return null;
 const l=median(rows.map(r=>r.l)),r=median(rows.map(r=>r.r)),cx=(l+r)/2,span=r-l;
 let top=b.t;
 for(let y=b.t;y<b.t+b.h*.28;y++){
  let hit=0;for(let x=Math.round(cx-span*.12);x<=Math.round(cx+span*.12);x++)if(opaque(p,x,y))hit++;
  if(hit>span*.19){top=y;break}
 }
 return {l:clamp(Math.round(l-span*.025),b.l,b.r-1),r:clamp(Math.round(r+span*.025),b.l+1,b.r),t:clamp(top+Math.round(b.h*.012),b.t,b.b-1),b:b.b,cx,span};
}
function drawRegion(g,c,b,x,y,w,h){if(!b||b.r-b.l<4||b.b-b.t<4)return false;g.drawImage(c,b.l,b.t,b.r-b.l,b.b-b.t,x,y,w,h);return true}
async function sourceCanvas(v){
 const fit=v.fit3d?.version===5?v.fit3d:null;
 const verified=!!(v.cutout&&v.useCutout);
 let src=verified?(fit?.preview&&fit.confidence>=.60?fit.preview:v.cutout):v.photo;
 if(!src)return null;
 let im=await load(src),s=Math.min(1,1000/Math.max(im.naturalWidth,im.naturalHeight)),c=canvas(Math.round(im.naturalWidth*s),Math.round(im.naturalHeight*s));
 c.getContext("2d").drawImage(im,0,0,c.width,c.height);
 let p=pixels(c),b=bounds(p);if(!b||!verified&&b.n>=p.w*p.h*.99)return null;
 if(verified&&v.captureMode==="worn"&&fit?.format==="top"&&fit.coverage>=.42&&fit.sourceCoverage>=.78){
  im=await load(fit.atlas);c=canvas(im.naturalWidth,im.naturalHeight);c.getContext("2d").drawImage(im,0,0,c.width,c.height);return {c,p:pixels(c),atlas:true};
 }
 return {c,p,b,atlas:false};
}
// The front/back textile tiles use normalized panels, not the garment's
// original global silhouette. A stretched torso or leg retains its own print.
function rowRuns(p,y,l,r){
 y=clamp(Math.round(y),0,p.h-1);const runs=[];
 for(let x=Math.max(0,Math.floor(l));x<Math.min(p.w,Math.ceil(r));){if(!opaque(p,x,y)){x++;continue}let a=x;while(x<r&&x<p.w&&opaque(p,x,y))x++;if(x-a>=3)runs.push([a,x])}
 return runs
}
function rowPanel(g,src,b,x,y,w,h,mode="full"){
 const {c,p}=src;
 if(!b||b.r-b.l<4||b.b-b.t<4)return false;
 const l=b.l,r=b.r,mid=(l+r)/2;
 for(let j=0;j<h;j+=2){
  const sy=Math.min(b.b-1,b.t+(b.b-b.t)*(j+.5)/h),runs=rowRuns(p,sy,l,r);
  if(!runs.length)continue;
  let a=runs[0][0],z=runs.at(-1)[1];
  if(mode==="torso"){
   // Stay close to a consistent torso width; do not expand a tiny neckline
   // row or a logo to the whole chest.
   a=clamp(a,l,l+(r-l)*.14);z=clamp(z,r-(r-l)*.14,r);
  }
  if(mode==="left"||mode==="right"){const chosen=mode==="left"?runs.find(q=>q[0]<mid):[...runs].reverse().find(q=>q[1]>mid);if(!chosen)continue;a=chosen[0];z=chosen[1]}
  if(z-a<4)continue;g.drawImage(c,a,Math.floor(sy),z-a,Math.min(2,c.height-Math.floor(sy)),x,y+j,w,Math.min(2,h-j));
 }
 return true
}
function topPanels(src,kind){
 const {c,p,b,atlas}=src;
 if(atlas){const half=Math.floor(c.width/2),body=bounds(p,0,half),left=bounds(p,half,Math.floor(c.width*.75)),right=bounds(p,Math.floor(c.width*.75),c.width);return body?{body:torsoBox(p,body)||body,left,right,outer:body,fromAtlas:true}:null}
 const body=torsoBox(p,b);if(!body)return null;
 const upper=Math.round(b.t+b.h*(kind==="long"||kind==="jacket"?.90:.60));
 const left=bounds(p,b.l,Math.max(b.l+1,body.l),b.t,upper),right=bounds(p,Math.min(b.r-1,body.r),b.r,b.t,upper);
 return {body,left,right,outer:b,fromAtlas:false}
}
function topTile(g,src,x,y,w,h,kind){
 const panel=topPanels(src,kind);if(!panel)return null;
 if(!rowPanel(g,src,panel.body,x,y,w*.5,h,"torso"))return null;
 if(!["tank","bra","dress"].includes(kind)){rowPanel(g,src,panel.left,x+w*.5,y,w*.25,h);rowPanel(g,src,panel.right,x+w*.75,y,w*.25,h)}
 const {body,outer,left,right}=panel;
 const sleeveDrop=Math.max(left?(left.b-outer.t)/Math.max(1,body.b-body.t):0,right?(right.b-outer.t)/Math.max(1,body.b-body.t):0);
 return {bodyAspect:clamp((body.b-body.t)/Math.max(1,body.r-body.l),.55,2.4),sleeveDrop:clamp(sleeveDrop||.38,.22,1),fromAtlas:panel.fromAtlas};
}
function pantsTile(g,src,x,y,w,h){
 const {c,p,b}=src;if(!b)return null;
 const mid=(b.l+b.r)/2;let first=null,consecutive=0;const ratios=[];
 for(let j=0;j<h;j+=2){
  const v=(j+.5)/h,sy=Math.min(b.b-1,b.t+b.h*v),runs=rowRuns(p,sy,b.l,b.r);
  if(!runs.length)continue;
  const L=runs.find(q=>q[0]<mid),R=[...runs].reverse().find(q=>q[1]>mid);
  const two=L&&R&&L!==R&&R[0]-L[1]>Math.max(2,b.w*.018);
  consecutive=two?consecutive+1:0;if(first===null&&consecutive>=4&&v>.12)first=clamp(v-6/h,.16,.60);
  if(two&&v>.47&&v<.95)ratios.push([v,(L[1]-L[0]+R[1]-R[0])/(2*b.w)]);
  const a=runs[0][0],z=runs.at(-1)[1],split=two?(L[1]+R[0])/2:mid;
  const left=two?L:[a,clamp(split,a+1,z)],right=two?R:[clamp(split,a,z-1),z];
  for(const [index,q] of [left,right].entries())if(q[1]-q[0]>2)g.drawImage(c,q[0],Math.floor(sy),q[1]-q[0],Math.min(2,c.height-Math.floor(sy)),x+index*w*.5,y+j,w*.5,Math.min(2,h-j));
 }
 const upper=median(ratios.filter(r=>r[0]<.69).map(r=>r[1])),lower=median(ratios.filter(r=>r[0]>.78).map(r=>r[1]));
 return {pantsAspect:clamp(b.h/b.w,.3,4),rise:first??.29,taper:clamp(upper&&lower?lower/upper:.77,.35,1.3)}
}
async function compose(item,slot,kind){
 const c=canvas(W,H),g=c.getContext("2d"),flags=[0,0,0,0];let actual=0,shapeHint=null;
 let fabric=null;
 try{fabric=await globalThis.ClosettePhotoFit?.fabricSurface(item,TW-2,TH-2)}catch{}
 for(let j=0;j<4;j++){
  const key=keys[j],v=key==="front"?record(item):item.garmentViews?.[key],x=j%2*TW,y=Math.floor(j/2)*TH;
  g.fillStyle=item.color||"#777777";g.fillRect(x,y,TW,TH);
  if(fabric)g.drawImage(fabric,x,y,TW,TH);
  if(!v?.photo)continue;
  let src=null;try{src=await sourceCanvas(v)}catch{}
  if(!src){
   // Older flat-lay wardrobe photos may have a recoverable, uniform
   // background. Use the same verified extractor as photo try-on.
   try{const r=await globalThis.ClosettePhotoFit?.sourceFor(item,key,"raw");if(r?.real&&r.im?.c){
    const cc=r.im.c,pp=pixels(cc),bb=bounds(pp);if(bb)src={c:cc,p:pp,b:bb,atlas:false}
   }}catch{}
  }
  if(!src)continue;
  if(slot==="top"&&(key==="front"||key==="back")){
   const hint=topTile(g,src,x+1,y+1,TW-2,TH-2,kind);
   if(hint){flags[j]=1;actual++;if(key==="front"&&!hint.fromAtlas){delete hint.fromAtlas;shapeHint=hint}continue}
   continue;
  }
  if(src.atlas)continue;
  if(slot==="bottom"&&["pants","short"].includes(kind)&&(key==="front"||key==="back")){
   const hint=pantsTile(g,src,x+1,y+1,TW-2,TH-2);if(hint){flags[j]=1;actual++;if(key==="front")shapeHint=hint;continue}
  }
  if(drawRegion(g,src.c,src.b,x+1,y+1,TW-2,TH-2)){flags[j]=1;actual++}
 }
 return {version:VERSION,photo:c.toDataURL("image/webp",.92),flags,count:actual,estimated:4-actual,shapeHint};
}
globalThis.ClosetteGarmentViews={keys,record,compose,fittedKind,VERSION,torsoBox,bounds,rowRuns,topPanels,pantsTile};
})();
