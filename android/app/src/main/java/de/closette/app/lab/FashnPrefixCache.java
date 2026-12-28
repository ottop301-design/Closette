package de.closette.app.lab;

/** One reviewed intermediate result. A shirt swap can reuse a previously
 * generated pair of trousers; exact key includes person, pose, view and
 * product image. Process memory only, never persisted. Labels are packed as
 * bytes (lossless class IDs) instead of retaining two 32-bit image arrays. */
final class FashnPrefixCache {
    static final long LIMIT=12L*1024*1024;
    record Entry(String key,MirrorTryOn.Image image,byte[] packedLabels,byte[] packedOriginal){
        int[] labels(){return expand(packedLabels);}
        int[] originalLabels(){return expand(packedOriginal);}
    }
    private Entry entry;
    private static byte[] pack(int[] labels){
        byte[] out=new byte[labels.length];for(int i=0;i<out.length;i++){
            int label=labels[i];if(label<0||label>255)throw new IllegalArgumentException("Invalid intermediate label");
            out[i]=(byte)label;
        }return out;
    }
    private static int[] expand(byte[] labels){
        int[] out=new int[labels.length];for(int i=0;i<out.length;i++)out[i]=labels[i]&255;return out;
    }
    Entry get(String key){return entry!=null&&entry.key().equals(key)?entry:null;}
    boolean put(String key,MirrorTryOn.Image im,int[] labels,int[] originalLabels){
        if(labels.length!=im.pixels.length||originalLabels.length!=im.pixels.length)throw new IllegalArgumentException("Invalid intermediate labels");
        entry=null;
        if(6L*im.pixels.length>LIMIT)return false;
        entry=new Entry(key,im,pack(labels),pack(originalLabels));return true;
    }
    void clear(){entry=null;}
}
