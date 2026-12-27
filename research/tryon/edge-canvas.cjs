// Fixed-registration visual QA, not an Android or tracking benchmark.
// Only for the existing generated fixture197 test person/garments.
// Uses an earlier rendered top alpha + fixed pose and a color-derived
// silhouette to keep the exact same synthetic registration across versions.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const {Image,createCanvas}=require('@napi-rs/canvas');
const lab=path.resolve(process.argv[2]||'.'),old=path.resolve(process.argv[3]||path.join(lab,'photo-tryon-208.js')),out=path.resolve(process.argv[4]||path.join(lab,'edge-209'));
const scripts=[['previous',old],['new',path.resolve(__dirname,'../../web/photo-tryon.js')]];
const data=f=>'data:image/'+(f.endsWith('.jpg')?'jpeg':'png')+';base64,'+fs.readFileSync(f).toString('base64');
const photo=data(path.join(lab,'fixture197-front.jpg'));
const items=['pants','tee'].map(id=>{const p=data(path.join(lab,'fixture197-'+id+'.png'));return {id,name:id,category:id==='pants'?'Jogginghose':'T-Shirt',captureMode:'flat',photo:p,cutout:p,useCutout:true,color:'#555555'}});
async function read(src,w,h){const i=new Image();i.src=src;await i.decode();const c=createCanvas(w,h),g=c.getContext('2d');g.drawImage(i,0,0,w,h);return g.getImageData(0,0,w,h).data}
async function fixture(w,h){
 const frame=await read(photo,w,h),top=await read(data(path.join(lab,'seed206/tops-alpha.png')),w,h),mask=new Uint8Array(w*h),labels=new Uint8Array(w*h),skin=new Float32Array(w*h);
 for(let y=0;y<h;y++){
  const Y=y*1024/h;let bg=[0,0,0],n=0;
  for(let x=10;x<w-10;x+=12){if(x>w*.18&&x<w*.82)continue;const j=(y*w+x)*4;for(let ch=0;ch<3;ch++)bg[ch]+=frame[j+ch];n++}
  bg=bg.map(v=>v/n);
  for(let x=0;x<w;x++){
   const X=x*766/w,k=y*w+x,j=k*4,r=frame[j],g=frame[j+1],b=frame[j+2];
   if(Y<14||Y>990||X<210||X>553)continue;
   const distance=Math.hypot(r-bg[0],g-bg[1],b-bg[2]),grayBlue=b>=r-4;
   if(top[j+3]>120){labels[k]=3;mask[k]=1;continue}
   if(Y>910){if(!(X>260&&X<350||X>420&&X<500)||r-b>13||g-b>10||r+g+b<420)continue;}else if(distance<18)continue;
   if(Y<165)labels[k]=r+g+b<240?2:1;
   else if(Y>=475&&Y<685&&X>275&&X<490&&grayBlue)labels[k]=6;
   else if(Y>900)labels[k]=15;
   else if(Y>675)labels[k]=14;
   else if(Y>494&&Y<590)labels[k]=13;
   else if(X<298||X>461)labels[k]=12;
   else labels[k]=16;
   // Ignore floor/background spill outside approximate original feet.
   if(Y>900&&!(X>260&&X<350||X>420&&X<500)){labels[k]=0;continue}
   mask[k]=1;skin[k]=[1,12,13,14,16].includes(labels[k])?1:0;
  }
 }
 // Fill small disconnected background holes within the fixed synthetic
 // figure, not across the actual gap between its limbs.
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const k=y*w+x;if(!mask[k]&&mask[k-1]&&mask[k+1]&&mask[k-w]&&mask[k+w]){mask[k]=1;labels[k]=labels[k-1]}}
 return {mask,labels,skin}
}
const coords={0:[382,90],7:[343,104],8:[425,104],11:[280,226],12:[480,226],13:[249,398],14:[509,398],15:[239,507],16:[525,507],19:[240,550],20:[524,550],23:[323,494],24:[444,494],25:[318,693],26:[445,693],27:[306,909],28:[448,909],29:[304,945],30:[450,945],31:[289,963],32:[466,963]};
const pose=Array.from({length:33},(_,i)=>coords[i]?[coords[i][0]/766,coords[i][1]/1024,.99,0]:[.5,.1,0,0]);
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const sourceFixture=await fixture(Math.round(766*780/1024),780),results=[];
 for(const [name,file] of scripts){
  const c=vm.createContext({console,Uint8Array,Uint8ClampedArray,Uint32Array,Float32Array,Float64Array,Math,Promise,Map,WeakMap,Image,document:{createElement:()=>createCanvas(2,2)},
   ClosetteGarmentAI:{personMask:async()=>sourceFixture},
   ClosetteGarmentFit:{bodyCandidates:async()=>[pose],expectedKind:i=>i.id==='tee'?'tee':'pants'},
   ClosetteSemanticScan:{available:()=>true,request:async()=>sourceFixture.labels,scaled:m=>m}
  });
  vm.runInContext(fs.readFileSync(file,'utf8'),c);const fitAPI=c.ClosettePhotoFit;
  fitAPI.setFinish('natural');const start=performance.now(),fit=await fitAPI.render(photo,'front',items),mid=performance.now(),stage=await fitAPI.studio(photo,'front',fit);
  if(name==="new"){
   const blank=createCanvas(2,2),base=await fitAPI.studio(photo,"front",{canvas:blank,boxes:{}}),native=await fitAPI.studioNeural(photo,"front",photo);
   assert.equal(base.canvas.width,stage.canvas.width);assert.equal(native.canvas.height,stage.canvas.height);
   assert.equal(base.scaleX,stage.scaleX);assert.equal(native.scaleY,stage.scaleY);
  }
  const bytes=fit.canvas.getContext('2d').getImageData(0,0,fit.canvas.width,fit.canvas.height).data;
  assert.equal(!!fit.untracked,false);assert.equal(Object.keys(fit.boxes).length,2);assert.equal(stage.studio,true);
  fs.writeFileSync(path.join(out,name+'.png'),stage.canvas.toBuffer('image/png'));
  fs.writeFileSync(path.join(out,name+'-layer.png'),fit.canvas.toBuffer('image/png'));
  const r={name,ms:Math.round(mid-start),boxes:fit.boxes,width:stage.canvas.width,height:stage.canvas.height,alpha:Uint8Array.from({length:bytes.length/4},(_,k)=>bytes[k*4+3])};results.push(r);
  console.log(name,r.ms,r.boxes);
  for(const item of items){const tex=await fitAPI.sourceFor(item,'front');fs.writeFileSync(path.join(out,name+'-'+item.id+'.png'),tex.im.c.toBuffer('image/png'))}
 }
 assert.equal(results[1].width,900);assert.equal(results[1].height,1350);
 for(const id of ["tee","pants"]){const a=results[0].boxes[id],b=results[1].boxes[id];for(let i=0;i<4;i++)assert.ok(Math.abs(a[i]-b[i])<.07,"unexpected large fit jump");}
 const alphaChanges="not comparable: intentional geometry and resolution changes";
 const summary={registration:'fixed simulated landmark/semantic input; actual canvas renderer',alphaChanges,boxes:results.map(r=>r.boxes),sizes:results.map(r=>[r.width,r.height]),renderMs:results.map(r=>r.ms)};
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));
})().catch(e=>{console.error(e);process.exit(1)});
