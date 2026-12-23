package az.jeparla.clip;

import az.jeparla.common.onnx.ImageDecoder;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * {@link ClipMaker} on the API's own CPU: depth model, virtual camera, ffmpeg. The model is in memory only while
 * there are photos to film. Used by the one worker thread.
 */
@Component
class LocalClipMaker implements ClipMaker {

    private static final Logger log = LoggerFactory.getLogger(LocalClipMaker.class);

    private final ClipProperties properties;
    private final ClipEncoder encoder;
    private DepthEstimator estimator;

    LocalClipMaker(ClipProperties properties) {
        this.properties = properties;
        this.encoder = new ClipEncoder(properties.ffmpeg(), properties.threads());
    }

    @Override
    public synchronized boolean prepare() {
        if (estimator != null) {
            return true;
        }
        if (!encoder.available()) {
            log.error("Photo clips are on but the program {} does not start", properties.ffmpeg());
            return false;
        }
        try {
            estimator = new DepthEstimator(DepthEstimator.MODEL.ensure(properties.modelsDir()), properties.threads());
            return true;
        } catch (IOException e) {
            log.error("Photo clips are on but the depth model could not be prepared: {}", e.toString());
            return false;
        }
    }

    @Override
    public synchronized byte[] make(List<byte[]> photos) throws IOException {
        List<BufferedImage> images = new ArrayList<>();
        for (byte[] photo : photos) {
            images.add(ImageDecoder.decode(photo));
        }
        return encoder.encode(ProductClip.of(images, estimator));
    }

    @Override
    public synchronized void release() {
        if (estimator != null) {
            estimator.close();
            estimator = null;
        }
    }
}
