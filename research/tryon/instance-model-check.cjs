/* Takes the real native-model JSON from Test199, never personal photos. */
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
global.ClosetteSemanticScan=require("../../web/semantic-scan.js");const api=require("../../web/instance-scan.js");
const dir=process.argv[2];if(!dir)throw Error("Path to local inference results required");
for(const [file,cat,seed] of [["fixture197-tee.png","T-Shirt",[.5,.5]],["fixture197-pants.png","Jogginghose",[.26,.55]],["fixture197-front.jpg","T-Shirt",[.5,.3]],["fixture197-back.jpg","T-Shirt",[.5,.3]]]){
 let d=JSON.parse(fs.readFileSync(path.join(dir,file+".json")));let items=d.instances.map(x=>({...x,...ClosetteSemanticScan.decode(x.mask,d.width,d.height)}));
 let r=api.select({items},d.width,d.height,seed,null,cat,{strict:true});assert(r,file);
 fs.writeFileSync(path.join(dir,file+".merged.bin"),r.mask);
 console.log(file,cat,r.mask.reduce((a,b)=>a+b,0),r.score);
}
