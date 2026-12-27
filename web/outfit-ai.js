/* Local guided outfit analysis. Candidate garment regions derive from AI
   pose points and each selected region goes through the instance segmenter.
   Candidates are drafts: nothing enters the wardrobe without confirmation. */
(()=>{
"use strict";
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),mid=(a,b)=>mix(a,b,.5);
function candidates(pose){
 if(!pose?.points)return [];
 const p=pose.points,ok=(...ids)=>ids.every(i=>p[i]?.[2]>.35),P=i=>p[i].slice(0,2);
 if(!ok(11,12,23,24))return [];
 const s=mid(P(11),P(12)),h=mid(P(23),P(24)),dy=Math.abs(h[1]-s[1]),sw=Math.abs(P(11)[0]-P(12)[0]),hw=Math.abs(P(23)[0]-P(24)[0]),width=Math.max(sw,hw,dy*.44),out=[];
 const point=(v)=>v.map(x=>clamp(x,.001,.999));
 function entry(id,category,seed,box){out.push({id,category,seed:point(seed),bounds:[point(box[0]),point(box[1])]})}
 if(dy<.055)return [];
 const arms=[11,12,13,14,15,16].filter(i=>ok(i)).map(P),xl=Math.min(...arms.map(v=>v[0]),s[0]-width*.8),xr=Math.max(...arms.map(v=>v[0]),s[0]+width*.8);
 // Taps are in visible torso and upper thigh rather than the join at the waist.
 entry("top","T-Shirt",mix(s,h,.43),[[xl-width*.14,s[1]-dy*.22],[xr+width*.14,h[1]+dy*.19]]);
 if(ok(25,26)){
  const a=P(23),b=P(24),ka=P(25),kb=P(26),seed=mix(a,ka,.35),feet=[27,28].filter(i=>ok(i)).map(P),end=feet.length?Math.max(...feet.map(v=>v[1])):Math.max(ka[1],kb[1])+dy*.6;
  entry("bottom","Lange Hose",seed,[[Math.min(a[0],b[0],ka[0],kb[0],...feet.map(x=>x[0]))-width*.36,h[1]-dy*.10],[Math.max(a[0],b[0],ka[0],kb[0],...feet.map(x=>x[0]))+width*.36,end+dy*.035]]);
 }
 if(ok(27,29,31)){const an=P(27),heel=P(29),toe=P(31),seed=mid(heel,toe);entry("shoe","Schuhe",seed,[[Math.min(an[0],heel[0],toe[0])-width*.24,Math.min(an[1],heel[1],toe[1])-dy*.06],[Math.max(an[0],heel[0],toe[0])+width*.24,Math.max(an[1],heel[1],toe[1])+dy*.13]])}
 if(ok(0,7,8)){const head=mid(P(7),P(8)),seed=[head[0],head[1]-dy*.24];entry("hat","Mütze & Hut",seed,[[head[0]-width*.50,head[1]-dy*.47],[head[0]+width*.50,head[1]+dy*.03]])}
 return out
}
async function inspect(photo,learning=[]){
 if(globalThis.ClosetteSemanticScan?.available()){try{const map=await ClosetteSemanticScan.request(photo);return {pose:null,regions:ClosetteSemanticScan.regions(map),semanticMap:map}}catch(e){console.warn("Closette outfit parser",e)}}
 const pose=await ClosetteGarmentFit.bodyLandmarks(photo),regions=candidates(pose);
 return {pose,regions};
}
async function extract(photo,region,pose,learning=[],semanticMap=null){
 const selection={tool:"auto",seed:region.seed,bounds:region.bounds},result=await ClosetteWornScan.extract(photo,selection,region.category,{flat:false,landmarks:pose,semanticMap,semanticLabel:region.label,strictCategory:!!semanticMap});
 let choice=null;
 try{
  const predicted=await ClosetteFashionAI.predict(result.photo,learning,"");
  const groups=region.id==="top"?["Oberteile","Jacken","Sport & Spezial"]:["bottom","skirt"].includes(region.id)?["Unterteile"]:region.id==="dress"?["Kleider & Einteiler"]:region.id==="shoe"?["Schuhe"]:["Accessoires"];
  choice=predicted.choices.find(c=>c.score>=.42&&groups.includes(ClosetteCatalog.groupFor(c.category))&&(!region.label||ClosetteSemanticScan.categoryLabels(c.category).includes(region.label)))||null
 }catch{}
 return {...result,category:choice?.category||region.category,type:choice?.type||"",score:choice?.score||0,regionId:region.id}
}
globalThis.ClosetteOutfitAI={candidates,inspect,extract};
})();
