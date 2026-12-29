const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
require('../../web/avatar.js');
const {installHumanMesh,blendHuman,renderingShape,buildGeometry}=ClosetteAvatar;
const dir=path.join(__dirname,'../../scripts/avatar-human');
const b64=fs.readdirSync(dir).filter(p=>/^mesh-.*\.b64$/.test(p)).sort().map(p=>fs.readFileSync(path.join(dir,p),'utf8').trim()).join('');
const raw=zlib.gunzipSync(Buffer.from(b64,'base64'));
installHumanMesh(JSON.parse(raw));
const profile=(gender,height,weight,extra={})=>({gender,measures:{height,weight,...extra}});
const at=(rows,y)=>rows.reduce((a,b)=>Math.abs(a[0]-y)<Math.abs(b[0]-y)?a:b);
test('packed anatomical asset hash, shared topology, 18 shape keys',()=>{
 const d=JSON.parse(raw);
 assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),'a66c252e510a0216b83201c4bc9fc0474ffacafba823d4e825da6ef192166d25');
 assert.equal(d.count,13524);assert.equal(d.models.female.length+d.models.male.length,18);
 for(const gender of ['male','female','neutral']){
  const a=blendHuman(profile(gender,175,70));
  assert.equal(a.points.length,d.count*3);assert.ok(a.mesh.every(Number.isFinite));
 }
});
test('weight produces greater torso volume at fixed stature',()=>{
 for(const gender of ['male','female','neutral']){
  const a=blendHuman(profile(gender,175,55)),b=blendHuman(profile(gender,175,110));
  assert.ok(at(b.torso,1.09)[3]>at(a.torso,1.09)[3]);
  assert.ok(at(b.torso,1.09)[4]>at(a.torso,1.09)[4]);
  assert.ok(at(b.legs,.61)[3]>at(a.legs,.61)[3]);
 }
});
test('height changes physical scale, chest and waist measurements change shape',()=>{
 assert.ok(renderingShape(profile('male',188,75)).height>renderingShape(profile('male',157,75)).height);
 const a=blendHuman(profile('male',180,80,{waist:75,chest:105})),b=blendHuman(profile('male',180,80,{waist:104,chest:105}));
 assert.ok(at(b.torso,1.09)[3]>at(a.torso,1.09)[3]);
});
test('all supported garments render on diverse bodies',()=>{
 for(const s of [profile('female',155,52),profile('male',188,88),profile('neutral',175,110)]){
  for(const [slot,kinds] of Object.entries({top:['tee','tank','bra','long','jacket','dress','jumpsuit'],bottom:['short','pants','skirt'],shoes:['shoes'],socks:['sock']})){
   for(const kind of kinds){const g=buildGeometry(.5,s.gender,{...s,garments:{[slot]:{kind,color:'#334455'}}});assert.ok(g.length>1000&&g.length%30===0&&g.every(Number.isFinite),[s.gender,slot,kind].join('/'))}
  }
 }
});
