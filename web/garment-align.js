/* Closette Fit: local learned silhouette orientation and category-specific
   geometric rectification. Inference uses only a 18x18 garment mask; no upload. */
(()=>{
"use strict";
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),mix=(a,b,t)=>a+(b-a)*t;
const pMix=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],add=(a,b)=>[a[0]+b[0],a[1]+b[1]],mul=(a,n)=>a.map(v=>v*n),len=a=>Math.hypot(...a),unit=a=>mul(a,1/(len(a)||1)),perp=a=>[a[1],-a[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
function canvas(w,h){const c=document.createElement("canvas");c.width=Math.max(2,Math.round(w));c.height=Math.max(2,Math.round(h));return c}
function info(c){return {canvas:c,w:c.width,h:c.height,data:c.getContext("2d",{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data}}
function bounds(im){let l=im.w,r=-1,t=im.h,b=-1,count=0;
 for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++)if(im.data[(y*im.w+x)*4+3]>100){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);count++}
 return count>12?{l,r,t,b,w:r-l+1,h:b-t+1,count}:null
}
function trimmed(im,pad=3){const b=bounds(im);if(!b)return im;const c=canvas(b.w+2*pad,b.h+2*pad);c.getContext("2d").drawImage(im.canvas,b.l,b.t,b.w,b.h,pad,pad,b.w,b.h);return info(c)}
function group(kind){return ["tee","tank","long","jacket","bra"].includes(kind)?"top":["pants","short","sock","jumpsuit"].includes(kind)?"pants":kind==="skirt"?"skirt":kind==="dress"?"dress":kind==="shoes"?"shoe":"accessory"}
let modelPromise;
function unfloat(s){let bytes=Uint8Array.from(atob(s),x=>x.charCodeAt(0));return new Float32Array(bytes.buffer)}
async function model(){if(!modelPromise)modelPromise=fetch("./alignment-model.json").then(r=>{if(!r.ok)throw Error("Ausrichtungsmodell fehlt");return r.json()}).then(m=>({...m,w:unfloat(m.weights),o:unfloat(m.output)})).catch(e=>{modelPromise=null;throw e});return modelPromise}
async function angle(im,kind){
 const m=await model(),b=bounds(im);if(!b)return {angle:0,confidence:0};
 const s=m.size,k=s*s,c=canvas(s,s),g=c.getContext("2d",{willReadFrequently:true});const f=Math.min(s/b.w,s/b.h),w=Math.max(1,Math.floor(b.w*f)),h=Math.max(1,Math.floor(b.h*f));
 g.drawImage(im.canvas,b.l,b.t,b.w,b.h,Math.floor((s-w)/2),Math.floor((s-h)/2),w,h);
 const a=g.getImageData(0,0,s,s).data,x=new Float32Array(k+m.groups.length);for(let i=0;i<k;i++)x[i]=a[4*i+3]/255;
 x[k+Math.max(0,m.groups.indexOf(group(kind)))]=1;
 const hidden=Float32Array.from(m.bias);for(let i=0;i<x.length;i++)for(let j=0;j<m.hidden;j++)hidden[j]+=x[i]*m.w[i*m.hidden+j];
 const logits=Float32Array.from(m.outputBias);for(let j=0;j<m.hidden;j++)for(let i=0;i<logits.length;i++)logits[i]+=Math.max(0,hidden[j])*m.o[j*logits.length+i];
 const max=Math.max(...logits),pr=Array.from(logits,x=>Math.exp(x-max)),sum=pr.reduce((a,b)=>a+b,0);for(let i=0;i<pr.length;i++)pr[i]/=sum;
 let top=pr.indexOf(Math.max(...pr));let total=0,val=0;for(let i=Math.max(0,top-1);i<=Math.min(pr.length-1,top+1);i++){total+=pr[i];val+=pr[i]*m.angles[i]}
 const result=val/Math.max(total,.001),confidence=total;
 // Symmetric accessories and shoes may not have a uniquely identifiable angle.
 if(confidence<.42||Math.abs(result)<5||(["shoe","accessory"].includes(group(kind))&&confidence<.68))return {angle:0,confidence};
 return {angle:clamp(result,-60,60),confidence};
}
function rotate(im,degrees){
 if(Math.abs(degrees)<1)return trimmed(im);
 const b=bounds(im);if(!b)return im;const a=degrees*Math.PI/180,co=Math.abs(Math.cos(a)),si=Math.abs(Math.sin(a)),c=canvas(b.w*co+b.h*si+12,b.w*si+b.h*co+12),g=c.getContext("2d");
 g.translate(c.width/2,c.height/2);g.rotate(a);g.drawImage(im.canvas,-(b.l+b.w/2),-(b.t+b.h/2));return trimmed(info(c))
}
function geometricAngle(im,kind,predicted){
 // A flat garment is approximately bilaterally symmetric, even if its print
 // is not. Find the *mask's* symmetry axis independently of the neural prior.
 // This prevents a confident-but-wrong neural prediction from turning a
 // jacket sideways and refines residual tilt below the training bins.
 const g=group(kind);if(!["top","pants","dress","skirt"].includes(g))return null;
 const b=bounds(im);if(!b)return null;const t=canvas(94,94),ctx=t.getContext("2d",{willReadFrequently:true}),scale=72/Math.max(b.w,b.h),w=b.w*scale,h=b.h*scale;
 function score(deg){
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,94,94);ctx.translate(47,47);ctx.rotate(-deg*Math.PI/180);ctx.drawImage(im.canvas,b.l,b.t,b.w,b.h,-w/2,-h/2,w,h);
  const a=ctx.getImageData(0,0,94,94).data;let l=94,r=-1,top=94,btm=-1;
  for(let y=0;y<94;y++)for(let x=0;x<94;x++)if(a[(y*94+x)*4+3]>100){l=Math.min(l,x);r=Math.max(r,x);top=Math.min(top,y);btm=Math.max(btm,y)}
  if(r<=l||btm<=top)return {deg,score:0,raw:0};
  let best=0;
  // Bounding-box center may not coincide with the garment axis if one sleeve
  // is folded or a photograph is slightly foreshortened.
  for(let shift=-3;shift<=3;shift++){
   let match=0,all=0,xsum=l+r+shift;
   for(let y=top;y<=btm;y++)for(let x=Math.max(0,l-3);x<=Math.min(93,r+3);x++){
    const ax=a[(y*94+x)*4+3]/255,rx=xsum-x,bx=rx>=0&&rx<94?a[(y*94+rx)*4+3]/255:0;
    match+=Math.min(ax,bx);all+=Math.max(ax,bx)
   }
   best=Math.max(best,match/Math.max(1,all)-.006*Math.abs(shift));
  }
  const ratio=(btm-top+1)/(r-l+1);
  // Long trousers and dresses should not become wider than they are tall.
  let shape=(g==="pants"||g==="dress")?Math.max(0,.95-ratio)*.11:0;
  return {deg,raw:best,score:best-shape-.0007*Math.abs(deg-predicted)-.00025*Math.abs(deg)}
 }
 let candidates=[];for(let d=-70;d<=70;d+=5)candidates.push(score(d));candidates.sort((a,b)=>b.score-a.score);let best=candidates[0];
 for(let d=Math.max(-74,best.deg-5);d<=Math.min(74,best.deg+5);d++) {let candidate=score(d);if(candidate.score>best.score)best=candidate}
 const alt=candidates.find(c=>Math.abs(c.deg-best.deg)>25);
 // Weak/asymmetric outlines remain with the learned prior, rather than a
 // false exact symmetry. High-confidence shapes can override a bad prior.
 if(best.raw<.65||alt&&best.raw<.78&&best.score-alt.score<.02)return null;
 return best;
}
async function straighten(im,kind){
 let a={angle:0,confidence:0};
 try{a=await angle(im,kind)}catch(e){console.warn("Closette form alignment",e)}
 const shape=geometricAngle(im,kind,a.angle);
 if(shape&&shape.raw>.82){a.angle=shape.deg;a.confidence=Math.max(a.confidence,shape.raw)}
 else if(shape&&Math.abs(shape.deg-a.angle)<26){a.angle=mix(a.angle,shape.deg,.70);a.confidence=Math.max(a.confidence,shape.raw)}
 if(Math.abs(a.angle)<3)a.angle=0;
 return {image:rotate(im,-a.angle),...a}
}
function px(im,x,y){
 if(x<0||y<0||x>=im.w-1||y>=im.h-1)return [0,0,0,0];
 let ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,i=(iy*im.w+ix)*4,j=i+im.w*4;
 return [0,1,2,3].map(k=>mix(mix(im.data[i+k],im.data[i+k+4],fx),mix(im.data[j+k],im.data[j+k+4],fx),fy))
}
function cloth(im,p){return px(im,p[0],p[1])[3]>100}
function axisBounds(im,center,direction,halfWidth,range){
 const n=perp(direction),b=bounds(im);let min=Infinity,max=-Infinity;
 if(!b)return null;
 for(let y=b.t;y<=b.b;y+=2)for(let x=b.l;x<=b.r;x+=2)if(im.data[(y*im.w+x)*4+3]>110){const d=sub([x,y],center),a=dot(d,direction);if(Math.abs(dot(d,n))<=halfWidth&&a>=range[0]&&a<=range[1]){min=Math.min(min,a);max=Math.max(max,a)}}
 return Number.isFinite(min)&&max>min?[min,max]:null
}
function crossSection(im,center,normal,radius){
 const count=41,valid=[];
 for(let j=0;j<count;j++){let t=(j/(count-1)*2-1)*radius,p=add(center,mul(normal,t));if(cloth(im,p))valid.push(t)}
 return valid.length>=4?[valid[0],valid.at(-1)]:null
}
// Measure how much of the original foreground was actually sampled. High
// output opacity alone is not evidence of a good mapping (a tiny zoom can fill it).
function sourceTracker(im){
 const cols=Math.min(80,im.w),rows=Math.min(80,im.h),present=new Uint8Array(cols*rows),seen=new Uint8Array(cols*rows);
 const idx=(x,y)=>Math.min(rows-1,Math.floor(y*rows/im.h))*cols+Math.min(cols-1,Math.floor(x*cols/im.w));
 for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++)if(im.data[(y*im.w+x)*4+3]>100)present[idx(x,y)]=1;
 return {add(p,alpha){if(alpha>100&&p[0]>=0&&p[1]>=0&&p[0]<im.w&&p[1]<im.h)seen[idx(p[0],p[1])]=1},ratio(){let total=0,hit=0;for(let i=0;i<present.length;i++)if(present[i]){total++;hit+=seen[i]}return hit/Math.max(1,total)}};
}
function drawMap(im,w,h,mapper){const c=canvas(w,h),g=c.getContext("2d",{willReadFrequently:true}),out=g.createImageData(c.width,c.height),tracker=sourceTracker(im);let hit=0;
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){let p=mapper(x/(c.width-1),y/(c.height-1));if(!p)continue;const rgba=px(im,...p),q=(y*c.width+x)*4;out.data.set(rgba,q);if(rgba[3]>90)hit++;tracker.add(p,rgba[3])}
 g.putImageData(out,0,0);return {image:info(c),coverage:hit/(c.width*c.height),sourceCoverage:tracker.ratio()}
}
// A varying-width strip follows a garment's anatomical centreline. Independent
// leg strips undo knee bends without moving the decoration to the other leg.
function pathAt(path,t){if(path.length===2)return [pMix(path[0],path[1],t),unit(sub(path[1],path[0]))];let k=t<.51?0:1,local=k===0?t/.51:(t-.51)/.49;return [pMix(path[k],path[k+1],clamp(local,0,1)),unit(sub(path[k+1],path[k]))]}
function strip(im,path,width,lengthSamples=80){let rows=[];for(let j=0;j<lengthSamples;j++){let t=j/(lengthSamples-1),[p,d]=pathAt(path,t),n=perp(d);if(n[0]<0)n=mul(n,-1);const limits=crossSection(im,p,n,width);rows.push({p,n,l:limits?Math.max(-width,limits[0]):-width*.52,r:limits?Math.min(width,limits[1]):width*.52})}return (u,v)=>{const j=clamp(Math.round(v*(rows.length-1)),0,rows.length-1),a=rows[j];return add(a.p,mul(a.n,mix(a.l,a.r,u)))}}
function posePoints(pose,orig,off){return i=>[pose[i].x*orig.w-off[0],pose[i].y*orig.h-off[1]]}
function confidence(pose,ids){return ids.every(i=>(pose[i]?.visibility??0)>.40)}
function poseRectify(im,kind,pose,orig,off){
 if(!pose||!orig||!off)return null;
 const P=posePoints(pose,orig,off),mid=(a,b)=>pMix(a,b,.5),b=bounds(im);if(!b)return null;
 if(["pants","short"].includes(kind)&&confidence(pose,[23,24,25,26])){
  const ls=[{h:P(23),k:P(25),a:P(27),ok:confidence(pose,[27])},{h:P(24),k:P(26),a:P(28),ok:confidence(pose,[28])}].sort((a,b)=>a.h[0]-b.h[0]),hc=mid(ls[0].h,ls[1].h),kc=mid(ls[0].k,ls[1].k),down=unit(sub(kc,hc)),hw=len(sub(ls[0].h,ls[1].h));
  if(hw<8||Math.abs(down[1])<.30||len(sub(kc,hc))<15)return null;
  let row=axisBounds(im,hc,down,hw*.8,[-hw*.8,b.h*1.1]);if(!row)return null;
  const [start,end]=row,top=add(hc,mul(down,start)),legTotal=ls.reduce((s,l)=>s+len(sub(l.k,l.h))+(l.ok?len(sub(l.a,l.k)):len(sub(l.k,l.h))),0)/2,ratio=clamp((end-start)/Math.max(legTotal,1),.2,1.3);
  const height=kind==="short"?350:640,width=kind==="short"?400:410,base=kind==="short"?.43:.29,waist=strip(im,[top,add(hc,mul(down,Math.min(end,start+(end-start)*base)))],hw*.9);
  const legMaps=ls.map(l=>{let a=l.ok?l.a:add(l.k,sub(l.k,l.h)),startP=add(l.h,mul(down,Math.max(0,start+(end-start)*base))),endP=end<len(sub(l.k,hc))?add(l.h,mul(down,end)):pMix(l.k,a,clamp((end-len(sub(l.k,hc)))/Math.max(10,len(sub(a,l.k))),0,1.12));let path=end<len(sub(l.k,hc))?[startP,endP]:[startP,l.k,endP];return strip(im,path,hw*.39)});
  let result=drawMap(im,width,height,(u,v)=>v<base?waist(u,v/base):u<.48?legMaps[0](u/.48,(v-base)/(1-base)):u>.52?legMaps[1]((u-.52)/.48,(v-base)/(1-base)):null);
  if(result.coverage>.3)return {...result,ratio,method:"pose"};
 }
 if(["skirt","dress"].includes(kind)&&confidence(pose,[11,12,23,24])){
  const sc=mid(P(11),P(12)),hc=mid(P(23),P(24)),down=unit(sub(hc,sc)),w=Math.max(len(sub(P(11),P(12))),len(sub(P(23),P(24))));
  if(w<12||down[1]<.3)return null;
  const origin=kind==="skirt"?hc:sc,ab=axisBounds(im,origin,down,w*.45,[-w*.55,b.h*1.25]);if(!ab)return null;
  const [a,z]=ab,normal=perp(down),half=Math.min(Math.max(w*.65,b.w*.54),w*1.65),height=kind==="dress"?650:470,width=clamp(height*half*2/Math.max(1,z-a),210,600);
  // Keep the actual flare, waist and hem rather than stretching every scanline
  // to the same width. Only counter-rotate the longitudinal body axis.
  const r=drawMap(im,width,height,(u,v)=>add(add(origin,mul(down,mix(a,z,v))),mul(normal,(u-.5)*2*half)));
  if(r.coverage>.22)return {...r,ratio:clamp((z-a)/Math.max(1,len(sub(hc,sc))),.3,3.8),method:"pose"};
 }
 // Shoes and accessories are rectified by silhouette when pose is ambiguous.
 return null
}
function previewTop(atlas,kind){const c=canvas(560,640),g=c.getContext("2d"),long=kind==="long"||kind==="jacket",tank=kind==="tank"||kind==="bra";
 if(!tank){g.drawImage(atlas,384,0,192,512,27,64,126,long?550:215);g.drawImage(atlas,576,0,192,512,407,64,126,long?550:215)}
 g.drawImage(atlas,0,0,384,512,142,24,276,590);return trimmed(info(c)).canvas.toDataURL("image/webp",.90)
}
function previewGeneric(im){return trimmed(im).canvas.toDataURL("image/webp",.92)}
globalThis.ClosetteGarmentAlign={angle,straighten,rotate,trimmed,bounds,info,poseRectify,previewTop,previewGeneric,sourceTracker};
})();
