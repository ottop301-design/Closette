"""Experimental, exact source print recovery on a learned short-sleeve shirt.

Only a small high-contrast imprint in the chest interior is transferred.
Do not redraw text or logos, do not paste a full shirt, do not change shape.
Reject ambiguous, full-coverage, patterned, or low-contrast print layouts.
"""
import cv2,numpy as np

def torso(mask):
    h,w=mask.shape;counts=mask.sum(axis=1)
    ys=np.flatnonzero(counts>=max(10,counts.max()*.08))
    if len(ys)<40:raise ValueError("unreliable shirt surface")
    t,b=int(ys[0]),int(ys[-1])
    widths=[];centers=[]
    for y in range(t+int((b-t)*.45),t+int((b-t)*.82)):
        xs=np.flatnonzero(mask[y])
        if len(xs)>20:
            widths.append(xs[-1]-xs[0]+1);centers.append((xs[-1]+xs[0])/2)
    if len(widths)<15:raise ValueError("unreliable torso interior")
    return t,b,float(np.median(centers)),float(np.median(widths))

def recover_chest_print(reference_rgba,generated_rgb,labels,editable,geometry_approved=False):
    if geometry_approved is not True:raise ValueError("shirt geometry not approved")
    ref=np.asarray(reference_rgba,dtype=np.uint8);img=np.asarray(generated_rgb,dtype=np.uint8)
    labels=np.asarray(labels);editable=np.asarray(editable,dtype=bool)
    if ref.ndim!=3 or ref.shape[2]!=4 or img.ndim!=3 or img.shape[2]!=3 or img.shape[:2]!=labels.shape or labels.shape!=editable.shape:
        raise ValueError("unregistered print inputs")
    sm=ref[...,3]>220;dm=labels==3
    st,sb,cx,sw=torso(sm);dt,db,dx,dw=torso(dm)
    yy,xx=np.indices(sm.shape)
    chest=(yy>=st+(sb-st)*.14)&(yy<=st+(sb-st)*.55)&(np.abs(xx-cx)<sw*.34)&sm
    if chest.sum()<200:raise ValueError("missing reference chest")
    rlab=cv2.cvtColor(ref[...,:3].astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    base=float(np.median(rlab[...,0][chest]))
    bright=(rlab[...,0]-base>28)&chest
    # Keep only meaningful connected high-contrast print components.
    n,comp,stats,_=cv2.connectedComponentsWithStats(bright.astype(np.uint8))
    keep=np.zeros_like(bright)
    for i in range(1,n):
        x,y,w,h,area=stats[i]
        if area>=3 and area<chest.sum()*.06:keep|=comp==i
    if keep.sum()<12 or keep.sum()>chest.sum()*.065:raise ValueError("no reliably detected small bright chest print")
    py,px=np.where(keep)
    left,right=int(px.min()),int(px.max()+1);top,bottom=int(py.min()),int(py.max()+1)
    if (right-left)>sw*.50 or (bottom-top)>(sb-st)*.18:raise ValueError("print is not a localized chest imprint")
    halo=cv2.dilate(keep.astype(np.uint8),np.ones((3,3),np.uint8))>0
    peak=float(np.quantile(rlab[...,0][keep],.95))
    if peak-base<30:raise ValueError("print contrast insufficient")
    coverage=np.clip((rlab[...,0]-base-4)/(peak-base-4),0,1)*halo
    # Affine registration to actual generated torso; normalized chest location,
    # no fixed fixture coordinates. Use actual source print luminance/color.
    sx=dw/sw;sy=(db-dt)/(sb-st)
    matrix=np.array([[sx,0,dx-cx*sx],[0,sy,dt-st*sy]],np.float32)
    h,w=dm.shape
    alpha=cv2.warpAffine(coverage.astype(np.float32),matrix,(w,h),flags=cv2.INTER_LINEAR)
    print_l=cv2.warpAffine((coverage*rlab[...,0]).astype(np.float32),matrix,(w,h),flags=cv2.INTER_LINEAR)/np.maximum(alpha,1e-5)
    safe=cv2.erode((dm&editable).astype(np.uint8),np.ones((5,5),np.uint8))>0
    if np.count_nonzero(alpha>.15)<5 or np.count_nonzero((alpha>.15)&safe)<.98*np.count_nonzero(alpha>.15):
        raise ValueError("print would cross an uncertain shirt boundary")
    alpha*=safe
    target_lab=cv2.cvtColor(img.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    # Remove hallucinated bright strokes only in a tightly bounded local
    # print neighborhood, replacing them with nearby generated cloth tone.
    support=cv2.dilate((alpha>.05).astype(np.uint8),np.ones((7,7),np.uint8))>0
    inside=support&safe
    ys,xs=np.where(inside)
    if not len(xs):raise ValueError("no safe target print area")
    local=target_lab[...,0]
    local_med=cv2.medianBlur(np.round(np.clip(local/100,0,1)*255).astype(np.uint8),7).astype(np.float32)*(100/255)
    hallucinated=inside&(local-local_med>12)
    target_lab[...,0][hallucinated]=local_med[hallucinated]
    adjustment=float(np.clip(np.median(local[inside])-base,-14,14))
    desired=np.clip(print_l+adjustment,0,100)
    target_lab[...,0]=target_lab[...,0]*(1-alpha)+desired*alpha
    # Neutralize dark fabric chroma where the reference is a bright neutral print.
    target_lab[...,1:]*=(1-alpha[:,:,None]*.82)
    out=np.round(np.clip(cv2.cvtColor(target_lab,cv2.COLOR_LAB2RGB),0,1)*255).astype(np.uint8)
    change=(alpha>.005)|hallucinated
    out[~change]=img[~change]
    return out,{"source_print_box":[left,top,right,bottom],"target_print_pixels":int((alpha>.15).sum()),"outside_print_identical":bool(np.array_equal(out[~change],img[~change])),"source_pixel_print_not_redrawn":True}
