"""Round only three low FP16 mantissa bits in frozen MagicTouch constants.
This keeps the signs, exponents, tensor layouts, and original FP16 dequantization
while reducing disk size. Inference still uses float32; no photos are accessed.
"""
import io,zipfile,flatbuffers,numpy as np
from ai_edge_litert import schema_py_generated as s
def quantize(data):
 model=s.ModelT.InitFromObj(s.Model.GetRootAsModel(data,0))
 bits=3
 for graph in model.subgraphs:
  for t in graph.tensors:
   if t.type!=s.TensorType.FLOAT16 or t.isVariable or t.sparsity or t.buffer==0:continue
   b=model.buffers[t.buffer]
   if b.data is None or len(b.data)<512 or len(b.data)%2:continue
   if sum(v.buffer==t.buffer for g in model.subgraphs for v in g.tensors)!=1:continue
   h=np.frombuffer(np.asarray(b.data,dtype=np.uint8).tobytes(),dtype='<u2').copy()
   finite=(h&0x7c00)!=0x7c00
   h[finite]=((h[finite].astype(np.uint32)+(1<<(bits-1)))&((0xffff<<bits)&0xffff)).astype(np.uint16)
   b.data=np.frombuffer(h.tobytes(),dtype=np.uint8)
 builder=flatbuffers.Builder(0);offset=model.Pack(builder);builder.Finish(offset,file_identifier=b'TFL3');result=io.BytesIO(bytes(builder.Output()))
 if zipfile.is_zipfile(io.BytesIO(data)):
  with zipfile.ZipFile(io.BytesIO(data)) as original,zipfile.ZipFile(result,'a',compression=zipfile.ZIP_STORED) as out:
   for n in original.namelist():
    i=zipfile.ZipInfo(n,(2026,1,1,0,0,0));i.compress_type=zipfile.ZIP_STORED;out.writestr(i,original.read(n))
 return result.getvalue()
