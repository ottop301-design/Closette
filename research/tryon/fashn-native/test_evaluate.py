import unittest,numpy as np
from evaluate import evaluate_arrays
class Evaluation(unittest.TestCase):
 def setUp(self):
  self.base=np.zeros((300,200),np.uint8)
  self.base[15:30,90:110]=1;self.base[145:190,60:140]=6;self.base[190:270,70:130]=14;self.base[270:285,65:135]=15
  self.long=self.base.copy();self.long[145:269,65:135]=6
  self.ref=np.full((100,100,4),255,np.uint8);self.ref[:,:,:3]=128
  self.img=np.full((300,200,3),128,np.uint8)
 def test_accepts_matching_length_color_never_certifies_realism(self):
  r=evaluate_arrays(self.base,self.long,self.ref,self.img,"Jogginghose")
  self.assertTrue(r["passed"]);self.assertTrue(r["manual_visual_review_required"])
 def test_rejects_short_generation(self):
  r=evaluate_arrays(self.base,self.base,self.ref,self.img,"Jogginghose")
  self.assertFalse(r["passed"]);self.assertIn("long trousers became short",r["failures"])
 def test_rejects_long_legs_with_missing_waist(self):
  self.long[145:180,65:135]=5
  r=evaluate_arrays(self.base,self.long,self.ref,self.img,"Jogginghose")
  self.assertFalse(r["passed"]);self.assertIn("generated waistband misplaced",r["failures"])
 def test_rejects_fake_colored_band_on_neutral_garment(self):
  self.img[175:200,65:135]=[110,150,95]
  r=evaluate_arrays(self.base,self.long,self.ref,self.img,"Jogginghose")
  self.assertFalse(r["passed"]);self.assertIn("invented fabric color patches",r["failures"])
 def test_rejects_wrong_color(self):
  self.img[:]=[255,0,0]
  r=evaluate_arrays(self.base,self.long,self.ref,self.img,"Jogginghose")
  self.assertFalse(r["passed"]);self.assertFalse(r["color_gate_pass"])

class ShirtEvaluation(unittest.TestCase):
 def setUp(self):
  self.base=np.zeros((300,200),np.uint8)
  self.base[15:30,90:110]=1;self.base[270:285,65:135]=15
  self.base[55:130,60:140]=3;self.base[55:85,40:160]=3
  self.ref=np.full((100,100,4),255,np.uint8);self.ref[:,:,:3]=128
  self.img=np.full((300,200,3),128,np.uint8)
 def test_unchanged_tee_geometry(self):
  report=evaluate_arrays(self.base,self.base,self.ref,self.img,"T-Shirt")
  self.assertTrue(report["passed"],report)
 def test_detects_unintended_interior_exposure(self):
  new=self.base.copy();new[99:122,84:116]=16
  r=evaluate_arrays(self.base,new,self.ref,self.img,"T-Shirt")
  self.assertFalse(r["passed"]);self.assertIn("new unintended torso exposure inside shirt",r["failures"])
 def test_detects_long_sleeves(self):
  new=self.base.copy();new[85:130,40:60]=3;new[85:130,140:160]=3
  r=evaluate_arrays(self.base,new,self.ref,self.img,"T-Shirt")
  self.assertFalse(r["passed"]);self.assertIn("T-shirt sleeve length implausible",r["failures"])

if __name__=="__main__":unittest.main()
