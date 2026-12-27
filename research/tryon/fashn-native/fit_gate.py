"""Body-relative visual fit checks, intentionally not a clothing size estimator."""
import numpy as np
from input_contract import pose_to_dw

def _quantile_width(mask,rows):
    widths=mask[rows].sum(axis=1)
    widths=widths[widths>5]
    if len(widths)<8:raise ValueError("insufficient silhouette rows")
    return float(np.median(widths))

def assess_regular_tee(base_labels,candidate_labels,pose):
    old=np.asarray(base_labels);new=np.asarray(candidate_labels)
    if old.ndim!=2 or old.shape!=new.shape:raise ValueError("unregistered labels")
    h,w=old.shape;pts,_=pose_to_dw(pose,"tops");p=pts*np.array([w,h])
    shoulder=p[[2,5]];elbow=p[[3,6]];upper=np.linalg.norm(shoulder-elbow,axis=1)
    sh=float(np.mean(shoulder[:,1]));arm=float(np.mean(upper));sw=float(np.linalg.norm(shoulder[0]-shoulder[1]))
    a=old==3;b=new==3
    report={"passed":False,"failures":[],"fit_scope":"visual regular short-sleeve tee on comparable standing near-front pose; not physical sizing"}
    if sw<40 or arm<35 or abs(shoulder[0,1]-shoulder[1,1])>sw*.22 or np.any(elbow[:,1]-shoulder[:,1]<upper*.6):
        report["failures"].append("regular standing fit pose not verifiable");return report
    try:
        # Keep shoulder width and chest outline close to the observed body, but
        # allow normal fabric ease. Do not equate wider clothes with a bigger body.
        row=np.arange(h)
        shoulder_rows=(row>=sh-.03*arm)&(row<=sh+.24*arm)
        torso_rows=(row>=sh+.78*arm)&(row<=sh+1.10*arm)
        ratios={}
        for name,rows,lo,hi in [("shoulder",shoulder_rows,.82,1.15),("lower_torso",torso_rows,.84,1.18)]:
            v=_quantile_width(b,rows)/_quantile_width(a,rows)
            ratios[name]=round(v,4)
            if not lo<=v<=hi:report["failures"].append(name+" width inconsistent with regular fit")
        report["width_ratios"]=ratios
        # At each arm, compare actual sleeve extent in the body-relative outer
        # corridor (not the whole shirt, which continues to the hips).
        def sleeve(mask,s,e):
            vec=e-s;length=np.linalg.norm(vec);axis=vec/length
            yy,xx=np.where(mask);delta=np.stack([xx-s[0],yy-s[1]],axis=1)
            t=delta@axis/length
            lateral=delta[:,0]*(-axis[1])+delta[:,1]*axis[0]
            # Slim corridor near outer shoulder; exclude torso-facing inner
            # region that would be incorrectly counted as a long sleeve.
            side=1 if s[0]<w/2 else -1
            near=(t>=-.18)&(t<=1.22)&(np.abs(lateral)<sw*.30)&(lateral*side>=-sw*.01)
            if near.sum()<50:raise ValueError("cannot locate sleeve")
            return float(np.quantile(t[near],.97))
        sleeves=[]
        for i in range(2):
            orig=sleeve(a,shoulder[i],elbow[i]);res=sleeve(b,shoulder[i],elbow[i])
            sleeves.append({"source":round(orig,4),"candidate":round(res,4)})
            if not max(.15,orig-.26)<=res<=min(.76,orig+.20):
                report["failures"].append("sleeve "+str(i+1)+" not regular upper-arm length")
        report["sleeve_upper_arm_ratios"]=sleeves
    except ValueError as exc:report["failures"].append(str(exc))
    report["passed"]=not report["failures"];report["manual_visual_review_required"]=True
    return report

def assess_regular_sweatshirt(base_labels,candidate_labels,pose):
    old=np.asarray(base_labels);new=np.asarray(candidate_labels)
    if old.ndim!=2 or old.shape!=new.shape:raise ValueError("unregistered labels")
    h,w=old.shape;pts,_=pose_to_dw(pose,"tops");p=pts*np.array([w,h])
    shoulder=p[[2,5]];elbow=p[[3,6]];wr=p[[4,7]]
    sw=float(np.linalg.norm(shoulder[0]-shoulder[1]))
    report={"passed":False,"failures":[],"fit_scope":"visual regular long-sleeve crewneck; not physical sizing"}
    if sw<40 or abs(shoulder[0,1]-shoulder[1,1])>sw*.22 or np.any(wr[:,1]-elbow[:,1]<sw*.15):
        report["failures"].append("regular standing sweatshirt pose not verifiable");return report
    # Where the source forearm is actually visible, a long sleeve should
    # replace it up to its cuff, except the immediate wrist edge and hands.
    yy,xx=np.indices(old.shape);cover=[]
    oldarm=old==12
    for i in range(2):
        vec=wr[i]-elbow[i];length=np.linalg.norm(vec);axis=vec/length
        dx=xx-elbow[i,0];dy=yy-elbow[i,1]
        along=(dx*axis[0]+dy*axis[1])/length
        across=np.abs(-dx*axis[1]+dy*axis[0])
        region=oldarm&(along>.06)&(along<.87)&(across<sw*.28)
        if region.sum()<60:
            report["failures"].append("forearm coverage cannot be verified");continue
        fraction=float(np.count_nonzero(region&(new==3))/region.sum())
        cover.append(round(fraction,4))
        if fraction<.86:report["failures"].append("long sleeve "+str(i+1)+" does not reach wrist")
    report["forearm_coverage"]=cover
    # The torso lies between the arms. Compare the central contiguous run
    # around the mid-shoulder rather than counting both new sleeve runs.
    center=float(np.mean(shoulder[:,0]));sh=float(np.mean(shoulder[:,1]))
    arm=float(np.mean(np.linalg.norm(shoulder-elbow,axis=1)))
    rows=np.flatnonzero((np.arange(h)>sh+.78*arm)&(np.arange(h)<sh+1.12*arm))
    def central_width(mask):
        widths=[]
        for y in rows:
            xs=np.flatnonzero(mask[y])
            if not len(xs):continue
            groups=np.split(xs,np.where(np.diff(xs)>1)[0]+1)
            g=min(groups,key=lambda g:abs(float(np.median(g))-center))
            if g[0]-3<=center<=g[-1]+3:widths.append(len(g))
        if len(widths)<8:raise ValueError("sweatshirt torso outline missing")
        return float(np.median(widths))
    try:
        v=central_width(new==3)/central_width(old==3);report["central_torso_width_ratio"]=round(v,4)
        if not .90<=v<=1.24:report["failures"].append("sweatshirt torso width inconsistent with regular fit")
    except ValueError as exc:report["failures"].append(str(exc))
    report["passed"]=not report["failures"];report["manual_visual_review_required"]=True
    return report

def combine_fit_assessment(assessment,fit,category):
    """The pose-aware upper-arm measure supersedes only the old x/y sleeve heuristic.

    The legacy side-of-rectangle sleeve estimate misreads narrower correctly
    fitted sleeves as shortened, because it selects different torso pixels.
    All other geometry, coverage, color, identity and visual gates remain.
    """
    result=dict(assessment);failures=list(assessment.get("failures",[]))
    result["regular_fit"]=fit
    old="T-shirt sleeve length implausible"
    if category=="T-Shirt" and fit.get("passed") is True and old in failures:
        failures.remove(old)
        result["superseded_heuristic"]={"check":old,"reason":"actual shoulder/elbow-relative cuff measure passed"}
    if fit.get("passed") is not True:failures.extend(fit.get("failures") or ["body-relative fit could not be verified"])
    result["failures"]=failures;result["passed"]=not failures
    return result

def assess_regular_hem(base_labels,candidate_labels,reference,generated):
    """Check lower central shirt coverage and actual cloth appearance, not parser alone."""
    import cv2
    old=np.asarray(base_labels);new=np.asarray(candidate_labels);r=np.asarray(reference);img=np.asarray(generated)
    if old.shape!=new.shape or img.shape!=(*old.shape,3) or r.ndim!=3 or r.shape[2]!=4:raise ValueError("unregistered regular hem")
    shirt=old==3;rows=np.flatnonzero(shirt.sum(axis=1)>max(12,shirt.sum(axis=1).max()*.35))
    if len(rows)<30:raise ValueError("source hem missing")
    t,b=int(rows[0]),int(rows[-1]);h=old.shape[0]
    core=cv2.erode(shirt.astype(np.uint8),np.ones((7,7),np.uint8))>0
    y=np.arange(h)[:,None]
    lower=core&(y>=t+.67*(b-t))&(y<=b-.025*(b-t))
    if lower.sum()<200:raise ValueError("source lower torso not verifiable")
    rlab=cv2.cvtColor(r[...,:3].astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    pix=rlab[r[...,3]>220]
    if len(pix)<200:raise ValueError("source textile not verifiable")
    # Only ordinary single-color regular tops; don't claim coverage of a
    # multi-colored or intentionally cropped garment from median statistics.
    span=float(np.linalg.norm(np.quantile(pix[:,1:],.95,axis=0)-np.quantile(pix[:,1:],.05,axis=0)))
    if span>13:raise ValueError("multicolor garment requires regional reference registration")
    median=np.median(pix,axis=0)
    lab=cv2.cvtColor(img.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
    match=np.linalg.norm(lab-median,axis=2)<28
    coverage=float((lower&(new==3)).sum()/lower.sum())
    color=float((lower&match).sum()/lower.sum())
    reasons=[]
    if coverage<.88:reasons.append("regular top does not cover lower torso to waist")
    if color<.84:reasons.append("regular lower torso has missing or invented fabric color")
    return {"passed":not reasons,"failures":reasons,"lower_torso_semantic_coverage":round(coverage,4),"lower_torso_reference_color_fraction":round(color,4)}
