/* Closette — pose-aware garment texture normalization.
   MediaPipe supplies human landmarks. Geometry resampling then straightens the
   torso and, separately, unwraps the visible sleeves onto a canonical atlas.
   No personal image leaves the device; hidden fabric is not reconstructed. */
(()=>{
"use strict";
const W=768,H=512,TW=384,SW=192,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const add=(a,b)=>[a[0]+b[0],a[1]+b[1]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],mul=(a,n)=>[a[0]*n,a[1]*n],mix=(a,b,t)=>add(mul(a,1-t),mul(b,t));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],length=a=>Math.hypot(...a),unit=a=>mul(a,1/(length(a)||1)),right=a=>[a[1],-a[0]],mid=(a,b)=>mix(a,b,.5);
const median=a=>a.length?a.sort((x,y)=>x-y)[Math.floor(a.length/2)]:0;
let engine=null,enginePromise=null;
async function poseEngine(){
 if(engine)return engine;
 if(!enginePromise)enginePromise=ClosetteLocalAI.make("PoseLandmarker","ai-pose.png",{numPoses:2,minPoseDetectionConfidence:.35,minPosePresenceConfidence:.35,outputSegmentationMasks:false}).then(e=>(engine=e)).catch(e=>{enginePromise=null;throw e});
 return enginePromise;
}
async function load(src,max=1000){
 const img=new Image();img.src=src;await img.decode();
 const factor=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
 const canvas=document.createElement("canvas");canvas.width=Math.max(2,Math.round(img.naturalWidth*factor));canvas.height=Math.max(2,Math.round(img.naturalHeight*factor));
 const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,canvas.width,canvas.height);return {canvas,w:canvas.width,h:canvas.height,data:ctx.getImageData(0,0,canvas.width,canvas.height).data};
}
function bbox(im){
 let l=im.w,r=-1,t=im.h,b=-1,count=0;
 for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++)if(im.data[(y*im.w+x)*4+3]>100){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);count++}
 if(count<30)throw Error("Kein sichtbarer Stoff vorhanden.");return {l,r,t,b,w:r-l+1,h:b-t+1,count};
}
function pixel(im,x,y){
 if(x<0||y<0||x>=im.w-1||y>=im.h-1)return [0,0,0,0];
 const xi=Math.floor(x),yi=Math.floor(y),fx=x-xi,fy=y-yi,i=(yi*im.w+xi)*4,j=i+im.w*4;
 const q=[];for(let k=0;k<4;k++)q[k]=(im.data[i+k]*(1-fx)+im.data[i+4+k]*fx)*(1-fy)+(im.data[j+k]*(1-fx)+im.data[j+4+k]*fx)*fy;return q;
}
function alpha(im,p){const x=Math.round(p[0]),y=Math.round(p[1]);return x>=0&&y>=0&&x<im.w&&y<im.h?im.data[(y*im.w+x)*4+3]/255:0}
function validCrop(c,orig,cut){return c&&[c.x,c.y,c.w,c.h].every(Number.isFinite)&&c.w===orig.w&&c.h===orig.h&&c.x>=-30&&c.y>=-30&&c.x+cut.w<=orig.w+30&&c.y+cut.h<=orig.h+30}
// The legacy cutout is a lossless crop of the resized original. Recover its
// integer offset by matching distributed opaque color samples, not by using
// the old photo bounding box as an assumed body orientation.
function register(orig,cut,hint){
 if(validCrop(hint,orig,cut))return [hint.x,hint.y];
 if(cut.w>orig.w+60||cut.h>orig.h+60)return null;
 const b=bbox(cut),samples=[];
 const step=Math.max(2,Math.floor(Math.min(b.w,b.h)/8));
 for(let y=b.t+2;y<b.b-1;y+=step)for(let x=b.l+2;x<b.r-1;x+=step){
  const i=(y*cut.w+x)*4;if(cut.data[i+3]<242)continue;
  const j=i+4,k=i+cut.w*4,score=Math.abs(cut.data[i]-cut.data[j])+Math.abs(cut.data[i+1]-cut.data[k+1])+Math.abs(cut.data[i+2]-cut.data[j+2]);
  samples.push({x,y,r:cut.data[i],g:cut.data[i+1],b:cut.data[i+2],score});
 }
 if(samples.length<8)return null;
 // A spatially distributed sample plus distinctive texture points.
 const ranked=samples.slice().sort((a,b)=>b.score-a.score).slice(0,18),spread=samples.filter((_,i)=>i%Math.max(1,Math.floor(samples.length/22))===0).slice(0,22),test=[...ranked,...spread];
 const minX=-b.l,minY=-b.t,maxX=orig.w-1-b.r,maxY=orig.h-1-b.b,coarse=Math.max(3,Math.round(Math.max(orig.w,orig.h)/155));
 function error(x,y,limit=Infinity){
  let sum=0;
  for(const s of test){const pos=((s.y+y)*orig.w+s.x+x)*4;sum+=Math.abs(orig.data[pos]-s.r)+Math.abs(orig.data[pos+1]-s.g)+Math.abs(orig.data[pos+2]-s.b);if(sum>limit)return sum}
  return sum;
 }
 let candidates=[];
 for(let y=minY;y<=maxY;y+=coarse)for(let x=minX;x<=maxX;x+=coarse){
  const e=error(x,y,candidates.length===10?candidates.at(-1).e:Infinity);
  if(candidates.length<10||e<candidates.at(-1).e){candidates.push({x,y,e});candidates.sort((a,b)=>a.e-b.e);if(candidates.length>10)candidates.pop()}
 }
 let best=null;
 for(const p of candidates)for(let y=Math.max(minY,p.y-coarse);y<=Math.min(maxY,p.y+coarse);y++)for(let x=Math.max(minX,p.x-coarse);x<=Math.min(maxX,p.x+coarse);x++){const e=error(x,y,best?.e??Infinity);if(!best||e<best.e)best={x,y,e}}
 return best&&best.e/(test.length*3)<26?[best.x,best.y]:null;
}
function expectedKind(item){
 const cat=item.category||"",name=(item.type||"")+" "+(item.name||"")+" "+cat;
 if(item.form3d&&item.form3d!=="auto"&&["tank","tee","long","jacket"].includes(item.form3d)&&/oberteil|shirt|top|jacke|mantel|bluse|hemd|hoodie|pullover|strick|sweat|weste|blazer/i.test(name))return item.form3d;
 if(/jumpsuit|overall|latzhose/i.test(name))return "jumpsuit";
 if(/kleid|nachthemd|einteiler/i.test(cat))return "dress";
 if(cat==="Rock")return "skirt";
 if(/kurze hose|sporthose|unterhose/i.test(cat))return "short";
 if(/lange hose|jeans|leggings|jogginghose|strumpfhose/i.test(cat))return "pants";
 if(cat==="Schuhe")return "shoes";
 if(cat==="Socken")return "sock";
 if(cat==="BH")return "bra";
 if(cat==="Weste")return "tank";
 if(/jacke|blazer|mantel|parka|bomber/i.test(name))return "jacket";
 if(/tanktop|unterhemd|^top$/i.test(cat)||/tank[ -]?top|träger(?:shirt|top)|muskelshirt|ärmellos/i.test(name))return "tank";
 if(/pullover|hoodie|langarm|sweatshirt|strickjacke|bluse|hemd/i.test(cat))return "long";
 if(/T-Shirt|Poloshirt|Sportoberteil|Body/i.test(cat))return "tee";
 return "accessory";
}
function poseSpec(im,pose,offset,original,item){
 const pos=i=>[pose[i].x*original.w-offset[0],pose[i].y*original.h-offset[1]],visibility=i=>pose[i]?.visibility??0;
 if(visibility(11)<.45||visibility(12)<.45)return null;
 const pair=[{s:pos(11),e:pos(13),w:pos(15),h:pos(23),ev:visibility(13),wv:visibility(15),hv:visibility(23)},{s:pos(12),e:pos(14),w:pos(16),h:pos(24),ev:visibility(14),wv:visibility(16),hv:visibility(24)}].sort((a,b)=>a.s[0]-b.s[0]);
 const [L,R]=pair,sc=mid(L.s,R.s),hc=mid(L.h,R.h),shoulderWidth=length(sub(R.s,L.s)),body=length(sub(hc,sc));
 if(shoulderWidth<im.w*.16||shoulderWidth>im.w*1.7||body<shoulderWidth*.27)return null;
 let down=unit(sub(hc,sc));if(down[1]<.35)down=unit([-(R.s[1]-L.s[1]),R.s[0]-L.s[0]]);if(down[1]<0)down=mul(down,-1);
 const side=right(down),bbox1=bbox(im);let min=Infinity,max=-Infinity;
 // Scan only the torso corridor, not the raised arm or neighboring person.
 const corridor=shoulderWidth*.46,limit=Math.max(body,shoulderWidth);
 for(let y=bbox1.t;y<=bbox1.b;y+=2)for(let x=bbox1.l;x<=bbox1.r;x+=2){
  if(im.data[(y*im.w+x)*4+3]<155)continue;
  const p=sub([x,y],sc),along=dot(p,down),across=dot(p,side);if(Math.abs(across)>corridor||along<-.38*shoulderWidth||along>body+.55*limit)continue;
  min=Math.min(min,along);max=Math.max(max,along)
 }
 if(!Number.isFinite(min)||max-min<shoulderWidth*.42)return null;
 min=clamp(min,-shoulderWidth*.29,shoulderWidth*.14);
 // A long jacket may extend past the hips; don't project unrelated lower clothes.
 const kind=expectedKind(item),maxLen=kind==="dress"?body+shoulderWidth*2.7:kind==="jacket"?body+shoulderWidth*.64:body+shoulderWidth*.32;
 max=Math.min(max,maxLen);
 const upperAxis=unit(sub(R.s,L.s)),hipAxis=L.hv>.38&&R.hv>.38?unit(sub(R.h,L.h)):upperAxis;
 const upperWidth=shoulderWidth*1.11,hipWidth=clamp(length(sub(R.h,L.h))*1.20,shoulderWidth*.70,shoulderWidth*1.24);
 const topCenter=add(sc,mul(down,min)),hemCenter=add(sc,mul(down,max));
 const topA=sub(topCenter,mul(upperAxis,upperWidth*.5)),topB=add(topCenter,mul(upperAxis,upperWidth*.5));
 const bottomA=sub(hemCenter,mul(hipAxis,hipWidth*.5)),bottomB=add(hemCenter,mul(hipAxis,hipWidth*.5));
 return {quad:[topA,topB,bottomA,bottomB],arms:pair,width:shoulderWidth,down,side,kind,method:"pose",bodyLength:clamp((max-min)/Math.max(body,1),.60,1.85),axisAngle:Math.atan2(-down[0],down[1])*180/Math.PI};
}
function silhouetteSpec(im,item){
 const b=bbox(im),centers=[],widths=[];
 for(let y=Math.round(b.t+b.h*.18);y<Math.round(b.t+b.h*.87);y+=Math.max(1,Math.round(b.h/42))){
  const xs=[];for(let x=b.l;x<=b.r;x++)if(im.data[(y*im.w+x)*4+3]>150)xs.push(x);
  if(xs.length<b.w*.13)continue;const a=xs[Math.floor(xs.length*.15)],z=xs[Math.floor(xs.length*.85)];centers.push([y,(a+z)*.5]);widths.push((z-a)/.7);
 }
 let slope=0;const slopes=[];for(let i=0;i<centers.length;i++)for(let j=i+1;j<centers.length;j++){let dy=centers[j][0]-centers[i][0];if(dy>b.h*.25)slopes.push((centers[j][1]-centers[i][1])/dy)}
 slope=clamp(median(slopes),-.65,.65);
 let intercept=median(centers.map(([y,x])=>x-slope*y));if(!centers.length)intercept=(b.l+b.r)/2;
 const top=b.t+Math.round(b.h*.015),bottom=b.b-Math.round(b.h*.018),w=clamp(median(widths)||b.w,b.w*.46,b.w),down=unit([slope,1]),axis=right(down);
 const tc=[intercept+slope*top,top],bc=[intercept+slope*bottom,bottom];
 return {quad:[sub(tc,mul(axis,w*.5)),add(tc,mul(axis,w*.5)),sub(bc,mul(axis,w*.5)),add(bc,mul(axis,w*.5))],arms:[],width:w,down,side:axis,kind:expectedKind(item),method:"outline"};
}
function flatSpec(im,item){
 const b=bbox(im),outer=expectedKind(item),cx=(b.l+b.r)/2,rows=[];
 for(let y=b.t;y<=b.b;y+=Math.max(1,Math.floor(b.h/90))){
  const runs=[];let start=-1;
  for(let x=b.l;x<=b.r+1;x++){const fg=x<=b.r&&alpha(im,[x,y])>.55;if(fg&&start<0)start=x;if(!fg&&start>=0){runs.push([start,x-1]);start=-1}}
  if(!runs.length)continue;
  const r=runs.sort((a,z)=>(z[1]-z[0])-Math.abs(mid([z[0],0],[z[1],0])[0]-cx)*1.6-((a[1]-a[0])-Math.abs((a[0]+a[1])/2-cx)*1.6))[0];rows.push({y,l:r[0],r:r[1],w:r[1]-r[0]+1});
 }
 const low=rows.filter(q=>q.y>b.t+b.h*.49&&q.y<b.t+b.h*.89&&q.w>b.w*.18);
 if(low.length<4)return silhouetteSpec(im,item);
 const width=clamp(median(low.map(q=>q.w)),b.w*.27,b.w*.86),center=median(low.map(q=>(q.l+q.r)/2));
 const valid=rows.filter(q=>q.w>width*.51&&q.l<center&&q.r>center);
 const t=Math.max(b.t,Math.min(...valid.map(q=>q.y))-b.h*.025),bottom=Math.min(b.b,Math.max(...valid.map(q=>q.y))+b.h*.015);
 if(bottom-t<b.h*.35)return silhouetteSpec(im,item);
 const up=width*1.12,arms=[];
 for(const sign of [-1,1]){
  const shoulder=[center+sign*up*.43,t+(bottom-t)*.12],points=[];
  for(let y=b.t;y<=b.b;y+=2)for(let x=b.l;x<=b.r;x+=2)if(sign*(x-center)>width*.52&&alpha(im,[x,y])>.65)points.push([x,y]);
  if(!points.length){arms.push({s:shoulder,e:shoulder,w:shoulder,ev:0,wv:0});continue}
  points.sort((a,z)=>length(sub(z,shoulder))-length(sub(a,shoulder)));
  const far=points.slice(0,Math.max(5,Math.round(points.length*.12))),w=[median(far.map(p=>p[0])),median(far.map(p=>p[1]))],e=mix(shoulder,w,.50);
  arms.push({s:shoulder,e,w,ev:1,wv:1});
 }
 return {quad:[[center-up/2,t],[center+up/2,t],[center-width*.53,bottom],[center+width*.53,bottom]],arms,width:up,down:[0,1],side:[1,0],kind:outer,method:"outline",bodyLength:clamp((bottom-t)/Math.max(width,1)*.86,.65,1.8)};
}
function manualSpec(im,item,quad,base){
 if(!Array.isArray(quad)||quad.length!==4||!quad.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))return base;
 const q=quad.map(p=>[p[0]*im.w,p[1]*im.h]),down=unit(sub(mid(q[2],q[3]),mid(q[0],q[1]))),width=length(sub(q[1],q[0]));
 if(width<8||down[1]<.12)throw Error("Schultern und Saum müssen einen gültigen Bereich bilden.");
 return {...base,quad:q,down,side:right(down),width,method:"manual"};
}
function alongArm(a,t){
 const l1=length(sub(a.e,a.s)),l2=length(sub(a.w,a.e)),total=l1+l2;
 if(total<2)return [a.s,[0,1]];
 const d=t*total;if(d<=l1){return [mix(a.s,a.e,d/Math.max(l1,1)),unit(sub(a.e,a.s))]}
 return [mix(a.e,a.w,(d-l1)/Math.max(l2,1)),unit(sub(a.w,a.e))]
}
function sleeveCoverage(im,a,width){
 if(a.ev<.5||a.wv<.3)return {long:0,short:0};
 function at(t){const [p,dir]=alongArm(a,t),n=right(dir);return (alpha(im,p)+alpha(im,add(p,mul(n,width*.045)))+alpha(im,sub(p,mul(n,width*.045))))/3}
 return {long:[.46,.60,.74,.85].map(at).reduce((a,b)=>a+b)/4,short:[.15,.22,.30].map(at).reduce((a,b)=>a+b)/3};
}
function writeAtlas(im,spec,item){
 const c=document.createElement("canvas");c.width=W;c.height=H;const ctx=c.getContext("2d",{willReadFrequently:true}),out=ctx.createImageData(W,H),q=spec.quad,cover=spec.arms.map(a=>sleeveCoverage(im,a,spec.width));
 let kind=spec.kind;
 if((!item.form3d||item.form3d==="auto")&&kind==="tee"&&item.category!=="T-Shirt"&&item.captureMode==="worn"&&cover.some(a=>a.long>.72))kind="long";
 const long=kind==="long"||kind==="jacket";let observed=0;const tracker=ClosetteGarmentAlign.sourceTracker(im);
 const strips=[];
 for(let j=0;j<=32;j++){
  const v=j/32,l=mix(q[0],q[2],v),r=mix(q[1],q[3],v),center=mid(l,r),d=sub(r,l),width=length(d),axis=unit(d),pixels=[];
  for(let k=0;k<=48;k++){const t=k/48*1.22-.61;if(alpha(im,add(center,mul(axis,t*width)))>.70)pixels.push(t)}
  let shift=0,scale=1;
  if(pixels.length>=19&&v>.14){const low=pixels[0],high=pixels.at(-1),span=high-low;
   shift=clamp((low+high)*.5,-.10,.10);scale=clamp(span*1.02,.77,1.10)}
  strips.push([shift,scale]);
 }
 const smoothStrips=strips.map((_,j)=>{const a=strips.slice(Math.max(0,j-2),Math.min(strips.length,j+3));return [a.reduce((s,p)=>s+p[0],0)/a.length,a.reduce((s,p)=>s+p[1],0)/a.length]});
 for(let y=0;y<H;y++){const v=y/(H-1),a=mix(q[0],q[2],v),b=mix(q[1],q[3],v),[shift,scale]=smoothStrips[Math.round(v*32)],center=add(mid(a,b),mul(sub(b,a),shift)),l=sub(center,mul(sub(b,a),scale*.5)),r=add(center,mul(sub(b,a),scale*.5));
  for(let x=0;x<TW;x++){const u=x/(TW-1),p=mix(l,r,u),rgba=pixel(im,p[0],p[1]),i=(y*W+x)*4;
   if(rgba[3]>90)observed++;tracker.add(p,rgba[3]);
   for(let k=0;k<4;k++)out.data[i+k]=rgba[k];
  }
 }
 if(kind!=="tank"&&kind!=="dress")for(let arm=0;arm<2;arm++){
  const a=spec.arms[arm],cv=cover[arm],offset=TW+arm*SW;
  // Do not stamp a torso logo on a folded or hidden sleeve: missing pixels
  // are transparent and are rendered using the dominant fabric color.
  if(!a||!cv||a.ev<.38||(long?cv.long<.17:cv.short<.3))continue;
  for(let y=0;y<H;y++){
   const t=y/(H-1),fraction=long?.05+t*.91:.04+t*.34,[p,dir]=alongArm(a,fraction),n=right(dir),half=spec.width*(long?(.145-.055*t):.155);
   // Choose the visible outward direction consistently for each side.
   const ax=n[0]<0?mul(n,-1):n;
   for(let x=0;x<SW;x++){const u=x/(SW-1),s=add(p,mul(ax,(u-.5)*2*half)),rgba=pixel(im,s[0],s[1]),i=(y*W+x+offset)*4;tracker.add(s,rgba[3]);
    for(let k=0;k<4;k++)out.data[i+k]=rgba[k];
   }
  }
 }
 ctx.putImageData(out,0,0);
 return {version:5,atlas:c.toDataURL("image/webp",.92),kind,method:spec.method,coverage:observed/(TW*H),sourceCoverage:tracker.ratio(),bodyLength:spec.bodyLength||null,angle:spec.axisAngle||0,confidence:spec.confidence||0,format:"top"};
}
async function detectPose(source){
 const orig=await load(source,1000),model=await poseEngine(),poses=model.detect(orig.canvas).landmarks;return {orig,poses};
}
function poseRoll(pose,kind,orig){
 const P=i=>[pose[i].x*orig.w,pose[i].y*orig.h],V=i=>pose[i]?.visibility??0;
 let ds=[];const pairs=["pants","short","sock","shoes","skirt"].includes(kind)?[[23,25],[24,26],[25,27],[26,28]]:[[11,23],[12,24]];
 for(const [a,b] of pairs)if(V(a)>.50&&V(b)>.50){const d=sub(P(b),P(a));if(length(d)>20&&d[1]>length(d)*.45)ds.push(Math.atan2(-d[0],d[1])*180/Math.PI)}
 if(!ds.length)return null;
 return clamp(median(ds),-55,55)
}
async function normalize(item,manual=null){
 const source=item.cutout||item.photo;if(!source)throw Error("Kein Kleidungsfoto vorhanden.");
 let cut=await load(source,1200),spec=null,poseResult=null,poseAngle=null;
 const kind=expectedKind(item),top=["tank","tee","long","jacket"].includes(kind),sideView=["right","left"].includes(item.garmentView);
 if(item.captureMode==="worn"&&item.original&&item.original!==source){
  try{
   const {orig,poses}=await detectPose(item.original),off=register(orig,cut,item.crop);
   if(off){
    const seed=item.selection?.seed?item.selection.seed.map((n,i)=>n*(i?orig.h:orig.w)):add([off[0],off[1]],[cut.w*.5,cut.h*.5]);
    const sorted=poses.slice().sort((a,b)=>{
     const dist=p=>length(sub(seed,mid([p[11].x*orig.w,p[11].y*orig.h],[p[12].x*orig.w,p[12].y*orig.h])));
     return dist(a)-dist(b)
    });
    for(const pose of sorted){
     if(poseAngle===null)poseAngle=poseRoll(pose,kind,orig);
     if(top&&!sideView){spec=poseSpec(cut,pose,off,orig,item);if(spec)break}
     else if(!sideView){poseResult=ClosetteGarmentAlign.poseRectify(cut,kind,pose,orig,off);if(poseResult)break}
    }
   }
  }catch(e){console.warn("Closette pose fallback",e)}
 }
 const raw=cut;
 // The preview is ALWAYS the complete foreground, optionally rotated as a
 // single image. The internal texture atlas must never become the preview.
 let aligned;
 if(manual){
  spec=manualSpec(raw,item,manual,spec||flatSpec(raw,item));
  const d=spec.down,angle=clamp(Math.atan2(-d[0],d[1])*180/Math.PI,-60,60);
  aligned={image:ClosetteGarmentAlign.rotate(raw,-angle),angle,confidence:1};
 }else if(poseAngle!==null||spec?.axisAngle!=null){
  const angle=spec?.axisAngle??poseAngle;
  aligned={image:ClosetteGarmentAlign.rotate(raw,-angle),angle,confidence:.85};
 }else{
  aligned=await ClosetteGarmentAlign.straighten(raw,sideView?"accessory":kind);
  if(aligned.confidence<.60||Math.abs(aligned.angle)>55)aligned={image:raw,angle:0,confidence:0};
 }
 const full=ClosetteGarmentAlign.previewGeneric(aligned.image);
 const bodyLength=kind==="skirt"?clamp(aligned.image.h/aligned.image.w*.9,.4,2.4):kind==="dress"?clamp(aligned.image.h/aligned.image.w*.96,.8,3.8):null;
 const safe=(coverage=1,sourceCoverage=1,method="safe")=>({version:5,kind,method,coverage,sourceCoverage,bodyLength,angle:aligned.angle,confidence:aligned.confidence,format:"flat",atlas:full,preview:full});
 if(poseResult&&!manual){
  if(poseResult.sourceCoverage<.78||poseResult.coverage<.35)return safe(poseResult.coverage,poseResult.sourceCoverage);
  return {...safe(poseResult.coverage,poseResult.sourceCoverage,"pose"),atlas:ClosetteGarmentAlign.previewGeneric(poseResult.image),bodyLength:poseResult.ratio}
 }
 if(!top||sideView)return safe(1,1,poseAngle!==null?"pose":aligned.confidence>=.60?"model":"safe");
 if(!spec){cut=aligned.image;spec=flatSpec(cut,item);spec.axisAngle=aligned.angle;spec.confidence=aligned.confidence;spec.method=poseAngle!==null?"pose":aligned.confidence>=.60?"model":"outline"}
 const result=writeAtlas(cut,spec,item);
 // Reject any atlas that uses only a fragment of the garment, regardless
 // of how good the stretched pixels look in the middle of the atlas.
 if(result.sourceCoverage<.78||result.coverage<.42)return safe(result.coverage,result.sourceCoverage);
 return {...result,preview:full,angle:aligned.angle};
}
async function keepOriginal(item){
 const raw=await load(item.cutout||item.photo,1200),full=ClosetteGarmentAlign.previewGeneric(raw);
 return {version:5,kind:expectedKind(item),method:"original",format:"flat",atlas:full,preview:full,coverage:1,sourceCoverage:1,bodyLength:null,angle:0,confidence:1};
}

// Allow several local inferences on cropped/mirrored canvases. Coordinates
// are returned in the input canvas space; inference never uploads a photo.
async function bodyCandidates(canvas){
 const model=await poseEngine(),poses=model.detect(canvas).landmarks;
 return poses.map(p=>p.map(q=>[q.x,q.y,q.visibility??0,Number.isFinite(q.z)?q.z:0]));
}
async function bodyLandmarks(source){
 const orig=await load(source,1000),poses=await bodyCandidates(orig.canvas),p=poses[0];
 return p?{width:orig.w,height:orig.h,points:p}:null
}
// Select the person nearest the garment tap, using normalized pose landmarks.
async function scanPose(source,seed){
 if(!source||!Array.isArray(seed)||seed.length!==2)return null;
 try{
  const {orig,poses}=await detectPose(source),point=[seed[0]*orig.w,seed[1]*orig.h];let best=null;
  for(const p of poses){
   if([11,12,23,24].some(i=>(p[i]?.visibility??0)<.37))continue;
   const P=i=>[p[i].x*orig.w,p[i].y*orig.h],s=mid(P(11),P(12)),h=mid(P(23),P(24)),d=sub(h,s),len=length(d),width=length(sub(P(11),P(12)));
   if(len<18||width<12)continue;
   const along=dot(sub(point,s),unit(d))/len,across=Math.abs(dot(sub(point,s),right(unit(d))))/width;
   if(along<-.6||along>3.9||across>1.8)continue;
   const score=across+.12*Math.abs(along-.7);
   if(!best||score<best.score)best={score,category:along>1.12?"Lange Hose":"T-Shirt",points:p.map(q=>[q.x,q.y,q.visibility??0]),width:orig.w,height:orig.h};
  }
  return best;
 }catch(e){return null}
}
async function guessRegion(source,seed){return (await scanPose(source,seed))?.category||null}
globalThis.ClosetteGarmentFit={normalize,keepOriginal,register,expectedKind,guessRegion,scanPose,bodyLandmarks,bodyCandidates};
})();

