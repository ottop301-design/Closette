const {test}=require('node:test'),assert=require('node:assert/strict');
require('../../web/avatar.js');require('../../web/garment-fit.js');
const {buildGeometry,topHem}=ClosetteAvatar;
test('standard shirt overlaps waistband; intentional crop stays cropped',()=>{
 assert.ok(topHem({kind:'tee'},1)<1.02);
 assert.ok(topHem({kind:'long'},1)<1.02);
 assert.ok(topHem({kind:'jacket'},1)<.99);
 assert.ok(topHem({kind:'tee',style:'Crop-Top'},1)>1.03);
});
test('explicit sleeveless name corrects mislabeled sweatshirt without changing stored category',()=>{
 assert.equal(ClosetteGarmentFit.expectedKind({category:'Sweatshirt',name:'Trägershirt'}),'tank');
 assert.equal(ClosetteGarmentFit.expectedKind({category:'Sweatshirt',name:'Trägershirt',form3d:'long'}),'long');
});
test('all supported garment kinds produce finite geometry',()=>{
 for(const gender of ['male','female','neutral'])
 for(const [slot,kinds] of Object.entries({top:['tee','tank','bra','long','jacket','dress','jumpsuit'],bottom:['short','pants','skirt'],shoes:['shoes'],socks:['sock']}))
 for(const kind of kinds){
  const g=buildGeometry(.5,gender,{garments:{[slot]:{kind,color:'#654321',fit:{height:1.3,width:1.3}}}});
  assert.ok(g.length>1000&&g.length%30===0&&g.every(Number.isFinite),[gender,slot,kind].join('/'));
 }
});
test('pants are a single connected surface',()=>{
 const g=buildGeometry(.6,'male',{garments:{bottom:{kind:'pants',style:'Jogginghose'}}});
 let nodes=new Map();
 function find(x){let p=nodes.get(x);if(p===x)return x;let r=find(p);nodes.set(x,r);return r}
 for(let i=0;i<g.length;i+=30){if(g[i+9]!==4)continue;const ks=[i,i+10,i+20].map(j=>[g[j],g[j+1],g[j+2]].map(n=>n.toFixed(5)).join(','));
  for(const k of ks)if(!nodes.has(k))nodes.set(k,k);
  nodes.set(find(ks[1]),find(ks[0]));nodes.set(find(ks[2]),find(ks[0]));
 }
 assert.ok(nodes.size>1000);assert.equal(new Set([...nodes.keys()].map(find)).size,1);
});
