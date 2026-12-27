"""Mobile-VTON official inference from locally obtained model weights.
This prototype is a desktop CPU test, not a deployed Android NPU engine.
No private inputs are used. Network disabled before importing model libraries.
"""
import os,sys,pathlib,time,argparse,json
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1")
def audit(event,args):
 if event in ("socket.connect","socket.getaddrinfo","socket.gethostbyname","socket.sendto","socket.sendmsg"):raise RuntimeError("Network disabled")
sys.addaudithook(audit)
import torch
from PIL import Image,ImageOps
from torchvision.transforms.functional import to_tensor
from diffusers import AutoencoderKL,FlowMatchEulerDiscreteScheduler
from transformers import AutoImageProcessor,AutoModel,CLIPTextModelWithProjection,CLIPTokenizer
from Mobile_VTON.models.autoencoders.vae import Decoder
from Mobile_VTON.models.unets.unet_2d_condition_tryon import UNet2DConditionModel as Tryon
from Mobile_VTON.models.unets.unet_2d_condition_garment import UNet2DConditionModel as Garment
from Mobile_VTON.pipelines.tryon_pipeline_full_cat import T2IMobilePipelineV1_3_NotLoadingT5_Decoder as Pipeline
ROOT=pathlib.Path(__file__).resolve().parent
from contract import plan_outfit,verify_model_tree
from quality_gate import assess
def load_engine(path,device="cpu"):
 verify_model_tree(path)
 t=time.monotonic();kw=dict(local_files_only=True,torch_dtype=torch.bfloat16)
 def pt(cls,sub): 
  print("Loading",sub,flush=True)
  return cls.from_pretrained(str(path),subfolder=sub,**kw).to(device).eval().requires_grad_(False)
 scheduler=FlowMatchEulerDiscreteScheduler(num_train_timesteps=1000,shift=3.0)
 tokenizer=CLIPTokenizer.from_pretrained(str(path),subfolder="tokenizer",local_files_only=True)
 tokenizer_2=CLIPTokenizer.from_pretrained(str(path),subfolder="tokenizer_2",local_files_only=True)
 text=pt(CLIPTextModelWithProjection,"text_encoder")
 text2=pt(CLIPTextModelWithProjection,"text_encoder_2")
 vae=pt(AutoencoderKL,"vae")
 decoder=Decoder(**json.loads((path/"vae_decoder/decoder.json").read_text()))
 decoder.load_state_dict(torch.load(path/"vae_decoder/decoder.pt",map_location="cpu",weights_only=True),strict=True)
 decoder=decoder.to(device).float().eval().requires_grad_(False)
 encoder=pt(AutoModel,"image_encoder")
 denoiser=pt(Tryon,"denoiser")
 garment=pt(Garment,"denoiser_garment")
 processor=AutoImageProcessor.from_pretrained(str(path),subfolder="image_encoder",local_files_only=True)
 pipe=Pipeline(vae=vae,vae_decoder=decoder,scheduler=scheduler,tokenizer=tokenizer,tokenizer_2=tokenizer_2,text_encoder=text,text_encoder_2=text2,image_encoder=encoder,denoiser=denoiser,denoiser_garment=garment)
 print("ENGINE_INIT_SEC",round(time.monotonic()-t,2),flush=True)
 return pipe,processor
def flatten(im,garment=False):
 im=ImageOps.exif_transpose(im).convert("RGBA")
 if garment:
  box=im.getchannel("A").getbbox()
  if not box: raise ValueError("Empty garment")
  im=im.crop(box)
 b=Image.new("RGB",im.size,"white");b.paste(im,mask=im.getchannel("A"));return b
def fit(im,size,garment=False):
 # Preserve the original ratio. White backdrop makes a flat or transparent
 # garment look like a catalog photograph. Do not cut the person's head/feet.
 if garment:
  lim=(round(size[0]*.91),round(size[1]*.91))
 else:lim=size
 q=ImageOps.contain(im,lim,Image.Resampling.LANCZOS)
 b=Image.new("RGB",size,"white");left=(size[0]-q.width)//2;top=(size[1]-q.height)//2;b.paste(q,(left,top))
 return b,(left,top,left+q.width,top+q.height)
@torch.inference_mode()
def render(pipe,processor,person,garment,category,description,*,height=1024,width=768,steps=28,device="cpu",seed=42):
 if category not in ("upper body","lower body","whole body"): raise ValueError("Unsupported category")
 # The published native rectangular positional tables are kept immutable.
 # The upstream variable-size helper creates square tables. An experimental
 # smaller resolution rescales the saved native grids exactly once per size.
 for model,factor in ((pipe.denoiser,2),(pipe.denoiser_garment,1)):
  oh,ow=128*factor,96
  nh,nw=height//8*factor,width//8
  if not hasattr(model,"_closette_native_rope"):
   model._closette_native_rope={f"reso{j+1}_image_rotary_emb_{part}":getattr(model,f"reso{j+1}_image_rotary_emb_{part}").detach().clone() for j in range(3) for part in ("cos","sin")}
  if getattr(model,"_closette_grid",None)!=(nh,nw):
   for j in range(3):
    scale=2**j;k=f"reso{j+1}_image_rotary_emb_"
    for part in ("cos","sin"):
     original=model._closette_native_rope[k+part]
     if (nh,nw)==(oh,ow):r=original
     else:
      ref=original.float().reshape(oh//scale,ow//scale,-1).permute(2,0,1)[None]
      r=torch.nn.functional.interpolate(ref,size=(nh//scale,nw//scale),mode="bilinear",align_corners=True)[0].permute(1,2,0).reshape(nh//scale*(nw//scale),-1)
     model.register_buffer(k+part,r.to(model.dtype))
   model._closette_grid=(nh,nw)
  model.sample_size=height//8
 p,box=fit(flatten(person),(width,height));g,_=fit(flatten(garment,True),(width,height),True)
 ip=processor(images=g,return_tensors="pt").pixel_values.to(device)
 cloth=(to_tensor(g)[None]*2-1).to(device)
 image=to_tensor(p)[None].to(device)
 caption=description.strip()
 prompt="Replace the "+category+" with "+caption
 neg="deformed, distorted, disfigured, poorly drawn, bad anatomy, wrong anatomy, extra limb, missing limb, floating limbs, mutated hands and fingers, disconnected limbs, blurry, amputation"
 torch.manual_seed(seed)
 gen=torch.Generator(device=device).manual_seed(seed)
 tick=time.monotonic()
 def progress(_pipe,i,t,kw):
  nonlocal tick
  print("DENOISE_STEP",i+1,round(time.monotonic()-tick,2),flush=True);tick=time.monotonic()
  return kw
 with torch.autocast(device_type=device,dtype=torch.bfloat16):
  pe,ne,pp,np=pipe.encode_prompt(prompt=prompt,prompt_2=prompt,num_images_per_prompt=1,do_classifier_free_guidance=True,negative_prompt=neg,device=device)
  ce,cn,cp,cnp=pipe.encode_prompt(prompt=caption,prompt_2=caption,num_images_per_prompt=1,do_classifier_free_guidance=False,negative_prompt=neg,device=device)
  result=pipe(prompt_embeds=pe,negative_prompt_embeds=ne,pooled_prompt_embeds=pp,negative_pooled_prompt_embeds=np,num_inference_steps=steps,generator=gen,height=height,width=width,guidance_scale=2.5,text_embeds_cloth=ce,negative_text_embeds_cloth=cn,cloth=cloth,image=image,ip_adapter_image=ip,device=torch.device(device),callback_on_step_end=progress)[0][0]
 return result.crop(box)
def main():
 ap=argparse.ArgumentParser(description="Locally run actual Mobile-VTON clothes generation (research, no Android release)")
 ap.add_argument("--weights",type=pathlib.Path,required=True,help="Verified published checkpoint directory")
 ap.add_argument("--person",type=pathlib.Path,required=True)
 ap.add_argument("--parser",type=pathlib.Path,required=True,help="Local verified FASHN parser files")
 ap.add_argument("--keep-rejected",action="store_true",help="Save rejected images only for explicit offline QA")
 ap.add_argument("--item",nargs=3,action="append",metavar=("CATEGORY","PHOTO","DESCRIPTION"),required=True)
 ap.add_argument("--height",type=int,choices=(512,768,1024),default=1024)
 ap.add_argument("--steps",type=int,default=28)
 ap.add_argument("--out",type=pathlib.Path,required=True)
 ap.add_argument("--device",choices=("cpu","cuda"),default="cpu")
 a=ap.parse_args();h=a.height;w=h*3//4
 if not 8<=a.steps<=50:ap.error("steps must be 8–50")
 jobs=plan_outfit(a.item);a.out.mkdir(parents=True,exist_ok=True)
 if any(a.out.iterdir()):ap.error("use an empty output directory")
 torch.set_num_threads(min(8,os.cpu_count() or 2));torch.set_num_interop_threads(1)
 verify_model_tree(a.parser.resolve(),json.loads((ROOT/"parser-weights.json").read_text()))
 from fashn_human_parser import FashnHumanParser
 import numpy as np
 parser=FashnHumanParser(model_id=str(a.parser.resolve()),device=a.device)
 pipe,processor=load_engine(a.weights.resolve(),a.device)
 base=ImageOps.exif_transpose(Image.open(a.person)).convert("RGB")
 full_size=base.size
 for i,j in enumerate(jobs):
  t=time.monotonic()
  old_labels=np.asarray(parser.predict(np.asarray(base)))
  candidate=render(pipe,processor,base,Image.open(j["photo"]),j["region"],j["description"],height=h,width=w,steps=a.steps,device=a.device)
  candidate_labels=np.asarray(parser.predict(np.asarray(candidate)))
  report=assess(old_labels,candidate_labels,j["category"])
  (a.out/f"stage-{i+1}-quality.json").write_text(json.dumps(report,indent=2))
  if not report["passed"]:
   if a.keep_rejected:candidate.save(a.out/f"stage-{i+1}-rejected.png")
   raise RuntimeError("Visual gate failed: "+", ".join(report["failures"]))
  base=candidate
  # Preserve the input geometry across sequential stages to avoid cumulative crops;
  # restoration of exact identity is a separate visual quality gate.
  base=base.resize(full_size,Image.Resampling.LANCZOS)
  print("RESULT",j["category"],round(time.monotonic()-t,2),flush=True)
 base.save(a.out/"outfit.png")
if __name__=="__main__":main()
