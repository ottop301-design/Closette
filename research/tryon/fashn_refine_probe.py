"""Private offline local CPU probe using the existing quantized FASHN parser.
Experimental reduced-resolution conditional-only sampling; not official quality/settings."""
import os,sys,time,types,argparse
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1")
def block(event,args):
 if event in {"socket.connect","socket.getaddrinfo","socket.gethostbyname","socket.sendto","socket.sendmsg"}:raise RuntimeError("Network disabled")
sys.addaudithook(block)
ap=argparse.ArgumentParser(description="Experimental shape-conditioned, protected-region VTON. Public or synthetic fixtures only.")
ap.add_argument("lab",type=Path)
ap.add_argument("--size",choices=(360,432,576),type=int,default=432)
ap.add_argument("--steps",type=int,default=10)
ap.add_argument("--start",type=float,default=.4)
ap.add_argument("--prune",action="store_true")
ap.add_argument("--crop",action="store_true",help="Experimental garment-centered crop, composite back without changing exterior pixels")
ap.add_argument("--tag",default="research")
ap.add_argument("--view",choices=("front","back"),default="front")
ap.add_argument("--only",choices=("tops","bottoms","both"),default="both")
args=ap.parse_args();root=args.lab.resolve()
if not 1<=args.steps<=30 or not 0<=args.start<1 or not args.tag.replace("-","").isalnum():raise ValueError("Invalid probe settings")
import torch,cv2,numpy as np,onnxruntime as ort
from PIL import Image
torch.set_num_threads(8);torch.set_num_interop_threads(1)
class Parser:
 def __init__(self,device=None):
  opt=ort.SessionOptions();opt.intra_op_num_threads=4
  self.s=ort.InferenceSession(str(root/'parsing/fashn-parser-q8.onnx'),opt,providers=['CPUExecutionProvider'])
 def predict(self,img):
  a=np.asarray(img);h,w=a.shape[:2];x=cv2.resize(a,(384,576),interpolation=cv2.INTER_AREA).astype(np.float32)/255
  x=(x-np.array([.485,.456,.406],dtype=np.float32))/np.array([.229,.224,.225],dtype=np.float32)
  z=self.s.run(None,{self.s.get_inputs()[0].name:np.ascontiguousarray(x.transpose(2,0,1)[None])})[0][0]
  best=np.full((h,w),-np.inf,dtype=np.float32);labels=np.zeros((h,w),dtype=np.uint8)
  for i,channel in enumerate(z):
   c=cv2.resize(channel,(w,h));update=c>best;best[update]=c[update];labels[update]=i
  return labels
shim=types.ModuleType("fashn_human_parser");shim.FashnHumanParser=Parser;shim.CATEGORY_TO_BODY_COVERAGE={"tops":"upper","bottoms":"lower","one-pieces":"full"};sys.modules["fashn_human_parser"]=shim
exec((root/"fashn-runtime/fashn_human_parser/labels.py").read_text(),vars(shim))
from fashn_vton import TryOnPipeline
t=time.monotonic();p=TryOnPipeline(weights_dir=str(root/'fashn-weights'),device="cpu");print("LOAD_SECONDS",time.monotonic()-t,flush=True)
def load(path):
 im=Image.open(path).convert("RGBA");bg=Image.new("RGB",im.size,"white");bg.paste(im,mask=im.getchannel("A"));return bg

# Reduced resolution is an experimental acceleration, not an official model preset.
from fashn_vton.preprocessing import ResizePad
p.tryon_model.input_shape=(args.size,args.size*2//3)
p.resize_pad_fn=ResizePad((args.size*2//3,args.size),backend="opencv")
p.tryon_model.to(dtype=torch.bfloat16);p.inference_dtype=torch.bfloat16

from fashn_vton.utils import tensor_to_pil, normalize_uint8_to_neg1_1, numpy_to_torch
from types import MethodType
from PIL import ImageFilter
folder=root/('seed206' if args.view=='front' else 'seed206-back')
from fashn_vton.tryon_mmdit import prepare, unpack_images, rearrange
import torch.nn.functional as F
# Refine a registered photographic texture/shape prior with real trained
# flow matching, not a pure geometric render. Identity pixels are projected
# to their original trajectory at every denoising step.
@torch.inference_mode()
def sampler(self, *,ca_images,garment_images,person_poses,garment_poses,garment_categories,num_timesteps=8,**unused):
 dtype=ca_images.dtype
 def aligned(im):
  im=self.pre_resize(im,allow_upsampling=False)
  return self.resize_pad_fn(np.asarray(im))
 seed=normalize_uint8_to_neg1_1(numpy_to_torch(aligned(self.seed)).unsqueeze(0)).to(dtype)
 base=normalize_uint8_to_neg1_1(numpy_to_torch(aligned(self.base)).unsqueeze(0)).to(dtype)
 m=numpy_to_torch(aligned(self.edit.convert('RGB'))).unsqueeze(0).to(dtype)/255
 # numpy_to_torch is raw uint8 -> CHW; inspect value before scaling.
 print('Mask range',m.min().item(),m.max().item(),'seed range',seed.min().item(),seed.max().item(),flush=True)
 start=self.start;noise=torch.randn_like(seed)
 # All patches in the edit region plus immediate context; sparse samples elsewhere.
 # Preserve the original absolute rotary positions even for removed blank patches.
 if args.prune:
  ps=self.tryon_model.patch_size
  def select(mask,step):
   a=F.max_pool2d(mask.float(),ps,ps)[0,0]>.05
   a=F.max_pool2d(a[None,None].float(),3,1,1)[0,0]>0
   sparse=torch.zeros_like(a);sparse[::step,::step]=True
   return (a|sparse).flatten().nonzero()[:,0]
  ix=select(m[:,0:1],3)
  gm=numpy_to_torch(aligned(self.garment_mask.convert("RGB"))).unsqueeze(0).to(dtype)/255
  ig=select(gm[:,0:1],4)
  model=self.tryon_model
  # Constant embeddings for the reference garment; they still participate in
  # both-stream blocks at every step, preserving learned cross-attention.
  gt,gids=prepare(model.garment_embedder(torch.cat([garment_images,garment_poses],dim=1)))
  gt=gt[:,ig];gpe=model.pe_embedder(gids[:,ig])
  print("PATCHES",ix.numel(),ig.numel(),"of",m.shape[-1]*m.shape[-2]//(ps*ps),flush=True)
  def predict(x,t):
   img,ids=prepare(model.x_embedder(torch.cat([x,ca_images,person_poses],dim=1)))
   N=img.shape[1];img=img[:,ix];xpe=model.pe_embedder(ids[:,ix]);vec=model.t_embedder(t)+model.y_embedder(garment_categories)
   for block in model.x_patch_mixer:img=block(img,vec=vec,pe=xpe)
   pe=torch.cat([gpe,xpe],dim=2);txt=gt
   for block in model.double_blocks:img,txt=block(img=img,txt=txt,vec=vec,pe=pe)
   img=torch.cat((txt,img),1)
   for block in model.single_blocks:img=block(img,vec=vec,pe=pe)
   s=model.final_layer(img[:,txt.shape[1]:],vec)
   out=torch.zeros((1,N,s.shape[-1]),dtype=s.dtype);out[:,ix]=s
   out=rearrange(out,"b (h w) c -> b c h w",h=x.shape[-2]//ps,w=x.shape[-1]//ps)
   return unpack_images(out,ps)
 
 x=(1-start)*noise+start*seed
 times=np.linspace(start,1,num_timesteps+1)
 for i,(a,b) in enumerate(zip(times[:-1],times[1:])):
  t=torch.full((1,),float(a),dtype=dtype)
  kw=dict(ca_images=ca_images,garment_images=garment_images,person_poses=person_poses,garment_poses=garment_poses,garment_categories=garment_categories)
  tick=time.monotonic()
  v=predict(x,t) if args.prune else self.tryon_model.forward(x,t,**kw)["x"]
  x=x+float(b-a)*v
  x=x*m+((1-b)*noise+b*base)*(1-m)
  print('step',i+1,round(time.monotonic()-tick,2),flush=True)
 return [tensor_to_pil(x[0].float().clamp(-1,1),unnormalize=True)]
p._sample=MethodType(sampler,p)
def crop_box(mask,category):
 """Use a generous vertical context and preserve original source proportions."""
 a=np.asarray(mask);h,w=a.shape;ys,xs=np.where(a>125)
 if not len(xs):return (0,0,w,h)
 left,top,right,bottom=int(xs.min()),int(ys.min()),int(xs.max()+1),int(ys.max()+1)
 # Top includes head, arms and waist. Bottom includes pelvis and feet rather
 # than spending scarce model pixels on face/background. This is a research
 # experiment, not evidence that crop-only poses meet the model's training.
 if category=='tops':top=0;bottom=min(h,bottom+round(h*.12))
 else:top=max(0,top-round(h*.13));bottom=h
 ch=bottom-top;cx=(left+right)/2;cw=max(right-left+round(w*.15),round(ch*2/3));cw=min(w,cw)
 l=max(0,min(w-cw,round(cx-cw/2)));return (l,top,l+cw,bottom)

base=load(root/('fixture197-'+args.view+'.jpg'))
for category,path in [('bottoms',root/'fixture197-pants.png'),('tops',root/'fixture197-tee.png')]:
 if args.only not in ('both',category):continue
 p.base=base;p.seed=Image.open(folder/(category+'.png')).convert('RGB')
 if category=='tops':
  # Keep the already refined lower body as initial state where it is not editable.
  am=Image.open(folder/'tops-alpha.png').getchannel('A')
  p.seed=Image.composite(p.seed,base,am)
 # Include current AND intended fabric region; preserve face, hair, hands, shoes.
 src=Image.open(folder/(category+'-alpha.png')).getchannel('A')
 w,h=base.size;lab=p.hp_model.predict(base)
 current=np.isin(lab,[5,6,7] if category=='bottoms' else [3,4,10])
 mask=np.maximum(np.asarray(src),current.astype(np.uint8)*255)
 mask=cv2.dilate(mask,np.ones((25,25),np.uint8))
 locked=np.isin(lab,[1,2,9,11,13,15,17]+([12] if category=='bottoms' else [14]))
 if category=='tops':
  # The registered hem may legitimately cover the trouser waistband.
  # Prevent the upper-body pass from erasing any lower cloth elsewhere.
  locked|=(lab==6)&(np.asarray(src)<128)
 mask[locked]=0
 mask=cv2.GaussianBlur(mask,(9,9),2.0);mask[locked]=0
 p.edit=Image.fromarray(mask);p.edit.save(folder/(category+'-'+args.tag+'-edit.png'))
 p.start=args.start
 full_seed=p.seed;full_edit=p.edit;full_base=base
 box=crop_box(src,category) if args.crop else (0,0,*base.size)
 p.base=base.crop(box);p.seed=full_seed.crop(box);p.edit=full_edit.crop(box)
 print("CROP",box,flush=True)
 p.garment_mask=Image.open(path).convert('RGBA').getchannel('A')
 t=time.monotonic()
 with torch.autocast('cpu',dtype=torch.bfloat16):
  out=p(person_image=p.base,garment_image=load(path),category=category,garment_photo_type='flat-lay',num_timesteps=args.steps,seed=42,segmentation_free=False).images[0]
 out.save(folder/(category+'-'+args.tag+'-raw.png'))
 # Never replace original pixels outside selected region, keep source resolution.
 crop_result=Image.composite(out.resize(p.base.size,Image.Resampling.LANCZOS),p.base,p.edit)
 base=full_base.copy();base.paste(crop_result,box[:2])
 base.save(folder/(category+'-'+args.tag+'-refined.png'));print(category,'SECONDS',time.monotonic()-t,flush=True)
