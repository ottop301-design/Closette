package de.closette.app.lab;

import java.security.MessageDigest;
import java.nio.ByteBuffer;
import java.util.LinkedHashMap;
import java.util.Map;

/** Session-only image cache. Called from one worker; cleared on person/model change. */
public final class PreviewCache {
    private static final long LIMIT=24L*1024*1024;
    private static final int COUNT=6;
    private final LinkedHashMap<String,MirrorTryOn.Image> data=new LinkedHashMap<>(8,.75f,true);
    private long size;
    public static String fingerprint(MirrorTryOn.Image im)throws Exception{
        MessageDigest sha=MessageDigest.getInstance("SHA-256");ByteBuffer buf=ByteBuffer.allocate(8192);buf.putInt(im.w).putInt(im.h);
        for(int p:im.pixels){if(buf.remaining()<4){sha.update(buf.array(),0,buf.position());buf.clear();}buf.putInt(p);}sha.update(buf.array(),0,buf.position());
        byte[] digest=sha.digest();char[] hex="0123456789abcdef".toCharArray(),out=new char[digest.length*2];for(int i=0;i<digest.length;i++){out[i*2]=hex[(digest[i]>>>4)&15];out[i*2+1]=hex[digest[i]&15];}return new String(out);
    }
    public MirrorTryOn.Image get(String key){return data.get(key);}
    public void put(String key,MirrorTryOn.Image im){long bytes=4L*im.pixels.length;if(bytes>LIMIT)return;MirrorTryOn.Image old=data.put(key,im);if(old!=null)size-=4L*old.pixels.length;size+=bytes;
        while(data.size()>COUNT||size>LIMIT){Map.Entry<String,MirrorTryOn.Image> e=data.entrySet().iterator().next();size-=4L*e.getValue().pixels.length;data.remove(e.getKey());}}
    public void clear(){data.clear();size=0;}
}
