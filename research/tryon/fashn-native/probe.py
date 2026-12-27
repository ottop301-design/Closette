"""Experimental native-resolution FASHN v1.5 masked inference, synthetic fixtures only.

No ONNX Runtime, no external inference, no original outfit overlay as a seed.
Outside the edit zone, retain the original pixels and project their noise
trajectory during sampling. Sparse context is experimental, not upstream.
"""
import argparse, hashlib, json, os, sys, time, types
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1")
def deny(event, args):
    if event in {"socket.connect","socket.getaddrinfo","socket.gethostbyname","socket.sendto","socket.sendmsg"}:
        raise RuntimeError("offline experiment: network prohibited")
sys.addaudithook(deny)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--upstream",type=Path,required=True)
    ap.add_argument("--weights",type=Path,required=True)
    ap.add_argument("--fixtures",type=Path,help="Use synthetic fixture with precomputed segmentation and annotated pose")
    ap.add_argument("--person",type=Path)
    ap.add_argument("--garment",type=Path,help="Local RGBA garment cutout (flat-lay or extracted)")
    ap.add_argument("--labels",type=Path,help="Local FASHN semantic label map matching person photo (.npy)")
    ap.add_argument("--pose",type=Path,help="Local JSON containing 33 normalized MediaPipe x/y/visibility triples")
    ap.add_argument("--category",choices=["tops","bottoms","one-pieces"],default="bottoms")
    ap.add_argument("--out",type=Path,required=True)
    ap.add_argument("--steps",type=int,default=20,choices=range(8,51))
    ap.add_argument("--repair-prior",type=Path,help="Prior learned candidate image for a bounded waist inpainting pass")
    ap.add_argument("--repair-labels",type=Path,help="Actual semantic labels for that prior candidate")
    ap.add_argument("--repair-cue",choices=["neutral","mask"],default="neutral")
    ap.add_argument("--dense-waist-reference",action="store_true",help="Keep every waistband and upper garment token; compact lower/background reference only")
    ap.add_argument("--dense-reference-upper",type=float,default=0,help="Fraction of reference height to retain densely, e.g. 0.55 for shirt chest details")
    ap.add_argument("--maskless-condition",action="store_true",help="Use original photo as conditioning; still regenerate target region from noise")
    ap.add_argument("--bounded-top-context",action="store_true",help="Experimental same-category short sleeve only; limit editable background to actual person silhouette envelope")
    ap.add_argument("--regular-tee-fit",action="store_true",help="Standing same-category regular fit envelope, not physical size estimation")
    ap.add_argument("--sweatshirt-hem-prior",type=Path,help="Local learned sweatshirt candidate with lower torso defect")
    ap.add_argument("--sweatshirt-hem-labels",type=Path,help="Actual parser labels for prior sweatshirt")
    ap.add_argument("--reference-hem-seed-time",type=float,default=0,help="Experimental localized noised reference hem seed, t in [.35,.75]; not full-noise generation")
    ap.add_argument("--regular-long-sleeve-fit",action="store_true",help="Standing regular long-sleeve sweatshirt envelope")
    ap.add_argument("--upper-focus",action="store_true",help="Focus native learned resolution on actual upper body; preserve full frame at output")
    ap.add_argument("--neutral-fit-cue",action="store_true",help="Tone-normalize real existing shirt shape for conditioning only")
    ap.add_argument("--seed",type=int,default=42)
    ap.add_argument("--waist-hint",action="store_true",help="Use original upper-hip anatomy in model conditioning only")
    ap.add_argument("--compact-reference",action="store_true",help="Sparse reference context; never removes person edit-zone tokens")
    ap.add_argument("--cfg-steps",type=int,default=None,help="Experimental early-only CFG; default all but final step")
    ap.add_argument("--prepare-only",action="store_true",help="Validate and save input/mask/pose without model inference")
    ap.add_argument("--full",action="store_true",help="Retain every token (expensive CPU baseline)")
    args=ap.parse_args()
    if args.cfg_steps is not None and not 0<=args.cfg_steps<=args.steps:
        ap.error("cfg-steps must be between zero and total steps")
    if bool(args.repair_prior)!=bool(args.repair_labels):ap.error("provide both repair-prior and repair-labels")
    if not 0<=args.dense_reference_upper<=1:ap.error("dense-reference-upper must be in [0,1]")
    if (args.regular_tee_fit or args.regular_long_sleeve_fit or args.upper_focus or args.neutral_fit_cue) and (args.category!="tops" or args.repair_prior):ap.error("regular fit and upper focus are same-category tee experiments only")
    if bool(args.sweatshirt_hem_prior)!=bool(args.sweatshirt_hem_labels):ap.error("provide both sweatshirt hem prior and labels")
    if args.sweatshirt_hem_prior and not (args.regular_long_sleeve_fit and args.upper_focus):ap.error("hem repair requires focused long-sleeve fit")
    if args.reference_hem_seed_time and (not args.sweatshirt_hem_prior or not .35<=args.reference_hem_seed_time<=.75):ap.error("reference hem seed requires localized sweatshirt repair and t in [.35,.75]")
    if args.regular_tee_fit and args.regular_long_sleeve_fit:ap.error("select either short or long sleeve fit")
    if args.neutral_fit_cue and not (args.regular_tee_fit or args.regular_long_sleeve_fit):ap.error("neutral-fit-cue requires regular fit")
    if args.bounded_top_context and args.category!="tops":ap.error("bounded top context only applies to same-category short-sleeve tops")
    if args.repair_prior and (args.category!="bottoms" or args.waist_hint or args.maskless_condition):ap.error("waist repair is only for bottoms without the older waist hint")
    paths=[args.person,args.garment,args.labels,args.pose]
    if bool(args.fixtures)==all(p is not None for p in paths) or (args.fixtures and any(paths)):
        ap.error("provide either --fixtures or all four --person --garment --labels --pose")
    if args.fixtures and args.category=="one-pieces":ap.error("one-piece fixture is not available")
    if args.out.exists() and any(args.out.iterdir()):ap.error("output directory must be empty")
    args.out.mkdir(parents=True,exist_ok=True)
    if not args.prepare_only:
        record=json.loads(Path(__file__).with_name("weights.json").read_text())["files"]["model.safetensors"]
        if args.weights.stat().st_size!=record["bytes"]:raise ValueError("model size does not match pinned manifest")
        with args.weights.open("rb") as f:digest=hashlib.file_digest(f,"sha256").hexdigest()
        if digest!=record["sha256"]:raise ValueError("model SHA256 mismatch")
    import cv2, numpy as np, torch
    import torch.nn.functional as F
    from PIL import Image
    from input_contract import CATEGORIES,pose_to_dw,build_edit_zone,protect_pixels,waist_condition_hint,bound_top_edit_zone
    from safetensors.torch import load_file
    import importlib.util
    torch.set_num_threads(8);torch.set_num_interop_threads(1)
    torch.manual_seed(args.seed)
    # Bypass unrelated official pipeline loader, which imports ORT for pose estimation.
    # This explicitly uses only the official PyTorch model and pose rasterizer.
    upstream=args.upstream.resolve()/"src"/"fashn_vton"
    pkg=types.ModuleType("fashn_vton");pkg.__path__=[str(upstream)];sys.modules["fashn_vton"]=pkg
    from fashn_vton.tryon_mmdit import TryOnModel, prepare, unpack_images, rearrange
    from fashn_vton.preprocessing import ResizePad,create_clothing_agnostic_image,BODY_COVERAGE_TO_FASHN_LABELS,FASHN_LABELS_TO_IDS
    from fashn_vton.utils import get_rf_schedule
    spec=importlib.util.spec_from_file_location("pose_rasterizer",upstream/"dwpose"/"utils.py")
    draw=importlib.util.module_from_spec(spec);spec.loader.exec_module(draw)
    h,w=864,576;dtype=torch.bfloat16
    if args.fixtures:
        person_path=args.fixtures/"fixture197-front.jpg"
        labels_path=args.fixtures/"fixture197-front-mobile-labels.npy"
        garment_path=args.fixtures/("fixture197-pants.png" if args.category=="bottoms" else "fixture197-tee.png")
        # Existing annotated synthetic fixture, no real person or personal photo.
        points=np.array([[382,90],[380,190],[280,226],[249,398],[239,507],
                         [480,226],[509,398],[525,507],[323,494],[318,693],[306,909],
                         [444,494],[445,693],[448,909],[369,73],[396,73],[343,104],[425,104]],np.float32)
        points/=np.array([766,1024],np.float32)
        subset=np.arange(18)[None]
    else:
        person_path,labels_path,garment_path=args.person,args.labels,args.garment
        points,subset=pose_to_dw(json.loads(args.pose.read_text()),args.category)
    source=Image.open(person_path).convert("RGB")
    lab=np.load(labels_path,allow_pickle=False)
    if lab.shape!=np.asarray(source).shape[:2]:raise ValueError("parser dimensions do not match photo")
    base=np.array(source)
    coverage,category_id=CATEGORIES[args.category]
    # Use actual segmentation + official mask, not the current Closette overlay.
    ca=create_clothing_agnostic_image(base.copy(),lab.copy(),[FASHN_LABELS_TO_IDS[x] for x in BODY_COVERAGE_TO_FASHN_LABELS[coverage]],coverage)
    ca,mask,protected=build_edit_zone(base,lab,ca,args.category)
    context_report=None
    if args.bounded_top_context:
        ca,mask,context_report=bound_top_edit_zone(base,lab,mask,protected)
        print("bounded top context",context_report,flush=True)
    if args.maskless_condition:ca=base.copy()
    fit_report=None;focus_box=None
    if args.regular_tee_fit or args.regular_long_sleeve_fit:
        from fit_context import regular_tee_zone,regular_long_sleeve_zone,neutral_tee_cue
        fit_fn=regular_tee_zone if args.regular_tee_fit else regular_long_sleeve_zone
        mask,fit_report=fit_fn(base,lab,mask,protected,points)
        ca=base.copy()
        if args.neutral_fit_cue:
            ca=neutral_tee_cue(base,lab,np.asarray(Image.open(garment_path).convert("RGBA")))
        print("regular tee fit",fit_report,flush=True)
    if args.waist_hint:
        if args.category!="bottoms":ap.error("waist hint only applies to bottoms")
        ca=waist_condition_hint(ca,base,lab,mask)
    repair_report=None
    original=base
    if args.repair_prior:
        from repair import prepare_waist_repair
        prior=np.asarray(Image.open(args.repair_prior).convert("RGB"))
        prior_labels=np.load(args.repair_labels,allow_pickle=False)
        ca,mask,repair_report=prepare_waist_repair(base,prior,lab,prior_labels,mask,protected,args.repair_cue)
        base=prior
        print("repair region",repair_report,flush=True)
    hem_repair_report=None;seed_report=None
    if args.sweatshirt_hem_prior:
        from fit_context import prepare_sweatshirt_hem_repair
        prior=np.asarray(Image.open(args.sweatshirt_hem_prior).convert("RGB"))
        prior_labels=np.load(args.sweatshirt_hem_labels,allow_pickle=False)
        ca,mask,hem_repair_report=prepare_sweatshirt_hem_repair(base,prior,lab,prior_labels,mask,protected,np.asarray(Image.open(garment_path).convert("RGBA")))
        if args.reference_hem_seed_time:
            from fit_context import reference_hem_seed
            ca,seed_report=reference_hem_seed(base,ca,lab,mask,np.asarray(Image.open(garment_path).convert("RGBA")))
            print("reference hem seed",seed_report,flush=True)
        base=prior
        print("sweatshirt localized hem repair",hem_repair_report,flush=True)
    full_base=base;full_protected=protected
    if args.upper_focus:
        from fit_context import upper_focus_box,remap_pose
        focus_box=upper_focus_box(lab,points)
        points,subset=remap_pose(points,subset,focus_box,lab.shape)
        x0,y0,x1,y1=focus_box
        base=base[y0:y1,x0:x1].copy();ca=ca[y0:y1,x0:x1].copy()
        mask=mask[y0:y1,x0:x1].copy();protected=protected[y0:y1,x0:x1].copy()
        lab=lab[y0:y1,x0:x1].copy();original=original[y0:y1,x0:x1].copy()
        source=Image.fromarray(base)
        print("upper focus",focus_box,flush=True)
    pose=draw.draw_bodypose_gray(np.zeros(lab.shape,np.uint8),points,subset)
    align=ResizePad((w,h),backend="opencv")
    b=align(base,mem_padding=True);c=align(ca);p=align(pose,interpolation=cv2.INTER_NEAREST_EXACT)
    m=align(mask,interpolation=cv2.INTER_LINEAR)
    g=Image.open(garment_path).convert("RGBA")
    # Keep full garment, neutral photographic product background, no distortion.
    gm=g.getchannel("A");
    if np.count_nonzero(np.array(gm)>127)<100:raise ValueError("garment cutout empty")
    gback=Image.new("RGB",g.size,"white");gback.paste(g,mask=gm)
    ga=ResizePad((w,h),backend="opencv")
    a=ga(np.array(gback));am=ga(np.array(gm));gp=ga(np.zeros(np.asarray(gm).shape,np.uint8))
    for name,val in [("input",b),("condition",c),("edit-mask",m),("pose",p),("garment",a)]:
        Image.fromarray(val).save(args.out/(name+".png"))
    if args.prepare_only:return
    def tensor(arr):
        z=torch.from_numpy(np.ascontiguousarray(arr))
        if z.ndim==2:z=z[:,:,None]
        return (z.permute(2,0,1).unsqueeze(0).float()/127.5-1).to(dtype)
    B,C,P,G,GP=map(tensor,[b,c,p,a,gp])
    M=torch.from_numpy(m.copy())[None,None].float()/255
    def select(mask,stride):
        grid=F.max_pool2d(mask.float(),12,12)[0,0]>.05
        grid=F.max_pool2d(grid[None,None].float(),3,1,1)[0,0]>0
        sparse=torch.zeros_like(grid);sparse[::stride,::stride]=True
        return (grid|sparse).flatten().nonzero()[:,0]
    ix=select(M,4)
    ig=select(torch.from_numpy(am.copy())[None,None].float()/255,4)
    if args.compact_reference:
        # Keep the outline, cuff and waistband regions plus a regular interior
        # grid. Only reference context is compacted; destination pixels keep
        # their full native resolution. Experimental, not claimed equivalent.
        patch=F.max_pool2d(torch.from_numpy(am.copy())[None,None].float()/255,12,12)[0,0]>.1
        near=F.max_pool2d(patch[None,None].float(),3,1,1)[0,0]>0
        eroded=1-F.max_pool2d((~patch)[None,None].float(),3,1,1)[0,0]>0
        boundary=near&~eroded
        sparse=torch.zeros_like(patch);sparse[::2,::2]=True
        outside=torch.zeros_like(patch);outside[::6,::6]=True
        ig=(boundary|(patch&sparse)|outside).flatten().nonzero()[:,0]
    dense_upper=max(.34 if args.dense_waist_reference else 0,args.dense_reference_upper)
    if dense_upper:
        patch=F.max_pool2d(torch.from_numpy(am.copy())[None,None].float()/255,12,12)[0,0]>.1
        g_rows=torch.where(patch.any(dim=1))[0]
        if len(g_rows)<4:raise ValueError("garment reference has no reliable foreground")
        top=int(g_rows[0]);bottom=int(g_rows[-1])
        dense=patch.clone()
        dense[top+int((bottom-top)*dense_upper)+1:]=False
        ig=torch.unique(torch.cat([ig,dense.flatten().nonzero()[:,0]]))
    if args.full: ix=ig=torch.arange(h*w//144)
    print("native resolution",h,w,"person",len(ix),"garment",len(ig),"of",h*w//144,flush=True)
    start=time.monotonic()
    with torch.device("meta"):
        model=TryOnModel()
    model.load_state_dict(load_file(str(args.weights),device="cpu"),assign=True,strict=True)
    model=model.to(dtype=dtype).eval()
    print("loaded model",round(time.monotonic()-start,1),flush=True)
    assert "onnxruntime" not in sys.modules
    @torch.inference_mode()
    def sample():
        # two streams: the conditional and the original upstream null condition
        ca_2=torch.cat([C,torch.zeros_like(C)])
        pp_2=torch.cat([P,torch.zeros_like(P)])
        g2=torch.cat([G,torch.zeros_like(G)])
        gp2=torch.cat([GP,torch.zeros_like(GP)])
        cats=torch.tensor([category_id,0],dtype=torch.long)
        gt,gids=prepare(model.garment_embedder(torch.cat([g2,gp2],1)))
        gt=gt[:,ig];gpe=model.pe_embedder(gids[:,ig])
        noise=torch.randn_like(B);x=noise.clone()
        times=get_rf_schedule(args.steps)
        if args.reference_hem_seed_time:
            t=args.reference_hem_seed_time
            times=[t+(1-t)*v for v in times]
            # At the chosen flow time, initialise only the bounded edit with
            # the real reference cue + noise, not the failed sweatshirt pixels.
            clean=C.float()*M+B.float()*(1-M)
            x=((1-t)*noise.float()+t*clean).to(dtype)
        timings=[]
        def predict(x,t,conditional_only):
            n=1 if conditional_only else 2
            inp=torch.cat([x.expand(n,-1,-1,-1),ca_2[:n],pp_2[:n]],dim=1)
            im,ids=prepare(model.x_embedder(inp));N=im.shape[1];im=im[:,ix]
            xpe=model.pe_embedder(ids[:,ix])
            vec=model.t_embedder(torch.full((n,),t,dtype=dtype))+model.y_embedder(cats[:n])
            for block in model.x_patch_mixer:im=block(im,vec=vec,pe=xpe)
            # Original position grids coincide when unpruned. For sparse tokens,
            # positional embeddings must follow actual txt-then-img concatenation.
            pe=torch.cat([gpe[:n],xpe],dim=2);txt=gt[:n]
            for block in model.double_blocks:im,txt=block(img=im,txt=txt,vec=vec,pe=pe)
            im=torch.cat((txt,im),1)
            for block in model.single_blocks:im=block(im,vec=vec,pe=pe)
            s=model.final_layer(im[:,txt.shape[1]:],vec)
            out=torch.zeros((n,N,s.shape[-1]),dtype=s.dtype);out[:,ix]=s
            out=unpack_images(rearrange(out,"b (h w) c -> b c h w",h=h//12,w=w//12),12)
            return out[:1] if n==1 else out[1:]+1.5*(out[:1]-out[1:])
        for i,(t0,t1) in enumerate(zip(times,times[1:])):
            tick=time.monotonic()
            v=predict(x,t0,i>=(args.cfg_steps if args.cfg_steps is not None else args.steps-1))
            x=x+(t1-t0)*v
            x=(x.float()*M+((1-t1)*noise.float()+t1*B.float())*(1-M)).to(dtype)
            timings.append(round(time.monotonic()-tick,2))
            print("STEP",i+1,"/",args.steps,timings[-1],flush=True)
            if (i+1)%4==0 or i+1==args.steps:
                pred=x.float()+(1-t1)*v.float()
                u=((pred[0].clamp(-1,1).permute(1,2,0).numpy()+1)*127.5).round().astype(np.uint8)
                out=np.round(u*(m[:,:,None]/255)+b*(1-m[:,:,None]/255)).astype(np.uint8)
                Image.fromarray(out).save(args.out/(f"preview-{i+1:02}.png" if i+1<args.steps else "native.png"))
        out=np.asarray(Image.open(args.out/"native.png"))
        unpad=align.unpad(Image.fromarray(out))
        # Restore exact original pixels outside the soft edit zone at source size.
        unpad_mask=align.unpad(Image.fromarray(m)).resize(source.size,Image.Resampling.LANCZOS)
        mm=np.array(unpad_mask);mm[protected]=0
        result=Image.fromarray(protect_pixels(base,np.array(unpad.resize(source.size,Image.Resampling.LANCZOS)),mm,protected))
        outside_identical=bool(np.all(np.asarray(result)[mm==0]==base[mm==0]))
        protected_identical=bool(np.array_equal(np.asarray(result)[protected],original[protected]))
        if focus_box:
            full=full_base.copy();x0,y0,x1,y1=focus_box
            full[y0:y1,x0:x1]=np.asarray(result)
            protected_identical=bool(np.array_equal(full[full_protected],full_base[full_protected]))
            result=Image.fromarray(full)
        result.save(args.out/("pants.png" if args.category=="bottoms" else args.category+".png"))
        (args.out/"metrics.json").write_text(json.dumps({"resolution":[h,w],"category":args.category,"repair":repair_report,"sweatshirt_hem_repair":hem_repair_report,"reference_hem_seed":seed_report,"reference_hem_seed_time":args.reference_hem_seed_time,"bounded_top_context":context_report,"regular_tee_fit":fit_report if args.regular_tee_fit else None,"regular_long_sleeve_fit":fit_report if args.regular_long_sleeve_fit else None,"upper_focus_box":focus_box,"neutral_fit_cue":args.neutral_fit_cue,"dense_waist_reference":args.dense_waist_reference,"dense_reference_upper":dense_upper,"maskless_condition":args.maskless_condition,"seed":args.seed,"waist_hint":args.waist_hint,"steps":args.steps,"guidance":1.5,"cfg_steps":args.cfg_steps if args.cfg_steps is not None else args.steps-1,"compact_reference":args.compact_reference,"person_tokens":len(ix),"garment_tokens":len(ig),"seconds":sum(timings),"outside_mask_pixels_identical":outside_identical,"original_protected_pixels_identical":protected_identical},indent=2))
    sample()
if __name__=="__main__":main()
