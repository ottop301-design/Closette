import test from 'node:test';
import assert from 'node:assert/strict';
import {assess,devices,scenarios,criteria,qualityCriteria} from './release-gate.mjs';
function fictionalValidReport(){
 const runs=[];
 for(const device of devices)for(const scenario of scenarios)for(const fixture of ['fixture-a','fixture-b','fixture-c'])
   runs.push({device,scenario,fixture,realDevice:true,evidence:'fictional test only',reviewedBy:'test',seconds:10,switches:10,...Object.fromEntries([...criteria,...qualityCriteria].map(k=>[k,true]))});
 return {technicalPassed:true,privacyVerified:true,distributionRightsVerified:true,runs};
}
test('desktop technical success cannot become mobile visual success',()=>assert(assess({technicalPassed:true,runs:[]}).length>30));
test('complete hypothetical evidence passes',()=>assert.deepEqual(assess(fictionalValidReport()),[]));
test('one bad garment, device runtime or unverified rights hold release',()=>{
 const r=fictionalValidReport();r.runs[0].naturalFit=false;r.runs[1].seconds=30;r.distributionRightsVerified=false;
 assert.equal(assess(r).length,3);
});
test('repeated switches and different fixtures required',()=>{
 const r=fictionalValidReport();r.runs=r.runs.filter((x,i)=>i!==0);r.runs.find(x=>x.scenario==='change-10-times').switches=2;
 assert(assess(r).some(x=>x.includes('3 distinct')));assert(assess(r).some(x=>x.includes('too few switches')));
});

test('quality-first accepts up to 90s for uncached real-device inference, not production',()=>{
 const r=fictionalValidReport();
 for(const x of r.runs)Object.assign(x,Object.fromEntries(qualityCriteria.map(k=>[k,true])));
 r.runs[0].seconds=63;
 assert.deepEqual(assess(r,{milestone:'quality-first'}),[]);
 assert(assess(r).some(x=>x.includes('latency')));
});
test('quality-first still rejects unrealistic cuffs and slow repeated switching',()=>{
 const r=fictionalValidReport();
 for(const x of r.runs)Object.assign(x,Object.fromEntries(qualityCriteria.map(k=>[k,true])));
 r.runs[0].seamsAndCuffsNatural=false;
 r.runs.find(x=>x.scenario==='change-10-times').seconds=45;
 const failures=assess(r,{milestone:'quality-first'});
 assert(failures.some(x=>x.includes('visual/privacy')));
 assert(failures.some(x=>x.includes('latency')));
});
test('quality-first cannot pass without visual detail evidence',()=>{
 const r=fictionalValidReport(); delete r.runs[0].textureAndPrintPreserved;
 assert(assess(r,{milestone:'quality-first'}).length>0);
 assert(assess(r).length>0);
});
