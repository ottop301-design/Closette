"""Research: restore high-resolution photographed cloth detail in a neural fit.
No network, no face processing; all inputs are synthetic fixtures."""
import sys
import cv2
import numpy as np
from pathlib import Path
from PIL import Image
def restore_detail(neural, guide, alpha, edit):
    out=np.asarray(neural.convert('RGB')).astype(np.float32)
    g=np.asarray(guide.convert('RGB')).astype(np.float32)
    a=np.asarray(alpha.convert('L')).astype(np.float32)/255
    m=np.asarray(edit.convert('L')).astype(np.float32)/255
    if g.shape!=out.shape or g.shape[:2]!=a.shape or a.shape!=m.shape:raise ValueError('Unregistered images')
    # Only use texture inside the intended garment. Do not copy pixels from
    # the face, the original top/pants, the background or an uncertain hem.
    support=cv2.erode((a>.97).astype(np.uint8),np.ones((7,7),np.uint8)).astype(np.float32)*m
    support=cv2.GaussianBlur(support,(5,5),1.2)*m
    # Detail guide: fine knit, stitching and logotype. Use the neural image
    # for the broad drape; limit large residuals from a displaced wrinkle.
    fine=g-cv2.GaussianBlur(g,(0,0),1.7)
    medium=cv2.GaussianBlur(g,(0,0),1.7)-cv2.GaussianBlur(g,(0,0),6.5)
    delta=1.0*np.clip(fine,-24,24)+.65*np.clip(medium,-28,28)
    # Attenuate guide detail where the candidate changed colour very strongly
    # (likely moved boundaries, disocclusion, or new generated shape).
    c1=cv2.GaussianBlur(g,(0,0),4)
    c2=cv2.GaussianBlur(out,(0,0),4)
    certainty=np.clip(1-np.mean(np.abs(c1-c2),axis=2)/65,.10,1)
    result=out+support[:,:,None]*certainty[:,:,None]*delta
    return Image.fromarray(np.uint8(np.clip(result,0,255)))
if __name__=='__main__':
    root=Path(sys.argv[1]);cat=sys.argv[2];suffix=sys.argv[3] if len(sys.argv)>3 else ''
    load=lambda name:Image.open(root/name)
    im=restore_detail(load(cat+suffix+'-refined.png'),load(cat+'.png'),load(cat+'-alpha.png').getchannel('A'),load(cat+suffix+'-edit.png' if (root/(cat+suffix+'-edit.png')).exists() else cat+'-edit.png'))
    im.save(root/(cat+suffix+'-detail.png'))
