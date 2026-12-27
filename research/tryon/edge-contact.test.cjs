const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const ctx=vm.createContext({console,Uint8Array,Uint8ClampedArray,Uint32Array,Float32Array,Float64Array,Math,Promise,Map,WeakMap});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../../web/photo-tryon.js'),'utf8'),ctx);
const d=ctx.ClosettePhotoFit.diagnostics;
const rgba=(w,h,fn)=>{const a=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)a.set(fn(x,y),(y*w+x)*4);return a};

test('higher-resolution stage has exactly the same normalized frame and fit proportions',()=>{
 const low=d.stageTransform([80,20,280,620],360,680),high=d.stageTransform([160,40,560,1240],720,1360,1.5);
 assert.equal(high.W,900);assert.equal(high.H,1350);
 for(const k of ['scaleX','scaleY'])assert.ok(Math.abs(low[k]-high[k])<1e-10);
 assert.ok(Math.abs(low.dx/low.W-high.dx/high.W)<1e-10);assert.ok(Math.abs(low.dy/low.H-high.dy/high.H)<1e-10);
});
test('guided mask localizes a slanted high-resolution photo edge with fractional boundary alpha',()=>{
 const sw=28,sh=24,w=84,h=72,low={w:sw,h:sh,labels:new Uint8Array(sw*sh),mask:new Uint8Array(sw*sh),skin:new Float32Array(sw*sh)};
 const edge=(x,y)=>x<.43*y+18.4;
 const color=(x,y)=>edge(x,y)?[23,45,79,255]:[235,231,227,255];
 const hi=rgba(w,h,color),small=rgba(sw,sh,(x,y)=>color(x*3+1,y*3+1));
 for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const k=y*sw+x;if(edge(x*3+1,y*3+1)){low.labels[k]=3;low.mask[k]=1}}
 const out=d.guidedMaps(low,small,hi,w,h,low.mask);let fractional=0,errors=0,nearest=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=y*w+x,real=edge(x,y);if(out.matte[k]>0&&out.matte[k]<255)fractional++;if((out.labels[k]===3)!==real)errors++;if((low.labels[Math.floor(y/3)*sw+Math.floor(x/3)]===3)!==real)nearest++;
  if(x>y*.43+25)assert.equal(out.matte[k],0);if(x<y*.43+10)assert.equal(out.matte[k],255);
 }
 assert.ok(fractional>0);assert.ok(errors<nearest,JSON.stringify({errors,nearest}));
});
test('skin/hand labels and separated legs remain intact away from ambiguous boundaries',()=>{
 const sw=32,sh=28,w=64,h=56,low={w:sw,h:sh,labels:new Uint8Array(sw*sh),mask:new Uint8Array(sw*sh),skin:new Float32Array(sw*sh)};
 const lab=(x,y)=>y<14?(x<12?3:x<20?13:0):(x<12||x>20?6:0);
 const color=x=>x===3?[38,62,90,255]:x===13?[190,120,88,255]:x===6?[100,100,100,255]:[240,240,240,255];
 const lo=rgba(sw,sh,(x,y)=>color(lab(x,y))),hi=rgba(w,h,(x,y)=>color(lab(Math.floor(x/2),Math.floor(y/2))));
 for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){let k=y*sw+x;low.labels[k]=lab(x,y);low.mask[k]=low.labels[k]?1:0;low.skin[k]=low.labels[k]===13?1:0}
 const q=d.guidedMaps(low,lo,hi,w,h);
 assert.equal(q.labels[8*w+30],13);assert.equal(q.topAlpha[8*w+30],0);assert.equal(q.skin[8*w+30],1);
 assert.equal(q.bottomAlpha[38*w+10],255);assert.equal(q.bottomAlpha[38*w+30],0);assert.equal(q.bottomAlpha[38*w+54],255);
});
test('cuffed pants stop at a confidently observed shoe opening; wide hems are not forced to hug ankle',()=>{
 const w=260,h=310,labels=new Uint8Array(w*h),t={L:160},knee=[100,145],ankle=[100,255],heel=[100,276],toe=[115,291];
 for(let y=254;y<288;y++)for(let x=87;x<=116;x++)labels[y*w+x]=15;
 const b={w,h,labels};const contact=d.ankleContact(b,t,knee,ankle);assert(contact);assert.ok(Math.abs(contact.distance+1)<3);
 const jogger=d.pantEnd(t,knee,ankle,heel,toe,b,{category:'Jogginghose'}),wide=d.pantEnd(t,knee,ankle,heel,toe,b,{category:'Wide leg pants'});
 assert.ok(jogger[1]>254&&jogger[1]<265);assert.ok(wide[1]>jogger[1]+4);
 assert.equal(d.ankleContact({w,h,labels:new Uint8Array(w*h)},t,knee,ankle),null);
});
test('cuff warp bends the photographed seam and hem without touching other parts or adding a flat oval',()=>{
 const w=100,h=150,data=rgba(w,h,(x,y)=>x>=35&&x<65&&y>=20&&y<120?(y>106?[70,72,76,255]:[100,106,108,255]):[0,0,0,0]),orig=data.slice(),
  rows=Array.from({length:11},(_,i)=>[[35,20+10*i],[65,20+10*i]]);
 const r=d.wrapCuff(data,w,h,rows,100);assert(r&&r.changed>0);
 const last=x=>{let y=h-1;while(y>0&&data[(y*w+x)*4+3]<128)y--;return y};
 assert.ok(last(50)>last(37)+1);assert.ok(last(50)>last(62)+1);assert.ok(last(50)<=121);
 for(let y=0;y<103;y++)for(let x=0;x<w;x++){let k=(y*w+x)*4;assert.deepEqual(data.slice(k,k+4),orig.slice(k,k+4))}
 assert.equal(data[(130*w+50)*4+3],0);
});
test('contact shadow only touches nearby true arm, ankle or shoe pixels, never background, face or hands',()=>{
 const w=80,h=100,labels=new Uint8Array(w*h),matte=new Uint8Array(w*h).fill(255),alpha=rgba(w,h,(x,y)=>x>=10&&x<=69&&y>=20&&y<=45?[50,60,70,255]:[0,0,0,0]);
 for(let y=46;y<53;y++)for(let x=10;x<70;x++)labels[y*w+x]=x<20?0:x<30?1:x<40?13:x<50?12:x<60?14:15;
 const r=d.contactShadow({w,h,labels,matte},alpha,{L:180,d:[0,1]});assert(r);
 for(const x of [15,25,35])assert.equal(r[(46*w+x)*4+3],0);
 for(const x of [45,55,65]){assert.ok(r[(46*w+x)*4+3]>0);assert.ok(r[(46*w+x)*4+3]<=24);assert.equal(r[(54*w+x)*4+3],0)}
});
