"""Closette fashion-only classification head, from public Fashionpedia annotations.
Only CC BY and public-domain photos, masked garment crops. No user photos.
Training and validation use separate original images. Train a calibrated
multinomial linear head on frozen EfficientNet-Lite0 features.
"""
import base64, collections, io, json, os, random, struct, zipfile, zlib, pathlib, sys
import numpy as np
from PIL import Image,ImageDraw
from ai_edge_litert.interpreter import Interpreter
import ijson
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score,balanced_accuracy_score,classification_report
rng=random.Random(9217)
ROOT=pathlib.Path('.')
def load_annotations(path):
 with open(path,'rb') as f:images={int(i['id']):i for i in ijson.items(f,'images.item') if i['license'] in (0,6)}
 allowed=collections.defaultdict(list)
 with open(path,'rb') as f:
  for a in ijson.items(f,'annotations.item'):
   k=int(a['image_id']);cat=int(a['category_id'])
   if k not in images or cat>26 or a['iscrowd'] or not a['segmentation'] or not isinstance(a['segmentation'],list):continue
   x,y,w,h=map(float,a['bbox'])
   if min(w,h)<24 or float(a['area'])<500:continue
   label=label_of(cat,set(map(int,a['attribute_ids'])))
   if label:allowed[label].append((images[k],a))
 return allowed
def label_of(c,attrs):
 if c==1:
  if 11 in attrs or 156 in attrs:return 'Top'
  if 16 in attrs:return 'Hoodie'
  return 'T-Shirt'
 if c==6:return 'Jeans' if 36 in attrs else 'Lange Hose'
 return {0:'Bluse & Hemd',2:'Pullover',3:'Strickjacke',4:'Jacke & Mantel',5:'Weste',7:'Kurze Hose',8:'Rock',9:'Jacke & Mantel',10:'Kleid',11:'Jumpsuit',12:'Jacke & Mantel',13:'Brille',14:'Mütze & Hut',15:'Mütze & Hut',16:'Krawatte & Fliege',17:'Handschuhe',18:'Schmuck',19:'Gürtel',20:'Socken',21:'Strumpfhose',22:'Socken',23:'Schuhe',24:'Tasche',25:'Schal'}.get(c)
class PartialZip:
 def __init__(self,path,tail):
  self.path=path;self.f=open(path,'rb');self.entries={}
  data=pathlib.Path(tail).read_bytes();j=data.rfind(b'PK\x05\x06')
  _,_,_,_,n,length,offset,_=struct.unpack_from('<4s4H2LH',data,j)
  p=j-length
  for i in range(n):
   z=struct.unpack_from('<4s6H3I5H2I',data,p);assert z[0]==b'PK\x01\x02'
   namesize,extra,comment=z[10:13];name=data[p+46:p+46+namesize].decode();self.entries[name.split('/')[-1]]=(z[-1],z[8],z[4]);p+=46+namesize+extra+comment
 def available(self,name):
  e=self.entries.get(name);return e and e[0]+e[1]+256<os.path.getsize(self.path)
 def read(self,name):
  offset,size,method=self.entries[name];self.f.seek(offset);h=struct.unpack('<IHHHHHIIIHH',self.f.read(30));self.f.seek(h[-2]+h[-1],1);v=self.f.read(size)
  return zlib.decompress(v,-15) if method==8 else v
class FullZip:
 def __init__(self,path):
  self.z=zipfile.ZipFile(path);self.names={x.split('/')[-1]:x for x in self.z.namelist()}
 def available(self,name):return name in self.names
 def read(self,name):return self.z.read(self.names[name])
def crop(img,a,augment=False):
 x,y,w,h=map(float,a['bbox']);l=max(0,int(x));t=max(0,int(y));r=min(img.width,int(x+w+1));b=min(img.height,int(y+h+1));W,H=r-l,b-t
 if min(W,H)<15:return None
 patch=img.crop((l,t,r,b));mask=Image.new('L',(W,H),0);d=ImageDraw.Draw(mask)
 for poly in a['segmentation']:
  if not isinstance(poly,list) or len(poly)<6:continue
  q=[(float(poly[i])-l,float(poly[i+1])-t) for i in range(0,len(poly)-1,2)];d.polygon(q,fill=255)
 if not mask.getbbox():return None
 patch=patch.convert('RGBA');patch.putalpha(mask)
 if augment:
  # Train robustness to a few degrees of rotation and slight edge error.
  patch=patch.rotate(rng.uniform(-12,12),resample=Image.Resampling.BICUBIC,expand=True)
 F=min(206/patch.width,206/patch.height);w=max(1,round(patch.width*F));h=max(1,round(patch.height*F))
 canvas=Image.new('RGB',(224,224),(233,233,233));patch=patch.resize((w,h),Image.Resampling.BILINEAR);canvas.paste(patch,((224-w)//2,(224-h)//2),patch.getchannel('A'))
 return np.asarray(canvas,dtype=np.uint8)[None]
def extract(allowed,archive,max_per,train=True):
 i=Interpreter(model_path='embedder.tflite',num_threads=2);i.allocate_tensors();inp=i.get_input_details()[0]['index'];out=i.get_output_details()[0]['index']
 X=[];Y=[];sources={};counts=collections.Counter()
 for label,rows in sorted(allowed.items()):
  rows=[r for r in rows if archive.available(r[0]['file_name'])];rng.shuffle(rows)
  if train and len(rows)<45:continue
  if not train and label not in LABELS:continue
  # Cap multiple captures of the same original source.
  used=set()
  for im,a in rows:
   if im['id'] in used:continue
   try:
    image=Image.open(io.BytesIO(archive.read(im['file_name']))).convert('RGB');inpimg=crop(image,a)
    if inpimg is None:continue
    i.set_tensor(inp,inpimg);i.invoke();f=i.get_tensor(out)[0].astype(np.float32)
    X.append(f);Y.append(label);counts[label]+=1;used.add(im['id'])
    sources[im['file_name']]={'id':int(im['id']),'url':im['original_url'],'license':'CC BY 2.0' if im['license']==0 else 'Public Domain Mark 1.0'}
   except (OSError,ValueError,RuntimeError) as err:continue
   if counts[label]>=(min(max_per, max(130, round(len(rows)*.36))) if train else max_per):break
  print('processed',label,counts[label],flush=True)
 return np.array(X),np.array(Y),sources,counts
def norm(x):return x/np.maximum(np.linalg.norm(x,axis=1,keepdims=True),1e-8)
if __name__=='__main__':
 train=load_annotations('train.json');print('eligible training counts', {k:len(v) for k,v in train.items()},flush=True)
 archive=FullZip('train.zip')
 x,y,sources,counts=extract(train,archive,360,True)
 LABELS=sorted(set(y));print('train',x.shape,LABELS,flush=True)
 val=load_annotations('val.json');vx,vy,vs,vc=extract(val,FullZip('val.zip'),90,False)
 x=norm(x);vx=norm(vx);model=LogisticRegression(C=18,class_weight=None,max_iter=250,random_state=9217).fit(x,y)
 raw=model.predict_proba(vx);pred=model.classes_[raw.argmax(1)];acc=accuracy_score(vy,pred);bal=balanced_accuracy_score(vy,pred);top3=np.mean([v in model.classes_[np.argsort(r)[-3:]] for v,r in zip(vy,raw)])
 print('metrics',len(y),len(vy),acc,bal,top3,flush=True);print(classification_report(vy,pred,zero_division=0),flush=True)
 # Float32 weights, compressed as base64 within the web update JSON.
 a=np.asarray(model.coef_,dtype='<f4');b=np.asarray(model.intercept_,dtype='<f4')
 result={'version':1,'classes':model.classes_.tolist(),'dim':a.shape[1],'weights':base64.b64encode(a.tobytes()).decode(),'bias':b.tolist(),'training':{'n':len(y),'photos':len(sources),'validation':len(vy),'top1':round(float(acc),4),'balanced':round(float(bal),4),'top3':round(float(top3),4),'counts':dict(counts),'validationCounts':dict(vc),'source':'Fashionpedia 2020, CC BY 2.0 / public-domain subset'}}
 pathlib.Path('fashion-head.json').write_text(json.dumps(result,separators=(',',':'),ensure_ascii=False)+'\n')
 pathlib.Path('training-attribution.json').write_text(json.dumps({'training':list(sources.values()),'validation':list(vs.values())},ensure_ascii=False,indent=2)+'\n')
 np.savez_compressed('features.npz',x=x,y=y,vx=vx,vy=vy)
