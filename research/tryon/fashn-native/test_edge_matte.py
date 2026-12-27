import unittest,numpy as np
from edge_matte import refine_edge_matte
class Matte(unittest.TestCase):
 def setUp(self):
  self.base=np.full((150,150,3),[210,200,190],np.uint8)
  self.img=self.base.copy()
  self.labels=np.zeros((150,150),np.uint8);self.labels[20:125,45:105]=6
  self.old=np.zeros_like(self.labels);self.old[20:110,48:102]=6
  self.img[self.labels==6]=[65,65,68]
  self.img[30:110,44]=[235,240,240]
  self.allow=np.ones_like(self.old,bool)
 def test_removes_bright_fringe_without_touching_interior(self):
  out,info=refine_edge_matte(self.img,self.base,self.labels,self.old,self.allow)
  self.assertLess(np.linalg.norm(out[60,44].astype(float)-self.base[60,44]),np.linalg.norm(self.img[60,44].astype(float)-self.base[60,44]))
  self.assertTrue(np.all(out[60,60]==self.img[60,60]))
  self.assertTrue(info["unchanged_outside_edge"])
 def test_protects_hands(self):
  self.old[55:70,44]=13
  out,info=refine_edge_matte(self.img,self.base,self.labels,self.old,self.allow)
  self.assertTrue(np.array_equal(out[self.old==13],self.img[self.old==13]))
  self.assertTrue(info["protected_pixels_identical"])
if __name__=="__main__":unittest.main()
