import unittest,numpy as np
from skin_preserve import preserve_shared_arm_skin
class Skin(unittest.TestCase):
 def test_original_exposed_skin_not_new_sleeve(self):
  base=np.full((200,160,3),200,np.uint8);out=base.copy()
  old=np.zeros((200,160),np.uint8);new=old.copy()
  old[40:120,25:45]=12;new[70:120,25:45]=12;new[40:70,25:45]=3
  base[old==12]=[180,125,95];out[new==12]=[150,105,90];out[new==3]=[30,30,40]
  final,r=preserve_shared_arm_skin(base,out,old,new,np.ones_like(old,bool))
  self.assertTrue(np.all(final[new==3]==out[new==3]))
  self.assertTrue(np.all(final[100,35]==base[100,35]))
  self.assertTrue(r["garment_pixels_identical"])
if __name__=="__main__":unittest.main()
