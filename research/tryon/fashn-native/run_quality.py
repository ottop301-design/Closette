"""Reproducible, offline quality-reference runner for local garment inputs.

Requires installed/pinned local model and parser; no network or private upload.
Research only. The selected output passed automated checks, not photorealism,
device or production release gates. Other categories are intentionally absent.
"""
import argparse,json,subprocess,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent
PROFILE=json.loads((ROOT/"quality-profile.json").read_text())

def _command(script,*args):
    return [sys.executable,str(ROOT/script),*map(str,args)]

def probe_command(a,person,labels,garment,category,out,extra):
    return _command("probe.py","--upstream",a.upstream,"--weights",a.weights,
                    "--person",person,"--labels",labels,"--pose",a.pose,
                    "--garment",garment,"--category",category,
                    "--seed",PROFILE["seed"],"--out",out,*extra)

def refine_command(a,original,labels,candidate,garment,category,out):
    cmd=_command("refine_candidate.py","--parser",a.parser,"--original",original,
                    "--base-labels",labels,"--candidate",candidate,"--garment",garment,
                    "--category",category,"--out",out,"--shirt-refinement",
                    "experimental" if category=="T-Shirt" and not a.reference_shirt_refinement else "reference")
    if category in ("T-Shirt","Pullover"):cmd.extend(["--fit-pose",str(a.pose)])
    return cmd

def run_child(cmd):
    # Child scripts install offline audit hooks before loading the model/parser.
    subprocess.run(cmd,check=True)

def repair_allowed(report):
    steps=report.get("steps",[])
    if not steps:return False
    raw=steps[0].get("assessment",{})
    failures=set(raw.get("failures",[]))
    return ("generated waistband misplaced" in failures
            and failures<={"generated waistband misplaced","large reference color mismatch"}
            and .035<raw.get("waist_shift_ratio",0)<.23
            and raw.get("leg_coverage_ratio",0)>=.86
            and steps[0].get("original_protected_pixels_identical") is True)

def sweatshirt_repair_allowed(report):
    steps=report.get("steps",[])
    if not steps:return False
    last=steps[-1];a=last.get("assessment",{});f=a.get("regular_fit",{});h=f.get("hem",{})
    failures=set(a.get("failures",[]))
    hem_failures={"regular top does not cover lower torso to waist","regular lower torso has missing or invented fabric color"}
    forearms=f.get("forearm_coverage",[])
    return (last.get("original_protected_pixels_identical") is True
            and bool(failures&hem_failures) and failures<=hem_failures|{"invented fabric color patches","large reference color mismatch"}
            and h.get("passed") is False and h.get("lower_torso_reference_color_fraction",1)<.84
            and .90<=f.get("central_torso_width_ratio",0)<=1.24
            and len(forearms)==2 and min(forearms)>=.86)


def selected(out,report,require_fit=False):
    if not report.get("selected_stage"):return None
    step=next((x for x in report.get("steps",[]) if x.get("stage")==report["selected_stage"]),None)
    if not step or not step.get("assessment",{}).get("passed") or not step.get("original_protected_pixels_identical"):return None
    if require_fit and step.get("assessment",{}).get("regular_fit",{}).get("passed") is not True:return None
    p,l=out/"selected.png",out/"selected-labels.npy"
    if not p.is_file() or not l.is_file():return None
    return p,l

def execute(a,run=run_child):
    if a.shirt is not None and a.sweatshirt is not None:raise ValueError("choose one upper garment; sweater layering is not validated")
    if not(a.pants or a.shirt or a.sweatshirt):raise ValueError("at least one supported garment required")
    a.out.mkdir(parents=True,exist_ok=True)
    if any(a.out.iterdir()):raise ValueError("quality output directory must be empty")
    report={"profile":PROFILE["id"],"release":"HOLD","status":"running","stages":[],
            "manual_visual_review_required":True,"phone_verified":False}
    current=(a.person,a.labels)
    try:
        for key,garment,category,kind in [("long_trousers",a.pants,"bottoms","Jogginghose"),("short_sleeve_tee",a.shirt,"tops","T-Shirt"),("long_sleeve_sweatshirt",a.sweatshirt,"tops","Pullover")]:
            if garment is None:continue
            base,labels=current;spec=PROFILE[key]
            initial=a.out/(key+"-initial");post=a.out/(key+"-refined")
            run(probe_command(a,base,labels,garment,category,initial,spec["initial_args"]))
            raw=initial/("pants.png" if category=="bottoms" else "tops.png")
            run(refine_command(a,base,labels,raw,garment,kind,post))
            result=json.loads((post/"refinement.json").read_text())
            report["stages"].append({"category":kind,"phase":"initial","refinement":result})
            output=selected(post,result,require_fit=category=="tops")
            if output is None and category=="bottoms" and repair_allowed(result):
                repair=a.out/(key+"-repair");post2=a.out/(key+"-repair-refined")
                run(probe_command(a,base,labels,garment,category,repair,[*spec["repair_args"],
                                  "--repair-prior",raw,"--repair-labels",post/"01-raw-labels.npy"]))
                run(refine_command(a,base,labels,repair/"pants.png",garment,kind,post2))
                result=json.loads((post2/"refinement.json").read_text())
                report["stages"].append({"category":kind,"phase":"localized-repair","refinement":result})
                output=selected(post2,result)
            if output is None and kind=="Pullover" and sweatshirt_repair_allowed(result):
                prior_stage=result["steps"][-1]["stage"]
                prior=post/(prior_stage+".png");prior_lab=post/(prior_stage+"-labels.npy")
                if prior.is_file() and prior_lab.is_file():
                    repair=a.out/(key+"-hem-repair");post2=a.out/(key+"-hem-repair-refined")
                    run(probe_command(a,base,labels,garment,category,repair,[*spec["repair_args"],
                        "--sweatshirt-hem-prior",prior,"--sweatshirt-hem-labels",prior_lab]))
                    run(refine_command(a,base,labels,repair/"tops.png",garment,kind,post2))
                    result=json.loads((post2/"refinement.json").read_text())
                    report["stages"].append({"category":kind,"phase":"reference-seeded-hem-repair","refinement":result})
                    output=selected(post2,result,require_fit=True)
                    if output is not None:
                        finish=a.out/(key+"-hem-finished")
                        run(_command("finish_fit.py","--parser",a.parser,"--original",base,"--base-labels",labels,
                            "--garment",garment,"--candidate",output[0],"--candidate-labels",output[1],"--pose",a.pose,
                            "--out",finish,"--category",kind,"--repair-continuity"))
                        review=json.loads((finish/"finish.json").read_text())
                        report["stages"].append({"category":kind,"phase":"repair-continuity","refinement":review})
                        pp,ll=finish/"selected.png",finish/"selected-labels.npy"
                        output=(pp,ll) if review.get("selected") and review.get("final_assessment",{}).get("passed") and pp.is_file() and ll.is_file() else None
            if output is None:
                report.update(status="rejected",reason=f"{kind} did not pass automatic gates")
                break
            current=output
        else:
            report.update(status="research_candidate",candidate=str(current[0].relative_to(a.out)))
    except (OSError,ValueError,subprocess.CalledProcessError) as exc:
        # Never pass off a previous successful layer as a full requested outfit.
        report.update(status="failed",reason=type(exc).__name__)
    (a.out/"quality-report.json").write_text(json.dumps(report,indent=2))
    return report

def main():
    p=argparse.ArgumentParser()
    for flag in ["upstream","weights","parser","person","labels","pose","out"]:
        p.add_argument("--"+flag,type=Path,required=True)
    p.add_argument("--pants",type=Path,help="Local full-length trouser cutout")
    p.add_argument("--shirt",type=Path,help="Local short-sleeve tee cutout")
    p.add_argument("--sweatshirt",type=Path,help="Local regular long-sleeve crewneck sweatshirt cutout")
    p.add_argument("--experimental-shirt-refinement",action="store_true",help="Compatibility flag; new fitted tee refinement is now default in research")
    p.add_argument("--reference-shirt-refinement",action="store_true",help="Compare old refinement only after new fit gates")
    a=p.parse_args()
    if not(a.pants or a.shirt or a.sweatshirt):p.error("at least one supported garment required")
    if a.shirt and a.sweatshirt:p.error("choose one upper garment; layering is not validated")
    for f in [a.upstream,a.weights,a.parser,a.person,a.labels,a.pose,a.pants,a.shirt,a.sweatshirt]:
        if f is not None and not f.exists():p.error("all inputs and models must exist locally")
    report=execute(a)
    print(json.dumps({k:v for k,v in report.items() if k!="stages"},indent=2))
    return 0 if report["status"]=="research_candidate" else 1

if __name__=="__main__":sys.exit(main())
