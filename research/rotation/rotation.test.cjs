const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
require('../../web/avatar.js');require('../../web/photo-tryon.js');
const fashn=require('../../web/fashn-studio.js'),dir=path.join(__dirname,'../../scripts/avatar-human');
const model=JSON.parse(zlib.gunzipSync(Buffer.from(fs.readdirSync(dir).filter(p=>/^mesh-.*\.b64$/.test(p)).sort().map(p=>fs.readFileSync(path.join(dir,p),'utf8').trim()).join(''),'base64')));
ClosetteAvatar.installHumanMesh(model);
function components(g,predicate){
 const nodes=new Map();
 function find(x){let p=nodes.get(x);if(p===x)return x;let r=find(p);nodes.set(x,r);return r}
 for(let i=0;i<g.length;i+=30){if(!predicate(g[i+9]))continue;const ks=[i,i+10,i+20].map(j=>[g[j],g[j+1],g[j+2]].map(n=>n.toFixed(5)).join(','));for(const q of ks)if(!nodes.has(q))nodes.set(q,q);nodes.set(find(ks[1]),find(ks[0]));nodes.set(find(ks[2]),find(ks[0]))}
 return new Set([...nodes.keys()].map(find)).size;
}
const profiles=[{gender:'female',measures:{height:164,weight:55}},{gender:'male',measures:{height:183,weight:88}},{gender:'male',measures:{height:172,weight:112}}];
test('connected anatomically fitted T-shirts and trousers across body shapes',()=>{
 for(const profile of profiles){
  const g=ClosetteAvatar.buildGeometry(.73,profile.gender,{...profile,garments:{top:{kind:'tee'},bottom:{kind:'pants'}}});
  assert.equal(components(g,tag=>tag>=3&&tag<3.5),1);assert.equal(components(g,tag=>tag===4),1);
  const a=ClosetteAvatar.materialCoordinates();assert.equal(a.length,g.length/10*4);assert.ok(a.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
 }
});
test('photo-derived torso proportions and rise alter the clothing fit',()=>{
 const p=profiles[1],short={kind:'tee',shapeHint:{bodyAspect:.8}},long={kind:'tee',shapeHint:{bodyAspect:2}};
 assert.ok(ClosetteAvatar.topHem(long)<ClosetteAvatar.topHem(short));
 const shape=ClosetteAvatar.blendHuman(p),low=ClosetteAvatar.bottomCoverage(shape,{kind:'pants',shapeHint:{rise:.19}}),high=ClosetteAvatar.bottomCoverage(shape,{kind:'pants',shapeHint:{rise:.43}});
 assert.ok(high(0,1.05,0,0)>low(0,1.05,0,0));
});
test('completed results reuse exact local outfit, not other photos or views',()=>{
 let cancelled=0;const s=fashn.session(()=>cancelled++);
 const front=['front','person-A','shirt-1'],back=['back','person-A','shirt-1'],other=['front','person-B','shirt-1'];
 let a=s.select(front);a.preview='ready';a.status={status:'done'};a.result={canvas:{width:50,height:80}};a.source='person-A';s.remember(a);
 let b=s.select(back);assert.equal(b.restored,undefined);b.status={status:'working'};
 assert.equal(s.select(front).restored,true);assert.equal(cancelled,1);
 assert.equal(s.select(other).restored,undefined);assert.equal(s.select(front,true).restored,undefined);
 s.clearCompleted();s.invalidate();assert.equal(s.select(front).restored,undefined);
});
test('warm start rejected when old clothes remain in interior',()=>{
 const w=100,h=100,labels=new Uint8Array(w*h),alpha=new Uint8ClampedArray(w*h*4);
 for(let y=10;y<90;y++)for(let x=10;x<90;x++){labels[y*w+x]=3;alpha[(y*w+x)*4+3]=255}
 assert.equal(ClosettePhotoFit.diagnostics.compatibleSeed(labels,alpha,w,h,1),true);
 for(let y=10;y<50;y++)for(let x=10;x<40;x++)alpha[(y*w+x)*4+3]=0;
 assert.equal(ClosettePhotoFit.diagnostics.compatibleSeed(labels,alpha,w,h,1),false);
});
test('model bridge retains both high quality and mobile profiles, and rejects incorrect shape',()=>{
 const photo='data:image/png;base64,AAAA',calls=[];
 const bridge={fashnReady:()=>true,renderFashn:()=>true,renderFashnProfile:(...args)=>{calls.push(args.at(-1));return true},renderFashnRefined:()=>true,cancelTryOn:()=>{}};
 const api=fashn.create(bridge,()=>{}, {setTimer:()=>0,clearTimer:()=>{}});
 const items=[{category:'T-Shirt'}],parts=[{photo,kind:1}],pose=Array.from({length:33},()=>[.5,.5,1]);
 assert.equal(api.begin({view:'front',base:photo,items,parts,pose,profile:'mobile'}),true);
 api.cancel();assert.equal(api.begin({view:'front',base:photo,items,parts,pose,profile:'hd'}),true);api.cancel();assert.deepEqual(calls,['mobile','hd']);
 assert.equal(api.begin({view:'front',base:photo,items,parts,pose,profile:'refine'}),false);
});
