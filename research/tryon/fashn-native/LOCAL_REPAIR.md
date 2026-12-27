# Localized learned repair + fabric recovery

## Desktop synthetic fixture, not an APK
This follow-up builds on the actual first FASHN sample, whose trousers were
long and gray but whose waist was missing. The new pass regenerates only the
defective waist/upper-thigh region in native 864 × 576 model space. The
previous learned leg surface, cuff placement and original protected identity
pixels remain intact. It does NOT generate from the existing Closette overlay.

New inputs:
- `--repair-prior` and `--repair-labels`: an actual learned candidate and its
  independently obtained semantic map, in the original photograph coordinates.
- `--repair-cue neutral`: show the original upper hip geometry in the model's
  conditioning image with the old fabric color normalized against the
  generated leg fabric. This is only conditioning. All changed output starts
  from noise, and the original old shorts are not pasted into the output.
- `--dense-waist-reference`: retain each actual upper garment patch token
  rather than sparsifying the waistband/pocket/drawstring region.
- `--maskless-condition` and `--dense-reference-upper`: a separate
  experiment for same-category shirt replacement and chest details.

Run actual two-stage learned pants generation using the previously recorded
native first candidate and parser map:

```bash
python probe.py --upstream /local/fashn-vton-1.5 \
  --weights /local/weights/model.safetensors --fixtures /local/synthetic \
  --category bottoms --steps 12 --cfg-steps 7 --compact-reference \
  --dense-waist-reference --repair-prior /local/first/pants.png \
  --repair-labels /local/first/labels.npy --repair-cue neutral \
  --out /local/empty-repair
python refine_candidate.py --parser /local/parser \
  --original /local/synthetic/fixture197-front.jpg \
  --base-labels /local/synthetic/fixture197-front-mobile-labels.npy \
  --garment /local/synthetic/fixture197-pants.png \
  --candidate /local/empty-repair/pants.png --out /local/empty-refined \
  --category Jogginghose
```

All optional image refinements remain local:
1. Independently parse actual generated output; check shape/waist/hem.
2. Recover original known background only where both maps agree it is
   background. Where the old garment covered a now-visible background area,
   interpolate actual original background samples *only* for locally verified
   smooth walls. Never copy old clothing over the new garment.
3. Correct exposure/fabric tone in generated garment interior after geometry
   and chroma patch gates pass. Preserve local shadows.
4. For solid-color trousers, map the two leg interiors independently, recovering
   bounded mid/high-frequency luminance detail from the actual garment photo.
   Broad drape, learned shape, cuff contact, and original protected pixels are
   kept. No registered flat-lay silhouette or whole garment photo is pasted.
   Ambiguous leg mapping and patterned fabrics fail closed.
5. Repair narrow chromatic edge fringes from neighboring actual garment and
   background colors. Preserve underlying learned silhouette and protected
   body pixels. This is bounded anti-alias/color repair, not another warp.

Separate shirt refinement uses actual source short-sleeve geometry, keeps
previous pants and protected pixels, restores shared visible arm skin away
from cuff contact, and can recover a small high-contrast chest print directly
from the actual reference pixel data without redrawing text. A reliable
printed-shirt result is not yet a statement about arbitrary prints, styles,
body poses or Android runtime.

## Actual localized waist result
12 denoising steps with full native person pixel resolution, 515 selected
person patches and 1600 reference patches, 337.69 s of CPU sampling.
All pixels outside the repair window and original protected body pixels
were exactly preserved. The final refinement passed the actual semantic
length/waist/coarse-color/color-patch gates. Measured waist displacement 0;
leg ratio 0.9494; coarse median Lab color difference after exposure recovery
1.86 (prior 14.15 and 23.51). Actual fabric detail registration supported
approximately 90% of the parsed garment. Visually the original drawstrings
and pocket/waist structure are now recognizable and the main background
artifacts largely removed. Fine hairline fringes and some fold/texture
registration remain imperfect under zoom. Not production approved.

No user photographs, model weights, or generated photos are committed to Git.
The model is not yet verified on an Android accelerator or actual phones.

## Actual combined outfit, second learned pass
The same-category shirt run finished 10 denoising steps in 333.88 s of CPU sampling. All six refinement stages passed coarse shape and color gates; median Lab delta E 1.54 and shirt hem shift -0.0029. Original protected pixels remained unchanged. The final candidate still has sleeve-edge artifacts, overly smooth dark folds and imperfect chest text; **release HOLD**. See [localized-results.json](localized-results.json) for measured outcomes and exact previous-pants comparison.
