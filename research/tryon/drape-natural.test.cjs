const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const ctx=vm.createContext({console,Uint8Array,Uint8ClampedArray,Uint32Array,Float32Array,Float64Array,Math,Promise,Map,WeakMap});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../../web/photo-tryon.js'),'utf8'),ctx);
const smooth=ctx.ClosettePhotoFit.diagnostics.suppressDrape;
const image=(w,h,fn)=>{const a=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)a.set(fn(x,y),(y*w+x)*4);return a};
const w=224,h=256;
function metric(a,b,region=(x,y)=>x>30&&x<w-30&&y>30&&y<h-30){let err=0,n=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(region(x,y)){const k=(y*w+x)*4;err+=Math.abs(a[k]-b[k]);n++}return err/n}
const shaded=(x,y)=>Math.exp(-(((y-90-.3*x)/11)**2))-.82*Math.exp(-(((y-108-.3*x)/13)**2))+.5*Math.exp(-(((y-190+.18*x)/14)**2));
test('solid clean cotton: all pixels unchanged',()=>{
 const a=image(w,h,()=>[26,41,58,255]),b=a.slice();const m=smooth(a,w,h,.91);assert.equal(m.changed,0);assert.deepEqual(a,b);
});
test('clean fabric with broad natural illumination and fine weave changes negligibly',()=>{
 const a=image(w,h,(x,y)=>{const l=90+.095*x+.018*y+((x+y)%2?2:-2);return [l,l,l,255]}),b=a.slice();
 smooth(a,w,h,.91);assert.ok(metric(a,b)<.6,metric(a,b));
});
test('broad creases are attenuated on dark and on light fabric without erasing fine grain',()=>{
 for(const level of [30,110,190]){
  const clean=image(w,h,(x,y)=>{const v=level+((x+y)%2?2:-2)+.016*x;return [v,v,v,255]}),
   a=image(w,h,(x,y)=>{const v=level*(1+.33*shaded(x,y))+((x+y)%2?2:-2)+.016*x;return [v,v,v,255]}),b=a.slice();
  smooth(a,w,h,.91);
  const old=metric(b,clean),fresh=metric(a,clean);
  assert.ok(fresh<old*.72,JSON.stringify({level,old,fresh}));
  let grain=0,prior=0;for(let y=45;y<210;y++)for(let x=40;x<185;x+=2){
    let j=(y*w+x)*4;grain+=Math.abs(a[j]-a[j+4]);prior+=Math.abs(b[j]-b[j+4]);
  }
  assert.ok(grain>prior*.60,JSON.stringify({level,grain,prior}));
 }
});
test('sharp print color, logo and alpha remain unchanged even near a large wrinkle',()=>{
 const isPrint=(x,y)=>x>=83&&x<=141&&y>=86&&y<=104&&((x%13)<7||y%8<3);
 const a=image(w,h,(x,y)=>{if(isPrint(x,y))return [245,216,62,255];const v=65+18*shaded(x,y);return [v,v+10,v+22,x<9||y>h-9?0:255]}),b=a.slice();
 smooth(a,w,h,.91);let changed=0,printed=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4;assert.equal(a[k+3],b[k+3]);if(isPrint(x,y)){printed++;if(a[k]!==b[k]||a[k+1]!==b[k+1]||a[k+2]!==b[k+2])changed++}}
 assert.ok(printed>500);assert.ok(changed/printed<.02,changed+"/"+printed);
});
test('already clean monochrome stripes and contrasting seam stay crisp',()=>{
 const a=image(w,h,(x,y)=>{const v=x%44<20?45:155;return x===112?[245,245,245,255]:[v,v,v,255]}),b=a.slice();smooth(a,w,h,.91);
 assert.ok(metric(a,b)<2.1,metric(a,b));
 for(let y=24;y<h-24;y++)assert.equal(a[(y*w+112)*4],245);
});
test('zero correction and transparent cutout pixels remain byte-exact',()=>{
 const a=image(w,h,(x,y)=>[x%255,y%255,160,x<25?0:255]),b=a.slice();smooth(a,w,h,0);assert.deepEqual(a,b);
 smooth(a,w,h,1.16);for(let y=0;y<h;y++)for(let x=0;x<25;x++){const k=(y*w+x)*4;assert.deepEqual(a.slice(k,k+4),b.slice(k,k+4))}
});
