import hashlib,tempfile,unittest
from pathlib import Path
from contract import plan_outfit,verify_model_tree
class ContractTest(unittest.TestCase):
 def setUp(self):
  self.t=tempfile.TemporaryDirectory();self.root=Path(self.t.name)
  for n in ("a.png","b.png"):(self.root/n).write_bytes(b"synthetic test file")
 def tearDown(self):self.t.cleanup()
 def item(self,c,n="a.png"):return (c,self.root/n,"test garment")
 def test_bottom_before_top(self):
  self.assertEqual([x["category"] for x in plan_outfit([self.item("T-Shirt"),self.item("Jogginghose","b.png")])],["Jogginghose","T-Shirt"])
 def test_unsupported(self):
  for items in [[self.item("Socken")],[self.item("Kleid"),self.item("Jeans","b.png")],[self.item("Jacke"),self.item("T-Shirt","b.png")],[]]:
   with self.assertRaises(ValueError):plan_outfit(items)
 def test_back_rejected(self):
  with self.assertRaises(ValueError):plan_outfit([self.item("T-Shirt")],"back")
 def test_actual_checksum(self):
  b=b"private local model";p=self.root/"model";p.write_bytes(b);m={"files":{"model":{"bytes":len(b),"sha256":hashlib.sha256(b).hexdigest()}}}
  self.assertTrue(verify_model_tree(self.root,m));p.write_bytes(b"x"*len(b))
  with self.assertRaises(ValueError):verify_model_tree(self.root,m)
 def test_path_escape(self):
  with self.assertRaises(ValueError):verify_model_tree(self.root,{"files":{"../model":{"bytes":0,"sha256":""}}})
if __name__=="__main__":unittest.main()

class LengthGateTest(unittest.TestCase):
 def test_short_pants_cannot_pass_as_long(self):
  import numpy as np
  from quality_gate import assess
  a=np.zeros((100,40),np.uint8);a[4:14,15:25]=1;a[48:72,13:27]=6;a[72:92,13:27]=14;a[92:98,13:27]=15
  self.assertFalse(assess(a,a,"Jogginghose")["passed"])
  b=a.copy();b[72:92,13:27]=6
  self.assertTrue(assess(a,b,"Jogginghose")["passed"])
  self.assertFalse(assess(a,b,"Shorts")["passed"])
 def test_ambiguous_parser_fails(self):
  import numpy as np
  from quality_gate import assess
  a=np.zeros((100,40),np.uint8)
  self.assertFalse(assess(a,a,"Jogginghose")["passed"])
