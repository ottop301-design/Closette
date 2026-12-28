const fs=require('fs'),path=require('path'),vm=require('vm'),{Image,createCanvas}=require('@napi-rs/canvas');
const root=process.cwd(),lab=path.join(root,'closette-lab'),q=path.join(root,'closette-neural-lab/qa-v3/web');
const repo=process.env.CLOSETTE_REPO||path.join(root,'fashn-progress');
const labels=fs.readFileSync(path.join(root,'closette-neural-lab/qa-v2/labels.bin'));
const pose=JSON.parse(fs.readFileSync(path.join(root,'closette-neural-lab/synthetic-front-mediapipe.json'),'utf8')).map(x=>[...x,0]);
const data=f=>'data:image/'+(f.endsWith('.jpg')?'jpeg':'png')+';base64,'+fs.readFileSync(f).toString('base64');
const src=data(path.join(lab,'fixture197-front.jpg'));
function maps(w,h){
 const l=new Uint8Array(w*h),mask=new Uint8Array(w*h),skin=new Float32Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const p=y*w+x,k=(Math.min(1023,Math.floor((y+.5)*1024/h))*766+Math.min(765,Math.floor((x+.5)*766/w)))*4;
  l[p]=labels.readInt32BE(k);mask[p]=l[p]>0?1:0;skin[p]=[1,12,13,14,16].includes(l[p])?1:0;
 }
 return {labels:l,mask,skin}
}
const context=vm.createContext({console,Uint8Array,Uint8ClampedArray,Uint32Array,Float32Array,Float64Array,Math,Promise,Map,WeakMap,Image,document:{createElement:()=>createCanvas(2,2)},
 ClosetteGarmentAI:{personMask:async c=>maps(c.width,c.height)},
 ClosetteGarmentFit:{bodyCandidates:async()=>[pose],expectedKind:i=>i.id==='tee'?'tee':'pants'},
 ClosetteSemanticScan:{available:()=>true,request:async()=>true,scaled:(_,w,h)=>maps(w,h).labels},
});
vm.runInContext(fs.readFileSync(path.join(repo,'web/fashn-studio.js'),'utf8'),context);
vm.runInContext(fs.readFileSync(path.join(repo,'web/photo-tryon.js'),'utf8'),context);
(async()=>{
 const items=['pants','tee'].map(id=>{const p=data(path.join(lab,'fixture197-'+id+'.png'));return {id,name:id,category:id==='pants'?'Jogginghose':'T-Shirt',captureMode:'flat',photo:p,cutout:p,useCutout:true,color:id==='pants'?'#777777':'#192030'}});
 const started=Date.now();const job=await context.ClosettePhotoFit.fashnInput(src,'front',items,()=>true,true);
 fs.mkdirSync(q,{recursive:true});
 for(const p of job.parts){const n=p.kind===2?'pants':'tee';for(const field of ['photo','prior'])fs.writeFileSync(path.join(q,n+'-'+field+'.png'),Buffer.from(p[field].split(',')[1],'base64'))}
 fs.writeFileSync(path.join(q,'pose.txt'),job.pose.map(p=>p.join(' ')).join('\n'));
 console.log('actual web job',job.parts.map(p=>({kind:p.kind,photoBytes:p.photo.length,priorBytes:p.prior.length})),Date.now()-started);
})().catch(err=>{console.error(err);process.exit(1)});
