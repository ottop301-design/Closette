# 1.9.9-beta — native garment scanning, validation and limits

The existing four files (FASHN parser + MIRROR) remain usable. User explicitly
downloads a fifth, approximately 11 MB DeepFashion2 instance model, pinned to
revision 670bd8b4a9a94c687c85df0b1376497c40a3759b and SHA-256 verified.
No weights or personal pictures are in the APK or git. Direct GET downloads
only. Model card claims Apache-2.0; exporter metadata references AGPL;
private evaluation only pending redistribution/license verification.

Actual desktop ONNX Java inference: 16 garment/worn test inputs including
12 Fashionpedia examples and four synthetic fixtures. The model emits
separate sleeves and trouser legs; the app now joins nearby same-class
predictions at the selected point. On two transparent synthetic flat-lay
fixtures, merged masks scored 0.957 and 0.936 intersection-over-union
against source alpha. These are small fixture checks, not a population-wide
accuracy claim. The actual generated mask is passed through the same
source-coordinate JS selector as the app. Inference times 0.08–1.43 s on
desktop, not measured on Android. Tiny trim/occlusion errors remain.

Native instance → semantic/interactive model fallback; no unconditional
native failure aborts interactive scan. Raw RGB PNG data decoding avoids
WebView image color conversion. Model download screen now allows adding
the fifth model even when all original models exist.

Tried running the existing MIRROR learned generator on two-garment contour
previews. Front reshaped fabric but introduced collar/sleeve artifacts;
rear inserted the front logo and changed collar appearance. Rejected for
automatic use. No claim of realistic multi-piece front/rear or 3D fitting.
The app's geometric preview remains explicitly approximate; native MIRROR
remains limited to supported front T-shirt mode. Do not call this beta a
finished virtual fitting solution.
