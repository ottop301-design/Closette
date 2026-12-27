"""Replace full attention score tensor with mathematically equivalent query chunks.

Uses only standard ONNX operators (opset 17); no inference runtime or network.
The complete key/value sequence remains available to each query. No token or
pixel reduction. Mobile Loop performance/support still needs an Android test.
"""
import argparse, hashlib, json, sys
from pathlib import Path
import numpy as np
import onnx
from onnx import helper as h, TensorProto as T, numpy_helper
def no_network(event,args):
    if event.startswith("socket."):raise PermissionError("offline attention graph preparation")
sys.addaudithook(no_network)
assert 'onnxruntime' not in sys.modules

def chunk_nodes(q,k,v,result,chunk=128,p='bounded_attention'):
    def n(op,inputs,outputs,**kw):return h.make_node(op,inputs,outputs,name=p+'_'+outputs[0].replace('/','_'),**kw)
    def c(out,val,dtype=np.int64):
        return n('Constant',[],[out],value=numpy_helper.from_array(np.asarray(val,dtype=dtype)))
    qshape=p+'_qshape';length=p+'_length';axis=p+'_axis';size=p+'_size';one=p+'_one';zero=p+'_zero'
    num=p+'_num';pad=p+'_pad';padded=p+'_padded';qp=p+'_qp';scan=p+'_scan'
    nodes=[
        c(axis,2),c(size,chunk),c(one,1),c(zero,[0]),c(p+'_axes',[0]),c(p+'_axes1',[1]),c(p+'_token_axis',[2]),c(p+'_start',[0]),c(p+'_truth',True,np.bool_),
        n('Shape',[q],[qshape]),n('Gather',[qshape,axis],[length],axis=0),
        n('Add',[length,size],[p+'_sum']),n('Sub',[p+'_sum',one],[p+'_ceil']),n('Div',[p+'_ceil',size],[num]),
        n('Mul',[num,size],[padded]),n('Sub',[padded,length],[pad]),
        n('Unsqueeze',[pad,p+'_axes'],[p+'_pad1']),
        c(p+'_padfirst',[0,0,0,0,0,0]),n('Concat',[p+'_padfirst',p+'_pad1',zero],[p+'_pads'],axis=0),
        n('Pad',[q,p+'_pads'],[qp],mode='constant'),
        n('Unsqueeze',[padded,p+'_axes'],[p+'_padded1']),c(p+'_restshape',[1,10,128]),n('Concat',[p+'_padded1',p+'_restshape'],[p+'_outshape'],axis=0),n('ConstantOfShape',[p+'_outshape'],[p+'_initial'],value=numpy_helper.from_array(np.array([0],np.float32))),
    ]
    it=p+'_i';cond=p+'_cond';condout=p+'_condout';res=p+'_chunk'
    body=[
        n('Mul',[it,size],[p+'_offset']),n('Add',[p+'_offset',size],[p+'_stop']),
        n('Unsqueeze',[p+'_offset',p+'_axes'],[p+'_offset1']),n('Unsqueeze',[p+'_stop',p+'_axes'],[p+'_stop1']),
        n('Slice',[qp,p+'_offset1',p+'_stop1',p+'_token_axis'],[p+'_query']),
        n('MatMul',[p+'_query',k],[p+'_scores']),n('Softmax',[p+'_scores'],[p+'_probs'],axis=-1),
        n('MatMul',[p+'_probs',v],[res]),n('Transpose',[res],[p+'_updates'],perm=[2,0,1,3]),n('Range',[p+'_offset',p+'_stop',one],[p+'_range']),n('Unsqueeze',[p+'_range',p+'_axes1'],[p+'_indices']),n('ScatterND',[p+'_carry',p+'_indices',p+'_updates'],[p+'_next']),n('Identity',[cond],[condout])]
    graph=h.make_graph(body,p+'_body',[h.make_tensor_value_info(it,T.INT64,[]),h.make_tensor_value_info(cond,T.BOOL,[]),h.make_tensor_value_info(p+'_carry',T.FLOAT,[None,1,10,128])],[h.make_tensor_value_info(condout,T.BOOL,[]),h.make_tensor_value_info(p+'_next',T.FLOAT,[None,1,10,128])])
    nodes += [n('Loop',[num,p+'_truth',p+'_initial'],[scan],body=graph),n('Transpose',[scan],[p+'_flatten'],perm=[1,2,0,3]),n('Unsqueeze',[length,p+'_axes'],[p+'_length1']),n('Slice',[p+'_flatten',p+'_start',p+'_length1',p+'_token_axis'],[result])]
    return nodes

def rewrite(m,chunk=128):
    nodes=list(m.graph.node);found=[]
    for i in range(len(nodes)-2):
        a,b,c=nodes[i:i+3]
        if (a.op_type,b.op_type,c.op_type)==('MatMul','Softmax','MatMul') and list(a.output)==list(b.input) and b.output[0]==c.input[0]:
            if any(x.name=='axis' and x.i not in (-1,3) for x in b.attribute):raise ValueError("unexpected softmax axis")
            # Guard against side uses of intermediate scores/probabilities.
            for x in (a.output[0],b.output[0]):
                if sum(x in n.input for n in nodes)!=1 or any(o.name==x for o in m.graph.output):raise ValueError("unexpected attention sharing")
            found.append(i)
    if len(found)>1:raise ValueError('unexpected multiple attention ops')
    if not found:return False
    i=found[0];a,b,c=nodes[i:i+3]
    del m.graph.node[:];m.graph.node.extend(nodes[:i]+chunk_nodes(a.input[0],a.input[1],c.input[1],c.output[0],chunk)+nodes[i+3:])
    return True

def test():
    # Pure NumPy ONNX reference engine, not ORT. Include uneven lengths and
    # compare all query outputs against the original unsliced full attention.
    from onnx.reference import ReferenceEvaluator
    rng=np.random.default_rng(42)
    for count,chunk in ((1,8),(17,8),(32,16),(143,128)):
        q=rng.normal(size=(1,10,count,128)).astype('float32')/128**.25
        k=rng.normal(size=(1,10,128,count)).astype('float32')/128**.25
        v=rng.normal(size=(1,10,count,128)).astype('float32')
        graph=h.make_graph(chunk_nodes('q','k','v','out',chunk),'test',[h.make_tensor_value_info('q',T.FLOAT,q.shape),h.make_tensor_value_info('k',T.FLOAT,k.shape),h.make_tensor_value_info('v',T.FLOAT,v.shape)],[h.make_tensor_value_info('out',T.FLOAT,q.shape)])
        m=h.make_model(graph,opset_imports=[h.make_opsetid('',17)],ir_version=8)
        onnx.checker.check_model(m)
        out=ReferenceEvaluator(m).run(None,{'q':q,'k':k,'v':v})[0]
        score=q@k;probs=np.exp(score-score.max(-1,keepdims=True));probs/=probs.sum(-1,keepdims=True)
        expected=probs@v
        maxerr=float(np.max(np.abs(expected-out)))
        if not np.allclose(out,expected,rtol=1e-5,atol=2e-6):raise AssertionError(maxerr)
        print(f'{count} tokens, chunk {chunk}: max error {maxerr:.3g}')
    assert 'onnxruntime' not in sys.modules

def main():
    a=argparse.ArgumentParser();a.add_argument('--templates',type=Path);a.add_argument('--out',type=Path);a.add_argument('--chunk',type=int,default=128);a.add_argument('--test',action='store_true');args=a.parse_args()
    if args.test:test()
    if not args.templates:return
    if not args.out or args.chunk not in (64,128,256):raise ValueError("output and supported chunk required")
    args.out.mkdir(parents=True,exist_ok=True)
    if any(args.out.iterdir()):raise ValueError("empty destination required")
    manifest=json.loads((args.templates/'manifest.json').read_text())
    for name,obj in manifest['blocks'].items():
        src=args.templates/(name+'.onnx');dst=args.out/src.name
        m=onnx.load(src,load_external_data=False)
        changed=rewrite(m,args.chunk)
        if changed != (name!='final'):raise ValueError(f"attention missing/unexpected in {name}")
        # External weight arrays deliberately not loaded or distributed.
        onnx.save_model(m,dst);obj['template_sha256']=hashlib.sha256(dst.read_bytes()).hexdigest()
    manifest.update(format='closette-fashn-f16-storage-query-chunks-v1',attention_query_chunk=args.chunk,status='unverified_android_runtime; attention tested with pure NumPy ONNX reference')
    (args.out/'manifest.json').write_text(json.dumps(manifest,indent=2))
    print("Rewrote 28 transformer blocks; no quantization or pruning added.")
if __name__=='__main__':main()
