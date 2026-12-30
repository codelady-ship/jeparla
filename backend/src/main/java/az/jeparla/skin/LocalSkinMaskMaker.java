package az.jeparla.skin;

import java.io.IOException;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** {@link SkinMaskMaker} on the API's own CPU. The models are in memory only while there are photos to look at. */
@Component
class LocalSkinMaskMaker implements SkinMaskMaker {

    private static final Logger log = LoggerFactory.getLogger(LocalSkinMaskMaker.class);

    private final SkinToneProperties properties;
    private SkinModels models;

    LocalSkinMaskMaker(SkinToneProperties properties) {
        this.properties = properties;
    }

    @Override
    public synchronized boolean prepare() {
        if (models != null) {
            return true;
        }
        try {
            models = SkinModels.load(properties.modelsDir(), properties.threads());
            return true;
        } catch (IOException e) {
            log.error("Skin masks are on but their models could not be prepared: {}", e.toString());
            return false;
        }
    }

    @Override
    public synchronized Optional<byte[]> make(byte[] photo) throws IOException {
        return SkinMask.of(photo, models);
    }

    @Override
    public synchronized void release() {
        if (models != null) {
            models.close();
            models = null;
        }
    }
}
