import unittest
import numpy as np
from semantic_composite import ID
from instance_proposals import candidates,crop_rgba

class ProposalsTest(unittest.TestCase):
    def setUp(self):
        self.labels=np.zeros((80,80),dtype=np.uint8)
        self.labels[10:30,20:60]=ID['top']
        self.labels[30:60,25:55]=ID['pants']
        self.labels[10:30,60:65]=ID['hand']
        self.labels[60:65,25:55]=ID['shoe']
        self.top=self.labels==ID['top'];self.pants=self.labels==ID['pants']
    def det(self,cat,mask,score=.9):return {'class':cat,'score':score,'mask':mask}
    def test_duplicates_and_semantic_protection(self):
        all_=np.ones_like(self.top)
        items=candidates(self.labels,[self.det('short_sleeve_top',all_),self.det('long_sleeve_top',self.top),self.det('trousers',all_)])
        by={p.category:p for p in items}
        self.assertEqual(set(by),{'top','pants','shoe'})
        self.assertTrue(np.array_equal(by['top'].mask,self.top))
        self.assertTrue(np.array_equal(by['pants'].mask,self.pants))
        self.assertFalse(by['top'].mask[self.labels==ID['hand']].any())
    def test_open_jacket_and_shirt_separate_if_nonoverlapping(self):
        coat=self.top.copy();coat[:,30:50]=False
        shirt=self.top & ~coat
        items=candidates(self.labels,[self.det('long_sleeve_outwear',coat),self.det('short_sleeve_top',shirt)])
        by={p.category:p for p in items}
        self.assertTrue(np.array_equal(by['outerwear'].mask,coat))
        self.assertTrue(np.array_equal(by['top'].mask,shirt))
        self.assertTrue(by['outerwear'].visible_only)
    def test_conflicting_predictions_not_duplicated(self):
        first=self.top.copy();first[:,40:]=False
        second=self.top.copy();second[:,:35]=False
        items=candidates(self.labels,[self.det('long_sleeve_outwear',first),self.det('short_sleeve_top',second)])
        by={p.category:p for p in items}
        self.assertFalse((by['top'].mask & by['outerwear'].mask).any())
        self.assertTrue(by['top'].needs_review)
        self.assertTrue(by['outerwear'].needs_review)
    def test_low_confidence_falls_back_to_generic(self):
        p=candidates(self.labels,[self.det('long_sleeve_outwear',self.top,.1)])
        self.assertNotIn('outerwear',{x.category for x in p})
        self.assertIsNone(next(x for x in p if x.category=='top').confidence)
    def test_single_pants_recovers_both_legs_from_semantic_mask(self):
        half=self.pants.copy();half[:,40:]=False
        p=next(x for x in candidates(self.labels,[self.det('trousers',half)]) if x.category=='pants')
        self.assertTrue(np.array_equal(p.mask,self.pants))
        self.assertTrue(p.needs_review)
    def test_outerwear_never_fills_visible_underlayer(self):
        coat=self.top.copy();coat[:,30:50]=False
        p=next(x for x in candidates(self.labels,[self.det('long_sleeve_outwear',coat)]) if x.category=='outerwear')
        self.assertTrue(np.array_equal(p.mask,coat))
    def test_alpha_only_visible_pixels(self):
        m=self.top.copy();m[15:20,30:40]=False
        self.labels[15:20,30:40]=ID['arm']
        p=next(x for x in candidates(self.labels,[self.det('short_sleeve_top',m)]) if x.category=='top')
        image=np.zeros((80,80,3),np.uint8)+255
        rgba,_=crop_rgba(image,p)
        self.assertTrue(np.all(rgba[rgba[:,:,3]==0,:3]==0))
        self.assertEqual(int((rgba[:,:,3]==255).sum()),int(p.mask.sum()))

if __name__=='__main__':unittest.main()
