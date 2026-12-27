"""Experimental fitted short-sleeve generation on actual photographed anatomy.

Visual regular-fit prior, not inferred garment sizing in centimetres.
No shape or garment image is pasted onto the body; cues condition inference.
Only for a standing, near-front source already wearing a short-sleeve tee.
"""
import numpy as np
import cv2

def regular_tee_zone(base,labels,mask,protected,points):
    base=np.asarray(base,dtype=np.uint8);labels=np.asarray(labels);mask=np.asarray(mask,dtype=np.uint8)
    protected=np.asarray(protected,dtype=bool);points=np.asarray(points)
    h,w=labels.shape
    if base.shape!=(h,w,3) or mask.shape!=(h,w) or protected.shape!=(h,w) or points.shape!=(18,2):
        raise ValueError("unregistered regular tee context")
    # Actual left/right shoulder, elbow, hip from DWpose, not generic body proportions.
    p=points*np.array([w,h])
    shoulder=p[[2,5]];elbow=p[[3,6]];hip=p[[8,11]]
    if np.any(np.concatenate([shoulder,elbow,hip])<0):raise ValueError("missing torso pose")
    sw=np.linalg.norm(shoulder[0]-shoulder[1]);upper=np.linalg.norm(shoulder-elbow,axis=1)
    if sw<40 or np.any(upper<35) or abs(shoulder[0,1]-shoulder[1,1])>sw*.22 or np.any(elbow[:,1]-shoulder[:,1]<upper*.6):
        raise ValueError("regular standing tee requires visible near-front relaxed shoulders and arms")
    shirt=labels==3
    if shirt.sum()<400 or (labels==12).sum()<200:raise ValueError("source short sleeve must be visible")
    # Allow actual torso a small amount of fabric ease, and a modestly longer
    # sleeve. No edit to the entire forearm, so oversized hanging sleeves are
    # not a successful output. Limits are body-relative, not image-specific.
    side=max(4,round(sw*.060));vertical=max(5,round(float(np.median(upper))*.115))
    k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*side+1,2*vertical+1))
    core=cv2.dilate(shirt.astype(np.uint8),k)>0
    dist=cv2.distanceTransform((~core).astype(np.uint8),cv2.DIST_L2,5)
    feather=max(3,round(sw*.018))
    envelope=np.clip(1-dist/feather,0,1)
    limited=np.round(255*envelope).astype(np.uint8)
    # Keep all old shirt pixels fully editable, excluding parser-protected
    # other garments, face/neck/hand and other original pixels.
    limited[shirt]=255;limited[protected]=0
    # Enforce actual source garment edit envelope, not official wide arm polygon.
    limited=np.minimum(limited,np.maximum(mask,shirt.astype(np.uint8)*255))
    limited[protected]=0
    return limited,{"shoulder_width_pixels":round(float(sw),2),"upper_arm_pixels":[round(float(v),2) for v in upper],"side_ease_pixels":side,"cuff_ease_pixels":vertical,"editable_before":int((mask>0).sum()),"editable_after":int((limited>0).sum()),"interpretation":"visual regular fit; no physical size inference"}

def neutral_tee_cue(base,labels,reference):
    """Preserve real source folds and silhouette, normalize cloth tone only in conditioning."""
    base=np.asarray(base,dtype=np.uint8);labels=np.asarray(labels);ref=np.asarray(reference,dtype=np.uint8)
    if base.shape[:2]!=labels.shape or ref.ndim!=3 or ref.shape[2]!=4:raise ValueError("unregistered cue")
    m=labels==3;sm=ref[...,3]>220
    if min(m.sum(),sm.sum())<200:raise ValueError("missing garment")
    lab=cv2.cvtColor(base.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    rlab=cv2.cvtColor(ref[...,:3].astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    src=lab[...,0][m];target=np.median(rlab[sm],axis=0)
    # Cue retains the source volume/lighting, not its old color. Source print
    # suppression only in conditioning, never copied into generated output.
    l=np.clip((lab[...,0]-np.median(src))*.65,-22,22)+target[0]
    adjusted=lab.copy();adjusted[...,0]=np.clip(l,0,100);adjusted[...,1:]=target[1:]
    color=np.round(np.clip(cv2.cvtColor(adjusted,cv2.COLOR_LAB2RGB),0,1)*255).astype(np.uint8)
    out=base.copy();out[m]=color[m];return out

def upper_focus_box(labels,points):
    labels=np.asarray(labels);p=np.asarray(points,dtype=np.float32)
    h,w=labels.shape;p=p*np.array([w,h],dtype=np.float32)
    # Head, entire shirt, arms/hands through hand tips and a portion of waist.
    keep=np.isin(labels,[1,2,3,9,12,13,16,17])
    ys,xs=np.where(keep)
    if len(xs)<500 or np.any(p[[2,5,3,6,4,7,8,11]]<0):raise ValueError("insufficient upper crop pose")
    sw=np.linalg.norm(p[2]-p[5])
    x0=max(0,float(xs.min())-sw*.16);x1=min(w,float(xs.max()+1)+sw*.16)
    y0=max(0,float(ys.min())-sw*.14);y1=min(h,max(float(ys.max()+1)+sw*.15,float(max(p[8,1],p[11,1]))+sw*.42))
    # Aspect-preserving focus; expand rather than crop off required features.
    ch=max(y1-y0,(x1-x0)*1.5);cw=ch/1.5
    if ch>h or cw>w:raise ValueError("cannot crop complete upper body")
    cx=(x0+x1)/2;cy=(y0+y1)/2
    left=int(round(np.clip(cx-cw/2,0,w-cw)));top=int(round(np.clip(cy-ch/2,0,h-ch)))
    right=min(w,left+round(cw));bottom=min(h,top+round(ch))
    if (right-left)*(bottom-top)>=h*w*.83:raise ValueError("upper focus would not add detail")
    return left,top,right,bottom

def remap_pose(points,subset,box,shape):
    h,w=shape;x0,y0,x1,y1=box
    out=np.asarray(points,dtype=np.float32).copy();vis=np.asarray(subset).copy()
    out[:,0]=(out[:,0]*w-x0)/(x1-x0);out[:,1]=(out[:,1]*h-y0)/(y1-y0)
    valid=np.isfinite(out).all(axis=1)&(out>=0).all(axis=1)&(out<=1).all(axis=1)&(vis[0]>=0)
    out[~valid]=-1;vis[0,~valid]=-1
    if not valid[[2,3,4,5,6,7,8,11]].all():raise ValueError("crop cut off required joints")
    return out,vis

def regular_long_sleeve_zone(base,labels,mask,protected,points):
    """Allow real full arms to become sleeves; preserve hands and trousers."""
    base=np.asarray(base,dtype=np.uint8);labels=np.asarray(labels);mask=np.asarray(mask,dtype=np.uint8)
    protected=np.asarray(protected,dtype=bool);points=np.asarray(points)
    h,w=labels.shape
    if base.shape!=(h,w,3) or mask.shape!=(h,w) or protected.shape!=(h,w) or points.shape!=(18,2):
        raise ValueError("unregistered long sleeve context")
    p=points*np.array([w,h]);shoulder=p[[2,5]];elbow=p[[3,6]];wr=p[[4,7]]
    if np.any(np.concatenate([shoulder,elbow,wr])<0):raise ValueError("missing arm pose")
    sw=np.linalg.norm(shoulder[0]-shoulder[1])
    if sw<40 or abs(shoulder[0,1]-shoulder[1,1])>sw*.22 or np.any(wr[:,1]-elbow[:,1]<sw*.15):
        raise ValueError("regular sweatshirt requires visible standing relaxed arms")
    shirt=labels==3;arms=labels==12
    if min(shirt.sum(),arms.sum())<400:raise ValueError("visible source short sleeves and arms required")
    # Wider material ease for sweatshirt than tee, but restrict to actual arm
    # shape and hand boundary: don't ask model to synthesize whole background.
    side=max(5,round(sw*.078));vertical=max(5,round(sw*.055))
    k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*side+1,2*vertical+1))
    core=cv2.dilate((shirt|arms).astype(np.uint8),k)>0
    dist=cv2.distanceTransform((~core).astype(np.uint8),cv2.DIST_L2,5)
    limited=np.round(255*np.clip(1-dist/max(3,sw*.018),0,1)).astype(np.uint8)
    limited[shirt|arms]=255;limited[protected]=0
    limited=np.minimum(limited,np.maximum(mask,(shirt|arms).astype(np.uint8)*255))
    limited[protected]=0
    return limited,{"shoulder_width_pixels":round(float(sw),2),"side_ease_pixels":side,"editable_before":int((mask>0).sum()),"editable_after":int((limited>0).sum()),"interpretation":"visual regular sweatshirt; sleeves may extend to wrists, hands protected"}

def prepare_sweatshirt_hem_repair(original,prior,source_labels,prior_labels,allowed,protected,reference):
    """Regenerate a cropped/hallucinated lower sweatshirt independently.

    Keep upper garment and sleeves from the real learned sample. Condition
    only on the measured original lower torso outline and reference cloth tone;
    the lower torso output is initialized with noise, not pasted from source.
    """
    original=np.asarray(original,dtype=np.uint8);prior=np.asarray(prior,dtype=np.uint8)
    old=np.asarray(source_labels);new=np.asarray(prior_labels);allowed=np.asarray(allowed,dtype=np.uint8);protected=np.asarray(protected,dtype=bool)
    h,w=old.shape
    if original.shape!=prior.shape or original.shape!=(h,w,3) or any(x.shape!=(h,w) for x in [new,allowed,protected]):raise ValueError("unregistered sweatshirt repair")
    if not np.array_equal(prior[protected],original[protected]):raise ValueError("prior changed original protected body or clothing")
    shirt=old==3;rows=np.flatnonzero(shirt.sum(axis=1)>max(12,shirt.sum(axis=1).max()*.35))
    if len(rows)<50:raise ValueError("source torso is missing")
    top,bottom=int(rows[0]),int(rows[-1]);length=bottom-top
    y0=top+round(length*.49);finish=min(h,bottom+round(length*.025))
    # Verify localized defect in the central bottom portion, without editing
    # either sleeve. A bad full garment cannot enter this targeted path.
    yy,xx=np.indices((h,w))
    lower=shirt&(yy>=top+.67*length)&(yy<=bottom-3)
    upper=shirt&(yy>=top+.18*length)&(yy<top+.43*length)
    if min(lower.sum(),upper.sum())<200:raise ValueError("missing torso support")
    if np.count_nonzero(upper&(new==3))/upper.sum()<.70:raise ValueError("upper sweater is not reliably present")
    ref=np.asarray(reference,dtype=np.uint8);rl=ref[...,:3][ref[...,3]>220].astype(float)
    if len(rl)<200:raise ValueError("missing reference")
    # Use actual reference Lab chroma/brightness, detect the missing area even
    # if semantic parsing mistakenly labels the invented blue block as a top.
    pl=cv2.cvtColor(prior.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    refl=cv2.cvtColor(ref[...,:3].astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    tone=np.median(refl[ref[...,3]>220],axis=0)
    defect=(new!=3)|(np.linalg.norm(pl-tone,axis=2)>28)
    fraction=float((defect&lower).sum()/lower.sum())
    if fraction<.16:raise ValueError("no localized missing/different lower sweater")
    side=max(5,round(length*.045))
    torso=cv2.dilate(shirt.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*side+1,7)))>0
    ramp=np.clip((yy-y0)/max(5.,length*.08),0,1)*(yy<=finish)
    # Leave existing skin/forearms, hands, pants and previously generated sleeves unchanged.
    mask=np.round(allowed.astype(np.float32)*ramp*torso*(~np.isin(old,[12,13,6,14]))).astype(np.uint8)
    mask[protected]=0
    if mask.sum()/255<2000:raise ValueError("repair region too small")
    cue=neutral_tee_cue(original,old,reference)
    alpha=mask[...,None].astype(np.float32)/255
    conditioning=np.round(prior*(1-alpha)+cue*alpha).astype(np.uint8)
    return conditioning,mask,{"lower_defect_fraction":round(fraction,4),"repair_top":y0,"repair_bottom":finish,"editable_pixels":int((mask>0).sum())}


def reference_hem_seed(original, conditioning, source_labels, repair_mask, reference):
    """Use the real flat-lay lower panel as a localized diffusion seed.

    This is deliberately separate from the final image: a soft, registered
    garment cue is noised and then regenerated by the learned model. No claim
    is made that the seed itself is the finished try-on. Only a centered,
    regular, single-color front-facing sweatshirt with a visible hem qualifies.
    """
    src=np.asarray(original,dtype=np.uint8);c=np.asarray(conditioning,dtype=np.uint8)
    labels=np.asarray(source_labels);m=np.asarray(repair_mask,dtype=np.uint8);r=np.asarray(reference,dtype=np.uint8)
    if c.shape!=src.shape or c.shape[:2]!=labels.shape or m.shape!=labels.shape or r.ndim!=3 or r.shape[2]!=4:raise ValueError("unregistered reference hem seed")
    a=r[...,3]>220;h,w=labels.shape;rh,rw=a.shape
    if a.sum()<400:raise ValueError("reference textile missing")
    rgb=cv2.cvtColor(r[...,:3].astype(np.float32)/255,cv2.COLOR_RGB2LAB)[a]
    lo,hi=np.quantile(rgb,[.05,.95],axis=0)
    if np.linalg.norm(hi[1:]-lo[1:])>13 or hi[0]-lo[0]>37:raise ValueError("reference hem seed only supports regular solid fabric")
    shirt=labels==3;rows=np.flatnonzero(shirt.sum(1)>max(12,shirt.sum(1).max()*.35))
    if len(rows)<50:raise ValueError("missing visible source torso")
    top,bottom=int(rows[0]),int(rows[-1]);length=bottom-top
    # Find the central run of actual product pixels, excluding side sleeves.
    columns=np.flatnonzero(a.sum(0)>max(15,a.sum(0).max()*.45))
    if len(columns)<50:raise ValueError("reference torso not visible")
    center=int(np.median(columns));central=a[:, max(0,center-5):min(rw,center+6)].mean(1)>.8
    rr=np.flatnonzero(central)
    if len(rr)<80:raise ValueError("reference central hem not visible")
    rt,rb=int(rr[0]),int(rr[-1]);rb-=max(2,round((rb-rt)*.007))
    if rb-rt<70:raise ValueError("reference torso too short")
    rx0=np.full(h,-1.,np.float32);rx1=rx0.copy();ry=rx0.copy();sx0=rx0.copy();sx1=rx0.copy()
    start=top+round(length*.49)
    for y in range(start,bottom+1):
        xs=np.flatnonzero(shirt[y]);groups=np.split(xs,np.where(np.diff(xs)>1)[0]+1)
        if not len(xs):continue
        g=max(groups,key=len)
        if len(g)<max(12,shirt.sum(1).max()*.30):continue
        q=(y-top)/length;yr=int(round(rt+q*(rb-rt)))
        xs=np.flatnonzero(a[yr]);groups=np.split(xs,np.where(np.diff(xs)>1)[0]+1)
        gref=next((v for v in groups if len(v)>20 and v[0]<=center<=v[-1]),None)
        if gref is None:continue
        # Keep within valid product pixels, not surrounding flat-lay background.
        pad=max(1,int(len(gref)*.012));rx0[y]=gref[0]+pad;rx1[y]=gref[-1]-pad;ry[y]=yr
        sx0[y]=g[0];sx1[y]=g[-1]
    valid=(ry>=0)&(sx1>sx0)&(rx1>rx0)
    if valid.sum()<length*.35:raise ValueError("reference hem registration insufficient")
    yy,xx=np.indices((h,w));t=np.clip((xx-sx0[:,None])/np.maximum(1,sx1-sx0)[:,None],0,1)
    mapx=(rx0[:,None]+t*(rx1-rx0)[:,None]).astype(np.float32);mapy=np.broadcast_to(ry[:,None],(h,w)).astype(np.float32)
    cloth=cv2.remap(r[...,:3].copy(),mapx,mapy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    # Match the existing learned upper cloth lighting without inventing a new
    # color. Keep real folds/hem texture from the product instead of flat tint.
    blendrow=np.clip((yy-start)/max(8,length*.15),0,1)
    ed=np.minimum(xx-sx0[:,None],sx1[:,None]-xx)
    feather=np.clip((ed+1)/4,0,1)
    alpha=valid[:,None]*blendrow*feather*(m.astype(np.float32)/255)*(shirt)
    out=np.round(c*(1-alpha[...,None])+cloth*alpha[...,None]).astype(np.uint8)
    return out,{"reference_panel_rows":int(valid.sum()),"reference_hem_row":rb,"seed_pixels":int((alpha>0).sum()),"seed_is_final":False}
