"""Recover original FASHN BF16 weights into half-storage ONNX blocks.
No personal inputs, external services, or redistribution of weights.
Runtime arithmetic remains float32; only storage is half precision.
"""
import argparse,hashlib,json,sys,os
from pathlib import Path
import numpy as np
import onnx
from onnx import helper,numpy_helper,TensorProto
from safetensors import safe_open
def deny(event,args):
    if event.startswith("socket."):raise PermissionError("offline model preparation")
sys.addaudithook(deny)
CHECKPOINT="d6cd38286885bc29fa487ea9383f80ffeb95862e7747c630d42c5d3c05bdd35a"
NAMES=[(f"patch{i}",f"x_patch_mixer.{i}") for i in range(4)]+[(f"double{i}",f"double_blocks.{i}") for i in range(8)]+[(f"single{i}",f"single_blocks.{i}") for i in range(16)]+[("final","final_layer")]
def digest(path):
    with path.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
def convert(src,dest,templates,checkpoint):
    report={}
    with safe_open(checkpoint,framework="pt",device="cpu") as f:
        for name,prefix in NAMES:
            graph=onnx.load(src/(name+"-q8.onnx"))
            weights={k:f.get_tensor(k).float().numpy() for k in f.keys() if k.startswith(prefix+".") and k.endswith(".weight") and len(f.get_slice(k).get_shape())==2}
            initial={i.name:i for i in graph.graph.initializer}
            mapping=[];max_error=0.;used=set()
            for node in graph.graph.node:
                if node.op_type!="DequantizeLinear":continue
                q=numpy_helper.to_array(initial[node.input[0]]);scale=numpy_helper.to_array(initial[node.input[1]])
                axis=next(at.i for at in node.attribute if at.name=="axis")
                candidates=[]
                for key,w in weights.items():
                    if key in used:continue
                    for trans in (False,True):
                        m=w.T if trans else w
                        if m.shape!=q.shape:continue
                        sc=np.maximum(np.max(np.abs(m),axis=1-axis)/127,1e-12).astype(np.float32)
                        if not np.array_equal(scale,sc):continue
                        encoded=np.rint(m/(sc[:,None] if axis==0 else sc[None,:])).clip(-127,127).astype(np.int8)
                        if np.array_equal(q,encoded):candidates.append((key,trans,m))
                if len(candidates)!=1:raise RuntimeError(f"{name}/{node.name}: {len(candidates)} checked checkpoint matches")
                key,trans,m=candidates[0];used.add(key)
                half=np.ascontiguousarray(m.astype("<f2"))
                if not np.isfinite(half).all():raise ValueError("half overflow")
                error=float(np.max(np.abs(half.astype(np.float32)-m)));max_error=max(max_error,error)
                if error>1e-6:raise ValueError("half conversion exceeds absolute error bound")
                for k in list(node.input):graph.graph.initializer.remove(initial[k])
                output=node.output[0];hname=output+"__half"
                graph.graph.initializer.append(numpy_helper.from_array(half,hname))
                node.op_type="Cast";del node.input[:];node.input.append(hname);del node.attribute[:];node.attribute.extend([helper.make_attribute("to",TensorProto.FLOAT)])
                mapping.append({"initializer":hname,"source":key,"transpose":trans,"dims":list(half.shape),"bytes":half.nbytes})
            if len(used)!=len(weights):raise RuntimeError(f"unmatched source matrix in {name}")
            fp=dest/(name+".onnx");onnx.checker.check_model(graph);onnx.save(graph,fp)
            # Tiny graph template with external tensor offsets to be populated
            # from the original verified local safetensors file during install.
            offset=0;by_name={i.name:i for i in graph.graph.initializer}
            for item in mapping:
                t=by_name[item["initializer"]];item["offset"]=offset;offset+=item["bytes"]
                t.ClearField("raw_data");t.data_location=TensorProto.EXTERNAL
                for field,value in (("location",name+".bin"),("offset",str(item["offset"])),("length",str(item["bytes"]))):
                    entry=t.external_data.add();entry.key=field;entry.value=value
            template=templates/(name+".onnx");onnx.save_model(graph,str(template))
            report[name]={"weights":mapping,"template_sha256":digest(template),"desktop_graph_sha256":digest(fp),"file_bytes":fp.stat().st_size,"external_bytes":offset,"maximum_weight_abs_error":max_error}
            print(name,len(mapping),fp.stat().st_size,template.stat().st_size,max_error,flush=True)
            del graph,weights,initial,by_name
    return report
def main():
    p=argparse.ArgumentParser();p.add_argument("--staged",type=Path,required=True);p.add_argument("--checkpoint",type=Path,required=True);p.add_argument("--out",type=Path,required=True);p.add_argument("--templates",type=Path,required=True);a=p.parse_args()
    if digest(a.checkpoint)!=CHECKPOINT:raise ValueError("wrong checkpoint")
    a.out.mkdir(parents=True,exist_ok=True);a.templates.mkdir(parents=True,exist_ok=True)
    if any(a.out.iterdir()) or any(a.templates.iterdir()):raise ValueError("use empty output dirs")
    r=convert(a.staged,a.out,a.templates,a.checkpoint)
    doc={"format":"closette-fashn-f16-storage-v1","checkpoint_sha256":CHECKPOINT,"checkpoint_size":a.checkpoint.stat().st_size,"blocks":r,"status":"block_graph_conversion_only"}
    (a.templates/"manifest.json").write_text(json.dumps(doc,indent=2))
    print("All block graphs recovered from original weights. Total",sum(x["file_bytes"] for x in r.values()),flush=True)
if __name__=="__main__":main()
