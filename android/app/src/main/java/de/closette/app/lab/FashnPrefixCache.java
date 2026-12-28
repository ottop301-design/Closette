package de.closette.app.lab;

/** One reviewed intermediate result. A shirt swap can reuse a previously
 * generated pair of trousers; exact key includes person, pose, view and
 * product image. Process memory only, never persisted. */
final class FashnPrefixCache {
    static final long LIMIT=12L*1024*1024;
    record Entry(String key,MirrorTryOn.Image image,int[] labels,int[] originalLabels){}
    private Entry entry;
    Entry get(String key){return entry!=null&&entry.key().equals(key)?entry:null;}
    boolean put(String key,MirrorTryOn.Image im,int[] labels,int[] originalLabels){
        if(labels.length!=im.pixels.length||originalLabels.length!=im.pixels.length)throw new IllegalArgumentException("Invalid intermediate labels");
        entry=null;
        if(4L*(im.pixels.length+(long)labels.length+originalLabels.length)>LIMIT)return false;
        entry=new Entry(key,im,labels,originalLabels);return true;
    }
    void clear(){entry=null;}
}
