const {createCanvas,Image}=require('@napi-rs/canvas');
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const root=path.resolve(__dirname,'../..');
const dir=path.join(root,'scripts/avatar-human');
const baked=zlib.gunzipSync(Buffer.from(fs.readdirSync(dir).filter(p=>/^mesh-.*\.b64$/.test(p)).sort().map(p=>fs.readFileSync(path.join(dir,p),'utf8').trim()).join(''),'base64'));
const noop=()=>{},classes=()=>({add:noop,remove:noop});
let mounted=null;
globalThis.document={createElement(type){if(type!== 'canvas')throw Error(type);let c=createCanvas(1,1);c.setAttribute=noop;c.classList=classes();c.remove=noop;c.addEventListener=noop;return c}};
globalThis.Image=Image;globalThis.window=globalThis;globalThis.requestAnimationFrame=f=>setTimeout(f,0);
globalThis.ClosetteLocalAI={unpack:async()=>new Uint8Array(baked)};
require(process.env.CLOSETTE_AVATAR_JS||path.join(root,'web/avatar.js'));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const shapes=[
 {gender:'female',measures:{height:164,weight:55}},
 {gender:'male',measures:{height:183,weight:88,chest:112,waist:83,hips:99,shoulder:47}},
 {gender:'male',measures:{height:176,weight:74}},
 {gender:'female',measures:{height:172,weight:104}},
 {gender:'male',measures:{height:172,weight:112}}
 ];
 const host={clientWidth:375,clientHeight:650,isConnected:true,classList:classes(),dataset:{},appendChild(c){mounted=c}};
 for(let i=0;i<shapes.length;i++){
  const shape=shapes[i];
  const settings={...shape,garments:{top:{kind:'tee',color:'#263f46',fit:{width:1,height:1},style:'T-Shirt'},bottom:{kind:'pants',color:'#68737b',style:'Jogginghose',fit:{width:1,height:1}}}};
  ClosetteAvatar.mount(host,settings,0);await delay(i===0?550:180);
  for(const angle of [0,45,90,135,180,270]){
   const start=performance.now();ClosetteAvatar.setAngle(angle);await delay(90);
   const c=createCanvas(375,650),g=c.getContext('2d'),grad=g.createLinearGradient(0,0,350,650);grad.addColorStop(0,'#fafaf8');grad.addColorStop(1,'#e1e4e0');g.fillStyle=grad;g.fillRect(0,0,c.width,c.height);
   g.drawImage(mounted,0,0,c.width,c.height);fs.writeFileSync(path.join(__dirname,(process.env.PREVIEW_PREFIX||'current')+'-'+i+'-'+angle+'.png'),c.toBuffer('image/png'));
  }
  console.log('Captured',i,host.dataset.renderer);
 }
})().catch(e=>{console.error(e);process.exit(1)});
