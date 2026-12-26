/* Native-only research preview. No network, no geometric fallback, no silently omitted garments. */
(function(root){
"use strict";
const photo=s=>typeof s==="string"&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)&&s.length<=8*1024*1024?s:"";
function decide({view,items,base,bridge}){
  if(view!=="front")return {status:"unsupported",why:"Die neuronale Rückansicht ist noch nicht verfügbar."};
  if(!items.length)return {status:"empty",why:"Wähle ein T-Shirt aus."};
  if(items.length!==1||items[0].category!=="T-Shirt")return {status:"unsupported",why:"Die neue KI kann derzeit nur ein einzelnes T-Shirt berechnen. Deine vollständige Kombination findest du unter Kombinieren."};
  if(!bridge||typeof bridge.renderTryOn!=="function")return {status:"native",why:"Für die neuronale Anprobe ist die Android-Version 1.9.5 nötig."};
  if(Number(bridge.getTryOnModelCount?.()||0)!==4)return {status:"setup",why:"Richte die lokale KI einmalig ein. Danach funktioniert sie ohne Internet."};
  if(!photo(base))return {status:"base",why:"Wähle ein frontales KI-Referenzfoto in einem einfachen T-Shirt."};
  const item=items[0],cutout=photo(item.cutout);
  const garment=cutout.startsWith("data:image/png;")?cutout:item.captureMode==="worn"?photo(item.original||item.photo):"";
  if(!garment)return {status:"garment",why:"Dieses T-Shirt benötigt ein freigestelltes Foto oder ein Foto, auf dem es getragen wird."};
  return {status:"ready",base,garment,category:item.category};
}
function create(bridge,notify){
  let serial=0,active=null;
  function cancel(forget=false){active=null;try{bridge?.cancelTryOn?.(forget)}catch{}}
  function begin(query){cancel();const d=decide({...query,bridge});if(d.status!=="ready"){notify(d);return d;}
    const token="studio_"+Date.now()+"_"+(++serial);active={token};notify({status:"working",token});
    try{if(bridge.renderTryOn(token,d.base,d.garment,"front",d.category)!==true){active=null;notify({status:"error",why:"Die lokale Anprobe konnte nicht gestartet werden."});}}catch{active=null;notify({status:"error",why:"Die lokale Anprobe konnte nicht gestartet werden."});}return d;
  }
  function result(token,message,image,cached,elapsed){
    if(!active||active.token!==token)return false;active=null;
    if(!photo(image)){notify({status:"error",why:String(message||"Keine sichere Anprobe möglich.")});return true;}
    notify({status:"done",image,cached:!!cached,elapsed:Number(elapsed)||0});return true;
  }
  return {begin,cancel,result};
}
const api={decide,create};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.ClosetteStudioNeural=api;
})(typeof globalThis!=="undefined"?globalThis:this);
