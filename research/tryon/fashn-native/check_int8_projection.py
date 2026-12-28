"""Offline quantization feasibility: real public FASHN weights, synthetic inputs.
No ONNX Runtime, no personal photos, no visual quality or Android speed claim.
"""
import argparse,json,struct
from pathlib import Path
import numpy as np

def load_matrix(file,index,start,entry):
    src=index[entry["source"]];a,b=src["data_offsets"];assert src["dtype"]=="BF16"
    file.seek(start+a);raw=np.frombuffer(file.read(b-a),dtype="<u2").reshape(src["shape"])
    # Match the current on-device BF16->FP16 weight storage.
    f=(raw.astype(np.uint32)<<16).view(np.float32).astype(np.float16).astype(np.float32)
    return np.ascontiguousarray(f.T if entry["transpose"] else f)
def metrics(reference,result):
    err=result-reference
    return {"relative_rmse":float(np.sqrt(np.sum(err.astype(np.float64)**2)/np.sum(reference.astype(np.float64)**2))),"max_abs_error":float(np.max(np.abs(err)))}
def main():
    p=argparse.ArgumentParser();p.add_argument("checkpoint",type=Path);p.add_argument("manifest",type=Path);p.add_argument("--out",required=True,type=Path);a=p.parse_args()
    m=json.loads(a.manifest.read_text())
    allw=[w for group in m["blocks"].values() for w in group["weights"]]
    eligible=[w for w in allw if w["transpose"] and len(w["dims"])==2]
    all_bytes=sum(w["bytes"] for group in [*m["blocks"].values(),*m["embeddings"].values()] for w in group["weights"])
    float_bytes=sum(w["bytes"] for w in eligible);int8_bytes=sum(w["bytes"]//2+4*w["dims"][1] for w in eligible)
    rng=np.random.default_rng(42);rows=[]
    with a.checkpoint.open("rb") as f:
        n=struct.unpack("<Q",f.read(8))[0];index=json.loads(f.read(n));start=8+n
        for block in ("patch0","double0","single0","single15"):
            wdesc=max((w for w in m["blocks"][block]["weights"] if w["transpose"]),key=lambda w:w["bytes"])
            w=load_matrix(f,index,start,wdesc);x=rng.standard_normal((8,w.shape[0]),dtype=np.float32)*.5
            ref=x@w
            scale=np.maximum(np.max(np.abs(w),axis=0)/127,np.float32(1e-12))
            quant=np.rint(w/scale).clip(-127,127).astype(np.int8)
            weight_only=(x@quant.astype(np.float32))*scale
            xs=max(float(np.max(np.abs(x)))/127,1e-12);qx=np.rint(x/xs).clip(-127,127).astype(np.int8)
            # Exact illustrative integer accumulation. Use int32 so int8 does not overflow.
            qout=(qx.astype(np.int32)@quant.astype(np.int32)).astype(np.float32)*(xs*scale)
            rows.append({"block":block,"matrix":wdesc["source"],"shape":list(w.shape),"weight_only":metrics(ref,weight_only),"int8_activation_and_weight":metrics(ref,qout)})
            del w,quant,weight_only,qout
    report={"status":"synthetic_projection_only_not_visual_or_android_validated","eligible_matrices":len(eligible),"pack_bytes_current":all_bytes,"eligible_current_bytes":float_bytes,"eligible_int8_and_scales_bytes":int8_bytes,"estimated_mixed_pack_bytes":all_bytes-float_bytes+int8_bytes,"projection_checks":rows}
    a.out.write_text(json.dumps(report,indent=2)+"\n");print(json.dumps(report,indent=2))
if __name__=="__main__":main()
