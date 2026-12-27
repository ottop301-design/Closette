"""Build the atomic update accepted by both the original and new Android APK."""
import hashlib, json, pathlib, re, zipfile
root=pathlib.Path(__file__).resolve().parents[1]
web=root/'web';out=root/'updates';out.mkdir(exist_ok=True)
files=sorted(f for f in web.iterdir() if f.name not in {"avatar-mesh.json","garment-type.js","pose-front.jpg","pose-back.jpg","pose-left.jpg","pose-right.jpg","avatar-preview.jpg","avatar-male.jpg","avatar-neutral.jpg"})
limit=24*1024*1024
assert 0<len(files)<=300
for f in files:
    assert f.is_file() and re.fullmatch(r'[A-Za-z0-9._-]{1,120}',f.name) and '..' not in f.name
    assert f.suffix in {'.html','.css','.js','.json','.jpg','.jpeg','.png','.webp','.svg','.woff2'}
# Retain the Android 24 MiB expanded-payload ceiling. For first-party
# scripts without multiline string literals, remove only indentation,
# blank lines and standalone comments. Third-party bundles stay untouched.
compact={"app.js","photo-tryon.js","fashion-ai.js","garment-ai.js","worn-scan.js",
         "garment-align.js","garment-fit.js","local-ai.js","semantic-scan.js",
         "instance-scan.js","outfit-ai.js","garment-views.js","studio-neural.js"}
def payload(f):
    b=f.read_bytes()
    if f.name in compact and b"`" not in b and bytes([92,10]) not in b:
        b=b"".join(line.lstrip(b" \t") for line in b.splitlines(keepends=True)
                   if line.strip() and not line.lstrip().startswith(b"//"))
    return b
parts={f.name:payload(f) for f in files}
total=sum(map(len,parts.values()))
assert total<=limit, f'Expanded update {total} exceeds Android {limit}'
required={'index.html','style.css','app.js','version.json','local-ai.js','garment-fit.js','garment-align.js','alignment-model.json','fashion-ai.js','fashion-head.json','ai-embed.png','garment-views.js','ai-touch.png','vision-bundle.js','vision-wasm.js','ai-runtime.png','ai-clothes.png','ai-pose.png','avatar-mesh.png','photo-tryon.js','outfit-ai.js','studio-neural.js'}
assert required<={f.name for f in files}
archive=out/'closette-web.zip'
with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for f in files:
        i=zipfile.ZipInfo(f.name,(2026,1,1,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;z.writestr(i,parts[f.name],compresslevel=9)
assert archive.stat().st_size<=limit
with zipfile.ZipFile(archive) as z:assert z.testzip() is None
version=json.loads((web/'version.json').read_text())['version']
(out/'update.json').write_text(json.dumps({'version':version,'sha256':hashlib.sha256(archive.read_bytes()).hexdigest()},indent=2)+'\n')
print(f'Update {version}: {archive.stat().st_size:,} bytes (expanded: {total:,}/{limit:,})')
