import unittest
import numpy as np
from repair import prepare_waist_repair
class TestRepair(unittest.TestCase):
 def setUp(self):
  h,w=512,300
  self.original=np.full((h,w,3),220,np.uint8);self.prior=self.original.copy()
  self.base=np.zeros((h,w),np.uint8);self.generated=self.base.copy()
  self.base[220:315,95:205]=6;self.base[315:450,105:195]=14
  self.base[450:480,100:200]=15;self.base[110:220,90:210]=3
  self.base[210:270,75:95]=13;self.base[210:270,205:225]=13
  self.generated[:]=self.base;self.generated[220:275,95:205]=0;self.generated[275:449,95:205]=6
  self.original[self.base==6]=[24,35,60];self.prior[self.generated==6]=[70,70,72]
  self.prior[220:275,95:205]=127
  self.allowed=np.zeros_like(self.base);self.allowed[210:449,70:230]=255
  self.protected=np.isin(self.base,[3,13,15])
 def test_repairs_only_waist_and_preserves_cuffs(self):
  c,m,report=prepare_waist_repair(self.original,self.prior,self.base,self.generated,self.allowed,self.protected)
  self.assertGreater(m[240,150],250)
  self.assertTrue(np.all(m[340:]==0))
  self.assertTrue(np.all(m[self.protected]==0))
  self.assertTrue(np.array_equal(c[m==0],self.prior[m==0]))
  self.assertGreater(report["waist_shift"],.05)
 def test_neutral_cue_does_not_keep_blue_original_shorts(self):
  c,m,_=prepare_waist_repair(self.original,self.prior,self.base,self.generated,self.allowed,self.protected)
  self.assertLess(int(c[240,150].max())-int(c[240,150].min()),8)
 def test_refuses_unlocalized_defect(self):
  with self.assertRaises(ValueError):prepare_waist_repair(self.original,self.prior,self.base,self.base,self.allowed,self.protected)
 def test_refuses_unregistered_candidate(self):
  with self.assertRaises(ValueError):prepare_waist_repair(self.original,self.prior[:-1],self.base,self.generated,self.allowed,self.protected)
if __name__=="__main__":unittest.main()
