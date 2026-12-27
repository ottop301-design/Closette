"""Model bundle integrity and fail-closed outfit selection. No network."""
import hashlib,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parent
# Deliberately support only the model's three validated category regions.
# Same-region layering, accessories, back views, and exact sizing are not claimed.
REGIONS={"T-Shirt":"upper body","Pullover":"upper body","Hemd":"upper body","Bluse":"upper body","Top":"upper body","Jacke":"upper body",
"Jogginghose":"lower body","Jeans":"lower body","Hose":"lower body","Kurze Hose":"lower body","Shorts":"lower body","Rock":"lower body","Kleid":"whole body","Overall":"whole body"}
def plan_outfit(items,view="front"):
 if view!="front":raise ValueError("Rear and side views are not supported by this research engine")
 if not 1<=len(items)<=2:raise ValueError("Choose one garment or a top plus bottom")
 jobs=[]
 for category,photo,description in items:
  region=REGIONS.get(category)
  if not region:raise ValueError("Unsupported garment category: "+category)
  f=pathlib.Path(photo)
  if not f.is_file() or f.suffix.lower() not in (".png",".jpg",".jpeg",".webp"):raise ValueError("Select an existing local garment photo")
  if not description.strip() or len(description)>300:raise ValueError("A short garment description is required")
  jobs.append({"category":category,"photo":f,"description":description.strip(),"region":region})
 regions=[j["region"] for j in jobs]
 if len(jobs)==2 and set(regions)!={"upper body","lower body"}:raise ValueError("Layered or overlapping garments are not supported")
 return sorted(jobs,key=lambda j:{"lower body":0,"upper body":1,"whole body":2}[j["region"]])
def verify_model_tree(root,manifest=None):
 root=pathlib.Path(root).resolve()
 m=manifest or json.loads((ROOT/"upstream-weights.json").read_text())
 for rel,item in m["files"].items():
  f=(root/rel).resolve()
  if not f.is_relative_to(root) or not f.is_file() or f.stat().st_size!=item["bytes"]:raise ValueError("Invalid model asset: "+rel)
  h=hashlib.sha256()
  with f.open("rb") as s:
   for b in iter(lambda:s.read(1024*1024),b""):h.update(b)
  if h.hexdigest()!=item["sha256"]:raise ValueError("Model checksum mismatch: "+rel)
 return True
