package de.closette.app.lab;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Random;
import java.util.function.BooleanSupplier;
import java.util.function.IntConsumer;

/**
 * Native local sampler for the actual FASHN transformer. No Android UI, IO,
 * model downloader or network access. The caller must implement an isolated
 * block backend; permits only one open block at a time.
 *
 * Inputs are a validated native-resolution photograph, edit mask, agnostic
 * photo, body pose raster and garment product image. Do not pass an overlay as
 * conditioning. The Android preparation and visual approval gates are separate.
 */
public final class FashnSamplingCore {
    static final int W=576,H=864,P=12,GW=W/P,GH=H/P,PIXELS=W*H,TOKENS=GW*GH,D=1280,OUT=3*P*P;
    static final int STEPS=10,GUIDED=5;
    static final int BLOCKS=29,WORK_UNITS=BLOCKS*(STEPS+GUIDED);
    /** Native resolution, identical original weights and mask projection in both modes.
     * Mobile is a deliberately different, opt-in sampling schedule, not an HD-equivalent claim. */
    public enum Profile {
        HD(10,5,0f), MOBILE(6,3,0f), REFINE(2,0,.65f);
        final int steps,guided;final float start;
        Profile(int steps,int guided,float start){this.steps=steps;this.guided=guided;this.start=start;}
        float time(int step){if(step<0||step>steps)throw new IllegalArgumentException("Invalid step");return start==0?schedule(step,steps):start+(1-start)*step/steps;}
        int workUnits(){return BLOCKS*(steps+guided);}
        public static Profile parse(String key){return switch(key){case "hd"->HD;case "mobile"->MOBILE;case "refine"->REFINE;default->throw new IllegalArgumentException("Unbekannter KI-Modus");};}
        int completedUnits(int step,int completedBlocks){
            if(step<0||step>=steps||completedBlocks<0||completedBlocks>BLOCKS)throw new IllegalArgumentException("Invalid progress");
            return BLOCKS*(step+Math.min(step,guided))+completedBlocks*(step<guided?2:1);
        }
    }
    @FunctionalInterface interface BlockProgress {void completed(int step,int done);}
    static int completedUnits(int step,int completedBlocks){
        return Profile.HD.completedUnits(step,completedBlocks);
    }
    public record Tensor(float[] values,long[] shape) {
        public Tensor {
            long length=1;
            for(long dim:shape){if(dim<=0)throw new IllegalArgumentException("Invalid dimension");length=Math.multiplyExact(length,dim);}
            if(length!=values.length)throw new IllegalArgumentException("Invalid tensor length");
        }
    }
    public interface Session extends AutoCloseable {
        Tensor[] run(Map<String,Tensor> in)throws Exception;
        @Override void close()throws Exception;
    }
    public interface Backend {
        Session open(String name)throws Exception;
        Tensor category(float timestep,int category)throws Exception;
        default boolean compactEmbeddings(){return false;}
        default Tensor[][] categorySchedule(int category,BooleanSupplier stopped)throws Exception{
            return categorySchedule(category,Profile.HD,stopped);
        }
        default Tensor[][] categorySchedule(int category,Profile profile,BooleanSupplier stopped)throws Exception{
            Tensor[][] result=new Tensor[profile.steps][];
            for(int step=0;step<profile.steps;step++){
                int paths=step<profile.guided?2:1;result[step]=new Tensor[paths];
                for(int j=0;j<paths;j++){cancel(stopped);result[step][j]=category(profile.time(step),j==0?category:0);}
            }
            return result;
        }
    }
    public record Input(float[] original,float[] condition,float[] pose,float[] garment,float[] garmentAlpha,float[] editMask,int category,float[] registeredSeed){
        public Input(float[] original,float[] condition,float[] pose,float[] garment,float[] garmentAlpha,float[] editMask,int category){this(original,condition,pose,garment,garmentAlpha,editMask,category,null);}
        public Input {
            if(original.length!=3*PIXELS||condition.length!=3*PIXELS||garment.length!=3*PIXELS||pose.length!=PIXELS||garmentAlpha.length!=PIXELS||editMask.length!=PIXELS||category<1||category>3)throw new IllegalArgumentException("Input dimensions");
            for(float[] pixels:new float[][]{original,condition,pose,garment})for(float f:pixels)if(!Float.isFinite(f)||f < -1f||f > 1f)throw new IllegalArgumentException("Image range");
            if(registeredSeed!=null){if(registeredSeed.length!=3*PIXELS)throw new IllegalArgumentException("Seed dimensions");for(float f:registeredSeed)if(!Float.isFinite(f)||f < -1f||f > 1f)throw new IllegalArgumentException("Seed range");}
            for(float[] mask:new float[][]{garmentAlpha,editMask})for(float f:mask)if(!Float.isFinite(f)||f<0||f>1)throw new IllegalArgumentException("Mask range");
        }
    }
    private record State(Tensor x,Tensor g,Tensor vec){}
    private final Backend backend;private final Profile profile;
    public FashnSamplingCore(Backend backend){this(backend,Profile.HD);}
    public FashnSamplingCore(Backend backend,Profile profile){this.backend=java.util.Objects.requireNonNull(backend);this.profile=java.util.Objects.requireNonNull(profile);}
    static Tensor tensor(float[] a,long... shape){return new Tensor(a,shape);}
    static Tensor checked(Tensor t,long... shape){
        if(!Arrays.equals(t.shape(),shape))throw new IllegalArgumentException("Unexpected model output shape");
        for(float f:t.values())if(!Float.isFinite(f))throw new IllegalArgumentException("Nonfinite model output");
        return t;
    }
    static void cancel(BooleanSupplier stopped)throws InterruptedException{
        if(stopped.getAsBoolean()||Thread.currentThread().isInterrupted())throw new InterruptedException("Try-on cancelled");
    }
    static boolean[] patchMask(float[] mask,float threshold){
        boolean[] b=new boolean[TOKENS];
        for(int y=0;y<H;y++)for(int x=0;x<W;x++)if(mask[y*W+x]>threshold)b[(y/P)*GW+x/P]=true;
        return b;
    }
    static boolean[] dilate(boolean[] b){
        boolean[] d=new boolean[TOKENS];
        for(int i=0;i<TOKENS;i++)if(b[i]){int x=i%GW,y=i/GW;for(int yy=Math.max(0,y-1);yy<=Math.min(GH-1,y+1);yy++)for(int xx=Math.max(0,x-1);xx<=Math.min(GW-1,x+1);xx++)d[yy*GW+xx]=true;}
        return d;
    }
    static int[] indices(boolean[] selected){
        int n=0;for(boolean b:selected)if(b)n++;
        int[] out=new int[n];for(int i=0,j=0;i<selected.length;i++)if(selected[i])out[j++]=i;return out;
    }
    static int[] personTokens(float[] mask){
        boolean[] base=patchMask(mask,.05f),d=dilate(base);
        if(indices(base).length<8)throw new IllegalArgumentException("Missing edit region");
        for(int y=0;y<GH;y+=4)for(int x=0;x<GW;x+=4)d[y*GW+x]=true;
        return indices(d);
    }
    static int[] garmentTokens(float[] mask){
        boolean[] fg=patchMask(mask,.1f),near=dilate(fg),inv=new boolean[TOKENS];
        int top=GH,bot=-1;
        for(int i=0;i<TOKENS;i++){inv[i]=!fg[i];if(fg[i]){top=Math.min(top,i/GW);bot=Math.max(bot,i/GW);}}
        if(bot-top<3)throw new IllegalArgumentException("Missing garment");
        boolean[] inner=dilate(inv),selected=new boolean[TOKENS];
        int dense=top+(int)((bot-top)*.55);
        for(int i=0;i<TOKENS;i++){int x=i%GW,y=i/GW;selected[i]=(near[i]&&inner[i])||(fg[i]&&x%2==0&&y%2==0)||(x%6==0&&y%6==0)||(fg[i]&&y<=dense);}
        return indices(selected);
    }
    /** Adaptive reference tokens: retain textile details and outlines; only
     * used for warm-start refinement. Never drop any person edit tokens. */
    static int[] garmentTokensAdaptive(float[] alpha,float[] rgb){
        if(rgb.length!=3*PIXELS)throw new IllegalArgumentException("Garment dimensions");
        int[] baseline=garmentTokens(alpha);
        boolean[] fg=patchMask(alpha,.1f),near=dilate(fg),inv=new boolean[TOKENS];
        int top=GH,bot=-1,left=GW,right=-1;
        for(int i=0;i<TOKENS;i++){
            inv[i]=!fg[i];
            if(fg[i]){int x=i%GW,y=i/GW;top=Math.min(top,y);bot=Math.max(bot,y);left=Math.min(left,x);right=Math.max(right,x);}
        }
        boolean[] inner=dilate(inv),selected=new boolean[TOKENS];
        float center=(left+right)*.5f,span=right-left+1;
        for(int i=0;i<TOKENS;i++){
            int x=i%GW,y=i/GW;
            boolean central=y<=top+(bot-top)*.57f&&y>=top+(bot-top)*.09f&&Math.abs(x-center)<=span*.20f;
            boolean keep=near[i]&&inner[i]||fg[i]&&(central||x%2==0&&y%2==0)||x%8==0&&y%8==0;
            if(!keep&&fg[i]){
                float loR=2,loG=2,loB=2,hiR=-2,hiG=-2,hiB=-2;int count=0;
                for(int yy=y*P;yy<(y+1)*P;yy++)for(int xx=x*P;xx<(x+1)*P;xx++){
                    int k=yy*W+xx;if(alpha[k]<=.75f)continue;count++;
                    loR=Math.min(loR,rgb[k]);hiR=Math.max(hiR,rgb[k]);loG=Math.min(loG,rgb[PIXELS+k]);hiG=Math.max(hiG,rgb[PIXELS+k]);loB=Math.min(loB,rgb[2*PIXELS+k]);hiB=Math.max(hiB,rgb[2*PIXELS+k]);
                }
                keep=count>=24&&Math.max(hiR-loR,Math.max(hiG-loG,hiB-loB))>.32f;
            }
            selected[i]=keep;
        }
        int[] candidate=indices(selected);
        return candidate.length<=baseline.length*.95f?candidate:baseline;
    }
    private int lastPersonTokens,lastGarmentTokens;
    int personTokenCount(){return lastPersonTokens;}
    int garmentTokenCount(){return lastGarmentTokens;}
    static Tensor rotary(int[] tokens){
        float[] out=new float[tokens.length*64*4];int cursor=0;
        for(int token:tokens){
            int[] axes={0,token/GW,token%GW};int[] dims={16,56,56};
            for(int axis=0;axis<3;axis++)for(int j=0;j<dims[axis];j+=2){
                double rad=axes[axis]/Math.pow(10000.,(double)j/dims[axis]);
                float c=(float)Math.cos(rad),s=(float)Math.sin(rad);
                out[cursor++]=c;out[cursor++]=-s;out[cursor++]=s;out[cursor++]=c;
            }
        }
        return tensor(out,1,1,tokens.length,64,2,2);
    }
    static int[] join(int[] a,int[] b){int[] r=Arrays.copyOf(a,a.length+b.length);System.arraycopy(b,0,r,a.length,b.length);return r;}
    static Tensor select(Tensor t,int[] ids){
        checked(t,1,TOKENS,D);float[] r=new float[ids.length*D];
        for(int i=0;i<ids.length;i++)System.arraycopy(t.values(),ids[i]*D,r,i*D,D);
        return tensor(r,1,ids.length,D);
    }
    static Tensor concat(Tensor g,Tensor x,int ng,int nx){
        float[] a=Arrays.copyOf(g.values(),(ng+nx)*D);System.arraycopy(x.values(),0,a,ng*D,nx*D);return tensor(a,1,ng+nx,D);
    }
    static Tensor personPart(Tensor t,int ng,int nx){
        return tensor(Arrays.copyOfRange(t.values(),ng*D,(ng+nx)*D),1,nx,D);
    }
    static float schedule(int i,int steps){
        double t=(double)i/steps,s=Math.exp(-1.5);
        return (float)(s*t/(1-t+s*t));
    }
    static float[] unpack(Tensor t,int[] ix){
        checked(t,1,ix.length,OUT);float[] result=new float[3*PIXELS];
        for(int j=0;j<ix.length;j++)for(int c=0;c<3;c++)for(int y=0;y<P;y++)for(int x=0;x<P;x++)
            result[c*PIXELS+(ix[j]/GW*P+y)*W+ix[j]%GW*P+x]=t.values()[j*OUT+c*P*P+y*P+x];
        return result;
    }
    // The original patch convolution has kernel=stride=12 and no padding.
    // Place the *same* selected patches in a smaller raster, leaving rotary
    // coordinates untouched. Only the unused output rows are omitted.
    static Tensor packEmbedding(float[] input,int channels,int[] ids){
        if(channels<1||input.length!=channels*PIXELS||ids.length<1||ids.length>TOKENS)
            throw new IllegalArgumentException("Embedding input shape");
        int rows=(ids.length+GW-1)/GW,h=rows*P,plane=h*W;
        float[] packed=new float[channels*plane];int previous=-1;
        for(int i=0;i<ids.length;i++){
            int id=ids[i];if(id<=previous||id>=TOKENS)throw new IllegalArgumentException("Token indices");
            previous=id;
            int y=(id/GW)*P,x=(id%GW)*P,dy=(i/GW)*P,dx=(i%GW)*P;
            for(int c=0;c<channels;c++)for(int k=0;k<P;k++)
                System.arraycopy(input,c*PIXELS+(y+k)*W+x,packed,c*plane+(dy+k)*W+dx,P);
        }
        return tensor(packed,1,channels,h,W);
    }
    static Tensor compactOutput(Tensor full,int count){
        int packed=((count+GW-1)/GW)*GW;
        checked(full,1,packed,D);
        return packed==count?full:tensor(Arrays.copyOf(full.values(),count*D),1,count,D);
    }
    // Both guidance paths reuse one session. Full fallback stays unchanged.
    private Tensor embedding(Session s,float[] input,int channels,int[] ids)throws Exception{
        boolean compact=backend.compactEmbeddings();
        Tensor[] t=s.run(Map.of("input",compact?packEmbedding(input,channels,ids):tensor(input,1,channels,H,W)));
        if(t.length!=1)throw new IllegalArgumentException("Embedding output count");
        return compact?compactOutput(t[0],ids.length):select(t[0],ids);
    }
    static float[] makePersonInput(float[] x,Input in,boolean cond){
        float[] a=new float[7*PIXELS];System.arraycopy(x,0,a,0,3*PIXELS);
        if(cond){System.arraycopy(in.condition(),0,a,3*PIXELS,3*PIXELS);System.arraycopy(in.pose(),0,a,6*PIXELS,PIXELS);}
        return a;
    }
    static float[] makeGarmentInput(Input in,boolean cond){
        float[] a=new float[4*PIXELS];
        if(cond){System.arraycopy(in.garment(),0,a,0,3*PIXELS);Arrays.fill(a,3*PIXELS,4*PIXELS,-1f);}
        return a;
    }
    // PRNG seed is deliberately replaceable for numeric parity fixtures.
    public float[] render(Input in,long seed,BooleanSupplier stopped,IntConsumer progress)throws Exception{
        Random rnd=new Random(seed);float[] noise=new float[3*PIXELS];
        for(int i=0;i<noise.length;i++)noise[i]=(float)rnd.nextGaussian();
        return renderWithNoise(in,noise,stopped,progress);
    }
    public float[] renderDetailed(Input in,long seed,BooleanSupplier stopped,BlockProgress blocks)throws Exception{
        Random rnd=new Random(seed);float[] noise=new float[3*PIXELS];
        for(int i=0;i<noise.length;i++)noise[i]=(float)rnd.nextGaussian();
        return renderWithNoise(in,noise,stopped,step->{},blocks);
    }
    public float[] renderWithNoise(Input in,float[] noise,BooleanSupplier stopped,IntConsumer progress)throws Exception{
        return renderWithNoise(in,noise,stopped,progress,(step,done)->{});
    }
    static float[] initial(Input in,float[] noise,Profile profile){
        if(profile.start==0)return noise.clone();
        if(in.registeredSeed()==null)throw new IllegalArgumentException("Keine sichere Stoffform für die schnelle KI");
        float[] x=new float[noise.length];
        for(int k=0;k<x.length;k++){float m=in.editMask()[k%PIXELS],start=profile.start;
            x[k]=(1-start)*noise[k]+start*(in.registeredSeed()[k]*m+in.original()[k]*(1-m));}
        return x;
    }
    private float[] renderWithNoise(Input in,float[] noise,BooleanSupplier stopped,IntConsumer progress,BlockProgress blocks)throws Exception{
        if(noise.length!=3*PIXELS)throw new IllegalArgumentException("Noise shape");
        for(float v:noise)if(!Float.isFinite(v))throw new IllegalArgumentException("Invalid noise");
        cancel(stopped);
        float[] x=initial(in,noise,profile);
        int[] ix=personTokens(in.editMask()),ig=profile==Profile.REFINE?garmentTokensAdaptive(in.garmentAlpha(),in.garment()):garmentTokens(in.garmentAlpha());
        lastPersonTokens=ix.length;lastGarmentTokens=ig.length;
        int nx=ix.length,ng=ig.length;
        Tensor xp=rotary(ix),pe=rotary(join(ig,ix));
        Tensor[] g=new Tensor[2];
        try(Session s=backend.open("embed_garment")){
            g[0]=embedding(s,makeGarmentInput(in,true),4,ig);
            cancel(stopped);
            if(profile.guided>0)g[1]=embedding(s,makeGarmentInput(in,false),4,ig);
        }
        cancel(stopped);
        Tensor[][] vectors=backend.categorySchedule(in.category(),profile,stopped);
        if(vectors.length!=profile.steps)throw new IllegalArgumentException("Category schedule");
        float[][] personInputs={makePersonInput(x,in,true),profile.guided>0?makePersonInput(x,in,false):null};
        for(int step=0;step<profile.steps;step++){
            cancel(stopped);int paths=step<profile.guided?2:1;
            float t0=profile.time(step),t1=profile.time(step+1);
            State[] state=new State[paths];
            Tensor[] vx=new Tensor[paths];
            try(Session s=backend.open("embed_person")){
                for(int j=0;j<paths;j++){
                    cancel(stopped);
                    System.arraycopy(x,0,personInputs[j],0,3*PIXELS);
                    vx[j]=embedding(s,personInputs[j],7,ix);
                }
            }
            if(vectors[step].length!=paths)throw new IllegalArgumentException("Category paths");
            for(int j=0;j<paths;j++){
                cancel(stopped);
                Tensor vec=checked(vectors[step][j],1,D);
                state[j]=new State(vx[j],g[j],vec);
            }
            for(int i=0;i<4;i++){cancel(stopped);try(Session s=backend.open("patch"+i)){
                for(int j=0;j<paths;j++){State a=state[j];Tensor[] r=s.run(Map.of("x",a.x(),"vec",a.vec(),"pe",xp));
                    if(r.length!=1)throw new IllegalArgumentException("Patch output count");
                    state[j]=new State(checked(r[0],1,nx,D),a.g(),a.vec());}
            }blocks.completed(step+1,profile.completedUnits(step,i+1));}
            for(int i=0;i<8;i++){cancel(stopped);try(Session s=backend.open("double"+i)){
                for(int j=0;j<paths;j++){State a=state[j];Tensor[] r=s.run(Map.of("img",a.x(),"txt",a.g(),"vec",a.vec(),"pe",pe));
                    if(r.length!=2)throw new IllegalArgumentException("Double output count");
                    state[j]=new State(checked(r[0],1,nx,D),checked(r[1],1,ng,D),a.vec());}
            }blocks.completed(step+1,profile.completedUnits(step,4+i+1));}
            for(int j=0;j<paths;j++){State a=state[j];state[j]=new State(concat(a.g(),a.x(),ng,nx),null,a.vec());}
            for(int i=0;i<16;i++){cancel(stopped);try(Session s=backend.open("single"+i)){
                for(int j=0;j<paths;j++){State a=state[j];Tensor[] r=s.run(Map.of("x",a.x(),"vec",a.vec(),"pe",pe));
                    if(r.length!=1)throw new IllegalArgumentException("Single output count");
                    state[j]=new State(checked(r[0],1,ng+nx,D),null,a.vec());}
            }blocks.completed(step+1,profile.completedUnits(step,12+i+1));}
            float[][] v=new float[paths][];
            cancel(stopped);try(Session s=backend.open("final")){
                for(int j=0;j<paths;j++){State a=state[j];Tensor[] r=s.run(Map.of("x",personPart(a.x(),ng,nx),"vec",a.vec()));
                    if(r.length!=1)throw new IllegalArgumentException("Final output count");
                    v[j]=unpack(r[0],ix);}
            }
            for(int k=0;k<x.length;k++){
                float m=in.editMask()[k%PIXELS],flow=paths==1?v[0][k]:v[1][k]+1.5f*(v[0][k]-v[1][k]);
                x[k]=(x[k]+(t1-t0)*flow)*m+((1-t1)*noise[k]+t1*in.original()[k])*(1-m);
            }
            blocks.completed(step+1,profile.completedUnits(step,BLOCKS));
            progress.accept(step+1);
        }
        // Hard guarantee: cells completely outside the edit mask retain the
        // original values; output conversion uses lossless encoding later.
        for(int k=0;k<x.length;k++){float m=in.editMask()[k%PIXELS];x[k]=m==0?in.original()[k]:Math.max(-1,Math.min(1,x[k]))*m+in.original()[k]*(1-m);}
        return x;
    }
}

