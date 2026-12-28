package de.closette.app.lab;
import org.junit.Test;
import static org.junit.Assert.*;
public class FashnPrefixCacheTest {
    @Test public void onlyExactPrefixIsReusedAndClearRemovesIt(){
        FashnPrefixCache c=new FashnPrefixCache();
        MirrorTryOn.Image im=new MirrorTryOn.Image(8,8,new int[64]);int[] labels=new int[64],original=new int[64];
        assertTrue(c.put("person:front:pose:pants1",im,labels,original));
        assertNull(c.get("person:back:pose:pants1"));
        assertNull(c.get("person:front:pose:pants2"));
        assertSame(im,c.get("person:front:pose:pants1").image());
        assertSame(labels,c.get("person:front:pose:pants1").labels());
        c.clear();assertNull(c.get("person:front:pose:pants1"));
    }
    @Test public void maximumIsBoundedAndOnlyOneEntryRetained(){
        FashnPrefixCache c=new FashnPrefixCache();
        assertTrue(c.put("old",new MirrorTryOn.Image(8,8,new int[64]),new int[64],new int[64]));
        assertFalse(c.put("large",new MirrorTryOn.Image(1200,1200,new int[1440000]),new int[1440000],new int[1440000]));
        assertNull(c.get("old"));assertNull(c.get("large"));
    }
}
