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
    record Prepared(FashnSamplingCore.Input input,Frame frame,float[] mask,int[] oldLabels,int kind){}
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
    static boolean fixed(int label,int kind){return label==1||label==2||label==9||label==11||label==13||label==15||label==17||label==8||kind==2&&(label==3||label==12||label==16||label==10)||kind!=2&&(label==6||label==14||label==5||label==7);}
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
        float waist=Math.max(p[8][1],p[11][1]),shoulder=lower?0:Math.min(p[2][1],p[5][1]);
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            int i=y*w+x,l=labels[i];if(l>0)body++;
            if(fixed(l,kind))continue;
            boolean target;
            if(lower){target=(l==6||l==14||l==5||l==7)&&y>=waist-sw*.45f;}
            else{
                // Torso skin belongs to the garment region, but preserve upper neck.
                boolean torso=l==16&&y>=shoulder-sw*.025f&&y<=waist+sw*.12f;
                boolean upperArm=false;
                if(l==12)for(int j:new int[]{2,5}){
                    float t=projection(x,y,p[j],p[j+1]);
                    if(longSleeve||t>=-.17f&&t<=.62f&&distance(x,y,p[j],p[j+1])<sw*.28f)upperArm=true;
                }
                target=l==3||torso||upperArm;
            }
            if(target){d[i]=0;core++;}
        }
        if(core<Math.max(250,body*.045f)||body<500)throw new IllegalArgumentException("Körperregion nicht sicher erkannt");
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){int i=y*w+x;if(x>0)d[i]=Math.min(d[i],d[i-1]+1);if(y>0)d[i]=Math.min(d[i],d[i-w]+1);}
        for(int y=h-1;y>=0;y--)for(int x=w-1;x>=0;x--){int i=y*w+x;if(x+1<w)d[i]=Math.min(d[i],d[i+1]+1);if(y+1<h)d[i]=Math.min(d[i],d[i+w]+1);}
        float margin=Math.max(5,sw*(lower?.10f:longSleeve?.12f:.095f)),feather=Math.max(2,sw*.025f);
        float[] m=new float[d.length];
        for(int i=0;i<d.length;i++){
            int l=labels[i],y=i/w;
            if(fixed(l,kind)||!lower&&l==16&&y<shoulder-sw*.025f||!lower&&y>waist+sw*.17f&&l==0)continue;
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
        int w=original.w,h=original.h;if(kind<1||kind>3)throw new IllegalArgumentException("Nicht unterstützte Kleidung");
        float[][] pose=points(mp,w,h,kind==2);float[] mask=mask(w,h,labels,pose,kind);Frame f=focus(w,h,labels,pose,kind);
        int transparent=0;for(int px:garment.pixels)if((px>>>24)<64)transparent++;if(transparent<garment.pixels.length/100)throw new IllegalArgumentException("Bitte ein freigestelltes Kleidungsfoto verwenden");
        int[] tone=garmentTone(garment.pixels);
        int[] hist=new int[256];int num=0,target=kind==2?6:3;
        for(int i=0;i<labels.length;i++)if(labels[i]==target){hist[value(original.pixels[i])]++;num++;}
        int center=num>200?median(hist,num):127;
        float[] b=new float[3*PIXELS],cond=new float[3*PIXELS],m=new float[PIXELS],g=new float[3*PIXELS],ga=new float[PIXELS];
        Frame gf=fit(0,0,garment.w,garment.h);
        for(int y=0;y<H;y++)for(int x=0;x<W;x++){
            int i=y*W+x;
            if(!in(f,x,y)){rgb(b,i,0xff000000);rgb(cond,i,0xff000000);}
            else{
                int sx=srcX(f,x),sy=srcY(f,y),j=sy*w+sx,raw=MirrorTryOn.sample(original.pixels,w,h,f.left()+(x-f.dx()+.5)*f.width()/f.dw()-.5,f.top()+(y-f.dy()+.5)*f.height()/f.dh()-.5),label=labels[j];m[i]=mask[j];
                rgb(b,i,raw);
                // Keep the actual old-garment volume/folds in conditioning, but
                // remove its color/print and never seed with the new cutout.
                int cue=raw;
                if(label==target&&num>200){int delta=Math.round(clamp((value(raw)-center)*.65f,-40,40));cue=0xff000000;for(int k=0;k<3;k++)cue|=((int)clamp(tone[k]+delta,0,255))<<(16-8*k);}
                else if(m[i]>.02f)cue=0xff7f7f7f;
                rgb(cond,i,cue);
            }
            if(in(gf,x,y)){int p=MirrorTryOn.sample(garment.pixels,garment.w,garment.h,(x-gf.dx()+.5)*gf.width()/gf.dw()-.5,(y-gf.dy()+.5)*gf.height()/gf.dh()-.5);ga[i]=(p>>>24)/255f;rgb(g,i,alphaOnWhite(p));}
            else rgb(g,i,0xff000000);
        }
        return new Prepared(new Input(b,cond,poseRaster(pose,f),g,ga,m,kind==2?2:1),f,mask,labels,kind);
    }
    static int channel(float v){return Math.max(0,Math.min(255,Math.round((v+1)*127.5f)));}
    static MirrorTryOn.Image restore(MirrorTryOn.Image original,Prepared p,float[] out){
        Frame f=p.frame();int[] nativePixels=new int[PIXELS];
        for(int i=0;i<PIXELS;i++)nativePixels[i]=0xff000000|channel(out[i])<<16|channel(out[PIXELS+i])<<8|channel(out[2*PIXELS+i]);
        int[] result=original.pixels.clone();
        for(int y=f.top();y<f.top()+f.height();y++)for(int x=f.left();x<f.left()+f.width();x++){
            int j=y*original.w+x;float alpha=p.mask()[j];if(alpha==0||fixed(p.oldLabels()[j],p.kind()))continue;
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
        int[] pixels=output.pixels.clone();
        for(int i=0;i<n;i++){
            int old=p.oldLabels()[i],next=revised[i];if(old>0)body++;
            if(next==target)visible++;
            if(p.mask()[i]>.95f&&(old==target||p.kind()!=2&&old==16||p.kind()==2&&old==14)){core++;if(next==target)covered++;}
            if(p.mask()[i]==0||fixed(old,p.kind())||old==0&&next==0)pixels[i]=original.pixels[i];
        }
        if(visible<Math.max(200,body*.06)||core>250&&covered<core*.60)throw new IllegalArgumentException("KI-Ergebnis deckt die Kleidungsregion nicht sicher ab. Bitte ein anderes Foto versuchen.");
        return new MirrorTryOn.Image(original.w,original.h,pixels);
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
