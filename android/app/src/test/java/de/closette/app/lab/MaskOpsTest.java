package de.closette.app.lab;
import org.junit.Test;
import static org.junit.Assert.*;
import java.util.Arrays;

public class MaskOpsTest {
    @Test public void actualBilinearBeforeArgmax(){
        float[][][] x={{{4,0},{4,0}},{{0,4},{0,4}}};
        int[] m=MaskOps.labels(x,new int[]{3,6},4,2);
        assertArrayEquals(new int[]{3,3,6,6,3,3,6,6},m);
    }
    @Test public void extractionDoesNotKeepHandsOrOtherClothing(){
        int w=12,h=12;int[] source=new int[w*h],map=new int[w*h];Arrays.fill(source,0xffabcdef);
        for(int y=1;y<8;y++)for(int x=1;x<8;x++)map[y*w+x]=3;
        map[3*w+3]=13;map[4*w+4]=6;
        MaskOps.Part p=MaskOps.extract(source,map,w,h,3);
        assertNotNull(p);assertEquals(47,p.count);assertEquals(7,p.width);assertEquals(0,p.pixels[2*7+2]);assertEquals(0,p.pixels[3*7+3]);
        assertEquals(0xffabcdef,p.pixels[0]);
    }
    @Test public void tinyGarmentIsRejected(){
        assertNull(MaskOps.extract(new int[100],new int[100],10,10,3));
    }
    @Test public void invalidModelInputRejected() throws Exception {
        java.io.File dir=java.nio.file.Files.createTempDirectory("closette-test").toFile();
        VerifiedModelStore s=new VerifiedModelStore(dir);
        try{try{s.importFile(new java.io.ByteArrayInputStream(new byte[]{1,2,3}));fail();}catch(java.io.IOException expected){}
            assertEquals(0,dir.list().length);assertFalse(s.present(VerifiedModelStore.Model.FASHN_PARSER));
        } finally {s.clear();dir.delete();}
    }
}
