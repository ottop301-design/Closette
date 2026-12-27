import unittest,numpy as np
from shirt_refinement import recover_shirt_texture,fix_disocclusion_fringe,replace_aligned_print,reconnect_hem_contact

class ShirtRefinement(unittest.TestCase):
 def setUp(self):
  self.ref=np.zeros((220,180,4),np.uint8)
  y,x=np.indices((220,180))
  self.ref[10:210,35:145,:3]=np.repeat((31+3*np.sin(x[10:210,35:145]*1.3)+2*np.sin(y[10:210,35:145]*.9)).astype(np.uint8)[...,None],3,axis=2)
  self.ref[10:210,35:145,3]=255
  self.lab=np.zeros((240,200),np.uint8);self.lab[20:220,40:160]=3
  self.img=np.full((240,200,3),220,np.uint8);self.img[self.lab==3]=[30,30,30]
  self.allow=self.lab==3;self.original=np.full_like(self.img,220);self.old=np.zeros_like(self.lab)
 def test_texture_keeps_all_outside_pixels(self):
  out,info=recover_shirt_texture(self.ref,self.img,self.lab,self.allow,True)
  self.assertTrue(info["outside_interior_identical"])
  self.assertGreater(info["registered_fraction"],.18)
  self.assertTrue(np.all(out[~self.allow]==self.img[~self.allow]))
  self.assertLessEqual(np.abs(out.astype(int)-self.img.astype(int)).max(),18)
 def test_fringe_repairs_background_streak_not_boundary(self):
  self.img[70:155,43:45]=145; self.img[70:155,40]=120
  self.old[105:115,43:45]=12
  out,info=fix_disocclusion_fringe(self.ref,self.img,self.original,self.lab,self.old,self.allow,True)
  self.assertGreater(info["changed_pixels"],0)
  self.assertLess(out[90,44].mean(),100)
  self.assertTrue(np.array_equal(out[:,40],self.img[:,40]))
  self.assertTrue(np.array_equal(out[105:115,43:45],self.img[105:115,43:45]))
 def test_print_alignment_erases_old_ghost_without_other_changes(self):
  self.ref[67:78,79:84,:3]=220;self.ref[67:78,88:93,:3]=220
  self.img[78:89,89:94]=230;self.img[78:89,97:102]=230
  out,info=replace_aligned_print(self.ref,self.img,self.lab,self.allow,True)
  self.assertGreater(info["cleared_learned_ink_pixels"],0)
  self.assertTrue(info["outside_print_identical"])
  self.assertTrue(np.array_equal(out[~self.allow],self.img[~self.allow]))
 def test_hem_repairs_narrow_old_shirt_fringe_never_pants(self):
  self.lab[180:220,40:160]=6;self.old[20:183,40:160]=3;self.old[183:220,40:160]=6
  self.img[180:183,40:160]=155;self.img[183:220,40:160]=80
  self.allow=self.old==3
  out,info=reconnect_hem_contact(self.ref,self.img,self.original,self.lab,self.old,self.allow,True)
  self.assertGreater(info["changed_pixels"],0)
  self.assertTrue(info["original_pants_identical"])
  self.assertTrue(np.all(out[self.old==6]==self.img[self.old==6]))
 def test_refuses_unapproved_or_ambiguous(self):
  with self.assertRaises(ValueError):recover_shirt_texture(self.ref,self.img,self.lab,self.allow)
  with self.assertRaises(ValueError):replace_aligned_print(self.ref,self.img,self.lab,self.allow,True)
if __name__=="__main__":unittest.main()

class BodyLightingTest(unittest.TestCase):
 def test_flat_new_tee_recovers_body_lighting_without_changing_other_pixels(self):
  from shirt_refinement import recover_body_lighting
  y,x=np.indices((240,200))
  lab=np.zeros((240,200),np.uint8);lab[20:220,40:160]=3
  src=np.full((240,200,3),220,np.uint8);dst=src.copy()
  gradient=np.uint8(145+22*np.sin(y/20)+12*np.sin(x/17))
  src[lab==3]=np.repeat(gradient[lab==3,None],3,axis=1)
  dst[lab==3]=[23,29,40]
  ref=np.zeros((220,180,4),np.uint8)
  ry,rx=np.indices((220,180));value=np.uint8(30+9*np.sin(ry/17))
  ref[10:210,35:145,0]=value[10:210,35:145]
  ref[10:210,35:145,1]=value[10:210,35:145]+4
  ref[10:210,35:145,2]=value[10:210,35:145]+14
  ref[10:210,35:145,3]=255
  out,r=recover_body_lighting(ref,dst,src,lab,lab,lab==3,True)
  self.assertGreater(r["changed_pixels"],0)
  self.assertTrue(np.array_equal(dst[lab!=3],out[lab!=3]))
