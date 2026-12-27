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
