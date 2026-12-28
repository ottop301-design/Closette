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
}
