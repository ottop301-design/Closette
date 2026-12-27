// A technical pass is not a visual pass. Evidence must be provided on both
// real target devices; desktop inference results cannot satisfy this gate.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
export const devices=['Galaxy S23','Galaxy S26 Ultra'];
export const scenarios=['front-top','front-pants','front-shorts','front-jacket',
 'front-dress','front-skirt','front-layered-outfit','front-three-plus-items',
 'back-photographed','back-estimated','change-10-times','worn-photo-extraction',
 'flat-lay-extraction','stage-front-back','avatar-outfit'];
export const criteria=['naturalFit','garmentIdentity','noVisibleWarpArtifacts',
 'anatomyPreserved','correctLayering','fullBodyFraming','localOnly','noStaleResult'];
// The quality-first milestone accepts longer uncached inference, but never
// waives visual/privacy/device evidence. It is not a production release pass.
export const qualityCriteria=['seamsAndCuffsNatural','correctLengthAndSleeves','textureAndPrintPreserved','noCutoutHalos'];
export function assess(report,{milestone='production'}={}){
 if(!['production','quality-first'].includes(milestone))throw new Error('Unknown milestone');
 const limit=milestone==='quality-first'?90:15;
 const checks=[...criteria,...qualityCriteria];
 const failures=[];
 if(!Array.isArray(report?.runs))return ['Missing run evidence'];
 if(report.technicalPassed!==true)failures.push('Technical regression tests not passed');
 if(report.privacyVerified!==true)failures.push('Local-only processing not verified');
 if(report.distributionRightsVerified!==true)failures.push('Model distribution rights not verified');
 for(const device of devices)for(const scenario of scenarios){
   const valid=report.runs.filter(r=>r.device===device&&r.scenario===scenario);
   if(!valid.length){failures.push(device+' / '+scenario+': missing run');continue;}
   if(new Set(valid.map(r=>r.fixture)).size<3)failures.push(device+' / '+scenario+': need 3 distinct fixtures');
   for(const r of valid){
     if(!r.fixture||!r.reviewedBy||!r.evidence||r.realDevice!==true)failures.push(device+' / '+scenario+': missing real-device visual evidence');
     if(checks.some(k=>r[k]!==true))failures.push(device+' / '+scenario+': visual/privacy check failed');
     if(!Number.isFinite(r.seconds)||r.seconds<0||r.seconds>(scenario==='change-10-times'?15:limit))failures.push(device+' / '+scenario+': latency exceeds target or missing');
     if(scenario==='change-10-times'&&!(Number.isInteger(r.switches)&&r.switches>=10))failures.push(device+' / '+scenario+': too few switches');
   }
 }
 return [...new Set(failures)];
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(!process.argv[2]){console.error('Usage: node release-gate.mjs <review.json> [--quality-first]');process.exitCode=2}
 else {const failures=assess(JSON.parse(readFileSync(process.argv[2],'utf8')),{milestone:process.argv[3]==='--quality-first'?'quality-first':'production'});console.log(failures.length?['HOLD',...failures].join('\n'):process.argv[3]==='--quality-first'?'QUALITY-FIRST PASS (not production approval)':'PASS');process.exitCode=failures.length?1:0}
}
