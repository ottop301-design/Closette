package de.closette.app.lab;

import java.io.*;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.Locale;

/** Exact known local research model imports. No network or arbitrary ONNX loading. */
public final class VerifiedModelStore {
    public enum Model {
        FASHN_PARSER("fashn-parser-q8.onnx", 66817583L,
                "8383809430d7d909616b09c3dc560bfc61913bf891d8537bcf9035a88b8515f1"),
        SEGFORMER_PARSER("segformer-q8.onnx", 28837959L,
                "2b18fbdd196a7ee12702c2fceaa6f812fe70d1154573a43bd62667b9157ee48d"),
        INSTANCES("instance-yolo.onnx", 10994299L,
                "485bc106721febbd82fe24297e12a9fb49a435a552afff1e6b76308716555f76"),
        MIRROR_PARSE("mirror-parsing.ort",266831600L,"075f84e0ccd78dc200df94e101d200c65fea19c00b5dcace9e628328d8039eb5"),
        MIRROR_WARP("mirror-warp.ort",117553104L,"ebfd41d1ef7f6ce5a781b02afc6117a5cb58684ec3b9ab5c3376ca6eebcb24d4"),
        MIRROR_GEN("mirror-gen.ort",175637680L,"f520ccd2e499a8fc53e8a112d41cc6c6a5c4b3095f9ae594b77dec4107da239b");
        public final String filename;
        public final long bytes;
        public final String sha256;
        Model(String filename, long bytes, String sha256) {
            this.filename=filename; this.bytes=bytes; this.sha256=sha256;
        }
    }
    private final File root;
    public VerifiedModelStore(File root) throws IOException {
        this.root=root;
        if(!root.isDirectory()&&!root.mkdirs())throw new IOException("KI-Ordner konnte nicht erstellt werden.");
    }
    private static String hex(byte[] b) {
        StringBuilder s=new StringBuilder(); for(byte v:b)s.append(String.format(Locale.ROOT,"%02x",v&255));return s.toString();
    }
    public File require(Model model) throws Exception {
        File file=new File(root, model.filename);
        if(!file.isFile()||file.length()!=model.bytes)throw new IOException("Modell fehlt oder ist unvollständig.");
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        try(InputStream in=new BufferedInputStream(new FileInputStream(file))){
            byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)sha.update(buf,0,n);
        }
        if(!hex(sha.digest()).equals(model.sha256))throw new IOException("Modell-Prüfsumme stimmt nicht.");
        return file;
    }
    public boolean present(Model model) {
        File file=new File(root,model.filename);
        return file.isFile()&&file.length()==model.bytes;
    }
    /** Check content by byte count and hash, then atomically replace a known model. */
    public Model importFile(InputStream input) throws Exception {
        File temp=File.createTempFile("model-", ".part",root);
        try {
            MessageDigest sha=MessageDigest.getInstance("SHA-256");
            long count=0; long max=0; for(Model m:Model.values()) max=Math.max(max,m.bytes);
            try(OutputStream out=new BufferedOutputStream(new FileOutputStream(temp))){
                byte[] buf=new byte[65536];int n;
                while((n=input.read(buf))!=-1){
                    if(Thread.currentThread().isInterrupted())throw new InterruptedIOException("Import abgebrochen.");
                    count+=n;if(count>max)throw new IOException("Datei ist kein unterstütztes KI-Modell.");
                    sha.update(buf,0,n);out.write(buf,0,n);
                }
            }
            String digest=hex(sha.digest());
            for(Model m:Model.values())if(m.bytes==count&&m.sha256.equals(digest)){
                Files.move(temp.toPath(),new File(root,m.filename).toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
                return m;
            }
            throw new IOException("Datei nicht erkannt. Nur geprüfte Testmodelle werden akzeptiert.");
        } finally { if(temp.exists())temp.delete(); }
    }
    public void clear() {
        for(Model m:Model.values())new File(root,m.filename).delete();
        File[] files=root.listFiles((d,n)->n.startsWith("model-")&&n.endsWith(".part"));
        if(files!=null)for(File f:files)f.delete();
    }
}
