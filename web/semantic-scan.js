/* Closette — local trained 18-class garment parser. No uploads, no inferred hidden cloth.
   All coordinates refer to the un-cropped original photo. */
(function(root){
"use strict";
const LABELS={3:["top","T-Shirt"],4:["dress","Kleid"],5:["skirt","Rock"],6:["bottom","Lange Hose"],7:["belt","Gürtel"],8:["bag","Tasche"],9:["hat","Mütze & Hut"],10:["scarf","Schal"],11:["glasses","Brille"],15:["shoe","Schuhe"],17:["jewelry","Schmuck"]};
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
function available(bridge=root.NativeUpdate){try{return typeof bridge?.scanGarmentMap==="function"&&bridge.garmentParserReady()===true}catch{return false}}
function categoryLabels(category){
 if(!category)return [];
 if(/schuh/i.test(category))return [15];
 if(/mütze|hut/i.test(category))return [9];
 if(/schal|krawatte/i.test(category))return [10];
 if(/gürtel/i.test(category))return [7];
 if(/tasche/i.test(category))return [8];
 if(/brille/i.test(category))return [11];
 if(/schmuck/i.test(category))return [17];
 if(/kleid|jumpsuit|overall/i.test(category)&&!/arbeitskleidung/i.test(category))return [4];
 if(/rock/i.test(category))return [5];
 if(/hose|jeans|leggings|strumpfhose/i.test(category))return [6];
 if(/shirt|top|pullover|hoodie|sweat|bluse|hemd|strick|jacke|blazer|mantel|weste|bh/i.test(category))return [3];
 return [];
}
function decode(encoded,w,h){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||w>1200||h>1200||typeof encoded!=="string"||encoded.length>2000000)throw Error("Ungültige KI-Maske.");
 let labels;
 if(encoded.startsWith("rle:")){
  const bytes=atob(encoded.slice(4));if(bytes.length%3)throw Error("Unvollständige KI-Maske.");
  labels=new Uint8Array(w*h);let pos=0;
  for(let i=0;i<bytes.length;i+=3){const id=bytes.charCodeAt(i),n=bytes.charCodeAt(i+1)*256+bytes.charCodeAt(i+2);if(id>17||n<1||pos+n>labels.length)throw Error("Ungültige KI-Maske.");labels.fill(id,pos,pos+n);pos+=n}
  if(pos!==labels.length)throw Error("Unvollständige KI-Maske.");
 }else{const binary=atob(encoded);if(binary.length!==w*h)throw Error("Unvollständige KI-Maske.");labels=Uint8Array.from(binary,c=>c.charCodeAt(0));}
 if(labels.some(n=>n>17))throw Error("Ungültige KI-Klassen.");return {width:w,height:h,labels}
}
let active=null,cache=null,serial=0;
function receive(token,message,encoded,w,h,ms){
 if(active?.token!==token)return;
 const a=active;active=null;clearTimeout(a.timer);
 if(!encoded){a.reject(Error(message||"Lokale KI-Freistellung fehlgeschlagen."));return}
 try{const map=decode(encoded,w,h);map.elapsed=Number(ms)||0;cache={key:a.key,map};a.resolve(map)}catch(e){a.reject(e)}
}
function request(photo,bridge=root.NativeUpdate){
 if(!available(bridge))return Promise.resolve(null);
 if(typeof photo!=="string"||!/^data:image\/(?:png|jpeg|webp);base64,/.test(photo)||photo.length>8*1024*1024)return Promise.reject(Error("Ungültiges Foto."));
 if(cache?.key===photo)return Promise.resolve(cache.map);
 if(active?.key===photo)return active.promise;
 if(active)return Promise.reject(Error("Die lokale KI analysiert noch ein anderes Foto. Versuche es gleich erneut."));
 cache=null;
 const token="scan_"+Date.now()+"_"+(++serial);
 let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});
 const timer=setTimeout(()=>{if(active?.token===token){active=null;reject(Error("Die lokale Analyse dauert zu lange. Bitte erneut versuchen."))}},30000);
 active={key:photo,token,timer,promise,resolve,reject};
 try{if(bridge.scanGarmentMap(token,photo)!==true)throw Error("KI ist beschäftigt. Bitte gleich erneut versuchen.")}catch(e){clearTimeout(timer);active=null;reject(e)}
 return promise;
}
function clear(){cache=null;if(active){const a=active;active=null;clearTimeout(a.timer);a.reject(Error("Analyse beendet."))}}
function scaled(map,w,h){
 if(map.width===w&&map.height===h)return map.labels;
 const a=new Uint8Array(w*h),sw=map.width,sh=map.height;
 for(let y=0;y<h;y++){const yy=Math.min(sh-1,Math.floor((y+.5)*sh/h));for(let x=0;x<w;x++)a[y*w+x]=map.labels[yy*sw+Math.min(sw-1,Math.floor((x+.5)*sw/w))]}
 return a;
}
// Discard isolated one-pixel predictions and accidental fragments. Keep paired
// footwear and substantial occluded cloth regions, never synthesize missing cloth.
function components(mask,w,h){
 const seen=new Uint8Array(mask.length),q=new Int32Array(mask.length),parts=[];
 for(let i=0;i<mask.length;i++){
  if(!mask[i]||seen[i])continue;
  let head=0,tail=1,l=w,t=h,r=-1,b=-1;q[0]=i;seen[i]=1;
  while(head<tail){const k=q[head++],x=k%w,y=(k-x)/w;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
   const visit=j=>{if(mask[j]&&!seen[j]){seen[j]=1;q[tail++]=j}};
   if(x>0)visit(k-1);if(x+1<w)visit(k+1);if(y>0)visit(k-w);if(y+1<h)visit(k+w)
  }
  parts.push({pixels:q.slice(0,tail),count:tail,l,t,r,b});
 }
 return parts.sort((a,b)=>b.count-a.count);
}
function cleanMask(mask,w,h,id,sx,sy){
 const parts=components(mask,w,h);if(!parts.length)return {mask,parts:[],count:0};
 let main=parts.find(p=>p.pixels.some(k=>k===sy*w+sx))||parts[0];
 const paired=[11,15].includes(id),range=Math.max(main.r-main.l,main.b-main.t);
 const kept=parts.filter(p=>p===main||p.count>=Math.max(14,main.count*(paired?.025:.075))&&
   Math.max(0,p.l-main.r,main.l-p.r,p.t-main.b,main.t-p.b)<Math.max(12,range*(paired?2.3:.38)));
 mask.fill(0);let count=0;for(const p of kept){count+=p.count;for(const k of p.pixels)mask[k]=1}
 return {mask,parts:kept,count}
}
function select(map,w,h,seed,bounds,category,{strict=false,label:explicit=null}={}){
 const labels=scaled(map,w,h),sx=clamp(Math.round(seed[0]*(w-1)),0,w-1),sy=clamp(Math.round(seed[1]*(h-1)),0,h-1);
 const rect=bounds?[clamp(Math.floor(bounds[0][0]*w),0,w-1),clamp(Math.floor(bounds[0][1]*h),0,h-1),clamp(Math.ceil(bounds[1][0]*w),1,w),clamp(Math.ceil(bounds[1][1]*h),1,h)]:[0,0,w,h];
 const [l,t,r,b]=rect;if(sx<l||sx>=r||sy<t||sy>=b)throw Error("Tippe innerhalb des markierten Bereichs auf die Kleidung.");
 const expected=categoryLabels(category),allowed=id=>LABELS[id]&&(explicit===null?id>0:id===explicit)&&(!strict||!expected.length||expected.includes(id));
 let id=labels[sy*w+sx];if(!allowed(id)){
  let best=Infinity,rad=Math.max(2,Math.round(Math.min(w,h)*.018));id=0;
  for(let y=Math.max(t,sy-rad);y<Math.min(b,sy+rad+1);y++)for(let x=Math.max(l,sx-rad);x<Math.min(r,sx+rad+1);x++){const d=(x-sx)**2+(y-sy)**2,v=labels[y*w+x];if(d<best&&allowed(v)){best=d;id=v}}
  if(!id)throw Error("KI erkennt an dieser Stelle kein passendes Kleidungsstück. Tippe auf die sichtbare Stofffläche oder ändere die Kategorie.");
 }
 // Extract only the model's visible class. Preserve holes and disconnected paired
 // items (e.g. shoes or two pant legs). Never fill hidden garment under an arm.
 const mask=new Uint8Array(w*h),alpha=new Uint8ClampedArray(w*h);let count=0,x0=w,y0=h,x1=-1,y1=-1;
 for(let y=t;y<b;y++)for(let x=l;x<r;x++){const i=y*w+x;if(labels[i]!==id)continue;mask[i]=1;count++;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}
 const cleaned=cleanMask(mask,w,h,id,sx,sy);count=cleaned.count;
 if(count<Math.max(32,w*h*.001)||count>w*h*.88||x1-x0<3||y1-y0<3)throw Error("KI-Auswahl nicht eindeutig. Bitte das Teil gezielt markieren.");
 for(let i=0;i<mask.length;i++)if(mask[i])alpha[i]=255;
 return {mask,alpha,label:id,category:expected.includes(id)?category:LABELS[id][1],method:"native-semantic",warning:id===3?"KI erkennt sichtbare Oberbekleidung. Bei mehreren Schichten die Auswahl prüfen; verdeckter Stoff wird nicht erfunden.":"KI erkennt sichtbare Stoffflächen. Prüfe die Kanten und fehlende verdeckte Bereiche."};
}
function regions(map){
 const {width:w,height:h,labels}=map,regions=[];
 for(const [key,[id,category]] of Object.entries(LABELS)){
  const label=Number(key);let count=0,l=w,t=h,r=-1,b=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(labels[y*w+x]===label){count++;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
  if(count<Math.max(32,w*h*.0015)||r-l<3||b-t<3)continue;
  const mask=Uint8Array.from(labels,v=>v===label?1:0),parts=components(mask,w,h),main=parts[0];
  if(!main||main.count<Math.max(32,w*h*.0015))continue;
  // Do not propose severely interrupted fragments as ready wardrobe pieces.
  const paired=[11,15].includes(label);
  if(!paired&&main.count<count*.46)continue;
  if(main.count/((main.r-main.l+1)*(main.b-main.t+1))<.20)continue;
  const cx=(main.l+main.r)/2,cy=(main.t+main.b)/2;let best=Infinity,seed=null;
  for(const k of main.pixels){const x=k%w,y=(k-x)/w,d=(x-cx)**2+(y-cy)**2;if(d<best){best=d;seed=[x/(w-1),y/(h-1)]}}
  regions.push({id,category,seed,bounds:null,label});
 }
 return regions;
}
const api={available,decode,request,clear,scaled,select,regions,categoryLabels,receive};if(typeof module!=="undefined"&&module.exports)module.exports=api;else{root.ClosetteSemanticScan=api;root.closetteScanResult=receive}
})(globalThis);
