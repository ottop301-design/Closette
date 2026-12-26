import io,zipfile,flatbuffers,numpy as np, pathlib, copy
from ai_edge_litert import schema_py_generated as s
def quantize(data):
 model=s.ModelT.InitFromObj(s.Model.GetRootAsModel(data,0))
 op_code=s.OperatorCodeT();op_code.builtinCode=s.BuiltinOperator.DEQUANTIZE;op_code.deprecatedBuiltinCode=s.BuiltinOperator.DEQUANTIZE;op_code.version=3
 opcode=len(model.operatorCodes);model.operatorCodes.append(op_code)
 for graph in model.subgraphs:
  prefix=[]
  for idx,t in enumerate(list(graph.tensors)):
   if t.type!=s.TensorType.FLOAT32 or t.isVariable or t.sparsity or t.buffer==0:continue
   b=model.buffers[t.buffer]
   if b.data is None or len(b.data)<256 or len(b.data)%4:continue
   if sum(v.buffer==t.buffer for g in model.subgraphs for v in g.tensors)!=1:continue
   values=np.frombuffer(np.asarray(b.data,dtype=np.uint8).tobytes(),dtype='<f4')
   if not np.all(np.isfinite(values)) or np.max(np.abs(values))>65504:continue
   b.data=np.frombuffer(values.astype('<f2').tobytes(),dtype=np.uint8)
   h=copy.copy(t);h.name=t.name+b'_fp16';h.type=s.TensorType.FLOAT16
   j=len(graph.tensors);graph.tensors.append(h);t.buffer=0
   op=s.OperatorT();op.opcodeIndex=opcode;op.inputs=np.array([j],dtype=np.int32);op.outputs=np.array([idx],dtype=np.int32);prefix.append(op)
  graph.operators=prefix+graph.operators
 builder=flatbuffers.Builder(0);offset=model.Pack(builder);builder.Finish(offset,file_identifier=b'TFL3');result=io.BytesIO(bytes(builder.Output()))
 if zipfile.is_zipfile(io.BytesIO(data)):
  with zipfile.ZipFile(io.BytesIO(data)) as original,zipfile.ZipFile(result,'a',compression=zipfile.ZIP_STORED) as out:
   for n in original.namelist():
    i=zipfile.ZipInfo(n,(2026,1,1,0,0,0));i.compress_type=zipfile.ZIP_STORED;out.writestr(i,original.read(n))
 return result.getvalue()
if __name__=='__main__':
 p=pathlib.Path('clothes-original.tflite');pathlib.Path('clothes-f16.tflite').write_bytes(quantize(p.read_bytes()))
