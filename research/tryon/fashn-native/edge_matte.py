"""Small photometric edge repair on the learned garment boundary.

Use actual nearby garment/background colors to reconstruct a mixed edge pixel.
The underlying semantic geometry is retained, no flat-lay shape or resize.
Only high-contrast, narrow, unprotected edge pixels may change.
"""
import cv2,numpy as np
from scipy.ndimage import distance_transform_edt

def refine_edge_matte(image,original,labels,base_labels,editable,target_id=6):
    image=np.asarray(image,dtype=np.uint8);original=np.asarray(original,dtype=np.uint8)
    labels=np.asarray(labels);old=np.asarray(base_labels);editable=np.asarray(editable,dtype=bool)
    if image.shape!=original.shape or image.shape[:2]!=labels.shape or labels.shape!=old.shape or old.shape!=editable.shape:raise ValueError("unregistered edge data")
    mask=labels==target_id
    if mask.sum()<400:raise ValueError("insufficient garment")
    # Apply only on garment/background transitions, not skin, collars, hands,
    # other garments, shoes or face. Protect exact source identity pixels.
    protected=np.isin(old,[1,2,9,11,12,13,15,17]+([3] if target_id==6 else [6,14]))
    inner=cv2.distanceTransform(mask.astype(np.uint8),cv2.DIST_L2,5)
    outer=cv2.distanceTransform((~mask).astype(np.uint8),cv2.DIST_L2,5)
    band=((mask&(inner<3.2))|((labels==0)&(outer<3.2)))&editable&~protected
    fg=mask&(inner>=4)
    bg=(labels==0)&(outer>=4)
    if fg.sum()<50 or bg.sum()<50:raise ValueError("insufficient edge color support")
    # Nearest confident interior fabric and already recovered real background.
    ix=distance_transform_edt(~fg,return_distances=False,return_indices=True)
    bx=distance_transform_edt(~bg,return_distances=False,return_indices=True)
    f=image[ix[0],ix[1]].astype(np.float32)
    b=image[bx[0],bx[1]].astype(np.float32)
    # Where the original really was background, its true pixel is preferable.
    b[old==0]=original[old==0]
    v=f-b;den=(v*v).sum(axis=2)
    a=np.clip(((image.astype(np.float32)-b)*v).sum(axis=2)/np.maximum(den,1),0,1)
    approx=b+a[:,:,None]*v
    err=np.linalg.norm(image.astype(np.float32)-approx,axis=2)
    # Guard against altering low-contrast or legitimate fabric highlights.
    # Projection preserves actual observed coverage, rather than thresholding
    # a hard mask. If no chromatic fringe is detected, keep the exact image.
    use=band&(den>35**2)&(err>5.5)
    strength=np.clip((err-5.5)/14,0,1)*use
    out=np.round(image.astype(np.float32)*(1-strength[:,:,None])+approx*strength[:,:,None]).astype(np.uint8)
    out[~use]=image[~use]
    return out,{"changed_edge_pixels":int(np.count_nonzero(np.any(out!=image,axis=2))),"unchanged_outside_edge":bool(np.array_equal(out[~band],image[~band])),"protected_pixels_identical":bool(np.array_equal(out[protected],image[protected]))}
