"use strict";
const APP_VERSION="1.1.0";let swRegistration=null, updateRequested=false, updateAvailable=false;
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
const groups=[["Oberteile",["T-Shirt","Top","Pullover","Hoodie","Bluse & Hemd"]],["Jacken",["Jacke & Mantel","Weste"]],["Unterteile",["Lange Hose","Jeans","Kurze Hose","Rock","Leggings"]],["Kleider",["Kleid","Jumpsuit"]],["Schuhe",["Schuhe"]],["Accessoires",["Schal","Tasche","Mütze & Hut","Gürtel","Schmuck","Accessoire"]],["Unterwäsche",["Socken","BH","Unterhose"]]];
const categories=groups.flatMap(g=>g[1]);
const views=[["front","Vorne","model-front.jpg"],["left","Links","model-left.jpg"],["back","Hinten","model-back.jpg"],["right","Rechts","model-right.jpg"]];
const navs=[["studio","Studio"],["closet","Schrank"],["outfits","Outfits"],["profile","Profil"]];
const palette={bg:"#f9f9f7",ink:"#252922"};
const validPhoto=p=>typeof p==="string"&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p)?p:"";
const validColor=c=>typeof c==="string"&&/^#[a-fA-F0-9]{6}$/.test(c)?c:"#8f968a";
const unique=a=>[...new Set(a)];
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const initial=()=>({version:2,items:[],outfits:[],selected:{},activeCats:[],positions:{},profile:{name:"",height:"",weight:"",size:"",mode:"reference",photos:{}}});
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
function sanitize(input){
  if(!input||![1,2].includes(input.version)||!Array.isArray(input.items)||!Array.isArray(input.outfits)||!input.profile)throw Error("Ungültige Closette-Sicherung");
  const base=initial(),ids=new Set(),p=input.profile;
  base.items=input.items.filter(i=>i&&typeof i.id==="string"&&/^[a-zA-Z0-9_-]+$/.test(i.id)&&!ids.has(i.id)&&!i.demo&&categories.includes(i.category)&&validPhoto(i.photo)&&ids.add(i.id)).map(i=>({id:i.id,name:String(i.name||i.category).slice(0,70),category:i.category,brand:String(i.brand||"").slice(0,60),size:String(i.size||"").slice(0,20),color:validColor(i.color),photo:validPhoto(i.photo),original:validPhoto(i.original)||validPhoto(i.photo),cutout:validPhoto(i.cutout),threshold:clamp(Number(i.threshold)||42,12,105),useCutout:!!(i.useCutout&&validPhoto(i.cutout)),favorite:!!i.favorite}));
  const map=new Map(base.items.map(i=>[i.id,i]));
  const normalizeSelection=obj=>{const out={};if(obj&&typeof obj==="object")for(const id of Object.values(obj)){const i=map.get(id);if(i)out[i.category]=id;}return out};
  const normalizePositions=obj=>{let out={};if(obj&&typeof obj==="object")for(const [id,p] of Object.entries(obj)){if(!map.has(id)||!p||typeof p!=="object")continue;let x=Number(p.x),y=Number(p.y),w=Number(p.w),h=Number(p.h);if([x,y,w,h].every(Number.isFinite))out[id]={x:clamp(x,0,100),y:clamp(y,0,100),w:clamp(w,8,105),h:clamp(h,5,100)};}return out};
  base.selected=normalizeSelection(input.selected);
  base.activeCats=unique([...(Array.isArray(input.activeCats)?input.activeCats.filter(c=>categories.includes(c)):[]),...Object.keys(base.selected)]).slice(0,10);
  if(!base.activeCats.length&&base.items.length)base.activeCats=unique(base.items.map(i=>i.category)).slice(0,4);
  base.positions=normalizePositions(input.positions);
  base.outfits=input.outfits.filter(o=>o&&typeof o.id==="string"&&/^[a-zA-Z0-9_-]+$/.test(o.id)).map(o=>{let selected=normalizeSelection(o.pieces);return{id:o.id,name:String(o.name||"Look").slice(0,70),date:Number.isFinite(+new Date(o.date))?o.date:new Date().toISOString(),pieces:selected,activeCats:unique([...(Array.isArray(o.activeCats)?o.activeCats.filter(c=>categories.includes(c)):[]),...Object.keys(selected)]).slice(0,10),positions:normalizePositions(o.positions)};}).filter(o=>Object.keys(o.pieces).length);
  base.profile.name=String(p.name||"").slice(0,40);
  base.profile.height=String(p.height||"").replace(/[^0-9.,]/g,"").slice(0,5);
  base.profile.weight=String(p.weight||"").replace(/[^0-9.,]/g,"").slice(0,6);
  base.profile.size=String(p.size||"").slice(0,20);
  for(const [key] of views){let photo=validPhoto(p.photos?.[key]);if(photo)base.profile.photos[key]=photo;}
  if(!base.profile.photos.front&&validPhoto(p.photo))base.profile.photos.front=validPhoto(p.photo);
  base.profile.mode=(p.mode==="photo"||p.mode==="own")&&base.profile.photos.front?"own":"reference";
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
function render(scrollPosition){
  const c=$("#content"),top=scrollPosition===undefined?c.scrollTop:scrollPosition;
  renderNav();c.innerHTML=({studio:renderStudio,closet:renderCloset,outfits:renderOutfits,profile:renderProfile}[view])();
  c.scrollTop=top;
  if(view==="studio")bindStudioGestures();
}
function showModal(html){$("#modal-content").innerHTML=html;const d=$("#modal");if(!d.open)d.showModal()}
function closeModal(){if($("#modal").open)$("#modal").close();modalData=null;scanToken++;}
function safeSelection(){
  let next={};for(const c of state.activeCats){const id=state.selected[c],i=getItem(id);if(i?.category===c)next[c]=id}
  state.selected=next;wheelPage=clamp(wheelPage,0,Math.max(0,Math.ceil(state.activeCats.length/4)-1));
}
function currentViewList(){if(state.profile.mode==="own"&&state.profile.photos.front)return views.filter(([k])=>state.profile.photos[k]);return views}
function currentView(){let a=currentViewList();angle=clamp(angle,0,a.length-1);return a[angle]}
function rotate(dir){const a=currentViewList();if(a.length<2){toast("Füge im Profil eine weitere Körperansicht hinzu.");return}angle=(angle+dir+a.length)%a.length;fitId=null;render()}
function defaultPos(i){
  const c=i.category;
  if(["T-Shirt","Top","Pullover","Hoodie","Bluse & Hemd","Jacke & Mantel","Weste","BH"].includes(c))return {x:50,y:c==="BH"?35:36,w:c==="Jacke & Mantel"?65:59,h:c==="BH"?14:31};
  if(["Lange Hose","Jeans","Leggings"].includes(c))return{x:50,y:68,w:52,h:47};
  if(["Kurze Hose","Unterhose"].includes(c))return{x:50,y:57,w:51,h:c==="Unterhose"?14:25};
  if(c==="Rock")return{x:50,y:63,w:59,h:36};
  if(["Kleid","Jumpsuit"].includes(c))return{x:50,y:54,w:76,h:65};
  if(c==="Schuhe")return{x:50,y:94,w:55,h:12};
  if(c==="Socken")return{x:50,y:89,w:35,h:13};
  if(c==="Schal")return{x:50,y:25,w:63,h:25};
  if(c==="Tasche")return{x:79,y:57,w:39,h:29};
  if(c==="Gürtel")return{x:50,y:48,w:52,h:7};
  if(c==="Mütze & Hut")return{x:50,y:11,w:48,h:19};
  return{x:50,y:31,w:43,h:13};
}
const pos=i=>state.positions[i.id]||defaultPos(i);
function layerOrder(i){return ["Unterhose","BH","Socken","Lange Hose","Jeans","Leggings","Kurze Hose","Rock","T-Shirt","Top","Pullover","Hoodie","Bluse & Hemd","Kleid","Jumpsuit","Weste","Jacke & Mantel","Schuhe","Gürtel","Schal","Mütze & Hut","Tasche","Schmuck","Accessoire"].indexOf(i.category)}
function modelHTML(){
 const [key,label,ref]=currentView(),own=state.profile.mode==="own"&&state.profile.photos.front,src=own?state.profile.photos[key]:ref;
 let chosen=pieces().sort((a,b)=>layerOrder(a)-layerOrder(b));
 let layers=key==="front"?chosen.map(i=>{
   let p=pos(i);
   return '<div class="garment-layer '+(fitId===i.id?'editing':'')+'" data-layer-id="'+esc(i.id)+'" style="--x:'+p.x+'%;--y:'+p.y+'%;--w:'+p.w+'%;--h:'+p.h+'%"><img src="'+esc(i.cutout&&i.useCutout?i.cutout:i.photo)+'" alt="'+esc(i.name)+'" draggable="false"></div>'
 }).join(""):"";
 return '<div class="model-topline"><span class="model-mode">'+(own?'Eigenes Foto':'Studio-Referenz')+'</span><button class="small-link" data-action="person-settings">'+ico("profile")+' Person</button></div><div class="model-frame" id="model-frame" data-rotate="true"><img class="model-image '+(own?'own':'')+'" src="'+esc(src)+'" alt="Körperansicht '+label+'" draggable="false">'+layers+'<div class="model-view-label">'+label+'</div></div><div class="rotation-bar">'+button("left","rotate","Vorherige Körperansicht",'data-dir="-1"')+'<span>'+label+'</span>'+button("right","rotate","Nächste Körperansicht",'data-dir="1"')+'</div>';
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
 let active=selected.find(i=>i.id===fitId),p=active?pos(active):null;
 const wheelArea='<div class="wheel-rail left">'+wheelHTML(show[0])+wheelHTML(show[1])+'</div><div class="model-column">'+modelHTML()+'</div><div class="wheel-rail right">'+wheelHTML(show[2])+wheelHTML(show[3])+'</div>';
 return '<div class="page-heading studio-heading"><div><h1>Outfit Studio</h1><p class="muted">'+(selected.length?selected.length+' ausgewählt':'Dein digitaler Kleiderschrank')+'</p></div><button class="btn secondary" data-action="categories">'+ico("sliders")+' Kategorien <span class="small-count">'+state.activeCats.length+'</span></button></div><section class="studio-panel"><div class="studio-grid">'+wheelArea+'</div>'+(key!=="front"?'<p class="studio-note">Weitere Körperansicht · Kleider-Collage nur von vorne.</p>':'<p class="studio-note">'+(state.activeCats.length?'Wische auf den Rädern oder ziehe ein Teil auf die Person.':'Wähle bis zu zehn Kategorien für dein Outfit.')+'</p>')+(pageCount>1?'<div class="wheel-pages">'+button("left","wheel-page","Vorherige Kategorien",'data-dir="-1"')+'<span>Kategorien '+(wheelPage*4+1)+'–'+Math.min(state.activeCats.length,wheelPage*4+4)+' von '+state.activeCats.length+'</span>'+button("right","wheel-page","Nächste Kategorien",'data-dir="1"')+'</div>':'')+'</section><div class="studio-actions"><button class="btn secondary" data-action="shuffle" '+(!state.items.length?"disabled":"")+'>'+ico("shuffle")+' Mixen</button><button class="btn primary" data-action="save-outfit" '+(!selected.length?"disabled":"")+'>'+ico("outfits")+' Look speichern</button></div>'+(selected.length?'<div class="fit-panel"><div class="section-head"><h2>Look anpassen</h2><button class="small-link" data-action="clear-look">Alles abwählen</button></div><div class="fit-items">'+selected.map(i=>'<button class="fit-chip '+(i.id===fitId?'active':'')+'" data-action="fit-item" data-id="'+esc(i.id)+'">'+thumb(i)+'<span>'+esc(i.category)+'</span></button>').join("")+'</div>'+(active&&p?'<div class="fit-adjust"><p class="muted">Ziehe das Teil auf dem Foto an die richtige Stelle.</p><div class="fit-range"><label>Breite <input type="range" min="8" max="105" value="'+p.w+'" data-fit-size="w" aria-label="Breite"></label><label>Höhe <input type="range" min="5" max="100" value="'+p.h+'" data-fit-size="h" aria-label="Höhe"></label></div><div class="row-wrap"><button class="btn small" data-action="fit-reset">Position zurücksetzen</button><button class="btn small primary" data-action="fit-done">Fertig</button></div></div>':'')+'</div>':'')+(!state.items.length?'<div class="compact-empty">'+ico("scan")+'<div><h3>Dein Schrank ist noch leer</h3><p class="muted">Fotografiere dein erstes Kleidungsstück.</p></div><button class="btn primary small" data-action="add-item">'+ico("plus")+' Scannen</button></div>':'')+'<p class="subtle-text">Vorschau als 2D-Collage, keine automatische virtuelle Anprobe. Körpermaße bleiben lokal gespeichert.</p>';
}
function chooseCategories(){
 let draft=new Set(state.activeCats);
 showModal('<div class="modal-inner"><div class="modal-head"><h2>Kategorien auswählen</h2>'+button("close","close-modal","Schließen")+'</div><p class="muted">Wähle bis zu 10 Kategorien. Vier Räder sind gleichzeitig sichtbar.</p><div id="cat-count" class="selected-count">'+draft.size+' / 10 ausgewählt</div><div class="category-picker">'+groups.map(([group,cats])=>'<div class="category-group"><h3>'+esc(group)+'</h3>'+cats.map(cat=>'<label class="category-option"><input type="checkbox" value="'+esc(cat)+'" '+(draft.has(cat)?"checked":"")+' class="cat-pick"><span>'+esc(cat)+'</span><small>'+state.items.filter(i=>i.category===cat).length+' Stück</small></label>').join("")+'</div>').join("")+'</div><button class="btn primary" data-action="apply-categories">Übernehmen</button></div>');
}
function applyPiece(id){
 const i=getItem(id);if(!i)return;
 if(!state.activeCats.includes(i.category)){if(state.activeCats.length>=10){toast("Wähle höchstens 10 Kategorien.");return}state.activeCats.push(i.category);}
 state.selected[i.category]=id;wheelCandidate[i.category]=id;
 if(!state.positions[id])state.positions[id]=defaultPos(i);
 angle=0;persist();render();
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
 for(const cat of state.activeCats){let arr=state.items.filter(i=>i.category===cat);if(arr.length){let i=arr[Math.floor(Math.random()*arr.length)];state.selected[cat]=i.id;wheelCandidate[cat]=i.id;if(!state.positions[i.id])state.positions[i.id]=defaultPos(i);}}
 angle=0;fitId=null;persist();render();toast("Neuer Look gemixt");
}
function renderCloset(){
 const available=unique(state.items.map(i=>i.category));
 return '<div class="page-heading"><div><h1>Mein Schrank</h1><p class="muted">'+state.items.length+' Kleidungsstück'+(state.items.length===1?'':'e')+'</p></div><button class="btn primary" data-action="add-item">'+ico("scan")+' Scannen</button></div><div class="search-box">'+ico("search")+'<input id="search" type="search" value="'+esc(query)+'" placeholder="Kleidungsstück oder Marke suchen" aria-label="Kleidungsstück suchen"></div><div class="filter-row">'+[["all","Alle"],["favorites","Favoriten"],...available.map(c=>[c,c])].map(([k,l])=>'<button class="pill '+(catFilter===k?'active':'')+'" data-filter="'+esc(k)+'">'+esc(l)+'</button>').join("")+'</div><div id="wardrobe-results">'+renderWardrobeResults()+'</div>';
}
function renderWardrobeResults(){
 let items=state.items.filter(i=>(catFilter==="all"||catFilter==="favorites"&&i.favorite||i.category===catFilter)&&(!query||[i.name,i.category,i.brand,i.size].join(" ").toLowerCase().includes(query.toLowerCase())));
 return items.length?'<div class="wardrobe-grid">'+items.map(i=>'<article class="garment"><button class="garment-main" data-action="edit-item" data-id="'+esc(i.id)+'">'+thumb(i)+'<div class="garment-info"><h3>'+esc(i.name)+'</h3><span>'+esc(i.category)+(i.brand?' · '+esc(i.brand):'')+'</span></div></button><button class="fav '+(i.favorite?'is-fav':'')+'" data-action="toggle-fav" data-id="'+esc(i.id)+'" aria-label="'+(i.favorite?'Favorit entfernen':'Favorit speichern')+'">'+ico("outfits")+'</button></article>').join("")+'<button class="new-tile" data-action="add-item" data-category="'+esc(categories.includes(catFilter)?catFilter:"")+'">'+ico("plus")+'<span>Neues Teil</span></button></div>':'<div class="empty-state">'+ico("hanger")+'<h2>'+(query?'Nichts gefunden':'Deine eigene Garderobe')+'</h2><p class="muted">'+(query?'Versuche einen anderen Suchbegriff.':'Keine vorgegebenen Kleidungsstücke. Fotografiere deine eigenen Sachen und sortiere sie ein.')+'</p><button class="btn primary" data-action="add-item" data-category="'+esc(categories.includes(catFilter)?catFilter:"")+'">'+ico("camera")+' Erstes Teil hinzufügen</button></div>';
}
function renderOutfits(){
 return '<div class="page-heading"><div><h1>Meine Outfits</h1><p class="muted">'+state.outfits.length+' gespeicherte Looks</p></div><button class="btn primary" data-nav="studio">'+ico("plus")+' Neuer Look</button></div>'+(state.outfits.length?'<div class="outfit-grid">'+state.outfits.map(o=>{
   const list=Object.values(o.pieces).map(getItem).filter(Boolean);
   return '<article class="outfit-card"><button class="garment-main" data-action="open-outfit" data-id="'+esc(o.id)+'" aria-label="'+esc(o.name)+' öffnen"><div class="outfit-collage">'+Array.from({length:Math.min(4,Math.max(1,list.length))},(_,j)=>thumb(list[j])).join("")+'</div><div class="outfit-info"><h3>'+esc(o.name)+'</h3><p class="muted">'+list.length+' Teile · '+new Date(o.date).toLocaleDateString("de-DE")+'</p></div></button><div class="outfit-actions"><button class="btn small secondary" data-action="open-outfit" data-id="'+esc(o.id)+'">Öffnen</button>'+button("trash","delete-outfit","Outfit löschen",'data-id="'+esc(o.id)+'"')+'</div></article>'
 }).join("")+'</div>':'<div class="empty-state">'+ico("outfits")+'<h2>Deine Lieblingslooks</h2><p class="muted">Speichere ein Outfit im Studio, um es jederzeit wieder aufzurufen.</p><button class="btn primary" data-nav="studio">Outfit zusammenstellen</button></div>');
}
function renderProfile(){
 const p=state.profile,photo=p.photos.front;
 return '<div class="page-heading"><div><h1>Mein Profil</h1><p class="muted">Alles bleibt auf deinem Gerät.</p></div></div><section class="settings-card person-card"><div class="profile-heading">'+(photo?'<img class="profile-avatar" src="'+esc(photo)+'" alt="Profilfoto">':'<div class="profile-avatar">'+ico("profile")+'</div>')+'<div><h2>'+esc(p.name||"Dein Profil")+'</h2><p class="muted">'+(p.height?p.height+' cm':'Körpergröße optional')+(p.weight?' · '+p.weight+' kg':'')+'</p></div></div><div class="form-grid"><label class="field wide"><span>Name</span><input id="profile-name" data-profile="name" maxlength="40" value="'+esc(p.name)+'" placeholder="Dein Name"></label><label class="field"><span>Körpergröße (cm)</span><input id="profile-height" data-profile="height" type="number" inputmode="decimal" min="50" max="260" step="0.1" value="'+esc(p.height)+'" placeholder="170"></label><label class="field"><span>Gewicht (kg)</span><input id="profile-weight" data-profile="weight" type="number" inputmode="decimal" min="1" max="500" step="0.1" value="'+esc(p.weight)+'" placeholder="65"></label><label class="field wide"><span>Konfektionsgröße (optional)</span><input id="profile-size" data-profile="size" maxlength="20" value="'+esc(p.size)+'" placeholder="z. B. M / 38"></label></div><button class="btn primary" data-action="save-profile">'+ico("check")+' Profil speichern</button></section><section class="settings-card"><div class="section-head"><h2>Meine Person</h2></div><div class="person-mode"><button class="mode-card '+(p.mode==="reference"?'active':'')+'" data-action="use-reference"><img src="model-front.jpg" alt="Studio-Referenz"><span>Studio-Referenz</span></button><button class="mode-card '+(p.mode==="own"?'active':'')+'" data-action="use-own">'+(photo?'<img src="'+esc(photo)+'" alt="Mein Foto">':'<div class="mode-placeholder">'+ico("camera")+'</div>')+'<span>Eigene Fotos</span></button></div><p class="muted">Fotografiere dich in normaler, möglichst körpernaher Kleidung, ganz von Kopf bis Fuß, vor einer ruhigen Wand. Du kannst bis zu vier Ansichten hinterlegen.</p><div class="body-photo-grid">'+views.map(([key,label])=>'<div class="body-photo-card"><button class="body-photo" data-action="body-photo" data-view="'+key+'" style="'+(p.photos[key]?'background-image:url('+esc(p.photos[key])+')':'')+'">'+(!p.photos[key]?ico("camera"):'')+'</button><div class="body-photo-label"><span>'+label+'</span>'+(p.photos[key]?button("trash","delete-body-photo",label+" löschen",'data-view="'+key+'"','mini-icon'):'')+'</div></div>').join("")+'</div><p class="subtle-text">Eigene Seiten- und Rückansichten werden nur angezeigt, wenn du diese Fotos selbst hinzufügst. Die Maßangaben verformen das Foto nicht.</p></section><section class="settings-card"><h2>App-Updates</h2><p id="update-status" class="muted">Version '+APP_VERSION+(updateAvailable?' · Update verfügbar':'')+'</p><button class="btn primary" data-action="check-update">'+ico("download")+' Nach Updates suchen</button></section><section class="settings-card"><h2>Datenschutz & Sicherung</h2><p class="muted">Deine Bilder, Körperdaten und Outfits werden ausschließlich lokal auf diesem Gerät gespeichert.</p><div class="row-wrap"><button class="btn secondary" data-action="export">'+ico("download")+' Exportieren</button><button class="btn secondary" data-action="import">'+ico("upload")+' Importieren</button></div><input id="import-file" class="hidden" type="file" accept=".json,application/json"></section>';
}
function personSettings(){
 showModal('<div class="modal-inner"><div class="modal-head"><h2>Person wählen</h2>'+button("close","close-modal","Schließen")+'</div><button class="person-option" data-action="person-reference"><img src="model-front.jpg" alt=""><span><strong>Studio-Referenz</strong><small>Vier echte Fotoansichten</small></span>'+ico("right")+'</button><button class="person-option" data-action="person-own">'+(state.profile.photos.front?'<img src="'+esc(state.profile.photos.front)+'" alt="">':'<span class="mode-placeholder">'+ico("camera")+'</span>')+'<span><strong>Meine Fotos</strong><small>Eigenes Ganzkörperfoto verwenden</small></span>'+ico("right")+'</button><button class="btn secondary" data-action="go-profile">'+ico("profile")+' Profil bearbeiten</button></div>');
}
function bodyPhotoDialog(key){
 photoTarget=key;
 showModal('<div class="modal-inner"><div class="modal-head"><h2>'+esc(views.find(v=>v[0]===key)?.[1]||"Körper")+' fotografieren</h2>'+button("close","close-modal","Schließen")+'</div><p class="muted">Ganzkörperfoto in normaler Kleidung aufnehmen oder aus der Galerie auswählen. Am besten mit etwas Abstand und geradem Kamerawinkel.</p><div class="upload-buttons"><button class="btn primary" data-action="body-camera">'+ico("camera")+' Kamera</button><button class="btn secondary" data-action="body-gallery">'+ico("image")+' Galerie</button></div><input id="body-camera" class="hidden" type="file" accept="image/*" capture="user"><input id="body-gallery" class="hidden" type="file" accept="image/*"></div>');
}
function editModal(category="",id=""){
 let i=id?getItem(id):null;modalData={id:i?.id||null,name:i?.name||"",category:i?.category||(categories.includes(category)?category:"T-Shirt"),brand:i?.brand||"",size:i?.size||"",color:i?.color||"#8f968a",photo:i?.photo||"",original:i?.original||i?.photo||"",cutout:i?.cutout||"",useCutout:!!i?.useCutout,threshold:i?.threshold||42,favorite:!!i?.favorite,scanMessage:""};
 drawEditModal();
}
function drawEditModal(){
 if(!modalData)return;
 const m=modalData;
 showModal('<form class="modal-inner" id="item-form"><div class="modal-head"><h2>'+(m.id?'Kleidungsstück bearbeiten':'Kleidungsstück scannen')+'</h2>'+button("close","close-modal","Schließen")+'</div><div id="upload-preview" class="upload-preview '+(m.photo?'checkerboard':'')+'">'+(m.photo?'<img src="'+esc(m.photo)+'" alt="Kleidungsfoto">':'<div class="scan-placeholder">'+ico("scan")+'<strong>Kleidung fotografieren</strong><p class="muted">Lege das Teil flach auf einen einfarbigen, kontrastreichen Hintergrund.</p></div>')+'</div><div class="upload-buttons"><button type="button" class="btn primary" data-action="camera">'+ico("camera")+' Kamera</button><button type="button" class="btn secondary" data-action="gallery">'+ico("image")+' Galerie</button></div><input type="file" id="camera-input" class="hidden" accept="image/*" capture="environment"><input type="file" id="gallery-input" class="hidden" accept="image/*">'+(m.original?'<div class="scan-controls"><div class="section-head"><h3>Hintergrund freistellen</h3><button type="button" class="small-link" data-action="scan-again">'+ico("wand")+' Neu</button></div><div class="scan-toggle"><button type="button" class="pill '+(!m.useCutout?'active':'')+'" data-action="scan-original">Original</button><button type="button" class="pill '+(m.useCutout?'active':'')+'" data-action="scan-cutout">Freigestellt</button></div><label class="field">Stärke <input type="range" min="12" max="105" value="'+m.threshold+'" id="scan-threshold" aria-label="Freistellstärke"></label><p class="muted" id="scan-status">'+esc(m.scanMessage||"Die Kanten werden lokal erkannt. Stelle die Stärke bei Bedarf nach.")+'</p></div>':'')+'<div class="form-grid"><label class="field wide"><span>Name</span><input id="item-name" maxlength="70" value="'+esc(m.name)+'" placeholder="z. B. meine Jeans"></label><label class="field wide"><span>Kategorie</span><select id="item-category">'+groups.map(([group,cats])=>'<optgroup label="'+esc(group)+'">'+cats.map(c=>'<option '+(c===m.category?'selected':'')+'>'+esc(c)+'</option>').join("")+'</optgroup>').join("")+'</select></label><label class="field"><span>Marke (optional)</span><input id="item-brand" maxlength="60" value="'+esc(m.brand)+'" placeholder="Marke"></label><label class="field"><span>Größe</span><input id="item-size" maxlength="20" value="'+esc(m.size)+'" placeholder="M"></label></div><div class="modal-actions">'+(m.id?button("trash","delete-item","Kleidungsstück löschen",'data-id="'+esc(m.id)+'"'):'')+'<button type="submit" class="btn primary">'+ico("check")+' Speichern</button></div></form>');
}
function updateModalFields(){
 if(!modalData||!$("#item-name"))return;
 modalData.name=$("#item-name").value;modalData.category=$("#item-category").value;modalData.brand=$("#item-brand").value;modalData.size=$("#item-size").value;
}
function imageFrom(src){return new Promise((resolve,reject)=>{let img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error("Bild konnte nicht geladen werden."));img.src=src})}
async function compress(file,max=1200){
 if(!file||!file.type?.startsWith("image/"))throw Error("Bitte eine Bilddatei auswählen.");
 const url=URL.createObjectURL(file);
 try{const img=await imageFrom(url);let scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));let can=document.createElement("canvas");can.width=Math.max(1,Math.round(img.naturalWidth*scale));can.height=Math.max(1,Math.round(img.naturalHeight*scale));let ctx=can.getContext("2d");ctx.fillStyle="#f1f0eb";ctx.fillRect(0,0,can.width,can.height);ctx.drawImage(img,0,0,can.width,can.height);return can.toDataURL("image/jpeg",.88)}finally{URL.revokeObjectURL(url)}
}
const median=arr=>arr.sort((a,b)=>a-b)[Math.floor(arr.length/2)];
async function cutoutPhoto(photo,threshold=42){
 const img=await imageFrom(photo),scale=Math.min(1,820/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement("canvas");
 const w=canvas.width=Math.max(2,Math.round(img.naturalWidth*scale)),h=canvas.height=Math.max(2,Math.round(img.naturalHeight*scale));
 const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,w,h);
 const image=ctx.getImageData(0,0,w,h),a=image.data;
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
 return {photo:output.toDataURL("image/png"),message:"Hintergrund automatisch freigestellt. Prüfe die Kanten und korrigiere bei Bedarf die Stärke."};
}
async function scanCurrent(auto=true){
 if(!modalData?.original)return;
 updateModalFields();const target=modalData,token=++scanToken;
 const status=$("#scan-status");if(status)status.textContent="Konturen werden erkannt …";
 try{
  const result=await cutoutPhoto(target.original,target.threshold);
  if(token!==scanToken||target!==modalData)return;
  target.cutout=result.photo;target.useCutout=!!result.photo;target.photo=result.photo||target.original;target.scanMessage=result.message;
  drawEditModal();if(auto)toast(result.photo?"Vorschlag für Freistellung erstellt":"Original gespeichert – Freistellung anpassen");
 }catch(e){if(token!==scanToken||modalData!==target)return;target.useCutout=false;target.photo=target.original;target.scanMessage="Freistellen nicht möglich. Das Original bleibt erhalten.";drawEditModal()}
}
function saveItem(){
 updateModalFields();let m=modalData;if(!m?.photo){toast("Bitte zuerst ein Kleidungsfoto hinzufügen.");return}
 let i={...m,id:m.id||uid(),name:m.name.trim()||[m.brand.trim(),m.category].filter(Boolean).join(" "),brand:m.brand.trim(),size:m.size.trim()};delete i.scanMessage;
 let idx=state.items.findIndex(x=>x.id===i.id);
 if(idx>=0){let prior=state.items[idx];state.items[idx]=i;if(prior.category!==i.category){if(state.selected[prior.category]===i.id)delete state.selected[prior.category];for(let o of state.outfits)if(o.pieces[prior.category]===i.id){delete o.pieces[prior.category];o.pieces[i.category]=i.id;o.activeCats=unique([...o.activeCats,i.category]).slice(0,10)}}}
 else state.items.unshift(i);
 if(!state.activeCats.includes(i.category)&&state.activeCats.length<10)state.activeCats.push(i.category);
 closeModal();persist();render();toast("Kleidungsstück gespeichert");
}
function deleteItem(id){
 const i=getItem(id);if(!i||!confirm("„"+i.name+"“ aus dem Schrank löschen?"))return;
 state.items=state.items.filter(x=>x.id!==id);delete state.positions[id];if(state.selected[i.category]===id)delete state.selected[i.category];
 for(let o of state.outfits){for(let cat of Object.keys(o.pieces))if(o.pieces[cat]===id)delete o.pieces[cat];delete o.positions[id]}
 state.outfits=state.outfits.filter(o=>Object.keys(o.pieces).length);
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
 const frame=$("#model-frame");if(!frame)return;let swipe=null;
 frame.addEventListener("pointerdown",e=>{if(e.target.closest(".garment-layer.editing"))return;swipe={x:e.clientX,y:e.clientY,id:e.pointerId};try{frame.setPointerCapture(e.pointerId)}catch{}});
 frame.addEventListener("pointerup",e=>{if(!swipe||swipe.id!==e.pointerId)return;let dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;swipe=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3){suppressClickUntil=Date.now()+250;rotate(dx<0?1:-1)}});
 frame.addEventListener("pointercancel",()=>swipe=null);
 for(const layer of $$(".garment-layer.editing")){
   let drag=null;
   layer.addEventListener("pointerdown",e=>{e.stopPropagation();const item=getItem(layer.dataset.layerId);if(!item)return;drag={x:e.clientX,y:e.clientY,p:{...pos(item)},bounds:frame.getBoundingClientRect(),id:e.pointerId};try{layer.setPointerCapture(e.pointerId)}catch{}});
   layer.addEventListener("pointermove",e=>{
     if(!drag||drag.id!==e.pointerId)return;const item=getItem(layer.dataset.layerId);if(!item)return;
     const p={...drag.p,x:clamp(drag.p.x+(e.clientX-drag.x)*100/drag.bounds.width,0,100),y:clamp(drag.p.y+(e.clientY-drag.y)*100/drag.bounds.height,0,100)};
     state.positions[item.id]=p;layer.style.setProperty("--x",p.x+"%");layer.style.setProperty("--y",p.y+"%");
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
document.addEventListener("click",e=>{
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
 case "rotate":rotate(Number(d.dir));break;
 case "cycle":cycle(d.category,Number(d.dir));break;
 case "apply-piece":applyPiece(d.id);break;
 case "remove-piece":removePiece(d.category);break;
 case "shuffle":shuffle();break;
 case "clear-look":state.selected={};fitId=null;persist();render();toast("Look zurückgesetzt");break;
 case "fit-item":fitId=d.id;angle=0;render();break;
 case "fit-done":fitId=null;persist();render();break;
 case "fit-reset":{let i=getItem(fitId);if(i){state.positions[i.id]=defaultPos(i);persist();render()}break}
 case "person-settings":personSettings();break;
 case "person-reference":state.profile.mode="reference";angle=0;closeModal();persist();render();break;
 case "person-own":if(state.profile.photos.front){state.profile.mode="own";angle=0;closeModal();persist();render()}else{closeModal();changeView("profile");bodyPhotoDialog("front")}break;
 case "go-profile":closeModal();changeView("profile");break;
 case "use-reference":state.profile.mode="reference";angle=0;persist();render();toast("Studio-Referenz ausgewählt");break;
 case "use-own":if(state.profile.photos.front){state.profile.mode="own";angle=0;persist();render();toast("Eigene Fotos ausgewählt")}else bodyPhotoDialog("front");break;
 case "body-photo":bodyPhotoDialog(d.view);break;
 case "body-camera":$("#body-camera")?.click();break;
 case "body-gallery":$("#body-gallery")?.click();break;
 case "delete-body-photo":if(confirm("Diese Körperansicht löschen?")){delete state.profile.photos[d.view];if(d.view==="front")state.profile.mode="reference";angle=0;persist();render();toast("Foto entfernt")}break;
 case "add-item":editModal(d.category||"");break;
 case "edit-item":editModal("",d.id);break;
 case "close-modal":closeModal();break;
 case "camera":$("#camera-input")?.click();break;
 case "gallery":$("#gallery-input")?.click();break;
 case "scan-again":scanCurrent(false);break;
 case "scan-original":if(modalData){scanToken++;updateModalFields();modalData.useCutout=false;modalData.photo=modalData.original;drawEditModal()}break;
 case "scan-cutout":if(modalData){updateModalFields();if(modalData.cutout){modalData.useCutout=true;modalData.photo=modalData.cutout;drawEditModal()}else scanCurrent(false)}break;
 case "delete-item":deleteItem(d.id);break;
 case "toggle-fav":{let i=getItem(d.id);if(i){i.favorite=!i.favorite;persist();$("#wardrobe-results").innerHTML=renderWardrobeResults()}break}
 case "save-outfit":saveOutfit();break;
 case "open-outfit":{let o=state.outfits.find(x=>x.id===d.id);if(o){state.activeCats=[...o.activeCats];state.selected={...o.pieces};state.positions={...state.positions,...o.positions};wheelCandidate={...o.pieces};wheelPage=0;angle=0;fitId=null;persist();changeView("studio");toast("Look geöffnet")}break}
 case "delete-outfit":if(confirm("Diesen Look löschen?")){state.outfits=state.outfits.filter(o=>o.id!==d.id);persist();render();toast("Look gelöscht")}break;
 case "save-profile":clearTimeout(profileTimer);persist();render();toast("Profil gespeichert");break;
 case "check-update":checkUpdate(true);break;
 case "export":exportData();break;
 case "import":$("#import-file")?.click();break;
 }
});
document.addEventListener("input",e=>{
 let t=e.target;
 if(t.id==="search"){query=t.value;$("#wardrobe-results").innerHTML=renderWardrobeResults();return}
 if(t.dataset.profile){state.profile[t.dataset.profile]=t.value;clearTimeout(profileTimer);profileTimer=setTimeout(persist,250);return}
 if(t.dataset.fitSize&&fitId){let i=getItem(fitId);if(i){let p={...pos(i),[t.dataset.fitSize]:Number(t.value)};state.positions[i.id]=p;const layer=$('[data-layer-id="'+i.id+'"]');if(layer)layer.style.setProperty("--"+t.dataset.fitSize,p[t.dataset.fitSize]+"%")}return}
 if(t.id==="scan-threshold"&&modalData)modalData.threshold=Number(t.value);
});
document.addEventListener("change",async e=>{
 const t=e.target;
 if(t.classList.contains("cat-pick")){let a=$$(".cat-pick:checked");if(a.length>10){t.checked=false;a=$$(".cat-pick:checked");toast("Maximal zehn Kategorien.")}$("#cat-count").textContent=a.length+" / 10 ausgewählt";return}
 if(t.dataset.profile){clearTimeout(profileTimer);state.profile[t.dataset.profile]=t.value;persist();return}
 if(t.dataset.fitSize){persist();return}
 if(t.id==="scan-threshold"&&modalData){modalData.threshold=Number(t.value);scanCurrent(false);return}
 if(t.id==="camera-input"||t.id==="gallery-input"){
   if(!t.files?.[0]||!modalData)return;
   try{updateModalFields();const target=modalData,original=await compress(t.files[0],1100);if(target!==modalData)return;target.original=original;target.photo=original;target.cutout="";target.useCutout=false;target.scanMessage="Konturen werden erkannt …";drawEditModal();await scanCurrent(true)}catch(err){toast(err.message||"Foto konnte nicht geladen werden.")}return;
 }
 if(t.id==="body-camera"||t.id==="body-gallery"){
  if(!t.files?.[0])return;try{const key=photoTarget,photo=await compress(t.files[0],1500);state.profile.photos[key]=photo;if(key==="front")state.profile.mode="own";angle=0;closeModal();persist();render();toast("Körperfoto gespeichert")}catch(err){toast(err.message||"Foto konnte nicht geladen werden.")}return
 }
 if(t.id==="import-file"){
  if(!t.files?.[0])return;try{const next=sanitize(JSON.parse(await t.files[0].text()));if(confirm("Sicherung importieren? Die derzeitigen Daten werden ersetzt.")){state=next;angle=0;wheelPage=0;wheelCandidate={};fitId=null;persist();render();toast("Sicherung importiert")}}catch(err){toast(err.message||"Sicherung ist ungültig.")}return
 }
});
document.addEventListener("submit",e=>{
 if(e.target.id==="item-form"){e.preventDefault();saveItem()}
 if(e.target.id==="outfit-form"){e.preventDefault();let name=$("#outfit-name").value.trim();if(!name)return;let placements={};for(const i of pieces())placements[i.id]={...pos(i)};
 state.outfits.unshift({id:uid(),name,date:new Date().toISOString(),pieces:{...state.selected},activeCats:[...state.activeCats],positions:placements});closeModal();persist();render();toast("Look gespeichert")}
});
$("#quick-add").addEventListener("click",()=>editModal());
$("#profile-shortcut").addEventListener("click",()=>changeView("profile"));
$("#modal").addEventListener("click",e=>{if(e.target===$("#modal"))closeModal()});
$("#modal").addEventListener("cancel",()=>{modalData=null;scanToken++});
window.addEventListener("hashchange",()=>{const v=location.hash.slice(1);if(v!==view)changeView(v)});
window.addEventListener("pagehide",()=>{clearTimeout(profileTimer);persist()});
(async()=>{
 for(const el of $$("[data-icon]"))el.innerHTML=ico(el.dataset.icon);
 $("#content").innerHTML='<div class="loading-state">Kleiderschrank wird geöffnet …</div>';
 try{db=await openDB();const saved=await readDB();if(saved)state=sanitize(saved);await persist()}
 catch(e){db=null;try{let saved=localStorage.getItem("closette-local-v1");if(saved)state=sanitize(JSON.parse(saved))}catch{}console.warn("Local database unavailable",e)}
 view=navs.some(n=>n[0]===location.hash.slice(1))?location.hash.slice(1):"studio";render(0);initUpdates();
})();
