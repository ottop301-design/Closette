import de.closette.app.lab.*;
import java.io.*;
import java.awt.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.nio.file.*;
import java.util.*;
/** Run the same Java/ONNX parser as Android against local non-private fixtures. */
public final class ParserDesktopTest {
 public static void main(String[] args)throws Exception{
  if(args.length<3)throw new IllegalArgumentException("Usage: ParserDesktopTest model output-dir images...");
  File model=new File(args[0]),out=new File(args[1]);out.mkdirs();
  long start=System.nanoTime();int total=0;
  try(LocalParser parser=new LocalParser(model,VerifiedModelStore.Model.FASHN_PARSER)){
   System.out.printf(Locale.US,"Model load %.3fs%n",(System.nanoTime()-start)/1e9);
   for(int a=2;a<args.length;a++){
    File f=new File(args[a]);BufferedImage raw=ImageIO.read(f);if(raw==null)throw new IOException("Unreadable fixture: "+f);
    double scale=Math.min(1,1000.0/Math.max(raw.getWidth(),raw.getHeight()));int w=(int)Math.round(raw.getWidth()*scale),h=(int)Math.round(raw.getHeight()*scale);
    BufferedImage im=new BufferedImage(w,h,BufferedImage.TYPE_INT_RGB);Graphics2D g=im.createGraphics();g.setRenderingHint(RenderingHints.KEY_INTERPOLATION,RenderingHints.VALUE_INTERPOLATION_BILINEAR);g.drawImage(raw,0,0,w,h,null);g.dispose();
    int[] rgb=im.getRGB(0,0,w,h,null,0,w);long t=System.nanoTime();int[] ids=parser.predict(new MirrorTryOn.Image(w,h,rgb));double elapsed=(System.nanoTime()-t)/1e9;
    if(ids.length!=w*h)throw new AssertionError("Shape");byte[] bytes=new byte[ids.length];for(int i=0;i<ids.length;i++){if(ids[i]<0||ids[i]>=18)throw new AssertionError("Invalid id");bytes[i]=(byte)ids[i];}
    String name=f.getName().replaceFirst("\\.[^.]+$","");
    Files.write(new File(out,name+".bin").toPath(),bytes);Files.writeString(new File(out,name+".json").toPath(),"{\"width\":"+w+",\"height\":"+h+",\"seconds\":"+elapsed+"}");
    ImageIO.write(im,"png",new File(out,name+"-source.png"));
    int count=0;for(int label:new int[]{3,4,5,6,7,8,9,10,11,15,17}){
     MaskOps.Part part=MaskOps.extract(rgb,ids,w,h,label);if(part==null)continue;count++;
     BufferedImage patch=new BufferedImage(part.width,part.height,BufferedImage.TYPE_INT_ARGB);patch.setRGB(0,0,part.width,part.height,part.pixels,0,part.width);ImageIO.write(patch,"png",new File(out,name+"-"+MaskOps.LABELS[label]+".png"));
    }
    System.out.printf(Locale.US,"%s %dx%d %.3fs %d semantic clothing regions%n",name,w,h,elapsed,count);total++;
   }
  }
  System.out.println("Actual native parser runs: "+total);
 }
}
