import de.closette.app.lab.*;
import java.io.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.util.Arrays;
class MirrorDesktopTest {
  static MirrorTryOn.Image read(File file)throws Exception{BufferedImage im=ImageIO.read(file);if(im==null)throw new IOException("bad image");return new MirrorTryOn.Image(im.getWidth(),im.getHeight(),im.getRGB(0,0,im.getWidth(),im.getHeight(),null,0,im.getWidth()));}
  static void write(MirrorTryOn.Image im,File file)throws Exception{BufferedImage out=new BufferedImage(im.w,im.h,BufferedImage.TYPE_INT_RGB);out.setRGB(0,0,im.w,im.h,im.pixels,0,im.w);ImageIO.write(out,"png",file);}
  public static void main(String[] args)throws Exception{
    File root=new File(args[0]);long t=System.nanoTime();
    try(LocalParser parser=new LocalParser(new File(root,"parsing/fashn-parser-q8.onnx"),VerifiedModelStore.Model.FASHN_PARSER);
        MirrorTryOn vton=new MirrorTryOn(new File(root,"parsing.ort"),new File(root,"warp.ort"),new File(root,"gen.ort"),parser::predict)){
      MirrorTryOn.Image base=read(new File(root,"java-person.png")),g1=read(new File(root,"java-garment.png")),g2=read(new File(root,"java-white.png"));
      MirrorTryOn.Person person=vton.preparePerson(base);MirrorTryOn.Garment black=vton.prepareGarment(g1),white=vton.prepareGarment(g2);
      MirrorTryOn.Image first=vton.render(person,black);System.out.printf("cold inc 2 garments %.2fs%n",(System.nanoTime()-t)/1e9);write(first,new File(root,"java-black-result.png"));
      t=System.nanoTime();MirrorTryOn.Image second=vton.render(person,white);System.out.printf("warm white %.2fs%n",(System.nanoTime()-t)/1e9);write(second,new File(root,"java-white-result.png"));
      t=System.nanoTime();MirrorTryOn.Image third=vton.render(person,black);System.out.printf("warm black %.2fs%n",(System.nanoTime()-t)/1e9);
      if(!Arrays.equals(first.pixels,third.pixels)||Arrays.equals(first.pixels,second.pixels))throw new AssertionError("Switch mismatch");
      int changed=0,protectedChanged=0;int[] labels=parser.predict(base);for(int i=0;i<base.pixels.length;i++)if(first.pixels[i]!=base.pixels[i]){changed++;if(labels[i]!=3&&labels[i]!=0&&labels[i]!=12&&labels[i]!=16)protectedChanged++;}
      if(changed<100||protectedChanged!=0)throw new AssertionError("Protected region changed");System.out.println("Changed pixels "+changed+"; protected pixels modified "+protectedChanged+"; repeatable switch PASS");
    }
  }
}
