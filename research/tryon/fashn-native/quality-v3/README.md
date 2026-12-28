# Integrated registered-state refinement (1.14.0 test)

New native REFINE schedule: t=0.60, 0.7333333, 0.8666667, 1.0.
Three conditional model passes (87 block units) rather than the old mobile
six steps / nine conditional and unconditional passes (261 units).
All neural layers and public pinned FASHN weights remain unchanged.
The registered transparent garment layer is prepared locally from the selected
wardrobe photograph and used ONLY to initialise noisy model state. Conditioning
remains the original photo; every finished result must pass the native semantic
review. Pixels outside the binary edit region remain unchanged by the solver.
Seed aspect, coverage and clipping are checked before opening any model blocks.
Invalid seed or failed image quality must not return a raw layer or silently
start a long fallback. HD remains separately selectable. Prior seed fingerprint
is included in request equality and the private v3 cache key, which prevents
reuse of older results. No Internet permission, no upload, no new model files.

## Actual two garment fixture, synthetic previously clothed adult
Java preparation, native seed registration, native mask, exact Java RNG and
token selection, offline BF16 PyTorch execution of original FASHN weights and
the REFINE schedule, local full-precision FASHN parser and Java restore/review.
Output of pants pass is the input of shirt pass; reviewed labels are carried
through using original values for untouched pixels.

| Step | Model seconds | Semantic review |
|---|---:|---|
| Joggers | 37.58 | pass |
| T-shirt on generated joggers | 57.68 | pass |
| Total model only | 95.26 | both pass |
| End-to-end desktop reference including two model starts, parsing, IO | 128 | both pass |

Visual inspection: continuous dark crew neck, sleeves on shoulders, no
visible old shirt/shorts, separated legs and natural folds, visible drawstrings,
face/hands/shoes preserved. Still imperfect: small logo soft, shoulder edges a
little rough, fabric and cuffs could be more detailed. The complete result is
not a guarantee for bare-torso, rear, patterned garments, different bodies
or Android performance. The source and result are artificial fixture images;
no personal photo is included or transmitted. Android uses a different runtime
and a quantized parser, so the end-to-end desktop test is not runtime parity.

To reproduce use the Java Probe in this folder with the same arguments as
quality-v2, plus registered transparent prior file after kind. Export inputs
and seed.bin, then execute quality-v2/probe.py OUTDIR CATEGORY 3 .60 with
FASHN_LOCAL_LAB pointing at the offline checkout and weights. Restore by
adding warm-output.bin; parse the restoration using quality-v2/parse.py;
then pass restored.labels.bin to the Probe (writes reviewed-full.png,
reviewed-labels.bin, reviewed-cutout.png). Feed reviewed-full.png and
reviewed-labels.bin to the next garment preparation. The actual tests used
local artificial fixtures from quality-v2 and registered RGBA layers, not a
user photo. Local model runtime, not APK timing. No photos or model binaries
committed.
