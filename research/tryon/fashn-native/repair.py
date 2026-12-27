"""Research: recover an incorrect generated waist without regenerating valid legs.

The previous image must be a real learned-model output, not a 2D composite.
The original photo provides only a body/waist conditioning cue. All changed
output pixels remain a learned inpainting result; no flat-lay texture overlay.
"""
import cv2
import numpy as np

def waist_row(labels,ids):
    widths=np.isin(labels,ids).sum(axis=1)
    nonzero=widths[widths>0]
    if len(nonzero)<8:raise ValueError("insufficient waistband rows")
    good=(widths>=max(4,np.quantile(nonzero,.9)*.45)).astype(np.int32)
    rows=np.where(np.convolve(good,np.ones(5,dtype=np.int32),mode="valid")==5)[0]
    if not len(rows):raise ValueError("missing reliable waistband")
    return int(rows[0])

def prepare_waist_repair(original,prior,source_labels,prior_labels,allowed,protected,hint="neutral"):
    """Build a bounded, feathered edit zone and optional fabric-neutral hip cue."""
    original=np.asarray(original,dtype=np.uint8)
    prior=np.asarray(prior,dtype=np.uint8)
    source_labels=np.asarray(source_labels);prior_labels=np.asarray(prior_labels)
    allowed=np.asarray(allowed,dtype=np.uint8);protected=np.asarray(protected,dtype=bool)
    shape=original.shape[:2]
    if original.shape!=prior.shape or any(x.shape!=shape for x in [source_labels,prior_labels,allowed,protected]):
        raise ValueError("repair images, masks and labels must share exact source coordinates")
    if hint not in ("neutral","mask"):raise ValueError("unsupported repair cue")
    h,w=shape
    before=waist_row(source_labels,[5,6]);after=waist_row(prior_labels,[6])
    shift=(after-before)/h
    if not .035<shift<.23:raise ValueError("repair requires a localized missing-waist defect")
    shoes=np.where(source_labels==15)[0]
    if len(shoes)<50:raise ValueError("feet not visible")
    # Keep a generous overlap below the incorrect edge, while preserving lower
    # legs and cuffs. All pixels outside the region are identical to the prior.
    top=max(0,before-round(h*.025));bottom=min(int(np.quantile(shoes,.05))-round(h*.05),after+round(h*.075))
    fade=max(3,round(h*.025));y=np.arange(h)[:,None]
    window=np.clip((bottom-y)/fade,0,1)*(y>=top)
    mask=np.round(allowed.astype(np.float32)*window).astype(np.uint8)
    mask[protected]=0
    if np.count_nonzero(mask)<max(200,h*w*.015):raise ValueError("repair region too small")
    conditioning=prior.copy()
    # Mask where fully editable, feather into the intact generated lower fabric.
    alpha=mask[:,:,None].astype(np.float32)/255
    conditioning=np.round(prior*(1-alpha)+127*alpha).astype(np.uint8)
    if hint=="neutral":
        # Tone-normalize the original waist silhouette against the previously
        # generated leg fabric. This is a conditioning image only (not seed or
        # paste). It removes the original navy color, avoiding prior leakage.
        old=np.isin(source_labels,[5,6])
        good=(prior_labels==6)&(y>=after+round(h*.03))&(y<=bottom+round(h*.13))
        if min(np.count_nonzero(old),np.count_nonzero(good))<200:raise ValueError("insufficient fabric for neutral cue")
        oldlab=cv2.cvtColor(original.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
        newlab=cv2.cvtColor(prior.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
        delta=np.median(newlab[good],axis=0)-np.median(oldlab[old],axis=0)
        shifted=oldlab+delta.astype(np.float32)
        shifted[...,0]=np.clip(shifted[...,0],0,100)
        cue=np.round(np.clip(cv2.cvtColor(shifted,cv2.COLOR_LAB2RGB),0,1)*255).astype(np.uint8)
        # Preserve changing garment lengths; the cue applies only above
        # the previous incorrect waistband and softly joins actual new fabric.
        lift=np.clip((after+round(h*.026)-y)/max(1,h*.045),0,1)
        weight=(lift*old*(mask.astype(np.float32)/255))[:,:,None]
        conditioning=np.round(conditioning*(1-weight)+cue*weight).astype(np.uint8)
    return conditioning,mask,{"source_waist_y":before,"prior_waist_y":after,"repair_top":top,"repair_bottom":bottom,"waist_shift":float(shift),"cue":hint}
