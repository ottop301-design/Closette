import unittest,numpy as np
from tone_match import match_garment_tone
class TestTone(unittest.TestCase):
 def setUp(self):
  self.ref=np.full((100,100,4),255,np.uint8);self.ref[:,:,:3]=128
  self.im=np.full((180,180,3),200,np.uint8)
  self.lab=np.zeros((180,180),np.uint8);self.lab[20:160,30:150]=6
  self.im[20:160,30:150]=[85,87,95]
  self.im[80:100,40:140]=[60,62,70]
 def test_color_closer_and_folds_remain(self):
  out,info=match_garment_tone(self.ref,self.im,self.lab)
  self.assertLess(abs(float(out[40,50].mean())-128),abs(float(self.im[40,50].mean())-128))
  self.assertGreater(float(out[40,50].mean())-float(out[90,50].mean()),15)
  self.assertTrue(info["protected_pixels_identical"])
  self.assertTrue(np.all(out[self.lab==0]==self.im[self.lab==0]))
 def test_excludes_locked_pixels_even_if_parser_labels_match(self):
  allow=np.ones_like(self.lab,dtype=bool);allow[30:60,40:100]=False
  out,info=match_garment_tone(self.ref,self.im,self.lab,editable_mask=allow)
  self.assertTrue(np.all(out[~allow]==self.im[~allow]))
 def test_rejects_extreme_mismatch(self):
  self.im[self.lab==6]=[255,0,0]
  with self.assertRaises(ValueError):match_garment_tone(self.ref,self.im,self.lab)
if __name__=="__main__":unittest.main()
