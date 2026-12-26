package de.closette.app.lab;

import java.util.*;

/** Pure CPU postprocessing shared by local lab; masks never leave the device. */
public final class MaskOps {
    private MaskOps(){}
    public static final String[] LABELS={"background","face","hair","top","dress","skirt","pants","belt","bag","hat","scarf","glasses","arm","hand","leg","shoe","torso","jewelry"};
    static final int[] FASHN={0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17};
    static final int[] SEGFORMER={0,9,2,11,3,5,6,4,7,15,15,1,14,14,12,12,8,10};
    static final int[] COLORS={0xff22252a,0xfff9b37c,0xff906040,0xff35b47b,0xffac65d7,0xff9864df,0xff6588ff,0xff8a9d9a,0xffe270a5,0xff21b8bf,0xff63c8bb,0xffaca6c7,0xffee8d81,0xfff15e68,0xfff7c472,0xffddcf71,0xffec9c69,0xffe5d6aa};
    /** Bilinear resize of logits before argmax, streaming one channel at a time. */
    public static int[] labels(float[][][] logits,int[] mapping,int w,int h){
        if(w<1||h<1||w>1200||h>1200||logits.length!=mapping.length||logits[0].length<1||logits[0][0].length<1)throw new IllegalArgumentException("Invalid label shape");
        int sw=logits[0][0].length,sh=logits[0].length;
        float[] best=new float[w*h];Arrays.fill(best,Float.NEGATIVE_INFINITY);int[] ids=new int[w*h];
        int[] x0=new int[w],x1=new int[w],y0=new int[h],y1=new int[h];float[] fx=new float[w],fy=new float[h];
        axis(w,sw,x0,x1,fx);axis(h,sh,y0,y1,fy);
        for(int c=0;c<mapping.length;c++){
            float[][] plane=logits[c];if(plane.length!=sh)throw new IllegalArgumentException("Invalid logits");
            for(float[] row:plane){if(row.length!=sw)throw new IllegalArgumentException("Invalid logits");for(float v:row)if(!Float.isFinite(v))throw new IllegalArgumentException("Nonfinite logits");}
            for(int y=0;y<h;y++){
                float[] a=plane[y0[y]],b=plane[y1[y]];
                for(int x=0;x<w;x++){
                    float a0=a[x0[x]]+(a[x1[x]]-a[x0[x]])*fx[x],b0=b[x0[x]]+(b[x1[x]]-b[x0[x]])*fx[x];
                    float v=a0+(b0-a0)*fy[y];int i=y*w+x;
                    if(v>best[i]){best[i]=v;ids[i]=mapping[c];}
                }
            }
        }
        return ids;
    }
    private static void axis(int target,int source,int[] a,int[] b,float[] f){
        for(int i=0;i<target;i++){float p=Math.max(0,Math.min(source-1,(i+.5f)*source/target-.5f));a[i]=(int)p;b[i]=Math.min(source-1,a[i]+1);f[i]=p-a[i];}
    }
    /** Run-length encoding keeps the JS bridge transfer tiny for real masks.
     * Each run: unsigned label, 16-bit unsigned big-endian length. */
    public static byte[] encodeRuns(int[] ids){
        java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();
        for(int i=0;i<ids.length;){int label=ids[i];if(label<0||label>=LABELS.length)throw new IllegalArgumentException("Invalid label");
            int n=1;while(i+n<ids.length&&n<65535&&ids[i+n]==label)n++;
            out.write(label);out.write(n>>>8);out.write(n&255);i+=n;}
        return out.toByteArray();
    }
    public static final class Part {
        public final int label,left,top,width,height;public final int[] pixels;public final int count;
        Part(int label,int l,int t,int w,int h,int[] pixels,int count){this.label=label;left=l;top=t;width=w;height=h;this.pixels=pixels;this.count=count;}
    }
    /** Visible semantic part, no guessed hidden pixels. Transparent elsewhere. */
    public static Part extract(int[] argb,int[] ids,int w,int h,int label){
        if(w<=0||h<=0||argb.length!=w*h||ids.length!=w*h)throw new IllegalArgumentException("Invalid image shape");
        int l=w,t=h,r=-1,b=-1,count=0;
        for(int y=0;y<h;y++)for(int x=0;x<w;x++)if(ids[y*w+x]==label){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);count++;}
        if(count<Math.max(32,(int)(w*h*.001)))return null;
        int cw=r-l+1,ch=b-t+1;int[] out=new int[cw*ch];
        for(int y=t;y<=b;y++)for(int x=l;x<=r;x++){int i=y*w+x;if(ids[i]==label)out[(y-t)*cw+x-l]=argb[i]|0xff000000;}
        return new Part(label,l,t,cw,ch,out,count);
    }
    public static int[] overlay(int[] src,int[] labels){
        if(src.length!=labels.length)throw new IllegalArgumentException("Invalid image shape");
        int[] out=src.clone();for(int i=0;i<out.length;i++){
            int id=labels[i];if(id<=0||id>=COLORS.length)continue;int a=src[i],b=COLORS[id];
            int r=(((a>>16)&255)*58+((b>>16)&255)*42)/100;
            int g=(((a>>8)&255)*58+((b>>8)&255)*42)/100;
            int c=((a&255)*58+(b&255)*42)/100;out[i]=0xff000000|(r<<16)|(g<<8)|c;
        }return out;
    }

    public static final class Instance {
        public final String kind;public final float score;public final boolean[] mask;
        public Instance(String kind,float score,boolean[] mask){this.kind=kind;this.score=score;this.mask=mask;}
    }
    public static final class Proposal {
        public final String name;public final Part part;public final boolean review;
        Proposal(String name,Part part,boolean review){this.name=name;this.part=part;this.review=review;}
    }
    private static String group(String kind){
        if(kind.endsWith("_outwear"))return "Jacke / Mantel";
        if(kind.endsWith("_top")||kind.equals("vest")||kind.equals("sling"))return "Oberteil";
        if(kind.equals("trousers"))return "Hose";
        if(kind.equals("shorts"))return "Kurze Hose";
        if(kind.equals("skirt"))return "Rock";
        if(kind.endsWith("_dress"))return "Kleid";
        return null;
    }
    private static int semantic(String group){
        switch(group){case "Jacke / Mantel":case "Oberteil":return 3;case "Hose":case "Kurze Hose":return 6;case "Rock":return 5;case "Kleid":return 4;default:return -1;}
    }
    private static String name(int label){
        switch(label){case 3:return "Oberteil";case 6:return "Hose";case 5:return "Rock";case 4:return "Kleid";case 15:return "Schuhe";case 9:return "Kopfbedeckung";case 10:return "Schal";case 7:return "Gürtel";case 8:return "Tasche";default:return "Kleidung";}
    }
    /** A single wearer only. Uncertain overlapping garment pixels are not duplicated. */
    public static List<Proposal> proposals(int[] rgb,int[] ids,int w,int h,List<Instance> instances){
        if(rgb.length!=w*h||ids.length!=w*h)throw new IllegalArgumentException("Invalid image shape");
        int n=ids.length,min=Math.max(32,(int)(n*.001));
        Map<String,boolean[]> groups=new LinkedHashMap<>();Map<String,Float> scores=new HashMap<>();
        for(Instance i:instances){
            String g=group(i.kind);if(g==null||i.score<.45f||i.score>1||!Float.isFinite(i.score))continue;
            if(i.mask.length!=n)throw new IllegalArgumentException("Invalid instance shape");
            int label=semantic(g),count=0;for(int p=0;p<n;p++)if(i.mask[p]&&ids[p]==label)count++;
            if(count<min)continue;
            boolean[] union=groups.computeIfAbsent(g,k->new boolean[n]);
            for(int p=0;p<n;p++)if(i.mask[p]&&ids[p]==label)union[p]=true;
            scores.merge(g,i.score,Math::max);
        }
        Set<String> expanded=new HashSet<>();
        for(Map.Entry<String,boolean[]> e:groups.entrySet()){
            String g=e.getKey();if(g.equals("Jacke / Mantel"))continue;
            int label=semantic(g),other=0;for(String x:groups.keySet())if(semantic(x)==label)other++;
            if(other!=1)continue;
            boolean[] m=e.getValue();int area=0,covered=0;
            for(int p=0;p<n;p++){if(ids[p]==label)area++;if(m[p])covered++;}
            double fraction=(double)covered/Math.max(1,area);
            if(fraction>=(g.equals("Oberteil")?.60:.25)&&fraction<.95){for(int p=0;p<n;p++)if(ids[p]==label)m[p]=true;expanded.add(g);}
        }
        byte[] overlap=new byte[n];
        for(boolean[] m:groups.values())for(int p=0;p<n;p++)if(m[p])overlap[p]++;
        List<Proposal> result=new ArrayList<>();Set<Integer> coveredLabels=new HashSet<>();
        for(Map.Entry<String,boolean[]> e:groups.entrySet()){
            String g=e.getKey();int label=semantic(g);coveredLabels.add(label);
            boolean[] mask=e.getValue();int[] isolated=new int[n];boolean conflict=false;int count=0,area=0;
            for(int p=0;p<n;p++){if(ids[p]==label)area++;if(mask[p]){if(overlap[p]==1){isolated[p]=label;count++;}else conflict=true;}}
            Part part=extract(rgb,isolated,w,h,label);
            if(part!=null)result.add(new Proposal(g,part,conflict||expanded.contains(g)||count<.8*area||scores.get(g)<.7f));
        }
        for(int label:new int[]{3,6,5,4,15,9,10,7,8}){
            if(coveredLabels.contains(label))continue;
            Part part=extract(rgb,ids,w,h,label);if(part!=null)result.add(new Proposal(name(label),part,true));
        }
        return result;
    }
}
