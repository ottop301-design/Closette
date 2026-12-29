/* Closette — local photographic material atlas. A photo supplies textile
   appearance, not an entire garment silhouette. Missing views don't copy logos. */
(()=>{
"use strict";
const keys=["front","right","back","left"],W=1024,H=768,TW=W/2,TH=H/2,VERSION=6;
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
function topTile(g,src,x,y,w,h,kind){
 const {c,p,b,atlas}=src;
 if(atlas){
  const half=Math.floor(c.width/2),body=bounds(p,0,half),left=bounds(p,half,Math.floor(c.width*.75)),right=bounds(p,Math.floor(c.width*.75),c.width);
  if(!body)return false;
  const t=torsoBox(p,body)||body;
  drawRegion(g,c,t,x,y,w*.5,h);
  drawRegion(g,c,left,x+w*.5,y,w*.25,h);drawRegion(g,c,right,x+w*.75,y,w*.25,h);
  return true;
 }
 const body=torsoBox(p,b);if(!body)return false;
 drawRegion(g,c,body,x,y,w*.5,h);
 if(!["tank","bra","dress"].includes(kind)){
  const upper=Math.round(b.t+b.h*(kind==="long"||kind==="jacket"?.90:.55)),
    L=bounds(p,b.l,Math.max(b.l+1,body.l),b.t,upper),R=bounds(p,Math.min(b.r-1,body.r),b.r,b.t,upper);
  if(L&&L.n>p.w*p.h*.012)drawRegion(g,c,L,x+w*.5,y,w*.25,h);
  if(R&&R.n>p.w*p.h*.012)drawRegion(g,c,R,x+w*.75,y,w*.25,h);
 }
 return true;
}
async function compose(item,slot,kind){
 const c=canvas(W,H),g=c.getContext("2d"),flags=[0,0,0,0];let actual=0;
 let fabric=null;
 try{fabric=await globalThis.ClosettePhotoFit?.fabricSurface(item,TW-2,TH-2)}catch{}
 for(let j=0;j<4;j++){
  const key=keys[j],v=key==="front"?record(item):item.garmentViews?.[key],x=j%2*TW,y=Math.floor(j/2)*TH;
  g.fillStyle=item.color||"#777777";g.fillRect(x,y,TW,TH);
  if(fabric)g.drawImage(fabric,x,y,TW,TH);
  if(!v?.photo)continue;
  let src=null;try{src=await sourceCanvas(v)}catch{}if(!src)continue;
  if(slot==="top"&&(key==="front"||key==="back")){
   if(topTile(g,src,x+1,y+1,TW-2,TH-2,kind)){flags[j]=1;actual++;continue}
   continue;
  }
  if(src.atlas)continue;
  if(drawRegion(g,src.c,src.b,x+1,y+1,TW-2,TH-2))actual++;
 }
 return {version:VERSION,photo:c.toDataURL("image/webp",.92),flags,count:actual,estimated:4-actual};
}
globalThis.ClosetteGarmentViews={keys,record,compose,fittedKind,VERSION,torsoBox,bounds};
})();
