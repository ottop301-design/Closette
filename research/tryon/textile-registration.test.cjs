const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const ctx=vm.createContext({console,Uint8Array,Uint8ClampedArray,Uint32Array,Float32Array,Float64Array,Math,Promise,Map,WeakMap});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../../web/photo-tryon.js'),'utf8'),ctx);
const d=ctx.ClosettePhotoFit.diagnostics;
const image=(w,h,fn)=>{const a=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)a.set(fn(x,y),(y*w+x)*4);return {w,h,d:a}};
test('single-sample mesh does not build opacity at internal triangle/strip edges',()=>{
 const im=image(48,64,()=>[23,90,160,91]),rows=Array.from({length:34},(_,i)=>[[8+Math.sin(i*.4)*2,6+i*2],[61+Math.sin(i*.4)*2,6+i*2]]);
 const mesh=d.rasterizeBand(im,rows,v=>[[0,v*63],[47,v*63]],76,80);let inside=0;
 for(let k=0;k<mesh.coverage.length;k++)if(mesh.coverage[k]===2){inside++;assert.equal(mesh.data[k*4+3],91);assert.equal(mesh.data[k*4],23);assert.equal(mesh.data[k*4+2],160)}
 assert.ok(inside>3100);
 for(let y=8;y<65;y++)for(let x=13;x<56;x++)assert.equal(mesh.coverage[(y-mesh.top)*mesh.w+x-mesh.left],2);
});
test('alpha-aware bilinear filtering never leaks hidden black RGB into a cutout edge',()=>{
 const im=image(8,8,(x)=>x<4?[0,0,0,0]:[255,180,90,255]),rows=[[[0,0],[20,0]],[[0,20],[20,20]]];
 const mesh=d.rasterizeBand(im,rows,v=>[[0,7*v],[7,7*v]],21,21);let blend=0;
 for(let k=0;k<mesh.coverage.length;k++){const a=mesh.data[k*4+3];if(a>0&&a<255){blend++;assert.equal(mesh.data[k*4],255);assert.equal(mesh.data[k*4+1],180);assert.equal(mesh.data[k*4+2],90)}}assert.ok(blend>0);
});
function tee(w,h,shift=0){return image(w,h,(x,y)=>{const f=y/h,center=w*.5,half=f<.12?w*(.16+f*2.7):f<.43?w*.47:w*.30;
 const active=f>.025&&f<.98&&Math.abs(x-center)<half&&!(f<.095&&Math.abs(x-center)<w*.1);
 return active?(f>.24&&f<.29&&Math.abs(x-center-shift)<w*.1?[240,245,245,255]:[35,57,90,255]):[0,0,0,0]})}
test('registered single-piece tee preserves a visible chest print and never paints a protected skin label',()=>{
 const im=tee(152,140),target=tee(120,116),w=150,h=190,labels=new Uint8Array(w*h),light=new Uint8Array(w*h).fill(140),guide=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<target.h;y++)for(let x=0;x<target.w;x++){const k=(y+30)*w+x+15,j=(y*target.w+x)*4;if(target.d[j+3]){labels[k]=3;guide[k*4+3]=255}}
 // Simulate an occluding hand in the shirt's interior.
 for(let y=84;y<97;y++)for(let x=67;x<78;x++)labels[y*w+x]=13;
 const result=d.shirtRegistration({w,h,labels,light},im,guide,{L:86},'front');assert.ok(result);assert.ok(result.coverage>.96);
 let printed=0;for(let k=0;k<w*h;k++){
  if(labels[k]===13)assert.equal(result.data[k*4+3],0);
  if(result.data[k*4]>200&&result.data[k*4+3]>200)printed++;
 }
 assert.ok(printed>20);
});
function trousers(w,h,wide){return image(w,h,(x,y)=>{
 const cy=h*.34,center=w*.5;
 if(y<3||y>=h-2)return [0,0,0,0];
 if(y<cy)return Math.abs(x-center)<w*.41?[110,110,110,255]:[0,0,0,0];
 const v=(y-cy)/(h-cy),r=w*(wide?.175:.18-.093*v),lc=center-w*.22,rc=center+w*.22;
 if(Math.abs(x-lc)<r)return [167,50,45,255];if(Math.abs(x-rc)<r)return [45,170,75,255];return [0,0,0,0];
})}
test('captured wide-leg and tapered cuts remain different; no type name needed',()=>{
 const a=trousers(140,184,true),b=trousers(140,184,false),shape=i=>d.pantShape(i.w,i.h,k=>i.d[k*4+3]>125),wide=shape(a),slim=shape(b);assert.ok(wide&&slim);
 assert.ok(wide.widthRatio(-1,.94)>.90);assert.ok(slim.widthRatio(-1,.94)<.75);assert.ok(wide.widthRatio(1,.94)>slim.widthRatio(1,.94)+.2);
});
test('continuous waist-to-cuff registration preserves two independent leg textiles and exact destination opacity',()=>{
 const im=trousers(126,160,true),target=trousers(106,169,false),source=d.pantShape(im.w,im.h,k=>im.d[k*4+3]>125),r=d.registeredPants({w:target.w,h:target.h},im,target.d,source);assert.ok(r);assert.ok(r.coverage>.92);
 for(let i=0;i<target.w*target.h;i++)assert.equal(r.data[i*4+3],target.d[i*4+3]);
 for(const [x,side] of [[30,'left'],[76,'right']]){const k=(137*target.w+x)*4;assert.equal(r.data[k+3],255);assert.ok(side==='left'?r.data[k]>r.data[k+1]:r.data[k+1]>r.data[k])}
});
test('flat-lay shadow suppression protects alpha, lettering and fine contrast',()=>{
 const w=140,h=140,im=image(w,h,(x,y)=>x>55&&x<80&&y>52&&y<70?[247,247,247,255]:[70+13*Math.sin(x*.19)+5*Math.cos(y*.28),70+13*Math.sin(x*.19)+5*Math.cos(y*.28),70+13*Math.sin(x*.19)+5*Math.cos(y*.28),x<3?0:255]);
 const before=im.d.slice();d.suppressDrape(im.d,w,h,.95);let old=0,now=0;for(let y=20;y<h-20;y++)for(let x=20;x<w-20;x++){
  const k=(y*w+x)*4;assert.equal(im.d[k+3],before[k+3]);if(before[k]>230){assert.ok(im.d[k]>230);continue}old+=Math.abs(before[k]-70);now+=Math.abs(im.d[k]-70);
 }
 assert.ok(now<old*.98,`${now} / ${old}`);
});
test('partial replacement detects old clothing leakage without penalizing intentional jacket layering',()=>{
 const w=100,h=100,labels=new Uint8Array(w*h),alpha=new Uint8ClampedArray(w*h*4);
 for(let y=20;y<50;y++)for(let x=25;x<75;x++){const k=y*w+x;labels[k]=3;if(x<67)alpha[k*4+3]=255}
 for(let y=50;y<90;y++)for(let x=32;x<68;x++){const k=y*w+x;labels[k]=6;if(y<70)alpha[k*4+3]=255}
 assert.equal(d.oldFabricRemaining(labels,alpha,w,h,['jacket']).length,0);
 const r=d.oldFabricRemaining(labels,alpha,w,h,['tee','short']);assert.equal(r.length,2);assert.ok(r[0].fraction>.12);assert.ok(r[1].fraction>.4);
});
