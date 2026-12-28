# Virtual try-on model review — 2026-12-28

Goal: better natural outfit fitting on Samsung S-series devices without sending
private photographs to a server. Evaluate only synthetic or explicitly authorised
test assets. Keep wardrobe, outfits and updates independent of the model.

- FASHN v1.5: https://github.com/fashn-AI/fashn-vton-1.5 — current basis.
  Apache-2.0; known limitations with long-to-short and bulky-to-slim changes
  (https://huggingface.co/fashn-ai/fashn-vton-1.5). The installed native model
  remains unchanged for 1.19. Optimize the preparation and selective cold retry.
- Mobile-VTON: CVPR 2026 Mobile-VTON — research track, not a released
  replacement. CVPR 2026 supplementary reports 80 s at 1024x768 on a Xiaomi 17
  Pro Max; the existing Closette test in research/tryon/mobile-vton/ incorrectly
  rendered long grey joggers as shorts. Runtime and length fidelity must pass
  before shipping. Check code and model-weight licensing separately.
- FastFit: simultaneous multi-reference try-on, a promising direction for
  avoiding sequential garment diffusion. No verified Android latency in this
  project; weight distribution rights and runtime need checking.
- DM-VTON: a lightweight preview candidate. The published 40 FPS result is on
  a Tesla T4, not a phone; do not infer Android performance from this number.

Next validation: use an offline benchmark with long trousers, short sleeves,
  wide and tight tops, different source outfits, and front/back views. Compare
  identity preservation, fabric shape, hem and sleeve length, time and memory on
  real Android hardware. No claim of on-device speed or visual improvement until
  those measurements exist.
