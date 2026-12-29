package de.closette.app.lab;

/** One session-only original-body semantic map. No photos or labels on disk.
 * Exact full-image SHA-256 and parser version are supplied by the caller.
 * Defensive copies prevent garment-specific masks contaminating a later look. */
final class FashnBodyCache {
    private static final int MAX_LABELS=2*1024*1024;
    private String key;
    private int[] labels;
    int[] get(String exactKey){return labels!=null&&exactKey.equals(key)?labels.clone():null;}
    void put(String exactKey,int[] source){
        clear();
        if(source.length<=MAX_LABELS){key=exactKey;labels=source.clone();}
    }
    void clear(){key=null;labels=null;}
}
