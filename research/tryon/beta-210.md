# Closette 1.10.1 — opt-in manual try-on test
The existing in-app updater offers this web-only build on request. It is not a
photorealistic try-on release or a validated size/fit predictor.
- The front/rear photo renderer uses the research contour/texture registration,
  selective old-fold reduction, cuff wrapping and contact transitions.
- HD uses a 900×1350 studio canvas and a source up to 1240px; Fast uses
  600×900 and up to 780px. Existing garment and body images are not rewritten.
- The local native top-only trial is off by default for this release to allow
  evaluation of the new renderer; it remains available in the studio.
- IndexedDB name, version, store, key and schema v5 are unchanged. The sanitizer
  is byte-identical to 1.10.0. Tests exercise existing photos, back views,
  favorite status, saved outfits and manual adjustments.
- OTA excludes four unused legacy pose-guide JPEGs to stay below both existing
  24 MiB updater limits. No AI model is removed. No native APK change required.
- Synthetic geometry/texture/compatibility checks are necessary, not sufficient;
  real saved clothing, Android WebView performance and different categories
  still need device testing. Back detail can be estimated if no back garment
  photo is saved. No learned full-outfit model is included.
- Use Profile > App Updates > Check for updates. Backup export is recommended
  before installing. Do not clear application data or uninstall.
