# Third-party notices
Closette 1.8 uses Google MediaPipe Tasks Vision 0.10.22-rc.20250304 (Apache License 2.0) and the Google MediaPipe Selfie Multiclass Image Segmenter (256 × 256, float32, version 1), and Google MediaPipe Pose Landmarker Lite (float16, version 1), and EfficientNet Lite0 Image Classifier (INT8, version 1), distributed by the Google AI Edge model repository. Closette compresses the segmentation model’s constant weights to FP16; it retains the original labels and float32 inference.
- Runtime source: https://github.com/google-ai-edge/mediapipe
- Runtime license: https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE
- Model documentation and model card: https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter
- Classifier documentation: https://ai.google.dev/edge/mediapipe/solutions/vision/image_classifier
- Pose model documentation: https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker
- Apache License 2.0: https://www.apache.org/licenses/LICENSE-2.0
Original Closette mannequin and clothing geometry are generated for Closette; personal test photos are not distributed.

Closette fashion-only classification layer: trained by Closette from frozen EfficientNet-Lite0 features and the labeled garment masks of Fashionpedia (Jia et al., ECCV 2020). Only CC BY 2.0 and Public Domain Mark images are used. Training source URLs and license attribution are in training/sources-*.csv. No training photographs or private user images are distributed. Dataset: https://github.com/cvdfoundation/fashionpedia ; https://fashionpedia.github.io/home/index.html .

Closette alignment model (1.8.1): trained locally by Closette on public Fashionpedia garment mask annotations (CC BY 2.0 / Public Domain Mark licensed source images only), synthetically rotated. No source images or masks are distributed. See training/train-alignment.py and training/README.md.

Closette 1.8.2 additionally uses Google MediaPipe MagicTouch Interactive Segmenter (version 1; https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite). Closette converts frozen FP16 constant weights to FP16 storage with the three low mantissa bits rounded. Existing inference uses DEQUANTIZE to reconstruct float32 weights. Official documentation: https://ai.google.dev/edge/mediapipe/solutions/vision/interactive_segmenter . The generic ImageNet classifier output has been removed; the fashion-specialized classification layer remains.

Closette 1.9.9-beta: optional native DeepFashion2 clothing instance detection,
model card https://huggingface.co/HasanKabir23/Yolov26s-DeepFashion2/tree/670bd8b4a9a94c687c85df0b1376497c40a3759b .
The model is downloaded directly by the private tester; it is not redistributed
with Closette. Model card declares Apache-2.0 while exporter metadata mentions
Ultralytics AGPL; license provenance must be resolved before public distribution.


## Anatomical avatar research
The new adult mannequin mesh and morph targets are derived from MakeHuman's
CC0 core **assets**, not its AGPL application code. Source commit:
https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482
. Mesh, rig-weight asset and target asset notices identify CC0; copyright
(C) 2020 Data Collection AB, Joel Palmius and Jonas Hauquier.
https://creativecommons.org/publicdomain/zero/1.0/
Closette's own generator poses and quantizes the shared anatomical topology,
and interpolates shape keys locally. The model contains no user photos or skin
textures. Body estimates are visual approximations, not measurements of fit.
Exact source paths and integrity hashes: research/shape/source-manifest.json.
