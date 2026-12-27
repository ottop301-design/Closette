"""Bounded refinements for a learned short-sleeve garment surface.

No silhouette warp or synthetic texture. All edits are conditional, limited to
actually parsed garment pixels; existing accepted output remains a fallback.
"""
import cv2
import numpy as np
from scipy.ndimage import distance_transform_edt
from fabric_detail import masked_blur,spans
from chest_print import torso

def _inputs(ref,img,labels,editable):
    ref=np.asarray(ref,dtype=np.uint8);img=np.asarray(img,dtype=np.uint8)
    labels=np.asarray(labels);editable=np.asarray(editable,dtype=bool)
    if ref.ndim!=3 or ref.shape[2]!=4 or img.ndim!=3 or img.shape[2]!=3 or img.shape[:2]!=labels.shape or labels.shape!=editable.shape:
        raise ValueError("unregistered shirt inputs")
    sm=ref[...,3]>220;dm=labels==3
    if min(sm.sum(),dm.sum())<400:raise ValueError("insufficient shirt area")
    sl=cv2.cvtColor(ref[...,:3].astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    dl=cv2.cvtColor(img.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    return ref,img,sm,dm,sl,dl,editable

def _solid(sl,sm):
    # Exclude tiny isolated print/highlights before checking cloth chroma.
    core=cv2.erode(sm.astype(np.uint8),np.ones((7,7),np.uint8))>0
    v=sl[core]
    if len(v)<300:raise ValueError("insufficient reference")
    peak=np.quantile(v[:,0],.95)
    cloth=v[v[:,0]<=peak]
    chroma=np.linalg.norm(np.quantile(cloth[:,1:],.95,axis=0)-np.quantile(cloth[:,1:],.05,axis=0))
    if chroma>9 or np.quantile(cloth[:,0],.95)-np.quantile(cloth[:,0],.05)>32:
        raise ValueError("patterned or uncertain textile, retain learned result")
    return cloth

def _rgb(lab,img,mask):
    out=np.round(np.clip(cv2.cvtColor(lab,cv2.COLOR_LAB2RGB),0,1)*255).astype(np.uint8)
    out[~mask]=img[~mask]
    return out

def recover_shirt_texture(ref,img,labels,editable,geometry_approved=False):
    """Preserve coarse drape; recover small reference textile residual only in torso."""
    if geometry_approved is not True:raise ValueError("learned geometry must pass")
    ref,img,sm,dm,sl,dl,editable=_inputs(ref,img,labels,editable)
    cloth=_solid(sl,sm);st,sb,sx,sw=torso(sm);dt,db,dx,dw=torso(dm)
    h,w=dm.shape;mx=np.full((h,w),-1,np.float32);my=mx.copy()
    # Restrict to torso beneath chest print and above hem. Don't carry sleeve
    # geometry or flat-lay drape into a differently shaped body.
    for y in range(dt+int(.39*(db-dt)),dt+int(.94*(db-dt))):
        sy=int(round(st+(y-dt)/(db-dt)*(sb-st)))
        sr=spans(sm[sy]);dr=spans(dm[y])
        if len(sr)!=1 or len(dr)!=1:continue
        l,r=sr[0];a,b=dr[0]
        if not .67*sw<r-l<1.35*sw or not .67*dw<b-a<1.35*dw:continue
        # Central torso only, not the sleeve/underarm rows. Use actual widths,
        # clip by stable torso coordinates, softly fade these limits below.
        a=max(a,int(round(dx-.43*dw)));b=min(b,int(round(dx+.43*dw)))
        l=max(l,int(round(sx-.43*sw)));r=min(r,int(round(sx+.43*sw)))
        if min(b-a,r-l)<10:continue
        mx[y,a:b+1]=np.linspace(l,r,b-a+1,dtype=np.float32);my[y,a:b+1]=sy
    guide=cv2.remap(sl[...,0],mx,my,cv2.INTER_LINEAR)
    alpha=cv2.remap(ref[...,3].astype(np.float32)/255,mx,my,cv2.INTER_LINEAR)
    # Ignore bright print pixels and source boundary leakage.
    good=(alpha>.98)&(mx>=0)&(guide<np.median(cloth[:,0])+20)
    dist=cv2.distanceTransform((dm&editable).astype(np.uint8),cv2.DIST_L2,5)
    valid=good&(dist>4)
    if valid.sum()<dm.sum()*.18:raise ValueError("ambiguous torso mapping")
    dmap=cv2.distanceTransform(valid.astype(np.uint8),cv2.DIST_L2,5)
    # Broad soft taper avoids a sharp horizontal texture transition.
    ramp=max(6.,(db-dt)*.075)
    weight=np.clip((dmap-1)/ramp,0,1)*np.clip((dist-4)/5,0,1)
    g1=masked_blur(guide,good,1.15);g2=masked_blur(guide,good,2.7)
    # Fine detail only, not broad source folds. Moderate gain (max 3.2 Lab).
    residual=np.clip((guide-g1)*.60+(g1-g2)*.21,-3.2,3.2)
    dl[...,0]=np.clip(dl[...,0]+residual*weight,0,100)
    use=weight>0
    out=_rgb(dl,img,use)
    return out,{"registered_fraction":float(use.sum()/dm.sum()),"outside_interior_identical":bool(np.array_equal(out[~use],img[~use])),"max_luminance_delta":3.2}

def fix_disocclusion_fringe(ref,img,original,labels,base_labels,editable,geometry_approved=False):
    """Remove background-colored streaks INSIDE dark solid garment's learned edge.

    Only previously visible background with very high color contrast qualifies.
    The original true background and confident nearby fabric give the mixing
    line. Outer antialias coverage and skin/other clothes stay untouched.
    """
    if geometry_approved is not True:raise ValueError("learned geometry must pass")
    ref,img,sm,dm,sl,dl,editable=_inputs(ref,img,labels,editable)
    _solid(sl,sm)
    original=np.asarray(original,dtype=np.uint8);old=np.asarray(base_labels)
    if original.shape!=img.shape or old.shape!=dm.shape:raise ValueError("unregistered original")
    scale=max(.7,img.shape[0]/1024)
    dist=cv2.distanceTransform(dm.astype(np.uint8),cv2.DIST_L2,5)
    core=dm&(dist>9*scale)
    if core.sum()<200:raise ValueError("insufficient confident cloth")
    idx=distance_transform_edt(~core,return_distances=False,return_indices=True)
    f=img[idx[0],idx[1]].astype(np.float32)
    b=original.astype(np.float32);c=img.astype(np.float32);v=b-f
    den=(v*v).sum(axis=2)
    bg_mix=np.clip(((c-f)*v).sum(axis=2)/np.maximum(den,1),0,1)
    reconstruction=f+bg_mix[...,None]*v
    err=np.linalg.norm(c-reconstruction,axis=2)
    # Reference seam highlights must not be erased: require original background
    # color as the source of the implausibly bright interior streak.
    # In a short rim, expected background contribution falls towards zero.
    expected=np.clip(1-dist/(3.1*scale),0,1)
    excess=bg_mix-expected
    use=dm&editable&(old==0)&(dist>1.3*scale)&(dist<8.5*scale)&(den>85**2)&(err<24)&(bg_mix>.20)&(excess>.17)
    strength=np.clip((excess-.17)/.19,0,1)*np.clip((dist-1.3*scale)/(2*scale),0,1)*use
    correct=f+np.maximum(expected,bg_mix*.08)[...,None]*v
    out=np.round(c*(1-strength[...,None])+correct*strength[...,None]).clip(0,255).astype(np.uint8)
    out[~use]=img[~use]
    return out,{"changed_pixels":int(np.count_nonzero(np.any(out!=img,axis=2))),"outside_region_identical":bool(np.array_equal(out[~use],img[~use])),"original_background_only":True}

def replace_aligned_print(ref,img,labels,editable,geometry_approved=False):
    """Recover a small source bright print, clearing existing learned strokes first.

    Register by source normalized location and measured generated ink region.
    Refuse uncertain alignment and larger or multicolored prints.
    """
    if geometry_approved is not True:raise ValueError("learned geometry must pass")
    ref,img,sm,dm,sl,dl,editable=_inputs(ref,img,labels,editable)
    cloth=_solid(sl,sm);st,sb,cx,sw=torso(sm);dt,db,dx,dw=torso(dm)
    sy,sx=np.indices(sm.shape)
    chest=sm&(sy>st+.13*(sb-st))&(sy<st+.55*(sb-st))&(np.abs(sx-cx)<.35*sw)
    if chest.sum()<300:raise ValueError("missing chest")
    base=float(np.median(sl[...,0][chest]))
    bright=chest&(sl[...,0]>base+28)
    n,comp,stats,_=cv2.connectedComponentsWithStats(bright.astype(np.uint8))
    keep=np.zeros_like(bright)
    for i in range(1,n):
        if 3<=stats[i,4]<chest.sum()*.04:keep|=comp==i
    if not 12<=keep.sum()<=chest.sum()*.055:raise ValueError("no reliably detected localized print")
    yy,xx=np.where(keep);l,r,t,b=int(xx.min()),int(xx.max()+1),int(yy.min()),int(yy.max()+1)
    if r-l>sw*.5 or b-t>(sb-st)*.16:raise ValueError("large print requires a different method")
    # Keep actual source chroma; reject non-neutral or highly colored print.
    print_chroma=np.linalg.norm(sl[...,1:][keep],axis=1)
    if np.quantile(print_chroma,.9)>22:raise ValueError("uncertain colored print")
    peak=float(np.quantile(sl[...,0][keep],.95))
    halo=cv2.dilate(keep.astype(np.uint8),np.ones((3,3),np.uint8))>0
    # Estimate true fractional coverage, rather than copying the old cloth.
    coverage=np.clip((sl[...,0]-base-3)/(peak-base-3),0,1)*halo
    kx=dw/sw;ky=(db-dt)/(sb-st)
    matrix=np.array([[kx,0,dx-cx*kx],[0,ky,dt-st*ky]],np.float32)
    h,w=dm.shape
    predicted=cv2.warpAffine(coverage.astype(np.float32),matrix,(w,h))
    yy,xx=np.where(predicted>.15)
    if len(xx)<8:raise ValueError("print too small")
    pl,pr,pt,pb=int(xx.min()),int(xx.max()+1),int(yy.min()),int(yy.max()+1)
    pw,ph=pr-pl,pb-pt
    # Find hallucinated text using local cloth-relative luminance in a tight
    # neighborhood, without altering unrelated bright folds or logos.
    safe=cv2.erode((dm&editable).astype(np.uint8),np.ones((7,7),np.uint8))>0
    roi=np.zeros_like(dm);roi[max(0,pt-max(7,ph)):min(h,pb+max(7,ph)),max(0,pl-int(.30*pw)):min(w,pr+int(.30*pw))]=True
    local=dl[...,0];dc=float(np.median(local[roi&safe]))
    ink=roi&safe&(local>dc+12)
    if ink.sum()<8:raise ValueError("no matching generated imprint; retain previous version")
    iy,ix=np.where(ink);il,ir,it,ib=int(ix.min()),int(ix.max()+1),int(iy.min()),int(iy.max()+1)
    iw,ih=ir-il,ib-it
    if not .45*pw<=iw<=1.55*pw or not .38*ph<=ih<=2.1*ph:raise ValueError("generated imprint extent uncertain")
    # Center registration to generated placement; keep source aspect ratio
    # under the torso projection, and bounded size adjustment only.
    scale=float(np.clip(iw/pw,.78,1.10))
    matrix[:,:2]*=scale
    matrix[0,2]=(il+ir)/2-matrix[0,0]*(l+r)/2
    matrix[1,2]=(it+ib)/2-matrix[1,1]*(t+b)/2
    alpha=cv2.warpAffine(coverage.astype(np.float32),matrix,(w,h))
    nonzero=alpha>.01
    if nonzero.sum()<8 or np.count_nonzero(nonzero&~safe)>0:raise ValueError("print crosses uncertain edge")
    # Inpaint entire detected ink plus its anti-aliased halo. No old pixels
    # survive underneath the source mark, and the cleaned area is very small.
    radius=max(2,round(h/500))
    erase=cv2.dilate(ink.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*radius+1,2*radius+1)))>0
    erase|=nonzero;erase&=safe
    if erase.sum()>dm.sum()*.025:raise ValueError("print cleanup too large")
    cleaned=cv2.inpaint(img,erase.astype(np.uint8)*255,3,cv2.INPAINT_TELEA)
    cleanlab=cv2.cvtColor(cleaned.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    # Reconstruct the reference ink color from its actual high-confidence
    # samples and modulate it by the local learned fabric exposure.
    ink_lab=np.median(sl[keep],axis=0)
    gain=float(np.clip(np.median(cleanlab[...,0][erase])-base,-12,12))
    ink_lab[0]=np.clip(ink_lab[0]+gain,0,100)
    outlab=cleanlab*(1-alpha[...,None])+ink_lab[None,None,:]*alpha[...,None]
    out=_rgb(outlab,img,erase)
    return out,{"source_print_box":[l,t,r,b],"detected_candidate_print_box":[il,it,ir,ib],"target_print_pixels":int((alpha>.15).sum()),"cleared_learned_ink_pixels":int(ink.sum()),"outside_print_identical":bool(np.array_equal(out[~erase],img[~erase]))}

def reconnect_hem_contact(ref,img,original,labels,base_labels,editable,geometry_approved=False):
    """Remove a narrow surviving old-shirt fringe just above protected pants.

    The new shirt and existing pants must already be adjacent. No attempt to
    bridge a crop top, a deliberately visible belt, skin, or a wider opening.
    The original trousers remain byte-identical.
    """
    if geometry_approved is not True:raise ValueError("learned geometry must pass")
    ref,img,sm,dm,sl,dl,editable=_inputs(ref,img,labels,editable)
    _solid(sl,sm)
    origin=np.asarray(original,dtype=np.uint8);old=np.asarray(base_labels)
    if origin.shape!=img.shape or old.shape!=dm.shape:raise ValueError("unregistered original")
    dt,db,cx,dw=torso(dm); h,w=dm.shape;scale=max(.7,h/1024)
    gap_limit=max(3,round(8*scale))
    out=img.copy(); yx=[]
    # Only central hem, not side openings or arms.
    for x in range(max(0,round(cx-.43*dw)),min(w,round(cx+.43*dw))+1):
        if x>=w:continue
        pants=np.flatnonzero(old[:,x]==6);shirt=np.flatnonzero(dm[:,x])
        if not len(pants) or not len(shirt):continue
        bottom=int(shirt[-1]);waist=int(pants[0])
        if not dt+.65*(db-dt)<bottom or not 1<=waist-bottom<=gap_limit:continue
        above=bottom-max(3,round(6*scale))
        if above<0 or waist+max(4,round(7*scale))>=h:continue
        shirt_core=img[above:bottom-1,x][dm[above:bottom-1,x]]
        pants_core=origin[waist+1:waist+max(4,round(7*scale)),x][old[waist+1:waist+max(4,round(7*scale)),x]==6]
        if len(shirt_core)<2 or len(pants_core)<2:continue
        cloth=np.median(shirt_core,axis=0);pcloth=np.median(pants_core,axis=0)
        # Restrict to a strong bright original shirt, darker learned shirt.
        # If both tones are similar, there is nothing to fix.
        for y in range(max(0,bottom-1),waist):
            if not (old[y,x]==3 and labels[y,x] in (3,6) and editable[y,x]):continue
            if origin[y,x].mean()-cloth.mean()<45:continue
            if img[y,x].mean()-cloth.mean()<12:continue
            alpha=np.clip((y-(waist-1.6*scale))/(1.6*scale),0,1)
            target=cloth*(1-alpha)+pcloth*alpha*.86
            if img[y,x].mean()<=target.mean()+8:continue
            # Keep subtle contact variation, remove only the implausibly bright
            # residual from the old shirt in the narrow gap.
            strength=float(np.clip((img[y,x].mean()-target.mean()-8)/20,0,.92))
            out[y,x]=np.round(img[y,x]*(1-strength)+target*strength).clip(0,255)
            yx.append((y,x))
    changed=np.any(out!=img,axis=2)
    if np.any(changed&(old!=3)):raise AssertionError("non-shirt pixels affected")
    return out,{"changed_pixels":int(changed.sum()),"original_pants_identical":bool(np.array_equal(out[old==6],img[old==6])),"only_original_shirt_pixels":True}

def recover_body_lighting(ref,img,original,labels,base_labels,editable,geometry_approved=False):
    """Recover subdued body-specific lighting on an abnormally flat learned tee.

    This is permitted only after same-category regular fit passes. Use actual
    original photographed shirt illumination, not its chroma, silhouette,
    logos or outline. The learned garment/reference color remain authoritative.
    """
    if geometry_approved is not True:raise ValueError("learned fitted geometry must pass")
    ref,img,sm,dm,sl,dl,editable=_inputs(ref,img,labels,editable)
    cloth=_solid(sl,sm)
    original=np.asarray(original,dtype=np.uint8);old=np.asarray(base_labels)
    if original.shape!=img.shape or old.shape!=dm.shape:raise ValueError("unregistered body lighting")
    source=old==3;shared=dm&source&editable
    if shared.sum()<dm.sum()*.70:raise ValueError("source shirt not comparable enough")
    srcl=cv2.cvtColor(original.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    oldcore=cv2.erode(source.astype(np.uint8),np.ones((7,7),np.uint8))>0
    v=srcl[oldcore];cs=np.linalg.norm(np.quantile(v[:,1:],.95,axis=0)-np.quantile(v[:,1:],.05,axis=0))
    if cs>10:raise ValueError("old shirt patterned or nonuniform")
    h,w=dm.shape;scale=max(.7,h/1024)
    low=masked_blur(srcl[...,0],source,8*scale)
    smooth=masked_blur(srcl[...,0],source,2.4*scale)
    # Reject source lettering and sharp old fabric marks. They cannot be
    # interpreted as body illumination.
    high=np.abs(srcl[...,0]-smooth)
    if np.count_nonzero(oldcore&(high>16))/max(1,oldcore.sum())>.009:raise ValueError("old shirt has uncertain high-contrast detail")
    # Only use if destination cloth is unusually flat compared with actual
    # reference. Don't amplify the broad drape of already plausible outputs.
    dstcore=cv2.erode(dm.astype(np.uint8),np.ones((7,7),np.uint8))>0
    vals=dl[...,0][dstcore];refspan=float(np.quantile(cloth[:,0],.95)-np.quantile(cloth[:,0],.05))
    dstspan=float(np.quantile(vals,.95)-np.quantile(vals,.05))
    if dstspan>=refspan*.85:raise ValueError("learned cloth already has comparable shading")
    d=cv2.distanceTransform(shared.astype(np.uint8),cv2.DIST_L2,5)
    weight=np.clip((d-4*scale)/(8*scale),0,1)
    # Broad photographic shading and lightly bounded medium folds; no source
    # chroma/high-frequency print transfer. Leave any new print intact.
    center=float(np.median(low[oldcore]))
    residual=np.clip((low-center)*.25+(smooth-low)*.28,-5.5,5.5)
    use=(weight>0)&(dl[...,0]<float(np.median(vals))+14)
    dl[...,0]=np.clip(dl[...,0]+residual*weight*use,0,100)
    out=_rgb(dl,img,use)
    return out,{"source_illumination_only":True,"reference_lightness_span":round(refspan,3),"candidate_lightness_span_before":round(dstspan,3),"changed_pixels":int(np.count_nonzero(np.any(out!=img,axis=2))),"outside_shared_interior_identical":bool(np.array_equal(out[~use],img[~use]))}
