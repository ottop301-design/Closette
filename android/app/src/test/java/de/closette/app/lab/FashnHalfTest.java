package de.closette.app.lab;
import org.junit.Test;
import static org.junit.Assert.*;
public class FashnHalfTest {
    @Test public void knownValues(){
        assertEquals(0x3c00,FashnHalf.fromBf16(0x3f80));
        assertEquals(0xbc00,FashnHalf.fromBf16(0xbf80));
        assertEquals(0x0400,FashnHalf.fromBf16(0x3880));
        assertEquals(0x0200,FashnHalf.fromBf16(0x3800));
        assertEquals(0x0001,FashnHalf.fromBf16(0x3380));
        assertEquals(0x0000,FashnHalf.fromBf16(0x3300));
        assertEquals(0x0001,FashnHalf.fromBf16(0x3301));
    }
    @Test(expected=IllegalArgumentException.class)public void infinityRejected(){FashnHalf.fromBf16(0x7f80);}
}
