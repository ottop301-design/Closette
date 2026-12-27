const fs=require("fs"),path=require("path"),http=require("http");
const r=path.resolve(process.argv[2]||"."),view=process.argv[3]||"front";
if(!["front","back"].includes(view))throw Error("Invalid view");
const {chromium}=require("playwright");
const web=path.resolve(__dirname,"../../web"),data=f=>"data:image/"+(f.endsWith(".jpg")?"jpeg":"png")+";base64,"+fs.readFileSync(f).toString("base64");
(async()=>{
const server=http.createServer((q,res)=>{const u=new URL(q.url,"http://127.0.0.1"),f=path.join(web,u.pathname==="/"? "index.html":u.pathname.replace(/^\//,""));fs.readFile(f,(err,data)=>{if(err){res.writeHead(404);res.end();return}res.setHeader("Content-Type",{".html":"text/html",".css":"text/css",".js":"application/javascript",".json":"application/json",".png":"image/png",".jpg":"image/jpeg"}[path.extname(f)]||"application/octet-stream");res.end(data)})});await new Promise(ok=>server.listen(8782,"127.0.0.1",ok));
const bundled=require(path.join(r,"browser-deps/node_modules/@sparticuz/chromium")),browser=await chromium.launch({executablePath:await bundled.executablePath(),headless:true,args:[...bundled.args,"--no-sandbox"]});
const page=await browser.newPage();await page.route("**/*",r=>/^http:\/\/127\.0\.0\.1:8782\//.test(r.request().url())||r.request().url().startsWith("data:")?r.continue():r.abort());await page.goto("http://127.0.0.1:8782");await page.waitForFunction(()=>window.ClosettePhotoFit);
const f=path.join(r,"scan198","fixture197-"+view),map={...JSON.parse(fs.readFileSync(f+".json")),encoded:fs.readFileSync(f+".bin").toString("base64")};
const out=await page.evaluate(async({src,tee,pants,map,view})=>{
 window.NativeUpdate={garmentParserReady:()=>true,scanGarmentMap:id=>{setTimeout(()=>window.closetteScanResult(id,"",map.encoded,map.width,map.height,200),10);return true}};
 const items=[{id:"tee",category:"T-Shirt",photo:tee},{id:"pants",category:"Jogginghose",photo:pants}].map(i=>({...i,cutout:i.photo,useCutout:true,name:i.category,captureMode:"flat",color:"#555555"}));
 const im=new Image();im.src=src;await im.decode();const ret={};
 for(const [name,selected] of [["bottoms",[items[1]]],["tops",[items[0]]],["both",[items[1],items[0]]]]){
   const fit=await ClosettePhotoFit.render(src,view,selected);const canvas=document.createElement("canvas");canvas.width=im.width;canvas.height=im.height;
   const g=canvas.getContext("2d");g.drawImage(im,0,0);g.drawImage(fit.canvas,0,0,im.width,im.height);ret[name]=canvas.toDataURL();const m=document.createElement("canvas");m.width=im.width;m.height=im.height;m.getContext("2d").drawImage(fit.canvas,0,0,im.width,im.height);ret[name+"-alpha"]=m.toDataURL()
 }
 return ret;
},{view,src:data(path.join(r,"fixture197-"+view+".jpg")),tee:data(path.join(r,"fixture197-tee.png")),pants:data(path.join(r,"fixture197-pants.png")),map});
fs.mkdirSync(path.join(r,view==="front"?"seed206":"seed206-back"),{recursive:true});for(const [k,v] of Object.entries(out))fs.writeFileSync(path.join(r,view==="front"?"seed206":"seed206-back",k+".png"),Buffer.from(v.split(",")[1],"base64"));await browser.close();server.close()
})().catch(e=>{console.error(e);process.exit(1)});
