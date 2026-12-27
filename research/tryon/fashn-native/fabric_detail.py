"""Interior-only fabric retention on a learned trouser surface.

The AI output provides shape, silhouette, body overlap, seams at boundaries,
and broad illumination. Do not copy a flat-lay outline or unwarped picture.
For solid fabrics only, register two independent leg interiors and transfer
bounded fine/medium luminance residual. Uncertain correspondence stays intact.
This is experimental and needs visual approval after the geometry gate.
"""
import cv2
import numpy as np

def spans(row,min_width=4):
    xs=np.flatnonzero(row)
    if not len(xs):return []
    runs=np.split(xs,np.where(np.diff(xs)>1)[0]+1)
    return [(int(a[0]),int(a[-1])) for a in runs if len(a)>=min_width]

def describe(mask):
    h,w=mask.shape;counts=mask.sum(axis=1)
    wide=np.flatnonzero(counts>=max(8,int(counts.max()*.08)))
    if len(wide)<25:raise ValueError("unreliable trouser silhouette")
    top,bottom=int(wide[0]),int(wide[-1])
    rows=[spans(row,max(4,round(w*.012))) for row in mask]
    two=[]
    for y in range(top,bottom+1):
        a=rows[y]
        if len(a)==2 and a[1][0]-a[0][1]>=max(3,round(w*.006)):
            two.append(y)
    if len(two)<max(12,(bottom-top)*.22):raise ValueError("two trouser legs could not be separated")
    run=np.zeros(h,dtype=np.uint8);run[two]=1
    starts=np.where(np.convolve(run,np.ones(8,dtype=np.uint8),mode="valid")==8)[0]
    starts=starts[starts>=top+round((bottom-top)*.12)]
    if not len(starts):raise ValueError("ambiguous crotch")
    crotch=int(starts[0])
    if not top+10<crotch<bottom-15:raise ValueError("implausible trouser geometry")
    # Require left and right leg runs through substantial lower-leg length.
    tail=[r for r in two if r>=crotch]
    if len(tail)<(bottom-crotch)*.60:raise ValueError("leg separation unreliable")
    return top,crotch,bottom,rows

def map_trouser_interiors(source_mask,target_mask):
    st,sc,sb,srows=describe(source_mask)
    dt,dc,db,drows=describe(target_mask)
    h,w=target_mask.shape
    mx=np.full((h,w),-1,dtype=np.float32);my=mx.copy()
    confidence=np.zeros((h,w),np.float32)
    for y in range(dt,db+1):
        if y<=dc:
            yy=st+(y-dt)/(dc-dt)*(sc-st)
        else:
            yy=sc+(y-dc)/(db-dc)*(sb-sc)
        sy=int(np.clip(round(yy),0,len(srows)-1))
        a,b=srows[sy],drows[y]
        # At the fork, correspondence is intrinsically ambiguous. Avoid
        # mapping across the gap or borrowing one leg's textile for the other.
        if not a or not b:continue
        if y<dc-3 and sy<sc-3:
            if len(a)!=1 or len(b)!=1:continue
        elif y>dc+3 and sy>sc+3:
            if len(a)!=2 or len(b)!=2:continue
        else:continue
        if len(a)!=len(b):continue
        taper=min(1.,abs(y-dc)/max(5.,(db-dt)*.035))
        for (sl,sr),(dl,dr) in zip(a,b):
            if sr-sl<3 or dr-dl<3:continue
            u=np.linspace(sl,sr,dr-dl+1,dtype=np.float32)
            mx[y,dl:dr+1]=u;my[y,dl:dr+1]=sy
            confidence[y,dl:dr+1]=taper
    return mx,my,confidence

def masked_blur(channel,mask,sigma):
    den=cv2.GaussianBlur(mask.astype(np.float32),(0,0),sigma)
    num=cv2.GaussianBlur(channel.astype(np.float32)*mask,(0,0),sigma)
    return num/np.maximum(den,1e-4)

def recover_trouser_detail(reference_rgba,generated_rgb,labels,editable,geometry_approved=False):
    if geometry_approved is not True:raise ValueError("candidate geometry must pass before fabric recovery")
    ref=np.asarray(reference_rgba,dtype=np.uint8)
    img=np.asarray(generated_rgb,dtype=np.uint8)
    labels=np.asarray(labels);editable=np.asarray(editable,dtype=bool)
    if ref.ndim!=3 or ref.shape[2]!=4 or img.ndim!=3 or img.shape[2]!=3 or img.shape[:2]!=labels.shape or labels.shape!=editable.shape:
        raise ValueError("unregistered fabric inputs")
    sm=ref[...,3]>200;dm=labels==6
    sl=cv2.cvtColor(ref[...,:3].astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    chroma=sl[sm,1:]
    if len(chroma)<200:raise ValueError("insufficient reference fabric")
    span=np.linalg.norm(np.quantile(chroma,.95,axis=0)-np.quantile(chroma,.05,axis=0))
    if span>10:raise ValueError("patterned/multicolored reference requires another registration method")
    mx,my,confidence=map_trouser_interiors(sm,dm)
    alpha=cv2.remap(ref[...,3].astype(np.float32)/255,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
    guide=cv2.remap(sl[...,0],mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
    # Strictly interior support: no halos, no edge displacement, no replacement of
    # skin or visible surrounding clothes even if the source photo contains them.
    interior=cv2.distanceTransform((dm&editable).astype(np.uint8),cv2.DIST_L2,5)
    certainty=np.clip((interior-2)/4,0,1)*confidence*(alpha>.98)
    valid=(certainty>0)
    if valid.sum()<max(200,dm.sum()*.35):raise ValueError("insufficient confidently registered fabric")
    gl=cv2.cvtColor(img.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    gmask=(alpha>.98).astype(np.float32)*(confidence>0)
    # Broad drape and existing shadows come only from the generated photograph.
    g1=masked_blur(guide,gmask,1.3);g2=masked_blur(guide,gmask,5.0)
    d1=masked_blur(gl[...,0],dm.astype(np.float32),1.3)
    residual=np.clip(guide-g1,-10,10)*.9+np.clip(g1-g2,-8,8)*.70
    residual=np.clip(residual-.20*(gl[...,0]-d1),-13,13)
    gl[...,0]=np.clip(gl[...,0]+certainty*residual,0,100)
    out=np.round(np.clip(cv2.cvtColor(gl,cv2.COLOR_LAB2RGB),0,1)*255).astype(np.uint8)
    out[~valid]=img[~valid]
    return out,{"registered_fraction":float(valid.sum()/dm.sum()),"outside_interior_identical":bool(np.array_equal(out[~valid],img[~valid])),"detail_method":"bounded interior luminance residual; no silhouette or source color overlay"}
