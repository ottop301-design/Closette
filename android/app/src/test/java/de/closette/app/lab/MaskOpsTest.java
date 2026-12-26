package de.closette.app.lab;
import org.junit.Test;
import static org.junit.Assert.*;
import java.util.Arrays;

public class MaskOpsTest {
    @Test public void labelRunsDoNotOverflow(){
        int[] ids=new int[65600];Arrays.fill(ids,65536,65600,3);
        assertArrayEquals(new byte[]{0,(byte)255,(byte)255,0,0,1,3,0,64},MaskOps.encodeRuns(ids));
    }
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

    @Test public void visibleJacketAndTopAreSeparate(){
        int w=32,h=32;int[] rgb=new int[w*h],map=new int[w*h];boolean[] coat=new boolean[w*h],shirt=new boolean[w*h];
        for(int y=5;y<20;y++)for(int x=4;x<28;x++){int pos=y*w+x;map[pos]=3;rgb[pos]=0xffbbbbbb;if(x<13||x>=20)coat[pos]=true;else shirt[pos]=true;}
        java.util.List<MaskOps.Proposal> result=MaskOps.proposals(rgb,map,w,h,java.util.Arrays.asList(
            new MaskOps.Instance("long_sleeve_outwear",.9f,coat),new MaskOps.Instance("short_sleeve_top",.9f,shirt)));
        assertEquals(2,result.size());
        assertEquals("Jacke / Mantel",result.get(0).name);assertEquals("Oberteil",result.get(1).name);
        assertEquals(24*15,result.get(0).part.count+result.get(1).part.count);
    }
}
