import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createImageCache, createTryOnCoordinator } from './coordinator.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// Synthetic Blob fixtures exercise orchestration; they are NOT rendered photos.
const image = value => new Blob([value], { type: 'image/png' });
const person = image('person');
const top = { category: 'shirt', image: image('shirt') };
const pants = { category: 'pants', image: image('pants') };
const coat = { category: 'jacket', image: image('jacket') };
const shoe = { category: 'shoes', image: image('shoes') };
const job = (garments = [pants, top, coat, shoe], view = 'front') => ({ person, garments, view });
function engine(render) {
  return { revision: 'test-engine-1', supports: j => !j.garments.some(g => g.category === 'unsupported'), render };
}
const submit = (coordinator, j) => coordinator.request(j).result;

test('complete four-layer outfit cache, content-based not object identity', async () => {
  let calls = 0;
  const c = createTryOnCoordinator({ engine: engine(async j => {
    calls++; return image(j.garments.map(g => g.category).join(','));
  }), settleMs: 0 });
  const a = await submit(c, job());
  assert.equal(a.status, 'ready');
  assert.equal(await a.image.text(), 'pants,shirt,jacket,shoes');
  const cloned = { ...job(), person: image('person'), garments: job().garments.map(g => ({
    ...g, image: image(g.category === 'shirt' ? 'shirt' : g.category)
  })) };
  const b = await submit(c, cloned);
  assert.equal(b.cached, true);
  assert.equal(b.key, a.key);
  assert.equal(calls, 1);
  assert.ok(b.elapsedMs < 100);
});

test('different item bytes, body, view, layer order, fit settings and model revision miss cache', async () => {
  let count = 0;
  const cache = createImageCache();
  const e = engine(async () => image(String(++count)));
  const c = createTryOnCoordinator({ engine: e, cache, settleMs: 0 });
  const base = await submit(c, job());
  for (const j of [
    job([pants, {...top, image: image('new shirt')}, coat, shoe]),
    {...job(), person: image('other person')},
    job(undefined, 'back'),
    job([top, pants, coat, shoe]),
    job([pants, {...top, settings: { scale: 1.1 }}, coat, shoe]),
    {...job(), settings: { seed: 1 }}
  ]) {
    const r = await submit(c, j);
    assert.equal(r.cached, false);
    assert.notEqual(r.key, base.key);
  }
  const next = createTryOnCoordinator({ engine: {...e, revision: 'changed'}, cache, settleMs: 0 });
  assert.equal((await submit(next, job())).cached, false);
  assert.equal(count, 8);
});

test('rapid swipes replace pending jobs and never overlap an uncooperative renderer', async () => {
  let active = 0, max = 0;
  const invoked = [];
  let started;
  const begin = new Promise(resolve => { started = resolve; });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const c = createTryOnCoordinator({ engine: engine(async (j, ctx) => {
    active++; max = Math.max(max, active); invoked.push(j.garments[0].category);
    if (invoked.length === 1) {
      started(); await gate; assert.equal(ctx.signal.aborted, true);
    }
    active--; return image(invoked.at(-1));
  }), settleMs: 5 });
  const first = c.request(job([top]));
  await begin;
  const swaps = [];
  for (let i=0;i<30;i++) swaps.push(c.request(job([i%2 ? pants : coat])));
  const last = c.request(job([shoe]));
  assert.equal((await first.result).status, 'superseded');
  assert.ok((await Promise.all(swaps.map(s => s.result))).every(r => r.status === 'superseded'));
  await sleep(20);
  assert.equal(invoked.length, 1);
  release();
  const r = await last.result;
  assert.equal(r.status, 'ready');
  assert.equal(await r.image.text(), 'shoes');
  assert.ok(c.isCurrent(last.id));
  assert.ok(!c.isCurrent(first.id));
  assert.deepEqual(invoked, ['shirt', 'shoes']);
  assert.equal(max, 1);
  assert.equal(c.stats().entries, 1);
});

test('cached four-layer outfit can be displayed during a different running inference', async () => {
  let unblock, signalStarted;
  const gate = new Promise(resolve => { unblock = resolve; });
  const began = new Promise(resolve => { signalStarted = resolve; });
  let calls = 0;
  const c = createTryOnCoordinator({ engine: engine(async () => {
    if (++calls === 2) { signalStarted(); await gate; }
    return image('output-' + calls);
  }), settleMs: 0 });
  await submit(c, job());
  const running = c.request(job([top]));
  await began;
  const r = await submit(c, job());
  assert.equal(r.cached, true);
  assert.equal(await r.image.text(), 'output-1');
  assert.equal((await running.result).status, 'superseded');
  unblock();
  await sleep(5);
  assert.equal(c.stats().entries, 1);
});

test('deadline gives timeout; late renderer cannot fill cache or start parallel inference', async () => {
  let release, entered;
  const gate = new Promise(resolve => { release = resolve; });
  const began = new Promise(resolve => { entered = resolve; });
  let count = 0;
  const c = createTryOnCoordinator({ engine: engine(async (j,ctx) => {
    count++; entered(); await gate; assert.equal(ctx.signal.aborted,true); return image('late');
  }), deadlineMs: 45, settleMs: 0 });
  const a = c.request(job([top]));
  await began;
  const first = await a.result;
  assert.equal(first.status, 'timeout');
  const b = await submit(c, job([pants]));
  assert.equal(b.status, 'timeout');
  assert.equal(count, 1);
  release();
  await sleep(5);
  assert.equal(c.stats().entries, 0);
});

test('clear cancels and prevents late private images from being cached', async () => {
  let release, entered;
  const gate = new Promise(resolve => { release = resolve; });
  const began = new Promise(resolve => { entered = resolve; });
  const c = createTryOnCoordinator({ engine: engine(async () => { entered(); await gate; return image('late'); }), settleMs: 0 });
  const a = c.request(job());
  await began;
  c.clear(); release();
  assert.equal((await a.result).status, 'superseded');
  await sleep(5);
  assert.equal(c.stats().bytes, 0);
  assert.ok(!c.isCurrent(a.id));
});

test('unsupported items and invalid outputs are not disguised as successful anprobe', async () => {
  const c = createTryOnCoordinator({ engine: engine(async () => image('')), settleMs: 0 });
  assert.equal((await submit(c, job([{category: 'unsupported', image: image('x')}]))).status, 'unsupported');
  assert.equal((await submit(c, job())).status, 'error');
  assert.equal(c.stats().entries, 0);
});

test('memory-bounded LRU eviction and no oversized images', () => {
  const cache = createImageCache({maxBytes: 6, maxEntries: 2});
  cache.put('a', image('aaa')); cache.put('b', image('bbb')); cache.get('a');
  cache.put('c', image('ccc'));
  assert.ok(cache.get('a')); assert.equal(cache.get('b'), undefined); assert.ok(cache.get('c'));
  cache.put('large', image('1234567'));
  assert.equal(cache.get('large'), undefined);
  assert.deepEqual(cache.stats(), { entries: 2, bytes: 6 });
  cache.clear(); assert.deepEqual(cache.stats(), {entries:0, bytes:0});
});

test('selection settings are immutable snapshots at request time', async () => {
  const settings = { nested: { offset: 1 } };
  const c = createTryOnCoordinator({ engine: engine(async j => image(String(j.settings.nested.offset))), settleMs: 5 });
  const a = c.request({...job(),settings});
  settings.nested.offset = 9;
  const r = await a.result;
  assert.equal(await r.image.text(), '1');
});

test('quality-first allows 90 second generation, keeps separate cache from fast mode', async () => {
  const cache=createImageCache();let count=0;
  const e=engine(async(j,ctx)=>{count++;return image(ctx.mode)});
  const balanced=createTryOnCoordinator({engine:e,cache,settleMs:0});
  const quality=createTryOnCoordinator({engine:e,cache,mode:"quality-first",settleMs:0});
  assert.equal(await (await submit(balanced,job())).image.text(),"balanced");
  assert.equal(await (await submit(quality,job())).image.text(),"quality-first");
  assert.equal((await submit(quality,job())).cached,true);
  assert.equal(count,2);
  assert.throws(()=>createTryOnCoordinator({engine:e,mode:"balanced",deadlineMs:90000}));
  assert.throws(()=>createTryOnCoordinator({engine:e,mode:"quality-first",deadlineMs:90001}));
});

test('progress is measured in actual steps and stale callbacks cannot update the new selection', async () => {
  let gateResolve,entered;const gate=new Promise(r=>gateResolve=r),started=new Promise(r=>entered=r);
  let count=0;const progress1=[],progress2=[];
  const c=createTryOnCoordinator({mode:"quality-first",engine:engine(async(j,ctx)=>{
    if(++count===1){ctx.reportProgress({completed:1,total:8});entered();await gate;
      ctx.reportProgress({completed:8,total:8});
    }else{
      ctx.reportProgress({completed:2,total:8});
      ctx.reportProgress({completed:1,total:8}); // regression
      ctx.reportProgress({completed:9,total:8}); // invalid
      ctx.reportProgress({completed:8,total:8});
    }
    return image("ready");
  }),settleMs:0});
  const a=c.request(job([top]),{onProgress:p=>progress1.push(p.completed)});
  await started;
  const b=c.request(job([pants]),{onProgress:p=>progress2.push(p.completed)});
  assert.equal((await a.result).status,"superseded");gateResolve();
  assert.equal((await b.result).status,"ready");
  assert.deepEqual(progress1,[1]);assert.deepEqual(progress2,[2,8]);
});
