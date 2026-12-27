"""Build the atomic update accepted by both the original and new Android APK."""
import hashlib, json, pathlib, re, zipfile
root=pathlib.Path(__file__).resolve().parents[1]
web=root/'web';out=root/'updates';out.mkdir(exist_ok=True)
files=sorted(f for f in web.iterdir() if f.name not in {"avatar-mesh.json","garment-type.js","pose-front.jpg","pose-back.jpg","pose-left.jpg","pose-right.jpg"})
limit=24*1024*1024
assert 0<len(files)<=300
for f in files:
    assert f.is_file() and re.fullmatch(r'[A-Za-z0-9._-]{1,120}',f.name) and '..' not in f.name
    assert f.suffix in {'.html','.css','.js','.json','.jpg','.jpeg','.png','.webp','.svg','.woff2'}
# Keep the existing Android 24 MiB ceiling. The try-on module contains
# ordinary line comments only (no template literals). Remove standalone
# comment lines from its OTA copy, preserving all executable tokens and
# the leading license/description block. The APK retains the source.
def payload(f):
    b=f.read_bytes()
    if f.name=="photo-tryon.js":
        assert b"`" not in b, "Revisit OTA comment compaction for template literals"
        b=b"".join(line for line in b.splitlines(keepends=True)
                   if not line.lstrip().startswith(b"//"))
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
