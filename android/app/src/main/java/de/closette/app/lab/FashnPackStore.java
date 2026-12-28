package de.closette.app.lab;

import android.content.Context;
import android.content.res.AssetManager;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.*;

/** Private on-device installer. The only possible weights are the exact pinned
 * FASHN checkpoint. No URL, network permission, remote inference, or arbitrary ONNX. */
public final class FashnPackStore {
    public static final long MODEL_BYTES=1943668048L;
    public static final String CHECKPOINT_SHA="d6cd38286885bc29fa487ea9383f80ffeb95862e7747c630d42c5d3c05bdd35a";
    private static final String FORMAT="closette-fashn-f16-storage-query-chunks-v1";
    private final File parent,root;
    private final AssetManager assets;
    private final JSONObject mapping,verified;
    private final List<String> names;
    private volatile boolean validated=false;
    public interface Progress {void update(String phase,long done,long total);}
    public FashnPackStore(Context context)throws Exception{
        assets=context.getAssets();parent=new File(context.getNoBackupFilesDir(),"closette-fashn");root=new File(parent,"pack-v1");
        if(!parent.isDirectory()&&!parent.mkdirs())throw new IOException("KI-Ordner nicht verfügbar");
        mapping=readJson("manifest.json");verified=readJson("verified-pack.json").getJSONObject("graphs");
        if(!FORMAT.equals(mapping.getString("format"))||!CHECKPOINT_SHA.equals(mapping.getString("checkpoint_sha256"))||mapping.getLong("checkpoint_size")!=MODEL_BYTES)throw new IOException("Modellmanifest ungültig");
        ArrayList<String> n=new ArrayList<>(Arrays.asList("embed_person","embed_garment","embed_time"));
        for(int i=0;i<4;i++)n.add("patch"+i);for(int i=0;i<8;i++)n.add("double"+i);for(int i=0;i<16;i++)n.add("single"+i);n.add("final");
        names=Collections.unmodifiableList(n);
        if(verified.length()!=32)throw new IOException("Unvollständiges Modellmanifest");
    }
    private JSONObject readJson(String name)throws Exception{
        try(InputStream s=assets.open("fashn/"+name)){ByteArrayOutputStream o=new ByteArrayOutputStream();byte[] b=new byte[16384];int n;while((n=s.read(b))!=-1){if(o.size()+n>1000000)throw new IOException("Manifest zu groß");o.write(b,0,n);}return new JSONObject(o.toString("UTF-8"));}
    }
    private JSONObject block(String n)throws JSONException{return mapping.getJSONObject(n.startsWith("embed_")?"embeddings":"blocks").getJSONObject(n);}
    static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte v:b)s.append(String.format(Locale.ROOT,"%02x",v&255));return s.toString();}
    static String sha(File f)throws Exception{MessageDigest d=MessageDigest.getInstance("SHA-256");try(InputStream in=new BufferedInputStream(new FileInputStream(f))){byte[] b=new byte[1<<20];for(int n;(n=in.read(b))!=-1;){cancel();d.update(b,0,n);}}return hex(d.digest());}
    static void cancel()throws InterruptedIOException{if(Thread.currentThread().isInterrupted())throw new InterruptedIOException("Abgebrochen");}
    private boolean intact(File dest){
        try{
            if(!new File(dest,"ready").isFile())return false;
            for(String n:names){File g=new File(dest,n+".onnx"),b=new File(dest,n+".bin");if(!g.isFile()||g.length()<100||!b.isFile()||b.length()!=verified.getJSONObject(n).getLong("external_bytes"))return false;}
            return true;
        }catch(Exception e){return false;}
    }
    public boolean present(){return intact(root);}
    public void invalidate(){validated=false;}
    public synchronized void verify(Progress progress)throws Exception{
        if(validated&&present())return;
        if(!present())throw new IOException("FASHN-Modell fehlt oder ist unvollständig");
        int done=0;
        for(String n:names){cancel();JSONObject v=verified.getJSONObject(n);
            if(!sha(new File(root,n+".onnx")).equals(v.getString("graph_sha256"))||!sha(new File(root,n+".bin")).equals(v.getString("external_sha256")))throw new IOException("Modell beschädigt. Bitte neu importieren.");
            progress.update("Modellprüfung",++done,names.size());
        }validated=true;
    }
    public File graph(String name)throws IOException{
        if(!validated||!names.contains(name))throw new IOException("Nicht geprüftes Modell");
        return new File(root,name+".onnx");
    }
    // Identical verified graph nodes/weights, just variable input height.
    // Install a tiny derived graph alongside the original external weights.
    // The installed 1.94 GB pack is not replaced.
    public synchronized File compactGraph(String name)throws Exception{
        if(!validated)throw new IOException("Nicht geprüftes Modell");
        String expected=switch(name){
            case "embed_person"->"97f033c031eb8245b28dec0180d5ac94535cd2d69fad1a705698a81ee2e1a4ce";
            case "embed_garment"->"2a60cdd54d929bc5d054856c5171e483ca640d373bf9b6d66cfaf5f76c2b9d57";
            default->throw new IOException("Kein kompaktes Modell");
        };
        File target=new File(root,name+".compact.onnx");
        if(target.isFile()&&sha(target).equals(expected))return target;
        File temp=File.createTempFile("compact-", ".onnx",root);
        try{
            try(InputStream in=assets.open("fashn/"+name+".compact.onnx");OutputStream out=new FileOutputStream(temp)){
                byte[] b=new byte[8192];int total=0;
                for(int n;(n=in.read(b))!=-1;){cancel();total+=n;if(total>100000)throw new IOException("Graph zu groß");out.write(b,0,n);}
            }
            if(!sha(temp).equals(expected))throw new IOException("Kompakter Graph beschädigt");
            Files.move(temp.toPath(),target.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
            return target;
        }finally{temp.delete();}
    }
    private static void remove(File f){if(f.isDirectory()){File[] a=f.listFiles();if(a!=null)for(File c:a)remove(c);}f.delete();}
    private static int[] dims(JSONArray a)throws JSONException{int[] d=new int[a.length()];for(int i=0;i<d.length;i++){d[i]=a.getInt(i);if(d[i]<1)throw new IllegalArgumentException("Ungültige Dimension");}return d;}
    private static long size(int[] dims){long n=2;for(int x:dims)n=Math.multiplyExact(n,x);return n;}
    static void convertMatrix(RandomAccessFile src,long offset,int[] from,boolean transpose,OutputStream out,MessageDigest sha)throws Exception{
        int bytes=Math.toIntExact(size(from));
        if(bytes>64*1024*1024)throw new IOException("Modellmatrix zu groß");
        byte[] raw=new byte[bytes];src.seek(offset);src.readFully(raw);
        byte[] buf=new byte[65536];int fill=0;int elements=bytes/2;
        for(int k=0;k<elements;k++){
            if((k&65535)==0)cancel();
            int i=transpose?(k%from[0])*from[1]+k/from[0]:k;
            int bits=(raw[2*i]&255)|((raw[2*i+1]&255)<<8);int half=FashnHalf.fromBf16(bits);
            buf[fill++]=(byte)half;buf[fill++]=(byte)(half>>>8);
            if(fill==buf.length){out.write(buf);sha.update(buf);fill=0;}
        }
        if(fill>0){out.write(buf,0,fill);sha.update(buf,0,fill);}
    }
    public synchronized void install(InputStream checkpoint,Progress progress)throws Exception{
        // Transactional: existing verified pack is kept until new pack passes.
        if(parent.getUsableSpace()<MODEL_BYTES*2+128L*1024*1024)throw new IOException("Mindestens 4,1 GB freien Gerätespeicher benötigt");
        File raw=File.createTempFile("checkpoint-", ".part",parent),stage=new File(parent,"staging");
        remove(stage);if(!stage.mkdirs())throw new IOException("KI-Ordner nicht verfügbar");
        try{
            long count=0,last=0;MessageDigest d=MessageDigest.getInstance("SHA-256");
            try(OutputStream out=new BufferedOutputStream(new FileOutputStream(raw))){byte[] b=new byte[1<<20];for(int n;(n=checkpoint.read(b))!=-1;){cancel();count+=n;if(count>MODEL_BYTES)throw new IOException("Falsche Modelldatei");out.write(b,0,n);d.update(b,0,n);if(count-last>8L*1024*1024){progress.update("Originalmodell prüfen",count,MODEL_BYTES);last=count;}}}
            if(count!=MODEL_BYTES||!hex(d.digest()).equals(CHECKPOINT_SHA))throw new IOException("Datei ist nicht das geprüfte FASHN-v1.5-Modell");
            try(RandomAccessFile rf=new RandomAccessFile(raw,"r")){
                long hlen=Long.reverseBytes(rf.readLong());if(hlen<1||hlen>1024*1024)throw new IOException("Ungültiger Modellheader");
                byte[] header=new byte[(int)hlen];rf.readFully(header);JSONObject index=new JSONObject(new String(header,StandardCharsets.UTF_8));long dataStart=8+hlen;int complete=0;
                for(String name:names){
                    cancel();JSONObject b=block(name),expected=verified.getJSONObject(name);File graph=new File(stage,name+".onnx"),weights=new File(stage,name+".bin");
                    try(InputStream in=assets.open("fashn/"+name+".onnx");OutputStream out=new FileOutputStream(graph)){byte[] a=new byte[65536];for(int n;(n=in.read(a))!=-1;)out.write(a,0,n);}
                    if(!sha(graph).equals(expected.getString("graph_sha256")))throw new IOException("Graph-Prüfsumme falsch");
                    JSONArray all=b.getJSONArray("weights");MessageDigest outSha=MessageDigest.getInstance("SHA-256");long offset=0;
                    try(OutputStream out=new BufferedOutputStream(new FileOutputStream(weights))){
                        for(int i=0;i<all.length();i++){
                            JSONObject map=all.getJSONObject(i),source=index.getJSONObject(map.getString("source"));boolean t=map.getBoolean("transpose");int[] shape=dims(source.getJSONArray("shape")),target=dims(map.getJSONArray("dims"));
                            if(!"BF16".equals(source.getString("dtype"))||t&&shape.length!=2)throw new IOException("Ungültiger Tensor");
                            int[] transformed=t?new int[]{shape[1],shape[0]}:shape;
                            long size=size(shape);JSONArray data=source.getJSONArray("data_offsets");long from=data.getLong(0),to=data.getLong(1);
                            if(!Arrays.equals(transformed,target)||map.getLong("offset")!=offset||map.getLong("bytes")!=size||from<0||to-from!=size||dataStart+to>rf.length())throw new IOException("Tensorzuordnung falsch");
                            convertMatrix(rf,dataStart+from,shape,t,out,outSha);offset+=size;
                        }
                    }
                    if(offset!=expected.getLong("external_bytes")||weights.length()!=offset||!hex(outSha.digest()).equals(expected.getString("external_sha256")))throw new IOException("Modellteil-Prüfsumme falsch: "+name);
                    progress.update("KI-Modell einrichten",++complete,names.size());
                }
            }
            try(FileOutputStream ready=new FileOutputStream(new File(stage,"ready"))){ready.write(CHECKPOINT_SHA.getBytes(StandardCharsets.US_ASCII));ready.getFD().sync();}
            if(!intact(stage))throw new IOException("Modell unvollständig");
            // Keep the old intact directory if replacement fails.
            File old=new File(parent,"previous");remove(old);
            if(root.exists())Files.move(root.toPath(),old.toPath(),StandardCopyOption.ATOMIC_MOVE);
            try{Files.move(stage.toPath(),root.toPath(),StandardCopyOption.ATOMIC_MOVE);}
            catch(Exception e){if(old.exists()&&!root.exists())Files.move(old.toPath(),root.toPath(),StandardCopyOption.ATOMIC_MOVE);throw e;}
            validated=true;remove(old);
        }finally{raw.delete();remove(stage);}
    }
}
