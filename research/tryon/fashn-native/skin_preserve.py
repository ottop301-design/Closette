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

def repair_cuff_contact_matte(reference,original,generated,original_labels,generated_labels,editable):
    """Repair chromatic cuff fringes with *observed* cloth and adjacent skin.

    Dark, solid sleeves only. A narrow mixed edge is physically between cloth
    and nearby skin, not pink/yellow invented pixels. Preserve natural alpha,
    real dark contact shading, skin texture, sleeve shape and protected pixels.
    """
    from scipy.ndimage import distance_transform_edt
    r=np.asarray(reference,dtype=np.uint8);o=np.asarray(original,dtype=np.uint8);g=np.asarray(generated,dtype=np.uint8)
    old=np.asarray(original_labels);new=np.asarray(generated_labels);e=np.asarray(editable,dtype=bool)
    if o.shape!=g.shape or o.shape[:2]!=old.shape or old.shape!=new.shape or old.shape!=e.shape or r.ndim!=3 or r.shape[2]!=4:raise ValueError('unregistered cuff matte')
    ref=r[r[...,3]>220,:3].astype(np.float32)
    if len(ref)<200:raise ValueError('missing textile')
    # Bright/patterned cloth and matching skin-color clothes are out of scope.
    rf=ref.mean(1)
    if np.median(rf)>75 or np.quantile(rf,.95)-np.quantile(rf,.05)>45:raise ValueError('not dark solid textile')
    scale=max(.7,o.shape[0]/1024);garment=new==3;shared=(old==12)&(new==12)
    dg=cv2.distanceTransform(garment.astype(np.uint8),cv2.DIST_L2,5)
    ds=cv2.distanceTransform(shared.astype(np.uint8),cv2.DIST_L2,5)
    confident_cloth=garment&(dg>3*scale)&(g.astype(float).mean(2)<np.median(rf)+38)
    confident_skin=shared&(ds>2*scale)
    if min(confident_cloth.sum(),confident_skin.sum())<100:return g.copy(),{'changed_cuff_pixels':0}
    fc,ic=distance_transform_edt(~confident_cloth,return_indices=True)
    fs,isk=distance_transform_edt(~confident_skin,return_indices=True)
    f=g[ic[0],ic[1]].astype(np.float32)
    # Exact original skin if visible; otherwise nearest confident shared skin
    # within the immediate cuff. Never extend across a separate body part.
    k=o[isk[0],isk[1]].astype(np.float32);k[old==12]=o[old==12]
    c=g.astype(np.float32);v=k-f;den=(v*v).sum(2)
    alpha=np.clip(((c-f)*v).sum(2)/np.maximum(den,1),0,1)
    mix=f+alpha[...,None]*v
    # Real mixtures of observed fabric + skin lie near a color line; preserve
    # shadow luminance by projecting only chromatic deviation in LAB space.
    lab=cv2.cvtColor(c/255,cv2.COLOR_RGB2LAB);ml=cv2.cvtColor(mix/255,cv2.COLOR_RGB2LAB)
    chroma=np.linalg.norm(lab[...,1:]-ml[...,1:],axis=2)
    near=e&np.isin(old,[3,12])&np.isin(new,[3,12])&(fc<7*scale)&(fs<9*scale)&(den>85**2)&(chroma>5.5)
    # Exclude confident garment interior, hands, and real freckles. In shared
    # skin only use a thin contact region with markedly abnormal chroma.
    near&=~confident_cloth&((new==3)|(fc<5.5*scale))
    strength=np.clip((chroma-5.5)/9,0,1)*near
    target=lab.copy();target[...,1:]=ml[...,1:]
    # Keep luminance and natural shadow, but clamp extreme magenta highlights.
    target[...,0]=np.minimum(lab[...,0],ml[...,0]+4)
    fixed=lab*(1-strength[...,None])+target*strength[...,None]
    out=np.round(np.clip(cv2.cvtColor(fixed,cv2.COLOR_LAB2RGB),0,1)*255).astype(np.uint8);out[~near]=g[~near]
    return out,{'changed_cuff_pixels':int(np.count_nonzero(np.any(out!=g,axis=2))),'confident_cloth_identical':bool(np.array_equal(out[confident_cloth],g[confident_cloth])),'outside_contact_identical':bool(np.array_equal(out[~near],g[~near]))}
