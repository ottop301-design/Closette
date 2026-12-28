"""Rearrange nonoverlapping FASHN input patches; no personal images and no ONNX runtime.
The graph changes only tensor shape declarations. Weight bytes, nodes, biases,
convolution, token values after selection and original rotary coordinates are retained.
"""
import argparse, hashlib, json, pathlib, struct, time
import numpy as np
import onnx
from onnx import numpy_helper

P=12; GH=72; GW=48; D=1280; TOKENS=GH*GW
sha=lambda b:hashlib.sha256(b).hexdigest()
def patch_matrix(a):
    c,h,w=a.shape
    return a.reshape(c,h//P,P,w//P,P).transpose(1,3,0,2,4).reshape(-1,c*P*P)
def compact(a,ids):
    c=a.shape[0]; rows=(len(ids)+GW-1)//GW
    packed=np.zeros((c,rows*P,GW*P),np.float32)
    for i,ix in enumerate(ids):
        y,x=divmod(int(ix),GW);dy,dx=divmod(i,GW)
        packed[:,dy*P:(dy+1)*P,dx*P:(dx+1)*P]=a[:,y*P:(y+1)*P,x*P:(x+1)*P]
    return packed

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--assets",type=pathlib.Path,required=True)
    ap.add_argument("--checkpoint",type=pathlib.Path,required=True)
    ap.add_argument("--report",type=pathlib.Path,required=True)
    args=ap.parse_args(); root=args.assets
    manifest=json.loads((root/"manifest.json").read_text())
    verified=json.loads((root/"verified-pack.json").read_text())["graphs"]
    with args.checkpoint.open("rb") as f:
        header_len=struct.unpack("<Q",f.read(8))[0]; header=json.loads(f.read(header_len)); data_start=8+header_len
    report={"scope":"synthetic numpy patch-equivalence, original verified weights; no ONNX runtime, no device performance claim","graphs":{}}
    rng=np.random.default_rng(42)
    for name,c,example in (("embed_person",7,896),("embed_garment",4,1074)):
        old=root/(name+".onnx")
        assert sha(old.read_bytes())==verified[name]["graph_sha256"]
        model=onnx.load(old,load_external_data=False)
        old_nodes=[n.SerializeToString() for n in model.graph.node]
        old_init=[i.SerializeToString() for i in model.graph.initializer]
        conv=next(n for n in model.graph.node if n.op_type=="Conv")
        actual={x.name:onnx.helper.get_attribute_value(x) for x in conv.attribute}
        assert actual["kernel_shape"]==[P,P] and actual["strides"]==[P,P] and actual["pads"]==[0,0,0,0] and actual["dilations"]==[1,1]
        shape=model.graph.input[0].type.tensor_type.shape.dim
        assert [x.dim_value for x in shape]==[1,c,864,576]
        shape[2].dim_param="packed_height"
        model.graph.output[0].type.tensor_type.shape.dim[1].dim_param="packed_tokens"
        assert old_nodes==[n.SerializeToString() for n in model.graph.node]
        assert old_init==[i.SerializeToString() for i in model.graph.initializer]
        derived=root/(name+".compact.onnx"); onnx.save(model,derived)
        meta=manifest["embeddings"][name]["weights"][0]
        entry=header[meta["source"]]; lo,hi=entry["data_offsets"]; assert entry["dtype"]=="BF16" and not meta["transpose"]
        raw=np.memmap(args.checkpoint,mode="r",offset=data_start+lo,dtype="<u2",shape=(meta["bytes"]//2,))
        weights=(raw.astype(np.uint32)<<16).view(np.float32).astype("<f2")
        assert sha(weights.tobytes())==verified[name]["external_sha256"]
        binpath=root/(name+".bin");weights.tofile(binpath)
        try:
            onnx.checker.check_model(str(derived),full_check=True)
        finally: binpath.unlink()
        w=weights.astype(np.float32).reshape(D,-1)
        bias=numpy_helper.to_array(next(i for i in model.graph.initializer if i.name=="m.proj.bias"))
        x=rng.uniform(-1,1,size=(c,864,576)).astype(np.float32)
        t=time.perf_counter(); full=patch_matrix(x)@w.T+bias; full_sec=time.perf_counter()-t
        cases=[]
        for count in (17,example,2049,3456):
            ids=np.sort(rng.choice(TOKENS,size=count,replace=False))
            packed=compact(x,ids); pm=patch_matrix(packed)
            assert np.array_equal(pm[:count],patch_matrix(x)[ids])
            t=time.perf_counter(); out=(pm@w.T+bias)[:count]; elapsed=time.perf_counter()-t
            quality=float(np.sqrt(np.mean((out-full[ids])**2)/(np.mean(full[ids]**2)+1e-12)))
            maxerr=float(np.max(np.abs(out-full[ids])))
            assert quality<=2e-5 and maxerr<=0.002,(name,count,quality,maxerr)
            cases.append({"selected":count,"packed":len(pm),"relative_rmse":quality,"maximum_abs_error":maxerr,"embedding_rows_saved":TOKENS-len(pm),"numpy_seconds":elapsed})
        report["graphs"][name]={"graph_sha256":sha(derived.read_bytes()),"original_graph_sha256":sha(old.read_bytes()),"unchanged_external_sha256":verified[name]["external_sha256"],"full_numpy_seconds":full_sec,"cases":cases}
        print(name,report["graphs"][name],flush=True)
    report["example"]={"previous_rows":17*TOKENS,"compact_rows":15*((896+47)//48*48)+2*((1074+47)//48*48),"note":"Only embedding convolutions, not the transformer or total time."}
    args.report.write_text(json.dumps(report,indent=2)+"\n")
if __name__=="__main__":main()
