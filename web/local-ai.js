/* Closette — verified lossless local AI assets. The PNGs are data textures
   (RGB bytes, not pictures of users). This keeps the original Android updater
   compatible while fitting the two models under its 24 MiB size cap. */
(()=>{
"use strict";
const digests={
 "avatar-mesh.png":"a66c252e510a0216b83201c4bc9fc0474ffacafba823d4e825da6ef192166d25",
 "ai-embed.png":"75227d4bf7f81e051002c0775e5ed2b549c4f6d78faeaa48649fce9481e4e844",
 "ai-runtime.png":"f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7",
 "ai-clothes.png":"770a83d00ec4e79618bc41da5445478e6a10f798e03562d8d0a4971e65ac59f0",
 "ai-touch.png":"16d2ec79c37585cccfbd4d0f792b5327c78c95975196c7c41c86d817ce2b5110",
 "ai-pose.png":"59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"};
let wasmPromise=null,queue=Promise.resolve();
// These files are binary containers, not photographs. Decode their raw
// RGB bytes directly to avoid WebView canvas color conversion and bitmap
// decoder incompatibilities. Support only the known 8-bit RGB PNG format.
async function rgbBytes(blob){
 const buf=new Uint8Array(await blob.arrayBuffer()),v=new DataView(buf.buffer);
 if(buf.length<33||v.getUint32(0)!==0x89504e47||v.getUint32(4)!==0x0d0a1a0a||v.getUint32(8)!==13||v.getUint32(12)!==0x49484452)throw Error("KI-Datenformat ungültig.");
 const w=v.getUint32(16),h=v.getUint32(20),stride=w*3;
 if(w<1||h<1||w*h>8000000||buf[24]!==8||buf[25]!==2||buf[26]||buf[27]||buf[28])throw Error("KI-Datenformat nicht unterstützt.");
 const chunks=[];for(let i=8;i+12<=buf.length;){const n=v.getUint32(i),type=v.getUint32(i+4);if(n>buf.length-i-12)throw Error("KI-Daten unvollständig.");if(type===0x49444154)chunks.push(buf.subarray(i+8,i+8+n));i+=12+n;if(type===0x49454e44)break;}
 if(!chunks.length)throw Error("KI-Daten fehlen.");
 const rows=new Uint8Array(await new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
 if(rows.length!==(stride+1)*h)throw Error("KI-Datenlänge ungültig.");
 const packed=new Uint8Array(stride*h);
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c};
 for(let y=0;y<h;y++){const f=rows[y*(stride+1)],start=y*stride,src=y*(stride+1)+1;if(f>4)throw Error("KI-Datenfilter ungültig.");
  for(let x=0;x<stride;x++){const a=x>=3?packed[start+x-3]:0,b=y?packed[start+x-stride]:0,c=y&&x>=3?packed[start+x-stride-3]:0;packed[start+x]=rows[src+x]+(f===0?0:f===1?a:f===2?b:f===3?(a+b)>>1:paeth(a,b,c))}}
 return packed;
}
async function unpack(name){
 const response=await fetch("./"+name);if(!response.ok)throw Error("KI-Modell fehlt.");
 const blob=await response.blob();let packed;
 try{packed=await rgbBytes(blob)}catch(rawError){
  // Compatibility for browsers without the raw PNG decoder APIs.
  const bitmap=await createImageBitmap(blob,{colorSpaceConversion:"none",premultiplyAlpha:"none"});
  const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();
  const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;packed=new Uint8Array(canvas.width*canvas.height*3);
  for(let i=0,j=0;i<rgba.length;i+=4,j+=3){packed[j]=rgba[i];packed[j+1]=rgba[i+1];packed[j+2]=rgba[i+2]}canvas.width=canvas.height=1;
 }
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

