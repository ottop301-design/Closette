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
    ap.add_argument("--category",choices=["Jogginghose","T-Shirt","Pullover"],default="Jogginghose")
    ap.add_argument("--fit-pose",type=Path,help="Local actual person pose for visual regular-fit gating")
    ap.add_argument("--shirt-refinement",choices=["reference","experimental"],default="reference",help="Reference reproduces the visually accepted fixture; experimental must be visually compared before promotion")
    args=ap.parse_args()
    if args.category=="Pullover" and not args.fit_pose:ap.error("Pullover requires actual fit pose")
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
    from edge_cleanup import restore_background,restore_regular_fit_background,clean_dark_garment_wall_rim
    from edge_matte import refine_edge_matte
    from skin_preserve import preserve_shared_arm_skin,repair_shared_cuff_color
    from fit_gate import assess_regular_tee,assess_regular_sweatshirt,combine_fit_assessment,assess_regular_hem
    pose=json.loads(args.fit_pose.read_text()) if args.fit_pose else None
    from shirt_refinement import recover_shirt_texture,replace_aligned_print,fix_disocclusion_fringe,reconnect_hem_contact,recover_body_lighting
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
    report={"steps":[],"release":"HOLD","manual_visual_review_required":True,"shirt_refinement":args.shirt_refinement}
    def check(name,img,aux=None):
        lab=parser.predict(np.ascontiguousarray(img))
        assessment=evaluate_arrays(source_lab,lab,ref,img,args.category)
        if pose is not None and args.category in ("T-Shirt","Pullover"):
            try:
                fit=assess_regular_tee(source_lab,lab,pose) if args.category=="T-Shirt" else assess_regular_sweatshirt(source_lab,lab,pose)
                hem=assess_regular_hem(source_lab,lab,ref,img)
                fit["hem"]=hem
                if not hem["passed"]:fit["failures"].extend(hem["failures"]);fit["passed"]=False
            except ValueError as exc:
                fit={"passed":False,"failures":[str(exc)]}
            assessment=combine_fit_assessment(assessment,fit,args.category)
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
    if pose is not None and args.category in ("T-Shirt","Pullover") and rec["assessment"].get("regular_fit",{}).get("passed"):
        cleaned,aux=restore_regular_fit_background(origin,candidate,source_lab,lab,editable&~protected)
        if aux["changed_pixels"]:
            lab2,rec2=check("02a-fit-background",cleaned,aux)
            if set(rec2["assessment"]["failures"])<=set(rec["assessment"]["failures"]):
                candidate,lab,rec=cleaned,lab2,rec2
    if target_id==3:
        candidate,aux=preserve_shared_arm_skin(origin,candidate,source_lab,lab,editable)
        lab,rec=check("02b-skin-preserved",candidate,aux)
        if pose is not None:
            corrected,aux=repair_shared_cuff_color(origin,candidate,source_lab,lab,editable&~protected)
            if aux["changed_cuff_pixels"]:
                lab2,rec2=check("02c-cuff-contact",corrected,aux)
                if rec2["assessment"]["passed"] or set(rec2["assessment"]["failures"])<=set(rec["assessment"]["failures"]):
                    candidate,lab,rec=corrected,lab2,rec2
    # Never use cosmetic changes to conceal a geometric or invented-color patch failure.
    if any(f!="large reference color mismatch" for f in rec["assessment"]["failures"]):
        report["stop"]="geometry/color-patch gate rejected candidate"
    else:
        try:
            candidate,aux=match_garment_tone(ref,candidate,lab,target_id,editable&~protected)
            lab,rec=check("03-tone",candidate,aux)
        except ValueError as exc:
            report["tone_skipped"]=str(exc)
        if rec["assessment"]["passed"] and args.category=="T-Shirt" and args.shirt_refinement=="experimental" and pose is not None:
            try:
                relit,aux=recover_body_lighting(ref,candidate,origin,lab,source_lab,editable&~protected,geometry_approved=True)
                lab2,rec2=check("03a-body-light",relit,aux)
                if rec2["assessment"]["passed"]:candidate,lab,rec=relit,lab2,rec2
                else:report["body_light_rejected"]=True
            except ValueError as exc:report["body_light_skipped"]=str(exc)
        if rec["assessment"]["passed"] and args.category=="T-Shirt" and args.shirt_refinement=="experimental":
            try:
                textured,aux=recover_shirt_texture(ref,candidate,lab,editable&~protected,geometry_approved=True)
                lab2,rec2=check("03b-shirt-texture",textured,aux)
                if rec2["assessment"]["passed"]:candidate,lab,rec=textured,lab2,rec2
                else:report["texture_rejected"]=True
            except ValueError as exc:report["texture_skipped"]=str(exc)
        if rec["assessment"]["passed"]:
            try:
                if target_id==6:
                    detailed,aux=recover_trouser_detail(ref,candidate,lab,editable&~protected,geometry_approved=True)
                elif args.category=="Pullover":
                    raise ValueError("sweatshirt textile detail not yet validated")
                elif args.shirt_refinement=="experimental":
                    detailed,aux=replace_aligned_print(ref,candidate,lab,editable&~protected,geometry_approved=True)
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
            lab2,matte_review=check("05-edge-matte",matte,aux)
            if not matte_review["assessment"]["passed"]:report["edge_matte_rejected"]=True
            else:candidate,lab,rec=matte,lab2,matte_review
        except ValueError as exc:
            report["edge_matte_skipped"]=str(exc)
    if rec["assessment"]["passed"] and args.category=="T-Shirt" and args.shirt_refinement=="experimental":
        try:
            corrected,aux=fix_disocclusion_fringe(ref,candidate,origin,lab,source_lab,editable&~protected,geometry_approved=True)
            lab2,rec2=check("06-interior-fringe",corrected,aux)
            if rec2["assessment"]["passed"]:candidate,lab,rec=corrected,lab2,rec2
            else:report["fringe_rejected"]=True
        except ValueError as exc:report["fringe_skipped"]=str(exc)
    if rec["assessment"]["passed"] and args.category=="T-Shirt" and args.shirt_refinement=="experimental":
        try:
            contact,aux=reconnect_hem_contact(ref,candidate,origin,lab,source_lab,editable&~protected,geometry_approved=True)
            lab2,rec2=check("07-hem-contact",contact,aux)
            if rec2["assessment"]["passed"]:candidate,lab,rec=contact,lab2,rec2
            else:report["hem_contact_rejected"]=True
        except ValueError as exc:report["hem_contact_skipped"]=str(exc)
    if rec["assessment"]["passed"] and pose is not None and args.category in ("T-Shirt","Pullover"):
        try:
            rim,aux=clean_dark_garment_wall_rim(ref,origin,candidate,source_lab,lab,editable&~protected)
            if aux["changed_rim_pixels"]:
                lab2,rec2=check("08-wall-rim",rim,aux)
                if rec2["assessment"]["passed"]:candidate,lab,rec=rim,lab2,rec2
                else:report["wall_rim_rejected"]=True
        except ValueError as exc:report["wall_rim_skipped"]=str(exc)
    # This file is only a geometry/color-checked research result. A failed
    # optional stage MUST NOT become the selected output just because it ran last.
    report["selected_stage"]=rec["stage"] if rec["assessment"]["passed"] else None
    if report["selected_stage"]:
        Image.fromarray(candidate).save(args.out/"selected.png")
        np.save(args.out/"selected-labels.npy",lab,allow_pickle=False)
    (args.out/"refinement.json").write_text(json.dumps(report,indent=2))
    print(json.dumps(report,indent=2),flush=True)
if __name__=="__main__":main()
