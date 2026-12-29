package de.closette.app.lab;

import java.util.Arrays;
import static de.closette.app.lab.FashnSamplingCore.*;

/** Pose-relative edit envelopes and native-resolution input preparation.
 * All generated clothing comes from the model. The envelope is only a mask,
 * never a warped garment or a rendered 2D layer. */
final class FashnPhotoPrepare {
    static final int[] DW={0,-1,12,14,16,11,13,15,24,26,28,23,25,27,5,2,8,7};
    static final int[][] LIMBS={{1,2},{1,5},{2,3},{3,4},{5,6},{6,7},{1,8},{8,9},{9,10},{1,11},{11,12},{12,13},{1,0},{0,14},{14,16},{0,15},{15,17}};
    record Frame(int left,int top,int width,int height,int dx,int dy,int dw,int dh){}
    record Prepared(FashnSamplingCore.Input input,Frame frame,float[] mask,int[] oldLabels,int kind,float[][] pose,int darkLimit,MirrorTryOn.Image prior){}
    static float clamp(float a,float lo,float hi){return Math.max(lo,Math.min(hi,a));}
    static boolean visible(float[] p){return p!=null&&p.length>=3&&Float.isFinite(p[0])&&Float.isFinite(p[1])&&Float.isFinite(p[2])&&p[2]>=.45f&&p[0]>=0&&p[0]<=1&&p[1]>=0&&p[1]<=1;}
    static float[][] points(float[][] mp,int w,int h,boolean lower){
        if(mp.length!=33)throw new IllegalArgumentException("33 Körperpunkte nötig");
        int[] required=lower?new int[]{23,24,25,26,27,28}:new int[]{11,12,13,14,15,16,23,24};
        for(int i:required)if(!visible(mp[i]))throw new IllegalArgumentException("Körperpunkte nicht sicher sichtbar. Bitte gerades Ganzkörperfoto verwenden.");
        float[][] p=new float[18][];
        for(int i=0;i<18;i++)if(DW[i]>=0&&visible(mp[DW[i]]))p[i]=new float[]{mp[DW[i]][0]*w,mp[DW[i]][1]*h};
        if(p[2]!=null&&p[5]!=null)p[1]=new float[]{(p[2][0]+p[5][0])*.5f,(p[2][1]+p[5][1])*.5f};
        return p;
    }
    // Identity regions are immutable. Clothing-to-clothing overlap is decided
    // anatomically by the envelope, not by a blanket semantic exclusion.
    static boolean identity(int label){return label==1||label==2||label==9||label==11||label==13||label==15||label==17||label==8;}
    static boolean lowerCloth(int label){return label==6||label==14||label==5||label==7;}
    static float shoulderBoundary(float[][] p,float sw,int x){
        float t=clamp((x-p[2][0])/(p[5][0]-p[2][0]),0,1);
        return (1-t)*p[2][1]+t*p[5][1]-sw*(.12f+.16f*Math.abs(2*t-1));
    }
    static boolean armBeyondSleeve(int x,int y,float[][] p,float sw){
        for(int j:new int[]{2,5})if(projection(x,y,p[j],p[j+1])>.72f&&
            distance(x,y,p[j],p[j+1])<sw*.28f&&
            distance(x,y,p[j+1],p[j+2])<sw*.27f)return true;
        return false;
    }
    static float legX(float[][] p,int j,int y){
        float[] a=p[j],b=p[j+1];if(y>b[1]){a=b;b=p[j+2];}
        float t=clamp((y-a[1])/Math.max(1,b[1]-a[1]),0,1);
        return a[0]+t*(b[0]-a[0]);
    }
    static float dist(float[] a,float[] b){return (float)Math.hypot(a[0]-b[0],a[1]-b[1]);}
    static float projection(int x,int y,float[] a,float[] b){float dx=b[0]-a[0],dy=b[1]-a[1];return ((x-a[0])*dx+(y-a[1])*dy)/Math.max(1,dx*dx+dy*dy);}
    static float distance(int x,int y,float[] a,float[] b){float t=clamp(projection(x,y,a,b),0,1);return (float)Math.hypot(x-a[0]-t*(b[0]-a[0]),y-a[1]-t*(b[1]-a[1]));}
    static float[] mask(int w,int h,int[] labels,float[][] p,int kind){
        if(labels.length!=w*h)throw new IllegalArgumentException("Körpermaske passt nicht zum Foto");
        boolean lower=kind==2,longSleeve=kind==3;
        float sw=lower?dist(p[8],p[11])*1.5f:dist(p[2],p[5]);
        if(sw<28)throw new IllegalArgumentException("Körperfoto zu klein");
        if(!lower&&(Math.abs(p[2][1]-p[5][1])>sw*.30f||p[3][1]<p[2][1]+sw*.18||p[6][1]<p[5][1]+sw*.18))throw new IllegalArgumentException("Schultern und Arme bitte locker und sichtbar halten");
        int[] d=new int[w*h];Arrays.fill(d,1000000);int core=0,body=0;
        float waist=Math.max(p[8][1],p[11][1]);
        float hipL=Math.min(p[8][0],p[11][0])-sw*.27f,hipR=Math.max(p[8][0],p[11][0])+sw*.27f;
        float hem=waist+sw*.115f;
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            int i=y*w+x,l=labels[i];if(l>0)body++;
            if(identity(l))continue;
            boolean target;
            if(lower){
                boolean waistband=l==16&&x>=hipL&&x<=hipR&&y>=waist-sw*.40f&&y<=waist;
                target=waistband||lowerCloth(l)&&y>=waist-sw*.45f;
            }else{
                boolean torso=l==16&&y>=shoulderBoundary(p,sw,x)&&y<=hem;
                boolean upperArm=false;
                if(l==12)for(int j:new int[]{2,5}){
                    float t=projection(x,y,p[j],p[j+1]);
                    if(longSleeve||t>=-.23f&&t<=.62f&&distance(x,y,p[j],p[j+1])<sw*.30f)upperArm=true;
                }
                boolean waistband=lowerCloth(l)&&x>=hipL&&x<=hipR&&y<=hem&&y>=waist-sw*.20f;
                target=l==3||torso||upperArm||waistband;
            }
            if(target){d[i]=0;core++;}
        }
        if(core<Math.max(250,body*.045f)||body<500)throw new IllegalArgumentException("Körperregion nicht sicher erkannt");
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){int i=y*w+x;if(x>0)d[i]=Math.min(d[i],d[i-1]+1);if(y>0)d[i]=Math.min(d[i],d[i-w]+1);}
        for(int y=h-1;y>=0;y--)for(int x=w-1;x>=0;x--){int i=y*w+x;if(x+1<w)d[i]=Math.min(d[i],d[i+1]+1);if(y+1<h)d[i]=Math.min(d[i],d[i+w]+1);}
        float margin=Math.max(5,sw*(lower?.10f:longSleeve?.12f:.095f)),feather=Math.max(2,sw*.025f);
        float[] m=new float[d.length];
        for(int i=0;i<d.length;i++){
            int l=labels[i],y=i/w,x=i%w;
            if(identity(l))continue;
            if(lower){
                if(l==3||l==12||l==10||l==16&&(x<hipL||x>hipR||y<waist-sw*.40f||y>waist))continue;
                int leg=Math.abs(x-legX(p,8,y))<Math.abs(x-legX(p,11,y))?8:11;
                if(y>p[leg+2][1]+sw*.035f)continue;
                // Keep the deep original gap between separated legs. Allow
                // cloth to extend toward it, without fusing the two legs.
                float lx=legX(p,8,y),rx=legX(p,11,y);
                if(l==0&&y>(waist+(p[9][1]+p[12][1])*.5f)*.5f&&Math.abs(x-(lx+rx)*.5f)<Math.abs(lx-rx)*.15f&&d[i]>margin*.3f)continue;
            }else{
                if(lowerCloth(l)&&(y>hem||x<hipL||x>hipR||y<waist-sw*.20f))continue;
                if((l==16||l==0)&&y<shoulderBoundary(p,sw,x))continue;
                if(l==0&&y>hem)continue;
                if(!longSleeve&&l==12&&armBeyondSleeve(x,y,p,sw))continue;
            }
            m[i]=clamp((margin+feather-d[i])/feather,0,1);
        }
        return m;
    }
    static Frame focus(int w,int h,int[] labels,float[][] p,int kind){
        int l=w,t=h,r=-1,b=-1,count=0;
        if(kind!=2){
            for(int y=0;y<h;y++)for(int x=0;x<w;x++){int k=labels[y*w+x];if(k==1||k==2||k==3||k==9||k==12||k==13||k==16||k==17){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);count++;}}
            if(count>400){
                float sw=dist(p[2],p[5]);float l0=Math.max(0,l-sw*.16f),r0=Math.min(w,r+1+sw*.16f),t0=Math.max(0,t-sw*.14f),b0=Math.min(h,Math.max(b+1+sw*.15f,Math.max(p[8][1],p[11][1])+sw*.42f));
                float ch=Math.max(b0-t0,(r0-l0)*1.5f),cw=ch/1.5f;
                if(ch<=h&&cw<=w&&ch*cw<w*h*.90f){
                    int w0=Math.min(w,Math.round(cw)),h0=Math.min(h,Math.round(ch));
                    int x=Math.round(clamp((l0+r0-cw)/2,0,w-w0)),y=Math.round(clamp((t0+b0-ch)/2,0,h-h0));
                    return fit(x,y,w0,h0);
                }
            }
        }
        return fit(0,0,w,h);
    }
    // Expand after mask ownership decisions to keep new hems/sleeves inside
    // the generator viewport.
    static Frame containMask(Frame f,int w,int h,float[] mask){
        if(mask.length!=w*h)throw new IllegalArgumentException("Mask dimensions");
        int l=f.left(),t=f.top(),r=l+f.width(),b=t+f.height();
        boolean outside=false;
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            if(mask[y*w+x]<=0)continue;
            if(x<l||x>=r||y<t||y>=b){outside=true;l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1);}
        }
        if(!outside)return f;
        int pad=Math.max(2,Math.round(Math.min(w,h)*.014f));
        l=Math.max(0,l-pad);t=Math.max(0,t-pad);r=Math.min(w,r+pad);b=Math.min(h,b+pad);
        return fit(l,t,r-l,b-t);
    }
    static Frame fit(int l,int t,int w,int h){float scale=Math.min((float)W/w,(float)H/h);int dw=Math.max(1,Math.round(w*scale)),dh=Math.max(1,Math.round(h*scale));return new Frame(l,t,w,h,(W-dw)/2,(H-dh)/2,dw,dh);}
    static boolean in(Frame f,int x,int y){return x>=f.dx()&&x<f.dx()+f.dw()&&y>=f.dy()&&y<f.dy()+f.dh();}
    static int srcX(Frame f,int x){return f.left()+Math.min(f.width()-1,Math.max(0,(int)((x-f.dx()+.5f)*f.width()/f.dw())));}
    static int srcY(Frame f,int y){return f.top()+Math.min(f.height()-1,Math.max(0,(int)((y-f.dy()+.5f)*f.height()/f.dh())));}
    static void rgb(float[] a,int i,int p){a[i]=((p>>>16)&255)/127.5f-1;a[PIXELS+i]=((p>>>8)&255)/127.5f-1;a[2*PIXELS+i]=(p&255)/127.5f-1;}
    static int alphaOnWhite(int c){int alpha=c>>>24,o=0xff000000;for(int s=0;s<24;s+=8)o|=Math.round(((c>>>s)&255)*(alpha/255f)+255*(1-alpha/255f))<<s;return o;}
    static int median(int[] hist,int n){int sum=0;for(int i=0;i<256;i++){sum+=hist[i];if(sum*2>=n)return i;}return 127;}
    static int[] garmentTone(int[] a){int[][] hist=new int[3][256];int n=0;for(int c:a)if((c>>>24)>220){n++;for(int j=0;j<3;j++)hist[j][(c>>>(16-8*j))&255]++;}if(n<200)throw new IllegalArgumentException("Kleidung nicht sicher freigestellt");return new int[]{median(hist[0],n),median(hist[1],n),median(hist[2],n)};}
    static int value(int c){return (54*((c>>>16)&255)+183*((c>>>8)&255)+19*(c&255))/256;}
    static float[] poseRaster(float[][] p,Frame f){
        // Draw the same 18-joint grayscale convention as the model (ellipses,
        // ordered limb intensities, 0.6 limb brightness, 1.3 point brightness).
        float[] a=new float[PIXELS];Arrays.fill(a,-1f);float[][] q=new float[18][];
        for(int i=0;i<18;i++)if(p[i]!=null){float x=f.dx()+(p[i][0]-f.left())*f.dw()/f.width(),y=f.dy()+(p[i][1]-f.top())*f.dh()/f.height();if(x>=f.dx()&&x<f.dx()+f.dw()&&y>=f.dy()&&y<f.dy()+f.dh())q[i]=new float[]{x,y};}
        float radius=Math.max(2,4f*f.dw()/f.width());
        for(int i=0;i<LIMBS.length;i++){
            float[] u=q[LIMBS[i][0]],v=q[LIMBS[i][1]];if(u==null||v==null)continue;
            float dx=v[0]-u[0],dy=v[1]-u[1],length=(float)Math.hypot(dx,dy);if(length<1)continue;
            float mx=(u[0]+v[0])/2,my=(u[1]+v[1])/2,gray=(int)((int)(20+220*i/17f)*.6f)/127.5f-1;
            for(int y=Math.max(0,(int)(Math.min(u[1],v[1])-radius));y<Math.min(H,Math.ceil(Math.max(u[1],v[1])+radius));y++)
                for(int x=Math.max(0,(int)(Math.min(u[0],v[0])-radius));x<Math.min(W,Math.ceil(Math.max(u[0],v[0])+radius));x++){
                    float along=((x-mx)*dx+(y-my)*dy)/length/(length*.5f),across=((x-mx)*dy-(y-my)*dx)/length/radius;
                    if(along*along+across*across<=1)a[y*W+x]=gray;
                }
        }
        for(int i=0;i<18;i++)if(q[i]!=null){int limb=-1;for(int j=0;j<LIMBS.length;j++)if(LIMBS[j][0]==i||LIMBS[j][1]==i){limb=j;break;}if(limb<0)continue;
            float gray=Math.min(255,(int)((int)(20+220*limb/17f)*1.3f))/127.5f-1,x0=q[i][0],y0=q[i][1];
            for(int y=Math.max(0,(int)(y0-radius));y<Math.min(H,Math.ceil(y0+radius));y++)for(int x=Math.max(0,(int)(x0-radius));x<Math.min(W,Math.ceil(x0+radius));x++)if((x-x0)*(x-x0)+(y-y0)*(y-y0)<=radius*radius)a[y*W+x]=gray;
        }return a;
    }
    static Prepared prepare(MirrorTryOn.Image original,MirrorTryOn.Image garment,int[] labels,float[][] mp,int kind){
        return prepare(original,garment,labels,mp,kind,null);
    }
    static Prepared prepare(MirrorTryOn.Image original,MirrorTryOn.Image garment,int[] labels,float[][] mp,int kind,MirrorTryOn.Image prior){
        return prepare(original,garment,labels,mp,kind,prior,true);
    }
    static Prepared prepare(MirrorTryOn.Image original,MirrorTryOn.Image garment,int[] labels,float[][] mp,int kind,MirrorTryOn.Image prior,boolean useSeed){
        int w=original.w,h=original.h;if(kind<1||kind>3)throw new IllegalArgumentException("Nicht unterstützte Kleidung");
        float[][] pose=points(mp,w,h,kind==2);float[] mask=mask(w,h,labels,pose,kind);Frame f=focus(w,h,labels,pose,kind);
        // The registered garment is a local initial state, never the displayed
        // result or the model conditioning. Validate that sufficiently much
        // of the chest/legs is covered before any expensive model work.
        if(prior!=null){
            if(Math.abs((double)prior.w*h/(prior.h*(double)w)-1)>.012)throw new IllegalArgumentException("Stoffform nicht zum Körperfoto registriert");
            // Resolve ownership of the waist using the actual mapped garment,
            // not an arbitrary horizontal hip cutoff. Keep limbs immutable.
            resolveRegisteredWaist(original,prior,labels,mask,pose,kind);
            if(kind!=2)resolveRegisteredCollar(original,prior,labels,mask,pose);
            if(kind==2)extendLowerPrior(original,prior,labels,mask,pose);
            validatePrior(original,prior,mask,pose,kind);
        }
        f=containMask(f,w,h,mask);
        int transparent=0;for(int px:garment.pixels)if((px>>>24)<64)transparent++;if(transparent<garment.pixels.length/100)throw new IllegalArgumentException("Bitte ein freigestelltes Kleidungsfoto verwenden");
        // FASHN's released segmentation-free conditioning is the original
        // photograph. Do not recolor the person or paint a gray torso.
        garmentTone(garment.pixels);
        int[] lightHist=new int[256];int n=0,gl=garment.w,gt=garment.h,gr=-1,gb=-1;
        for(int j=0;j<garment.pixels.length;j++)if((garment.pixels[j]>>>24)>64){
            int x=j%garment.w,y=j/garment.w;gl=Math.min(gl,x);gr=Math.max(gr,x);gt=Math.min(gt,y);gb=Math.max(gb,y);
            if((garment.pixels[j]>>>24)>220){lightHist[value(garment.pixels[j])]++;n++;}
        }
        int p90=0,count=0;while(p90<255&&(count+=lightHist[p90])<n*.90)p90++;
        float[] b=new float[3*PIXELS],cond=new float[3*PIXELS],m=new float[PIXELS],g=new float[3*PIXELS],ga=new float[PIXELS];
        float[] seed=prior==null||!useSeed?null:new float[3*PIXELS];
        int pad=Math.max(2,Math.round(Math.max(gr-gl+1,gb-gt+1)*.06f));
        // Tight framing preserves product detail even in older wardrobe
        // photos with large transparent borders. White product backdrop.
        Frame gf=fit(gl-pad,gt-pad,gr-gl+1+2*pad,gb-gt+1+2*pad);
        for(int y=0;y<H;y++)for(int x=0;x<W;x++){
            int i=y*W+x;
            if(!in(f,x,y)){rgb(b,i,0xff000000);rgb(cond,i,0xff000000);if(seed!=null)rgb(seed,i,0xff000000);}
            else{
                int sx=srcX(f,x),sy=srcY(f,y),j=sy*w+sx,raw=MirrorTryOn.sample(original.pixels,w,h,f.left()+(x-f.dx()+.5)*f.width()/f.dw()-.5,f.top()+(y-f.dy()+.5)*f.height()/f.dh()-.5);
                // The solver must not reintroduce original skin or clothes on
                // every step at feathered boundaries. Feather only at restore.
                m[i]=mask[j]>.02f?1f:0f;
                rgb(b,i,raw);rgb(cond,i,raw);
                if(seed!=null){
                    double ox=f.left()+(x-f.dx()+.5)*f.width()/f.dw()-.5,oy=f.top()+(y-f.dy()+.5)*f.height()/f.dh()-.5;
                    int c=registeredPixel(prior,w,h,ox,oy);
                    int seeded=m[i]==0?raw:MirrorTryOn.blend(raw,c,(c>>>24)/255f);
                    rgb(seed,i,seeded);
                    // In the overlap, avoid conditioning diffusion on the very
                    // old waistband/belt it is explicitly replacing. Keep the
                    // untouched person as the condition anywhere else.
                    if(m[i]>0&&seamPixel(sx,sy,pose,kind)&&lowerCloth(labels[j])&&(c>>>24)>=180)
                        rgb(cond,i,seeded);
                }
            }
            if(in(gf,x,y)){
                double sx=gf.left()+(x-gf.dx()+.5)*gf.width()/gf.dw()-.5,sy=gf.top()+(y-gf.dy()+.5)*gf.height()/gf.dh()-.5;
                int px=sx<0||sy<0||sx>=garment.w||sy>=garment.h?0:MirrorTryOn.sample(garment.pixels,garment.w,garment.h,sx,sy);
                ga[i]=(px>>>24)/255f;rgb(g,i,alphaOnWhite(px));
            }else rgb(g,i,0xff000000);
        }
        return new Prepared(new Input(b,cond,poseRaster(pose,f),g,ga,m,kind==2?2:1,seed),f,mask,labels,kind,pose,p90<105?p90+75:255,prior);
    }
    /** The fast refinement starts with a registered fabric layer. If old
     * upper clothing protrudes into its transparent collar/sleeve regions,
     * the initial state retains those old pixels. Switch to cold generation
     * before running the expensive refinement, retaining the registered mask
     * for the quality review but not using it as a seed. */
    static boolean requiresFullUpper(MirrorTryOn.Image original,MirrorTryOn.Image prior,int[] labels,int kind){
        if(kind==2||prior==null)return false;
        int w=original.w,h=original.h;
        if(labels.length!=w*h)return false;
        int old=0,outside=0;
        int inset=Math.max(2,Math.round(Math.min(w,h)*.012f));
        for(int y=inset;y<h-inset;y+=2)for(int x=inset;x<w-inset;x+=2)if(labels[y*w+x]==3){
            old++;
            if((registeredPixel(prior,w,h,x,y)>>>24)<64&&
                (registeredPixel(prior,w,h,x-inset,y)>>>24)<64&&
                (registeredPixel(prior,w,h,x+inset,y)>>>24)<64&&
                (registeredPixel(prior,w,h,x,y-inset)>>>24)<64&&
                (registeredPixel(prior,w,h,x,y+inset)>>>24)<64)outside++;
        }
        return old>=100&&outside>=Math.max(24,Math.round(old*.018f));
    }
    static int registeredPixel(MirrorTryOn.Image prior,int w,int h,double x,double y){
        return MirrorTryOn.sample(prior.pixels,prior.w,prior.h,(x+.5)*prior.w/w-.5,(y+.5)*prior.h/h-.5);
    }
    static void validatePrior(MirrorTryOn.Image original,MirrorTryOn.Image prior,float[] mask,float[][] p,int kind){
        int w=original.w,h=original.h;
        if(Math.abs((double)prior.w*h/(prior.h*(double)w)-1)>.012)throw new IllegalArgumentException("Stoffform nicht zum Körperfoto registriert");
        boolean lower=kind==2;
        float sw=lower?dist(p[8],p[11])*1.5f:dist(p[2],p[5]);
        float waist=(p[8][1]+p[11][1])*.5f,shoulder=lower?0:(p[2][1]+p[5][1])*.5f,center=lower?0:(p[2][0]+p[5][0])*.5f;
        int solid=0,clipped=0;int[] count=new int[3],covered=new int[3];
        // Subsample by 2: fast registration gate, not a substitute for the
        // generated image's later semantic/colour checks.
        for(int y=0;y<h;y+=2)for(int x=0;x<w;x+=2){
            int alpha=registeredPixel(prior,w,h,x,y)>>>24,j=y*w+x;
            if(alpha>=180){solid++;if(mask[j]<.5f)clipped++;}
            if(mask[j]<.95f)continue;
            int region=-1;
            if(!lower&&Math.abs(x-center)<sw*.24f&&y>=shoulder+(waist-shoulder)*.13f&&y<=shoulder+(waist-shoulder)*.79f)region=0;
            if(lower)for(int k:new int[]{8,11})if(y>=waist+sw*.14f&&y<=p[k+2][1]-sw*.12f&&Math.abs(x-legX(p,k,y))<sw*.13f)region=k==8?1:2;
            if(region>=0){count[region]++;if(alpha>=180)covered[region]++;}
        }
        if(solid<250||clipped>solid*.22)throw new IllegalArgumentException("Stoffform reicht über sichere Körperkonturen hinaus");
        for(int r=lower?1:0;r<=(lower?2:0);r++)
            if(count[r]<40||covered[r]<count[r]*.83)throw new IllegalArgumentException("Stoffform deckt die Kleidungsregion nicht sicher ab");
    }
    /** A correct product neckline can lie above the shoulder-to-hip
     * envelope. Let opaque registered fabric own that narrow shoulder band;
     * never include face/hair/neck beyond the mapped cloth opening. */
    static void resolveRegisteredCollar(MirrorTryOn.Image original,MirrorTryOn.Image prior,int[] labels,float[] mask,float[][] p){
        int w=original.w,h=original.h;
        float sw=dist(p[2],p[5]),sy=(p[2][1]+p[5][1])*.5f,cx=(p[2][0]+p[5][0])*.5f;
        int left=Math.max(0,(int)(cx-sw*.68f)),right=Math.min(w,(int)(cx+sw*.68f)+1);
        for(int y=Math.max(0,(int)(sy-sw*.38f));y<Math.min(h,sy+sw*.13f);y++)for(int x=left;x<right;x++){
            int i=y*w+x,l=labels[i];if(identity(l)||l!=16&&l!=0&&l!=3)continue;
            int a=registeredPixel(prior,w,h,x,y)>>>24;
            if(a>=180)mask[i]=1;
            else if(a>48)mask[i]=Math.max(mask[i],a/180f);
        }
    }
    static boolean seamPixel(int x,int y,float[][] p,int kind){
        float sw=kind==2?dist(p[8],p[11])*1.5f:dist(p[2],p[5]);
        float waist=Math.max(p[8][1],p[11][1]);
        return y>=waist-sw*.70f&&y<=waist+sw*.46f
            &&x>=Math.min(p[8][0],p[11][0])-sw*.42f&&x<=Math.max(p[8][0],p[11][0])+sw*.42f;
    }
    static void resolveRegisteredWaist(MirrorTryOn.Image original,MirrorTryOn.Image prior,int[] labels,float[] mask,float[][] p,int kind){
        int w=original.w,h=original.h;
        float sw=kind==2?dist(p[8],p[11])*1.5f:dist(p[2],p[5]),waist=Math.max(p[8][1],p[11][1]);
        for(int y=Math.max(0,(int)(waist-sw*.70f));y<Math.min(h,waist+sw*.46f);y++)for(int x=0;x<w;x++){
            int i=y*w+x,l=labels[i];
            if(!seamPixel(x,y,p,kind)||identity(l)||l==12||l==10)continue;
            int a=registeredPixel(prior,w,h,x,y)>>>24;
            if(kind==2){
                if(l==3)continue;
                // The old shorts waistband may be labelled torso, belt or
                // pants. If occupied by the intended trousers, it is editable.
                if(a>=180&&(l==16||lowerCloth(l)||l==0))mask[i]=1;
                else if(a>48&&(l==16||lowerCloth(l)||l==0))mask[i]=Math.max(mask[i],a/180f);
            }else{
                // Only the registered top owns the overlap with fitted pants;
                // leave trousers below the real shirt hem unchanged.
                if(lowerCloth(l)){
                    // A hard, pixel-exact shirt/pants boundary preserves a
                    // bright strip of the former waistband at the seam.
                    // Give the generator a narrow blending zone under and to
                    // either side of the mapped hem, but only on trouser
                    // pixels adjacent to reliable opaque shirt fabric. The
                    // shirt seed is unchanged and no fake cloth is painted.
                    float ownership=a>=180?1:a>48?a/180f:0;
                    if(ownership<1){
                        int reach=Math.max(2,Math.min(7,Math.round(sw*.028f)));
                        for(int d=1;d<=reach;d++){
                            if(y-d<0||x-d<0||x+d>=w)break;
                            boolean above=(registeredPixel(prior,w,h,x,y-d)>>>24)>=220;
                            boolean side=(registeredPixel(prior,w,h,x-d,y)>>>24)>=220||(registeredPixel(prior,w,h,x+d,y)>>>24)>=220;
                            if(above||side){ownership=Math.max(ownership,.88f*(1-(d-1)/(float)reach));break;}
                        }
                    }
                    mask[i]=ownership;
                }else if(a>=180&&(l==16||l==3||l==0))mask[i]=1;
                else if(a>48&&(l==16||l==3||l==0))mask[i]=Math.max(mask[i],a/180f);
            }
        }
    }
    /** A validated registered trouser silhouette can continue smoothly
     * across the original shorts hem. Only background pixels are added,
     * within the pose corridor; actual feet, hands, skin and other clothes
     * retain the existing protection rules. */
    static void extendLowerPrior(MirrorTryOn.Image original,MirrorTryOn.Image prior,int[] labels,float[] mask,float[][] p){
        int w=original.w,h=original.h;int[] d=new int[w*h];Arrays.fill(d,1000000);
        float sw=dist(p[8],p[11])*1.5f,waist=Math.max(p[8][1],p[11][1]),margin=Math.max(4,sw*.035f),feather=Math.max(2,sw*.018f);
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            int i=y*w+x;
            if((registeredPixel(prior,w,h,x,y)>>>24)>96)d[i]=0;
            if(x>0)d[i]=Math.min(d[i],d[i-1]+1);if(y>0)d[i]=Math.min(d[i],d[i-w]+1);
        }
        for(int y=h-1;y>=0;y--)for(int x=w-1;x>=0;x--){
            int i=y*w+x;if(x+1<w)d[i]=Math.min(d[i],d[i+1]+1);if(y+1<h)d[i]=Math.min(d[i],d[i+w]+1);
            if(labels[i]!=0||y<waist-sw*.35f||d[i]>margin+feather)continue;
            float lx=legX(p,8,y),rx=legX(p,11,y);
            int k=Math.abs(x-lx)<Math.abs(x-rx)?8:11;
            if(y>p[k+2][1]+sw*.045f||Math.min(Math.abs(x-lx),Math.abs(x-rx))>sw*.46f)continue;
            // Do not fill the established opening between separate legs unless
            // the trusted registered garment actually occupies the pixel.
            if(y>(waist+(p[9][1]+p[12][1])*.5f)*.5f&&Math.abs(x-(lx+rx)*.5f)<Math.abs(lx-rx)*.12f&&d[i]>0)continue;
            mask[i]=Math.max(mask[i],clamp((margin+feather-d[i])/feather,0,1));
        }
    }
    static int channel(float v){return Math.max(0,Math.min(255,Math.round((v+1)*127.5f)));}
    static MirrorTryOn.Image restore(MirrorTryOn.Image original,Prepared p,float[] out){
        Frame f=p.frame();int[] nativePixels=new int[PIXELS];
        for(int i=0;i<PIXELS;i++)nativePixels[i]=0xff000000|channel(out[i])<<16|channel(out[PIXELS+i])<<8|channel(out[2*PIXELS+i]);
        int[] result=original.pixels.clone();
        for(int y=f.top();y<f.top()+f.height();y++)for(int x=f.left();x<f.left()+f.width();x++){
            int j=y*original.w+x;float alpha=p.mask()[j];if(alpha==0)continue;
            double xx=f.dx()+(x-f.left()+.5)*f.dw()/f.width()-.5,yy=f.dy()+(y-f.top()+.5)*f.dh()/f.height()-.5;
            int c=MirrorTryOn.sample(nativePixels,W,H,xx,yy);result[j]=MirrorTryOn.blend(original.pixels[j],c,alpha);
        }
        return new MirrorTryOn.Image(original.w,original.h,result);
    }
    /** Refuse obviously incomplete/wrong garment results. Restore unchanged
     * surrounding room pixels and do not invent missing face/hand pixels. */
    static MirrorTryOn.Image review(MirrorTryOn.Image original,MirrorTryOn.Image output,Prepared p,int[] revised){
        int n=original.pixels.length;if(revised.length!=n)throw new IllegalArgumentException("Ausgabemaske");
        int target=p.kind()==2?6:3,core=0,covered=0,visible=0,body=0;
        int[] pixels=output.pixels.clone();int[] region=new int[3],good=new int[3],tooLight=new int[3];
        float[][] joints=p.pose();boolean lower=p.kind()==2;
        float waist=(joints[8][1]+joints[11][1])*.5f;
        float sw=lower?dist(joints[8],joints[11])*1.5f:dist(joints[2],joints[5]);
        float center=lower?0:(joints[2][0]+joints[5][0])*.5f,shoulder=lower?0:(joints[2][1]+joints[5][1])*.5f;
        for(int i=0;i<n;i++){
            int old=p.oldLabels()[i],next=revised[i],x=i%original.w,y=i/original.w;if(old>0)body++;
            if(next==target)visible++;
            if(p.mask()[i]>.95f&&(old==target||!lower&&old==16||lower&&old==14)){
                core++;if(next==target)covered++;
            }
            if(p.mask()[i]==0||old==0&&next==0)pixels[i]=original.pixels[i];
            if(p.mask()[i]<.95f||old==0)continue;
            int r=-1;
            if(!lower&&Math.abs(x-center)<sw*.24f&&y>=shoulder+(waist-shoulder)*.13f&&y<=shoulder+(waist-shoulder)*.79f)r=0;
            if(lower)for(int j:new int[]{8,11})if(y>=waist+sw*.14f&&y<=joints[j+2][1]-sw*.12f&&Math.abs(x-legX(joints,j,y))<sw*.13f)r=j==8?1:2;
            if(r>=0){region[r]++;if(next==target)good[r]++;if(value(pixels[i])>p.darkLimit())tooLight[r]++;}
        }
        if(visible<Math.max(200,body*.06)||core>250&&covered<core*.60)throw new IllegalArgumentException("KI-Ergebnis deckt die Kleidungsregion nicht sicher ab.");
        for(int r=0;r<3;r++)if(region[r]>150&&(good[r]<region[r]*(r==0?.83:.74)||tooLight[r]>region[r]*.20))
            throw new IllegalArgumentException(r==0?"KI-Ergebnis: Brust, Kragen oder Stofffarbe nicht zuverlässig.":"KI-Ergebnis: Hosenbein nicht vollständig angezogen.");
        if(p.prior()!=null){reviewRegisteredWaist(original,pixels,p,revised);if(!lower)reviewOldUpper(original,pixels,p,revised);}
        return new MirrorTryOn.Image(original.w,original.h,pixels);
    }
    /** Check old textile separately from global chest coverage. Only count
     * unchanged, visibly conflicting prior fabric or old cloth well outside
     * the registered silhouette. Do not compare identity pixels or require
     * skin to appear where the model legitimately draws a new sleeve. */
    static final class OldUpperException extends IllegalArgumentException {
        OldUpperException(){super("KI-Ergebnis: Altes Oberteil am Ärmel, Kragen oder Saum noch sichtbar.");}
    }
    static void reviewOldUpper(MirrorTryOn.Image original,int[] pixels,Prepared p,int[] revised){
        int w=original.w,h=original.h,inside=0,insideLeak=0,outside=0,outsideLeak=0;
        int inset=Math.max(2,Math.round(dist(p.pose()[2],p.pose()[5])*.025f));
        for(int y=inset;y<h-inset;y+=2)for(int x=inset;x<w-inset;x+=2){
            int i=y*w+x;if(p.oldLabels()[i]!=3)continue;
            int seed=registeredPixel(p.prior(),w,h,x,y);
            boolean unchanged=rgbDistance(original.pixels[i],pixels[i])<12;
            if((seed>>>24)>=220&&rgbDistance(original.pixels[i],seed)>45){
                inside++;if(unchanged)insideLeak++;
            }else if((seed>>>24)<32&&
                (registeredPixel(p.prior(),w,h,x-inset,y)>>>24)<32&&
                (registeredPixel(p.prior(),w,h,x+inset,y)>>>24)<32&&
                (registeredPixel(p.prior(),w,h,x,y-inset)>>>24)<32&&
                (registeredPixel(p.prior(),w,h,x,y+inset)>>>24)<32){
                outside++;if(unchanged&&revised[i]==3)outsideLeak++;
            }
        }
        if(insideLeak>=24&&insideLeak>inside*.14f||outsideLeak>=24&&outsideLeak>outside*.26f)
            throw new OldUpperException();
    }
    static int rgbDistance(int a,int b){
        return Math.max(Math.abs((a&255)-(b&255)),Math.max(Math.abs(((a>>>8)&255)-((b>>>8)&255)),Math.abs(((a>>>16)&255)-((b>>>16)&255))));
    }
    /** A correct chest alone is not sufficient. In the inward, opaque part
     * of the garment at the waist, reject a surviving horizontal strip of
     * source clothing or skin, even if the whole-image parser calls it a top.
     * A genuinely cropped top has no registered fabric in that region and
     * is not required to cover bare skin or the trousers beneath its hem. */
    static void reviewRegisteredWaist(MirrorTryOn.Image original,int[] pixels,Prepared p,int[] revised){
        int w=original.w,h=original.h,kind=p.kind(),target=kind==2?6:3;
        float[][] joints=p.pose();float sw=kind==2?dist(joints[8],joints[11])*1.5f:dist(joints[2],joints[5]);
        float waist=Math.max(joints[8][1],joints[11][1]),cx=(joints[8][0]+joints[11][0])*.5f;
        int inset=Math.max(2,Math.round(sw*.025f)),left=Math.max(inset,(int)(cx-sw*.24f)),right=Math.min(w-inset,(int)(cx+sw*.24f));
        int run=0,total=0,bad=0;
        for(int y=Math.max(inset,(int)(waist-sw*.70f));y<Math.min(h-inset,waist+sw*.46f);y++){
            int row=0,leak=0;
            for(int x=left;x<right;x++){
                int i=y*w+x,old=p.oldLabels()[i];
                if(identity(old)||old==12||old==0||kind==2&&old==3)continue;
                int seed=registeredPixel(p.prior(),w,h,x,y);
                if((seed>>>24)<220||(registeredPixel(p.prior(),w,h,x-inset,y)>>>24)<220||
                    (registeredPixel(p.prior(),w,h,x+inset,y)>>>24)<220||
                    (registeredPixel(p.prior(),w,h,x,y-inset)>>>24)<220||
                    (registeredPixel(p.prior(),w,h,x,y+inset)>>>24)<220)continue;
                row++;
                boolean unchanged=rgbDistance(original.pixels[i],seed)>45&&rgbDistance(original.pixels[i],pixels[i])<12;
                boolean missing=(revised[i]==16||revised[i]==14||revised[i]==0)&&revised[i]!=target;
                if(unchanged||missing||p.mask()[i]<.95f)leak++;
            }
            total+=row;bad+=leak;
            if(row>=Math.max(8,(right-left)*.55f)&&leak>row*.25f)run++;else run=0;
            if(run>=Math.max(3,Math.round(sw*.018f)))throw new IllegalArgumentException("KI-Ergebnis: Übergang am Hosenbund nicht vollständig.");
        }
        if(total>80&&bad>total*.14f)throw new IllegalArgumentException("KI-Ergebnis: Alte Kleidung oder Haut am Saum sichtbar.");
    }
    static MirrorTryOn.Image cutout(MirrorTryOn.Image image,int[] labels,int[] originalLabels){
        int w=image.w,h=image.h;int[] pixels=image.pixels.clone();if(labels.length!=pixels.length||originalLabels.length!=pixels.length)throw new IllegalArgumentException("Ungültige Ausgabemaske");
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            int i=y*w+x,old=originalLabels[i];boolean secure=old==1||old==2||old==13||old==15;
            if(!secure&&labels[i]==0){pixels[i]&=0xffffff;continue;}
            if(!secure&&x>0&&x<w-1&&y>0&&y<h-1){int count=0;for(int yy=y-1;yy<=y+1;yy++)for(int xx=x-1;xx<=x+1;xx++)if(labels[yy*w+xx]>0)count++;pixels[i]=(pixels[i]&0xffffff)|(Math.min(255,Math.round(count*255f/6f))<<24);}
        }return new MirrorTryOn.Image(w,h,pixels);
    }
}

