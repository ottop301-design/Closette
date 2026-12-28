package de.closette.app.lab;

import ai.onnxruntime.*;
import java.io.File;
import java.nio.FloatBuffer;
import java.util.*;

/** Internal MIRROR neural top renderer. No network, Android UI, or persistent photos. */
public final class MirrorTryOn implements AutoCloseable {
    static final int W=192,H=256,N=W*H;
    private static OrtEnvironment localEnvironment() throws OrtException {OrtEnvironment e=OrtEnvironment.getEnvironment();e.setTelemetry(false);return e;}
    private final OrtEnvironment env;
    private OrtSession parser,warp,gen;
    private final HumanLabels semantic;
    public interface HumanLabels {int[] labels(Image image) throws Exception;}
    public static final class Image {
        public final int w,h;public final int[] pixels;
        public Image(int w,int h,int[] pixels){if(w<1||h<1||w>1200||h>1200||pixels.length!=w*h)throw new IllegalArgumentException("Ungültiges Foto");this.w=w;this.h=h;this.pixels=pixels;}
    }
    public static final class Person {
        final Image source;final int[] body,semantic;final Rect crop;final Fit fit;final float[] rgb,one;
        Person(Image source,int[] body,int[] semantic,Rect crop,Fit fit,float[] rgb,float[] one){this.source=source;this.body=body;this.semantic=semantic;this.crop=crop;this.fit=fit;this.rgb=rgb;this.one=one;}
    }
    public static final class Garment {final float[] pixels,mask;final int medianLight;Garment(float[] p,float[] m,int medianLight){pixels=p;mask=m;this.medianLight=medianLight;}}
    static final class Rect {final int x,y,w,h;Rect(int x,int y,int w,int h){this.x=x;this.y=y;this.w=w;this.h=h;}}
    static final class Fit {final int x,y,w,h;Fit(int sw,int sh,int tw,int th){double s=Math.min((double)tw/sw,(double)th/sh);w=Math.max(1,(int)Math.round(sw*s));h=Math.max(1,(int)Math.round(sh*s));x=(tw-w)/2;y=(th-h)/2;}}
    public MirrorTryOn(File parserFile,File warpFile,File generatorFile,HumanLabels semantic)throws Exception{
        this.semantic=Objects.requireNonNull(semantic);
        this.env=localEnvironment();
        try{parser=open(parserFile,Set.of("input"));warp=open(warpFile,Set.of("input1","input2","input3","input4"));gen=open(generatorFile,Set.of("input"));}catch(Exception e){close();throw e;}
    }
    private OrtSession open(File f,Set<String> inputs)throws Exception{
        try(OrtSession.SessionOptions o=new OrtSession.SessionOptions()){
            o.setIntraOpNumThreads(4);o.setInterOpNumThreads(1);o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            OrtSession s=env.createSession(f.getAbsolutePath(),o);
            if(!s.getInputNames().equals(inputs)){s.close();throw new IllegalArgumentException("Nicht unterstütztes Testmodell");}return s;
        }
    }
    private static void interrupted()throws InterruptedException{if(Thread.currentThread().isInterrupted())throw new InterruptedException("Abgebrochen");}
    static int sample(int[] p,int w,int h,double x,double y){
        x=Math.max(0,Math.min(w-1,x));y=Math.max(0,Math.min(h-1,y));int x0=(int)x,y0=(int)y,x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1);double fx=x-x0,fy=y-y0;int a=p[y0*w+x0],b=p[y0*w+x1],c=p[y1*w+x0],d=p[y1*w+x1],v=0;
        for(int shift=0;shift<=24;shift+=8){double ab=((a>>>shift)&255)*(1-fx)+((b>>>shift)&255)*fx,cd=((c>>>shift)&255)*(1-fx)+((d>>>shift)&255)*fx;v|=((int)Math.round(ab*(1-fy)+cd*fy))<<shift;}return v;
    }
    static int[] fit(int[] data,int sw,int sh,int tw,int th,Fit f,int fill,boolean nearest){
        int[] out=new int[tw*th];Arrays.fill(out,fill);
        for(int y=0;y<f.h;y++)for(int x=0;x<f.w;x++){double sx=(x+.5)*sw/f.w-.5,sy=(y+.5)*sh/f.h-.5;
            out[(y+f.y)*tw+x+f.x]=nearest?data[Math.max(0,Math.min(sh-1,(int)Math.round(sy)))*sw+Math.max(0,Math.min(sw-1,(int)Math.round(sx)))]:sample(data,sw,sh,sx,sy);}
        return out;
    }
    static int[] crop(int[] src,int sw,Rect r){int[] out=new int[r.w*r.h];for(int y=0;y<r.h;y++)System.arraycopy(src,(r.y+y)*sw+r.x,out,y*r.w,r.w);return out;}
    static Rect bounds(int[] mask,int w,int h,int pad){int l=w,t=h,r=-1,b=-1,count=0;for(int y=0;y<h;y++)for(int x=0;x<w;x++)if(mask[y*w+x]!=0){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);count++;}if(count<32)throw new IllegalArgumentException("Kleidungsstück bzw. Oberkörper nicht sicher erkannt");l=Math.max(0,l-pad);t=Math.max(0,t-pad);r=Math.min(w-1,r+pad);b=Math.min(h-1,b+pad);return new Rect(l,t,r-l+1,b-t+1);}
    static float[] norm(int[] p){int n=p.length;float[] a=new float[3*n];for(int i=0;i<n;i++){a[i]=((p[i]>>>16)&255)/127.5f-1;a[n+i]=((p[i]>>>8)&255)/127.5f-1;a[2*n+i]=(p[i]&255)/127.5f-1;}return a;}
    private OnnxTensor tensor(float[] a,long... shape)throws OrtException{return OnnxTensor.createTensor(env,FloatBuffer.wrap(a),shape);}
    private int[] parse(Image im)throws Exception{
        interrupted();Fit f=new Fit(im.w,im.h,288,512);int[] boxed=fit(im.pixels,im.w,im.h,288,512,f,0xffe6e6e6,false);int[] square=new int[512*512];for(int y=0;y<512;y++)System.arraycopy(boxed,y*288,square,y*512+112,288);
        try(OnnxTensor t=tensor(norm(square),1,3,512,512);OrtSession.Result r=parser.run(Collections.singletonMap("input",t))){
            Object v=r.get(0).getValue();if(!(v instanceof long[][]))throw new IllegalStateException("Parser-Ausgabe ungültig");long[][] a=(long[][])v;if(a.length!=512||a[0].length!=288)throw new IllegalStateException("Parser-Format ungültig");
            int[] ids=new int[im.w*im.h];for(int y=0;y<im.h;y++)for(int x=0;x<im.w;x++){int sy=f.y+Math.min(f.h-1,(int)((y+.5)*f.h/im.h)),sx=f.x+Math.min(f.w-1,(int)((x+.5)*f.w/im.w));long k=a[sy][sx];if(k<0||k>6)throw new IllegalStateException("Ungültige Körpermaske");ids[y*im.w+x]=(int)k;}return ids;
        }
    }
    public Person preparePerson(Image im)throws Exception{
        int[] body=parse(im),labels=semantic.labels(im),upper=new int[body.length],clean=im.pixels.clone();int count=0;
        if(labels.length!=body.length)throw new IllegalArgumentException("Körpermaske passt nicht zum Foto");
        for(int i=0;i<body.length;i++){int c=body[i];if(c>=1&&c<=4)upper[i]=1;if(c==0)clean[i]=0xffffffff;if(labels[i]==3)count++;}
        // MIRROR is trained for a visible shirt on a front-facing person. Refuse missing tops.
        if(count<Math.max(64,body.length/100))throw new IllegalArgumentException("Bitte ein frontales Foto mit sichtbarem Oberteil verwenden");
        Rect r=bounds(upper,im.w,im.h,Math.max(5,Math.round(im.h*.015f)));Fit f=new Fit(r.w,r.h,W,H);
        int[] input=fit(crop(clean,im.w,r),r.w,r.h,W,H,f,0xffffffff,false);int[] cls=fit(crop(body,im.w,r),r.w,r.h,W,H,f,0,true);float[] one=new float[7*N];for(int i=0;i<N;i++)one[cls[i]*N+i]=1;
        return new Person(im,body,labels,r,f,norm(input),one);
    }
    public Garment prepareGarment(Image im)throws Exception{
        int[] mask=new int[im.pixels.length];int transparent=0;for(int p:im.pixels)if((p>>>24)<64)transparent++;
        if(transparent>im.pixels.length/50){for(int i=0;i<mask.length;i++)mask[i]=(im.pixels[i]>>>24)>127?1:0;}
        else{int[] classes=semantic.labels(im);if(classes.length!=mask.length)throw new IllegalArgumentException("Kleidungsmaske ungültig");for(int i=0;i<mask.length;i++)mask[i]=classes[i]==3?1:0;}
        Rect r=bounds(mask,im.w,im.h,5);Fit f=new Fit(r.w,r.h,W,H);int[] clean=im.pixels.clone();for(int i=0;i<mask.length;i++)if(mask[i]==0)clean[i]=0xffffffff;else clean[i]|=0xff000000;
        int[] cloth=fit(crop(clean,im.w,r),r.w,r.h,W,H,f,0xffffffff,false);int[] m=fit(crop(mask,im.w,r),r.w,r.h,W,H,f,0,true);float[] a=new float[N];for(int i=0;i<N;i++)a[i]=m[i];int[] histogram=new int[256];int count=0;for(int i=0;i<mask.length;i++)if(mask[i]!=0){histogram[light(clean[i])]++;count++;}int median=0,sum=0;while(median<255&&(sum+=histogram[median])<count/2)median++;
        return new Garment(norm(cloth),a,median);
    }
    private static float[] flat(OrtSession.Result r,int c)throws Exception{
        OnnxTensor t=(OnnxTensor)r.get(0);long[] shape=t.getInfo().getShape();if(!Arrays.equals(shape,new long[]{1,c,H,W}))throw new IllegalStateException("Modellausgabe hat falsche Form");FloatBuffer b=t.getFloatBuffer();float[] arr=new float[c*N];b.get(arr);for(float x:arr)if(!Float.isFinite(x))throw new IllegalStateException("Ungültige Modellausgabe");return arr;
    }
    static float sigmoid(float v){return (float)(1/(1+Math.exp(-Math.max(-30,Math.min(30,v)))));}
    static int channel(float v){return Math.max(0,Math.min(255,Math.round((v+1)*127.5f)));}
    public Image render(Person p,Garment c)throws Exception{
        interrupted();float[] features;
        try(OnnxTensor t1=tensor(p.rgb,1,3,H,W);OnnxTensor t2=tensor(c.pixels,1,3,H,W);OnnxTensor t3=tensor(c.mask,1,1,H,W);OnnxTensor t4=tensor(p.one,1,7,H,W);
            OrtSession.Result r=warp.run(Map.of("input1",t1,"input2",t2,"input3",t3,"input4",t4))){features=flat(r,14);}
        interrupted();float[] out;
        try(OnnxTensor t=tensor(features,1,14,H,W);OrtSession.Result r=gen.run(Collections.singletonMap("input",t))){out=flat(r,5);}
        int[] synth=new int[N];for(int i=0;i<N;i++){float mix=Math.max(0,Math.min(1,sigmoid(out[3*N+i])*features[6*N+i]));int rgb=0;for(int k=0;k<3;k++){float v=(float)Math.tanh(out[k*N+i])*(1-mix)+features[(3+k)*N+i]*mix;rgb|=channel(v)<<(16-k*8);}synth[i]=(Math.round(sigmoid(out[4*N+i])*255)<<24)|rgb;}
        Rect r=p.crop;Fit f=p.fit;int[] candidate=p.source.pixels.clone();
        for(int y=0;y<r.h;y++)for(int x=0;x<r.w;x++){int i=(r.y+y)*p.source.w+r.x+x,cls=p.body[i];if(cls==1||cls==5||cls==6)continue;int v=sample(synth,W,H,f.x+(x+.5)*f.w/r.w-.5,f.y+(y+.5)*f.h/r.h-.5);float a=(v>>>24)/255f;if(cls>=2&&cls<=4)a=Math.max(a,.9f);candidate[i]=blend(p.source.pixels[i],v,a);}
        interrupted();int[] revised=semantic.labels(new Image(p.source.w,p.source.h,candidate));return new Image(p.source.w,p.source.h,protect(p.source.pixels,cleanDarkEdge(candidate,p.semantic,revised,p.source.w,p.source.h,c.medianLight),p.semantic,revised,p.source.w,p.source.h));
    }
    static int light(int p){return (54*((p>>>16)&255)+183*((p>>>8)&255)+19*(p&255))/256;}
    /** Remove light padding leakage only at the rim of a predominantly dark shirt.
     * Preserve the interior (including logos); do not change source or geometry. */
    static int[] cleanDarkEdge(int[] candidate,int[] old,int[] next,int w,int h,int median){
        if(median>90)return candidate;int[] out=candidate.clone();int radius=Math.max(2,Math.min(14,(int)(Math.min(w,h)*.022)));
        for(int y=1;y<h-1;y++)for(int x=1;x<w-1;x++){int i=y*w+x;if(old[i]!=3||light(candidate[i])<median+85)continue;boolean edge=false;for(int dy=-radius;dy<=radius&&!edge;dy+=Math.max(1,radius))for(int dx=-radius;dx<=radius;dx+=Math.max(1,radius)){int yy=y+dy,xx=x+dx;if(yy<0||yy>=h||xx<0||xx>=w||next[yy*w+xx]!=3){edge=true;break;}}if(!edge)continue;
            int best=-1,bd=radius*radius+1;for(int dy=-radius;dy<=radius;dy++)for(int dx=-radius;dx<=radius;dx++){int d=dx*dx+dy*dy;if(d>=bd)continue;int yy=y+dy,xx=x+dx;if(yy<0||yy>=h||xx<0||xx>=w)continue;int j=yy*w+xx;if(old[j]==3&&next[j]==3&&light(candidate[j])<=median+50){bd=d;best=j;}}if(best>=0)out[i]=candidate[best];
        }return out;
    }
    static int blend(int a,int b,float f){int v=0xff000000;for(int s=0;s<24;s+=8)v|=Math.round(((a>>>s)&255)*(1-f)+((b>>>s)&255)*f)<<s;return v;}
    /** Reject disconnected edits and keep every non-top body region intact, even if hallucinated. */
    static int[] protect(int[] source,int[] candidate,int[] old,int[] next,int w,int h){
        int n=w*h;if(source.length!=n||candidate.length!=n||old.length!=n||next.length!=n)throw new IllegalArgumentException("Masks mismatch");int[] anchor=new int[n];int oldCount=0,newCount=0,overlap=0;int headOld=0,headUnion=0,headOverlap=0;
        for(int i=0;i<n;i++){if(old[i]==3){anchor[i]=1;oldCount++;}if(next[i]==3){newCount++;if(old[i]==3)overlap++;}boolean a=old[i]==1||old[i]==2||old[i]==9,b=next[i]==1||next[i]==2||next[i]==9;if(a)headOld++;if(a||b)headUnion++;if(a&&b)headOverlap++;}
        if(oldCount<32||newCount<32||overlap<.22*Math.min(oldCount,newCount)||headOld>=32&&headOverlap<.30*headUnion)throw new IllegalArgumentException("Ergebnis konnte nicht sicher am Oberkörper ausgerichtet werden");
        Rect box=bounds(anchor,w,h,0);int radius=Math.max(2,Math.round(box.w*.12f));int[] dist=new int[n];Arrays.fill(dist,1000000);for(int i=0;i<n;i++)if(anchor[i]!=0)dist[i]=0;
        // Linear-time Manhattan distance bounds the allowed extension; never modify face, hands, pants or shoes.
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){int i=y*w+x;if(x>0)dist[i]=Math.min(dist[i],dist[i-1]+1);if(y>0)dist[i]=Math.min(dist[i],dist[i-w]+1);}
        for(int y=h-1;y>=0;y--)for(int x=w-1;x>=0;x--){int i=y*w+x;if(x+1<w)dist[i]=Math.min(dist[i],dist[i+1]+1);if(y+1<h)dist[i]=Math.min(dist[i],dist[i+w]+1);}
        boolean[] allowed=new boolean[n];int[] queue=new int[n];int tail=0;for(int i=0;i<n;i++){allowed[i]=anchor[i]!=0||(next[i]==3&&dist[i]<=radius&&(old[i]==16));if(anchor[i]!=0)queue[tail++]=i;}
        boolean[] reach=new boolean[n];for(int j=0;j<tail;j++)reach[queue[j]]=true;
        for(int head=0;head<tail;head++){int i=queue[head],x=i%w,y=i/w;int[] adj={x>0?i-1:-1,x+1<w?i+1:-1,y>0?i-w:-1,y+1<h?i+w:-1};for(int k:adj)if(k>=0&&allowed[k]&&!reach[k]){reach[k]=true;queue[tail++]=k;}}
        int[] result=source.clone();for(int i=0;i<n;i++)if(reach[i]){int x=i%w,y=i/w;boolean edge=x==0||x==w-1||y==0||y==h-1||!reach[i-1]||!reach[i+1]||!reach[i-w]||!reach[i+w];result[i]=blend(source[i],candidate[i],edge?.66f:1f);}return result;
    }
    @Override public void close()throws OrtException{OrtException err=null;for(OrtSession s:new OrtSession[]{parser,warp,gen})if(s!=null)try{s.close();}catch(OrtException e){err=e;}parser=warp=gen=null;if(err!=null)throw err;}
}
