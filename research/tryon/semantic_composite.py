"""Research-only local semantic compositing. No network or generated clothing model.
Use the same canonical labels for source and a neural renderer's candidate image.
The candidate must depict the same camera/view/pose. This is not a garment warp.
"""
from dataclasses import dataclass
import numpy as np
from scipy import ndimage as ndi

LABELS = ('background','face','hair','top','dress','skirt','pants','belt','bag',
          'hat','scarf','glasses','arm','hand','leg','shoe','torso','jewelry')
ID = {label:i for i,label in enumerate(LABELS)}
# Explicit category-specific allowlists. No other garment category is eligible.
# Layers within a semantic "top" class cannot be isolated with this parser.
POLICY = {
    'top': ({'top'}, {'torso','arm'}, {'torso'}),
    'pants': ({'pants'}, {'leg'}, {'leg'}),
    'skirt': ({'skirt'}, {'leg'}, {'leg'}),
    'dress': ({'dress'}, {'torso','arm','leg'}, {'torso','leg'}),
}
@dataclass
class Composite:
    image: np.ndarray
    edit_mask: np.ndarray
    alpha: np.ndarray
    anchor_overlap: float
    candidate_area: int

def canonical_map(map_, labels):
    """Convert parser label ids to common labels; unknowns fail closed."""
    a=np.asarray(map_)
    if a.ndim!=2 or a.dtype.kind not in 'ui' or np.any(a<0) or np.any(a>=len(labels)):
        raise ValueError('invalid label map')
    try: lookup=np.array([ID[l] for l in labels],dtype=np.uint8)
    except KeyError as exc: raise ValueError('unknown parser label') from exc
    return lookup[a]

def mask_for(labels, names):
    return np.isin(labels,[ID[x] for x in names])

def extract_visible(image, labels, category, min_pixels=32):
    """A transparent, tightly cropped, visible semantic garment region.
    Never reconstructs hidden material, never identifies two same-class layers.
    """
    if category not in ('top','pants','skirt','dress','shoe','hat','scarf','belt','bag'):
        raise ValueError('unsupported extraction category')
    a=np.asarray(image)
    if a.ndim!=3 or a.shape[2]!=3 or a.dtype!=np.uint8 or a.shape[:2]!=labels.shape:
        raise ValueError('image/labels not aligned')
    m=mask_for(labels,{category})
    if m.sum()<min_pixels: return None
    ys,xs=np.where(m); left,right=int(xs.min()),int(xs.max())+1
    top,bottom=int(ys.min()),int(ys.max())+1
    rgb=a[top:bottom,left:right].copy()
    alpha=m[top:bottom,left:right].astype(np.uint8)*255
    rgb[alpha==0]=0
    return np.dstack((rgb,alpha)),(left,top,right,bottom)

def compose(source, candidate, source_labels, candidate_labels, category, *,
            max_expansion_fraction=.12, feather_px=1.5, min_anchor_overlap=.22):
    """Composite one neural candidate into a bounded semantic garment region.
    Fail rather than silently stamping a wrong or disconnected garment.
    No face/hair/hand/accessory or other garment pixel may change.
    A generated candidate expands onto only eligible skin/background near anchor.
    Existing garment pixels must be replaced, including newly uncovered areas.
    """
    if category not in POLICY: raise ValueError('unsupported composite category')
    source,candidate=np.asarray(source),np.asarray(candidate)
    if source.shape!=candidate.shape or source.dtype!=np.uint8 or candidate.dtype!=np.uint8 or source.ndim!=3 or source.shape[-1]!=3:
        raise ValueError('aligned uint8 RGB inputs required')
    h,w=source.shape[:2]
    for labels in (source_labels,candidate_labels):
        if labels.shape!=(h,w) or labels.dtype.kind not in 'ui' or np.any(labels<0) or np.any(labels>=len(LABELS)):
            raise ValueError('invalid aligned semantic labels')
    if not (0<=max_expansion_fraction<=.25 and 0<=feather_px<=8 and 0<min_anchor_overlap<=1):
        raise ValueError('invalid composite parameters')
    target,eligible,body_anchor=POLICY[category]
    # The source and synthesis must share the same camera pose. Reject
    # large shifts in stable head/foot landmarks before any compositing.
    # This gate measures semantic registration, not biometric identity.
    for stable in ({'face','hair','hat'}, {'shoe'}):
        original=mask_for(source_labels,stable)
        predicted=mask_for(candidate_labels,stable)
        if original.sum()>=32:
            iou=np.count_nonzero(original&predicted)/max(1,np.count_nonzero(original|predicted))
            if iou<.30:raise ValueError('candidate pose/view registration failed')
    old=mask_for(source_labels,target)
    new=mask_for(candidate_labels,target)
    anchor=old if old.sum()>=32 else mask_for(source_labels,body_anchor)
    if min(anchor.sum(),new.sum())<32: raise ValueError('missing garment/body anchor')
    # Candidate must actually overlap the intended body part. This rejects
    # hallucinated, misplaced masks before any output is shown.
    overlap=float(np.count_nonzero(new & anchor))/float(min(new.sum(),anchor.sum()))
    if overlap<min_anchor_overlap: raise ValueError('candidate disconnected from intended body region')
    # Use anchor width, not image size, to cap expansion.
    _,xs=np.where(anchor); width=int(xs.max()-xs.min()+1)
    distance=ndi.distance_transform_edt(~anchor)
    nearby=distance<=max(2,round(width*max_expansion_fraction))
    allowed=mask_for(source_labels,target|eligible|{'background'})
    expansion=new & nearby & allowed
    edit=old | expansion
    # No disconnected splashes: each component must touch the actual anchor.
    comps,n=ndi.label(edit)
    touching=np.unique(comps[anchor & edit]); touching=touching[touching!=0]
    edit=np.isin(comps,touching)
    if edit.sum()<32: raise ValueError('candidate has no usable edit region')
    # Feather only WITHIN edit boundary; never leak into protected labels.
    if feather_px:
        alpha=np.minimum(1,ndi.distance_transform_edt(edit)/feather_px).astype(np.float32)
    else: alpha=edit.astype(np.float32)
    # Copy untouched source exactly, even if the generator changes colors
    # or pixel positions everywhere outside the garment.
    output=source.copy()
    output[edit]=np.rint(source[edit]*(1-alpha[edit,None])+candidate[edit]*alpha[edit,None]).clip(0,255).astype(np.uint8)
    return Composite(output,edit,alpha,overlap,int(new.sum()))
