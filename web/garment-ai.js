/* Closette — local MediaPipe multiclass clothing segmentation.
   The user's photo stays on this device. The pretrained network classifies
   clothes independently of color; only the selected garment is retained. */
(()=>{
"use strict";
let enginePromise=null;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]||0;
async function binary(name){
 const response=await fetch("./"+name);if(!response.ok)throw Error("KI-Modell fehlt");
 const input=atob(await response.json()),bytes=new Uint8Array(input.length);
 for(let i=0;i<input.length;i++)bytes[i]=input.charCodeAt(i);
 return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}
async function initialize(){
 const [{ImageSegmenter},wasm,model]=await Promise.all([import("./vision-bundle.js"),binary("vision-wasm.json"),binary("clothes-model.json")]);
 const url=URL.createObjectURL(new Blob([wasm],{type:"application/wasm"}));
 try{return await ImageSegmenter.createFromOptions({wasmLoaderPath:new URL("vision-wasm.js",location.href).href,wasmBinaryPath:url},{baseOptions:{modelAssetBuffer:model,delegate:"CPU"},outputCategoryMask:false,outputConfidenceMasks:true,runningMode:"IMAGE"})}
 finally{URL.revokeObjectURL(url)}
}
async function getEngine(){if(!enginePromise)enginePromise=initialize().catch(e=>{enginePromise=null;throw e});return enginePromise}
function component(p,w,h,sx,sy,limit=null){
 const [l,t,r,b]=limit||[0,0,w,h],N=w*h,out=new Uint8Array(N),queue=new Int32Array(N);
 let best=-1,distance=Infinity,rad=Math.max(5,Math.round(Math.min(w,h)*.07));
 for(let y=Math.max(t,sy-rad);y<Math.min(b,sy+rad+1);y++)for(let x=Math.max(l,sx-rad);x<Math.min(r,sx+rad+1);x++){
  const i=y*w+x,d=(x-sx)**2+(y-sy)**2;if(p[i]>=.43&&d<distance){best=i;distance=d}
 }
 if(best<0)throw Error("KI erkennt dort keine Kleidung. Tippe auf die Mitte des Stoffes.");
 let head=0,tail=0;out[best]=1;queue[tail++]=best;
 while(head<tail){const i=queue[head++],x=i%w,y=(i-x)/w;const visit=j=>{if(!out[j]&&p[j]>=.40){out[j]=1;queue[tail++]=j}};
  if(x>l)visit(i-1);if(x+1<r)visit(i+1);if(y>t)visit(i-w);if(y+1<b)visit(i+w);
 }
 return out;
}
function garmentLimit(mask,pixels,w,h,sx,sy,category){
 const tops=/T-Shirt|Top|Tanktop|Poloshirt|Langarmshirt|Pullover|Hoodie|Sweatshirt|Bluse|Hemd|Strickjacke|Sportoberteil|Unterhemd|Jacke|Blazer|Mantel|BH/i.test(category);
 const bottoms=/Lange Hose|Jeans|Leggings|Jogginghose|Kurze Hose|Sporthose|Unterhose|Rock/i.test(category);
 if(!tops&&!bottoms)return null;
 let l=w,r=0,t=h,b=0;const rows=[];
 for(let y=0;y<h;y++){let a=w,z=-1;for(let x=0;x<w;x++)if(mask[y*w+x]){a=Math.min(a,x);z=x}rows[y]=[a,z];if(z>=a){l=Math.min(l,a);r=Math.max(r,z);t=Math.min(t,y);b=Math.max(b,y)}}
 if(b<=t)return null;const span=b-t+1;
 const upper=rows.slice(t+Math.round(span*.075),t+Math.round(span*.22)).filter(([a,z])=>z>=a);
 let left=median(upper.map(a=>a[0])),right=median(upper.map(a=>a[1])),width=Math.max(1,right-left+1);
 // Only divide long connected clothing regions, such as a shirt touching trousers.
 if(span/width<1.53||span<45||!upper.length)return null;
 const x0=clamp(Math.round(left+width*.15),l,r),x1=clamp(Math.round(right-width*.15),x0+1,r),stride=Math.max(1,Math.round(width/65));
 const start=Math.max(t+Math.round(span*.46),tops?sy+Math.round(span*.02):t+1),end=Math.min(t+Math.round(span*.77),bottoms?sy-Math.round(span*.02):b-2);
 if(end<=start)return null;
 let best=-Infinity,cut=Math.round(t+.62*span);
 // Hem seam is usually a coherent horizontal contrast edge. Score bands in the
 // central torso, with a weak prior rather than a fixed pixel/crop position.
 for(let y=start;y<=end;y++){
  let sum=0,count=0;const dy=Math.max(2,Math.round(span*.009));
  for(let x=x0;x<=x1;x+=stride){
   if(!mask[(y-dy)*w+x]||!mask[(y+dy)*w+x])continue;
   const a=((y-dy)*w+x)*4,z=((y+dy)*w+x)*4;
   sum+=Math.abs(pixels[a]-pixels[z])+Math.abs(pixels[a+1]-pixels[z+1])+Math.abs(pixels[a+2]-pixels[z+2]);count++;
  }
  if(count<(x1-x0)/stride*.38)continue;
  const score=sum/(count*3)-12*Math.abs((y-t)/span-.63);
  if(score>best){best=score;cut=y}
 }
 if(!Number.isFinite(best))return null;
 const isSleeveless=/Top|Tanktop|Unterhemd/i.test(category)||width/span<.55;
 const margin=Math.max(2,Math.round(width*(isSleeveless?.012:.035)));
 if(tops)return [Math.max(0,left-margin),Math.max(0,t-3),Math.min(w,right+margin+1),Math.min(h,cut+Math.round(span*.012))];
 return [Math.max(0,l-3),Math.max(0,cut),Math.min(w,r+4),Math.min(h,b+4)];
}
async function segment(canvas,seed,bounds=null,category=""){
 const w=canvas.width,h=canvas.height,sx=clamp(Math.round(seed[0]*(w-1)),0,w-1),sy=clamp(Math.round(seed[1]*(h-1)),0,h-1);
 let limit=bounds?[Math.floor(bounds[0][0]*w),Math.floor(bounds[0][1]*h),Math.ceil(bounds[1][0]*w),Math.ceil(bounds[1][1]*h)]:null;
 if(limit&&(sx<limit[0]||sx>=limit[2]||sy<limit[1]||sy>=limit[3]))throw Error("Tippe innerhalb des markierten Bereichs auf die Kleidung.");
 const engine=await getEngine(),res=engine.segment(canvas);
 try{
  const labels=engine.getLabels(),clothing=labels.indexOf("clothes"),m=res.confidenceMasks[clothing];
  if(!m)throw Error("Das KI-Modell liefert keine Kleidungsauswahl.");
  const raw=m.getAsFloat32Array(),mw=m.width,mh=m.height,p=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const mx=clamp((x+.5)*mw/w-.5,0,mw-1),my=clamp((y+.5)*mh/h-.5,0,mh-1),ix=Math.floor(mx),iy=Math.floor(my),fx=mx-ix,fy=my-iy,ix1=Math.min(mw-1,ix+1),iy1=Math.min(mh-1,iy+1);
   p[y*w+x]=(1-fy)*((1-fx)*raw[iy*mw+ix]+fx*raw[iy*mw+ix1])+fy*((1-fx)*raw[iy1*mw+ix]+fx*raw[iy1*mw+ix1]);
  }
  let mask=component(p,w,h,sx,sy,limit);
  if(!limit){limit=garmentLimit(mask,canvas.getContext("2d").getImageData(0,0,w,h).data,w,h,sx,sy,category);if(limit&&sx>=limit[0]&&sx<limit[2]&&sy>=limit[1]&&sy<limit[3])mask=component(p,w,h,sx,sy,limit);}
  // Fill enclosed small holes, e.g. white printed logos. Preserve real openings.
  const alpha=new Uint8ClampedArray(w*h);let count=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=y*w+x;if(!mask[k])continue;count++;const t=clamp((p[k]-.22)/.42,0,1);alpha[k]=255*t*t*(3-2*t);}
  if(count<w*h*.002||count>w*h*.88)throw Error("KI-Auswahl unklar. Tippe auf die Mitte oder grenze den Bereich ein.");
  return {mask,alpha};
 }finally{res.close()}
}
globalThis.ClosetteGarmentAI={segment};
})();
