import unittest,numpy as np
from fabric_detail import map_trouser_interiors,recover_trouser_detail
def trousers(h,w,crotch,waist,ankles):
 mask=np.zeros((h,w),bool)
 for y in range(10,h-10):
  if y<crotch:mask[y,waist[0]:waist[1]]=True
  else:
   mask[y,ankles[0]:ankles[1]]=True;mask[y,ankles[2]:ankles[3]]=True
 return mask
class Fabric(unittest.TestCase):
 def setUp(self):
  self.sm=trousers(180,120,67,(18,102),(20,57,63,100))
  self.dm=trousers(220,160,91,(40,120),(42,71,91,118))
  self.ref=np.zeros((180,120,4),np.uint8)
  y,x=np.indices(self.sm.shape);texture=(100+(x%6)*3+(y%5)*2).astype(np.uint8)
  self.ref[:,:,:3]=texture[:,:,None];self.ref[:,:,3]=self.sm*255
  self.im=np.full((220,160,3),220,np.uint8)
  self.im[self.dm]=[100,100,100]
  self.labels=np.where(self.dm,6,0)
 def test_independent_legs_do_not_map_across_gap(self):
  x,y,c=map_trouser_interiors(self.sm,self.dm)
  self.assertLess(x[150,55],57)
  self.assertGreater(x[150,100],63)
  self.assertEqual(x[150,80],-1)
 def test_recovers_detail_only_inside_generated_surface(self):
  allowed=np.ones(self.dm.shape,bool);allowed[100:120,50:60]=False
  out,info=recover_trouser_detail(self.ref,self.im,self.labels,allowed,geometry_approved=True)
  self.assertTrue(np.array_equal(out[~self.dm],self.im[~self.dm]))
  self.assertTrue(np.array_equal(out[~allowed],self.im[~allowed]))
  self.assertGreater(np.std(out[self.dm,0]),.25)
  self.assertTrue(info["outside_interior_identical"])
 def test_never_recover_failed_geometry(self):
  with self.assertRaises(ValueError):recover_trouser_detail(self.ref,self.im,self.labels,self.dm)
 def test_rejects_nontrouser_mask(self):
  with self.assertRaises(ValueError):map_trouser_interiors(np.ones_like(self.sm),self.dm)
if __name__=="__main__":unittest.main()
