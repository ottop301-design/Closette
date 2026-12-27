"""Reconcile a localized learned sweatshirt hem with the original learned upper.

This never synthesizes missing cloth. The garment must already pass semantic,
color and fit gates. Adjust excessive fine-scale contrast only in the repaired
interior, preserve folds, actual hem, every sleeve, edges and adjacent items.
"""
import numpy as np, cv2
from fabric_detail import masked_blur

def reconcile_repaired_hem_texture(reference,img,base_labels,labels,editable,geometry_approved=False):
    if geometry_approved is not True:raise ValueError('fit and coverage must pass first')
    r=np.asarray(reference,dtype=np.uint8);g=np.asarray(img,dtype=np.uint8);old=np.asarray(base_labels);new=np.asarray(labels);e=np.asarray(editable,dtype=bool)
    if g.shape[:2]!=old.shape or old.shape!=new.shape or old.shape!=e.shape or r.ndim!=3 or r.shape[2]!=4:raise ValueError('unregistered repaired hem')
    rlab=cv2.cvtColor(r[...,:3].astype(np.float32)/255,cv2.COLOR_RGB2LAB);refs=rlab[r[...,3]>220]
    if len(refs)<200:raise ValueError('missing reference cloth')
    lo,hi=np.quantile(refs,[.05,.95],axis=0)
    if np.linalg.norm(hi[1:]-lo[1:])>13 or hi[0]-lo[0]>37:raise ValueError('not a solid regular sweatshirt')
    h,w=old.shape;scale=max(.7,h/1024);source=old==3;fabric=new==3
    rows=np.flatnonzero(source.sum(1)>max(12,source.sum(1).max()*.35))
    if len(rows)<50:raise ValueError('missing source torso')
    t,b=int(rows[0]),int(rows[-1]);length=b-t;yy=np.arange(h)[:,None]
    lab=cv2.cvtColor(g.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    shared=source&fabric
    dist=cv2.distanceTransform(shared.astype(np.uint8),cv2.DIST_L2,5)
    core=shared&(dist>6*scale)
    upper=core&(yy>=t+.32*length)&(yy<t+.48*length)
    lower=core&(yy>=t+.62*length)&(yy<t+.87*length)
    if min(upper.sum(),lower.sum())<300:raise ValueError('cannot verify both cloth panels')
    blur=masked_blur(lab[...,0],shared,1.35*scale)
    residual=lab[...,0]-blur
    # Robust fine-scale amplitude, not luminance range (real drape retained).
    ru=float(np.quantile(np.abs(residual[upper]),.80));rl=float(np.quantile(np.abs(residual[lower]),.80))
    target=max(.65,ru*1.55)
    if rl<target*1.25:return g.copy(),{'changed_pixels':0,'reason':'texture already consistent','upper_residual':round(ru,3),'lower_residual':round(rl,3)}
    damp=float(np.clip(1-target/max(rl,.001),0,.78))
    # Transition smoothly from the regenerated upper overlap; preserve the
    # actual ribbed waistband and structural wrinkles near the bottom.
    start=np.clip((yy-(t+.49*length))/(.12*length),0,1)
    stop=np.clip(((t+.965*length)-yy)/(.09*length),0,1)
    edge=np.clip((dist-4*scale)/(6*scale),0,1)
    weight=damp*start*stop*edge*e*shared
    lab[...,0]=np.clip(lab[...,0]-residual*weight,0,100)
    use=weight>0
    out=np.round(np.clip(cv2.cvtColor(lab,cv2.COLOR_LAB2RGB),0,1)*255).astype(np.uint8);out[~use]=g[~use]
    return out,{'changed_pixels':int(np.count_nonzero(np.any(out!=g,axis=2))),'upper_residual':round(ru,3),'lower_residual':round(rl,3),'fine_contrast_damping':round(damp,3),'outside_interior_identical':bool(np.array_equal(out[~use],g[~use])),'hem_edge_preserved':bool(np.array_equal(out[yy[:,0]>=t+.965*length],g[yy[:,0]>=t+.965*length]))}
