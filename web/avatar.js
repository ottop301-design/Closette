/* Closette — original parametric low-poly fashion figure, rendered locally.
   The mesh is built once, then rotated continuously by a WebGL shader. */
(() => {
"use strict";
const PI=Math.PI, TAU=2*PI;
const mats={
 skin:{rgb:[.72,.53,.42],tag:1}, hair:{rgb:[.20,.145,.12],tag:2},
 brows:{rgb:[.22,.16,.13],tag:2}, tee:{rgb:[.69,.71,.68],tag:0},
 trim:{rgb:[.58,.60,.57],tag:0}, pants:{rgb:[.36,.40,.39],tag:0},
 seam:{rgb:[.32,.36,.35],tag:0}, shoes:{rgb:[.87,.86,.81],tag:0},
 sole:{rgb:[.74,.73,.68],tag:0}, eye:{rgb:[.77,.72,.64],tag:0},
 iris:{rgb:[.27,.20,.16],tag:0}, pupil:{rgb:[.08,.07,.07],tag:0},
 lip:{rgb:[.56,.33,.31],tag:0}, shade:{rgb:[.57,.39,.33],tag:0}
};
const tones={porcelain:[.88,.72,.61],warm:[.72,.53,.42],olive:[.59,.43,.31],deep:[.35,.245,.18],ebony:[.23,.16,.13]};
const hairs={espresso:[.20,.145,.12],black:[.095,.09,.09],chestnut:[.39,.23,.14],blonde:[.72,.55,.31],auburn:[.49,.22,.13]};
const builds={slim:.91,balanced:1,full:1.13};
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
function buildGeometry(detail=1){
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
 rings(m,[[1.421,0,.006,.047,.043],[1.466,0,.008,.039,.037],[1.507,0,.009,.040,.037],[1.535,0,.007,.049,.043]],mats.skin,32);
 rings(m,[[1.430,0,.004,.068,.050],[1.441,0,.004,.060,.046],[1.448,0,.004,.054,.043]],mats.trim,40);
 for(const side of [-1,1]){
  const X=x=>side*x;
  // Flesh-toned lower arms, away from torso to keep an elegant A-pose.
  rings(m,[[.848,X(.258),.007,.019,.019],[.884,X(.248),.008,.024,.024],[.938,X(.234),.009,.030,.031],[1.007,X(.219),.008,.035,.036],[1.069,X(.205),.003,.039,.039],[1.117,X(.196),-.002,.036,.036],[1.175,X(.190),-.006,.041,.045],[1.230,X(.182),-.009,.048,.050],[1.294,X(.173),-.002,.050,.050]],mats.skin,34);
  // Short sleeve drapes over the arm and overlaps the shirt seamlessly.
  rings(m,[[1.214,X(.183),-.007,.053,.056],[1.234,X(.180),-.006,.055,.056],[1.285,X(.174),-.002,.057,.058],[1.337,X(.165),-.003,.053,.054],[1.372,X(.157),-.005,.040,.042],[1.392,X(.149),-.003,.016,.018]],mats.tee,38);
  rings(m,[[1.212,X(.183),-.007,.0545,.0565],[1.224,X(.182),-.007,.055,.057]],mats.trim,34);
  ell(m,[X(.263),.817,.007],[.027,.049,.023],mats.skin,30,18,side*-.20);
  // Thumb tucked close to the palm; fingers remain simplified as in a designer doll.
  ell(m,[X(.242),.816,.014],[.010,.027,.014],mats.skin,18,12,side*.18);
 }
 // Smooth sculpted head; deliberately doll-like proportions rather than a person's likeness.
 rings(m,[[1.507,0,.017,.007,.009],[1.52,0,.027,.028,.037],[1.543,0,.019,.047,.051],[1.571,0,.007,.061,.063],[1.602,0,.002,.071,.071],[1.634,0,-.001,.075,.075],[1.666,0,-.003,.074,.073],[1.698,0,-.005,.062,.060],[1.723,0,-.007,.042,.043],[1.738,0,-.007,.003,.003]],mats.skin,56);
 for(const side of [-1,1]){
  ell(m,[side*.071,1.598,-.001],[.011,.023,.013],mats.skin,24,15);
  // Recessed, small almond eyes and dark sculpted brows.
  ell(m,[side*.030,1.621,.0635],[.013,.0057,.0065],mats.eye,24,14);
  ell(m,[side*.030,1.6205,.0692],[.005,.0046,.0029],mats.iris,20,12);
  ell(m,[side*.030,1.6205,.0717],[.0024,.0028,.0012],mats.pupil,16,10);
  ell(m,[side*.031,1.635,.0637],[.017,.0026,.0032],mats.brows,24,10,side*.12);
 }
 ell(m,[0,1.598,.068],[.010,.022,.013],mats.skin,28,15);
 ell(m,[0,1.588,.077],[.011,.008,.009],mats.skin,28,15);
 ell(m,[0,1.559,.0605],[.016,.0027,.0038],mats.lip,28,11);
 // Sculpted slicked-back hair cap growing lower at the nape, plus a small bun.
 {
  const pts=[],faces=[],S=Math.max(24,Math.round(64*meshDetail)),R=Math.max(12,Math.round(27*meshDetail));
  for(let j=0;j<=R;j++)for(let k=0;k<S;k++){
   const a=k*TAU/S,front=Math.sin(a),end=1.72-.50*front+.055*Math.cos(2*a);
   const phi=.008+(end-.008)*j/R;
   const wave=1+.003*Math.cos(a*9+phi*2)*Math.sin(phi);
   pts.push([.086*wave*Math.sin(phi)*Math.cos(a),1.642+.111*Math.cos(phi),-.010+.090*wave*Math.sin(phi)*Math.sin(a)]);
  }
  for(let j=0;j<R;j++)for(let k=0;k<S;k++){let a=j*S+k,b=a+S,c=j*S+(k+1)%S,d=c+S;faces.push([a,c,b],[c,d,b]);}
  addSurface(m,pts,faces,mats.hair);
 }
 ell(m,[0,1.665,-.105],[.054,.049,.046],mats.hair,40,22);
 return new Float32Array(m);
}
let geometry=null,canvas=null,gl=null,program=null,uniforms=null,vertexCount=0,observer=null,host=null,settings={},rotation=0,mode="",soft=null,softFrame=0;
const vert=`
 attribute vec3 aPosition; attribute vec3 aNormal; attribute vec3 aColor; attribute float aTag;
 uniform float uAngle; uniform float uAspect; uniform float uBuild;
 varying vec3 vNormal; varying vec3 vColor; varying float vTag; varying vec3 vPosition;
 void main(){
  float c=cos(uAngle),s=sin(uAngle); mat3 rot=mat3(c,0.,-s,0.,1.,0.,s,0.,c);
  float bodyScale=mix(uBuild,1.,smoothstep(1.40,1.50,aPosition.y));
  vec3 p=aPosition; p.x*=bodyScale; p.z*=mix(1.,bodyScale,.45);
  vec3 world=rot*p; vPosition=world; vNormal=normalize(rot*vec3(aNormal.x/bodyScale,aNormal.y,aNormal.z));
  vColor=aColor;vTag=aTag;
  gl_Position=vec4(world.x/(.97*uAspect),(world.y-.89)/.97,-world.z/.85,1.);
 }`;
const frag=`
 precision mediump float; varying vec3 vNormal; varying vec3 vColor; varying float vTag; varying vec3 vPosition;
 uniform vec3 uSkin; uniform vec3 uHair;
 void main(){
  vec3 n=normalize(vNormal); vec3 base=vColor;
  if(vTag>1.5)base=uHair;else if(vTag>.5)base=uSkin;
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
 gl.useProgram(program);geometry=geometry||buildGeometry();vertexCount=geometry.length/10;
 const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,geometry,gl.STATIC_DRAW);
 for(const [name,size,offset] of [["aPosition",3,0],["aNormal",3,12],["aColor",3,24],["aTag",1,36]]){const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,40,offset);}
 uniforms=Object.fromEntries(["uAngle","uAspect","uBuild","uSkin","uHair"].map(n=>[n,gl.getUniformLocation(program,n)]));
 gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.clearColor(0,0,0,0);mode="webgl";
 canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();const h=host;canvas.remove();canvas=null;gl=null;mode="";if(h){initSoftware();mount(h,settings,rotation)}});
 
}
// A genuine CPU triangle rasterizer, using the same mesh and a z-buffer.
// This keeps free rotation working even if WebGL is disabled on a device.
function initSoftware(){
 canvas=document.createElement("canvas");canvas.className="avatar-canvas";canvas.setAttribute("role","img");canvas.setAttribute("aria-label","Dreidimensionale, frei drehbare Closette-Figur");
 const ctx=canvas.getContext("2d",{alpha:true});if(!ctx)throw Error("Canvas nicht verfügbar");
 const geo=buildGeometry(.65),count=geo.length/10;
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
 const theta=rotation*PI/180,co=Math.cos(theta),si=Math.sin(theta),build=builds[settings.build]||1,skin=tones[settings.tone]||tones.warm,hair=hairs[settings.hair]||hairs.espresso;
 const unit=h/1.94;
 for(let i=0,j=0;i<g.length;i+=10,j+=6){
   let y=g[i+1],t=Math.max(0,Math.min(1,(y-1.40)/.10)),b=build+(1-build)*t*t*(3-2*t);
   let X=g[i]*b,Z=g[i+2]*(1+.45*(b-1)),wx=co*X+si*Z,wz=-si*X+co*Z;
   let nx=co*g[i+3]/b+si*g[i+5],ny=g[i+4],nz=-si*g[i+3]/b+co*g[i+5],nl=1/Math.sqrt(nx*nx+ny*ny+nz*nz||1);nx*=nl;ny*=nl;nz*=nl;
   const k=Math.max(0,-.45*nx+.63*ny+.63*nz),f=Math.max(0,.92*nx+.34*ny-.287*nz),rim=(1-Math.abs(nz))**2*.10,spec=Math.max(0,-.28*nx+.40*ny+.872*nz)**28*.06;
   const light=(.55+.48*k+.19*f+rim)*(.85+.15*Math.min(1,y/.45)),tag=g[i+9],color=tag>1.5?hair:tag>.5?skin:null;
   p[j]=w*.5+wx*unit;p[j+1]=h*.5-(y-.89)*unit;p[j+2]=wz;
   p[j+3]=255*Math.min(1,(color?color[0]:g[i+6])*light+spec);
   p[j+4]=255*Math.min(1,(color?color[1]:g[i+7])*light+spec);
   p[j+5]=255*Math.min(1,(color?color[2]:g[i+8])*light+spec);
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
 gl.uniform1f(uniforms.uAngle,rotation*PI/180);gl.uniform1f(uniforms.uAspect,w/h);gl.uniform1f(uniforms.uBuild,builds[settings.build]||1);
 gl.uniform3fv(uniforms.uSkin,tones[settings.tone]||tones.warm);gl.uniform3fv(uniforms.uHair,hairs[settings.hair]||hairs.espresso);
 gl.drawArrays(gl.TRIANGLES,0,vertexCount);
}
function mount(next,opts={},deg=0){
 host=next;settings=opts;rotation=deg;
 try{if(!mode||!canvas){try{initialize()}catch(err){console.info("Closette nutzt Software-3D");gl=null;initSoftware()}}next.classList.remove("avatar-fallback");next.appendChild(canvas);canvas.classList.remove("avatar-unavailable");
  if(observer)observer.disconnect();if(typeof ResizeObserver!=="undefined"){observer=new ResizeObserver(paint);observer.observe(next);}paint();return true;
 }catch(err){console.warn("Closette figure fallback",err);next.classList.add("avatar-fallback");return false;}
}
function setAngle(deg){rotation=deg;paint()}
function unmount(){if(observer)observer.disconnect();host=null;}
globalThis.ClosetteAvatar={mount,setAngle,unmount,buildGeometry,tones,hairs,builds};
})();
