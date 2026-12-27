"""Experimental desktop ONNX graph conversion for the genuine FASHN model.

Only run with a synthetic fixture in a network-isolated Linux environment.
These are transformer block graphs, not an Android inference pack. A complete
block export still lacks embedding/pose, sampling, visual and phone checks.
"""
import os,sys,types,pathlib,time,hashlib,json,gc,argparse
os.environ['HF_HUB_OFFLINE']='1'
os.environ['TRANSFORMERS_OFFLINE']='1'
def audit(e,a):
 if e.startswith('socket.'): raise PermissionError('Network disabled for model processing')
sys.addaudithook(audit)
# Python socket audit hooks do not cover native runtime network calls. Fail
# closed before importing ORT or Torch if any non-loopback interface exists.
# Use an independently network-isolated environment; never relax this check
# to run against personal photos or to work around an execution review.
# /sys is not always mounted in a restricted container. Verify the same
# loopback-only condition from kernel procfs, and require no IPv4 routes
# or non-loopback IPv6 routes; missing/unreadable evidence fails closed.
def kernel_isolated():
 try:
  interfaces={line.split(':',1)[0].strip() for line in pathlib.Path('/proc/net/dev').read_text().splitlines()[2:] if ':' in line}
  routes4=pathlib.Path('/proc/net/route').read_text().splitlines()[1:]
  routes6=pathlib.Path('/proc/net/ipv6_route').read_text().splitlines()
  sysnet=pathlib.Path('/sys/class/net')
  return interfaces=={'lo'} and not any(l.strip() for l in routes4) and all(l.split()[-1]=='lo' for l in routes6 if l.strip()) and (not sysnet.is_dir() or {p.name for p in sysnet.iterdir()}=={'lo'})
 except (OSError,ValueError,IndexError):return False
if not kernel_isolated():
 raise SystemExit('Offline network namespace required (loopback only, no external routes); no model conversion started.')
print('Verified kernel network isolation (loopback only, no external routes)',flush=True)
import torch, numpy as np, onnx, onnxruntime as ort
ort.disable_telemetry_events()
from onnx import numpy_helper, helper
from safetensors import safe_open
from PIL import Image
ap=argparse.ArgumentParser(description="Offline FASHN transformer block conversion and parity experiment; not an Android release")
ap.add_argument("--upstream",type=pathlib.Path,required=True)
ap.add_argument("--weights",type=pathlib.Path,required=True)
ap.add_argument("--fixture",type=pathlib.Path,required=True,help="Existing prepared synthetic 864x576 fixture, never personal photos")
ap.add_argument("--out",type=pathlib.Path,required=True)
ap.add_argument("--full",action="store_true",help="Export every transformer block and final head, not just 3 representative blocks")
args=ap.parse_args()
fixture=args.fixture.resolve()
root=args.upstream.resolve()
pkg=types.ModuleType('fashn_vton');pkg.__path__=[str(root/'src/fashn_vton')];sys.modules['fashn_vton']=pkg
from fashn_vton.tryon_mmdit import TryOnModel,prepare
torch.set_num_threads(6); torch.set_num_interop_threads(1);torch.manual_seed(42)
out=args.out.resolve();out.mkdir(parents=True,exist_ok=True)
if any(out.iterdir()):raise ValueError("Output directory must be empty")
weights=args.weights.resolve()
with weights.open('rb') as f: digest=hashlib.file_digest(f,'sha256').hexdigest()
if digest!='d6cd38286885bc29fa487ea9383f80ffeb95862e7747c630d42c5d3c05bdd35a':raise ValueError("Checkpoint SHA-256 mismatch")
with torch.device('meta'): model=TryOnModel()
def load(module,prefix):
 with safe_open(weights,framework='pt',device='cpu') as f:
  module.load_state_dict({k[len(prefix)+1:]:f.get_tensor(k).float() for k in f.keys() if k.startswith(prefix+'.')},strict=True,assign=True)
 return module.eval()
def image(name):
 a=np.array(Image.open(fixture/name))
 if a.ndim==2:a=a[:,:,None]
 return torch.tensor(a).permute(2,0,1)[None].float()/127.5-1
# actual reference condition and noise on synthetic full-resolution fixture
c,p,g=image('condition.png'),image('pose.png'),image('garment.png')
m=np.array(Image.open(fixture/'edit-mask.png'))>20
ix=torch.from_numpy(m.reshape(72,12,48,12).any((1,3)).flatten()).nonzero()[:,0]
# smaller representative slice for initial compatibility check; no full-image quality claim
ix=ix[::max(1,len(ix)//220)][:256]
ig=torch.arange(0,3456,13)[:256]
with torch.inference_mode():
 x,ids=prepare(load(model.x_embedder,'x_embedder')(torch.cat((torch.randn_like(c),c,p),1)))
 x=x[:,ix]; xp=model.pe_embedder(ids[:,ix])
 g,ids=prepare(load(model.garment_embedder,'garment_embedder')(torch.cat((g,torch.zeros_like(p)),1)))
 g=g[:,ig];gp=model.pe_embedder(ids[:,ig])
 v=load(model.t_embedder,'t_embedder')(torch.tensor([0.25]))+load(model.y_embedder,'y_embedder')(torch.tensor([1]))
 pe=torch.cat((gp,xp),dim=2)
print('real synthetic input tokens',x.shape,g.shape,flush=True)
def check(name,mod,args,names,outputs,axes,chain_args=None):
 start=time.monotonic(); fp=out/(name+'-float.onnx'); q=out/(name+'-q8.onnx')
 with torch.no_grad():
  expected=mod(*args); expected=(expected,) if torch.is_tensor(expected) else expected
  torch.onnx.export(mod,args,str(fp),input_names=names,output_names=outputs,dynamic_axes=axes,opset_version=17,dynamo=False,do_constant_folding=True)
 onnx.checker.check_model(str(fp))
 opt=ort.SessionOptions();opt.intra_op_num_threads=6;opt.inter_op_num_threads=1
 opt.graph_optimization_level=ort.GraphOptimizationLevel.ORT_ENABLE_ALL
 inp={k:t.detach().numpy() for k,t in zip(names,args)}
 def metrics(path):
  s=ort.InferenceSession(str(path),sess_options=opt,providers=['CPUExecutionProvider'])
  tick=time.monotonic();r=s.run(None,inp);seconds=time.monotonic()-tick
  mr=[]
  for a,b in zip(expected,r):
   a=a.detach().numpy(); assert np.isfinite(b).all() and a.shape==b.shape
   mr.append({'relative_rmse':float(np.sqrt(np.mean((a-b)**2))/max(1e-10,np.sqrt(np.mean(a**2)))),'cosine':float(np.vdot(a,b)/(np.linalg.norm(a)*np.linalg.norm(b)))})
  return mr,seconds,r
 bm,ts,_=metrics(fp)
 # Weight-only symmetric per-output-channel INT8. Standard ONNX operators,
 # with float activations kept intact for numerical fidelity.
 model=onnx.load(str(fp)); targets={}
 by_name={i.name:i for i in model.graph.initializer}
 for node in model.graph.node:
  if node.op_type in ('MatMul','Gemm') and len(node.input)>1:
   w=by_name.get(node.input[1])
   if w is not None and len(w.dims)==2:
    axis=1 if node.op_type=='MatMul' else (0 if any(a.name=='transB' and a.i==1 for a in node.attribute) else 1)
    if w.name in targets: assert targets[w.name]==axis
    targets[w.name]=axis
 nodes=[]
 for weight_name,axis in targets.items():
  w=by_name[weight_name];a=numpy_helper.to_array(w)
  scale=np.maximum(np.max(np.abs(a),axis=1-axis)/127,1e-12).astype(np.float32)
  quant=np.round(a/(scale[:,None] if axis==0 else scale[None,:])).clip(-127,127).astype(np.int8)
  model.graph.initializer.remove(w)
  model.graph.initializer.extend([numpy_helper.from_array(quant,weight_name+'__int8'),numpy_helper.from_array(scale,weight_name+'__scale'),numpy_helper.from_array(np.zeros_like(scale,dtype=np.int8),weight_name+'__zero')])
  nodes.append(helper.make_node('DequantizeLinear',[weight_name+'__int8',weight_name+'__scale',weight_name+'__zero'],[weight_name],axis=axis,name=weight_name+'__dequant'))
 orig=list(model.graph.node);del model.graph.node[:];model.graph.node.extend(nodes+orig)
 onnx.save(model,str(q));del model
 
 onnx.checker.check_model(str(q));qm,qs,result_arrays=metrics(q)
 result={'float':bm,'int8':qm,'seconds_float':ts,'seconds_int8':qs,'float_bytes':fp.stat().st_size,'int8_bytes':q.stat().st_size,'int8_sha256':hashlib.sha256(q.read_bytes()).hexdigest(),'elapsed':time.monotonic()-start}
 print(name,json.dumps(result),flush=True)
 assert max(a['relative_rmse'] for a in bm)<1e-4
 assert max(a['relative_rmse'] for a in qm)<.035
 fp.unlink()
 # A second run with the previous quantized layer's outputs directly measures error accumulation.
 if chain_args is not None:
  s=ort.InferenceSession(str(q),sess_options=opt,providers=['CPUExecutionProvider'])
  tick=time.monotonic()
  result_arrays=s.run(None,{k:t.detach().numpy() for k,t in zip(names,chain_args)})
  result['chain_seconds']=time.monotonic()-tick
  del s
  if len(result_arrays)!=len(expected) or any(a.detach().numpy().shape!=b.shape or not np.isfinite(b).all() for a,b in zip(expected,result_arrays)):
   raise ValueError('Non-finite or shape-mismatched chained output')
  result['chain_rmse']=[float(np.sqrt(np.mean((a.detach().numpy()-b)**2))/max(1e-10,np.sqrt(np.mean(a.detach().numpy()**2)))) for a,b in zip(expected,result_arrays)]
 return result,expected,tuple(torch.from_numpy(a) for a in result_arrays)
r={}
patch_axes={'x':{1:'tokens'},'pe':{2:'tokens'},'result':{1:'tokens'}}
double_axes={'img':{1:'person_tokens'},'txt':{1:'garment_tokens'},'pe':{2:'total_tokens'},'image':{1:'person_tokens'},'garment':{1:'garment_tokens'}}
cx,cg=x.clone(),g.clone()
for i in range(4):
 mod=load(model.x_patch_mixer[i],f'x_patch_mixer.{i}')
 if args.full or i==0:
  r[f'patch{i}'],(x,),(cx,)=check(f'patch{i}',mod,(x,v,xp),['x','vec','pe'],['result'],patch_axes,(cx,v,xp))
 else:
  with torch.no_grad(): x=mod(x,v,xp);cx=x.clone()
 # Discard loaded weights after use, so peak conversion RAM does not grow with layer count.
 model.x_patch_mixer[i].to('meta');del mod;gc.collect()
for i in range(8):
 mod=load(model.double_blocks[i],f'double_blocks.{i}')
 if args.full or i==0:
  r[f'double{i}'],(x,g),(cx,cg)=check(f'double{i}',mod,(x,g,v,pe),['img','txt','vec','pe'],['image','garment'],double_axes,(cx,cg,v,pe))
 else:
  with torch.no_grad():x,g=mod(x,g,v,pe);cx,cg=x.clone(),g.clone()
 model.double_blocks[i].to('meta');del mod;gc.collect()
x=torch.cat((g,x),1);cx=torch.cat((cg,cx),1)
for i in range(16 if args.full else 1):
 mod=load(model.single_blocks[i],f'single_blocks.{i}')
 r[f'single{i}'],(x,),(cx,)=check(f'single{i}',mod,(x,v,pe),['x','vec','pe'],['result'],patch_axes,(cx,v,pe))
 model.single_blocks[i].to('meta');del mod;gc.collect()
if args.full:
 mod=load(model.final_layer,'final_layer')
 r['final'],(x,),(cx,)=check('final',mod,(x[:,g.shape[1]:],v),['x','vec'],['result'],{'x':{1:'tokens'},'result':{1:'tokens'}},(cx[:,g.shape[1]:],v))
report={'status':'all_transformer_blocks_exported_small_token_probe_only' if args.full else 'partial_graph_probe_only','person_tokens':len(ix),'garment_tokens':len(ig),'checkpoint_sha256':digest,'blocks':r,'int8_bytes':sum(b['int8_bytes'] for b in r.values()),'native_phone_verified':False,'end_to_end_sampling_verified':False}
(out/'results.json').write_text(json.dumps(report,indent=2))
print('BLOCK RESEARCH REPORT',report['status'],report['int8_bytes'],flush=True)
