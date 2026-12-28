package de.closette.app.lab;
import org.junit.Test;
import static org.junit.Assert.*;
public class FashnPhotoPrepareTest {
    @Test public void bareTorsoIsEditableAndProtectedBodyExact(){
        int w=200,h=400;int[] labels=new int[w*h];
        for(int y=30;y<75;y++)for(int x=80;x<120;x++)labels[y*w+x]=1;
        for(int y=90;y<210;y++)for(int x=65;x<135;x++)labels[y*w+x]=16;
        for(int y=92;y<230;y++)for(int x=42;x<64;x++)labels[y*w+x]=12;
        for(int y=92;y<230;y++)for(int x=136;x<158;x++)labels[y*w+x]=12;
        for(int y=230;y<250;y++)for(int x=42;x<64;x++)labels[y*w+x]=13;
        for(int y=210;y<350;y++)for(int x=65;x<135;x++)labels[y*w+x]=6;
        float[][] p=new float[18][];p[2]=new float[]{65,90};p[3]=new float[]{52,160};p[4]=new float[]{52,230};p[5]=new float[]{135,90};p[6]=new float[]{148,160};p[7]=new float[]{148,230};p[8]=new float[]{80,210};p[11]=new float[]{120,210};
        float[] m=FashnPhotoPrepare.mask(w,h,labels,p,1);
        assertEquals(1,m[130*w+100],0);assertEquals(0,m[50*w+100],0);assertEquals(0,m[240*w+52],0);assertEquals(0,m[220*w+100],0);assertEquals(0,m[300*w+100],0);
    }
    @Test public void shortSleevesExcludeForearms(){
        int w=200,h=400;int[] labels=new int[w*h];
        for(int y=90;y<210;y++)for(int x=65;x<135;x++)labels[y*w+x]=3;
        for(int y=92;y<230;y++)for(int x=45;x<64;x++)labels[y*w+x]=12;
        for(int y=92;y<230;y++)for(int x=136;x<155;x++)labels[y*w+x]=12;
        float[][] p=new float[18][];p[2]=new float[]{65,90};p[3]=new float[]{52,160};p[4]=new float[]{52,230};p[5]=new float[]{135,90};p[6]=new float[]{148,160};p[7]=new float[]{148,230};p[8]=new float[]{80,210};p[11]=new float[]{120,210};
        float[] shortMask=FashnPhotoPrepare.mask(w,h,labels,p,1),longMask=FashnPhotoPrepare.mask(w,h,labels,p,3);
        assertEquals(0,shortMask[190*w+50],0);assertEquals(1,longMask[190*w+50],0);
    }

    @Test public void collarAndWaistCanBeGeneratedWithoutChangingFaceOrLegs(){
        int w=200,h=400;int[] l=new int[w*h];
        for(int y=30;y<65;y++)for(int x=80;x<120;x++)l[y*w+x]=1;
        for(int y=74;y<210;y++)for(int x=65;x<135;x++)l[y*w+x]=16;
        for(int y=210;y<350;y++)for(int x=65;x<135;x++)l[y*w+x]=6;
        float[][] p=upperPose();
        float[] m=FashnPhotoPrepare.mask(w,h,l,p,1);
        assertEquals(1,m[79*w+67],0); // collar/shoulder above shoulder joint
        assertEquals(1,m[214*w+100],0); // real shirt can cover waistband
        assertEquals(0,m[225*w+100],0);
        assertEquals(0,m[50*w+100],0);
    }
    private static float[][] upperPose(){
        float[][] p=new float[18][];
        p[2]=new float[]{65,90};p[3]=new float[]{52,160};p[4]=new float[]{52,230};
        p[5]=new float[]{135,90};p[6]=new float[]{148,160};p[7]=new float[]{148,230};
        p[8]=new float[]{80,210};p[11]=new float[]{120,210};
        p[9]=new float[]{78,285};p[10]=new float[]{76,350};
        p[12]=new float[]{122,285};p[13]=new float[]{124,350};return p;
    }
    @Test public void lowerMaskCoversWaistAndPreservesGapAndFeet(){
        int w=200,h=400;int[] l=new int[w*h];
        for(int y=80;y<200;y++)for(int x=65;x<135;x++)l[y*w+x]=16;
        for(int y=200;y<235;y++)for(int x=65;x<135;x++)l[y*w+x]=14;
        for(int y=235;y<360;y++)for(int x=64;x<92;x++)l[y*w+x]=14;
        for(int y=235;y<360;y++)for(int x=108;x<136;x++)l[y*w+x]=14;
        for(int y=360;y<375;y++)for(int x=60;x<140;x++)l[y*w+x]=15;
        float[] m=FashnPhotoPrepare.mask(w,h,l,upperPose(),2);
        assertEquals(1,m[195*w+100],0);
        assertEquals(0,m[175*w+100],0);
        assertEquals(0,m[300*w+100],0);
        assertEquals(1,m[300*w+78],0);
        assertEquals(0,m[356*w+78],0);
        assertEquals(0,m[365*w+78],0);
    }
    @Test public void modelGetsOriginalColorsAndBinaryEditMaskAndReviewRejectsChestLeak(){
        int w=200,h=400;int[] l=new int[w*h],px=new int[w*h];
        java.util.Arrays.fill(px,0xffa77e63);
        for(int y=30;y<65;y++)for(int x=80;x<120;x++)l[y*w+x]=1;
        for(int y=74;y<210;y++)for(int x=65;x<135;x++)l[y*w+x]=16;
        for(int y=210;y<350;y++)for(int x=65;x<135;x++)l[y*w+x]=6;
        float[][] joints=new float[33][3],p=upperPose();
        for(int i=0;i<18;i++)if(FashnPhotoPrepare.DW[i]>=0&&p[i]!=null)joints[FashnPhotoPrepare.DW[i]]=new float[]{p[i][0]/w,p[i][1]/h,1};
        int[] product=new int[80*100];for(int y=10;y<90;y++)for(int x=10;x<70;x++)product[y*80+x]=0xff202020;
        var source=new MirrorTryOn.Image(w,h,px);var g=new MirrorTryOn.Image(80,100,product);
        var prep=FashnPhotoPrepare.prepare(source,g,l,joints,1);
        assertArrayEquals(prep.input().original(),prep.input().condition(),0f);
        for(float m:prep.input().editMask())assertTrue(m==0||m==1);
        int[] next=l.clone(),candidate=px.clone();
        for(int y=74;y<210;y++)for(int x=65;x<135;x++){next[y*w+x]=3;candidate[y*w+x]=0xff202020;}
        // Good dark central panel passes, despite original source being skin.
        var out=new MirrorTryOn.Image(w,h,candidate);
        FashnPhotoPrepare.review(source,out,prep,next);
        for(int y=108;y<140;y++)for(int x=65;x<135;x++)candidate[y*w+x]=0xffc69065;
        try{FashnPhotoPrepare.review(source,new MirrorTryOn.Image(w,h,candidate),prep,next);fail("Chest leakage accepted");}catch(IllegalArgumentException expected){}
    }

    @Test public void registeredPriorIsOnlyInitialStateAndMustCoverChest(){
        int w=200,h=400;int[] l=new int[w*h],px=new int[w*h],seed=new int[w*h];
        java.util.Arrays.fill(px,0xffbb9574);
        for(int y=30;y<65;y++)for(int x=80;x<120;x++)l[y*w+x]=1;
        for(int y=74;y<210;y++)for(int x=65;x<135;x++){l[y*w+x]=16;seed[y*w+x]=0xff202020;}
        for(int y=210;y<350;y++)for(int x=65;x<135;x++)l[y*w+x]=6;
        float[][] joints=new float[33][3],p=upperPose();
        for(int i=0;i<18;i++)if(FashnPhotoPrepare.DW[i]>=0&&p[i]!=null)joints[FashnPhotoPrepare.DW[i]]=new float[]{p[i][0]/w,p[i][1]/h,1};
        int[] product=new int[80*100];for(int y=10;y<90;y++)for(int x=10;x<70;x++)product[y*80+x]=0xff202020;
        var source=new MirrorTryOn.Image(w,h,px);var g=new MirrorTryOn.Image(80,100,product);
        var prep=FashnPhotoPrepare.prepare(source,g,l,joints,1,new MirrorTryOn.Image(w,h,seed));
        assertArrayEquals(prep.input().original(),prep.input().condition(),0f);
        assertNotNull(prep.input().registeredSeed());
        boolean changed=false;for(int k=0;k<prep.input().registeredSeed().length;k++){
            if(prep.input().editMask()[k%FashnSamplingCore.PIXELS]==0)assertEquals(prep.input().original()[k],prep.input().registeredSeed()[k],0);
            else changed|=prep.input().original()[k]!=prep.input().registeredSeed()[k];
        }assertTrue(changed);
        int[] bad=seed.clone();for(int y=100;y<170;y++)for(int x=65;x<135;x++)bad[y*w+x]=0;
        try{FashnPhotoPrepare.prepare(source,g,l,joints,1,new MirrorTryOn.Image(w,h,bad));fail("Incomplete prior accepted");}catch(IllegalArgumentException expected){}
    }

    @Test public void lowerPriorBridgesOriginalShortHemButNotFeetOrDeepGap(){
        int w=200,h=400,n=w*h;int[] labels=new int[n],source=new int[n],prior=new int[n];float[] m=new float[n];
        for(int y=235;y<350;y++){
            for(int x=64;x<92;x++){labels[y*w+x]=14;m[y*w+x]=1;}
            for(int x=108;x<136;x++){labels[y*w+x]=14;m[y*w+x]=1;}
            for(int x=58;x<94;x++)prior[y*w+x]=0xff333333;
            for(int x=106;x<142;x++)prior[y*w+x]=0xff333333;
        }
        labels[351*w+78]=15;
        FashnPhotoPrepare.extendLowerPrior(new MirrorTryOn.Image(w,h,source),new MirrorTryOn.Image(w,h,prior),labels,m,upperPose());
        assertEquals(1,m[285*w+60],0);
        assertEquals(0,m[285*w+100],0);
        assertEquals(0,m[351*w+78],0);
        assertEquals(0,m[370*w+78],0);
    }

    @Test public void actualShirtHemOwnsOldWaistbandEvenAboveAnatomicalHip(){
        int w=200,h=400,n=w*h;
        int[] labels=new int[n],source=new int[n],prior=new int[n],product=new int[80*100];
        java.util.Arrays.fill(source,0xffbb9574);
        for(int y=30;y<65;y++)for(int x=80;x<120;x++)labels[y*w+x]=1;
        for(int y=74;y<180;y++)for(int x=65;x<135;x++)labels[y*w+x]=16;
        for(int y=180;y<350;y++)for(int x=65;x<135;x++){
            labels[y*w+x]=6;source[y*w+x]=y<192?0xffbbbbbb:0xff666666;
        }
        for(int y=74;y<225;y++)for(int x=65;x<135;x++)prior[y*w+x]=0xff202020;
        for(int y=10;y<90;y++)for(int x=10;x<70;x++)product[y*80+x]=0xff202020;
        float[][] joints=new float[33][3],p=upperPose();
        for(int i=0;i<18;i++)if(FashnPhotoPrepare.DW[i]>=0&&p[i]!=null)joints[FashnPhotoPrepare.DW[i]]=new float[]{p[i][0]/w,p[i][1]/h,1};
        var base=new MirrorTryOn.Image(w,h,source);
        var g=new MirrorTryOn.Image(80,100,product);
        var seed=new MirrorTryOn.Image(w,h,prior);
        float[] oldMask=FashnPhotoPrepare.mask(w,h,labels,p,1);
        assertEquals(0,oldMask[185*w+100],0); // reproduced v1.14 bug
        var prep=FashnPhotoPrepare.prepare(base,g,labels,joints,1,seed);
        assertEquals(1,prep.mask()[185*w+100],0);
        assertEquals(1,prep.mask()[218*w+100],0);
        assertEquals(0,prep.mask()[235*w+100],0);
        assertEquals(0,prep.mask()[50*w+100],0);
        int[] pixels=source.clone(),next=labels.clone();
        for(int i=0;i<n;i++)if((prior[i]>>>24)>220){pixels[i]=prior[i];next[i]=3;}
        FashnPhotoPrepare.review(base,new MirrorTryOn.Image(w,h,pixels),prep,next);
        // A whole horizontal strip left by the old protection mask must fail
        // even when a semantic parser incorrectly labels the strip as shirt.
        for(int y=181;y<191;y++)for(int x=65;x<135;x++)pixels[y*w+x]=source[y*w+x];
        try{FashnPhotoPrepare.review(base,new MirrorTryOn.Image(w,h,pixels),prep,next);fail("Old waistband accepted");}catch(IllegalArgumentException expected){assertTrue(expected.getMessage().contains("Hosenbund")||expected.getMessage().contains("Saum"));}
    }

    @Test public void registeredHighWaistCanCoverTorsoWithoutChangingHands(){
        int w=200,h=400,n=w*h;int[] l=new int[n],px=new int[n],prior=new int[n];float[] m=new float[n];
        for(int y=166;y<240;y++)for(int x=65;x<135;x++){l[y*w+x]=y<190?16:6;prior[y*w+x]=0xff444444;}
        l[175*w+100]=13; // hand in front of waistband
        l[175*w+101]=3; // other upper garment
        FashnPhotoPrepare.resolveRegisteredWaist(new MirrorTryOn.Image(w,h,px),new MirrorTryOn.Image(w,h,prior),l,m,upperPose(),2);
        assertEquals(1,m[175*w+95],0);
        assertEquals(0,m[175*w+100],0);
        assertEquals(0,m[175*w+101],0);
        assertEquals(0,m[150*w+100],0);
    }

    @Test public void registeredCollarOwnsShoulderFabricButNotNeckOpeningOrIdentity(){
        int w=200,h=400,n=w*h;int[] l=new int[n],px=new int[n],prior=new int[n];float[] m=new float[n];
        for(int y=64;y<95;y++)for(int x=70;x<130;x++)l[y*w+x]=16;
        for(int y=68;y<94;y++)for(int x=70;x<90;x++)prior[y*w+x]=0xff333333;
        for(int y=68;y<94;y++)for(int x=110;x<130;x++)prior[y*w+x]=0xff333333;
        l[70*w+75]=1;
        FashnPhotoPrepare.resolveRegisteredCollar(new MirrorTryOn.Image(w,h,px),new MirrorTryOn.Image(w,h,prior),l,m,upperPose());
        assertEquals(1,m[72*w+82],0);
        assertEquals(1,m[72*w+118],0);
        assertEquals(0,m[72*w+100],0); // transparent neckline
        assertEquals(0,m[70*w+75],0); // face identity
        assertEquals(0,m[55*w+82],0); // above bounded shoulder band
    }
    @Test public void slightHemOverlapAllowsNaturalTransitionButPreservesHandsAndRealCrop() {
        int w=200,h=400,n=w*h;int[] l=new int[n],px=new int[n],prior=new int[n];float[] m=new float[n];
        for(int y=160;y<265;y++)for(int x=60;x<140;x++)l[y*w+x]=6;
        for(int y=150;y<214;y++)for(int x=65;x<135;x++)prior[y*w+x]=0xff333333;
        l[214*w+100]=13; // a hand overlaps the seam
        l[214*w+101]=16; // deliberately exposed skin, not trousers
        FashnPhotoPrepare.resolveRegisteredWaist(new MirrorTryOn.Image(w,h,px),new MirrorTryOn.Image(w,h,prior),l,m,upperPose(),1);
        assertEquals(1,m[213*w+90],0);
        assertTrue(m[214*w+90]>.5f);
        assertTrue(m[215*w+90]>0);
        assertTrue(m[200*w+64]>.5f);
        assertEquals(0,m[224*w+90],0);
        assertEquals(0,m[214*w+100],0);
        assertEquals(0,m[214*w+101],0);
    }

    @Test public void visibleOldSleevesRequireFullGenerationAndRejectUnchangedFabric(){
        int w=200,h=400,n=w*h;int[] labels=new int[n],source=new int[n],prior=new int[n],after=new int[n];
        for(int y=74;y<210;y++)for(int x=65;x<135;x++){labels[y*w+x]=3;source[y*w+x]=0xffcc2222;prior[y*w+x]=0xff222222;}
        for(int y=115;y<220;y++)for(int x=45;x<64;x++){labels[y*w+x]=3;source[y*w+x]=0xffcc2222;}
        java.util.Arrays.fill(after,0xff222222);
        var base=new MirrorTryOn.Image(w,h,source);var seed=new MirrorTryOn.Image(w,h,prior);
        assertTrue(FashnPhotoPrepare.requiresFullUpper(base,seed,labels,1));
        assertFalse(FashnPhotoPrepare.requiresFullUpper(base,seed,labels,2));
        var prep=new FashnPhotoPrepare.Prepared(null,null,new float[n],labels,1,upperPose(),255,seed);
        FashnPhotoPrepare.reviewOldUpper(base,after,prep,labels);
        for(int i=0;i<n;i++)if(labels[i]==3&&prior[i]==0)after[i]=source[i];
        try{FashnPhotoPrepare.reviewOldUpper(base,after,prep,labels);fail("Old sleeves accepted");}catch(IllegalArgumentException expected){assertTrue(expected.getMessage().contains("Altes Oberteil"));}
        for(int i=0;i<n;i++)if(labels[i]==3&&prior[i]==0){prior[i]=0xff222222;after[i]=0xff222222;}
        assertFalse(FashnPhotoPrepare.requiresFullUpper(base,new MirrorTryOn.Image(w,h,prior),labels,1));
    }
    @Test public void tinySilhouetteFringeDoesNotTriggerColdGeneration(){
        int w=200,h=400,n=w*h;int[] labels=new int[n],source=new int[n],prior=new int[n];
        for(int y=74;y<210;y++)for(int x=64;x<136;x++){labels[y*w+x]=3;source[y*w+x]=0xffcc2222;}
        for(int y=75;y<209;y++)for(int x=65;x<135;x++)prior[y*w+x]=0xff222222;
        assertFalse(FashnPhotoPrepare.requiresFullUpper(new MirrorTryOn.Image(w,h,source),new MirrorTryOn.Image(w,h,prior),labels,1));
    }
}
