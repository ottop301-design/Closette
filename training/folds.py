"""Generate a small local shadow attenuation tree. No photos or downloads."""
import numpy as np
from sklearn.tree import DecisionTreeRegressor
from pathlib import Path
rng=np.random.default_rng(42)
n=30000
x=np.arange(-16,17)
def r(a,b): return rng.uniform(a,b,(n,1))
base=r(25,210)+r(-.6,.6)*x
motif=r(-130,130)*(abs(x-r(-6,6))<r(1,13))*(r(0,1)<.45)
clean=np.clip(base+motif,0,255)
shadow=r(-48,48)*np.exp(-.5*((x-r(-6,6))/r(1.6,7))**2)
raw=np.clip(clean+shadow+rng.normal(0,1.8,clean.shape),0,255)
c=raw[:,16]
d=raw.mean(1)-c
fine=raw[:,14:19].mean(1)-c
X=np.stack([abs(d),abs(fine),abs(raw[:,15]-raw[:,17]),abs(raw[:,10]-raw[:,22])],1)
target=np.clip((clean[:,16]-c)*d/(d*d+4),0,1)
model=DecisionTreeRegressor(max_depth=5,min_samples_leaf=85,random_state=0).fit(X[:25000],target[:25000],sample_weight=abs(d[:25000]))
def emit(i):
 t=model.tree_
 if t.children_left[i]<0:return str(round(float(t.value[i,0,0]),4))
 return f"({('a','b','c','d')[t.feature[i]]}<={t.threshold[i]:.3f}?{emit(t.children_left[i])}:{emit(t.children_right[i])})"
p=Path(__file__).resolve().parents[1]/"web/photo-tryon.js"
s=p.read_text()
line='const foldGain=(a,b,c,d)=>'+emit(0)+';'
s='\n'.join(line if l.startswith('const foldGain=') else l for l in s.split('\n'))
p.write_text(s)
for out in [c,c+d*model.predict(X)]:
 print("synthetic validation MAE",abs(out-clean[:,16])[25000:].mean())
