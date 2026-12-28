package de.closette.app.lab;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Comparator;
import java.util.zip.CRC32;

/** Bounded, private, lossless result cache. No model weights, URLs or original
 * inputs; filenames are hashed exact render keys. Only the single worker uses
 * this cache, with explicit clearing when the owner edits/deletes input photos. */
final class FashnDiskCache {
    private static final int MAGIC=0x434b4931,MAX_DIM=1200,COUNT=8;
    private static final long LIMIT=40L*1024*1024;
    private final File dir;
    FashnDiskCache(File dir){this.dir=dir;}
    private File file(String key)throws Exception {
        byte[] bytes=MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8));
        StringBuilder name=new StringBuilder();for(byte b:bytes)name.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        return new File(dir,name+".result");
    }
    private static void crc(CRC32 c,int p){c.update(p>>>24);c.update(p>>>16);c.update(p>>>8);c.update(p);}
    MirrorTryOn.Image get(String key){
        File f=null;
        try{
            f=file(key);if(!f.isFile())return null;
            try(DataInputStream in=new DataInputStream(new BufferedInputStream(new FileInputStream(f)))){
                if(in.readInt()!=MAGIC)throw new IOException("Cache format");
                int w=in.readInt(),h=in.readInt();
                if(w<1||h<1||w>MAX_DIM||h>MAX_DIM||f.length()!=20L+4L*w*h)throw new IOException("Cache size");
                int[] pixels=new int[w*h];CRC32 check=new CRC32();
                for(int i=0;i<pixels.length;i++){pixels[i]=in.readInt();crc(check,pixels[i]);}
                if(check.getValue()!=in.readLong()||in.read()!=-1)throw new IOException("Cache checksum");
                f.setLastModified(System.currentTimeMillis());return new MirrorTryOn.Image(w,h,pixels);
            }
        }catch(Exception e){if(f!=null)f.delete();return null;}
    }
    void put(String key,MirrorTryOn.Image image){
        if(image.w<1||image.h<1||image.w>MAX_DIM||image.h>MAX_DIM||image.pixels.length!=image.w*image.h)return;
        File temp=null;
        try{
            if(!dir.isDirectory()&&!dir.mkdirs())return;
            File target=file(key);temp=File.createTempFile("result-", ".tmp",dir);
            try(DataOutputStream out=new DataOutputStream(new BufferedOutputStream(new FileOutputStream(temp)))){
                out.writeInt(MAGIC);out.writeInt(image.w);out.writeInt(image.h);CRC32 check=new CRC32();
                for(int p:image.pixels){out.writeInt(p);crc(check,p);}out.writeLong(check.getValue());
            }
            Files.move(temp.toPath(),target.toPath(),StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);
            trim();
        }catch(Exception ignored){/* A cache failure never fails rendering. */}
        finally{if(temp!=null)temp.delete();}
    }
    private void trim(){
        File[] entries=dir.listFiles(f->f.isFile()&&f.getName().endsWith(".result"));if(entries==null)return;
        Arrays.sort(entries,Comparator.comparingLong(File::lastModified));
        long bytes=0;for(File f:entries)bytes+=f.length();int count=entries.length;
        for(File f:entries){if(count<=COUNT&&bytes<=LIMIT)break;long size=f.length();if(f.delete()){count--;bytes-=size;}}
    }
    void clear(){File[] entries=dir.listFiles();if(entries!=null)for(File f:entries)if(f.isFile())f.delete();}
}
