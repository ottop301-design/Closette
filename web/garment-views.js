/* Four camera directions are stored individually. Compose a texture atlas
   without inventing unseen cloth. A transparent tile means no photo. */
(()=>{
"use strict";
const keys=["front","right","back","left"],W=768,H=512,TW=384,TH=256;
const photo=p=>typeof p==="string"&&/^data:image\/(?:png|jpeg|webp);base64,/.test(p)?p:"";
function record(i){return {original:photo(i.original)||photo(i.photo),photo:photo(i.photo),cutout:photo(i.cutout),useCutout:!!(i.useCutout&&i.cutout),captureMode:i.captureMode==="worn"?"worn":"flat",threshold:Number(i.threshold)||16,selection:i.selection||null,crop:i.crop||null,manualQuad:i.manualQuad||null,fit3d:i.fit3d||null,color:i.color||"#8f968a"}}
async function load(src){const i=new Image();i.src=src;await i.decode();return i}
function fittedKind(item){return item.form3d&&item.form3d!=="auto"?item.form3d:item.fit3d?.kind||ClosetteGarmentFit.expectedKind(item)}
async function compose(item,slot,kind){
 const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;const ctx=canvas.getContext("2d");
 const flags=[0,0,0,0];let used=0;
 for(let j=0;j<4;j++){
  const key=keys[j],v=key==="front"?record(item):item.garmentViews?.[key];if(!v)continue;
  let source=v.cutout&&v.useCutout?v.cutout:v.photo;if(!source)continue;
  if(slot==="top"&&kind!=="dress"&&(key==="front"||key==="back")){
   const fit=v.fit3d&&v.fit3d.kind===kind?v.fit3d:null;
   // Same kind on both faces, so e.g. a jacket never turns into a T-shirt.
   if(fit?.atlas){source=fit.atlas;flags[j]=1}
  }
  const i=await load(source),x=j%2*TW,y=Math.floor(j/2)*TH;
  // Normalize visible garment bounds into the view tile, independent of photo framing.
  const c=document.createElement("canvas");c.width=i.naturalWidth;c.height=i.naturalHeight;const g=c.getContext("2d",{willReadFrequently:true});g.drawImage(i,0,0);
  let l=0,t=0,r=c.width,b=c.height;
  if(!flags[j]&&v.cutout&&v.useCutout){const pixels=g.getImageData(0,0,c.width,c.height).data;l=c.width;t=c.height;r=0;b=0;for(let yy=0;yy<c.height;yy++)for(let xx=0;xx<c.width;xx++)if(pixels[(yy*c.width+xx)*4+3]>70){l=Math.min(l,xx);t=Math.min(t,yy);r=Math.max(r,xx+1);b=Math.max(b,yy+1)}}
  if(r<=l||b<=t)continue;
  ctx.drawImage(c,l,t,r-l,b-t,x+1,y+1,TW-2,TH-2);used++;
 }
 return used?{version:2,photo:canvas.toDataURL("image/webp",.92),flags,count:used}:null
}
globalThis.ClosetteGarmentViews={keys,record,compose,fittedKind};
})();
