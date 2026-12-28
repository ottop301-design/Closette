package de.closette.app.lab;
import org.junit.Test;
import java.util.Arrays;
import static org.junit.Assert.*;
import static de.closette.app.lab.FashnSamplingCore.*;
public class FashnSamplingCoreTest {
    @Test public void progressWeightsGuidedAndUnguidedStepsAndReachesExactTotal(){
        assertEquals(435,WORK_UNITS);int prev=0;
        for(int step=0;step<STEPS;step++){
            assertEquals(prev,completedUnits(step,0));
            for(int block=1;block<=BLOCKS;block++){
                int next=completedUnits(step,block);
                assertEquals(step<GUIDED?2:1,next-prev);prev=next;
            }
        }
        assertEquals(WORK_UNITS,prev);
    }
    @Test public void mobileScheduleActuallyReducesModelWorkWithoutChangingHd(){
        assertEquals(435,Profile.HD.workUnits());assertEquals(261,Profile.MOBILE.workUnits());
        for(Profile profile:Profile.values()){
            int prev=0;
            for(int step=0;step<profile.steps;step++){
                assertEquals(prev,profile.completedUnits(step,0));
                for(int b=1;b<=BLOCKS;b++){int n=profile.completedUnits(step,b);assertEquals(step<profile.guided?2:1,n-prev);prev=n;}
            }
            assertEquals(profile.workUnits(),prev);
        }
        assertEquals(Profile.MOBILE,Profile.parse("mobile"));
    }
    @Test public void mobileCategoryScheduleRunsNineRealPasses()throws Exception{
        int[] calls={0};Backend b=new Backend(){
            public Session open(String n){throw new AssertionError();}
            public Tensor category(float t,int c){
                int call=calls[0]++,step=call<6?call/2:call-3;
                assertEquals(schedule(step,6),t,0);
                assertEquals(call<6&&call%2==1?0:1,c);return tensor(new float[D],1,D);
            }
        };
        Tensor[][] result=b.categorySchedule(1,Profile.MOBILE,()->false);
        assertEquals(9,calls[0]);assertEquals(6,result.length);
    }
    @Test public void guidanceEmbeddingsShareOneSessionWithoutSkippingEitherRun()throws Exception{
        int[] opens={0},runs={0},closes={0};Tensor zero=tensor(new float[TOKENS*D],1,TOKENS,D);
        FashnSamplingCore core=new FashnSamplingCore(new Backend(){
            public Session open(String name){
                assertEquals("embed_garment",name);opens[0]++;
                return new Session(){
                    public Tensor[] run(java.util.Map<String,Tensor> in){
                        assertEquals(runs[0]==0?-1f:0f,in.get("input").values()[3*PIXELS],0);
                        runs[0]++;return new Tensor[]{zero};
                    }
                    public void close(){closes[0]++;}
                };
            }
            public Tensor category(float t,int c){throw new AssertionError("Should stop before category");}
        });
        float[] mask=new float[PIXELS];
        for(int y=48;y<96;y++)for(int x=60;x<108;x++)mask[y*W+x]=1;
        Input input=new Input(new float[3*PIXELS],new float[3*PIXELS],new float[PIXELS],new float[3*PIXELS],mask,mask,1);
        try{core.renderDetailed(input,42,()->runs[0]>=2,(step,done)->fail("Should stop before model blocks"));fail("Expected cancellation");}
        catch(InterruptedException expected){assertEquals(1,opens[0]);assertEquals(2,runs[0]);assertEquals(1,closes[0]);}
    }
    @Test public void compactEmbeddingsPreserveSelectedPixelsAndOriginalOrder(){
        int channels=2;float[] input=new float[channels*PIXELS];for(int i=0;i<input.length;i++)input[i]=i+1;
        int[] ids=new int[50];for(int i=0;i<ids.length;i++)ids[i]=i*17;
        Tensor packed=packEmbedding(input,channels,ids);assertArrayEquals(new long[]{1,2,24,576},packed.shape());
        int plane=24*W;
        for(int i=0;i<ids.length;i++)for(int c=0;c<channels;c++)for(int y=0;y<P;y++)for(int x=0;x<P;x++)
            assertEquals(input[c*PIXELS+(ids[i]/GW*P+y)*W+ids[i]%GW*P+x],packed.values()[c*plane+(i/GW*P+y)*W+i%GW*P+x],0);
        // Padding is ignored, never used as a model token.
        assertEquals(0,packed.values()[P*W+2*P],0);
        float[] rows=new float[96*D];for(int i=0;i<rows.length;i++)rows[i]=i;
        Tensor selected=compactOutput(tensor(rows,1,96,D),ids.length);
        assertArrayEquals(new long[]{1,50,D},selected.shape());
        assertEquals(rows[50*D-1],selected.values()[selected.values().length-1],0);
    }
    @Test public void timeCategoryScheduleRetainsEachGuidedPath()throws Exception{
        int[] calls={0};
        Backend b=new Backend(){
            public Session open(String n){throw new AssertionError();}
            public Tensor category(float t,int c){int call=calls[0]++;int step=call<10?call/2:call-5;assertEquals(schedule(step,STEPS),t,0);assertEquals(call<10&&call%2==1?0:3,c);return tensor(new float[D],1,D);}
        };
        Tensor[][] output=b.categorySchedule(3,()->false);
        assertEquals(15,calls[0]);assertEquals(STEPS,output.length);
        for(int i=0;i<STEPS;i++)assertEquals(i<GUIDED?2:1,output[i].length);
    }
    @Test public void scheduleIsMonotonicAndExactAtEndpoints(){
        assertEquals(0,schedule(0,10),0);assertEquals(1,schedule(10,10),0);
        for(int i=1;i<=10;i++)assertTrue(schedule(i,10)>schedule(i-1,10));
    }
    @Test public void rotaryPositionsUseExistingGrid(){
        Tensor t=rotary(new int[]{0,48,1});
        assertArrayEquals(new long[]{1,1,3,64,2,2},t.shape());
        assertEquals(1,t.values()[0],0);
        assertEquals((float)Math.cos(1),t.values()[64*4+8*4],1e-6);
        assertEquals((float)Math.cos(1),t.values()[2*64*4+36*4],1e-6);
    }
    @Test public void unpackKeepsCorrectChannelsAndPixelPosition(){
        float[] a=new float[OUT];a[0]=.4f;a[P*P+3]=.8f;
        float[] v=unpack(tensor(a,1,1,OUT),new int[]{GW+2});
        assertEquals(.4f,v[P*W+2*P],0);
        assertEquals(.8f,v[PIXELS+P*W+2*P+3],0);
        assertEquals(0,v[0],0);
    }
    @Test public void personTokensRetainAllEditPatches(){
        float[] m=new float[PIXELS];
        for(int y=48;y<96;y++)for(int x=60;x<108;x++)m[y*W+x]=1;
        int[] ids=personTokens(m);
        for(int y=4;y<8;y++)for(int x=5;x<9;x++)assertTrue(Arrays.binarySearch(ids,y*GW+x)>=0);
    }
    @Test(expected=IllegalArgumentException.class)public void emptyGarmentRejected(){garmentTokens(new float[PIXELS]);}
    @Test(expected=InterruptedException.class)public void stopBeforeModelLoad()throws Exception{
        FashnSamplingCore s=new FashnSamplingCore(new Backend(){
            public Session open(String n){throw new AssertionError("Should not load");}
            public Tensor category(float t,int c){throw new AssertionError("Should not load");}
        });
        s.renderWithNoise(new Input(new float[3*PIXELS],new float[3*PIXELS],new float[PIXELS],new float[3*PIXELS],new float[PIXELS],new float[PIXELS],1),new float[3*PIXELS],()->true,i->{});
    }

    @Test public void refinementUsesThreeConditionalStepsAndStartsOnRegisteredTrajectory()throws Exception{
        Profile pr=Profile.REFINE;
        assertEquals(87,pr.workUnits());assertEquals(.60f,pr.time(0),0);
        assertEquals(.7333333f,pr.time(1),1e-6);assertEquals(1f,pr.time(3),0);
        int[] calls={0};
        Backend b=new Backend(){
            public Session open(String n){throw new AssertionError();}
            public Tensor category(float t,int c){assertEquals(pr.time(calls[0]++),t,0);assertEquals(1,c);return tensor(new float[D],1,D);}
        };
        assertEquals(3,b.categorySchedule(1,pr,()->false).length);assertEquals(3,calls[0]);
        float[] original=new float[3*PIXELS],seed=new float[3*PIXELS],noise=new float[3*PIXELS],mask=new float[PIXELS];
        Arrays.fill(original,.4f);Arrays.fill(seed,-.5f);Arrays.fill(noise,.25f);mask[20]=1;
        var in=new Input(original,original,new float[PIXELS],original,mask,mask,1,seed);
        float[] x=initial(in,noise,pr);assertEquals(.34f,x[0],1e-6);assertEquals(-.2f,x[20],1e-6);
        assertEquals(.25f,initial(in,noise,Profile.MOBILE)[0],0); // legacy start stays noise
    }
    @Test(expected=IllegalArgumentException.class) public void refineWithoutSeedNeverStartsModel()throws Exception{
        FashnSamplingCore core=new FashnSamplingCore(new Backend(){
            public Session open(String n){throw new AssertionError("Model must not open");}
            public Tensor category(float t,int c){throw new AssertionError();}
        },Profile.REFINE);
        core.renderDetailed(new Input(new float[3*PIXELS],new float[3*PIXELS],new float[PIXELS],new float[3*PIXELS],new float[PIXELS],new float[PIXELS],1),42,()->false,(s,d)->{});
    }
}
