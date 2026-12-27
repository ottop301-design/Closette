"""Measure registered, independently segmented garment coverage and identity protection.
This checks structural failures only; it is not a photorealism score."""
import os,sys,json
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1')
def block(event,args):
 if event in {"socket.connect","socket.getaddrinfo","socket.gethostbyname","socket.sendto","socket.sendmsg"}:raise RuntimeError('Network disabled')
sys.addaudithook(block)
import cv2,numpy as np,onnxruntime as ort
from PIL import Image
root=Path(sys.argv[1]).resolve();args=sys.argv[2:];view='back' if '--back' in args else 'front';args=[a for a in args if a!='--back'];directory=root/('seed206' if view=='front' else 'seed206-back')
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
def compare(base,output,category,variant):
 old=parse(base);new=parse(output)
 alpha=np.asarray(Image.open(directory/(category+'-alpha.png')).getchannel('A'))>128
 # Reconstruct the mask exactly from that stage's original, rather than a
 # mask from another experimental run.
 src=np.asarray(Image.open(directory/(category+'-alpha.png')).getchannel('A'))
 current=np.isin(old,[5,6,7] if category=='bottoms' else [3,4,10])
 edit=np.maximum(src,current.astype(np.uint8)*255)
 edit=cv2.dilate(edit,np.ones((25,25),np.uint8))
 locked=np.isin(old,[1,2,9,11,13,15,17]+([12] if category=='bottoms' else [6,14]))
 edit[locked]=0
 edit=cv2.GaussianBlur(edit,(9,9),2.0);edit[locked]=0
 saved=directory/(category+variant+'-edit.png')
 if saved.exists():edit=np.asarray(Image.open(saved).convert('L'))
 edit=edit>0
 lab=6 if category=='bottoms' else 3
 newcloth=new==lab
 a=np.asarray(base);b=np.asarray(output);difference=np.any(a!=b,axis=2)
 lock=np.isin(old,[1,2,9,11,13,15,17])
 y,x=np.where(alpha);yy,xx=np.where(newcloth)
 ords=lambda v:float(np.percentile(v,98)) if v.size else 0
 return {'targetCoverage':round(float((newcloth&alpha).sum()/max(1,alpha.sum())),3),
  'garmentBottomRatio':round(ords(yy)/max(1,ords(y)),3),'changedOutsideEdit':int((difference&~edit).sum()),
  'changedProtectedPixels':int((difference&lock).sum()),'visibleGarmentPixels':int(newcloth.sum())}
base=Image.open(root/('fixture197-'+view+'.jpg')).convert('RGB')
for variant in (args or ['', '-pruned','-hr','-pruned-pos','-highprior']):
 prev=base
 for category in ['bottoms','tops']:
  fn=directory/(category+variant+'-refined.png')
  if not fn.exists():continue
  out=Image.open(fn).convert('RGB')
  print(variant or 'warm',category,json.dumps(compare(prev,out,category,variant)),flush=True);prev=out

 # Shape transfer can extend a hem to the registered guide. Measure protection
 # against the original separately rather than pretending it used the earlier
 # neural edit mask.
 final=directory/('tops'+variant+'-shape-v2.png')
 if final.exists():
  out=Image.open(final).convert('RGB');labels=parse(out);old=parse(base)
  difference=np.any(np.asarray(base)!=np.asarray(out),axis=2)
  result={'changedProtectedPixels':int((difference&np.isin(old,[1,2,9,11,13,15,17])).sum())}
  for cat,code in [('tops',3),('bottoms',6)]:
   source=np.asarray(Image.open(directory/(cat+'-alpha.png')).getchannel('A'))>128
   expected=source.copy()
   if cat=='bottoms':expected&=~(np.asarray(Image.open(directory/'tops-alpha.png').getchannel('A'))>128)
   pred=labels==code;result[cat+'VisibleCoverage']=round(float((pred&expected).sum()/max(1,expected.sum())),3)
  print(variant or 'warm','constrained',json.dumps(result),flush=True)
