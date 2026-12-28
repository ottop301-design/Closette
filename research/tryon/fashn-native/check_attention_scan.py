"""Experimental, non-runtime graph rewrite. No personal inputs or inference engine.
Replace Loop-carried ScatterND with scan chunks (same Q/K/V attention).
The generated alternative is NOT shipped or enabled until on-device benchmarking.
"""
import argparse, collections, copy, hashlib, json, math, zipfile
from pathlib import Path
import numpy as np
import onnx
from onnx import helper, TensorProto

NAMES=[*(f"patch{i}" for i in range(4)),*(f"double{i}" for i in range(8)),*(f"single{i}" for i in range(16))]
def transform(model):
    m=copy.deepcopy(model)
    g=m.graph
    loops=[n for n in g.node if n.op_type=="Loop" and n.name=="bounded_attention_bounded_attention_scan"]
    assert len(loops)==1
    loop=loops[0];body=next(a.g for a in loop.attribute if a.name=="body")
    assert len(loop.input)==3 and len(loop.output)==1 and len(body.input)==3 and len(body.output)==2
    assert [n.op_type for n in body.node][-4:]==["Range","Unsqueeze","ScatterND","Identity"]
    old_out=loop.output[0]
    # The preceding Transpose already maps a [chunk,tokens?] leading axis to
    # [128,1,10,128]. Scan stacks that fixed-size chunk for each iteration.
    scan_shape=helper.make_tensor_value_info("bounded_attention_updates",TensorProto.FLOAT,[128,1,10,128])
    newbody=helper.make_graph([copy.deepcopy(n) for n in body.node if n.op_type not in ("Range","ScatterND") and "bounded_attention_indices" not in n.output],
                              "attention_scan_body",[copy.deepcopy(x) for x in body.input[:2]],
                              [copy.deepcopy(body.output[0]),scan_shape])
    newloop=helper.make_node("Loop",list(loop.input[:2]),["bounded_attention_chunks"],name=loop.name,body=newbody)
    shape=helper.make_node("Constant",[],["bounded_attention_scan_shape"],value=helper.make_tensor("scan_shape",TensorProto.INT64,[4],[-1,1,10,128]),name="bounded_attention_scan_shape_node")
    flatten=helper.make_node("Reshape",["bounded_attention_chunks","bounded_attention_scan_shape"],[old_out],name="bounded_attention_join_chunks")
    # No carried zero buffer or per-iteration ScatterND. Remove the dead,
    # full-size initialization and its exclusive shape bookkeeping.
    dead={"bounded_attention_padded1","bounded_attention_restshape","bounded_attention_outshape","bounded_attention_initial","bounded_attention_axes1"}
    nodes=[]
    for n in g.node:
        if n.name==loop.name:nodes.extend([newloop,shape,flatten])
        elif not any(o in dead for o in n.output):nodes.append(copy.deepcopy(n))
    del g.node[:];g.node.extend(nodes)
    # Retain exactly the original external initializer descriptors/weights.
    assert [x.SerializeToString() for x in m.graph.initializer]==[x.SerializeToString() for x in model.graph.initializer]
    # No inference engine is imported; validate operator structure. External
    # file descriptors intentionally remain external (runtime parity is pending).
    return m

def numeric_fixture(n,seed):
    # Small synthetic heads for pure mathematical parity; preserve original
    # chunk arithmetic, including padding and slicing of the last chunk.
    rng=np.random.default_rng(seed);h,d=3,16;chunk=128
    q,k,v=[rng.standard_normal((1,h,n,d),dtype=np.float32) for i in range(3)]
    p=math.ceil(n/chunk)*chunk; q=np.pad(q,((0,0),(0,0),(0,p-n),(0,0)))
    carry=np.zeros((p,1,h,d),dtype=np.float32);chunks=[]
    for start in range(0,p,chunk):
        s=(q[:,:,start:start+chunk] @ k.transpose(0,1,3,2))/np.sqrt(np.float32(d))
        s-=s.max(axis=-1,keepdims=True);s=np.exp(s);s/=s.sum(axis=-1,keepdims=True)
        a=(s @ v).transpose(2,0,1,3)
        carry[start:start+chunk]=a;chunks.append(a)
    out=np.stack(chunks).reshape(p,1,h,d)
    assert np.array_equal(carry[:n],out[:n])
    return {"tokens":n,"max_abs_difference":float(np.max(np.abs(carry[:n]-out[:n])))}

def main():
    p=argparse.ArgumentParser();p.add_argument("apk",type=Path);p.add_argument("--out",type=Path,required=True);a=p.parse_args()
    a.out.mkdir(parents=True,exist_ok=True)
    records=[]
    with zipfile.ZipFile(a.apk) as z:
        for name in NAMES:
            source=onnx.load_model_from_string(z.read("assets/fashn/"+name+".onnx"));model=transform(source)
            data=model.SerializeToString();target=a.out/(name+".scan.onnx");target.write_bytes(data)
            # Structural checker needs the declared external data files; validate
            # graph syntax with a checker-only clone and tiny embedded stand-ins
            # for external initializers (never execute that clone).
            test=copy.deepcopy(model)
            for t in test.graph.initializer:
                if t.data_location==TensorProto.EXTERNAL:
                    # checker validates names/types/topology, not actual weights.
                    t.ClearField("external_data");t.data_location=TensorProto.DEFAULT
                    t.ClearField("dims");t.dims.extend([1])
                    t.raw_data=b"\x00\x00" if t.data_type==TensorProto.FLOAT16 else b"\x00\x00\x00\x00"
            onnx.checker.check_model(test,full_check=False)
            records.append({"block":name,"graph_bytes":len(data),"sha256":hashlib.sha256(data).hexdigest()})
    fixtures=[numeric_fixture(n,3+i) for i,n in enumerate([1,127,128,129,257,493,1000,1970,2295])]
    illustrative=[]
    for n in (896,1970,2295):
        chunks=math.ceil(n/128);padded=chunks*128
        # Theoretical full-copy upper estimate, not measured physical memory traffic.
        carried=padded*10*128*4;illustrative.append({"tokens":n,"chunks":chunks,"full_carry_bytes_if_copied_each_iteration":carried*chunks,"scan_output_bytes":carried})
    report={"status":"structural_and_synthetic_math_only_not_device_validated","graphs":records,"fixtures":fixtures,"copy_estimates":illustrative}
    (a.out/"report.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k!="graphs"},indent=2))
if __name__=="__main__":main()
