import unittest
import numpy as np
from semantic_composite import compose, extract_visible, canonical_map, ID

class CompositeTest(unittest.TestCase):
    def setUp(self):
        self.labels=np.zeros((100,80),dtype=np.uint8)
        self.labels[7:24,32:49]=ID['face']
        self.labels[24:49,25:56]=ID['top']
        self.labels[26:44,19:25]=ID['arm']
        self.labels[44:52,19:25]=ID['hand']
        self.labels[49:85,28:53]=ID['pants']
        self.labels[84:92,28:53]=ID['shoe']
        self.a=np.full((100,80,3),130,dtype=np.uint8)
        self.b=np.full_like(self.a,34)
    def test_extract_parts(self):
        a,bounds=extract_visible(self.a,self.labels,'top')
        self.assertEqual(bounds,(25,24,56,49))
        self.assertEqual(a.shape,(25,31,4))
        self.assertTrue(np.all(a[:,:,3]==255))
        self.assertIsNone(extract_visible(self.a,self.labels,'dress'))
    def test_preserve_other_parts(self):
        changed=self.labels.copy()
        changed[24:51,20:60]=ID['top']
        out=compose(self.a,self.b,self.labels,changed,'top')
        protected=np.isin(self.labels,[ID['face'],ID['hand'],ID['pants'],ID['shoe']])
        self.assertTrue(np.array_equal(out.image[protected],self.a[protected]))
        self.assertTrue(np.array_equal(out.image[~out.edit_mask],self.a[~out.edit_mask]))
        self.assertTrue(np.any(out.image[self.labels==ID['top']]!=self.a[self.labels==ID['top']]))
    def test_two_separate_candidate_layers(self):
        top=compose(self.a,self.b,self.labels,self.labels,'top').image
        green=np.full_like(self.a,[34,166,45])
        bottom=compose(top,green,self.labels,self.labels,'pants').image
        self.assertTrue(np.array_equal(top[self.labels==ID['top']],bottom[self.labels==ID['top']]))
        self.assertTrue(np.any(bottom[self.labels==ID['pants']]!=top[self.labels==ID['pants']]))
        self.assertTrue(np.array_equal(bottom[self.labels==ID['face']],self.a[self.labels==ID['face']]))
    def test_reject_misplaced_or_missing_candidate(self):
        m=np.zeros_like(self.labels);m[0:10,0:15]=ID['top']
        with self.assertRaises(ValueError):compose(self.a,self.b,self.labels,m,'top')
        with self.assertRaises(ValueError):compose(self.a,self.b,self.labels,np.zeros_like(m),'top')
    def test_reject_shifted_face_even_if_top_overlaps(self):
        m=self.labels.copy();m[m==ID['face']]=ID['background']
        m[3:17,2:15]=ID['face']
        with self.assertRaises(ValueError):compose(self.a,self.b,self.labels,m,'top')
    def test_new_garment_on_torso(self):
        m=self.labels.copy();m[m==ID['top']]=ID['torso']
        out=compose(self.a,self.b,m,self.labels,'top')
        self.assertGreater(out.edit_mask.sum(),0)
        self.assertTrue(np.array_equal(out.image[m==ID['face']],self.a[m==ID['face']]))
    def test_distant_false_positive_not_touched(self):
        m=self.labels.copy();m[0:12,0:15]=ID['top']
        out=compose(self.a,self.b,self.labels,m,'top')
        self.assertFalse(out.edit_mask[:12,:15].any())
    def test_unknown_labels(self):
        with self.assertRaises(ValueError):canonical_map(np.array([[0]],np.uint8),['unknown'])
    def test_transparent_pixels_not_retained(self):
        m=self.labels.copy(); m[30:35,30:35]=ID['arm']
        a,_=extract_visible(self.a,m,'top')
        self.assertTrue(np.all(a[a[:,:,3]==0,:3]==0))

if __name__=='__main__':unittest.main()
