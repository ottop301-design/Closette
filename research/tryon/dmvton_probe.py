"""Offline original DM-VTON checkpoint experiment. Never read real profile photos."""
import os,sys,time,types,argparse
from pathlib import Path
os.environ['HF_HUB_OFFLINE']='1'
parser=argparse.ArgumentParser(description='Offline DM-VTON research (synthetic/public fixtures only)')
parser.add_argument('checkout',type=Path,help='External DM-VTON source checkout, weights/warp.pt and weights/gen.pt')
parser.add_argument('fixtures',type=Path,help='External non-private fixture directory')
parser.add_argument('output',type=Path,help='Output directory, outside this repository')
parser.add_argument('--mode',choices=('standard','detail','diversity'),default='standard')
args=parser.parse_args()
root=args.checkout.resolve()
fixtures=args.fixtures.resolve()
outdir=args.output.resolve()
outdir.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(root))
def offline(event,args):
 if event in ('socket.connect','socket.getaddrinfo','socket.gethostbyname','socket.sendto','socket.sendmsg'): raise RuntimeError('Network disabled for inference')
sys.addaudithook(offline)
import numpy as np,torch,torch.nn.functional as F
from PIL import Image,ImageOps
# CPU equivalent of 7x7 cost-volume layer described by DM-VTON's CUDA kernel.
def cost_volume(tenFirst,tenSecond,intStride=1):
 if intStride!=1: raise ValueError('Only stride 1 supported')
 h,w=tenFirst.shape[-2:]; pad=F.pad(tenSecond,(3,3,3,3))
 return torch.cat([(tenFirst*pad[:,:,dy:dy+h,dx:dx+w]).mean(1,keepdim=True) for dy in range(7) for dx in range(7)],1)
mod=types.ModuleType('models.common.correlation');mod.FunctionCorrelation=cost_volume;sys.modules[mod.__name__]=mod
from pipelines.dmvton_pipeline import DMVTONPipeline
torch.set_num_threads(4);torch.set_num_interop_threads(1)
with torch.serialization.safe_globals([(np._core.multiarray.scalar,'numpy.core.multiarray.scalar'),np.dtype,type(np.dtype(np.float64)),type(np.dtype(np.float32))]):
 t=time.monotonic();model=DMVTONPipeline(align_corners=True,checkpoints={'warp':str(root/'weights/warp.pt'),'gen':str(root/'weights/gen.pt')}).eval();print('LOAD',time.monotonic()-t,flush=True)
# DM-VTON works in 192x256 upper-body portraits. Keep aspect ratio and original framing.
def prep(im):return torch.tensor(np.asarray(im.resize((192,256),Image.Resampling.BICUBIC)).copy()).permute(2,0,1).float()[None]/127.5-1
def cloth(im):
 im=im.convert('RGBA');im=im.crop(im.getbbox()); c=Image.new('RGBA',(192,256),(255,255,255,0));im.thumbnail((182,240),Image.Resampling.LANCZOS);c.alpha_composite(im,((192-im.width)//2,(256-im.height)//2)); a=torch.tensor(np.asarray(c.getchannel('A')).copy()).float()[None,None]/255
 bg=Image.new('RGB',c.size,'white');bg.paste(c,mask=c.getchannel('A'));return prep(bg),a,bg
def standard():
 for view in ['front','back']:
  base=Image.open(fixtures/f'fixture197-{view}.jpg').convert('RGB')
  for name,crop in [('full',(0,0,766,1024)),('upper',(148,0,618,627)),('mid',(118,0,646,704))]:
   b=base.crop(crop);person=prep(b);garment,edge,cl=cloth(Image.open(fixtures/'fixture197-tee.png'));t=time.monotonic()
   with torch.inference_mode():pred,warp=model(person,garment,edge)
   elapsed=time.monotonic()-t
   def img(x):return Image.fromarray(((x[0].permute(1,2,0).clamp(-1,1)+1)*127.5).round().byte().numpy())
   result=img(pred);wr=img(warp);strip=Image.new('RGB',(192*4,256));
   for idx,i in enumerate((b.resize((192,256)),cl,wr,result)): strip.paste(i,(idx*192,0))
   strip.save(outdir/f'{view}-{name}.png');print(view,name,round(elapsed,3),flush=True)
def detail():
 import cv2
 # The learned grid can transfer the original high-resolution fabric rather
 # than upscaling the 192x256 generator. Restrict generation to upper clothing.
 def transfer(base,crop,garment,labels):
  orig=base.crop(crop); W,H=orig.size
  g=garment.convert('RGBA');g=g.crop(g.getbbox());hi=Image.new('RGBA',(768,1024),(255,255,255,0));g.thumbnail((728,960),Image.Resampling.LANCZOS);hi.alpha_composite(g,((768-g.width)//2,(1024-g.height)//2));
  rgb=np.asarray(hi.convert('RGB')).astype(np.float32)/127.5-1;alpha=np.asarray(hi.getchannel('A')).astype(np.float32)/255
  rgb=torch.tensor(rgb).permute(2,0,1)[None];alpha=torch.tensor(alpha)[None,None]
  person=prep(orig);cloth=F.interpolate(rgb*alpha,(256,192),mode='bilinear',align_corners=True);edge=F.interpolate(alpha,(256,192),mode='bilinear',align_corners=True);edge=(edge>.5).float();cloth=cloth*edge
  with torch.inference_mode():
   warped,flow=model.warp_model(person,cloth,phase='test');m=F.grid_sample(edge,flow.permute(0,2,3,1),align_corners=True);gen=model.gen_model(torch.cat([person,warped,m],1));rendered,comp=torch.split(gen,[3,1],1);rendered=rendered.tanh();comp=comp.sigmoid()*m
   flow=F.interpolate(flow,(H,W),mode='bilinear',align_corners=True).permute(0,2,3,1)
   wt=F.grid_sample(rgb*alpha,flow,align_corners=True);a=F.grid_sample(alpha,flow,align_corners=True);wt=wt/a.clamp_min(.01)
   # Preserve original photo outside edited upper garment and nearby generated
   # disocclusions. Never regenerate the face, lower body or background wholesale.
   comp=F.interpolate(comp,(H,W),mode='bilinear',align_corners=True);gen=F.interpolate(rendered,(H,W),mode='bilinear',align_corners=True);pred=wt*comp+gen*(1-comp)
   pred=((pred[0].permute(1,2,0).clamp(-1,1)+1)*127.5).numpy()
   wa=a[0,0].numpy();comp=comp[0,0].numpy()
  # old garment coverage + high confidence new cloth region, with protected pixels
  labels=np.asarray(labels.crop(crop));old=(labels==3);protect=np.isin(labels,(1,2,6,13,14,15,17));
  change=np.maximum(old.astype('float32'),(wa>.6).astype('float32'));change[protect]=0
  change=cv2.GaussianBlur(change,(5,5),.85);change[protect]=0
  original=np.asarray(orig).astype(np.float32);res=Image.fromarray(np.uint8(np.clip(pred*change[:,:,None]+original*(1-change[:,:,None]),0,255)));out=base.copy();out.paste(res,crop);return out
 base=Image.open(fixtures/'fixture197-front.jpg').convert('RGB');mw,mh=748,1000;labels=Image.fromarray(np.fromfile(fixtures/'scan198/fixture197-front.bin',dtype=np.uint8).reshape(mh,mw)).resize(base.size,Image.Resampling.NEAREST)
 for name,box in [('upper',(148,0,618,627)),('mid',(118,0,646,704))]:
  t=time.monotonic();im=transfer(base,box,Image.open(fixtures/'fixture197-tee.png'),labels);im.save(outdir/f'{name}.png');print(name,round(time.monotonic()-t,3),flush=True)
def diversity():
 import json
 samples=fixtures/'scan198'
 # Use distinct public sample photos, not derived variations of a single person.
 for idx in range(60,72):
  src=samples/f'{idx}-image-source.png'; mp=samples/f'{idx}-image.bin'; meta=samples/f'{idx}-image.json'
  if not src.exists():continue
  base=Image.open(src).convert('RGB');d=json.loads(meta.read_text());w,h=d['width'],d['height'];lab=np.fromfile(mp,np.uint8).reshape(h,w);oy,ox=np.where(lab==3);fy,fx=np.where(np.isin(lab,[1,2]));
  if len(oy)<100 or len(fy)<50:
   print(idx,'SKIP_missing_top_or_head',flush=True);continue
  # Crop around observed head and top, preserving aspect ratio.
  L,R=np.percentile(ox,[1,99]);T=np.percentile(fy,2);B=np.percentile(oy,99);H=min(h,max(B-T+(.16*(B-T)),(R-L)/.63));W=H*.75;cx=(L+R)/2;x=max(0,min(w-W,cx-W/2));y=max(0,min(h-H,T-.04*H));
  if W<20 or H<30:continue
  box=tuple(round(q) for q in (x*base.width/w,y*base.height/h,(x+W)*base.width/w,(y+H)*base.height/h));b=base.crop(box);person=prep(b);garment,edge,cl=cloth(Image.open(fixtures/'fixture197-tee.png'));t=time.monotonic()
  with torch.inference_mode():pred,warp=model(person,garment,edge)
  def img(x):return Image.fromarray(((x[0].permute(1,2,0).clamp(-1,1)+1)*127.5).round().byte().numpy())
  strip=Image.new('RGB',(192*3,256));
  for n,i in enumerate((b.resize((192,256)),cl,img(pred))):strip.paste(i,(n*192,0))
  strip.save(outdir/f'{idx}.png');print(idx,round(time.monotonic()-t,3),flush=True)

if __name__=='__main__':
 {'standard':standard,'detail':detail,'diversity':diversity}[args.mode]()
