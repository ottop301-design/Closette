"""Reproducibly prepare the pinned on-device MediaPipe models.
The legacy updater accepts only web assets and has a 24 MiB expanded limit.
A valid lossless RGB PNG data texture stores gzip-compressed model/runtime
bytes with no base64 expansion. Its length header and model hashes are checked
again in the app before use. No personal photos are accessed."""
import hashlib, io, gzip, pathlib, tarfile, urllib.request, os, struct, zlib, importlib.util, json, base64
root = pathlib.Path(__file__).resolve().parents[1]
output = pathlib.Path(os.environ.get("CLOSETTE_AI_OUT", str(root / "web")))
output.mkdir(parents=True, exist_ok=True)
def get(url, digest):
    with urllib.request.urlopen(url, timeout=90) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise RuntimeError("Unexpected checksum for " + url)
    return data
def packed_png(data):
    compressed=gzip.compress(data,compresslevel=9,mtime=0)
    payload=b'CLAI'+struct.pack('>I',len(compressed))+compressed
    width=1024; row=width*3; height=(len(payload)+row-1)//row
    payload+=b'\0'*(height*row-len(payload))
    def chunk(name,value):
        return struct.pack('>I',len(value))+name+value+struct.pack('>I',zlib.crc32(name+value)&0xffffffff)
    rows=b''.join(b'\0'+payload[i:i+row] for i in range(0,len(payload),row))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',width,height,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(rows,1))+chunk(b'IEND',b'')
# Pack the version-2 anatomical shape keys. Source shards are joined deterministically.
mesh=gzip.decompress(base64.b64decode("".join(p.read_text().strip() for p in sorted((root/"scripts"/"avatar-human").glob("mesh-*.b64")))))
assert hashlib.sha256(mesh).hexdigest()=="a66c252e510a0216b83201c4bc9fc0474ffacafba823d4e825da6ef192166d25"
(output/"avatar-mesh.png").write_bytes(packed_png(mesh))
pkg=get("https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.22-rc.20250304.tgz","22394f64b4ad92d1e97a586ea08002d73735a390b726af40beac9bb3b0cc6563")
clothes=get("https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite","c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0")
# FP16-compress constant weights only; computation and model output remain float32.
spec=importlib.util.spec_from_file_location("closette_quantize",root/"scripts"/"quantize-clothes.py")
quantizer=importlib.util.module_from_spec(spec);spec.loader.exec_module(quantizer)
clothes=quantizer.quantize(clothes)
assert hashlib.sha256(clothes).hexdigest()=="770a83d00ec4e79618bc41da5445478e6a10f798e03562d8d0a4971e65ac59f0"
classifier=get("https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/int8/1/efficientnet_lite0.tflite","bc2ffe19c1118de0c0c2a9088992da5589722656e0fba81421385300a4a34b16")
spec=importlib.util.spec_from_file_location("closette_embedder",root/"scripts"/"make-embedder.py")
embed_module=importlib.util.module_from_spec(spec);spec.loader.exec_module(embed_module)
embed=embed_module.embedder(classifier)
assert hashlib.sha256(embed).hexdigest()=="75227d4bf7f81e051002c0775e5ed2b549c4f6d78faeaa48649fce9481e4e844"
touch=get("https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite","e24338a717c1b7ad8d159666677ef400babb7f33b8ad60c4d96db4ecf694cd25")
spec=importlib.util.spec_from_file_location("closette_touch_quantize",root/"scripts"/"quantize-touch.py")
touch_quantizer=importlib.util.module_from_spec(spec);spec.loader.exec_module(touch_quantizer)
touch=touch_quantizer.quantize(touch)
assert hashlib.sha256(touch).hexdigest()=="16d2ec79c37585cccfbd4d0f792b5327c78c95975196c7c41c86d817ce2b5110"
pose=get("https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task","59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a")
with tarfile.open(fileobj=io.BytesIO(pkg),mode="r:gz") as archive:
    for source,dest in [("package/vision_bundle.mjs","vision-bundle.js"),("package/wasm/vision_wasm_internal.js","vision-wasm.js")]:
        (output/dest).write_bytes(archive.extractfile(source).read())
    wasm=archive.extractfile("package/wasm/vision_wasm_internal.wasm").read()
for name, data in [("ai-runtime.png",wasm),("ai-clothes.png",clothes),("ai-pose.png",pose),("ai-touch.png",touch),("ai-embed.png",embed)]:
    (output/name).write_bytes(packed_png(data))
for name in ["vision-wasm.json","clothes-model.json","ai-type.png"]:
    (output/name).unlink(missing_ok=True)
print("Local AI assets:", sum((output/f).stat().st_size for f in ["vision-bundle.js","vision-wasm.js","ai-runtime.png","ai-clothes.png","ai-pose.png","ai-touch.png","ai-embed.png"]))

