package de.closette.app.lab;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import ai.onnxruntime.*;
import java.io.*;
import java.nio.FloatBuffer;
import java.util.Base64;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Internal non-production lab. Nothing is written to the wardrobe or uploaded. */
public final class AiLabActivity extends Activity {
    private static final int MODEL_PICK=301,PHOTO_PICK=302,PERSON_PICK=303,TOP_PICK=304;
    private static final int BG=0xfff6f5f2, INK=0xff24382b, MUTED=0xff667369, WHITE=0xffffffff;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile boolean closed=false;
    private LocalParser parser;
    private LocalInstances instances;
    private MirrorTryOn mirror;
    private MirrorTryOn.Person person;
    private final PreviewCache previewCache=new PreviewCache();
    private boolean personReady;
    private VerifiedModelStore store;
    private VerifiedModelStore.Model loaded;
    private LinearLayout result;
    private TextView status,modelState;
    private Button modelButton,photoButton,clearButton,selfTestButton,personButton,topButton,downloadButton;
    private TextView tryOnState;
    private boolean busy;
    private volatile boolean downloadActive;
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        try{store=new VerifiedModelStore(new File(getNoBackupFilesDir(),"closette-ai-lab"));}
        catch(IOException e){finish();return;}
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(BG);
        LinearLayout page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);page.setPadding(dp(20),dp(16),dp(20),dp(24));scroll.addView(page);
        Button back=button("‹  Zurück zu Closette",false);back.setOnClickListener(v->exitSetup());page.addView(back,lp());
        TextView title=text("closette.",34,INK,true);page.addView(title);
        page.addView(text("KI einrichten",24,INK,true));
        page.addView(text("Einmalig einrichten. Danach berechnet Closette die T-Shirt-Anprobe direkt im Outfit-Studio auf deinem Gerät.",15,MUTED,false),lp());
        modelState=text("",15,INK,true);page.addView(modelState,lp());
        downloadButton=button("Fehlende KI-Modelle herunterladen",true);page.addView(downloadButton,lp());downloadButton.setOnClickListener(v->confirmDownload());
        modelButton=button("Modelldateien manuell importieren",false);page.addView(modelButton,lp());modelButton.setOnClickListener(v->pick(MODEL_PICK,"*/*"));
        photoButton=button("Outfitfoto auswählen und erkennen",true);page.addView(photoButton,lp());photoButton.setOnClickListener(v->pick(PHOTO_PICK,"image/*"));
        selfTestButton=button("KI-Laufzeit testen",false);page.addView(selfTestButton,lp());selfTestButton.setOnClickListener(v->selfTest());
        clearButton=button("Testmodelle löschen",false);page.addView(clearButton,lp());clearButton.setOnClickListener(v->clearModels());


        tryOnState=text("",14,MUTED,false);page.addView(tryOnState,lp());
        personButton=button("1 · Körperfoto auswählen",false);page.addView(personButton,lp());personButton.setOnClickListener(v->pick(PERSON_PICK,"image/*"));
        topButton=button("2 · Oberteil ausprobieren",true);page.addView(topButton,lp());topButton.setOnClickListener(v->pick(TOP_PICK,"image/*"));
        status=text("Bereit. Fotoverarbeitung ausschließlich im Gerätespeicher.",15,MUTED,false);page.addView(status,lp());
        result=new LinearLayout(this);result.setOrientation(LinearLayout.VERTICAL);page.addView(result,lp());
        // The studio now renders directly; keep previous test tools out of the setup screen.
        photoButton.setVisibility(View.GONE);selfTestButton.setVisibility(View.GONE);personButton.setVisibility(View.GONE);topButton.setVisibility(View.GONE);
        tryOnState.setVisibility(View.VISIBLE);
        setContentView(scroll);refresh();
    }
    private int dp(float v){return Math.round(v*getResources().getDisplayMetrics().density);}
    private LinearLayout.LayoutParams lp(){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,dp(6),0,dp(6));return p;}
    private TextView text(String value,int sp,int color,boolean bold){
        TextView t=new TextView(this);t.setText(value);t.setTextSize(sp);t.setTextColor(color);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return t;
    }
    private Button button(String name,boolean primary){
        Button b=new Button(this);b.setText(name);b.setAllCaps(false);b.setTextSize(15);b.setMinHeight(dp(48));b.setTextColor(primary?WHITE:INK);
        GradientDrawable bg=new GradientDrawable();bg.setColor(primary?INK:WHITE);bg.setCornerRadius(dp(22));if(!primary)bg.setStroke(dp(1),0xffdce0d9);b.setBackground(bg);return b;
    }
    private VerifiedModelStore.Model preferred(){
        if(store.present(VerifiedModelStore.Model.FASHN_PARSER))return VerifiedModelStore.Model.FASHN_PARSER;
        if(store.present(VerifiedModelStore.Model.SEGFORMER_PARSER))return VerifiedModelStore.Model.SEGFORMER_PARSER;
        return null;
    }
    private boolean mirrorAvailable(){return store.present(VerifiedModelStore.Model.FASHN_PARSER)&&store.present(VerifiedModelStore.Model.MIRROR_PARSE)&&store.present(VerifiedModelStore.Model.MIRROR_WARP)&&store.present(VerifiedModelStore.Model.MIRROR_GEN);}
    private void refresh(){
        VerifiedModelStore.Model m=preferred();
        modelState.setText(m==null?"Kein Testmodell installiert":("Lokales Modell: "+(m==VerifiedModelStore.Model.FASHN_PARSER?"FASHN Human Parser":"SegFormer")+(store.present(VerifiedModelStore.Model.INSTANCES)?" + Kleidungs-Instanzen":"")));
        photoButton.setEnabled(!busy&&m!=null);modelButton.setEnabled(!busy);clearButton.setEnabled(!busy);selfTestButton.setEnabled(!busy);downloadButton.setEnabled(!busy&&(!mirrorAvailable()||!store.present(VerifiedModelStore.Model.INSTANCES)));
        int modelCount=0;for(VerifiedModelStore.Model kind:new VerifiedModelStore.Model[]{VerifiedModelStore.Model.FASHN_PARSER,VerifiedModelStore.Model.MIRROR_PARSE,VerifiedModelStore.Model.MIRROR_WARP,VerifiedModelStore.Model.MIRROR_GEN})if(store.present(kind))modelCount++;
        tryOnState.setText(modelCount+"/4 Anprobe-Modelle vorhanden. Kleidungs-KI: "+(store.present(VerifiedModelStore.Model.INSTANCES)?"installiert.":"fehlt (11 MB).")+(personReady?" Körperfoto vorbereitet.":""));
        personButton.setEnabled(!busy&&mirrorAvailable());topButton.setEnabled(!busy&&mirrorAvailable()&&personReady);
    }
    private void start(String note){busy=true;status.setText(note);refresh();}
    private void done(String note){if(closed)return;busy=false;status.setText(note);refresh();}
    private void pick(int code,String mime){
        if(busy)return;
        try{Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType(mime);i.addCategory(Intent.CATEGORY_OPENABLE);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);if(code==MODEL_PICK)i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);startActivityForResult(i,code);}
        catch(Exception e){status.setText("Dateiauswahl konnte nicht geöffnet werden.");}
    }
    @Override protected void onActivityResult(int request,int resultCode,Intent data){
        super.onActivityResult(request,resultCode,data);
        if(resultCode!=RESULT_OK||data==null||busy)return;
        if(request==MODEL_PICK&&data.getClipData()!=null){java.util.ArrayList<Uri> uris=new java.util.ArrayList<>();for(int i=0;i<data.getClipData().getItemCount()&&i<6;i++)uris.add(data.getClipData().getItemAt(i).getUri());importModels(uris);return;}
        if(data.getData()==null)return;
        Uri uri=data.getData();
        if(request==MODEL_PICK)importModel(uri);else if(request==PHOTO_PICK)scan(uri);else if(request==PERSON_PICK)selectPerson(uri);else if(request==TOP_PICK)tryTop(uri);
    }
    private void confirmDownload(){new AlertDialog.Builder(this).setTitle("Lokale KI herunterladen").setMessage("Nur fehlende Modelle (neue Kleidungs-KI ca. 11 MB; alle zusammen ca. 638 MB) von den ursprünglichen Modellanbietern (Hugging Face und Google Drive). WLAN empfohlen. Nur die Forschungsmodelle werden heruntergeladen; keine Fotos oder Profildaten übertragen. Die Modelle sind für den privaten Forschungstest, nicht für eine allgemeine Veröffentlichung.").setNegativeButton("Abbrechen",null).setPositiveButton("Herunterladen",(d,w)->downloadModels()).show();}
    private void downloadModels(){downloadActive=true;personReady=false;start("KI-Modelle werden heruntergeladen …");worker.execute(()->{try{closeParser();ModelDownload.install(store,(completed,total,name,bytes,all)->post(()->status.setText(String.format(Locale.GERMAN,"%d/%d Modelle · %s · %.0f%%",completed,total,name,100.0*bytes/all))));post(()->done("Modelle geprüft. Zurück zu Closette – die Kleidungs-KI ist bereit."));}catch(Exception e){post(()->done("Download fehlgeschlagen: "+safeError(e)+". Erneut versuchen oder manuell importieren."));}finally{downloadActive=false;}});}
    private void importModels(java.util.List<Uri> uris){personReady=false;start("Modelldateien werden lokal geprüft …");worker.execute(()->{int success=0;try{closeParser();for(Uri u:uris){try(InputStream in=getContentResolver().openInputStream(u)){if(in==null)throw new IOException("Datei nicht verfügbar");store.importFile(in);success++;}}int doneCount=success;post(()->done(doneCount+" Modelldateien geprüft. Zurück zum Studio oder fehlende Modelle ergänzen."));}catch(Exception e){int doneCount=success;post(()->done(doneCount+" importiert. Weitere Datei nicht erkannt: "+safeError(e)));}});}
    private void importModel(Uri uri){
        personReady=false;start("Modell wird lokal geprüft und gespeichert …");
        worker.execute(()->{
            try(InputStream in=getContentResolver().openInputStream(uri)){
                if(in==null)throw new IOException("Datei nicht verfügbar.");
                VerifiedModelStore.Model kind=store.importFile(in);closeParser();
                post(()->done(kind==VerifiedModelStore.Model.INSTANCES?"Instanzmodell geprüft. Mit einem Human-Parser lassen sich getrennte Kleiderlagen vorschlagen.":"Modellprüfung erfolgreich: "+kind.filename+". "));
            }catch(Exception e){post(()->done("Import fehlgeschlagen: "+safeError(e)));}
        });
    }
    private void scan(Uri uri){
        VerifiedModelStore.Model requested=preferred();if(requested==null){done("Bitte zuerst ein geprüftes Testmodell importieren.");return;}
        start("Analysiere sichtbare Kleidung auf deinem Gerät …");result.removeAllViews();
        worker.execute(()->{
            long begin=SystemClock.elapsedRealtime();
            Bitmap source=null,overlay=null;
            java.util.List<MaskOps.Proposal> parts;
            try{
                source=decode(uri);
                if(parser==null||loaded!=requested){closeParser();parser=new LocalParser(store.require(requested),requested);loaded=requested;}
                long ready=SystemClock.elapsedRealtime();
                int[] ids=parser.predict(pixels(source));
                java.util.List<MaskOps.Instance> detected=java.util.Collections.emptyList();
                if(store.present(VerifiedModelStore.Model.INSTANCES)){
                    if(instances==null)instances=new LocalInstances(store.require(VerifiedModelStore.Model.INSTANCES));
                    detected=instances.predict(pixels(source));
                }
                long inferred=SystemClock.elapsedRealtime();
                int w=source.getWidth(),h=source.getHeight();int[] rgb=new int[w*h];
                source.getPixels(rgb,0,w,0,0,w,h);
                overlay=Bitmap.createBitmap(MaskOps.overlay(rgb,ids),w,h,Bitmap.Config.ARGB_8888);
                parts=MaskOps.proposals(rgb,ids,w,h,detected);
                long elapsed=SystemClock.elapsedRealtime()-begin;
                Bitmap finalOverlay=overlay;overlay=null;
                post(()->{
                    result.addView(text("Erkannte Bereiche",19,INK,true));addImage(finalOverlay,dp(360));
                    result.addView(text("Sichtbare Einzelteile · zur Kontrolle",19,INK,true),lp());
                    for(MaskOps.Proposal proposal:parts){
                        MaskOps.Part p=proposal.part;
                        LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(dp(12),dp(9),dp(12),dp(9));row.setOrientation(LinearLayout.HORIZONTAL);row.setBackgroundColor(WHITE);
                        ImageView im=new ImageView(this);im.setScaleType(ImageView.ScaleType.FIT_CENTER);im.setImageBitmap(Bitmap.createBitmap(p.pixels,p.width,p.height,Bitmap.Config.ARGB_8888));
                        row.addView(im,new LinearLayout.LayoutParams(dp(105),dp(105)));
                        TextView label=text(proposal.name+"\n"+(proposal.review?"Bitte kontrollieren":"Sichtbarer Stoff"),15,INK,false);label.setPadding(dp(12),0,0,0);row.addView(label,new LinearLayout.LayoutParams(0,-2,1));
                        result.addView(row,lp());
                    }
                    if(parts.isEmpty())result.addView(text("Keine ausreichend große Kleidung erkannt.",15,MUTED,false));
                    done(String.format(Locale.GERMAN,"%d Vorschläge · %.2f s gesamt (Neuronal: %.2f s). %s",parts.size(),elapsed/1000.,(inferred-ready)/1000.,elapsed<10000?"Unter 10 s in diesem Scan.":"Zeitlimit überschritten."));
                });
            }catch(Exception e){post(()->done("Lokale Analyse fehlgeschlagen: "+safeError(e)));}
            finally{if(source!=null)source.recycle();if(overlay!=null)overlay.recycle();}
        });
    }
    private MirrorTryOn.Image pixels(Bitmap bitmap){int w=bitmap.getWidth(),h=bitmap.getHeight();int[] data=new int[w*h];bitmap.getPixels(data,0,w,0,0,w,h);return new MirrorTryOn.Image(w,h,data);}
    private MirrorTryOn.Image readPixels(Uri uri)throws Exception{Bitmap b=decode(uri);try{return pixels(b);}finally{b.recycle();}}
    private void ensureMirror()throws Exception{
        if(mirror!=null)return;
        if(!mirrorAvailable())throw new IOException("Vier Testmodelle erforderlich");
        if(parser==null||loaded!=VerifiedModelStore.Model.FASHN_PARSER){closeParser();parser=new LocalParser(store.require(VerifiedModelStore.Model.FASHN_PARSER),VerifiedModelStore.Model.FASHN_PARSER);loaded=VerifiedModelStore.Model.FASHN_PARSER;}
        mirror=new MirrorTryOn(store.require(VerifiedModelStore.Model.MIRROR_PARSE),store.require(VerifiedModelStore.Model.MIRROR_WARP),store.require(VerifiedModelStore.Model.MIRROR_GEN),parser::predict);
    }
    private void selectPerson(Uri uri){
        personReady=false;start("Lade die Modelle und analysiere den Körper lokal …");result.removeAllViews();
        worker.execute(()->{try{long t=SystemClock.elapsedRealtime();person=null;previewCache.clear();ensureMirror();person=mirror.preparePerson(readPixels(uri));post(()->{personReady=true;done(String.format(Locale.GERMAN,"Körperfoto vorbereitet · %.2f s. Wähle jetzt ein Oberteil.",(SystemClock.elapsedRealtime()-t)/1000.));});}catch(Exception|OutOfMemoryError e){person=null;post(()->done("Körperfoto konnte nicht vorbereitet werden: "+(e instanceof Exception?safeError((Exception)e):"Nicht genug Arbeitsspeicher")));}});
    }
    private void tryTop(Uri uri){
        start("Berechne die neuronale Anprobe lokal …");result.removeAllViews();
        worker.execute(()->{long start=SystemClock.elapsedRealtime();try{if(mirror==null||person==null)throw new IOException("Körperfoto bitte erneut wählen");MirrorTryOn.Image input=readPixels(uri);String key=PreviewCache.fingerprint(input);MirrorTryOn.Image rendered=previewCache.get(key);boolean cached=rendered!=null;if(!cached){MirrorTryOn.Garment cloth=mirror.prepareGarment(input);rendered=mirror.render(person,cloth);previewCache.put(key,rendered);}
            Bitmap image=Bitmap.createBitmap(rendered.pixels,rendered.w,rendered.h,Bitmap.Config.ARGB_8888);
            long elapsed=SystemClock.elapsedRealtime()-start;
            post(()->{result.addView(text("Experimentelles Ergebnis · nur Oberteil",19,INK,true));addImage(image,dp(480));done(String.format(Locale.GERMAN,"%.2f s %s. Kontrolliere insbesondere Kragen und Ärmel. Kein Passformversprechen.",elapsed/1000.,cached?"(aus RAM)":"(neu berechnet)"));});
        }catch(Exception|OutOfMemoryError e){post(()->done("Keine sichere Anprobe: "+(e instanceof Exception?safeError((Exception)e):"Nicht genug Arbeitsspeicher")));}});
    }
    private void addImage(Bitmap bitmap,int height){ImageView view=new ImageView(this);view.setAdjustViewBounds(true);view.setScaleType(ImageView.ScaleType.FIT_CENTER);view.setImageBitmap(bitmap);result.addView(view,new LinearLayout.LayoutParams(-1,height));}
    private Bitmap decode(Uri uri)throws Exception{
        if(Build.VERSION.SDK_INT>=28){
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(getContentResolver(),uri),(decoder,info,src)->{
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                int w=info.getSize().getWidth(),h=info.getSize().getHeight();
                float s=Math.min(1f,1200f/Math.max(w,h));decoder.setTargetSize(Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s)));
            });
        }
        BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;
        try(InputStream in=getContentResolver().openInputStream(uri)){BitmapFactory.decodeStream(in,null,opts);}
        if(opts.outWidth<=0||opts.outHeight<=0)throw new IOException("Ungültiges Foto.");
        int size=Math.max(opts.outWidth,opts.outHeight);int sample=1;while(size/sample>1200)sample*=2;
        opts.inJustDecodeBounds=false;opts.inSampleSize=sample;Bitmap b;
        try(InputStream in=getContentResolver().openInputStream(uri)){b=BitmapFactory.decodeStream(in,null,opts);}
        if(b==null)throw new IOException("Foto nicht lesbar.");
        Matrix m=new Matrix();
        try(InputStream in=getContentResolver().openInputStream(uri)){
            int o=new ExifInterface(in).getAttributeInt(ExifInterface.TAG_ORIENTATION,ExifInterface.ORIENTATION_NORMAL);
            switch(o){
                case ExifInterface.ORIENTATION_FLIP_HORIZONTAL:m.setScale(-1,1);break;
                case ExifInterface.ORIENTATION_FLIP_VERTICAL:m.setScale(1,-1);break;
                case ExifInterface.ORIENTATION_ROTATE_180:m.setRotate(180);break;
                case ExifInterface.ORIENTATION_ROTATE_90:m.setRotate(90);break;
                case ExifInterface.ORIENTATION_ROTATE_270:m.setRotate(270);break;
                case ExifInterface.ORIENTATION_TRANSPOSE:m.setRotate(90);m.postScale(-1,1);break;
                case ExifInterface.ORIENTATION_TRANSVERSE:m.setRotate(270);m.postScale(-1,1);break;
            }
        }catch(Exception ignored){}
        if(!m.isIdentity()){Bitmap rotated=Bitmap.createBitmap(b,0,0,b.getWidth(),b.getHeight(),m,true);if(rotated!=b)b.recycle();b=rotated;}
        return b;
    }
    private static String german(int label){
        switch(label){case 3:return "Oberteil";case 6:return "Hose";case 5:return "Rock";case 4:return "Kleid";case 15:return "Schuhe";case 9:return "Kopfbedeckung";case 10:return "Schal";case 7:return "Gürtel";case 8:return "Tasche";default:return "Kleidungsstück";}
    }
    private void selfTest(){
        start("Teste lokale ONNX-Laufzeit …");
        worker.execute(()->{
            long t=SystemClock.elapsedRealtime();
            // Tiny original ONNX Add graph, x + 2. Not a clothing model.
            byte[] model=Base64.getDecoder().decode("CAgSCENsb3NldHRlOloKEQoBeAoEYmlhcxIBeSIDQWRkEhJjbG9zZXR0ZV9zZWxmX3Rlc3QqDwgBEAElAAAAQEIEYmlhc1oPCgF4EgoKCAgBEgQKAggBYg8KAXkSCgoICAESBAoCCAFCAhAN");
            try{
                OrtEnvironment env=OrtEnvironment.getEnvironment();env.setTelemetry(false);
                try(OrtSession.SessionOptions opts=new OrtSession.SessionOptions();OrtSession s=env.createSession(model,opts);
                    OnnxTensor x=OnnxTensor.createTensor(env,FloatBuffer.wrap(new float[]{3}),new long[]{1});OrtSession.Result r=s.run(Collections.singletonMap("x",x))){
                    float[] y=(float[])r.get(0).getValue();if(y.length!=1||Math.abs(y[0]-5)>1e-5)throw new IOException("Selbsttest-Ergebnis falsch.");
                }
                post(()->done("Lokale Laufzeit funktioniert · "+(SystemClock.elapsedRealtime()-t)+" ms. Kein Foto verwendet."));
            }catch(Exception e){post(()->done("Laufzeittest fehlgeschlagen: "+safeError(e)));}
        });
    }
    private void clearModels(){
        personReady=false;start("Lösche Testmodelle …");result.removeAllViews();
        worker.execute(()->{try{closeParser();store.clear();post(()->done("Testmodelle gelöscht. Dein Schrank bleibt unverändert."));}catch(Exception e){post(()->done("Löschen fehlgeschlagen."));}});
    }
    private void closeParser()throws OrtException{person=null;previewCache.clear();try{if(mirror!=null)mirror.close();}finally{mirror=null;try{if(parser!=null)parser.close();}finally{parser=null;loaded=null;if(instances!=null){try{instances.close();}finally{instances=null;}}}}}
    private void post(Runnable work){runOnUiThread(()->{if(!closed)work.run();});}
    private static String safeError(Exception e){String m=e.getMessage();return m==null?"Unbekannter Fehler":m.replaceAll("[\\r\\n]+"," ").substring(0,Math.min(m.replaceAll("[\\r\\n]+"," ").length(),160));}
    private void exitSetup(){if(busy){new AlertDialog.Builder(this).setTitle("Einrichtung läuft").setMessage("Bitte warte, bis der aktuelle Vorgang beendet ist.").setPositiveButton("OK",null).show();}else finish();}
    @Override public void onBackPressed(){exitSetup();}
    @Override protected void onDestroy(){closed=true;if(downloadActive){worker.shutdownNow();super.onDestroy();return;}worker.execute(()->{try{closeParser();}catch(Exception ignored){}});worker.shutdown();super.onDestroy();}
}
