"""Model-guided shape / real-texture transfer. Local synthetic research only.
Reproject the original photographic fabric onto the semantic silhouette produced
by the learned try-on network, rather than inventing textile pixels."""
import os,sys,time,json
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1')
def block(event,args):
 if event in {"socket.connect","socket.getaddrinfo","socket.gethostbyname","socket.sendto","socket.sendmsg"}:raise RuntimeError('Network disabled')
sys.addaudithook(block)
import cv2,numpy as np,onnxruntime as ort
from PIL import Image
root=Path(sys.argv[1]).resolve();variant=sys.argv[2] if len(sys.argv)>2 else '-hr';view=sys.argv[3] if len(sys.argv)>3 else 'front'
if view not in ('front','back'):raise ValueError('Invalid view')
directory=root/('seed206' if view=='front' else 'seed206-back')
if view=='back':print('Estimated rear fabric; no observed rear garment image',flush=True)
opt=ort.SessionOptions();opt.intra_op_num_threads=2
sess=ort.InferenceSession(str(root/'parsing/fashn-parser-q8.onnx'),opt,providers=['CPUExecutionProvider'])
def parse(im):
 a=np.asarray(im);h,w=a.shape[:2];x=cv2.resize(a,(384,576),interpolation=cv2.INTER_AREA).astype(np.float32)/255
 x=(x-np.array([.485,.456,.406],dtype=np.float32))/np.array([.229,.224,.225],dtype=np.float32)
 z=sess.run(None,{sess.get_inputs()[0].name:np.ascontiguousarray(x.transpose(2,0,1)[None])})[0][0]
 best=np.full((h,w),-np.inf,dtype=np.float32);labels=np.zeros((h,w),dtype=np.uint8)
 for i,channel in enumerate(z):
  c=cv2.resize(channel,(w,h));update=c>best;best[update]=c[update];labels[update]=i
 return labels
def spans(row):
 x=np.flatnonzero(row)
 if not len(x):return []
 cuts=np.split(x,np.where(np.diff(x)>1)[0]+1)
 return [(c[0],c[-1]) for c in cuts if len(c)>=3]
def bbox(mask):
 y,x=np.where(mask);return (x.min(),y.min(),x.max(),y.max())
def transfer(neural, guide_rgba, label, base, category):
 n=np.asarray(neural).astype(np.float32);source=np.asarray(guide_rgba).astype(np.float32);h,w=n.shape[:2];alpha=source[:,:,3]/255
 src=alpha>.7;old=parse(base);new=parse(neural)
 near=cv2.dilate(src.astype(np.uint8),np.ones((45,45),np.uint8))>0
 tgt=(new==label)&near
 locked=np.isin(old,[1,2,9,11,13,15,17]+([12] if category=='bottoms' else [14]))
 if category=='tops':locked|=(old==6)&~(alpha>.15)
 tgt[locked]=False
 if src.sum()<100 or tgt.sum()<100:return neural
 # Remove tiny disconnected target regions, but keep both pant legs.
 _,cc,stats,_=cv2.connectedComponentsWithStats(tgt.astype(np.uint8),8)
 keep=np.flatnonzero(stats[1:,cv2.CC_STAT_AREA]>=max(40,tgt.sum()*.012))+1
 tgt=np.isin(cc,keep)
 sl,st,sr,sb=bbox(src);tl,tt,tr,tb=bbox(tgt)
 # The learned model may invent shorter garments or tuck a shirt into pants.
 # Keep the measured source length and let the model suggest only limited
 # corrections near the pre-registered silhouette.
 if category=='tops':
  # Keep the shoulder/sleeve height; finish the garment at the real hem.
  mid=int(st+.48*(sb-st));end=max(mid+1,tb)
  y=np.arange(h,dtype=np.float32)
  sy=np.where(y<=mid,y,mid+(y-mid)*(end-mid)/max(1,sb-mid))
  sy[y>sb]=-1
  xx,yy=np.meshgrid(np.arange(w,dtype=np.float32),sy)
  tgt=cv2.remap(tgt.astype(np.uint8),xx.astype(np.float32),yy.astype(np.float32),cv2.INTER_NEAREST)>0
 # A 50/50 signed-distance blend guards against spurious parser edges
 # while keeping small learned shape corrections and original hem.
 def sdf(m):
  m=m.astype(np.uint8)
  return cv2.distanceTransform(m,cv2.DIST_L2,3)-cv2.distanceTransform(1-m,cv2.DIST_L2,3)
 distance=cv2.GaussianBlur(.65*sdf(src)+.35*sdf(tgt),(5,5),.65)
 tgt=(distance>0)&~locked
 tl,tt,tr,tb=bbox(tgt)
 mapx=np.full((h,w),-1,dtype=np.float32);mapy=mapx.copy()
 for y in range(tt,tb+1):
  sy=st+(sb-st)*(y-tt)/max(1,tb-tt);sp=spans(src[round(sy)]);tp=spans(tgt[y])
  if not sp or not tp:continue
  # Separate the legs and neckline whenever both masks expose separate spans.
  if len(sp)==len(tp) and len(sp)<=2:pairs=zip(sp,tp)
  else:pairs=[((sp[0][0],sp[-1][1]),(tp[0][0],tp[-1][1]))]
  for (a,b),(c,d) in pairs:
   if d<=c or b<=a:continue
   v=np.linspace(a,b,d-c+1,dtype=np.float32);mapx[y,c:d+1]=v;mapy[y,c:d+1]=sy
 # Smooth the valid coordinate field only inside supported regions, never across
 # the leg split. A median filter removes parser staircase jitter.
 valid=(mapx>=0)&tgt
 for m in (mapx,mapy):
  num=cv2.GaussianBlur(np.where(valid,m,0),(5,5),.85)
  den=cv2.GaussianBlur(valid.astype(np.float32),(5,5),.85)
  m[valid]=num[valid]/np.maximum(.001,den[valid])
 warped_a=cv2.remap(alpha,mapx,mapy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
 warped=cv2.remap(source[:,:,:3]*alpha[:,:,None],mapx,mapy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)/np.maximum(.02,warped_a[:,:,None])
 # Keep corrected fit and edges from the neural model; the interior comes from
 # actual captured fabric, mildly relit using the neural image's broad shading.
 support=(valid&(warped_a>.85)).astype(np.uint8);dist=cv2.distanceTransform(support,cv2.DIST_L2,3)
 mix=np.clip(dist/1.7,0,1)
 mix[locked]=0
 g=cv2.cvtColor(warped.clip(0,255).astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
 q=cv2.cvtColor(n.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
 den=cv2.GaussianBlur(support.astype(np.float32),(0,0),12)
 gv=cv2.GaussianBlur(g*support,(0,0),12)/np.maximum(.01,den)
 qv=cv2.GaussianBlur(q*support,(0,0),12)/np.maximum(.01,den)
 gain=np.clip((qv+18)/(gv+18),.88,1.13)
 cloth=warped*gain[:,:,None]
 # Do not leave a ghost of the neural model's alternative sleeves/hem.
 # Use the original frame outside the fitted garment and its 2-pixel edge.
 a_target=(np.clip(distance/1.6+.5,0,1)*(~locked)).astype(np.float32)
 original=np.asarray(base).astype(np.float32)
 edge=np.clip(cv2.dilate(tgt.astype(np.uint8),np.ones((5,5),np.uint8))-tgt,0,1).astype(np.float32)
 edge*=((new==label)&near)&~locked
 under=original*(1-edge[:,:,None]*.25)+n*(edge[:,:,None]*.25)
 garment=n*(1-mix[:,:,None])+cloth*mix[:,:,None]
 # When bilateral row remap loses coverage near the collar, fall back to
 # real source texture only where the registered source is opaque.
 fallback=(warped_a<.85)&src
 garment[fallback]=source[fallback,:3]
 out=under*(1-a_target[:,:,None])+garment*a_target[:,:,None]
 return Image.fromarray(np.uint8(np.clip(out,0,255)))
base=Image.open(root/('fixture197-'+view+'.jpg')).convert('RGB')
for category,label in [('bottoms',6),('tops',3)]:
 neural=Image.open(directory/(category+variant+'-refined.png')).convert('RGB')
 # Next stage uses the neural garment regions, previous-stage detailed output
 # is restored outside the target upper region.
 if category=='tops':
  labels=parse(neural);edit=np.asarray(Image.open(directory/'tops-alpha.png').getchannel('A'))>1
  m=(labels==3)|edit
  m=cv2.dilate(m.astype(np.uint8)*255,np.ones((25,25),np.uint8))
  m[np.isin(parse(base),[1,2,6,9,11,13,14,15,17])]=0
  neural=Image.composite(neural,base,Image.fromarray(m))
 t=time.monotonic();base=transfer(neural,Image.open(directory/(category+'-alpha.png')).convert('RGBA'),label,base,category)
 base.save(directory/(category+variant+'-shape-v2.png'));print(category,round(time.monotonic()-t,3),flush=True)
