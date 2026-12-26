package de.closette.app.lab;
import org.junit.Test;
import java.util.Arrays;
import static org.junit.Assert.*;

public class MirrorTryOnTest {
    @Test public void preserveOtherGarmentsFaceHandsAndBackground(){
        int w=30,h=30,n=w*h;int[] original=new int[n],candidate=new int[n],old=new int[n],next=new int[n];Arrays.fill(original,0xffdddddd);Arrays.fill(candidate,0xff222222);
        for(int y=3;y<9;y++)for(int x=10;x<20;x++)old[y*w+x]=next[y*w+x]=1;
        for(int y=10;y<20;y++)for(int x=7;x<23;x++)old[y*w+x]=next[y*w+x]=3;
        for(int y=21;y<28;y++)for(int x=8;x<22;x++)old[y*w+x]=6;
        old[18*w+23]=13;next[18*w+23]=3;next[21*w+14]=3;next[12*w+6]=3;
        int[] out=MirrorTryOn.protect(original,candidate,old,next,w,h);
        assertNotEquals(original[15*w+15],out[15*w+15]);for(int i=0;i<n;i++)if(old[i]!=3)assertEquals("Protected pixel "+i,original[i],out[i]);
    }
    @Test(expected=IllegalArgumentException.class) public void rejectDisconnectedGarment(){
        int w=30,h=30;int[] src=new int[w*h],old=new int[w*h],next=new int[w*h];for(int y=3;y<10;y++)for(int x=3;x<10;x++)old[y*w+x]=3;for(int y=20;y<29;y++)for(int x=20;x<29;x++)next[y*w+x]=3;MirrorTryOn.protect(src,src,old,next,w,h);
    }
    @Test public void letterboxKeepsAspect(){MirrorTryOn.Fit f=new MirrorTryOn.Fit(400,200,192,256);assertEquals(192,f.w);assertEquals(96,f.h);assertEquals(80,f.y);int[] im=new int[400*200];Arrays.fill(im,0xff112233);int[] p=MirrorTryOn.fit(im,400,200,192,256,f,0xffffffff,false);assertEquals(0xffffffff,p[0]);assertEquals(0xff112233,p[100*192+50]);}
    @Test public void darkRimDoesNotChangeInteriorOrLightShirt(){int w=100,h=100,n=w*h;int[] c=new int[n],a=new int[n],b=new int[n];Arrays.fill(c,0xffeeeeee);for(int y=20;y<80;y++)for(int x=20;x<80;x++){int i=y*w+x;a[i]=b[i]=3;c[i]=0xff333333;}int edge=40*w+20,logo=50*w+50;c[edge]=0xffeeeeee;c[logo]=0xffeeeeee;int[] d=MirrorTryOn.cleanDarkEdge(c,a,b,w,h,50);assertEquals(0xff333333,d[edge]);assertEquals(0xffeeeeee,d[logo]);assertArrayEquals(c,MirrorTryOn.cleanDarkEdge(c,a,b,w,h,180));}
    @Test public void cacheUsesImageContentAndClears()throws Exception{PreviewCache c=new PreviewCache();MirrorTryOn.Image a=new MirrorTryOn.Image(1,1,new int[]{0xff111111}),b=new MirrorTryOn.Image(1,1,new int[]{0xff111112});String key=PreviewCache.fingerprint(a);assertNotEquals(key,PreviewCache.fingerprint(b));c.put(key,a);assertSame(a,c.get(key));for(int i=0;i<6;i++)c.put("item"+i,b);assertNull(c.get(key));c.clear();assertNull(c.get("item5"));}
}
