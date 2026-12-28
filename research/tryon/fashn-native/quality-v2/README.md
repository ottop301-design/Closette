# Quality v2 — controlled research, not a released APK

The installed APK produced missing upper-chest coverage and visible base
clothes. This revision removes the flat torso cutoff and artificial gray/color
conditioning, admits controlled collar/waist overlap, limits deep leg-gap and
ankle edits, and projects a binary native edit mask, applying feather only on
restoration. A conservative semantic/color review checks central chest and
each leg independently. Prior result keys are invalidated; no old result can be
presented as v2. Model weights and no-INTERNET manifest are unchanged.

## Tested offline on an artificial adult, not a user's image

Native 864x576, actual FASHN v1.5 public weights, torch BF16 reference,
eight CPU threads, exact Java-prepared tensors and selected patch IDs, fixed
Java seed 42. Preparation/restore and quality review used actual Java source.
For review a local full precision PyTorch FASHN human parser was used, not
the Android mobile quantized one. No network or personal data in the probe.

| Test (single garment) | Model steps / CFG | Model steps total | Review |
|---|---:|---:|---|
| T-shirt, cold v2 | 6 / 3 | 113.52 s | pass |
| T-shirt, registered shape start t=.60 | 3 / 0 | 35.72 s | pass |
| Joggers, registered shape start t=.60 | 3 / 0 | 40.49 s | pass |

The warm start is a *research-only alternative*, NOT wired into Android.
6 cold steps vs 3 warm steps use the same model/checkpoint and fixture for
the shirt; ~3.18x less model time in this experiment, not a phone speed claim.
Warm refinement preserves more of the original texture and fabric folds,
although some shoulder edges are rough and the inscription is still imperfect.
Cold refinement has smoother curves but overly flat fabric, a distorted
small logo and unreviewed background halos. The pants warm test retains
separated legs and drape, but some ankle detail is soft and the cuffs are not
fully reproduced. Tests run on front-view, previously clothed artificial adult,
each garment separately. Not yet verified on a bare torso, full two-item
generation, rear view, different bodies, or actual Android device. The
semantic review is not a substitute for visual fidelity. Do not release
an APK on these results alone.

## Reproduce with local files
Use local-only synthetic fixtures, no real person images in this probe.
Set FASHN_LOCAL_LAB to an offline folder containing the upstream checkout
at fashn/src/fashn_vton, weights/model.safetensors and parser/.
Probe.java consumes a base image, RGBA product, big-endian int32
semantic raster, whitespace-separated 33x3 normalized pose, output dir,
and kind (1=tee, 2=pants, 3=long sleeves). Compile it against the actual
FashnPhotoPrepare and FashnSamplingCore Java sources and a desktop-only
MirrorTryOn.Image/sample/blend extraction (these are pure Java methods;
no Android or ORT needed). It emits model inputs and patch IDs.
Run python probe.py OUTDIR CATEGORY 6. For warm research use
python probe.py OUTDIR CATEGORY 3 .60 with pre-registered synthetic
seed.bin (CHW float32 big-endian, same frame, range [-1,1]). The script uses
the original weights unchanged and projects protected pixels. Use the same
Probe.java arguments plus output.bin to restore; run parse.py on the
restored result and supply the resulting .labels.bin and output basename
to Probe.java for review/cutout.

Fixture hashes (local generated test material, no personal photos):
- base a8b61477475005e7806acbaf5f54c6b498fe7d1e5b73f044f8af9c15880bf8cf
- tee 5b8a0435d58565a50b87592a71792b96b6ea26aa51e643d7473a150a92e20485
- label numpy file 2505730822a8fca7a8b0d66d1a1f04c2c5faf95fa86ac1c02ade76966b90e97c
- pose JSON 207495a3ce7b14519d929b3a3649670206b5a341f3c8bae44161b1a9ddf3bcd1
- registered tee seed 602e1ed4949ca9acab2e016bb90904aa90b9e7cb38673aba6fb6798023862331

Five local JVM tests for identity protection, collar/waist, lower gap/feet,
short sleeves, unchanged conditioning, binary edit and rejection of
incorrect dark torso color all passed. A full Android CI build is separate.
