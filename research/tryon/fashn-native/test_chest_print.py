import unittest,numpy as np
from chest_print import recover_chest_print
class PrintTest(unittest.TestCase):
 def setUp(self):
  self.ref=np.zeros((200,160,4),np.uint8);self.ref[10:190,25:135]=[22,24,35,255]
  # Actual supplied bright shape; not a generated logo/text.
  self.ref[55:64,67:72,:3]=220;self.ref[55:64,75:80,:3]=220
  self.im=np.full((220,180,3),210,np.uint8);self.lab=np.zeros((220,180),np.uint8)
  self.lab[15:210,35:145]=3;self.im[self.lab==3]=[30,32,42]
  self.allow=np.ones_like(self.lab,bool)
 def test_print_restoration_has_no_effect_outside_shirt(self):
  out,info=recover_chest_print(self.ref,self.im,self.lab,self.allow,True)
  self.assertGreater(info["target_print_pixels"],5)
  self.assertTrue(info["outside_print_identical"])
  self.assertTrue(np.all(out[self.lab==0]==self.im[self.lab==0]))
  self.assertGreater(out[self.lab==3].max(),100)
 def test_no_invented_print(self):
  self.ref[55:64,67:80,:3]=[22,24,35]
  with self.assertRaises(ValueError):recover_chest_print(self.ref,self.im,self.lab,self.allow,True)
 def test_requires_geometry_pass(self):
  with self.assertRaises(ValueError):recover_chest_print(self.ref,self.im,self.lab,self.allow)
if __name__=="__main__":unittest.main()
