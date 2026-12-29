"""Generate Closette's compact adult showroom body asset from CC0 MakeHuman
core assets (not its AGPL source). Source pin and file names in research/shape.
Usage: python scripts/build-anatomical-avatar.py SOURCE_DIR OUTPUT_JSON
Requires NumPy; everything is local and no personal images are read."""
import base64,gzip,json,sys
from pathlib import Path
from collections import defaultdict
import numpy as np
from math import sin,cos,pi

src,out=map(Path,sys.argv[1:]); V=[]; groups=defaultdict(set); faces=[]; g=''
for l in (src/'base.obj').open():
    if l.startswith('v '):V.append([float(x) for x in l.split()[1:]])
    elif l.startswith('g '):g=l[2:].strip()
    elif l.startswith('f '):
        f=[int(x.split('/')[0])-1 for x in l.split()[1:]];groups[g].update(f)
        if g=='body' or g in ('helper-l-eye','helper-r-eye'):
            for k in range(1,len(f)-1):faces.append([f[0],f[k],f[k+1]])
V=np.array(V); F=np.array(faces); used=np.unique(F); index=np.full(len(V),-1);index[used]=np.arange(len(used)); F=index[F]
weights=json.load((src/'default_weights.mhw').open()); assert weights['license']=='CC0'
# Skinning groups (torso, left/right upper arm, forearm, hand, thigh, calf, foot).
groupskin=np.zeros((len(V),13))
for name,b in weights['weights'].items():
    side=1 if name.endswith('.L') else -1 if name.endswith('.R') else 0
    k=0
    if side:
        m=name.split('.')[0]; offset=1 if side==1 else 7
        if m.startswith('upperarm'):k=offset
        elif m.startswith('lowerarm'):k=offset+1
        elif m.startswith(('wrist','metacarpal','finger')):k=offset+2
        elif m.startswith('upperleg'):k=offset+3
        elif m.startswith('lowerleg'):k=offset+4
        elif m.startswith(('foot','toe')):k=offset+5
    b=np.asarray(b)
    if len(b):groupskin[b[:,0].astype(int),k]+=b[:,1]
s=groupskin.sum(1);groupskin[s<1e-8,0]=1;groupskin/=groupskin.sum(1)[:,None]

def target(name):
    t=np.zeros_like(V)
    for line in (src/name).open():
        if line.startswith('#') or not line.strip():continue
        row=line.split()
        if len(row)==4:t[int(row[0])]=[float(x) for x in row[1:]]
    return t

def joint(v,name):
    return v[list(groups['joint-'+name])].mean(0)

def rot(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);v=np.cross(a,b);c=np.dot(a,b)
    K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]])
    return np.eye(3)+K+K@K/max(1e-6,1+c)

def pose(v,weight):
    pos=v*groupskin[:,0:1]; newj={}
    def seg(a,b,newa,direction,k):
        d=b-a; direction=np.array(direction);direction/=np.linalg.norm(direction)
        R=rot(d,direction);newb=newa+np.linalg.norm(d)*direction
        pos[:]+=((v-a)@R.T+newa)*groupskin[:,k:k+1]
        return newb,R
    for side,letter,off in [(1,'l',1),(-1,'r',7)]:
        def J(n):return joint(v,letter+'-'+n)
        sh,el,wr=J('shoulder'),J('elbow'),J('hand')
        # A gentle A stance, enough clearance for different body widths.
        aa=(19+max(0,weight-1)*5)*pi/180; ab=(17+max(0,weight-1)*6)*pi/180
        ee,R1=seg(sh,el,sh,[side*sin(aa),-cos(aa),.035],off)
        ww,R2=seg(el,wr,ee,[side*sin(ab),-cos(ab),.035],off+1)
        # Keep natural wrist and fingers using a separate hand transform.
        finger=np.mean([J('finger-2-2'),J('finger-3-2'),J('finger-4-2')],axis=0)
        _,R3=seg(wr,finger,ww,[side*.12,-1,.05],off+2)
        hip,kn,ank=J('upper-leg'),J('knee'),J('ankle')
        kk,_=seg(hip,kn,hip,[side*.008,-1,.035],off+3)
        nn,_=seg(kn,ank,kk,[side*.008,-1,-.035],off+4)
        pos[:]+=(v+(nn-ank))*groupskin[:,off+5:off+6]
        newj[letter]=(sh,ee,ww,hip,kk,nn)
    # Normalize and align to the outfit renderer's landmark heights; explicit
    # height/inseam values later scale the resulting real geometry.
    lo=pos[used,1].min();hi=pos[used,1].max();scale=1.727/(hi-lo)
    sh,el,wr,hip,kn,ank=np.mean([newj['l'],newj['r']],axis=0)
    # No vertical normalization of thickness; preserve different silhouettes.
    knots=[lo,ank[1],kn[1],hip[1],sh[1],joint(v,'neck')[1],hi]
    dest=[0,.075,.45,.905,1.36,1.48,1.727]
    assert np.all(np.diff(knots)>0),(knots,dest)
    pos[:,0]*=scale;pos[:,2]=(pos[:,2]-joint(v,'pelvis')[2])*scale
    pos[:,1]=np.interp(pos[:,1],knots,dest)
    return pos[used]

# Section extraction by triangle-plane intersection, restricted to anatomy
# groups (upper arm, lower arm, hand / thigh, calf, foot / central body).
region=np.zeros((len(used),3));s=groupskin[used]
region[:,1]=s[:,1:4].sum(1)+s[:,7:10].sum(1)
region[:,2]=s[:,4:7].sum(1)+s[:,10:13].sum(1)
region[:,0]=1-region[:,1]-region[:,2]
torso_y=[.82,.87,.925,.975,1.025,1.09,1.145,1.205,1.255,1.31,1.355,1.383,1.415,1.443,1.48,1.514]
leg_y=[.055,.10,.17,.255,.325,.39,.45,.51,.61,.72,.82,.90,.948]
arm_y=[.844,.884,.945,1.007,1.069,1.117,1.175,1.23,1.29,1.335,1.365,1.39]
def sections(P,ys,part):
    A=P[F]; R=region[F];rows=[]
    for y in ys:
        # exact intersections for triangles straddling a horizontal level
        found=[]
        for a,b in [(0,1),(1,2),(2,0)]:
            ok=(A[:,a,1]-y)*(A[:,b,1]-y)<=0
            ok &= np.abs(A[:,b,1]-A[:,a,1])>1e-7
            aa=A[ok,a];bb=A[ok,b];t=(y-aa[:,1])/(bb[:,1]-aa[:,1])
            pp=aa+(bb-aa)*t[:,None];rr=R[ok,a]+(R[ok,b]-R[ok,a])*t[:,None]
            if part=='torso':
                sel=(rr[:,1]<.37)&((rr[:,2]<.67)|(y<.93))
                if y>=1.35:sel &= np.abs(pp[:,0])<(.23 if y<1.38 else .155 if y<1.42 else .09)
            elif part=='leg':sel=(rr[:,2]>.45)&(pp[:,0]>0)
            else:sel=(rr[:,1]>.40)&(pp[:,0]>0)
            found.append(pp[sel])
        p=np.concatenate(found)
        if len(p)<4:
            if rows:
                a=rows[-1].copy();a[0]=y;rows.append(a);continue
            raise ValueError(f'No section {part} {y}')
        lo=p.min(0);hi=p.max(0)
        cx=(lo[0]+hi[0])/2 if part!='torso' else 0
        rx=max(.012,(hi[0]-lo[0])/2 if part!='torso' else max(abs(lo[0]),abs(hi[0])))
        rows.append([y,cx,(lo[2]+hi[2])/2,rx,max(.012,(hi[2]-lo[2])/2)])
    return np.array(rows).round(5).tolist()

def pack(arr):return base64.b64encode(arr.astype('<i2').tobytes()).decode()
def volume(p):
    a,b,c=p[F[:,0]],p[F[:,1]],p[F[:,2]]
    return float(abs(np.einsum('ij,ij->i',a,np.cross(b,c)).sum())/6*1000)
result={'version':2,'count':int(len(used)),'i':base64.b64encode(F.astype('<u2').tobytes()).decode(),'regions':base64.b64encode(np.round(region[:,1:]*255).astype('u1').tobytes()).decode(),'models':{}}
for gender in ['female','male']:
    # Equal blend of the three source macro references, no ethnicity selection.
    base=V+sum(target(f'{e}-{gender}-young.target') for e in ('african','asian','caucasian'))/3
    shapes=[]
    for mi,m in enumerate(['minmuscle','averagemuscle','maxmuscle']):
        for wi,w in enumerate(['minweight','averageweight','maxweight']):
            p=pose(base+target(f'universal-{gender}-young-{m}-{w}.target'),wi)
            # Mesh is neutral matte, no helper genital geometry or skins.
            # Use cloth/body measurements only; no individual photos.
            mass=volume(p)
            a={'p':pack(np.round(p*16000)),'mass':round(mass,2),'torso':sections(p,torso_y,'torso'),'legs':sections(p,leg_y,'leg'),'arms':sections(p,arm_y,'arm')}
            shapes.append(a);print(gender,m,w,len(p),'visual volume L',round(mass,1),'bounds',p.min(0).round(3),p.max(0).round(3),flush=True)
    result['models'][gender]=shapes
# Quantized positions in the exact shared connectivity; no texture asset.
raw=json.dumps(result,separators=(',',':')).encode()
out.write_text(json.dumps(base64.b64encode(gzip.compress(raw,compresslevel=9,mtime=0)).decode())+'\n')
print('unpacked',len(raw),'packed source',out.stat().st_size)

shards=out.parent/"avatar-human"
shards.mkdir(exist_ok=True)
for old in shards.glob("mesh-*.b64"):old.unlink()
packed=json.loads(out.read_text())
for index in range(0,len(packed),180000):
    (shards/f"mesh-{index//180000:02}.b64").write_text(packed[index:index+180000])
print("Source shards:",shards)
