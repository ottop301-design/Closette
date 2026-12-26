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
