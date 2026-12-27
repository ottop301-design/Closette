import unittest,numpy as np
from fit_context import regular_tee_zone,regular_long_sleeve_zone,neutral_tee_cue,upper_focus_box,remap_pose,prepare_sweatshirt_hem_repair,reference_hem_seed
from fit_gate import assess_regular_tee,assess_regular_sweatshirt,combine_fit_assessment,assess_regular_hem
from input_contract import pose_to_dw
class FitTests(unittest.TestCase):
 def setUp(self):
  self.h,self.w=600,400
  self.lab=np.zeros((600,400),np.uint8)
  self.lab[20:100,170:230]=1
  self.lab[120:330,145:255]=3
  self.lab[130:200,120:280]=3
  self.lab[200:345,110:140]=12;self.lab[200:345,260:290]=12
  self.lab[345:375,105:145]=13;self.lab[345:375,255:295]=13
  self.lab[330:550,145:255]=6;self.lab[550:580,145:255]=15
  self.base=np.full((600,400,3),220,np.uint8);self.base[self.lab==3]=[150,150,155]
  self.protected=np.isin(self.lab,[1,6,13,15]);self.mask=np.full_like(self.lab,255)
  self.pose=[[0,0,0] for _ in range(33)]
  for i,(x,y) in {0:(200,70),11:(253,145),12:(147,145),13:(276,243),14:(124,243),15:(278,348),16:(122,348),23:(242,337),24:(158,337),25:(238,450),26:(162,450),27:(240,550),28:(160,550)}.items():self.pose[i]=[x/self.w,y/self.h,1]
  self.p,self.subset=pose_to_dw(self.pose,"tops")
 def test_regular_fit_preserves_forearms_and_hands(self):
  m,r=regular_tee_zone(self.base,self.lab,self.mask,self.protected,self.p)
  self.assertEqual(m[280,120],0);self.assertEqual(m[210,130],255)
  self.assertEqual(m[250,200],255);self.assertEqual(m[340,200],0)
  self.assertTrue(np.all(m[self.protected]==0))
 def test_long_sleeve_allows_forearm_not_hand(self):
  m,r=regular_long_sleeve_zone(self.base,self.lab,self.mask,self.protected,self.p)
  self.assertEqual(m[280,120],255);self.assertEqual(m[350,120],0)
  self.assertTrue(np.all(m[self.protected]==0))
 def test_cue_never_changes_body_or_pants(self):
  ref=np.full((140,120,4),255,np.uint8);ref[:,:,:3]=[30,50,80]
  cue=neutral_tee_cue(self.base,self.lab,ref)
  self.assertTrue(np.array_equal(cue[self.lab!=3],self.base[self.lab!=3]))
  self.assertFalse(np.array_equal(cue[self.lab==3],self.base[self.lab==3]))
 def test_crop_reprojects_required_pose(self):
  box=upper_focus_box(self.lab,self.p)
  p,sub=remap_pose(self.p,self.subset,box,self.lab.shape)
  x0,y0,x1,y1=box
  np.testing.assert_allclose(p[2]*np.array([x1-x0,y1-y0])+[x0,y0],self.p[2]*[self.w,self.h],atol=1e-4)
  self.assertTrue(np.all(sub[0,[2,3,4,5,6,7,8,11]]>=0))
 def test_regular_rejects_excessive_sleeves(self):
  self.assertTrue(assess_regular_tee(self.lab,self.lab,self.pose)["passed"])
  oversized=self.lab.copy();oversized[190:272,108:292]=3
  ans=assess_regular_tee(self.lab,oversized,self.pose)
  self.assertFalse(ans["passed"],ans)
 def test_pose_fit_supersedes_only_legacy_sleeve_heuristic(self):
  old={"passed":False,"failures":["T-shirt sleeve length implausible","invented fabric color patches"]}
  r=combine_fit_assessment(old,{"passed":True,"failures":[]},"T-Shirt")
  self.assertEqual(r["failures"],["invented fabric color patches"]);self.assertFalse(r["passed"])
  r=combine_fit_assessment({"passed":False,"failures":["T-shirt sleeve length implausible"]},{"passed":True},"T-Shirt")
  self.assertTrue(r["passed"]);self.assertIn("superseded_heuristic",r)
  r=combine_fit_assessment({"passed":True,"failures":[]},{"passed":False,"failures":["bad sleeve"]},"T-Shirt")
  self.assertFalse(r["passed"])
 def test_local_sweatshirt_repair_preserves_upper_sleeves_pants(self):
  ref=np.full((120,100,4),255,np.uint8);ref[:,:,:3]=[55,55,55]
  prior=self.base.copy();prior[self.lab==3]=[55,55,55]
  prior[260:330,145:255]=[140,190,220]
  generated=self.lab.copy();generated[generated==12]=3
  cue,mask,report=prepare_sweatshirt_hem_repair(self.base,prior,self.lab,generated,self.mask,self.protected,ref)
  self.assertGreater(report["lower_defect_fraction"],.16)
  self.assertEqual(mask[150,200],0)
  self.assertEqual(mask[280,120],0)
  self.assertTrue(np.all(mask[self.protected]==0))
  self.assertGreater(mask[290,200],0)
  self.assertTrue(np.array_equal(cue[mask==0],prior[mask==0]))
 def test_detects_wrong_color_or_missing_lower_torso_even_if_parser_calls_it_shirt(self):
  ref=np.full((120,100,4),255,np.uint8);ref[:,:,:3]=[55,55,55]
  img=self.base.copy();img[self.lab==3]=[55,55,55]
  self.assertTrue(assess_regular_hem(self.lab,self.lab,ref,img)["passed"])
  img[275:330,145:255]=[140,190,220]
  self.assertFalse(assess_regular_hem(self.lab,self.lab,ref,img)["passed"])
 def test_reference_hem_seed_preserves_noneditable_and_uses_actual_panel(self):
  ref=np.zeros((200,200,4),np.uint8);ref[10:190,55:145]=[55,55,55,255]
  ref[163:190,55:145,:3]=[37,37,37]
  prior=self.base.copy();prior[self.lab==3]=[55,55,55]
  prior[260:330,145:255]=[140,190,220]
  gen=self.lab.copy();gen[gen==12]=3
  cue,mask,_=prepare_sweatshirt_hem_repair(self.base,prior,self.lab,gen,self.mask,self.protected,ref)
  seeded,info=reference_hem_seed(self.base,cue,self.lab,mask,ref)
  self.assertFalse(info["seed_is_final"])
  self.assertGreater(info["seed_pixels"],500)
  self.assertTrue(np.array_equal(seeded[mask==0],cue[mask==0]))
  self.assertTrue(np.array_equal(seeded[self.protected],cue[self.protected]))
  self.assertLess(float(seeded[320,200].mean()),float(seeded[275,200].mean()))
 def test_reference_hem_seed_rejects_multicolored_pattern(self):
  ref=np.zeros((200,200,4),np.uint8);ref[10:190,55:100]=[50,10,180,255];ref[10:190,100:145]=[10,180,50,255]
  with self.assertRaisesRegex(ValueError,"solid fabric"):
   reference_hem_seed(self.base,self.base,self.lab,self.mask,ref)
 def test_sweatshirt_must_cover_forearm(self):
  self.assertFalse(assess_regular_sweatshirt(self.lab,self.lab,self.pose)["passed"])
  long=self.lab.copy(); long[long==12]=3
  ans=assess_regular_sweatshirt(self.lab,long,self.pose)
  self.assertTrue(ans["passed"],ans)
if __name__=="__main__":unittest.main()
