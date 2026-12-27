// Actual local browser rendering on known synthetic/public research fixtures.
// Real MediaPipe landmarks run in Chromium. Semantic maps are from earlier
// local parser runs; the native bridge is simulated. Never use user photos.
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const lab=path.resolve(process.argv[2]||'.'),out=path.resolve(process.argv[3]||path.join(lab,'textile-review')),web=path.resolve(process.env.CLOSETTE_WEB||path.join(__dirname,'../../web'));
const data=f=>'data:image/'+(f.endsWith('.jpg')?'jpeg':'png')+';base64,'+fs.readFileSync(f).toString('base64');
const port=Number(process.env.PORT)||8784;
const shirt=data(path.join(lab,'fixture197-tee.png')),pants=data(path.join(lab,'fixture197-pants.png'));
const pieces=[{id:'pants',category:'Jogginghose',photo:pants},{id:'tee',category:'T-Shirt',photo:shirt}].map(i=>({...i,cutout:i.photo,useCutout:true,name:i.category,captureMode:'flat',color:'#555555'}));
const fixtures=[{id:'front',view:'front',source:path.join(lab,'fixture197-front.jpg'),labels:'fixture197-front'},{id:'back-estimated',view:'back',source:path.join(lab,'fixture197-back.jpg'),labels:'fixture197-back'},...['63','66','68'].map(id=>({id:'public-'+id,view:'front',source:path.join(lab,'scan198',id+'-image-source.png'),labels:id+'-image'}))];
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((q,res)=>{const u=new URL(q.url,'http://127.0.0.1'),f=path.resolve(web,u.pathname==='/'?'index.html':u.pathname.slice(1));if(!f.startsWith(web+path.sep)){res.writeHead(403);res.end();return}fs.readFile(f,(err,bytes)=>{if(err){res.writeHead(404);res.end();return}res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.js':'application/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg'}[path.extname(f)]||'application/octet-stream');res.end(bytes)})});await new Promise(ok=>server.listen(port,'127.0.0.1',ok));
 const bundled=require(path.join(lab,'browser-deps/node_modules/@sparticuz/chromium')),browser=await chromium.launch({executablePath:await bundled.executablePath(),headless:true,args:[...bundled.args,'--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:393,height:873}});await page.route('**/*',r=>r.request().url().startsWith(`http://127.0.0.1:${port}/`)||r.request().url().startsWith('data:')?r.continue():r.abort());await page.goto(`http://127.0.0.1:${port}`);await page.waitForFunction(()=>window.ClosettePhotoFit);
 const summary=[];
 for(const f of fixtures){const name=path.join(lab,'scan198',f.labels),map={...JSON.parse(fs.readFileSync(name+'.json')),encoded:fs.readFileSync(name+'.bin').toString('base64')};
  const result=await page.evaluate(async({src,view,pieces,map})=>{
   window.NativeUpdate={garmentParserReady:()=>true,scanGarmentMap:id=>{setTimeout(()=>window.closetteScanResult(id,'',map.encoded,map.width,map.height,200),10);return true}};
   const begin=performance.now();const fit=await ClosettePhotoFit.render(src,view,pieces),rendered=performance.now();const stage=await ClosettePhotoFit.studio(src,view,fit),finished=performance.now();
   const repeat=await ClosettePhotoFit.render(src,view,pieces),cached=performance.now();
   return {renderMs:Math.round(rendered-begin),stageMs:Math.round(finished-rendered),cachedMs:Math.round(cached-finished),tracked:!fit.untracked,estimated:fit.estimated,quality:fit.quality,method:fit.method,remaining:fit.remaining||[],missing:fit.missing,boxes:Object.keys(fit.boxes),stage:!!stage.studio,width:stage.canvas.width,height:stage.canvas.height,image:stage.canvas.toDataURL(),repeat:Object.keys(repeat.boxes).length};
  },{src:data(f.source),view:f.view,pieces,map});
  const {image,...record}=result;summary.push({fixture:f.id,...record});console.log(JSON.stringify(summary.at(-1)));fs.writeFileSync(path.join(out,f.id+'.png'),Buffer.from(image.split(',')[1],'base64'));
  if(!f.id.startsWith('public')){assert(result.tracked);assert(result.stage);const expected=Number(process.env.CLOSETTE_STAGE_WIDTH)||900;assert.equal(result.width,expected);assert.equal(result.height,expected*1.5);assert.equal(result.repeat,2)}
 }
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(summary,null,2));
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
