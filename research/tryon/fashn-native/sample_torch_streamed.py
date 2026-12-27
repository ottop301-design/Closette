"""Full, memory-bounded PyTorch FASHN inference on synthetic fixtures only.

Uses original BF16 model weights and only one live transformer block.
Never performs network calls or operates on personal photos.
"""
import argparse, gc, hashlib, json, os, resource, sys, time, types
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1")
def deny(event, args):
    if event.startswith("socket."): raise PermissionError("offline model experiment")
sys.addaudithook(deny)
def isolated():
    try:
        interfaces={l.split(':',1)[0].strip() for l in Path('/proc/net/dev').read_text().splitlines()[2:] if ':' in l}
        return interfaces=={'lo'} and not any(l.strip() for l in Path('/proc/net/route').read_text().splitlines()[1:]) and all(l.split()[-1]=='lo' for l in Path('/proc/net/ipv6_route').read_text().splitlines() if l.strip()) and (not Path('/sys/class/net').is_dir() or {p.name for p in Path('/sys/class/net').iterdir()}=={'lo'})
    except (OSError,ValueError,IndexError):return False
if not isolated():raise SystemExit("Require loopback-only kernel isolation, without external routes")
import torch, numpy as np
assert "onnxruntime" not in sys.modules
from safetensors import safe_open
from PIL import Image
import torch.nn.functional as F

def main():
    a=argparse.ArgumentParser()
    for x in ('upstream','weights','fixture','garment','out'):a.add_argument('--'+x,type=Path,required=True)
    a.add_argument('--steps',type=int,default=10);a.add_argument('--cfg-steps',type=int,default=5)
    a.add_argument('--threads',type=int,default=8)
    a.add_argument('--stop-after',type=int)
    a.add_argument('--category',type=int,choices=[1,2,3],default=1)
    args=a.parse_args()
    if args.steps<1 or not 0<=args.cfg_steps<=args.steps:raise ValueError("invalid sampler")
    if args.out.exists() and any(args.out.iterdir()):raise ValueError("output must be empty")
    args.out.mkdir(parents=True,exist_ok=True)
    with args.weights.open("rb") as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!='d6cd38286885bc29fa487ea9383f80ffeb95862e7747c630d42c5d3c05bdd35a':raise ValueError("wrong checkpoint")
    torch.set_num_threads(args.threads);torch.set_num_interop_threads(1);torch.manual_seed(42)
    pkg=types.ModuleType('fashn_vton');pkg.__path__=[str(args.upstream.resolve()/'src/fashn_vton')];sys.modules['fashn_vton']=pkg
    from fashn_vton.tryon_mmdit import TryOnModel,prepare,unpack_images
    from fashn_vton.preprocessing import ResizePad
    from fashn_vton.utils import get_rf_schedule
    with torch.device('meta'):model=TryOnModel()
    dtype=torch.bfloat16
    def load(module,prefix):
        with safe_open(args.weights,framework='pt',device='cpu') as f:
            module.load_state_dict({k[len(prefix)+1:]:f.get_tensor(k).to(dtype) for k in f.keys() if k.startswith(prefix+'.')},strict=True,assign=True)
        return module.eval()
    for name in ('x_embedder','garment_embedder','t_embedder','y_embedder'):load(getattr(model,name),name)
    def image(name):
        a=np.array(Image.open(args.fixture/(name+'.png')))
        if a.ndim==2:a=a[:,:,None]
        return (torch.from_numpy(a).permute(2,0,1)[None].float()/127.5-1).to(dtype)
    B,C,P,G=map(image,('input','condition','pose','garment'))
    mask=np.array(Image.open(args.fixture/'edit-mask.png').convert('L'))
    M=torch.from_numpy(mask.copy())[None,None].float()/255
    alpha=np.array(Image.open(args.garment).convert("RGBA").getchannel("A"))
    am=ResizePad((576,864),backend="opencv")(alpha)
    def pool(mask,threshold):return F.max_pool2d(mask.float(),12,12)[0,0]>threshold
    def dilate(z):return F.max_pool2d(z[None,None].float(),3,1,1)[0,0]>0
    patch=pool(M,.05);sparse=torch.zeros_like(patch);sparse[::4,::4]=True
    ix=(dilate(patch)|sparse).flatten().nonzero()[:,0]
    patch=pool(torch.from_numpy(am.copy())[None,None].float()/255,.1)
    boundary=dilate(patch)&dilate(~patch)
    sparse=torch.zeros_like(patch);sparse[::2,::2]=True
    outside=torch.zeros_like(patch);outside[::6,::6]=True
    rows=torch.where(patch.any(dim=1))[0];dense=patch.clone()
    dense[int(rows[0])+int((int(rows[-1])-int(rows[0]))*.55)+1:]=False
    ig=(boundary|(patch&sparse)|outside|dense).flatten().nonzero()[:,0]
    stages=[(f'patch{i}',model.x_patch_mixer[i],f'x_patch_mixer.{i}') for i in range(4)]+[(f'double{i}',model.double_blocks[i],f'double_blocks.{i}') for i in range(8)]+[(f'single{i}',model.single_blocks[i],f'single_blocks.{i}') for i in range(16)]+[('final',model.final_layer,'final_layer')]
    def rss():return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024,1)
    @torch.inference_mode()
    def sample():
        # Prior reference used BF16 random generator, retain exact seed/noise.
        noise=torch.randn_like(B)
        X=noise.clone()
        gt=[];gps=[]
        for cond in (True,False):
            z,ids=prepare(model.garment_embedder(torch.cat((G if cond else torch.zeros_like(G), -torch.ones_like(P) if cond else torch.zeros_like(P)),1)))
            gt.append(z[:,ig]);gps.append(model.pe_embedder(ids[:,ig]))
        times=get_rf_schedule(args.steps);records=[]
        print(f"Native pixels 864x576; person={len(ix)} garment={len(ig)} ; starting RSS {rss()} MiB",flush=True)
        for i,(t0,t1) in enumerate(zip(times,times[1:])):
            tick=time.monotonic();n=2 if i<args.cfg_steps else 1;states=[]
            for j in range(n):
                im,ids=prepare(model.x_embedder(torch.cat((X,C if j==0 else torch.zeros_like(C),P if j==0 else torch.zeros_like(P)),1)))
                xp=model.pe_embedder(ids[:,ix])
                vec=model.t_embedder(torch.tensor([t0],dtype=dtype))+model.y_embedder(torch.tensor([args.category if j==0 else 0]))
                states.append({'x':im[:,ix],'g':gt[j],'vec':vec,'xp':xp,'pe':torch.cat((gps[j],xp),dim=2)})
            for name,block,prefix in stages:
                t=time.monotonic()
                # Both guidance paths share one block, run serially.
                load(block,prefix)
                try:
                    for s in states:
                        if name.startswith('patch'):
                            s['x']=block(s['x'],vec=s['vec'],pe=s['xp'])
                        elif name.startswith('double'):
                            s['x'],s['g']=block(img=s['x'],txt=s['g'],vec=s['vec'],pe=s['pe'])
                        elif name.startswith('single'):
                            if name=='single0':s['x']=torch.cat((s['g'],s['x']),dim=1)
                            s['x']=block(s['x'],vec=s['vec'],pe=s['pe'])
                        else:s['x']=block(s['x'][:,len(ig):],s['vec'])
                        if not torch.isfinite(s['x']).all():raise ValueError(f'nonfinite {name}')
                finally:
                    block.to('meta')
                if i==0:print(f'  {name}: {time.monotonic()-t:.2f}s peak {rss()} MiB',flush=True)
            out=[]
            for s in states:
                z=torch.zeros((1,3456,432),dtype=dtype);z[:,ix]=s['x']
                out.append(unpack_images(z.transpose(1,2).reshape(1,432,72,48),12))
            v=out[0] if n==1 else out[1]+1.5*(out[0]-out[1])
            X=X+(t1-t0)*v
            X=(X.float()*M+((1-t1)*noise.float()+t1*B.float())*(1-M)).to(dtype)
            pred=X.float()+(1-t1)*v.float()
            u=((pred[0].clamp(-1,1).permute(1,2,0).numpy()+1)*127.5).round().astype(np.uint8)
            b=np.array(Image.open(args.fixture/'input.png').convert('RGB'))
            alpha=mask[:,:,None]/255.
            result=np.round(u*alpha+b*(1-alpha)).astype(np.uint8)
            assert np.array_equal(result[mask==0],b[mask==0])
            Image.fromarray(result).save(args.out/f'preview-{i+1:02}.png')
            records.append({'step':i+1,'seconds':round(time.monotonic()-tick,2),'peak_rss_mib':rss(),'guidance_paths':n})
            report={'status':'complete' if i+1==args.steps else 'partial','person_tokens':len(ix),'garment_tokens':len(ig),'resolution':[864,576],'steps':args.steps,'step_results':records,'outside_mask_pixels_identical':True,'seconds':sum(x['seconds'] for x in records),'peak_rss_mib':rss(),'device':'isolated Linux CPU, PyTorch BF16, not Android'}
            (args.out/'metrics.json').write_text(json.dumps(report,indent=2))
            print('STEP',json.dumps(records[-1]),flush=True)
            if args.stop_after and i+1>=args.stop_after:break
        if len(records)==args.steps:Image.fromarray(result).save(args.out/'native.png')
    sample()
if __name__=='__main__':main()
