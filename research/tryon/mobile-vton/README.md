# Mobile-VTON: actual new learned engine, release HOLD (27 Dec 2026)

This local reference integration uses the published CVPR 2026 Mobile-VTON
GarmentNet / TryOnNet, not the existing 2D studio warp. Public code revision
57410f20ac0e1703af795702e10473565feaa711:
https://github.com/tmllab/2026_CVPR_Mobile-VTON. Original model revision
0063147c171518b391fff5e44d04555c12370c35:
https://huggingface.co/FlashStight/Mobile-VTON. Original code/weights are
CC BY-NC-SA 4.0; do not redistribute commercially or bundle without a rights
review. Third-party parser license must be reviewed independently. No upstream
code, model weights, user photos, or test images are distributed in this branch.
The pinned source and weight hashes support reproducible local evaluation.

## Actual desktop result
Downloaded and loaded all published weights (~3.76 GB; exact local hashes in
upstream-weights.json). On 9-vCPU desktop, BF16, generated test person and
generated long joggers (not a user photo), 512×384 experimental resolution,
20 actual denoising steps: model load 9.97 s; lower-body image 318.55 s.
Actual output natural-looking but WRONG garment: generated navy shorts rather
than full-length gray joggers. The visual check fails. Real local FASHN semantic
parser independently calculated lower-body garment coverage ratio 0.4429
(relative to garment waist-to-shoe distance), conservatively requiring >=0.86
for long trousers. The gate rejects this exact output. The second garment pass
failed because a reduced-resolution rotary buffer was resized twice; the
reference adapter now keeps an immutable native table and applies size changes
only when necessary; this correction still needs a real second-pass test.
Original published 1024×768 native dimensions and 28 steps remain default;
the reduced-resolution result cannot establish full-resolution quality.
No complete on-device runtime created, no smartphone benchmark, no APK or OTA
published. Prior 1.10.2 app version stays unchanged. Seven contract/length unit
tests passed. The ONNX export scaffold is not a finished mobile runtime. Its
runtime check was stopped by privacy review because the installed newer
ONNX Runtime attempted telemetry; no private data was involved. Explicit
telemetry disabling is now included in the future export path and the existing
Android session initialization in this research branch only. Do not retry
without a privacy-verified, network-denied runtime. Do not label the pack ready
until graph parity, actual inference, phone memory/latency and visual review pass.

## Offline reference CLI
Obtain the upstream files manually from the above public sources, check the
pinned revisions, then install compatible Python dependencies locally. Keep
the checkpoint folders outside the Git repository. The CLI only accepts
ordinary local file paths. Networking is blocked before model libraries are
loaded. It rejects unsupported and overlapping categories and runs bottoms
before tops; no silent 2D fallback. It writes the robe/garment image only after
the conservative length/registration gate passes; the output is still a
research image and must be visually inspected, not a physical fit guarantee.

PYTHONPATH=/local/Mobile-VTON python engine.py \
  --weights /local/checkpoint --parser /local/parser \
  --person /local/test-person.jpg \
  --item Jogginghose /local/test-pants.png "full-length gray jogger trousers" \
  --item T-Shirt /local/test-tee.png "navy short-sleeve crew neck T-shirt" \
  --out /local/empty-results

python -m unittest -v test_contract.py

Next steps: run native-resolution checkpoint against long pants, tee and
at least several independently chosen body/garment fixtures; verify length,
actual color/print and unchanged pose/identity. If the learned model continues
to produce shorts, evaluate a category/shape-conditioned model before mobile
conversion. A viable on-device pack needs a verified mobile accelerated runtime
and measured real S23/S26 Ultra performance before any in-app update.
