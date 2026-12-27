"""Re-review a selected local regular-fit candidate for edge/contact artifacts."""
import argparse,json,os,sys
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1")
def deny(event,args):
    if event in {"socket.connect","socket.getaddrinfo","socket.gethostbyname","socket.sendto","socket.sendmsg"}:raise RuntimeError("offline finish")
sys.addaudithook(deny)

def main():
    p=argparse.ArgumentParser()
    for flag in ["parser","original","base-labels","garment","candidate","candidate-labels","pose","out"]:p.add_argument("--"+flag,type=Path,required=True)
    p.add_argument("--category",choices=["T-Shirt","Pullover"],required=True)
    p.add_argument("--repair-continuity",action="store_true",help="Only for a geometry-approved localized reference-seeded sweatshirt hem")
    a=p.parse_args()
    if a.repair_continuity and a.category!="Pullover":p.error("repair continuity requires Pullover")
    if a.out.exists() and any(a.out.iterdir()):p.error("output must be empty")
    a.out.mkdir(parents=True,exist_ok=True)
    import numpy as np,torch
    from PIL import Image
    from fashn_human_parser import FashnHumanParser
    from fit_gate import assess_regular_tee,assess_regular_sweatshirt,combine_fit_assessment,assess_regular_hem
    from evaluate import evaluate_arrays
    from edge_cleanup import restore_regular_fit_background,clean_dark_garment_wall_rim
    from skin_preserve import repair_shared_cuff_color,repair_cuff_contact_matte
    from hem_continuity import reconcile_repaired_hem_texture
    torch.set_num_threads(3)
    parser=FashnHumanParser(model_id=str(a.parser.resolve()),device="cpu")
    origin=np.asarray(Image.open(a.original).convert("RGB"));img=np.asarray(Image.open(a.candidate).convert("RGB"))
    old=np.load(a.base_labels,allow_pickle=False);lab=np.load(a.candidate_labels,allow_pickle=False)
    ref=np.asarray(Image.open(a.garment).convert("RGBA"));pose=json.loads(a.pose.read_text())
    protected=np.isin(old,[1,2,6,9,11,13,14,15,17]);editable=np.any(img!=origin,axis=2)&~protected
    def assess(im,labels):
        f=assess_regular_tee(old,labels,pose) if a.category=="T-Shirt" else assess_regular_sweatshirt(old,labels,pose)
        hem=assess_regular_hem(old,labels,ref,im);f["hem"]=hem
        if not hem["passed"]:f["failures"].extend(hem["failures"]);f["passed"]=False
        result=combine_fit_assessment(evaluate_arrays(old,labels,ref,im,a.category),f,a.category)
        if not np.array_equal(im[protected],origin[protected]):result["failures"].append("original protected pixels changed");result["passed"]=False
        return result
    initial=assess(img,lab)
    report={"input":initial,"release":"HOLD","manual_visual_review_required":True,"steps":[],"selected":None}
    if initial["passed"]:
        stages=[("background",restore_regular_fit_background),("cuff",repair_shared_cuff_color),("cuff-matte",lambda o,i,l,n,e:repair_cuff_contact_matte(ref,o,i,l,n,e)),("wall-rim",lambda o,i,l,n,e:clean_dark_garment_wall_rim(ref,o,i,l,n,e))]
        if a.repair_continuity:stages.append(("hem-continuity",lambda o,i,l,n,e:reconcile_repaired_hem_texture(ref,i,l,n,e,geometry_approved=True)))
        for name,fn in stages:
            try:nxt,info=fn(origin,img,old,lab,editable)
            except ValueError as exc:
                report["steps"].append({"stage":name,"skipped":str(exc)});continue
            new=parser.predict(np.ascontiguousarray(nxt));review=assess(nxt,new)
            report["steps"].append({"stage":name,"operation":info,"assessment":review})
            Image.fromarray(nxt).save(a.out/(name+".png"))
            if review["passed"]:img,lab=nxt,new
        Image.fromarray(img).save(a.out/"selected.png");np.save(a.out/"selected-labels.npy",lab,allow_pickle=False)
        report["selected"]="selected.png";report["final_assessment"]=assess(img,lab)
    (a.out/"finish.json").write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
    return 0 if report["selected"] else 1
if __name__=="__main__":sys.exit(main())
