"""Convert Google's int8 EfficientNet-Lite0 classifier into a compact feature extractor.
The first 61 operators and their pretrained weights remain unchanged; classification
head is removed, penultimate quantized feature output is dequantized.
"""
import io,zipfile,flatbuffers,numpy as np, pathlib, copy
from ai_edge_litert import schema_py_generated as s
def embedder(data):
 m=s.ModelT.InitFromObj(s.Model.GetRootAsModel(data,0));g=m.subgraphs[0]
 t=g.tensors[161];assert list(t.shape)==[1,1280] and t.type==s.TensorType.INT8
 # retain original input metadata (including image normalization)
 for op in list(g.operators)[-3:]: assert 161 in op.inputs or 162 in op.inputs or 163 in op.inputs
 g.operators=g.operators[:-3]
 out=copy.copy(t);out.type=s.TensorType.FLOAT32;out.buffer=0;out.quantization=None;out.name=b'closette_features'
 index=len(g.tensors);g.tensors.append(out)
 code=s.OperatorCodeT();code.builtinCode=s.BuiltinOperator.DEQUANTIZE;code.deprecatedBuiltinCode=s.BuiltinOperator.DEQUANTIZE;code.version=2
 k=len(m.operatorCodes);m.operatorCodes.append(code);op=s.OperatorT();op.opcodeIndex=k;op.inputs=np.array([161],dtype=np.int32);op.outputs=np.array([index],dtype=np.int32);g.operators.append(op);g.outputs=np.array([index],dtype=np.int32)
 # Clear unused head weight buffers, not input metadata.
 used=set(int(t.buffer) for i,t in enumerate(g.tensors) if i in {int(x) for op in g.operators for x in op.inputs if x>=0} or i in set(g.outputs))
 for i in [18,1]:
  buf=g.tensors[i].buffer
  if buf not in used:m.buffers[buf].data=None
 builder=flatbuffers.Builder(0);offset=m.Pack(builder);builder.Finish(offset,file_identifier=b'TFL3');result=io.BytesIO(bytes(builder.Output()))
 # The original associated file is preserved for metadata readers.
 if zipfile.is_zipfile(io.BytesIO(data)):
  with zipfile.ZipFile(io.BytesIO(data)) as original,zipfile.ZipFile(result,'a',compression=zipfile.ZIP_STORED) as outz:
   for n in original.namelist():
    i=zipfile.ZipInfo(n,(2026,1,1,0,0,0));outz.writestr(i,original.read(n))
 return result.getvalue()
