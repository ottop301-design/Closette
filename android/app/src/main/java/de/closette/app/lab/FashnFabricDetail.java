package de.closette.app.lab;

import java.util.Arrays;

/** Recover only bounded, locally corresponding fabric detail from the
 * registered garment after generative fit. No RGB/alpha paste, no geometry
 * modification, no invented texture. Keep every protected/boundary pixel. */
final class FashnFabricDetail {
    private static float clamp(float x,float low,float high){return Math.max(low,Math.min(high,x));}
    private static int luminance(int c){return (54*((c>>>16)&255)+183*((c>>>8)&255)+19*(c&255))>>8;}
    private static int[] integral(int[] pixels,int w,int h){
        int stride=w+1;int[] s=new int[stride*(h+1)];
        for(int y=0;y<h;y++){int r=0;for(int x=0;x<w;x++){r+=luminance(pixels[y*w+x]);int i=(y+1)*stride+x+1;s[i]=s[i-stride]+r;}}
        return s;
    }
    private static float mean(int[] s,int w,int x,int y,int r){int st=w+1,a=(y-r)*st+x-r,b=(y+r+1)*st+x+r+1;
        return (s[b]-s[(y-r)*st+x+r+1]-s[(y+r+1)*st+x-r]+s[a])/(float)((2*r+1)*(2*r+1));}
    static MirrorTryOn.Image finish(MirrorTryOn.Image generated,FashnPhotoPrepare.Prepared p,int[] revised){
        if(p.prior()==null)return generated;
        int w=generated.w,h=generated.h,n=w*h,target=p.kind()==2?6:3;
        if(revised.length!=n||p.mask().length!=n||p.oldLabels().length!=n)throw new IllegalArgumentException("Invalid detail registration");
        int fine=Math.max(2,Math.round(h/360f)),medium=Math.max(fine+2,Math.round(h/125f));
        int safe=2*medium+2;
        if(w<=2*safe||h<=2*safe)return generated;
        int[] source=new int[n],dist=new int[n];Arrays.fill(dist,0);
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            int i=y*w+x;int c=FashnPhotoPrepare.registeredPixel(p.prior(),w,h,x,y);source[i]=c;
            if(x>0&&y>0&&x<w-1&&y<h-1&&revised[i]==target&&p.mask()[i]>=.98f&&
                !FashnPhotoPrepare.identity(p.oldLabels()[i])&&(c>>>24)>=235)dist[i]=1000000;
            if(x>0)dist[i]=Math.min(dist[i],dist[i-1]+1);if(y>0)dist[i]=Math.min(dist[i],dist[i-w]+1);
        }
        for(int y=h-1;y>=0;y--)for(int x=w-1;x>=0;x--){int i=y*w+x;if(x+1<w)dist[i]=Math.min(dist[i],dist[i+1]+1);if(y+1<h)dist[i]=Math.min(dist[i],dist[i+w]+1);}
        int[] a=integral(source,w,h),b=integral(generated.pixels,w,h),out=generated.pixels.clone();
        int changed=0;
        for(int y=safe;y<h-safe;y++)for(int x=safe;x<w-safe;x++){
            int i=y*w+x;if(dist[i]<=safe)continue;
            int c=generated.pixels[i],prior=source[i];float g=luminance(c),s=luminance(prior);
            float ml=mean(a,w,x,y,medium),mg=mean(b,w,x,y,medium);
            // Reject ill-registered patches and different fabric colors.
            float tone=clamp(1-Math.abs(ml-mg)/46,0,1);
            // A different local color is evidence of poor registration. Never
            // double a displaced logo or impose source folds across a new seam.
            if(FashnPhotoPrepare.rgbDistance(c,prior)>55)tone*=.2f;
            float narrow=mean(a,w,x,y,fine),smooth=mean(b,w,x,y,fine);
            float sp=s-narrow,sg=g-smooth,mp=narrow-ml,gg=smooth-mg;
            float detail=0;
            if(sp*sg>=0||Math.abs(sg)<4)detail+=clamp(sp-sg,-10,10)*.72f;
            if(mp*gg>=0||Math.abs(gg)<3)detail+=clamp(mp-gg,-9,9)*.58f;
            // Small output sharpening, not contour sharpening.
            detail+=clamp(sg,-4,4)*.20f;
            float fade=clamp((dist[i]-safe)/(float)Math.max(3,medium),0,1);
            int d=Math.round(clamp(detail*tone*fade,-12,12));if(d==0)continue;
            int r=(int)clamp(((c>>>16)&255)+d,0,255),gr=(int)clamp(((c>>>8)&255)+d,0,255),bl=(int)clamp((c&255)+d,0,255);
            out[i]=(c&0xff000000)|(r<<16)|(gr<<8)|bl;changed++;
        }
        return changed==0?generated:new MirrorTryOn.Image(w,h,out);
    }
}
