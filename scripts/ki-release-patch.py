#!/usr/bin/env python3
"""Ship only public APK signature/ZIP layout differences to CI; the signing key stays offline."""
import argparse, base64, hashlib, json, struct, zipfile, gzip
from pathlib import Path

def sha(data):
    return hashlib.sha256(data).hexdigest()

def entry_data(apk, entry):
    pos = entry.header_offset
    n, extra = struct.unpack_from('<HH', apk, pos + 26)
    return pos + 30 + n + extra

def create(unsigned, signed, patch):
    a, b = unsigned.read_bytes(), signed.read_bytes()
    chunks, cursor = [], 0
    with zipfile.ZipFile(unsigned) as za, zipfile.ZipFile(signed) as zb:
        for i in sorted(zb.infolist(), key=lambda i: i.header_offset):
            try:
                j = za.getinfo(i.filename)
            except KeyError:
                continue
            if i.compress_size != j.compress_size or not i.compress_size:
                continue
            x, y = entry_data(a, j), entry_data(b, i)
            length = i.compress_size
            if a[x:x+length] != b[y:y+length]:
                continue
            assert y >= cursor
            if y > cursor:
                chunks.append(base64.b64encode(b[cursor:y]).decode())
            chunks.append([x, length])
            cursor = y + length
    if cursor < len(b):
        chunks.append(base64.b64encode(b[cursor:]).decode())
    data = {"unsigned_sha256": sha(a), "signed_sha256": sha(b), "size": len(b), "chunks": chunks}
    patch.write_bytes(gzip.compress(json.dumps(data, separators=(',', ':')).encode(), mtime=0))

def apply(unsigned, patch, signed):
    a = unsigned.read_bytes()
    meta = json.loads(gzip.decompress(patch.read_bytes()))
    assert sha(a) == meta["unsigned_sha256"], "Unexpected unsigned artifact"
    out = bytearray()
    for chunk in meta["chunks"]:
        if isinstance(chunk, str):
            out += base64.b64decode(chunk, validate=True)
        else:
            x, length = chunk
            assert isinstance(x, int) and isinstance(length, int) and 0 <= x <= x + length <= len(a)
            out += a[x:x+length]
        assert len(out) <= meta["size"]
    assert len(out) == meta["size"] and sha(out) == meta["signed_sha256"], "Reconstruction mismatch"
    signed.write_bytes(out)
    print("Signed APK SHA-256 verified:", meta["signed_sha256"])

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('mode', choices=['create', 'apply'])
    p.add_argument('unsigned', type=Path)
    p.add_argument('signed', type=Path)
    p.add_argument('patch', type=Path)
    a = p.parse_args()
    if a.mode == 'create':
        create(a.unsigned, a.signed, a.patch)
    else:
        apply(a.unsigned, a.patch, a.signed)
