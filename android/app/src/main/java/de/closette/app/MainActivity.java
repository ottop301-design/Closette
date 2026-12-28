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
import de.closette.app.lab.FashnSamplingCore;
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
    private static final String RELEASES="https://github.com/ottop301-design/Closette/releases/latest";
    private static final String BUNDLED="1.17.0";
    private static final int CAPTURE=120, PICK=121, EXPORT=122;
    private static final int LIMIT=24*1024*1024;
    private WebView web;
    private de.closette.app.lab.StudioTryOn studioTryOn;
    private de.closette.app.lab.FashnRuntime fashnRuntime;
    private final de.closette.app.lab.FashnRuntime.Ui fashnUi=new de.closette.app.lab.FashnRuntime.Ui(){
        public void progress(String token,String message,int done,int total){
            if(web!=null)web.evaluateJavascript("window.closetteFashnProgress&&window.closetteFashnProgress("+JSONObject.quote(token)+","+JSONObject.quote(message)+","+done+","+total+")",null);
        }
        public void result(String token,String message,String image,boolean cached,long elapsed){
            if(web!=null)web.evaluateJavascript("window.closetteStudioResult&&window.closetteStudioResult("+JSONObject.quote(token)+","+JSONObject.quote(message)+","+(image==null?"null":JSONObject.quote(image))+","+cached+","+elapsed+")",null);
        }
    };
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
        // Keep photo processing offline. Updates open the fixed public release page in an external browser.
        try{fashnRuntime=de.closette.app.lab.FashnRuntime.get(this);studioTryOn=fashnRuntime.worker;fashnRuntime.attach(fashnUi);}catch(IOException ignored){}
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
            cameraUri=FileProvider.getUriForFile(this,getPackageName()+".files",cameraFile);
            Intent intent=new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT,cameraUri);
            intent.setClipData(ClipData.newRawUri("Closette",cameraUri));
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent,CAPTURE);return true;
        }catch(Exception e){if(cameraFile!=null)cameraFile.delete();cameraFile=null;cameraUri=null;return false;}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==450){if(studioTryOn!=null)studioTryOn.invalidateFashn();if(web!=null)web.evaluateJavascript("window.closetteNativeResume&&window.closetteNativeResume()",null);return;}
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
    private class UpdateBridge{
        @JavascriptInterface public String getVersion(){return version;}
        @JavascriptInterface public String getNativeVersion(){try{return getPackageManager().getPackageInfo(getPackageName(),0).versionName;}catch(Exception e){return BUNDLED;}}
        @JavascriptInterface public int getTryOnModelCount(){return studioTryOn==null?0:studioTryOn.count();}
        @JavascriptInterface public boolean fashnReady(){return studioTryOn!=null&&studioTryOn.fashnReady();}
        @JavascriptInterface public boolean renderFashn(String token,String person,String garment,int kind,String second,int kind2,String pose,String view){
            return renderFashnProfile(token,person,garment,kind,second,kind2,pose,view,"hd");
        }
        @JavascriptInterface public boolean renderFashnProfile(String token,String person,String garment,int kind,String second,int kind2,String pose,String view,String profile){
            FashnSamplingCore.Profile selected;
            try{selected=FashnSamplingCore.Profile.parse(profile);}catch(Exception e){return false;}
            return renderFashnJob(token,person,garment,kind,second,kind2,pose,view,selected,null,null);
        }
        @JavascriptInterface public boolean renderFashnRefined(String token,String person,String garment,int kind,String second,int kind2,String pose,String view,String prior,String prior2){
            return renderFashnJob(token,person,garment,kind,second,kind2,pose,view,FashnSamplingCore.Profile.REFINE,prior,second==null||second.isEmpty()?null:prior2);
        }
        private boolean renderFashnJob(String token,String person,String garment,int kind,String second,int kind2,String pose,String view,FashnSamplingCore.Profile selected,String prior,String prior2){
            boolean started=fashnRuntime!=null&&fashnRuntime.submit(token,person,garment,kind,second,kind2,pose,view,selected,prior,prior2);
            if(started)runOnUiThread(()->{
                if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED&&!getPreferences(MODE_PRIVATE).getBoolean("progress-notifications-asked",false)){
                    getPreferences(MODE_PRIVATE).edit().putBoolean("progress-notifications-asked",true).apply();
                    requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},451);
                }
            });
            return started;
        }
        @JavascriptInterface public boolean backgroundFashnSupported(){return fashnRuntime!=null;}
        @JavascriptInterface public void clearStoredTryOns(){if(fashnRuntime!=null)fashnRuntime.purgeStoredFashn();}
        @JavascriptInterface public void cancelTryOn(boolean clearPerson){if(fashnRuntime!=null)fashnRuntime.cancel(clearPerson);}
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
            if(fashnRuntime!=null)fashnRuntime.cancel(true);
            if(studioTryOn!=null)studioTryOn.beforeSetup(()->runOnUiThread(()->{if(!isFinishing())startActivityForResult(new Intent(MainActivity.this,de.closette.app.lab.FashnSetupActivity.class),450);}));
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
            runOnUiThread(()->{
                try{
                    // No URL supplied by the WebView, no photo or device data
                    // in the request, no internet permission in Closette.
                    Intent intent=new Intent(Intent.ACTION_VIEW,Uri.parse(RELEASES));
                    intent.addCategory(Intent.CATEGORY_BROWSABLE);
                    startActivity(intent);
                    status("Vergleiche die Version auf der Update-Seite. Android bestätigt die Installation.",false);
                }catch(Exception e){status("Update-Seite konnte nicht geöffnet werden. Öffne github.com/ottop301-design/Closette/releases im Browser.",false);}
            });
        }
    }
    @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override protected void onResume(){super.onResume();if(fashnRuntime!=null)fashnRuntime.replay();if(web!=null)web.evaluateJavascript("window.closetteNativeResume&&window.closetteNativeResume()",null);}
    @Override protected void onDestroy(){if(fashnRuntime!=null)fashnRuntime.detach(fashnUi);finishChoice(null);if(web!=null){web.removeJavascriptInterface("NativeUpdate");web.destroy();web=null;}executor.shutdown();super.onDestroy();}
}
