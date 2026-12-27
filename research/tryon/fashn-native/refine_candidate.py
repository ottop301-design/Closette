"""Offline, fail-closed postprocessing of a learned long-trouser candidate.

The generator remains responsible for garment volume and the true outline.
Every optional stage is separately saved and semantically rechecked.
No output is silently labelled a released app result.
"""
import argparse,json,os,sys
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1")
def deny(event,args):
    if event in {"socket.connect","socket.getaddrinfo","socket.gethostbyname","socket.sendto","socket.sendmsg"}:
        raise RuntimeError("offline refinement: network prohibited")
sys.addaudithook(deny)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--parser",type=Path,required=True)
    ap.add_argument("--original",type=Path,required=True)
    ap.add_argument("--base-labels",type=Path,required=True)
    ap.add_argument("--candidate",type=Path,required=True)
    ap.add_argument("--garment",type=Path,required=True)
    ap.add_argument("--out",type=Path,required=True)
    ap.add_argument("--category",choices=["Jogginghose","T-Shirt"],default="Jogginghose")
    args=ap.parse_args()
    if args.out.exists() and any(args.out.iterdir()):ap.error("refinement output must be empty")
    args.out.mkdir(parents=True,exist_ok=True)
    import numpy as np
    import torch
    from PIL import Image
    from fashn_human_parser import FashnHumanParser
    from evaluate import evaluate_arrays
    from tone_match import match_garment_tone
    from fabric_detail import recover_trouser_detail
    from chest_print import recover_chest_print
    from edge_cleanup import restore_background
    from edge_matte import refine_edge_matte
    from skin_preserve import preserve_shared_arm_skin
    torch.set_num_threads(4)
    parser=FashnHumanParser(model_id=str(args.parser.resolve()),device="cpu")
    origin=np.asarray(Image.open(args.original).convert("RGB"))
    candidate=np.asarray(Image.open(args.candidate).convert("RGB"))
    source_lab=np.load(args.base_labels,allow_pickle=False)
    ref=np.asarray(Image.open(args.garment).convert("RGBA"))
    if origin.shape!=candidate.shape or origin.shape[:2]!=source_lab.shape:raise ValueError("unregistered candidate")
    editable=np.any(candidate!=origin,axis=2)
    target_id=6 if args.category=="Jogginghose" else 3
    protected=np.isin(source_lab,[1,2,9,11,13,15,17]+([3,12] if target_id==6 else [6,14]))
    report={"steps":[],"release":"HOLD","manual_visual_review_required":True}
    def check(name,img,aux=None):
        lab=parser.predict(np.ascontiguousarray(img))
        assessment=evaluate_arrays(source_lab,lab,ref,img,args.category)
        unchanged=bool(np.array_equal(img[protected],origin[protected]))
        if not unchanged:
            assessment["passed"]=False;assessment["failures"].append("original protected body pixels changed")
        rec={"stage":name,"assessment":assessment,"original_protected_pixels_identical":unchanged,
             "outside_original_edit_identical":bool(np.array_equal(img[~editable],origin[~editable]))}
        if aux is not None:rec["operation"]=aux
        report["steps"].append(rec)
        Image.fromarray(img).save(args.out/(name+".png"))
        np.save(args.out/(name+"-labels.npy"),lab,allow_pickle=False)
        return lab,rec
    lab,rec=check("01-raw",candidate)
    candidate,aux=restore_background(origin,candidate,source_lab,lab,editable)
    lab,rec=check("02-edge-clean",candidate,aux)
    if target_id==3:
        candidate,aux=preserve_shared_arm_skin(origin,candidate,source_lab,lab,editable)
        lab,rec=check("02b-skin-preserved",candidate,aux)
    # Never use cosmetic changes to conceal a geometric or invented-color patch failure.
    if any(f!="large reference color mismatch" for f in rec["assessment"]["failures"]):
        report["stop"]="geometry/color-patch gate rejected candidate"
    else:
        try:
            candidate,aux=match_garment_tone(ref,candidate,lab,target_id,editable&~protected)
            lab,rec=check("03-tone",candidate,aux)
        except ValueError as exc:
            report["tone_skipped"]=str(exc)
        if rec["assessment"]["passed"]:
            try:
                if target_id==6:
                    detailed,aux=recover_trouser_detail(ref,candidate,lab,editable&~protected,geometry_approved=True)
                else:
                    detailed,aux=recover_chest_print(ref,candidate,lab,editable&~protected,geometry_approved=True)
                lab2,rec2=check("04-detail",detailed,aux)
                if not rec2["assessment"]["passed"]:report["detail_rejected"]=True
                else:
                    candidate,lab,rec=detailed,lab2,rec2
            except ValueError as exc:
                report["detail_skipped"]=str(exc)
    if rec["assessment"]["passed"]:
        try:
            matte,aux=refine_edge_matte(candidate,origin,lab,source_lab,editable,target_id=target_id)
            _,matte_review=check("05-edge-matte",matte,aux)
            if not matte_review["assessment"]["passed"]:report["edge_matte_rejected"]=True
        except ValueError as exc:
            report["edge_matte_skipped"]=str(exc)
    (args.out/"refinement.json").write_text(json.dumps(report,indent=2))
    print(json.dumps(report,indent=2),flush=True)
if __name__=="__main__":main()
