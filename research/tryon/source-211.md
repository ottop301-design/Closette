# Closette 1.10.2 – source fidelity and compatibility pass
December 27, 2026.

- Resolve stored transparent photos even without the old useCutout flag; respect the explicit disabled mask when another source is present.
- Conservatively recover suitable flat-lay photos in memory and retain stored data unchanged. Validate high-resolution original alignment before restoring texture. Reject unavailable/ambiguous frontal assets instead of silently showing invented plain fabric.
- Measure upper and lower garment cuts; avoid using incompatible body-photo clothing as a geometry template. Register a continuous texture and use existing local multiclass masks to retain visible body occlusion.
- Preserve transparent imports, cap photographic import size and cancel outdated asynchronous frame work. No new external image services, no database migration.
- Smaller static avatar previews and semantics-preserving first-party source compaction keep the existing Android OTA ceiling.

## Verification
62 passing automated tests on both source and the actual extracted OTA payload:
node --test research/tryon/{studio-neural,photo-fit,instance-scan,semantic-scan}.test.cjs
All packaged JavaScript syntax checked. ZIP checksum, file integrity, Android size ceilings checked.
Fixed-registration Canvas comparison against 1.10.1 using generated test person and two generated garments (not a device or model benchmark), 600x900 preview:
- Legacy transparent photo without useCutout: old renderer reports two non-real assets; 1.10.2 resolves both actual images.
- Same garments composited onto a uniform floor: old renderer reports two non-real assets; 1.10.2 recovers both actual images.
- Records remain unchanged, unsupported source rejected, stale selection cancelled.
- Visually inspected side-by-side: visible original shirt logo, trouser pockets, waistband drawstrings and cuffs rather than neutral simulated textures.
- Output is still an approximate photo composite; real Android device quality and unknown existing wardrobe inputs require device testing. No claim of physical simulation or exact true sizing.
The optional source-canvas.cjs harness uses locally generated fixtures, provided separately from the repository.
