/* Closette — original parametric fashion mannequin, rendered locally.
   The mesh is built once, then rotated continuously by a WebGL shader. */
(() => {
"use strict";
const PI=Math.PI, TAU=2*PI;
const mats={
 skin:{rgb:[.85,.67,.53],tag:1}, hair:{rgb:[.27,.18,.12],tag:2},
 brows:{rgb:[.22,.16,.13],tag:2}, tee:{rgb:[.73,.75,.73],tag:3},
 trim:{rgb:[.58,.60,.57],tag:3.1}, pants:{rgb:[.39,.43,.42],tag:4},
 seam:{rgb:[.32,.36,.35],tag:4.1}, shoes:{rgb:[.87,.86,.81],tag:5},
 sole:{rgb:[.74,.73,.68],tag:5.1}, eye:{rgb:[.77,.72,.64],tag:0},
 iris:{rgb:[.27,.20,.16],tag:0}, pupil:{rgb:[.08,.07,.07],tag:0},
 lip:{rgb:[.64,.40,.34],tag:0}, shade:{rgb:[.78,.53,.42],tag:0}, eyeCurve:{rgb:[.19,.12,.10],tag:0}, hairLight:{rgb:[.34,.23,.16],tag:2.1}, arm:{rgb:[.85,.67,.53],tag:6}
};
const skinColor=[.85,.67,.53];
const hairs={espresso:[.20,.145,.12],black:[.095,.09,.09],chestnut:[.39,.23,.14],blonde:[.72,.55,.31],auburn:[.49,.22,.13]};
const genders=["female","male","neutral"];
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const num=v=>{let n=Number(String(v??"").replace(",","."));return Number.isFinite(n)&&n>0?n:0};
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{let t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const col=(hex,fallback)=>/^#[0-9a-f]{6}$/i.test(hex||"")?[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255):fallback;
function proportions(opts={}){
 const m=opts.measures||{},photo=opts.photoShape||{},gender=opts.gender||"female",height=num(m.height),hs=clamp(height?height/170:1,.80,1.21);
 const preset=gender==="male"?{chest:1.11,waist:1.13,hips:.93,shoulder:1.13}:gender==="neutral"?{chest:1.04,waist:1.05,hips:.98,shoulder:1.04}:{chest:1,waist:1,hips:1,shoulder:1};
 function scale(key,measure,baseline){const val=num(m[measure]);return clamp(val?val/(baseline*hs):num(photo[key])||preset[key],.72,1.40)}
 return {chest:scale("chest","chest",90),waist:scale("waist","waist",74),hips:scale("hips","hips",98),shoulder:scale("shoulder","shoulder",39),depth:clamp(num(photo.depth)||1,.80,1.25),height:hs,leg:clamp(num(m.inseam)?num(m.inseam)/77:hs,.78,1.23),camera:1.93+(1.33*(hs-1)),center:(1.727+1.48*(hs-1))/2};
}
function xScale(y,a){
 if(y<.90)return mix(mix(1,a.hips,.38),a.hips,smooth(.12,.90,y));
 if(y<1.09)return mix(a.hips,a.waist,smooth(.90,1.09,y));
 if(y<1.25)return mix(a.waist,a.chest,smooth(1.09,1.25,y));
 if(y<1.38)return mix(a.chest,a.shoulder,smooth(1.25,1.38,y));
 return mix(a.shoulder,1,smooth(1.38,1.49,y));
}
function heightY(y,a){return y<.89?y*a.leg:y<1.48?.89*a.leg+(y-.89)*(1.48*a.height-.89*a.leg)/.59:y+1.48*(a.height-1)}
function modelMetrics(opts={}){const a=renderingShape(opts);return {shape:proportions(opts),percent:y=>clamp(50-(heightY(y,a)-a.center)*100/a.camera,0,100)}}

function addSurface(mesh,points,faces,mat){
 const normals=points.map(()=>[0,0,0]);
 for(const [a,b,c] of faces){
  const A=points[a],B=points[b],C=points[c],u=B.map((n,i)=>n-A[i]),v=C.map((n,i)=>n-A[i]);
  const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  for(const idx of [a,b,c])for(let i=0;i<3;i++)normals[idx][i]+=normal[i];
 }
 for(const face of faces)for(const idx of face){
  const n=normals[idx],l=Math.hypot(...n)||1;
  mesh.push(...points[idx],n[0]/l,n[1]/l,n[2]/l,...mat.rgb,mat.tag);
 }
}
// Rings [y, centerX, centerZ, xRadius, zRadius]; varying front/back shaping is intentional.
let meshDetail=1;
function rings(mesh,rows,mat,segments=40,warp=null,openEnds=false){
 segments=Math.max(12,Math.round(segments*meshDetail));
 if(rows.length>=5&&rows.length<=40){
  const dense=[];for(let j=0;j<rows.length-1;j++){
   const a=rows[Math.max(0,j-1)],b=rows[j],c=rows[j+1],d=rows[Math.min(rows.length-1,j+2)];
   for(let k=0;k<3;k++){const t=k/3,t2=t*t,t3=t2*t;dense.push(b.map((v,i)=>i===0?mix(v,c[i],t):i>2?Math.max(.00005,.5*((2*v)+(-a[i]+c[i])*t+(2*a[i]-5*v+4*c[i]-d[i])*t2+(-a[i]+3*v-3*c[i]+d[i])*t3)):.5*((2*v)+(-a[i]+c[i])*t+(2*a[i]-5*v+4*c[i]-d[i])*t2+(-a[i]+3*v-3*c[i]+d[i])*t3)))}
  }dense.push(rows.at(-1));rows=dense;
 }
 const pts=[],faces=[];
 for(let j=0;j<rows.length;j++){
  const [y,cx,cz,rx,rz]=rows[j];
  for(let k=0;k<segments;k++){
   const a=k*TAU/segments,x=cx+rx*Math.cos(a),z=cz+rz*Math.sin(a);
   pts.push(warp?warp([x,y,z],a,j,rows):[x,y,z]);
  }
 }
 for(let j=0;j<rows.length-1;j++)for(let k=0;k<segments;k++){
  const a=j*segments+k,b=a+segments,c=j*segments+(k+1)%segments,d=c+segments;
  faces.push([a,b,c],[c,b,d]);
 }
 if(!openEnds){
 const bottom=pts.length;pts.push([rows[0][1],rows[0][0],rows[0][2]]);const top=pts.length;pts.push([rows.at(-1)[1],rows.at(-1)[0],rows.at(-1)[2]]);
 for(let k=0;k<segments;k++){const next=(k+1)%segments,base=(rows.length-1)*segments;faces.push([bottom,k,next],[top,base+next,base+k]);}
 }
 addSurface(mesh,pts,faces,mat);
}
function ell(mesh,c,r,mat,seg=28,steps=17,tilt=0){
 steps=Math.max(8,Math.round(steps*meshDetail));const rows=[];
 for(let j=0;j<=steps;j++){const a=-PI/2+j*PI/steps,rad=Math.max(.00005,Math.cos(a));rows.push([c[1]+r[1]*Math.sin(a),c[0]+tilt*r[1]*Math.sin(a),c[2],r[0]*rad,r[2]*rad]);}
 rings(mesh,rows,mat,seg);
}
function tube(mesh,points,radius,mat,segments=12){
 const verts=[],faces=[];
 for(let j=0;j<points.length;j++){
  const p=points[j],a=points[Math.max(0,j-1)],b=points[Math.min(points.length-1,j+1)],dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len=Math.hypot(dx,dy,dz)||1;
  let tx=dx/len,ty=dy/len,tz=dz/len,nx=-ty,ny=tx,nz=0,nl=Math.hypot(nx,ny)||1;nx/=nl;ny/=nl;
  const bx=ty*nz-tz*ny,by=tz*nx-tx*nz,bz=tx*ny-ty*nx;
  const taper=.6+.4*Math.sin(PI*j/(points.length-1));
  for(let k=0;k<segments;k++){let a=k*TAU/segments,cs=Math.cos(a)*radius*taper,sn=Math.sin(a)*radius*taper;verts.push([p[0]+nx*cs+bx*sn,p[1]+ny*cs+by*sn,p[2]+nz*cs+bz*sn])}
 }
 for(let j=0;j<points.length-1;j++)for(let k=0;k<segments;k++){let a=j*segments+k,b=a+segments,c=j*segments+(k+1)%segments,d=c+segments;faces.push([a,b,c],[c,b,d])}
 addSurface(mesh,verts,faces,mat);
}
const porcelain={rgb:[.89,.885,.855],tag:1};
const torsoRows=[[.82,0,-.004,.095,.064],[.87,0,-.010,.136,.092],[.925,0,-.010,.163,.108],[.975,0,-.003,.153,.102],[1.025,0,.001,.131,.086],[1.09,0,.003,.112,.075],[1.145,0,.002,.121,.083],[1.205,0,.003,.139,.095],[1.255,0,.003,.150,.100],[1.31,0,-.003,.164,.088],[1.355,0,-.005,.177,.069],[1.383,0,-.003,.166,.057],[1.415,0,.001,.088,.048],[1.443,0,.003,.047,.039],[1.48,0,.007,.040,.035],[1.514,0,.009,.038,.036]];
const legRows=[[.055,.084,-.006,.026,.030],[.10,.084,-.006,.034,.036],[.17,.085,-.004,.037,.042],[.255,.084,-.014,.050,.059],[.325,.083,-.012,.052,.059],[.39,.081,.002,.047,.052],[.45,.081,.009,.045,.049],[.51,.081,.006,.048,.052],[.61,.081,-.001,.059,.069],[.72,.081,-.008,.072,.082],[.82,.080,-.011,.080,.091],[.90,.080,-.005,.080,.091],[.948,.076,-.001,.070,.080]];
const armRows=[[.844,.249,.007,.018,.019],[.884,.239,.008,.023,.024],[.945,.224,.009,.028,.030],[1.007,.211,.008,.033,.036],[1.069,.199,.003,.036,.038],[1.117,.190,-.002,.034,.035],[1.175,.183,-.006,.039,.043],[1.23,.177,-.007,.044,.048],[1.29,.170,-.002,.048,.049],[1.335,.163,-.004,.046,.048],[1.365,.154,-.005,.035,.038],[1.39,.145,-.003,.014,.017]];
function bodyRows(rows,gender,part){
 // Baseline adult female/male store mannequins; proportions adapt separately to profile measures.
 return rows.map(([y,x,z,rx,rz])=>{
  if(part==="torso"&&gender==="male"){
    const waist=1+.075*Math.exp(-1*((y-1.09)**2)/.012),hip=1-.055*Math.exp(-1*((y-.93)**2)/.009),chest=1+.06*Math.exp(-1*((y-1.28)**2)/.012);
    rx*=waist*hip*chest;rz*=1+.04*Math.exp(-1*((y-1.23)**2)/.018);
  }
  return [y,x,z,rx,rz];
 });
}
function buildBaseGeometry(detail=1,gender="female"){
 meshDetail=detail;const m=[];
 rings(m,bodyRows(torsoRows,gender,"torso"),porcelain,56,(p,a)=>{
  const [x,y,z]=p,front=Math.max(0,Math.sin(a));
  const chest=gender==="female"? .014*Math.exp(-1*((y-1.244)/.06)**2)*Math.exp(-1*((Math.abs(x)-.067)/.052)**2) : .007*Math.exp(-1*((y-1.27)/.05)**2);
  return [x,y,z+front*chest]
 });
 for(const side of [-1,1]){
  const X=x=>side*x;
  rings(m,legRows.map(([y,x,z,rx,rz])=>[y,X(x),z,rx,rz]),porcelain,40);
  ell(m,[X(.084),.043,.051],[.040,.041,.087],porcelain,36,22);
  ell(m,[X(.084),.023,.102],[.039,.021,.043],porcelain,32,14);
  rings(m,armRows.map(([y,x,z,rx,rz])=>[y,X(x),z,rx,rz]),porcelain,36);
  ell(m,[X(.255),.832,.008],[.024,.039,.015],porcelain,32,20,side*-.20);
  for(let f=0;f<4;f++){
   const dx=(f-1.5)*.010;ell(m,[X(.254+dx),.797+.005*Math.abs(f-1.4),.012],[.0067,.025-.003*Math.abs(f-1.4),.008],porcelain,16,12,side*-.14)
  }
  ell(m,[X(.232),.820,.019],[.0075,.021,.009],porcelain,18,14,side*.18)
 }
 showroomHead(m,gender);
 return new Float32Array(m);
}
function headProfile(gender){
 const jaw=gender==="male"?1.045:1;
 return [[1.457,0,.005,.043,.039],[1.480,0,.008,.040,.037],[1.499,0,.017,.041,.045],
 [1.515,0,.019,.052*jaw,.054],[1.538,0,.009,.067*jaw,.067],[1.568,0,.003,.075,.075],
 [1.600,0,-.002,.077,.080],[1.632,0,-.006,.075,.080],[1.662,0,-.010,.069,.074],
 [1.689,0,-.013,.058,.063],[1.712,0,-.014,.038,.045],[1.726,0,-.015,.001,.002]];
}
function showroomHead(m,gender){rings(m,headProfile(gender),porcelain,56)}
function headAt(rows,y){
 if(y<=rows[0][0])return rows[0];if(y>=rows.at(-1)[0])return rows.at(-1);
 const j=rows.findIndex(r=>r[0]>=y),a=rows[Math.max(0,j-2)],b=rows[j-1],c=rows[j],d=rows[Math.min(rows.length-1,j+1)],t=(y-b[0])/(c[0]-b[0]),t2=t*t,t3=t2*t;
 return b.map((v,k)=>k===0?y:k<2?0:Math.max(k>=3?.0001:-1,.5*(2*v+(-a[k]+c[k])*t+(2*a[k]-5*v+4*c[k]-d[k])*t2+(-a[k]+3*v-3*c[k]+d[k])*t3)));
}
function polishBaked(out,gender){
 const h=headProfile(gender);
 for(let j=0;j<out.length;j+=10){
  out[j+6]=porcelain.rgb[0];out[j+7]=porcelain.rgb[1];out[j+8]=porcelain.rgb[2];
  const y=out[j+1],blend=smooth(1.495,1.545,y);if(blend<=0)continue;
  const r=headAt(h,y),rx=r[3],rz=r[4],theta=Math.atan2((out[j+2]-r[2])/rz,out[j]/rx);
  const c=Math.cos(theta),t=Math.sin(theta),prev=headAt(h,y-.002),next=headAt(h,y+.002);
  const nx=c/rx,nz=t/rz,ny=-(c*c*(next[3]-prev[3])/rx+t*t*(next[4]-prev[4])/rz+t*(next[2]-prev[2])/rz)/.004,
    len=Math.hypot(nx,ny,nz)||1;
  out[j]=mix(out[j],rx*c,blend);out[j+2]=mix(out[j+2],r[2]+rz*t,blend);
  out[j+3]=mix(out[j+3],nx/len,blend);out[j+4]=mix(out[j+4],ny/len,blend);out[j+5]=mix(out[j+5],nz/len,blend);
  const l=Math.hypot(out[j+3],out[j+4],out[j+5])||1;for(let k=3;k<6;k++)out[j+k]/=l;
 }
 return out;
}
// CC0 MakeHuman morphology data, baked into an adult showroom stance. All
// blending and adjustment runs locally; body measurements never leave device.
let humanAsset=null,humanCache=null;
function u16(s){return new Uint16Array(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer)}
function i16(s){return new Int16Array(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer)}
function installHumanMesh(d){
 if(d?.version!==2||d.count<1000||d.models?.female?.length!==9||d.models?.male?.length!==9)throw Error("Ungültiges Körpermodell");
 const ids=u16(d.i),regions=Uint8Array.from(atob(d.regions),c=>c.charCodeAt(0));
 if(ids.length%3||regions.length!==d.count*2||ids.some(i=>i>=d.count))throw Error("Ungültige Körpergeometrie");
 const models={};
 for(const gender of ["female","male"])models[gender]=d.models[gender].map(m=>{
  const p=i16(m.p);if(p.length!==d.count*3||!Number.isFinite(m.mass))throw Error("Ungültige Körperform");return {...m,p};
 });
 humanAsset={ids,regions,count:d.count,models};humanCache=null;meshRevision++;
}
function humanProfileKey(opts){const m=opts.measures||{};return [opts.gender,...["height","weight","chest","waist","hips","shoulder","inseam"].map(k=>num(m[k])),JSON.stringify(opts.photoShape||{})].join("|")}
function macroBlend(gender,opts){
 const models=humanAsset.models[gender],m=opts.measures||{},h=clamp(num(m.height)||172.7,140,215)/172.7;
 const w=num(m.weight),mass=w?clamp(w,35,220)/(h*h*h):null;
 const c=num(m.chest),wa=num(m.waist),sh=num(m.shoulder);
 // Weight alone cannot determine muscularity. Optional circumference/shoulder
 // measures are a visual hint, never a body-fat or health estimate.
 let muscle=clamp(1+(c&&wa?(c/wa-(gender==="male"?1.19:1.16))*4:0)+(sh?(sh/h-(gender==="male"?42:39))*.055:0),0,2);
 const massAt=(m,w)=>mix(models[Math.min(2,Math.floor(m))*3+w].mass,models[Math.min(2,Math.floor(m)+1)*3+w].mass,m%1);
 if(mass){
  // Outside the middle family, use the additional broad/slender shape keys
  // to cover volume; do not mechanically stretch the whole person.
  if(mass>massAt(muscle,2)&&massAt(0,2)>massAt(muscle,2))muscle=mix(muscle,0,clamp((mass-massAt(muscle,2))/(massAt(0,2)-massAt(muscle,2)),0,1));
  if(mass<massAt(muscle,0)&&massAt(0,0)<massAt(muscle,0))muscle=mix(muscle,0,clamp((massAt(muscle,0)-mass)/(massAt(muscle,0)-massAt(0,0)),0,1));
 }
 const m0=Math.floor(muscle),m1=Math.min(2,m0+1),mt=muscle-m0;
 let w0=1,w1=1,wt=0;
 if(mass){w0=mass<massAt(muscle,1)?0:1;w1=w0+1;wt=clamp((mass-massAt(muscle,w0))/Math.max(.1,massAt(muscle,w1)-massAt(muscle,w0)),0,1)}
 const terms=[[m0*3+w0,(1-mt)*(1-wt)],[m0*3+w1,(1-mt)*wt],[m1*3+w0,mt*(1-wt)],[m1*3+w1,mt*wt]].filter(([,v])=>v>0).map(([i,v])=>[models[i],v]);
 const got=terms.reduce((s,[x,v])=>s+x.mass*v,0);
 return {terms,extra:mass?clamp(Math.pow(mass/Math.max(1,got),.42),.85,1.22):1,h};
}
function circumference(r){const a=r[3],b=r[4];return Math.PI*(3*(a+b)-Math.sqrt((3*a+b)*(a+3*b)))}
function blendHuman(opts){
 const h=humanAsset;if(!h)return null;
 const key=humanProfileKey(opts);if(humanCache?.key===key)return humanCache;
 const gender=opts.gender||"female",genders=gender==="neutral"?[["female",.5],["male",.5]]:[[gender==="male"?"male":"female",1]];
 const blends=genders.map(([g,v])=>[macroBlend(g,opts),v]),terms=blends.flatMap(([b,v])=>b.terms.map(([m,w])=>[m,w*v]));
 const hs=blends[0][0].h,extra=blends.reduce((s,[b,v])=>s+b.extra*v,0);
 const points=new Float32Array(h.count*3),m=opts.measures||{};
 for(const [a,w] of terms)for(let k=0;k<points.length;k++)points[k]+=a.p[k]*w/16000;
 function blendRows(name){const rows=terms[0][0][name].map(r=>[r[0],0,0,0,0]);
  for(const [a,w] of terms)for(let i=0;i<rows.length;i++)for(let j=1;j<5;j++)rows[i][j]+=a[name][i][j]*w;return rows}
 const torso=blendRows("torso"),legs=blendRows("legs"),arms=blendRows("arms");
 function measureScale(key,y){const supplied=num(m[key]),base=circumference(rowAt(torso,y))*hs*extra;return supplied?clamp(supplied/100/base,.74,1.42):1}
 const hips=measureScale("hips",.925),waist=measureScale("waist",1.09),chest=measureScale("chest",1.255),
 shoulder=num(m.shoulder)?clamp(num(m.shoulder)/100/(2*(rowAt(arms,1.355)[1]+rowAt(arms,1.355)[3])*hs*extra),.82,1.25):1;
 function torsoScale(y){if(y<.90)return mix(1,hips,smooth(.25,.9,y));if(y<1.09)return mix(hips,waist,smooth(.9,1.09,y));if(y<1.255)return mix(waist,chest,smooth(1.09,1.255,y));if(y<1.36)return mix(chest,shoulder,smooth(1.255,1.36,y));return mix(shoulder,1,smooth(1.36,1.49,y))}
 function scales(y,arm=0,leg=0){const t=torsoScale(y),factor=mix(t,shoulder,arm),spread=mix(1,extra,1-smooth(1.43,1.54,y));
  return [hs*spread*factor,hs*spread*mix(t,Math.sqrt(shoulder),arm)]}
 for(let k=0;k<h.count;k++){const j=k*3,y=points[j+1],[sx,sz]=scales(y,h.regions[k*2]/255,h.regions[k*2+1]/255);points[j]*=sx;points[j+2]*=sz}
 function fitted(rows,arm=0,leg=0){return rows.map(r=>{const [sx,sz]=scales(r[0],arm,leg);return [r[0],r[1]*sx,r[2]*sz,r[3]*sx,r[4]*sz]})}
 // Area-weighted smooth connected normals; preserves hands, face and knees.
 const normals=new Float32Array(points.length),ids=h.ids;
 for(let j=0;j<ids.length;j+=3){const a=ids[j]*3,b=ids[j+1]*3,c=ids[j+2]*3,ux=points[b]-points[a],uy=points[b+1]-points[a+1],uz=points[b+2]-points[a+2],vx=points[c]-points[a],vy=points[c+1]-points[a+1],vz=points[c+2]-points[a+2],nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  for(const k of [a,b,c]){normals[k]+=nx;normals[k+1]+=ny;normals[k+2]+=nz}}
 for(let j=0;j<normals.length;j+=3){const n=Math.hypot(normals[j],normals[j+1],normals[j+2])||1;normals[j]/=n;normals[j+1]/=n;normals[j+2]/=n}
 const mesh=new Float32Array(ids.length*10);
 for(let i=0;i<ids.length;i++){const j=ids[i]*3,k=i*10;mesh[k]=points[j];mesh[k+1]=points[j+1];mesh[k+2]=points[j+2];mesh[k+3]=normals[j];mesh[k+4]=normals[j+1];mesh[k+5]=normals[j+2];mesh[k+6]=.78;mesh[k+7]=.79;mesh[k+8]=.79;mesh[k+9]=1}
 return humanCache={key,mesh,points,torso:fitted(torso),legs:fitted(legs,0,1),arms:fitted(arms,1),hs};
}
function renderingShape(opts){
 const a=proportions(opts);if(!humanAsset)return a;
 const m=opts.measures||{},h=clamp(num(m.height)||172.7,140,215)/100,hs=(h-.247)/1.48;
 const leg=num(m.inseam)?clamp(num(m.inseam)/82,.74,1.23):hs;
 return {...a,chest:1,waist:1,hips:1,shoulder:1,depth:1,height:hs,leg,camera:h*1.12,center:h*.5};
}

let baked=null,meshLoad=null,meshRevision=0;
function loadBaked(){
 if(meshLoad)return;
 meshLoad=(async()=>{
  const bytes=await ClosetteLocalAI.unpack("avatar-mesh.png");
  const decoded=JSON.parse(new TextDecoder().decode(bytes));if(decoded.version===2){installHumanMesh(decoded);refreshGender();paint();return}baked={};
  for(const name of ["female","male"]){
   const b=decoded[name],v=new Int16Array(Uint8Array.from(atob(b.v),c=>c.charCodeAt(0)).buffer),ids=new Uint16Array(Uint8Array.from(atob(b.i),c=>c.charCodeAt(0)).buffer),out=new Float32Array(ids.length*10);
   for(let j=0;j<ids.length;j++){let i=ids[j]*6,k=j*10;out[k]=v[i]/16000;out[k+1]=v[i+1]/16000;out[k+2]=v[i+2]/16000;out[k+3]=v[i+3]/32000;out[k+4]=v[i+4]/32000;out[k+5]=v[i+5]/32000;out[k+6]=.88;out[k+7]=.89;out[k+8]=.88;out[k+9]=1}
   baked[name]=polishBaked(out,name);
  }
  meshRevision++;refreshGender();paint();
 })().catch(e=>console.warn("Closette porcelain mesh fallback",e))
}
const slots=["top","bottom","shoes","socks"];
let surfaceBounds={},texCache=new Map(),gpuTextures={};
function rowAt(rows,y){
 if(y<=rows[0][0])return [...rows[0]];
 for(let k=1;k<rows.length;k++){let a=rows[k-1],b=rows[k];if(y<=b[0]){let t=(y-a[0])/(b[0]-a[0]);return a.map((n,i)=>mix(n,b[i],t))}}
 return [...rows.at(-1)];
}
function subset(rows,lo,hi){
 return [rowAt(rows,lo),...rows.filter(a=>a[0]>lo&&a[0]<hi),rowAt(rows,hi)].map(a=>a.slice());
}
function shellRows(rows,lo,hi,extra,xScale=1){
 return subset(rows,lo,hi).map(([y,x,z,rx,rz])=>[y,x,z,rx*xScale+extra,rz+extra]);
}
function fitFactor(item,key){return clamp(Number(item?.fit?.[key])||1,.8,1.3)}
function meshBox(m,start=0,end=m.length){let minX=1,maxX=-1,minY=2,maxY=-1;for(let i=start;i<end;i+=10){minX=Math.min(minX,m[i]);maxX=Math.max(maxX,m[i]);minY=Math.min(minY,m[i+1]);maxY=Math.max(maxY,m[i+1])}return [minX,minY,Math.max(.001,maxX-minX),Math.max(.001,maxY-minY)]}
// The mesh, rather than a photographed silhouette, sets garment length and shape.
function topHem(item,length=1){
 const kind=item.kind,style=item.style||"",learned=Number(item.autoLength);
 const crop=/cropped|crop[- ]?top|bauchfrei/i.test(style);
 const base=kind==="jacket"?.90:kind==="long"?.945:crop?1.12:.945;
 const delta=Number.isFinite(learned)&&learned>.60&&learned<1.85?clamp((1.1-learned)*.065,-.047,.04):0;
 return clamp(base+delta-(length-1)*.23,crop?1.03:kind==="jacket"?.74:.81,crop?1.20:.995);
}
function fitTorso(row,human,gender,clearance=.009){
 if(!human)return row;
 const y=row[0],b=rowAt(human.torso,y),ref=rowAt(bodyRows(torsoRows,gender,"torso"),y);
 // Retain the intended ease and drape, using the current body's cross sections.
 return [y,0,b[2]+(row[2]-ref[2])*.35,
   Math.max(b[3]*1.12+clearance,b[3]+row[3]-ref[3])+(y<1.08?.012:0),
   Math.max(b[4]*1.15+clearance,b[4]+row[4]-ref[4])+(y<1.08?.009:0)];
}
function shirtRows(from,kind,gender,room,wide,human){
 const tank=kind==="tank"||kind==="bra",outer=kind==="jacket",long=kind==="long"||outer;
 const row=(y,rx,rz)=>[y,0,-.003,rx,rz];
 const freedom=room+(outer?.014:long?.010:.005),gain=1+Math.max(0,wide-1)*.24;
 const hemBody=rowAt(bodyRows(torsoRows,gender,"torso"),from);
 const hip=Math.max(.157,hemBody[3]+.006),hipDepth=Math.max(.104,hemBody[4]+.007);
 const rows=[row(from,hip*gain+freedom,hipDepth+freedom*.80),
 row(Math.min(from+.045,1.08),Math.max(.153,hip-.004)*gain+freedom,Math.max(.096,hipDepth-.01)+freedom*.78),
 row(1.09,.151*gain+freedom,.090+freedom*.75),
 row(1.17,.155*gain+freedom,.096+freedom*.78),
 row(1.25,.166*gain+freedom,.110+freedom*.82),
 row(1.31,(tank?.159:.180)*gain+freedom,.094+freedom*.74),
 row(1.357,(tank?.154:.183)*gain+freedom*.70,.077+freedom*.68),
 row(1.385,(tank?.120:.155)*gain+freedom*.5,.062+freedom*.50),
 row(1.414,.119+freedom*.21,.073+freedom*.18),
 row(1.444,.074+freedom*.16,.067+freedom*.20)];
 const valid=rows.filter((r,i)=>i===0||r[0]>rows[i-1][0]&&r[0]>from);
 if(!human)return valid;
 return subset([...valid].sort((a,b)=>a[0]-b[0]),from,1.444).concat(human.torso.filter(r=>r[0]>from&&r[0]<1.444).map(r=>{let b=rowAt(valid,r[0]);b[0]=r[0];return b})).sort((a,b)=>a[0]-b[0]).filter((r,i,a)=>i===0||r[0]-a[i-1][0]>.0001).map(r=>fitTorso(r,human,gender,r[0]>1.41?.003:.009));
}
function clothFold([x,y,z],a,amp=.004){
 const ripple=amp*(Math.sin(a*7+.9)*.58+Math.sin(a*11-y*8)*.42);
 return [x+ripple*Math.cos(a),y,z+ripple*Math.sin(a)];
}
function pantsSurface(mesh,item,mat,hem,room,short,human,gender){
 const n=48,pts=[],faces=[],wrap=k=>(k+n)%n;
 function connect(lower,upper,start=0,end=n){for(let k=start;k<end;k++){const a=wrap(k),b=wrap(k+1);faces.push([lower[a],upper[a],lower[b]],[lower[b],upper[a],upper[b]])}}
 function ring(row,warp=null){const [y,cx,cz,rx,rz]=row,ids=[];for(let k=0;k<n;k++){const a=TAU*k/n;let p=clothFold([cx+rx*Math.cos(a),y,cz+rz*Math.sin(a)],a,.0025);if(warp)p=warp(p,a);ids.push(pts.length);pts.push(p)}return ids;}
 const wide=/baggy|wide|palazzo|cargo/i.test(item.style||""),jog=/jogg|bündchen/i.test(item.style||"");
 const join=.875,upperLeg=human?.845:.815;
 let pelvis,s;
 const waist=[[join,0,-.010,.174+room*.58,.114+room*.60],[.925,0,-.010,.169+room*.62,.115+room*.58],
   [.98,0,-.004,.158+room*.70,.110+room*.64],[1.025,0,.001,.137+room*.65,.094+room*.60],[1.056,0,.003,.132+room*.65,.086+room*.60]];
 for(const r of waist){const b=human?rowAt(human.torso,r[0]):null;const next=ring(b?[r[0],0,b[2],b[3]*1.09+room*.6+.005,b[4]*1.12+room*.6+.005]:r);if(s)connect(s,next);else pelvis=next;s=next}
 const tops=[];
 for(const side of [1,-1]){
   const rows=[],steps=Math.max(2,Math.ceil((upperLeg-hem)/.018));
   for(let j=0;j<=steps;j++){
     const y=mix(hem,upperLeg,j/steps),body=rowAt(human?.legs||legRows,y),hot=smooth(.59,.82,y);
     const floor=short?.073:wide?.078:jog?.059:.062;
     let rx=Math.max(body[3]*(human?1.10:1)+room*.70+.009,floor*(1-hot)+.092*hot),rz=Math.max(body[4]*(human?1.13:1)+room*.70+.009,(floor+.005)*(1-hot)+.102*hot);
     if(y>.58)rx=Math.max(rx,body[1]-(human?.018:.008)-.018*(1-smooth(.58,.78,y)));
     if(!short&&jog){const ankle=1-smooth(hem,Math.min(.33,hem+.17),y);rx=Math.max(body[3]+.009,mix(rx,.042,ankle));rz=Math.max(body[4]+.009,mix(rz,.047,ankle))}
     rows.push([y,side*body[1],body[2],rx,rz]);
   }
   let previous=null;
   for(let j=0;j<rows.length;j++){
    const isTop=j===rows.length-1,ids=ring(rows[j],isTop?((p,a)=>[p[0],p[1]+.025*Math.max(0,side*Math.cos(a))-.010*Math.abs(Math.sin(a)),p[2]]):null);
    if(previous)connect(previous,ids);previous=ids;
   }tops.push(previous);
 }
 connect(tops[0],pelvis,-n/4,n/4);connect(tops[1],pelvis,n/4,3*n/4);
 const [R,L]=tops;
 for(let k=n/4;k<3*n/4;k++){const a=wrap(k),b=wrap(k+1),c=wrap(n/2-k),d=wrap(n/2-k-1);faces.push([R[a],L[c],R[b]],[R[b],L[c],L[d]])}
 faces.push([R[n/4],pelvis[n/4],L[n/4]],[R[3*n/4],L[3*n/4],pelvis[3*n/4]]);
 addSurface(mesh,pts,faces,mat);
}
function buildCloth(slot,item,detail,gender,human){
 const m=[],tag=slot==="top"?3:slot==="bottom"?4:slot==="shoes"?5:6,mat={rgb:col(item.color,[.42,.43,.42]),tag},kind=item.kind,wide=fitFactor(item,"width"),length=fitFactor(item,"height"),room=.011+.017*Math.max(0,wide-1)+clamp(Number(item.ease)||0,0,.026);
 meshDetail=detail;
 if(slot==="top"){
   const long=kind==="long"||kind==="jacket",tank=kind==="tank"||kind==="bra",dress=kind==="dress",jump=kind==="jumpsuit",bra=kind==="bra";
   const learnedLength=Number(item.autoLength),hem=topHem(item,length),from=dress||jump?.98:bra?1.12:hem;
   const rows=bra?shellRows(human?.torso||bodyRows(torsoRows,gender,"torso"),1.125,1.30,room+.009,1.015):shirtRows(from,kind,gender,room,wide,human);
   rings(m,rows,mat,52,(p,a)=>{let [x,y,z]=clothFold(p,a,.0035);const neck=bra?0:smooth(1.420,1.444,y);
     y-=neck*(human?.005:.004+.016*Math.max(0,Math.sin(a)));return [x,y,z]},true);
   surfaceBounds.topTorso=meshBox(m);
   if(!tank&&!jump)for(const side of [-1,1]){
    const sleeveLo=long?clamp(.870-(length-1)*.10,.845,.92):clamp(1.215-(length-1)*.11,1.16,1.255),
    sleeve=shellRows(human?.arms||armRows,sleeveLo,1.395,room+.012,1.045).map(([y,x,z,rx,rz])=>{
      const cuff=1-smooth(sleeveLo,sleeveLo+.07,y);
      const attach=smooth(1.35,1.395,y);
      const shoulder=human?rowAt(human.torso,1.355)[3]*.87:.136;
      return [y,side*mix(x,shoulder,human?attach*.22:attach),z,human?Math.max(rx*1.12+.005*cuff,.042):mix(rx+.005*cuff,.034,attach),human?Math.max(rz*1.12+.004*cuff,.050):mix(rz+.004*cuff,.047,attach)]
    });
    if(human){const b=rowAt(human.torso,1.415),last=sleeve.at(-1);sleeve.push([1.414,side*b[3]*.87,last[2],Math.max(.038,last[3]*.82),Math.max(.041,last[4]*.83)],[1.435,side*rowAt(human.torso,1.435)[3]*.80,last[2],.03,.040]);}
    const start=m.length;
    rings(m,sleeve,{...mat,tag:side<0?3.125:3.25},36,(p,a,j,dense)=>{
      const center=dense[j][1];let [x,y,z]=clothFold(p,a,.0025);
      y+=side*(x-center)*(human?.08:.27);return [x,y,z]
    },true);
    surfaceBounds[side<0?"sleeveL":"sleeveR"]=meshBox(m,start,m.length);
   }
   if(dress){const hemY=clamp((learnedLength>.8?1.425-.36*learnedLength:.44)-(length-1)*.4,.15,.82);rings(m,[[hemY,0,-.013,.218*wide,.143],[hemY+.10,0,-.012,.200*wide,.135],[.74,0,-.010,.180*wide,.125],[.87,0,-.012,.176*wide,.121],[.96,0,-.005,.168*wide,.118],[1.02,0,.002,.147,.10]].filter((r,i,rows)=>i===0||r[0]>rows[i-1][0]).map(r=>fitTorso(r,human,gender,.012)),mat,56)}
    if(jump){pantsSurface(m,item,mat,.075,room,false,human,gender)}
 }else if(slot==="bottom"){
  const short=kind==="short",skirt=kind==="skirt";
  if(skirt){const ratio=Number(item.autoLength),hem=clamp((ratio>.35?1.025-.35*ratio:.50)-(length-1)*.42,.15,.82);rings(m,[[hem,0,-.012,.220*wide,.145],[hem+.10,0,-.013,.20*wide,.139],[.78,0,-.01,.176*wide,.13],[.90,0,-.01,.175*wide,.121],[1.026,0,.002,.143,.098]].filter((r,i,rows)=>i===0||r[0]>rows[i-1][0]).map(r=>fitTorso(r,human,gender,.013)),mat,56)}
  else{
   const ratio=Number(item.autoLength),hem=short?clamp((ratio>.18?1.045-.72*ratio:.57)-(length-1)*.24,.46,.86):
       clamp((ratio>.50?1.045-.92*ratio:.058)-(length-1)*.16,.045,.24);
   pantsSurface(m,item,mat,Math.min(hem,.79),room,short,human,gender);
  }
 }else if(slot==="socks"){
   const h=/knie|lang/i.test(item.style||"")?.44:clamp(.17+(length-1)*.18,.11,.29);
   for(const side of [-1,1]){
    rings(m,shellRows(human?.legs||legRows,.045,h,.005,1.02).map(([y,x,z,rx,rz])=>[y,side*x,z,rx,rz]),mat,36);
    const f=human?rowAt(human.legs,.045):[0,.084,.051,.041,.087];ell(m,[side*f[1],.044,f[2]],[f[3]+.006,.042,f[4]+.006],mat,36,22)
   }
 }else{
   for(const side of [-1,1]){
    const f=human?rowAt(human.legs,.045):[0,.084,.046,.041,.087];ell(m,[side*f[1],.047,f[2]],[Math.max(f[3]+.008,.049*wide),.065,Math.max(f[4]+.010,.097*length)],mat,36,22);ell(m,[side*f[1],.018,f[2]],[Math.max(f[3]+.010,.051*wide),.015,Math.max(f[4]+.012,.099*length)],mat,36,14)
   }
 }
 let minX=1,maxX=-1,minY=2,maxY=-1;for(let i=0;i<m.length;i+=10){minX=Math.min(minX,m[i]);maxX=Math.max(maxX,m[i]);minY=Math.min(minY,m[i+1]);maxY=Math.max(maxY,m[i+1])}
 // x,y,width,height in rest-mesh coordinates. Texture coordinates rotate with the mesh.
 surfaceBounds[slot]=[minX,minY,Math.max(.001,maxX-minX),Math.max(.001,maxY-minY)];
 let minZ=1,maxZ=-1;for(let i=0;i<m.length;i+=10){minZ=Math.min(minZ,m[i+2]);maxZ=Math.max(maxZ,m[i+2])}surfaceBounds[slot+"Depth"]=[minZ,Math.max(.001,maxZ-minZ)];
 return m;
}
function coveredBody(human,garments){
 if(!human||!garments||!Object.values(garments).some(Boolean))return human?.mesh;
 const p=human.points,regions=humanAsset.regions,ids=humanAsset.ids,m=human.mesh,top=garments.top,bottom=garments.bottom;
 const hidden=new Uint8Array(humanAsset.count);
 const kind=top?.kind,tank=kind==="tank"||kind==="bra",long=kind==="long"||kind==="jacket",jump=kind==="jumpsuit",dress=kind==="dress";
 const hem=top?dress||jump?.98:kind==="bra"?1.125:topHem(top,fitFactor(top,"height")):2;
 const cuff=top?(long?clamp(.870-(fitFactor(top,"height")-1)*.10,.845,.92):clamp(1.215-(fitFactor(top,"height")-1)*.11,1.16,1.255)):2;
 const len=bottom?fitFactor(bottom,"height"):1,ratio=Number(bottom?.autoLength);
 const pantHem=jump?.075:bottom?.kind==="short"?clamp((ratio>.18?1.045-.72*ratio:.57)-(len-1)*.24,.46,.79):clamp((ratio>.50?1.045-.92*ratio:.058)-(len-1)*.16,.045,.24);
 for(let i=0;i<hidden.length;i++){
  const y=p[i*3+1],x=Math.abs(p[i*3]),arm=regions[i*2]/255,torso=rowAt(human.torso,y);
  const torsoCovered=top&&y>hem+.015&&y<(kind==="bra"?1.28:1.415)&&arm<.45&&x<torso[3]+.025;
  const sleeveCovered=top&&!tank&&!jump&&arm>.35&&y>cuff+.021&&y<1.396;
  const pantsCovered=(jump||bottom&&bottom.kind!=="skirt")&&arm<.25&&y>pantHem+.013&&y<1.039;
  hidden[i]=torsoCovered||sleeveCovered||pantsCovered?1:0;
 }
 const kept=new Float32Array(m.length);let at=0;
 for(let j=0;j<ids.length;j+=3){if(hidden[ids[j]]&&hidden[ids[j+1]]&&hidden[ids[j+2]])continue;kept.set(m.subarray(j*10,j*10+30),at);at+=30}
 return kept.subarray(0,at)
}
function buildGeometry(detail=1,gender="female",opts={}){
 const human=humanAsset?blendHuman({...opts,gender}):null,base=coveredBody(human,opts.garments)||baked?.[gender==="male"?"male":"female"]||buildBaseGeometry(detail,gender),parts=[base];surfaceBounds={};
 for(const slot of slots){const item=opts.garments?.[slot];if(item)parts.push(buildCloth(slot,item,detail,gender,human))}
 const all=new Float32Array(parts.reduce((n,a)=>n+a.length,0));let at=0;for(const p of parts){all.set(p,at);at+=p.length}return all
}
function textureFor(slot){
 const item=settings.garments?.[slot],src=item?.photo;if(!src)return null;
 if(!texCache.has(src)){
  const record={ready:false};texCache.set(src,record);const img=new Image();
  img.onload=()=>{
   let w=img.naturalWidth,h=img.naturalHeight,scale=Math.min(1,768/Math.max(w,h));let c=document.createElement("canvas");c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,c.width,c.height);if((slot==="top"||slot==="bottom")&&!item?.textured6)globalThis.ClosettePhotoFit?.soften(c,.24);record.w=c.width;record.h=c.height;record.data=ctx.getImageData(0,0,c.width,c.height).data;record.canvas=c;record.ready=true;try{paint()}catch(e){if(mode==="webgl")useSoftware();else staticFallback(e)}
  };img.onerror=()=>{record.failed=true};img.src=src;
  // Limit memory from switching many garments.
  if(texCache.size>8){const key=texCache.keys().next().value;if(key!==src)texCache.delete(key)}
 }
 const rec=texCache.get(src);return rec?.ready?rec:null
}
function textureFit(slot){const f=settings.garments?.[slot]?.fit||{};return settings.garments?.[slot]?.textured6?[1,1,clamp(Number(f.x)||0,-.12,.12),clamp(Number(f.y)||0,-.12,.12)]:[fitFactor(settings.garments?.[slot],"width"),fitFactor(settings.garments?.[slot],"height"),clamp(Number(f.x)||0,-.7,.7),clamp(Number(f.y)||0,-.7,.7)]}
function slotForTag(tag){return tag>=3&&tag<3.5?"top":tag===4?"bottom":tag===5?"shoes":tag===6?"socks":null}
function atlasUV(x,y,tag){
 const sleeve=tag===3.125||tag===3.25,side=tag===3.125?-1:1,box=surfaceBounds[sleeve?(side<0?"sleeveL":"sleeveR"):"topTorso"]||surfaceBounds.top||[0,0,1,1],f=textureFit("top");
 let u=(x-box[0])/box[2],v=(box[1]+box[3]-y)/box[3];
 u=(u-.5)/f[0]+.5-f[2];v=(v-.5)/f[1]+.5-f[3];
 if(u<0||u>1||v<0||v>1)return [-2,-2];
 return [sleeve?(side<0?.5:.75)+.002+u*.246:.002+u*.496,v];
}
function multiPixel(tex,slot,tag,x,y,z,nx,nz){
 const item=settings.garments[slot],box=surfaceBounds[slot],depth=surfaceBounds[slot+"Depth"],f=textureFit(slot),back=nz<0,right=nx<0,xx=(x-box[0])/box[2],zz=(z-depth[0])/depth[1],vy=(box[1]+box[3]-y)/box[3];
 let u=back?1-xx:xx,v=vy,su=right?zz:1-zz,sv=vy;
 function adjust(u,v){return [(u-.5)/f[0]+.5-f[2],(v-.5)/f[1]+.5-f[3]]}
 [u,v]=adjust(u,v);[su,sv]=adjust(su,sv);
 if(slot==="top"&&item.viewFlags?.[back?2:0]){const sleeve=tag===3.125||tag===3.25,side=tag===3.125?-1:1,b=surfaceBounds[sleeve?(side<0?"sleeveL":"sleeveR"):"topTorso"]||box;let tx=(x-b[0])/b[2],ty=(b[1]+b[3]-y)/b[3];
  if(back)tx=1-tx;[tx,ty]=adjust(tx,ty);if(tx<0||tx>1||ty<0||ty>1){u=v=-2}else{u=sleeve?((back?-side:side)<0?.5:.75)+.002+tx*.246:.002+tx*.496;v=ty}
 }
 const wz=Math.abs(nz)**4,wx=Math.abs(nx)**4,total=wz+wx||1;let r=0,g=0,b=0,a=0;
 function sample(px,py,ox,oy,w){if(px<0||px>1||py<0||py>1)return;const ix=Math.min(tex.w-1,Math.floor((ox+.003+px*.494)*tex.w)),iy=Math.min(tex.h-1,Math.floor((oy+.003+py*.494)*tex.h)),j=(iy*tex.w+ix)*4,weight=w*tex.data[j+3]/255;r+=tex.data[j]*weight;g+=tex.data[j+1]*weight;b+=tex.data[j+2]*weight;a+=weight}
 sample(u,v,0,back?.5:0,wz/total);sample(su,sv,.5,right?0:.5,wx/total);return a>0?[r/a,g/a,b/a,a]:null;
}
function uv(x,y,slot,tag){if(slot==="top"&&settings.garments?.top?.atlas)return atlasUV(x,y,tag);const box=surfaceBounds[slot]||[0,0,1,1],f=textureFit(slot);return [((x-box[0])/box[2]-.5)/f[0]+.5-f[2],((box[1]+box[3]-y)/box[3]-.5)/f[1]+.5-f[3]]}

let geometry=null,canvas=null,gl=null,program=null,uniforms=null,vertexCount=0,observer=null,host=null,settings={},rotation=0,mode="",soft=null,softFrame=0,meshGender="",gpuBuffer=null;
const vert=`
 attribute vec3 aPosition; attribute vec3 aNormal; attribute vec3 aColor; attribute float aTag;
 uniform float uAngle; uniform float uAspect; uniform vec4 uShape; uniform vec4 uMeasures; uniform vec2 uCamera;
 varying vec3 vNormal; varying vec3 vColor; varying float vTag; varying vec3 vPosition; varying vec3 vLocal; varying float vFront;varying vec3 vRestNormal;
 void main(){
  float c=cos(uAngle),s=sin(uAngle); mat3 rot=mat3(c,0.,-s,0.,1.,0.,s,0.,c);
  float y=aPosition.y;float bodyScale;
  if(y<.90)bodyScale=mix(mix(1.,uShape.z,.38),uShape.z,smoothstep(.12,.90,y));
  else if(y<1.09)bodyScale=mix(uShape.z,uShape.y,smoothstep(.90,1.09,y));
  else if(y<1.25)bodyScale=mix(uShape.y,uShape.x,smoothstep(1.09,1.25,y));
  else if(y<1.38)bodyScale=mix(uShape.x,uShape.w,smoothstep(1.25,1.38,y));
  else bodyScale=mix(uShape.w,1.,smoothstep(1.38,1.49,y));
  vec3 p=aPosition;p.x*=bodyScale;p.z*=mix(1.,bodyScale,.45)*mix(uMeasures.z,1.,smoothstep(1.38,1.49,y));
  if(y<.89)p.y=y*uMeasures.y;else if(y<1.48)p.y=.89*uMeasures.y+(y-.89)*(1.48*uMeasures.x-.89*uMeasures.y)/.59;else p.y=y+1.48*(uMeasures.x-1.);
  vec3 world=rot*p; vPosition=world; vNormal=normalize(rot*vec3(aNormal.x/bodyScale,aNormal.y,aNormal.z));
  vColor=aColor;vTag=aTag;vLocal=aPosition;vFront=aNormal.z;vRestNormal=aNormal;
  gl_Position=vec4(world.x/(uCamera.x*.5*uAspect),(world.y-uCamera.y)/(uCamera.x*.5),-world.z/.85,1.);
 }`;
const frag=`
 precision mediump float; varying vec3 vNormal; varying vec3 vColor; varying float vTag; varying vec3 vPosition; varying vec3 vLocal; varying float vFront;varying vec3 vRestNormal;
 uniform sampler2D uTexTop;uniform sampler2D uTexBottom;uniform sampler2D uTexShoes;uniform sampler2D uTexSocks;
 uniform vec4 uBoxTop;uniform vec4 uBoxBottom;uniform vec4 uBoxShoes;uniform vec4 uBoxSocks;
 uniform vec4 uFitTop;uniform vec4 uFitBottom;uniform vec4 uFitShoes;uniform vec4 uFitSocks;
 uniform vec2 uSockReady;uniform vec2 uDepthSocks;uniform vec3 uTextureReady; uniform float uTopAtlas;uniform vec3 uMulti;uniform vec2 uDepthTop;uniform vec2 uDepthBottom;uniform vec2 uDepthShoes;uniform vec4 uViewFlags;uniform vec4 uBoxTorso;uniform vec4 uBoxSleeveL;uniform vec4 uBoxSleeveR;
 vec4 sampleCloth(sampler2D tex,vec4 box,vec4 fit){
  vec2 p=vec2((vLocal.x-box.x)/box.z,(box.y+box.w-vLocal.y)/box.w);
  p=(p-.5)/fit.xy+.5-fit.zw;
  if(p.x<0.||p.x>1.||p.y<0.||p.y>1.)return vec4(0.);
  return texture2D(tex,p);
 }
 vec4 sampleTopAtlas(){
  bool sleeve=vTag>3.07;bool left=vTag<3.20;vec4 box=sleeve?(left?uBoxSleeveL:uBoxSleeveR):uBoxTorso;
  vec2 p=vec2((vLocal.x-box.x)/box.z,(box.y+box.w-vLocal.y)/box.w);
  p=(p-.5)/uFitTop.xy+.5-uFitTop.zw;
  if(p.x<0.||p.x>1.||p.y<0.||p.y>1.)return vec4(0.);
  p.x=sleeve?(left?.5:.75)+.002+p.x*.246:.002+p.x*.496;
  return texture2D(uTexTop,p);
 }
 vec4 sampleTile(sampler2D tex,vec2 p,vec2 offset){
  if(p.x<0.||p.x>1.||p.y<0.||p.y>1.)return vec4(0.);
  return texture2D(tex,offset+(p*.494+.003));
 }
 vec2 normalizedTop(bool back){
  bool sleeve=vTag>3.07;bool left=vTag<3.20;vec4 box=sleeve?(left?uBoxSleeveL:uBoxSleeveR):uBoxTorso;
  vec2 p=vec2((vLocal.x-box.x)/box.z,(box.y+box.w-vLocal.y)/box.w);
  if(back)p.x=1.-p.x;
  p=(p-.5)/uFitTop.xy+.5-uFitTop.zw;
  if(p.x<0.||p.x>1.||p.y<0.||p.y>1.)return vec2(-3.);
  if(back)left=!left;
  p.x=sleeve?(left?.5:.75)+.002+p.x*.246:.002+p.x*.496;
  return p;
 }
 vec4 sampleMulti(sampler2D tex,vec4 box,vec4 fit,vec2 depth,bool top){
  vec3 rest=normalize(vRestNormal);
  float vy=(box.y+box.w-vLocal.y)/box.w;float xx=(vLocal.x-box.x)/box.z,zz=(vLocal.z-depth.x)/depth.y;
  bool back=rest.z<0.;bool rightSide=rest.x<0.;
  vec2 f=vec2(back?1.-xx:xx,vy),side=vec2(rightSide?zz:1.-zz,vy);
  f=(f-.5)/fit.xy+.5-fit.zw;side=(side-.5)/fit.xy+.5-fit.zw;
  if(top&&((!back&&uViewFlags.x>.5)||(back&&uViewFlags.z>.5)))f=normalizedTop(back);
  vec4 a=sampleTile(tex,f,back?vec2(0.,.5):vec2(0.,0.)),b=sampleTile(tex,side,rightSide?vec2(.5,0.):vec2(.5,.5));
  float wz=pow(abs(rest.z),4.),wx=pow(abs(rest.x),4.),total=max(wz+wx,.0001);
  a.a*=wz/total;b.a*=wx/total;float alpha=a.a+b.a;
  return vec4((a.rgb*a.a+b.rgb*b.a)/max(alpha,.0001),alpha);
 }
 void main(){
  vec3 n=normalize(vNormal);vec3 base=vColor;vec4 ink=vec4(0.);float ready=0.;
  if(vTag>5.5&&vTag<6.5){ink=uSockReady.y>.5?sampleMulti(uTexSocks,uBoxSocks,uFitSocks,uDepthSocks,false):sampleCloth(uTexSocks,uBoxSocks,uFitSocks);ready=uSockReady.x*(uSockReady.y>.5?1.:smoothstep(-.12,.65,vFront));}
  else if(vTag>4.5&&vTag<5.5){ink=uMulti.z>.5?sampleMulti(uTexShoes,uBoxShoes,uFitShoes,uDepthShoes,false):sampleCloth(uTexShoes,uBoxShoes,uFitShoes);ready=uTextureReady.z*(uMulti.z>.5?1.:smoothstep(-.12,.65,vFront));}
  else if(vTag>3.5&&vTag<4.5){ink=uMulti.y>.5?sampleMulti(uTexBottom,uBoxBottom,uFitBottom,uDepthBottom,false):sampleCloth(uTexBottom,uBoxBottom,uFitBottom);ready=uTextureReady.y*(uMulti.y>.5?1.:smoothstep(-.12,.65,vFront));}
  else if(vTag>2.5&&vTag<3.5){ink=uMulti.x>.5?sampleMulti(uTexTop,uBoxTop,uFitTop,uDepthTop,true):uTopAtlas>.5?sampleTopAtlas():sampleCloth(uTexTop,uBoxTop,uFitTop);ready=uTextureReady.x*(uMulti.x>.5?1.:smoothstep(-.12,.65,vFront));}
  base=mix(base,ink.rgb,ink.a*ready);
  vec3 key=normalize(vec3(-.6,.85,.85));vec3 fill=normalize(vec3(.8,.3,-.25));
  float diffuse=max(0.,dot(n,key));float secondary=max(0.,dot(n,fill));float rim=pow(1.-abs(n.z),2.)*.10;
  float spec=pow(max(0.,dot(n,normalize(key+vec3(0.,0.,1.)))),40.)*.075;
  float ao=mix(.85,1.,smoothstep(0.,.45,vPosition.y));
  vec3 color=base*(.64+.46*diffuse+.18*secondary+rim)*ao+vec3(spec);
  gl_FragColor=vec4(clamp(color,0.,1.),1.);
 }`;
function compile(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
function initialize(){
 canvas=document.createElement("canvas");canvas.className="avatar-canvas";canvas.setAttribute("aria-label","Dreidimensionale, frei drehbare Closette-Figur");canvas.setAttribute("role","img");
 gl=canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:false,powerPreference:"low-power"});
 if(!gl)throw Error("WebGL ist nicht verfügbar");
 program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vert));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,frag));gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);geometry=buildGeometry(1,settings.gender||"female",settings);meshGender=meshKey();vertexCount=geometry.length/10;
 gpuBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,gpuBuffer);gl.bufferData(gl.ARRAY_BUFFER,geometry,gl.STATIC_DRAW);
 for(const [name,size,offset] of [["aPosition",3,0],["aNormal",3,12],["aColor",3,24],["aTag",1,36]]){const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,40,offset);}
 uniforms=Object.fromEntries(["uAngle","uAspect","uShape","uMeasures","uCamera","uTexTop","uTexBottom","uTexShoes","uTexSocks","uBoxSocks","uFitSocks","uDepthSocks","uSockReady","uBoxTop","uBoxBottom","uBoxShoes","uFitTop","uFitBottom","uFitShoes","uTextureReady","uTopAtlas","uMulti","uDepthTop","uDepthBottom","uDepthShoes","uViewFlags","uBoxTorso","uBoxSleeveL","uBoxSleeveR"].map(n=>[n,gl.getUniformLocation(program,n)]));
 gpuTextures={};gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.clearColor(0,0,0,0);mode="webgl";
 canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();if(e.target===canvas)useSoftware()});
 
}
// A genuine CPU triangle rasterizer, using the same mesh and a z-buffer.
// This keeps free rotation working even if WebGL is disabled on a device.
function initSoftware(){
 canvas=document.createElement("canvas");canvas.className="avatar-canvas";canvas.setAttribute("role","img");canvas.setAttribute("aria-label","Dreidimensionale, frei drehbare Closette-Figur");
 const ctx=canvas.getContext("2d",{alpha:true});if(!ctx)throw Error("Canvas nicht verfügbar");
 const geo=buildGeometry(.73,settings.gender||"female",settings),count=geo.length/10;meshGender=meshKey();
 soft={ctx,geo,projected:new Float32Array(count*10),image:null,z:null,w:0,h:0};mode="software";
}
function staticFallback(err){
 console.warn("Closette figure fallback",err);
 if(host){host.classList.add("avatar-fallback");host.dataset.renderer="static"}
 if(canvas){canvas.remove();canvas=null}gl=null;mode="";
}
function useSoftware(){
 if(mode==="software")return;
 const h=host;try{if(canvas)canvas.remove();canvas=null;gl=null;mode="";initSoftware();if(h){h.classList.remove("avatar-fallback");h.dataset.renderer="software";h.appendChild(canvas);scheduleSoft()}}catch(e){staticFallback(e)}
}
function scheduleSoft(){
 if(!softFrame)softFrame=requestAnimationFrame(()=>{softFrame=0;try{paintSoft()}catch(e){staticFallback(e)}});
}
function paintSoft(){
 if(mode!=="software"||!canvas||!host?.isConnected)return;
 const cw=host.clientWidth,ch=host.clientHeight;if(!cw||!ch)return;
 const d=Math.min(1.7,640/ch,400/cw),w=Math.max(1,Math.round(cw*d)),h=Math.max(1,Math.round(ch*d)),r=soft;
 if(r.w!==w||r.h!==h){canvas.width=w;canvas.height=h;r.w=w;r.h=h;r.image=r.ctx.createImageData(w,h);r.z=new Float32Array(w*h)}
 const pix=r.image.data,zbuf=r.z,g=r.geo,p=r.projected;p.fill(0);pix.fill(0);zbuf.fill(-Infinity);
 const theta=rotation*PI/180,co=Math.cos(theta),si=Math.sin(theta),shape=renderingShape(settings),hair=hairs[settings.hair]||hairs.espresso;
 const textures=Object.fromEntries(slots.map(k=>[k,textureFor(k)])),unit=h/shape.camera;
 for(let i=0,j=0;i<g.length;i+=10,j+=10){
   let y=g[i+1],b=xScale(y,shape),wy=heightY(y,shape);
   let X=g[i]*b,Z=g[i+2]*(1+.45*(b-1))*mix(shape.depth,1,smooth(1.38,1.49,y)),wx=co*X+si*Z,wz=-si*X+co*Z;
   let nx=co*g[i+3]/b+si*g[i+5],ny=g[i+4],nz=-si*g[i+3]/b+co*g[i+5],nl=1/Math.sqrt(nx*nx+ny*ny+nz*nz||1);nx*=nl;ny*=nl;nz*=nl;
   const k=Math.max(0,-.45*nx+.63*ny+.63*nz),f=Math.max(0,.92*nx+.34*ny-.287*nz),rim=(1-Math.abs(nz))**2*.10,spec=Math.max(0,-.28*nx+.40*ny+.872*nz)**28*.06;
   const light=(.65+.43*k+.19*f+rim)*(.88+.12*Math.min(1,y/.45)),tag=g[i+9],slot=slotForTag(tag);
   p[j]=w*.5+wx*unit;p[j+1]=h*.5-(wy-shape.center)*unit;p[j+2]=wz;
   p[j+3]=255*Math.min(1,g[i+6]*light+spec);p[j+4]=255*Math.min(1,g[i+7]*light+spec);p[j+5]=255*Math.min(1,g[i+8]*light+spec);
   const tex=slot?uv(g[i],y,slot,tag):[0,0];p[j+6]=tex[0];p[j+7]=tex[1];p[j+8]=smooth(-.12,.65,g[i+5]);p[j+9]=light;
 }
 for(let a=0;a<p.length;a+=30){
  const b=a+10,c=a+20,ax=p[a],ay=p[a+1],bx=p[b],by=p[b+1],cx=p[c],cy=p[c+1];
  const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(det)<.015)continue;
  const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));
  const inv=1/det,du=(by-cy)*inv,dv=(cy-ay)*inv,dyu=(cx-bx)*inv,dyv=(ax-cx)*inv;
  let u0=du*(x0+.5-cx)+dyu*(y0+.5-cy),v0=dv*(x0+.5-cx)+dyv*(y0+.5-cy);
  const az=p[a+2],bz=p[b+2],cz=p[c+2],ar=p[a+3],br=p[b+3],cr=p[c+3],ag=p[a+4],bg=p[b+4],cg=p[c+4],ab=p[a+5],bb=p[b+5],cb=p[c+5];
  const tag=g[a+9],slot=slotForTag(tag),tex=slot?textures[slot]:null;
  for(let y=y0;y<=y1;y++,u0+=dyu,v0+=dyv){let u=u0,v=v0,idx=y*w+x0;for(let x=x0;x<=x1;x++,idx++,u+=du,v+=dv){
    const t=1-u-v;if(u<-.001||v<-.001||t<-.001)continue;
    const z=u*az+v*bz+t*cz;if(z<=zbuf[idx])continue;zbuf[idx]=z;
    const q=idx*4;pix[q]=u*ar+v*br+t*cr;pix[q+1]=u*ag+v*bg+t*cg;pix[q+2]=u*ab+v*bb+t*cb;pix[q+3]=255;
    if(tex&&settings.garments?.[slot]?.multi){
     const x=u*g[a]+v*g[b]+t*g[c],y=u*g[a+1]+v*g[b+1]+t*g[c+1],z0=u*g[a+2]+v*g[b+2]+t*g[c+2],nx=u*g[a+3]+v*g[b+3]+t*g[c+3],nz=u*g[a+5]+v*g[b+5]+t*g[c+5],ink=multiPixel(tex,slot,tag,x,y,z0,nx,nz),light=u*p[a+9]+v*p[b+9]+t*p[c+9];
     if(ink)for(let k=0;k<3;k++)pix[q+k]=mix(pix[q+k],ink[k]*light,ink[3]);
    }else if(tex){const tx=u*p[a+6]+v*p[b+6]+t*p[c+6],ty=u*p[a+7]+v*p[b+7]+t*p[c+7];if(tx>=0&&tx<=1&&ty>=0&&ty<=1){
     const j=(Math.min(tex.h-1,Math.round(ty*(tex.h-1)))*tex.w+Math.min(tex.w-1,Math.round(tx*(tex.w-1))))*4,alpha=tex.data[j+3]/255*(u*p[a+8]+v*p[b+8]+t*p[c+8]),light=u*p[a+9]+v*p[b+9]+t*p[c+9];
     for(let k=0;k<3;k++)pix[q+k]=mix(pix[q+k],tex.data[j+k]*light,alpha)
    }}
  }}
 }
 r.ctx.putImageData(r.image,0,0);
}
function bindTextures(){
 const ready=[],multi=[];
 slots.forEach((slot,i)=>{
  const label=slot[0].toUpperCase()+slot.slice(1),record=textureFor(slot),src=settings.garments?.[slot]?.photo,old=gpuTextures[slot];gl.activeTexture(gl.TEXTURE0+i);
  if(!old||old.src!==src||old.record!==record){
   if(old)gl.deleteTexture(old.tex);
   const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
   if(record)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,record.canvas);
   else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,0]));
   gpuTextures[slot]={tex,src,record};
  }else gl.bindTexture(gl.TEXTURE_2D,old.tex);
  gl.uniform1i(uniforms["uTex"+label],i);gl.uniform4fv(uniforms["uBox"+label],surfaceBounds[slot]||[0,0,1,1]);gl.uniform4fv(uniforms["uFit"+label],textureFit(slot));ready.push(record?1:0);multi.push(settings.garments?.[slot]?.multi?1:0);gl.uniform2fv(uniforms["uDepth"+label],surfaceBounds[slot+"Depth"]||[-.12,.24]);
 });
 gl.uniform3fv(uniforms.uTextureReady,ready.slice(0,3));gl.uniform3fv(uniforms.uMulti,multi.slice(0,3));gl.uniform2fv(uniforms.uSockReady,[ready[3],multi[3]]);gl.uniform4fv(uniforms.uViewFlags,settings.garments?.top?.viewFlags||[0,0,0,0]);gl.uniform1f(uniforms.uTopAtlas,settings.garments?.top?.atlas?1:0);
 for(const [name,key] of [["uBoxTorso","topTorso"],["uBoxSleeveL","sleeveL"],["uBoxSleeveR","sleeveR"]])gl.uniform4fv(uniforms[name],surfaceBounds[key]||[0,0,1,1]);
}
function paint(){
 if(mode==="software"){scheduleSoft();return;}
 if(!gl||!canvas||!host||!host.isConnected)return;if(gl.isContextLost()){useSoftware();return;}
 const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
 const d=Math.min(2,window.devicePixelRatio||1),width=Math.max(1,Math.round(w*d)),height=Math.max(1,Math.round(h*d));
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
 gl.viewport(0,0,width,height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
 const shape=renderingShape(settings),palette=clothingColors(settings);
 gl.uniform1f(uniforms.uAngle,rotation*PI/180);gl.uniform1f(uniforms.uAspect,w/h);
 gl.uniform4f(uniforms.uShape,shape.chest,shape.waist,shape.hips,shape.shoulder);
 gl.uniform4f(uniforms.uMeasures,shape.height,shape.leg,shape.depth,0);gl.uniform2f(uniforms.uCamera,shape.camera,shape.center);
 bindTextures();
 gl.drawArrays(gl.TRIANGLES,0,vertexCount);
 if(gl.getError()!==gl.NO_ERROR)useSoftware();
}
function clothingColors(opts={}){let c=opts.clothes||{};return {top:col(c.top,[.73,.75,.73]),bottom:col(c.bottom,[.39,.43,.42]),shoes:col(c.shoes,[.87,.86,.81]),long:!!c.long}}
function meshKey(){return [settings.gender||"female",meshRevision,humanProfileKey(settings),...slots.map(k=>{const g=settings.garments?.[k];return g?[g.id,g.kind,g.color,g.fit?.width,g.fit?.height,g.autoLength,g.style,g.ease].join(":"):""} )].join("|")}
function refreshGender(){
 let desired=settings.gender||"female",key=meshKey();if(meshGender===key)return;meshGender=key;
 if(mode==="webgl"){geometry=buildGeometry(1,desired,settings);vertexCount=geometry.length/10;gl.bindBuffer(gl.ARRAY_BUFFER,gpuBuffer);gl.bufferData(gl.ARRAY_BUFFER,geometry,gl.STATIC_DRAW)}
 else if(mode==="software"){const geo=buildGeometry(.73,desired,settings);soft.geo=geo;soft.projected=new Float32Array(geo.length)}
}
function mount(next,opts={},deg=0){
 host=next;settings=opts;rotation=deg;loadBaked();
 try{if(!mode||!canvas){try{initialize()}catch(err){console.info("Closette nutzt Software-3D");gl=null;initSoftware()}}refreshGender();next.classList.remove("avatar-fallback");next.dataset.renderer=mode;next.appendChild(canvas);canvas.classList.remove("avatar-unavailable");
  if(observer)observer.disconnect();if(typeof ResizeObserver!=="undefined"){observer=new ResizeObserver(paint);observer.observe(next);}paint();return true;
 }catch(err){if(mode==="webgl"){useSoftware();return mode==="software";}staticFallback(err);return false;}
}
function setAngle(deg){rotation=deg;paint()}
function unmount(){if(observer)observer.disconnect();host=null;}
globalThis.ClosetteAvatar={mount,setAngle,unmount,buildGeometry,hairs,genders,modelMetrics,topHem,installHumanMesh,blendHuman,renderingShape};
})();

