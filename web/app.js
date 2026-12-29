"use strict";
const APP_VERSION="1.19.0";let swRegistration=null, updateRequested=false, updateAvailable=false;
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const icons={studio:'<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',closet:'<path d="M9 3 3 6l2 5 3-1v11h8V10l3 1 2-5-6-3a3 3 0 0 1-6 0Z"/>',outfits:'<path d="M20.8 8.6c0 3.3-4.6 7.5-8.8 11.1C7.8 16.1 3.2 11.9 3.2 8.6A5 5 0 0 1 12 5.3a5 5 0 0 1 8.8 3.3Z"/>',profile:'<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2"/>',plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',shuffle:'<path d="M3 7h3c5 0 7 10 12 10h3m-4-4 4 4-4 4M3 17h3c1.7 0 3-1.1 4.2-2.7M14 9.8C15.2 8 16.6 7 18 7h3m-4-4 4 4-4 4"/>',left:'<path d="m14 6-6 6 6 6"/>',right:'<path d="m10 6 6 6-6 6"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',search:'<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4 4"/>',camera:'<path d="M4 7h4l2-3h4l2 3h4a1 1 0 0 1 1 1v11H3V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/>',image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><path d="m3 17 6-5 4 4 4-6 4 5"/>',trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',edit:'<path d="m14 5 5 5M4 20l5-1 12-12-5-5L4 14Z"/>',check:'<path d="m5 12 4 4L19 6"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',hanger:'<path d="M9 6a3 3 0 1 1 3 3v3L3 17a1.5 1.5 0 0 0 1 3h16a1.5 1.5 0 0 0 1-3l-9-5"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'};
const ico=(name)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||icons.closet)+'</svg>';
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
Object.assign(icons,{
  scan:'<path d="M4 8V4h4m8 0h4v4M20 16v4h-4m-8 0H4v-4M7 12h10"/>',
  rotate:'<path d="M3 9a9 9 0 1 1 2 9M3 9V3m0 6h6"/>',
  sliders:'<path d="M5 4v16m7-16v16m7-16v16M2 9h6m1 6h6m1-8h6"/>',
  layers:'<path d="M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  up:'<path d="m6 15 6-6 6 6"/>',down:'<path d="m6 9 6 6 6-6"/>',
  ruler:'<path d="M3 16 16 3l5 5L8 21l-5-5Zm7-7 2 2m2-6 2 2m-9 5 2 2"/>',
  wand:'<path d="m5 19 13-13 3 3-13 13-3-3ZM4 5v4M2 7h4m11-5v4m-2-2h4M19 16v4m-2-2h4"/>',
  face:'<circle cx="12" cy="12" r="9"/><path d="M8 10h.1m7.9 0h.1M8 15q4 4 8 0"/>'
});
const {groups,entries:catalogEntries,search:searchCatalog,matches:matchText,groupFor}=ClosetteCatalog;
const categories=groups.flatMap(g=>g[1]);
const views=[["front","Vorne"],["back","Hinten"],["left","Links"],["right","Rechts"]];
const photoStudioViews=views.slice(0,2);
const photoGuides={
 front:{title:"Vorne",pose:"Kamera auf Bauchhöhe gerade aufstellen, nicht nach oben kippen. Verwende 1× statt Weitwinkel und etwa 2–3 m Abstand. Stelle dich frontal zur Kamera. Blick geradeaus, Füße etwa hüftbreit, Arme ein wenig vom Körper entfernt."},
 left:{title:"Linke Seite",pose:"Drehe dich um 90° nach rechts, sodass deine linke Körperseite zur Kamera zeigt. Kopf gerade halten, Arme locker hängen lassen."},
 back:{title:"Hinten",pose:"Drehe dich vollständig um. Dein Rücken zeigt zur Kamera. Füße und Arme in derselben Position wie beim Frontfoto."},
 right:{title:"Rechte Seite",pose:"Drehe dich so, dass deine rechte Körperseite zur Kamera zeigt. Bleibe gerade stehen, nicht zur Kamera schauen."}
};
const navs=[["studio","Studio"],["closet","Schrank"],["outfits","Outfits"],["profile","Profil"]];
const palette={bg:"#f9f9f7",ink:"#252922"};
const validPhoto=p=>typeof p==="string"&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p)?p:"";
const validColor=c=>typeof c==="string"&&/^#[a-fA-F0-9]{6}$/.test(c)?c:"#8f968a";
const unique=a=>[...new Set(a)];
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const initial=()=>({version:5,items:[],outfits:[],selected:{},activeCats:[],positions:{},ownAdjust:{},ownAdjustBack:{},studioDisplay:"fit",learning:{enabled:true,samples:[]},profile:{name:"",height:"",weight:"",size:"",gender:"female",chest:"",waist:"",hips:"",shoulder:"",inseam:"",mode:"reference",photos:{},neuralPhoto:"",photoShape:null,avatar:{hair:"espresso"}}});
let learningEpoch=0,outfitDraft=null,outfitDetailState=null,outfitToken=0;
let state=initial(),db,view="studio",catFilter="all",query="",modalData=null,saveQueue=Promise.resolve(),toastTimer,profileTimer,angle=0,wheelPage=0,wheelCandidate={},fitId=null,photoTarget="front",scanToken=0;
const openDB=()=>new Promise((resolve,reject)=>{const req=indexedDB.open("closette-local-v1",1);req.onupgradeneeded=()=>req.result.createObjectStore("data");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
const readDB=()=>new Promise((resolve,reject)=>{const req=db.transaction("data").objectStore("data").get("closette");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
const writeDB=value=>new Promise((resolve,reject)=>{const tx=db.transaction("data","readwrite");tx.objectStore("data").put(value,"closette");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
function persist(){const value=JSON.parse(JSON.stringify(state));saveQueue=saveQueue.catch(()=>{}).then(async()=>{try{if(db)await writeDB(value);else localStorage.setItem("closette-local-v1",JSON.stringify(value));}catch(e){toast("Speichern fehlgeschlagen – bitte Speicher prüfen.");console.error(e);}});return saveQueue}
function toast(msg){const t=$("#toast");if(!t)return;t.textContent=msg;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),3000)}
const getItem=id=>state.items.find(i=>i.id===id);
const pieces=()=>state.activeCats.map(cat=>getItem(state.selected[cat])).filter(Boolean);
const thumb=(i,extra="")=>i?.photo?'<span class="thumb '+extra+'"><img src="'+esc(i.photo)+'" alt="'+esc(i.name)+'" loading="lazy" draggable="false"></span>':'<span class="thumb placeholder '+extra+'">'+ico("hanger")+'</span>';
const button=(icon,action,label,extra="",cls="icon-btn")=>'<button type="button" class="'+cls+'" data-action="'+action+'" '+extra+' aria-label="'+esc(label)+'" title="'+esc(label)+'">'+ico(icon)+'</button>';
const forms3D=["auto","tank","tee","long","jacket"];
const cleanForm=v=>forms3D.includes(v)?v:"auto";
function cleanFit(f){return f?.version===5&&validPhoto(f.atlas)&&validPhoto(f.preview)&&["tank","tee","long","jacket","pants","short","skirt","dress","jumpsuit","shoes","sock","bra","accessory"].includes(f.kind)&&["pose","outline","manual","model","safe","original"].includes(f.method)?{version:5,atlas:f.atlas,preview:f.preview,format:f.format==="top"?"top":"flat",kind:f.kind,method:f.method,coverage:clamp(Number(f.coverage)||0,0,1),sourceCoverage:clamp(Number(f.sourceCoverage)||0,0,1),bodyLength:Number.isFinite(f.bodyLength)?clamp(f.bodyLength,.2,3.8):null,angle:clamp(Number(f.angle)||0,-90,90),confidence:clamp(Number(f.confidence)||0,0,1)}:null}
function cleanQuad(q){return Array.isArray(q)&&q.length===4&&q.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1))?q.map(p=>p.slice()):null}
function cleanCrop(c){return c&&[c.x,c.y,c.w,c.h].every(Number.isFinite)&&c.w>0&&c.h>0&&c.w<=1200&&c.h<=1200?{x:c.x,y:c.y,w:c.w,h:c.h}:null}
function cleanViewRecord(i){
 if(!i||!validPhoto(i.original||i.photo))return null;
 return {original:validPhoto(i.original)||validPhoto(i.photo),photo:validPhoto(i.photo),cutout:validPhoto(i.cutout),useCutout:!!(i.useCutout&&validPhoto(i.cutout)),captureMode:i.captureMode==="worn"?"worn":"flat",threshold:clamp(Number(i.threshold)||16,12,105),selection:ClosetteWornScan.cleanSelection(i.selection),crop:cleanCrop(i.crop),manualQuad:cleanQuad(i.manualQuad),fit3d:cleanFit(i.fit3d),color:validColor(i.color)};
}
function cleanGarmentViews(v){const a={};for(const key of ["right","back","left"]){const q=cleanViewRecord(v?.[key]);if(q?.photo)a[key]=q}return a}
function cleanShapeHint(h){if(!h||typeof h!=="object")return null;const out={};for(const [k,l,r] of [["bodyAspect",.55,2.4],["sleeveDrop",.22,1],["pantsAspect",.3,4],["rise",.16,.60],["taper",.35,1.3]])if(Number.isFinite(h[k]))out[k]=clamp(h[k],l,r);return Object.keys(out).length?out:null}
function cleanTexture4(t){return [6,7].includes(t?.version)&&validPhoto(t.photo)&&Array.isArray(t.flags)&&t.flags.length===4?{version:t.version,photo:t.photo,flags:t.flags.map(x=>x===1?1:0),count:clamp(Number(t.count)||0,0,4),estimated:clamp(Number(t.estimated)||0,0,4),shapeHint:cleanShapeHint(t.shapeHint)}:null}
function sanitize(input){
  if(!input||![1,2,3,4,5].includes(input.version)||!Array.isArray(input.items)||!Array.isArray(input.outfits)||!input.profile)throw Error("Ungültige Closette-Sicherung");
  const base=initial(),ids=new Set(),p=input.profile;
  base.items=input.items.filter(i=>i&&typeof i.id==="string"&&/^[a-zA-Z0-9_-]+$/.test(i.id)&&!ids.has(i.id)&&!i.demo&&categories.includes(i.category)&&validPhoto(i.photo)&&ids.add(i.id)).map(i=>({id:i.id,name:String(i.name||i.category).slice(0,70),category:i.category,type:String(i.type||"").slice(0,70),brand:String(i.brand||"").slice(0,60),size:String(i.size||"").slice(0,20),color:validColor(i.color),photo:validPhoto(i.photo),original:validPhoto(i.original)||validPhoto(i.photo),cutout:validPhoto(i.cutout),threshold:clamp(Number(i.threshold)||42,12,105),useCutout:!!(i.useCutout&&validPhoto(i.cutout)),favorite:!!i.favorite,captureMode:i.captureMode==="worn"?"worn":"flat",selection:ClosetteWornScan.cleanSelection(i.selection),form3d:cleanForm(i.form3d),fit3d:cleanFit(i.fit3d),crop:cleanCrop(i.crop),manualQuad:cleanQuad(i.manualQuad),garmentViews:cleanGarmentViews(i.garmentViews),texture4:cleanTexture4(i.texture4)}));
  const map=new Map(base.items.map(i=>[i.id,i]));
  base.learning.enabled=input.learning?.enabled!==false;
  if(Array.isArray(input.learning?.samples))base.learning.samples=input.learning.samples.map(s=>ClosetteFashionAI.validEntry(s,categories)).filter(s=>s&&map.has(s.id)).slice(-ClosetteFashionAI.MAX);
  const normalizeSelection=obj=>{const out={};if(obj&&typeof obj==="object")for(const id of Object.values(obj)){const i=map.get(id);if(i)out[i.category]=id;}return out};
  const normalizePositions=obj=>{let out={};if(obj&&typeof obj==="object")for(const [id,p] of Object.entries(obj)){if(!map.has(id)||!p||typeof p!=="object")continue;let x=Number(p.x),y=Number(p.y),w=Number(p.w),h=Number(p.h);if([x,y,w,h].every(Number.isFinite))out[id]={x:clamp(x,0,100),y:clamp(y,0,100),w:clamp(w,8,105),h:clamp(h,5,100)};}return out};
  base.selected=normalizeSelection(input.selected);
  base.activeCats=unique([...(Array.isArray(input.activeCats)?input.activeCats.filter(c=>categories.includes(c)):[]),...Object.keys(base.selected)]).slice(0,10);
  if(!base.activeCats.length&&base.items.length)base.activeCats=unique(base.items.map(i=>i.category)).slice(0,4);
  base.positions=normalizePositions(input.positions);
  const normalizeAdjust=obj=>{let out={};if(obj&&typeof obj==="object")for(const [id,p] of Object.entries(obj))if(map.has(id)&&p&&[p.x,p.y,p.w,p.h].every(Number.isFinite))out[id]={x:clamp(p.x,-.3,.3),y:clamp(p.y,-.3,.3),w:clamp(p.w,.65,1.55),h:clamp(p.h,.65,1.55)};return out};
  base.ownAdjust=normalizeAdjust(input.ownAdjust);base.ownAdjustBack=normalizeAdjust(input.ownAdjustBack);base.studioDisplay=input.studioDisplay==="board"?"board":"fit";
  base.outfits=input.outfits.filter(o=>o&&typeof o.id==="string"&&/^[a-zA-Z0-9_-]+$/.test(o.id)).map(o=>{
   const selected=normalizeSelection(o.pieces),photos={};for(const [k] of views){const p=validPhoto(o.photos?.[k]);if(p)photos[k]=p}
   const kind=o.kind==="photo"&&photos.front?"photo":"studio";
   return {id:o.id,kind,name:String(o.name||"Look").slice(0,70),date:Number.isFinite(+new Date(o.date))?o.date:new Date().toISOString(),pieces:selected,photos,activeCats:unique([...(Array.isArray(o.activeCats)?o.activeCats.filter(c=>categories.includes(c)):[]),...Object.keys(selected)]).slice(0,10),positions:normalizePositions(o.positions),ownAdjust:normalizeAdjust(o.ownAdjust),ownAdjustBack:normalizeAdjust(o.ownAdjustBack)}
  }).filter(o=>o.kind==="photo"||Object.keys(o.pieces).length);

  base.profile.name=String(p.name||"").slice(0,40);
  base.profile.height=String(p.height||"").replace(/[^0-9.,]/g,"").slice(0,5);
  base.profile.weight=String(p.weight||"").replace(/[^0-9.,]/g,"").slice(0,6);
  base.profile.size=String(p.size||"").slice(0,20);
  for(const [key] of views){let photo=validPhoto(p.photos?.[key]);if(photo)base.profile.photos[key]=photo;}
  if(!base.profile.photos.front&&validPhoto(p.photo))base.profile.photos.front=validPhoto(p.photo);
  base.profile.neuralPhoto=validPhoto(p.neuralPhoto);
  base.profile.mode=input.version>=4&&p.mode==="own"&&base.profile.photos.front?"own":"reference";
  base.profile.gender=ClosetteAvatar.genders.includes(p.gender)?p.gender:"female";
  for(const key of ["chest","waist","hips","shoulder","inseam"])base.profile[key]=String(p[key]||"").replace(/[^0-9.,]/g,"").slice(0,5);
  if(p.photoShape&&base.profile.photos.front&&base.profile.photos.back){let a={};for(const k of ["chest","waist","hips","shoulder","depth"])if(Number.isFinite(Number(p.photoShape[k])))a[k]=clamp(Number(p.photoShape[k]),.72,1.4);if(Object.keys(a).length===5)base.profile.photoShape=a;}
  const a=p.avatar||{};base.profile.avatar={
    hair:Object.prototype.hasOwnProperty.call(ClosetteAvatar.hairs,a.hair)?a.hair:"espresso"
  };
  return base;
}
function renderNav(){
  for(const id of ["#desktop-nav","#mobile-nav"])$(id).innerHTML=navs.map(([k,label])=>'<button class="nav-button '+(view===k?"active":"")+'" data-nav="'+k+'" '+(view===k?'aria-current="page"':'')+'>'+ico(k)+'<span>'+label+'</span></button>').join("");
  $("#header-label").textContent={studio:"Outfit-Studio",closet:"Kleiderschrank",outfits:"Gespeicherte Looks",profile:"Mein Profil"}[view];
  const photo=state.profile.photos.front;
  $("#profile-shortcut").innerHTML=photo?'<img src="'+esc(photo)+'" alt="Profil">':esc((state.profile.name||"C")[0].toUpperCase());
}
function changeView(next){
  if(!navs.some(n=>n[0]===next))next="studio";
  clearTimeout(profileTimer);
  if(view==="profile")persist();
  const changed=view!==next;view=next;
  if(location.hash!=="#"+next)location.hash=next;
  render(changed?0:undefined);
}
function avatarPreview(){return state.profile.gender==="male"?"avatar-male.webp":state.profile.gender==="neutral"?"avatar-neutral.webp":"avatar-preview.webp"}
function avatarProfileSettings(){
 const p=state.profile;return {gender:p.gender,measures:{height:p.height,weight:p.weight,chest:p.chest,waist:p.waist,hips:p.hips,shoulder:p.shoulder,inseam:p.inseam},photoShape:p.photoShape};
}
function garmentSlot(i){
 const k=ClosetteGarmentFit.expectedKind(i);
 if(["tank","tee","long","jacket","dress","jumpsuit","bra"].includes(k))return ["top",k==="tank"||i.form3d&&i.form3d!=="auto"?k:i.fit3d?.kind||k];
 if(["pants","short","skirt"].includes(k))return ["bottom",k];
 if(k==="shoes")return ["shoes","shoes"];
 if(k==="sock")return ["socks","sock"];
 return null;
}
const fitJobs=new Map(),fitFailures=new Set();let fitQueue=Promise.resolve();
function fitEligible(i){return !!(i.cutout&&i.useCutout)}
function staleForm(i){return i.fit3d?.kind!==ClosetteGarmentFit.expectedKind(i)&&(!!i.form3d&&i.form3d!=="auto"||ClosetteGarmentFit.expectedKind(i)==="tank")}
function needsTexture(i){return !!garmentSlot(i)&&!!i.photo&&i.texture4?.version!==7}
function hasMissingViewFit(i){return Object.values(i.garmentViews||{}).some(v=>v?.cutout&&v.useCutout&&!v.fit3d)}
const ownPoseCache=new Map();
function scheduleOwnPose(){/* PhotoFit caches the full silhouette and pose itself. */}
function ensureFits(){
 scheduleOwnPose();
 for(const i of pieces()){
  if((!fitEligible(i)||i.fit3d&&!staleForm(i))&&(ownMode()||!needsTexture(i))&&!hasMissingViewFit(i)||fitJobs.has(i.id)||fitFailures.has(i.id))continue;
  const job={item:i,source:i.cutout||i.photo};fitJobs.set(i.id,job);
  fitQueue=fitQueue.catch(()=>{}).then(async()=>{
   try{
    if(getItem(i.id)!==i)return;
    const hadFit=!!i.fit3d;
    const quickPair=garmentSlot(i);
    if(quickPair&&needsTexture(i)&&!ownMode()&&i.useCutout&&i.cutout&&i.captureMode!=="worn"&&!staleForm(i)){i.texture4=await ClosetteGarmentViews.compose(i,quickPair[0],quickPair[1]);if(getItem(i.id)!==i)return;if(view==="studio"&&!ownMode())refreshAvatar()}
    if(fitEligible(i)&&(!i.fit3d||staleForm(i))){if(i.captureMode==="worn"||i.texture4?.version!==7)i.texture4=null;i.fit3d=await ClosetteGarmentFit.normalize({...i,garmentView:"front"},i.manualQuad)}
    if(getItem(i.id)!==i||job.source!==(i.cutout||i.photo))return;
    const pair=garmentSlot(i);
    for(const key of ["right","back","left"]){
     const v=i.garmentViews?.[key];if(!v?.cutout||!v.useCutout||v.fit3d)continue;
     try{v.fit3d=await ClosetteGarmentFit.normalize({...i,...v,garmentView:key},v.manualQuad)}catch(e){console.warn("View fit approximation",e);fitFailures.add(i.id)}
    }
    if(pair&&needsTexture(i)&&!ownMode())i.texture4=await ClosetteGarmentViews.compose(i,pair[0],pair[1]);
    if(!ownMode()&&!hadFit&&i.fit3d&&!state.positions[i.id])state.positions[i.id]=defaultPos(i);
    await persist();
   }catch(e){console.warn("Closette fit",e);fitFailures.add(i.id)}
   finally{fitJobs.delete(i.id);if(view==="studio"){if(ownMode()||!garmentSlot(i))render();else{refreshAvatar();updateRotationDisplay()}}}
  });
 }
}
function avatarSettings(){
 const arr=pieces().sort((a,b)=>layerOrder(a)-layerOrder(b)),garments={};
 for(const i of arr){
  const pair=garmentSlot(i);if(!pair)continue;const [slot,kind]=pair,def=defaultPos(i),p=state.positions[i.id]||def;
  const multi=[6,7].includes(i.texture4?.version)?i.texture4:null;
  garments[slot]={id:i.id,kind,style:[i.category,i.type,i.name].join(" "),color:i.color,ease:/jogging|hoodie|oversize|baggy|wide|locker|cargo/i.test(i.category+" "+i.name+" "+i.type)?.019:/jacke|pullover/i.test(i.category)?.010:0,autoLength:i.fit3d?.bodyLength||null,photo:multi?.photo||"",atlas:false,multi:!!multi,textured6:!!multi,viewFlags:multi?.flags||[0,0,0,0],fittedUV:multi?.version===7,shapeHint:multi?.shapeHint||null,fit:{width:p.w/def.w,height:p.h/def.h,x:(p.x-def.x)/def.w,y:(p.y-def.y)/def.h}};
 }
 if(["dress","jumpsuit"].includes(garments.top?.kind))delete garments.bottom;
 return {...avatarProfileSettings(),garments};
}
function refreshAvatar(){const host=$("#avatar-host");if(host){ensureFits();ClosetteAvatar.mount(host,avatarSettings(),angle);updateRotationDisplay()}}

function render(scrollPosition){
  ownDrawToken++;clearTimeout(ownTimer);ownLastFrame=null;ownSessionFrame=null;
  // A tab or board change is only a presentation change, not a new inference.
  reconcileOwnSession();
  const c=$("#content"),top=scrollPosition===undefined?c.scrollTop:scrollPosition;
  renderNav();c.innerHTML=({studio:renderStudio,closet:renderCloset,outfits:renderOutfits,profile:renderProfile}[view])();
  c.scrollTop=top;updateNavigationInference();
  if(view==="studio"){if(!studioBoard()&&!ownMode())ensureFits();const host=$("#avatar-host");if(host){ClosetteAvatar.mount(host,avatarSettings(),angle);updateRotationDisplay();}else{ClosetteAvatar.unmount();if(!studioBoard()){if(ownSessions.value())requestAnimationFrame(()=>updateOwnLayers());else ownTimer=setTimeout(()=>updateOwnLayers(),340)}}bindStudioGestures();}
  else ClosetteAvatar.unmount();

}
function showModal(html){$("#modal-content").innerHTML=html;const d=$("#modal");if(!d.open)d.showModal()}
function closeModal(){globalThis.ClosetteSemanticScan?.clear();if($("#modal").open)$("#modal").close();modalData=null;outfitDraft=null;outfitDetailState=null;outfitToken++;scanToken++;}
function safeSelection(){
  let next={};for(const c of state.activeCats){const id=state.selected[c],i=getItem(id);if(i?.category===c)next[c]=id}
  state.selected=next;wheelPage=clamp(wheelPage,0,Math.max(0,Math.ceil(state.activeCats.length/4)-1));
}
const ownMode=()=>state.profile.mode==="own"&&!!state.profile.photos.front;
const studioBoard=()=>state.studioDisplay==="board";
function currentViewList(){return photoStudioViews.filter(([k])=>state.profile.photos[k]);}
const normalizedAngle=a=>((a%360)+360)%360;
const nearFront=a=>Math.min(normalizedAngle(a),360-normalizedAngle(a))<=6;
function currentView(){if(ownMode()){const a=currentViewList();angle=clamp(angle,0,a.length-1);return a[angle];}
 const a=normalizedAngle(angle);if(nearFront(a))return ["front","Vorne"];
 return ["orbit",Math.round(a)+"°"];
}
function studioNote(){if(ownMode()&&!studioBoard())return "Lokale Vorschau wird vorbereitet …";if(studioBoard())return "Kombiniere deine echten Kleidungsfotos unabhängig von der Anprobe.";if(pieces().some(i=>fitJobs.has(i.id)))return "KI richtet Kleidung und Ansichten aus …";if(pieces().some(i=>fitFailures.has(i.id)))return "Passform nicht erkannt · Im Kleidungsstück neu ausrichten.";return currentView()[0]!=="front"?(ownMode()?"Foto-Anprobe · fehlende Kleidungsperspektiven werden angenähert.":pieces().length?(pieces().some(i=>(i.texture4?.estimated||0)>0)?"3D-Vorschau · Nicht fotografierte Stoffseiten sind geschätzt.":pieces().some(i=>i.texture4)?"3D-Vorschau · Aufgenommene Stoffansichten.":"3D-Vorschau · Rückseiten und Seiten sind angenähert."):"3D-Avatar frei drehen."):state.activeCats.length?"Wische auf den Rädern oder ziehe ein Teil auf die Person.":"Wähle bis zu zehn Kategorien für dein Outfit."}
function updateRotationDisplay(){
 const frame=$("#model-frame"),value=$("#rotation-value");if(!frame||ownMode())return;
 const a=normalizedAngle(angle),front=nearFront(a);
 frame.classList.toggle("rotated",!front);if(value)value.textContent=Math.round(a)%360+"°";
 const label=$("#model-view-label");if(label)label.textContent=front?"Vorne":Math.round(a)%360+"°";
 const note=$("#studio-note");if(note)note.textContent=studioNote();
}
function setAvatarAngle(a){angle=normalizedAngle(a);ClosetteAvatar.setAngle(angle);updateRotationDisplay()}
function rotate(dir){
 if(!ownMode()){setAvatarAngle(angle+dir*30);return}
 const a=currentViewList();if(a.length<2){toast("Füge im Profil eine weitere Körperansicht hinzu.");return}
 angle=(angle+dir+a.length)%a.length;fitId=null;render();
}
function goFront(){angle=0;fitId=null;render()}
function defaultPos(i){
 const c=i.category,g=groupFor(c);
 if(!ownMode()){
  const m=ClosetteAvatar.modelMetrics(avatarProfileSettings()),s=m.shape,span=(top,bottom,w,x=50)=>({x,y:(m.percent(top)+m.percent(bottom))/2,w:clamp(w,8,105),h:clamp(m.percent(bottom)-m.percent(top),5,100)});
  if(c==="BH")return span(1.29,1.12,38*s.chest);
  if(g==="Oberteile"||g==="Jacken"||["Sportoberteil","Sportjacke","Unterhemd"].includes(c)){
   let long=g==="Jacken"||["Pullover","Hoodie","Langarmshirt","Sweatshirt","Strickjacke","Bluse & Hemd","Sportjacke"].includes(c);
   return span(1.44,g==="Jacken"?.92:long?.98:1.00,(g==="Jacken"?62:long?57:50)*s.shoulder);
  }
  if(["Lange Hose","Jeans","Leggings","Jogginghose","Strumpfhose"].includes(c))return span(1.025,.075,41*s.hips);
  if(["Kurze Hose","Unterhose","Sporthose","Badebekleidung"].includes(c))return span(1.025,c==="Unterhose"?.83:.55,43*s.hips);
  if(c==="Rock")return span(1.03,.47,51*s.hips);
  if(g==="Kleider & Einteiler"||c==="Schlafanzug"||c==="Arbeitskleidung")return span(1.44,.35,64*s.shoulder);
  if(c==="Schuhe")return span(.115,-.025,39*s.hips);
  if(c==="Socken")return span(.21,.02,36*s.hips);
  if(c==="Schal")return span(1.55,1.20,44*s.shoulder);
  if(c==="Tasche")return span(1.13,.68,32,73);
  if(c==="Gürtel")return span(1.075,.97,37*s.waist);
  if(c==="Mütze & Hut")return span(1.93,1.75,39);
  if(c==="Brille")return span(1.743,1.65,28);
  if(c==="Krawatte & Fliege")return span(1.46,1.04,22);
  if(c==="Handschuhe")return span(.91,.75,25,74);
  return span(1.49,1.31,36);
 }
 if(c==="BH")return{x:50,y:35,w:43,h:15};
 if(g==="Oberteile"||g==="Jacken"||c==="Sportoberteil"||c==="Sportjacke"||c==="Unterhemd")return{x:50,y:36,w:g==="Jacken"?65:59,h:31};
 if(["Lange Hose","Jeans","Leggings","Jogginghose","Strumpfhose"].includes(c))return{x:50,y:68,w:52,h:47};
 if(["Kurze Hose","Unterhose","Sporthose","Badebekleidung"].includes(c))return{x:50,y:57,w:51,h:c==="Unterhose"?14:25};
 if(c==="Rock")return{x:50,y:63,w:59,h:36};
 if(g==="Kleider & Einteiler"||c==="Schlafanzug"||c==="Arbeitskleidung")return{x:50,y:54,w:76,h:65};
 if(c==="Schuhe")return{x:50,y:94,w:55,h:12};
 if(c==="Socken")return{x:50,y:89,w:35,h:13};
 if(c==="Schal")return{x:50,y:25,w:63,h:25};
 if(c==="Tasche")return{x:79,y:57,w:39,h:29};
 if(c==="Gürtel")return{x:50,y:48,w:52,h:7};
 if(c==="Mütze & Hut")return{x:50,y:11,w:48,h:19};
 if(c==="Brille")return{x:50,y:12,w:29,h:6};
 if(c==="Krawatte & Fliege")return{x:50,y:30,w:27,h:22};
 if(c==="Handschuhe")return{x:72,y:57,w:24,h:17};
 return{x:50,y:31,w:43,h:13};
}
const pos=i=>state.positions[i.id]||defaultPos(i);
function layerOrder(i){const c=i.category,g=groupFor(c);if(["Unterhose","BH","Unterhemd","Socken","Strumpfhose"].includes(c))return 1;if(g==="Unterteile"||c==="Sporthose")return 3;if(g==="Oberteile"||c==="Sportoberteil")return ClosetteGarmentFit.expectedKind(i)==="long"?4.5:4;if(g==="Kleider & Einteiler")return 5;if(g==="Jacken"||c==="Sportjacke")return 6;if(c==="Schuhe")return 7;return 8}
const ownFitDefault=()=>({x:0,y:0,w:1,h:1});
let fabricFinish="natural",photoQuality="mobile";
try{const v=localStorage.getItem("closette-finish");if(["natural","raw","soft"].includes(v))fabricFinish=v}catch{}
try{const saved=localStorage.getItem("closette-photo-quality");if(["fast","mobile","high"].includes(saved))photoQuality=saved}catch{}
ClosettePhotoFit.setFinish(fabricFinish);ClosettePhotoFit.setQuality(photoQuality==="fast"?"fast":"high");
function finishControl(){
 return '<div class="row-wrap" style="justify-content:center;margin:8px 0" role="group" aria-label="Stoff in der Konturvorschau">'+[["raw","Originalstoff"],["natural","Natürlich"],["soft","Glatter"]].map(([v,l])=>'<button class="pill '+(v===fabricFinish?'active':'')+'" data-action="fabric-finish" data-value="'+v+'" aria-pressed="'+(v===fabricFinish)+'">'+l+'</button>').join("")+'</div><div class="row-wrap" style="justify-content:center;margin:4px 0" role="group" aria-label="Bildqualität">'+[["high","KI HD"],["mobile","KI Mobil"],["fast","2D-Vorschau"]].map(([v,l])=>'<button class="pill '+(v===photoQuality?'active':'')+'" data-action="photo-quality" data-value="'+v+'" aria-pressed="'+(v===photoQuality)+'">'+l+'</button>').join("")+'</div>'
}
let ownDrawToken=0,ownLastFrame=null,ownTimer=null;
const ownAdjustments=(key=currentView()[0])=>key==="back"?state.ownAdjustBack:state.ownAdjust;
function photoFitPosition(i){const a=ownAdjustments()[i.id]||ownFitDefault();return {x:50+a.x*100,y:50+a.y*100,w:a.w*100,h:a.h*100}}
function placeOwnBox(frame,result,source){
 if(frame!==$("#model-frame")||!result)return;
 const img=frame.querySelector(".model-image.own"),canvas=frame.querySelector("#photo-fit-canvas");if(!canvas||!result.studio&&!img?.naturalWidth)return;
 const fw=frame.clientWidth,fh=frame.clientHeight,cw=result.studio?canvas.width:img.naturalWidth,ch=result.studio?canvas.height:img.naturalHeight,s=Math.min(fw/cw,fh/ch),w=cw*s,h=ch*s,l=(fw-w)/2,t=(fh-h)/2;
 Object.assign(canvas.style,{left:l+"px",top:t+"px",width:w+"px",height:h+"px"});
 const box=frame.querySelector(".photo-fit-handle");if(box){const q=result.boxes[box.dataset.layerId];box.hidden=!q;if(q)Object.assign(box.style,{left:l+w*q[0]+"px",top:t+h*q[1]+"px",width:w*q[2]+"px",height:h*q[3]+"px",transform:"none"})}
}
let photoPreviewState="loading",neuralState={status:"empty"},neuralEnabled=photoQuality!=="fast",ownSessionFrame=null;
try{if(localStorage.getItem("closette-neural-auto")==="off")neuralEnabled=false}catch{}
function updateFashnClock(){
 const panel=$("#fashn-clock");if(!panel)return;
 const working=view==="studio"&&ownMode()&&!studioBoard()&&neuralState.status==="working";
 panel.hidden=!working;if(!working)return;
 const c=ClosetteFashnStudio.clock(neuralState);
 const bar=$("#fashn-progress"),phase=$("#fashn-phase"),elapsed=$("#fashn-elapsed"),remaining=$("#fashn-remaining");
 if(phase)phase.textContent=neuralState.message||"KI-Ergebnis wird vorbereitet";
 if(elapsed)elapsed.textContent="Vergangen "+ClosetteFashnStudio.formatTime(c.elapsed);
 if(remaining)remaining.textContent=c.remaining!==null?"Noch ca. "+ClosetteFashnStudio.formatTime(c.remaining):c.percent===100?"Bild wird fertiggestellt":c.percent===null?"Restzeit noch unbekannt":"Restzeit wird geschätzt";
 if(bar){if(c.percent===null){bar.removeAttribute("value");bar.setAttribute("aria-label","KI wird vorbereitet")}else{bar.value=c.percent;bar.setAttribute("aria-label","Berechnung "+c.percent+" Prozent")}}
 const percent=$("#fashn-percent");if(percent)percent.textContent=c.percent===null?"":c.percent+" %";
}
setInterval(()=>{if(neuralState.status==="working")updateFashnClock()},1000);
function fashnClockHTML(){
 return '<section id="fashn-clock" class="fashn-clock" hidden><div class="fashn-clock-head"><strong id="fashn-phase">KI wird vorbereitet</strong><strong id="fashn-percent"></strong></div><progress id="fashn-progress" max="100" aria-label="KI-Fortschritt"></progress><div class="fashn-clock-times"><span id="fashn-elapsed">Vergangen 0:00</span><span id="fashn-remaining">Restzeit noch unbekannt</span></div></section>';
}
function showOwnStatus(){
 updateFashnClock();
 const note=$("#studio-note"),label=$("#model-view-label"),frame=$("#model-frame"),retry=$('[data-action="retry-neural"]');
 if(!frame||!ownMode()||studioBoard())return;
 const neural=neuralState,ready=neural.status==="done",working=neural.status==="working",baseLabel=currentView()[1];
 if(label)label.textContent=working?"Original · KI berechnet":ready?"FASHN-KI · "+baseLabel:photoPreviewState==="ready"?(baseLabel==="Hinten"&&pieces().some(i=>!i.garmentViews?.back)?"2D · Hinten geschätzt":"2D · "+baseLabel):photoPreviewState==="partial"?"Teilvorschau · "+baseLabel:photoPreviewState==="source"?"Kleidungsfoto prüfen · "+baseLabel:photoPreviewState==="failed"?"Körper nicht erkannt · "+baseLabel:photoPreviewState==="loading"?"Anprobe läuft · "+baseLabel:photoPreviewState==="reference"?"Referenzfoto · "+baseLabel:"Original · "+baseLabel;
 if(retry)retry.hidden=neural.status!=="error";
 if(!note)return;
 if(ready){note.textContent=neural.cached?"KI-Ergebnis aus dem lokalen Speicher.":("FASHN · "+(neural.elapsed/1000).toFixed(1)+" s. KI-generierte Anprobe · Passform ist geschätzt.");return}
 let fit=photoPreviewState==="ready"?(baseLabel==="Hinten"&&pieces().some(i=>!i.garmentViews?.back)?"Rückseite geschätzt · Schnitt, Nähte und Taschen können abweichen.":"Anprobe-Test · Passform ist eine Annäherung."):photoPreviewState==="partial"?"Einige Teile konnten nicht sicher angepasst werden. Prüfe die Fotos.":photoPreviewState==="empty"?"Wähle deine Kleidungsstücke.":photoPreviewState==="source"?"Keines der ausgewählten Kleidungsfotos konnte sicher freigestellt werden. Die Originalfotos wurden nicht verändert.":photoPreviewState==="failed"?"Körperpunkte nicht sicher erkannt. Nutze ein aufrechtes Ganzkörperfoto mit sichtbaren Schultern, Hüfte, Knien und Füßen; die Arme etwas vom Körper entfernt.":"Körperpunkte werden bestimmt …";
 if(ownLastFrame?.result.assets&&["partial","source"].includes(photoPreviewState)){const ids=Object.keys(ownLastFrame.result.assets).filter(id=>ownLastFrame.result.assets[id]==="unusable"),names=ids.map(id=>getItem(id)?.name).filter(Boolean);if(names.length)fit="Foto prüfen: "+names.join(", ")+". Die übrigen Teile werden angezeigt; gespeicherte Bilder bleiben erhalten.";}
 if(photoPreviewState==="partial"&&ownLastFrame?.result.remaining?.length)fit="Ein Teil der Kleidung vom Körperfoto bleibt sichtbar. Nutze ein neutrales, körpernahes Referenzoutfit; die Vorschau kann verdeckte Haut oder Stoff nicht sicher rekonstruieren.";
 if(working)fit=window.NativeUpdate?.backgroundFashnSupported?.()?"Die KI berechnet dein Outfit lokal. Du kannst die App minimieren oder zu Schrank, Outfits und Profil wechseln.":"Die KI berechnet dein Outfit lokal. Du kannst währenddessen abbrechen.";
 else if(neural.status==="error")fit+=" "+neural.why;
 else if(["setup","base","garment"].includes(neural.status))fit+=" "+neural.why;
 else if(neural.status==="unsupported")fit+=" "+neural.why;
 note.textContent=fit;
}
// The calculation belongs to the outfit, not to the current DOM or tab.
const ownSessions=ClosetteFashnStudio.session(()=>neuralStudio.cancel());
function ownContext(){
 if(!ownMode())return null;
 const [key]=currentView(),items=pieces().sort((a,b)=>layerOrder(a)-layerOrder(b));
 return [key,baseNeuralPhoto(key),key==="back"?state.profile.photos.front:null,
  neuralEnabled,photoQuality,neuralEnabled&&photoQuality!=="fast"&&!fitId?"generative":fabricFinish,fitId,modelCount(),JSON.stringify(ownAdjustments(key)),...items.flatMap(i=>{const r=key==="front"?i:i.garmentViews?.[key];return [i.id,i.category,i.type,i.name,i.color,r?.photo,r?.cutout,r?.original,r?.captureMode,r?.useCutout,JSON.stringify(r?.crop||null),JSON.stringify(r?.selection||null)]})];
}
function reconcileOwnSession(){
 ownSessions.reconcile(ownContext());
 if(!ownSessions.value()){neuralState={status:"empty"};photoPreviewState="loading"}
}
function paintOwnSession(session=ownSessions.value()){
 if(!session||!ownSessions.current(session))return;
 neuralState=session.status;photoPreviewState=session.preview;
 if(view!=="studio"||!ownMode()||studioBoard()){updateNavigationInference();return}
 const frame=$("#model-frame"),canvas=frame?.querySelector("#photo-fit-canvas"),im=frame?.querySelector(".model-image.own");
 if(!canvas||!im)return;
 ownSessionFrame=frame;
 if(im.getAttribute("src")!==session.source)im.src=session.source;
 const result=session.result;
 if(result?.canvas){
  if(ownLastFrame?.frame!==frame||ownLastFrame.result!==result){canvas.width=result.canvas.width;canvas.height=result.canvas.height;canvas.getContext("2d").drawImage(result.canvas,0,0);}
  ownLastFrame={frame,result,source:session.source};placeOwnBox(frame,result,session.source);
  canvas.hidden=false;im.style.opacity=result.studio?"0":"1";
  if(!im.naturalWidth)im.addEventListener("load",()=>{if(frame===$("#model-frame")&&ownSessions.current(session))placeOwnBox(frame,result,session.source)},{once:true});
 }else{canvas.getContext("2d").clearRect(0,0,canvas.width,canvas.height);im.style.opacity=session.preview==="loading"?"0":"1";}
 im.dataset.neural=session.status.status==="done"?"ready":session.status.status==="working"?"pending":"original";
 if(session.status.status==="done"){const box=$(".photo-fit-handle");if(box)box.hidden=true}
 showOwnStatus();updateNavigationInference();
}
function updateNavigationInference(){
 const status=ownSessions.value()?.status.status;
 for(const el of $$('[data-nav="studio"]')){
  const running=status==="working";
  el.classList.toggle("inference-running",running);
  el.setAttribute("aria-label",running?"Studio – KI berechnet":status==="done"?"Studio – Anprobe fertig":"Studio");
 }
}
const neuralStudio=ClosetteFashnStudio.create(window.NativeUpdate,info=>{
 const session=ownSessions.value();if(!session)return;
 if(info.status==="done"){
  const job=session.job;if(!job)return;
  session.status={status:"working",compositing:true,startedAt:session.status.startedAt,message:"Ergebnis wird angezeigt"};
  paintOwnSession(session);
  ClosettePhotoFit.fashnResult(job,info.image).then(r=>{
   if(!ownSessions.current(session))return;
   if(!r?.studio)throw Error("KI-Bild nicht sicher registriert.");
   session.result=r;session.status={...info,image:undefined};session.preview="ready";session.job=null;ownSessions.remember(session);
   paintOwnSession(session);
  }).catch(()=>{if(!ownSessions.current(session))return;session.status={status:"error",why:"KI-Ergebnis nicht sicher genug. Das Original bleibt sichtbar."};session.job=null;paintOwnSession(session)});
 }else{session.status=info;if(info.status!=="working")session.job=null;paintOwnSession(session)}
});
window.closetteStudioResult=(token,message,image,cached,elapsed)=>neuralStudio.result(token,message,image,cached,elapsed);
window.closetteFashnProgress=(token,message,done,total)=>neuralStudio.progress(token,message,done,total);
let lastModelCount=null,lastInstancesReady=null;
function modelCount(){return ClosetteFashnStudio.ready(window.NativeUpdate)?1:0}
window.closetteNativeResume=()=>{const n=modelCount(),r=!!window.ClosetteInstanceScan?.available();if(n!==lastModelCount||r!==lastInstancesReady){lastModelCount=n;lastInstancesReady=r;if(view==="studio"||view==="profile")render()}};

function baseNeuralPhoto(key="front"){return key==="front"?(neuralEnabled&&state.profile.neuralPhoto||state.profile.photos.front):state.profile.photos[key]}
async function updateOwnLayers(retry=false){
 const frame=$("#model-frame"),canvas=frame?.querySelector("#photo-fit-canvas");
 if(view!=="studio"||!ownMode()||studioBoard()||!canvas)return;
 const context=ownContext(),existing=ownSessions.value();
 const session=ownSessions.select(context,retry===true);
 if(existing===session||session?.restored){if(session)session.restored=false;paintOwnSession(session);return}
 const [key,source,reference]=context,items=pieces().sort((a,b)=>layerOrder(a)-layerOrder(b)),adjustments={...ownAdjustments(key)};
 Object.assign(session,{source,preview:items.length?"loading":"empty",status:{status:"empty"},result:null,job:null});
 const current=()=>ownSessions.current(session);
 const display=(result,kind)=>{if(current()){session.result=result;session.preview=kind;paintOwnSession(session)}};
 const hasGarmentViews=key==="front"||items.every(i=>i.garmentViews?.[key]?.photo);
 const ai=neuralEnabled&&photoQuality!=="fast"&&!fitId&&hasGarmentViews,refine=photoQuality==="mobile"&&typeof window.NativeUpdate?.renderFashnRefined==="function";
 if(ai&&items.length&&ClosetteFashnStudio.eligible(key,items)&&modelCount())
  session.status={status:"working",message:"Körper und Kleidungsfotos werden vorbereitet",startedAt:Date.now()};
 paintOwnSession(session);
 try{
  const blank=document.createElement("canvas");blank.width=blank.height=2;
  const generative=ai&&items.length&&ClosetteFashnStudio.eligible(key,items)&&modelCount();
  const base=generative?null:await ClosettePhotoFit.studio(source,key,{canvas:blank,boxes:{}},reference);
  if(!current())return;
  if(base?.studio)display(base,items.length?"loading":"empty");else if(!generative){session.preview="empty";paintOwnSession(session)}else{session.preview="reference";paintOwnSession(session)}
  if(!items.length)return;
  if(!hasGarmentViews&&neuralEnabled&&photoQuality!=="fast")session.status={status:"unsupported",why:"Nicht fotografierte Rückseiten werden nur als Stoffvorschau geschätzt."};
  if(ai){
   if(!ClosetteFashnStudio.eligible(key,items)){
    session.status={status:"unsupported",why:"KI unterstützt derzeit T-Shirts, Pullover und lange Hosen. Für andere Teile steht die 2D-Vorschau bereit."};
   }else if(!modelCount()){
    session.status={status:"setup",why:"KI optional einrichten – Kleiderschrank und Outfit-Speicherung sind bereits nutzbar."};
   }else{
    const job=await ClosettePhotoFit.fashnInput(source,key,items,current,refine,reference);
    if(!current())return;if(!job)throw Error("Fotos konnten nicht sicher vorbereitet werden.");
    session.job=job;job.startedAt=session.status.startedAt;job.profile=refine&&job.warm?"refine":photoQuality==="mobile"?"mobile":"hd";neuralStudio.begin(job);return;
   }
  }
  // With no installed models, the starter app still offers a local 2D preview.
  let result=await ClosettePhotoFit.render(source,key,items,adjustments,reference,{isCurrent:current});
  if(!current())return;
  try{result=await ClosettePhotoFit.studio(source,key,result,reference)}catch(e){console.warn("Studio",e)}
  if(!current())return;
  if(result.studio&&result.untracked){display(result,"failed");return}
  if(!result.untracked&&Object.keys(result.boxes).length){display(result,result.missing.length||result.remaining?.length?"partial":"ready");if(session.preview==="ready")ownSessions.remember(session)}
  else if(!result.untracked&&result.assets&&Object.values(result.assets).includes("unusable"))display(result,"source");
  else{session.preview="failed";paintOwnSession(session)}
 }catch(e){if(current()){session.preview=session.result?"ready":"failed";session.status={status:"error",why:String(e?.message||"KI-Anprobe nicht verfügbar")};session.job=null;paintOwnSession(session)}}
}
function cancelOwnSession(forget=false){ownSessions.invalidate();if(forget)neuralStudio.cancel(true);neuralState={status:"empty"};photoPreviewState="loading";updateNavigationInference()}
function clearStoredTryOns(){ownSessions.clearCompleted();ClosettePhotoFit.clearPreparedTryOns?.();cancelOwnSession(true);try{window.NativeUpdate?.clearStoredTryOns?.()}catch{}}
function neuralControls(){
 if(!ownMode()||studioBoard())return "";
 const count=modelCount();lastModelCount=count;
 return '<div class="neural-tools"><div class="neural-tools-head"><strong>KI-Anprobe · Beta</strong><span class="muted">'+(count?'Modelle bereit':'Optional einrichten')+'</span></div><div class="row-wrap">'+(!count?'<button class="btn primary small" data-action="setup-neural">'+ico("download")+' KI einrichten</button>':'')+'<button class="btn secondary small" data-action="neural-base">'+ico("camera")+' '+(state.profile.neuralPhoto?'KI-Foto ändern':'KI-Referenzfoto')+'</button>'+(state.profile.neuralPhoto?button("trash","delete-neural-base","KI-Referenzfoto löschen","","mini-icon"):"")+'</div><div class="row-wrap"><button class="btn small secondary" data-action="toggle-neural" aria-pressed="'+neuralEnabled+'">'+(neuralEnabled?'KI: An':'KI: Aus')+'</button><button class="btn small secondary" data-action="cancel-neural">Abbrechen</button><button class="btn small secondary" data-action="retry-neural" hidden>KI erneut versuchen</button></div><p class="muted">KI Mobil: schnelle Stoffverfeinerung. Bei sichtbar alter Kleidung wird bei Bedarf vollständig neu berechnet. KI HD: 10 Schritte, experimentell. Beide ohne Internet. 2D-Vorschau ist keine KI-Anprobe. Ergebnisse bleiben lokal gespeichert.</p><input id="neural-base-file" class="hidden" type="file" accept="image/*"></div>';
}

function queueOwnFit(){reconcileOwnSession();clearTimeout(ownTimer);ownTimer=setTimeout(updateOwnLayers,120)}
window.addEventListener("resize",()=>{const r=ownLastFrame;if(r)placeOwnBox(r.frame,r.result,r.source)});
function modelHTML(){
 const [key,label]=currentView(),own=ownMode();
 const chosen=pieces().sort((a,b)=>layerOrder(a)-layerOrder(b));
 if(studioBoard())return '<div class="model-topline"><span class="model-mode">Dein Outfit</span>'+(chosen.length?'<button class="small-link" data-action="clear-look">Alles abwählen</button>':'')+'</div><div class="outfit-board" id="model-frame">'+(chosen.length?chosen.map(i=>'<div class="board-piece">'+thumb(i)+'<span>'+esc(i.name)+'</span></div>').join(""):'<p class="muted board-empty">Wähle deine Kleidungsstücke unten aus.</p>')+'</div>';
 const layers=own?'<canvas id="photo-fit-canvas" class="photo-fit-canvas" aria-label="Lokale Outfit-Vorschau"></canvas>'+(fitId?'<div class="garment-layer editing photo-fit-handle" data-layer-id="'+esc(fitId)+'" hidden></div>':''):chosen.map(i=>{
   let is3D=!own&&!!garmentSlot(i);if(is3D&&fitId!==i.id)return "";
   const record=i;
   const src=record?.fit3d?.preview||(record?.cutout&&record?.useCutout?record.cutout:record?.photo);
   let p=pos(i);
   return '<div class="garment-layer '+(fitId===i.id?'editing':'')+(is3D?' fit-3d':'')+'" data-layer-id="'+esc(i.id)+'" style="--x:'+p.x+'%;--y:'+p.y+'%;--w:'+p.w+'%;--h:'+p.h+'%;--fit-angle:'+(p.rotation||0)+'deg">'+(is3D||!src?"":'<img src="'+esc(src)+'" alt="'+esc(i.name)+'" draggable="false">')+'</div>'
 }).join("");
 const fallback=chosen.filter(i=>garmentSlot(i)).map(i=>{const p=pos(i),src=i.fit3d?.preview||(i.cutout&&i.useCutout?i.cutout:i.photo);return '<img class="avatar-garment-fallback" alt="'+esc(i.name)+'" src="'+esc(src)+'" style="--x:'+p.x+'%;--y:'+p.y+'%;--w:'+p.w+'%;--h:'+p.h+'%">' }).join("");
 const model=own?'<img class="model-image own" src="'+esc(baseNeuralPhoto(key))+'" alt="Körperansicht '+label+'" draggable="false">':'<div id="avatar-host" class="avatar-host"><div class="avatar-ground"></div><img class="avatar-preview-image" src="'+avatarPreview()+'" alt="3D-Figur" draggable="false">'+fallback+'<span class="avatar-fallback-note">Statische Vorschau · 3D nicht verfügbar</span></div>';
 return '<div class="model-topline"><span class="model-mode">'+(own?'Eigene Fotos · Anprobe':'3D-Avatar · Vorschau')+'</span><button class="small-link" data-action="person-settings">'+ico("profile")+' Person</button></div>'+(own?fashnClockHTML():'')+'<div class="model-frame '+(!own?'is-avatar ':'is-own ') +(!own&&key!=="front"?'rotated':'')+'" id="model-frame" data-rotate="true">'+model+layers+'<div class="model-view-label" id="model-view-label">'+label+ '</div></div>'+(own?'<div class="photo-view-switch" role="group" aria-label="Fotoansicht">'+photoStudioViews.map(([k,l])=>'<button class="pill '+(k===key?'active':'')+'" data-action="own-view" data-view="'+k+'" aria-pressed="'+(k===key)+'">'+(!state.profile.photos[k]?ico("camera")+' ':'')+l+'</button>').join("")+'</div>'+finishControl():'<div class="rotation-bar">'+button("left","rotate","Nach links drehen",'data-dir="-1"')+'<button class="rotation-reset" data-action="reset-rotation" aria-label="Zur Vorderansicht"><span id="rotation-value">'+Math.round(normalizedAngle(angle))+'°</span>'+ico("rotate")+'</button>'+button("right","rotate","Nach rechts drehen",'data-dir="1"')+'</div><p class="rotation-hint">Mit dem Finger frei drehen</p>');
}
function wheelHTML(cat){
  if(!cat)return '<div class="wheel-spacer"></div>';
  const items=state.items.filter(i=>i.category===cat);
  const selected=getItem(state.selected[cat]),candidate=getItem(wheelCandidate[cat])||selected||items[0],ready=!!candidate;
  const index=candidate?items.findIndex(i=>i.id===candidate.id):-1;
  return '<section class="wheel" data-wheel="'+esc(cat)+'"><div class="wheel-label">'+esc(cat)+'</div>'+(!ready?'<button class="wheel-empty" data-action="add-item" data-category="'+esc(cat)+'">'+ico("plus")+'<span>Foto</span></button>':'<div class="wheel-controls">'+button("up","cycle","Vorheriges "+cat,'data-category="'+esc(cat)+'" data-dir="-1"','wheel-arrow')+'<button class="wheel-card '+(selected?.id===candidate.id?'selected':'')+'" data-action="apply-piece" data-id="'+esc(candidate.id)+'" data-drag-item="'+esc(candidate.id)+'" aria-label="'+esc(candidate.name)+' anziehen">'+thumb(candidate)+(selected?.id===candidate.id?'<span class="wheel-check">'+ico("check")+'</span>':'')+'</button>'+button("down","cycle","Nächstes "+cat,'data-category="'+esc(cat)+'" data-dir="1"','wheel-arrow')+'</div><span class="wheel-counter">'+(index+1)+' / '+items.length+'</span><span class="wheel-piece-name">'+esc(candidate.name)+'</span>'+(selected?'<button class="wheel-remove" data-action="remove-piece" data-category="'+esc(cat)+'">Abwählen</button>':'<button class="wheel-remove" data-action="apply-piece" data-id="'+esc(candidate.id)+'">Anziehen</button>'))+'</section>';
}
function renderStudio(){
 safeSelection();
 const pageCount=Math.max(1,Math.ceil(state.activeCats.length/4)),show=state.activeCats.slice(wheelPage*4,wheelPage*4+4),key=currentView()[0],selected=pieces();
 let active=selected.find(i=>i.id===fitId),p=active?(ownMode()?photoFitPosition(active):pos(active)):null;
 const wheelArea='<div class="wheel-rail left">'+wheelHTML(show[0])+wheelHTML(show[1])+'</div><div class="model-column">'+modelHTML()+'</div><div class="wheel-rail right">'+wheelHTML(show[2])+wheelHTML(show[3])+'</div>';
 return '<div class="page-heading studio-heading"><div><h1>Outfit Studio</h1><p class="muted">'+(selected.length?selected.length+' ausgewählt':'Dein digitaler Kleiderschrank')+'</p></div><button class="btn secondary" data-action="categories">'+ico("sliders")+' Kategorien <span class="small-count">'+state.activeCats.length+'</span></button></div><div class="studio-switch" role="group" aria-label="Studio-Modus"><button class="pill '+(studioBoard()?'active':'')+'" data-action="studio-display" data-display="board" aria-pressed="'+studioBoard()+'">Kombinieren</button><button class="pill '+(!studioBoard()?'active':'')+'" data-action="studio-display" data-display="fit" aria-pressed="'+!studioBoard()+'">Anprobe</button></div><section class="studio-panel"><div class="studio-grid '+(studioBoard()?'board-focus':ownMode()?'photo-focus':'')+'">'+wheelArea+'</div>'+('<p id="studio-note" class="studio-note" aria-live="polite">'+esc(studioNote())+'</p>')+(pageCount>1?'<div class="wheel-pages">'+button("left","wheel-page","Vorherige Kategorien",'data-dir="-1"')+'<span>Kategorien '+(wheelPage*4+1)+'–'+Math.min(state.activeCats.length,wheelPage*4+4)+' von '+state.activeCats.length+'</span>'+button("right","wheel-page","Nächste Kategorien",'data-dir="1"')+'</div>':'')+'</section>'+neuralControls()+'<div class="studio-actions"><button class="btn secondary" data-action="shuffle" '+(!state.items.length?"disabled":"")+'>'+ico("shuffle")+' Mixen</button><button class="btn primary" data-action="save-outfit" '+(!selected.length?"disabled":"")+'>'+ico("outfits")+' Look speichern</button></div>'+(selected.length&&!studioBoard()?'<div class="fit-panel"><div class="section-head"><h2>Look anpassen</h2><button class="small-link" data-action="clear-look">Alles abwählen</button></div><div class="fit-toolbar"><button class="btn small secondary" data-action="fit-all">'+ico("wand")+' Automatisch ausrichten</button></div><div class="fit-items">'+selected.map(i=>'<button class="fit-chip '+(i.id===fitId?'active':'')+'" data-action="fit-item" data-id="'+esc(i.id)+'">'+thumb(i)+'<span>'+esc(i.category)+'</span></button>').join("")+'</div>'+(active&&p?'<div class="fit-adjust"><p class="muted">Passe Breite und Länge an. Ziehe bei Bedarf das markierte Kleidungsstück an die richtige Stelle.</p><div class="fit-range"><label>Breite <input type="range" min="'+(ownMode()?65:8)+'" max="'+(ownMode()?155:105)+'" value="'+p.w+'" data-fit-size="w" aria-label="Breite"></label><label>Höhe <input type="range" min="'+(ownMode()?65:5)+'" max="'+(ownMode()?155:100)+'" value="'+p.h+'" data-fit-size="h" aria-label="Höhe"></label></div><div class="row-wrap"><button class="btn small" data-action="fit-reset">Position zurücksetzen</button><button class="btn small secondary" data-action="edit-item" data-id="'+esc(active.id)+'">Kleidungsfoto bearbeiten</button><button class="btn small primary" data-action="fit-done">Fertig</button></div></div>':'')+'</div>':'')+(!state.items.length?'<div class="compact-empty">'+ico("scan")+'<div><h3>Dein Schrank ist noch leer</h3><p class="muted">Fotografiere dein erstes Kleidungsstück.</p></div><button class="btn primary small" data-action="add-item">'+ico("plus")+' Scannen</button></div>':'')+'<p class="subtle-text">Alle Fotos bleiben auf diesem Gerät. Die Körperpunkt- und 3D-Vorschau sind Annäherungen. KI-Fotos sind keine 360°-Ansicht und keine exakte Größenberatung.</p>';
}
function chooseCategories(){
 let draft=new Set(state.activeCats);
 showModal('<div class="modal-inner"><div class="modal-head"><h2>Kategorien auswählen</h2>'+button("close","close-modal","Schließen")+'</div><p class="muted">Wähle bis zu 10 Kategorien. Vier Räder sind gleichzeitig sichtbar.</p><div class="search-box">'+ico("search")+'<input type="search" id="category-search" placeholder="Kategorie suchen" aria-label="Kategorie suchen"></div><div id="cat-count" class="selected-count">'+draft.size+' / 10 ausgewählt</div><div class="category-picker">'+groups.map(([group,cats])=>'<div class="category-group"><h3>'+esc(group)+'</h3>'+cats.map(cat=>'<label class="category-option" data-category-label="'+esc(cat)+'"><input type="checkbox" value="'+esc(cat)+'" '+(draft.has(cat)?"checked":"")+' class="cat-pick"><span>'+esc(cat)+'</span><small>'+state.items.filter(i=>i.category===cat).length+' Stück</small></label>').join("")+'</div>').join("")+'</div><button class="btn primary" data-action="apply-categories">Übernehmen</button></div>');
}
function selectionSlot(i){const g=groupFor(i.category);return (g==="Unterteile"&&i.category!=="Strumpfhose")||i.category==="Sporthose"?"bottom":g==="Schuhe"?"shoes":""}
function selectPiece(i){const slot=selectionSlot(i);if(slot)for(const [cat,id] of Object.entries(state.selected)){const old=getItem(id);if(old&&selectionSlot(old)===slot&&cat!==i.category){delete state.selected[cat];if(fitId===id)fitId=null}}state.selected[i.category]=i.id;wheelCandidate[i.category]=i.id}
function applyPiece(id){
 const i=getItem(id);if(!i)return;
 if(!state.activeCats.includes(i.category)){if(state.activeCats.length>=10){toast("Wähle höchstens 10 Kategorien.");return}state.activeCats.push(i.category);}
 selectPiece(i);
 if(!ownMode()&&!state.positions[id])state.positions[id]=defaultPos(i);
 persist();render();
}
function removePiece(cat){delete state.selected[cat];if(getItem(fitId)?.category===cat)fitId=null;persist();render()}
function cycle(cat,dir){
 let items=state.items.filter(i=>i.category===cat);if(!items.length)return;
 let index=items.findIndex(i=>i.id===(wheelCandidate[cat]||state.selected[cat]));if(index<0)index=dir>0?-1:0;
 applyPiece(items[(index+dir+items.length)%items.length].id);
}
function shuffle(){
 if(!state.items.length)return;
 if(!state.activeCats.length)state.activeCats=unique(state.items.map(i=>i.category)).slice(0,4);
 state.selected={};
 for(const cat of state.activeCats){let arr=state.items.filter(i=>i.category===cat);if(arr.length){let i=arr[Math.floor(Math.random()*arr.length)];selectPiece(i);if(!ownMode()&&!state.positions[i.id])state.positions[i.id]=defaultPos(i);}}
 angle=0;fitId=null;persist();render();toast("Neuer Look gemixt");
}
function catalogCards(q,limit=12,action="catalog-add"){
 const results=searchCatalog(q,limit);
 return results.length?results.map(e=>'<button type="button" class="catalog-result" data-action="'+action+'" data-category="'+esc(e.category)+'" data-type="'+esc(e.name)+'"><span><strong>'+esc(e.name)+'</strong><small>'+esc(e.name===e.category?e.group:e.category)+'</small></span>'+ico(action==="catalog-pick"?"check":"plus")+'</button>').join(""):'<p class="muted catalog-no-match">Keine passende Kleidungsart. Nutze „Sonstiges“ oder einen eigenen Namen.</p>';
}
function showCatalog(q=""){
 showModal('<div class="modal-inner"><div class="modal-head"><h2>Kleidungsarten entdecken</h2>'+button("close","close-modal","Schließen")+'</div><p class="muted">Finde eine Kleidungsart und fotografiere dann dein eigenes Teil. Keine Beispielkleidung wird gespeichert.</p><div class="search-box">'+ico("search")+'<input type="search" id="catalog-search" value="'+esc(q)+'" placeholder="z. B. Bomberjacke, Sneaker, Bluse" aria-label="Kleidungsarten suchen"></div><p class="subtle-text">'+catalogEntries.length+' Kleidungsarten · '+categories.length+' Kategorien</p><div id="catalog-results" class="catalog-list">'+catalogCards(q,q?60:100)+'</div></div>');
}
function renderCloset(){
 const available=unique(state.items.map(i=>i.category));
 return '<div class="page-heading"><div><h1>Mein Schrank</h1><p class="muted">'+state.items.length+' Kleidungsstück'+(state.items.length===1?'':'e')+'</p></div><button class="btn primary" data-action="add-item">'+ico("scan")+' Scannen</button></div><div class="wardrobe-search"><div class="search-box">'+ico("search")+'<input id="search" type="search" value="'+esc(query)+'" placeholder="Kleidungsart, Name oder Marke suchen" aria-label="Kleidungsstück suchen"></div><button class="btn secondary catalog-link" data-action="catalog">'+ico("search")+' Kleidungsarten</button></div><div class="filter-row">'+[["all","Alle"],["favorites","Favoriten"],...available.map(c=>[c,c])].map(([k,l])=>'<button class="pill '+(catFilter===k?'active':'')+'" data-filter="'+esc(k)+'">'+esc(l)+'</button>').join("")+'</div><div id="wardrobe-results">'+renderWardrobeResults()+'</div>';
}
function renderWardrobeResults(){
 let items=state.items.filter(i=>(catFilter==="all"||catFilter==="favorites"&&i.favorite||i.category===catFilter)&&(!query||matchText(query,[i.name,i.category,i.type,i.brand,i.size].join(" "))));
 const list=items.length?'<div class="wardrobe-grid">'+items.map(i=>'<article class="garment"><button class="garment-main" data-action="edit-item" data-id="'+esc(i.id)+'">'+thumb(i)+'<div class="garment-info"><h3>'+esc(i.name)+'</h3><span>'+esc(i.type||i.category)+(i.brand?' · '+esc(i.brand):'')+'</span></div></button><button class="fav '+(i.favorite?'is-fav':'')+'" data-action="toggle-fav" data-id="'+esc(i.id)+'" aria-label="'+(i.favorite?'Favorit entfernen':'Favorit speichern')+'">'+ico("outfits")+'</button></article>').join("")+'<button class="new-tile" data-action="add-item" data-category="'+esc(categories.includes(catFilter)?catFilter:"")+'">'+ico("plus")+'<span>Neues Teil</span></button></div>':'<div class="empty-state">'+ico("hanger")+'<h2>'+(query?'Nichts im Schrank gefunden':'Deine eigene Garderobe')+'</h2><p class="muted">'+(query?'Passende Kleidungsarten kannst du unten auswählen und hinzufügen.':'Keine vorgegebenen Kleidungsstücke. Fotografiere deine eigenen Sachen und sortiere sie ein.')+'</p><button class="btn primary" data-action="add-item" data-category="'+esc(categories.includes(catFilter)?catFilter:"")+'">'+ico("camera")+' Teil hinzufügen</button></div>';
 const suggestions=query?'<section class="settings-card catalog-suggestions"><div class="section-head"><h2>Passende Kleidungsarten</h2><button class="small-link" data-action="catalog">Alle ansehen</button></div><div class="catalog-list">'+catalogCards(query,6)+'</div></section>':"";
 return list+suggestions;
}
let outfitFilter="all",outfitQuery="";
function renderOutfits(){
 const saved=state.outfits;
 return '<div class="page-heading"><div><h1>Meine Outfits</h1><p class="muted">'+saved.length+' gespeicherte Looks</p></div><button class="btn primary" data-action="outfit-new">'+ico("camera")+' Outfit fotografieren</button></div><div class="outfit-switch"><button class="btn secondary" data-nav="studio">'+ico("layers")+' Look zusammenstellen</button></div><div class="search-box outfit-search">'+ico("search")+'<input id="outfit-search" type="search" value="'+esc(outfitQuery)+'" placeholder="Outfit-Name suchen" aria-label="Gespeicherte Outfits durchsuchen">'+button("close","clear-outfit-search","Suche leeren","","mini-icon")+'</div><div class="filter-row">'+[["all","Alle"],["photo","Fotografiert"],["studio","Zusammengestellt"]].map(([k,l])=>'<button class="pill '+(outfitFilter===k?'active':'')+'" data-action="outfit-filter" data-filter-value="'+k+'">'+l+'</button>').join("")+'</div><div id="outfit-results" aria-live="polite">'+renderOutfitResults()+'</div>';
}
function renderOutfitResults(){
 const saved=state.outfits,visible=ClosetteCatalog.filterOutfits(saved,outfitFilter,outfitQuery);
 return visible.length?'<div class="outfit-grid">'+visible.map(o=>{
   const list=Object.values(o.pieces).map(getItem).filter(Boolean),photo=o.kind==="photo";
   return '<article class="outfit-card"><button class="garment-main" data-action="open-outfit" data-id="'+esc(o.id)+'" aria-label="'+esc(o.name)+' öffnen">'+(photo?'<div class="outfit-photo-thumb"><img src="'+esc(o.photos.front)+'" alt="'+esc(o.name)+'" loading="lazy"><span>Foto-Outfit</span></div>':'<div class="outfit-collage">'+Array.from({length:Math.min(4,Math.max(1,list.length))},(_,j)=>thumb(list[j])).join("")+'</div>')+'<div class="outfit-info"><h3>'+esc(o.name)+'</h3><p class="muted">'+(photo?Object.keys(o.photos).length+' Ansicht'+(Object.keys(o.photos).length===1?'':'en')+(list.length?' · '+list.length+' verknüpft':''):list.length+' Teile')+' · '+new Date(o.date).toLocaleDateString("de-DE")+'</p></div></button><div class="outfit-actions"><button class="btn small secondary" data-action="open-outfit" data-id="'+esc(o.id)+'">Öffnen</button>'+button("trash","delete-outfit","Outfit löschen",'data-id="'+esc(o.id)+'"')+'</div></article>'
 }).join("")+'</div>':outfitQuery.trim()?'<div class="empty-state">'+ico("search")+'<h2>Keine passenden Outfits</h2><p class="muted">Versuche einen anderen Namen oder ändere den Filter.</p><button class="btn secondary" data-action="clear-outfit-search">Suche leeren</button></div>':'<div class="empty-state">'+ico("outfits")+'<h2>'+(saved.length?'Keine Looks in dieser Ansicht':'Deine Lieblingslooks')+'</h2><p class="muted">Fotografiere ein fertiges Outfit oder speichere einen selbst zusammengestellten Look im Studio.</p><button class="btn primary" data-action="outfit-new">'+ico("camera")+' Outfit fotografieren</button></div>';
}
function addChooser(){
 showModal('<div class="modal-inner"><div class="modal-head"><h2>Was möchtest du hinzufügen?</h2>'+button("close","close-modal","Schließen")+'</div><button class="add-choice" data-action="add-item">'+ico("hanger")+'<span><strong>Einzelnes Kleidungsstück</strong><small>Zum Kleiderschrank hinzufügen</small></span>'+ico("right")+'</button><button class="add-choice" data-action="outfit-new">'+ico("camera")+'<span><strong>Komplettes Outfit</strong><small>Fertigen Look fotografieren</small></span>'+ico("right")+'</button></div>');
}
function editPhotoOutfit(id=null){
 const old=state.outfits.find(o=>o.id===id&&o.kind==="photo");
 outfitDetailState=null;outfitToken++;outfitDraft={id:old?.id||null,name:old?.name||"Look "+new Date().toLocaleDateString("de-DE"),photos:{...(old?.photos||{})},key:"front"};drawPhotoOutfit();
}
function drawPhotoOutfit(){
 const d=outfitDraft;if(!d)return;const photo=d.photos[d.key],label=views.find(([k])=>k===d.key)?.[1]||"Vorne";
 showModal('<form class="modal-inner" id="photo-outfit-form"><div class="modal-head"><h2>'+(d.id?'Foto-Outfit bearbeiten':'Outfit fotografieren')+'</h2>'+button("close","close-modal","Schließen")+'</div><p class="muted">Fotografiere den kompletten Look von Kopf bis Fuß. Die Vorderseite genügt; weitere Perspektiven sind optional.</p><div class="outfit-view-tabs">'+views.map(([k,l])=>'<button type="button" class="pill '+(k===d.key?'active':'')+'" data-action="outfit-draft-view" data-view="'+k+'">'+esc(l)+(d.photos[k]?' ✓':'')+'</button>').join("")+'</div><div class="outfit-photo-preview">'+(photo?'<img src="'+esc(photo)+'" alt="'+esc(label)+'">':'<div>'+ico("camera")+'<strong>'+esc(label)+'</strong><p class="muted">Foto aufnehmen oder auswählen</p></div>')+'</div><div class="upload-buttons"><button type="button" class="btn primary" data-action="outfit-camera">'+ico("camera")+' Kamera</button><button type="button" class="btn secondary" data-action="outfit-gallery">'+ico("image")+' Galerie</button></div><input id="outfit-camera" class="hidden" type="file" accept="image/*" capture="environment"><input id="outfit-gallery" class="hidden" type="file" accept="image/*">'+(photo?'<button type="button" class="small-link" data-action="outfit-remove-photo">'+ico("trash")+' Diese Ansicht entfernen</button>':'')+'<label class="field"><span>Outfit-Name</span><input id="photo-outfit-name" maxlength="70" required value="'+esc(d.name)+'"></label><p class="subtle-text">Dieses Outfit wird separat gespeichert. Einzelteile können später gezielt mit der KI übernommen werden.</p><button type="submit" class="btn primary" '+(!d.photos.front?'disabled':'')+'>'+ico("check")+' Outfit speichern</button></form>')
}
function savePhotoOutfit(){
 const d=outfitDraft,name=$("#photo-outfit-name")?.value.trim();if(!d?.photos.front||!name)return;
 let o=state.outfits.find(x=>x.id===d.id);if(o){o.name=name;o.photos={...d.photos}}
 else {o={id:uid(),kind:"photo",name,date:new Date().toISOString(),photos:{...d.photos},pieces:{},activeCats:[],positions:{},ownAdjust:{}};state.outfits.unshift(o)}
 const id=o.id;closeModal();persist();changeView("outfits");openPhotoOutfit(id);toast("Foto-Outfit gespeichert")
}
function openPhotoOutfit(id){
 const o=state.outfits.find(x=>x.id===id&&x.kind==="photo");if(!o)return;
 outfitDraft=null;outfitToken++;outfitDetailState={id,key:"front",results:[],status:"",busy:false};drawPhotoDetail()
}
function drawPhotoDetail(){
 const d=outfitDetailState,o=state.outfits.find(x=>x.id===d?.id);if(!d||!o)return;
 const photo=o.photos[d.key],linked=Object.values(o.pieces).map(getItem).filter(Boolean);
 showModal('<div class="modal-inner"><div class="modal-head"><h2>'+esc(o.name)+'</h2>'+button("close","close-modal","Schließen")+'</div><div class="outfit-view-tabs">'+views.filter(([k])=>o.photos[k]).map(([k,l])=>'<button class="pill '+(d.key===k?'active':'')+'" data-action="outfit-detail-view" data-view="'+k+'">'+esc(l)+'</button>').join("")+'</div><div class="outfit-photo-preview"><img src="'+esc(photo)+'" alt="'+esc(o.name)+'"></div><div class="row-wrap"><button class="btn secondary" data-action="outfit-edit" data-id="'+esc(o.id)+'">'+ico("edit")+' Fotos bearbeiten</button>'+ (linked.length?'<button class="btn primary" data-action="outfit-to-studio" data-id="'+esc(o.id)+'">'+ico("layers")+' Im Studio öffnen</button>':'')+'</div><section class="outfit-extract"><h3>Einzelteile aus dem Look</h3><p class="muted">Die lokale KI schlägt sichtbare Kleidungsstücke vor. Prüfe jedes Teil vor dem Speichern. Verdeckte Stoffflächen werden nicht erfunden.</p><button class="btn primary" data-action="outfit-analyze" '+(d.busy||d.key!=="front"?'disabled':'')+'>'+ico("wand")+' '+(d.busy?'KI analysiert …':'KI – Teile vorschlagen')+'</button><div class="row-wrap"><button class="btn secondary" data-action="outfit-analyze-extra" data-region="shoe" '+(d.busy||d.key!=="front"?'disabled':'')+'>Schuhe</button><button class="btn secondary" data-action="outfit-analyze-extra" data-region="hat" '+(d.busy||d.key!=="front"?'disabled':'')+'>Kopfbedeckung</button></div><button class="btn secondary" data-action="outfit-extract-tap" '+(d.busy||d.key!=="front"?'disabled':'')+'>'+ico("scan")+' Teil gezielt auswählen</button>'+(d.key!=="front"?'<p class="subtle-text">Für Schrankteile zunächst die vordere Outfit-Ansicht verwenden.</p>':'')+'<p class="muted" aria-live="polite">'+esc(d.status)+'</p>'+(d.results.length?'<div class="outfit-drafts">'+d.results.map((r,j)=>'<button class="outfit-draft" data-action="outfit-extract-review" data-index="'+j+'"><span class="thumb"><img src="'+esc(r.photo)+'" alt="'+esc(r.category)+'"></span><strong>'+esc(r.type||r.category)+'</strong><small>Prüfen & speichern</small></button>').join("")+'</div>':'')+'</section>'+(linked.length?'<section class="outfit-extract"><h3>Mit dem Schrank verknüpft</h3><div class="outfit-drafts">'+linked.map(i=>'<button class="outfit-draft" data-action="edit-item" data-id="'+esc(i.id)+'">'+thumb(i)+'<strong>'+esc(i.name)+'</strong></button>').join("")+'</div></section>':'')+'</div>')
}
async function analyzeOutfit(which="core"){
 const d=outfitDetailState,o=state.outfits.find(x=>x.id===d?.id);if(!o?.photos.front||d.busy||d.key!=="front")return;
 const ids=which==="core"?null:[which];d.busy=true;d.results=ids?d.results.filter(r=>!ids.includes(r.regionId)):[];d.status="Lokale KI analysiert Kleidungsstücke …";const token=++outfitToken;drawPhotoDetail();
 try{
  const {pose,regions,semanticMap}=await ClosetteOutfitAI.inspect(o.photos.front);
  if(token!==outfitToken||d!==outfitDetailState)return;
  for(const r of regions.filter(r=>!ids||ids.includes(r.id))){
   d.status=({top:"Oberteil",bottom:"Unterteil",shoe:"Schuh",hat:"Kopfbedeckung"}[r.id]||"Teil")+" wird freigestellt …";drawPhotoDetail();
   try{const x=await ClosetteOutfitAI.extract(o.photos.front,r,pose,state.learning.enabled?state.learning.samples:[],semanticMap);if(token!==outfitToken||d!==outfitDetailState)return;d.results.push(x)}catch(e){console.warn("Closette outfit proposal",e)}
  }
  d.status=d.results.length?d.results.length+" Vorschläge – bitte einzeln kontrollieren. Noch nichts gespeichert.":"Keine sicheren Vorschläge. Tippe auf das gewünschte Teil.";
 }catch(e){d.status="Körper nicht sicher erkannt. Wähle das Teil direkt aus."}
 finally{if(token===outfitToken&&d===outfitDetailState){d.busy=false;drawPhotoDetail()}}
}
function extractFromOutfit(index=null){
 const d=outfitDetailState,o=state.outfits.find(x=>x.id===d?.id);if(!o?.photos.front||d.key!=="front")return;
 const result=index===null?null:d.results[index];outfitToken++;outfitDetailState=null;
 // Reuse the proven clothing editor, including re-selection and edge brush.
 // The photo stays in its outfit; the new wardrobe item is a separate record.
 editModal(result?.category||"","",result?.type||"");
 Object.assign(modalData,{outfitId:o.id,outfitRemaining:d.results.filter((r,j)=>j!==index),original:o.photos.front,captureMode:"worn",photo:result?.photo||"",cutout:result?.photo||"",useCutout:!!result,crop:result?.crop||null,selection:result?.selection||null,color:result?.color||"#8f968a",wornEditing:!result,wornSeed:result?.selection?.seed||null,wornBounds:result?.selection?.bounds||null,wornNotice:result?.warning||"",categoryChosen:!!result,learnConfirmed:false});
 drawEditModal();if(result)recognizeType()
}
function openStudioOutfit(o){
 if(!Object.keys(o.pieces||{}).length){toast("Übernimm zuerst einzelne Teile in den Schrank.");return}
 state.activeCats=unique([...o.activeCats,...Object.keys(o.pieces)]).slice(0,10);state.selected={...o.pieces};for(const id of Object.values(o.pieces)){delete state.positions[id];delete state.ownAdjust[id];delete state.ownAdjustBack[id]}state.positions={...state.positions,...o.positions};state.ownAdjust={...state.ownAdjust,...o.ownAdjust};state.ownAdjustBack={...state.ownAdjustBack,...o.ownAdjustBack};wheelCandidate={...o.pieces};wheelPage=0;angle=0;fitId=null;closeModal();persist();changeView("studio");toast("Look geöffnet")
}
function avatarOptions(key,choices,value){return '<label class="field"><span>'+({gender:"Avatar-Typ",hair:"Haarfarbe"}[key])+'</span><select data-avatar="'+key+'">'+choices.map(([v,l])=>'<option value="'+v+'" '+(v===value?'selected':'')+'>'+l+'</option>').join("")+'</select></label>'}
function avatarForm(){const p=state.profile,a=p.avatar;return '<div class="form-grid avatar-options">'+avatarOptions("gender",[["female","Weiblich"],["male","Männlich"],["neutral","Neutral"]],p.gender)+'</div><p class="subtle-text">Die weiße 3D-Schaufensterfigur passt ihre Proportionen näherungsweise an deine Körpermaße und Fotokonturen an.</p>'}
function measureFields(){const p=state.profile,fields=[["chest","Brustumfang","90",45,200],["waist","Taillenumfang","74",40,200],["hips","Hüftumfang","98",45,230],["shoulder","Schulterbreite","39",20,80],["inseam","Innenbeinlänge","77",30,130]];return '<details class="measure-details"><summary>Weitere Körpermaße – nur für den 3D-Avatar (optional)</summary><div class="form-grid measure-fields">'+fields.map(([id,label,ph,min,max])=>'<label class="field"><span>'+label+' (cm)</span><input data-profile="'+id+'" type="number" inputmode="decimal" min="'+min+'" max="'+max+'" step=".1" value="'+esc(p[id])+'" placeholder="'+ph+'"></label>').join("")+'</div><p class="subtle-text">Die Maße passen den 3D-Avatar näherungsweise an. Für die KI-Fotoanprobe sind sie nicht erforderlich.</p></details>'}
function photoShapeCard(){const p=state.profile,ready=p.photos.front&&p.photos.back;return '<div class="photo-fit-box"><div><h3>Avatar aus Körperkonturen anpassen</h3><p class="muted">'+(p.photoShape?'Deine Fotokonturen wurden übernommen. Eigene Körpermaße haben Vorrang.':ready?'Vorder- und Rückansicht sind vorhanden. Die Körpertiefe wird geschätzt.':'Für die Konturen reichen Vorder- und Rückansicht.')+'</p></div><button class="btn secondary" data-action="photo-fit" '+(!ready?'disabled':'')+'>'+ico("wand")+' '+(p.photoShape?'Konturen neu berechnen':'Konturen übernehmen')+'</button>'+(p.photoShape?'<button class="small-link" data-action="photo-fit-reset">Fotoanpassung zurücksetzen</button>':'')+'<p class="subtle-text">Keine Gesichtserkennung oder 3D-Rekonstruktion. Die Figur bleibt eine stilisierte Näherung.</p></div>'}
function learningCard(){
 const l=state.learning;
 return '<section class="settings-card"><div class="section-head"><h2>Kleidungs-KI</h2><span class="photo-progress">'+l.samples.length+' gelernt</span></div><p class="muted">Das Kleidungsmodell wurde mit öffentlichen Modebildern trainiert. Deine bestätigten Kategorien und Schnitte passen die Erkennung lokal an. Keine Fotos oder Lernmerkmale werden übertragen.</p><button class="btn '+(l.enabled?'primary':'secondary')+'" data-action="toggle-learning">'+ico(l.enabled?"check":"lock")+' Lokales Lernen '+(l.enabled?"aktiv":"ausgeschaltet")+'</button>'+(l.samples.length?'<button class="small-link" data-action="reset-learning">'+ico("trash")+' Lokales Lernwissen löschen</button>':'')+'</section>';
}
function renderProfile(){
 const p=state.profile,photo=p.photos.front;
 return '<div class="page-heading"><div><h1>Mein Profil</h1><p class="muted">Alles bleibt auf deinem Gerät.</p></div></div><section class="settings-card person-card"><div class="profile-heading">'+(photo?'<img class="profile-avatar" src="'+esc(photo)+'" alt="Profilfoto">':'<div class="profile-avatar">'+ico("profile")+'</div>')+'<div><h2>'+esc(p.name||"Dein Profil")+'</h2><p class="muted">'+(p.height?p.height+' cm':'Körpergröße optional')+(p.weight?' · '+p.weight+' kg':'')+'</p></div></div><div class="form-grid"><label class="field wide"><span>Name</span><input id="profile-name" data-profile="name" maxlength="40" value="'+esc(p.name)+'" placeholder="Dein Name"></label><p class="subtle-text wide profile-measures-note"><strong>Körpermaße – nur für den 3D-Avatar (optional).</strong> Für die KI-Fotoanprobe nicht erforderlich. Gewicht wird nur gespeichert.</p><label class="field"><span>Körpergröße (cm)</span><input id="profile-height" data-profile="height" type="number" inputmode="decimal" min="50" max="260" step="0.1" value="'+esc(p.height)+'" placeholder="170"></label><label class="field"><span>Gewicht (kg)</span><input id="profile-weight" data-profile="weight" type="number" inputmode="decimal" min="1" max="500" step="0.1" value="'+esc(p.weight)+'" placeholder="65"></label><label class="field wide"><span>Konfektionsgröße (optional)</span><input id="profile-size" data-profile="size" maxlength="20" value="'+esc(p.size)+'" placeholder="z. B. M / 38"></label></div>'+measureFields()+'<button class="btn primary" data-action="save-profile">'+ico("check")+' Profil speichern</button></section><section class="settings-card"><div class="section-head"><h2>Mein Avatar</h2></div><div class="person-mode"><button class="mode-card '+(p.mode==="reference"?'active':'')+'" data-action="use-reference"><img class="avatar-profile-preview" src="'+avatarPreview()+'" alt="3D-Figur"><span>3D-Avatar</span></button><button class="mode-card '+(p.mode==="own"?'active':'')+'" data-action="use-own">'+(photo?'<img src="'+esc(photo)+'" alt="Mein Foto">':'<div class="mode-placeholder">'+ico("camera")+'</div>')+'<span>Eigene Fotos</span></button></div>'+avatarForm()+'<button class="btn secondary" data-action="show-avatar">'+ico("rotate")+' Avatar im Studio ansehen</button></section><section class="settings-card"><div class="section-head"><h2>Meine Körperfotos</h2><span class="photo-progress">'+photoStudioViews.filter(([k])=>p.photos[k]).length+' / 2</span></div><p class="muted">Für die KI-Fotoanprobe genügen Vorder- und Rückansicht. Körpermaße werden dafür nicht benötigt.</p><div class="body-photo-grid">'+photoStudioViews.map(([key,label])=>'<div class="body-photo-card"><button class="body-photo" aria-label="'+label+' fotografieren" data-action="body-photo" data-view="'+key+'" style="'+(p.photos[key]?'background-image:url('+esc(p.photos[key])+')':'')+'">'+(!p.photos[key]?ico("camera"):'')+'</button><div class="body-photo-label"><span>'+label+'</span>'+(p.photos[key]?button("trash","delete-body-photo",label+" löschen",'data-view="'+key+'"','mini-icon'):'')+'</div></div>').join("")+'</div><p class="subtle-text">Immer dieselbe Wand, Kameraentfernung und Beleuchtung. Für die KI-Anprobe möglichst ein schlichtes, körpernahes T-Shirt und eine neutrale Hose tragen. Beide Arme etwas vom Körper abspreizen.</p>'+photoShapeCard()+'</section>'+learningCard()+'<section class="settings-card"><h2>App-Updates</h2><p id="update-status" class="muted">Version '+APP_VERSION+' · Anprobe-Beta'+(window.NativeUpdate?.getNativeVersion?' · Android '+esc(window.NativeUpdate.getNativeVersion()):'')+(updateAvailable?' · Update verfügbar':'')+'</p><button class="btn primary" data-action="check-update">'+ico("download")+' Nach Updates suchen</button><p class="subtle-text">Android bestätigt die Installation. Kleiderschrank, Outfits und installierte KI-Modelle bleiben bei einem signierten Update erhalten. Nicht vorher deinstallieren.</p></section><section class="settings-card"><h2>Datenschutz & Sicherung</h2><p class="muted">Deine Bilder, Körperdaten und Outfits werden ausschließlich lokal auf diesem Gerät gespeichert. Fertige KI-Anproben werden begrenzt auf dem Gerät zwischengespeichert.</p><button class="btn secondary" data-action="clear-tryon-results">KI-Ergebnisse löschen</button><div class="row-wrap"><button class="btn secondary" data-action="export">'+ico("download")+' Exportieren</button><button class="btn secondary" data-action="import">'+ico("upload")+' Importieren</button></div><input id="import-file" class="hidden" type="file" accept=".json,application/json"></section>';
}
function personSettings(){
 showModal('<div class="modal-inner"><div class="modal-head"><h2>Person wählen</h2>'+button("close","close-modal","Schließen")+'</div><button class="person-option" data-action="person-reference"><img class="avatar-profile-preview" src="'+avatarPreview()+'" alt=""><span><strong>3D-Avatar</strong><small>Frei um 360° drehen</small></span>'+ico("right")+'</button><button class="person-option" data-action="person-own">'+(state.profile.photos.front?'<img src="'+esc(state.profile.photos.front)+'" alt="">':'<span class="mode-placeholder">'+ico("camera")+'</span>')+'<span><strong>Meine Fotos</strong><small>Vorne und hinten für die Anprobe</small></span>'+ico("right")+'</button>'+avatarForm()+'<button class="btn secondary" data-action="go-profile">'+ico("profile")+' Profil & Körperfotos</button></div>');
}
function photoInstructions(key){const g=photoGuides[key];return '<div class="guide-hero"><div class="guide-image"><img src="pose-'+key+'.jpg" alt="Beispiel für die Aufnahme '+esc(g.title)+'"></div><div><h3>'+esc(g.title)+'</h3><p>'+esc(g.pose)+'</p></div></div><ol class="guide-steps"><li>Stelle dich vor eine leere, gut beleuchtete Wand.</li><li>Trage normale, möglichst körpernahe Kleidung. Bedecke dich so, wie du dich wohlfühlst.</li><li>Halte die Kamera gerade auf etwa Brust- bis Hüfthöhe und mit genug Abstand, sodass Kopf und Füße komplett im Bild sind.</li><li>Nutze dieselbe Kameraposition, dasselbe Licht und dieselbe Entfernung für alle Ansichten.</li></ol>'}
function bodyPhotoDialog(key){
 if(!photoStudioViews.some(([k])=>k===key))return;
 photoTarget=key;const n=photoStudioViews.findIndex(v=>v[0]===key)+1;
 showModal('<div class="modal-inner"><div class="modal-head"><h2>Körperfoto · '+esc(photoGuides[key].title)+'</h2>'+button("close","close-modal","Schließen")+'</div><div class="photo-guide-nav">'+photoStudioViews.map(([k,label],j)=>'<button type="button" class="pill '+(k===key?'active':'')+'" data-action="body-photo" data-view="'+k+'">'+(state.profile.photos[k]?ico("check"):'')+esc(label)+'</button>').join("")+'</div>'+photoInstructions(key)+'<p class="muted">'+('Aufnahme '+n+' von 2')+' · Du kannst auch ein passendes vorhandenes Foto auswählen.</p><div class="upload-buttons"><button class="btn primary" data-action="body-camera">'+ico("camera")+' Kamera</button><button class="btn secondary" data-action="body-gallery">'+ico("image")+' Galerie</button></div><input id="body-camera" class="hidden" type="file" accept="image/*" capture="environment"><input id="body-gallery" class="hidden" type="file" accept="image/*"></div>');
}
function editModal(category="",id="",type=""){
 outfitDraft=null;outfitDetailState=null;outfitToken++;
 let i=id?getItem(id):null;modalData={id:i?.id||null,name:i?.name||type||"",category:i?.category||(categories.includes(category)?category:"T-Shirt"),type:i?.type||type||"",brand:i?.brand||"",size:i?.size||"",color:i?.color||"#8f968a",photo:i?.photo||"",original:i?.original||i?.photo||"",cutout:i?.cutout||"",useCutout:!!i?.useCutout,threshold:i?.threshold||16,favorite:!!i?.favorite,scanMessage:"",captureMode:i?.captureMode==="worn"?"worn":"flat",selection:ClosetteWornScan.cleanSelection(i?.selection),form3d:cleanForm(i?.form3d),fit3d:cleanFit(i?.fit3d),crop:cleanCrop(i?.crop),manualQuad:cleanQuad(i?.manualQuad),wornEditing:false,wornTool:i?.selection?.tool||"auto",wornSeed:i?.selection?.seed||null,wornPoints:i?.selection?.points?.map(p=>p.slice())||[],wornTolerance:i?.selection?.tolerance||20,wornBounds:i?.selection?.bounds?.map(p=>p.slice())||null,wornLimitPicking:false,wornLimitPoints:[],wornNotice:"",wornMessage:""};
 modalData.garmentViews=cleanGarmentViews(i?.garmentViews);
 modalData.learnConfirmed=false;modalData.featureCode=null;modalData.featurePhoto="";modalData.modelSource="";
 modalData.frontDraft=null;modalData.garmentView="front";modalData.typeSuggestions=[];modalData.typeStatus="";modalData.categoryChosen=!!(category||type||id);
 modalData.texture4=cleanTexture4(i?.texture4);
 drawEditModal();
}
const garmentViewList=[["front","Vorne"],["right","Rechts"],["back","Hinten"],["left","Links"]];
const garmentViewGuide={front:"Vorderseite komplett aufnehmen, Verschluss und Muster sichtbar.",right:"Rechte Seite des getragenen oder aufgehängten Teils. Kamera auf Stoffhöhe, ohne Drehung.",back:"Rückseite komplett aufnehmen. Gleiches Licht und möglichst gleiche Entfernung.",left:"Linke Seite des getragenen oder aufgehängten Teils. Ärmel locker und nicht verdeckt."};
const viewRecord=m=>({...ClosetteGarmentViews.record(m),wornEditing:!!m.wornEditing,wornTool:m.wornTool,wornSeed:m.wornSeed,wornPoints:m.wornPoints,wornBounds:m.wornBounds,wornTolerance:m.wornTolerance,wornNotice:m.wornNotice,wornMessage:m.wornMessage,wornLimitPoints:[],wornLimitPicking:false});
function rememberView(m){if(m.garmentView==="front")m.frontDraft=viewRecord(m);else m.garmentViews[m.garmentView]=viewRecord(m)}
function switchGarmentView(key){
 const m=modalData;if(!m||key===m.garmentView||!garmentViewList.some(([k])=>k===key))return;
 updateModalFields();
 if(m.original&&m.captureMode==="worn"&&(!m.cutout||m.wornEditing)){toast("Bitte diese Ansicht zuerst freistellen oder entfernen.");return}
 scanToken++;rememberView(m);const next=key==="front"?m.frontDraft:m.garmentViews[key],mode=m.captureMode;
 const clean={original:"",photo:"",cutout:"",useCutout:false,captureMode:mode,threshold:16,selection:null,crop:null,manualQuad:null,fit3d:null,wornEditing:false,wornTool:"auto",wornSeed:null,wornPoints:[],wornBounds:null,wornTolerance:20,wornMessage:"",wornNotice:"",wornLimitPoints:[],wornLimitPicking:false,scanMessage:""};
 Object.assign(m,clean,next||{});m.garmentView=key;drawEditModal();
}
function viewPanel(m){
 const current=m.garmentView,front=current==="front"?m:m.frontDraft;
 const n=garmentViewList.filter(([k])=>k===current?!!m.photo:k==="front"?!!front?.photo:!!m.garmentViews?.[k]?.photo).length;
 return '<section class="garment-view-panel"><div class="section-head"><h3>Kleidungsansichten</h3><span class="photo-progress">'+n+' / 4</span></div><div class="garment-view-grid">'+garmentViewList.map(([k,label])=>{const a=k===current?m:k==="front"?front:m.garmentViews?.[k];return '<button type="button" class="garment-view-tab '+(k===current?'active':'')+'" data-action="garment-view" data-view="'+k+'" aria-pressed="'+(k===current)+'">'+(a?.photo?'<img src="'+esc(a.photo)+'" alt="">':ico("camera"))+'<span>'+label+'</span>'+(a?.photo?'<span class="view-done">'+ico("check")+'</span>':'')+'</button>'}).join("")+'</div><p class="muted"><strong>'+garmentViewList.find(([k])=>k===current)[1]+':</strong> '+esc(garmentViewGuide[current])+'</p><p class="subtle-text">Vorne ist erforderlich. Weitere Ansichten kannst du jetzt oder später hinzufügen. Kamera und Galerie gelten jeweils für die ausgewählte Seite.</p>'+(m.original?'<button type="button" class="small-link" data-action="remove-garment-view">'+ico("trash")+' Diese Ansicht entfernen</button>':'')+'</section>';
}
function typePanel(m){
 const options=m.typeSuggestions||[];
 return '<section class="type-recognition"><div class="section-head"><h3>Kleidungs-KI</h3>'+(m.garmentView==="front"&&m.photo&&!m.wornEditing?'<button type="button" class="small-link" data-action="recognize-type">'+ico("wand")+' Erkennen</button>':'')+'</div><p class="muted" id="type-status">'+esc(m.typeStatus||"Die KI schlägt nach dem Frontfoto eine Kleidungsart vor. Prüfe den Vorschlag.")+'</p>'+(options.length?'<div class="row-wrap">'+options.map(c=>'<button type="button" class="pill '+(m.category===c.category?'active':'')+'" data-action="type-suggestion" data-category="'+esc(c.category)+'" data-type="'+esc(c.type)+'">'+esc(c.type)+(c.learned?' · gelernt':'')+'</button>').join("")+'</div>':'')+(state.learning.enabled&&m.photo&&!m.wornEditing?'<p class="subtle-text">'+(m.learnConfirmed?'✓ Kategorie als Lernbeispiel bestätigt.':'Korrigiere oder bestätige die Art. Beim Speichern lernt Closette ausschließlich auf diesem Gerät.')+'</p>'+(m.learnConfirmed?'':'<button type="button" class="btn small secondary" data-action="confirm-learning">'+ico("check")+' Kategorie bestätigen & lernen</button>'):'')+'</section>';
}
async function recognizeType(){
 const m=modalData;if(!m||m.garmentView!=="front"||!m.photo||m.wornEditing)return;
 updateModalFields();const source=m.cutout||m.photo,key=m.garmentView,token=scanToken;
 m.typeStatus="KI erkennt die Kleidungsart …";const status=$("#type-status");if(status)status.textContent=m.typeStatus;
 try{
  let result=null,choices=[];
  try{result=await ClosetteFashionAI.predict(source,state.learning.enabled?state.learning.samples:[],"");choices=result.choices}catch(e){console.warn("Closette fashion model",e)}
  if(m!==modalData||m.garmentView!==key||token!==scanToken)return;
  m.featureCode=result?.vector||null;m.featurePhoto=result?.vector?source:"";m.modelSource=result?"Kleidungsmodell":"Allgemeines Modell";
  updateModalFields();m.typeSuggestions=choices;
  if(choices.length){
   const best=choices[0];
   if(!m.categoryChosen&&best.score>=(best.learned?.58:.42)&&(best.learned||!choices[1]||best.score-choices[1].score>=.09)){updateModalFields();m.category=best.category;m.type=best.type;if(best.learned&&best.form&&best.form!=="auto")m.form3d=best.form;if(!m.name)m.name=best.type;m.fit3d=null;m.texture4=null;}
   m.typeStatus=(best.learned?"Aus lokaler Korrektur gelernt: ":"Vorschlag: ")+best.type+" · Bitte bestätigen oder korrigieren.";
  }else m.typeStatus="Kleidungsart nicht eindeutig erkannt. Bitte selbst auswählen.";
  drawEditModal();
 }catch(e){if(m===modalData&&token===scanToken&&m.garmentView===key){updateModalFields();m.typeStatus="Erkennung nicht verfügbar. Kategorie bitte selbst wählen.";drawEditModal();console.warn("Closette classifier",e)}}
}
function garmentGuide(cat,mode="flat"){
 if(mode==="worn"){
  const group=groupFor(cat),tip=group==="Unterteile"?"Fotografiere die Hose oder den Rock von vorne. Der Bund und beide Säume müssen sichtbar sein.":group==="Oberteile"||group==="Jacken"?"Hebe die Arme etwas vom Körper ab, damit Ärmel und Rumpf vollständig sichtbar sind.": "Zeige das ganze Teil möglichst frontal, ohne Überdeckung.";
  return '<div class="scan-guide"><div class="guide-title">'+ico("profile")+'<h3>So fotografierst du getragene Kleidung</h3></div><ol class="guide-steps"><li>Wähle ein Bild, auf dem das Kleidungsstück vollständig sichtbar ist. Kamera gerade halten.</li><li id="garment-specific-tip">'+esc(tip)+'</li><li>Ein ruhiger Hintergrund und gleichmäßiges Licht helfen. Vermeide Taschen, Haare oder andere Kleidung über dem Teil.</li><li>Tippe anschließend auf das Kleidungsstück oder markiere seine Kontur. Prüfe den Ausschnitt vor dem Speichern.</li></ol><p class="subtle-text">Fotos werden nur lokal verarbeitet. Ähnliche Farben, Muster und verdeckte Bereiche können eine manuelle Auswahl erfordern.</p></div>';
 }
 const group=groupFor(cat);
 const specific=cat==="Schuhe"?"Stelle beide Schuhe nebeneinander, mit den Spitzen nach vorne. Fotografiere sie von oben oder leicht schräg, ohne dass sie sich überdecken.":cat==="Tasche"?"Lege die Tasche frontal hin und richte Henkel und Träger gerade aus.":group==="Unterteile"?"Lege die Hose oder den Rock glatt hin. Beine nicht übereinanderlegen, Bund und Saum müssen vollständig sichtbar sein.":group==="Jacken"||group==="Oberteile"||group==="Kleider & Einteiler"?"Lege das Kleidungsstück mit der Vorderseite nach oben hin. Breite Ärmel aus, schließe bei Bedarf Knöpfe oder Reißverschluss und streiche Falten glatt.":"Lege das Teil vollständig und ohne Überlappungen auf die Fläche.";
 return '<div class="scan-guide"><div class="guide-title">'+ico("scan")+'<h3>So gelingt dein Scan</h3></div><ol class="guide-steps"><li>Wähle eine einfarbige Fläche, die sich farblich deutlich von der Kleidung abhebt.</li><li id="garment-specific-tip">'+esc(specific)+'</li><li>Fotografiere möglichst senkrecht von oben. Lasse um das Teil rundherum etwas freien Rand.</li><li>Nutze gleichmäßiges Licht ohne harte Schatten. Halte die Kamera ruhig und achte darauf, dass nichts abgeschnitten ist.</li></ol><p class="subtle-text">Die App versucht, den Hintergrund zu entfernen. Die KI schlägt die Kleidungsart vor. Marke kannst du ergänzen.</p></div>';
}
function captureModes(m){
 return '<div class="capture-modes" role="group" aria-label="Aufnahmeart"><button type="button" class="capture-mode '+(m.captureMode==="flat"?'active':'')+'" data-action="capture-mode" data-mode="flat" aria-pressed="'+(m.captureMode==="flat")+'">'+ico("closet")+'<span><strong>Flach ausgelegt</strong><small>Auf dem Boden oder Tisch</small></span></button><button type="button" class="capture-mode '+(m.captureMode==="worn"?'active':'')+'" data-action="capture-mode" data-mode="worn" aria-pressed="'+(m.captureMode==="worn")+'">'+ico("profile")+'<span><strong>Am Körper</strong><small>Getragenes Teil aus Foto</small></span></button></div>';
}
function wornPanel(m){
 const trace=m.wornTool==="trace";
 if(!m.original)return "";
 if(!m.wornEditing&&m.cutout)return '<div class="scan-controls"><div class="section-head"><h3>Kleidung ausgewählt</h3><button type="button" class="small-link" data-action="worn-edit">'+ico("edit")+' Auswahl bearbeiten</button></div><button type="button" class="btn small secondary" data-action="edge-edit">'+ico("edit")+' Kanten korrigieren</button><p class="muted">Nur der freigestellte Ausschnitt erscheint im Kleiderschrank. Prüfe die Kanten und bearbeite sie bei Bedarf.</p>'+(m.wornNotice?'<p class="worn-warning">'+esc(m.wornNotice)+'</p>':'')+'</div>';
 return '<div class="worn-editor"><div class="section-head"><h3>Kleidungsstück markieren</h3></div><div class="scan-toggle" role="group" aria-label="Auswahlwerkzeug"><button type="button" class="pill '+(!trace?'active':'')+'" data-action="worn-tool" data-tool="auto" aria-pressed="'+(!trace)+'">'+ico("wand")+' KI-Freistellung</button><button type="button" class="pill '+(trace?'active':'')+'" data-action="worn-tool" data-tool="trace" aria-pressed="'+trace+'">'+ico("edit")+' Kontur zeichnen</button></div><p class="muted" id="worn-instruction">'+(trace?'Tippe nacheinander entlang des Kleidungsrands. Der letzte und erste Punkt werden beim Freistellen verbunden.':'Tippe auf eine gut sichtbare Stofffläche des gewünschten Teils. Die KI sucht gezielt dieses Objekt. Bei offenen Jacken wähle vor dem Freistellen die Kategorie Jacke. Bei Überlappungen kannst du den Bereich eingrenzen oder die Kanten korrigieren.')+'</p>'+(!trace?'<div class="worn-limit-row"><button type="button" class="btn small secondary" data-action="worn-limit">'+ico("scan")+' <span id="worn-limit-label">'+(m.wornLimitPicking?'Eckpunkte markieren':m.wornBounds?'Begrenzung ändern':'Bereich eingrenzen')+'</span></button>'+(m.wornBounds?'<button type="button" class="small-link" data-action="worn-limit-clear">Begrenzung entfernen</button>':'')+'</div>':'')+'<p id="worn-status" class="muted" aria-live="polite">'+esc(m.wornMessage|| (trace?m.wornPoints.length+" Punkte markiert":m.wornSeed?"Bereich ausgewählt":"Noch kein Bereich ausgewählt"))+'</p><div class="worn-photo-wrap"><canvas id="worn-canvas" aria-label="Kleidungsfoto zum Markieren" role="img"></canvas></div><div class="worn-tools">'+(trace?'<button type="button" class="btn small secondary" data-action="worn-undo">Punkt zurück</button>':'<span class="muted">Bildanalyse auf diesem Gerät</span>'+(!window.ClosetteInstanceScan?.available()&&window.NativeUpdate?.openAiLab?'<button type="button" class="small-link" data-action="setup-neural">Kleidungs-KI einrichten (11 MB)</button>':''))+'<button type="button" class="small-link" data-action="worn-reset">Auswahl löschen</button></div>'+'<button type="button" class="btn primary" data-action="worn-scan" '+((trace?m.wornPoints.length<3:!m.wornSeed)?'disabled':'')+'>'+ico("scan")+' Freistellen</button>'+(m.cutout||m.captureMode==="flat"?'<button type="button" class="small-link" data-action="worn-cancel">Vorherige Auswahl behalten</button>':'')+'</div>';
}
function garmentFitPanel(m){
 const slot=garmentSlot(m),kind=ClosetteGarmentFit.expectedKind(m),top=["tank","tee","long","jacket"].includes(kind),opts=[["auto","Automatisch erkennen"],["tank","Ärmellos"],["tee","Kurze Ärmel"],["long","Lange Ärmel"],["jacket","Jacke"]],ready=m.cutout&&m.useCutout&&!m.wornEditing;
 const method={pose:"KI-Körperpunkte erkannt",manual:"Manuell ausgerichtet",model:"KI-Konturmodell",outline:"Kontur ausgerichtet",safe:"Vollständiger Ausschnitt – unsichere Verformung verworfen",original:"Originale Passform beibehalten"};
 return '<div class="scan-controls garment-fit-panel"><div class="section-head"><h3>Automatische Passform</h3></div>'+(top?'<label class="field"><span>Schnitt der Kleidung</span><select id="item-form3d">'+opts.map(([v,l])=>'<option value="'+v+'" '+(v===cleanForm(m.form3d)?"selected":"")+'>'+esc(l)+'</option>').join("")+'</select></label>':'')+'<p class="muted" id="fit-status">'+(m.fit3d?esc(method[m.fit3d.method]||"Ausgerichtet")+' · '+(slot?'3D-Vorschau':'Foto-Vorschau'):ready?"Wird beim Anziehen automatisch gerade ausgerichtet.":"Stelle das Kleidungsstück zuerst frei.")+'</p>'+(m.fit3d?.preview?'<div class="fit-comparison"><div><small>Freigestellt</small><div class="fit-preview checkerboard"><img src="'+esc(m.cutout)+'" alt="Ganzes freigestelltes Kleidungsstück"></div></div><div><small>Ausgerichtet</small><div class="fit-preview checkerboard"><img src="'+esc(m.fit3d.preview)+'" alt="Ganzes ausgerichtetes Kleidungsstück"></div></div></div>':'')+(ready?'<button type="button" class="btn small secondary" data-action="normalize-garment">'+ico("wand")+' KI neu ausrichten</button><button type="button" class="small-link" data-action="fit-original">Originale Passform behalten</button>'+(top&&m.garmentView!=="left"&&m.garmentView!=="right"?'<button type="button" class="small-link" data-action="manual-fit">'+ico("edit")+' Schultern &amp; Saum korrigieren</button>':''):'')+'</div>';
}
async function normalizeModal(manual=null){
 const m=modalData;if(!m?.cutout||!m.useCutout)return;
 // Read the draft fields before entering the manual point editor.
 if($("#item-name"))updateModalFields();
 const token=++scanToken,status=$("#fit-status");if(status)status.textContent="KI analysiert Kontur und Perspektive …";
 const btn=$('[data-action="normalize-garment"]');if(btn)btn.disabled=true;
 try{
  const result=await ClosetteGarmentFit.normalize(m,manual||m.manualQuad);
  if(m!==modalData||token!==scanToken)return;
  m.fit3d=result;m.texture4=null;if(manual)m.manualQuad=manual;
  drawEditModal();toast(result.method==="safe"?"Unsichere Verformung verworfen – vollständiges Teil beibehalten":result.method==="pose"?"3D-Passform ausgerichtet":"Passform an Kontur ausgerichtet");
 }catch(e){if(m===modalData&&token===scanToken){drawEditModal();toast("Passform konnte nicht berechnet werden. Bitte erneut versuchen.")}}
}
function manualFitEditor(){
 const m=modalData;if(!m?.cutout)return;updateModalFields();
 const labels=["Linke Schulter im Bild","Rechte Schulter im Bild","Linker Saum","Rechter Saum"],points=[];
 showModal('<div class="modal-inner"><div class="modal-head"><h2>Passform ausrichten</h2><button class="icon-btn" data-action="edge-cancel" aria-label="Zurück">'+ico("close")+'</button></div><p class="muted">Markiere vier Punkte am Rumpf der Kleidung (nicht die Ärmel). Die KI übernimmt die übrige Anpassung.</p><div class="fit-point-instruction" id="fit-point-label">'+labels[0]+'</div><div class="edge-surface checkerboard"><canvas id="fit-point-canvas" aria-label="Schultern und Saum markieren"></canvas></div><div class="upload-buttons"><button class="btn secondary" id="fit-point-undo">Zurück</button><button class="btn primary" id="fit-point-save" disabled>Übernehmen</button></div></div>');
 const can=$("#fit-point-canvas"),ctx=can.getContext("2d");let source=null;
 function repaint(){if(!source)return;ctx.clearRect(0,0,can.width,can.height);ctx.drawImage(source,0,0,can.width,can.height);ctx.strokeStyle="#fff";ctx.lineWidth=Math.max(2,can.width*.008);const ordered=[0,1,3,2].filter(k=>points[k]);if(ordered.length>1){ctx.beginPath();ordered.forEach((k,i)=>{const [x,y]=points[k];i?ctx.lineTo(x*can.width,y*can.height):ctx.moveTo(x*can.width,y*can.height)});if(points.length===4)ctx.closePath();ctx.stroke()}points.forEach(([x,y],i)=>{ctx.beginPath();ctx.arc(x*can.width,y*can.height,Math.max(4,can.width*.022),0,Math.PI*2);ctx.fillStyle="#426d55";ctx.fill();ctx.strokeStyle="#fff";ctx.stroke()});$("#fit-point-label").textContent=labels[points.length]||"Vier Punkte gewählt";$("#fit-point-save").disabled=points.length!==4}
 imageFrom(m.cutout).then(img=>{if(modalData!==m||can!==$("#fit-point-canvas"))return;source=img;can.width=img.naturalWidth;can.height=img.naturalHeight;repaint()});
 can.addEventListener("pointerup",e=>{if(!source||points.length===4)return;const r=can.getBoundingClientRect();points.push([clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1)]);repaint()});
 $("#fit-point-undo").onclick=()=>{points.pop();repaint()};
 $("#fit-point-save").onclick=()=>{if(points.length!==4)return;drawEditModal();normalizeModal(points)};
}
function garmentCaptureActions(){return '<div class="upload-buttons"><button type="button" class="btn primary" data-action="camera">'+ico("camera")+' Kamera</button><button type="button" class="btn secondary" data-action="gallery">'+ico("image")+' Galerie</button></div><input type="file" id="camera-input" class="hidden" accept="image/*" capture="environment"><input type="file" id="gallery-input" class="hidden" accept="image/*">'}
function drawEditModal(){
 if(!modalData)return;
 const m=modalData,worn=m.captureMode==="worn",showEditor=!!m.original&&(m.wornEditing||worn&&!m.cutout);
 if(showEditor)m.wornEditing=true;
 let guide=garmentGuide(m.category,m.captureMode);
 const preview=showEditor?"":'<div id="upload-preview" class="upload-preview '+(m.photo?'checkerboard':'')+'">'+(m.photo?'<img src="'+esc(m.photo)+'" alt="Kleidungsfoto">':'<div class="scan-placeholder">'+ico("scan")+'<strong>'+(worn?'Getragenes Kleidungsstück':'Kleidung fotografieren')+'</strong><p class="muted">'+(worn?'Foto aufnehmen oder auswählen.':'Ganzes Kleidungsstück, mit freiem Rand.')+'</p></div>')+'</div>';
 const flatControls=!worn&&m.original&&!showEditor?'<div class="scan-controls"><div class="section-head"><h3>Hintergrund freistellen</h3><button type="button" class="small-link" data-action="scan-again">'+ico("wand")+' Neu</button></div><div class="scan-toggle"><button type="button" class="pill '+(!m.useCutout?'active':'')+'" data-action="scan-original">Original</button><button type="button" class="pill '+(m.useCutout?'active':'')+'" data-action="scan-cutout">Freigestellt</button></div><label class="field">Stärke <input type="range" min="12" max="105" value="'+m.threshold+'" id="scan-threshold" aria-label="Freistellstärke"></label><p class="muted" id="scan-status">'+esc(m.scanMessage||"Die Kanten werden lokal erkannt. Stelle die Stärke bei Bedarf nach.")+'</p><button type="button" class="btn small secondary" data-action="worn-edit">'+ico("wand")+' KI gezielt auswählen</button>'+(m.cutout?'<button type="button" class="small-link" data-action="edge-edit">'+ico("edit")+' Kanten korrigieren</button>':'')+'</div>':"";
 showModal('<form class="modal-inner" id="item-form"><div class="modal-head"><h2>'+(m.id?'Kleidungsstück bearbeiten':'Kleidungsstück hinzufügen')+'</h2>'+button("close","close-modal","Schließen")+'</div>'+viewPanel(m)+captureModes(m)+garmentCaptureActions()+'<div class="field catalog-field"><span>Kleidungsart suchen</span><div class="search-box">'+ico("search")+'<input id="item-type-search" type="search" value="'+esc(m.type)+'" placeholder="z. B. Bomberjacke, Sneaker" aria-label="Kleidungsart suchen"></div><div id="item-catalog-results" class="catalog-list hidden"></div></div><label class="field"><span>Kategorie</span><select id="item-category">'+(!m.categoryChosen&&!m.type?'<option value="" selected>Automatisch erkennen</option>':'')+groups.map(([group,cats])=>'<optgroup label="'+esc(group)+'">'+cats.map(c=>'<option '+(c===m.category&&(m.categoryChosen||m.type)?'selected':'')+'>'+esc(c)+'</option>').join("")+'</optgroup>').join("")+'</select></label>'+typePanel(m)+('<details class="guide-details"><summary>Tipps für ein gutes Kleidungsfoto</summary>'+guide+'</details>')+preview+(worn||showEditor?wornPanel(m):flatControls)+(m.garmentView==="front"?garmentFitPanel(m):"")+(m.photo&&!m.wornEditing&&garmentViewList.find(([k])=>k!==m.garmentView&&k!=="front"&&!m.garmentViews?.[k]?.photo)?'<button type="button" class="btn secondary" data-action="next-garment-view">'+ico("right")+' Nächste Ansicht</button>':'')+'<div class="form-grid"><label class="field wide"><span>Name</span><input id="item-name" maxlength="70" value="'+esc(m.name)+'" placeholder="z. B. meine Jeans"></label><label class="field"><span>Marke (optional)</span><input id="item-brand" maxlength="60" value="'+esc(m.brand)+'" placeholder="Marke"></label><label class="field"><span>Größe</span><input id="item-size" maxlength="20" value="'+esc(m.size)+'" placeholder="M"></label></div><div class="modal-actions">'+(m.id?button("trash","delete-item","Kleidungsstück löschen",'data-id="'+esc(m.id)+'"'):'')+'<button type="submit" class="btn primary" '+(showEditor||worn&&m.original&&!m.cutout?'disabled':'')+'>'+ico("check")+' Speichern</button></div></form>');
 if(showEditor)bindWornEditor(m);
}
function bindWornEditor(m){
 const canvas=$("#worn-canvas");if(!canvas)return;
 let down=null,source=null,ctx=canvas.getContext("2d");
 function repaint(){
  if(!source||canvas!==$("#worn-canvas")||m!==modalData)return;
  const w=canvas.width,h=canvas.height,trace=m.wornTool==="trace",points=trace?m.wornPoints:m.wornSeed?[m.wornSeed]:[];
  ctx.clearRect(0,0,w,h);ctx.drawImage(source,0,0,w,h);
  const bounds=m.wornLimitPicking?m.wornLimitPoints:m.wornBounds;
  if(!trace&&bounds?.length){const ratio=Math.max(1,w/300);const [x0,y0]=bounds[0];ctx.strokeStyle="white";ctx.lineWidth=3*ratio;
   if(bounds.length===2){const [x1,y1]=bounds[1];ctx.strokeRect(x0*w,y0*h,(x1-x0)*w,(y1-y0)*h);ctx.strokeStyle="#436e55";ctx.lineWidth=2*ratio;ctx.strokeRect(x0*w,y0*h,(x1-x0)*w,(y1-y0)*h)}else{ctx.beginPath();ctx.arc(x0*w,y0*h,6*ratio,0,Math.PI*2);ctx.stroke();}}
  if(points.length){
   const ratio=Math.max(1,w/300),ps=points.map(([x,y])=>[x*w,y*h]);
   if(trace&&ps.length>1){ctx.beginPath();ps.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));if(ps.length>2){ctx.closePath();ctx.fillStyle="rgba(64,118,92,.18)";ctx.fill()}ctx.strokeStyle="#fff";ctx.lineWidth=4*ratio;ctx.stroke();ctx.strokeStyle="#49745b";ctx.lineWidth=2*ratio;ctx.stroke()}
   ps.forEach(([x,y],i)=>{ctx.beginPath();ctx.arc(x,y,(trace?4:8)*ratio,0,Math.PI*2);ctx.fillStyle="#436e55";ctx.fill();ctx.strokeStyle="white";ctx.lineWidth=2*ratio;ctx.stroke();if(!trace){ctx.beginPath();ctx.arc(x,y,13*ratio,0,Math.PI*2);ctx.stroke();}});
  }
  const msg=$("#worn-status"),btn=$('[data-action="worn-scan"]');
  if(msg)msg.textContent=m.wornMessage||(m.wornLimitPicking?(m.wornLimitPoints.length?"Tippe auf die gegenüberliegende Ecke.":"Tippe auf die obere linke Ecke des Kleidungsbereichs."):trace?m.wornPoints.length+" Punkte markiert":m.wornSeed?"Bereich ausgewählt – Freistellen antippen":"Noch kein Bereich ausgewählt");
  if(btn)btn.disabled=trace?m.wornPoints.length<3:!m.wornSeed||m.wornLimitPicking;const label=$("#worn-limit-label");if(label)label.textContent=m.wornLimitPicking?"Eckpunkte markieren":m.wornBounds?"Begrenzung ändern":"Bereich eingrenzen";
 }
 m.repaintWorn=repaint;
 imageFrom(m.original).then(img=>{if(canvas!==$("#worn-canvas")||m!==modalData)return;source=img;const scale=Math.min(1,900/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(2,Math.round(img.naturalWidth*scale));canvas.height=Math.max(2,Math.round(img.naturalHeight*scale));repaint()}).catch(()=>{m.wornMessage="Foto nicht lesbar.";repaint()});
 canvas.addEventListener("pointerdown",e=>{down=[e.clientX,e.clientY]});
 canvas.addEventListener("pointercancel",()=>{down=null});
 canvas.addEventListener("pointerup",e=>{if(!down||!source||Math.hypot(e.clientX-down[0],e.clientY-down[1])>9){down=null;return}down=null;const r=canvas.getBoundingClientRect(),p=[clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1)];m.wornMessage="";
  if(m.wornTool==="trace"){if(m.wornPoints.length<100)m.wornPoints.push(p)}
  else if(m.wornLimitPicking){m.wornLimitPoints.push(p);if(m.wornLimitPoints.length===2){const [a,b]=m.wornLimitPoints;const bounds=[[Math.min(a[0],b[0]),Math.min(a[1],b[1])],[Math.max(a[0],b[0]),Math.max(a[1],b[1])]];if(bounds[1][0]-bounds[0][0]<.025||bounds[1][1]-bounds[0][1]<.025){m.wornLimitPoints=[];m.wornMessage="Bereich zu klein. Bitte zwei weiter entfernte Ecken markieren."}else{m.wornBounds=bounds;m.wornLimitPicking=false;m.wornLimitPoints=[];if(m.wornSeed&&(m.wornSeed[0]<bounds[0][0]||m.wornSeed[0]>bounds[1][0]||m.wornSeed[1]<bounds[0][1]||m.wornSeed[1]>bounds[1][1]))m.wornSeed=null;updateModalFields();drawEditModal();return}}}else m.wornSeed=p;
  repaint()});
}
function captureMode(mode){
 if(!modalData||!["flat","worn"].includes(mode)||modalData.captureMode===mode)return;
 updateModalFields();const m=modalData;scanToken++;m.captureMode=mode;m.cutout="";m.fit3d=null;m.texture4=null;m.crop=null;m.manualQuad=null;m.photo=mode==="flat"?m.original:"";m.useCutout=false;m.selection=null;m.wornEditing=mode==="worn"&&!!m.original;m.wornSeed=null;m.wornPoints=[];m.wornBounds=null;m.wornLimitPoints=[];m.wornLimitPicking=false;m.wornNotice="";m.wornMessage="";m.wornTool="auto";drawEditModal();if(mode==="flat"&&m.original)scanCurrent(true);
}
async function scanWorn(){
 const m=modalData;if(!m?.original)return;
 updateModalFields();let selection=m.wornTool==="trace"?{tool:"trace",points:m.wornPoints}:{tool:"auto",seed:m.wornSeed,tolerance:m.wornTolerance,bounds:m.wornBounds};
 const token=++scanToken,btn=$('[data-action="worn-scan"]'),status=$("#worn-status");if(btn)btn.disabled=true;if(status)status.textContent="KI analysiert die Form … Beim ersten Mal kann es etwas dauern.";
 try{
 const flat=m.captureMode==="flat",trained=globalThis.ClosetteInstanceScan?.available()||(!flat&&globalThis.ClosetteSemanticScan?.available()),landmarks=!trained&&!flat&&selection.tool==="auto"?await ClosetteGarmentFit.scanPose(m.original,selection.seed).catch(()=>null):null;
 const hinted=!m.categoryChosen?landmarks?.category:null;
 if(m!==modalData||token!==scanToken)return;
 const result=await ClosetteWornScan.extract(m.original,selection,hinted||m.category,{flat,landmarks,strictCategory:!!m.categoryChosen});if(m!==modalData||token!==scanToken)return;
 if(!m.categoryChosen&&!m.type&&(result.category||hinted))m.category=result.category||hinted;
  m.cutout=result.photo;m.photo=result.photo;m.color=result.color;m.selection=result.selection;m.crop=result.crop;m.fit3d=null;m.manualQuad=null;m.useCutout=true;m.wornEditing=false;m.wornMessage="";m.wornNotice=result.warning||(result.selection.tool==="auto"&&["T-Shirt","Top","Poloshirt","Langarmshirt","Pullover","Hoodie","Sweatshirt","Bluse & Hemd","Strickjacke","Blazer"].includes(m.category)&&result.height/result.width>2?"Die Auswahl wirkt länger als ein Oberteil. Vielleicht wurde auch die Hose erfasst – bitte den Bereich eingrenzen oder die Kontur zeichnen.":"");m.texture4=null;drawEditModal();toast(["object","native-semantic","native-instance"].includes(result.method)?"Kleidungsstück gezielt erkannt – Kanten prüfen":"Kleidung freigestellt – Ausschnitt prüfen");if(m.garmentView==="front")recognizeType();
 }catch(err){if(m!==modalData||token!==scanToken)return;m.wornMessage=err.message||"Freistellen nicht möglich. Markiere die Kontur.";m.repaintWorn?.()}
}
function edgeEditor(){
 const m=modalData;if(!m?.cutout)return;updateModalFields();
 showModal('<div class="modal-inner"><div class="modal-head"><h2>Kanten korrigieren</h2><button class="icon-btn" data-action="edge-cancel" aria-label="Zurück">'+ico("close")+'</button></div><p class="muted" id="edge-help">Streiche über unerwünschte Reste oder ergänze fehlenden Stoff. Das Original bleibt erhalten.</p><div class="scan-toggle"><button type="button" class="pill active" id="edge-remove">Entfernen</button><button type="button" class="pill" id="edge-add" disabled>Hinzufügen</button></div><div class="edge-surface checkerboard"><canvas id="edge-canvas" aria-label="Kleidung und Original zum Korrigieren"></canvas></div><label class="field">Pinselgröße<input type="range" id="edge-size" min="2" max="36" value="10" aria-label="Pinselgröße"></label><div class="upload-buttons"><button class="btn secondary" id="edge-undo" disabled>Rückgängig</button><button class="btn secondary" data-action="edge-cancel">Abbrechen</button></div><button class="btn primary" id="edge-save" disabled>'+ico("check")+' Übernehmen</button></div>');
 const can=$("#edge-canvas"),ctx=can.getContext("2d",{willReadFrequently:true}),mask=document.createElement("canvas"),undo=[];let current=null,ready=false,restore=false,original=null,mode="remove";
 const mx=mask.getContext("2d",{willReadFrequently:true}),fg=document.createElement("canvas"),gx=fg.getContext("2d");
 function repaint(){
  gx.clearRect(0,0,fg.width,fg.height);gx.globalCompositeOperation="source-over";gx.drawImage(original,0,0);gx.globalCompositeOperation="destination-in";gx.drawImage(mask,0,0);gx.globalCompositeOperation="source-over";
  ctx.clearRect(0,0,can.width,can.height);if(restore){ctx.globalAlpha=.30;ctx.drawImage(original,0,0);ctx.globalAlpha=1}ctx.drawImage(fg,0,0);
 }
 Promise.all([imageFrom(m.cutout),imageFrom(m.original||m.cutout)]).then(([cut,src])=>{
  if(modalData!==m||can!==$("#edge-canvas"))return;
  const scale=Math.min(1,1000/Math.max(src.naturalWidth,src.naturalHeight)),raw=document.createElement("canvas");raw.width=Math.max(2,Math.round(src.naturalWidth*scale));raw.height=Math.max(2,Math.round(src.naturalHeight*scale));raw.getContext("2d").drawImage(src,0,0,raw.width,raw.height);
  const c=m.crop;restore=!!(c&&c.w===raw.width&&c.h===raw.height&&c.x>=-30&&c.y>=-30&&c.x+cut.width<=raw.width+30&&c.y+cut.height<=raw.height+30);
  original=restore?raw:cut;can.width=mask.width=fg.width=restore?raw.width:cut.naturalWidth;can.height=mask.height=fg.height=restore?raw.height:cut.naturalHeight;
  mx.drawImage(cut,restore?c.x:0,restore?c.y:0);$("#edge-add").disabled=!restore;if(!restore)$("#edge-help").textContent="Bei alten Ausschnitten ist nur Entfernen verfügbar. Starte die KI-Freistellung erneut, um auch fehlende Teile ergänzen zu können.";
  ready=true;repaint()
 }).catch(()=>toast("Foto konnte nicht geladen werden."));
 function setMode(v){mode=v;$("#edge-add").classList.toggle("active",v==="add");$("#edge-remove").classList.toggle("active",v==="remove")}
 $("#edge-add").onclick=()=>{if(restore)setMode("add")};$("#edge-remove").onclick=()=>setMode("remove");
 const coord=e=>{const r=can.getBoundingClientRect();return [(e.clientX-r.left)*can.width/r.width,(e.clientY-r.top)*can.height/r.height]};
 function stroke(a,b){const r=can.getBoundingClientRect(),width=Number($("#edge-size").value)*can.width/r.width;mx.save();mx.globalCompositeOperation=mode==="add"?"source-over":"destination-out";mx.strokeStyle="#fff";mx.lineWidth=width;mx.lineCap="round";mx.lineJoin="round";mx.beginPath();mx.moveTo(a[0],a[1]);mx.lineTo(b[0]+.01,b[1]+.01);mx.stroke();mx.restore();repaint()}
 can.addEventListener("pointerdown",e=>{if(!ready)return;e.preventDefault();if(undo.length>=6)undo.shift();undo.push(mx.getImageData(0,0,can.width,can.height));current=coord(e);can.setPointerCapture(e.pointerId);stroke(current,current);$("#edge-undo").disabled=false;$("#edge-save").disabled=false});
 can.addEventListener("pointermove",e=>{if(!current)return;e.preventDefault();const p=coord(e);stroke(current,p);current=p});
 can.addEventListener("pointerup",()=>current=null);can.addEventListener("pointercancel",()=>current=null);
 $("#edge-undo").onclick=()=>{if(!undo.length)return;mx.putImageData(undo.pop(),0,0);repaint();$("#edge-undo").disabled=!undo.length};
 $("#edge-save").onclick=()=>{const image=gx.getImageData(0,0,fg.width,fg.height),a=image.data;let l=fg.width,r=-1,t=fg.height,b=-1,count=0;
  for(let y=0;y<fg.height;y++)for(let x=0;x<fg.width;x++)if(a[(y*fg.width+x)*4+3]>35){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);count++}
  if(count<30){toast("Das Kleidungsstück ist zu klein. Rückgängig oder abbrechen.");return}
  const out=document.createElement("canvas");out.width=r-l+9;out.height=b-t+9;out.getContext("2d").drawImage(fg,l,t,r-l+1,b-t+1,4,4,r-l+1,b-t+1);m.cutout=out.toDataURL("image/png");m.photo=m.cutout;m.useCutout=true;m.crop=restore?{x:l-4,y:t-4,w:fg.width,h:fg.height}:null;m.fit3d=null;m.texture4=null;m.manualQuad=null;drawEditModal();toast("Kanten gespeichert")
 };
}
function updateModalFields(){
 if(!modalData||!$("#item-name"))return;
 const c=$("#item-category").value||modalData.category,f=$("#item-form3d")?.value||modalData.form3d||"auto",type=$("#item-type-search").value.trim().slice(0,70);if(c!==modalData.category||f!==cleanForm(modalData.form3d)||type!==modalData.type){modalData.fit3d=null;modalData.texture4=null;if(modalData.frontDraft)modalData.frontDraft.fit3d=null;for(const v of Object.values(modalData.garmentViews||{}))v.fit3d=null;}modalData.category=c;modalData.form3d=cleanForm(f);modalData.name=$("#item-name").value;modalData.type=type;modalData.brand=$("#item-brand").value;modalData.size=$("#item-size").value;
}
function imageFrom(src){return new Promise((resolve,reject)=>{let img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error("Bild konnte nicht geladen werden."));img.src=src})}
async function compress(file,max=1200,garment=false){
 if(!file||!file.type?.startsWith("image/"))throw Error("Bitte eine Bilddatei auswählen.");
 const url=URL.createObjectURL(file);
 try{const img=await imageFrom(url);let scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));let can=document.createElement("canvas");can.width=Math.max(1,Math.round(img.naturalWidth*scale));can.height=Math.max(1,Math.round(img.naturalHeight*scale));let ctx=can.getContext("2d",{willReadFrequently:garment});ctx.drawImage(img,0,0,can.width,can.height);if(garment){const a=ctx.getImageData(0,0,can.width,can.height).data;let transparent=0;for(let i=3;i<a.length;i+=4)if(a[i]<245)transparent++;if(transparent>a.length/4*.002){let encoded=can.toDataURL("image/png");if(encoded.length<=5500000)return encoded;encoded=can.toDataURL("image/webp",.96);if(encoded.startsWith("data:image/webp")&&encoded.length<=5500000)return encoded;for(const maxAlpha of [1500,1200,900]){const f=Math.min(1,maxAlpha/Math.max(can.width,can.height)),small=document.createElement("canvas");small.width=Math.max(1,Math.round(can.width*f));small.height=Math.max(1,Math.round(can.height*f));const g=small.getContext("2d");g.imageSmoothingQuality="high";g.drawImage(can,0,0,small.width,small.height);encoded=small.toDataURL("image/png");if(encoded.length<=5500000)return encoded;}return encoded;}}ctx.globalCompositeOperation="destination-over";ctx.fillStyle="#f1f0eb";ctx.fillRect(0,0,can.width,can.height);return can.toDataURL("image/jpeg",garment?.93:.88)}finally{URL.revokeObjectURL(url)}
}
const median=arr=>arr.sort((a,b)=>a-b)[Math.floor(arr.length/2)];
async function cutoutPhoto(photo,threshold=42){
 const img=await imageFrom(photo),scale=Math.min(1,1000/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement("canvas");
 const w=canvas.width=Math.max(2,Math.round(img.naturalWidth*scale)),h=canvas.height=Math.max(2,Math.round(img.naturalHeight*scale));
 const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,w,h);
 const image=ctx.getImageData(0,0,w,h),a=image.data;
 let transparent=0,opaque=0,alphaLeft=w,alphaTop=h,alphaRight=-1,alphaBottom=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4,v=a[k+3];if(v<20)transparent++;if(v>200)opaque++;if(v>100){alphaLeft=Math.min(alphaLeft,x);alphaTop=Math.min(alphaTop,y);alphaRight=Math.max(alphaRight,x);alphaBottom=Math.max(alphaBottom,y)}}
 if(transparent>w*h*.01&&opaque>w*h*.025&&alphaRight-alphaLeft>=8&&alphaBottom-alphaTop>=8){
  const pad=4,c=document.createElement("canvas");c.width=alphaRight-alphaLeft+1+2*pad;c.height=alphaBottom-alphaTop+1+2*pad;
  c.getContext("2d").drawImage(canvas,alphaLeft,alphaTop,alphaRight-alphaLeft+1,alphaBottom-alphaTop+1,pad,pad,alphaRight-alphaLeft+1,alphaBottom-alphaTop+1);
  const samples=[[],[],[]];for(let j=0;j<a.length;j+=32)if(a[j+3]>235)for(let k=0;k<3;k++)samples[k].push(a[j+k]);
  const color=samples[0].length?"#"+samples.map(v=>median(v).toString(16).padStart(2,"0")).join(""):"#8f968a";
  return {photo:c.toDataURL("image/png"),color,ratio:opaque/(w*h),crop:{x:alphaLeft-pad,y:alphaTop-pad,w,h},bounds:{width:alphaRight-alphaLeft+1,height:alphaBottom-alphaTop+1},method:"alpha",message:"Vorhandene transparente Kontur übernommen."};
 }
 // Border-connected, color-adaptive segmentation. The original photograph is always retained.
 const patch=Math.max(3,Math.floor(Math.min(w,h)*.07));
 const corner=(x0,y0)=>{let r=[],g=[],b=[];for(let y=y0;y<Math.min(h,y0+patch);y+=2)for(let x=x0;x<Math.min(w,x0+patch);x+=2){let i=(y*w+x)*4;r.push(a[i]);g.push(a[i+1]);b.push(a[i+2]);}return [median(r),median(g),median(b)]};
 const colors=[corner(0,0),corner(w-patch,0),corner(0,h-patch),corner(w-patch,h-patch)];
 const bg=[0,1,2].map(c=>Math.round(colors.map(p=>p[c]).sort((a,b)=>a-b).slice(1,3).reduce((s,v)=>s+v,0)/2));
 const palette=colors.filter(p=>Math.hypot(p[0]-bg[0],p[1]-bg[1],p[2]-bg[2])<100);if(!palette.length)palette.push(bg);
 const maxDist=threshold*threshold*3;
 const distance=idx=>{let i=idx*4,dist=Infinity;for(let p of palette){let d=(a[i]-p[0])**2+(a[i+1]-p[1])**2+(a[i+2]-p[2])**2;if(d<dist)dist=d}return dist};
 const mask=new Uint8Array(w*h),queue=new Int32Array(w*h);let head=0,tail=0;
 const push=idx=>{if(mask[idx]!==0)return;mask[idx]=1;if(distance(idx)<=maxDist){mask[idx]=2;queue[tail++]=idx}};
 for(let x=0;x<w;x++){push(x);push((h-1)*w+x)}for(let y=1;y<h-1;y++){push(y*w);push(y*w+w-1)}
 while(head<tail){let i=queue[head++],x=i%w,y=(i-x)/w;if(x>0)push(i-1);if(x<w-1)push(i+1);if(y>0)push(i-w);if(y<h-1)push(i+w)}
 let left=w,top=h,right=-1,bottom=-1,kept=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=y*w+x,j=i*4;if(mask[i]===2){a[j+3]=0;continue}kept++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  // Anti-alias only pixels directly next to a removed background pixel.
  let edge=(x>0&&mask[i-1]===2)||(x<w-1&&mask[i+1]===2)||(y>0&&mask[i-w]===2)||(y<h-1&&mask[i+w]===2);
  if(edge){let d=Math.sqrt(distance(i)/3);a[j+3]=clamp(Math.round(100+155*(d-threshold)/22),90,255)}
 }
 const ratio=kept/(w*h);
 if(right<left||ratio<.035||ratio>.97)return {photo:"",message:ratio<.035?"Das Teil war vom Hintergrund kaum unterscheidbar. Reduziere die Stärke oder fotografiere es neu.":"Sehr wenig Hintergrund erkannt. Nutze eine einfarbige Fläche oder erhöhe die Stärke."};
 ctx.putImageData(image,0,0);
 const pad=Math.max(3,Math.round(Math.max(right-left,bottom-top)*.025)),output=document.createElement("canvas");output.width=right-left+1+pad*2;output.height=bottom-top+1+pad*2;
 output.getContext("2d").drawImage(canvas,left,top,right-left+1,bottom-top+1,pad,pad,right-left+1,bottom-top+1);
 const sample=[[],[],[]];for(let y=top;y<=bottom;y+=3)for(let x=left;x<=right;x+=3){let j=(y*w+x)*4;if(a[j+3]>235){sample[0].push(a[j]);sample[1].push(a[j+1]);sample[2].push(a[j+2]);}}
 const color=sample[0].length?"#"+sample.map(v=>median(v).toString(16).padStart(2,"0")).join(""):"#8f968a";
 let seedX=(left+right)/2,seedY=(top+bottom)/2,min=Infinity;
 let hit=[seedX/w,seedY/h];min=Infinity;for(let y=top;y<=bottom;y+=3)for(let x=left;x<=right;x+=3){if(a[(y*w+x)*4+3]<230)continue;const d=(x-seedX)**2+(y-seedY)**2;if(d<min){min=d;hit=[x/(w-1),y/(h-1)]}}
 return {photo:output.toDataURL("image/png"),color,ratio,seed:hit,crop:{x:left-pad,y:top-pad,w,h},bounds:{width:right-left+1,height:bottom-top+1},message:"Hintergrund automatisch freigestellt. Prüfe die Kanten und korrigiere bei Bedarf die Stärke."};
}
async function silhouetteMeasurements(photo,side=false){
 let best=null;
 for(const threshold of [0,20,14,30,38]){
  let r;
  if(!threshold){
   try{
    const img=await imageFrom(photo),c=document.createElement("canvas");
    c.height=500;c.width=Math.round(500*img.naturalWidth/img.naturalHeight);
    const g=c.getContext("2d");g.drawImage(img,0,0,c.width,c.height);
    const raw=await ClosetteGarmentAI.personMask(c),shape=ClosettePhotoFit.diagnostics.silhouette(raw.mask,c.width,c.height);
    if(!shape)continue;
    const px=g.createImageData(c.width,c.height);
    shape.mask.forEach((v,i)=>px.data[i*4+3]=255*v);g.putImageData(px,0,0);
    r={photo:c.toDataURL(),bounds:{height:shape.h,width:shape.w}};
   }catch{continue}
  }else r=await cutoutPhoto(photo,threshold);if(!r.photo||!r.bounds||r.bounds.height/r.bounds.width<1.36)continue;
  const img=await imageFrom(r.photo),scale=Math.min(1,420/img.naturalHeight),canvas=document.createElement("canvas");
  const w=canvas.width=Math.round(img.naturalWidth*scale),h=canvas.height=Math.round(img.naturalHeight*scale),ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,w,h);const data=ctx.getImageData(0,0,w,h).data;
  let left=w,right=-1,top=h,bottom=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>120){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)}
  const H=bottom-top+1,W=right-left+1;if(H<50||W<14||W/H>.75)continue;
  function widthAt(start,end){let values=[];
   for(let yy=Math.round(top+start*H);yy<=Math.round(top+end*H);yy++){
    let runs=[],from=-1;
    for(let x=left;x<=right+1;x++){let fg=x<=right&&data[(yy*w+x)*4+3]>120;if(fg&&from<0)from=x;else if(!fg&&from>=0){runs.push([from,x-1]);from=-1}}
    if(runs.length){let cx=(left+right)/2;let longest=runs.sort((a,b)=>{if(side)return (b[1]-b[0])-(a[1]-a[0]);const A=(a[1]-a[0])-Math.abs((a[1]+a[0])/2-cx)*.35,B=(b[1]-b[0])-Math.abs((b[1]+b[0])/2-cx)*.35;return B-A})[0];values.push((longest[1]-longest[0]+1)/H)}
   }
   return values.length?median(values):0;
  }
  const metrics={shoulder:widthAt(.205,.255),chest:widthAt(.275,.325),waist:widthAt(.38,.435),hips:widthAt(.465,.515)};
  if(Object.values(metrics).some(v=>v<(side?.05:.07)||v>(side?.39:.49)))continue;
  best=metrics;break;
 }
 return best;
}
let fittingPhotos=false;
async function fitFromPhotos(){
 if(fittingPhotos)return;
 const p=state.profile;if(!p.photos.front||!p.photos.back){toast("Bitte Vorder- und Rückansicht hinzufügen.");return}
 fittingPhotos=true;
 const trigger=$('[data-action="photo-fit"]');if(trigger){trigger.disabled=true;trigger.textContent="Konturen werden ausgewertet …"}
 try{
  const snapshot={...p.photos},values={};
  for(const [key] of photoStudioViews){values[key]=await silhouetteMeasurements(snapshot[key],false);if(!values[key])throw Error("Kontur bei "+photoGuides[key].title+" nicht eindeutig erkennbar. Bitte ein Ganzkörperfoto vor einer kontrastreichen Wand verwenden.")}
  if(photoStudioViews.some(([k])=>snapshot[k]!==state.profile.photos[k]))throw Error("Fotos wurden verändert. Bitte erneut versuchen.");
  const avg=(a,b,key)=>(a[key]+b[key])/2;
  const F=values.front,B=values.back;
  const shape={shoulder:clamp(avg(F,B,"shoulder")/.222,.76,1.35),chest:clamp(avg(F,B,"chest")/.181,.76,1.35),waist:clamp(avg(F,B,"waist")/.155,.76,1.35),hips:clamp(avg(F,B,"hips")/.198,.76,1.35),depth:1};
  p.photoShape=shape;p.mode="reference";angle=0;await persist();render();toast("Konturen übernommen – Avatar ansehen");
 }catch(err){toast(err.message||"Fotoanpassung nicht möglich");render()}finally{fittingPhotos=false}
}
async function scanCurrent(auto=true){
 if(!modalData?.original||modalData.captureMode==="worn")return;
 updateModalFields();const target=modalData,token=++scanToken;
 const status=$("#scan-status");if(status)status.textContent="Konturen werden erkannt …";
 try{
  let result=await cutoutPhoto(target.original,target.threshold);
  if(token!==scanToken||target!==modalData)return;
  if(auto&&result.method!=="alpha"){
   const heuristic=result;
   try{
    const a=await ClosetteWornScan.extract(target.original,{tool:"auto",seed:heuristic.seed||[.5,.5]},target.category,{flat:true});
    const area=a.count/(a.crop.w*a.crop.h);
    if(a.method==="native-instance"&&area>.015&&area<.92){
     result={...a,message:"Spezialisierte Kleidungs-KI hat das Teil erkannt – prüfe die Kanten."};
    }else if(a.method==="object"&&area>.015&&area<.92){
     if(!heuristic.photo||!heuristic.ratio||area/heuristic.ratio>=.45&&area/heuristic.ratio<=1.7)
      result={...a,message:"Lokale KI hat das Objekt erkannt – prüfe die Kanten."};
     else result={...heuristic,message:"KI und Hintergrundkontur stimmen nicht überein. Bitte gezielt markieren und Kanten prüfen."};
    }
   }catch(e){if(heuristic.photo)result={...heuristic,message:"Hintergrundkontur als Entwurf. Die KI war unsicher – bitte Kanten prüfen."}}
  }
  if(token!==scanToken||target!==modalData)return;
  target.crop=result.crop||null;target.manualQuad=null;target.cutout=result.photo;target.color=result.color||target.color;target.useCutout=!!result.photo;target.photo=result.photo||target.original;target.scanMessage=result.message;target.fit3d=null;target.texture4=null;
  drawEditModal();if(auto&&target.garmentView==="front"&&target.photo)recognizeType();if(auto)toast(result.photo?"Vorschlag für Freistellung erstellt":"Original gespeichert – Freistellung anpassen");
 }catch(e){if(token!==scanToken||modalData!==target)return;target.useCutout=false;target.photo=target.original;target.scanMessage="Freistellen nicht möglich. Das Original bleibt erhalten.";drawEditModal()}
}
async function learnFromCorrection(item,confirmed,code,source){
 if(!confirmed||!state.learning.enabled||!item.cutout||!item.useCutout)return;
 const snapshot=state,epoch=learningEpoch;
 try{
  const v=code&&source===item.cutout?code:ClosetteFashionAI.encode(await ClosetteFashionAI.feature(item.cutout));
  if(snapshot!==state||epoch!==learningEpoch||!state.learning.enabled||getItem(item.id)!==item)return;
  state.learning.samples=ClosetteFashionAI.remember(state.learning.samples,{id:item.id,category:item.category,type:item.type||item.category,form:item.form3d,vector:v},categories);await persist();
  if(view==="profile")render();toast("Kleidungsart lokal gelernt");
 }catch(e){console.warn("Closette local learning",e)}
}
function saveItem(){
 updateModalFields();let m=modalData;if(!m||m.wornEditing||m.garmentView==="front"&&!m.photo||m.original&&m.captureMode==="worn"&&!m.cutout){toast(m?.captureMode==="worn"?"Bitte zuerst das Kleidungsstück freistellen.":"Bitte zuerst ein Kleidungsfoto hinzufügen.");return}
 if(!m.categoryChosen&&!m.type){toast("Bitte den KI-Vorschlag bestätigen oder eine Kategorie auswählen.");return}
 rememberView(m);
 const front=m.frontDraft;
 if(!front?.photo||front.captureMode==="worn"&&(!front.cutout||front.wornEditing)){toast("Bitte zuerst ein Frontfoto hinzufügen und freistellen.");return}
 const gv=cleanGarmentViews(m.garmentViews);
 let i={...m,...cleanViewRecord(front),garmentViews:gv,texture4:null,id:m.id||uid(),name:m.name.trim()||[m.brand.trim(),m.type||m.category].filter(Boolean).join(" "),brand:m.brand.trim(),size:m.size.trim()};for(const k of ["scanMessage","wornEditing","wornTool","wornSeed","wornPoints","wornTolerance","wornMessage","wornBounds","wornLimitPoints","wornLimitPicking","wornNotice","repaintWorn","garmentView","frontDraft","typeSuggestions","typeStatus","categoryChosen","learnConfirmed","featureCode","featurePhoto","modelSource"])delete i[k];
 let idx=state.items.findIndex(x=>x.id===i.id);
 if(idx>=0){clearStoredTryOns();let prior=state.items[idx];state.items[idx]=i;if(prior.category!==i.category){if(state.selected[prior.category]===i.id)delete state.selected[prior.category];for(let o of state.outfits)if(o.pieces[prior.category]===i.id){delete o.pieces[prior.category];o.pieces[i.category]=i.id;o.activeCats=unique([...o.activeCats,i.category]).slice(0,10)}}}
 else state.items.unshift(i);
 fitFailures.delete(i.id);
 if(!state.activeCats.includes(i.category)&&state.activeCats.length<10)state.activeCats.push(i.category);
 const confirmLearning=m.learnConfirmed,code=m.featureCode,learnSource=m.featurePhoto,outfitId=m.outfitId,remaining=m.outfitRemaining||[];delete i.outfitId;delete i.outfitRemaining;
 if(outfitId){const o=state.outfits.find(x=>x.id===outfitId&&x.kind==="photo");if(o){o.pieces[i.category]=i.id;o.activeCats=unique([...o.activeCats,i.category]).slice(0,10)}}
 closeModal();persist();if(outfitId){changeView("outfits");openPhotoOutfit(outfitId);if(outfitDetailState&&remaining.length){outfitDetailState.results=remaining;outfitDetailState.status="Weitere Vorschläge – bitte kontrollieren.";drawPhotoDetail()}}else render();toast("Kleidungsstück gespeichert");
 learnFromCorrection(i,confirmLearning,code,learnSource);
}
function deleteItem(id){
 const i=getItem(id);if(!i||!confirm("„"+i.name+"“ aus dem Schrank löschen?"))return;
 clearStoredTryOns();state.items=state.items.filter(x=>x.id!==id);state.learning.samples=state.learning.samples.filter(x=>x.id!==id);delete state.positions[id];delete state.ownAdjust[id];delete state.ownAdjustBack[id];if(state.selected[i.category]===id)delete state.selected[i.category];
 for(let o of state.outfits){for(let cat of Object.keys(o.pieces))if(o.pieces[cat]===id)delete o.pieces[cat];delete o.positions[id];if(o.ownAdjust)delete o.ownAdjust[id];if(o.ownAdjustBack)delete o.ownAdjustBack[id]}
 state.outfits=state.outfits.filter(o=>o.kind==="photo"||Object.keys(o.pieces).length);
 if(fitId===id)fitId=null;
 closeModal();persist();render();toast("Kleidungsstück gelöscht");
}
function saveOutfit(){
 if(!pieces().length)return;
 const today=new Date().toLocaleDateString("de-DE");
 showModal('<form class="modal-inner" id="outfit-form"><div class="modal-head"><h2>Look speichern</h2>'+button("close","close-modal","Schließen")+'</div><div class="outfit-collage modal-collage">'+pieces().slice(0,4).map(i=>thumb(i)).join("")+'</div><label class="field"><span>Outfit-Name</span><input id="outfit-name" required maxlength="70" value="Look '+today+'"></label><button class="btn primary" type="submit">'+ico("outfits")+' Speichern</button></form>');
}
function exportData(){
 if(window.NativeUpdate?.exportBackup){window.NativeUpdate.exportBackup(JSON.stringify(state));return}
 const a=document.createElement("a"),url=URL.createObjectURL(new Blob([JSON.stringify(state)],{type:"application/json"}));a.href=url;a.download="closette-sicherung.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);toast("Sicherung erstellt");
}
let suppressClickUntil=0;
function bindStudioGestures(){
 for(const el of $$("[data-drag-item]")){
   let start=null,ghost=null;
   function clear(){ghost?.remove();ghost=null;start=null}
   el.addEventListener("pointerdown",e=>{if(e.button!==0&&e.pointerType==="mouse")return;start={x:e.clientX,y:e.clientY,id:e.pointerId};try{el.setPointerCapture(e.pointerId)}catch{}});
   el.addEventListener("pointermove",e=>{
     if(!start||start.id!==e.pointerId)return;
     let dx=e.clientX-start.x,dy=e.clientY-start.y;
     if(Math.abs(dx)>20&&Math.abs(dx)>Math.abs(dy)*.8&&!ghost){ghost=document.createElement("div");ghost.className="drag-ghost";ghost.innerHTML=thumb(getItem(el.dataset.dragItem));document.body.appendChild(ghost)}
     if(ghost){ghost.style.left=e.clientX+"px";ghost.style.top=e.clientY+"px"}
   });
   el.addEventListener("pointerup",e=>{
     if(!start)return;let dx=e.clientX-start.x,dy=e.clientY-start.y,frame=$("#model-frame")?.getBoundingClientRect(),item=getItem(el.dataset.dragItem);
     let drop=!!ghost&&frame&&e.clientX>=frame.left&&e.clientX<=frame.right&&e.clientY>=frame.top&&e.clientY<=frame.bottom;
     clear();
     if(!item)return;
     if(drop){suppressClickUntil=Date.now()+350;applyPiece(item.id);return}
     if(Math.abs(dy)>35&&Math.abs(dy)>Math.abs(dx)*.8){suppressClickUntil=Date.now()+350;cycle(item.category,dy<0?1:-1)}
     else if(Math.abs(dx)>38){suppressClickUntil=Date.now()+350;cycle(item.category,dx<0?1:-1)}
   });el.addEventListener("pointercancel",clear);el.addEventListener("lostpointercapture",clear);
 }
 const frame=$("#model-frame");if(!frame||studioBoard())return;let swipe=null;
 frame.addEventListener("pointerdown",e=>{if(e.target.closest(".garment-layer.editing"))return;swipe={x:e.clientX,y:e.clientY,id:e.pointerId,angle};try{frame.setPointerCapture(e.pointerId)}catch{}});
 frame.addEventListener("pointermove",e=>{
  if(!swipe||swipe.id!==e.pointerId||ownMode())return;
  const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
  if(!swipe.dragging&&Math.abs(dx)<5)return;
  if(swipe.dragging||Math.abs(dx)>Math.abs(dy)*.8){swipe.dragging=true;setAvatarAngle(swipe.angle+dx*1.1);}
 });
 frame.addEventListener("pointerup",e=>{if(!swipe||swipe.id!==e.pointerId)return;let dx=e.clientX-swipe.x,dy=e.clientY-swipe.y,dragged=swipe.dragging;swipe=null;
  if(ownMode()&&Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3){suppressClickUntil=Date.now()+250;rotate(dx<0?1:-1)}
  else if(dragged){if(nearFront(angle))setAvatarAngle(0);suppressClickUntil=Date.now()+250}
 });
 frame.addEventListener("pointercancel",()=>swipe=null);
 for(const layer of $$(".garment-layer.editing")){
   let drag=null;
   layer.addEventListener("pointerdown",e=>{e.stopPropagation();const item=getItem(layer.dataset.layerId);if(!item)return;drag={x:e.clientX,y:e.clientY,p:{...(ownMode()?(ownAdjustments()[item.id]||ownFitDefault()):pos(item))},bounds:(ownMode()?$("#photo-fit-canvas"):frame).getBoundingClientRect(),id:e.pointerId};try{layer.setPointerCapture(e.pointerId)}catch{}});
   layer.addEventListener("pointermove",e=>{
     if(!drag||drag.id!==e.pointerId)return;const item=getItem(layer.dataset.layerId);if(!item)return;
     if(ownMode()){ownAdjustments()[item.id]={...drag.p,x:clamp(drag.p.x+(e.clientX-drag.x)/drag.bounds.width/(ownLastFrame?.result.scaleX||1),-.3,.3),y:clamp(drag.p.y+(e.clientY-drag.y)/drag.bounds.height/(ownLastFrame?.result.scaleY||1),-.3,.3)};queueOwnFit();return}
     const p={...drag.p,x:clamp(drag.p.x+(e.clientX-drag.x)*100/drag.bounds.width,0,100),y:clamp(drag.p.y+(e.clientY-drag.y)*100/drag.bounds.height,0,100)};
     state.positions[item.id]=p;layer.style.setProperty("--x",p.x+"%");layer.style.setProperty("--y",p.y+"%");refreshAvatar();
   });
   const done=()=>{if(drag){drag=null;persist()}};layer.addEventListener("pointerup",done);layer.addEventListener("pointercancel",done);
 }
}
async function checkUpdate(manual=false){
 if(window.NativeUpdate?.check){if(manual){window.NativeUpdate.check();}return;}
 const status=$("#update-status");if(manual&&status)status.textContent="Suche nach Updates …";
 try{const res=await fetch("./version.json?check="+Date.now(),{cache:"no-store"});if(!res.ok)throw Error();const v=await res.json(),newer=v.version!==APP_VERSION;updateAvailable=newer;
  if(swRegistration){await swRegistration.update();if(swRegistration.waiting&&manual){updateRequested=true;await persist();swRegistration.waiting.postMessage({type:"SKIP_WAITING"});return;}}
  if(newer&&manual){await persist();location.reload();return}
  if(manual){if(status)status.textContent="Version "+APP_VERSION+" · Auf dem neuesten Stand";toast("Closette ist auf dem neuesten Stand")}
 }catch{if(manual){if(status)status.textContent="Update-Server gerade nicht erreichbar";toast("Bitte später erneut versuchen.")}}
}
async function initUpdates(){
 if(window.NativeUpdate?.getVersion){window.closetteNativeStatus=(message,available)=>{updateAvailable=available;const el=$("#update-status");if(el)el.textContent=message;toast(message)};return}
 if("serviceWorker" in navigator&&(location.protocol==="https:"||location.hostname==="localhost"||location.hostname==="127.0.0.1")){
  try{swRegistration=await navigator.serviceWorker.register("./sw.js");navigator.serviceWorker.addEventListener("controllerchange",()=>{if(updateRequested)location.reload()})}catch{}
 }
}
document.addEventListener("click",async e=>{
 const el=e.target.closest("button");if(!el)return;let d=el.dataset;
 if(Date.now()<suppressClickUntil&&(d.action==="apply-piece"||d.action==="cycle")){e.preventDefault();return}
 if(d.nav){changeView(d.nav);return}
 if(d.filter!==undefined){catFilter=d.filter;render();return}
 switch(d.action){
 case "categories":chooseCategories();break;
 case "apply-categories":{
  const cs=$$(".cat-pick:checked").map(i=>i.value);
  if(cs.length>10){toast("Maximal zehn Kategorien.");break}
  state.activeCats=cs;safeSelection();fitId=null;wheelPage=0;closeModal();persist();render();break;
 }
 case "wheel-page":wheelPage=clamp(wheelPage+Number(d.dir),0,Math.max(0,Math.ceil(state.activeCats.length/4)-1));render();break;
 case "setup-neural":if(window.NativeUpdate?.openAiLab){cancelOwnSession(true);window.NativeUpdate.openAiLab()}else toast("Für die KI ist die Android-App nötig.");break;
 case "fabric-finish":
  if(["natural","raw","soft"].includes(d.value)){
   fabricFinish=d.value;ClosettePhotoFit.setFinish(fabricFinish);
   try{localStorage.setItem("closette-finish",fabricFinish)}catch{}
   render()
  }break;
 case "photo-quality":
  if(["high","mobile","fast"].includes(d.value)){photoQuality=d.value;ClosettePhotoFit.setQuality(photoQuality==="fast"?"fast":"high");try{localStorage.setItem("closette-photo-quality",photoQuality)}catch{}neuralEnabled=photoQuality!=="fast";try{localStorage.setItem("closette-neural-auto",neuralEnabled?"on":"off")}catch{}render()}break;
 case "toggle-neural":neuralEnabled=!neuralEnabled;if(neuralEnabled){if(photoQuality==="fast")photoQuality="mobile";ClosettePhotoFit.setQuality("high");try{localStorage.setItem("closette-photo-quality",photoQuality)}catch{}}try{localStorage.setItem("closette-neural-auto",neuralEnabled?"on":"off")}catch{}render();break;
 case "retry-neural":neuralEnabled=true;if(photoQuality==="fast")photoQuality="mobile";updateOwnLayers(true);break;
 case "clear-tryon-results":if(confirm("Gespeicherte KI-Ergebnisse löschen? Deine Fotos und Outfits bleiben erhalten.")){clearStoredTryOns();toast("KI-Ergebnisse gelöscht")}break;
 case "cancel-neural":{const session=ownSessions.value();cancelOwnSession();if(session){const stopped=ownSessions.select(ownContext());Object.assign(stopped,{source:session.source,result:session.result,preview:session.preview,status:{status:"error",why:"Berechnung abgebrochen."}});paintOwnSession(stopped)}break;}
 case "neural-base":$("#neural-base-file")?.click();break;
 case "delete-neural-base":if(confirm("Separates KI-Referenzfoto löschen?")){state.profile.neuralPhoto="";clearStoredTryOns();persist();render()}break;
 case "studio-display":state.studioDisplay=d.display==="board"?"board":"fit";fitId=null;persist();render();break;
 case "own-view":if(!state.profile.photos[d.view]){bodyPhotoDialog(d.view);break}angle=Math.max(0,currentViewList().findIndex(([k])=>k===d.view));fitId=null;render();break;
 case "rotate":rotate(Number(d.dir));break;
 case "reset-rotation":goFront();break;
 case "cycle":cycle(d.category,Number(d.dir));break;
 case "apply-piece":applyPiece(d.id);break;
 case "remove-piece":removePiece(d.category);break;
 case "shuffle":shuffle();break;
 case "clear-look":state.selected={};fitId=null;persist();render();toast("Look zurückgesetzt");break;
 case "fit-item":fitId=d.id;if(!ownMode())angle=0;render();break;
 case "fit-done":fitId=null;persist();render();break;
 case "fit-all":for(const i of pieces()){if(ownMode()){delete state.ownAdjust[i.id];delete state.ownAdjustBack[i.id]}else state.positions[i.id]=defaultPos(i);fitFailures.delete(i.id)}angle=0;fitId=null;persist();render();toast("Kleidung neu ausgerichtet");break;
 case "fit-reset":{let i=getItem(fitId);if(i){if(ownMode())delete ownAdjustments()[i.id];else state.positions[i.id]=defaultPos(i);persist();render()}break}
 case "person-settings":personSettings();break;
 case "person-reference":state.profile.mode="reference";angle=0;closeModal();persist();render();break;
 case "person-own":if(state.profile.photos.front){state.profile.mode="own";angle=0;closeModal();persist();render()}else{closeModal();changeView("profile");bodyPhotoDialog("front")}break;
 case "go-profile":closeModal();changeView("profile");break;
 case "use-reference":state.profile.mode="reference";angle=0;persist();render();toast("3D-Avatar ausgewählt");break;
 case "photo-fit":fitFromPhotos();break;
 case "photo-fit-reset":state.profile.photoShape=null;persist();render();toast("Fotoanpassung zurückgesetzt");break;
 case "show-avatar":state.profile.mode="reference";angle=0;persist();changeView("studio");break;
 case "use-own":if(state.profile.photos.front){state.profile.mode="own";angle=0;persist();render();toast("Eigene Fotos ausgewählt")}else bodyPhotoDialog("front");break;
 case "body-photo":bodyPhotoDialog(d.view);break;
 case "body-camera":$("#body-camera")?.click();break;
 case "body-gallery":$("#body-gallery")?.click();break;
 case "delete-body-photo":if(confirm("Diese Körperansicht löschen?")){clearStoredTryOns();delete state.profile.photos[d.view];state.profile.photoShape=null;if(d.view==="front")state.profile.mode="reference";angle=0;persist();render();toast("Foto entfernt")}break;
 case "catalog":showCatalog(query);break;
 case "catalog-add":closeModal();editModal(d.category,"",d.type);break;
 case "catalog-pick":if(modalData){const previousType=modalData.type;updateModalFields();modalData.category=d.category;modalData.type=d.type;modalData.categoryChosen=true;modalData.learnConfirmed=true;modalData.fit3d=null;modalData.texture4=null;if(modalData.frontDraft)modalData.frontDraft.fit3d=null;for(const v of Object.values(modalData.garmentViews||{}))v.fit3d=null;if(!modalData.name.trim()||modalData.name.trim()===previousType)modalData.name=d.type;drawEditModal()}break;
 case "add-item":editModal(d.category||"");break;
 case "edit-item":editModal("",d.id);break;
 case "close-modal":closeModal();break;
 case "camera":$("#camera-input")?.click();break;
 case "gallery":$("#gallery-input")?.click();break;
 case "capture-mode":captureMode(d.mode);break;
 case "garment-view":switchGarmentView(d.view);break;
 case "next-garment-view":{const k=garmentViewList.find(([k])=>k!==modalData.garmentView&&k!=="front"&&!modalData.garmentViews?.[k]?.photo)?.[0];if(k)switchGarmentView(k);break}
 case "remove-garment-view":if(modalData){updateModalFields();scanToken++;Object.assign(modalData,{original:"",photo:"",cutout:"",fit3d:null,texture4:null,selection:null,crop:null,manualQuad:null,useCutout:false,wornEditing:false,wornPoints:[],wornSeed:null,wornBounds:null});rememberView(modalData);drawEditModal()}break;
 case "recognize-type":recognizeType();break;
 case "confirm-learning":if(modalData){updateModalFields();if(!modalData.categoryChosen&&!modalData.type){toast("Bitte erst eine Kategorie auswählen.");break}modalData.categoryChosen=true;modalData.learnConfirmed=true;drawEditModal();toast("Korrektur wird beim Speichern gelernt")}break;
 case "toggle-learning":state.learning.enabled=!state.learning.enabled;learningEpoch++;persist();render();toast(state.learning.enabled?"Lokales Lernen aktiviert":"Lokales Lernen ausgeschaltet");break;
 case "reset-learning":if(confirm("Alle lokal gelernten Kleidungsmerkmale löschen? Deine Kleidung und Fotos bleiben erhalten.")){learningEpoch++;state.learning.samples=[];persist();render();toast("Lokales Lernwissen gelöscht")}break;
 case "type-suggestion":if(modalData){updateModalFields();modalData.category=d.category;modalData.type=d.type;modalData.categoryChosen=true;modalData.learnConfirmed=true;const c=modalData.typeSuggestions?.find(x=>x.category===d.category);if(c?.learned&&c.form)modalData.form3d=c.form;modalData.fit3d=null;modalData.texture4=null;if(modalData.frontDraft)modalData.frontDraft.fit3d=null;for(const v of Object.values(modalData.garmentViews||{}))v.fit3d=null;if(!modalData.name)modalData.name=d.type;drawEditModal()}break;
 case "worn-tool":if(modalData){updateModalFields();scanToken++;modalData.wornTool=d.tool==="trace"?"trace":"auto";modalData.wornLimitPicking=false;modalData.wornLimitPoints=[];modalData.wornMessage="";drawEditModal()}break;
 case "worn-edit":if(modalData){updateModalFields();modalData.wornEditing=true;drawEditModal()}break;
 case "worn-cancel":if(modalData?.cutout||modalData?.captureMode==="flat"){updateModalFields();scanToken++;modalData.wornEditing=false;modalData.wornSeed=modalData.selection?.seed||null;modalData.wornPoints=modalData.selection?.points?.map(p=>p.slice())||[];modalData.wornBounds=modalData.selection?.bounds?.map(p=>p.slice())||null;modalData.wornLimitPicking=false;modalData.wornLimitPoints=[];modalData.wornTool=modalData.selection?.tool||"auto";modalData.wornTolerance=modalData.selection?.tolerance||20;drawEditModal()}break;
 case "worn-undo":if(modalData){modalData.wornPoints.pop();modalData.wornMessage="";modalData.repaintWorn?.()}break;
 case "worn-limit":if(modalData){modalData.wornLimitPicking=true;modalData.wornLimitPoints=[];modalData.wornMessage="";modalData.repaintWorn?.()}break;
 case "worn-limit-clear":if(modalData){updateModalFields();modalData.wornBounds=null;modalData.wornLimitPicking=false;modalData.wornLimitPoints=[];modalData.wornMessage="";drawEditModal()}break;
 case "worn-reset":if(modalData){modalData.wornPoints=[];modalData.wornSeed=null;modalData.wornLimitPicking=false;modalData.wornLimitPoints=[];modalData.wornMessage="";modalData.repaintWorn?.()}break;
 case "worn-scan":scanWorn();break;
 case "edge-edit":edgeEditor();break;
 case "normalize-garment":normalizeModal();break;
 case "fit-original":if(modalData?.cutout){const m=modalData;updateModalFields();const token=++scanToken;try{const fit=await ClosetteGarmentFit.keepOriginal(m);if(m===modalData&&token===scanToken){m.fit3d=fit;m.manualQuad=null;m.texture4=null;drawEditModal();toast("Originale Passform beibehalten")}}catch(e){toast("Passform konnte nicht übernommen werden")}}break;
 case "manual-fit":manualFitEditor();break;
 case "edge-cancel":drawEditModal();break;
 case "scan-again":scanCurrent(false);break;
 case "scan-original":if(modalData){scanToken++;updateModalFields();modalData.useCutout=false;modalData.photo=modalData.original;drawEditModal()}break;
 case "scan-cutout":if(modalData){updateModalFields();if(modalData.cutout){modalData.useCutout=true;modalData.photo=modalData.cutout;drawEditModal()}else scanCurrent(false)}break;
 case "delete-item":deleteItem(d.id);break;
 case "toggle-fav":{let i=getItem(d.id);if(i){i.favorite=!i.favorite;persist();$("#wardrobe-results").innerHTML=renderWardrobeResults()}break}
 case "save-outfit":saveOutfit();break;
 case "outfit-new":editPhotoOutfit();break;
 case "outfit-filter":outfitFilter=d.filterValue;render();break;
 case "clear-outfit-search":outfitQuery="";if($("#outfit-search")){$("#outfit-search").value="";$("#outfit-results").innerHTML=renderOutfitResults();$("#outfit-search").focus()}break;
 case "outfit-draft-view":if(outfitDraft){outfitDraft.name=$("#photo-outfit-name").value;outfitDraft.key=d.view;drawPhotoOutfit()}break;
 case "outfit-camera":$("#outfit-camera")?.click();break;
 case "outfit-gallery":$("#outfit-gallery")?.click();break;
 case "outfit-remove-photo":if(outfitDraft){outfitDraft.name=$("#photo-outfit-name").value;delete outfitDraft.photos[outfitDraft.key];drawPhotoOutfit()}break;
 case "outfit-edit":editPhotoOutfit(d.id);break;
 case "outfit-detail-view":if(outfitDetailState&&!outfitDetailState.busy){outfitDetailState.key=d.view;drawPhotoDetail()}break;
 case "outfit-analyze":analyzeOutfit();break;
 case "outfit-analyze-extra":analyzeOutfit(d.region);break;
 case "outfit-extract-tap":extractFromOutfit();break;
 case "outfit-extract-review":extractFromOutfit(Number(d.index));break;
 case "outfit-to-studio":{const o=state.outfits.find(x=>x.id===d.id);if(o)openStudioOutfit(o);break}
 case "open-outfit":{const o=state.outfits.find(x=>x.id===d.id);if(o){if(o.kind==="photo")openPhotoOutfit(o.id);else openStudioOutfit(o)}break}
 case "delete-outfit":if(confirm("Diesen Look löschen?")){state.outfits=state.outfits.filter(o=>o.id!==d.id);persist();render();toast("Look gelöscht")}break;
 case "save-profile":clearTimeout(profileTimer);persist();render();toast("Profil gespeichert");break;
 case "check-update":checkUpdate(true);break;
 case "export":exportData();break;
 case "import":$("#import-file")?.click();break;
 }
});
document.addEventListener("input",e=>{
 let t=e.target;
 if(t.id==="outfit-search"){outfitQuery=t.value;$("#outfit-results").innerHTML=renderOutfitResults();return}
 if(t.id==="search"){query=t.value;$("#wardrobe-results").innerHTML=renderWardrobeResults();return}
 if(t.id==="catalog-search"){$("#catalog-results").innerHTML=catalogCards(t.value, t.value?60:100);return}
 if(t.id==="category-search"){let hits=new Set(searchCatalog(t.value,400).map(e=>e.category));for(const l of $$("[data-category-label]"))l.hidden=!!t.value&&!hits.has(l.dataset.categoryLabel);for(const g of $$(".category-group"))g.hidden=Array.from(g.querySelectorAll("[data-category-label]")).every(l=>l.hidden);return}
 if(t.id==="item-type-search"){const el=$("#item-catalog-results");el.innerHTML=catalogCards(t.value,8,"catalog-pick");el.classList.toggle("hidden",!t.value.trim());return}
 if(t.dataset.profile){state.profile[t.dataset.profile]=t.value;clearTimeout(profileTimer);profileTimer=setTimeout(persist,250);return}
 if(t.dataset.fitSize&&fitId){let i=getItem(fitId);if(i){if(ownMode()){ownAdjustments()[i.id]={...(ownAdjustments()[i.id]||ownFitDefault()),[t.dataset.fitSize]:Number(t.value)/100};queueOwnFit();return}let p={...pos(i),[t.dataset.fitSize]:Number(t.value)};state.positions[i.id]=p;const layer=$('[data-layer-id="'+i.id+'"]');if(layer)layer.style.setProperty("--"+t.dataset.fitSize,p[t.dataset.fitSize]+"%");refreshAvatar()}return}
 if(t.id==="scan-threshold"&&modalData)modalData.threshold=Number(t.value);
 if(t.id==="worn-tolerance"&&modalData)modalData.wornTolerance=Number(t.value);
});
document.addEventListener("change",async e=>{
 const t=e.target;
 if(t.id==="neural-base-file"){if(!t.files?.[0])return;try{const p=await compress(t.files[0],1200);state.profile.neuralPhoto=p;clearStoredTryOns();await persist();render();toast("KI-Referenzfoto gespeichert")}catch{toast("Foto konnte nicht geladen werden")}return;}
 if(t.classList.contains("cat-pick")){let a=$$(".cat-pick:checked");if(a.length>10){t.checked=false;a=$$(".cat-pick:checked");toast("Maximal zehn Kategorien.")}$("#cat-count").textContent=a.length+" / 10 ausgewählt";return}
 if(t.dataset.avatar){const k=t.dataset.avatar,values={hair:ClosetteAvatar.hairs};
  if(k==="gender"&&ClosetteAvatar.genders.includes(t.value)){state.profile.gender=t.value;for(const img of $$(".avatar-profile-preview"))img.src=avatarPreview();}
  else if(values[k]&&Object.prototype.hasOwnProperty.call(values[k],t.value))state.profile.avatar[k]=t.value;
  else return;
  persist();if($("#avatar-host"))ClosetteAvatar.mount($("#avatar-host"),avatarSettings(),angle);return}
 if(t.id==="item-form3d"&&modalData){modalData.learnConfirmed=true;updateModalFields();drawEditModal();return}
 if(t.id==="item-category"&&modalData){modalData.categoryChosen=true;modalData.learnConfirmed=true;updateModalFields();const tip=$("#garment-specific-tip");if(tip){const wrap=document.createElement("div");wrap.innerHTML=garmentGuide(modalData.category,modalData.captureMode);tip.textContent=wrap.querySelector("#garment-specific-tip").textContent}drawEditModal();return}
 if(t.dataset.profile){clearTimeout(profileTimer);state.profile[t.dataset.profile]=t.value;persist();return}
 if(t.dataset.fitSize){persist();return}
 if(t.id==="scan-threshold"&&modalData){modalData.threshold=Number(t.value);scanCurrent(false);return}
 if(t.id==="camera-input"||t.id==="gallery-input"){
   if(!t.files?.[0]||!modalData)return;
   try{updateModalFields();scanToken++;const target=modalData,key=target.garmentView,original=await compress(t.files[0],1800,true);if(target!==modalData||key!==target.garmentView)return;if(key==="front"){target.featureCode=null;target.featurePhoto="";target.learnConfirmed=false;}target.original=original;target.cutout="";target.fit3d=null;target.texture4=null;target.crop=null;target.manualQuad=null;target.useCutout=false;target.selection=null;target.wornSeed=null;target.wornPoints=[];target.wornBounds=null;target.wornLimitPoints=[];target.wornLimitPicking=false;target.wornNotice="";target.wornMessage="";if(target.captureMode==="worn"){target.photo="";target.wornEditing=true;target.wornTool="auto";drawEditModal()}else{target.photo=original;target.scanMessage="Konturen werden erkannt …";drawEditModal();await scanCurrent(true)}}catch(err){toast(err.message||"Foto konnte nicht geladen werden.")}return;
 }
 if(t.id==="outfit-camera"||t.id==="outfit-gallery"){
  if(!t.files?.[0]||!outfitDraft)return;const draft=outfitDraft,key=draft.key;draft.name=$("#photo-outfit-name").value;
  try{const photo=await compress(t.files[0],1400);if(draft===outfitDraft){draft.photos[key]=photo;drawPhotoOutfit()}}catch(e){toast(e.message||"Foto konnte nicht geladen werden.")}return
 }
 if(t.id==="body-camera"||t.id==="body-gallery"){
  if(!t.files?.[0])return;try{const key=photoTarget,photo=await compress(t.files[0],1500);clearStoredTryOns();state.profile.photos[key]=photo;state.profile.photoShape=null;angle=key==="back"&&ownMode()?1:0;closeModal();persist();render();toast("Körperfoto gespeichert");const next=photoStudioViews.find(([k])=>!state.profile.photos[k]);if(next&&view==="profile"&&photoStudioViews.some(([k])=>k===key))bodyPhotoDialog(next[0]);else if(!next&&view==="profile")toast("Vorder- und Rückansicht gespeichert")}catch(err){toast(err.message||"Foto konnte nicht geladen werden.")}return
 }
 if(t.id==="import-file"){
  if(!t.files?.[0])return;try{const next=sanitize(JSON.parse(await t.files[0].text()));if(confirm("Sicherung importieren? Die derzeitigen Daten werden ersetzt.")){clearStoredTryOns();state=next;angle=0;wheelPage=0;wheelCandidate={};fitId=null;persist();render();toast("Sicherung importiert")}}catch(err){toast(err.message||"Sicherung ist ungültig.")}return
 }
});
document.addEventListener("submit",e=>{
 if(e.target.id==="item-form"){e.preventDefault();saveItem()}
 if(e.target.id==="photo-outfit-form"){e.preventDefault();savePhotoOutfit()}
 if(e.target.id==="outfit-form"){e.preventDefault();let name=$("#outfit-name").value.trim();if(!name)return;let placements={};for(const i of pieces())if(state.positions[i.id])placements[i.id]={...state.positions[i.id]};
 state.outfits.unshift({id:uid(),kind:"studio",name,date:new Date().toISOString(),pieces:{...state.selected},activeCats:[...state.activeCats],positions:placements,ownAdjust:Object.fromEntries(pieces().filter(i=>state.ownAdjust[i.id]).map(i=>[i.id,{...state.ownAdjust[i.id]}])),ownAdjustBack:Object.fromEntries(pieces().filter(i=>state.ownAdjustBack[i.id]).map(i=>[i.id,{...state.ownAdjustBack[i.id]}])),photos:{}});closeModal();persist();render();toast("Look gespeichert")}
});
$("#quick-add").addEventListener("click",addChooser);
$("#profile-shortcut").addEventListener("click",()=>changeView("profile"));
$("#modal").addEventListener("click",e=>{if(e.target===$("#modal"))closeModal()});
$("#modal").addEventListener("cancel",()=>{globalThis.ClosetteSemanticScan?.clear();modalData=null;outfitDraft=null;outfitDetailState=null;outfitToken++;scanToken++});
window.addEventListener("hashchange",()=>{const v=location.hash.slice(1);if(v!==view)changeView(v)});
window.addEventListener("pagehide",()=>{neuralStudio.detach();clearTimeout(profileTimer);persist()});
(async()=>{
 for(const el of $$("[data-icon]"))el.innerHTML=ico(el.dataset.icon);
 $("#content").innerHTML='<div class="loading-state">Kleiderschrank wird geöffnet …</div>';
 try{db=await openDB();const saved=await readDB();if(saved)state=sanitize(saved);await persist()}
 catch(e){db=null;try{let saved=localStorage.getItem("closette-local-v1");if(saved)state=sanitize(JSON.parse(saved))}catch{}console.warn("Local database unavailable",e)}
 view=navs.some(n=>n[0]===location.hash.slice(1))?location.hash.slice(1):"studio";render(0);initUpdates();
})();

