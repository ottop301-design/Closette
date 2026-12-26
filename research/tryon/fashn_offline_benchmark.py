"""Offline-only desktop experiment for photorealistic try-on, NOT Android runtime.
Prerequisite: official FASHN VTON 1.5 code, separately acquired licensed weights
and parser cache. This script never downloads a model or uploads a photograph.
For private photographs also run the experiment with networking disabled at
the OS level. Use non-private test fixtures before considering app adoption.
"""
import argparse
import json
import os
from pathlib import Path
import sys
import time

# Set before importing upstream model libraries. No fallback to a remote API.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
os.environ["DO_NOT_TRACK"] = "1"

def block_network(event, args):
    if event in {"socket.connect", "socket.getaddrinfo", "socket.gethostbyname",
                 "socket.gethostbyaddr", "socket.sendto", "socket.sendmsg"}:
        raise RuntimeError("Network disabled for local virtual try-on")

def plan(pieces):
    if not pieces or len(pieces) > 2:
        raise ValueError("Validate one upper/lower or one-piece, or two complementary layers first.")
    cats = [p[0] for p in pieces]
    if len(cats) != len(set(cats)) or "one-pieces" in cats and len(cats) != 1:
        raise ValueError("Overlapping garments require a separately validated model.")
    return sorted(pieces, key=lambda p: {"bottoms": 0, "tops": 1, "one-pieces": 2}[p[0]])

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--weights", type=Path, required=True)
    parser.add_argument("--person", type=Path, required=True)
    parser.add_argument("--piece", action="append", nargs=3, metavar=("CATEGORY", "PHOTO_TYPE", "FILE"), required=True)
    parser.add_argument("--view", choices=["front", "back"], default="front")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--steps", type=int, choices=[20, 30, 50], default=20)
    parser.add_argument("--device", choices=["cpu", "cuda"], required=True)
    parser.add_argument("--seed", type=int, default=42)
    a = parser.parse_args()
    for category, mode, f in a.piece:
        if category not in {"tops", "bottoms", "one-pieces"} or mode not in {"model", "flat-lay"}:
            parser.error("Unsupported FASHN category or photo type")
        if not Path(f).is_file():
            parser.error("Garment photo must be a local file")
    pieces = plan(a.piece)
    if not a.person.is_file(): parser.error("Person photo must be a local file")
    for f in ("model.safetensors", "dwpose/yolox_l.onnx", "dwpose/dw-ll_ucoco_384.onnx"):
        if not (a.weights / f).is_file():
            parser.error("Missing local model asset: " + f + ". Acquire weights separately before running.")
    if a.out.exists(): parser.error("Output directory already exists; choose a fresh directory.")
    sys.addaudithook(block_network)
    from PIL import Image, ImageOps
    from fashn_vton import TryOnPipeline
    started = time.monotonic()
    pipe = TryOnPipeline(weights_dir=str(a.weights.resolve()), device=a.device)
    loaded = time.monotonic() - started
    def load(p):
        with Image.open(p) as im:
            im = ImageOps.exif_transpose(im)
            if im.mode == "RGBA":
                bg = Image.new("RGB", im.size, "white"); bg.paste(im, mask=im.getchannel("A")); return bg
            return im.convert("RGB")
    original = load(a.person)
    a.out.mkdir(parents=True, mode=0o700)
    # From the original reference every run; never accumulate edits across swaps.
    # Sequential outputs are research only: each pass may alter previously rendered
    # cloth or identity, so each intermediate result MUST be reviewed.
    img = original
    times = []
    for i, (category, mode, garment_path) in enumerate(pieces):
        garment = load(garment_path)
        t = time.monotonic()
        result = pipe(person_image=img, garment_image=garment, category=category,
                      garment_photo_type=mode, num_samples=1, num_timesteps=a.steps,
                      seed=a.seed + i)
        img = result.images[0].convert("RGB")
        img.save(a.out / f"step-{i+1}-{category}.png")
        times.append({"category": category, "seconds": time.monotonic() - t})
    img.save(a.out / "result.png")
    (a.out / "timing.json").write_text(json.dumps({
        "engine": "FASHN VTON v1.5 desktop research", "view": a.view, "device": a.device,
        "steps": a.steps, "model_load_seconds": loaded, "layers": times,
        "total_seconds": time.monotonic() - started,
        "quality": "UNREVIEWED; not a verified Android result"}, indent=2))

if __name__ == "__main__":
    main()
