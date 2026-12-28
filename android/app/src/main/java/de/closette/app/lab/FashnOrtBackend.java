package de.closette.app.lab;

import ai.onnxruntime.*;
import android.Manifest;
import android.app.ActivityManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Debug;
import android.os.SystemClock;
import java.io.File;
import java.io.InterruptedIOException;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.util.*;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import static de.closette.app.lab.FashnSamplingCore.*;

/** Only used by the distinct no-INTERNET FASHN test APK. The whole engine is
 * denied socket permission by Android, including third-party native code. */
final class FashnOrtBackend implements FashnSamplingCore.Backend {
    private final Context app;
    private final FashnPackStore store;
    private final OrtEnvironment env;
    private boolean open,compact;
    private File compactPerson,compactGarment;
    private long peakPss,loadMs,computeMs,guardMs,probeMs;
    private int sessions,runs;
    FashnOrtBackend(Context context,FashnPackStore store) throws OrtException {
        app=context.getApplicationContext();this.store=store;requireOffline(app);
        env=OrtEnvironment.getEnvironment();env.setTelemetry(false);
    }
    static void requireOffline(Context c){
        if(c.checkSelfPermission(Manifest.permission.INTERNET)==PackageManager.PERMISSION_GRANTED)throw new SecurityException("Die FASHN-Testapp benötigt eine gesperrte Internetberechtigung.");
    }
    long peakPssKb(){return peakPss;}
    String diagnostics(){
        return String.format(Locale.GERMAN,"Modellladen %.1f s · KI-Rechnung %.1f s · RAM-Prüfung %.1f s · %d Ladevorgänge · %s%s",
            loadMs/1000.0,computeMs/1000.0,guardMs/1000.0,sessions,compact?"Kompakt aktiv":"Original-Einbettung",
            probeMs>0?String.format(Locale.GERMAN," · Einzeltest %.1f s",probeMs/1000.0):"");
    }
    @Override public boolean compactEmbeddings(){return compact;}
    private void updatePss(){long start=SystemClock.elapsedRealtime();try{peakPss=Math.max(peakPss,Debug.getPss());}finally{guardMs+=SystemClock.elapsedRealtime()-start;}}
    void memoryGuard()throws Exception{
        long start=SystemClock.elapsedRealtime();
        try{
            requireOffline(app);
            ActivityManager m=(ActivityManager)app.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo i=new ActivityManager.MemoryInfo();m.getMemoryInfo(i);
            long pss=Debug.getPss();peakPss=Math.max(peakPss,pss);
            // Keep a conservative system reserve. This is a between-block gate,
            // not an asserted upper bound on native allocations during a block.
            if(i.lowMemory||i.availMem<700L*1024*1024||pss>1800L*1024)throw new IllegalStateException("Zu wenig freier Arbeitsspeicher. Andere Apps schließen und später versuchen.");
        }finally{guardMs+=SystemClock.elapsedRealtime()-start;}
    }
    /** One-time device check: identical synthetic input, existing full graph vs
     * derived shape-only graph. No photo is involved. Persist only technical
     * approval for this exact OS/runtime + graph generation, never pixels.
     * If validation fails, use the original graph without reinstalling weights. */
    void prepareCompact(BooleanSupplier stopped,Consumer<String> progress)throws Exception{
        cancel(stopped);
        long start=SystemClock.elapsedRealtime();boolean probed=false;
        SharedPreferences prefs=app.getSharedPreferences("fashn-compute-check",Context.MODE_PRIVATE);
        String key="patchpack-v1-ort1.22-"+Build.FINGERPRINT;
        try{
            compactPerson=store.compactGraph("embed_person");compactGarment=store.compactGraph("embed_garment");
            if(prefs.contains(key)){compact=prefs.getBoolean(key,false);return;}
            probed=true;progress.accept("Einmalige Prüfung der schnelleren KI-Einbettung");
            boolean ok=true;long fullTime=0,compactTime=0;
            for(String name:new String[]{"embed_person","embed_garment"}){
                cancel(stopped);int channels=name.equals("embed_person")?7:4,count=name.equals("embed_person")?896:1074;
                int[] ids=new int[count];for(int i=0;i<count;i++)ids[i]=i*TOKENS/count;
                float[] synthetic=new float[channels*PIXELS];
                for(int i=0;i<synthetic.length;i++)synthetic[i]=((i%257)-128)/128f;
                Tensor reference;
                long t=SystemClock.elapsedRealtime();
                try(Session s=openGraph(store.graph(name))){
                    Tensor[] result=s.run(Map.of("input",tensor(synthetic,1,channels,H,W)));
                    if(result.length!=1)throw new IllegalArgumentException("Embedding output count");
                    reference=select(result[0],ids);
                }
                fullTime+=SystemClock.elapsedRealtime()-t;
                cancel(stopped);Tensor packed;
                t=SystemClock.elapsedRealtime();
                try(Session s=openGraph(name.equals("embed_person")?compactPerson:compactGarment)){
                    Tensor[] result=s.run(Map.of("input",packEmbedding(synthetic,channels,ids)));
                    if(result.length!=1)throw new IllegalArgumentException("Embedding output count");
                    packed=compactOutput(result[0],count);
                }
                compactTime+=SystemClock.elapsedRealtime()-t;
                double squared=0,energy=0,max=0;
                for(int i=0;i<reference.values().length;i++){
                    double a=reference.values()[i],d=a-packed.values()[i];squared+=d*d;energy+=a*a;max=Math.max(max,Math.abs(d));
                }
                // The two graphs are mathematically identical. Allow only tiny
                // floating-point summation differences introduced by the device.
                if(Math.sqrt(squared/Math.max(1e-12,energy))>2e-5||max>0.002)ok=false;
            }
            cancel(stopped);
            compact=ok&&compactTime<fullTime;
            prefs.edit().putBoolean(key,compact).apply();
        }catch(InterruptedException|InterruptedIOException e){throw e;}
         catch(Exception e){compact=false;if(probed)prefs.edit().putBoolean(key,false).apply();android.util.Log.w("ClosetteAI","Optional compact embedding unavailable; original graph retained");}
        finally{
            probeMs=probed?SystemClock.elapsedRealtime()-start:0;
            // Keep the one-time probe visible but separate from real render cost.
            loadMs=computeMs=guardMs=0;sessions=runs=0;
        }
    }
    private OrtSession.SessionOptions options()throws OrtException{
        OrtSession.SessionOptions o=new OrtSession.SessionOptions();
        o.setIntraOpNumThreads(Math.max(2,Math.min(4,Runtime.getRuntime().availableProcessors())));
        o.setInterOpNumThreads(1);o.setCPUArenaAllocator(false);o.setMemoryPatternOptimization(false);
        o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.BASIC_OPT);
        return o;
    }
    private Tensor out(OnnxValue v)throws Exception{
        if(!(v instanceof OnnxTensor))throw new IllegalArgumentException("Unbekannte KI-Ausgabe");
        OnnxTensor t=(OnnxTensor)v;long[] shape=t.getInfo().getShape();int n=1;
        for(long dim:shape)n=Math.multiplyExact(n,Math.toIntExact(dim));
        if(n<1||n>18_000_000)throw new IllegalArgumentException("KI-Ausgabe zu groß");
        FloatBuffer f=t.getFloatBuffer();if(f==null||f.remaining()!=n)throw new IllegalArgumentException("Ungültiges KI-Ergebnis");
        float[] a=new float[n];f.get(a);return tensor(a,shape);
    }
    @Override public Session open(String name)throws Exception{
        File file=compact&&name.equals("embed_person")?compactPerson:compact&&name.equals("embed_garment")?compactGarment:store.graph(name);
        return openGraph(file);
    }
    private Session openGraph(File file)throws Exception{
        if(open)throw new IllegalStateException("Zwei KI-Modellteile gleichzeitig");
        memoryGuard();long loadStart=SystemClock.elapsedRealtime();
        OrtSession.SessionOptions opts=options();OrtSession session;
        try{session=env.createSession(file.getAbsolutePath(),opts);}catch(Exception|Error e){opts.close();throw e;}
        finally{loadMs+=SystemClock.elapsedRealtime()-loadStart;}
        open=true;sessions++;
        return new Session(){
            boolean closed;
            @Override public Tensor[] run(Map<String,Tensor> in)throws Exception{
                if(closed||!session.getInputNames().equals(in.keySet()))throw new IllegalArgumentException("KI-Eingaben passen nicht");
                Map<String,OnnxTensor> inputs=new LinkedHashMap<>();
                long start=SystemClock.elapsedRealtime();
                Tensor[] a;
                try{
                    for(Map.Entry<String,Tensor> e:in.entrySet())inputs.put(e.getKey(),OnnxTensor.createTensor(env,FloatBuffer.wrap(e.getValue().values()),e.getValue().shape()));
                    try(OrtSession.Result r=session.run(inputs)){a=new Tensor[r.size()];for(int j=0;j<a.length;j++)a[j]=out(r.get(j));runs++;}
                }finally{for(OnnxTensor t:inputs.values())t.close();computeMs+=SystemClock.elapsedRealtime()-start;}
                updatePss();return a;
            }
            @Override public void close()throws Exception{if(closed)return;closed=true;long t=SystemClock.elapsedRealtime();try{session.close();}finally{try{opts.close();}finally{open=false;loadMs+=SystemClock.elapsedRealtime()-t;}}}
        };
    }
    private Tensor runCategory(OrtSession s,float t,int c)throws Exception{
        if(c<0||c>3||t<0||t>1)throw new IllegalArgumentException("Ungültige Kategorie");
        long start=SystemClock.elapsedRealtime();Tensor result;
        try(OnnxTensor time=OnnxTensor.createTensor(env,FloatBuffer.wrap(new float[]{t}),new long[]{1});
            OnnxTensor cat=OnnxTensor.createTensor(env,LongBuffer.wrap(new long[]{c}),new long[]{1});
            OrtSession.Result r=s.run(Map.of("t",time,"category",cat))){
            result=checked(out(r.get(0)),1,D);runs++;
        }finally{computeMs+=SystemClock.elapsedRealtime()-start;}
        updatePss();return result;
    }
    // Same 15 time/category computations, one small session instead of 15.
    @Override public Tensor[][] categorySchedule(int category,Profile profile,BooleanSupplier stopped)throws Exception{
        if(open)throw new IllegalStateException("Zwei KI-Modellteile gleichzeitig");
        memoryGuard();open=true;long loadStart=SystemClock.elapsedRealtime();
        try(OrtSession.SessionOptions opts=options();OrtSession s=env.createSession(store.graph("embed_time").getAbsolutePath(),opts)){
            loadMs+=SystemClock.elapsedRealtime()-loadStart;sessions++;
            Tensor[][] result=new Tensor[profile.steps][];
            for(int step=0;step<profile.steps;step++){
                int paths=step<profile.guided?2:1;result[step]=new Tensor[paths];
                for(int j=0;j<paths;j++){cancel(stopped);result[step][j]=runCategory(s,schedule(step,profile.steps),j==0?category:0);}
            }
            return result;
        }finally{open=false;}
    }
    @Override public Tensor category(float t,int c)throws Exception{
        if(open)throw new IllegalArgumentException("Ungültige Kategorie");
        memoryGuard();open=true;long loadStart=SystemClock.elapsedRealtime();
        try(OrtSession.SessionOptions opts=options();OrtSession s=env.createSession(store.graph("embed_time").getAbsolutePath(),opts)){
            loadMs+=SystemClock.elapsedRealtime()-loadStart;sessions++;return runCategory(s,t,c);
        }finally{open=false;}
    }
}
