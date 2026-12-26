"""Reproducibly prepare the pinned on-device MediaPipe clothing segmentation model.
No personal images or model inputs are accessed by this build step."""
import base64, hashlib, io, json, gzip, pathlib, tarfile, urllib.request, os
root = pathlib.Path(__file__).resolve().parents[1]
output = pathlib.Path(os.environ.get("CLOSETTE_AI_OUT", str(root / "web")))
output.mkdir(parents=True, exist_ok=True)
def get(url, digest):
    with urllib.request.urlopen(url, timeout=90) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise RuntimeError("Unexpected checksum for " + url)
    return data
pkg=get("https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.22-rc.20250304.tgz","22394f64b4ad92d1e97a586ea08002d73735a390b726af40beac9bb3b0cc6563")
model=get("https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite","c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0")
with tarfile.open(fileobj=io.BytesIO(pkg),mode="r:gz") as archive:
    for source,dest in [("package/vision_bundle.mjs","vision-bundle.js"),("package/wasm/vision_wasm_internal.js","vision-wasm.js")]:
        (output/dest).write_bytes(archive.extractfile(source).read())
    wasm=archive.extractfile("package/wasm/vision_wasm_internal.wasm").read()
for name, data in [("vision-wasm.json",wasm),("clothes-model.json",model)]:
    (output/name).write_text(json.dumps(base64.b64encode(gzip.compress(data,compresslevel=9,mtime=0)).decode()),encoding="ascii")
print("Local AI assets:", sum((output/f).stat().st_size for f in ["vision-bundle.js","vision-wasm.js","vision-wasm.json","clothes-model.json"]))
