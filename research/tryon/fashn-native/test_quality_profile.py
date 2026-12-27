import json,tempfile,unittest
from pathlib import Path
from types import SimpleNamespace
from run_quality import execute,PROFILE,repair_allowed,selected,sweatshirt_repair_allowed

def report(ok=True,waist=False):
    return {"selected_stage":"05-edge-matte" if ok else None,"steps":[
     {"stage":"01-raw","original_protected_pixels_identical":True,"assessment":{"passed":ok,"failures":["generated waistband misplaced"] if waist else ([] if ok else ["invented fabric color patches"]),"waist_shift_ratio":.1,"leg_coverage_ratio":.95}},
     {"stage":"05-edge-matte","assessment":{"passed":ok},"original_protected_pixels_identical":True}]}

class QualityProfileTest(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
  self.a=SimpleNamespace(out=self.root/"run",person=self.root/"person.png",labels=self.root/"labels.npy",pose=self.root/"pose.json",upstream=self.root/"up",weights=self.root/"weights",parser=self.root/"parser",pants=self.root/"pants.png",shirt=self.root/"shirt.png",sweatshirt=None,experimental_shirt_refinement=False,reference_shirt_refinement=False)
  self.calls=[]
 def tearDown(self):self.tmp.cleanup()
 def fake(self,cmd,fail_top=False,repair=True):
  self.calls.append(cmd);out=Path(cmd[cmd.index("--out")+1]);out.mkdir()
  if cmd[1].endswith("probe.py"):
   (out/("pants.png" if "bottoms" in cmd else "tops.png")).touch()
  else:
   r=report(not(fail_top and "T-Shirt" in cmd) and not(repair and out.name=="long_trousers-refined"),repair and out.name=="long_trousers-refined")
   if "--fit-pose" in cmd:
    for step in r["steps"]:step["assessment"]["regular_fit"]={"passed":step["assessment"]["passed"]}
   (out/"refinement.json").write_text(json.dumps(r))
   (out/"01-raw-labels.npy").touch()
   if r["selected_stage"]:
    (out/"selected.png").touch();(out/"selected-labels.npy").touch()
 def test_reference_recipe_and_sequential_preservation(self):
  result=execute(self.a,self.fake)
  self.assertEqual(result["status"],"research_candidate");self.assertEqual(result["release"],"HOLD")
  self.assertEqual(len(self.calls),6)
  top=self.calls[4]
  self.assertIn(str(self.a.out/"long_trousers-repair-refined"/"selected.png"),top)
  self.assertIn("--regular-tee-fit",top);self.assertIn("--upper-focus",top);self.assertIn("--dense-reference-upper",top)
  self.assertIn("--fit-pose",self.calls[-1])
  self.assertIn("--dense-waist-reference",self.calls[2]);self.assertEqual(PROFILE["native_resolution_hw"],[864,576])
 def test_failed_shirt_never_returns_previous_pants_as_full_outfit(self):
  r=execute(self.a,lambda cmd:self.fake(cmd,True))
  self.assertEqual(r["status"],"rejected");self.assertNotIn("candidate",r)
 def test_other_defects_do_not_trigger_waist_repair(self):
  r=report(False,True);r["steps"][0]["assessment"]["failures"].append("invented fabric color patches")
  self.assertFalse(repair_allowed(r))
 def test_new_research_refinement_default(self):
  execute(self.a,self.fake)
  self.assertEqual(self.calls[-1][self.calls[-1].index("--shirt-refinement")+1],"experimental")
 def test_long_sleeve_uses_separate_fit_profile(self):
  self.a.pants=None;self.a.shirt=None;self.a.sweatshirt=self.root/"sweatshirt.png"
  result=execute(self.a,self.fake)
  self.assertEqual(result["status"],"research_candidate")
  self.assertIn("--regular-long-sleeve-fit",self.calls[0]);self.assertIn("Pullover",self.calls[1])
  self.assertIn("--fit-pose",self.calls[1])
 def test_sweatshirt_repair_requires_local_defect_and_original_integrity(self):
  r={"steps":[{"original_protected_pixels_identical":True,"assessment":{"failures":["regular lower torso has missing or invented fabric color"],"regular_fit":{"forearm_coverage":[.99,.98],"central_torso_width_ratio":1.03,"hem":{"passed":False,"lower_torso_reference_color_fraction":.20}}}}]}
  self.assertTrue(sweatshirt_repair_allowed(r))
  r["steps"][0]["assessment"]["regular_fit"]["forearm_coverage"]=[.4,.99]
  self.assertFalse(sweatshirt_repair_allowed(r))
 def test_failed_hem_uses_guarded_seed_repair_and_finishing(self):
  self.a.pants=None;self.a.shirt=None;self.a.sweatshirt=self.root/"sweatshirt.png"
  def fake(cmd):
   out=Path(cmd[cmd.index("--out")+1]);self.calls.append(cmd);out.mkdir()
   if cmd[1].endswith("probe.py"):(out/"tops.png").touch();return
   if cmd[1].endswith("finish_fit.py"):
    (out/"finish.json").write_text(json.dumps({"selected":"selected.png","final_assessment":{"passed":True}}));(out/"selected.png").touch();(out/"selected-labels.npy").touch();return
   if out.name=="long_sleeve_sweatshirt-refined":
    r={"selected_stage":None,"steps":[{"stage":"02b-skin-preserved","original_protected_pixels_identical":True,"assessment":{"passed":False,"failures":["regular lower torso has missing or invented fabric color"],"regular_fit":{"forearm_coverage":[.99,.98],"central_torso_width_ratio":1.03,"hem":{"passed":False,"lower_torso_reference_color_fraction":.20}}}}]}
    (out/"02b-skin-preserved.png").touch();(out/"02b-skin-preserved-labels.npy").touch()
   else:
    r=report();r["steps"][-1]["assessment"]["regular_fit"]={"passed":True};(out/"selected.png").touch();(out/"selected-labels.npy").touch()
   (out/"refinement.json").write_text(json.dumps(r))
  r=execute(self.a,fake);self.assertEqual(r["status"],"research_candidate")
  self.assertIn("--reference-hem-seed-time",self.calls[2]);self.assertIn("--repair-continuity",self.calls[-1]);self.assertEqual(r["release"],"HOLD")
 def test_unvalidated_layering_refused(self):
  self.a.sweatshirt=self.root/"sweatshirt.png"
  with self.assertRaises(ValueError):execute(self.a,self.fake)
 def test_top_without_fit_evidence_rejected(self):
  r=report();(self.root/"selected.png").touch();(self.root/"selected-labels.npy").touch()
  self.assertIsNone(selected(self.root,r,require_fit=True))
 def test_missing_selected_output_rejected(self):
  self.assertIsNone(selected(self.root,report()))
if __name__=="__main__":unittest.main()
