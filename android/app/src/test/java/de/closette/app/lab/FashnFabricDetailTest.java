package de.closette.app.lab;

import org.junit.Test;
import java.util.Arrays;
import static org.junit.Assert.*;

public class FashnFabricDetailTest {
    @Test public void detailChangesOnlyInteriorFabricAndNeverPastBoundedStrength(){
        int w=100,h=100,n=w*h;
        int[] generated=new int[n],source=new int[n],old=new int[n],labels=new int[n];
        float[] mask=new float[n];Arrays.fill(generated,0xff444444);
        for(int y=10;y<90;y++)for(int x=10;x<90;x++){
            int i=y*w+x;mask[i]=1;labels[i]=3;old[i]=16;
            int c=((x/3)%2==0?83:53);source[i]=0xff000000|c<<16|c<<8|c;
        }
        // Explicit identity protection even if the new parser mislabels it.
        old[50*w+50]=13;
        var g=new MirrorTryOn.Image(w,h,generated);var p=new FashnPhotoPrepare.Prepared(null,null,mask,old,1,null,255,new MirrorTryOn.Image(w,h,source));
        var out=FashnFabricDetail.finish(g,p,labels);
        assertNotSame(g,out);
        int changed=0;
        for(int i=0;i<n;i++){
            int x=i%w,y=i/w;
            if(out.pixels[i]!=generated[i])changed++;
            if(labels[i]!=3||old[i]==13||x<20||x>=80||y<20||y>=80)assertEquals(generated[i],out.pixels[i]);
            assertEquals(generated[i]>>>24,out.pixels[i]>>>24);
            assertTrue(FashnPhotoPrepare.rgbDistance(generated[i],out.pixels[i])<=12);
        }
        assertTrue(changed>100);
        // Original in-memory image remains immutable.
        assertEquals(0xff444444,g.pixels[40*w+40]);
    }
    @Test public void absentRegistrationLeavesImageUntouched(){
        var g=new MirrorTryOn.Image(10,10,new int[100]);
        var p=new FashnPhotoPrepare.Prepared(null,null,new float[100],new int[100],1,null,255,null);
        assertSame(g,FashnFabricDetail.finish(g,p,new int[100]));
    }
}
