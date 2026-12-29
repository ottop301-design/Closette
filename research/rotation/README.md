# Connected 360° try-on research (29 December 2026)

Draft only. No APK, release, version bump or update feed. No personal
images or addresses were uploaded or used in the test fixtures.

## Changes
- Clip the current CC0-derived anatomical surface into a connected shirt
  and trousers shell, relax the underlying surface, project an eased
  fabric envelope, and remove only covered interior body faces. Front,
  back, shoulders, sleeves, hips and crotch no longer consist of
  intersecting disconnected tubes. Original wardrobe/photos unchanged.
- Atlas v7 records actual per-view availability and derives visual
  silhouette ratios for body length, sleeve length, trouser rise and
  taper. Rectifies photographed panels and puts independently fitted
  left/right trousers into a material atlas. Missing views use estimated
  fabric, with no mirrored logo. Explicitly label the estimate in app.
- A per-vertex material coordinate buffer is used by GLES/WebGL and
  the CPU rasterizer. Rotating does not redo geometry, segmentation, or
  image generation; three most recent geometry sets are cached in memory.
  Software rasterizer avoids per-pixel allocation and repeated mapping.
- Photo try-on separates pose caching from semantic processing. The
  mobile profile uses a low-resolution seed only for compatible original
  garment coverage, otherwise authentic cold FASHN generation; a failed
  registered seed in the native layer retries cold. No generated result
  is fabricated by showing the seed. FASHN remains local. The original
  body photo is clearly marked while computing.
- Recognize native transparent generated results and reuse their alpha.
  Stage the actual new outfit without overlaying the old image, redoing
  all parsing, or cropping it using the old outfit matte. If actual
  rear garment image missing, label a local fabric approximation instead
  of copying front graphics or claiming generative rear reconstruction.
- Exact-input bounded completed result cache; invalidated when photos
  change. Prepared and result caches remain entirely local.

## Tests
    node --test research/avatar-drape/avatar-drape.test.cjs research/shape/human-profile.test.cjs research/rotation/rotation.test.cjs research/rotation/photo-result.test.cjs

14 passing tests (last test uses synthetic native-like transparent
result and mocked pose; it is **not** an AI inference test).
Command python research/rotation/verify-shaders.py compiles and links the actual
GLES2 shader sources with Mesa. Chromium binary unavailable in executor;
no live browser/WebView test. Android native build/device run outstanding.

Command node research/rotation/material-preview.cjs uses @napi-rs/canvas and
synthetic original clothing fixtures, not user's photos. Eight physical
angles for each of three bodies (24 frames), plus missing-back test.
Initial anatomical wrapped shell CPU render with old per-pixel mapper:
37–108 ms/frame in one developer environment run; optimized panel mapper:
29–83 ms/frame in a separate run (24 samples each; medians approximately
64 and 39 ms, not controlled phone benchmark). Mesh generation about
0.1–0.22 s; atlas generation ~2.8 s for three synthetic atlas preparations.
No claim of NPU, device, or FASHN generation latency. Source silhouettes
and unknown texture sides are approximations, not true sewing patterns.

## Further research
- https://fashn.ai/research/vton-1-5 and
  https://huggingface.co/fashn-ai/fashn-vton-1.5: 972M parameters,
  Apache-2.0; model card ~5 s on H100, ~8 GB VRAM, known transition/body
  limitations. Local native sampler is much more constrained; direct
  mobile profile uses 9 transformer passes, warm start 2. Prefer safe warm
  start when compatible; measure cold and warm on S26/S23 before release.
- https://github.com/tmllab/2026_CVPR_Mobile-VTON: 415M parameters,
  CC BY-NC-SA 4.0, research code requires dense pose/conditioning and
  PC tooling; no verified Android-ready package or reliable user-case
  quality yet. Earlier tests had failures with trouser length.
- https://github.com/KiseKloset/DM-VTON: reported 23.3 ms on Tesla T4
  (not phone), academic-use/NC-SA restriction; no production import.
- https://humansensinglab.github.io/OmniFabric/ demonstrates single-image
  garment reconstruction with simulated textures and synthesized views.
  Investigate availability/licensing and small-device latency; hidden
  details are inferred, not recoverable ground truth.
- Future visual quality: use real sewing-pattern templates, local
  cloth simulation and collision constraints (GarmentCode), and a
  validated compact generative model on supported mobile GPU/NPU.
  The new wrapped shell is a material-mapped geometric approximation
  and not a physical garment drape simulator.

Release gate: new synthetic and consented on-device fixture tests for
tops/trousers (long-to-short, loose-to-tight, sleeves/necklines, patterns),
no exposed-body clipping through cloth, 360° texture stability, timings
on S26 Ultra and S23, clean data on Finja's installation and signed update
migration. User must approve publishing separately.
