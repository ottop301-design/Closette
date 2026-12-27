# Continuous textile registration and cropped learned refinement
2026-12-27. Research only; do not publish an APK or advance the OTA manifest.

## Actual code changes
- Replace the overlapping triangle painter with single-write inverse row-band sampling, premultiplied-alpha bilinear interpolation and one exterior mask. Prevent strip junctions from accumulating opacity or hidden cutout RGB from darkening fabric borders.
- For compatible, confidently segmented frontal/rear T-shirts, transfer one connected photographed textile rather than duplicating separate sleeve pieces; bounded light correction and explicit occlusion. Independently register waist, crotch and each trouser leg, using measured taper/width from the photographed garment instead of a fixed jogger silhouette. Preserve source texture, seams, logos and real rear photo if provided. Estimated backs remain labeled estimates.
- Suppress some low-frequency flat-lay shadowing while protecting alpha and fine print. No fabric physics or recovery of material not photographed.
- Show a stable, registered white studio stage before a fit arrives; mark cases with substantial visible old garment labels as partial. Do not pretend that covered skin can be reconstructed by texture transfer. Outerwear intentionally worn over a tee remains allowed.

## Browser verification (local Chromium)
Same synthetic adult and two generated clothing cutouts as prior work; plus three previously used public research pose fixtures from the existing local scan set. The native semantic map bridge is simulated using real earlier local parser maps. Real MediaPipe landmark detection and actual canvas rendering run in the browser; requests outside loopback/data are blocked. No user photos, names, locations or other private information are included.

| Fixture | Prior render | New render | New stage | New cached render | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Synthetic front | 6974 ms | 5914 ms | 116 ms | 184 ms | Visual improvement; still approximate |
| Synthetic estimated back | 4347 ms | 2993 ms | 118 ms | 97 ms | Estimated, not real back textile |
| Public 63 | 4211 ms | 2588 ms | 114 ms | 58 ms | 13.1% of old top visible; now flagged partial |
| Public 66 | 3659 ms | 2764 ms | 602 ms | 67 ms | Tracked; fabric drape/occlusion still visibly imperfect |
| Public 68 | 2503 ms | 2696 ms | 31 ms | 1 ms | No valid tracking; no fake outfit |

Single run per fixture, shared CPU, first run includes cold model startup. Not a reliable performance guarantee. All studio frames 600x900. Four of five tracked, not five complete successes. No ground-truth photographs of the actual person wearing these clothes. Visual comparison: fewer repetitive strip artifacts, better trouser center seam/cords and continuous sleeve texture; creases still stretch artificially and the public examples do not meet reference photography. The existing registered silhouette is preserved without re-framing. A separate mock native frame test using the local crop result verified identical 600x900 canvas/340x510 screen display and ten cached re-renders.

52 Node tests pass (previously 45); new tests cover alpha seams, premultiplied filtering, a protected hand and print, wide and tapered cuts, independent leg mapping, fold attenuation and old-fabric warning. These are engineering checks, not a photorealistic quality grade.

## Learned crop experiment, not integrated in Android
Using the previous local FASHN warm-start probe, crop around the editable garment with person context, use 360x240 model resolution and two pruned steps, then paste back only the edited region. The prior was made with the improved textile registration before the final trouser width adjustment. In one synthetic front two-item sequence: load 19.36 s; bottom inference 9.614 s; top 7.967 s (17.58 s warm combined vs 26.90 s in previous 432x288 three-step run); constrained textile transfer 2.888 + 2.099 s. About 22.57 s warm including transfer, before prior construction; cold slower. Target coverage .976 bottom/.986 top, hem ratio .981/.994; constrained visual coverage .978/.986; zero changed protected pixels in these specific semantic-map evaluations. Coverage is against the prior guide, not physical ground truth. Cropped raw outputs are still soft, edges can fail, and extreme poses have not been tested with this learned probe. No real Android device timing, no demonstrated under-15-second complete result. Model weights and fixture photos are not committed.

## Reproduction
Use an authorized local lab with the dependencies and fixture naming from refine-206.md. Run from repository root:
- node --test research/tryon/*.test.cjs research/tryon/*.test.mjs
- node research/tryon/textile-browser.cjs LAB LAB/current-review (set CLOSETTE_WEB to the previous checkout/web for a baseline)
- node research/tryon/make_refine_seed.cjs LAB front
- python research/tryon/fashn_refine_probe.py LAB --view front --size 360 --steps 2 --start .7 --prune --crop --tag cropped207
- python research/tryon/shape_transfer_constrained.py LAB -cropped207 front
- python research/tryon/refine_eval.py LAB -cropped207
- node research/tryon/neural-frame-browser.cjs LAB (mock native bridge expects seed206/tops-refined.png; explicitly copy an actual local candidate to that name)

Next quality gate: robust garment-conditioned occlusion and full-length body registration for non-neutral poses; front/back and multiple body shapes, dresses, coats, skirts and layers; validate fidelity to real garment photography and complete time on actual S23/S26 Ultra. Hold production until the visual and speed gates pass.
