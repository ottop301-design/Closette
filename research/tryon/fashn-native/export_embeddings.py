"""Export missing FASHN input, garment and timestep/category embeddings.

No inference runtime is imported; this uses local pinned weights exclusively.
Only tiny graph templates and mappings are intended for the mobile port.
"""
import argparse,hashlib,json,sys,types
from pathlib import Path
import numpy as np
import torch,onnx
from torch import nn
from onnx import helper,numpy_helper,TensorProto
from safetensors import safe_open
def deny(event,args):
    if event.startswith("socket."):raise PermissionError("offline export")
sys.addaudithook(deny)
assert 'onnxruntime' not in sys.modules
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def main():
    p=argparse.ArgumentParser()
    for flag in ('upstream','weights','templates','work'):p.add_argument('--'+flag,type=Path,required=True)
    a=p.parse_args()
    if digest(a.weights)!='d6cd38286885bc29fa487ea9383f80ffeb95862e7747c630d42c5d3c05bdd35a':raise ValueError("wrong checkpoint")
    a.work.mkdir(parents=True,exist_ok=True)
    if any(a.work.iterdir()):raise ValueError("empty work directory required")
    pkg=types.ModuleType('fashn_vton');pkg.__path__=[str(a.upstream.resolve()/'src/fashn_vton')];sys.modules['fashn_vton']=pkg
    from fashn_vton.tryon_mmdit import TryOnModel
    torch.set_num_threads(4)
    with torch.device('meta'):model=TryOnModel()
    def load(module,prefix):
        with safe_open(a.weights,framework='pt',device='cpu') as f:
            module.load_state_dict({k[len(prefix)+1:]:f.get_tensor(k).float() for k in f.keys() if k.startswith(prefix+'.')},strict=True,assign=True)
        return module.eval()
    class Patch(nn.Module):
        def __init__(self,m):super().__init__();self.m=m
        def forward(self,x):return self.m(x).flatten(2).transpose(1,2)
    class Time(nn.Module):
        def __init__(self,t,y):super().__init__();self.t=t;self.y=y
        def forward(self,t,category):return self.t(t)+self.y(category)
    doc=json.loads((a.templates/'manifest.json').read_text())
    embeds={}
    for name,prefix,mod,args,names in [
      ('embed_person',['x_embedder'],Patch(load(model.x_embedder,'x_embedder')),(torch.randn(1,7,864,576),),['input']),
      ('embed_garment',['garment_embedder'],Patch(load(model.garment_embedder,'garment_embedder')),(torch.randn(1,4,864,576),),['input']),
      ('embed_time',['t_embedder','y_embedder'],Time(load(model.t_embedder,'t_embedder'),load(model.y_embedder,'y_embedder')),(torch.tensor([.25]),torch.tensor([1],dtype=torch.int64)),['t','category'])]:
        with torch.no_grad():torch.onnx.export(mod,args,str(a.work/(name+'.onnx')),opset_version=17,input_names=names,output_names=['result'],dynamo=False)
        graph=onnx.load(a.work/(name+'.onnx'))
        # Original weights are recovered by bit-exact equality, including
        # transposed Gemm matrices and Conv patch weights. No approximate mapping.
        with safe_open(a.weights,framework='pt',device='cpu') as f:
            source={k:f.get_tensor(k).float().numpy() for k in f.keys() if any(k.startswith(s+'.') for s in prefix)}
        mapping=[];nodes=[];offset=0
        for w in list(graph.graph.initializer):
            if len(w.dims)<2:continue
            val=numpy_helper.to_array(w);candidates=[]
            for key,orig in source.items():
                for transpose in ([False,True] if orig.ndim==2 else [False]):
                    t=orig.T if transpose else orig
                    if t.shape==val.shape and np.array_equal(t,val):candidates.append((key,transpose,t))
            if len(candidates)!=1:raise ValueError(f"{name}/{w.name} has {len(candidates)} exact matches")
            key,trans,original=candidates[0];half=np.ascontiguousarray(original.astype('<f2'))
            err=float(np.abs(half.astype('float32')-val).max())
            if err>1e-6:raise ValueError("half error")
            hname=w.name+'__half';raw=numpy_helper.from_array(half,hname)
            graph.graph.initializer.remove(w);graph.graph.initializer.append(raw)
            nodes.append(helper.make_node('Cast',[hname],[w.name],to=TensorProto.FLOAT,name=hname+'_cast'))
            mapping.append(dict(initializer=hname,source=key,transpose=trans,dims=list(half.shape),bytes=half.nbytes,offset=offset));offset+=half.nbytes
        orig=list(graph.graph.node);del graph.graph.node[:];graph.graph.node.extend(nodes+orig)
        onnx.checker.check_model(graph)
        # Compare actual embedding outputs with pure NumPy ONNX evaluator,
        # at production dimensions for time, and smaller images for Conv
        # if requested via static shape change. Here use real production size.
        from onnx.reference import ReferenceEvaluator
        with torch.no_grad():expected=mod(*args).numpy()
        evaluated=ReferenceEvaluator(graph).run(None,{key:t.numpy() for key,t in zip(names,args)})[0]
        error=float(np.sqrt(((evaluated-expected)**2).mean())/max(1e-9,np.sqrt((expected**2).mean())))
        if error>1e-4 or evaluated.shape!=expected.shape:raise ValueError(f'{name} relative error {error}')
        by_name={t.name:t for t in graph.graph.initializer}
        for item in mapping:
            tensor=by_name[item['initializer']];tensor.ClearField('raw_data');tensor.data_location=TensorProto.EXTERNAL
            for key,value in [('location',name+'.bin'),('offset',str(item['offset'])),('length',str(item['bytes']))]:
                e=tensor.external_data.add();e.key=key;e.value=value
        dst=a.templates/(name+'.onnx');onnx.save_model(graph,dst)
        embeds[name]=dict(weights=mapping,template_sha256=digest(dst),external_bytes=offset,reference_relative_rmse=error,output_shape=list(expected.shape))
        print(name,embeds[name]['output_shape'],error,flush=True)
    doc['embeddings']=embeds
    (a.templates/'manifest.json').write_text(json.dumps(doc,indent=2))
if __name__=='__main__':main()
