"""Research-only ONNX adapters. Read local, hash-verified model assets only.
No downloads or photo transmission. Not an Android runtime implementation.
"""
from pathlib import Path
import hashlib
import numpy as np
from PIL import Image,ImageOps
import onnxruntime as ort
from semantic_composite import canonical_map
PARSER_SPECS={
    'segformer':('segformer-q8.onnx','2b18fbdd196a7ee12702c2fceaa6f812fe70d1154573a43bd62667b9157ee48d',
                 (512,512),Image.Resampling.BILINEAR,
                 ['background','hat','hair','glasses','top','skirt','pants','dress','belt','shoe','shoe','face','leg','leg','arm','arm','bag','scarf']),
    'fashn':('fashn-parser-q8.onnx','8383809430d7d909616b09c3dc560bfc61913bf891d8537bcf9035a88b8515f1',
             (384,576),Image.Resampling.LANCZOS,
             ['background','face','hair','top','dress','skirt','pants','belt','bag','hat','scarf','glasses','arm','hand','leg','shoe','torso','jewelry'])
}
INSTANCE_CLASSES=('short_sleeve_top','long_sleeve_top','short_sleeve_outwear','long_sleeve_outwear','vest','sling','shorts','trousers','skirt','short_sleeve_dress','long_sleeve_dress','vest_dress','sling_dress')
INSTANCE_SHA='485bc106721febbd82fe24297e12a9fb49a435a552afff1e6b76308716555f76'
MEAN=np.array([.485,.456,.406],np.float32)
STD=np.array([.229,.224,.225],np.float32)
def load_session(path,sha,threads=4):
    path=Path(path)
    with path.open('rb') as f:actual=hashlib.file_digest(f,'sha256').hexdigest()
    if actual!=sha:raise ValueError(f'Unverified model file: {path.name}')
    opt=ort.SessionOptions();opt.intra_op_num_threads=threads;opt.log_severity_level=3
    return ort.InferenceSession(str(path),opt,providers=['CPUExecutionProvider'])
def prepare_image(path,max_edge=1200):
    """Match both model output maps on the same upright, bounded image."""
    with Image.open(path) as src:
        im=ImageOps.exif_transpose(src).convert('RGB')
    im.thumbnail((max_edge,max_edge),Image.Resampling.LANCZOS)
    return im

def validate_image(image):
    if not isinstance(image,Image.Image) or image.mode!='RGB' or max(image.size)>1200:
        raise ValueError('upright RGB image at most 1200 px on longest edge required')

class LocalHumanParser:
    def __init__(self,dir_,name='fashn',threads=4):
        model,sha,self.size,self.resample,self.labels=PARSER_SPECS[name]
        self.s=load_session(Path(dir_)/model,sha,threads)
    def predict(self,image):
        validate_image(image)
        x=np.asarray(image.resize(self.size,self.resample),np.float32)/255
        x=np.ascontiguousarray(((x-MEAN)/STD).transpose(2,0,1)[None])
        z=self.s.run(None,{self.s.get_inputs()[0].name:x})[0]
        if z.ndim!=4 or z.shape[:2]!=(1,len(self.labels)) or not np.isfinite(z).all():
            raise ValueError('invalid human parsing output')
        # Streaming resize-before-argmax, preserving exact reference semantics
        # while avoiding an 18-channel full-resolution logits tensor.
        w,h=image.size
        best=np.full((h,w),-np.inf,np.float32);index=np.zeros((h,w),np.uint8)
        for i,channel in enumerate(z[0]):
            scores=np.asarray(Image.fromarray(channel).resize((w,h),Image.Resampling.BILINEAR))
            better=scores>best
            best[better]=scores[better];index[better]=i
        return canonical_map(index,self.labels)

class LocalClothingInstances:
    def __init__(self,dir_,threads=4):
        self.s=load_session(Path(dir_)/'instance-yolo.onnx',INSTANCE_SHA,threads)
    def predict(self,image,threshold=.45):
        validate_image(image)
        if not 0<=threshold<=1:raise ValueError('invalid confidence threshold')
        w,h=image.size;scale=min(416/w,416/h)
        nw,nh=max(1,round(w*scale)),max(1,round(h*scale))
        x,y=(416-nw)//2,(416-nh)//2
        canvas=Image.new('RGB',(416,416),(114,114,114))
        canvas.paste(image.resize((nw,nh),Image.Resampling.BILINEAR),(x,y))
        tensor=np.ascontiguousarray(np.asarray(canvas,np.float32).transpose(2,0,1)[None]/255)
        out,proto=self.s.run(None,{self.s.get_inputs()[0].name:tensor})
        if out.shape!=(1,300,38) or proto.shape!=(1,32,104,104) or not np.isfinite(out).all() or not np.isfinite(proto).all():
            raise ValueError('invalid instance segmentation output')
        yy,xx=np.mgrid[:104,:104]
        result=[]
        for row in out[0]:
            l,t,r,b,score,cls=row[:6]
            if score<threshold or score>1 or cls!=int(cls) or not 0<=int(cls)<len(INSTANCE_CLASSES) or r<=l or b<=t:continue
            logit=(row[6:] @ proto[0].reshape(32,-1)).reshape(104,104)
            inside=(xx>=l/4)&(xx<r/4)&(yy>=t/4)&(yy<b/4)
            logit=np.where(inside,logit,-20).astype(np.float32)
            expanded=Image.fromarray(logit).resize((416,416),Image.Resampling.BILINEAR)
            expanded=expanded.crop((x,y,x+nw,y+nh)).resize((w,h),Image.Resampling.BILINEAR)
            mask=np.asarray(expanded)>0
            if mask.sum()<32:continue
            result.append({'class':INSTANCE_CLASSES[int(cls)],'score':float(score),'mask':mask})
        return result
