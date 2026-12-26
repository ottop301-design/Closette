/* Each view is normalized independently, then mapped to the matching side of
   a common category-specific mesh. Missing views use an estimated cloth surface, never mirrored logos. */
(()=>{
"use strict";
const keys=["front","right","back","left"],W=768,H=512,TW=384,TH=256;
const photo=p=>typeof p==="string"&&/^data:image\/(?:png|jpeg|webp);base64,/.test(p)?p:"";
function record(i){return {original:photo(i.original)||photo(i.photo),photo:photo(i.photo),cutout:photo(i.cutout),useCutout:!!(i.useCutout&&i.cutout),captureMode:i.captureMode==="worn"?"worn":"flat",threshold:Number(i.threshold)||16,selection:i.selection||null,crop:i.crop||null,manualQuad:i.manualQuad||null,fit3d:i.fit3d||null,color:i.color||"#8f968a"}}
async function load(src){const i=new Image();i.src=src;await i.decode();return i}
function fittedKind(item){return item.fit3d?.kind||ClosetteGarmentFit.expectedKind(item)}
async function compose(item,slot,kind){
 const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;const ctx=canvas.getContext("2d");
 const flags=[0,0,0,0];let used=0,actual=0;
 for(let j=0;j<4;j++){
  const key=keys[j],v=key==="front"?record(item):item.garmentViews?.[key],x=j%2*TW,y=Math.floor(j/2)*TH;
  if(!v?.photo){const fabric=await ClosettePhotoFit.fabricSurface(item,TW-2,TH-2);ctx.drawImage(fabric,x+1,y+1);used++;continue}
  actual++;
  let source=v.cutout&&v.useCutout?v.cutout:v.photo;if(!source)continue;
  const fit=v.fit3d?.version===5?v.fit3d:null;
  if(fit?.format==="top"&&slot==="top"&&(key==="front"||key==="back")){
   source=fit.atlas;flags[j]=1;
  }else if(fit?.format==="flat"&&fit.atlas)source=fit.atlas;else if(fit?.preview)source=fit.preview;
  const i=await load(source);
  const c=document.createElement("canvas");c.width=i.naturalWidth;c.height=i.naturalHeight;const g=c.getContext("2d",{willReadFrequently:true});g.drawImage(i,0,0);
  let l=0,t=0,r=c.width,b=c.height;
  if(!flags[j]&&(fit||v.cutout&&v.useCutout)){const p=g.getImageData(0,0,c.width,c.height).data;l=c.width;t=c.height;r=0;b=0;for(let yy=0;yy<c.height;yy++)for(let xx=0;xx<c.width;xx++)if(p[(yy*c.width+xx)*4+3]>70){l=Math.min(l,xx);t=Math.min(t,yy);r=Math.max(r,xx+1);b=Math.max(b,yy+1)}}
  if(r<=l||b<=t)continue;
  ctx.drawImage(c,l,t,r-l,b-t,x+1,y+1,TW-2,TH-2);used++;
 }
 return used?{version:5,photo:canvas.toDataURL("image/webp",.92),flags,count:actual,estimated:4-actual}:null
}
globalThis.ClosetteGarmentViews={keys,record,compose,fittedKind};
})();
