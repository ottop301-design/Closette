/* Local MIRROR tee refinement. Pants remain independently rendered. */
(function(root){
"use strict";
const photo=s=>typeof s==="string"&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)&&s.length<=8*1024*1024?s:"";
const eligible=(view,items)=>view==="front"&&items.filter(i=>i.category==="T-Shirt").length===1&&items.length<=2&&items.every(i=>i.category==="T-Shirt"||["Jogginghose","Jeans","Hose","Stoffhose","Sporthose","Shorts","Kurze Hose","Lange Hose"].includes(i.category));
function decide({view,items,base,bridge,garment:prepared}){
 if(!items.length)return {status:"empty",why:"Wähle Kleidung aus."};
 if(!eligible(view,items))return {status:"unsupported",why:"Für diesen Look ist die Körperpunkt-Vorschau verfügbar; die MIRROR-Beta unterstützt T-Shirts mit oder ohne Hose von vorne."};
 if(!bridge||typeof bridge.renderTryOn!=="function")return {status:"native",why:"Für die neuronale Anprobe ist Android 1.9.5 nötig."};
 let count=0;try{count=Number(bridge.getTryOnModelCount?.()||0)}catch{}
 if(count!==4)return {status:"setup",why:"Richte die lokale KI einmalig ein."};
 if(!photo(base))return {status:"base",why:"Wähle ein frontales KI-Referenzfoto in einem einfachen T-Shirt."};
 const i=items.find(i=>i.category==="T-Shirt"),garment=photo(prepared)||photo(i.cutout)||photo(i.captureMode==="worn"?i.original||i.photo:i.photo);
 if(!garment)return {status:"garment",why:"Dieses T-Shirt benötigt ein lesbares Kleidungsfoto."};
 return {status:"ready",base,garment,category:i.category};
}
function create(bridge,notify,{timeout=60000,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let serial=0,active=null,last=null;
 const same=(a,b)=>a&&b&&a.base===b.base&&a.garment===b.garment&&a.category===b.category;
 function cancel(forget=false){if(active){clearTimer(active.timer);active=null}try{bridge?.cancelTryOn?.(forget)}catch{}if(forget)last=null;}
 function begin(query,{retry=false}={}){
  const d=decide({...query,bridge});
  if(d.status!=="ready"){if(active)cancel();notify(d);return d;}
  if(!retry&&same(active?.query,d)){notify({status:"working",token:active.token});return d;}
  if(!retry&&same(last?.query,d)){if(active)cancel();notify(last.info);return d;}
  cancel();const token="studio_"+Date.now()+"_"+(++serial);active={token,query:d,timer:null};notify({status:"working",token});
  function fail(why){if(active?.token!==token)return;clearTimer(active.timer);last={query:d,info:{status:"error",why}};active=null;try{bridge?.cancelTryOn?.(false)}catch{}notify(last.info);}
  active.timer=setTimer(()=>fail("Die neuronale Berechnung hat nicht rechtzeitig geantwortet. Deine Vorschau bleibt sichtbar. Versuche es erneut."),timeout);
  try{if(bridge.renderTryOn(token,d.base,d.garment,"front",d.category)!==true)fail("Die lokale Anprobe konnte nicht gestartet werden.")}catch{fail("Die lokale Anprobe konnte nicht gestartet werden.")}
  return d;
 }
 function result(token,message,image,cached,elapsed){
  if(!active||active.token!==token)return false;const query=active.query;clearTimer(active.timer);active=null;
  const info=photo(image)?{status:"done",image,cached:!!cached,elapsed:Number(elapsed)||0}:{status:"error",why:String(message||"Keine sichere Anprobe möglich.")};
  last={query,info};notify(info);return true;
 }
 return {begin,cancel,result};
}
const api={eligible,decide,create};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.ClosetteStudioNeural=api;
})(typeof globalThis!=="undefined"?globalThis:this);
