package de.closette.app.lab;

import android.graphics.*;
import ai.onnxruntime.*;
import java.io.File;
import java.nio.FloatBuffer;
import java.util.*;

/** Local, optional, exact-hash-pinned YOLO clothing-instance research adapter. */
public final class LocalInstances implements AutoCloseable {
    private static final int SIZE=416, PROTO=104, CHANNELS=32;
    private static final String[] CLASSES={"short_sleeve_top","long_sleeve_top","short_sleeve_outwear","long_sleeve_outwear","vest","sling","shorts","trousers","skirt","short_sleeve_dress","long_sleeve_dress","vest_dress","sling_dress"};
    private final OrtEnvironment env;
    private final OrtSession session;
    public LocalInstances(File file)throws OrtException{
        env=OrtEnvironment.getEnvironment();
        try(OrtSession.SessionOptions opts=new OrtSession.SessionOptions()){
            opts.setIntraOpNumThreads(4);opts.setInterOpNumThreads(1);
            opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            session=env.createSession(file.getAbsolutePath(),opts);
        }
        if(!session.getInputNames().equals(Collections.singleton("images"))){session.close();throw new IllegalArgumentException("Unexpected instance model input");}
    }
    public List<MaskOps.Instance> predict(Bitmap source)throws Exception{
        int w=source.getWidth(),h=source.getHeight();
        if(w<=0||h<=0||w>1200||h>1200)throw new IllegalArgumentException("Image too large");
        float scale=Math.min((float)SIZE/w,(float)SIZE/h);
        int nw=Math.max(1,Math.round(w*scale)),nh=Math.max(1,Math.round(h*scale));
        int left=(SIZE-nw)/2,top=(SIZE-nh)/2;
        Bitmap boxed=Bitmap.createBitmap(SIZE,SIZE,Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(boxed);canvas.drawColor(Color.rgb(114,114,114));
        canvas.drawBitmap(source,null,new Rect(left,top,left+nw,top+nh),new Paint(Paint.FILTER_BITMAP_FLAG));
        int n=SIZE*SIZE;int[] pixels=new int[n];boxed.getPixels(pixels,0,SIZE,0,0,SIZE,SIZE);boxed.recycle();
        float[] input=new float[n*3];for(int i=0;i<n;i++){int p=pixels[i];input[i]=((p>>16)&255)/255f;input[i+n]=((p>>8)&255)/255f;input[i+2*n]=(p&255)/255f;}
        try(OnnxTensor tensor=OnnxTensor.createTensor(env,FloatBuffer.wrap(input),new long[]{1,3,SIZE,SIZE});
            OrtSession.Result result=session.run(Collections.singletonMap("images",tensor))){
            Object data=result.get("output0").orElseThrow(()->new IllegalArgumentException("Missing detections")).getValue();
            Object masks=result.get("output1").orElseThrow(()->new IllegalArgumentException("Missing masks")).getValue();
            if(!(data instanceof float[][][])||!(masks instanceof float[][][][]))throw new IllegalArgumentException("Unexpected instance output");
            float[][][] raw=(float[][][])data;float[][][][] proto=(float[][][][])masks;
            if(raw.length!=1||raw[0].length!=300||proto.length!=1||proto[0].length!=CHANNELS)throw new IllegalArgumentException("Unexpected model shapes");
            for(float[][] channel:proto[0]){if(channel.length!=PROTO)throw new IllegalArgumentException("Unexpected prototype height");for(float[] row:channel)if(row.length!=PROTO)throw new IllegalArgumentException("Unexpected prototype width");}
            List<MaskOps.Instance> items=new ArrayList<>();
            for(float[] row:raw[0]){
                if(row.length!=38)throw new IllegalArgumentException("Unexpected instance shape");
                boolean finite=true;for(float x:row)finite&=Float.isFinite(x);if(!finite)continue;
                int cls=(int)row[5];float score=row[4];if(cls<0||cls>=CLASSES.length||cls!=row[5]||score<.45f||score>1||row[2]<=row[0]||row[3]<=row[1])continue;
                float[][] logits=new float[PROTO][PROTO];
                for(int y=0;y<PROTO;y++)for(int x=0;x<PROTO;x++){
                    if(x<row[0]/4||x>=row[2]/4||y<row[1]/4||y>=row[3]/4){logits[y][x]=-20;continue;}
                    float value=0;for(int c=0;c<CHANNELS;c++)value+=row[6+c]*proto[0][c][y][x];logits[y][x]=value;
                }
                boolean[] mask=new boolean[w*h];int area=0;
                // Direct bilinear unletterbox into source coordinates; no zoom/crop of photo.
                for(int y=0;y<h;y++){
                    float py=Math.max(0,Math.min(PROTO-1,(top+(y+.5f)*nh/h)/4f-.5f));
                    int y0=(int)py,y1=Math.min(PROTO-1,y0+1);float fy=py-y0;
                    for(int x=0;x<w;x++){
                        float px=Math.max(0,Math.min(PROTO-1,(left+(x+.5f)*nw/w)/4f-.5f));
                        int x0=(int)px,x1=Math.min(PROTO-1,x0+1);float fx=px-x0;
                        float a=logits[y0][x0]+(logits[y0][x1]-logits[y0][x0])*fx,b=logits[y1][x0]+(logits[y1][x1]-logits[y1][x0])*fx;
                        if(a+(b-a)*fy>0){mask[y*w+x]=true;area++;}
                    }
                }
                if(area>=32)items.add(new MaskOps.Instance(CLASSES[cls],score,mask));
                if(items.size()>=24)break;
            }
            return items;
        }
    }
    @Override public void close()throws OrtException{session.close();}
}
