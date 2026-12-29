package de.closette.app.lab;

import android.content.Context;
import java.io.File;
import java.util.function.BooleanSupplier;
import org.json.JSONArray;

/** Actual offline FASHN execution. Re-parse after each piece; parser model is
 * released before the generator. Registered garment data is only the initial
 * state of refinement; no 2D image can be published as a neural result. */
final class FashnRender {
    final Context context;final FashnPackStore store;final VerifiedModelStore parserStore;
    final PreviewCache cache=new PreviewCache();
    private final FashnDiskCache disk;
    private final FashnPrefixCache prefix=new FashnPrefixCache();
    private final FashnBodyCache bodyCache=new FashnBodyCache();
    void clearCache(){cache.clear();prefix.clear();bodyCache.clear();}
    void clearStoredCache(){clearCache();disk.clear();}
    interface Progress{void update(String msg,int done,int total);}
    record Part(MirrorTryOn.Image photo,int kind,MirrorTryOn.Image prior){Part(MirrorTryOn.Image photo,int kind){this(photo,kind,null);}}
    record Result(MirrorTryOn.Image image,boolean cached,long peakPssKb,String diagnostics){}
    FashnRender(Context c,File parserDir)throws Exception{
        context=c.getApplicationContext();FashnOrtBackend.requireOffline(context);
        store=new FashnPackStore(context);parserStore=new VerifiedModelStore(parserDir);
        new FashnDiskCache(new File(context.getNoBackupFilesDir(),"closette-tryon-results-v1")).clear();
        new FashnDiskCache(new File(context.getNoBackupFilesDir(),"closette-tryon-results-v2")).clear();
        disk=new FashnDiskCache(new File(context.getNoBackupFilesDir(),"closette-tryon-results-v3"));
    }
    boolean ready(){return store.present()&&parserStore.present(VerifiedModelStore.Model.FASHN_PARSER);}
    private static void cancel(BooleanSupplier stopped)throws Exception{if(stopped.getAsBoolean()||Thread.currentThread().isInterrupted())throw new InterruptedException("Abgebrochen");}
    static float[][] parsePose(String json)throws Exception{
        JSONArray a=new JSONArray(json);if(a.length()!=33)throw new IllegalArgumentException("33 Körperpunkte nötig");float[][] p=new float[33][3];
        for(int i=0;i<33;i++){JSONArray v=a.getJSONArray(i);if(v.length()!=3)throw new IllegalArgumentException("Ungültige Körperpunkte");for(int j=0;j<3;j++){double x=v.getDouble(j);if(!Double.isFinite(x)||x<0||x>1)throw new IllegalArgumentException("Ungültige Körperpunkte");p[i][j]=(float)x;}}
        return p;
    }
    private int[] parse(File f,MirrorTryOn.Image im)throws Exception{try(LocalParser p=new LocalParser(f,VerifiedModelStore.Model.FASHN_PARSER)){return p.predict(im);}}
    Result render(MirrorTryOn.Image original,Part[] parts,String view,String poseJson,FashnSamplingCore.Profile profile,BooleanSupplier stopped,Progress progress)throws Exception{
        FashnOrtBackend.requireOffline(context);cancel(stopped);
        if(!ready()||parts.length<1||parts.length>2||!view.equals("front")&&!view.equals("back"))throw new IllegalArgumentException("KI-Modelle oder Fotos fehlen");
        if(parts.length==2&&(parts[0].kind()!=2||parts[1].kind()==2))throw new IllegalArgumentException("Kleidungsreihenfolge ungültig");
        float[][] pose=parsePose(poseJson);
        String bodyFingerprint=PreviewCache.fingerprint(original);
        StringBuilder key=new StringBuilder("fashn-v9-dev:").append(profile.name()).append(':').append(bodyFingerprint).append(':').append(view).append(':').append(poseJson);
        String pantsKey=null;
        for(int i=0;i<parts.length;i++){
            Part part=parts[i];key.append(':').append(part.kind()).append(':').append(PreviewCache.fingerprint(part.photo()));
            if(profile==FashnSamplingCore.Profile.REFINE){if(part.prior()==null)throw new IllegalArgumentException("Stoffform fehlt");key.append(':').append(PreviewCache.fingerprint(part.prior()));}
            if(i==0&&part.kind()==2)pantsKey=key.toString();
        }
        MirrorTryOn.Image stored=cache.get(key.toString());if(stored==null)stored=disk.get(key.toString());
        if(stored!=null){cancel(stopped);return new Result(stored,true,0,"Gespeichertes Ergebnis");}
        long started=System.nanoTime();
        store.verify((msg,done,total)->{if(!stopped.getAsBoolean())progress.update(msg+(total>0?" · "+Math.round(100.0*done/total)+" %":""),0,0);});
        long verifiedMs=(System.nanoTime()-started)/1_000_000;
        long prepMs=0,parseMs=0,reviewMs=0;StringBuilder tokenReport=new StringBuilder();
        cancel(stopped);File parser=parserStore.require(VerifiedModelStore.Model.FASHN_PARSER);
        FashnOrtBackend backend=new FashnOrtBackend(context,store);backend.memoryGuard();
        backend.prepareCompact(stopped,message->progress.update(message,0,0));
        // The intermediate is identical to performing the first garment pass
        // again (same model, seed, original, pose, category and product photo).
        FashnPrefixCache.Entry hit=pantsKey==null?null:prefix.get(pantsKey);
        int[] originalLabels,labels;MirrorTryOn.Image current;int first;
        if(hit==null){
            progress.update("Körper wird erkannt",0,0);
            String bodyKey=parser.getAbsolutePath()+":"+parser.length()+":"+parser.lastModified()+":"+bodyFingerprint;
            originalLabels=bodyCache.get(bodyKey);
            if(originalLabels==null){long parseStart=System.nanoTime();originalLabels=parse(parser,original);parseMs+=(System.nanoTime()-parseStart)/1_000_000;cancel(stopped);bodyCache.put(bodyKey,originalLabels);}
            else progress.update("Körperkonturen aus vorheriger Anprobe übernommen",0,0);
            labels=originalLabels;current=original;first=0;
        }else{
            originalLabels=hit.originalLabels();labels=hit.labels();current=hit.image();first=1;
            progress.update("Bereits berechnete Hose übernommen",profile.workUnits(),parts.length*profile.workUnits());
        }
        int completed=first*profile.workUnits();
        for(int i=first;i<parts.length;i++){
            cancel(stopped);final int index=i;
            Part part=parts[i];progress.update("Bereite Kleidungsstück "+(i+1)+"/"+parts.length+" vor",0,0);
            MirrorTryOn.Image prior=profile==FashnSamplingCore.Profile.REFINE?part.prior():null;
            boolean replace=profile==FashnSamplingCore.Profile.REFINE&&FashnPhotoPrepare.requiresFullUpper(current,prior,labels,part.kind());
            boolean discardPrior=false;
            while(true){
                FashnSamplingCore.Profile pass=replace?FashnSamplingCore.Profile.MOBILE:profile;
                if(replace)progress.update("Altes Oberteil entfernen – vollständige KI-Neuberechnung",0,0);
                long prepStart=System.nanoTime();
                FashnPhotoPrepare.Prepared input;
                try {
                    input=FashnPhotoPrepare.prepare(current,part.photo(),labels,pose,part.kind(),discardPrior?null:prior,!replace);
                } catch(IllegalArgumentException invalidPrior) {
                    // A low-resolution warm start is only an optimization. If
                    // its registration fails, use the real original photo and
                    // the full cold mobile pass instead of abandoning the outfit.
                    String reason=invalidPrior.getMessage();
                    if(prior==null||discardPrior||reason==null||!reason.startsWith("Stoffform"))throw invalidPrior;
                    discardPrior=true;replace=true;cancel(stopped);continue;
                }
                prepMs+=(System.nanoTime()-prepStart)/1_000_000;
                FashnSamplingCore core=new FashnSamplingCore(backend,pass);
                final int offset=completed,units=pass.workUnits(),total=offset+units+(parts.length-i-1)*profile.workUnits();
                String stage=(replace?"KI ersetzt altes Oberteil ":pass==FashnSamplingCore.Profile.REFINE?"KI verfeinert Kleidungsstück ":"KI berechnet Kleidungsstück ")+(index+1)+"/"+parts.length;
                progress.update(stage+" · Schritt 1/"+pass.steps,offset,total);
                float[] output=core.renderDetailed(input.input(),42,stopped,(step,done)->
                    progress.update(stage+" · Schritt "+step+"/"+pass.steps,offset+done,total));
                completed+=units;
                if(tokenReport.length()>0)tokenReport.append(" / ");tokenReport.append(core.personTokenCount()).append("+").append(core.garmentTokenCount());
                progress.update("Bild wird auf Passform und Konturen geprüft",0,0);
                cancel(stopped);MirrorTryOn.Image candidate=FashnPhotoPrepare.restore(current,input,output);
                backend.memoryGuard();long parseStart=System.nanoTime();int[] revised=parse(parser,candidate);parseMs+=(System.nanoTime()-parseStart)/1_000_000;
                long reviewStart=System.nanoTime();
                try {
                    MirrorTryOn.Image accepted=FashnPhotoPrepare.review(current,candidate,input,revised);
                    // Recover only in-fabric detail; geometry stays generative.
                    MirrorTryOn.Image detailed=FashnFabricDetail.finish(accepted,input,revised);
                    current=detailed==accepted?accepted:FashnPhotoPrepare.review(current,detailed,input,revised);
                    for(int j=0;j<revised.length;j++)if(input.mask()[j]==0)revised[j]=labels[j];
                    labels=revised;
                    reviewMs+=(System.nanoTime()-reviewStart)/1_000_000;
                    break;
                } catch(FashnPhotoPrepare.OldUpperException oldUpper){
                    // Exactly one cold retry, and only for this known failure.
                    // Keep the original pass inputs intact. Never show a rejected result.
                    reviewMs+=(System.nanoTime()-reviewStart)/1_000_000;
                    if(replace||pass!=FashnSamplingCore.Profile.REFINE)throw oldUpper;
                    cancel(stopped);replace=true;
                }
            }
            if(i==0&&pantsKey!=null){cancel(stopped);prefix.put(pantsKey,current,labels,originalLabels);}
        }
        cancel(stopped);progress.update("Bild wird fertiggestellt",0,0);MirrorTryOn.Image result=FashnPhotoPrepare.cutout(current,labels,originalLabels);
        cache.put(key.toString(),result);disk.put(key.toString(),result);return new Result(result,false,backend.peakPssKb(),backend.diagnostics()+String.format(java.util.Locale.GERMAN," · Modellprüfung %.1f s · Maske %.1f s · Körperparser %.1f s · Ergebnisprüfung %.1f s · Tokens %s",verifiedMs/1000.,prepMs/1000.,parseMs/1000.,reviewMs/1000.,tokenReport));
    }
}

