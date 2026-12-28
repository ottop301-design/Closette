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
        assertArrayEquals(labels,c.get("person:front:pose:pants1").labels());
        c.clear();assertNull(c.get("person:front:pose:pants1"));
    }
    @Test public void maximumIsBoundedAndOnlyOneEntryRetained(){
        FashnPrefixCache c=new FashnPrefixCache();
        assertTrue(c.put("old",new MirrorTryOn.Image(8,8,new int[64]),new int[64],new int[64]));
        int n=1200*900;int[] labels=new int[n],original=new int[n];
        labels[n-1]=6;original[n-1]=16;
        assertTrue(c.put("large",new MirrorTryOn.Image(900,1200,new int[n]),labels,original));
        assertNull(c.get("old"));assertEquals(6,c.get("large").labels()[n-1]);assertEquals(16,c.get("large").originalLabels()[n-1]);
        // Original arrays can be changed without corrupting cached labels.
        labels[n-1]=3;assertEquals(6,c.get("large").labels()[n-1]);
        int max=1200*1200;
        assertTrue(6L*max<=FashnPrefixCache.LIMIT);
        assertTrue(c.put("max",new MirrorTryOn.Image(1200,1200,new int[max]),new int[max],new int[max]));
        assertNull(c.get("large"));assertNotNull(c.get("max"));
    }
}
