package de.closette.app.lab;

import ai.onnxruntime.*;
import java.io.File;
import java.nio.FloatBuffer;
import java.util.Collections;

/** One actual locally executed neural human parser on a background worker. */
public final class LocalParser implements AutoCloseable {
    private final OrtEnvironment env;
    private final OrtSession session;
    private final int inputWidth,inputHeight;
    private final int[] mapping;
    private final String inputName;
    public LocalParser(File file,VerifiedModelStore.Model model) throws OrtException {
        if(model==VerifiedModelStore.Model.FASHN_PARSER){inputWidth=384;inputHeight=576;mapping=MaskOps.FASHN;}
        else if(model==VerifiedModelStore.Model.SEGFORMER_PARSER){inputWidth=512;inputHeight=512;mapping=MaskOps.SEGFORMER;}
        else throw new IllegalArgumentException("Not a parser");
        env=OrtEnvironment.getEnvironment();env.setTelemetry(false);
        try(OrtSession.SessionOptions opts=new OrtSession.SessionOptions()){
            opts.setIntraOpNumThreads(4);
            opts.setInterOpNumThreads(1);
            opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            session=env.createSession(file.getAbsolutePath(),opts);
        }
        if(session.getInputNames().size()!=1||!session.getInputNames().contains("pixel_values")){
            session.close();throw new IllegalArgumentException("Unexpected parser input");
        }
        inputName="pixel_values";
    }
    public int[] predict(MirrorTryOn.Image source) throws Exception {
        int w=source.w,h=source.h;
        int n=inputWidth*inputHeight;int[] pixels=new int[n];
        for(int y=0;y<inputHeight;y++)for(int x=0;x<inputWidth;x++)pixels[y*inputWidth+x]=MirrorTryOn.sample(source.pixels,w,h,(x+.5)*w/inputWidth-.5,(y+.5)*h/inputHeight-.5);
        float[] values=new float[n*3];
        for(int i=0;i<n;i++){int p=pixels[i];
            values[i]=(((p>>16)&255)/255f-.485f)/.229f;
            values[n+i]=(((p>>8)&255)/255f-.456f)/.224f;
            values[n*2+i]=((p&255)/255f-.406f)/.225f;
        }
        try(OnnxTensor input=OnnxTensor.createTensor(env,FloatBuffer.wrap(values),new long[]{1,3,inputHeight,inputWidth});
            OrtSession.Result result=session.run(Collections.singletonMap(inputName,input))){
            Object data=result.get(0).getValue();
            if(!(data instanceof float[][][][]))throw new IllegalArgumentException("Unexpected parser output");
            float[][][][] logits=(float[][][][])data;
            if(logits.length!=1)throw new IllegalArgumentException("Unexpected parser batch");
            return MaskOps.labels(logits[0],mapping,w,h);
        }
    }
    @Override public void close() throws OrtException {session.close();}
}
