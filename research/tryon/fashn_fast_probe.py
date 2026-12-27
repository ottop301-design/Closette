"""Private offline local CPU probe using the existing quantized FASHN parser.
Experimental reduced-resolution conditional-only sampling; not official quality/settings."""
import os,sys,time,types,argparse
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1")
def block(event,args):
 if event in {"socket.connect","socket.getaddrinfo","socket.gethostbyname","socket.sendto","socket.sendmsg"}:raise RuntimeError("Network disabled")
sys.addaudithook(block)
ap=argparse.ArgumentParser(description='Experimental local FASHN speed/quality probe (non-private fixtures only)')
ap.add_argument('lab',type=Path,help='External directory with FASHN weights, sources, parser and synthetic fixtures')
root=ap.parse_args().lab.resolve()
(root/'test199').mkdir(exist_ok=True)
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
p.tryon_model.input_shape=(432,288)
p.resize_pad_fn=ResizePad((288,432),backend="opencv")
p.tryon_model.to(dtype=torch.bfloat16);p.inference_dtype=torch.bfloat16
# Conditional-only pass to avoid evaluating the unused unconditional prediction.
def cond(*args,**kwargs):
 v=p.tryon_model.forward(*args,**kwargs)["x"];return {"v_c":v,"v_u":v}
p.tryon_model.forward_for_cfg=cond
base=load(root/'fixture197-front.jpg')
for category,path in [("bottoms",root/'fixture197-pants.png'),("tops",root/'fixture197-tee.png')]:
 t=time.monotonic()
 with torch.autocast('cpu',dtype=torch.bfloat16):
  result=p(person_image=base,garment_image=load(path),category=category,garment_photo_type="flat-lay",num_timesteps=8,seed=42,skip_cfg_last_n_steps=8)
 print(category,"SECONDS",time.monotonic()-t,flush=True);base=result.images[0];base.save(root/f'test199/fashn-fast-{category}.png')
