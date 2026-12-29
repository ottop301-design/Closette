const {test}=require('node:test'),assert=require('node:assert/strict'),{createCanvas,Image}=require('@napi-rs/canvas');
globalThis.Image=Image;globalThis.document={createElement:()=>createCanvas(2,2)};
require('../../web/photo-tryon.js');
const w=320,h=480;
function person(color,transparent){const c=createCanvas(w,h),g=c.getContext('2d');if(!transparent){g.fillStyle='#efece6';g.fillRect(0,0,w,h)}
 g.fillStyle='#999999';g.beginPath();g.ellipse(160,63,26,38,0,0,Math.PI*2);g.fill();
 g.fillStyle=color;g.fillRect(112,100,96,164);g.fillRect(89,112,23,108);g.fillRect(208,112,23,108);
 g.fillStyle='#3d5164';g.fillRect(120,264,37,170);g.fillRect(163,264,37,170);
 return c.toDataURL('image/png')}
const landmarks=Array.from({length:33},()=>[.5,.5,.95]);
for(const [i,x,y] of [[11,112,111],[12,208,111],[13,99,160],[14,220,160],[15,99,215],[16,220,215],[23,125,258],[24,195,258],[25,137,345],[26,183,345],[27,137,430],[28,183,430]])landmarks[i]=[x/w,y/h,.95];
let mattes=0,poses=0;
globalThis.ClosetteGarmentAI={personMask:async c=>{const mask=new Uint8Array(c.width*c.height);for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const X=x/c.width*w,Y=y/c.height*h;if((X-160)**2/26**2+(Y-63)**2/38**2<1||X>=89&&X<=231&&Y>=100&&Y<=220||X>=112&&X<=208&&Y>=100&&Y<=264||X>=120&&X<=200&&Y>=264&&Y<=434)mask[y*c.width+x]=1}return {mask,skin:new Float32Array(mask.length),classes:Uint8Array.from(mask,x=>x?3:0)}},personMatte:()=>{mattes++;throw Error('Native result already has alpha!')}};
globalThis.ClosetteGarmentFit={bodyCandidates:async()=>{poses++;return [landmarks]}};
test('native cutout is shown without blending old clothes or repeating segmentation',async()=>{
 const source=person('#c83232',false),generated=person('#287c40',true);
 const a=await ClosettePhotoFit.analyzePose(source,'front'),b=await ClosettePhotoFit.analyzePose(source,'front');assert.equal(a,b);assert.equal(poses,1);
 const result=await ClosettePhotoFit.fashnResult({source,view:'front'},generated);assert.ok(result?.studio);assert.equal(result.generatedMatte,true);assert.equal(mattes,0);assert.equal(poses,1);
 const c=result.canvas,d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
 let red=0,green=0;for(let i=0;i<d.length;i+=4){if(d[i]>130&&d[i]>2*d[i+1])red++;if(d[i+1]>d[i]*1.8&&d[i+1]>d[i+2]*1.35)green++}
 assert.ok(green>1000);assert.equal(red,0);
});
