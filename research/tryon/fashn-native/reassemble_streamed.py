"""Reassemble a native-resolution, focused FASHN sample at source resolution.

Requires the same source, parser labels and focus coordinates used to prepare
the synthetic fixture. Refuses mismatched input or any protected pixel change.
"""
import argparse,json,sys,types
from pathlib import Path
import numpy as np
from PIL import Image
from input_contract import protect_pixels
def deny(event,args):
    if event.startswith("socket."):raise PermissionError("offline composite validation")
sys.addaudithook(deny)
def main():
    a=argparse.ArgumentParser()
    for flag in ('upstream','source','labels','prepared','result','out'):a.add_argument('--'+flag,type=Path,required=True)
    o=a.parse_args()
    pkg=types.ModuleType('fashn_vton');pkg.__path__=[str(o.upstream.resolve()/'src/fashn_vton')];sys.modules['fashn_vton']=pkg
    from fashn_vton.preprocessing import ResizePad
    original=np.array(Image.open(o.source).convert('RGB'))
    labels=np.load(o.labels,allow_pickle=False)
    if original.shape[:2]!=labels.shape:raise ValueError("unregistered labels")
    report=json.loads((o.prepared/'metrics.json').read_text())
    x0,y0,x1,y1=report['upper_focus_box']
    w,h=x1-x0,y1-y0
    if not (0<=x0<x1<=original.shape[1] and 0<=y0<y1<=original.shape[0]):raise ValueError("invalid focus region")
    crop=original[y0:y1,x0:x1]
    protected=np.isin(labels,[1,2,6,9,11,13,14,15,17])
    local=protected[y0:y1,x0:x1]
    align=ResizePad((576,864),backend='opencv')
    if not np.array_equal(align(crop,mem_padding=True),np.array(Image.open(o.prepared/'input.png'))):raise ValueError("prepared source mismatch")
    mask=np.array(align.unpad(Image.open(o.prepared/'edit-mask.png')).resize((w,h),Image.Resampling.LANCZOS))
    mask[local]=0
    gen=align.unpad(Image.open(o.result).convert('RGB')).resize((w,h),Image.Resampling.LANCZOS)
    candidate=original.copy()
    candidate[y0:y1,x0:x1]=protect_pixels(crop,np.asarray(gen),mask,local)
    if not np.array_equal(candidate[protected],original[protected]):raise ValueError("protected pixel changed")
    if o.out.exists():raise ValueError("output exists")
    Image.fromarray(candidate).save(o.out)
if __name__=='__main__':main()
