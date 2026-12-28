"""Offline PyTorch semantic review on artificial adult fixtures only. Not quantized Android parser parity."""
import os,sys
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1')
def audit(event,args):
    if event in ('socket.connect','socket.getaddrinfo','socket.gethostbyname','socket.sendto','socket.sendmsg'): raise RuntimeError('Network disabled')
sys.addaudithook(audit)
import torch,numpy as np
from pathlib import Path
from PIL import Image
from fashn_human_parser import FashnHumanParser
torch.set_num_threads(4)
p=FashnHumanParser(model_id=str(Path(os.environ['FASHN_LOCAL_LAB']).resolve()/'parser'),device='cpu')
for f in sys.argv[1:]:
    fp=Path(f);labels=p.predict(np.array(Image.open(fp).convert('RGB')))
    labels.astype('>i4').tofile(fp.with_suffix('.labels.bin'))
    print(fp.name, np.unique(labels,return_counts=True),flush=True)
