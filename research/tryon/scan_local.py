"""Run an offline extraction prototype on one user-authorized local photo.
Requires manual model setup. Saves transparent proposals to a local directory.
Do not place results or private source photos in a Git repository.
"""
import argparse,json,time
from pathlib import Path
from PIL import Image
import numpy as np
from local_models import LocalHumanParser,LocalClothingInstances,prepare_image
from instance_proposals import candidates,crop_rgba

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--models',type=Path,required=True)
    p.add_argument('--image',type=Path,required=True)
    p.add_argument('--output',type=Path,required=True)
    p.add_argument('--parser',choices=('fashn','segformer'),default='fashn')
    args=p.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    start=time.monotonic()
    im=prepare_image(args.image)
    parser=LocalHumanParser(args.models,args.parser)
    inst=LocalClothingInstances(args.models)
    ready=time.monotonic()
    labels=parser.predict(im)
    parsed=time.monotonic()
    masks=inst.predict(im)
    inferred=time.monotonic()
    parts=candidates(labels,masks)
    result=[]
    for i,part in enumerate(parts):
        rgba,bounds=crop_rgba(np.asarray(im),part)
        name=f'{i+1:02d}-{part.category}.png'
        Image.fromarray(rgba).save(args.output/name)
        result.append({'file':name,'category':part.category,'confidence':part.confidence,
                       'needs_review':part.needs_review,'visible_material_only':True,'bounds':bounds})
    manifest={'image_size':im.size,'parts':result,
              'timing_seconds':{'model_setup':round(ready-start,3),'semantic':round(parsed-ready,3),
                                'instances':round(inferred-parsed,3),'total':round(time.monotonic()-start,3)}}
    (args.output/'proposals.json').write_text(json.dumps(manifest,indent=2))
    print(json.dumps(manifest,indent=2))
if __name__=='__main__':main()
