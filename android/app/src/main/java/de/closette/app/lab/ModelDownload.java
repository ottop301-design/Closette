package de.closette.app.lab;

import java.io.*;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;

/** Downloads known, public research weights only. No person/garment input or upload API. */
public final class ModelDownload {
    private static final String[] URLS={
        "https://huggingface.co/faisal-shohag/fashn-human-parser-onnx/resolve/main/onnx/model_quantized.onnx",
        "https://drive.usercontent.google.com/download?id=11vSIMje8ZZVVm4YGXHmNgwStOUoh89EQ&export=download&confirm=t",
        "https://drive.usercontent.google.com/download?id=1alssLq7uJOzgHnIpFUhyQp1ovVYcci0c&export=download&confirm=t",
        "https://drive.usercontent.google.com/download?id=1OFSx6-eTGstV0okGtJI_NC_zfq3Nm0Eh&export=download&confirm=t",
        "https://huggingface.co/HasanKabir23/Yolov26s-DeepFashion2/resolve/670bd8b4a9a94c687c85df0b1376497c40a3759b/best.onnx"};
    public interface Progress {void update(int completed,int total,String filename,long bytes,long all);}
    static boolean permitted(URL u){String h=u.getHost().toLowerCase(java.util.Locale.ROOT);return "https".equals(u.getProtocol())&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443)&&(h.equals("huggingface.co")||h.endsWith(".huggingface.co")||h.endsWith(".hf.co")||h.equals("drive.usercontent.google.com")||h.equals("drive.google.com")||h.endsWith(".googleusercontent.com"));}
    public static void install(VerifiedModelStore store,Progress status)throws Exception{
        int n=StudioTryOn.REQUIRED.length+1;
        for(int i=0;i<n;i++){
            VerifiedModelStore.Model model=i==n-1?VerifiedModelStore.Model.INSTANCES:StudioTryOn.REQUIRED[i];
            if(store.present(model)){try{store.require(model);status.update(i+1,n,model.filename,model.bytes,model.bytes);continue;}catch(IOException ignored){}}
            final int step=i;URL url=new URL(URLS[i]);HttpsURLConnection c=null;
            try{
                for(int redirects=0;redirects<6;redirects++){
                    if(!permitted(url))throw new IOException("Unzulässige Modell-Download-Adresse");
                    c=(HttpsURLConnection)url.openConnection();c.setRequestMethod("GET");c.setInstanceFollowRedirects(false);c.setConnectTimeout(20000);c.setReadTimeout(30000);c.setRequestProperty("Accept-Encoding","identity");c.setRequestProperty("Accept","application/octet-stream");int code=c.getResponseCode();
                    if(code>=300&&code<400){String loc=c.getHeaderField("Location");c.disconnect();c=null;if(loc==null)throw new IOException("Modell-Link nicht verfügbar");url=new URL(url,loc);continue;}
                    if(code!=200)throw new IOException("Modell-Download HTTP "+code);break;
                }
                if(c==null||c.getResponseCode()!=200)throw new IOException("Modell-Link nicht verfügbar");long len=c.getContentLengthLong();if(len>0&&len!=model.bytes)throw new IOException("Modellgröße stimmt nicht. Bitte manuell importieren.");
                status.update(i,n,model.filename,0,model.bytes);
                try(InputStream raw=c.getInputStream();InputStream stream=new FilterInputStream(raw){long bytes,last;@Override public int read(byte[] b,int off,int l)throws IOException{int r=super.read(b,off,l);if(r>0){bytes+=r;if(bytes>model.bytes)throw new IOException("Modell zu groß");if(bytes-last>=2*1024*1024){last=bytes;status.update(step,n,model.filename,bytes,model.bytes);}}return r;}}){
                    if(store.importFile(stream)!=model)throw new IOException("Falsches Modell");
                }
                status.update(i+1,n,model.filename,model.bytes,model.bytes);
            }finally{if(c!=null)c.disconnect();}
        }
    }
}
