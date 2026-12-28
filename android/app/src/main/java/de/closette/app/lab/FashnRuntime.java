package de.closette.app.lab;

import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.io.File;
import java.io.IOException;

/** Process-local single worker, independent of the WebView/Activity lifetime.
 * Inputs remain in app memory; reviewed results may be cached privately by the worker. */
public final class FashnRuntime {
    private static FashnRuntime instance;
    public static synchronized FashnRuntime get(Context c)throws IOException {
        if(instance==null)instance=new FashnRuntime(c.getApplicationContext());
        return instance;
    }
    public interface Ui {
        void progress(String token,String message,int done,int total);
        void result(String token,String message,String image,boolean cached,long elapsed);
    }
    public record Snapshot(String token,String message,int done,int total,boolean terminal,String image,boolean cached,long elapsed,long updatedAt){}
    public final StudioTryOn worker;
    private final Context app;
    private final Handler main=new Handler(Looper.getMainLooper());
    private volatile Ui ui;
    private final java.util.concurrent.atomic.AtomicReference<Snapshot> last=new java.util.concurrent.atomic.AtomicReference<>();
    private record Request(String token,String base,String garment,int kind,String second,int kind2,String pose,String view,FashnSamplingCore.Profile profile,String prior,String prior2){}
    private Request pending;
    private FashnRuntime(Context c)throws IOException{
        app=c;
        worker=new StudioTryOn(c,new File(c.getNoBackupFilesDir(),"closette-ai-lab"),
            (token,message,image,cached,elapsed)->publish(new Snapshot(token,message,0,0,true,image,cached,elapsed,SystemClock.elapsedRealtime())),
            (token,message,done,total)->publish(new Snapshot(token,message,done,total,false,null,false,0,SystemClock.elapsedRealtime())));
    }
    public void attach(Ui u){ui=u;}
    public void detach(Ui u){if(ui==u)ui=null;}
    public Snapshot snapshot(){return last.get();}
    public synchronized boolean busy(){return pending!=null||worker.fashnBusy();}
    private void publish(Snapshot s){
        // No callback takes the runtime monitor while the worker is locked.
        // Compare-and-set prevents stale model callbacks overwriting new jobs.
        while(true){
            Snapshot previous=last.get();
            if(previous==null||!s.token().equals(previous.token())||previous.terminal())return;
            if(last.compareAndSet(previous,s))break;
        }
        main.post(()->{if(last.get()==s)deliver(s);});
    }
    private void deliver(Snapshot s){
        Ui target=ui;if(target==null||s==null||last.get()!=s)return;
        if(s.terminal())target.result(s.token(),s.message(),s.image(),s.cached(),s.elapsed());
        else target.progress(s.token(),s.message(),s.done(),s.total());
    }
    /** Called on Activity resume as well as from foreground work. */
    public void replay(){main.post(()->deliver(last.get()));}
    public synchronized boolean submit(String token,String base,String garment,int kind,String second,int kind2,String pose,String view,FashnSamplingCore.Profile profile){
        return submit(token,base,garment,kind,second,kind2,pose,view,profile,null,null);
    }
    public synchronized boolean submit(String token,String base,String garment,int kind,String second,int kind2,String pose,String view,FashnSamplingCore.Profile profile,String prior,String prior2){
        if(!worker.canSubmitFashn(token,base,garment,kind,second,kind2,pose,view,profile,prior,prior2))return false;
        // User initiated while Activity visible. Never start automatically from a
        // background receiver. The Intent carries no personal data. Work is only
        // submitted after the service has successfully entered the foreground.
        last.set(new Snapshot(token,"Lokale KI wird gestartet",0,0,false,null,false,0,SystemClock.elapsedRealtime()));
        pending=new Request(token,base,garment,kind,second,kind2,pose,view,profile,prior,prior2);
        try{app.startForegroundService(new Intent(app,FashnForegroundService.class));}
        catch(RuntimeException e){pending=null;last.set(null);worker.cancel(false);return false;}
        return true;
    }
    synchronized void launchPending(){
        Request r=pending;pending=null;
        Snapshot s=last.get();if(r==null||s==null||!r.token().equals(s.token())||s.terminal())return;
        if(!worker.submitFashn(r.token(),r.base(),r.garment(),r.kind(),r.second(),r.kind2(),r.pose(),r.view(),r.profile(),r.prior(),r.prior2()))
            publish(new Snapshot(r.token(),"KI-Anprobe konnte nicht gestartet werden.",0,0,true,null,false,0,SystemClock.elapsedRealtime()));
    }
    public synchronized void purgeStoredFashn(){pending=null;last.set(null);worker.purgeStoredFashn();}
    public synchronized void cancel(boolean forget){pending=null;last.set(null);worker.cancel(forget);}
    public synchronized void cancelFromService(String message){
        Snapshot s=last.get();pending=null;worker.cancel(false);
        if(s!=null&&!s.terminal())publish(new Snapshot(s.token(),message,0,0,true,null,false,0,SystemClock.elapsedRealtime()));
    }
}
