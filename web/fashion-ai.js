/* Closette fashion-only transfer-learning head and local exemplar learner.
   All image processing and correction memory is on-device. No external API. */
(()=>{
"use strict";
const DIM=1280,MAX=240;
let enginePromise=null,headPromise=null;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
function norm(x){let s=0;for(let v of x)s+=v*v;const f=1/Math.sqrt(s||1);return Float32Array.from(x,v=>v*f)}
function encode(x){const max=Math.max(...x,1e-8),b=Uint8Array.from(x,v=>clamp(Math.round(v/max*255),0,255));return btoa(String.fromCharCode(...b))}
function decode(s){if(typeof s!=="string"||s.length!==1708)return null;try{const a=Uint8Array.from(atob(s),x=>x.charCodeAt(0));return a.length===DIM?norm(a):null}catch{return null}}
function cosine(a,b){let sum=0;for(let i=0;i<DIM;i++)sum+=a[i]*b[i];return sum}
async function head(){if(!headPromise)headPromise=fetch("./fashion-head.json").then(r=>{if(!r.ok)throw Error("Closette-Modell fehlt");return r.json()}).then(m=>{
 if(m.dim!==DIM||m.version!==1||!Array.isArray(m.classes)||m.bias.length!==m.classes.length)throw Error("Ungültiges Closette-Modell");
 const bytes=Uint8Array.from(atob(m.weights),s=>s.charCodeAt(0));if(bytes.length!==m.classes.length*DIM*4)throw Error("Modellgewichte unvollständig");
 const view=new DataView(bytes.buffer),weights=Float32Array.from({length:bytes.length/4},(_,i)=>view.getFloat32(i*4,true));
 return {...m,weights};
 }).catch(e=>{headPromise=null;throw e});return headPromise}
async function feature(photo){
 if(!enginePromise)enginePromise=ClosetteLocalAI.make("ImageEmbedder","ai-embed.png",{l2Normalize:false,quantize:false}).catch(e=>{enginePromise=null;throw e});
 const engine=await enginePromise,img=new Image();img.src=photo;await img.decode();
 const canvas=document.createElement("canvas");canvas.width=canvas.height=224;const ctx=canvas.getContext("2d");ctx.fillStyle="#e9e9e9";ctx.fillRect(0,0,224,224);
 const f=Math.min(206/img.naturalWidth,206/img.naturalHeight),w=img.naturalWidth*f,h=img.naturalHeight*f;ctx.drawImage(img,(224-w)/2,(224-h)/2,w,h);
 const v=engine.embed(canvas).embeddings[0]?.floatEmbedding;if(!v||v.length!==DIM)throw Error("Kleidungsmerkmale fehlen");return norm(v);
}
function basePredict(m,v){
 const scores=m.classes.map((c,i)=>{let z=m.bias[i];for(let j=0;j<DIM;j++)z+=m.weights[i*DIM+j]*v[j];return {category:c,type:c,z}});
 const max=Math.max(...scores.map(s=>s.z)),total=scores.reduce((a,s)=>a+Math.exp(s.z-max),0);
 return scores.map(s=>({category:s.category,type:s.type==="Jacke & Mantel"?"Jacke":s.type,score:Math.exp(s.z-max)/total})).sort((a,b)=>b.score-a.score)
}
function personalize(v,choices,memory,exclude=""){
 // An explicit correction is a new labeled example. Cosine-nearest neighbors
 // adapt predictions only for genuinely similar clothes. One distant example
 // cannot override the clothing model or cause recursive self-labeling.
 const close=[];
 for(const a of memory||[]){if(a.id===exclude)continue;const b=decode(a.vector);if(!b)continue;const similarity=cosine(v,b);if(similarity>=.76)close.push({...a,similarity})}
 close.sort((a,b)=>b.similarity-a.similarity);if(!close.length)return choices;
 const vote=new Map();
 for(const a of close.slice(0,6)){const w=(Math.max(0,a.similarity-.76)/.24)**3;const old=vote.get(a.category)||{w:0,n:0,best:a};old.w+=w;old.n++;vote.set(a.category,old)}
 const sorted=[...vote.entries()].sort((a,b)=>b[1].w-a[1].w),[category,best]=sorted[0];
 const next=sorted[1]?.[1].w||0,sim=best.best.similarity;
 // One almost-identical example is valuable; for lower similarities require agreement.
 if(sim<.94&&(best.n<2||best.w<next*1.7||sim<.84))return choices;
 const boost=sim>=.94?clamp(.65+(sim-.94)*4,.65,.90):clamp(.10+(sim-.84)*3,.10,.55);
 const map=new Map(choices.map(c=>[c.category,{...c,score:c.score*(1-boost)}]));
 const item=map.get(category)||{category,type:best.best.type||category,score:0};item.score+=boost;item.type=best.best.type||item.type;item.learned=true;item.form=best.best.form;map.set(category,item);
 return [...map.values()].sort((a,b)=>b.score-a.score)
}
async function predict(photo,memory=[],exclude=""){
 const [m,v]=await Promise.all([head(),feature(photo)]),raw=basePredict(m,v),all=personalize(v,raw,memory,exclude);
 return {choices:all.filter(s=>s.score>=.045).slice(0,4),vector:encode(v),specialized:true,training:m.training};
}
function validEntry(a,cats){
 return a&&typeof a.id==="string"&&cats.includes(a.category)&&decode(a.vector)?{id:a.id.slice(0,80),category:a.category,type:String(a.type||a.category).slice(0,70),form:["auto","tank","tee","long","jacket"].includes(a.form)?a.form:"auto",vector:a.vector}:null
}
function remember(entries,entry,cats){const e=validEntry(entry,cats);if(!e)return entries||[];return [...(entries||[]).filter(a=>a.id!==e.id),e].slice(-MAX)}
globalThis.ClosetteFashionAI={predict,feature,encode,decode,remember,validEntry,basePredict,personalize,MAX};
})();
