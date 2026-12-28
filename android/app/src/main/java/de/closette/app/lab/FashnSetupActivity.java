package de.closette.app.lab;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.*;
import java.io.*;
import java.util.concurrent.*;

/** Offline test setup. Public model URLs are opened in the user's browser,
 * never in the app, and carry no profile contents or personal data. */
public final class FashnSetupActivity extends Activity {
    private static final String ORIGINAL="https://huggingface.co/fashn-ai/fashn-vton-1.5/resolve/main/model.safetensors";
    private static final String PARSER="https://huggingface.co/faisal-shohag/fashn-human-parser-onnx/resolve/main/onnx/model_quantized.onnx";
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private FashnPackStore pack;private VerifiedModelStore parser;private TextView state,progress;
    private Button modelImport,parserImport,modelDownload,parserDownload,back;private volatile boolean busy,closed;
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        try{FashnOrtBackend.requireOffline(this);pack=new FashnPackStore(this);parser=new VerifiedModelStore(new File(getNoBackupFilesDir(),"closette-ai-lab"));}catch(Exception e){finish();return;}
        ScrollView scroll=new ScrollView(this);LinearLayout page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);page.setPadding(dp(20),dp(16),dp(20),dp(24));scroll.addView(page);scroll.setFillViewport(true);setContentView(scroll);
        TextView title=text("closette. · KI-Test",28);page.addView(title);
        page.addView(text("Einmalige Einrichtung",22));
        page.addView(text("Die Testapp hat keine Internetberechtigung. Lade nur die zwei öffentlichen Modelldateien im Browser herunter und importiere sie hier. Fotos verlassen die App nicht.",15));
        state=text("",16);page.addView(state);
        modelDownload=button(page,"1. FASHN-Modell im Browser laden (1,94 GB)",()->browser(ORIGINAL));
        modelImport=button(page,"FASHN-Datei importieren",()->pick(301));
        parserDownload=button(page,"2. Körpererkennung im Browser laden (67 MB)",()->browser(PARSER));
        parserImport=button(page,"Parser-Datei importieren",()->pick(302));
        page.addView(text("Für die Einrichtung benötigt Closette vorübergehend rund 4,1 GB freien Gerätespeicher zusätzlich zur heruntergeladenen Datei. Danach bleiben ca. 2 GB Modelldaten. Modellimport kann mehrere Minuten dauern.",14));
        progress=text("",15);page.addView(progress);
        back=button(page,"Zurück zum Studio",this::finish);refresh();
    }
    private int dp(int x){return Math.round(x*getResources().getDisplayMetrics().density);}
    private TextView text(String s,int size){TextView v=new TextView(this);v.setText(s);v.setTextSize(size);v.setTextColor(0xff24382b);v.setPadding(0,dp(9),0,dp(9));return v;}
    private Button button(LinearLayout parent,String title,Runnable run){Button b=new Button(this);b.setAllCaps(false);b.setText(title);b.setMinHeight(dp(48));b.setOnClickListener(v->run.run());parent.addView(b,new LinearLayout.LayoutParams(-1,-2));return b;}
    private void refresh(){if(closed)return;state.setText((pack.present()?"✓ FASHN-Modell installiert":"FASHN-Modell fehlt")+"\n"+(parser.present(VerifiedModelStore.Model.FASHN_PARSER)?"✓ Körpererkennung installiert":"Körpererkennung fehlt"));for(Button b:new Button[]{modelImport,parserImport,modelDownload,parserDownload,back})b.setEnabled(!busy);}
    private void browser(String url){if(busy)return;try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}catch(Exception e){progress.setText("Öffne die Modellseite im Browser: "+url);}}
    private void pick(int kind){if(busy)return;Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType("*/*");i.addCategory(Intent.CATEGORY_OPENABLE);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);startActivityForResult(i,kind);}
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);if(result!=RESULT_OK||data==null||data.getData()==null||busy||(request!=301&&request!=302))return;
        Uri uri=data.getData();busy=true;progress.setText("Datei wird lokal geprüft …");refresh();
        worker.execute(()->{
            String msg;
            try(InputStream in=getContentResolver().openInputStream(uri)){
                if(in==null)throw new IOException("Datei nicht verfügbar");
                if(request==301)pack.install(in,(phase,done,total)->post(()->progress.setText(phase+" · "+Math.round(100.0*done/total)+" %")));
                else if(parser.importFile(in)!=VerifiedModelStore.Model.FASHN_PARSER)throw new IOException("Bitte die FASHN-Körpererkennung auswählen");
                msg="Datei vollständig geprüft und eingerichtet.";
            }catch(Exception|OutOfMemoryError e){msg="Einrichtung fehlgeschlagen: "+(e.getMessage()==null?"Datei oder Speicher prüfen":e.getMessage());}
            final String resultText=msg;
            post(()->{busy=false;progress.setText(resultText);refresh();});
        });
    }
    private void post(Runnable r){runOnUiThread(()->{if(!closed)r.run();});}
    @Override public void onBackPressed(){if(busy){progress.setText("Bitte warte, bis die lokale Modelleinstellung abgeschlossen ist.");return;}super.onBackPressed();}
    @Override protected void onDestroy(){closed=true;worker.shutdownNow();super.onDestroy();}
}
