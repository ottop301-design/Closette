package de.closette.app.lab;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.*;
import de.closette.app.MainActivity;

/** User-initiated offline image processing. No input photos in intents,
 * notification content, or on disk. A bounded CPU wake lock is held only
 * while the job is in progress. Never restarts a killed job automatically. */
public final class FashnForegroundService extends Service {
    private static final String CHANNEL="closette_ki_progress",CANCEL="de.closette.app.fashn.CANCEL";
    private static final int ID=4101,DONE=4102;
    private static final long MAX_RUN=45*60_000L,MAX_SILENCE=8*60_000L,IDLE_GRACE=3000;
    private final Handler main=new Handler(Looper.getMainLooper());
    private FashnRuntime runtime;
    private PowerManager.WakeLock wake;
    private long started,lastStart;
    private boolean foreground,cancelling,normalStop;
    private int lastId;
    private NotificationManager manager;
    @Override public void onCreate(){
        super.onCreate();
        manager=getSystemService(NotificationManager.class);
        NotificationChannel channel=new NotificationChannel(CHANNEL,"Closette KI-Anprobe",NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Fortschritt der lokal berechneten Anprobe");channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
        try{runtime=FashnRuntime.get(this);}catch(Exception e){runtime=null;}
    }
    @Override public IBinder onBind(Intent intent){return null;}
    private PendingIntent openApp(){
        Intent i=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this,4101,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification notification(String title,String message,int done,int total,boolean ongoing){
        Notification.Builder b=new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_gallery)
            .setContentTitle(title).setContentText(message).setStyle(new Notification.BigTextStyle().bigText(message))
            .setContentIntent(openApp()).setOnlyAlertOnce(true).setOngoing(ongoing).setAutoCancel(!ongoing)
            .setVisibility(Notification.VISIBILITY_PRIVATE);
        if(ongoing){
            b.setProgress(total>0?total:100,total>0?Math.max(0,Math.min(done,total)):0,total<=0);
            Intent c=new Intent(this,FashnForegroundService.class).setAction(CANCEL);
            b.addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel,"Abbrechen",
                PendingIntent.getService(this,4102,c,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE)).build());
        }
        return b.build();
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){
        long now=SystemClock.elapsedRealtime();lastStart=now;lastId=id;normalStop=false;
        if(!foreground){
            started=now;cancelling=false;
            try{
                Notification n=notification("Closette · KI-Anprobe","Lokale Berechnung wird vorbereitet",0,0,true);
                if(Build.VERSION.SDK_INT>=29)startForeground(ID,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);else startForeground(ID,n);
                foreground=true;
                PowerManager pm=getSystemService(PowerManager.class);
                wake=pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"closette:fashn");wake.setReferenceCounted(false);wake.acquire(MAX_RUN);
            }catch(RuntimeException e){if(runtime!=null)runtime.cancelFromService("Hintergrundberechnung konnte nicht gestartet werden.");stopSelf();return START_NOT_STICKY;}
        }
        if(intent!=null&&CANCEL.equals(intent.getAction()))cancel("Berechnung abgebrochen.");
        else if(runtime!=null){cancelling=false;runtime.launchPending();}
        main.removeCallbacks(tick);main.post(tick);return START_NOT_STICKY;
    }
    private void notifyIfAllowed(int id,Notification n){
        try{if(manager.areNotificationsEnabled())manager.notify(id,n);}catch(SecurityException ignored){}
    }
    private void cancel(String reason){cancelling=true;if(runtime!=null)runtime.cancelFromService(reason);}
    private final Runnable tick=new Runnable(){@Override public void run(){
        if(runtime==null){stopSelf();return;}
        long now=SystemClock.elapsedRealtime();FashnRuntime.Snapshot s=runtime.snapshot();
        if(runtime.busy()){
            if(!cancelling&&(now-started>=MAX_RUN||s!=null&&!s.terminal()&&now-s.updatedAt()>=MAX_SILENCE))cancel("Die KI-Berechnung wurde wegen zu langer Laufzeit beendet.");
            if(cancelling||s==null)notifyIfAllowed(ID,notification("Closette · KI-Anprobe",cancelling?"Berechnung wird beendet":"Lokale KI wird gestartet",0,0,true));
            else notifyIfAllowed(ID,notification("Closette · KI-Anprobe",s.message(),s.done(),s.total(),true));
        }else if(now-lastStart>=IDLE_GRACE){
            if(s!=null&&s.terminal()&&!cancelling&&s.image()!=null)notifyIfAllowed(DONE,notification("Closette · Anprobe fertig","Tippe, um das Ergebnis zu sehen.",0,0,false));
            normalStop=true;if(stopSelfResult(lastId))return;normalStop=false;
        }
        main.postDelayed(this,1500);
    }};
    @Override public void onTimeout(int startId,int foregroundServiceType){cancel("Android hat die maximale Hintergrundlaufzeit erreicht.");stopSelf();}
    @Override public void onTaskRemoved(Intent i){cancel("Closette wurde geschlossen.");stopSelf();super.onTaskRemoved(i);}
    @Override public void onDestroy(){
        main.removeCallbacks(tick);
        if(!normalStop&&runtime!=null&&runtime.busy())runtime.cancelFromService("Hintergrundberechnung beendet.");
        if(wake!=null&&wake.isHeld())wake.release();
        if(foreground)stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
