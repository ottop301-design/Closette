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
 return {chest:scale("chest","chest",90),waist:scale("waist","waist",74),hips:scale("hips","hips",98),shoulder:scale("shoulder","shoulder",39),depth:clamp(num(photo.depth)||1,.80,1.25),height:hs,leg:clamp(num(m.inseam)?num(m.inseam)/77:hs,.78,1.23),camera:2.12+(.80*(hs-1)),center:(2.12+.80*(hs-1))/2-.015};
}
function xScale(y,a){
 if(y<.90)return mix(mix(1,a.hips,.38),a.hips,smooth(.12,.90,y));
 if(y<1.09)return mix(a.hips,a.waist,smooth(.90,1.09,y));
 if(y<1.25)return mix(a.waist,a.chest,smooth(1.09,1.25,y));
 if(y<1.38)return mix(a.chest,a.shoulder,smooth(1.25,1.38,y));
 return mix(a.shoulder,1,smooth(1.38,1.49,y));
}
function heightY(y,a){return y<.89?y*a.leg:y<1.48?.89*a.leg+(y-.89)*(1.48*a.height-.89*a.leg)/.59:y+1.48*(a.height-1)}
function modelMetrics(opts={}){const a=proportions(opts);return {shape:a,percent:y=>clamp(50-(heightY(y,a)-a.center)*100/a.camera,0,100)}}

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
function rings(mesh,rows,mat,segments=40,warp=null){
 segments=Math.max(12,Math.round(segments*meshDetail));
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
function buildGeometry(detail=1,gender="female"){
 meshDetail=detail;const m=[];
 // Base leggings: continuous pelvis over long, individually shaped legs.
 rings(m,[[.824,0,0,.115,.07],[.865,0,-.005,.148,.096],[.91,0,-.01,.167,.112],[.965,0,-.003,.161,.103],[1.015,0,.003,.138,.086],[1.036,0,.005,.127,.080]],mats.pants,48);
 for(const side of [-1,1]){
  const X=x=>side*x;
  rings(m,[[.064,X(.085),-.006,.028,.03],[.10,X(.084),-.006,.036,.038],[.19,X(.085),-.005,.042,.044],[.30,X(.083),-.014,.055,.063],[.395,X(.081),-.001,.051,.056],[.455,X(.081),.008,.047,.05],[.51,X(.081),.006,.052,.054],[.61,X(.081),0,.064,.071],[.72,X(.081),-.008,.077,.085],[.82,X(.081),-.011,.084,.093],[.90,X(.081),-.006,.083,.095],[.945,X(.077),0,.073,.080]],mats.pants,40);
  // White low profile slip-on shoes, with a separate sole.
  ell(m,[X(.086),.047,.046],[.046,.044,.091],mats.shoes,36,22);
  ell(m,[X(.086),.017,.049],[.048,.013,.095],mats.sole,36,14);
 }
 // Knit crewneck top, fitted but not anatomically exposed. Sculpted waist and shoulder transition.
 rings(m,[[.988,0,.002,.137,.085],[1.000,0,.005,.137,.086],[1.045,0,.006,.123,.082],[1.095,0,.004,.115,.080],[1.145,0,.003,.125,.089],[1.205,0,.013,.145,.104],[1.255,0,.014,.152,.106],[1.315,0,.002,.165,.091],[1.359,0,-.001,.183,.076],[1.389,0,-.002,.175,.064],[1.415,0,.001,.122,.058],[1.438,0,.002,.067,.048],[1.448,0,.003,.053,.041]],mats.tee,56);
 rings(m,[[.989,0,.002,.1375,.0855],[1.004,0,.005,.138,.0865]],mats.trim,48);
 // Neck and subtle collar band.
 rings(m,[[1.421,0,.006,.050,.047],[1.459,0,.008,.041,.039],[1.490,0,.008,.038,.036],[1.510,0,.009,.043,.039]],mats.skin,32);
 rings(m,[[1.430,0,.004,.068,.050],[1.441,0,.004,.060,.046],[1.448,0,.004,.054,.043]],mats.trim,40);
 for(const side of [-1,1]){
  const X=x=>side*x;
  // Flesh-toned lower arms, away from torso to keep an elegant A-pose.
  rings(m,[[.848,X(.258),.007,.019,.019],[.884,X(.248),.008,.024,.024],[.938,X(.234),.009,.030,.031],[1.007,X(.219),.008,.035,.036],[1.069,X(.205),.003,.039,.039],[1.117,X(.196),-.002,.036,.036],[1.175,X(.190),-.006,.041,.045],[1.230,X(.182),-.009,.048,.050],[1.294,X(.173),-.002,.050,.050]],mats.arm,34);
  // Short sleeve drapes over the arm and overlaps the shirt seamlessly.
  rings(m,[[1.214,X(.183),-.007,.053,.056],[1.234,X(.180),-.006,.055,.056],[1.285,X(.174),-.002,.057,.058],[1.337,X(.165),-.003,.053,.054],[1.372,X(.157),-.005,.040,.042],[1.392,X(.149),-.003,.016,.018]],mats.tee,38);
  rings(m,[[1.212,X(.183),-.007,.0545,.0565],[1.224,X(.182),-.007,.055,.057]],mats.trim,34);
  ell(m,[X(.263),.824,.007],[.023,.036,.014],mats.skin,30,18,side*-.20);
  for(let f=0;f<4;f++){const dx=(f-1.5)*.010;ell(m,[X(.263+dx),.792+.005*Math.abs(f-1.2),.010],[.0062,.024-.003*Math.abs(f-1.2),.008],mats.skin,12,10,side*-.14);}
  // Thumb tucked close to the palm; fingers remain simplified as in a designer doll.
  ell(m,[X(.242),.818,.017],[.007,.019,.009],mats.skin,18,12,side*.18);
 }
 // Adult fashion mannequin: roughly seven-and-a-half head lengths, restrained facial detail.
 // A sculpted continuous face avoids the oversized toy head and balloon features.
 const headRows=[[1.481,0,.026,.008,.015],[1.493,0,.026,.030,.037],[1.511,0,.019,.052,.054],[1.537,0,.007,.066,.070],[1.565,0,.002,.075,.078],[1.593,0,-.002,.077,.081],[1.622,0,-.005,.074,.081],[1.653,0,-.009,.070,.078],[1.681,0,-.013,.061,.069],[1.710,0,-.014,.042,.049],[1.727,0,-.015,.004,.006]];
 const faceWarp=([x,y,z],a)=>{
   const front=Math.max(0,Math.sin(a));const brow=Math.exp(-1*((y-1.621)/.011)**2)*.0035;
   const socket=Math.exp(-1*((y-1.604)/.012)**2)*Math.exp(-1*((Math.abs(x)-.030)/.014)**2)*.0045;
   const cheeks=Math.exp(-1*((y-1.58)/.016)**2)*Math.exp(-1*((Math.abs(x)-.043)/.018)**2)*.004;
   return [x,y,z+front*(brow-socket+cheeks)];
 };
 rings(m,headRows,mats.skin,72,faceWarp);
 for(const side of [-1,1]){
  const X=x=>side*x;
  ell(m,[X(.074),1.586,-.006],[.012,.025,.013],mats.skin,30,20,side*-.13);
  ell(m,[X(.080),1.588,.003],[.005,.014,.005],mats.shade,20,14);
  // Narrow, open eyes and softly defined lids; realistic scale at full-body size.
  const eyeCenter=X(.029);
  ell(m,[eyeCenter,1.606,.073],[.017,.006,.007],mats.eye,32,14);
  ell(m,[eyeCenter,1.606,.079],[.005,.005,.0028],mats.iris,24,16);
  ell(m,[eyeCenter,1.606,.0812],[.0024,.0028,.0014],mats.pupil,20,14);
  const lid=[],brow=[];
  for(let j=0;j<=16;j++){const t=j/16,x=eyeCenter+(t-.5)*.033;
   lid.push([x,1.606+.006*Math.sin(t*PI),.075-.11*Math.abs(x)*Math.abs(x)/.07]);
   brow.push([x,1.624+.0035*Math.sin(t*PI),.077-.22*Math.abs(x)*Math.abs(x)/.07]);
  }
  tube(m,lid,.0015,mats.eyeCurve,10);tube(m,brow,.0022,mats.brows,10);
 }
 rings(m,[[1.566,0,.078,.008,.004],[1.571,0,.089,.012,.007],[1.578,0,.092,.012,.011],[1.592,0,.079,.010,.008],[1.613,0,.076,.007,.006],[1.626,0,.075,.004,.003]],mats.skin,32);
 for(const side of [-1,1])ell(m,[side*.008,1.571,.084],[.006,.004,.006],mats.skin,22,12);
 const lips=[];for(let j=0;j<=24;j++){const x=(j/24-.5)*.038,t=Math.abs(x/.019);lips.push([x,1.550+.0022*t*t,.075-.09*x*x/.02])}
 tube(m,lips,.0017,mats.lip,10);
 // A closely fitted, continuous hairstyle with a natural side part and tapered hairline.
 {
  const pts=[],faces=[],S=Math.max(40,Math.round(88*meshDetail)),R=Math.max(17,Math.round(44*meshDetail));
  for(let j=0;j<=R;j++)for(let k=0;k<S;k++){
   const a=k*TAU/S,front=Math.sin(a),temple=Math.abs(Math.cos(a));
   const end=gender==="male"?1.56-.48*front+.09*temple:1.81-.69*front+.07*temple;
   const phi=.008+(end-.008)*j/R;
   const flow=a*23+phi*5+.9*Math.sin(a*2);
   const wave=1+(.008*Math.cos(flow)+.004*Math.cos(flow*2))*Math.sin(phi);
   const sidePart=1+.016*Math.sin(a+phi*.6),topLift=gender==="male"?.006*Math.cos(a+.4)*Math.sin(phi):.003*Math.sin(a)*Math.sin(phi);
   pts.push([.081*wave*sidePart*Math.sin(phi)*Math.cos(a),1.625+.116*Math.cos(phi)+topLift,-.010+.090*wave*Math.sin(phi)*Math.sin(a)]);
  }
  for(let j=0;j<R;j++)for(let k=0;k<S;k++){let a=j*S+k,b=a+S,c=j*S+(k+1)%S,d=c+S;faces.push([a,c,b],[c,d,b]);}
  addSurface(m,pts,faces,mats.hair);
 }
 // Hair tied at the nape for a clean clothing silhouette; shorter cut for the male figure.
 if(gender==="female"){
  ell(m,[0,1.576,-.092],[.047,.050,.037],mats.hair,44,26);
  rings(m,[[1.437,0,-.100,.010,.012],[1.470,0,-.111,.025,.020],[1.511,0,-.109,.032,.029],[1.551,0,-.102,.031,.026],[1.580,0,-.096,.018,.016]],mats.hair,36);
  ell(m,[0,1.558,-.107],[.026,.009,.023],mats.hairLight,28,12);
 }else if(gender==="neutral"){
  ell(m,[0,1.573,-.076],[.051,.045,.027],mats.hair,36,22);
 }
 return new Float32Array(m);
}
let geometry=null,canvas=null,gl=null,program=null,uniforms=null,vertexCount=0,observer=null,host=null,settings={},rotation=0,mode="",soft=null,softFrame=0,meshGender="",gpuBuffer=null;
const vert=`
 attribute vec3 aPosition; attribute vec3 aNormal; attribute vec3 aColor; attribute float aTag;
 uniform float uAngle; uniform float uAspect; uniform vec4 uShape; uniform vec4 uMeasures; uniform vec2 uCamera;
 varying vec3 vNormal; varying vec3 vColor; varying float vTag; varying vec3 vPosition;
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
  vColor=aColor;vTag=aTag;
  gl_Position=vec4(world.x/(uCamera.x*.5*uAspect),(world.y-uCamera.y)/(uCamera.x*.5),-world.z/.85,1.);
 }`;
const frag=`
 precision mediump float; varying vec3 vNormal; varying vec3 vColor; varying float vTag; varying vec3 vPosition;
 uniform vec3 uHair; uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uShoes; uniform float uLong;
 void main(){
  vec3 n=normalize(vNormal); vec3 base=vColor;
  if(vTag>5.5)base=mix(vec3(.85,.67,.53),uTop,uLong);
  else if(vTag>4.5)base=uShoes*(1.-max(0.,vTag-5.)*.9);
  else if(vTag>3.5)base=uBottom*(1.-max(0.,vTag-4.)*.9);
  else if(vTag>2.5)base=uTop*(1.-max(0.,vTag-3.)*.9);
  else if(vTag>1.5)base=uHair*(1.+max(0.,vTag-2.)*.65);
  else if(vTag>.5)base=vec3(.85,.67,.53);
  vec3 key=normalize(vec3(-.6,.85,.85));vec3 fill=normalize(vec3(.8,.3,-.25));
  float diffuse=max(0.,dot(n,key));float secondary=max(0.,dot(n,fill));float rim=pow(1.-abs(n.z),2.)*.10;
  float spec=pow(max(0.,dot(n,normalize(key+vec3(0.,0.,1.)))),40.)*.075;
  float ao=mix(.85,1.,smoothstep(0.,.45,vPosition.y));
  vec3 color=base*(.55+.48*diffuse+.19*secondary+rim)*ao+vec3(spec);
  gl_FragColor=vec4(clamp(color,0.,1.),1.);
 }`;
function compile(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
function initialize(){
 canvas=document.createElement("canvas");canvas.className="avatar-canvas";canvas.setAttribute("aria-label","Dreidimensionale, frei drehbare Closette-Figur");canvas.setAttribute("role","img");
 gl=canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:false,powerPreference:"low-power"});
 if(!gl)throw Error("WebGL ist nicht verfügbar");
 program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vert));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,frag));gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);geometry=buildGeometry(1,settings.gender||"female");meshGender=settings.gender||"female";vertexCount=geometry.length/10;
 gpuBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,gpuBuffer);gl.bufferData(gl.ARRAY_BUFFER,geometry,gl.STATIC_DRAW);
 for(const [name,size,offset] of [["aPosition",3,0],["aNormal",3,12],["aColor",3,24],["aTag",1,36]]){const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,40,offset);}
 uniforms=Object.fromEntries(["uAngle","uAspect","uShape","uMeasures","uCamera","uHair","uTop","uBottom","uShoes","uLong"].map(n=>[n,gl.getUniformLocation(program,n)]));
 gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.clearColor(0,0,0,0);mode="webgl";
 canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();const h=host;canvas.remove();canvas=null;gl=null;mode="";if(h){initSoftware();mount(h,settings,rotation)}});
 
}
// A genuine CPU triangle rasterizer, using the same mesh and a z-buffer.
// This keeps free rotation working even if WebGL is disabled on a device.
function initSoftware(){
 canvas=document.createElement("canvas");canvas.className="avatar-canvas";canvas.setAttribute("role","img");canvas.setAttribute("aria-label","Dreidimensionale, frei drehbare Closette-Figur");
 const ctx=canvas.getContext("2d",{alpha:true});if(!ctx)throw Error("Canvas nicht verfügbar");
 const geo=buildGeometry(.73,settings.gender||"female"),count=geo.length/10;meshGender=settings.gender||"female";
 soft={ctx,geo,projected:new Float32Array(count*6),image:null,z:null,w:0,h:0};mode="software";
}
function scheduleSoft(){
 if(!softFrame)softFrame=requestAnimationFrame(()=>{softFrame=0;paintSoft()});
}
function paintSoft(){
 if(mode!=="software"||!canvas||!host?.isConnected)return;
 const cw=host.clientWidth,ch=host.clientHeight;if(!cw||!ch)return;
 const d=Math.min(1.7,480/ch,300/cw),w=Math.max(1,Math.round(cw*d)),h=Math.max(1,Math.round(ch*d)),r=soft;
 if(r.w!==w||r.h!==h){canvas.width=w;canvas.height=h;r.w=w;r.h=h;r.image=r.ctx.createImageData(w,h);r.z=new Float32Array(w*h)}
 const pix=r.image.data,zbuf=r.z,g=r.geo,p=r.projected;p.fill(0);pix.fill(0);zbuf.fill(-Infinity);
 const theta=rotation*PI/180,co=Math.cos(theta),si=Math.sin(theta),shape=proportions(settings),hair=hairs[settings.hair]||hairs.espresso;
 const palette=clothingColors(settings),unit=h/shape.camera;
 for(let i=0,j=0;i<g.length;i+=10,j+=6){
   let y=g[i+1],b=xScale(y,shape),wy=heightY(y,shape);
   let X=g[i]*b,Z=g[i+2]*(1+.45*(b-1))*mix(shape.depth,1,smooth(1.38,1.49,y)),wx=co*X+si*Z,wz=-si*X+co*Z;
   let nx=co*g[i+3]/b+si*g[i+5],ny=g[i+4],nz=-si*g[i+3]/b+co*g[i+5],nl=1/Math.sqrt(nx*nx+ny*ny+nz*nz||1);nx*=nl;ny*=nl;nz*=nl;
   const k=Math.max(0,-.45*nx+.63*ny+.63*nz),f=Math.max(0,.92*nx+.34*ny-.287*nz),rim=(1-Math.abs(nz))**2*.10,spec=Math.max(0,-.28*nx+.40*ny+.872*nz)**28*.06;
   const light=(.65+.43*k+.19*f+rim)*(.88+.12*Math.min(1,y/.45)),tag=g[i+9];let color=null,shade=1;
   if(tag>5.5)color=palette.long?palette.top:skinColor;
   else if(tag>4.5){color=palette.shoes;shade=1-Math.max(0,tag-5)*.9}
   else if(tag>3.5){color=palette.bottom;shade=1-Math.max(0,tag-4)*.9}
   else if(tag>2.5){color=palette.top;shade=1-Math.max(0,tag-3)*.9}
   else if(tag>1.5){color=hair;shade=1+Math.max(0,tag-2)*.65}
   else if(tag>.5)color=skinColor;
   p[j]=w*.5+wx*unit;p[j+1]=h*.5-(wy-shape.center)*unit;p[j+2]=wz;
   p[j+3]=255*Math.min(1,(color?color[0]*shade:g[i+6])*light+spec);
   p[j+4]=255*Math.min(1,(color?color[1]*shade:g[i+7])*light+spec);
   p[j+5]=255*Math.min(1,(color?color[2]*shade:g[i+8])*light+spec);
 }
 for(let a=0;a<p.length;a+=18){
  const b=a+6,c=a+12,ax=p[a],ay=p[a+1],bx=p[b],by=p[b+1],cx=p[c],cy=p[c+1];
  const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(det)<.015)continue;
  const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));
  const inv=1/det,du=(by-cy)*inv,dv=(cy-ay)*inv,dyu=(cx-bx)*inv,dyv=(ax-cx)*inv;
  let u0=du*(x0+.5-cx)+dyu*(y0+.5-cy),v0=dv*(x0+.5-cx)+dyv*(y0+.5-cy);
  const az=p[a+2],bz=p[b+2],cz=p[c+2],ar=p[a+3],br=p[b+3],cr=p[c+3],ag=p[a+4],bg=p[b+4],cg=p[c+4],ab=p[a+5],bb=p[b+5],cb=p[c+5];
  for(let y=y0;y<=y1;y++,u0+=dyu,v0+=dyv){let u=u0,v=v0,idx=y*w+x0;for(let x=x0;x<=x1;x++,idx++,u+=du,v+=dv){
    const t=1-u-v;if(u<-.001||v<-.001||t<-.001)continue;
    const z=u*az+v*bz+t*cz;if(z<=zbuf[idx])continue;zbuf[idx]=z;
    const q=idx*4;pix[q]=u*ar+v*br+t*cr;pix[q+1]=u*ag+v*bg+t*cg;pix[q+2]=u*ab+v*bb+t*cb;pix[q+3]=255;
  }}
 }
 r.ctx.putImageData(r.image,0,0);
}
function paint(){
 if(mode==="software"){scheduleSoft();return;}
 if(!gl||!canvas||!host||!host.isConnected||gl.isContextLost())return;
 const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
 const d=Math.min(2,window.devicePixelRatio||1),width=Math.max(1,Math.round(w*d)),height=Math.max(1,Math.round(h*d));
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
 gl.viewport(0,0,width,height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
 const shape=proportions(settings),palette=clothingColors(settings);
 gl.uniform1f(uniforms.uAngle,rotation*PI/180);gl.uniform1f(uniforms.uAspect,w/h);
 gl.uniform4f(uniforms.uShape,shape.chest,shape.waist,shape.hips,shape.shoulder);
 gl.uniform4f(uniforms.uMeasures,shape.height,shape.leg,shape.depth,0);gl.uniform2f(uniforms.uCamera,shape.camera,shape.center);
 gl.uniform3fv(uniforms.uHair,hairs[settings.hair]||hairs.espresso);gl.uniform3fv(uniforms.uTop,palette.top);gl.uniform3fv(uniforms.uBottom,palette.bottom);gl.uniform3fv(uniforms.uShoes,palette.shoes);gl.uniform1f(uniforms.uLong,palette.long?1:0);
 gl.drawArrays(gl.TRIANGLES,0,vertexCount);
}
function clothingColors(opts={}){let c=opts.clothes||{};return {top:col(c.top,[.73,.75,.73]),bottom:col(c.bottom,[.39,.43,.42]),shoes:col(c.shoes,[.87,.86,.81]),long:!!c.long}}
function refreshGender(){
 let desired=settings.gender||"female";if(meshGender===desired)return;meshGender=desired;
 if(mode==="webgl"){geometry=buildGeometry(1,desired);vertexCount=geometry.length/10;gl.bindBuffer(gl.ARRAY_BUFFER,gpuBuffer);gl.bufferData(gl.ARRAY_BUFFER,geometry,gl.STATIC_DRAW)}
 else if(mode==="software"){const geo=buildGeometry(.73,desired);soft.geo=geo;soft.projected=new Float32Array(geo.length/10*6)}
}
function mount(next,opts={},deg=0){
 host=next;settings=opts;rotation=deg;
 try{if(!mode||!canvas){try{initialize()}catch(err){console.info("Closette nutzt Software-3D");gl=null;initSoftware()}}refreshGender();next.classList.remove("avatar-fallback");next.appendChild(canvas);canvas.classList.remove("avatar-unavailable");
  if(observer)observer.disconnect();if(typeof ResizeObserver!=="undefined"){observer=new ResizeObserver(paint);observer.observe(next);}paint();return true;
 }catch(err){console.warn("Closette figure fallback",err);next.classList.add("avatar-fallback");return false;}
}
function setAngle(deg){rotation=deg;paint()}
function unmount(){if(observer)observer.disconnect();host=null;}
globalThis.ClosetteAvatar={mount,setAngle,unmount,buildGeometry,hairs,genders,modelMetrics};
})();
