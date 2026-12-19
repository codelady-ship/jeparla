package az.jeparla.merchant;

import az.jeparla.common.onnx.ImageDecoder;
import az.jeparla.common.storage.ImageProbe;
import az.jeparla.common.storage.ImageProbe.ImageInfo;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.util.Optional;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Whether a photo the seller took is good enough for the catalog (#398): not too small and not clearly blurry. Often it
 * is the product's only photo. When in doubt the photo passes: refusing a good one is worse. So does a photo that
 * cannot be measured (an unusual JPEG, too large to decode cheaply, the server busy).
 *
 * <p>One photo is read and decoded at a time, because the API shares a small server: at most 15 MB of file and a small
 * copy of the pixels are in memory.
 */
@Component
class PhotoQuality {

    private static final Logger log = LoggerFactory.getLogger(PhotoQuality.class);

    /** A photo is too small when its longer side is under this ... */
    static final int MIN_LONG_SIDE = 600;
    /** ... or its shorter side under this. */
    static final int MIN_SHORT_SIDE = 300;
    private static final long WAIT_SECONDS = 2;

    private final Semaphore one = new Semaphore(1);

    enum Verdict {
        OK(null), TOO_SMALL("merchant.image_too_small"), BLURRY("merchant.image_blurry");

        private final String code;

        Verdict(String code) {
            this.code = code;
        }

        /** The error code of a refusal. */
        String code() {
            return code;
        }
    }

    /**
     * Reads the photo with {@code file} and judges it. Call it with no lock and no transaction.
     *
     * @param type the type its key promised: another file is not judged, the attach then refuses its type
     */
    Verdict check(Supplier<byte[]> file, String type) {
        boolean turn = false;
        try {
            turn = one.tryAcquire(WAIT_SECONDS, TimeUnit.SECONDS);
            if (!turn) {
                log.info("A photo was not measured: other photos are being measured");
                return Verdict.OK;
            }
            byte[] bytes = file.get();
            boolean promised = ImageProbe.probe(bytes).filter(info -> info.contentType().equals(type)).isPresent();
            return promised ? judge(bytes) : Verdict.OK;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Verdict.OK;
        } finally {
            if (turn) {
                one.release();
            }
        }
    }

    static Verdict judge(byte[] bytes) {
        Optional<ImageInfo> info = ImageProbe.probe(bytes);
        if (info.isEmpty()) {
            return Verdict.OK;
        }
        int width = info.get().width();
        int height = info.get().height();
        if (Math.max(width, height) < MIN_LONG_SIDE || Math.min(width, height) < MIN_SHORT_SIDE) {
            return Verdict.TOO_SMALL;
        }
        if (Math.max(width, height) > MerchantImageService.MAX_SIDE) {
            return Verdict.OK;
        }
        BufferedImage photo;
        try {
            photo = ImageDecoder.decodeReduced(bytes, PhotoSharpness.SIDE);
        } catch (IOException | RuntimeException e) {
            log.info("A photo of {}x{} was not measured: {}", width, height, e.toString());
            return Verdict.OK;
        }
        return PhotoSharpness.of(photo) < 1 ? Verdict.BLURRY : Verdict.OK;
    }
}
