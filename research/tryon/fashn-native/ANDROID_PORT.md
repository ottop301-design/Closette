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

## 2026-12-28: verified streamed original-model sample and model-pack preparation

The original FASHN transformer was run end-to-end using PyTorch BF16 with
only one transformer block resident at a time, two guidance streams executed
serially, and the same prepared synthetic upper-focus input/reference/mask
and 10-step/5-guided quality profile as before. No ORT import in this proof;
the kernel isolation gate remains strict. All 10 steps completed, 108.94 s
denoising time, peak **794.3 MiB RSS** (Linux CPU process, not Android).
The original reference run was 364.72 s on its earlier CPU setup; this is
not a controlled speed comparison. Mean absolute difference in the edited
pixels from the previous raw FASHN image was 0.198/255, outside-edit pixels
exact. These are near-equivalent **raw** candidates; the previous cuff
chroma/wall artifacts still require finishing. This is not a new person,
new garment, or final user-approved shirt. See streamed-torch-results.json.

The FP32 ONNX block attempt with FP16 stored weights reached approximately
1.5 GiB RSS during the first double-stream blocks; execution review blocked
further runtime access due to possible telemetry. No full ONNX run is
claimed. Do not retry that runtime against private photos or bypass the
review. The completed BF16 result above uses a different, offline reference
runtime and **does not** by itself certify the ONNX pack.

For memory-friendly mobile preparation:
- Recover original BF16 weight values (absolute matrix error <= 2.98e-8)
  into FP16 storage, rather than keep the lossy q8 approximations. FP32
  computation in the portable graphs remains unverified at full sample scale.
- Replace full attention scores with 128-query chunks, every query retaining
  all keys and values. At 2774 tokens the individual score tensor changes
  from ~294 MiB to ~13.55 MiB. This is a tensor-size calculation, **not** a
  measured total Android RAM figure. Pure NumPy ONNX reference tests include
  partial and full chunks; max absolute attention error 8.01e-8.
- Export the missing person, product and timestep/category embedding graphs.
  Real input-size embedding output comparisons against original FP32
  PyTorch show relative RMSE below 7e-7.
- Rebuild all 32 graph/external-data pairs from the exact pinned local
  original checkpoint, verify template SHA256, mapped shapes, offsets,
  lengths and full ONNX checker. See android-pack-results.json and
  mobile-pack-summary.json. No weight file or photo is committed.
- Implement a pure Java research sampler (FashnSamplingCore.java) with
  native 864x576 input geometry, editable-token retention, rotary grid,
  10 steps, sequential guidance, one-open-block contract and cancellation.
  It is **not wired to the app or a model runtime**. The separate pure
  Java CI smoke test deliberately uses a fake backend to verify the
  lifecycle/projection only, not the quality of generated clothes.

Reproduction order (offline research, synthetic fixtures only):
1. Existing staged export (already completed), then prepare_fp16_graphs.py.
2. chunk_attention.py --test --templates <original templates> --out <new>
3. export_embeddings.py --upstream <source> --weights <checkpoint> --templates <new> --work <empty>
4. materialize_pack.py --templates <new> --checkpoint <checkpoint> --out <empty>
5. sample_torch_streamed.py --upstream <source> --weights <checkpoint>
   --fixture <synthetic prepared dir> --garment <synthetic RGBA reference>
   --out <empty>

Remaining requirements before an installable FASHN release: vetted mobile
inference backend with no network permission while handling user pixels;
Android model installation/reconstruction with consistent graph bytes,
real-photo body masks (including bare torso), proper native inference
frontend, front/back and category tests, finishing pipeline, actual
device peak RSS/time/thermal measurements and signed APK compatibility.
No UI activation or OTA made here. Keep main unchanged; release HOLD.

Follow-up: reassemble_streamed.py re-registered the generated upper crop
to the original full body at exactly the same focus coordinates. Repeated
the existing refinement and finishing pipeline using the local CPU parser.
All 13 refinement stages and the final visual-fit/color/hem gates passed;
the 95,026 protected pixels remain exactly equal to the original. The
finished sample visually matches the earlier finished sample, with whole
image MAE 0.057/255 and 47.02 dB PSNR. Small pre-existing edge/contact
artifacts remain visible. This validates reproducibility of the reference
pipeline with a lower-memory desktop sampler, not generalized real-photo
performance. See streamed-finished-results.json. The Java fake-backend
contract workflow (run 52190585472) also completed successfully; model
execution is explicitly not part of that workflow. App release still HOLD.
