const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("fs"),vm=require("vm"),path=require("path");
const ctx=vm.createContext({console,Uint8Array,Int32Array,Float32Array,Math,Promise,Map,WeakMap});
vm.runInContext(fs.readFileSync(path.join(__dirname,"../../web/photo-tryon.js"),"utf8"),ctx);
const d=ctx.ClosettePhotoFit.diagnostics;
const w=480,h=720;
function body(cx,top,H,{bad=false}={}){
 const mask=new Uint8Array(w*h),paint=(y,x1,x2)=>{for(let x=Math.max(0,Math.round(x1));x<=Math.min(w-1,Math.round(x2));x++)mask[y*w+x]=1};
 for(let y=Math.ceil(top);y<Math.min(h,top+H);y++){
  let t=(y-top)/H,x=cx+H*.026*(t-.5);
  if(t<.12){let r=H*.07*Math.sqrt(Math.max(.01,1-((t-.06)/.065)**2));paint(y,x-r,x+r)}
  else if(t<.17)paint(y,x-H*.038,x+H*.038);
  else if(t<.50){let r=H*(t<.22?.055+1.6*(t-.17):.145);paint(y,x-r,x+r)}
  else if(t<.56)paint(y,x-H*.105,x+H*.105);
  else if(!bad){let r=H*(.047-.021*(t-.56)/.44);paint(y,x-H*.06-r,x-H*.06+r);paint(y,x+H*.06-r,x+H*.06+r)}
 }
 // Disconnected background object.
 for(let y=10;y<32;y++)paint(y,6,36);
 return mask;
}
for(const [cx,top,H] of [[225,30,640],[135,80,570],[320,120,520],[295,190,420]])test("body-relative rear recovery "+[cx,top,H].join("/"),()=>{
 const s=d.silhouette(body(cx,top,H),w,h);assert(s&&s.t>=top&&s.b<top+H);
 const p=d.contourPose(s,w,h);assert(p,"upright back with no face landmarks");
 const torso=d.getTorso({w,h,pose:p,mask:s.mask},"back");assert(torso);
 assert(Math.abs(torso.s[0]-cx)<H*.06);assert(torso.s[1]>top+H*.17&&torso.s[1]<top+H*.29);
 assert(torso.h[1]>top+H*.43&&torso.h[1]<top+H*.54);
 assert(p[25][0]<p[26][0]);assert(p[27][1]>top+H*.88);
 const rows=d.torsoRows({w,h,pose:p,mask:s.mask},torso,"back","tee",{name:"shirt"});
 assert(rows[0][0][1]<torso.s[1]);assert(rows.at(-1)[0][1]>torso.h[1]);
 assert(d.poseScore(p,w,h,s)>.50);
 const shifted=p.map(q=>[q[0]+H*.43,q[1],q[2],q[3]]);
 assert.equal(d.poseScore(shifted,w,h,s),-1);
});
test("reject failed full person segmentation",()=>{const mask=new Uint8Array(w*h).fill(1);assert.equal(d.silhouette(mask,w,h),null)});
test("reject missing legs instead of displaying a fake fit",()=>{const s=d.silhouette(body(230,40,630,{bad:true}),w,h);assert.equal(d.contourPose(s,w,h),null)});
test("reject low-confidence points",()=>{const p=Array.from({length:33},()=>[200,200,.1,0]);assert.equal(d.poseScore(p,w,h,null),-1)});
test("rear registration uses the measured rear silhouette and front pose, not front image coordinates",()=>{
 const a=d.silhouette(body(150,50,590),w,h),b=d.silhouette(body(315,120,520),w,h),pose=d.contourPose(a,w,h);
 assert(pose);const result=d.transferredPose({pose,rect:[a.l,a.t,a.r,a.b],quality:.96},b,w,h);
 assert(result);const t=d.getTorso({w,h,pose:result,mask:b.mask},"back");assert(t);
 assert(Math.abs(t.s[0]-315)<35);assert(t.s[1]>200);assert(result[27][1]>560);
 assert.equal(d.transferredPose({pose,rect:[a.l,a.t,a.r,a.b],quality:.4},b,w,h),null)
});
test("local fold filter reduces luminance ripple without changing alpha or coloured logo",()=>{
 const width=128,height=128,data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*width+x,c=120+24*Math.sin(x*.25)+15*Math.sin(y*.35);
  data.set(x>45&&x<80&&y>50&&y<75?[250,20,20,255]:[c,c,c,x<3?0:255],4*i)
 }
 const before=data.slice(),canvas={width,height,getContext:()=>({getImageData:()=>({data}),putImageData:()=>{}})};
 ctx.ClosettePhotoFit.soften(canvas);
 let old=0,now=0;
 for(let i=0;i<width*height;i++){
  assert.equal(data[i*4+3],before[i*4+3]);
  if(before[i*4]===250){assert.ok(data[i*4]-data[i*4+1]>200);continue}
  old+=Math.abs(before[i*4]-120);now+=Math.abs(data[i*4]-120);
 }
 assert.ok(now<old*.9);
});

test("same ground and body height for differently cropped front and rear photos",()=>{
 const a=d.stageTransform([80,20,280,620],360,680),b=d.stageTransform([30,140,130,440],250,600);
 assert.equal(a.W,600);assert.equal(a.H,900);assert.equal(a.W,b.W);assert.equal(a.H,b.H);
 for(const [fit,map] of [[a,[80,20,280,620]],[b,[30,140,130,440]]]){
  const [l,t,r,z]=map;
  assert.ok(Math.abs((z*fit.scale+fit.dy)-846)<1e-8);
  assert.ok(Math.abs((t*fit.scale+fit.dy)-54)<1e-8);
  assert.ok(Math.abs((l+r)*fit.scale*.5+fit.dx-300)<1e-8);
 }
 assert.equal(d.stageTransform(null,300,600),null);
});
test("wide pose stays inside stage without horizontal stretching",()=>{
 const q=d.stageTransform([10,10,590,500],600,520);assert(q);
 assert.ok(q.dx+10*q.scale>=40);assert.ok(q.dx+590*q.scale<=560);
 assert.ok(q.scale<=.90);assert.ok(q.scaleX>0&&q.scaleY>0);
});
test("neural output must retain original source aspect ratio",()=>{
 assert(d.registeredAspect(766,1024,583,780));
 assert(d.registeredAspect(383,512,766,1024));
 assert(!d.registeredAspect(600,900,766,1024));
 assert(!d.registeredAspect(0,512,766,1024));
});

// The existing OTA workflow runs this entry point. Include the release
// regression suites so all contour and existing-wardrobe checks gate it.
require("./drape-natural.test.cjs");
require("./edge-contact.test.cjs");
require("./textile-registration.test.cjs");
require("./beta-compat.test.cjs");
require("./source-quality.test.cjs");

require("./regular-tee-212.test.cjs");
