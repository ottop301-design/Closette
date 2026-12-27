"""Optional, conservative fabric tone recovery after successful shape checks.

This does not transfer or paste garment texture. It adjusts the generated
garment color only, preserving local folds, highlights and shadows. A result
still requires human review; do not use it to conceal failed shape/length.
"""
import cv2
import numpy as np

def match_garment_tone(reference_rgba,generated_rgb,semantic_labels,target_id=6,editable_mask=None):
    ref=np.asarray(reference_rgba,dtype=np.uint8);img=np.asarray(generated_rgb,dtype=np.uint8)
    labels=np.asarray(semantic_labels)
    if ref.ndim!=3 or ref.shape[2]!=4 or img.ndim!=3 or img.shape[2]!=3 or labels.shape!=img.shape[:2]:
        raise ValueError("invalid input dimensions")
    source_mask=cv2.erode((ref[...,3]>220).astype(np.uint8),np.ones((5,5),np.uint8))>0
    target_mask=labels==target_id
    if editable_mask is not None:
        allowed=np.asarray(editable_mask,dtype=bool)
        if allowed.shape!=target_mask.shape:raise ValueError("editable mask size differs")
        target_mask &= allowed
    target_core=cv2.erode(target_mask.astype(np.uint8),np.ones((7,7),np.uint8))>0
    if min(np.count_nonzero(source_mask),np.count_nonzero(target_core))<200:raise ValueError("insufficient reliable fabric pixels")
    # OpenCV converts float RGB [0,1] into perceptual Lab with actual units.
    ref_lab=cv2.cvtColor(ref[...,:3].astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    lab=cv2.cvtColor(img.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    ref_stats=np.median(ref_lab[source_mask],axis=0)
    target_stats=np.median(lab[target_core],axis=0)
    delta=ref_stats-target_stats
    # Keep correction within a conservative photographic exposure/color range.
    # No drastic hue replacement or flat per-pixel replacement is allowed.
    if abs(delta[0])>30 or np.linalg.norm(delta[1:])>28:
        raise ValueError("fabric tone mismatch too large for safe correction")
    shift=(np.clip(delta,[-22,-16,-16],[22,16,16])*.88).astype(np.float32)
    # Feather towards the INSIDE of the detected garment, never across skin.
    dist=cv2.distanceTransform(target_mask.astype(np.uint8),cv2.DIST_L2,5)
    alpha=np.clip(dist/4,0,1)[:,:,None]
    adjusted=lab+alpha*shift
    adjusted[...,0]=np.clip(adjusted[...,0],0,100)
    out=np.round(np.clip(cv2.cvtColor(adjusted,cv2.COLOR_LAB2RGB),0,1)*255).astype(np.uint8)
    out[~target_mask]=img[~target_mask]
    return out,{"lab_shift":[round(float(v),3) for v in shift],"protected_pixels_identical":bool(np.array_equal(out[~target_mask],img[~target_mask]))}
