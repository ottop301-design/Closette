/* Offline FASHN: one serial native job; registered initial state is never displayed as the KI result. */
(function(root){
"use strict";
const photo=s=>typeof s==="string"&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)&&s.length<=8*1024*1024?s:"";
function kind(item){const c=item?.category;return ["T-Shirt","Sportoberteil","Poloshirt"].includes(c)?1:["Lange Hose","Jeans","Jogginghose","Hose","Stoffhose"].includes(c)?2:["Pullover","Sweatshirt","Langarmshirt"].includes(c)?3:0}
function order(items){return [...items].sort((a,b)=>(kind(b)===2?1:0)-(kind(a)===2?1:0))}
function eligible(view,items){return ["front","back"].includes(view)&&items.length>=1&&items.length<=2&&items.every(i=>kind(i)>0)&&items.filter(i=>kind(i)===2).length<=1&&items.filter(i=>kind(i)!==2).length<=1}
function ready(bridge){try{return typeof bridge?.renderFashn==="function"&&bridge.fashnReady()===true}catch{return false}}
function formatTime(ms){const seconds=Math.max(0,Math.floor(ms/1000));const h=Math.floor(seconds/3600),m=Math.floor(seconds/60)%60,s=seconds%60;return h?h+":"+String(m).padStart(2,"0")+":"+String(s).padStart(2,"0"):m+":"+String(s).padStart(2,"0")}
function clock(info,now=Date.now()){
 const elapsed=Number.isFinite(info.startedAt)?Math.max(0,now-info.startedAt):0;
 let remaining=null;
 if(Number.isFinite(info.estimatedMs)&&Number.isFinite(info.measuredAt)&&info.total>0&&info.done<info.total){
  const left=info.estimatedMs-Math.max(0,now-info.measuredAt);
  if(left>0)remaining=Math.ceil(left/1000)*1000;
 }
 const percent=info.total>0?Math.max(0,Math.min(100,Math.floor(100*info.done/info.total))):null;
 return {elapsed,remaining,percent};
}
// Session identity deliberately excludes navigation and DOM state. A session
// survives hidden tabs; a changed outfit or explicit cancellation invalidates it.
function session(cancel,{cacheLimit=4,byteLimit=20*1024*1024}={}){
 let active=null,completed=[],bytes=0;
 const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
 function invalidate(){if(active){const running=active.status?.status==="working";active=null;if(running)cancel()}}
 function reconcile(context){if(active&&!same(active.context,context))invalidate();return active}
 function select(context,retry=false){reconcile(context);if(retry)invalidate();if(!active&&context){
  const k=retry?-1:completed.findIndex(r=>same(r.context,context));
  if(k>=0){const r=completed.splice(k,1)[0];completed.push(r);active={...r.data,context:context.slice(),status:{...r.data.status,cached:true},restored:true}}
  else active={context:context.slice(),status:{status:"empty"}};
 }return active}
 function remember(s){
  if(active!==s||s.preview!=="ready"||!s.result?.canvas||s.status?.status==="working")return;
  const c=s.result.canvas,size=c.width*c.height*4+2*s.context.reduce((n,x)=>n+(typeof x==="string"?x.length:0),0);
  if(!Number.isFinite(size)||size>byteLimit)return;
  const at=completed.findIndex(r=>same(r.context,s.context));if(at>=0)bytes-=completed.splice(at,1)[0].size;
  completed.push({context:s.context.slice(),size,data:{source:s.source,preview:s.preview,result:s.result,status:{...s.status,image:undefined},job:null}});bytes+=size;
  while(completed.length>cacheLimit||bytes>byteLimit)bytes-=completed.shift().size;
 }
 return {value:()=>active,current:s=>!!s&&active===s,invalidate,reconcile,select,remember,clearCompleted:()=>{completed=[];bytes=0}};
}
// Completed, exact-input preparation cache. Only local session memory,
// deliberately bounded by encoded size; no storage or network access.
function partCache({limit=24*1024*1024,count=4}={}){
 let records=[],bytes=0;
 const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
 function get(key){const i=records.findIndex(r=>same(r.key,key));if(i<0)return null;const [r]=records.splice(i,1);records.push(r);return r.part}
 function put(key,part){
  if(!photo(part?.photo)||part.prior&&!photo(part.prior))return;
  const size=2*(part.photo.length+(part.prior?.length||0)+key.reduce((n,k)=>n+(typeof k==="string"?k.length:0),0));
  const i=records.findIndex(r=>same(r.key,key));if(i>=0){bytes-=records[i].size;records.splice(i,1)}
  if(size>limit)return;records.push({key:key.slice(),part,size});bytes+=size;
  while(records.length>count||bytes>limit)bytes-=records.shift().size;
 }
 return {get,put,clear:()=>{records=[];bytes=0}};
}
function create(bridge,notify,{timeout=240000,setTimer=setTimeout,clearTimer=clearTimeout,now=Date.now}={}){
 let active=null,serial=0;
 function detach(){if(active){clearTimer(active.timer);active=null}}
 function cancel(forget=false){detach();try{bridge?.cancelTryOn?.(forget)}catch{}}
 function fail(token,why){if(active?.token!==token)return;cancel();notify({status:"error",why})}
 function arm(){clearTimer(active.timer);try{if(bridge?.backgroundFashnSupported?.()===true)return}catch{}const token=active.token;active.timer=setTimer(()=>fail(token,"Die lokale KI antwortet nicht mehr. Die Berechnung wurde abgebrochen; gespeicherte Fotos bleiben erhalten."),timeout)}
 function begin(job){
  // Native background runtime owns replacement/coalescing. A redraw is
  // not a request to discard a still running identical outfit.
  detach();
  if(!ready(bridge)){cancel();notify({status:"setup",why:"FASHN-Modell und Körpererkennung einmalig einrichten."});return false}
  if(!eligible(job.view,job.items)||!photo(job.base)||!Array.isArray(job.parts)||job.parts.length!==job.items.length||job.parts.some((p,i)=>!photo(p.photo)||p.kind!==kind(order(job.items)[i]))||!Array.isArray(job.pose)||job.pose.length!==33){cancel();notify({status:"error",why:"Körper- oder Kleidungsfoto nicht sicher vorbereitet."});return false}
  const [a,b]=job.parts,token="fashn_"+now()+"_"+(++serial);
  const startedAt=Number.isFinite(job.startedAt)&&job.startedAt<=now()?job.startedAt:now();
  active={token,timer:null,startedAt,sampleStart:null,workDone:0,workTotal:0};
  arm();notify({status:"working",token,message:"Lokale KI wird gestartet",done:0,total:0,startedAt});
  try{
   const profile=job.profile===undefined?"hd":job.profile;
   if(!["hd","mobile","refine"].includes(profile))throw Error();
   const args=[token,job.base,a.photo,a.kind,b?.photo||"",b?.kind||0,JSON.stringify(job.pose),job.view];
   let accepted;
   if(profile==="refine"){
    const seed=p=>photo(p?.prior)&&p.prior.startsWith("data:image/png;base64,");
    if(!seed(a)||b&&!seed(b)||typeof bridge.renderFashnRefined!=="function")throw Error();
    accepted=bridge.renderFashnRefined(...args,a.prior,b?.prior||"");
   }else accepted=typeof bridge.renderFashnProfile==="function"?bridge.renderFashnProfile(...args,profile):bridge.renderFashn(...args);
   if(accepted!==true)throw Error();
  }
  catch{fail(token,"Die lokale FASHN-Anprobe konnte nicht gestartet werden.");return false}return true
 }
 function progress(token,message,done,total){
  if(active?.token!==token)return false;
  arm();const measuredAt=now();
  done=Number(done)||0;total=Number(total)||0;
  let estimatedMs=null;
  if(total>0&&done>=0&&done<=total){
   if(active.workTotal!==total||active.sampleStart===null||done<active.workDone){
    active.sampleStart=measuredAt;active.sampleBase=done;active.workTotal=total;
   }
   active.workDone=done;
   const work=done-active.sampleBase,duration=measuredAt-active.sampleStart;
   // No countdown until actual model work has been measured. Estimates only,
   // because blocks, garment sizes and CPU thermal limits differ.
   if(work>=29&&duration>=20000&&done<total)estimatedMs=duration/work*(total-done);
  }else{done=active.workDone;total=0}
  notify({status:"working",token,message:String(message||"KI berechnet"),done,total,startedAt:active.startedAt,estimatedMs,measuredAt});
  return true;
 }
 function result(token,message,image,cached,elapsed){
  if(active?.token!==token)return false;clearTimer(active.timer);active=null;
  notify(photo(image)?{status:"done",message:String(message||""),image,cached:!!cached,elapsed:Number(elapsed)||0}:{status:"error",why:String(message||"Kein sicheres KI-Ergebnis")});return true
 }
 return {begin,cancel,detach,progress,result};
}
const api={kind,order,eligible,ready,create,session,clock,formatTime,partCache};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.ClosetteFashnStudio=api;
})(typeof globalThis!=="undefined"?globalThis:this);
