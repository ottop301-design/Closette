# Cuff contact, high-resolution photographic boundaries
2026-12-27. Research branch only; no production APK/OTA update.

User feedback on 208: natural smoothing is much improved. The trouser ends look flat and in front of the ankles; zoomed shirt edges are pixelated and garments look pasted on. Preserve overall fit and natural textile filtering.

## Implementation
- Body pose/semantic inference remains at its existing 780px analysis resolution. Render at the available original photo resolution (capped at 1240px longest dimension); retain garment source up to 1200px instead of 1000px. Reproject pose, photo masks and labels onto that render canvas with original-RGB-guided, local, subpixel interpolation. Only the original boundary neighborhood changes, not anatomy. A continuous alpha matte for shirt/bottom and person softens staircase edges while protected hands/face/hair remain unpainted. Use the same high-resolution 900x1350 studio registration for base, contour and native result; normalized stage coordinates and screen size remain constant.
- For fitted/jogger cuffs, find visible shoe-opening contact along the lower-leg axis (multiple samples/contiguous shoe-class evidence). Set the cuff end near the real ankle/shoe contact, measure calf/ankle contour, taper only the end of the leg. Wide hems do not get forced into a jogger cut. If semantic evidence is missing, use the existing bounded landmark fallback.
- Inverse-warp each photographed cuff seam and textile together around its lower front arc. Both sides tuck upwards; center remains slightly lower. No fake drawn ellipse. Premultiplied RGBA filtering keeps the curve antialiased. Do not double-warp overlapping cuffs; existing genuinely matching worn trouser reference keeps its observed contour. A narrow, maximum 24/255 contact shadow touches nearby exposed arm/ankle/shoe pixels, never background, face, hair or hands. Existing adaptive crease attenuation is unchanged. This is still a photographic contour heuristic, not true 3D cloth simulation.

## Verification
64 Node tests pass (previous 58 plus six tests): normalized HD frame registration, guided edge refinement, protected labels/separated legs, measured shoe contact and wide-hem fallback, curved photographed cuff, restricted contact shadow.

Same synthetic adult and two synthetic garment photos as 208. Fixed-registration Napi Canvas test runs actual 208 and 209 render/studio code with identical simulated pose and fixture mask; not native tracking or Android inference. New output is 900x1350 (old 600x900, 2.25 times the stage pixels). Input person photo 766x1024, garment photos 650x737 / 477x780; no AI-generated missing image detail. Bounding box (normalized source): shirt x/y/w/h .3190/.1641/.3585/.3090 -> .3185/.1621/.3590/.3115; pants .3533/.4154/.2864/.4936 -> .3551/.4160/.2833/.4756. The shorter pants hem intentionally follows shoe opening, not an arbitrary length; no substantial torso or trouser-width jump. Original, try-on and mock native registered output use same dimensions and scale. Full body and zoomed visual comparison: curved cuffs, real ribbing, sharper print and substantially reduced shirt edge stair steps. Some shoulder/collar pixelation and approximate fit remain; test silhouette around shoes can still be imperfect. No claim of photorealism.

Single local fixed-input render run previous 8.883s / new 12.547s, excluding detection and final stage composition. Detail costs CPU and memory. Shared desktop execution is not Android performance; actual native browser/model dependencies remain unavailable in this executor. Production still gated on real device test and wider clothing/pose validation. No private photos, locations or personal data uploaded; only code committed.

## Reproduction
- node --test research/tryon/*.test.cjs research/tryon/*.test.mjs
- node research/tryon/edge-canvas.cjs LAB PATH_TO_208_photo-tryon.js LAB/edge-209
  Requires @napi-rs/canvas and existing authorized generated fixture197 test inputs plus prior synthetic seed206/tops-alpha.png. Test deliberately uses a fixed simulated pose/semantic mask, not a local model. 
- Existing textile-browser.cjs stage check now defaults to 900x1350; for historical 600x900 baseline set CLOSETTE_STAGE_WIDTH=600 along with CLOSETTE_WEB. Actual Chromium/native parser browser harness not rerun here.
