"""Small shape-orientation classifier trained on public Fashionpedia masks.
Input: 18x18 binary silhouette in a square preserving aspect + category group.
Labels: artificial rotations of roughly upright source masks, not human pose labels.
No photos or user data required. Evaluation is on separately held-out original
mask annotations with synthetic rotations. Orientation is ambiguous for some cuts.
"""
import base64, json, os, random, math
from collections import defaultdict
import ijson
import numpy as np
from PIL import Image, ImageDraw
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import accuracy_score
from pathlib import Path
rng=random.Random(9217)
S=18
ANGLES=list(range(-60,61,15))
# Fashionpedia category IDs, see original annotations.
GROUPS=['top','pants','dress','skirt','shoe','accessory']
def group(c):
 if c in [0,1,2,3,4,5,9,12]:return 'top'
 if c in [6,7,21]:return 'pants'
 if c in [10,11]:return 'dress'
 if c==8:return 'skirt'
 if c==23:return 'shoe'
 return 'accessory' if 13<=c<=26 else None
def masks(path,n):
 with open(path,'rb') as f: imgs={i['id']:i for i in ijson.items(f,'images.item') if i['license'] in (0,6)}
 buckets=defaultdict(list)
 with open(path,'rb') as f:
  for a in ijson.items(f,'annotations.item'):
   g=group(a['category_id']); x,y,w,h=map(float,a['bbox'])
   if not g or a['image_id'] not in imgs or a['iscrowd'] or not isinstance(a['segmentation'],list) or not a['segmentation'] or min(w,h)<32 or float(a['area'])/(w*h)<.28:continue
   if x<3 or y<3 or x+w>imgs[a['image_id']]['width']-3 or y+h>imgs[a['image_id']]['height']-3:continue
   if g in ('pants','dress') and h<w*.95:continue
   if g=='top' and (h>w*1.7 or w>h*2.7):continue
   buckets[g].append(a)
 for g,rows in buckets.items():
  rng.shuffle(rows); used=set();count=0
  for a in rows:
   if a['image_id'] in used:continue
   x,y,w,h=map(float,a['bbox']); scale=48/max(w,h); im=Image.new('L',(64,64));d=ImageDraw.Draw(im);ox=(64-w*scale)/2;oy=(64-h*scale)/2
   for p in a['segmentation']:
    if len(p)>=6:d.polygon([(ox+(float(p[i])-x)*scale,oy+(float(p[i+1])-y)*scale) for i in range(0,len(p),2)],fill=255)
   if not im.getbbox():continue
   yield g,im
   count+=1;used.add(a['image_id'])
   if count>=n:break
def feat(im,g):
 box=im.getbbox();im=im.crop(box);im.thumbnail((S,S),Image.Resampling.BOX);a=Image.new('L',(S,S));a.paste(im,((S-im.width)//2,(S-im.height)//2));v=np.asarray(a,dtype=np.float32).reshape(-1)/255.
 one=np.zeros(len(GROUPS),np.float32);one[GROUPS.index(g)]=1
 return np.r_[v,one]
def dataset(path,n,train):
 X=[];Y=[];counts=defaultdict(int)
 for g,im in masks(path,n):
  counts[g]+=1
  for angle in ANGLES:
   if train and rng.random()<.5:src=im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
   else:src=im
   # PIL positive rotation = counterclockwise, output clockwise angle.
   out=src.rotate(-angle,resample=Image.Resampling.BILINEAR,expand=True)
   X.append(feat(out,g));Y.append(angle)
 print(path,dict(counts),len(Y),flush=True);return np.asarray(X),np.asarray(Y),dict(counts)
if __name__=='__main__':
 x,y,c=dataset('train.json',520,True);vx,vy,vc=dataset('val.json',150,False)
 m=MLPClassifier(hidden_layer_sizes=(48,),activation='relu',max_iter=55,early_stopping=True,random_state=9217,batch_size=128).fit(x,y)
 p=m.predict(vx);print('exact',accuracy_score(vy,p),'mean abs',np.mean(abs(vy-p)),'within15',np.mean(abs(vy-p)<=15),flush=True)
 a=np.array(m.coefs_[0],dtype='<f4');b=np.array(m.coefs_[1],dtype='<f4')
 out={'version':1,'size':S,'groups':GROUPS,'angles':m.classes_.tolist(),'hidden':48,'weights':base64.b64encode(a.tobytes()).decode(),'bias':m.intercepts_[0].tolist(),'output':base64.b64encode(b.tobytes()).decode(),'outputBias':m.intercepts_[1].tolist(),'training':{'counts':c,'validationCounts':vc,'meanError':round(float(np.mean(abs(vy-p))),2),'within15':round(float(np.mean(abs(vy-p)<=15)),4)}}
 Path('alignment-model.json').write_text(json.dumps(out,separators=(',',':'))+'\n')
