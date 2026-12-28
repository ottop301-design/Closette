"""Numerically check the full converted portable model chain using pure NumPy.
This does not import ORT or any remote inference service. Synthetic token subset
only; Android execution, real images and speed remain separate gates.
"""
import argparse,json,os,sys,types,time,resource
from pathlib import Path
os.environ.update(OPENBLAS_NUM_THREADS="4",OMP_NUM_THREADS="4",MKL_NUM_THREADS="4",HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1")
def deny(e,a):
    if e.startswith('socket.'):raise PermissionError("offline portability reference")
sys.addaudithook(deny)
import torch,numpy as np,onnx
from onnx.reference import ReferenceEvaluator
from safetensors import safe_open
assert 'onnxruntime' not in sys.modules
def main():
    p=argparse.ArgumentParser()
    for flag in ('upstream','weights','pack','out'):p.add_argument('--'+flag,type=Path,required=True)
    a=p.parse_args()
    pkg=types.ModuleType('fashn_vton');pkg.__path__=[str(a.upstream.resolve()/'src/fashn_vton')];sys.modules['fashn_vton']=pkg
    from fashn_vton.tryon_mmdit import TryOnModel
    torch.set_num_threads(4)
    torch.manual_seed(42)
    with torch.device('meta'):m=TryOnModel()
    def load(mod,prefix):
        with safe_open(a.weights,framework='pt',device='cpu') as f:
            mod.load_state_dict({k[len(prefix)+1:]:f.get_tensor(k).float() for k in f.keys() if k.startswith(prefix+'.')},strict=True,assign=True)
        return mod.eval()
    def pe(n):
        pos=torch.zeros(1,n,3);pos[0,:,1]=torch.arange(n)//12;pos[0,:,2]=torch.arange(n)%12
        return m.pe_embedder(pos)
    def arr(t):return t.detach().numpy()
    x=torch.randn(1,17,1280);g=torch.randn(1,21,1280);xp=pe(17);pp=torch.cat([pe(21),xp],2);vec=torch.randn(1,1280)
    cx,cg=arr(x).copy(),arr(g).copy()
    reports=[]
    stages=[(f'patch{i}',m.x_patch_mixer[i],f'x_patch_mixer.{i}') for i in range(4)]+[(f'double{i}',m.double_blocks[i],f'double_blocks.{i}') for i in range(8)]+[(f'single{i}',m.single_blocks[i],f'single_blocks.{i}') for i in range(16)]+[('final',m.final_layer,'final_layer')]
    def rel(a,b):
        if a.shape!=b.shape or not np.isfinite(b).all():raise ValueError("nonfinite or shape mismatched outputs")
        return float(np.sqrt(np.mean((a-b)**2))/max(1e-10,np.sqrt(np.mean(a*a))))
    begin=time.monotonic()
    with torch.inference_mode():
        for name,block,prefix in stages:
            tick=time.monotonic();load(block,prefix)
            if name.startswith('patch'):
                x=block(x,vec=vec,pe=xp);inp={'x':cx,'vec':arr(vec),'pe':arr(xp)};expected=[arr(x)]
            elif name.startswith('double'):
                x,g=block(img=x,txt=g,vec=vec,pe=pp);inp={'img':cx,'txt':cg,'vec':arr(vec),'pe':arr(pp)};expected=[arr(x),arr(g)]
            elif name.startswith('single'):
                if name=='single0':x=torch.cat((g,x),1);cx=np.concatenate((cg,cx),1)
                x=block(x,vec=vec,pe=pp);inp={'x':cx,'vec':arr(vec),'pe':arr(pp)};expected=[arr(x)]
            else:
                x=block(x[:,21:],vec);inp={'x':cx[:,21:].copy(),'vec':arr(vec)};expected=[arr(x)]
            block.to('meta')
            graph=onnx.load(a.pack/(name+'.onnx'))
            ev=ReferenceEvaluator(graph)
            outputs=ev.run(None,inp)
            errors=[rel(aa,bb) for aa,bb in zip(expected,outputs)]
            if max(errors)>.002:raise ValueError(f'{name} cumulative mismatch {errors}')
            cx=outputs[0]
            if len(outputs)==2:cg=outputs[1]
            del ev,graph,outputs
            reports.append(dict(stage=name,relative_rmse=errors,seconds=round(time.monotonic()-tick,2),peak_rss_mib=round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024,1)))
            print(reports[-1],flush=True)
            a.out.write_text(json.dumps({'status':'complete' if name=='final' else 'partial','person_tokens':17,'garment_tokens':21,'stages':reports,'seconds':round(time.monotonic()-begin,2),'runtime':'pure NumPy ONNX reference'},indent=2))
    assert 'onnxruntime' not in sys.modules
if __name__=='__main__':main()
