"""Small reusable preparation contract for local saved wardrobe/body images."""
import numpy as np
import cv2

# FASHN labels and MediaPipe Pose landmark indices.
CATEGORIES={"tops":("upper",1),"bottoms":("lower",2),"one-pieces":("full",3)}
# COCO/DWpose order; MediaPipe specifies the subject's anatomical side.
# Mid-shoulders gives neck. Missing peripheral landmarks can be omitted;
# absence of a required body location must never silently use a generic body.
DW_INDICES=(0,None,12,14,16,11,13,15,24,26,28,23,25,27,5,2,8,7)
REQUIRED={"tops":(11,12,13,14,15,16,23,24),
          "bottoms":(23,24,25,26,27,28),
          "one-pieces":(11,12,13,14,15,16,23,24,25,26,27,28)}

def pose_to_dw(landmarks,category,visibility=.45):
    if category not in CATEGORIES:raise ValueError("unsupported category")
    a=np.asarray(landmarks,dtype=np.float32)
    if a.ndim!=2 or a.shape[0]!=33 or a.shape[1]<3:raise ValueError("need 33 x/y/visibility landmarks")
    a=a[:,:3]
    valid=np.isfinite(a).all(axis=1)&(a[:,2]>=visibility)&(a[:,0]>=0)&(a[:,0]<=1)&(a[:,1]>=0)&(a[:,1]<=1)
    if not valid[list(REQUIRED[category])].all():raise ValueError("required body pose not visible")
    points=np.full((18,2),-1,dtype=np.float32);indices=np.full((1,18),-1,dtype=np.int64)
    for i,mp in enumerate(DW_INDICES):
        if mp is None:
            if valid[11] and valid[12]:points[i]=(a[11,:2]+a[12,:2])/2;indices[0,i]=i
        elif valid[mp]:points[i]=a[mp,:2];indices[0,i]=i
    return points,indices

def build_edit_zone(base,labels,agnostic,category):
    """Generous edit room from category semantics; never uses an overlaid garment."""
    base=np.asarray(base);labels=np.asarray(labels);agnostic=np.asarray(agnostic)
    if category not in CATEGORIES:raise ValueError("unsupported category")
    if base.ndim!=3 or base.shape[2]!=3 or base.shape[:2]!=labels.shape or base.shape!=agnostic.shape:
        raise ValueError("input image, parser, agnostic dimensions must agree")
    if min(base.shape[:2])<128:raise ValueError("photo too small")
    targets={"bottoms":[5,6,14],"tops":[3,4,10,12,16],"one-pieces":[3,4,5,6,10,12,14,16]}[category]
    protected=np.isin(labels,[1,2,9,11,13,15,17]+({"bottoms":[3,12],"tops":[6,14],"one-pieces":[]}[category]))
    target=np.isin(labels,targets)
    if np.count_nonzero(target)<max(50,base.shape[0]*base.shape[1]*.015):
        raise ValueError("target body region missing from parser")
    mask=(np.any(agnostic!=base,axis=2)|target).astype(np.uint8)*255
    # Scale the allowance with photograph height without shrinking full-res detail.
    k=max(3,round(base.shape[0]*25/1024))|1
    mask=cv2.dilate(mask,np.ones((k,k),np.uint8))
    mask[protected]=0
    conditioning=base.copy();conditioning[mask>0]=127
    blur=max(3,round(base.shape[0]*9/1024))|1
    mask=cv2.GaussianBlur(mask,(blur,blur),max(.5,base.shape[0]*2/1024))
    mask[protected]=0
    return conditioning,mask,protected

def protect_pixels(original,generated,mask,protected):
    original=np.asarray(original,dtype=np.uint8);generated=np.asarray(generated,dtype=np.uint8)
    mask=np.asarray(mask,dtype=np.uint8).copy();protected=np.asarray(protected,dtype=bool)
    if original.shape!=generated.shape or original.shape[:2]!=mask.shape or protected.shape!=mask.shape:
        raise ValueError("composite dimensions differ")
    mask[protected]=0
    a=mask[:,:,None].astype(np.float32)/255
    return np.round(generated*a+original*(1-a)).astype(np.uint8)

def waist_condition_hint(conditioning,base,labels,mask):
    """Keep actual upper hip anatomy visible in model conditioning only.

    The output region is still initialized with noise and entirely generated.
    This cue never copies existing shorts into the output or creates a warp.
    """
    base=np.asarray(base);labels=np.asarray(labels);result=np.asarray(conditioning).copy()
    existing=np.isin(labels,[5,6]);rows=np.where(existing)[0]
    if len(rows)<100:raise ValueError("no reliably detected original waist")
    waist=int(np.quantile(rows,.02))
    # Preserve the top 7.5% of photo height (pelvis/upper thigh) as a shape
    # hint; lower target area stays agnostic so garment length can change.
    y=np.arange(labels.shape[0])[:,None]
    stop=waist+round(labels.shape[0]*.075)
    # Taper the conditioning cue at the lower edge instead of making a seam.
    ramp=np.clip((stop-y)/max(1,labels.shape[0]*.022),0,1)
    alpha=(ramp*existing*(mask>0))[:,:,None].astype(np.float32)
    result=np.round(result*(1-alpha)+base*alpha).astype(np.uint8)
    return result

def bound_top_edit_zone(base,labels,mask,protected,margin_ratio=.034):
    """Experimental same-category short-sleeve context for complex scenes.

    The official agnostic polygon can include large swathes of unrelated
    background. Bound editable context to actual parsed shirt, arms and torso
    dilated by a scale-aware envelope. Keep current source exact elsewhere.
    Do not use for long sleeves or larger category changes.
    """
    base=np.asarray(base);labels=np.asarray(labels);mask=np.asarray(mask,dtype=np.uint8)
    protected=np.asarray(protected,dtype=bool)
    if base.ndim!=3 or base.shape[:2]!=labels.shape or labels.shape!=mask.shape or labels.shape!=protected.shape:
        raise ValueError("unregistered top envelope")
    if not .015<=margin_ratio<=.065:raise ValueError("invalid short-sleeve margin")
    target=np.isin(labels,[3,12,16])
    if (labels==3).sum()<max(200,base.shape[0]*base.shape[1]*.015):raise ValueError("missing source shirt")
    h=labels.shape[0];margin=max(8,h*margin_ratio)
    dist=cv2.distanceTransform((~target).astype(np.uint8),cv2.DIST_L2,5)
    envelope=np.clip((margin-dist)/max(3.,h*.006),0,1)
    limited=np.round(mask.astype(np.float32)*envelope).astype(np.uint8);limited[protected]=0
    conditioning=base.copy();conditioning[limited>0]=127
    return conditioning,limited,{"editable_before":int((mask>0).sum()),"editable_after":int((limited>0).sum()),"margin_pixels":round(margin,2)}
