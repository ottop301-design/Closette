# Reference-quality hold — 2026-12-27

**Status: HOLD.** The current production update stays at 1.10.0-beta. This is a research commit, not an update notification or release. The user supplied photographic references for fit and asked that the next update meet that standard. Technical rendering success alone is not sufficient.

## App changes
- A canonical 600 × 900 studio frame, neutral white background and soft ground shadow. Center by the detected full-person bounds while keeping aspect ratio. Fit to at most 88% of frame height and 86% of frame width; feet land on 94% of frame height. Front and back no longer jump as source photos have different framing.
- The person, generated garment layer, and drag coordinates use the same transform. Mobile display uses a fixed 2:3 stage. This does not undo the optical perspective of a camera positioned too low. Updated photo instructions recommend a level 1× camera near mid-body height with adequate distance.
- Existing avatar, wardrobe, persisted outfit, and updater versions are unchanged.
- Browser smoke test on synthetic front/back full-body photo and navy tee + gray joggers: 600 × 900 backing, 340 × 510 viewport, 393 px page width with no horizontal scrolling. Both views render, empty state restores clean photo. Visual review: stage improves; garment fit remains visibly artificial.
- All 40 existing Node tests and 4 release gate tests pass. No tested Samsung device in this environment.

## Learned model experiments (actual inference, not model count)
All local input pictures were generated test fixtures or public Fashionpedia examples. Network socket audit hook installed before PyTorch model imports. No user identity, real user photo, account or location information used or committed. No checkpoint redistribution.

| Experiment | Actual runs | Measured local CPU time (warm) | Result |
| --- | ---: | --- | --- |
| DM-VTON official checkpoints, CPU correlation implementation, 192 × 256 | 6 combinations (front/back, 3 framings) + 6 reruns | 0.466–1.081 s first batch | Top changes, but loss of clothing/body in some full-length images and unstable sleeves. Front logo on rear. Not suitable as a rear or lower-body model. |
| DM-VTON high-res original fabric flow compositing | 2 | 0.626–1.133 s | Original fabric detail improved, but collar/cuff artifacts and old garment leakage remain. |
| DM-VTON on public Fashionpedia body/pose diversity | 9 inference, 3 unsuitable inputs skipped | 0.466–0.849 s | Some strong failures on angled bodies, arms and complex designs. Not a visual pass. |
| FASHN v1.5 reduced-res experimental sampler (432 × 288, BF16, 8 conditional-only steps) | 2 sequential pieces | 100.03 s bottoms; 65.93 s top | Material/shape distortions. Speed target not met; altered sampler is not representative of official full-quality inference. |
| Official hosted FASHN public comparison (synthetic person and synthetic jogger only; 30 steps) | 1 | Not measured reliably | The long jogger became shorts. No integration into app. A follow-up test was blocked by the privacy guard; no further external transmission attempted. |

DM-VTON source: https://github.com/KiseKloset/DM-VTON (academic-only CC BY-NC-SA 4.0).
Weights SHA-256:
- generator: `3147a3731e5fc18c473f563a4d896a5ddf620f0a7f293b8fbda3069a76e8e6f7`
- warp: `0e2fb5220f0e6829a17de8894c56b09463e08f279aa4ac410bf808bc6287b74e`

FASHN source: https://github.com/fashn-AI/fashn-vton-1.5. Official public demo only used with wholly synthetic inputs; this is NOT a proposed personal-photo API. Model assets and generated test images remain outside the repository. No new model has passed evaluation for inclusion in the APK.

### Reproduce local probes
`dmvton_probe.py CHECKOUT FIXTURES OUTPUT --mode standard|detail|diversity` requires upstream DM-VTON, torch, numpy, Pillow; detail mode also needs OpenCV. Place official checkpoint files at CHECKOUT/weights/{warp,gen}.pt; validate checksums. FIXTURES holds generated `fixture197-front.jpg`, `fixture197-back.jpg` (766 × 1024), transparent `fixture197-tee.png`, and optionally label maps in `scan198/` (fixture197-front.bin 748 × 1000 and public fixture indices 60–71 in the existing scan format). The standard-mode probe was rerun from this checked-in CLI, all 6 variants completed. The detail/diversity modes preserve the same tested experimental algorithm; their original harness executed successfully. Do not send actual user profile photos to these research scripts.

`fashn_fast_probe.py LAB` requires the existing external FASHN source import path, torch, OpenCV, ONNX Runtime, NumPy, Pillow, official local weights under LAB/fashn-weights, local parser/labels and generated fixtures. It is an experimental acceleration with no quality claim, not intended for deployment.

## Next release gate
`node release-gate.mjs REVIEW.json` requires independently reviewed evidence on Galaxy S23 and S26 Ultra, three distinct fixtures per scenario, at most 15 seconds per operation, ten rapid changes, privacy and distribution rights corroborated. The tool does not automatically judge photorealism; reviewers must inspect the generated pixels. Current evidence cannot pass it. The tests for the gate use fictional records only, not device results. The gate is an explicit research checklist, not yet wired to main publishing.

Required: shirts, trousers, shorts, jackets, dresses, skirts, layered outfits/more than two pieces, photographed vs clearly labelled estimated back, accurate extraction both worn and flat, framing, avatar and repeated changes. Exact logo, type, print and cloth detail, untouched face/anatomy, natural sleeves, hems and folds. No invisible fallback to pasted shapes. A rear view not photographed is an estimate, never a factual reconstruction. No external personal-photo processing. The most useful future model investigation is mobile-optimized neural try-on with real device acceleration; no verified under-15-second high-quality result yet. Do not equate synthetic benchmark timing with actual phone performance.
