const test=require("node:test");
const assert=require("node:assert/strict");
const {eligible,decide,create}=require("../../web/studio-neural.js");
const photo="data:image/jpeg;base64,AAAA",cutout="data:image/png;base64,BBBB",webp="data:image/webp;base64,CCCC",bridge={renderTryOn:()=>true,getTryOnModelCount:()=>4};
const item={category:"T-Shirt",cutout,captureMode:"flat",photo};
const query={view:"front",items:[item],base:photo,bridge};
test("local cutout, including WebP, or saved photo is accepted",()=>{assert.equal(decide(query).garment,cutout);assert.equal(decide({...query,items:[{...item,cutout:webp}]}).garment,webp);assert.equal(decide({...query,items:[{...item,cutout:""}]}).garment,photo)});
test("rear / pants alone / unsupported layering use independent preview",()=>{assert.equal(decide({...query,view:"back"}).status,"unsupported");assert.equal(decide({...query,items:[{...item,category:"Jogginghose"}]}).status,"unsupported");assert.equal(decide({...query,items:[item,{category:"Jacke"}]}).status,"unsupported")});
test("no native or models produces setup; no external image URLs",()=>{assert.equal(decide({...query,bridge:{}}).status,"native");assert.equal(decide({...query,bridge:{...bridge,getTryOnModelCount:()=>3}}).status,"setup");assert.equal(decide({...query,base:"https://example.com/image.jpg"}).status,"base")});
test("rerender does not cancel identical in-flight selection; successful image replay",()=>{const calls=[],states=[],b={...bridge,renderTryOn:(...args)=>{calls.push(args);return true},cancelTryOn:()=>{}};const c=create(b,r=>states.push(r));c.begin(query);c.begin(query);assert.equal(calls.length,1);assert(c.result(calls[0][0],"result",photo,false,40));c.begin(query);assert.equal(calls.length,1);assert.equal(states.at(-1).status,"done");c.cancel(true)});
test("latest selection wins and no stale or invalid result is shown",()=>{const calls=[],states=[],b={...bridge,renderTryOn:(...args)=>{calls.push(args);return true},cancelTryOn:()=>{}};const c=create(b,r=>states.push(r));c.begin(query);c.begin({...query,items:[{...item,cutout:webp}]});assert.equal(c.result(calls[0][0],"old",photo,false,10),false);assert.equal(c.result(calls[1][0],"new",photo,false,40),true);c.begin(query);c.cancel(true);assert.equal(c.result(calls[2][0],"stale",photo,false,50),false);c.begin(query);assert.equal(c.result(calls[3][0],"failed",null,false,1),true);assert.equal(states.at(-1).status,"error");c.cancel(true)});
test("timeout exposes retry, no repeated native call on rerender",()=>{const states=[],calls=[];let tick;const c=create({...bridge,renderTryOn:(...args)=>{calls.push(args);return true}},i=>states.push(i),{setTimer:f=>{tick=f;return 1},clearTimer:()=>{}});c.begin(query);tick();assert.equal(states.at(-1).status,"error");assert(!c.result(calls[0][0],"late",photo,false,1));c.begin(query);assert.equal(calls.length,1);c.begin(query,{retry:true});assert.equal(calls.length,2);c.cancel(true)});

test("HD may send a locally dressed top seed plus a true cutout for a tee and pants",()=>{
 const pants={id:"pants",category:"Jogginghose",photo};
 const items=[pants,item];assert(eligible("front",items));assert(!eligible("back",items));
 assert(!eligible("front",[pants,item,{category:"Jacke"}]));
 const d=decide({view:"front",items,base:webp,garment:cutout,bridge});assert.equal(d.status,"ready");assert.equal(d.base,webp);assert.equal(d.garment,cutout);assert.equal(d.category,"T-Shirt");
 const calls=[],states=[],c=create({...bridge,renderTryOn:(...a)=>{calls.push(a);return true}},i=>states.push(i));
 c.begin({view:"front",items,base:webp,garment:cutout});assert.equal(calls.length,1);assert.deepEqual(calls[0].slice(1),[webp,cutout,"front","T-Shirt"]);c.cancel(true);
});
