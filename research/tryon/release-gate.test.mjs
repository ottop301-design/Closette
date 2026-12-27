import test from 'node:test';
import assert from 'node:assert/strict';
import {assess,devices,scenarios,criteria} from './release-gate.mjs';
function fictionalValidReport(){
 const runs=[];
 for(const device of devices)for(const scenario of scenarios)for(const fixture of ['fixture-a','fixture-b','fixture-c'])
   runs.push({device,scenario,fixture,realDevice:true,evidence:'fictional test only',reviewedBy:'test',seconds:10,switches:10,...Object.fromEntries(criteria.map(k=>[k,true]))});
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
