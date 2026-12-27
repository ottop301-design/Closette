import unittest,numpy as np
from edge_cleanup import restore_background
class EdgeCleanup(unittest.TestCase):
 def setUp(self):
  self.src=np.full((256,192,3),220,np.uint8);self.gen=self.src.copy()
  self.base=np.zeros((256,192),np.uint8);self.pred=self.base.copy()
  self.base[90:180,82:110]=6;self.pred[90:200,76:116]=6
  self.base[70:100,65:77]=13;self.pred[70:100,65:77]=13
  self.gen[95:140,60:130]=[110,145,120]
  self.allow=np.ones_like(self.base,bool)
 def test_recovers_only_shared_background(self):
  out,info=restore_background(self.src,self.gen,self.base,self.pred,self.allow)
  self.assertTrue(np.array_equal(out[self.pred!=0],self.gen[self.pred!=0]))
  self.assertTrue(np.array_equal(out[self.base!=0],self.gen[self.base!=0]))
  self.assertTrue(np.all(out[125,64]==220))
  self.assertTrue(info["all_non_background_pixels_identical"])
 def test_contact_rim_remains(self):
  out,info=restore_background(self.src,self.gen,self.base,self.pred,self.allow)
  self.assertTrue(np.array_equal(out[110,75],self.gen[110,75]))
 def test_protected_area_unchanged(self):
  self.allow[:]=False
  out,info=restore_background(self.src,self.gen,self.base,self.pred,self.allow)
  self.assertTrue(np.array_equal(out,self.gen))
if __name__=="__main__":unittest.main()

class FittedBackground(unittest.TestCase):
 def test_original_background_overrides_hallucinated_skin_only_outside_garment(self):
  from edge_cleanup import restore_regular_fit_background
  original=np.full((120,100,3),220,np.uint8)
  old=np.zeros((120,100),np.uint8);old[20:100,35:65]=3
  new=old.copy();new[20:100,30:70]=3;new[25:100,15:25]=12
  generated=original.copy();generated[new==3]=[20,30,40];generated[new==12]=[180,110,80]
  out,r=restore_regular_fit_background(original,generated,old,new,np.ones_like(old,bool))
  self.assertTrue(r["garment_pixels_identical"])
  self.assertTrue(r["source_person_pixels_identical"])
  self.assertTrue(np.all(out[40:80,16:24]==220))
