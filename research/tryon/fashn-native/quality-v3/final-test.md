# Final 1.14.0 test candidate — code commit a6a5cb37a024fd372c96b0902e2fa769bf00eb66

The current web photo-tryon.js fashnInput() was run using actual canvas
rendering with the existing synthetic fixture's cached semantic labels and
normalized pose. It generated the actual RGBA prior and product photos that
the Android bridge receives, rather than a previously hand-prepared prior.
The decoded web priors passed the native registration gate. The first
two-piece run showed a visible knee contour step where the original short
hem had restricted the longer trouser's shape. The final change expands
the lower edit mask toward the already validated garment's alpha only
on bounded background pixels, without modifying locked feet/hands/skin or
filling the central leg gap.

Final full sequential run (local CPU/PyTorch reference, not APK):
- Pants: 9.13 + 9.30 + 7.41 = 25.84 s model time; semantic review passed.
- Tee: 10.69 + 7.62 + 11.59 = 29.90 s model time; semantic review passed.
- Model computation: 55.74 s, full native-prep/model/parse/review harness 81 s.
- Web job preparation measured separately: 16.622 s on the desktop VM.
  Do not add/interpret these as an Android prediction; hardware and runtime differ.
- Visual: continuous trouser outline at knees, separated legs, intact face
  and hands, fully covered chest, consistent collar, preserved drawstrings.
  Logo remains soft and cuffs/texture are imperfect.
- Earlier iterations' desktop CPU timings varied; no phone latency claim.
- Android CI (run 52272521979) successful, manifest package de.closette.app.ki
  version 1140, no INTERNET permission; final image not yet tested on user's
  actual device/wardrobe, bare torso or rear view.
- No user photo, addresses, model binaries, or signing secrets in repository.
- Final CI artifacts: 40 JVM Android tests, 7 web tests, no failures.
  The signed APK matches the previous installed test certificate and version
  code increased from 1130 to 1140. SHA-256 of signed APK:
  c07b7660d69de0f345a7e332c1fe25e76b29746cb9fea18c5a7d8902dec66313.
