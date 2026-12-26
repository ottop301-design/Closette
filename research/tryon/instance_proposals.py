"""Research-only extraction proposals from one wearer photograph.
Semantic masks protect hands/background; instance masks suggest separate layers.
A proposal is visible material only and requires user confirmation.
"""
from dataclasses import dataclass
import numpy as np
from semantic_composite import ID, mask_for

GROUPS = {
    'short_sleeve_top': 'top', 'long_sleeve_top': 'top',
    'vest': 'top', 'sling': 'top',
    'short_sleeve_outwear': 'outerwear', 'long_sleeve_outwear': 'outerwear',
    'shorts': 'shorts', 'trousers': 'pants', 'skirt': 'skirt',
    'short_sleeve_dress': 'dress', 'long_sleeve_dress': 'dress',
    'vest_dress': 'dress', 'sling_dress': 'dress',
}
SEMANTIC = {'top':{'top'},'outerwear':{'top'},'shorts':{'pants'},
            'pants':{'pants'},'skirt':{'skirt'},'dress':{'dress'}}
@dataclass
class Proposal:
    category: str
    mask: np.ndarray
    confidence: float | None
    needs_review: bool
    visible_only: bool = True

def candidates(labels, instances, *, min_conf=.45, min_pixels=32):
    """Deduplicate fragments by category, constrain to matching semantic pixels.
    Conflicting category pixels are left unassigned, not saved twice.
    For overlapping outerwear and top, keep only the visible supported evidence.
    Instances are not necessarily full objects and no hidden region is invented.
    Single wearer only; multiple people require a user-selected crop first.
    """
    labels=np.asarray(labels)
    if labels.ndim!=2 or labels.dtype.kind not in 'ui' or np.any(labels<0) or np.any(labels>=len(ID)):
        raise ValueError('invalid label map')
    if not 0<=min_conf<=1 or min_pixels<1:raise ValueError('invalid thresholds')
    grouped={}
    for inst in instances:
        group=GROUPS.get(inst['class'])
        score=float(inst['score'])
        if group is None or not np.isfinite(score) or score<min_conf or score>1:continue
        m=np.asarray(inst['mask'],dtype=bool)
        if m.shape!=labels.shape:raise ValueError('instance/semantic image mismatch')
        m=m & mask_for(labels,SEMANTIC[group])
        if m.sum()<min_pixels:continue
        if group not in grouped:grouped[group]=[m.copy(),score]
        else:
            grouped[group][0] |= m
            grouped[group][1] = max(score,grouped[group][1])
    groups=list(grouped)
    # A single trousers/skirt/dress detection may cover only one visible
    # component (e.g. a bent leg). Recover same-class visible pixels using
    # the semantic model, not an invented rectangle or geometric fill.
    # Do NOT do this for outerwear: a second top may be visible underneath.
    expanded=set()
    for group in groups:
        if group not in ('top','pants','shorts','skirt','dress'):continue
        if sum(bool(SEMANTIC[g]&SEMANTIC[group]) for g in groups)!=1:continue
        semantic=mask_for(labels,SEMANTIC[group])
        current=grouped[group][0]
        fraction=current.sum()/max(1,semantic.sum())
        threshold=.60 if group=='top' else .25
        if threshold<=fraction<.95:
            grouped[group][0]=semantic
            expanded.add(group)
    multiplicity=np.zeros(labels.shape,np.uint8)
    for m,_ in grouped.values():multiplicity+=m
    out=[]
    occupied=np.zeros_like(labels,dtype=bool)
    # Conflict between e.g. jacket and top stays unassigned. Do not duplicate.
    for group in groups:
        m,score=grouped[group]
        unique=m & (multiplicity==1)
        if unique.sum()<min_pixels:continue
        area=mask_for(labels,SEMANTIC[group]).sum()
        incomplete=unique.sum()<.8*max(1,area)
        out.append(Proposal(group,unique,score,bool(incomplete or group in expanded or np.any(m&(multiplicity>1)) or score<.7)))
        occupied|=unique
    # Fallback for visible semantic regions unknown to the instance model.
    # A generic upper garment is intentionally NOT identified as a jacket.
    for label in ('top','pants','skirt','dress','shoe','hat','scarf','belt','bag'):
        region=mask_for(labels,{label})
        related=[g for g in groups if label in SEMANTIC[g]]
        if related:
            continue # ambiguous/partial pixels require manual correction
        m=region & ~occupied
        if m.sum()>=max(min_pixels,round(labels.size*.001)):out.append(Proposal(label,m,None,True))
    return out

def crop_rgba(image, proposal):
    image=np.asarray(image)
    mask=np.asarray(proposal.mask,dtype=bool)
    if image.shape!=(*mask.shape,3) or image.dtype!=np.uint8 or not mask.any():
        raise ValueError('invalid proposal/image')
    ys,xs=np.where(mask);l,t,r,b=int(xs.min()),int(ys.min()),int(xs.max()+1),int(ys.max()+1)
    alpha=mask[t:b,l:r].astype(np.uint8)*255
    rgb=image[t:b,l:r].copy();rgb[alpha==0]=0
    return np.dstack((rgb,alpha)),(l,t,r,b)
