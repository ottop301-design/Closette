/* Local 13-class DeepFashion2 instance segmentation. No network inference. */
(function(root){
"use strict";
const kinds={short_sleeve_top:"T-Shirt",long_sleeve_top:"Langarmshirt",short_sleeve_outwear:"Jacke",long_sleeve_outwear:"Jacke",vest:"Top",sling:"Top",shorts:"Kurze Hose",trousers:"Lange Hose",skirt:"Rock",short_sleeve_dress:"Kleid",long_sleeve_dress:"Kleid",vest_dress:"Kleid",sling_dress:"Kleid"};
const group=k=>k.endsWith("_outwear")?"outer":k.endsWith("_dress")?"dress":k.endsWith("_top")||["vest","sling"].includes(k)?"top":k==="trousers"?"pants":k;
const categoryGroup=c=>/jacke|blazer|mantel|weste/i.test(c)?"outer":/kleid/i.test(c)?"dress":/rock/i.test(c)?"skirt":/kurze hose|shorts|bermuda/i.test(c)?"shorts":/hose|jeans|leggings/i.test(c)?"pants":/shirt|top|pullover|hoodie|sweat|bluse|hemd/i.test(c)?"top":"";
function available(b=root.NativeUpdate){try{return typeof b?.scanGarmentInstances==="function"&&b.garmentInstancesReady()===true}catch{return false}}
let job=null,cache=null,serial=0;
function receive(token,message,encoded,w,h,ms){
 if(job?.token!==token)return;
 const j=job;job=null;clearTimeout(j.timer);
 try{
  if(!encoded)throw Error(message||"Lokale Kleidungs-KI nicht verfügbar.");
  const list=JSON.parse(encoded);if(!Array.isArray(list)||list.length>24)throw Error("Ungültige Instanzliste.");
  const items=list.map(x=>{if(!kinds[x.kind]||!Number.isFinite(x.score)||x.score<.45||x.score>1)throw Error("Ungültige KI-Klasse.");const map=root.ClosetteSemanticScan.decode(x.mask,w,h);if(map.labels.some(v=>v>1))throw Error("Ungültige Kleidungsmaske.");return {kind:x.kind,score:x.score,...map}});
  const map={width:w,height:h,items,elapsed:Number(ms)||0};cache={key:j.key,map};j.resolve(map)
 }catch(e){j.reject(e)}
}
function request(photo,b=root.NativeUpdate){
 if(!available(b))return Promise.resolve(null);
 if(typeof photo!=="string"||!/^data:image\/(?:png|jpeg|webp);base64,/.test(photo)||photo.length>8*1024*1024)return Promise.reject(Error("Ungültiges Foto."));
 if(cache?.key===photo)return Promise.resolve(cache.map);
 if(job?.key===photo)return job.promise;
 if(job)return Promise.reject(Error("Kleidungs-KI beschäftigt. Bitte erneut versuchen."));
 cache=null;const token="instance_"+Date.now()+"_"+(++serial);let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});
 const timer=setTimeout(()=>{if(job?.token===token){job=null;reject(Error("Kleidungsanalyse hat zu lange gedauert."))}},25000);
 job={token,key:photo,promise,resolve,reject,timer};
 try{if(b.scanGarmentInstances(token,photo)!==true)throw Error("Lokale KI ist beschäftigt.")}catch(e){clearTimeout(timer);job=null;reject(e)}
 return promise;
}
function select(map,w,h,seed,bounds,category,{strict=false}={}){
 if(!map)return null;
 const n=w*h,candidates=[],sx=Math.round(seed[0]*(w-1)),sy=Math.round(seed[1]*(h-1)),expected=categoryGroup(category),rad=Math.max(2,Math.round(Math.min(w,h)*.019));
 if(strict&&!expected)return null;
 const l=bounds?Math.max(0,Math.floor(bounds[0][0]*w)):0,t=bounds?Math.max(0,Math.floor(bounds[0][1]*h)):0,r=bounds?Math.min(w,Math.ceil(bounds[1][0]*w)):w,b=bounds?Math.min(h,Math.ceil(bounds[1][1]*h)):h;
 let best=null,rank=-Infinity;
 for(const i of map.items){
  const g=group(i.kind);if(strict&&g!==expected&&!(expected==="pants"&&g==="shorts"&&/hose/i.test(category)))continue;
  const mask=root.ClosetteSemanticScan.scaled(i,w,h);let distance=Infinity,count=0,x0=w,y0=h,x1=-1,y1=-1;
  for(let y=t;y<b;y++)for(let x=l;x<r;x++){if(!mask[y*w+x])continue;count++;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);if(Math.abs(x-sx)<=rad&&Math.abs(y-sy)<=rad)distance=Math.min(distance,(x-sx)**2+(y-sy)**2)}
  if(count<Math.max(32,n*.0015)||count>n*.91)continue;
  const candidate={i,mask,count,box:[x0,y0,x1,y1]};candidates.push(candidate);if(distance>rad*rad)continue;
  const value=i.score+(g===expected?.15:0)+(distance===0?.34:.13)-.15*distance/(rad*rad);
  if(value>rank){rank=value;best=candidate}
 }
 if(!best)return null;
 // This model sometimes emits individual sleeves / pant legs as separate
 // predictions. Join adjacent same-class components, not nearby unrelated
 // categories. Require substantial vertical overlap and a very small gap.
 const mask=new Uint8Array(n),alpha=new Uint8ClampedArray(n),joined=[best],done=new Set([best]);
 for(let pass=0;pass<3;pass++)for(const p of candidates){
  if(done.has(p)||p.i.kind!==best.i.kind||p.i.score<.45)continue;
  const [a,c,d,e]=p.box,ph=e-c+1,pw=d-a+1;
  if(!joined.some(j=>{
   const [l,t,r,b]=j.box,jh=b-t+1,jw=r-l+1,overlap=Math.max(0,Math.min(e,b)-Math.max(c,t)+1),gap=Math.max(0,a-r,l-d);
   return overlap>=Math.min(ph,jh)*.60&&gap<=Math.max(3,Math.min(w,h)*(p.i.score<.60?.012:.028))&&Math.abs((c+e)-(t+b))<Math.max(ph,jh)*1.25&&Math.min(ph,jh)>=Math.max(ph,jh)*.16&&Math.min(pw,jw)>=3;
  }))continue;
  // Avoid absorbing a substantially overlapping duplicate with a lower
  // confidence prediction that extends into background.
  let intersection=0;for(let k=0;k<n;k++)if(p.mask[k]&&best.mask[k])intersection++;
  if(intersection>p.count*.7&&p.count>best.count*1.1)continue;
  joined.push(p);done.add(p);
 }
 let total=0;
 for(let y=t;y<b;y++)for(let x=l;x<r;x++){const k=y*w+x;if(joined.some(p=>p.mask[k])){mask[k]=1;alpha[k]=255;total++}}
 if(total>n*.91)return null;
 return {mask,alpha,category:expected===group(best.i.kind)?category:kinds[best.i.kind],kind:best.i.kind,score:best.i.score,method:"native-instance",warning:"Spezialisierte Kleidungs-KI · erkennbare Stoffflächen. Prüfe verdeckte Bereiche und Kanten."};
}
/* Veto mixed upper/lower selections even if the instance classifier
   called the entire outfit a dress. The tap must be inside a stable class. */
function separateLayers(mask,labels,w,h,seed,expected,strict){
 const x=Math.round(seed[0]*(w-1)),y=Math.round(seed[1]*(h-1)),id=labels[y*w+x];
 if(![3,5,6].includes(id))return 0;
 let votes=0,n=0;
 for(let a=Math.max(0,y-3);a<=Math.min(h-1,y+3);a++)
  for(let b=Math.max(0,x-3);b<=Math.min(w-1,x+3);b++){n++;votes+=labels[a*w+b]===id}
 if(votes<n*.65)return 0;
 let own=0,other=0;
 for(let k=0;k<mask.length;k++)if(mask[k]){
  if(labels[k]===id)own++;
  else if([3,5,6].includes(labels[k]))other++;
 }
 if(own<Math.max(24,w*h*.001)||other<Math.max(12,own*.008))return 0;
 if(strict&&expected.length&&!expected.includes(id))return -1;
 for(let k=0;k<mask.length;k++)if(mask[k]&&labels[k]!==id)mask[k]=0;
 return id;
}
const api={separateLayers,available,request,select,receive,categoryGroup,group};if(typeof module!=="undefined"&&module.exports)module.exports=api;else{root.ClosetteInstanceScan=api;root.closetteInstanceResult=receive}
})(globalThis);
