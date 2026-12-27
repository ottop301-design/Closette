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

class CuffColorTest(unittest.TestCase):
 def test_artificial_red_skin_only_not_new_sleeve(self):
  from skin_preserve import repair_shared_cuff_color
  old=np.zeros((100,100),np.uint8);old[10:55,30:70]=12
  new=old.copy();new[10:30,30:70]=3
  orig=np.full((100,100,3),200,np.uint8);orig[old==12]=[180,125,95]
  dst=orig.copy();dst[new==3]=[18,28,40];dst[30:34,30:70]=[240,8,90]
  out,r=repair_shared_cuff_color(orig,dst,old,new,np.ones_like(old,bool))
  self.assertGreater(r["changed_cuff_pixels"],0)
  self.assertTrue(r["garment_pixels_identical"])
  self.assertTrue(r["outside_shared_skin_identical"])

class CuffMatteTest(unittest.TestCase):
 def test_matte_repairs_only_contact_and_preserves_protected(self):
  from skin_preserve import repair_cuff_contact_matte
  old=np.zeros((160,160),np.uint8);old[30:130,55:105]=12
  new=old.copy();new[30:70,55:105]=3
  o=np.full((160,160,3),200,np.uint8);o[old==12]=[180,125,95]
  g=o.copy();g[new==3]=[18,28,40];g[68:72,56:104]=[250,8,90]
  ref=np.full((80,80,4),255,np.uint8);ref[:,:,:3]=[18,28,40]
  editable=np.ones_like(old,bool);editable[69:71,80:83]=False
  out,r=repair_cuff_contact_matte(ref,o,g,old,new,editable)
  self.assertGreater(r['changed_cuff_pixels'],0)
  self.assertTrue(r['confident_cloth_identical']);self.assertTrue(r['outside_contact_identical'])
  self.assertTrue(np.array_equal(out[~editable],g[~editable]))
  self.assertTrue(np.array_equal(out[100,70],g[100,70]))
