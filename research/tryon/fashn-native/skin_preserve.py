"""Preserve original lower-arm skin where both parsers say it remains visible.

A new sleeve may cover formerly visible skin or expose new skin; neither is
overwritten. A narrow feather near the new cuff preserves contact shadows.
"""
import numpy as np,cv2

def preserve_shared_arm_skin(original,generated,original_labels,generated_labels,editable):
    original=np.asarray(original,dtype=np.uint8);generated=np.asarray(generated,dtype=np.uint8)
    old=np.asarray(original_labels);new=np.asarray(generated_labels);editable=np.asarray(editable,dtype=bool)
    if original.shape!=generated.shape or original.shape[:2]!=old.shape or old.shape!=new.shape or old.shape!=editable.shape:
        raise ValueError("unregistered skin preservation")
    shared=(old==12)&(new==12)&editable
    if not shared.any():return generated.copy(),{"changed_skin_pixels":0}
    # Near the generated cuff leave the neural contact lighting intact.
    garment=np.isin(new,[3,4,10])
    distance=cv2.distanceTransform((~garment).astype(np.uint8),cv2.DIST_L2,5)
    scale=max(.7,original.shape[0]/1024)
    blend=np.clip((distance-2*scale)/(5*scale),0,1)*shared
    alpha=blend[:,:,None].astype(np.float32)
    result=np.round(original*alpha+generated*(1-alpha)).astype(np.uint8)
    result[~shared]=generated[~shared]
    return result,{"changed_skin_pixels":int(np.count_nonzero(np.any(result!=generated,axis=2))),"garment_pixels_identical":bool(np.array_equal(result[garment],generated[garment])),"outside_shared_skin_identical":bool(np.array_equal(result[~shared],generated[~shared]))}

def repair_shared_cuff_color(original,generated,original_labels,generated_labels,editable):
    """Preserve genuine skin near sleeve contact; remove vivid invented hue.

    Only shared visible skin, in the narrow contact neighborhood. Retain
    believable contact shadow, never expose skin covered by a new sleeve.
    """
    original=np.asarray(original,dtype=np.uint8);generated=np.asarray(generated,dtype=np.uint8)
    old=np.asarray(original_labels);new=np.asarray(generated_labels);editable=np.asarray(editable,dtype=bool)
    if original.shape!=generated.shape or original.shape[:2]!=old.shape or old.shape!=new.shape or old.shape!=editable.shape:
        raise ValueError("unregistered cuff contact")
    garment=new==3;shared=(old==12)&(new==12)&editable
    if not shared.any() or not garment.any():return generated.copy(),{"changed_cuff_pixels":0}
    scale=max(.7,original.shape[0]/1024)
    d=cv2.distanceTransform((~garment).astype(np.uint8),cv2.DIST_L2,5)
    o=cv2.cvtColor(original.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    g=cv2.cvtColor(generated.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    delta=np.linalg.norm(g[...,1:]-o[...,1:],axis=2)
    # A true shadow reduces luminance, not extreme red/green. Only unnatural
    # chroma divergence is repaired, keep gentle local contact shadow.
    band=shared&(d<10*scale)&(delta>10)
    amount=np.clip((delta-10)/14,0,1)*band
    target=o.copy();target[...,0]=np.minimum(o[...,0],np.maximum(g[...,0],o[...,0]-6))
    result=g*(1-amount[...,None])+target*amount[...,None]
    out=np.round(np.clip(cv2.cvtColor(result,cv2.COLOR_LAB2RGB),0,1)*255).astype(np.uint8);out[~band]=generated[~band]
    return out,{"changed_cuff_pixels":int(np.count_nonzero(np.any(out!=generated,axis=2))),"garment_pixels_identical":bool(np.array_equal(out[garment],generated[garment])),"outside_shared_skin_identical":bool(np.array_equal(out[~shared],generated[~shared]))}
