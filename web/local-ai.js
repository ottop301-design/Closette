/* Closette — verified lossless local AI assets. The PNGs are data textures
   (RGB bytes, not pictures of users). This keeps the original Android updater
   compatible while fitting the two models under its 24 MiB size cap. */
(()=>{
"use strict";
const digests={
 "avatar-mesh.png":"421fbf6966e5eff612a7042cb4f004655923a6a39c47154cb15d91f7b63b3378",
 "ai-embed.png":"75227d4bf7f81e051002c0775e5ed2b549c4f6d78faeaa48649fce9481e4e844",
 "ai-runtime.png":"f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7",
 "ai-clothes.png":"770a83d00ec4e79618bc41da5445478e6a10f798e03562d8d0a4971e65ac59f0",
 "ai-touch.png":"16d2ec79c37585cccfbd4d0f792b5327c78c95975196c7c41c86d817ce2b5110",
 "ai-pose.png":"59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"};
let wasmPromise=null,queue=Promise.resolve();
async function unpack(name){
 const response=await fetch("./"+name);if(!response.ok)throw Error("KI-Modell fehlt.");
 const blob=await response.blob(),bitmap=await createImageBitmap(blob,{colorSpaceConversion:"none",premultiplyAlpha:"none"});
 const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;
 const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();
 const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data,packed=new Uint8Array(canvas.width*canvas.height*3);
 for(let i=0,j=0;i<rgba.length;i+=4,j+=3){packed[j]=rgba[i];packed[j+1]=rgba[i+1];packed[j+2]=rgba[i+2]}
 canvas.width=canvas.height=1;
 if(String.fromCharCode(...packed.subarray(0,4))!=="CLAI")throw Error("KI-Daten sind beschädigt.");
 const len=new DataView(packed.buffer).getUint32(4,false);if(len<1024||len>packed.length-8)throw Error("Ungültige KI-Datenlänge.");
 const bytes=new Uint8Array(await new Response(new Blob([packed.subarray(8,8+len)]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
 if(hash!==digests[name])throw Error("KI-Prüfsumme ungültig.");return bytes;
}
function make(kind,file,opts={}){
 const run=async()=>{
  if(!wasmPromise)wasmPromise=unpack("ai-runtime.png").catch(e=>{wasmPromise=null;throw e});
  const [vision,wasm,model]=await Promise.all([import("./vision-bundle.js"),wasmPromise,unpack(file)]);
  const url=URL.createObjectURL(new Blob([wasm],{type:"application/wasm"}));
  try{return await vision[kind].createFromOptions({wasmLoaderPath:new URL("vision-wasm.js",location.href).href,wasmBinaryPath:url},{baseOptions:{modelAssetBuffer:model,delegate:"CPU"},runningMode:"IMAGE",...opts})}
  finally{URL.revokeObjectURL(url)}
 };
 const result=queue.catch(()=>{}).then(run);queue=result.catch(()=>{});return result;
}
globalThis.ClosetteLocalAI={make,unpack};
})();
