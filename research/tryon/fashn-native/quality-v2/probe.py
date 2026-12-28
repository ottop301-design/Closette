"""Synthetic-only offline BF16 reference of the Java sparse solver, not Android device benchmarking. Requires a local upstream FASHN checkout and weights; no network calls."""
import os,sys,time,types,math
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1')
def audit(event,args):
    if event in ('socket.connect','socket.getaddrinfo','socket.gethostbyname','socket.sendto','socket.sendmsg'): raise RuntimeError('Network disabled')
sys.addaudithook(audit)
import torch,numpy as np
from PIL import Image
from safetensors.torch import load_file
root=Path(os.environ['FASHN_LOCAL_LAB']).resolve()
pkg=types.ModuleType('fashn_vton');pkg.__path__=[str(root/'fashn/src/fashn_vton')];sys.modules['fashn_vton']=pkg
from fashn_vton.tryon_mmdit import TryOnModel,prepare,unpack_images,rearrange
torch.set_num_threads(8);torch.set_num_interop_threads(1)
d=Path(sys.argv[1]);category=int(sys.argv[2]);steps=int(sys.argv[3]);D=torch.bfloat16
def arr(name,c):
    return torch.from_numpy(np.fromfile(d/(name+'.bin'),dtype='>f4').astype(np.float32).reshape(1,c,864,576))
orig=arr('original',3);condition=arr('condition',3).to(D);pose=arr('pose',1).to(D);garment=arr('garment',3).to(D);mask=arr('edit',1);noise=arr('noise',3)
ix=torch.from_numpy(np.fromfile(d/'ix.bin',dtype='>i4').astype(np.int64));ig=torch.from_numpy(np.fromfile(d/'ig.bin',dtype='>i4').astype(np.int64))
def image(x,name):
    x=x[0].float().clamp(-1,1);Image.fromarray(((x.permute(1,2,0).numpy()+1)*127.5).round().astype(np.uint8).squeeze()).save(d/name)
image(condition,'condition.png');image(garment,'product.png'); image(mask*2-1,'mask.png')
print('LOAD',len(ix),len(ig),flush=True)
with torch.device('meta'): model=TryOnModel()
state=load_file(str(root/'weights/model.safetensors'),device='cpu')
model.load_state_dict(state,strict=True,assign=True);del state
model.to(dtype=D).eval()
print('READY',flush=True)
@torch.inference_mode()
def run():
    with torch.autocast('cpu',dtype=D):
        ga=torch.cat([garment,-torch.ones_like(pose)],1)
        g=[];gp=None
        for cond in [True,False]:
            z,ids=prepare(model.garment_embedder(ga if cond else torch.zeros_like(ga)));g.append(z[:,ig]);gp=model.pe_embedder(ids[:,ig])
        def flow(x,t,cond):
            packed=torch.cat([x.to(D),condition if cond else torch.zeros_like(condition),pose if cond else torch.zeros_like(pose)],1)
            img,ids=prepare(model.x_embedder(packed));xp=model.pe_embedder(ids[:,ix]);img=img[:,ix];txt=g[0 if cond else 1]
            vec=model.t_embedder(torch.tensor([t],dtype=D))+model.y_embedder(torch.tensor([category if cond else 0]))
            for block in model.x_patch_mixer:img=block(img,vec=vec,pe=xp)
            pe=torch.cat([gp,xp],2)
            for block in model.double_blocks:img,txt=block(img=img,txt=txt,vec=vec,pe=pe)
            z=torch.cat([txt,img],1)
            for block in model.single_blocks:z=block(z,vec=vec,pe=pe)
            s=model.final_layer(z[:,txt.shape[1]:],vec);out=torch.zeros((1,3456,s.shape[-1]),dtype=s.dtype);out[:,ix]=s
            return unpack_images(rearrange(out,'b (h w) c -> b c h w',h=72,w=48),12).float()
        x=noise.clone();tt=[(math.exp(-1.5)*i/steps)/(1-i/steps+math.exp(-1.5)*i/steps) for i in range(steps+1)]
        warm=len(sys.argv)>4
        if warm:
            seed=arr('seed',3)
            start=float(sys.argv[4])
            x=noise*(1-start)+start*(seed*mask+orig*(1-mask))
            tt=np.linspace(start,1,steps+1).tolist()
        for i,(a,b) in enumerate(zip(tt,tt[1:])):
            t0=time.monotonic();v=flow(x,a,True)
            if not warm and i<steps//2:
                u=flow(x,a,False);v=u+1.5*(v-u)
            x=(x+(b-a)*v)*mask+((1-b)*noise+b*orig)*(1-mask)
            print('STEP',i+1,round(time.monotonic()-t0,2),flush=True)
        x=x.clamp(-1,1)*mask+orig*(1-mask);image(x,'warm-native.png' if warm else 'native.png');x.numpy().astype('>f4').tofile(d/('warm-output.bin' if warm else 'output.bin'))
run()
