/* Closette — local garment extraction from a photo of a person.
   Local neural segmentation or a user-supplied polygon, never remote inference. */
(()=>{
"use strict";
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const med=a=>a.sort((x,y)=>x-y)[a.length>>1];
const point=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
function cleanSelection(s){
 if(!s||typeof s!=="object")return null;
 if(s.tool==="auto"&&point(s.seed)){
  const bounds=Array.isArray(s.bounds)&&s.bounds.length===2&&s.bounds.every(point)?s.bounds.map(p=>p.slice()):null;
  return {tool:"auto",seed:s.seed.slice(),tolerance:clamp(Number(s.tolerance)||20,10,75),bounds};
 }
 if(s.tool==="trace"&&Array.isArray(s.points)&&s.points.length>=3&&s.points.length<=100&&s.points.every(point))return {tool:"trace",points:s.points.map(p=>p.slice())};
 return null;
}
function seedMask(data,w,h,seed,tolerance=20,bounds=null){
 if(!point(seed))throw Error("Tippe auf die Mitte des Kleidungsstücks.");
 const sx=clamp(Math.round(seed[0]*(w-1)),0,w-1),sy=clamp(Math.round(seed[1]*(h-1)),0,h-1),N=w*h;
 let left=0,right=w-1,top=0,bottom=h-1;
 if(Array.isArray(bounds)&&bounds.length===2&&bounds.every(point)){
  left=Math.floor(Math.min(bounds[0][0],bounds[1][0])*(w-1));right=Math.ceil(Math.max(bounds[0][0],bounds[1][0])*(w-1));
  top=Math.floor(Math.min(bounds[0][1],bounds[1][1])*(h-1));bottom=Math.ceil(Math.max(bounds[0][1],bounds[1][1])*(h-1));
  if(sx<left||sx>right||sy<top||sy>bottom)throw Error("Tippe innerhalb des markierten Bereichs auf die Kleidung.");
 }
 const samples=[[],[],[]],rad=Math.max(2,Math.round(Math.min(w,h)*.006));
 for(let y=Math.max(0,sy-rad);y<=Math.min(h-1,sy+rad);y++)for(let x=Math.max(0,sx-rad);x<=Math.min(w-1,sx+rad);x++){const i=(y*w+x)*4;for(let c=0;c<3;c++)samples[c].push(data[i+c])}
 const color=samples.map(med),tol=clamp(tolerance,10,75),lim=tol*tol;
 const seen=new Uint8Array(N),mask=new Uint8Array(N),q=new Int32Array(N);let head=0,tail=0;
 function add(i){
  if(seen[i])return;seen[i]=1;const x=i%w,y=(i-x)/w;if(x<left||x>right||y<top||y>bottom)return;const j=i*4;
  const r=data[j]-color[0],g=data[j+1]-color[1],b=data[j+2]-color[2],light=(r+g+b)/3;
  const chroma=((r-light)**2+(g-light)**2+(b-light)**2)/3;
  if(light*light*.49+chroma*1.35>lim)return;
  mask[i]=1;q[tail++]=i;
 }
 add(sy*w+sx);
 while(head<tail){const i=q[head++],x=i%w,y=(i-x)/w;if(x>0)add(i-1);if(x<w-1)add(i+1);if(y>0)add(i-w);if(y<h-1)add(i+w)}
 if(tail<N*.004||tail>N*.72)throw Error(tail<N*.004?"Nur eine sehr kleine Fläche erkannt. Tippe auf eine andere Stelle oder zeichne die Kontur.":"Zu viel vom Foto erkannt. Verringere die Toleranz oder zeichne die Kontur.");
 // Fill only small interior gaps, e.g. logos or fabric texture. Do not fill the background.
 const holeLimit=Math.max(8,Math.min(Math.round(tail*.025),Math.round(N*.009))),visited=new Uint8Array(N);
 for(let start=0;start<N;start++){
  if(mask[start]||visited[start])continue;
  head=0;let count=0,touches=false;visited[start]=1;q[count++]=start;
  while(head<count){const i=q[head++],x=i%w,y=(i-x)/w;if(x===0||x===w-1||y===0||y===h-1)touches=true;
   const visit=j=>{if(!mask[j]&&!visited[j]){visited[j]=1;q[count++]=j}};
   if(x>0)visit(i-1);if(x<w-1)visit(i+1);if(y>0)visit(i-w);if(y<h-1)visit(i+w);
  }
  if(!touches&&count<=holeLimit)for(let k=0;k<count;k++)mask[q[k]]=1;
 }
 return mask;
}
function polygonMask(w,h,points){
 if(!Array.isArray(points)||points.length<3||points.length>100||!points.every(point))throw Error("Markiere mindestens drei Punkte am Rand.");
 const mask=new Uint8Array(w*h),poly=points.map(([x,y])=>[x*w,y*h]);
 // Scanline even-odd polygon rasterization.
 for(let y=0;y<h;y++){const yy=y+.5,cross=[];for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[j],b=poly[i];if((a[1]>yy)!==(b[1]>yy))cross.push(a[0]+(yy-a[1])*(b[0]-a[0])/(b[1]-a[1]))}cross.sort((a,b)=>a-b);for(let i=0;i+1<cross.length;i+=2){const l=clamp(Math.ceil(cross[i]-.5),0,w),r=clamp(Math.ceil(cross[i+1]-.5),0,w);mask.fill(1,y*w+l,y*w+r)}}
 return mask;
}
function outputInfo(data,w,h,mask){
 let l=w,t=h,r=-1,b=-1,count=0,colors=[[],[],[]];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let k=y*w+x;if(!mask[k])continue;count++;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);if(x%3===0&&y%3===0)for(let c=0;c<3;c++)colors[c].push(data[k*4+c])}
 if(count<w*h*.002||r-l<4||b-t<4)throw Error("Die Auswahl ist zu klein. Markiere das ganze Kleidungsstück.");
 return {l,t,r,b,count,color:colors[0].length?"#"+colors.map(a=>med(a).toString(16).padStart(2,"0")).join(""):"#8f968a"};
}
async function extract(photo,selection,category="",options={}){
 const s=cleanSelection(selection);if(!s)throw Error("Bitte zuerst das Kleidungsstück markieren.");
 const img=await new Promise((ok,no)=>{const a=new Image();a.onload=()=>ok(a);a.onerror=()=>no(Error("Foto konnte nicht geladen werden."));a.src=photo});
 const can=document.createElement("canvas"),scale=Math.min(1,1000/Math.max(img.naturalWidth,img.naturalHeight));
 const w=can.width=Math.max(2,Math.round(img.naturalWidth*scale)),h=can.height=Math.max(2,Math.round(img.naturalHeight*scale)),ctx=can.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,w,h);
 const pixels=ctx.getImageData(0,0,w,h),a=pixels.data;
 let ai=null;
 if(s.tool==="auto"){try{ai=await ClosetteGarmentAI.segment(can,s.seed,s.bounds,category,{...options,sourcePhoto:photo})}catch(e){console.warn("Closette local AI",e);throw Error(e.message?.startsWith("Tippe")||e.message?.startsWith("KI-")||e.message?.startsWith("KI erkennt")?e.message:"KI konnte nicht starten. Versuche es erneut oder zeichne die Kontur.")}}
 const mask=ai?ai.mask:polygonMask(w,h,s.points);
 let info=outputInfo(a,w,h,mask);
 const selected=options.strictCategory?category:ai?.category||category;
 if(ai&&!options.flat&&/shirt|pullover|hoodie|bluse|hemd|^top$/i.test(selected)&&info.b-info.t>(info.r-info.l)*1.39){
  const pose=options.landmarks||await ClosetteGarmentFit.scanPose(photo,s.seed).catch(()=>null);
  const gate=ClosetteGarmentAI.poseConstraint(pose,selected,s.seed,w,h,a,null);
  if(gate){
   let removed=0;
   for(let y=info.t;y<=info.b;y++)for(let x=info.l;x<=info.r;x++){
    const k=y*w+x;if(mask[k]&&gate(x,y)<.4)removed++;
   }
   if(removed>info.count*.09&&removed<info.count*.63){
    for(let k=0;k<mask.length;k++)if((mask[k]||ai.alpha[k])&&gate(k%w,Math.floor(k/w))<.4)mask[k]=ai.alpha[k]=0;
    info=outputInfo(a,w,h,mask);
    ai.warning="Ausschnitt am Bund gekürzt. Bitte den Saum prüfen.";
   }
  }
  if(info.b-info.t>(info.r-info.l)*1.85)throw Error("KI-Auswahl enthält möglicherweise die Hose. Grenze den Bereich bis zum Saum ein.");
 }
 if(s.tool==="trace"){
   ctx.clearRect(0,0,w,h);ctx.save();ctx.beginPath();s.points.forEach(([x,y],i)=>i?ctx.lineTo(x*w,y*h):ctx.moveTo(x*w,y*h));ctx.closePath();ctx.clip();ctx.drawImage(img,0,0,w,h);ctx.restore();
 }else{
   for(let k=0;k<w*h;k++)a[k*4+3]=ai.alpha[k];
   ctx.putImageData(pixels,0,0);
 }
 const {l,t,r,b}=info,pad=Math.max(3,Math.round(Math.max(r-l,b-t)*.02)),out=document.createElement("canvas");out.width=r-l+1+pad*2;out.height=b-t+1+pad*2;
 out.getContext("2d").drawImage(can,l,t,r-l+1,b-t+1,pad,pad,r-l+1,b-t+1);
 return {photo:out.toDataURL("image/png"),color:info.color,selection:s,crop:{x:l-pad,y:t-pad,w,h},width:r-l+1,height:b-t+1,count:info.count,category:ai?.category||category,method:ai?.method||"trace",warning:ai?.warning||""};
}
globalThis.ClosetteWornScan={cleanSelection,seedMask,polygonMask,outputInfo,extract};
})();
