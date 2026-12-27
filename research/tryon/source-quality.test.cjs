const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("fs"),path=require("path"),vm=require("vm");
const code=fs.readFileSync(path.join(__dirname,"../../web/photo-tryon.js"),"utf8");
// Tiny in-memory pixel surface: enough to test the foreground extractor
// without browser or native model dependencies. No image content is external.
class Canvas{
 constructor(){this.width=2;this.height=2;this.buffer=null}
 getContext(){const c=this;const pixels=()=>c.buffer??=new Uint8ClampedArray(c.width*c.height*4);return {
 createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4),width:w,height:h}),
 putImageData(im){c.buffer=Uint8ClampedArray.from(im.data)},
 getImageData(){return {data:pixels().slice()}},
 drawImage(src,...args){
  if(args.length!==8)throw Error("unexpected drawImage");const [sx,sy,sw,sh,dx,dy,dw,dh]=args,source=src.buffer,target=pixels();
  for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){const a=(Math.floor(sy+y*sh/dh)*src.width+Math.floor(sx+x*sw/dw))*4,b=((y+dy)*c.width+x+dx)*4;target.set(source.subarray(a,a+4),b)}
 }
 }}
}
const ctx=vm.createContext({console,Uint8Array,Uint8ClampedArray,Uint32Array,Int32Array,Float32Array,Float64Array,Math,Promise,Map,WeakMap,document:{createElement:()=>new Canvas()}});
vm.runInContext(code,ctx);const d=ctx.ClosettePhotoFit.diagnostics;
function img(w,h,fn){const data=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set(fn(x,y),(y*w+x)*4);return {w,h,d:data}}
function tee(h,drop=.42){const w=120;return img(w,h,(x,y)=>{const a=y>=3&&y<h-3&&(y<h*drop?x>=6&&x<114:x>=26&&x<94);return a?[35,73,125,255]:[0,0,0,0]})}
test("a legacy transparent garment is real without any saved useCutout flag",()=>{
 const a=tee(100);assert(d.hasForeground(a));assert(d.alphaInfo(a).valid);
 assert(!d.hasForeground(img(100,120,()=>[20,40,50,255])));
});
test("uniform flat-lay recovery preserves opaque garment RGB and logo",()=>{
 const a=img(180,200,(x,y)=>{const garment=y>=28&&y<174&&(y<85?x>=25&&x<155:x>=51&&x<129);if(!garment)return [234,229,220,255];return x>65&&x<112&&y>65&&y<80?[242,242,242,255]:[20,74,108,255]});
 const out=d.flatForeground(a);assert(out);assert.equal(out.w,130);assert.equal(out.h,146);
 const q=((70-28)*out.w+(80-25))*4;assert.deepEqual(Array.from(out.d.slice(q,q+4)),[242,242,242,255]);
 const cloth=((120-28)*out.w+60-25)*4;assert.deepEqual(Array.from(out.d.slice(cloth,cloth+4)),[20,74,108,255]);
});
test("unknown/cluttered background and all background never produce a fabricated foreground",()=>{
 assert.equal(d.flatForeground(img(100,120,(x,y)=>[(x+y)%90*2,(x*3+y*2)%256,90,255])),null);
 assert.equal(d.flatForeground(img(100,120,()=>[234,229,220,255])),null);
});
test("true top length and sleeve change with the photographed silhouette",()=>{
 const full=d.measureTopCut(tee(105,.46),"tee",{category:"T-Shirt"}),short=d.measureTopCut(tee(74,.36),"tee",{category:"T-Shirt"}),cropped=d.measureTopCut(tee(74,.36),"tee",{category:"T-Shirt",name:"Crop T-Shirt"});
 assert(full.length>short.length+.16);assert(full.sleeve>short.sleeve+.05);assert(cropped.length<=.77);
});
test("a skirt hem and length are measured independently from an old reference",()=>{
 const skirt=(h,end)=>img(120,h,(x,y)=>{const half=24+(end-24)*y/h;return Math.abs(x-60)<=half?[90,100,116,255]:[0,0,0,0]});
 const mini=d.measureBottomCut(skirt(37,34),"skirt",{category:"Rock",name:"Minirock"}),maxi=d.measureBottomCut(skirt(160,58),"skirt",{category:"Rock",name:"Maxirock"});
 assert(maxi.length>mini.length+.9);assert(maxi.flare>mini.flare);
});
test("matching garment masks may adopt real boundaries; different lengths cannot",()=>{
 const w=120,h=220,labels=new Uint8Array(w*h),full=new Uint8ClampedArray(w*h*4),crop=full.slice();
 for(let y=30;y<130;y++)for(let x=32;x<90;x++){labels[y*w+x]=3;full[(y*w+x)*4+3]=255;if(y<91)crop[(y*w+x)*4+3]=255}
 assert(d.matchingReference(labels,full,w,h,3));assert(!d.matchingReference(labels,crop,w,h,3));
});
test("native masks that do not agree with the person are rejected",()=>{
 const w=100,h=150,mask=new Uint8Array(w*h),labels=new Uint8Array(w*h),bad=new Uint8Array(w*h);
 for(let y=15;y<140;y++)for(let x=24;x<76;x++){mask[y*w+x]=1;labels[y*w+x]=3}
 bad.fill(3,0,w*15);assert(d.alignedSemantic(labels,mask,w,h));assert(!d.alignedSemantic(bad,mask,w,h));
});
test("face, long hair and overlapping hands remain original, other cloth untouched",()=>{
 const w=30,h=30,labels=new Uint8Array(w*h).fill(3),data=new Uint8ClampedArray(w*h*4).fill(255);
 for(let y=2;y<8;y++)for(let x=7;x<25;x++)labels[y*w+x]=y<6?1:2;
 for(let y=13;y<18;y++)for(let x=5;x<11;x++)labels[y*w+x]=2;
 for(let y=20;y<25;y++)for(let x=15;x<22;x++)labels[y*w+x]=13;
 const a=(x,y)=>data[(y*w+x)*4+3];assert(d.preserveOccluders(data,w,h,labels,[{category:"T-Shirt"}])>0);
 assert.equal(a(14,4),0);assert.equal(a(8,15),0);assert.equal(a(18,22),0);assert.equal(a(15,13),255);
});
test("fallback multiclass pose labels still preserve real face and hair",()=>{
 const w=120,h=240,mask=new Uint8Array(w*h).fill(1),classes=new Uint8Array(w*h).fill(3),pose=Array.from({length:33},()=>[60,32,0,0]);
 for(const [i,x,y] of [[11,38,51],[12,82,51],[13,30,87],[14,90,87],[15,26,118],[16,94,118],[23,45,114],[24,75,114],[25,44,165],[26,77,165],[27,43,211],[28,78,211]])pose[i]=[x,y,.98,0];
 classes[22*w+60]=1;classes[30*w+45]=2;classes[120*w+26]=12;
 const out=d.coarseSemantic(classes,w,h,pose,mask);assert(out);assert.equal(out[22*w+60],1);assert.equal(out[30*w+45],2);assert.equal(out[75*w+60],3);assert.equal(out[164*w+60],6);assert.equal(out[120*w+26],13);
});
