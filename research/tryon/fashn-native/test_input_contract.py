import unittest
import numpy as np
from input_contract import pose_to_dw,build_edit_zone,protect_pixels,waist_condition_hint
class TestInput(unittest.TestCase):
 def setUp(self):
  self.im=np.full((256,192,3),220,np.uint8)
  self.lab=np.zeros((256,192),np.uint8)
  self.lab[12:46,80:110]=1;self.lab[46:110,55:137]=3;self.lab[104:145,45:55]=13
  self.lab[110:170,58:134]=6;self.lab[170:225,60:132]=14;self.lab[225:240,60:132]=15
  self.agnostic=self.im.copy();self.agnostic[110:225,41:150]=127
 def test_bottoms_protects_face_shirt_hands_shoes(self):
  c,m,lock=build_edit_zone(self.im,self.lab,self.agnostic,"bottoms")
  for label in (1,3,13,15):
   self.assertTrue(np.all(m[self.lab==label]==0))
   self.assertTrue(np.all(c[self.lab==label]==self.im[self.lab==label]))
  self.assertGreater(m[200,70],250)
  self.assertGreater(m[180,50],200)
 def test_tops_protects_pants(self):
  c,m,lock=build_edit_zone(self.im,self.lab,self.agnostic,"tops")
  self.assertTrue(np.all(m[self.lab==6]==0))
 def test_exact_identity(self):
  c,m,lock=build_edit_zone(self.im,self.lab,self.agnostic,"bottoms")
  result=protect_pixels(self.im,np.zeros_like(self.im),m,lock)
  self.assertTrue(np.array_equal(result[lock],self.im[lock]))
  self.assertTrue(np.array_equal(result[m==0],self.im[m==0]))
 def test_waist_hint_only_changes_conditioning(self):
  c,m,lock=build_edit_zone(self.im,self.lab,self.agnostic,"bottoms")
  hint=waist_condition_hint(c,self.im,self.lab,m)
  self.assertTrue(np.all(hint[112,90]==self.im[112,90]))
  self.assertTrue(np.all(hint[200,90]==127))
  self.assertTrue(np.all(hint[lock]==c[lock]))
  self.assertGreater(m[112,90],250)
 def test_invalid_segmentation(self):
  with self.assertRaises(ValueError):build_edit_zone(self.im,np.zeros_like(self.lab),self.im,"bottoms")
 def test_pose_map_uses_subject_sides(self):
  a=np.zeros((33,3),np.float32);a[:,0]=np.arange(33)/33;a[:,1]=.5;a[:,2]=1
  p,idx=pose_to_dw(a,"bottoms")
  self.assertAlmostEqual(p[8,0],24/33);self.assertAlmostEqual(p[11,0],23/33)
  self.assertAlmostEqual(p[1,0],(11+12)/66)
  self.assertEqual(idx[0,8],8)
 def test_missing_ankle_fails(self):
  a=np.full((33,3),.5,np.float32);a[27,2]=.1
  with self.assertRaises(ValueError):pose_to_dw(a,"bottoms")

class BoundedTopContext(unittest.TestCase):
 def test_far_background_removed_from_edit_preserve_body_allowance(self):
  from input_contract import bound_top_edit_zone
  base=np.zeros((300,200,3),np.uint8);labels=np.zeros((300,200),np.uint8)
  labels[50:140,70:130]=3;labels[65:155,48:70]=12;labels[65:155,130:152]=12
  labels[30:50,85:115]=1
  mask=np.zeros_like(labels);mask[20:190,5:195]=255;protected=labels==1
  _,limited,info=bound_top_edit_zone(base,labels,mask,protected)
  self.assertEqual(limited[70,10],0)
  self.assertEqual(limited[100,100],255)
  self.assertGreater(limited[100,45],0)
  self.assertTrue(np.all(limited[protected]==0))
  self.assertLess(info["editable_after"],info["editable_before"])

if __name__=="__main__":unittest.main()
