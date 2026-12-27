"""Recover known original background outside a learned, parsed garment edge.

This does not replace the garment silhouette. Only pixels that both semantic
maps identify as background qualify. Keep the actual learned edge and nearby
contact shadow; use feathered restoration farther away. Original clothing,
skin, hands and shoes are never copied over newly generated garment pixels.
"""
import cv2
import numpy as np

def restore_background(original,generated,original_labels,generated_labels,editable):
    original=np.asarray(original,dtype=np.uint8);generated=np.asarray(generated,dtype=np.uint8)
    old=np.asarray(original_labels);new=np.asarray(generated_labels);editable=np.asarray(editable,dtype=bool)
    if original.shape!=generated.shape or original.shape[:2]!=old.shape or old.shape!=new.shape or old.shape!=editable.shape:
        raise ValueError("background recovery requires aligned source and output")
    # Require consistent background classification in both frames. Do not copy
    # original shorts back into locations where the new garment is narrower.
    eligible=(old==0)&(new==0)&editable
    if not np.any(eligible):return generated.copy(),{"changed_pixels":0,"all_person_pixels_identical":True}
    # The protected hands/arms are unchanged, so their original photographic
    # antialiasing and background are more accurate than a newly generated halo.
    # Preserve only a narrow contact rim around the NEW garment; never keep
    # a gray artificial mask halo around an unchanged hand.
    garment=np.isin(new,[3,4,5,6,7,10])
    distance=cv2.distanceTransform((~garment).astype(np.uint8),cv2.DIST_L2,5)
    scale=max(.7,original.shape[0]/1024)
    blend=np.clip((distance-max(1.,.7*scale))/(2.2*scale),0,1)*eligible
    alpha=blend[:,:,None].astype(np.float32)
    result=np.round(generated*(1-alpha)+original*alpha).astype(np.uint8)
    # A new slimmer garment sometimes reveals background previously covered by
    # the old garment. On an independently verified smooth wall, interpolate
    # the actual background color along each row. Reject textured/ambiguous
    # rows instead of inventing new surroundings.
    holes=np.isin(old,[3,4,5,6,7,10])&(new==0)&editable&(distance>1.3*scale)
    rebuilt=np.zeros_like(eligible)
    for y in np.flatnonzero(holes.any(axis=1)):
        xs=np.flatnonzero(holes[y]);known=np.flatnonzero(old[y]==0)
        if len(known)<40 or len(xs)==0:continue
        left=known[known<xs.min()];right=known[known>xs.max()]
        if len(left)<20 or len(right)<20:continue
        # Samples close to the original silhouette; separate the two sides.
        left=left[-min(65,len(left)):];right=right[:min(65,len(right))]
        samples=np.concatenate([left,right])
        v=original[y,samples].astype(np.float32)
        coords=(samples-original.shape[1]/2)/original.shape[1]
        A=np.stack([np.ones_like(coords),coords],axis=1)
        coeff=np.linalg.lstsq(A,v,rcond=None)[0]
        if np.quantile(np.abs(v-A@coeff),.90)>5.5:continue
        tx=(xs-original.shape[1]/2)/original.shape[1]
        pred=np.stack([np.ones_like(tx),tx],axis=1)@coeff
        if np.any((pred<0)|(pred>255)):continue
        # Keep natural, already plausible generated background; repair only
        # substantial invented dark/color strips with a narrow edge fade.
        residual=np.mean(np.abs(generated[y,xs].astype(np.float32)-pred),axis=1)
        amount=np.clip((distance[y,xs]-1.3*scale)/(2.5*scale),0,1)*np.clip((residual-7)/9,0,1)
        result[y,xs]=np.round(result[y,xs]*(1-amount[:,None])+pred*amount[:,None]).astype(np.uint8)
        rebuilt[y,xs]=amount>0
    unchanged=(~eligible)&(~rebuilt)
    return result,{"changed_pixels":int(np.count_nonzero(np.any(result!=generated,axis=2))),
                   "reconstructed_plain_wall_pixels":int(rebuilt.sum()),
                   "all_non_background_pixels_identical":bool(np.array_equal(result[new!=0],generated[new!=0])),
                   "all_outside_approved_region_identical":bool(np.array_equal(result[unchanged],generated[unchanged])),
                   "preserves_learned_silhouette":True}

def restore_regular_fit_background(original,generated,original_labels,generated_labels,editable):
    """Same standing body, same pose: outside the learned top there is no new person.

    A hallucinated arm/torso fragment on original known background must not
    survive merely because the new semantic parser calls it body instead of
    background. Constrain restoration to known source background, sufficiently
    away from the newly parsed garment and original person's edge.
    """
    original=np.asarray(original,dtype=np.uint8);generated=np.asarray(generated,dtype=np.uint8)
    old=np.asarray(original_labels);new=np.asarray(generated_labels);editable=np.asarray(editable,dtype=bool)
    if original.shape!=generated.shape or original.shape[:2]!=old.shape or old.shape!=new.shape or old.shape!=editable.shape:
        raise ValueError("unregistered fitted background")
    garment=new==3
    if garment.sum()<200:raise ValueError("insufficient learned garment geometry")
    h=old.shape[0];scale=max(.7,h/1024)
    d_new=cv2.distanceTransform((~garment).astype(np.uint8),cv2.DIST_L2,5)
    d_old=cv2.distanceTransform((old==0).astype(np.uint8),cv2.DIST_L2,5)
    eligible=(old==0)&~garment&editable
    # Taper around the actual shirt/old person silhouette. Farther away, the
    # exact source background is authoritative regardless of new parser label.
    weight=np.clip((d_new-1.0*scale)/(2.3*scale),0,1)*np.clip((d_old-.7*scale)/(2.0*scale),0,1)*eligible
    out=np.round(generated*(1-weight[...,None])+original*weight[...,None]).astype(np.uint8)
    out[~eligible]=generated[~eligible]
    return out,{"changed_pixels":int(np.count_nonzero(np.any(out!=generated,axis=2))),"garment_pixels_identical":bool(np.array_equal(out[garment],generated[garment])),"source_person_pixels_identical":bool(np.array_equal(out[old!=0],generated[old!=0]))}

def clean_dark_garment_wall_rim(reference,original,generated,original_labels,generated_labels,editable):
    """Correct a thin light halo around a dark solid top on a locally smooth wall.

    Use the *observed* dark learned-fabric boundary, not a pasted garment
    outline. Nearby original wall samples must agree; a textured background,
    a light/patterned reference, skin and interior print are out of scope.
    """
    from scipy.ndimage import distance_transform_edt
    reference=np.asarray(reference,dtype=np.uint8);original=np.asarray(original,dtype=np.uint8)
    generated=np.asarray(generated,dtype=np.uint8);old=np.asarray(original_labels);new=np.asarray(generated_labels);editable=np.asarray(editable,dtype=bool)
    if original.shape!=generated.shape or original.shape[:2]!=old.shape or old.shape!=new.shape or old.shape!=editable.shape or reference.ndim!=3 or reference.shape[2]!=4:raise ValueError("unregistered wall rim")
    ref=reference[reference[...,3]>220,:3].astype(np.float32)
    if len(ref)<200:raise ValueError("insufficient reference")
    refgray=ref.mean(axis=1)
    if np.median(refgray)>80 or np.quantile(refgray,.95)-np.quantile(refgray,.05)>45:raise ValueError("not a dark solid top")
    h=old.shape[0];scale=max(.7,h/1024);gray=generated.astype(np.float32).mean(axis=2)
    garment=new==3;bg=old==0
    # The confident black/navy cloth color, not the parser's light halo.
    dark=garment&(gray<np.median(refgray)+45)
    if dark.sum()<garment.sum()*.7:raise ValueError("uncertain dark learned fabric")
    db,idx=distance_transform_edt(~bg,return_indices=True)
    dg,fi=distance_transform_edt(~dark,return_indices=True)
    known=original[idx[0],idx[1]].astype(np.float32)
    fabric=generated[fi[0],fi[1]].astype(np.float32)
    # Check actual local background variation from known background pixels only.
    m=bg.astype(np.float32);k=max(5,round(13*scale))|1
    den=cv2.boxFilter(m,-1,(k,k),normalize=False)
    mean=cv2.boxFilter(original.astype(np.float32)*m[...,None],-1,(k,k),normalize=False)/np.maximum(den[...,None],1)
    square=cv2.boxFilter(original.astype(np.float32)**2*m[...,None],-1,(k,k),normalize=False)/np.maximum(den[...,None],1)
    var=np.maximum(square-mean**2,0).mean(axis=2)
    smooth=(den[idx[0],idx[1]]>=k*k*.30)&(var[idx[0],idx[1]]<18)
    eligible=editable&np.isin(old,[0,3])&np.isin(new,[0,3])&~dark&(db<=10*scale)&(dg>0)&(dg<11*scale)&smooth
    # Bright halo is more luminous than plausible cloth, close to or brighter
    # than actual wall. Preserve legitimate dark mixed antialiasing pixels.
    c=generated.astype(np.float32);v=fabric-known;denom=(v*v).sum(axis=2)
    alpha=np.clip(((c-known)*v).sum(axis=2)/np.maximum(denom,1),0,1)
    eligible&=(denom>95**2)&(alpha<.48)&(gray>np.median(refgray)+55)
    # Near the confident fabric retain the measured mixed coverage; far from it
    # a bright band is not fabric. All repair colors derive from original wall
    # and observed generated garment.
    a=alpha*np.clip(1-(dg-1.0*scale)/(2.3*scale),0,1)
    desired=known+a[...,None]*v
    strength=np.clip((dg-.4*scale)/(1.2*scale),0,1)*eligible
    out=np.round(c*(1-strength[...,None])+desired*strength[...,None]).clip(0,255).astype(np.uint8)
    out[~eligible]=generated[~eligible]
    return out,{"changed_rim_pixels":int(np.count_nonzero(np.any(out!=generated,axis=2))),"confident_fabric_exact":bool(np.array_equal(out[dark],generated[dark])),"outside_rim_exact":bool(np.array_equal(out[~eligible],generated[~eligible]))}
