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

test('elapsed time and ETA are based on measured completed work, not fake countdown',()=>{
 let time=100000,call,events=[];
 const co=api.create({fashnReady:()=>true,renderFashn(...a){call=a;return true},cancelTryOn(){}},e=>events.push(e),{setTimer:()=>1,clearTimer(){},now:()=>time});
 const job={view:'front',items:[top],base:pic,parts:[{kind:1,photo:pic}],pose:Array.from({length:33},()=>[.5,.5,1]),startedAt:99000};
 assert(co.begin(job));
 assert.deepEqual(api.clock(events.at(-1),time),{elapsed:1000,remaining:null,percent:null});
 time+=30000;co.progress(call[0],'Modelle prüfen',0,0);
 assert.equal(api.clock(events.at(-1),time).remaining,null);
 co.progress(call[0],'KI berechnet',0,435);
 time+=20000;co.progress(call[0],'KI berechnet',40,435);
 assert.deepEqual(api.clock(events.at(-1),time),{elapsed:51000,remaining:198000,percent:9});
 assert.equal(api.clock(events.at(-1),time+2000).remaining,196000);
 assert.equal(api.clock(events.at(-1),time+430000).remaining,null);
 co.progress(call[0],'Bild prüfen',0,0);
 assert.equal(api.clock(events.at(-1),time).percent,null);
 assert.equal(api.clock(events.at(-1),time).remaining,null);
 assert.equal(api.formatTime(65000),'1:05');
 assert.equal(api.formatTime(3661000),'1:01:01');
});

test('native foreground worker replaces or reattaches instead of being cancelled on redraw',()=>{
 let calls=0,cancels=0,timers=0;
 const co=api.create({fashnReady:()=>true,backgroundFashnSupported:()=>true,renderFashn(){calls++;return true},cancelTryOn(){cancels++}},()=>{},{setTimer:()=>++timers,clearTimer(){}});
 const job={view:'front',items:[top],base:pic,parts:[{kind:1,photo:pic}],pose:Array.from({length:33},()=>[.5,.5,1])};
 assert(co.begin(job));co.detach();assert(co.begin(job));
 assert.equal(calls,2);assert.equal(cancels,0);assert.equal(timers,0);
 co.cancel(true);assert.equal(cancels,1);
});

test('mobile invokes real native model profile; never silently falls back to HD or 2D',()=>{
 const events=[],calls=[];const bridge={fashnReady:()=>true,renderFashn(){throw Error("legacy")},renderFashnProfile(...a){calls.push(a);return true},cancelTryOn(){}};
 const co=api.create(bridge,e=>events.push(e),{setTimer:()=>1,clearTimer(){}});
 const job={view:'front',items:[top],base:pic,parts:[{kind:1,photo:pic}],pose:Array.from({length:33},()=>[.5,.5,1]),profile:"mobile"};
 assert(co.begin(job));assert.equal(calls[0][8],"mobile");
 assert(co.begin({...job,profile:"hd"}));assert.equal(calls[1][8],"hd");
 assert(!co.begin({...job,profile:"bad"}));assert.equal(calls.length,2);
 const old=api.create({fashnReady:()=>true,renderFashn(){throw Error("must not use HD")},cancelTryOn(){}},()=>{},{setTimer:()=>1,clearTimer(){}});
 assert(!old.begin(job));
});

test('refinement sends registered transparent layers separately from original and product photos',()=>{
 const events=[],calls=[];
 const bridge={fashnReady:()=>true,renderFashn(){throw Error("legacy")},renderFashnProfile(){throw Error("no cold fallback")},renderFashnRefined(...a){calls.push(a);return true},cancelTryOn(){}};
 const co=api.create(bridge,e=>events.push(e),{setTimer:()=>1,clearTimer(){}});
 const seed='data:image/png;base64,BBBB';
 const job={view:'front',items:[top,pants],base:pic,parts:[{kind:2,photo:pic,prior:seed},{kind:1,photo:pic,prior:seed}],pose:Array.from({length:33},()=>[.5,.5,1]),profile:"refine"};
 assert(co.begin(job));assert.equal(calls[0][1],pic);assert.equal(calls[0][2],pic);assert.equal(calls[0][8],seed);assert.equal(calls[0][9],seed);
 assert(!co.begin({...job,parts:[job.parts[0],{kind:1,photo:pic}]}));assert.equal(calls.length,1);assert.equal(events.at(-1).status,'error');
});
test('tab navigation preserves the same preparing/running/finished outfit and accepts late native results',()=>{
 let cancel=0,starts=0,token;
 const manager=api.session(()=>co.cancel());
 const bridge={fashnReady:()=>true,backgroundFashnSupported:()=>true,renderFashn(t){token=t;starts++;return true},cancelTryOn(){cancel++}};
 const co=api.create(bridge,e=>{const s=manager.value();if(s)s.status=e;});
 const ctx=['front',pic,top,pants,'mobile'];
 const job={view:'front',items:[top],base:pic,parts:[{kind:1,photo:pic}],pose:Array.from({length:33},()=>[.5,.5,1])};
 const active=manager.select(ctx);active.status={status:'working'};
 // Navigate before input preparation completed; same outfit remains valid.
 for(const tab of ['closet','outfits','profile','studio']){assert.equal(manager.reconcile(ctx.slice()),active);assert(manager.current(active))}
 assert(co.begin(job));
 co.progress(token,'running out of view',2,10);
 assert.equal(manager.select(ctx.slice()),active);assert.equal(active.status.done,2);
 co.result(token,'done',pic,false,1000);
 assert.equal(manager.select(ctx.slice()).status.status,'done');
 assert.equal(starts,1);assert.equal(cancel,0);
 const next=manager.select(['back',pic,top,pants,'mobile']);assert.notEqual(next,active);assert(!manager.current(active));
 assert.equal(cancel,1);assert(!co.result(token,'stale',pic,false,1));
});
test('explicit retry invalidates old preparation but a board switch alone does not',()=>{
 let cancelled=0;const m=api.session(()=>cancelled++),ctx=['front',pic,top];
 const a=m.select(ctx);assert.equal(m.reconcile(ctx),a);assert.equal(cancelled,0);
 const b=m.select(ctx,true);assert.notEqual(a,b);assert.equal(cancelled,1);assert(!m.current(a));
 m.reconcile(null);assert.equal(m.value(),null);assert.equal(cancelled,2);
});

test('outfit names filter locally, case/accent insensitive with both outfit types',()=>{
 require('../../web/catalog.js');
 const search=globalThis.ClosetteCatalog.filterOutfits;
 const records=[{name:'Grüner Sommer-Look',kind:'photo'},{name:'Sommer Büro',kind:'studio'},{name:'Winter'}];
 assert.deepEqual(search(records,'all','SOMMER'),records.slice(0,2));
 assert.deepEqual(search(records,'photo','gruner look'),[records[0]]);
 assert.deepEqual(search(records,'studio','sommer'),[records[1]]);
 assert.deepEqual(search(records,'all','unknown'),[]);
 assert.deepEqual(search(records,'all',''),records);
});

test('finished preparation is reused only for exact photo, orientation, garment, and mode; cleared on edits',()=>{
 const cache=api.partCache({limit:250,count:2});
 const a={photo:pic,kind:1},b={photo:pic,kind:2};
 const k=['person A','front','shirt A','natural',true];
 cache.put(k,a);assert.equal(cache.get(k),a);
 for(const key of [['person B','front','shirt A','natural',true],['person A','back','shirt A','natural',true],['person A','front','shirt B','natural',true],['person A','front','shirt A','raw',true],['person A','front','shirt A','natural',false]])assert.equal(cache.get(key),null);
 cache.put(['b'],b);cache.get(k);cache.put(['c'],b);assert.equal(cache.get(['b']),null);
 cache.clear();assert.equal(cache.get(k),null);
});
test('body photos expose only front and back without discarding legacy records; all measurements optional for photo fitting',()=>{
 const fs=require('node:fs'),s=fs.readFileSync(require('node:path').join(__dirname,'../../web/app.js'),'utf8');
 assert(s.includes(`body-photo-grid">'+photoStudioViews.map`));
 assert(s.includes(`photo-guide-nav">'+photoStudioViews.map`));
 assert(s.includes('Für die KI-Fotoanprobe nicht erforderlich'));
 assert(s.includes('for(const [key] of views){let photo=validPhoto(p.photos?.[key])'));
});
