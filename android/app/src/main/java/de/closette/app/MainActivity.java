package de.closette.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.core.content.FileProvider;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipEntry;

public final class MainActivity extends Activity {
    private static final String HOME="https://closette.local/index.html";
    private static final String BASE="https://raw.githubusercontent.com/ottop301-design/Closette/main/updates/";
    private static final String BUNDLED="1.10.0";
    private static final int CAPTURE=120, PICK=121, EXPORT=122;
    private static final int LIMIT=24*1024*1024;
    private WebView web;
    private de.closette.app.lab.StudioTryOn studioTryOn;
    private ValueCallback<Uri[]> chooser;
    private Uri cameraUri;
    private File cameraFile;
    private String pendingBackup;
    private volatile File active;
    private volatile String version=BUNDLED;
    private final ExecutorService executor=Executors.newSingleThreadExecutor();
    private volatile boolean checking=false;

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        restoreActive();
        try{studioTryOn=new de.closette.app.lab.StudioTryOn(new File(getNoBackupFilesDir(),"closette-ai-lab"),(token,message,image,cached,elapsed)->runOnUiThread(()->{if(web!=null)web.evaluateJavascript("window.closetteStudioResult&&window.closetteStudioResult("+JSONObject.quote(token)+","+JSONObject.quote(message)+","+(image==null?"null":JSONObject.quote(image))+","+cached+","+elapsed+")",null);}));}catch(IOException ignored){}
        web=new WebView(this);
        web.setBackgroundColor(0xfff6f5f2);
        // Keep the synthetic HTTPS origin stable across updates so IndexedDB remains intact.
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(false); s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u=r.getUrl();
                if(!"https".equals(u.getScheme())||!"closette.local".equals(u.getHost())) return denied();
                String file=u.getPath(); if(file==null||file.equals("/"))file="/index.html"; file=file.substring(1);
                if(!file.matches("[A-Za-z0-9._-]{1,120}")||file.contains(".."))return denied();
                try {
                    InputStream stream;
                    File dir=active, candidate=dir==null?null:new File(dir,file);
                    if(candidate!=null&&candidate.isFile())stream=new FileInputStream(candidate);
                    else stream=getAssets().open(file);
                    String ext=file.contains(".")?file.substring(file.lastIndexOf('.')+1):"";
                    String mime=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    if("js".equals(ext))mime="application/javascript";
                    if("json".equals(ext))mime="application/json";
                    if("css".equals(ext))mime="text/css";
                    if("html".equals(ext))mime="text/html";
                    if(mime==null)mime="application/octet-stream";
                    return new WebResourceResponse(mime, file.matches(".*\\.(html|js|css|json)$")?"UTF-8":null,200,"OK",Collections.singletonMap("Cache-Control","no-store"),stream);
                }catch(Exception e){return denied();}
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r){
                Uri u=r.getUrl();
                return !"https".equals(u.getScheme())||!"closette.local".equals(u.getHost());
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if(chooser!=null)chooser.onReceiveValue(null);
                chooser=callback;
                if(params!=null&&params.isCaptureEnabled()&&startCamera())return true;
                try {
                    Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    String type="image/*";
                    if(params!=null&&params.getAcceptTypes()!=null)for(String t:params.getAcceptTypes()){
                        if(t!=null&&(t.contains("json")||t.equals(".json")))type="application/json";
                    }
                    pick.setType(type);pick.addCategory(Intent.CATEGORY_OPENABLE);
                    pick.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(pick,PICK);
                }catch(Exception e){finishChoice(null);}
                return true;
            }
        });
        web.addJavascriptInterface(new UpdateBridge(),"NativeUpdate");
        setContentView(web);web.loadUrl(HOME);
    }

    private WebResourceResponse denied(){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
    private boolean startCamera(){
        try{
            File dir=new File(getCacheDir(),"camera"); if(!dir.exists()&&!dir.mkdirs())return false;
            File[] old=dir.listFiles();if(old!=null)for(File f:old)if(System.currentTimeMillis()-f.lastModified()>3600000L)f.delete();
            cameraFile=File.createTempFile("closette-", ".jpg",dir);
            cameraUri=FileProvider.getUriForFile(this,"de.closette.app.files",cameraFile);
            Intent intent=new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT,cameraUri);
            intent.setClipData(ClipData.newRawUri("Closette",cameraUri));
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent,CAPTURE);return true;
        }catch(Exception e){if(cameraFile!=null)cameraFile.delete();cameraFile=null;cameraUri=null;return false;}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==CAPTURE){
            Uri use=result==RESULT_OK&&cameraFile!=null&&cameraFile.length()>0?cameraUri:null;
            if(use==null&&cameraFile!=null)cameraFile.delete();
            finishChoice(use);cameraUri=null;cameraFile=null;
        }else if(request==PICK)finishChoice(result==RESULT_OK&&data!=null?data.getData():null);
        else if(request==EXPORT){
            String backup=pendingBackup;pendingBackup=null;
            if(result==RESULT_OK&&data!=null&&data.getData()!=null&&backup!=null){
                try(OutputStream out=getContentResolver().openOutputStream(data.getData())){
                    if(out==null)throw new IOException("Speicherort nicht verfügbar");
                    out.write(backup.getBytes("UTF-8"));status("Sicherung gespeichert",false);
                }catch(Exception e){status("Sicherung konnte nicht gespeichert werden",false);}
            }
        }
    }
    private void finishChoice(Uri uri){if(chooser!=null){chooser.onReceiveValue(uri==null?null:new Uri[]{uri});chooser=null;}}
    private void restoreActive(){
        String candidate=getPreferences(MODE_PRIVATE).getString("web.version","");
        if(candidate.matches("[0-9]+\\.[0-9]+\\.[0-9]+")&&compare(candidate,BUNDLED)>0){
            File dir=new File(new File(getFilesDir(),"web-updates"),candidate);
            if(new File(dir,"index.html").isFile()&&new File(dir,"app.js").isFile()){active=dir;version=candidate;}
        }
    }
    private static int compare(String a,String b){
        try{String[] aa=a.split("\\."),bb=b.split("\\.");for(int i=0;i<3;i++){int c=Integer.compare(Integer.parseInt(aa[i]),Integer.parseInt(bb[i]));if(c!=0)return c;}return 0;}catch(Exception e){return -1;}
    }
    private void status(String msg,boolean available){
        runOnUiThread(()->{if(web!=null)web.evaluateJavascript("window.closetteNativeStatus&&window.closetteNativeStatus("+JSONObject.quote(msg)+","+(available?"true":"false")+")",null);});
    }
    private byte[] fetch(String name,int max)throws Exception{
        URL url=new URL(BASE+name+"?t="+System.currentTimeMillis());
        HttpURLConnection conn=(HttpURLConnection)url.openConnection();
        conn.setConnectTimeout(12000);conn.setReadTimeout(20000);conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("Accept","application/octet-stream");conn.setUseCaches(false);
        try{
            if(conn.getResponseCode()!=200)throw new IOException("HTTP "+conn.getResponseCode());
            try(InputStream in=conn.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[16384];int n;
                while((n=in.read(buf))!=-1){if(out.size()+n>max)throw new IOException("Update zu groß");out.write(buf,0,n);}return out.toByteArray();
            }
        }finally{conn.disconnect();}
    }
    private static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte v:b)s.append(String.format(Locale.ROOT,"%02x",v&0xff));return s.toString();}
    private class UpdateBridge{
        @JavascriptInterface public String getVersion(){return version;}
        @JavascriptInterface public String getNativeVersion(){try{return getPackageManager().getPackageInfo(getPackageName(),0).versionName;}catch(Exception e){return BUNDLED;}}
        @JavascriptInterface public int getTryOnModelCount(){return studioTryOn==null?0:studioTryOn.count();}
        @JavascriptInterface public boolean renderTryOn(String token,String person,String garment,String view,String category){return studioTryOn!=null&&studioTryOn.submit(token,person,garment,view,category);}
        @JavascriptInterface public void cancelTryOn(boolean clearPerson){if(studioTryOn!=null)studioTryOn.cancel(clearPerson);}
        @JavascriptInterface public boolean garmentParserReady(){return studioTryOn!=null&&studioTryOn.scanAvailable();}
        @JavascriptInterface public boolean scanGarmentMap(String token,String photo){
            return studioTryOn!=null&&studioTryOn.submitScan(token,photo,(id,message,labels,w,h,elapsed)->runOnUiThread(()->{
                if(web!=null)web.evaluateJavascript("window.closetteScanResult&&window.closetteScanResult("+JSONObject.quote(id)+","+JSONObject.quote(message)+","+(labels==null?"null":JSONObject.quote(labels))+","+w+","+h+","+elapsed+")",null);
            }));
        }

        @JavascriptInterface public boolean garmentInstancesReady(){return studioTryOn!=null&&studioTryOn.instanceAvailable();}
        @JavascriptInterface public boolean scanGarmentInstances(String token,String photo){
            return studioTryOn!=null&&studioTryOn.submitInstances(token,photo,(id,message,labels,w,h,elapsed)->runOnUiThread(()->{
                if(web!=null)web.evaluateJavascript("window.closetteInstanceResult&&window.closetteInstanceResult("+JSONObject.quote(id)+","+JSONObject.quote(message)+","+(labels==null?"null":JSONObject.quote(labels))+","+w+","+h+","+elapsed+")",null);
            }));
        }
        @JavascriptInterface public void openAiLab(){
            runOnUiThread(()->{if(!isFinishing()){if(studioTryOn!=null)studioTryOn.cancel(true);startActivity(new Intent(MainActivity.this,de.closette.app.lab.AiLabActivity.class));}});
        }
        @JavascriptInterface public void exportBackup(String backup){
            if(backup==null||backup.length()>50*1024*1024){status("Sicherung ist zu groß",false);return;}
            runOnUiThread(()->{
                pendingBackup=backup;
                try{
                    Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType("application/json");
                    intent.putExtra(Intent.EXTRA_TITLE,"closette-sicherung.json");
                    startActivityForResult(intent,EXPORT);
                }catch(Exception e){pendingBackup=null;status("Sicherung konnte nicht geöffnet werden",false);}
            });
        }
        @JavascriptInterface public void check(){
            if(checking)return;checking=true;status("Suche nach Updates …",false);
            executor.execute(()->{
                try{
                    JSONObject meta=new JSONObject(new String(fetch("update.json",8192),"UTF-8"));
                    String next=meta.getString("version"),sha=meta.getString("sha256");
                    if(!next.matches("[0-9]+\\.[0-9]+\\.[0-9]+")||!sha.matches("[a-f0-9]{64}"))throw new IOException("Ungültige Versionsdatei");
                    if(compare(next,version)<=0){status("Version "+version+" · Auf dem neuesten Stand",false);checking=false;return;}
                    status("Version "+next+" verfügbar",true);
                    runOnUiThread(()->{
                        if(isFinishing()){checking=false;return;}
                        AlertDialog dialog=new AlertDialog.Builder(MainActivity.this).setTitle("Closette aktualisieren").setMessage("Version "+next+" ist verfügbar. Deine Fotos und Outfits bleiben erhalten.")
                          .setNegativeButton("Später",(d,w)->{checking=false;})
                          .setPositiveButton("Installieren",(d,w)->executor.execute(()->install(next,sha))).create();
                        dialog.setOnCancelListener(d->checking=false);dialog.show();
                    });
                }catch(Exception e){checking=false;status("Version "+version+" · Update-Prüfung derzeit nicht möglich",false);}
            });
        }
    }
    private void install(String next,String expected){
        File tmp=null;
        try{
            status("Update wird geladen …",true);
            byte[] zip=fetch("closette-web.zip",LIMIT);
            if(!hex(MessageDigest.getInstance("SHA-256").digest(zip)).equals(expected))throw new IOException("Prüfsumme ungültig");
            File root=new File(getFilesDir(),"web-updates");if(!root.exists()&&!root.mkdirs())throw new IOException("Ordner nicht verfügbar");
            tmp=new File(root,next+"-tmp-"+System.currentTimeMillis());if(!tmp.mkdir())throw new IOException("Temporärer Ordner nicht verfügbar");
            int files=0,total=0;
            try(ZipInputStream in=new ZipInputStream(new ByteArrayInputStream(zip))){
                ZipEntry entry;byte[] buffer=new byte[16384];
                while((entry=in.getNextEntry())!=null){
                    String name=entry.getName();
                    if(entry.isDirectory()||!name.matches("[A-Za-z0-9._-]{1,120}")||name.contains("..")||!name.matches(".*\\.(html|css|js|json|jpg|jpeg|png|webp|svg|woff2)$")||++files>300)throw new IOException("Ungültiger Update-Inhalt");
                    File file=new File(tmp,name);if(file.exists())throw new IOException("Doppelte Datei");
                    try(FileOutputStream out=new FileOutputStream(file)){int n;while((n=in.read(buffer))!=-1){total+=n;if(total>LIMIT)throw new IOException("Update zu groß");out.write(buffer,0,n);}}
                }
            }
            for(String needed:new String[]{"index.html","style.css","app.js","version.json"})if(!new File(tmp,needed).isFile())throw new IOException("Update unvollständig");
            File destination=new File(root,next);
            if(destination.exists())throw new IOException("Version bereits vorhanden");
            if(!tmp.renameTo(destination))throw new IOException("Installation fehlgeschlagen");
            if(!getPreferences(MODE_PRIVATE).edit().putString("web.version",next).commit())throw new IOException("Version konnte nicht gespeichert werden");
            active=destination;version=next;
            runOnUiThread(()->{if(web!=null)web.loadUrl(HOME);});
        }catch(Exception e){if(tmp!=null){File[] children=tmp.listFiles();if(children!=null)for(File child:children)child.delete();tmp.delete();}status("Update fehlgeschlagen. Deine bisherige Version bleibt erhalten.",false);}
        finally{checking=false;}
    }
    @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override protected void onResume(){super.onResume();if(web!=null)web.evaluateJavascript("window.closetteNativeResume&&window.closetteNativeResume()",null);}
    @Override protected void onDestroy(){if(studioTryOn!=null)studioTryOn.close();finishChoice(null);if(web!=null){web.removeJavascriptInterface("NativeUpdate");web.destroy();web=null;}executor.shutdown();super.onDestroy();}
}
