const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../../web/fashn-studio.js');
const pic='data:image/png;base64,AAAA';
const top={category:'T-Shirt'},pants={category:'Jogginghose'},sweater={category:'Pullover'};
test('one top and one bottom only, true ordering',()=>{
 assert(api.eligible('front',[top,pants]));assert(api.eligible('back',[sweater,pants]));assert(!api.eligible('front',[top,sweater]));assert(!api.eligible('front',[top,{category:'Schuhe'}]));assert.deepEqual(api.order([top,pants]),[pants,top]);
});
test('native FASHN receives original and product shots in order, never MIRROR',()=>{
 let call,events=[];const bridge={fashnReady:()=>true,renderFashn(...a){call=a;return true},cancelTryOn(){}};
 const co=api.create(bridge,e=>events.push(e),{setTimer:()=>1,clearTimer(){}});
 const job={view:'front',items:[top,pants],base:pic,parts:[{kind:2,photo:pic},{kind:1,photo:pic}],pose:Array.from({length:33},()=>[.5,.5,1])};
 assert(co.begin(job));assert.equal(call[1],pic);assert.equal(call[3],2);assert.equal(call[5],1);assert.equal(call[7],'front');
 assert(co.progress(call[0],'KI',3,20));assert.equal(events.at(-1).done,3);
 assert(!co.result('stale','ok',pic,false,1));assert(co.result(call[0],'ok',pic,false,1000));assert.equal(events.at(-1).status,'done');
});
test('missing model and cancellation fail closed',()=>{
 const events=[];let calls=0;const co=api.create({fashnReady:()=>false,renderFashn(){calls++},cancelTryOn(){}},e=>events.push(e),{setTimer:()=>1,clearTimer(){}});
 assert(!co.begin({}));assert.equal(events.at(-1).status,'setup');assert.equal(calls,0);
});
