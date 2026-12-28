package de.closette.app.lab;

import java.util.Arrays;
import java.util.Map;
import static de.closette.app.lab.FashnSamplingCore.*;

/** Pure Java integration-contract smoke test. Never loads or runs model weights. */
public final class SamplerSmoke {
    static void require(boolean v,String msg){if(!v)throw new AssertionError(msg);}
    static final class FakeBackend implements Backend {
        int opened,active,maximum,completed,runs;
        public Tensor category(float t,int c){require(active==0,"session still open");require(t>=0&&t<=1&&c>=0&&c<=3,"category");return tensor(new float[D],1,D);}
        public Session open(String name){
            require(active==0,"simultaneous sessions");opened++;active++;maximum=Math.max(maximum,active);
            return new Session(){
                boolean closed;
                public Tensor[] run(Map<String,Tensor> in){
                    require(!closed,"closed session");runs++;
                    if(name.startsWith("embed_"))return new Tensor[]{tensor(new float[TOKENS*D],1,TOKENS,D)};
                    if(name.startsWith("double"))return new Tensor[]{in.get("img"),in.get("txt")};
                    if(name.equals("final")){int n=(int)in.get("x").shape()[1];return new Tensor[]{tensor(new float[n*OUT],1,n,OUT)};}
                    return new Tensor[]{in.get("x")};
                }
                public void close(){require(!closed,"double close");closed=true;active--;completed++;}
            };
        }
    }
    public static void main(String[] args)throws Exception{
        float[] original=new float[3*PIXELS],condition=new float[3*PIXELS],pose=new float[PIXELS],garment=new float[3*PIXELS],alpha=new float[PIXELS],mask=new float[PIXELS];
        Arrays.fill(original,.37f);
        for(int y=48;y<96;y++)for(int x=60;x<108;x++){alpha[y*W+x]=1;mask[y*W+x]=1;}
        Input in=new Input(original,condition,pose,garment,alpha,mask,1);
        FakeBackend b=new FakeBackend();FashnSamplingCore core=new FashnSamplingCore(b);
        int[] p={0};
        float[] out=core.renderWithNoise(in,new float[3*PIXELS],()->false,i->{require(i==p[0]+1,"progress");p[0]=i;});
        require(b.maximum==1&&b.active==0&&b.opened==b.completed,"session budget");
        require(p[0]==10&&b.opened==301,"all steps and shared embedding sessions"); // 29*10 + 10 person sessions + 1 garment session
        require(b.runs==452,"all guidance and embedding passes retained"); // 29*15 + 15 person runs + 2 garment runs
        for(int i=0;i<out.length;i++)require(out[i]==(mask[i%PIXELS]==0?.37f:0f),"mask projection");
        FakeBackend mobile=new FakeBackend();FashnSamplingCore fast=new FashnSamplingCore(mobile,Profile.MOBILE);
        int[] mobileProgress={0};
        float[] mobileOut=fast.renderWithNoise(in,new float[3*PIXELS],()->false,i->{require(i==mobileProgress[0]+1,"mobile progress");mobileProgress[0]=i;});
        require(mobile.maximum==1&&mobile.active==0&&mobile.opened==mobile.completed,"mobile session budget");
        require(mobileProgress[0]==6&&mobile.opened==181,"six steps and shared embedding sessions"); // 29*6+6+1
        require(mobile.runs==272,"all mobile guidance and embedding passes"); // 29*9+9+2
        for(int i=0;i<mobileOut.length;i++)require(mobileOut[i]==(mask[i%PIXELS]==0?.37f:0f),"mobile mask projection");
        float[] seed=new float[3*PIXELS];Arrays.fill(seed,-.5f);
        Input seeded=new Input(original,condition,pose,garment,alpha,mask,1,seed);
        FakeBackend warm=new FakeBackend();FashnSamplingCore refined=new FashnSamplingCore(warm,Profile.REFINE);int[] wp={0};
        float[] wr=refined.renderWithNoise(seeded,new float[3*PIXELS],()->false,i->{require(i==wp[0]+1,"refine progress");wp[0]=i;});
        require(warm.maximum==1&&warm.active==0&&warm.opened==warm.completed,"refine session budget");
        require(wp[0]==3&&warm.opened==91&&warm.runs==91,"three real passes, no unconditional run");
        for(int i=0;i<wr.length;i++)require(wr[i]==(mask[i%PIXELS]==0?.37f:-.3f),"refine seed and mask projection");
        int before=b.opened;
        try{core.renderWithNoise(in,new float[3*PIXELS],()->true,i->{});throw new AssertionError("not cancelled");}
        catch(InterruptedException expected){require(b.opened==before,"no session opened on cancellation");}
        System.out.println("PASS: 10/6/3 sampling steps, one active fake session, exact non-edit pixels, cancellation");
    }
}
