package de.closette.app.lab;

import ai.onnxruntime.*;
import android.Manifest;
import android.app.ActivityManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Debug;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.util.*;
import static de.closette.app.lab.FashnSamplingCore.*;

/** Only used by the distinct no-INTERNET FASHN test APK. The whole engine is
 * denied socket permission by Android, including third-party native code. */
final class FashnOrtBackend implements FashnSamplingCore.Backend {
    private final Context app;
    private final FashnPackStore store;
    private final OrtEnvironment env;
    private boolean open;
    private long peakPss;
    FashnOrtBackend(Context context,FashnPackStore store) throws OrtException {
        app=context.getApplicationContext();this.store=store;requireOffline(app);
        env=OrtEnvironment.getEnvironment();env.setTelemetry(false);
    }
    static void requireOffline(Context c){
        if(c.checkSelfPermission(Manifest.permission.INTERNET)==PackageManager.PERMISSION_GRANTED)throw new SecurityException("Die FASHN-Testapp benötigt eine gesperrte Internetberechtigung.");
    }
    long peakPssKb(){return peakPss;}
    void memoryGuard()throws Exception{
        requireOffline(app);
        ActivityManager m=(ActivityManager)app.getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo i=new ActivityManager.MemoryInfo();m.getMemoryInfo(i);
        long pss=Debug.getPss();peakPss=Math.max(peakPss,pss);
        // Keep a conservative system reserve. This is a between-block gate,
        // not an asserted upper bound on native allocations during a block.
        if(i.lowMemory||i.availMem<700L*1024*1024||pss>1800L*1024)throw new IllegalStateException("Zu wenig freier Arbeitsspeicher. Andere Apps schließen und später versuchen.");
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
        if(open)throw new IllegalStateException("Zwei KI-Modellteile gleichzeitig");
        memoryGuard();OrtSession.SessionOptions opts=options();OrtSession session;
        try{session=env.createSession(store.graph(name).getAbsolutePath(),opts);}catch(Exception|Error e){opts.close();throw e;}
        open=true;
        return new Session(){
            boolean closed;
            @Override public Tensor[] run(Map<String,Tensor> in)throws Exception{
                if(closed||!session.getInputNames().equals(in.keySet()))throw new IllegalArgumentException("KI-Eingaben passen nicht");
                Map<String,OnnxTensor> inputs=new LinkedHashMap<>();
                try{
                    for(Map.Entry<String,Tensor> e:in.entrySet())inputs.put(e.getKey(),OnnxTensor.createTensor(env,FloatBuffer.wrap(e.getValue().values()),e.getValue().shape()));
                    try(OrtSession.Result r=session.run(inputs)){Tensor[] a=new Tensor[r.size()];for(int j=0;j<a.length;j++)a[j]=out(r.get(j));peakPss=Math.max(peakPss,Debug.getPss());return a;}
                }finally{for(OnnxTensor t:inputs.values())t.close();}
            }
            @Override public void close()throws Exception{if(closed)return;closed=true;try{session.close();}finally{try{opts.close();}finally{open=false;}}}
        };
    }
    @Override public Tensor category(float t,int c)throws Exception{
        if(open||c<0||c>3||t<0||t>1)throw new IllegalArgumentException("Ungültige Kategorie");
        memoryGuard();open=true;
        try(OrtSession.SessionOptions opts=options();OrtSession s=env.createSession(store.graph("embed_time").getAbsolutePath(),opts);
            OnnxTensor time=OnnxTensor.createTensor(env,FloatBuffer.wrap(new float[]{t}),new long[]{1});
            OnnxTensor cat=OnnxTensor.createTensor(env,LongBuffer.wrap(new long[]{c}),new long[]{1});
            OrtSession.Result r=s.run(Map.of("t",time,"category",cat))){
            return checked(out(r.get(0)),1,D);
        }finally{open=false;}
    }
}
