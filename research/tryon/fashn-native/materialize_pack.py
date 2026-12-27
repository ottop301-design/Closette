"""Reconstruct local external weight files from the exact pinned checkpoint.

For a reproducible Android pack, keep the small graph templates separate from
the original weights. This offline script validates all mapped tensor shapes
and offsets and writes fully checked .onnx/.bin pairs. No network/inference.
"""
import argparse,hashlib,json,sys,shutil
from pathlib import Path
import numpy as np
import onnx
from safetensors import safe_open
def deny(event,args):
    if event.startswith("socket."):raise PermissionError("offline model install")
sys.addaudithook(deny)
assert 'onnxruntime' not in sys.modules
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def main():
    a=argparse.ArgumentParser()
    for flag in ('templates','checkpoint','out'):a.add_argument('--'+flag,type=Path,required=True)
    opt=a.parse_args()
    manifest=json.loads((opt.templates/'manifest.json').read_text())
    if opt.checkpoint.stat().st_size!=manifest['checkpoint_size'] or digest(opt.checkpoint)!=manifest['checkpoint_sha256'] or manifest['checkpoint_sha256']!='d6cd38286885bc29fa487ea9383f80ffeb95862e7747c630d42c5d3c05bdd35a':raise ValueError("invalid original checkpoint")
    opt.out.mkdir(parents=True,exist_ok=True)
    if any(opt.out.iterdir()):raise ValueError("use empty output directory")
    records={**manifest['blocks'],**manifest['embeddings']}
    if len(records)!=32:raise ValueError("complete 32 graph pack required")
    report={}
    with safe_open(opt.checkpoint,framework='pt',device='cpu') as src:
        for name,obj in records.items():
            graph=opt.templates/(name+'.onnx')
            if digest(graph)!=obj['template_sha256']:raise ValueError("invalid template hash")
            model=onnx.load(graph,load_external_data=False)
            external={t.name:t for t in model.graph.initializer if t.data_location==onnx.TensorProto.EXTERNAL}
            if set(external)!={w['initializer'] for w in obj['weights']}:raise ValueError("external initializer mismatch")
            dst=opt.out/(name+'.bin')
            try:
                offset=0
                with dst.open('xb') as f:
                    for m in obj['weights']:
                        data={e.key:e.value for e in external[m['initializer']].external_data}
                        if data!={'location':dst.name,'offset':str(offset),'length':str(m['bytes'])} or m['offset']!=offset:raise ValueError("external location mismatch")
                        raw=src.get_tensor(m['source']).float().numpy()
                        if m['transpose']:
                            if raw.ndim!=2:raise ValueError("not a matrix")
                            raw=raw.T
                        half=np.ascontiguousarray(raw.astype('<f2'))
                        if list(half.shape)!=m['dims'] or list(half.shape)!=list(external[m['initializer']].dims) or half.nbytes!=m['bytes'] or not np.isfinite(half).all():raise ValueError("mapped shape mismatch")
                        f.write(half.tobytes());offset+=half.nbytes
                if offset!=obj['external_bytes']:raise ValueError("incomplete external weights")
                out_graph=opt.out/graph.name;shutil.copyfile(graph,out_graph)
                onnx.checker.check_model(str(out_graph),full_check=True)
                report[name]={'graph_sha256':digest(out_graph),'external_sha256':digest(dst),'external_bytes':offset}
                print(name,offset,flush=True)
            except Exception:
                dst.unlink(missing_ok=True)
                (opt.out/graph.name).unlink(missing_ok=True)
                raise
    (opt.out/'verified-pack.json').write_text(json.dumps({'status':'checked_graphs_and_weights_no_runtime_test','checkpoint_sha256':manifest['checkpoint_sha256'],'attention_query_chunk':manifest['attention_query_chunk'],'graphs':report},indent=2))
    print("All 32 graph files and external weights checked")
if __name__=='__main__':main()
