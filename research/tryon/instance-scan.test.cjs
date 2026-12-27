const test=require("node:test"),assert=require("node:assert/strict");
global.ClosetteSemanticScan=require("../../web/semantic-scan.js");
const api=require("../../web/instance-scan.js");
const w=120,h=140,rect=(kind,score,x,y,r,b)=>{let labels=new Uint8Array(w*h);for(let yy=y;yy<b;yy++)labels.fill(1,yy*w+x,yy*w+r);return {kind,score,width:w,height:h,labels}};
test("separate trouser legs are joined, not another garment",()=>{
 const items=[rect("trousers",.95,30,30,58,125),rect("trousers",.91,60,30,90,125),rect("short_sleeve_top",.95,20,5,100,28),rect("trousers",.9,105,30,118,125)];
 let r=api.select({items},w,h,[.35,.55],null,"Jogginghose",{strict:true});
 assert.equal(r.method,"native-instance");assert.equal(r.mask[50*w+70],1);assert.equal(r.mask[50*w+110],0);assert.equal(r.mask[20*w+50],0);assert.equal(r.category,"Jogginghose");
});
test("shirt torso and sleeves are joined; distant piece left out",()=>{
 const items=[rect("short_sleeve_top",.96,32,15,88,100),rect("short_sleeve_top",.88,9,24,33,48),rect("short_sleeve_top",.88,87,24,111,48),rect("shorts",.94,40,103,80,138)];
 let r=api.select({items},w,h,[.5,.4],null,"T-Shirt",{strict:true});
 assert.equal(r.mask[35*w+15],1);assert.equal(r.mask[35*w+105],1);assert.equal(r.mask[120*w+50],0);
 assert.equal(api.select({items},w,h,[.5,.4],null,"Jacke",{strict:true}),null);
});
test("point and bounded region must match; unsupported category returns null",()=>{
 const items=[rect("short_sleeve_top",.88,15,20,55,80)];
 assert.equal(api.select({items},w,h,[.9,.9],null,"T-Shirt"),null);
 assert.equal(api.select({items},w,h,[.3,.3],null,"Schuhe",{strict:true}),null);
 const r=api.select({items},w,h,[.3,.3],[[.2,.2],[.4,.4]],"T-Shirt");
 assert.equal(r.mask[25*w+18],0);
});
