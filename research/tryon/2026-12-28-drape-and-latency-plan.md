# Closette development checkpoint (28–29 December 2026)

NOT A RELEASE. Work on a separate development branch, based on 1.19.0.
No APK, version change, model pack or update feed. Only synthetic tests;
no owner or Finja photos sent externally.

The first development workspace reset before the commit. This checkpoint
recreates core geometry/material/token/crop/cache modifications from the
recorded test work. It requires fresh verification before release. Earlier
render captures are preserved separately as a private comparison image.

## Changes
- Smooth neutral showroom mannequin head; open collar, cuffs and hem;
  looser torso, longer shirt; connected trousers with separate legs and
  shared crotch instead of overlapping caps. Material atlas v6 separates
  sleeves and torso, excludes photographed collar, estimates unobserved
  views without duplicating graphics; unverified opaque image not
  projected. Original wardrobe/photos remain intact.
- Recognize explicitly named tank top even under sweatshirt category.
  Angle label no longer covers shoes.
- FASHN warm-start refinement: keep detail/contrast patches, alpha edges,
  central chest and sparse material/background; person tokens unchanged.
  Fallback to baseline if reduction <5%. Reuse same input allocations.
- Include full registered editable mask in the generator crop, preventing
  truncated new hems/sleeves. Exact-image session-only body semantic
  map cache avoids re-parsing unchanged person, defensive copies, 8 MiB
  bound; new generated result cache namespace. Stage duration diagnostics.

## Previous experimental results (desktop, not phone)
Actual FASHN BF16 CPU reference model, same two conditional steps, seed,
registered warm start (.65), identical input and quality checks:
| Synthetic fixture | Old garment tokens | New | Baseline steps | Adaptive steps |
|---|---:|---:|---:|---:|
| Navy tee | 1151 | 927 | 16.35 s | 14.68 s |
| Full-length jogging trousers | 1731 | 1567 | 14.38 s | 11.90 s |
| Sum | | | 30.73 s | 26.58 s |

About 10% and 17% faster generator steps, 13.5% combined. Two cases only,
no Android performance claim. Both passed semantic review; reference Java
token selections matched exactly. Images looked similar, not proven general
improvement. Earlier .48 warm-start experiment also passed for tee but not
adopted. The earlier workspace passed 32 JS checks and 31 pure Java unit
checks (using test stubs), including geometry/atlas checks, crop containment,
adaptive tokens and exact-image body cache. Rendered synthetic four-view
male and female software-3D previews; no actual Android/WebGL test. This
recovered branch preserves core logic; not all earlier test files or minor
lighting changes could be recovered. Re-run regression tests on this branch.

## Research and next decision
- FASHN v1.5 model card https://huggingface.co/fashn-ai/fashn-vton-1.5
  Apache-2.0, known lingering fabric on long-to-short and bulky-to-slim
  changes; dedicated GPU recommended. Keep real local model and quality gate.
- Mobile-VTON https://zhenchenwan.github.io/Mobile-VTON/ 415M parameters;
  CVPR supplementary reports ~80 s per full-res image on Xiaomi 17 Pro Max
  NPU (not Samsung) https://openaccess.thecvf.com/content/CVPR2026/supplemental/Wan_Mobile-VTON_High-Fidelity_On-Device_CVPR_2026_supplemental.pdf .
  Prior Closette test turned trousers into shorts; do not replace yet.
- FastFit https://github.com/Zheng-Chong/FastFit simultaneous references
  and KV cache; https://github.com/Zheng-Chong/FastFit/blob/main/LICENSE.md
  restricts model to noncommercial/nonproduction uses; no production import.
- DM-VTON academic-only lightweight preview, T4 results not phone results.
- GarmentCode https://github.com/maria-korosteleva/GarmentCode MIT code;
  https://arxiv.org/abs/2405.17609 3D sewing patterns and XPBD physics drape.
  Best future 3D approach: original/licensed templates with different
  ease, materials and sizes, offline collision-resolved mesh generation and
  local interpolation. Current analytic shapes do not simulate actual
  fabric weight/stiffness or determine unseen seams from one photo.
- ONNX Runtime QNN https://onnxruntime.ai/docs/execution-providers/QNN-ExecutionProvider.html
  evaluate quantized fixed-shape models and ARM/XNNPACK on actual hardware.
  No guarantees of NPU support or speed; calibrate and compare output.

Before release, verify S26 and S23 speed on cold/warm runs (stage durations,
peak memory), 3D front/side/back and various categories, actual front/back
photos long-to-short / slim / loose / logo / trouser lengths, preserving
identity and body. Existing signature/package/update migration stays intact.
Finja installs a clean app with no personal assets, only when owner approves.
