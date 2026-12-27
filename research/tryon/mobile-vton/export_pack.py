"""Experimental native ONNX port of the published Mobile-VTON weights.
No weights or photos are bundled here. Every graph is export+parity tested before
a packaging manifest is produced; a partial export is never called deployable.
Keep all model assets local and respect the original CC BY-NC-SA 4.0 terms.
"""
import os
os.environ["ORT_DISABLE_TELEMETRY"]="1"
from engine import ROOT,load_engine
import argparse,hashlib,time,pathlib,math,json
import numpy as np
import torch
import onnx
import onnxruntime as ort
# Explicitly turn off telemetry before sessions are created. Do not execute
# until an approved network-denied runner is available.
ort.disable_telemetry_events()
from torch import nn
from Mobile_VTON.models.autoencoders.vae import Decoder
class Decode(nn.Module):
 def __init__(self,decoder):
  super().__init__();self.decoder=decoder
 def forward(self,latents):
  # Official post-scheduler first-half reconstruction.
  return self.decoder(latents/1.5305+0.0609).clamp(-1,1)
class Encode(nn.Module):
 def __init__(self,vae):
  super().__init__();self.vae=vae
 def forward(self,image,noise):
  dist=self.vae.encode(image).latent_dist
  return ((dist.mean+dist.std*noise)-0.0609)*1.5305
class Vision(nn.Module):
 def __init__(self,encoder,projection):
  super().__init__();self.encoder=encoder;self.projection=projection
 def forward(self,garment):
  z=self.encoder(torch.cat([torch.zeros_like(garment),garment]),output_hidden_states=True).hidden_states[-2]
  return self.projection(z)
class Denoise(nn.Module):
 def __init__(self,garment,tryon):
  super().__init__();self.garment=garment;self.tryon=tryon
 def forward(self,x,person,cloth,t,person_prompt,garment_prompt,image_embed):
  # x is [1,16,2h,w]; person+cloth concatenation is the learned model's
  # actual image conditioning, not a geometric garment overlay.
  condition=torch.cat([person,cloth],dim=-2)
  sample=torch.cat([x,condition],dim=1).repeat(2,1,1,1)
  _,features=self.garment(sample=cloth,timestep=t,encoder_hidden_states=garment_prompt,return_dict=False)
  features=[torch.cat([torch.zeros_like(f),f],dim=0) for f in [torch.cat([f,f],-2) for f in features]]
  v=self.tryon(sample=sample,timestep=t.repeat(2),encoder_hidden_states=person_prompt,return_dict=False,garment_features=features,added_cond_kwargs={"image_embeds":image_embed})[0]
  a,b=v.chunk(2)
  return a+2.5*(b-a)
def configure_grid(model,h,w,factor):
 oh,ow=128*factor,96;nh,nw=h//8*factor,w//8
 if (nh,nw)!=(oh,ow):
  for j in range(3):
   scale=2**j;k=f"reso{j+1}_image_rotary_emb_"
   for part in ("cos","sin"):
    ref=getattr(model,k+part).float().reshape(oh//scale,ow//scale,-1).permute(2,0,1)[None]
    r=torch.nn.functional.interpolate(ref,size=(nh//scale,nw//scale),mode="bilinear",align_corners=True)[0].permute(1,2,0).reshape(nh//scale*(nw//scale),-1)
    model.register_buffer(k+part,r)
 model.sample_size=h//8
def sha(f):
 h=hashlib.sha256()
 with f.open("rb") as s:
  for b in iter(lambda:s.read(1024*1024),b""):h.update(b)
 return h.hexdigest()
def export_and_check(model,args,names,name,out):
 path=out/(name+".onnx");start=time.monotonic();model.eval().float()
 with torch.inference_mode(): expected=model(*args).detach().numpy()
 if not np.isfinite(expected).all():raise RuntimeError("Reference output invalid")
 torch.onnx.export(model,args,str(path),input_names=names,output_names=["output"],opset_version=17,do_constant_folding=True,dynamo=False)
 onnx.checker.check_model(str(path))
 opt=ort.SessionOptions();opt.intra_op_num_threads=2;opt.inter_op_num_threads=1
 s=ort.InferenceSession(str(path),sess_options=opt,providers=["CPUExecutionProvider"])
 feed={k:v.detach().numpy() for k,v in zip(names,args)}
 result=s.run(["output"],feed)[0]
 if expected.shape!=result.shape or not np.isfinite(result).all():raise RuntimeError("ONNX output invalid")
 mae=float(np.abs(expected-result).mean());peak=float(np.abs(expected-result).max())
 if mae>0.004 or peak>0.08:raise RuntimeError(f"Parity gate failed {name}: MAE {mae}, max {peak}")
 print("PARITY",name,expected.shape,mae,peak,round(time.monotonic()-start,2),flush=True)
 return dict(shape=list(expected.shape),mae=mae,max_error=peak,seconds=time.monotonic()-start)
def main():
 ap=argparse.ArgumentParser()
 ap.add_argument("--weights",type=pathlib.Path,required=True);ap.add_argument("--out",type=pathlib.Path,required=True);ap.add_argument("--height",type=int,default=1024)
 ap.add_argument("--only",choices=["decoder","full"],default="decoder");a=ap.parse_args()
 h=a.height;w=h*3//4
 assert h%64==0 and w%8==0
 torch.set_num_threads(2);torch.set_num_interop_threads(1);torch.manual_seed(42)
 out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
 if (out/"manifest.json").exists():raise RuntimeError("Use a new empty pack directory")
 models=a.weights.resolve();latent=torch.randn(1,16,h//8,w//8)*.5
 dec=Decoder(**json.loads((models/"vae_decoder/decoder.json").read_text()))
 dec.load_state_dict(torch.load(models/"vae_decoder/decoder.pt",map_location="cpu",weights_only=True),strict=True)
 evidence={"decoder":export_and_check(Decode(dec),(latent,),["latents"],"decoder",out)}
 if a.only=="decoder":
  (out/"decoder-parity.json").write_text(json.dumps(evidence,indent=2))
  print("Decoder validated. No complete pack manifest.",flush=True);return
 del dec
 pipe,processor=load_engine(models)
 # Run reference Torch and export all modules. Use original pretrained text
 # encoders once at pack creation; general category prompts need no user text.
 from collections import OrderedDict
 cats=OrderedDict([("tee",("upper body","a short sleeve T-shirt")),("longtop",("upper body","a long sleeve shirt")),("jacket",("upper body","a jacket")),("pants",("lower body","full length trousers")),("shorts",("lower body","short trousers")),("skirt",("lower body","a skirt")),("dress",("whole body","a dress")),("jumpsuit",("whole body","a jumpsuit"))])
 neg="deformed, distorted, poorly drawn, bad anatomy, wrong anatomy, extra limb, missing limb, mutated hands, blurred"
 with torch.inference_mode():
  for k,(region,description) in cats.items():
   pe,ne,pp,np_=pipe.encode_prompt(prompt="Replace the "+region+" with "+description,prompt_2="Replace the "+region+" with "+description,do_classifier_free_guidance=True,negative_prompt=neg,device=torch.device("cpu"))
   ce,*_=pipe.encode_prompt(prompt=description,prompt_2=description,do_classifier_free_guidance=False,device=torch.device("cpu"))
   torch.cat([ne,pe]).float().numpy().astype("<f4").tofile(out/(k+"-person.bin"));ce.float().numpy().astype("<f4").tofile(out/(k+"-garment.bin"))
  person_prompt=torch.cat([ne,pe]).float();garment_prompt=ce.float()
 del pipe.text_encoder,pipe.text_encoder_2
 image=torch.rand(1,3,h,w)*2-1;noise=torch.randn_like(latent)
 evidence["encoder"]=export_and_check(Encode(pipe.vae),(image,noise),["image","noise"],"encoder",out)
 del pipe.vae
 vision=Vision(pipe.image_encoder,pipe.denoiser.encoder_hid_proj)
 ip=torch.randn(1,3,224,224)
 evidence["vision"]=export_and_check(vision,(ip,),["garment"],"vision",out)
 with torch.inference_mode():embedding=vision(ip)
 del vision,pipe.image_encoder
 configure_grid(pipe.denoiser,h,w,2);configure_grid(pipe.denoiser_garment,h,w,1)
 x=torch.cat([latent,latent],-2);t=torch.tensor([750.])
 args=(x,latent,latent,t,person_prompt,garment_prompt,embedding.float())
 evidence["denoise"]=export_and_check(Denoise(pipe.denoiser_garment,pipe.denoiser),args,["x","person","cloth","t","person_prompt","garment_prompt","image_embed"],"denoise",out)
 # Only after all graphs passed numerical parity and ONNX checker.
 files={f.name:{"size":f.stat().st_size,"sha256":sha(f)} for f in sorted(out.iterdir()) if f.is_file() and f.name!="manifest.json"}
 doc={"format":"closette-mobile-vton-1","revision":"mobile-vton-0063147","height":h,"width":w,"steps":28,"guidance":2.5,"shift":3.0,"categories":list(cats),"person_prompt_shape":list(person_prompt.shape),"garment_prompt_shape":list(garment_prompt.shape),"vision_shape":list(embedding.shape),"files":files,"parity":evidence,"status":"desktop-parity-only"}
 (out/"manifest.json").write_text(json.dumps(doc,indent=2))
 print("COMPLETE GRAPH PACK (desktop parity only)",flush=True)
if __name__=="__main__":main()
