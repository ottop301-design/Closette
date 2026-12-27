const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const ctx=vm.createContext({console,Uint8Array,Uint8ClampedArray,Uint32Array,Float32Array,Float64Array,Math,Promise,Map,WeakMap});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../../web/photo-tryon.js'),'utf8'),ctx);const d=ctx.ClosettePhotoFit.diagnostics;
const W=360,H=620;function fixture(){const mask=new Uint8Array(W*H),labels=new Uint8Array(W*H),pose=Array.from({length:33},()=>[0,0,0,0]);
 for(const [i,p] of Object.entries({11:[115,155],12:[245,155],13:[92,260],14:[268,260],15:[88,335],16:[272,335],23:[145,330],24:[215,330]}))pose[i]=[...p,.99,0];
 for(let y=125;y<=340;y++)for(let x=85;x<=275;x++){const k=y*W+x,mid=x>=126&&x<=234;mask[k]=1;labels[k]=mid?16:12;}
 const body={w:W,h:H,pose,mask,labels,semanticQuality:'native'},t=d.getTorso(body,'front');return {body,t};}
const cut={length:1.07,ease:1,hemEase:1,sleeve:.61,profile:{drop:.45,peak:153,core:100}};
test('regular front fit uses measured source cuff and refuses crops, oversize and side views',()=>{const {body,t}=fixture();const q=d.regularFrontTee(body,t,'front',{category:'T-Shirt'},cut);assert.ok(q);assert.ok(q.sleeve>.41&&q.sleeve<.53);assert.ok(q.length<cut.length);assert.equal(d.regularFrontTee(body,t,'left',{category:'T-Shirt'},cut),null);assert.equal(d.regularFrontTee(body,t,'front',{name:'oversize tee'},cut),null);assert.equal(d.regularFrontTee(body,t,'front',{name:'crop tee'},cut),null);const long=d.regularFrontTee(body,t,'front',{category:'T-Shirt'},{...cut,profile:{...cut.profile,drop:.51}});assert.ok(long.sleeve>q.sleeve+.05)});
test('observed torso ignores a touching arm even when the foreground mask joins them',()=>{const {body,t}=fixture();const radii=d.centralTorsoExtents(body,t,[180,260],[60,60],.6);assert.ok(radii);assert.ok(radii.every(r=>r>=50&&r<=56),radii);const original=d.torsoRows(body,t,'front','tee',{category:'T-Shirt'},cut);const fitted=d.fitRegularTorsoRows(body,t,original,{...cut,length:1.07});assert.equal(fitted.length,original.length);assert.ok(fitted[22][1][0]-fitted[22][0][0]<original[22][1][0]-original[22][0][0]);});
function material(mode){const w=180,h=210,a=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=mode==='smooth'?60:mode==='pattern'?(x%40<20?20:175):60+20*Math.sin((x+y)*.10)+4*Math.cos(x*.70);const p=(y*w+x)*4;let c=x>60&&x<119&&y>65&&y<85?[245,245,245,255]:[v,v,v,x<5||x>w-6?0:255];a.set(c,p)}return {w,h,d:a}}
test('extra fold correction only changes solid creased fabric, preserving alpha, a bright print and a smooth source',()=>{const im=material('folds'),before=im.d.slice(),result=d.reduceFlatTeeCreases(im);assert.ok(result&&result.changed>200);assert.deepEqual(im.d,before);let old=0,newer=0;for(let k=0;k<im.w*im.h;k++){const p=k*4;assert.equal(result.data[p+3],before[p+3]);if(before[p]===245){assert.equal(result.data[p],245);continue;}if(before[p+3]){old+=Math.abs(before[p]-60);newer+=Math.abs(result.data[p]-60)}}assert.ok(newer<old,`${newer} ${old}`);assert.equal(d.reduceFlatTeeCreases(material('smooth')),null);assert.equal(d.reduceFlatTeeCreases(material('pattern')),null)});

test("front/back shoulder repair fills only adjoining upper-body gaps",()=>{
 const {body,t}=fixture(),w=body.w,h=body.h,n=w*h,data=new Uint8ClampedArray(n*4);
 // Deliberately leave 12-pixel shoulder strips, plus a neck opening.
 for(let y=135;y<193;y++)for(let x=112;x<=248;x++){if(y<155&&x>154&&x<206)continue;const k=(y*w+x)*4;data.set([40,46,54,255],k)}
 const orig=data.slice(),im=material("smooth"),layer={data};
 const canvas={getContext:()=>({getImageData:()=>layer,putImageData:()=>{}})};
 body.matte=new Uint8Array(n).fill(255);
 // Mark one shoulder sample as protected hair.
 body.labels[143*w+102]=2;
 const changed=d.repairShoulderCaps(canvas,body,t,im,cut);
 assert(changed>0);assert.equal(data[(143*w+102)*4+3],orig[(143*w+102)*4+3]);assert.equal(data[(140*w+180)*4+3],0);
 for(let i=0;i<n;i++)if(data[i*4+3]!==orig[i*4+3]){assert(body.mask[i]);assert(![1,2,9,13,14,15,17].includes(body.labels[i]));assert(Math.floor(i/w)<=190)}
});
test("local neural shirt merge preserves pants and protected pixels, does not claim unchanged output",()=>{
 const n=900,dst=new Uint8ClampedArray(n*4),seed=new Uint8ClampedArray(n*4),gen=new Uint8ClampedArray(n*4),mask=new Uint8ClampedArray(n*4),labels=new Uint8Array(n);
 for(let i=0;i<n;i++){dst.set([40,50,60,255],i*4);seed.set([40,50,60,255],i*4);gen.set([50,65,75,255],i*4);if(i<400){mask[i*4+3]=255;labels[i]=3}else labels[i]=6}
 labels[50]=1;labels[60]=13;
 const old=dst.slice();assert(d.mergeTopPixels(dst,mask,gen,seed,labels));
 assert.deepEqual(dst.slice(400*4),old.slice(400*4));
 for(const i of [50,60])assert.deepEqual(dst.slice(i*4,i*4+4),old.slice(i*4,i*4+4));
 assert.notDeepEqual(dst.slice(0,4),old.slice(0,4));
 assert(!d.mergeTopPixels(old.slice(),mask,seed,seed,labels));
 const bad=gen.slice();bad.fill(240);assert(!d.mergeTopPixels(old.slice(),mask,bad,seed,labels));
});
