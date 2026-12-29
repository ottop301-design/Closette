const {createCanvas,Image}=require('@napi-rs/canvas');
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const root=path.resolve(__dirname,'../..'),dir=path.join(root,'scripts/avatar-human');
const model=JSON.parse(zlib.gunzipSync(Buffer.from(fs.readdirSync(dir).filter(p=>/^mesh-.*\.b64$/.test(p)).sort().map(p=>fs.readFileSync(path.join(dir,p),'utf8').trim()).join(''),'base64')));
const noop=()=>{},classes=()=>({add:noop,remove:noop});
let mounted=null,renderStart=0,renderTimes=[];
globalThis.document={createElement(type){if(type!== 'canvas')throw Error(type);let c=createCanvas(1,1);c.setAttribute=noop;c.classList=classes();c.remove=noop;c.addEventListener=noop;return c}};
globalThis.Image=Image;globalThis.window=globalThis;globalThis.requestAnimationFrame=f=>setTimeout(()=>{const t=performance.now();f();renderTimes.push(performance.now()-t)},0);
for(const p of ['avatar.js','garment-fit.js','garment-views.js','photo-tryon.js'])require(path.join(root,'web',p));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const data=await require('./fixture.cjs')(model);console.log('Atlas',JSON.stringify(data));
 const host={clientWidth:375,clientHeight:650,isConnected:true,classList:classes(),dataset:{},appendChild(c){mounted=c}};
 for(let i=0;i<demo.profiles.length;i++){
  const start=performance.now();ClosetteAvatar.mount(host,{...demo.profiles[i],garments:demo.garments},0);console.log('mount',i,Math.round(performance.now()-start));
  await delay(350);
  for(const angle of [0,45,90,135,180,225,270,315]){
   renderTimes=[];ClosetteAvatar.setAngle(angle);await delay(120);
   const c=createCanvas(375,650),g=c.getContext('2d'),grad=g.createLinearGradient(0,0,350,650);grad.addColorStop(0,'#fafaf8');grad.addColorStop(1,'#e1e4e0');g.fillStyle=grad;g.fillRect(0,0,c.width,c.height);
   g.drawImage(mounted,0,0,c.width,c.height);fs.writeFileSync(path.join(__dirname,'material-'+i+'-'+angle+'.png'),c.toBuffer('image/png'));
   console.log('frame',i,angle,Math.round(renderTimes.at(-1)||0));
  }
 }
 const top={...demo.garments.top,photo:demo.noBack.photo,viewFlags:demo.noBack.flags,shapeHint:demo.noBack.shapeHint};ClosetteAvatar.mount(host,{...demo.profiles[1],garments:{...demo.garments,top}},180);await delay(300);
 const c=createCanvas(375,650),g=c.getContext('2d');g.fillStyle='#f0f3ef';g.fillRect(0,0,c.width,c.height);g.drawImage(mounted,0,0);fs.writeFileSync(path.join(__dirname,'material-noback.png'),c.toBuffer('image/png'));
})().catch(e=>{console.error(e);process.exit(1)});
