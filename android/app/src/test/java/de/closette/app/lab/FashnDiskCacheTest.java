package de.closette.app.lab;
import org.junit.Test;
import org.junit.Rule;
import org.junit.rules.TemporaryFolder;
import java.io.File;
import java.io.RandomAccessFile;
import static org.junit.Assert.*;
public class FashnDiskCacheTest {
    @Rule public TemporaryFolder temp=new TemporaryFolder();
    @Test public void exactProfileAndInputKeyRoundTripAcrossInstances()throws Exception{
        File dir=temp.newFolder();int[] pix={0x00000000,0x7f123456,0xffffffff,0xff000003};
        FashnDiskCache c=new FashnDiskCache(dir);c.put("HD:person:garment",new MirrorTryOn.Image(2,2,pix));
        FashnDiskCache restored=new FashnDiskCache(dir);
        assertArrayEquals(pix,restored.get("HD:person:garment").pixels);
        assertNull(restored.get("MOBILE:person:garment"));assertNull(restored.get("HD:different:garment"));
        restored.clear();assertNull(new FashnDiskCache(dir).get("HD:person:garment"));
    }
    @Test public void corruptedFileRejected()throws Exception{
        File dir=temp.newFolder();FashnDiskCache c=new FashnDiskCache(dir);
        c.put("a",new MirrorTryOn.Image(1,1,new int[]{0xffaabbcc}));
        try(RandomAccessFile f=new RandomAccessFile(dir.listFiles()[0],"rw")){f.seek(12);f.writeInt(7);}
        assertNull(c.get("a"));assertEquals(0,dir.listFiles().length);
    }
    @Test public void boundedEntryCount()throws Exception{
        File dir=temp.newFolder();FashnDiskCache c=new FashnDiskCache(dir);
        for(int i=0;i<20;i++)c.put("key"+i,new MirrorTryOn.Image(1,1,new int[]{i}));
        assertTrue(dir.listFiles().length<=8);
    }
}
