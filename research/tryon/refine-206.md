# Local learned refinement + photographed textile transfer
Date: 2026-12-27. Research branch only. **Release remains on hold.**

## Actual implemented experiments
FASHN VTON 1.5 conditioned on local registered clothing rather than starting from pure noise. Iterate flow matching over the editable region; project original outside-region pixels onto their original trajectory and restore them exactly at compositing. A reduced-resolution model and token selection were investigated, not trained weights. Token-pruning positional order was corrected (garment tokens precede person tokens). Higher start time and a hem-aware upper/lower lock prevent the top from being artificially tucked into trousers, while protecting lower fabric outside the intended overlap.

Separately, transfer the real photographed fabric into the semantic shape inferred from the learned model: row correspondence, separate leg spans, constrained signed-distance shape blend, measured hem protection, antialiased boundary, and restrained relighting. This avoids copying model-invented logo/texture and retains the actual source detail. It is an experimental hybrid, NOT a trained photorealistic multi-piece model or a physical garment simulation. It can still stretch prints, leave collar artifacts, and fail if either semantic mask or the registered source is bad. The rear transfer uses an estimated fabric reference, not a genuine photo of the rear of the garment.

## Measured desktop trials
One generated adult, two generated transparent garment fixtures (blue tee and long gray joggers), front and rear of the same person. No user photos, names, locations or other personal data. All executed inference and parsing runs were local; audit hook prohibits networking after startup. Only source code is committed, no weights or images. Public FASHN source referenced in previous report.

| Trial | Sequential garment runs | Bottom / top inference wall time |
| --- | ---: | --- |
| 432 x 288, warm start, 10 steps | 2 | 116.88 / 79.66 s |
| 432 x 288, 6 steps with pruning (initial positional-order bug) | 2 | 24.18 / 18.54 s |
| 432 x 288, 6 steps corrected pruning order | 2 | 28.09 / 24.56 s |
| 576 x 384, warm start, 8 steps | 2 | 132.72 / 124.62 s |
| 432 x 288, 3 steps, high prior + corrected layer lock, front | 2 | 14.11 / 12.81 s |
| 432 x 288, 3 steps, high prior + corrected layer lock, estimated rear | 2 | 29.43 / 14.32 s |

12 actual single-garment neural inference runs, arranged as 6 sequential two-item outfits. Times exclude initial model load (13.95–26.79s in logged runs), prior construction, and optional postprocessing (typically several seconds). Shared CPU timing fluctuates. No device performance claim.

The first warm-start model preserved full-length pants rather than the earlier short-pants failure. The 10-step top had target mask coverage 79.1% and hem position ratio .856; 3-step higher-prior + proper layer lock raised this to 98.9% and .994 in the same fixture. After constrained original textile transfer, visible target coverage for top and bottom is 99.3% / 97.9% (front) and 99.0% / 98.1% (estimated rear). Exactly zero original classifier-protected face/hair/hands/shoe pixels changed on these final outputs. These metrics only compare to the registered guide and the semantic parser labels, not to an actual photograph of the person wearing that outfit. They cannot establish fit accuracy, identity fidelity on arbitrary clothing or photorealism.

Visual review: front logo is legible again, no cutoff pants, natural shirt length, original coarse folds retained rather than painting artificial textures. Some visible collar/edge and fold artifacts remain; rear pockets/cut are unknown and material is approximated. High prior + transfer looks better than raw reduced-resolution neural output, but does not yet satisfy fashion-photo references across diverse types. The two-item front experiment still takes over 30 s including shape transfer even after warm-up; rear is slower. We cannot assume the S23 or S26 Ultra can accelerate these weights. The test only covers one synthetic person and one combination; no jacket/dress/skirt/layering diversity claims.

## Actual web code fix
For the existing native single-front-top flow, the native result is now registered against the original source photograph's canonical stage. Reject incompatible source aspect ratio; do not jump to the original photo or reframe with new segmentation when the result arrives. Keep the existing registered preview during preparation. Guard stale async completion. This is separate from the experimental Python model and does not add a new native engine.

45 Node tests passed (including new incompatible-result aspect ratio test). Chromium actual stage/browser integration test with mock bridge and genuine local synthetic model image: original and native result share canvas 600 x 900, display 340 x 510, identical scale and position. Ten cached re-renders pass. This is a mock bridge test, NOT ten real neural inferences on an Android phone.

## Reproduction
Use only generated or explicitly authorized research fixtures. Python requires local dependencies and an external FASHN source checkout, weights and local parser exactly as in previous research report. The lab directory contains fixture197-{front,back}.jpg, fixture197-{tee,pants}.png, and local semantic maps under scan198/; browser-deps/node_modules has the Chromium binary helper, Playwright installed in NODE_PATH or normal project environment. Scripts serve only loopback and block remote browser resources.

- node make_refine_seed.cjs LAB front (or back) generates the actual existing stage's registration prior; only synthetic fixtures supported by the harness.
- python fashn_refine_probe.py LAB --view front --size 432 --steps 3 --start .7 --prune --tag highprior (or back).
- python shape_transfer_constrained.py LAB -highprior front (or back).
- python refine_eval.py LAB -highprior (add --back for estimated rear).
- node neural-frame-browser.cjs LAB is a mock native framing regression.
- Remaining experimental detail_fusion.py and shape_transfer.py preserve alternative algorithms for comparison.

The stable update manifest and Android build version were deliberately not changed. Before release, the priority is an independently validated mobile-accelerated neural pipeline and quality across diverse cuts, multiple layers and rapid switches, with real device tests. Do not equate adding model count or passing technical tests with passing the user's photographic quality gate.
