# Android port: first transformer-block conversion, not a release

Calle's 1.10.3 front/rear screenshots still show missing shoulder coverage,
pasted flat sleeves, a hard waist seam and an estimated rear. This is a
visual rejection regardless of the previous JS test count. The current app
uses its geometric renderer for a tee + pants. The good research previews
were produced with FASHN v1.5, not that renderer or the optional MIRROR
single-front-tee beta. Main must not be presented as the new model.

A first offline conversion experiment on the existing **synthetic** upper-focus
fixture used the same pinned official weights and three actual transformer
block types: patch mixer, double stream, single stream. It exported the real
weights to ONNX with variable token dimensions, then checked output against
the upstream FP32 PyTorch block. With dynamic activation INT8, the first block
exceeded the 3.5% relative-RMSE engineering gate (~4.9%). The more accurate
weight-only symmetric per-output-channel INT8 encoding with FP32 activations
used standard DequantizeLinear and achieved <=0.62% relative RMSE across the
three types; graph storage was ~75% less than the FP32 exports. These are
small actual input-token subsets (237 person / 256 garment), not full
inference and not a perceptual image-quality test. In particular runtime may
expand the weights to FP32: storage savings are NOT proven RAM savings or
a phone speedup. See android-block-probe-results.json.

The full export was interrupted after three patch blocks. There is no model
pack manifest or deployable learned try-on engine. A native runtime telemetry
concern was raised; the reproducible exporter now refuses to run unless
the Linux environment has only a loopback interface and explicitly disables
ORT telemetry before creating sessions. This new gate was verified to refuse
the current networked host. It was not possible to rerun inference in a
verified isolated environment in this turn. No user photos were used and
no test model or image is committed.

## Reproduction (only verified isolated environment, synthetic fixture)
```bash
python export_android_blocks.py --upstream /local/fashn-vton-1.5 \
 --weights /local/model.safetensors --fixture /local/prepared-synthetic-upper-focus \
 --out /local/empty-block-output --full
```
The input directory contains condition.png, pose.png, garment.png, edit-mask.png
from the existing research pipeline. The script pins the original weight hash,
runs FP32 vs weight-only INT8 numerical comparisons and tracks the cumulative
block chain error. The scratch .onnx files are not distribution assets.

## Next engineering gate
1. Complete all 28 transformer blocks + final head; export input/time/category
   embedding stages, validate alternate token counts and true front outfit
   token lengths, and run a complete native-resolution denoising sample.
2. Check visual parity with the better FASHN reference, not the rejected 2D
   screenshot. No loan of results from a different renderer, no silent fallback.
3. Build memory-bounded native Android execution, test the actual S26 Ultra and
   S23, maintain exact original pixels outside the garment, verify no telemetry
   and no outgoing photo requests, preserve local saved wardrobe and estimates
   for missing rear garment images, review rights for model distribution.
4. Only then enable the learned engine, offer a real APK/OTA as applicable,
   show its engine and quality status, and improve cached switching. Do not
   manufacture a rear result or claim fit or speed based on these block tests.

The release decision remains HOLD. No main-branch change or new OTA.

## 2026-12-28: staged conversion completed

The restricted executor now exposes kernel procfs interfaces and routing:
only loopback, no non-loopback routes. The strict gate checks these directly
when sysfs is absent; the runtime disables ORT telemetry before sessions.
The full monolithic process exhausted its working budget after five blocks,
so each stage now executes in a fresh process, carrying only synthetic
activation arrays between stages. All 28 transformer blocks + final head
completed FP32 and weight-only INT8 numerical comparisons. This is a true
chain using the same actual checkpoint, but at 237/256 selected input tokens,
not full image inference. The resulting graphs consume 973,891,661 bytes
versus 3,872,526,013 bytes for the FP32 block exports. The accumulated final
relative RMSE is 5.02%, with intermediate errors reaching 17.1%; small
per-block error does not imply good images. No generative release approval.

```bash
for stage in prepare $(seq -f patch%g 0 3) $(seq -f double%g 0 7) $(seq -f single%g 0 15) final; do
  python export_android_stage.py --upstream /local/fashn-vton-1.5 \
    --weights /local/model.safetensors --fixture /local/prepared-synthetic-upper-focus \
    --out /local/empty-staged-directory --stage "$stage" || exit 1
done
```

See android-staged-results.json, no model files or photos in Git.
The separate 1.10.4 in-app release uses existing MIRROR native beta for
front T-shirts with an optional 2D pants layer. It is not this FASHN port,
and is labelled as such. Mixed precision, embeddings, full-size sampling,
mobile memory and runtime testing, signing and distribution of the new
engine remain open.
