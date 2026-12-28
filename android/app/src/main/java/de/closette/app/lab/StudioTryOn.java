package de.closette.app.lab;

import android.graphics.Bitmap;
import android.content.Context;
import android.graphics.BitmapFactory;
import android.os.SystemClock;
import android.util.Base64;
import java.io.*;
import java.util.concurrent.*;

/** A single local worker; new selections replace queued ones. Images never leave the device; reviewed FASHN results may be stored privately. */
public final class StudioTryOn implements AutoCloseable {
    private static final int MAX_URI=8*1024*1024;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final VerifiedModelStore store;
    private final Listener listener;
    private final PreviewCache cache=new PreviewCache();
    private LocalParser parser;
    private LocalInstances instances;
    private MirrorTryOn mirror;
    private MirrorTryOn.Person person;
    private String personHash;
    private Job pending,activeJob;
    private FashnRender fashn;
    private final ProgressListener progressListener;
    private boolean running,closed,reset,scanBusy,purgeDisk;
    private long epoch;
    public interface Listener {void result(String token,String message,String image,boolean cached,long elapsed);}
    public interface ProgressListener {void progress(String token,String message,int done,int total);}
    private static final class Job {
        volatile String token;final String person,garment;final long epoch;String pose,view,second,prior,prior2;
        FashnSamplingCore.Profile profile=FashnSamplingCore.Profile.HD;
        int kind,kind2,done,total;String message="Lokale KI wird gestartet";
        Job(String t,String p,String g,long e){token=t;person=p;garment=g;epoch=e;}
        boolean same(String p,String g,int k,String s,int k2,String po,String v,FashnSamplingCore.Profile pf,String pr,String pr2){
            return pose!=null&&kind==k&&kind2==k2&&person.equals(p)&&garment.equals(g)
                &&java.util.Objects.equals(second,s)&&pose.equals(po)&&view.equals(v)&&profile==pf&&java.util.Objects.equals(prior,pr)&&java.util.Objects.equals(prior2,pr2);
        }
    }
    public StudioTryOn(Context context,File modelDir,Listener listener,ProgressListener progress)throws IOException {store=new VerifiedModelStore(modelDir);this.listener=listener;progressListener=progress;try{fashn=new FashnRender(context,modelDir);}catch(Exception e){android.util.Log.w("ClosetteAI","Offline FASHN initialization unavailable",e);}}
    public boolean fashnReady(){return fashn!=null&&fashn.ready();}
    public synchronized boolean canSubmitFashn(String token,String base,String garment,int kind,String second,int kind2,String pose,String view,FashnSamplingCore.Profile profile,String prior,String prior2){
        if(profile==null||closed||!fashnReady()||token==null||!token.matches("[0-9a-zA-Z_-]{1,80}")||!data(base)||!data(garment)||kind<1||kind>3||pose==null||pose.length()>8192||!("front".equals(view)||"back".equals(view)))return false;
        boolean two=second!=null&&!second.isEmpty();
        if(profile==FashnSamplingCore.Profile.REFINE){
            if(!data(prior)||!prior.startsWith("data:image/png;base64,")||two&&(!data(prior2)||!prior2.startsWith("data:image/png;base64,")))return false;
        }else if(prior!=null||prior2!=null)return false;
        return !two||data(second)&&kind==2&&(kind2==1||kind2==3);
    }
    public synchronized boolean submitFashn(String token,String base,String garment,int kind,String second,int kind2,String pose,String view,FashnSamplingCore.Profile profile,String prior,String prior2){
        if(!canSubmitFashn(token,base,garment,kind,second,kind2,pose,view,profile,prior,prior2))return false;
        // A recreated UI can reattach to exactly the same active request, without
        // restarting the model. No fuzzy matching or reliance on clothing IDs.
        for(Job old:new Job[]{pending,activeJob})if(old!=null&&old.epoch==epoch&&old.same(base,garment,kind,second,kind2,pose,view,profile,prior,prior2)){
            old.token=token;progressListener.progress(token,old.message,old.done,old.total);return true;
        }
        Job j=new Job(token,base,garment,++epoch);j.pose=pose;j.kind=kind;j.second=second;j.kind2=kind2;j.view=view;j.profile=profile;j.prior=prior;j.prior2=prior2;pending=j;schedule();return true;
    }
    public synchronized boolean fashnBusy(){return pending!=null&&pending.pose!=null||activeJob!=null&&activeJob.pose!=null;}
    private synchronized void report(Job j,String message,int done,int total){
        if(stopped(j))return;j.message=message;j.done=done;j.total=total;progressListener.progress(j.token,message,done,total);
    }
    private synchronized boolean stopped(Job j){return closed||j.epoch!=epoch;}
    public static final VerifiedModelStore.Model[] REQUIRED={VerifiedModelStore.Model.FASHN_PARSER,VerifiedModelStore.Model.MIRROR_PARSE,VerifiedModelStore.Model.MIRROR_WARP,VerifiedModelStore.Model.MIRROR_GEN};
    public int count(){int n=0;for(VerifiedModelStore.Model m:REQUIRED)if(store.present(m))n++;return n;}
    private static boolean data(String s){return s!=null&&s.length()<=MAX_URI&&(s.startsWith("data:image/jpeg;base64,")||s.startsWith("data:image/png;base64,")||s.startsWith("data:image/webp;base64,"));}
    public synchronized boolean submit(String token,String base,String garment,String view,String category){
        if(closed||token==null||!token.matches("[0-9a-zA-Z_-]{1,80}")||!"front".equals(view)||!"T-Shirt".equals(category)||!data(base)||!data(garment)||count()!=4)return false;
        pending=new Job(token,base,garment,++epoch);schedule();return true;
    }
    public synchronized void cancel(boolean forget){epoch++;pending=null;if(forget){reset=true;schedule();}}
    public synchronized void purgeStoredFashn(){purgeDisk=true;cancel(true);}
    private synchronized void schedule(){if(!running&&!closed){running=true;worker.execute(this::drain);}}
    private void drain(){
        while(true){Job j;boolean clear,purge;
            synchronized(this){clear=reset;reset=false;purge=purgeDisk;purgeDisk=false;j=pending;pending=null;activeJob=j;if(j==null&&!clear&&!purge){running=false;return;}}
            if(clear){release();if(fashn!=null)fashn.clearCache();}if(purge&&fashn!=null)fashn.clearStoredCache();if(j==null)continue;long start=SystemClock.elapsedRealtime();
            String result=null,msg;boolean cached=false;
            try{
                if(j.pose!=null){
                    release(); // never keep MIRROR/parser sessions resident during FASHN
                    MirrorTryOn.Image base=decode(j.person),cloth=decode(j.garment);
                    FashnRender.Part first=new FashnRender.Part(cloth,j.kind,j.prior==null?null:decode(j.prior));
                    FashnRender.Part[] parts=j.second==null||j.second.isEmpty()?new FashnRender.Part[]{first}:new FashnRender.Part[]{first,new FashnRender.Part(decode(j.second),j.kind2,j.prior2==null?null:decode(j.prior2))};
                    FashnRender.Result r=fashn.render(base,parts,j.view,j.pose,j.profile,()->stopped(j),(message,done,total)->report(j,message,done,total));
                    cached=r.cached();result=encodePng(r.image());msg="FASHN v1.5 · "+j.profile.name()+" · "+(r.peakPssKb()/1024)+" MiB PSS gemessen · "+r.diagnostics();
                }else{
                if(count()!=4)throw new IOException("KI-Modelle fehlen. Bitte zuerst einrichten.");
                ensure();MirrorTryOn.Image base=decode(j.person),garment=decode(j.garment);String ph=PreviewCache.fingerprint(base),gh=PreviewCache.fingerprint(garment);
                if(!ph.equals(personHash)||person==null){cache.clear();person=null;personHash=null;person=mirror.preparePerson(base);personHash=ph;}
                MirrorTryOn.Image out=cache.get(gh);cached=out!=null;
                if(out==null){out=mirror.render(person,mirror.prepareGarment(garment));cache.put(gh,out);}
                result=encode(out);msg="Neuronale Vorschau · nur T-Shirt";}
            }catch(OutOfMemoryError e){release();if(fashn!=null)fashn.clearCache();msg="Nicht genügend Arbeitsspeicher für die Anprobe.";}
             catch(Exception e){String m=e.getMessage();msg=m==null?"Anprobe fehlgeschlagen":m.replace((char)10,' ').replace((char)13,' ');if(msg.length()>180)msg=msg.substring(0,180);}
            synchronized(this){activeJob=null;if(!closed&&j.epoch==epoch)listener.result(j.token,msg,result,cached,SystemClock.elapsedRealtime()-start);}
        }
    }
    public interface ScanListener {void result(String token,String message,String labels,int w,int h,long elapsed);}
    public boolean scanAvailable(){return store.present(VerifiedModelStore.Model.FASHN_PARSER);}
    /** Same serial worker as rendering: never load two independent native runtimes.
     * Return semantic labels in original photo coordinates, not personal pixels. */
    public synchronized boolean submitScan(String token,String input,ScanListener callback){
        if(closed||scanBusy||!scanAvailable()||!data(input)||token==null||!token.matches("[0-9a-zA-Z_-]{1,80}"))return false;
        scanBusy=true;worker.execute(()->{
            long start=SystemClock.elapsedRealtime();String encoded=null,message="";int w=0,h=0;
            try{
                if(parser==null)parser=new LocalParser(store.require(VerifiedModelStore.Model.FASHN_PARSER),VerifiedModelStore.Model.FASHN_PARSER);
                MirrorTryOn.Image image=decode(input);w=image.w;h=image.h;
                int[] ids=parser.predict(image);
                byte[] packed=MaskOps.encodeRuns(ids);
                if(packed.length>420000)throw new IOException("KI-Maske zu fragmentiert. Bitte ein klareres Foto verwenden.");
                encoded="rle:"+Base64.encodeToString(packed,Base64.NO_WRAP);
            }catch(OutOfMemoryError e){release();message="Nicht genügend Arbeitsspeicher für die Freistellung.";}
             catch(Exception e){message="Lokale Kleidungsanalyse nicht möglich. Prüfe das KI-Modell.";}
            synchronized(this){scanBusy=false;if(!closed)callback.result(token,message,encoded,w,h,SystemClock.elapsedRealtime()-start);}
        });return true;
    }
    public boolean instanceAvailable(){return store.present(VerifiedModelStore.Model.INSTANCES);}
    /** Return independent clothing masks, not a single combined foreground. */
    public synchronized boolean submitInstances(String token,String input,ScanListener callback){
        if(closed||scanBusy||!instanceAvailable()||!data(input)||token==null||!token.matches("[0-9a-zA-Z_-]{1,80}"))return false;
        scanBusy=true;worker.execute(()->{
            long start=SystemClock.elapsedRealtime();String encoded=null,message="";int w=0,h=0;
            try{
                if(instances==null)instances=new LocalInstances(store.require(VerifiedModelStore.Model.INSTANCES));
                MirrorTryOn.Image image=decode(input);w=image.w;h=image.h;
                org.json.JSONArray list=new org.json.JSONArray();
                int size=0;
                for(MaskOps.Instance item:instances.predict(image)){
                    int[] ids=new int[w*h];for(int i=0;i<ids.length;i++)ids[i]=item.mask[i]?1:0;
                    byte[] packed=MaskOps.encodeRuns(ids);
                    if(packed.length>180000||(size+=packed.length)>600000)continue;
                    org.json.JSONObject o=new org.json.JSONObject();o.put("kind",item.kind);o.put("score",item.score);o.put("mask","rle:"+Base64.encodeToString(packed,Base64.NO_WRAP));list.put(o);
                }
                encoded=list.toString();
            }catch(OutOfMemoryError e){release();message="Nicht genügend Arbeitsspeicher für die Kleidungs-KI.";}
             catch(Exception e){message="Kleidungs-KI konnte nicht ausgeführt werden. Modell in KI-Einrichtung prüfen.";android.util.Log.w("ClosetteAI","Instance inference failed",e);}
            synchronized(this){scanBusy=false;if(!closed)callback.result(token,message,encoded,w,h,SystemClock.elapsedRealtime()-start);}
        });return true;
    }
    private void ensure()throws Exception{
        if(mirror!=null)return;
        try{if(parser==null)parser=new LocalParser(store.require(VerifiedModelStore.Model.FASHN_PARSER),VerifiedModelStore.Model.FASHN_PARSER);
            mirror=new MirrorTryOn(store.require(VerifiedModelStore.Model.MIRROR_PARSE),store.require(VerifiedModelStore.Model.MIRROR_WARP),store.require(VerifiedModelStore.Model.MIRROR_GEN),parser::predict);
        }catch(Exception e){release();throw e;}
    }
    private static MirrorTryOn.Image decode(String uri)throws Exception{
        byte[] raw=Base64.decode(uri.substring(uri.indexOf(',')+1),Base64.DEFAULT);BitmapFactory.Options o=new BitmapFactory.Options();o.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(raw,0,raw.length,o);
        if(o.outWidth<=0||o.outHeight<=0||o.outWidth>10000||o.outHeight>10000)throw new IOException("Ungültiges Foto.");int sample=1;while(Math.max(o.outWidth,o.outHeight)/sample>1600)sample*=2;o.inJustDecodeBounds=false;o.inSampleSize=sample;o.inPreferredConfig=Bitmap.Config.ARGB_8888;
        Bitmap b=BitmapFactory.decodeByteArray(raw,0,raw.length,o);if(b==null)throw new IOException("Foto nicht lesbar.");
        try{int w=b.getWidth(),h=b.getHeight();if(Math.max(w,h)>1200){double s=1200.0/Math.max(w,h);Bitmap scaled=Bitmap.createScaledBitmap(b,Math.max(1,(int)Math.round(w*s)),Math.max(1,(int)Math.round(h*s)),true);if(scaled!=b)b.recycle();b=scaled;w=b.getWidth();h=b.getHeight();}int[] p=new int[w*h];b.getPixels(p,0,w,0,0,w,h);return new MirrorTryOn.Image(w,h,p);}finally{b.recycle();}
    }
    private static String encode(MirrorTryOn.Image image)throws IOException{
        Bitmap b=Bitmap.createBitmap(image.pixels,image.w,image.h,Bitmap.Config.ARGB_8888);try(ByteArrayOutputStream out=new ByteArrayOutputStream()){if(!b.compress(Bitmap.CompressFormat.JPEG,93,out))throw new IOException("Bildkodierung fehlgeschlagen");return "data:image/jpeg;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP);}finally{b.recycle();}
    }
    private static String encodePng(MirrorTryOn.Image im)throws IOException{Bitmap b=Bitmap.createBitmap(im.pixels,im.w,im.h,Bitmap.Config.ARGB_8888);try(ByteArrayOutputStream o=new ByteArrayOutputStream()){if(!b.compress(Bitmap.CompressFormat.PNG,100,o))throw new IOException("Bildkodierung fehlgeschlagen");return "data:image/png;base64,"+Base64.encodeToString(o.toByteArray(),Base64.NO_WRAP);}finally{b.recycle();}}
    public synchronized void beforeSetup(Runnable r){cancel(true);if(!closed)worker.execute(r);}
    public void invalidateFashn(){purgeStoredFashn();if(fashn!=null)try{fashn.store.invalidate();}catch(Exception ignored){}}
    private void release(){try{if(instances!=null)instances.close();}catch(Exception ignored){}finally{instances=null;}person=null;personHash=null;cache.clear();try{if(mirror!=null)mirror.close();}catch(Exception ignored){}finally{mirror=null;}try{if(parser!=null)parser.close();}catch(Exception ignored){}finally{parser=null;}}
    @Override public synchronized void close(){if(closed)return;closed=true;epoch++;pending=null;worker.execute(this::release);worker.shutdown();}
}
