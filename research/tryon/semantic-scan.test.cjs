const test=require("node:test"),assert=require("node:assert/strict");
const S=require("../../web/semantic-scan.js");
const w=120,h=180;
function fixture(){
 const labels=new Uint8Array(w*h),fill=(id,l,t,r,b)=>{for(let y=t;y<b;y++)labels.fill(id,y*w+l,y*w+r)};
 fill(3,30,30,90,75);fill(6,42,75,78,140);fill(6,38,100,54,151);fill(6,66,100,82,151);
 fill(12,21,50,31,104);fill(13,20,104,30,116);fill(1,48,8,72,28);fill(15,35,151,53,165);fill(15,67,151,85,165);fill(8,92,42,115,90);
 fill(0,53,31,67,37);return {width:w,height:h,labels}
}
test("a patterned top preserves the real neckline and never absorbs hands, pants or background",()=>{
 const f=fixture(),a=S.select(f,w,h,[.5,.30],null,"T-Shirt",{strict:true});
 assert.equal(a.label,3);assert.ok(a.mask.reduce((x,y)=>x+y)>2300);
 for(let i=0;i<a.mask.length;i++)assert.equal(!!a.mask[i],f.labels[i]===3);
});
test("separates all visible class proposals, including both shoes",()=>{
 const f=fixture(),r=S.regions(f);assert.deepEqual(r.map(x=>x.id),["top","bottom","bag","shoe"]);const union=new Uint8Array(w*h);
 for(let x of r){const a=S.select(f,w,h,x.seed,null,x.category,{label:x.label,strict:true});for(let i=0;i<union.length;i++){assert.ok(!union[i]||!a.mask[i]);union[i]|=a.mask[i];}}
 assert.equal(union.reduce((a,b)=>a+b),f.labels.filter(x=>[3,6,8,15].includes(x)).length)
});
test("no category drift on explicit user selection",()=>{assert.throws(()=>S.select(fixture(),w,h,[.5,.30],null,"Jeans",{strict:true}),/kein passendes/);});
test("manual box never expands outside its coordinates",()=>{const a=S.select(fixture(),w,h,[.55,.30],[[.4,.15],[.65,.4]],"T-Shirt",{strict:true});for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(a.mask[y*w+x])assert.ok(x>=48&&x<78&&y>=27&&y<72)});
test("scaled labels use original image coordinates",()=>{const f=fixture(),a=S.select(f,w*2,h*2,[.5,.30],null,"T-Shirt",{strict:true});assert.equal(a.mask.reduce((x,y)=>x+y),4*f.labels.filter(v=>v===3).length)});
test("reject malformed model outputs",()=>{assert.throws(()=>S.decode("AAAA",20,20));assert.throws(()=>S.decode(Buffer.alloc(100,19).toString("base64"),10,10));});
test("one native request per photo, reject stale replies, local memory cache",async()=>{
 const p="data:image/jpeg;base64,AAAA",f=fixture();let sent=0,token;
 const bridge={garmentParserReady:()=>true,scanGarmentMap:(t,photo)=>{assert.equal(photo,p);token=t;sent++;return true}};
 const a=S.request(p,bridge),b=S.request(p,bridge);assert.equal(a,b);
 S.receive("wrong","",Buffer.from(f.labels).toString("base64"),w,h,40);
 S.receive(token,"",Buffer.from(f.labels).toString("base64"),w,h,50);
 assert.equal((await a).elapsed,50);assert.equal((await S.request(p,bridge)).labels[30*w+30],3);assert.equal(sent,1);S.clear();
});
test("old APK gracefully reports unavailable",async()=>assert.equal(await S.request("data:image/jpeg;base64,AAAA",{}),null));

test("RLE native bridge transfers long masks losslessly and rejects corrupt runs",()=>{
 const bytes=Buffer.from([0,255,255,0,0,1,3,0,64]),encoded="rle:"+bytes.toString("base64");
 const a=S.decode(encoded,320,205);assert.equal(a.labels.length,65600);assert.equal(a.labels[65535],0);assert.equal(a.labels[65536],3);assert.equal(a.labels.at(-1),3);
 assert.throws(()=>S.decode("rle:"+Buffer.from([3,0,0]).toString("base64"),2,2));
 assert.throws(()=>S.decode("rle:"+Buffer.from([3,0,5]).toString("base64"),2,2));
});
