"""Conservative checks for actual generated outputs. No realism score is claimed."""
import argparse,json,os,sys
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1")
def deny(event,args):
    if event in {"socket.connect","socket.getaddrinfo","socket.gethostbyname","socket.sendto","socket.sendmsg"}:
        raise RuntimeError("offline evaluation: network prohibited")
sys.addaudithook(deny)
import numpy as np
import cv2

def median_lab(rgb,mask):
    if np.count_nonzero(mask)<50: raise ValueError("insufficient garment pixels")
    encoded=cv2.cvtColor(np.asarray(rgb,dtype=np.uint8),cv2.COLOR_RGB2LAB).astype(np.float32)
    encoded[...,0]*=100/255;encoded[...,1:]-=128
    return np.median(encoded[mask],axis=0)

def assess_colors(garment_rgba,generated,labels,target_id=6):
    garment_rgba=np.asarray(garment_rgba)
    # Erode small silhouette-edge antialias halos from source garment and output.
    ref=cv2.erode((garment_rgba[...,3]>200).astype(np.uint8),np.ones((5,5),np.uint8))>0
    cand=cv2.erode((labels==target_id).astype(np.uint8),np.ones((5,5),np.uint8))>0
    src=median_lab(garment_rgba[:,:,:3],ref);out=median_lab(generated,cand)
    delta=float(np.linalg.norm(src-out))
    # Deliberately conservative; changes in pose, shadow and lighting affect Lab.
    def chroma_span(rgb,mask):
        pixels=cv2.cvtColor(np.asarray(rgb,dtype=np.uint8),cv2.COLOR_RGB2LAB).astype(np.float32)[mask,1:]
        return float(np.linalg.norm(np.quantile(pixels,.95,axis=0)-np.quantile(pixels,.05,axis=0)))
    ref_span=chroma_span(garment_rgba[:,:,:3],ref)
    out_span=chroma_span(generated,cand)
    # Detect invented bands/colored patches on a reference whose chroma
    # is nearly uniform. Allow genuinely multicolored/printed clothes.
    patch_ok=ref_span>=10 or out_span<=max(12,ref_span+10)
    return {"reference_lab":src.round(2).tolist(),"candidate_lab":out.round(2).tolist(),"delta_e76":round(delta,2),"color_gate_pass":delta<=30,
            "reference_chroma_span":round(ref_span,2),"candidate_chroma_span":round(out_span,2),"color_patch_gate_pass":bool(patch_ok)}


def evaluate_arrays(base_labels,candidate_labels,garment_rgba,generated,category):
    mobile_root=Path(__file__).resolve().parents[1]/"mobile-vton"
    sys.path.insert(0,str(mobile_root))
    from quality_gate import assess
    result=assess(base_labels,candidate_labels,category)
    if category in {"Jogginghose","Jeans","Hose","Shorts","Kurze Hose"}:
        # A long garment can still be wrong if its upper section becomes a
        # gray/incomplete skirt-like block and pants begin at mid-thigh.
        # Compare actual semantic waist positions, not just hem-to-waist ratio.
        def waistband_y(mask):
            widths=mask.sum(axis=1)
            nonzero=widths[widths>0]
            if len(nonzero)<8:raise ValueError("insufficient waistband rows")
            # Ignore a few stray pixels on a thin side strip: the waistband
            # requires a substantial horizontal region across several rows.
            threshold=max(4,float(np.quantile(nonzero,.9))*.45)
            valid=(widths>=threshold).astype(np.int32)
            consecutive=np.convolve(valid,np.ones(5,dtype=np.int32),mode="valid")
            rows=np.where(consecutive==5)[0]
            if not len(rows):raise ValueError("insufficient waistband width")
            return int(rows[0])
        try:
            waist_shift=(waistband_y(candidate_labels==6)-waistband_y(np.isin(base_labels,[5,6])))/base_labels.shape[0]
            result["waist_shift_ratio"]=round(waist_shift,4)
            if waist_shift>.065 or waist_shift<-.095:
                result["failures"].append("generated waistband misplaced")
        except ValueError:
            result["failures"].append("waist coverage could not be verified")
    if category=="T-Shirt":
        # Same-category core coverage: a plausible tee cannot abruptly expose
        # the previous shirt's interior torso or erase it into background.
        # Tapered slim-fit silhouette differences near the perimeter are allowed.
        radius=max(3,round(base_labels.shape[0]*.009))
        core=cv2.erode((base_labels==3).astype(np.uint8),
                        cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*radius+1,2*radius+1)))>0
        if core.sum()>=100:
            exposed=float(np.count_nonzero(core&(candidate_labels==16))/core.sum())
            missing=float(np.count_nonzero(core&(candidate_labels!=3))/core.sum())
            result["shirt_core_exposed_ratio"]=round(exposed,4)
            result["shirt_core_missing_ratio"]=round(missing,4)
            if exposed>.035:result["failures"].append("new unintended torso exposure inside shirt")
            if missing>.14:result["failures"].append("missing coverage within original shirt core")
        else:result["failures"].append("shirt core cannot be verified")
        # A short-sleeve tee replacing an existing short-sleeve tee should keep
        # plausible torso placement and not turn into a dress or long sleeves.
        # This is deliberately limited to this same-category scenario.
        def top_geometry(mask,torso_sides=None):
            widths=mask.sum(axis=1)
            rows=np.flatnonzero(widths>=max(8,widths.max()*.35))
            if len(rows)<20:raise ValueError("insufficient T-shirt region")
            top,bottom=int(rows[0]),int(rows[-1])
            ys,xs=np.where(mask)
            # Width of the torso below the sleeves.
            torso=mask[top+int((bottom-top)*.48):top+int((bottom-top)*.8)]
            tx=np.where(torso)[1]
            if len(tx)<100:raise ValueError("missing torso coverage")
            l,r=np.quantile(tx,[.03,.97]) if torso_sides is None else torso_sides
            sleeve=[]
            for side in (xs<l-4,xs>r+4):
                if side.sum()<20:raise ValueError("missing sleeve region")
                sleeve.append(float(np.quantile(ys[side],.93)))
            return top,bottom,sleeve,(l,r)
        try:
            a,b,old_sleeves,body_sides=top_geometry(base_labels==3)
            c,d,new_sleeves,_=top_geometry(candidate_labels==3,body_sides)
            height=base_labels.shape[0]
            result["shirt_hem_shift_ratio"]=round((d-b)/height,4)
            result["shirt_top_shift_ratio"]=round((c-a)/height,4)
            result["sleeve_shift_ratios"]=[round((u-v)/height,4) for u,v in zip(new_sleeves,old_sleeves)]
            if abs(d-b)>height*.085 or abs(c-a)>height*.05:result["failures"].append("T-shirt torso registration implausible")
            if any(abs(u-v)>height*.08 for u,v in zip(new_sleeves,old_sleeves)):result["failures"].append("T-shirt sleeve length implausible")
        except ValueError as exc:
            result["failures"].append(str(exc))
    try:
        info=assess_colors(garment_rgba,generated,candidate_labels,6 if category in {"Jogginghose","Jeans","Hose","Shorts","Kurze Hose"} else 3)
        result.update(info)
        if not info["color_gate_pass"]:result["failures"].append("large reference color mismatch")
        if not info["color_patch_gate_pass"]:result["failures"].append("invented fabric color patches")
    except ValueError as exc:
        result["failures"].append(str(exc));result["color_gate_pass"]=False
    result["passed"]=not result["failures"]
    result["manual_visual_review_required"]=True
    return result

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--parser",type=Path,required=True)
    ap.add_argument("--base-labels",type=Path,required=True)
    ap.add_argument("--garment",type=Path,required=True)
    ap.add_argument("--image",type=Path,required=True)
    ap.add_argument("--category",default="Jogginghose")
    ap.add_argument("--report",type=Path,required=True)
    ap.add_argument("--original",type=Path,help="Local original photo (required for optional tone recovery)")
    ap.add_argument("--tone-output",type=Path,help="Write separately reviewed tone candidate after geometry gates pass")
    args=ap.parse_args()
    from PIL import Image
    import torch
    torch.set_num_threads(4)
    from fashn_human_parser import FashnHumanParser
    parser=FashnHumanParser(model_id=str(args.parser.resolve()),device="cpu")
    base=np.load(args.base_labels,allow_pickle=False)
    im=np.asarray(Image.open(args.image).convert("RGB"))
    if base.shape!=im.shape[:2]:raise ValueError("candidate resolution must match base map")
    labels=parser.predict(im)
    garment=np.asarray(Image.open(args.garment).convert("RGBA"))
    report=evaluate_arrays(base,labels,garment,im,args.category)
    if args.tone_output:
        if not args.original:ap.error("--tone-output requires --original")
        if args.tone_output.exists():raise FileExistsError("tone candidate already exists")
        if any(f!="large reference color mismatch" for f in report["failures"]):
            report["tone_recovery"]={"applied":False,"reason":"shape or registration gate failed"}
        else:
            from tone_match import match_garment_tone
            try:
                original=np.asarray(Image.open(args.original).convert("RGB"))
                if original.shape!=im.shape:raise ValueError("original photo dimensions differ")
                editable=np.any(im!=original,axis=2)
                corrected,info=match_garment_tone(garment,im,labels,6 if args.category in {"Jogginghose","Jeans","Hose","Shorts","Kurze Hose"} else 3,editable)
                new_labels=parser.predict(corrected)
                post=evaluate_arrays(base,new_labels,garment,corrected,args.category)
                info.update({"applied":True,"postcheck":post,"unchanged_outside_original_edit":bool(np.array_equal(corrected[~editable],original[~editable]))})
                if post["passed"]:Image.fromarray(corrected).save(args.tone_output)
                report["tone_recovery"]=info
            except ValueError as exc:
                report["tone_recovery"]={"applied":False,"reason":str(exc)}
    args.report.write_text(json.dumps(report,indent=2))
    print(json.dumps(report,indent=2))
    return 0 if report["passed"] else 1
if __name__=="__main__":sys.exit(main())
