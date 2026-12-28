package de.closette.app.lab;
import java.io.*;
import java.util.*;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import static de.closette.app.lab.FashnSamplingCore.*;
public class Probe {
 static MirrorTryOn.Image load(String p)throws Exception{var i=ImageIO.read(new File(p));return new MirrorTryOn.Image(i.getWidth(),i.getHeight(),i.getRGB(0,0,i.getWidth(),i.getHeight(),null,0,i.getWidth()));}
 static void save(MirrorTryOn.Image i,File p)throws Exception{var b=new BufferedImage(i.w,i.h,BufferedImage.TYPE_INT_ARGB);b.setRGB(0,0,i.w,i.h,i.pixels,0,i.w);ImageIO.write(b,"png",p);}
 static void floats(File f,float[] a)throws Exception{try(var d=new DataOutputStream(new BufferedOutputStream(new FileOutputStream(f)))){for(float v:a)d.writeFloat(v);}}
 static void ints(File f,int[] a)throws Exception{try(var d=new DataOutputStream(new BufferedOutputStream(new FileOutputStream(f)))){for(int v:a)d.writeInt(v);}}
 public static void main(String[] args)throws Exception{
  var base=load(args[0]);var g=load(args[1]);var dir=new File(args[4]);dir.mkdirs();int kind=Integer.parseInt(args[5]);
  int[] labels=new int[base.w*base.h];try(var d=new DataInputStream(new BufferedInputStream(new FileInputStream(args[2])))){for(int i=0;i<labels.length;i++)labels[i]=d.readInt();}
  float[][] joints=new float[33][3];try(var sc=new Scanner(new File(args[3]))){sc.useLocale(Locale.US);for(float[] j:joints)for(int k=0;k<3;k++)j[k]=sc.nextFloat();}
  var prior=load(args[6]);var p=FashnPhotoPrepare.prepare(base,g,labels,joints,kind,prior);var i=p.input();
  if(args.length>7){
   float[] result=new float[3*PIXELS];try(var d=new DataInputStream(new BufferedInputStream(new FileInputStream(args[7])))){for(int k=0;k<result.length;k++)result[k]=d.readFloat();}
   var restored=FashnPhotoPrepare.restore(base,p,result);
   if(args.length>8){
    int[] next=new int[labels.length];try(var d=new DataInputStream(new BufferedInputStream(new FileInputStream(args[8])))){for(int k=0;k<next.length;k++)next[k]=d.readInt();}
    var reviewed=FashnPhotoPrepare.review(base,restored,p,next);for(int k=0;k<next.length;k++)if(p.mask()[k]==0)next[k]=labels[k];
    save(reviewed,new File(dir,"reviewed-full.png"));ints(new File(dir,"reviewed-labels.bin"),next);save(FashnPhotoPrepare.cutout(reviewed,next,labels),new File(dir,"reviewed-cutout.png"));System.out.println("REVIEW PASS");return;
   }
   save(restored,new File(dir,"restored.png"));return;
  }
  floats(new File(dir,"seed.bin"),i.registeredSeed());
  floats(new File(dir,"original.bin"),i.original());floats(new File(dir,"condition.bin"),i.condition());floats(new File(dir,"pose.bin"),i.pose());floats(new File(dir,"garment.bin"),i.garment());floats(new File(dir,"alpha.bin"),i.garmentAlpha());floats(new File(dir,"edit.bin"),i.editMask());floats(new File(dir,"restore-mask.bin"),p.mask());
  ints(new File(dir,"ix.bin"),personTokens(i.editMask()));ints(new File(dir,"ig.bin"),garmentTokens(i.garmentAlpha()));
  float[] noise=new float[3*PIXELS];Random rnd=new Random(42);for(int k=0;k<noise.length;k++)noise[k]=(float)rnd.nextGaussian();floats(new File(dir,"noise.bin"),noise);
  System.out.println(p.frame()+" "+personTokens(i.editMask()).length+" "+garmentTokens(i.garmentAlpha()).length);
 }
}
