"""Conservative model-independent rejection of obvious length and registration errors.
A pass is NOT a photorealism/fit approval. Missing/ambiguous labels fail closed.
FASHN parser labels: face=1,hair=2,top=3,dress=4,skirt=5,pants=6,
arm=12,hand=13,leg=14,shoe=15,torso=16.
"""
import numpy as np
LONG={"Jogginghose","Jeans","Hose"}
SHORT={"Shorts","Kurze Hose"}
def _quantile_y(m,q):
 ys=np.where(m)[0]
 if len(ys)<20:raise ValueError("Insufficient body mask")
 return float(np.quantile(ys,q))
def assess(base,candidate,category):
 base=np.asarray(base);candidate=np.asarray(candidate)
 if base.ndim!=2 or candidate.ndim!=2:raise ValueError("Expected semantic maps")
 result={"passed":False,"failures":[]}
 def region(m,ids,q):
  return _quantile_y(np.isin(m,ids),q)/m.shape[0]
 try:
  h0=region(base,[1,2],.01);h1=region(candidate,[1,2],.01)
  f0=region(base,[15],.95);f1=region(candidate,[15],.95)
  if abs(h0-h1)>.055 or abs(f0-f1)>.055:result["failures"].append("camera pose changed")
  if category in LONG|SHORT:
   top=region(candidate,[6],.03)
   hem=region(candidate,[6],.98)
   feet=region(candidate,[15],.05)
   if feet-top<.12:raise ValueError("Insufficient visible trouser length")
   ratio=(hem-top)/(feet-top)
   result["leg_coverage_ratio"]=round(ratio,4)
   if category in LONG and ratio<.86:result["failures"].append("long trousers became short")
   if category in SHORT and ratio>.89:result["failures"].append("short trousers became long")
  result["passed"]=not result["failures"]
 except ValueError as e:result["failures"].append(str(e))
 return result
