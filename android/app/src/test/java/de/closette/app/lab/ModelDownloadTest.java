package de.closette.app.lab;
import java.net.URL;
import org.junit.Test;
import static org.junit.Assert.*;
public class ModelDownloadTest {
 @Test public void restrictDownloadHostsAndScheme()throws Exception{
   assertTrue(ModelDownload.permitted(new URL("https://huggingface.co/example/model")));
   assertTrue(ModelDownload.permitted(new URL("https://us.aws.cdn.hf.co/file")));
   assertTrue(ModelDownload.permitted(new URL("https://drive.usercontent.google.com/download?id=x")));
   assertFalse(ModelDownload.permitted(new URL("http://huggingface.co/file")));
   assertFalse(ModelDownload.permitted(new URL("https://huggingface.co.example.net/file")));
   assertFalse(ModelDownload.permitted(new URL("https://unknown.example/file")));
   assertFalse(ModelDownload.permitted(new URL("https://user@huggingface.co/file")));
 }
}
