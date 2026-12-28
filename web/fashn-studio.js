/* True offline FASHN: one serial native job, no seeded 2D composite. */
(function(root){
"use strict";
const photo=s=>typeof s==="string"&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)&&s.length<=8*1024*1024?s:"";
function kind(item){const c=item?.category;return ["T-Shirt","Sportoberteil","Poloshirt"].includes(c)?1:["Lange Hose","Jeans","Jogginghose","Hose","Stoffhose"].includes(c)?2:["Pullover","Sweatshirt","Langarmshirt"].includes(c)?3:0}
function order(items){return [...items].sort((a,b)=>(kind(b)===2?1:0)-(kind(a)===2?1:0))}
function eligible(view,items){return ["front","back"].includes(view)&&items.length>=1&&items.length<=2&&items.every(i=>kind(i)>0)&&items.filter(i=>kind(i)===2).length<=1&&items.filter(i=>kind(i)!==2).length<=1}
function ready(bridge){try{return typeof bridge?.renderFashn==="function"&&bridge.fashnReady()===true}catch{return false}}
function create(bridge,notify,{timeout=240000,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let active=null,serial=0;
 function cancel(forget=false){if(active){clearTimer(active.timer);active=null}try{bridge?.cancelTryOn?.(forget)}catch{}}
 function fail(token,why){if(active?.token!==token)return;cancel();notify({status:"error",why})}
 function arm(){clearTimer(active.timer);const token=active.token;active.timer=setTimer(()=>fail(token,"Die lokale KI antwortet nicht mehr. Die Berechnung wurde abgebrochen; gespeicherte Fotos bleiben erhalten."),timeout)}
 function begin(job){
  cancel();
  if(!ready(bridge)){notify({status:"setup",why:"FASHN-Modell und Körpererkennung einmalig einrichten."});return false}
  if(!eligible(job.view,job.items)||!photo(job.base)||!Array.isArray(job.parts)||job.parts.length!==job.items.length||job.parts.some((p,i)=>!photo(p.photo)||p.kind!==kind(order(job.items)[i]))||!Array.isArray(job.pose)||job.pose.length!==33){notify({status:"error",why:"Körper- oder Kleidungsfoto nicht sicher vorbereitet."});return false}
  const [a,b]=job.parts,token="fashn_"+Date.now()+"_"+(++serial);
  active={token,timer:null};arm();notify({status:"working",token,message:"Lokale KI wird gestartet",done:0,total:job.parts.length*10});
  try{if(bridge.renderFashn(token,job.base,a.photo,a.kind,b?.photo||"",b?.kind||0,JSON.stringify(job.pose),job.view)!==true)throw Error()}
  catch{fail(token,"Die lokale FASHN-Anprobe konnte nicht gestartet werden.");return false}return true
 }
 function progress(token,message,done,total){if(active?.token!==token)return false;arm();notify({status:"working",token,message:String(message||"KI berechnet"),done:Number(done)||0,total:Number(total)||0});return true}
 function result(token,message,image,cached,elapsed){
  if(active?.token!==token)return false;clearTimer(active.timer);active=null;
  notify(photo(image)?{status:"done",message:String(message||""),image,cached:!!cached,elapsed:Number(elapsed)||0}:{status:"error",why:String(message||"Kein sicheres KI-Ergebnis")});return true
 }
 return {begin,cancel,progress,result};
}
const api={kind,order,eligible,ready,create};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.ClosetteFashnStudio=api;
})(typeof globalThis!=="undefined"?globalThis:this);
