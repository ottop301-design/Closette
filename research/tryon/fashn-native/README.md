# Quality-first generative try-on (research, not an Android release)

## Why this engine
The existing Closette geometric render cannot synthesize realistic garment
volume, overlap, seams or cuff contact. This research path uses actual FASHN
VTON v1.5 trained weights in their native 864 × 576 pixel space, starting the
entire editable area from noise. No old geometric output or pasted garment
is used as an image seed. The source photograph is projected outside the
region during denoising and copied back outside the edit mask. This preserves
identity and pose outside the generated garment region.

The upstream PyTorch source revision and weight hash are in `weights.json`.
The original upstream implementation recommends 20/30/50 inference steps.
The CPU experiments use 10 steps, reduced reference/background token counts
and early-only classifier-free guidance. This is explicitly experimental;
it is not equivalent to the full upstream configuration or to phone inference.

## Privacy and inputs
Run in an offline environment. The runner installs a Python network audit
hook before imports, sets Hugging Face offline mode, bypasses the ONNX Runtime
pose loader entirely and takes already available local segmentation and pose
data. It uses no remote inference API. Do not copy model weights, user
photographs or personal wardrobe data into Git. The only test person and
garment used for the reported renders are synthetic fixtures. An Android
deployment still needs an independent network/privacy check including native
runtime telemetry. No Android acceleration benchmark or distribution-rights
verification has been performed.

The `input_contract.py` adapter maps existing 33-point MediaPipe pose
landmarks to the model's DWPose layout and fails when required body points are
not visible. It supports bottoms, tops and one-piece clothing categories in
preparation; only bottoms have been run through the new full sampler so far.
It preserves local source pixels under hands, face, hair and footwear as
appropriate to each category. The waist hint is a model-conditioning cue:
it keeps upper-hip anatomy from the original photo visible in conditioning,
but those output pixels remain part of the entirely regenerated edit zone.

## Running with local files
Python 3.11/3.12, CPU Torch 2.8, matching torchvision, NumPy 1.26,
OpenCV, Pillow, einops, timm, safetensors, matplotlib, fashn-human-parser.
Install compatible dependencies in a dedicated environment before inference;
obtain the upstream files manually from the pinned public sources. The
runner verifies the exact checkpoint size and SHA before loading it.

```bash
python probe.py --upstream /local/fashn-vton-1.5 \
  --weights /local/weights/model.safetensors \
  --person /local/person.jpg --garment /local/cutout.png \
  --labels /local/person-labels.npy --pose /local/mediapipe-pose.json \
  --category bottoms --steps 10 --compact-reference --cfg-steps 5 \
  --waist-hint --out /local/empty-experiment-folder
```

The pose file is a JSON array with 33 [normalized x, normalized y, visibility]
triples in MediaPipe order. Parser labels must be at actual input image
resolution. A cropped, RGBA wardrobe garment is recommended. The reference
garment is never stretched across the person; the model sees the reference
photograph with aspect-preserving placement. Use `--prepare-only` to verify
mask and pose without model inference. Use `--fixtures /local/synthetic` for
the existing internal local test files. Default sampling is 20 steps with
CFG until the last step; --full retains all tokens and is much more expensive.
Outputs (including any intermediate denoising previews) are **research only**,
not automatically approved results. `evaluate.py` runs the real local FASHN
parser on candidate outputs and checks length, waist position and coarse
garment color; manual visual assessment remains mandatory.

## Quality-first application orchestration
`../coordinator.mjs` now supports a distinct quality-first inference mode,
up to 90 seconds per uncached job, separate content-addressed cache keys,
single serial inference and real per-step progress. The production/fast mode
keeps its existing deadline. Older work cannot update a newer selection.
`../release-gate.mjs --quality-first` allows 90 seconds instead of 15 for
fresh generations while preserving all visual, device and rights checks;
seams, cuffs, proper length, texture/prints and halos have explicit criteria.
Fast cached switching is still required. This is research orchestration, not
wired into the shipped app until an actual Android backend exists.

The existing web app already stores front/back photos, extracted pieces and
category information. Android has a local semantic parser and the web app
has on-device MediaPipe landmarks. A production integration would map these
directly to the new input contract rather than requiring users to photograph
their wardrobe again. A verified mobile graph, memory test, measured inference
on both Galaxy S23 and S26 Ultra, sequential outfit composition and broader
visual review are mandatory before release. Never silently present the old
2D warp as a successful photorealistic try-on.

## Real experiment results
See `results.json`. All timings are from this desktop CPU, **not Android**.

- Baseline native run (10 steps): 249.71 s CPU. Full-length pants ratio 0.9489
  (previous Mobile-VTON reduced-resolution trial: 0.4429), but shirt extends
  into the waist, failing waistband registration (+0.1016 of image height).
- Upper-hip conditioning cue (same seed and 10-step configuration): 296.72 s
  CPU. Length ratio 0.9494 and measured waistband shift 0.0, but the model
  invented green/gray patches and navy fabric. The newly added chroma-variation
  check rejects the actual output (reference chroma span 3.61 vs output 19.70).
- Unchanged pixels outside the edit mask were verified exactly in both runs.
  Neither passed manual visual review. The optional localized tone correction
  has only unit-test coverage and is never applied to a failed geometry or
  patch gate. It was not applied to either failed render.
- 110 JavaScript regression tests and 15 new Python tests passed. Top-category
  input preparation was exercised; no full top render was attempted.
- Upstream model card identifies the model as Apache-2.0, but this research
  does not certify all third-party dependencies and distribution rights.
  Published full settings are recommended for a future controlled GPU test
  of synthetic fixtures; the mobile acceleration/quantization route remains
  unverified. No OTA, APK, or main-branch change.

## Pinned quality reference, corrected upper-body status (2026-12-27)

The user clarified that **the trousers are good, but the prior top is not the
reference**: the tee was much too wide and too long in the sleeves. The
older combined benchmark remains historical evidence, not visual approval.
The original supplied fashion photographs show regular shoulder placement,
short sleeves ending well above the elbows, natural torso ease, a hip-length
hem and realistic cloth fall. They were reviewed locally and are not added
to Git or sent to inference services.

[quality-profile.json](quality-profile.json) now pins the accepted trousers
only and records the rejected upper baseline. It also specifies separate
experimental body-relative regular-fit tee and crewneck sweatshirt recipes.
The native upper focus increases actual learned pixels on the chest and
sleeves, then recomposes in the exact original photo coordinates. Only
the allowed garment region is regenerated; existing trousers and protected
body pixels remain exact. The same model receives the actual garment photo,
actual photographed body pose and neutralized old-shirt shape as conditioning.
None of these cues is used as the final generated garment. The visual fit
prior is not real garment size in centimeters, and is currently limited to
standing near-front relaxed poses.

Run the reproducible local reference recipe (research only):

```bash
python run_quality.py --upstream /local/fashn-vton-1.5 \
  --weights /local/weights/model.safetensors --parser /local/parser \
  --person /local/person.png --labels /local/person-labels.npy \
  --pose /local/pose.json --pants /local/joggers.png \
  --shirt /local/tee.png --out /local/empty-quality-run
```

The runner only selects a geometry/color-checked stage, never the last file
simply because it exists. It runs the bounded waistband repair only when
the actual semantic checks identify that specific defect with otherwise
valid long legs; an unrelated defect cannot trigger this repair. The
validated pants pixels are protected when calculating the next top. These
are local research artifacts: `quality-report.json` never claims a
production-ready result, and a failed requested layer is not silently
replaced with the previous partial outfit. Use the existing complete-result
cache design after a verified mobile backend is available. The optional sweatshirt input replaces the tee input; simultaneous upper layering is intentionally unsupported until tested. The sweatshirt requires real forearm coverage while preserving original hands; the tee has distinct upper-arm cuff-length and torso-width checks.

The trousers recipe is unchanged; the old oversized-top geometry is no longer the default. The new upper recipes require category-specific fit evidence before a research candidate can be selected. `--experimental-shirt-refinement` tests bounded torso textile
detail, localized source-ink registration that removes ghosted AI strokes,
disocclusion fringe cleanup, and a narrow shirt-to-waist contact correction.
The latter never changes existing trousers. These operations are not a
substitute for a new learned geometry pass. Large/colored prints, ambiguous
or patterned textiles and wider gaps fail closed or retain the learned
result. A separate `probe.py --bounded-top-context` experiment limits the
official edit area to the current short-sleeve garment/arm/torso envelope
for complex backgrounds. It is not silently applied to the accepted recipe;
the on-device quality and broader clothes/body evidence remain outstanding.

## Reference-guided localized hem experiment (fit v3)

The user marked the tighter tee as better, not perfect. No upper image is an
approved reference. Keep the accepted trousers untouched; front-facing regular
fits in the original reference images remain the visual target.

The first learned regular sweatshirt and its full-noise local repair both
failed because the lower torso contained invented fabric/color. The new
optional `--reference-hem-seed-time 0.62` is distinct from full-noise generation:
it registers the visible central bottom panel of the actual solid flat-lay
reference to the photographed torso, using that panel only as a **noised
initialisation and conditioning cue** within the bounded repair. The final
repair still runs the actual learned sampler and restores known original
protected pixels. Full-noise initial inference remains unchanged. This option
refuses ambiguous or multicolor reference registration, does not support
cropped/fashion-fit or layered garments, and is not a physical sizing method.

`run_quality.py` will only try this repair when the previous sweatshirt has a
localized lower torso defect, plausible sleeve/torso fit, and exact protected
pixels. Only a successful re-parse and fit/color/coverage validation can select
the repair. The `finish_fit.py --repair-continuity` option dampens excessive
fine-scale contrast at the repaired join, only after the garment passed the
actual gates. It does not cover missing fabric or replace seams. `cuff-matte`
uses observed fabric and adjacent original skin to suppress unnatural color
fringing on dark solid sleeves; every automatic fit/color gate is rechecked.

The results are recorded in `upper-fit-v3-results.json`. This is a local CPU
research result and no Android integration, phone runtime, distribution
readiness, broader clothing validation or user approval is claimed.
