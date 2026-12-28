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
}
