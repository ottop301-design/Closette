package de.closette.app.lab;

import android.content.Context;
import java.io.File;
import java.util.function.BooleanSupplier;
import org.json.JSONArray;

/** Actual offline FASHN execution. Re-parse after each piece; parser model is
 * released before the generator. No MIRROR or 2D overlay is ever used. */
final class FashnRender {
    final Context context;final FashnPackStore store;final VerifiedModelStore parserStore;
    final PreviewCache cache=new PreviewCache();
    interface Progress{void update(String msg,int done,int total);}
    record Part(MirrorTryOn.Image photo,int kind){}
    record Result(MirrorTryOn.Image image,boolean cached,long peakPssKb){}
    FashnRender(Context c,File parserDir)throws Exception{
        context=c.getApplicationContext();FashnOrtBackend.requireOffline(context);
        store=new FashnPackStore(context);parserStore=new VerifiedModelStore(parserDir);
    }
    boolean ready(){return store.present()&&parserStore.present(VerifiedModelStore.Model.FASHN_PARSER);}
    private static void cancel(BooleanSupplier stopped)throws Exception{if(stopped.getAsBoolean()||Thread.currentThread().isInterrupted())throw new InterruptedException("Abgebrochen");}
    static float[][] parsePose(String json)throws Exception{
        JSONArray a=new JSONArray(json);if(a.length()!=33)throw new IllegalArgumentException("33 Körperpunkte nötig");float[][] p=new float[33][3];
        for(int i=0;i<33;i++){JSONArray v=a.getJSONArray(i);if(v.length()!=3)throw new IllegalArgumentException("Ungültige Körperpunkte");for(int j=0;j<3;j++){double x=v.getDouble(j);if(!Double.isFinite(x)||x<0||x>1)throw new IllegalArgumentException("Ungültige Körperpunkte");p[i][j]=(float)x;}}
        return p;
    }
    private int[] parse(File f,MirrorTryOn.Image im)throws Exception{try(LocalParser p=new LocalParser(f,VerifiedModelStore.Model.FASHN_PARSER)){return p.predict(im);}}
    Result render(MirrorTryOn.Image original,Part[] parts,String view,String poseJson,BooleanSupplier stopped,Progress progress)throws Exception{
        FashnOrtBackend.requireOffline(context);cancel(stopped);
        if(!ready()||parts.length<1||parts.length>2||!view.equals("front")&&!view.equals("back"))throw new IllegalArgumentException("KI-Modelle oder Fotos fehlen");
        if(parts.length==2&&(parts[0].kind()!=2||parts[1].kind()==2))throw new IllegalArgumentException("Kleidungsreihenfolge ungültig");
        float[][] pose=parsePose(poseJson);
        StringBuilder key=new StringBuilder("fashn-v1:").append(PreviewCache.fingerprint(original)).append(':').append(view).append(':').append(poseJson);
        for(Part part:parts)key.append(':').append(part.kind()).append(':').append(PreviewCache.fingerprint(part.photo()));
        MirrorTryOn.Image stored=cache.get(key.toString());if(stored!=null)return new Result(stored,true,0);
        store.verify((msg,done,total)->{if(!stopped.getAsBoolean())progress.update(msg,(int)done,(int)total);});
        cancel(stopped);File parser=parserStore.require(VerifiedModelStore.Model.FASHN_PARSER);
        FashnOrtBackend backend=new FashnOrtBackend(context,store);backend.memoryGuard();
        int[] originalLabels=parse(parser,original),labels=originalLabels;MirrorTryOn.Image current=original;
        for(int i=0;i<parts.length;i++){
            cancel(stopped);final int index=i;
            Part part=parts[i];progress.update("Bereite Kleidungsstück vor",i*10,parts.length*10);
            FashnPhotoPrepare.Prepared input=FashnPhotoPrepare.prepare(current,part.photo(),labels,pose,part.kind());
            FashnSamplingCore core=new FashnSamplingCore(backend);
            float[] output=core.render(input.input(),42,stopped,step->progress.update("KI berechnet Kleidungsstück "+(index+1)+"/"+parts.length,index*10+step,parts.length*10));
            cancel(stopped);MirrorTryOn.Image candidate=FashnPhotoPrepare.restore(current,input,output);
            backend.memoryGuard();int[] revised=parse(parser,candidate);
            current=FashnPhotoPrepare.review(current,candidate,input,revised);
            // Use registered original label values where the review restored
            // pixels; the generated parser otherwise describes the new volume.
            for(int j=0;j<revised.length;j++)if(input.mask()[j]==0||FashnPhotoPrepare.fixed(labels[j],part.kind()))revised[j]=labels[j];
            labels=revised;
        }
        cancel(stopped);MirrorTryOn.Image result=FashnPhotoPrepare.cutout(current,labels,originalLabels);
        cache.put(key.toString(),result);return new Result(result,false,backend.peakPssKb());
    }
}
