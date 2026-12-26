# Local try-on engine staging (not released)

Closette's current geometric photo renderer is not a realistic try-on model. This
research directory is deliberately outside `web/`, the Android app and OTA package.
It implements a model-independent, entirely local coordination layer. It does
not add a generative model or modify the installed app.

## Contract
A future local native inference adapter must implement:
- `revision`: immutable version of model weights **and** pre/postprocessing.
- `supports(job)`: returns true *only* for genuinely supported views, garment
  combinations and layers. Reject unsupported outfits; do not silently omit items.
- `render(job, {signal, deadline, key})`: receives the complete ordered outfit
  and a person image, returns the final composited image, as PNG/JPEG/WebP Blob.
  Inference and image handling must stay on the phone (no network calls).
  Honor abort and deadline; an Android adapter must actually stop or finish its
  one running job before accepting the next. Use a worker/native background
  thread, not the UI thread.

The coordinator snapshots source images/settings, hashes actual bytes rather
than relying on item IDs, memoizes immutable blob hashes, and caches complete
outputs per view, ordered garment list, settings and engine revision. The
session-only LRU limits storage to 48 MiB and 48 rendered images. It never writes
photos to disk. A future persistent cache requires separate privacy and lifecycle
tests. Clear it on profile switch/deletion and clothing deletion. Keep normal
wardrobe storage unchanged. Stale render results cannot be accepted and only one
inference runs at a time even if a model ignores cancellation. The UI must check
`isCurrent(id)` before publishing a result, revoke replaced object URLs and
never present old output as the newly selected outfit.

Latest selection wins; a brief 90 ms settle interval avoids computing transient
selections. Budget: 9.7 s including hashing, wait, and inference, leaving 0.3 s
for display. On timeout, report an incomplete render, not a fake successful
result. A JS deadline is **not** a guarantee that a model stops promptly or that
the image is displayed under ten seconds, particularly if its thread blocks.
The native engine still needs genuine cancellation and device-side timing.

## Tests
```sh
node --test research/tryon/coordinator.test.mjs
```
Synthetic test Blob fixtures represent four layers, 30 swift selection changes,
front/back, cache invalidation, unsupported categories, deadlines and private
image clearing. They test orchestration, not visual fit or phone performance.

## Model research and release gates
The local laboratory ran the published MIRROR ORT weights with public test
photographs. Upper-body only, 192 × 256 synthesis, roughly 560 MB weights;
desktop 4-thread CPU test: 5.46 s including model loading, 0.75–0.80 s warm
upper-body switches. Not a production model (research/education license),
not a multi-garment or rear-view benchmark. No third-party weights, source
photos, generated images or private data are shipped here.

Before moving to main: verify rights for all runtime model assets; actual
local neural upper/lower/outerwear multi-layer generation; independent front
and rear quality; preserve faces, pose, design and lengths; validate visible
occlusion of layers and unsupported items; compare public test photos across
several poses and full outfits visually; measure cold/warm render latency,
memory, cancellation, thermal performance, and offline behavior on S26 Ultra
and S23. Success target: complete new outfit visible in under 10 seconds on
both devices, cached combinations almost instant. This remains unverified.
New native inference runtime requires a compatible signed APK; do not attempt
to deliver a native library or hundreds of MB of model weights through the
old 24 MiB web OTA. Existing data and updater must remain compatible.

## Local adapter benchmark (26 Dec 2026)

A research-only stdio adapter connected the above coordinator to the real
MIRROR model (fixed public front-view fixtures, two alternative tops). It
returned encoded full-picture PNGs; not synthetic test blobs.
- Cold process startup, model load, parsing and first composed image: 7.37 s.
- Warm requests: black 1.089 s, white 1.286 s (including settle interval, local
  IPC, image encoding and decoding into a Blob).
- Repeated requests: black 2.0 ms, white 0.8 ms, exact output hashes matched.
- Two inference calls total; two cache hits. Multi-garment and rear requests
  correctly returned unsupported. No Android device or screen-display timing.
- Visual inspection shows a shirt following the pose, but visible halos along
  silhouette, shirt edge and blurred arm details. Reject as release quality.
  This is evidence for workflow speed, **not** evidence of production-quality
  multi-garment generation.

## Stage 2: semantic masks, single-wearer extraction and protected compositing

Three **locally evaluated** ONNX research checkpoints:
- Xenova/segformer_b2_clothes (28.8 MB quantized): semantic top/pants/dress,
  arms, legs, head, shoes and accessories. Original model license labelled
  "other"; rights need review.
- faisal-shohag/fashn-human-parser-onnx (67 MB quantized): separates hands and
  torso as well. Model card notes non-commercial NVIDIA SegFormer license.
- HasanKabir23/Yolov26s-DeepFashion2 (11 MB): visible clothing instance masks,
  13 classes, including outerwear vs top. Hub card says Apache-2.0 but the
  exported ONNX metadata says Ultralytics AGPL-3.0. Treat as research only
  pending clarification (including dataset terms). No model redistribution.

Only model weights were downloaded; the inference adapters have no networking
code and verify exact SHA-256 files before loading. Test photos were the two
public FASHN sample pictures and 12 public human-parsing dataset *training*
samples (rows 60–71), plus the earlier synthesized image. These are exploratory
examples, **not an independent validation dataset or an accuracy claim**.

### Measured results on the local CPU test environment
- Both parsers ran on all 15 examples. FASHN parser warm image latency
  about 0.76–1.30 s, segmentation only; SegFormer about 0.61–1.74 s.
- Instance masks were decoded from actual ONNX output, not fake fixtures.
  FASHN semantic masks and instance masks combined to produce separate
  proposed transparent visible items (tops, pants, shoes, hat, belt; on
  other photos outerwear, skirts/dresses, scarves and bags).
  Duplicate proposals are combined; ambiguous overlaps are not duplicated.
  Incomplete masks, uncertain categories and hidden parts still require
  user review. The models sometimes mistake shorts/leggings, coats/dresses,
  underlayers and accessories; no unseen side or cloth is reconstructed.
- The standalone hash-verified local extraction CLI produced five visible
  proposed pieces from one public outfit. Cold total 5.03 s, including 2.97 s
  model initialization; semantic 1.69 s; instance 0.153 s. Trousers had a
  review flag, not a perfect cutout. No Android device measurement.
- The previous real MIRROR-generated top showed changes outside the garment.
  The semantic compositor retained **every pixel** classified by FASHN as
  face, hair, hand, hat, pants, shoe or bag in that source fixture (4,194
  such pixels differed in the prior synthesized result; zero after the
  compositor). Similar SegFormer test: 4,573 to zero. This is measured
  mask-based preservation, not proof of correct semantic labels or realism.
  Visual review: cleaner hat/hands/background, shirt edges still imperfect.
- Real MIRROR+FASHN compositor integrated with the coordinator: cold 13.37 s,
  warm top requests 2.64/2.25 s; cache 0.4/0.5 ms. Parallel session setup
  reduced cold to 12.51 s; warm 2.31/2.48 s; cache 4.9/4.0 ms.
  Full image generation and PNG IPC measured, not actual phone display.
  **Cold time still misses 10 s; rear, pants generation and combined outfits
  still unsupported.** No update or APK release. A segmentation model is
  not a try-on model. The two-part compositor unit test uses synthetic
  candidates, not a learned two-garment renderer.

### Reproduce (desktop local research only)
Install the packages listed in `requirements.txt` in an isolated environment.
Manually obtain the permitted research model files, storing them outside the
repository under the filenames in `local_models.py`. The loader checks exact
hashes, no automatic downloads. Sources:
- https://huggingface.co/Xenova/segformer_b2_clothes/tree/main/onnx
- https://huggingface.co/faisal-shohag/fashn-human-parser-onnx/tree/main/onnx
- https://huggingface.co/HasanKabir23/Yolov26s-DeepFashion2/tree/670bd8b4a9a94c687c85df0b1376497c40a3759b

```sh
python -m unittest -v test_semantic_composite.py test_instance_proposals.py
node --test coordinator.test.mjs
python scan_local.py --models /local/model-directory --image /local/public-example.jpg --output /local/new-results
```

All test photos, weights, cached results and generated cutouts are excluded
from Git. The CLI is for one wearer per image. Photos remain local.
The composition algorithm requires a separately generated, same-view,
same-pose candidate image; preserves different categories rather than
automatically replacing/removing them. It will reject a misplaced candidate
and cannot fix texture hallucinations or hidden clothing by itself.
Next release gate remains an actually tested on-device multi-category
renderer, including distinct rear-view images, rights clearance, and real
device quality/latency tests. Do not equate these preprocessing tests with
completed virtual try-on.

## Stage 3 — native Android laboratory (staging branch only)

The `research/vton-offline` branch adds a non-exported `AiLabActivity` reachable
from the profile on an internal build. It uses ONNX Runtime Android 1.22.0 on
a serial background worker. It imports only known exact model files from a
user-selected local document, enforces size and SHA-256, stores the model
under the app's no-backup directory, and does not send anything over a network.
No third-party research weights or user photos are bundled. Users may remove
the imported models. The tested research model licenses still need review
before any normal app release. The "KI-Laufzeit testen" action executes a
tiny original ONNX Add graph, not a clothing model.

A user can select a single-person outfit photo, locally run the FASHN or
SegFormer semantic parser, inspect an overlay and separate visible transparent
top/pants/skirt/dress/shoes/accessories in memory, and see measured elapsed time.
No wardrobe write, no new fitting claim. The optional instance checkpoint is imported and executed locally to propose visibly separate jackets and tops; overlapping or incomplete masks require review. Same-class layers remain ambiguous without distinct instance evidence. Native image preprocessing uses
Android bitmap bilinear scaling (differs from Python FASHN Lanczos).
No generative model integrated yet, no multi-garment or rear fit.

The APK lab build is intentionally separate from stable OTA publication.
VersionCode 193, Android versionName 1.9.3-lab; web remains 1.9.2.
Application ID, origin, database schema, existing camera/gallery and existing
update endpoint remain unchanged. Actual upgrade data preservation still
requires same signature and device test. The lab workflow runs Java unit tests
and validates an unsigned APK with ARM64 runtime. No automatic release/OTA
publication. A future stable version must not ship unlicensed model assets.

## Stage 4 — actual neural upper-body rendering on the Java inference path

`MirrorTryOn.java` runs the three original MIRROR ORT graphs (parsing, clothing
warping, neural image synthesis) on the same ONNX Runtime Java API used by
Android. The input is a single clothed person photo and a single top (worn
photo parsed using FASHN, or previously isolated transparent garment PNG).
Letterbox, garment mask, and normalized tensors are computed locally. An
independent FASHN semantic re-parse gates the output; face, hair, hands,
original pants and shoes are protected. The conservative short-sleeve
experiment intentionally does not extend into original arms/background, and
rejects disconnected candidates. Dark-shirt rim correction only targets bright
edge leakage, not logos inside the garment. This is not a size recommendation.

The native lab supports local person selection followed by repeated top changes;
it retains the prepared person only in RAM, clears it when models change or the
activity closes, and shows model initialization and render durations separately.
No network calls, file uploads, or wardrobe changes in the lab. The exact
560 MB MIRROR graph files and the 66.8 MB FASHN parser must be independently
obtained and imported. Original MIRROR research: https://github.com/Ds-Kang/MIRROR
(research/education license, not a production distribution grant). The original
checkpoint and FASHN/NVIDIA terms remain constraints on distribution.

The Java implementation is exercised on public demo photos with ONNX Runtime
1.22.0 desktop CPU, unrelated to user/customer photos. The Android branch does
not include these photos or weights. The workflow builds an unsigned isolated
version 1.9.4-lab (194), keeps web version 1.9.2, and does not change `main` or
the web updater. Real phone latency and visual quality remain release gates;
no multi-garment, lower-body, outerwear layering or rear-view synthesis yet.

Desktop Java benchmark (same graph API, public demo person and black/white short
sleeve tops): 23.06 s cold including both garment preparations, warm black 3.18 s,
warm white 3.50 s. Repeated black output was byte-identical; 46,407 pixels changed,
zero pixels outside protected semantic classes changed. Visual review shows
improved dark edges but still visible artifacts near the hem and at occlusions;
not a production quality pass. No Android performance claim. Local preview
cache is SHA-256 keyed by decoded clothing image contents, six entries/24 MiB
maximum, emptied on person/model change or closing. No personal data in Git.

## Stage 5 — integrated research preview in Outfit Studio (1.9.5-beta)

The 1.9.4 lab was not connected to the studio. Version 1.9.5 replaces the legacy
own-photo overlay in the **actual studio** with the native ORT path. The web
controller sends exactly one supported front-view T-shirt and the selected local
reference photo to the native JS bridge. It rejects rear, pants, and multi-item
jobs before inference, without silently falling back to the old geometry.
An unmodified source is labelled Original; a successful image is labelled KI.
The existing outfit board, saved outfits, 3D preview, and IndexedDB schema remain
compatible. A separate clothed reference can be stored without replacing the body
photos. Native and web versions are both displayed in Profile. The new APK is
necessary because 1.9.4 lacks this JNI/Java bridge.

The setup UI offers a user-confirmed one-time ~627 MB download of the four exact
research model files directly from their original public sources, not from a
Closette server. HTTPS GET only, restricted redirect hosts, byte count and SHA-256
verification before installation in no-backup storage. No model weights bundled,
no user photos passed to the downloader. Manual multi-file import remains
available. These are private research checkpoints; no production distribution
claim. Native preview jobs are serialized with a single replaceable pending job,
version/epoch checks at native and web boundaries, and a bounded session cache.

No new neural bottoms, side/rear or layered renderer in this stage. The previous
Java desktop benchmark demonstrates real single-top inference but not production
quality or actual Android latency. This branch is still a private-user beta;
do not push it as a stable update for other devices without confirmation and
quality/device verification.
