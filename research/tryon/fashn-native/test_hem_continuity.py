import unittest,numpy as np
from hem_continuity import reconcile_repaired_hem_texture
class HemContinuity(unittest.TestCase):
 def test_no_missing_fabric_repair_and_local_only(self):
  old=np.zeros((600,400),np.uint8);old[120:330,145:255]=3;old[330:550,145:255]=6
  new=old.copy();new[130:320,100:130]=3
  g=np.ones((600,400,3),np.uint8)*210;g[new==3]=[55,55,55];g[old==6]=[115,115,115]
  rng=np.random.default_rng(42);n=rng.integers(-15,16,(72,110,1));g[250:322,145:255]=np.clip(g[250:322,145:255].astype(int)+n,0,255)
  ref=np.full((120,100,4),255,np.uint8);ref[:,:,:3]=[55,55,55]
  edit=np.ones_like(old,bool);edit[280:290,173:182]=False
  with self.assertRaises(ValueError):reconcile_repaired_hem_texture(ref,g,old,new,edit)
  out,r=reconcile_repaired_hem_texture(ref,g,old,new,edit,True)
  self.assertGreater(r['changed_pixels'],0);self.assertTrue(r['outside_interior_identical']);self.assertTrue(r['hem_edge_preserved'])
  self.assertTrue(np.array_equal(out[old!=3],g[old!=3]));self.assertTrue(np.array_equal(out[~edit],g[~edit]));self.assertTrue(np.array_equal(out[:220],g[:220]))
