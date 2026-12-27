const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("fs"),path=require("path"),http=require("http");
const r=path.resolve(process.argv[2]||"."),web=path.resolve(__dirname,"../../web"),uri=f=>"data:image/"+(f.endsWith(".jpg")?"jpeg":"png")+";base64,"+fs.readFileSync(f).toString("base64");
(async()=>{
const server=http.createServer((q,res)=>{const u=new URL(q.url,"http://127.0.0.1"),f=path.join(web,u.pathname==="/"? "index.html":u.pathname.replace(/^\//,""));fs.readFile(f,(err,data)=>{if(err){res.writeHead(404);res.end();return}res.setHeader("Content-Type",{".html":"text/html",".css":"text/css",".js":"application/javascript",".json":"application/json",".png":"image/png",".jpg":"image/jpeg"}[path.extname(f)]||"application/octet-stream");res.end(data)})});await new Promise(ok=>server.listen(8782,"127.0.0.1",ok));
const bundled=require(path.join(r,"browser-deps/node_modules/@sparticuz/chromium")),browser=await chromium.launch({executablePath:await bundled.executablePath(),headless:true,args:[...bundled.args,"--no-sandbox"]});
const page=await browser.newPage({viewport:{width:393,height:873}});await page.route('**/*',r=>/^http:\/\/127\.0\.0\.1:8782\//.test(r.request().url())||r.request().url().startsWith('data:')?r.continue():r.abort());page.on('pageerror',e=>console.error(e));const f=path.join(r,"scan198","fixture197-front"),map={...JSON.parse(fs.readFileSync(f+".json")),encoded:fs.readFileSync(f+".bin").toString("base64")};
await page.addInitScript(({map,generated})=>{
 window.testNative={jobs:[]};window.NativeUpdate={garmentParserReady:()=>true,getTryOnModelCount:()=>4,renderTryOn:(id,...rest)=>{testNative.jobs.push(id);return true},cancelTryOn:()=>{},scanGarmentMap:id=>{setTimeout(()=>window.closetteScanResult(id,"",map.encoded,map.width,map.height,200),10);return true}};
 window.completeNative=(id,image=generated)=>window.closetteStudioResult(id,"",image,false,4500);
},{map,generated:uri(path.join(r,"seed206","tops-refined.png"))});
await page.goto("http://127.0.0.1:8782");await page.waitForSelector("#model-frame");
await page.evaluate(([src,tee])=>{state.profile.mode="own";state.profile.photos={front:src};state.items=[{id:"tee",category:"T-Shirt",photo:tee,cutout:tee,useCutout:true,name:"Shirt",captureMode:"flat",color:"#222222"},{id:"tee2",category:"T-Shirt",photo:tee,cutout:tee,useCutout:true,name:"Shirt 2",captureMode:"flat",color:"#222222"}];state.activeCats=["T-Shirt"];state.selected={"T-Shirt":"tee"};render(0)},[uri(path.join(r,"fixture197-front.jpg")),uri(path.join(r,"fixture197-tee.png"))]);
await page.waitForFunction(()=>ownLastFrame?.result.studio===true,null,{timeout:45000});
const size=()=>page.evaluate(()=>{const c=document.querySelector("#photo-fit-canvas"),q=c.getBoundingClientRect();return {size:[c.width,c.height,q.x,q.y,q.width,q.height],scale:[ownLastFrame.result.scaleX,ownLastFrame.result.scaleY],label:document.querySelector("#model-view-label").textContent,opacity:document.querySelector(".model-image.own").style.opacity}});
const before=await size();await page.evaluate(()=>completeNative(testNative.jobs.at(-1)));
await page.waitForFunction(()=>neuralState.status==="done",null,{timeout:45000});
const after=await size();assert.deepEqual(before.size,after.size);assert.deepEqual(before.scale,after.scale);assert.equal(after.opacity,"0");console.log("REGISTERED",JSON.stringify({before,after}));
// Repeated selections with cached results must preserve stage rather than flash
// the unregistered source model; mock native only, actual canvas is exercised.
for(let j=0;j<10;j++){await page.evaluate(j=>{state.selected={"T-Shirt":j%2?"tee":"tee2"};render(0)},j);await page.waitForFunction(()=>neuralState.status==="done",null,{timeout:45000});assert.deepEqual((await size()).size,before.size)}
console.log("10 cached re-renders pass");
await browser.close();server.close()
})().catch(e=>{console.error(e);process.exit(1)});
